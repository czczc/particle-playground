"""What the pages of nuclides and particles draw: a decay scheme or a ladder of levels, and a particle's decay modes."""
import math
import re
import sqlite3

from . import fmt

LEVELS, LINES = 9, 14           # a decay scheme shows at most this many levels and gamma rays, the busiest
RUNGS, STEPS = 9, 22            # a nuclide's own levels: the lowest, and the gamma rays between them
NEAR = 1.5                      # keV: a gamma ray ends on the level nearest to where it points, if that is within this
AT_MOST = ("LT", "LE")          # an intensity that is an upper limit
CONVERTED, FEW, RARE = 0.01, 5, 0.1     # conversion electrons are named from this many a photon, and with more lines than FEW from RARE per 100 decays
MOST = 103                      # a transition happens at most once in a decay; this leaves room for rounding
OWN = {("B", "B-"), ("E", "EC"), ("E", "B+"), ("E", "EC+B+")}      # branches whose Q is the dataset's, with no particle after them


def end(levels: list[dict], start: dict, energy: float) -> int | None:
    """The level a gamma ray of this energy leads to, of those below the one it starts from."""
    below = [k for k, v in enumerate(levels) if v["e"] < start["e"]]
    if not below:
        return None
    k = min(below, key=lambda k: abs(levels[k]["e"] - (start["e"] - energy)))
    return k if abs(levels[k]["e"] - (start["e"] - energy)) <= NEAR + 0.0005 * energy else None


def rows(con: sqlite3.Connection, dataset: int) -> tuple[list[dict], dict[int, int]]:
    """The levels of a dataset with a known energy, lowest first, and where each record is among them. A level given
    above an unknown energy (offset X, Y ...) has no place on the scale and is left out."""
    levels, place = [], {}
    found = con.execute("SELECT * FROM ensdf_level WHERE dataset_id = ? AND energy IS NOT NULL AND energy_offset IS NULL ORDER BY energy, idx", (dataset,))
    for lv in found:
        place[lv["id"]] = len(levels)
        levels.append({"e": lv["energy"], "energy": fmt.ensdf(lv["energy_text"], lv["energy_unc"]), "spin_parity": lv["spin_parity"] or "",
                       "half_life": fmt.ensdf_half_life(lv["half_life"], lv["half_life_unc"])})
    return levels, place


def figure(v: float) -> str:
    return fmt.number(float(f"{v:.4g}"))


def feeding(f: sqlite3.Row, nb: float | None) -> tuple[float | None, str, str]:
    """How often a branch feeds its level, per 100 decays by the mode: number, words, and what the branch is."""
    if f["kind"] == "A":                    # alpha intensities are per 100 alpha decays as they stand
        v, unc, factor, what = f["intensity"], f["intensity_unc"], 1.0, "α"
    elif f["kind"] == "B":
        v, unc, factor, what = f["intensity"], f["intensity_unc"], nb or 1.0, "β⁻"
    else:
        plus, capture = f["intensity"], f["ec"]
        v, unc = (f["total"], f["total_unc"]) if f["total"] is not None else (None, None)
        if v is None and (plus is not None or capture is not None):
            v, unc = (plus or 0) + (capture or 0), f["ec_unc"] if plus is None else f["intensity_unc"] if capture is None else None
        factor, what = nb or 1.0, "ε + β⁺" if plus and capture else "β⁺" if plus else "ε"
    if v is None:
        return None, "", what
    return v * factor, ("< " if unc in AT_MOST else "") + figure(v * factor), what


def carried(g: sqlite3.Row, photons: float | None, all_: float | None, per_100: bool) -> tuple[float | None, float | None]:
    """How often a transition gives a gamma ray, and how often a conversion electron instead, from ENSDF's conversion
    coefficient (electrons per photon). `photons` and `all_`: the factors for its photon intensity and for its total one.
    ENSDF's total goes before its coefficient. Where the two together come to more than 100 in 100 decays its numbers do
    not fit each other, and the electrons are left out."""
    cc = g["cc"] if g["cc_unc"] not in AT_MOST else None
    whole = g["ti"] * all_ if g["ti"] is not None and all_ is not None and g["ti_unc"] not in AT_MOST else None
    if g["ri"] is not None and photons is not None:
        often = g["ri"] * photons
        electrons = None if cc is None else whole - often if whole is not None and whole > often else often * cc
        return often, None if electrons is None or per_100 and often + electrons > MOST else electrons
    if whole is not None and not (per_100 and whole > MOST):
        if g["multipolarity"] == "E0":              # no photon at all
            return None, whole
        if cc is not None:
            return whole / (1 + cc), whole * cc / (1 + cc)
    return None, None


