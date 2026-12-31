"""Build the table capture_continuum: the γ rays of a capture on ¹⁵⁵Gd and ¹⁵⁷Gd that no list has, by a statistical model.

    python3 -I tools/continuum.py <nuclear.sqlite> <apps.sqlite>       (python -m playground.build apps neutron-captures)

A capture leaves gadolinium at about 8 MeV, among levels that lie electronvolts apart. It falls through them by γ rays too many
and too weak to be listed: the lists hold a quarter of the energy. Their spectrum follows from the density of the levels and the
strength of γ rays at each energy (Fermi's golden rule), as in the model of the ANNRI group, here with spins and parities.

  levels     below CUT, ENSDF's adopted ones with their own ways down. Above, a constant temperature: it starts from the
             number of levels below CUT and meets the spacing of the neutron resonances (n_TOF, arXiv:1805.04149) at the
             separation energy. Spins by a cut-off of 0.98 A^0.29, both parities alike
  strengths  E1 and M1 as standard Lorentzians, of the giant resonances in arXiv:1809.02664 Table 6 (¹⁵⁸Gd) and
             arXiv:1907.00788 Table 4 (¹⁵⁶Gd, and the M1 one for both)
  the start  the capture state is 2⁻. The first γ rays that are listed are taken as listed; the rest go to the levels above CUT

Kept are EVENTS whole captures drawn by the same chances, for what a detector sees of one, and the spectrum of what leaves a level above CUT, but for the listed first ones, scaled so that it, the listed lines
and the conversion electrons come to the energy of a capture (by 0.96 and 0.95). What the model was not told, and its answer beside
the measurement, goes into `facts` for tools/check.mjs: the γ rays from the levels below CUT, and the radiative width of the resonances.
"""
import json
import math
import re
import sqlite3
import sys

import numpy as np
from playground import response

PER = 8.674e-8                                          # 1/(3 (πħc)²), per mb and MeV²
M1 = [(2.03, 7.62, 4.0)]                                # mb, MeV, MeV
CUT, STEP, SPINS = 2.0, 0.025, 12                       # MeV, MeV, spins 0 to 11
WIDE, FINE = 0.1, 0.005                                 # MeV: the bins that are kept, and those it is summed in
EVENTS = 6000                                           # whole captures
# what each needs beside the site's databases: the spacing of its resonances in eV and their mean radiative width in meV with
# uncertainties, the E1 resonances, and for ¹⁵⁵Gd two of its lines in barns per atom of the element (IAEA), as in core.js
CASES = {
    "157Gd": {"spacing": 4.8, "width": (101.1, 2.0), "e1": [(249, 14.9, 3.8), (165, 11.7, 2.6), (3.0, 6.4, 1.5), (0.35, 3.1, 1.0)]},
    "155Gd": {"spacing": 1.6, "width": (106.8, 1.4), "e1": [(242, 15.2, 3.6), (180, 11.2, 2.6), (2.0, 6.0, 2.0), (0.4, 3.0, 1.0)], "lines": [(88.97, 1380, 40), (199.219, 2020, 60)]},
}


def strength(e, resonances):
    """Of a γ ray of that many MeV, times E³."""
    return PER * sum(s * e * g * g / ((e * e - r * r) ** 2 + (e * g) ** 2) for s, r, g in resonances) * e ** 3


def spin(text, rng):
    """(J, parity) of a level, the first ENSDF names; where it names none, one at random."""
    j, sign = re.search(r"\d+", text or ""), re.search(r"[+-]", text or "")
    return int(j[0]) if j else int(rng.integers(1, 5)), (1 if sign[0] == "+" else 0) if sign else int(rng.integers(0, 2))


def lines(n, target, case):
    """The listed γ rays as (MeV, per capture, 1 if it is a first one), and what a listed intensity is per capture."""
    d = n.execute("""SELECT d.id, d.nr, d.cross_section, d.file_name, i.abundance FROM capgam_dataset d JOIN nist_isotope i ON 1000 * i.z + i.a = d.target_id
                     WHERE d.target_id = ? ORDER BY (SELECT count(*) FROM capgam_gamma g WHERE g.dataset_id = d.id) DESC""", (target,)).fetchone()
    rows = n.execute("SELECT energy, original, is_primary FROM capgam_gamma WHERE dataset_id = ? AND original > 0", (d["id"],)).fetchall()
    if d["nr"] is not None:
        scale = d["nr"] / 100
    else:
        each = [(b / d["abundance"] / d["cross_section"] / min(rows, key=lambda r: abs(r["energy"] - e))["original"], (b / u) ** 2) for e, b, u in case["lines"]]
        scale = sum(w / f for f, w in each) / sum(w / f / f for f, w in each)
    return [(r["energy"] / 1000, r["original"] * scale, r["is_primary"]) for r in rows], scale, d["file_name"]


