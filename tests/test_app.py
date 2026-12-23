import pytest
from fastapi.testclient import TestClient

from playground.app import app
from playground.data import NUCLEAR, PDG

client = TestClient(app, follow_redirects=False)
built = pytest.mark.skipif(not (NUCLEAR.exists() and PDG.exists()), reason="data/ not built")


def test_health():
    r = client.get("/health")
    assert r.status_code == 200
    assert r.json() == {"status": "ok"}


@built
def test_nuclide_api():
    x = client.get("/api/nuclide/cs137").json()
    assert (x["name"], x["slug"], x["z"], x["n"]) == ("137Cs", "Cs-137", 55, 82)
    ground = x["states"][0]
    assert (ground["half_life"], ground["spin_parity"], ground["mass_excess"]) == ("30.007 ± 0.023 y", "7/2+", "-86545.8(3)")
    assert ground["decay_modes"] == [{"mode": "B-", "label": "β⁻", "observed": True, "share": "100 %",
                                      "product": {"slug": "Ba-137", "name": "137Ba"}}]
    q = next(v for v in x["values"] if v["quantity"] == "qValues.betaMinus")
    assert (q["label"], q["value"], q["unit"]) == ("Q(β⁻)", "1175.63(17)", "keV")
    decay = x["decays"][0]
    assert (decay["dsid"], decay["half_life"], decay["q"]) == ("137CS B- DECAY", "30.08(9) y", "1175.63(17)")
    assert decay["gammas"][0] == {"energy": "661.657(3)", "intensity": "85.1"}
    assert (x["adopted"]["n_levels"], x["adopted"]["levels"][1]["energy"]) == (67, "455.491(3)")
    assert client.get("/api/nuclide/Xx-1").status_code == 404


@built
def test_nuclide_api_has_endf_decay_data_and_fission_yields():
    rb = client.get("/api/nuclide/Rb-92").json()["endf"]
    assert rb["library"] == "ENDF/B-VIII.1"
    d = rb["decays"][0]
    assert (d["file"], d["state"], d["half_life"], d["spin_parity"]) == ("dec-037_Rb_092.endf", "ground state", "4.492 ± 0.02 s", "0-")
    assert d["modes"] == [
        {"label": "β⁻", "rtyp": 1.0, "branching": "99.9893 ± 0.0005 %", "q": "8094.836 ± 6.424",
         "product": {"slug": "Sr-92", "name": "92Sr"}, "product_state": "ground state"},
        {"label": "β⁻n", "rtyp": 1.5, "branching": "0.0107 ± 0.0005 %", "q": "808.92 ± 7.77",
         "product": {"slug": "Sr-91", "name": "91Sr"}, "product_state": "ground state"}]
    assert (d["n_beta_branches"], d["beta_branches"][0]) == (19, {"endpoint": "8095 ± 6", "per_100": "95 ± 10", "kind": "allowed or non-unique forbidden"})
    assert {"label": "neutrons", "lines": 0, "continuous": True, "mean_energy": "0.02040733"} in d["radiations"]
    assert "Mean Neutrino Energy:   4.275E3 +- 4.381E2 keV" in d["description"]

    ba = client.get("/api/nuclide/Ba-137").json()["endf"]
    assert [(d["state"], d["level_energy"], d["half_life"]) for d in ba["decays"]] == [("ground state", "0", "stable"), ("first isomer", "661.659", "153.12 ± 0.06 s")]
    assert ba["decays"][1]["modes"][0]["product"] == {"slug": "Ba-137", "name": "137Ba"}       # the isomeric transition stays in the nuclide

    cs = client.get("/api/nuclide/Cs-137").json()["endf"]
    u235 = [y for y in cs["yields"] if y["fissioning"]["slug"] == "U-235"]
    assert u235 == [
        {"fissioning": {"slug": "U-235", "name": "235U"}, "fissioning_state": "ground state", "neutron_energy": "0.0253 eV", "state": "ground state",
         "independent": "0.000599988 ± 0.0000659986", "cumulative": "0.0618832 ± 0.000309416"},
        {"fissioning": {"slug": "U-235", "name": "235U"}, "fissioning_state": "ground state", "neutron_energy": "0.5 MeV", "state": "ground state",
         "independent": "0.00228352 ± 0.000730726", "cumulative": "0.0622142 ± 0.000311071"},
        {"fissioning": {"slug": "U-235", "name": "235U"}, "fissioning_state": "ground state", "neutron_energy": "14 MeV", "state": "ground state",
         "independent": "0.00947521 ± 0.00303207", "cumulative": "0.0492666 ± 0.00295599"}]
    assert len(cs["yields"]) == 52                                                             # 31 fissioning nuclides, at one to four energies
    assert client.get("/api/nuclide/U-235").json()["endf"]["yields"] == []                      # it fissions; fission does not make it
    assert client.get("/api/nuclide/Og-294").json()["endf"] == {"library": "ENDF/B-VIII.1", "decays": [], "yields": []}