def left(d: sqlite3.Row, level: float, kind: str) -> str:
    """The energy a beta or capture branch shares out, keV: Q less the level it feeds, as exact as Q is. The endpoint
    of a beta-minus spectrum; that of a beta-plus one is two electron masses lower."""
    if d["q"] is None or (kind, d["decay_mode"]) not in OWN:
        return ""
    v = d["q"] + (d["energy"] or 0) - level
    if v <= 0:
        return ""
    unc, digits = d["q_unc"] or "", len(d["q_text"].partition(".")[2]) if "E" not in d["q_text"] else 0
    size = int(unc) * 10.0 ** -digits if unc.isdigit() else 100 if unc else 0.5
    return f"{v:.{1 if size < 1 else 0}f}"


def decay(con: sqlite3.Connection, d: sqlite3.Row) -> dict | None:
    """The scheme of one ENSDF decay dataset, or None where it has no branch to a level of known energy. `d` is the
    dataset with its parent's energy and Q and its factors nr, nt and nb. Of a large one the busiest part is kept: the
    lowest level and those with the most coming and going. Intensities are per 100 decays by the mode, or relative to
    the strongest line where ENSDF gives no factor (`relative`). `isomer`: the place of the level that decays, where
    it is one of these levels (IT)."""
    levels, place = rows(con, d["id"])
    if len(levels) < 1:
        return None
    lines, n_lines = [], 0
    strongest = con.execute("SELECT max(ri) FROM ensdf_gamma WHERE dataset_id = ? AND coalesce(ri_unc, '') NOT IN ('LT', 'LE')", (d["id"],)).fetchone()[0]
    factor = d["nr"] if d["nr"] is not None else 100 / strongest if strongest else None
    for g in con.execute("SELECT * FROM ensdf_gamma WHERE dataset_id = ? AND energy IS NOT NULL ORDER BY idx", (d["id"],)):
        n_lines += 1
        if g["level_id"] not in place:
            continue
        start = place[g["level_id"]]
        to = end(levels, levels[start], g["energy"])
        if to is None:
            continue
        photon, electron = carried(g, factor, d["nt"] if d["nt"] is not None else factor, d["nr"] is not None)
        limit = g["ri_unc"] in AT_MOST
        told = electron is not None and not limit and electron >= CONVERTED * (photon or 0)
        lines.append({"from": start, "to": to, "energy": fmt.ensdf(g["energy_text"], g["energy_unc"]), "often": None if photon is None and not told else (photon or 0) + (electron or 0),
                      "intensity": "" if photon is None else ("< " if limit else "") + figure(photon), "electrons": fmt.number(float(f"{electron:.3g}")) if told else "", "lost": electron or 0,
                      "limit": limit, "kind": g["multipolarity"] or ""})
    branches, n_branches = [], 0
    for f in con.execute("SELECT * FROM ensdf_feeding WHERE dataset_id = ? ORDER BY id", (d["id"],)):
        n_branches += 1
        if f["level_id"] in place:
            often, words, what = feeding(f, d["nb"])
            energy = fmt.ensdf(f["energy_text"], f["energy_unc"]) if f["kind"] == "A" else left(d, levels[place[f["level_id"]]]["e"], f["kind"])
            branches.append({"to": place[f["level_id"]], "often": often, "intensity": words, "energy": energy, "what": what, "doubtful": f["questionable"] == "?",
                             "limit": words.startswith("<")})
    isomer = None
    if d["decay_mode"] == "IT":
        if d["energy"] is None or not lines:
            return None
        isomer = min(range(len(levels)), key=lambda k: abs(levels[k]["e"] - d["energy"]))
        if abs(levels[isomer]["e"] - d["energy"]) > NEAR:
            return None
    elif not branches:
        return None

    busy = [0.0] * len(levels)
    for b in branches:
        busy[b["to"]] += (b["often"] or 0) * (0.1 if b["limit"] else 1)
    for g in lines:
        for k in (g["from"], g["to"]):
            busy[k] += (g["often"] or 0) * (0.1 if g["limit"] else 1)
    fixed = [0] if isomer is None else [0, isomer]
    kept = sorted(set(fixed + sorted((k for k in range(len(levels)) if k not in fixed), key=lambda k: -busy[k])[:LEVELS - len(set(fixed))]))
    new = {k: i for i, k in enumerate(kept)}
    inside = [g for g in lines if g["from"] in new and g["to"] in new]
    inside = sorted(inside, key=lambda g: (g["limit"], -(g["often"] or 0)))[:LINES]
    for g in inside:
        if g.pop("lost") < RARE and len(inside) > FEW:
            g["electrons"] = ""
    return {
        "levels": [levels[k] for k in kept], "n_levels": con.execute("SELECT count(*) FROM ensdf_level WHERE dataset_id = ?", (d["id"],)).fetchone()[0],
        "gammas": [g | {"from": new[g["from"]], "to": new[g["to"]]} for g in inside], "n_gammas": n_lines,
        "branches": [b | {"to": new[b["to"]]} for b in branches if b["to"] in new], "n_branches": n_branches,
        "relative": d["nr"] is None, "isomer": None if isomer is None else new[isomer],
        "q": None if d["q"] is None else d["q"] + (d["energy"] or 0),
    }


