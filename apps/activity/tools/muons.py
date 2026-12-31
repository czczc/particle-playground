"""Build the playground's tables activity_muon, activity_site and activity_branch: what cosmic-ray muons make inside
underground detectors, and the energy its decays give.

    python3 -I tools/muons.py <nuclear.sqlite> <apps.sqlite>       (the second step of python -m playground.build apps activity)

The rates are typed from the papers named here. Each stands with the muon flux and mean energy it was found at, so that the
page can carry it to another laboratory by the ratio of the fluxes and a power of the ratio of the energies. Half-lives,
decay modes and Q values are Decay Chains' (NuDat). The branches are ENSDF's.

    kamland    arXiv:0907.0066, Table V, and the powers of the energy of its Table IV
    dayabay    arXiv:2402.05383, its measurement of ⁸He, and its fit of the ⁹Li yields of Double Chooz (arXiv:1802.08048),
               RENO (arXiv:2204.09215), KamLAND, Borexino and its own
    zen        KamLAND-Zen, arXiv:2301.09307, Table VIII
    borexino   arXiv:1304.7381, Table 4
    superk     arXiv:1509.08168, Table II
    li         Li and Beacom, arXiv:1402.4687, Table I (FLUKA)
    zhu        Zhu, Li and Beacom, arXiv:1811.07912, Table I (FLUKA)
    exo        EXO-200, arXiv:1512.06835, Table 6 (FLUKA) and the fit of its veto-tagged data
    gerda      Wiesinger, Pandola and Schönert, arXiv:1802.05040 (Geant4)
"""
import json, sqlite3, sys
from playground import response

DAY, YEAR = 86400.0, 365.25
KAMIOKA = 5.37 / 3600 / 1e4                                          # KamLAND's flux, muons per cm² and s
# Muon flux per cm² and s, mean energy in GeV, and where they are from. The fluxes are measured but for JUNO and
# Hyper-Kamiokande, the energies simulated. Only places where a detector runs or could be built: Double Chooz, RENO and Daya Bay
# serve for how the yields change with the energy, and stand in tools/check.mjs. "mh": the mean energy is by Mei and Hime (astro-ph/0512125), its Table II or its equation 9
SITES = [
    ("hyperk", "Hyper-Kamiokande", 7.55e-7, 203, "arXiv:1805.04163, simulated"),
    ("wipp", "WIPP", 4.07e-7, 184, "arXiv:1512.06835, energy mh"),
    ("juno", "JUNO", 4.0e-7, 207, "arXiv:2104.02565, simulated"),
    ("kamioka", "Kamioka", KAMIOKA, 260, "arXiv:0907.0066"),
    ("boulby", "Boulby", 4.09e-8, 264, "mh"),
    ("lngs", "Gran Sasso", 3.41e-8, 283, "arXiv:1304.7381"),
    ("modane", "Modane", 5.47e-9, 317, "mh"),
    ("surf", "SURF, 4850 ft", 5.31e-9, 283, "arXiv:1602.07742, energy arXiv:1811.07912"),
    ("jinping", "Jinping", 3.53e-10, 340, "arXiv:2007.15925"),
    ("snolab", "SNOLAB", 3.31e-10, 356, "arXiv:0902.2776, energy mh"),
]
POWER = 0.77                                                         # of the energy, where a nuclide has none of its own: neutrons in arXiv:1711.00588
# nuclide: (yield in 1e-7 per muon and g/cm², its uncertainty, power of the energy, Borexino's yield)
KAMLAND = {"12B": (42.9, 3.3, 0.828, "56 ± 3"), "12N": (1.8, 0.4, 0.921, "< 1.1"), "8Li": (12.2, 2.6, 0.821, "7 ± 7"), "8B": (8.4, 2.4, 0.804, "14 ± 6"), "9C": (3.0, 1.2, 0.772, "< 16"),
           "11C": (866, 153, 0.703, "886 ± 115"), "10C": (16.5, 1.9, 0.810, "18 ± 5"), "11Be": (1.1, 0.2, 0.753, "< 7.0")}
