"""The map on the home page: the chart of nuclides as land, the apps as places on it, the particles as islands."""
import cmath
import json
import math
import sqlite3

from . import mixing
from .data import EDITION

# ---- the frame: one nuclide is one unit wide and one high; the page draws in the same numbers (static/home.js) ----

FRAME = {"n0": -6, "z1": 120.5, "w": 188, "h": 125}      # the left edge's N, the top edge's Z, and the size


def across(n: float) -> float:
    return round((n - FRAME["n0"]) / FRAME["w"] * 100, 3)


def down(z: float) -> float:
    return round((FRAME["z1"] - z) / FRAME["h"] * 100, 3)


# ---- the places ----

PLACES = [
    # (name, the nuclide's N and Z, the label's corner in N and Z, the side of its corner the label is on, apps)
    ("Gadolinium-157", 93, 64, 62, 69, "left", ["neutron-captures"]),
    ("Lead-208", 126, 82, 95, 88.5, "left", ["shielding"]),
    ("Iron-56", 30, 26, 24, 43, "left", ["activity"]),
    ("Germanium-76", 44, 32, 42, 55.5, "left", ["double-beta"]),
    ("Uranium-238", 146, 92, 156, 89, "right", ["decay-chains"]),
    ("Uranium-235", 143, 92, 122, 106, "left", ["reactor-antineutrinos"]),
    ("Caesium-137", 82, 55, 101, 57, "right", ["detector-response"]),
    ("Argon-40", 22, 18, 62, 24.5, "right", ["stopping-power", "neutrino-cross-sections"]),
    ("Nickel-78", 50, 28, 67, 36.5, "right", ["nuclide-trends"]),
    ("Hydrogen", 0, 1, 25, 7.5, "right", ["hadron-cross-sections"]),
    ("Lithium-7", 4, 3, 12.5, 25.5, "left", ["kinematics"]),
]
WHOLE = "chart-of-nuclides"                                                      # the app that is the map itself
ISLANDS = ["pdg-history"]                                                        # the apps on the particles

# An app's sign: the path of a drawing 24 units square, stroked.
SIGNS = {
    "chart-of-nuclides": "M3 15h6v6H3zM9 9h6v6H9zM15 3h6v6h-6z",
    "nuclide-trends": "M4 4v16h16M7 6c1 6 5 5 6 9M12 5c1 5 5 5 7 9",
    "decay-chains": "M5 4v5h7v5h7v6M16 17l3 3 3-3",
    "neutron-captures": "M3 4h18M3 13h18M3 21h18M8 4v8M5.5 9.5L8 12l2.5-2.5M16 4v16M13.5 17.5L16 20l2.5-2.5",
    "capture-skyline": "M3 21V11h5v10M8 21V4h6v17M14 21v-8h6v8M11 8v1M11 12v1",
    "reactor-antineutrinos": "M6 21c2-6 2-9 1-14h10c-1 5-1 8 1 14zM9 3c1-1 2 1 3 0s2 1 3 0",
    "fission-sands": "M2 20h20M4 20c4-1 5-10 8-10s4 9 8 10M12 2v1M9 5v1M14 6v1",
    "double-beta": "M12 15a3 3 0 100 6 3 3 0 000-6zM10 16L4 4M4 9V4l4 2M14 16l6-12M20 9V4l-4 2",
    "detector-response": "M4 6c0-4 16-4 16 0v12c0 4-16 4-16 0zM4 6c0 4 16 4 16 0M9 14h.1M13 12h.1M15 16h.1",
    "kinematics": "M2 12h9M11 12l9-7M11 12l7 7M16 5h4v4M18 15v4h-4",
    "activity": "M4 4v16h16M4 17l4-9c1-2 3-2 4 0 1 4 3 7 8 8M9 4v1M13 5v1M17 7v1",
    "nuclide-island": "M2 20h20M4 20l5-10 3 5 3-9 5 14M7.5 13l1.5 1 1.5-1M13.5 10l1.5 1 1.5-1",
    "s-process": "M3 20h5v-5h5v-5h5V4M15 6l3-3 3 3",
    "shielding": "M10 3v18M15 3v18M2 8h8M2 12h8M2 16h8M15 12h7",
    "stopping-power": "M2 12h3M7 12h2M11 12h1.5M14 12h1M16.5 12h.5M18 12h3M21 9v6",
    "hadron-cross-sections": "M12 3a9 9 0 100 18 9 9 0 000-18zM12 8a4 4 0 100 8 4 4 0 000-8zM12 12h.01",
    "neutrino-cross-sections": "M2 12h9M11 12l10-7M11 12l11-1M11 12l8 8M11 12l3 8",
    "particle-pins": "M12 3a6 6 0 016 6c0 4-6 12-6 12S6 13 6 9a6 6 0 016-6zM12 9h.01",
    "particle-flora": "M12 21V9M12 14l-6-5M12 12l6-5M12 9V4M6 9V6M18 7V4",
    "pdg-history": "M3 4v17h18M6 8h4v6h4v3h6",
    "pdg-playbill": "M5 3h14v18H5zM8 8h8M8 12h8M10 16h4",
    "tour": "M7 4l13 8-13 8z",
    "element": "M4 20h16M6 20v-4M10 20V9M14 20V5M18 20v-8",
    "material": "M4 8l8-4 8 4v8l-8 4-8-4zM4 8l8 4 8-4M12 12v8",
    "nuclide": "M4 4h16v16H4zM8 9h3M8 13h8M8 16h6",
    "particle": "M5 3h11l3 3v15H5zM8 9h8M8 13h8M8 17h5",
}


def sign(url: str) -> str:
    """The sign of the app an address under this site leads to."""
    return next(path for folder, path in SIGNS.items() if f"/{folder}/" in url)