@built
def test_nuclide_page_shows_the_endf_sections_only_where_there_is_data():
    page = client.get("/nuclide/Cs-137").text
    assert "Decay data in ENDF/B-VIII.1" in page and "Made in fission" in page and "0.0618832 ± 0.000309416" in page
    page = client.get("/nuclide/Og-294").text
    assert "Decay data in ENDF/B-VIII.1" not in page and "Made in fission" not in page


@built
def test_gamma_search():
    first = client.get("/api/gammas", params={"energy": 1460.8}).json()[0]
    assert (first["energy"], first["intensity"], first["parent"]["slug"], first["mode"]) == ("1460.820(5)", "99.46", "K-40", "ε")
    found = client.get("/api/search", params={"q": "661.66 keV"}).json()
    assert [g["parent"]["slug"] for g in found["gammas"][:2]] == ["Ba-137", "Cs-137"]
    assert len(client.get("/api/search", params={"q": "cs"}).json()["nuclides"]) == 42


@built
def test_particle_api():
    x = client.get("/api/particle/K+").json()
    assert (x["pdgid"], x["name"], x["kind"]) == ("S010", "K±", "meson")
    assert [s["mcid"] for s in x["states"]] == [321, -321]
    assert x["properties"][0] == {"pdgid": "S010M", "description": "K± MASS", "value": "493.677 ± 0.015 MeV"}
    assert {"pdgid": "S010.1", "description": "K+ → mu+ nu_mu", "value": "(63.56 ± 0.11) %", "indent": 0, "inclusive": False} in x["decays"]
    assert client.get("/api/particle/321").json()["pdgid"] == "S010"
    assert client.get("/api/particle/J/psi(1S)").json()["pdgid"] == "M070"
    assert client.get("/api/particle/nope").status_code == 404
    assert client.get("/api/search", params={"q": "K+"}).json()["particles"][0]["pdgid"] == "S010"


@built
def test_pages():
    for path in ("/", "/nuclide/Cs-137", "/nuclide/U-238", "/nuclide/n-1", "/particle/S010", "/particle/S126",
                 "/search", "/search?q=1460.8", "/search?q=K", "/search?q=nothing+here"):
        r = client.get(path)
        assert r.status_code == 200 and "</html>" in r.text, path
    assert client.get("/nuclide/cs137").headers["location"] == "/nuclide/Cs-137"
    assert client.get("/particle/K+").headers["location"] == "/particle/S010"
    assert client.get("/nuclide/Xx-1").status_code == 404
    assert client.get("/particle/nope").status_code == 404
    assert "661.657(3)" in client.get("/nuclide/Cs-137").text


@built
def test_links_carry_the_prefix_the_site_is_served_under():
    prefixed = TestClient(app, root_path="/twister/particle-playground", follow_redirects=False)
    assert 'href="/twister/particle-playground/static/site.css"' in prefixed.get("/").text
    assert prefixed.get("/nuclide/cs137").headers["location"] == "/twister/particle-playground/nuclide/Cs-137"


def test_apps_are_served_here():
    from playground.apps import APPS
    for folder, *_ in APPS:
        r = client.get(f"/{folder}/")
        assert r.status_code == 200 and 'class="playground-home' in r.text, folder
    assert client.get("/no-such-app/").status_code == 404


@built
def test_page_links_to_the_apps():
    links = client.get("/api/particle/S010").json()["links"]
    assert links["Particle Pins"] == "/particle-pins/#p=S010"
    prefixed = TestClient(app, root_path="/twister/particle-playground")
    assert prefixed.get("/api/particle/S010").json()["links"]["Particle Pins"] == "/twister/particle-playground/particle-pins/#p=S010"