SUPERK = {"12B": (19.8, 1.0), "12N": (2.8, 0.14), "16N": (39.7, 4.3), "9Li": (0.9, 0.42), "8Li": (8.3, 0.42)}         # per kt and day; its 8Li is 8Li and 8B together
LI = {"15O": 351, "11C": 105, "14C": 64, "10Be": 24, "13N": 19, "14O": 13, "10C": 7.6, "13B": 1.9, "9C": 0.89, "15C": 0.82, "11Be": 0.81, "17N": 0.59, "13O": 0.26, "8He": 0.23, "12Be": 0.10}
BELOW = {"11Be": "< 10.0", "15C": "< 3.9"}                           # Super-Kamiokande's limits on the yields, 90%
ZHU = {"8B": 0.32, "9C": 0.032, "18N": 0.034, "9Li": 0.99, "8Li": 4.8, "11Be": 0.34, "8He": 0.25, "16N": 1.6, "15C": 0.41, "26Na": 0.38, "27Na": 0.072, "17N": 0.45, "30Al": 1.4, "23F": 0.041, "16C": 0.072, "31Al": 0.33, "29Mg": 0.062,
       "40Cl": 27, "20F": 2.0, "34P": 12, "38Cl": 110, "14B": 0.038, "11Li": 0.048, "12N": 0.022, "13B": 0.75, "12B": 1.9, "32Al": 0.027, "12Be": 0.12, "41Ar": 1600, "39Ar": 1200, "39Cl": 150, "36Cl": 110, "35S": 82, "37Ar": 100, "32P": 34, "33P": 34}      # per 10 kt and day
EXO = {"135Xe": 1060, "134I": 20.4, "132I": 22.2, "130I": 21.6, "135I": 21.6, "124I": 8.4, "120I": 2.8, "136I": 1.7, "121Xe": 1.0, "8Li": 1.1}      # a year in 168.6 kg
UNIT = "× 10⁻⁷ per muon and g/cm²"


def rows():
    """(medium, nuclide, rate per kt and day, uncertainty or None, flux and energy it was found at, power, measured, source, as published, another measurement)"""
    per = lambda flux: flux * DAY * 1e9 * 1e-7                       # a yield of 1e-7 per muon and g/cm², as a rate per kt and day
    for k, (y, u, p, other) in KAMLAND.items():
        yield "ls", k, y * per(KAMIOKA), u * per(KAMIOKA), KAMIOKA, 260, p, 1, "kamland", f"{y} ± {u} {UNIT}", f"Borexino, {other}"
    # 0.33e-8 E^0.76 and 0.0214e-8 E^0.65, E in GeV. The errors that Daya Bay gives for a fit's two numbers go together, by how much
    # it does not say: a repeat of the ⁹Li fit gives 6% at 260 GeV. ⁸He stands on Daya Bay's deepest hall
    yield "ls", "9Li", 3.3e-2 * 260 ** 0.76 * per(KAMIOKA), 0.06 * 3.3e-2 * 260 ** 0.76 * per(KAMIOKA), KAMIOKA, 260, 0.76, 1, "joint", "0.33 × 10⁻⁸ E⁰·⁷⁶ per muon and g/cm², E in GeV", "KamLAND alone, 2.2 ± 0.2 × 10⁻⁷"
    yield "ls", "8He", 2.14e-3 * 143 ** 0.65 * per(KAMIOKA), 7.6e-3 * per(KAMIOKA), KAMIOKA, 143, 0.65, 1, "dayabay", "0.0214 × 10⁻⁸ E⁰·⁶⁵ per muon and g/cm², E in GeV", "KamLAND, 0.7 ± 0.4 × 10⁻⁷"
    yield "ls", "6He", 11, 1.5, KAMIOKA, 260, 0.818, 1, "zen", "11 +2 −1 per kt and day", "Borexino, 38 ± 15 × 10⁻⁷"
    yield "ls", "7Be", 107 * per(KAMIOKA), 21 * per(KAMIOKA), KAMIOKA, 260, 0.684, 1, "cern", f"107 ± 21 {UNIT}, scaled from a muon beam", None
    for k, (r, u) in SUPERK.items():
        yield "water", k, r, u, KAMIOKA, 260, POWER, 1, "superk", f"{r} ± {u:.2g} per kt and day", None
    for k, y in LI.items():
        yield "water", k, y * per(KAMIOKA), None, KAMIOKA, 271, POWER, 0, "li", f"{y} {UNIT}", f"Super-Kamiokande, {BELOW[k]}" if k in BELOW else None
    for k, r in ZHU.items():
        yield "argon", k, r / 10, None, 5.66e-9, 283, POWER, 0, "zhu", f"{r} per 10 kt and day at SURF", None
    kt = 1e6 / 168.6 / YEAR                                          # a year in EXO-200's 168.6 kg, as a rate per kt and day
    yield "xenon", "137Xe", 374 * kt, 114 * kt, 4.07e-7, 184, POWER, 1, "exo", "374 +135 −93 a year in 169 kg", None
    for k, r in EXO.items():
        yield "xenon", k, r * kt, None, 4.07e-7, 184, POWER, 0, "exo", f"{r} a year in 169 kg", None
    for k in ("77Ge", "77m1Ge"):                                     # half of the 0.21 ± 0.01 captures each
        yield "germanium", k, 0.105e6 / YEAR, None, 1.25 / 3600 / 1e4, 283, POWER, 0, "gerda", "half of 0.21 per kg and year", None


