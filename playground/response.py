"""What Detector Response asks for: a nuclide's decays with the levels they pass through, and its short-lived daughters, and
the levels a neutron can excite."""
import math
import re
import sqlite3
import struct
from bisect import bisect_right

from . import scheme

FOLLOWED = 7200.0        # s: a daughter whose half-life is shorter than this decays in the detector as well
OTHER = 1.0              # %: an isomer of the daughter with more than this of other decays than to its ground state is a node of its own
STEP = {"B-": (1, -1), "a": (-2, -2), "EC": (-1, 1), "EC+B+": (-1, 1), "B+": (-1, 1), "IT": (0, 0)}
SETS = {"B-": ("B-",), "a": ("A",), "EC": ("EC", "B+", "EC+B+"), "EC+B+": ("EC", "B+", "EC+B+"), "B+": ("EC", "B+", "EC+B+"), "IT": ("IT",)}
UNIQUE = re.compile(r"(\d)U")


def find(con: sqlite3.Connection, name: str) -> tuple[sqlite3.Row, sqlite3.Row, str] | None:
    """The nuclide and the level a name stands for, `137Cs`, `Cs-137` or `99mTc`, and the name as the app writes it."""
    m = re.fullmatch(r"\s*(\d{1,3})(m\d?)?[\s-]*([A-Za-z]{1,2})\s*", name) or None
    a, iso, sym = m.groups() if m else (None, None, None)
    if not m and (m := re.fullmatch(r"\s*([A-Za-z]{1,2})[\s-]*(\d{1,3})(m\d?)?\s*", name)):
        sym, a, iso = m.groups()
    row = m and con.execute("SELECT * FROM nuclide WHERE a = ? AND symbol = ? COLLATE NOCASE", (int(a), sym)).fetchone()
    if not row:
        return None
    levels = con.execute("SELECT * FROM level WHERE nuclide_id = ? ORDER BY idx", (row["id"],)).fetchall()
    if iso:
        levels = [lv for lv in levels[1:] if con.execute("SELECT 1 FROM decay_mode WHERE level_id = ?", (lv["id"],)).fetchone()]
    k = int(iso[1:] or 1) - 1 if iso else 0
    return (row, levels[k], f"{row['a']}{iso or ''}{row['symbol']}") if k < len(levels) else None


def dataset(con: sqlite3.Connection, nid: int, mode: str, energy: float | None) -> sqlite3.Row | None:
    """ENSDF's dataset of one decay mode of one state, the one with the most γ rays where there are several."""
    marks = ",".join("?" * len(SETS[mode]))
    return con.execute(f"""SELECT d.id, p.q, p.energy, n.nb, (SELECT count(*) FROM ensdf_gamma g WHERE g.dataset_id = d.id) AS many
                           FROM ensdf_dataset d JOIN ensdf_parent p ON p.dataset_id = d.id AND p.idx = 0
                           LEFT JOIN ensdf_normalization n ON n.dataset_id = d.id AND n.idx = 0
                           WHERE d.parent_nuclide_id = ? AND d.kind = 'decay' AND d.decay_mode IN ({marks}) AND abs(coalesce(p.energy, 0) - ?) < 1.5
                           ORDER BY many DESC, d.id""", (nid, *SETS[mode], energy or 0)).fetchone()


def ladder(con: sqlite3.Connection, dataset: int) -> tuple[list[dict], dict[int, int], dict[int, float | None], list[list]]:
    """The levels of a dataset, where each record is among them, their half-lives in s, and the ways down from each:
    [[level reached, keV, relative photon intensity, conversion coefficient], ...]."""
    levels, place = scheme.rows(con, dataset)
    lives = {place[r["id"]]: r["half_life_s"] for r in con.execute("SELECT id, half_life_s FROM ensdf_level WHERE dataset_id = ?", (dataset,)) if r["id"] in place}
    ways = [[] for _ in levels]
    for g in con.execute("SELECT * FROM ensdf_gamma WHERE dataset_id = ? AND level_id IS NOT NULL AND energy > 0 ORDER BY idx", (dataset,)):
        start = place.get(g["level_id"])
        cc = g["cc"] or 0.0
        w = g["ri"] if g["ri"] is not None and g["ri_unc"] not in scheme.AT_MOST else g["ti"] / (1 + cc) if g["ti"] is not None and g["ri"] is None else None
        to = scheme.end(levels, levels[start], g["energy"]) if start is not None and w else None
        if to is not None:
            ways[start].append([to, g["energy"], w, cc])
    return levels, place, lives, ways


