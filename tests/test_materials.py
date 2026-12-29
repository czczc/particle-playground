"""The pages of the elements and materials: their names, their numbers, and finding them."""
import json
import re
import shutil
import subprocess

import pytest
from fastapi.testclient import TestClient

from playground import materials, passage
from playground.app import app
from playground.apps import HERE as APPS
from playground.data import APPDATA, NUCLEAR, PDG, connect

pytestmark = pytest.mark.skipif(not (NUCLEAR.exists() and PDG.exists() and APPDATA.exists()), reason="data/ not built")
client = TestClient(app, follow_redirects=False)


def atoms(formula: str) -> dict[int, float]:
    """(CH₂CF₂)n as {6: 2, 1: 2, 9: 2}; D is hydrogen of mass 2, here Z = -1."""
    number = {e["symbol"]: z for z, e in materials.elements().items()} | {"D": -1}
    text = formula.translate(materials.SUBSCRIPTS).replace(")n", ")")

    def group(t: str) -> dict:
        out: dict = {}
        while t:
            if t[0] == "·":                                        # a hydrate's water: ·2H2O
                m = re.match(r"·(\d*)(.*)", t)
                for z, n in group(m[2]).items():
                    out[z] = out.get(z, 0) + n * int(m[1] or 1)
                return out
            if t[0] == "(":
                depth = end = 0
                for end, c in enumerate(t):
                    depth += (c == "(") - (c == ")")
                    if not depth:
                        break
                inner, t = group(t[1:end]), t[end + 1:]
            else:
                m = re.match(r"[A-Z][a-z]?", t)
                inner, t = {number[m[0]]: 1}, t[m.end():]
            m = re.match(r"\d*", t)
            for z, n in inner.items():
                out[z] = out.get(z, 0) + n * int(m[0] or 1)
            t = t[m.end():]
        return out
    return group(text)


def test_every_formula_is_the_pdgs_composition():
    checked = 0
    for m in materials.materials().values():
        assert m["title"] and not re.search(r"[$\\]|\s$", m["title"] + m["formula"]), m["name"]
        if not m["formula"]:
            continue
        weight = {z: n * (materials.HEAVY if z == -1 else materials.elements()[z]["a"]) for z, n in atoms(m["formula"]).items()}
        share = {abs(z): w / sum(weight.values()) for z, w in weight.items()}
        assert share == pytest.approx({p["z"]: p["w"] for p in m["parts"]}, abs=0.004), (m["name"], m["formula"])
        checked += 1
    assert checked > 280
    titles = [m["title"] for m in materials.materials().values()]
    assert len(titles) == len(set(titles)) == 356


# From the PDG's tables of Atomic and Nuclear Properties of Materials: radiation length, g/cm2; an electron's critical energy, MeV
PUBLISHED = {"hydrogen_liquid": (63.04, 278.02), "carbon_graphite_C": (42.70, 81.74), "aluminum_Al": (24.01, 42.70), "silicon_Si": (21.82, 40.19), "argon_liquid": (19.55, 32.84),
             "iron_Fe": (13.84, 21.68), "copper_Cu": (12.86, 19.42), "xenon_liquid_Xe": (8.48, None), "tungsten_W": (6.76, 7.97), "lead_Pb": (6.37, 7.43), "uranium_U": (6.00, 6.65),
             "water_liquid": (36.08, 78.33), "air_dry_1_atm": (36.62, 87.92), "sodium_iodide_NaI": (9.49, 13.37), "polystyrene": (43.79, 93.11), "lead_tungstate": (7.39, 9.64), "deuterium_liquid": (125.97, None)}


@pytest.mark.parametrize("name", PUBLISHED)
def test_radiation_length_and_critical_energy_are_the_pdgs(name):
    x, (x0, critical) = materials.material(name), PUBLISHED[name]
    assert x["x0"] == pytest.approx(x0, rel=1.2e-3)
    assert critical is None or x["critical"] == pytest.approx(critical, rel=3e-3)


@pytest.mark.skipif(not shutil.which("node"), reason="node is not installed")
def test_ranges_are_the_stopping_power_apps(tmp_path):
    names = ["argon_liquid", "argon_gas_Ar", "lead_Pb", "water_liquid", "polyethylene", "lead_tungstate", "standard_rock"]
    (tmp_path / "d.json").write_text(json.dumps(client.get("/api/stopping-power/materials").json()))
    script = f"""const S = require({json.dumps(str(APPS / 'stopping-power' / 'core.js'))})(JSON.parse(require('fs').readFileSync(process.argv[1])));
      const out = {{}}; for (const n of {json.dumps(names)}) {{ const M = S.find(n), r = (p) => S.ranger(S.particle(p), M, null).range; out[n] = [[0.1, 1, 5].map(r('e-')), [10, 100, 900].map(r('p'))]; }}
      console.log(JSON.stringify(out));"""
    app_has = json.loads(subprocess.run(["node", "-e", script, str(tmp_path / "d.json")], capture_output=True, text=True, check=True).stdout)
    for name in names:
        x = materials.material(name)
        for particle, energies, there in zip(("electron", "proton"), ([0.1, 1, 5], [10, 100, 900]), app_has[name]):
            e, d = x["curves"][particle]
            here = [passage.along(e, d, [t])[0] * x["density"] for t in energies]
            assert here == pytest.approx(there, rel=2e-3), (name, particle)