def cascade(n, a, target, case):
    rng, product = np.random.default_rng(1), target + 1
    mass = {r["a"]: r["mass"] for r in n.execute("SELECT a, mass FROM nist_isotope WHERE z = ?", (target // 1000,))}
    sn = (mass[target % 1000] + 1.00866491595 - mass[product % 1000]) * 931.49410242
    listed, scale, file = lines(n, target, case)

    # the levels below the cut, and the density above it
    adopted = n.execute("SELECT id FROM ensdf_dataset WHERE nuclide_id = ? AND kind = 'adopted'", (product,)).fetchone()["id"]
    levels, place, _, ways = response.ladder(n, adopted)
    text = {place[r["id"]]: r["spin_parity"] for r in n.execute("SELECT id, spin_parity FROM ensdf_level WHERE dataset_id = ?", (adopted,)) if r["id"] in place}
    low = [k for k, lv in enumerate(levels) if lv["e"] < 1000 * CUT]
    at, LE = {k: i for i, k in enumerate(low)}, np.array([levels[k]["e"] / 1000 for k in low])
    LJ, LP = (np.array(x) for x in zip(*(spin(text.get(k), rng) for k in low)))
    cutoff = 2 * (0.98 * (product % 1000) ** 0.29) ** 2
    share = np.array([math.exp(-j * j / cutoff) - math.exp(-(j + 1) ** 2 / cutoff) for j in range(SPINS)])
    there = 1e6 / case["spacing"] / (0.5 * (share[1] + share[2]))        # levels a MeV at the separation energy: the resonances are 1⁻ and 2⁻
    cold, hot = 0.3, 1.2
    for _ in range(60):
        T = (cold + hot) / 2
        cold, hot = (T, hot) if math.log(len(low) / T) + (sn - CUT) / T > math.log(there) else (cold, T)
    bins = int(round((sn - CUT) / STEP))
    E = CUT + (np.arange(bins) + 0.5) * STEP
    dens = (len(low) / T * np.exp((E - CUT) / T) * STEP)[:, None, None] * 0.5 * share[None, :, None] * np.ones((1, 1, 2))

    def down(e, j, p, top):
        """The strengths of the ways down: to the levels in the bins below `top`, by spin and parity, and to the known ones."""
        g, up = e - E[:top], np.zeros((top, SPINS, 2))
        electric, magnetic = strength(g, case["e1"]), strength(g, M1)
        for k in range(max(0, j - 1), min(SPINS, j + 2)):
            if j or k:
                up[:, k, 1 - p], up[:, k, p] = dens[:top, k, 1 - p] * electric, dens[:top, k, p] * magnetic
        g = np.maximum(e - LE, 0.01)
        to = np.where((e - LE > 0.05) & (abs(LJ - j) <= 1) & (LJ + j > 0), np.where(LP != p, strength(g, case["e1"]), strength(g, M1)), 0)
        if up.sum() + to.sum() == 0:                    # nothing a dipole reaches: the nearest spin
            to = np.where(e > LE, np.exp(-abs(LJ - j)), 0)
        return up, to

    curve, fed, pop = np.zeros(int(12 / FINE)), np.zeros(len(low)), np.zeros((bins, SPINS, 2))
    put = lambda energy, w: np.add.at(curve, (np.asarray(energy) / FINE).astype(int), w)
    first = 0.0
    for e, i, primary in listed:
        if primary:
            first += i
            if sn - e < CUT:
                fed[np.argmin(abs(LE - sn + e))] += i
            else:
                pop[min(bins - 1, int((sn - e - CUT) / STEP)), 1:4, 1] += i / 3
    up, to = down(sn, 2, 0, bins)
    width = (up.sum() + to.sum()) / (there * 0.5 * share[2]) * 1e9
    up *= (1 - first) / up.sum()
    pop += up
    put(sn - E, up.sum(axis=(1, 2)))
    photons = 1.0
    for b in range(bins - 1, -1, -1):
        for j in range(SPINS):
            for p in (0, 1):
                if (x := pop[b, j, p]) > 1e-9:
                    up, to = down(E[b], j, p, b)
                    x /= up.sum() + to.sum()
                    pop[:b] += up * x
                    fed += to * x
                    put(E[b] - E[:b], up.sum(axis=(1, 2)) * x)
                    put(np.maximum(E[b] - LE, 0), to * x)
                    photons += pop[b, j, p]
    ground = fed[0]

    # below the cut, by ENSDF's ways: what the model says of lines it was not told
    known, electrons, falls = {}, 0.0, {}
    for i in np.argsort(-LE):
        if not i or not fed[i]:
            continue
        go = [(at[t], e, r, cc or 0) for t, e, r, cc in ways[low[i]] if t in at and r] or [(m, 1000 * (LE[i] - LE[m]), math.exp(-abs(int(LJ[m] - LJ[i]))) * (LE[i] - LE[m]) ** 3, 0) for m in range(len(low)) if LE[m] < LE[i] - 0.02]
        whole = sum(r * (1 + cc) for _, _, r, cc in go)
        falls[int(i)] = go, np.cumsum([r * (1 + cc) / whole for _, _, r, cc in go])
        for m, e, r, cc in go:
            x = fed[i] * r / whole
            fed[m] += x * (1 + cc)
            electrons += x * cc * e / 1000
            photons += x
            known[e] = known.get(e, 0) + x
    seen = sorted(((100 * i, 1000 * e, 100 * sum(x for q, x in known.items() if abs(q - 1000 * e) < 0.6)) for e, i, primary in listed if not primary), reverse=True)[:8]

    # listed lines from levels above the cut are in the curve as well
    twice = scale * sum(r["ri"] * r["share"] * float(r["energy_text"].split()[0]) / 1000 for r in a.execute("""SELECT g.* FROM capture_skyline_gamma g JOIN capture_skyline_level l ON l.file = g.file AND l.idx = g.from_level
        JOIN capture_skyline_scheme s ON s.file = g.file WHERE g.file = ? AND g.ri > 0 AND l.energy > ? AND g.from_level <> s.cap""", (file, 1000 * CUT)))
    carried, held = (curve * (np.arange(len(curve)) + 0.5) * FINE).sum(), sum(e * i for e, i, _ in listed)
    factor = (sn - electrons - held) / (carried - twice)
    kept = 100 * factor * curve[:len(curve) // 20 * 20].reshape(-1, round(WIDE / FINE)).sum(axis=1)
    kept = kept[:np.flatnonzero(kept > 1e-6)[-1] + 1]
    facts = {"factor": round(float(factor), 3), "photons": round(float(photons), 2), "ground": round(100 * float(ground), 1), "width": [round(float(width)), *case["width"]], "temperature": round(T, 3),
             "listed": round(held, 3), "electrons": round(float(electrons), 3), "separation": round(sn, 4), "lines": [[round(e, 1), round(i, 2), round(float(m), 2)] for i, e, m in seen]}

    # whole captures: keV of each γ ray in turn, negative for a conversion electron
    primaries = [(e, i) for e, i, primary in listed if primary]
    chance, up, to = np.cumsum([i for _, i in primaries]), *down(sn, 2, 0, bins)
    start = np.cumsum(up.ravel()) / up.sum()
    pick = lambda c: int(np.searchsorted(c, rng.random() * c[-1]))
    events = []
    for _ in range(EVENTS):
        out, e, known_level = [], sn, None
        if (u := rng.random()) < first:
            gamma = primaries[min(len(primaries) - 1, int(np.searchsorted(chance, u)))][0]
            out.append(gamma)
            e -= gamma
            j, p = int(rng.integers(1, 4)), 1
            if e < CUT:
                known_level = int(np.argmin(abs(LE - e)))
        else:
            b, j, p = np.unravel_index(min(up.size - 1, int(np.searchsorted(start, rng.random()))), up.shape)
            to_e = CUT + (b + rng.random()) * STEP
            out.append(e - to_e)
            e = to_e
        while known_level is None:
            b = min(bins - 1, int((e - CUT) / STEP))
            ways_up, ways_to = down(e, int(j), int(p), b)
            if rng.random() * (ways_up.sum() + ways_to.sum()) < ways_up.sum():
                b, j, p = np.unravel_index(pick(np.cumsum(ways_up.ravel())), ways_up.shape)
                to_e = CUT + (b + rng.random()) * STEP
            else:
                known_level = pick(np.cumsum(ways_to))
                to_e = LE[known_level]
            out.append(e - to_e)
            e = to_e
        while known_level:
            go, c = falls.get(known_level, ([(0, 1000 * LE[known_level], 1, 0)], np.array([1.0])))
            m, gamma, _, cc = go[min(len(go) - 1, pick(c))]
            out.append(gamma / 1000 * (-1 if rng.random() > 1 / (1 + cc) else 1))
            known_level = m
        events.append([round(1000 * x) for x in out if abs(x) > 0.0005])
    facts["events"] = {"mean": round(sum(abs(x) for v in events for x in v) / EVENTS / 1000, 3), "photons": round(sum(x > 0 for v in events for x in v) / EVENTS, 2)}
    return [float(f"{x:.4g}") for x in kept], facts, events


def main(nuclear, appdata):
    n, a = sqlite3.connect(nuclear), sqlite3.connect(appdata)
    n.row_factory = a.row_factory = sqlite3.Row
    a.executescript("""
        DROP TABLE IF EXISTS capture_continuum;
        CREATE TABLE capture_continuum (       -- the gamma rays of a capture that no list has, by the model of apps/neutron-captures/tools/continuum.py
            target TEXT PRIMARY KEY,           -- 157Gd
            step REAL NOT NULL,                -- MeV: the width of the bins, from 0 on
            bins TEXT NOT NULL,                -- JSON: photons per 100 captures in each
            facts TEXT NOT NULL,               -- JSON: photons a capture, what it was scaled by, and what it says beside measurements
            events TEXT NOT NULL               -- JSON: whole captures, each its gamma rays in keV one after another, negative for a conversion electron
        ) WITHOUT ROWID;
    """)
    for name, case in CASES.items():
        bins, facts, events = cascade(n, a, 64000 + int(name[:3]), case)
        a.execute("INSERT INTO capture_continuum VALUES (?, ?, ?, ?, ?)", (name, WIDE, json.dumps(bins), json.dumps(facts), json.dumps(events, separators=(",", ":"))))
        print(name, facts)
    a.commit()


if __name__ == "__main__":
    main(*sys.argv[1:])
