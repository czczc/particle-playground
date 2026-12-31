"""Build the playground's tables activity_info, activity_reaction and activity_state, which the page asks the API for.

    python3 -I tools/bake.py <Lib81 dir> <nuclear.sqlite> <apps.sqlite>       (python -m playground.build apps activity)

  <Lib81 dir>   LANL's ACE tables of ENDF/B-VIII.1 at 293.6 K, as ../neutron-in-matter reads them

activity_reaction: for each isotope found in nature, what its reactions that leave another nuclide average to. The
averages are of the library's full grids: the site's own database holds the cross sections thinned, which puts a
resonance integral up to 11% too high. Between two points a cross section is a straight line, and the integral over
dE/E is that of the line.
    thermal    at 0.0253 eV
    resonance  the integral of dE/E from 0.5 eV to 100 keV, to go with a flux per unit of ln E
    fission    over Watt's spectrum of neutrons from ²³⁵U, exp(-E/0.988) sinh(√(2.249 E)), E in MeV
    dt, dd     at 14.1 and 2.45 MeV
activity_state: the nuclides and isomers these can make, what nature's chains pass through and the few in OTHERS, with
all they decay to: from Decay Chains' tables, built before this, the half-life, the ways to a daughter's states and the
γ rays per 100 decays; from ENSDF's decay datasets the share of decays that are β⁺. `isomer`: the longest-lived isomer over
a minute of a nuclide that a neutron can make, which the library does not tell from its ground state.
"""
import json, sqlite3, sys
from collections import deque
from multiprocessing import Pool
from pathlib import Path
import numpy as np
from playground import response
from playground.build.ace import Ace

# what is left of the target, in Z and N: (n,γ) (n,2n) (n,p) (n,α) (n,np) (n,d) (n,t) (n,3n) (n,nα)
LEFT = {102: (0, 1), 16: (0, -1), 103: (-1, 1), 107: (-2, -1), 28: (-1, 0), 104: (-1, 0), 105: (-1, -1), 17: (0, -2), 22: (-2, -2)}
SPLIT = {103: range(600, 650), 107: range(800, 850)}                # where a table has a reaction by its levels alone
STEP = {"B-": (1, -1), "a": (-2, -2), "EC": (-1, 1), "EC+B+": (-1, 1), "B+": (-1, 1), "IT": (0, 0), "p": (-1, 0), "n": (0, -1)}
NATURE = [(92, 146), (92, 143), (90, 142), (19, 21)]
OTHERS = "3H 7Be 14C 22Na 26Al 32Si 39Ar 42Ar 46Sc 44Ti 48V 51Cr 54Mn 55Fe 59Fe 56Co 57Co 58Co 60Co 63Ni 65Zn 68Ge 75Se 85Kr 87Rb 90Sr 94Nb 95Zr 95Nb 99Tc 106Ru 108m1Ag 110m1Ag 109Cd 113Cd 124Sb 125Sb 129I 131I 133Ba 134Cs 137Cs 138La 147Sm 152Eu 154Eu 155Eu 176Lu 182Ta 192Ir 207Bi 210Pb 226Ra 228Ra 228Th 241Am".split()
LEAST, SOFT = 0.02, 20                                               # γ rays kept: per 100 decays, and keV
STABLE = 30                                                          # log10 s: a longer half-life is not followed
MINUTE = 60.0

G = np.linspace(1e-4, 18, 9000)
WATT = np.exp(-G / 0.988) * np.sinh(np.sqrt(2.249 * G))
WATT /= np.trapezoid(WATT, G)


def resonance(e, s, lo=0.5, hi=1e5):
    keep = (e > lo) & (e < hi)
    x = np.concatenate([[lo], e[keep], [hi]])
    y = np.interp(x, e, s)
    ok = np.diff(x) > 0
    x0, x1, y0, y1 = x[:-1][ok], x[1:][ok], y[:-1][ok], y[1:][ok]
    slope = (y1 - y0) / (x1 - x0)
    return float(np.sum(slope * (x1 - x0) + (y0 - slope * x0) * np.log(x1 / x0)))