def main(nuclear, appdata):
    n, a = sqlite3.connect(nuclear), sqlite3.connect(appdata)
    n.row_factory = a.row_factory = sqlite3.Row
    number = {r["symbol"]: r["z"] for r in a.execute("SELECT z, symbol FROM chart_of_nuclides_element")}

    def parts(name):
        """Z, A and the number of the isomer, 0 for the ground state."""
        mass, sym = name.rstrip("ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz"), name.lstrip("0123456789m")
        A, _, k = mass.partition("m")
        return number[sym], int(A), int(k or 0)

    def branches(name, q):
        """[[share of the decays, the β's largest energy in MeV or 0, MeV of γ rays beside it, n of an n-th unique forbidden β], ...].
        The energy of a level that breaks up goes to neutrons, protons and α particles, which give little light, and is left out."""
        z, A, k = parts(name)
        r = a.execute("SELECT * FROM decay_chains_nuclide WHERE z = ? AND n = ?", (z, A - z)).fetchone()
        iso = json.loads(r["iso"])[k - 1] if k else None
        share = {m[0]: m[1] for m in (iso[4] if k else json.loads(r["modes"])) if m[1]}
        mode = "B-" if "B-" in share else "EC"
        d = response.dataset(n, 1000 * z + A, mode, iso[0] if k else 0)
        way = d and response.decay(n, d, mode) or {"feed": [[0, 1, 1 if mode == "EC" else 0, 0]], "levels": [[0]]}
        daughter = 1000 * (z + (1 if mode == "B-" else -1)) + A
        v = {x["quantity"]: x["value"] for x in n.execute("SELECT quantity, value FROM nuclide_value WHERE nuclide_id = ?", (daughter,))}
        loose = v.get("separationEnergies.neutronSeparationEnergy", 1e9)
        if z <= 9:                                                   # no Coulomb barrier to speak of
            loose = min(loose, v.get("separationEnergies.protonSeparationEnergy", 1e9), *(-x for x in [v.get("qValues.alpha", -1e9)]))
        whole, turned = sum(f[1] for f in way["feed"]), share.get("IT", 0) / 100
        out = [[turned, 0, iso[0] / 1000, 0]] if turned else []
        for i, much, plus, unique in way["feed"]:
            e, part = way["levels"][i][0] / 1000, much / whole * (1 - turned)
            seen = 0 if 1000 * e > loose else e
            if mode == "B-":
                out.append([part, q - e, seen, unique])
            else:
                if plus and q - e > 1.022:
                    out.append([part * plus, q - e - 1.022, seen + 1.022, unique])
                if plus < 1 or q - e <= 1.022:
                    out.append([part * (1 - plus if q - e > 1.022 else 1), 0, seen, 0])
        return [[float(f"{x:.5g}") for x in b[:3]] + [b[3]] for b in out if b[0] > 1e-5 and (b[1] > 0 or mode == "EC" or not b[1])]

    def decay(name):
        """Half-life in s, the Q value in MeV of the likeliest kind of decay, its modes, share with a neutron."""
        z, A, k = parts(name)
        r = a.execute("SELECT * FROM decay_chains_nuclide WHERE z = ? AND n = ?", (z, A - z)).fetchone()
        iso = json.loads(r["iso"])[k - 1] if k else None
        life, modes = (iso[3], iso[4]) if k else (r["lt"], json.loads(r["modes"]))
        share = {m[0]: m[1] for m in modes if m[1]}
        kind = "B-" if "B-" in share else "EC"
        q = (r["qb"] if kind == "B-" else r["qec"]) + (iso[0] if k else 0)
        plus = kind == "EC" and q > 1022.0
        return 10 ** life, q / 1000, "β⁻" if kind == "B-" else "β⁺" if plus else "EC", sum(v for m, v in share.items() if m in ("B-n", "B-2n")) / 100

    a.executescript("""
        DROP TABLE IF EXISTS activity_muon; DROP TABLE IF EXISTS activity_site; DROP TABLE IF EXISTS activity_branch;
        CREATE TABLE activity_branch (         -- how each of them decays
            name TEXT PRIMARY KEY,
            z INTEGER NOT NULL,                -- of the daughter, negative for beta-plus
            branches TEXT NOT NULL             -- JSON: [[share, the beta's largest energy in MeV or 0, MeV beside it, n of an n-th unique forbidden beta], ...]
        ) WITHOUT ROWID;
        CREATE TABLE activity_site (
            key TEXT PRIMARY KEY, name TEXT NOT NULL,
            flux REAL NOT NULL,                -- muons per cm2 and s
            energy REAL NOT NULL,              -- their mean energy, GeV
            source TEXT NOT NULL
        );
        CREATE TABLE activity_muon (           -- what muons make in a detector
            medium TEXT NOT NULL,              -- ls: liquid scintillator, water, argon, xenon, germanium
            name TEXT NOT NULL,                -- 9Li
            rate REAL NOT NULL,                -- atoms per kt and day, at this flux and energy
            spread REAL,                       -- its uncertainty, null for a calculation
            flux REAL NOT NULL, energy REAL NOT NULL,
            power REAL NOT NULL,               -- of the energy the rate grows with
            measured INTEGER NOT NULL, source TEXT NOT NULL, published TEXT NOT NULL,
            other TEXT,                        -- another measurement of the same
            half_life REAL NOT NULL,           -- s
            q REAL NOT NULL,                   -- MeV
            kind TEXT NOT NULL,                -- β⁻, β⁺ or EC
            neutron REAL NOT NULL,             -- share of the decays that give a neutron
            PRIMARY KEY (medium, name)
        ) WITHOUT ROWID;
    """)
    a.executemany("INSERT INTO activity_site VALUES (?, ?, ?, ?, ?)", SITES)
    made = [(*r, *(float(f"{x:.5g}") if isinstance(x, float) else x for x in decay(r[1]))) for r in rows()]
    a.executemany(f"INSERT INTO activity_muon VALUES ({', '.join('?' * 15)})", [(m, k, float(f"{r:.4g}"), s and float(f"{s:.3g}"), *rest) for m, k, r, s, *rest in made])
    for name, (q, kind) in {r[1]: (r[12], r[13]) for r in made}.items():
        z = parts(name)[0]
        a.execute("INSERT INTO activity_branch VALUES (?, ?, ?)", (name, z + 1 if kind == "β⁻" else 1 - z, json.dumps(branches(name, q))))
    a.commit()
    print(len(SITES), "laboratories,", len(made), "rates")


if __name__ == "__main__":
    main(*sys.argv[1:])
