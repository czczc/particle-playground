"""How far particles go in a material: charged particles until they stop, photons and neutrons between two collisions.

The charged-particle part is that of the Stopping Power app (apps/stopping-power/core.js, which says where each formula
is from), for the few curves a material's page has: D. E. Groom, N. V. Mokhov and S. I. Striganov, Atomic Data and
Nuclear Data Tables 78, 183 (2001), "GMS" below. Energies are in MeV, lengths in g/cm2, unless a name says otherwise."""
import json
import math
import sqlite3
from array import array
from bisect import bisect_right
from functools import lru_cache
from itertools import groupby

K = 0.307075                # MeV mol-1 cm2: 4 pi N_A r_e^2 m_e c^2 (PDG)
ALPHA = 1 / 137.035999084
ME = 0.51099895069          # MeV
AVOGADRO = 0.602214076      # per mole, times the barn in cm2
PLASMA = 28.816             # eV: the plasma energy is this times sqrt(density <Z/A>)
SLOWEST = 0.13              # the lowest beta gamma of a heavy particle the formula is used for
THERMAL = 0.0253            # eV
SCATTER = math.sqrt(4 * math.pi / ALPHA) * ME      # MeV: 21.2, the energy of multiple scattering in the Moliere radius


# ---- charged particles ----

def constructed(i_ev: float, density: float, z_over_a: float, gas: bool) -> dict:
    """The density effect by Sternheimer and Peierls' recipe (GMS Eqs. A.4 to A.6), for a material without a fit."""
    c = 2 * math.log(i_ev / (PLASMA * math.sqrt(density * z_over_a))) + 1
    if gas:
        x1 = 4 if c < 12.25 else 5
        x0 = 1.6 if c < 10 else 1.7 if c < 10.5 else 1.8 if c < 11 else 1.9 if c < 11.5 else 2 if c < 13.804 else 0.326 * c - 2.5
    else:
        x1 = 2 if i_ev < 100 else 3
        x0 = (0.2 if c < 3.681 else 0.326 * c - 1) if i_ev < 100 else (0.2 if c < 5.215 else 0.326 * c - 1.5)
    return {"cbar": c, "x0": x0, "x1": x1, "a": (c - 2 * math.log(10) * x0) / (x1 - x0) ** 3, "k": 3, "delta0": 0}


def fitted(m: dict) -> dict:
    """A material's density-effect parameters at its density."""
    if not m["cbar"]:
        return constructed(m["i_ev"], m["density"], m["z_over_a"], m["state"] == "gas")
    fit = {k: m[k] for k in ("cbar", "x0", "x1", "a", "k", "delta0")}
    r = m["density"] / m["density_fit"] if m["density_fit"] else 1
    return fit | {"cbar": fit["cbar"] - math.log(r), "x0": fit["x0"] - math.log10(r) / 2, "x1": fit["x1"] - math.log10(r) / 2}      # GMS Eq. A.8


def density_effect(f: dict, bg: float) -> float:
    x = math.log10(bg)
    if x < f["x0"]:
        return f["delta0"] * 10 ** (2 * (x - f["x0"]))
    return 2 * math.log(10) * x - f["cbar"] + (f["a"] * (f["x1"] - x) ** f["k"] if x < f["x1"] else 0)


def shell(i: float, bg: float) -> float:
    """GMS Eq. 9; i in eV."""
    e2 = bg ** -2
    return ((0.422377 * e2 + 0.0304043 * e2 ** 2 - 0.00038106 * e2 ** 3) * 1e-6 * i ** 2
            + (3.858019 * e2 - 0.1667989 * e2 ** 2 + 0.00157955 * e2 ** 3) * 1e-9 * i ** 3)


def electronic(m: dict, t: float, mass: float | None = None) -> float:
    """The mean loss to the material's electrons, MeV cm2/g: of an electron, or of a heavy particle of charge one and
    this mass. `m`: a material with its `fit` and, for an element, its `z`."""
    g = 1 + t / (mass or ME)
    bg2 = g * g - 1
    b2, i, d = bg2 / (g * g), m["i_ev"] * 1e-6, density_effect(m["fit"], math.sqrt(bg2))
    if mass is None:                                                            # Moller, ICRU Report 37
        return K / 2 * m["z_over_a"] / b2 * (math.log(ME * bg2 * ME * (g - 1) / 2 / i ** 2) + (1 - b2)
                                             - (2 * g - 1) / g ** 2 * math.log(2) + ((g - 1) / g) ** 2 / 8 - d)
    largest = 2 * ME * bg2 / (1 + 2 * g * ME / mass + (ME / mass) ** 2)
    bracket = math.log(2 * ME * bg2 * largest / i ** 2) / 2 - b2 - d / 2        # GMS Eq. 15
    if m["z"]:
        bracket -= shell(m["i_ev"], math.sqrt(bg2)) / m["z"]
    return K * m["z_over_a"] / b2 * bracket