def excited(con: sqlite3.Connection, name: str) -> list | None:
    """What an inelastic collision can leave a nuclide in: its adopted levels in ENSDF as [keV, half-life in s or null,
    ways down as ladder()]. Null in place of the ways: no γ ray is known. No way down: it lives longer than FOLLOWED, or it
    breaks up, as levels up to oxygen do from where a proton or an α particle comes loose. The last is where a neutron does."""
    found = find(con, name)
    d = found and con.execute("SELECT id FROM ensdf_dataset WHERE nuclide_id = ? AND kind = 'adopted' ORDER BY id", (found[0]["id"],)).fetchone()
    if not found:
        return None
    if not d:
        return [[0, None, []]]
    row, (levels, _, lives, ways) = found[0], ladder(con, d["id"])
    value = {r["quantity"]: r["value"] for r in con.execute("SELECT quantity, value FROM nuclide_value WHERE nuclide_id = ?", (found[0]["id"],))}
    loose = value.get("separationEnergies.neutronSeparationEnergy", 1e9)
    holds = min([loose, value.get("separationEnergies.protonSeparationEnergy", 1e9)] + [-q for q in [value.get("qValues.alpha", 0)] if q < 0])
    out = []
    for k, lv in enumerate(levels):
        if lv["e"] >= loose:
            break
        hl = lives.get(k) or 0
        broken = row["z"] <= 8 and lv["e"] > holds           # no Coulomb barrier to speak of: 12C goes to three α, whatever γ is known
        down = [] if not k or hl > FOLLOWED or broken else ways[k] or None
        out.append([lv["e"], hl if hl > 1e-10 else None, down])
    return out + [[loose, None, []]] if loose < 1e9 else out


ONE = (5, 22, 23, 28, 29, 32, 33, 34, 35, 36, 44, 45)      # MT: a neutron out with charged particles
MANY = (11, 16, 17, 24, 25, 30, 37, 41, 42)                # two neutrons out, or more
STEPS = 12                                                 # energies a decade


def reactions(con: sqlite3.Connection, name: str) -> dict | None:
    """How a nuclide's collisions with a neutron out share out in ENDF/B-VIII.1: {e, levels, rest, start, one, many}. `e`:
    neutron energies in MeV. The others are cross sections in barns at each: `levels` [[level's energy in keV, ...], ...] with
    MT 51 to 90, `rest` MT 91, whose levels lie from `start` (keV) on, `one` with charged particles, `many` with two
    neutrons or more. None: not in the library."""
    found = find(con, name)
    table = found and con.execute("SELECT id FROM lib81_table WHERE nuclide_id = ? AND state = 0", (found[0]["id"],)).fetchone()
    if not table:
        return None
    curves = {}
    for mt, q, e, s in con.execute(f"SELECT mt, q, energy, sigma FROM lib81_reaction WHERE table_id = ? AND (mt BETWEEN 51 AND 91 OR mt IN ({','.join(map(str, ONE + MANY))}))", (table["id"],)):
        n = len(e) // 8
        curves[mt] = (q or 0, struct.unpack(f"<{n}d", e), struct.unpack(f"<{n}d", s))
    if not curves:
        return None
    low = max(min(next((x for x, y in zip(e, s) if y > 1e-6), 20.0) for _, e, s in curves.values()), 1e-3)
    steps = max(1, math.ceil(STEPS * math.log10(20 / low)))
    grid = [low * (20 / low) ** (i / steps) for i in range(steps + 1)]

    def at(mt: int) -> list[float]:
        _, e, s = curves[mt]
        out = []
        for x in grid:
            i = min(max(bisect_right(e, x) - 1, 0), len(e) - 2)
            t = (x - e[i]) / (e[i + 1] - e[i]) if e[i + 1] > e[i] else 0
            out.append(0 if x < e[0] else float(f"{max(0, s[i] + min(1, t) * (s[i + 1] - s[i])):.4g}"))
        return out

    add = lambda mts: [float(f"{sum(v):.4g}") for v in zip([0] * len(grid), *(at(m) for m in mts if m in curves))]
    return {"e": [float(f"{x:.6g}") for x in grid], "levels": [[round(-1e3 * curves[m][0], 3), at(m)] for m in range(51, 91) if m in curves],
            "rest": add((91,)), "start": round(-1e3 * curves[91][0], 3) if 91 in curves else None, "one": add(ONE), "many": add(MANY)}


