"""What Activity asks for: the isotopes found in nature with what neutrons make of them, the nuclides that are made and
those of nature's chains with their decays, the materials by mass, and what muons make underground."""
import json
import sqlite3

from . import materials


def data(con: sqlite3.Connection, nuclear: sqlite3.Connection) -> dict:
    """`iso`: symbol -> [Z, [[mass number, atomic mass, share of the atoms], ...]] (NIST). `xs`: isotope -> [[ENDF's number
    of the reaction, barns at 0.0253 eV, resonance integral, over the fission spectrum, at 14.1 MeV, at 2.45 MeV], ...].
    `st`: state -> [Z, N, isomer number, half-life in s or null, [[state of the daughter, share], ...], [[keV, photons per
    100 decays], ...], share of decays that are β⁺, [isomer, its half-life in s] that neutrons may make as well or null].
    `mat`: [name, title, formula, g/cm³, [[symbol, share of the mass, mass number if it is one isotope], ...]].
    `sites`: [key, name, muons per cm² and s, their mean energy in GeV, source]. `muons`: medium -> nuclide -> [atoms per
    kt and day, uncertainty or null, flux and mean energy that is for, power of the energy, 1 if measured, source, as
    published, another measurement or null, half-life in s, Q in MeV, β⁻, β⁺ or EC, share of decays with a neutron].
    `branches`: nuclide -> [Z of the daughter, negative for β⁺, [[share of the decays, the β's largest energy in MeV or 0,
    MeV of γ rays beside it, n of an n-th unique forbidden β], ...]].
    `sym`: the elements' symbols by Z. `others`: states offered beside uranium, thorium and potassium."""
    info = dict(con.execute("SELECT name, value FROM activity_info"))
    symbol = {z: e["symbol"] for z, e in materials.elements().items()}
    iso, xs = {}, {}
    for r in nuclear.execute("SELECT z, a, mass, abundance FROM nist_isotope WHERE abundance > 0 ORDER BY z, a"):
        iso.setdefault(symbol[r["z"]], [r["z"], []])[1].append([r["a"], r["mass"], r["abundance"]])
    for r in con.execute("SELECT * FROM activity_reaction ORDER BY target, mt"):
        xs.setdefault(r["target"], []).append([r["mt"], r["thermal"], r["resonance"], r["fission"], r["dt"], r["dd"]])
    muons = {}
    for medium, name, *rest in con.execute("SELECT * FROM activity_muon"):
        muons.setdefault(medium, {})[name] = rest
    return {
        "sites": [list(r) for r in con.execute("SELECT * FROM activity_site ORDER BY flux DESC")], "muons": muons,
        "branches": {r["name"]: [r["z"], json.loads(r["branches"])] for r in con.execute("SELECT * FROM activity_branch")},
        "lib81": info["lib81"], "others": json.loads(info["others"]), "sym": symbol, "iso": iso, "xs": xs,
        "st": {r["name"]: [r["z"], r["n"], r["state"], r["half_life"], json.loads(r["ways"]), json.loads(r["gammas"]), r["positrons"], r["isomer"] and json.loads(r["isomer"])]
               for r in con.execute("SELECT * FROM activity_state ORDER BY z, n, state")},
        "mat": [[m["name"], materials.sentence(m["title"]), m["formula"], m["density"], [[symbol[p["z"]], round(p["w"], 6), *([p["isotope"]] if "isotope" in p else [])] for p in m["parts"]]]
                for _, rows in materials.everything() for m in (materials.materials()[x["name"]] for x in rows) if all(symbol[p["z"]] in iso for p in m["parts"])],
    }