def between(xs, ys, x: float) -> float:
    """Along straight lines between points."""
    k = min(max(bisect_right(xs, x), 1), len(xs) - 1)
    f = min(1, max(0, (x - xs[k - 1]) / (xs[k] - xs[k - 1])))
    return ys[k - 1] + f * (ys[k] - ys[k - 1])


@lru_cache
def radiated(con_path: str) -> tuple:
    """Seltzer and Berger's bremsstrahlung loss as the Stopping Power app has it: ln t, and per Z the loss over the
    total energy at each t."""
    con = sqlite3.connect(f"file:{con_path}?mode=ro", uri=True)
    rows = con.execute("SELECT z, t, loss FROM stopping_power_brems ORDER BY z, t").fetchall()
    con.close()
    by = {z: list(g) for z, g in groupby(rows, lambda r: r[0])}
    return [math.log(r[1]) for r in by[1]], {z: [r[2] / (r[1] + ME) for r in g] for z, g in by.items()}


def ranges(loss, t0: float, t1: float, steps: int = 24) -> list[tuple[float, float]]:
    """[(kinetic energy, range)] from t0 to t1, by continuous slowing down. Below t0 the loss is taken to keep the power
    law in energy it has there."""
    n = max(1, round(steps * math.log10(t1 / t0)))
    h = math.log(t1 / t0) / n
    f = lambda u: math.exp(u) / loss(math.exp(u))
    slope = -math.log(loss(t0 * 1.02) / loss(t0)) / math.log(1.02)
    out, u = [(t0, t0 / ((1 + slope) * loss(t0)))], math.log(t0)
    for _ in range(n):
        out.append((math.exp(u + h), out[-1][1] + h / 6 * (f(u) + 4 * f(u + h / 2) + f(u + h))))
        u += h
    return out


def minimum(m: dict, mass: float) -> float:
    """The least loss to electrons of a heavy particle of charge one, MeV cm2/g."""
    lo, hi = math.log(mass * (math.sqrt(1 + SLOWEST ** 2) - 1)), math.log(1e6)
    for _ in range(80):
        a, b = lo + (hi - lo) / 3, hi - (hi - lo) / 3
        lo, hi = (lo, b) if electronic(m, math.exp(a), mass) < electronic(m, math.exp(b), mass) else (a, hi)
    return electronic(m, math.exp(lo), mass)


# ---- the radiation length ----

RADIATION_LOGS = {1: (5.31, 6.144), 2: (4.79, 5.621), 3: (4.74, 5.805), 4: (4.71, 5.924)}


def radiation_length(z: int, a: float) -> float:
    """Of an element, g/cm2: Y. S. Tsai's formula as the Review of Particle Physics gives it (Passage of Particles
    Through Matter), with L. Davies, H. Bethe and L. C. Maximon's Coulomb correction."""
    x = (ALPHA * z) ** 2
    f = x * (1 / (1 + x) + 0.20206 - 0.0369 * x + 0.0083 * x ** 2 - 0.002 * x ** 3)
    l1, l2 = RADIATION_LOGS.get(z) or (math.log(184.15 * z ** (-1 / 3)), math.log(1194 * z ** (-2 / 3)))
    return 716.408 * a / (z ** 2 * (l1 - f) + z * l2)


def critical_energy(m: dict, x0: float) -> float:
    """Of an electron, MeV, by Rossi's definition: where the loss to electrons over one radiation length is the energy."""
    lo, hi = 0.0, math.log(1000)
    for _ in range(50):
        mid = (lo + hi) / 2
        lo, hi = (mid, hi) if electronic(m, math.exp(mid)) * x0 > math.exp(mid) else (lo, mid)
    return math.exp(lo)


# ---- photons ----

PHOTON = ("coh", "inc", "pe", "pair")       # coherent and incoherent scattering, photoelectric absorption, pair production