def places() -> list[dict]:
    """The places as the page sets them, in percent of the map: the nuclide's spot `x`, `y`, the label's corner `left`,
    `top`, and the end of the line between the two, `lx`, `ly`."""
    return [{"name": name, "apps": apps, "side": side, "x": across(n + 0.5), "y": down(z + 0.5), "left": across(ln), "top": down(lz),
             "lx": across(ln + (0.6 if side == "left" else -0.6)), "ly": down(lz - 1.3)}
            for name, n, z, ln, lz, side, apps in PLACES]


# ---- the land ----

YEAR = math.log10(365.25 * 86400)       # of a half-life in seconds
STABLE = 99                             # what the table has for the logarithm of a stable nuclide's half-life
HUMP = 0.05                             # a nuclide is on a hump if fission of 235U by thermal neutrons makes this much of it, or more


def main_step(modes: str) -> tuple[int, int] | None:
    """What a nuclide's most frequent decay adds to Z and N, for α, β⁻ and β⁺ or electron capture."""
    listed = json.loads(modes)
    if not listed:
        return None
    mode = max(listed, key=lambda m: m[1] or 0)[0]
    return {"A": (-2, -2), "B-": (1, -1), "EC": (-1, 1), "EC+B+": (-1, 1), "B+": (-1, 1)}.get(mode.upper())


def walk(nuclides: dict, at: tuple[int, int], least: float) -> list[tuple[int, int]]:
    """From a nuclide by its main decays down to one whose half-life (log10 s) is above `least`, that one included."""
    way = [at]
    while (r := nuclides[at])["lt"] is None or r["lt"] <= least:
        step = main_step(r["md"])
        if step is None:
            break
        at = (at[0] + step[0], at[1] + step[1])
        way.append(at)
    return way


def slow_capture(nuclides: dict) -> list[tuple[int, int]]:
    """The s-process in its simplest form, 56Fe to 209Bi: one neutron more, and where that nuclide has a half-life of
    less than a year its main decay before the next one."""
    way = [(26, 30)]
    while sum(way[-1]) < 209:
        z, n = way[-1]
        way += walk(nuclides, (z, n + 1), YEAR)
    return way


def neutrino_masses(pdg: sqlite3.Connection) -> dict:
    """The effective masses of νe, νμ and ντ in eV, √Σ|U|²m², from the Review's mixing angles and splittings with normal
    ordering and ν₁ massless, by particle entry. `limit`: the Review's upper limit from tritium β decay."""
    limit = pdg.execute("SELECT value FROM pdgdata WHERE pdgid = 'S066MAE' AND edition = ?", (EDITION,)).fetchone()[0]
    m = mixing.neutrinos(pdg)
    second, third = m["dm21"], m["dm21"] + m["dm32"][0]                          # m₂², m₃²
    u = mixing.matrix(m["s12"], m["s23"][0], m["s13"], m["delta"])
    return {"flavours": {pdgid: math.sqrt(abs(u2) ** 2 * second + abs(u3) ** 2 * third) for (_, pdgid), (_, u2, u3) in zip(mixing.FLAVOURS, u)}, "limit": limit}


def land(con: sqlite3.Connection, pdg: sqlite3.Connection) -> dict:
    """All the page draws. `sym`: the elements' symbols by Z. `nuc`: per nuclide of NuDat [Z, N, its height, its half-life
    as NuDat has it, short]; the height is its mass above the most bound nuclide of the same mass number, MeV, null
    without a mass. `chain`: 238U to lead by its main decays, `slow`: the s-process, `humps`: what fission of 235U makes
    5% or more of, each [Z, N]. `isles`: per pin of Particle Pins with a width or a lifetime that is not a limit
    [identifier, name, mass in MeV, lifetime in seconds]; `still`: the same without a lifetime, for those that have only
    a lower limit on it, the electron and the proton. `nu`: the neutrinos' masses."""
    rows = con.execute("SELECT z, n, me, lt, hs, md, cfy235 FROM chart_of_nuclides_nuclide ORDER BY idx").fetchall()
    nuclides = {(r["z"], r["n"]): r for r in rows}
    lowest: dict[int, float] = {}
    for r in rows:
        if r["me"] is not None:
            a = r["z"] + r["n"]
            lowest[a] = min(lowest.get(a, math.inf), r["me"])
    height = lambda r: None if r["me"] is None else round((r["me"] - lowest[r["z"] + r["n"]]) / 1000, 2)
    hbar = float(con.execute("SELECT value FROM particle_pins_info WHERE name = 'hbar'").fetchone()[0])       # MeV s
    pins = con.execute("SELECT pdgid, name, m_value, how, w_value FROM particle_pins_pin WHERE w_value > 0 AND coalesce(w_q, '') NOT IN ('U', 'L') ORDER BY idx")
    return {
        "sym": [r[0] for r in con.execute("SELECT symbol FROM chart_of_nuclides_element ORDER BY z")],
        "nuc": [[r["z"], r["n"], height(r), r["hs"]] for r in rows],
        "chain": walk(nuclides, (92, 146), STABLE - 1),
        "slow": slow_capture(nuclides),
        "humps": [(r["z"], r["n"]) for r in rows if (r["cfy235"] or 0) >= HUMP],
        "nu": neutrino_masses(pdg),
        "still": [list(r) for r in con.execute("SELECT pdgid, name, m_value FROM particle_pins_pin WHERE how = 'T' AND w_q = 'L' ORDER BY idx")],
        "isles": [[p["pdgid"], p["name"], p["m_value"], p["w_value"] if p["how"] == "T" else hbar / p["w_value"]] for p in pins],
    }