def decay(con: sqlite3.Connection, d: sqlite3.Row, mode: str) -> dict | None:
    """One decay mode as the simulation walks it. `q`: keV from the parent state to the daughter's ground state. `feed`:
    [level, relative intensity, the share of it that is β⁺, n of an n-th unique forbidden β]. `levels`: [keV,
    half-life in s or null, [[level reached, keV, relative photon intensity, conversion coefficient], ...]]."""
    levels, place, lives, ways = ladder(con, d["id"])
    if not levels:
        return None
    feed = []
    if mode == "IT":
        start = min(range(len(levels)), key=lambda k: abs(levels[k]["e"] - (d["energy"] or 0)))
        lives[start] = None                      # its half-life is the source's own
        feed = [[start, 1, 0, 0]]
    else:
        for f in con.execute("SELECT * FROM ensdf_feeding WHERE dataset_id = ?", (d["id"],)):
            if f["level_id"] not in place:
                continue
            v, *_ = scheme.feeding(f, 1.0)
            if not v or f["intensity_unc"] in scheme.AT_MOST or f["total_unc"] in scheme.AT_MOST:
                continue
            plus = (f["intensity"] or 0) / v if f["kind"] == "E" else 0
            u = UNIQUE.search(f["forbiddenness"] or "")
            feed.append([place[f["level_id"]], v, round(min(1, plus), 5), int(u[1]) if u else 0])
    if not feed:
        return None
    return {"q": (d["q"] or 0) + (d["energy"] or 0), "feed": feed, "levels": [[lv["e"], lives.get(k), ways[k]] for k, lv in enumerate(levels)]}


def chain(con: sqlite3.Connection, name: str) -> dict | None:
    """A source: the nuclide and what it decays to within an hour or so. `nodes`: per state {name, z, a, hl (s), modes:
    [{mode, share, to, and what decay() gives}], left}: `share` is of all its decays, `left` that of the modes that are
    not followed. `to`: {a level of the daughter: its place among the nodes}, for the levels that decay on."""
    first = find(con, name)
    if first is None:
        return None
    nodes, place = [], {}

    def add(row: sqlite3.Row, lv: sqlite3.Row, called: str) -> int:
        k = place[lv["id"]] = len(nodes)
        node = {"name": called, "z": row["z"], "a": row["a"], "hl": lv["half_life_s"], "modes": [], "left": 0.0}
        nodes.append(node)
        listed = con.execute("SELECT * FROM decay_mode WHERE level_id = ? AND observed ORDER BY idx", (lv["id"],)).fetchall()
        rest = 100 - sum(m["value"] or 0 for m in listed)
        for m in listed:
            share = (m["value"] if m["value"] is not None else rest) / 100
            d = m["mode"] in SETS and share > 0 and dataset(con, row["id"], m["mode"], lv["energy"])
            way = d and decay(con, d, m["mode"])
            if not way:
                node["left"] += max(0, share)
                continue
            step, to = STEP[m["mode"]], {}
            next_ = con.execute("SELECT * FROM nuclide WHERE z = ? AND n = ?", (row["z"] + step[0], row["n"] + step[1])).fetchone()
            for state in next_ and con.execute("SELECT * FROM level WHERE nuclide_id = ? ORDER BY idx", (next_["id"],)).fetchall() or []:
                if state["stable"] or not state["half_life_s"] or state["half_life_s"] >= FOLLOWED:
                    continue
                at = 0
                if state["idx"]:                 # an isomer: only if it does more than fall to the ground state, and the dataset has its level
                    own = con.execute("SELECT mode, value FROM decay_mode WHERE level_id = ? AND observed", (state["id"],)).fetchall()
                    near = min(range(len(way["levels"])), key=lambda i: abs(way["levels"][i][0] - state["energy"]))
                    if m["mode"] == "IT" or not any(o["mode"] != "IT" and (o["value"] or 0) > OTHER for o in own) or not near \
                            or abs(way["levels"][near][0] - state["energy"]) > 1.5 or not 0.5 < (way["levels"][near][1] or 0) / state["half_life_s"] < 2:
                        continue
                    at, isomers = near, [r["id"] for r in con.execute("SELECT DISTINCT l.id, l.idx FROM level l JOIN decay_mode d ON d.level_id = l.id WHERE l.nuclide_id = ? AND l.idx > 0 ORDER BY l.idx", (next_["id"],))]
                    way["levels"][near][2] = []
                called = next_["name"] if not state["idx"] else f"{next_['a']}m{isomers.index(state['id']) + 1 if len(isomers) > 1 else ''}{next_['symbol']}"
                to[at] = place[state["id"]] if state["id"] in place else add(next_, state, called)
            node["modes"].append({"mode": "EC" if m["mode"] in ("EC+B+", "B+") else m["mode"], "share": share, "to": to, **way})
        return k

    add(*first)
    return {"nodes": nodes}
