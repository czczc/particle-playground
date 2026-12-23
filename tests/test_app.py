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


def test_apps_are_served_here_or_sent_to_the_exhibition():
    from playground.apps import APPS, EXHIBITION, is_here
    for folder, *_ in APPS:
        r = client.get(f"/{folder}/")
        if is_here(folder):
            assert r.status_code == 200 and 'class="playground-home' in r.text, folder
        else:
            assert r.headers["location"] == f"{EXHIBITION}/{folder}/", folder
    assert client.get("/no-such-app/").status_code == 404


@built
def test_page_links_follow_an_app_that_has_moved():
    from playground.apps import is_here
    links = client.get("/api/particle/S010").json()["links"]
    if is_here("particle-pins"):
        assert links["Particle Pins"] == "/particle-pins/#p=S010"
    prefixed = TestClient(app, root_path="/twister/particle-playground")
    if is_here("particle-pins"):
        assert prefixed.get("/api/particle/S010").json()["links"]["Particle Pins"] == "/twister/particle-playground/particle-pins/#p=S010"
