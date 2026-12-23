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
    assert client.get("/api/nuclide/Og-294").json()["endf"] == {"library": "ENDF/B-VIII.1", "decays": [], "yields": [], "fission": []}


@built
def test_what_a_nuclides_fission_makes_and_the_full_lists():
    assert client.get("/api/nuclide/Cs-137").json()["endf"]["decays"][0]["half_life_converted"] == "30.08 ± 0.09 y"
    assert client.get("/api/nuclide/Cs-137").json()["endf"]["fission"] == []
    fission = client.get("/api/nuclide/U-235").json()["endf"]["fission"]
    assert [(f["state"], f["neutron_energy"], f["n_products"], len(f["products"])) for f in fission] == [
        ("ground state", "0.0253 eV", 1247, 40), ("ground state", "0.5 MeV", 1260, 40), ("ground state", "14 MeV", 1237, 40)]
    cumulative = [float(p["cumulative"].split(" ±")[0]) for p in fission[0]["products"]]
    assert cumulative == sorted(cumulative, reverse=True) and cumulative[0] > 0.07
    page = client.get("/nuclide/U-235").text
    assert "What its fission makes" in page and "highest cumulative yields of 1,247 products" in page and "Made in fission" not in page

    full = client.get("/api/endf/fission/U-235").json()
    assert [(g["file"], g["neutron_energy"], len(g["products"])) for g in full] == [
        ("nfy-092_U_235.endf", 0.0253, 1247), ("nfy-092_U_235.endf", 500000.0, 1260), ("nfy-092_U_235.endf", 14000000.0, 1237)]
    assert {"z": 55, "a": 137, "state": 0, "independent": 0.000599988, "independent_unc": 6.59986e-05,
            "cumulative": 0.0618832, "cumulative_unc": 0.000309416} in full[0]["products"]
    assert client.get("/api/endf/fission/Cs-137").json() == []

    rb = client.get("/api/endf/decay/Rb-92").json()[0]
    assert (rb["file"], rb["half_life_s"], [(s["radiation"], len(s["lines"])) for s in rb["spectra"]]) == (
        "dec-037_Rb_092.endf", 4.492, [("γ", 44), ("β⁻", 19), ("neutrons", 0), ("conversion and Auger electrons", 46), ("X-rays", 6)])
    assert rb["spectra"][0]["lines"][0] == {
        "energy": 386100.0, "energy_unc": 300.0, "rtyp": 1.0, "type": 0, "intensity": 0.0002432, "intensity_unc": 5.152397e-05,
        "ris": 0.0, "ris_unc": 0.0, "ricc": 0.00485, "ricc_unc": 7e-05, "rick": 0.00429, "rick_unc": 5.999999e-05, "ricl": 0.000472, "ricl_unc": 7e-06}
    assert rb["spectra"][2]["continuum"]["points"][0] == [0.0, 3.364101e-07] and rb["spectra"][1]["continuum"] is None
    assert client.get("/api/endf/decay/Xx-1").status_code == 404


@built
def test_beta_endpoint_search():
    first = client.get("/api/betas", params={"endpoint": 8095}).json()[0]
    assert first == {"endpoint": "8095 ± 6", "per_100": "95 ± 10", "kind": "allowed or non-unique forbidden",
                     "parent": {"slug": "Rb-92", "name": "92Rb"}, "state": "ground state", "half_life": "4.492 ± 0.02 s"}
    assert client.get("/api/betas", params={"endpoint": 8095, "tolerance": 0.5}).json()[1]["parent"]["slug"] == "Sn-133"
    found = client.get("/api/search", params={"q": "1175.63 keV"}).json()
    cs = next(b for b in found["betas"] if b["parent"]["slug"] == "Cs-137")       # its branch to the ground state of 137Ba
    assert (cs["endpoint"], cs["per_100"], cs["half_life"]) == ("1175.63 ± 0.17", "5.3 ± 0.2", "30.08 ± 0.09 y")
    assert "β⁻ branches with an endpoint within 5 keV of 8095" in client.get("/search?q=8095").text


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
def test_suggestions_as_you_type():
    ask = lambda q: [(x["kind"], x["label"], x["note"], x["url"]) for x in client.get("/api/suggest", params={"q": q}).json()]
    assert ask("cs")[:3] == [("element", "Cs", "all 42 nuclides", "/search?q=Cs"), ("nuclide", "¹³³Cs", "100 %", "/nuclide/Cs-133"),
                             ("nuclide", "¹³⁵Cs", "1.33 × 10⁶ y", "/nuclide/Cs-135")]
    assert ask("cs-137") == ask("Cs137") == [("nuclide", "¹³⁷Cs", "30.007 y", "/nuclide/Cs-137")]
    assert [x[1] for x in ask("137c")] == ["¹³⁷Cs", "¹³⁷Ce"]                      # a mass number, then the start of a symbol
    assert [x[1] for x in ask("137")][:3] == ["¹³⁷Ba", "¹³⁷La", "¹³⁷Cs"]          # the stable one first, then by half-life
    assert ask("137")[-1][:2] == ("energy", "137 keV")
    assert ask("Tc-99m") == [("nuclide", "⁹⁹Tc", "211100 y", "/nuclide/Tc-99")]
    assert ask("1460.8") == [("energy", "1460.8 keV", "γ rays and β⁻ endpoints near it; 1460.820(5) keV from ⁴⁰K", "/search?q=1460.8")]
    assert ask("K+") == [("particle", "K±", "particle", "/particle/S010")]
    assert ask("p")[0][:2] == ("particle", "p") and ask("P")[0][:2] == ("element", "P")      # as typed: the proton, or phosphorus
    assert [x[1] for x in ask("lam")][:2] == ["Lambda", "Lambda(1380)"]
    assert ask("zz") == ask(" ") == ask("%") == []
    assert len(ask("k")) == 8 and len(client.get("/api/suggest", params={"q": "k", "limit": 3}).json()) == 3
    prefixed = TestClient(app, root_path="/twister/particle-playground")
    assert prefixed.get("/api/suggest", params={"q": "cs137"}).json()[0]["url"] == "/twister/particle-playground/nuclide/Cs-137"
    page = prefixed.get("/").text
    assert 'data-suggest="/twister/particle-playground/api/suggest"' in page and 'src="/twister/particle-playground/static/suggest.js"' in page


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
