"""The pages of the elements and materials: their names, their numbers, and finding them."""
import json
import re
import shutil
import subprocess
import threading
import time
from concurrent.futures import ThreadPoolExecutor

import pytest
from fastapi.testclient import TestClient

from playground import materials, own, passage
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
    for m in (m for m in materials.materials().values() if m["kind"] != "detector"):
        assert m["title"] and not re.search(r"[$\\]|\s$", m["title"] + m["formula"]), m["name"]
        if not m["formula"]:
            continue
        weight = {z: n * (materials.HEAVY if z == -1 else materials.elements()[z]["a"]) for z, n in atoms(m["formula"]).items()}
        share = {abs(z): w / sum(weight.values()) for z, w in weight.items()}
        assert share == pytest.approx({p["z"]: p["w"] for p in m["parts"]}, abs=0.004), (m["name"], m["formula"])
        checked += 1
    assert checked > 280
    titles = [m["title"] for m in materials.materials().values()]
    assert len(titles) == len(set(titles)) == 356 + len(materials.LIQUIDS)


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
    gadolinium = client.get("/api/element/64").json()
    assert gadolinium["average"]["capture"] == "48400" and [(i["a"], round(i["absorbs"], 1)) for i in gadolinium["natural"] if i["absorbs"] > 1] == [(155, 18.5), (157, 81.5)]
    # NIST's abundances, not NuDat's: 6Li and 126Te differ, 148Sm has none there, and tantalum-180 is an isomer
    share = lambda s: {i["a"]: i["share"] for i in client.get(f"/api/element/{s}").json()["natural"]}
    assert share("Li") == {6: 7.59, 7: 92.41} and share("Te")[126] == 18.84 and share("Sm")[148] == 11.24 and share("Ta")[180] == 0.01201
    assert all(abs(sum(share(z).values()) - 100) < 0.1 for z in range(1, 93) if share(z))
    assert float(client.get("/api/element/Li").json()["average"]["absorption"]) == pytest.approx(71, abs=1)      # 940 b of 6Li


def test_what_photons_and_neutrons_meet_in_an_element():
    x = client.get("/api/element/Pb").json()
    at = min(range(len(x["photon"]["e"])), key=lambda k: abs(x["photon"]["e"][k] - 1))
    assert sum(x["photon"][k][at] for k in ("coh", "inc", "pe", "pair")) == pytest.approx(0.071 / x["photon"]["e"][at] ** 0.7, rel=0.03) and x["photon"]["edge"] == pytest.approx(0.088, rel=0.01)
    assert all((v > 0) == (e > 1.022) for e, v in zip(x["photon"]["e"], x["photon"]["pair"]))                 # two electron masses
    u = client.get("/api/element/U").json()
    e, b = u["neutron"]["gone"]
    assert b[e.index(2.53e-8)] == pytest.approx(float(u["average"]["absorption"]), rel=0.005) and set(u["neutron"]) == {"el", "n", "gone", "f"}
    assert e == sorted(e) and e[0] == 1e-9 and e[-1] == 20
    assert client.get("/api/element/Tc").json()["neutron"] is None and client.get("/api/element/Og").json()["photon"] is None
    page = client.get("/element/Gd").text
    assert page.count('class="beam"') == 2 and 'class="made"' in page and 'class="made"' not in client.get("/element/Au").text
    assert client.get("/api/element/nope").status_code == client.get("/api/material/nope").status_code == 404


def test_the_pages():
    under = TestClient(app, root_path="/twister/particle-playground", follow_redirects=False)
    text = under.get("/material/argon_liquid").text
    assert "<h1" in text and "Liquid argon" in text and "32.84 MeV" in text and 'href="/twister/particle-playground/element/Ar"' in text
    assert 'href="/twister/particle-playground/stopping-power/#m=argon_liquid"' in text and 'href="/twister/particle-playground/detector-response/#d=lar"' in text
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


# ---- a material of the reader's own ----