def photon_tables(con: sqlite3.Connection, zs: list[int]) -> dict[int, dict]:
    """Per element: energies in MeV (an absorption edge twice) and barns per atom of each interaction, as logarithms."""
    out = {}
    for r in con.execute(f"SELECT z, e, {', '.join(PHOTON)} FROM shielding_photon WHERE z IN ({', '.join('?' * len(zs))})", zs):
        out[r["z"]] = {"e": [math.log(e * 1e-6) for e in json.loads(r["e"])]} | {k: [math.log(max(s, 1e-12)) for s in json.loads(r[k])] for k in PHOTON}
    return out


def attenuation(tables: dict[int, dict], parts: list[dict], e: float) -> dict[str, float]:
    """Of a photon, cm2/g by interaction. `parts`: the elements with `z`, atomic weight `a` and share of the mass `w`."""
    u = math.log(e)
    return {k: sum(AVOGADRO * p["w"] / p["a"] * math.exp(between(tables[p["z"]]["e"], tables[p["z"]][k], u)) for p in parts) for k in PHOTON}


# ---- neutrons ----

REACTIONS = ("el", "g", "x", "f", "n")      # elastic scattering; capture; other absorption; fission; every other reaction with a neutron out


def codes(blob: bytes | None) -> array | None:
    """Two bytes a point, 3200 x (log10 of barns + 12), 0 for none: as A Neutron in Matter packs them."""
    return None if blob is None else array("H", blob)


def neutron_tables(con: sqlite3.Connection, z: int) -> list[dict]:
    """The natural isotopes of an element: `a`, atom fraction `ab`, energies in eV and the packed cross sections."""
    return [{"a": r["a"], "ab": r["ab"] / 100, "E": array("f", r["E"])} | {k: codes(r[k]) for k in REACTIONS}
            for r in con.execute(f"SELECT a, ab, E, {', '.join(REACTIONS)} FROM neutron_in_matter_nuclide WHERE z = ? AND ab > 0 ORDER BY a", (z,))]


def barns(t: dict, reaction: str, e: float) -> float:
    """One nuclide's cross section at an energy in eV, along straight lines in log-log, 0 where it has none."""
    c = t[reaction]
    if c is None or not t["E"][0] <= e * 1.0001:
        return 0.0
    k = min(max(bisect_right(t["E"], e), 1), len(c) - 1)
    lo, hi = c[k - 1], c[k]
    if not lo or not hi:
        return 0.0 if not (hi if e >= t["E"][k] else lo) else 10 ** ((hi or lo) / 3200 - 12)
    f = min(1.0, max(0.0, math.log(e / t["E"][k - 1]) / math.log(t["E"][k] / t["E"][k - 1])))
    return 10 ** ((lo + f * (hi - lo)) / 3200 - 12)


TEN = [10 ** (k / 3200 - 12) for k in range(65536)]           # what the packed cross sections stand for


def add_along(xs, packed, grid: list[float], times: float, total: list[float]) -> None:
    """Adds a packed cross section, times a factor, at the rising energies of a grid: along straight lines in log-log
    between its own energies, nothing below the first of them."""
    k, last, log = 1, len(xs) - 1, math.log
    for i, g in enumerate(grid):
        while k < last and xs[k] < g:
            k += 1
        lo, hi = packed[k - 1], packed[k]
        if g < xs[k - 1]:
            continue
        if g >= xs[k]:
            total[i] += times * TEN[hi] if hi else 0
        elif lo and hi:
            total[i] += times * TEN[round(lo + (hi - lo) * log(g / xs[k - 1]) / log(xs[k] / xs[k - 1]))]
        elif lo and g == xs[k - 1]:
            total[i] += times * TEN[lo]


def codes_total(t: dict, k: int) -> float:
    """All of a nuclide's reactions together at its k-th energy, barns."""
    return sum(10 ** (t[r][k] / 3200 - 12) for r in REACTIONS if t[r] is not None and t[r][k])


def along(xs: list[float], ys: list[float], grid: list[float]) -> list[float]:
    """Values at the rising points of a grid, along straight lines in log-log between (x, y); the ends' beyond them."""
    lx, ly = [math.log(x) for x in xs], [math.log(max(y, 1e-12)) for y in ys]
    out, k, last = [], 1, len(xs) - 1
    for g in grid:
        while k < last and xs[k] < g:
            k += 1
        f = min(1.0, max(0.0, (math.log(g) - lx[k - 1]) / (lx[k] - lx[k - 1])))
        out.append(math.exp(ly[k - 1] + f * (ly[k] - ly[k - 1])))
    return out