def averages(job):
    name, path = job
    t, out = Ace(path), []
    fast = np.unique(np.concatenate([G * 1e6, t.E[(t.E > 1e2) & (t.E < 18e6)]]))
    weight = np.interp(fast / 1e6, G, WATT)
    for mt in LEFT:
        s = t.xs_mt(mt)
        if not s.any() and mt in SPLIT:
            s = sum((t.xs_mt(m) for m in SPLIT[mt] if m in t.mt), np.zeros(t.nes))
        if not s.any():
            continue
        at = lambda e: float(np.interp(e, t.E, s))
        v = [at(0.0253), resonance(t.E, s), float(np.trapezoid(np.interp(fast, t.E, s) * weight, fast / 1e6)), at(14.1e6), at(2.45e6)]
        if max(v) > 1e-8:
            out.append((name, mt, *(float(f"{x:.4g}") for x in v)))
    return out


def main(lib, nuclear, appdata):
    n, a = sqlite3.connect(nuclear), sqlite3.connect(appdata)
    n.row_factory = a.row_factory = sqlite3.Row
    symbol = {r["z"]: r["symbol"] for r in a.execute("SELECT z, symbol FROM chart_of_nuclides_element")}
    natural = [(r["z"], r["a"]) for r in n.execute("SELECT z, a FROM nist_isotope WHERE abundance > 0 ORDER BY z, a")]
    jobs = []
    for z, A in natural:
        files = [r["file"] for r in n.execute("SELECT file FROM lib81_table WHERE nuclide_id = ? ORDER BY state", (1000 * z + A,))]
        paths = [p for f in files for p in Path(lib).rglob(f)]
        assert paths, (z, A, files)
        jobs.append((f"{A}{symbol[z]}", paths[0]))
    with Pool(5) as pool:
        reactions = [r for part in pool.map(averages, jobs, 4) for r in part]

    chart = {(r["z"], r["n"]): r for r in a.execute("SELECT * FROM decay_chains_nuclide")}
    number = {s: z for z, s in symbol.items()}
    name = lambda z, N, k: f"{z + N}{'m' + str(k) if k else ''}{symbol[z]}"

    def state(text):
        mass, sym = text.rstrip("ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz"), text.lstrip("0123456789m")
        A, _, k = mass.partition("m")
        return number[sym], int(A) - number[sym], int(k or 0)

    def positrons(z, N, k, r):
        """The share of the EC and β⁺ decays of a state that are β⁺."""
        d = response.dataset(n, 1000 * z + z + N, "EC", json.loads(r["iso"])[k - 1][0] if k else 0)
        rows = n.execute("SELECT intensity, ec, total FROM ensdf_feeding WHERE dataset_id = ? AND kind = 'E'", (d["id"],)).fetchall() if d else []
        plus = sum(x["intensity"] or 0 for x in rows)
        whole = sum(x["total"] if x["total"] is not None else (x["intensity"] or 0) + (x["ec"] or 0) for x in rows)
        return min(1.0, plus / whole) if whole else 0.0

    made = set()
    for target, mt, *_ in reactions:
        z, N, _ = state(target)
        made.add((z + LEFT[mt][0], N + LEFT[mt][1], 0))
    states, todo = {}, deque([*sorted(made), *((*h, 0) for h in NATURE), *map(state, OTHERS)])
    while todo:
        z, N, k = at = todo.popleft()
        if at in states or z not in symbol or (z, N) not in chart:
            continue
        r = chart[z, N]
        iso, feeds = json.loads(r["iso"]), json.loads(r["feeds"])
        life = iso[k - 1][3] if k else r["lt"]
        longest = max((i for i in iso if i[3] is not None and 10 ** i[3] > MINUTE), key=lambda i: i[3], default=None) if at in made else None
        flag = json.dumps([name(z, N, iso.index(longest) + 1), float(f"{10 ** longest[3]:.4g}")]) if longest else None
        if life is None or life > STABLE:
            states[at] = (name(*at), z, N, k, None, "[]", "[]", 0.0, flag)
            continue
        ways, rays, plus = [], [], 0.0
        for mode, percent, *_ in (iso[k - 1][4] or [["IT", 100, ""]]) if k else json.loads(r["modes"]):
            if mode not in STEP or not percent:
                continue
            (dz, dn), code, left = STEP[mode], "EC" if mode in ("EC+B+", "B+") else mode, 1.0
            for i, share in feeds.get(f"{k}:{code}", []):
                if mode == "IT" and i >= k:
                    continue
                ways.append([name(z + dz, N + dn, i), float(f"{percent / 100 * share:.5g}")])
                todo.append((z + dz, N + dn, i))
                left -= share
            if left > 1e-6:
                ways.append([name(z + dz, N + dn, 0), float(f"{percent / 100 * left:.5g}")])
                todo.append((z + dz, N + dn, 0))
            if code == "EC" and mode != "EC":
                plus += percent / 100 * positrons(z, N, k, r)
            for g in a.execute("SELECT energy, intensity FROM decay_chains_line WHERE z = ? AND n = ? AND state = ? AND mode = ? AND +kind = 'g' AND +intensity > 0", (z, N, k, code)):
                much = g["intensity"] * percent / 100
                if much >= LEAST and g["energy"] >= SOFT:
                    rays.append([round(g["energy"], 2), float(f"{much:.4g}")])
        rays.sort(key=lambda x: -x[1])
        states[at] = (name(*at), z, N, k, float(f"{10 ** life:.6g}"), json.dumps(ways), json.dumps(rays), round(plus, 4), flag)

    a.executescript("""
        DROP TABLE IF EXISTS activity_info; DROP TABLE IF EXISTS activity_reaction; DROP TABLE IF EXISTS activity_state;
        CREATE TABLE activity_info (name TEXT PRIMARY KEY, value TEXT NOT NULL) WITHOUT ROWID;
        CREATE TABLE activity_reaction (       -- barns, averaged over the library's full grids
            target TEXT NOT NULL,              -- 59Co
            mt INTEGER NOT NULL,               -- ENDF's number of the reaction
            thermal REAL NOT NULL,             -- at 0.0253 eV
            resonance REAL NOT NULL,           -- the integral of dE/E, 0.5 eV to 100 keV
            fission REAL NOT NULL,             -- over the spectrum of neutrons from fission of 235U
            dt REAL NOT NULL, dd REAL NOT NULL,        -- at 14.1 and 2.45 MeV
            PRIMARY KEY (target, mt)
        ) WITHOUT ROWID;
        CREATE TABLE activity_state (
            name TEXT PRIMARY KEY,             -- 60Co, 99m1Tc: the first isomer in NuDat's list
            z INTEGER NOT NULL, n INTEGER NOT NULL, state INTEGER NOT NULL,
            half_life REAL,                    -- s, null: stable, or none known
            ways TEXT NOT NULL,                -- JSON: [[state of the daughter, share of the decays], ...]
            gammas TEXT NOT NULL,              -- JSON: [[keV, photons per 100 decays], ...], the strongest first
            positrons REAL NOT NULL,           -- share of the decays that are beta-plus
            isomer TEXT                        -- JSON: [name, half-life in s] of an isomer a neutron may make as well
        ) WITHOUT ROWID;
    """)
    a.executemany("INSERT INTO activity_reaction VALUES (?, ?, ?, ?, ?, ?, ?)", reactions)
    a.executemany("INSERT INTO activity_state VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)", states.values())
    version = dict(n.execute("SELECT name, version FROM source").fetchall())
    a.executemany("INSERT INTO activity_info VALUES (?, ?)", [("lib81", version["lib81"]), ("others", json.dumps([o for o in OTHERS if state(o) in states]))])
    a.commit()
    print(len(jobs), "isotopes,", len(reactions), "reactions,", len(states), "states")


if __name__ == "__main__":
    main(*sys.argv[1:])