def test_an_own_material_is_the_pdgs_where_the_pdg_has_it():
    for name, made in {"water_liquid": "H2O", "cesium_iodide_CsI": "CsI", "bismuth_germanate_BGO": "Bi4Ge3O12", "argon_liquid": "Ar", "lead_Pb": "Pb", "polystyrene": "C8H8"}.items():
        row, there = materials.materials()[name], materials.material(name)
        here = materials.own_material(made, str(row["density"]), row["state"], "", "")
        assert here["x0"] == pytest.approx(there["x0"], rel=2e-4) and here["critical"] == pytest.approx(there["critical"], rel=0.03), name
        assert here["minimum"] == pytest.approx(there["minimum"], rel=0.015), name
        assert [p["mu"] for p in here["photons"]] == [p["mu"] for p in there["photons"]], name
        if name not in materials.BOUND:
            size = lambda text: float(text.split()[0].replace(",", ""))          # the PDG rounds its shares of the mass: to 1% here
            for a, b in zip(here["neutrons"], there["neutrons"], strict=True):
                assert [size(a[k]) for k in ("free", "absorbed", "share")] == pytest.approx([size(b[k]) for k in ("free", "absorbed", "share")], rel=0.01), name
            assert [a["name"] for a in here["absorbers"]] == [a["name"] for a in there["absorbers"]], name
        for particle in ("proton", "muon"):
            e, d = here["curves"][particle]
            t, r = there["curves"][particle]
            assert [passage.along(e, d, [x])[0] for x in (20, 100, 900)] == pytest.approx([passage.along(t, r, [x])[0] for x in (20, 100, 900)], rel=0.03), (name, particle)


@pytest.mark.skipif(not shutil.which("node"), reason="node is not installed")
def test_a_recipe_is_read_as_the_stopping_power_app_reads_it(tmp_path):
    recipes = [("H2O", "1", "liquid"), ("H2O 90 + NaCl 10", "1.07", "liquid"), ("Ca(OH)2 30 + Fe 70", "5", "solid"), ("C6H5(CH2)2.5", "1", "solid"), ("CO2", "0.0018", "gas"), ("U", "19", "solid")]
    (tmp_path / "d.json").write_text(json.dumps(client.get("/api/stopping-power/materials").json()))
    script = f"""const S = require({json.dumps(str(APPS / 'stopping-power' / 'core.js'))})(JSON.parse(require('fs').readFileSync(process.argv[1])));
      console.log(JSON.stringify({json.dumps(recipes)}.map(([lines, density, state]) => {{ const M = S.custom({{ lines, density: +density, state }}); return [M.i_ev, M.z_over_a, ...M.parts.map(p => p[2])]; }})));"""
    there = json.loads(subprocess.run(["node", "-e", script, str(tmp_path / "d.json")], capture_output=True, text=True, check=True).stdout)
    for (made, density, state), values in zip(recipes, there):
        m = own.compose(made, density, state)
        assert [m["i_ev"], m["z_over_a"], *(p["w"] for p in m["parts"])] == pytest.approx(values, rel=1e-9), made


def test_a_recipe_that_cannot_be_read_says_why():
    for made in ("h2o", "Xx", "H2O)", "(H2O", "2H", "H0", "H2O 90 + NaCl", "H2O 0", "<b>", "A" * 300, "HHeLiBeBCNOFNeNaMgAl"):
        answer = client.get("/material/own", params={"made": made, "density": "1"})
        assert answer.status_code == 400 and 'role="alert"' in answer.text, made
    for density in ("", "0", "-1", "x", "nan", "inf", "1e9"):
        assert client.get("/material/own", params={"made": "CsI", "density": density}).status_code == 400, density


def test_the_page_of_an_own_material():
    form = client.get("/material/own")
    assert form.status_code == 200 and 'name="made"' in form.text and "own-page.js" in form.text
    q = {"made": "H2O 90 + NaCl 10", "density": "1,07", "state": "liquid", "name": "Brine"}
    text = client.get("/material/own", params=q).text
    assert "<title>Brine" in text and 'content="noindex"' in text and "From the recipe" in text and "From the PDG" not in text
    assert 'href="/stopping-power/#made=H2O+90+%2B+NaCl+10&amp;density=1.07&amp;state=liquid&amp;name=Brine"' in text and "detector-response" not in text
    assert "noindex" not in client.get("/material/water_liquid").text


def test_a_name_stays_text():
    name = """"' onclick=alert(1) <script>alert(2)</script>"""
    text = client.get("/material/own", params={"made": "CsI", "density": "4.51", "name": name}).text
    kept = re.search(r"data-own='([^']*)'", text)[1]
    assert json.loads(kept)["name"] == name and "<script>alert" not in text and "&#34;&#39; onclick" in text