def test_thermal_cross_sections_are_the_librarys():
    """The packed curves at 0.0253 eV against the thermal values the nuclear database has from the same tables."""
    known = {(r["z"], r["a"], r["mt"]): r["thermal"] for r in connect(NUCLEAR).execute(
        "SELECT n.z, n.a, r.mt, r.thermal FROM lib81_reaction r JOIN lib81_table t ON t.id = r.table_id JOIN nuclide n ON n.id = t.nuclide_id WHERE t.state = 0 AND r.mt IN (2, 102) AND r.thermal > 0")}
    con, seen = connect(APPDATA), 0
    for z in range(1, 93):
        for t in passage.neutron_tables(con, z):
            for mt, reaction in ((2, "el"), (102, "g")):
                if (value := known.get((z, t["a"], mt))) and (z, t["a"]) != (73, 180):        # natural 180Ta is the isomer, which has a table of its own
                    assert passage.barns(t, reaction, passage.THERMAL) == pytest.approx(value, rel=0.012), (z, t["a"], mt)
                    seen += 1
    assert seen > 550


def test_a_materials_numbers():
    x = client.get("/api/material/argon_liquid").json()
    assert (x["title"], x["formula"], x["density"], x["minimum"], x["muon_critical"]) == ("liquid argon", "Ar", 1.396, 1.508, 484.5)
    assert set(x["curves"]) == {"photon", "neutron", "electron", "muon", "proton"} and x["parts"] == [{"symbol": "Ar", "name": "argon", "z": 18, "mass": "100", "atoms": "100"}]
    e, d = x["curves"]["neutron"]
    window = max((v, t) for t, v in zip(e, d) if 0.04 < t < 0.07)
    assert window[0] == pytest.approx(4200, rel=0.02) and window[1] == pytest.approx(0.0572, rel=0.01)         # 42 m at 57.2 keV, as A Neutron in Matter says
    assert x["absorbers"][0]["name"] == "40Ar"
    heavy, light = materials.material("deuterium_dioxide_liquid"), materials.material("water_liquid")
    assert heavy["parts"][0]["name"] == "deuterium" and [p["free"] for p in heavy["photons"]][3] == light["photons"][3]["free"] == "11.7 cm"      # as many electrons in a cm3
    assert light["bound"] and "polonium" in materials.material("polonium_Po")["title"] and not materials.material("polonium_Po")["neutrons"]


def test_an_elements_numbers():
    x = client.get("/api/element/argon").json()
    assert (x["symbol"], x["z"], len(x["isotopes"])) == ("Ar", 18, 26) and [i["a"] for i in x["natural"]] == [36, 38, 40]
    assert [r["a"] for r in x["radioactive"]] == [39, 42, 37] and [m["name"] for m in x["forms"]] == ["argon_gas_Ar", "argon_liquid"]
    assert client.get("/api/element/64").json()["average"]["capture"] == "48400"
    assert client.get("/api/element/nope").status_code == client.get("/api/material/nope").status_code == 404


def test_the_pages():
    under = TestClient(app, root_path="/twister/particle-playground", follow_redirects=False)
    text = under.get("/material/argon_liquid").text
    assert "<h1" in text and "Liquid argon" in text and "32.84 MeV" in text and 'href="/twister/particle-playground/element/Ar"' in text
    assert 'href="/twister/particle-playground/stopping-power/#m=argon_liquid"' in text and "/neutron-in-matter/#m=Ar%7C1.396%7C293.6%7C" in text
    text = under.get("/element/Pb").text
    assert 'href="/twister/particle-playground/material/lead_Pb"' in text and 'href="/twister/particle-playground/nuclide/Pb-208"' in text
    for asked, to in [("/element/argon", "/element/Ar"), ("/element/18", "/element/Ar"), ("/element/cesium", "/element/Cs"), ("/material/LAr", "/material/argon_liquid")]:
        assert client.get(asked).headers["location"] == to
    assert client.get("/element/nope").status_code == client.get("/material/nope").status_code == client.get("/material/nonsense").status_code == 404
    for path in ("/element/Og", "/element/H", "/element/Tc", "/material/shielding_concrete", "/material/hydrogen_gas", "/material/fermium_Fm"):
        assert client.get(path).status_code == 200, path


def test_search_finds_elements_and_materials():
    found = lambda q: client.get("/api/search", params={"q": q}).json()
    names = lambda q: [m["title"] for m in found(q)["materials"]]
    assert [e["symbol"] for e in found("argon")["elements"]] == ["Ar"] and set(names("argon")) == {"argon gas", "liquid argon"}
    assert names("liquid argon") == names("argon liquid") == names("LAr") == ["liquid argon"]
    assert names("NaI") == ["sodium iodide"] and names("bgo") == ["bismuth germanate (BGO)"] and names("Pb") == ["lead"]
    assert names("teflon") == ["polytetrafluoroethylene (Teflon)"] and names("kapton") == ["polyimide film"] and "liquid water" in names("water")
    assert [e["symbol"] for e in found("Cs")["elements"]] == ["Cs"] and [e["symbol"] for e in found("aluminum")["elements"]] == ["Al"]
    assert found("1460.8")["materials"] == found("1460.8")["elements"] == found(" ")["materials"] == found("%")["materials"] == []
    page = client.get("/search?q=argon").text
    assert 'href="/element/Ar"' in page and 'href="/material/argon_liquid"' in page
    ask = lambda q: [(x["kind"], x["label"], x["url"]) for x in client.get("/api/suggest", params={"q": q}).json()]
    assert ask("argo") == [("element", "Argon", "/element/Ar"), ("material", "Argon gas", "/material/argon_gas_Ar"), ("material", "Liquid argon", "/material/argon_liquid")]
    assert ask("lead gl")[0] == ("material", "Lead glass", "/material/lead_glass")