def ladder(con: sqlite3.Connection, dataset: int) -> dict | None:
    """A nuclide's own lowest adopted levels and the gamma rays between them; None for fewer than two."""
    levels, place = rows(con, dataset)
    if len(levels) < 2:
        return None
    shown = levels[:RUNGS]
    lines = []
    for g in con.execute("SELECT * FROM ensdf_gamma WHERE dataset_id = ? AND energy IS NOT NULL ORDER BY idx", (dataset,)):
        start = place.get(g["level_id"])
        if start is None or start >= RUNGS:
            continue
        to = end(shown, shown[start], g["energy"])
        if to is not None:
            lines.append({"from": start, "to": to, "energy": g["energy_text"], "often": g["ri"]})
    if len(lines) > STEPS:                  # the strongest from each level first, then the second strongest ...
        rank = {}
        for g in sorted(lines, key=lambda g: -(g["often"] or 0)):
            g["rank"] = rank[g["from"]] = rank.get(g["from"], 0) + 1
        lines = sorted(lines, key=lambda g: g["rank"])[:STEPS]
    return {"levels": shown, "n_levels": con.execute("SELECT count(*) FROM ensdf_level WHERE dataset_id = ?", (dataset,)).fetchone()[0],
            "gammas": [{k: g[k] for k in ("from", "to", "energy")} for g in sorted(lines, key=lambda g: (g["from"], g["to"]))]}


# ---- a particle's decay modes ----

RIBBONS = 12                    # at most this many modes are drawn
LEAST = 0.0005                  # and none rarer
OVERLAP = 1.05                  # fractions that add up to more than this count some decays twice


def size(d: dict) -> float | None:
    """A fraction to put a mode in its place by: its own, or the middle of its range."""
    return d["fraction"] if d["fraction"] is not None else sum(d["range"]) / 2 if d["range"] else None


def modes(decays: list[dict]) -> dict | None:
    """The modes a page draws, largest first: fractions and ranges, not limits, of modes that are not part of another
    one (not indented under it, not "anything", not the same with a photon more). `apart`: they share out the decays,
    so none is a range and they do not add up to well over one, which counts some decays twice. None where the PDG
    has no fraction."""
    names = {d["description"] for d in decays}
    alone = [d for d in decays if (size(d) or 0) >= LEAST and not d["limit"] and not d["indent"] and not d["inclusive"]
             and not re.search(r"anything|\bX$", d["description"]) and d["description"].removesuffix(" gamma") not in names - {d["description"]}]
    if not alone:
        return None
    alone.sort(key=lambda d: -size(d))
    total, ranges = sum(size(d) for d in alone), any(d["range"] for d in alone)
    return {"modes": [{k: d[k] for k in ("description", "value", "fraction", "range")} for d in alone[:RIBBONS]], "n": len(alone), "total": total,
            "ranges": ranges, "apart": total <= OVERLAP and not ranges}


def listed(decays: list[dict]) -> dict:
    """The page's list of modes: largest first, then the limits, then those without a number; each with its place in the
    Review's order and, in percent of a logarithmic scale from 10^`low` to 1, where its mark is. `ticks`: [power, place]."""
    given = [v for d in decays for v in (d["range"] or [d["fraction"]]) if v]
    low = min(-1, math.floor(math.log10(min(given)))) if given else -1
    at = lambda v: round((1 - math.log10(min(1, max(v, 10.0 ** low))) / low) * 100, 2)
    rows = [d | {"order": i, "at": at(d["fraction"]) if d["fraction"] else None, "span": [at(v) for v in d["range"]] if d["range"] else None}
            for i, d in enumerate(decays)]
    rows.sort(key=lambda d: (2 if size(d) is None else 1 if d["limit"] else 0, -(size(d) or 0)))
    step = max(1, math.ceil(-low / 5))
    return {"modes": rows, "ticks": [(-k, at(10.0 ** -k)) for k in range(0, -low + 1, step)], "marked": bool(given)}