def test_new_recipes_take_turns(monkeypatch):
    """One is worked out at a time, a few wait, the rest are told to try again; one in the cache needs no turn."""
    new = lambda k: {"made": f"Sn {k} + Pb {100 - k}", "density": "8.4"}
    known = new(41)
    assert client.get("/material/own", params=known).status_code == 200
    at_once, most, go = [], [], threading.Event()

    def worked(m):
        at_once.append(m), most.append(len(at_once))
        go.wait(10), at_once.pop()
        return {}

    monkeypatch.setattr(materials, "worked", worked)
    ask = lambda k: materials.own_material(*new(k).values(), "solid", "", "")
    with ThreadPoolExecutor(4) as pool:
        waiting = [pool.submit(ask, k) for k in range(42, 46)]
        try:
            while materials.ROOM._value:
                time.sleep(0.01)
            busy = client.get("/material/own", params=new(46))
            assert busy.status_code == 503 and busy.headers["retry-after"] == "5" and 'role="alert"' in busy.text and 'value="Sn 46 + Pb 54"' in busy.text
            assert client.get("/material/own", params=known).status_code == 200
        finally:
            go.set()
        assert [w.result()["recipe"]["made"] for w in waiting] == [new(k)["made"] for k in range(42, 46)] and most == [1] * 4
    monkeypatch.undo()
    materials.own_material.cache_clear()                                    # the four above were not worked out in full
    assert client.get("/material/own", params=new(46)).status_code == 200


def test_a_rich_recipe_does_not_hold_the_server():
    con = connect(APPDATA)
    m = own.compose("Sn 1 + Cd 1 + Gd 1 + Te 1 + Xe 1 + Hf 1 + W 1 + U 1 + Dy 1 + Er 1 + Yb 1 + Hg 1", "5")
    n = materials.Neutrons(con, m)
    points = n.curve(materials.OWN_WORK)
    con.close()
    assert len(points) > 900 and points[0][0] == pytest.approx(1e-9) and points[-1][0] > 15


def test_the_list_has_all_materials():
    text = client.get("/materials").text
    names = re.findall(r'<th><a href="/material/([^"]+)"', text)
    assert len(names) == len(set(names)) == len(materials.materials()) == 362
    assert all(client.get(f"/material/{n}").status_code == 200 for n in names[::40])
    groups = re.findall(r'<section aria-labelledby="k\d" class="kind">.*?</section>', text, re.S)
    assert "356 from the Particle Data Group, 6 for detectors" in text and len(groups) == 7 and all(g.count("<details>") == 1 for g in groups)                                   # folded, with the usual ones above
    usual = re.findall(r'<p class="common">(.*?)</p>', text)
    assert [u.count("<a ") for u in usual] == [10, 8, 7, 6, 6, 6, 5]
    assert 'href="/materials"' in client.get("/").text and 'href="/materials"' in client.get("/material/argon_liquid").text


def test_the_liquids_of_detectors_are_materials_too():
    share = lambda name, symbol: {p["symbol"]: float(p["mass"]) for p in materials.material(name)["parts"]}.get(symbol)
    assert [share("scintillator_LAB_Gd", "Gd"), share("water_Gd_01", "Gd")] == pytest.approx([0.1, 0.1], abs=0.002) and share("water_Gd_003", "Gd") == pytest.approx(0.03, abs=0.001)
    assert share("scintillator_LAB_Te", "Te") == 0.5 and materials.material("water_Gd_01")["bound"]
    page = client.get("/material/scintillator_LAB_Gd").text
    assert "From the recipe" in page and "noindex" not in page and 'href="/material/own?made=C18H30+99.9+%2B+Gd+0.1&amp;density=0.86' in page
    for link in ("/neutron-captures/#t=scintillator_LAB_Gd", "/activity/#m=scintillator_LAB_Gd", "/detector-response/#d=gdls", "/stopping-power/#made=C18H30+99.9+%2B+Gd+0.1"):
        assert f'href="{link}' in page, link
    assert 'href="https://arxiv.org/abs/0907.0066">KamLAND</a>' in client.get("/material/scintillator_dodecane").text
    assert [m["title"] for m in client.get("/api/search", params={"q": "liquid scintillator"}).json()["materials"]][0] == "liquid scintillator (LAB)"
    assert all(client.get(f"/material/{name}").status_code == 200 for name in materials.LIQUIDS)
