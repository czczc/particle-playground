import json
import re
import shutil
import subprocess
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from playground.app import app
from playground.apps import HERE as APPS
from playground.data import APPDATA, DATA, NUCLEAR, PDG, connect

client = TestClient(app, follow_redirects=False)
built = pytest.mark.skipif(not (NUCLEAR.exists() and PDG.exists()), reason="data/ not built")
apps_built = pytest.mark.skipif(not (NUCLEAR.exists() and APPDATA.exists()), reason="data/apps.sqlite not built (python -m playground.build apps)")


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
    assert decay["gammas"][0] == {"energy": "661.657(3)", "intensity": "85.1", "electrons": "9.57"}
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
    assert "Fission products" in page and "highest cumulative yields per fission of 1,247 products" in page and "Made in fission" not in page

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
    for path, at in (("/api/betas", "endpoint"), ("/api/gammas", "energy")):        # a wider one would hold the server
        answers = [client.get(path, params={at: 1000, "tolerance": t}).status_code for t in (0, 50, 50.1, 1e9, -1, "inf", "nan")]
        assert answers == [200, 200, 422, 422, 422, 422, 422], path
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
    assert ask("cs")[:3] == [("element", "Cs", "element, 42 nuclides", "/element/Cs"), ("nuclide", "¹³³Cs", "100 %", "/nuclide/Cs-133"),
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


@built
def test_suggestions_of_nuclides_only_for_an_apps_own_box():
    ask = lambda q, limit=8: client.get("/api/suggest", params={"q": q, "kind": "nuclide", "limit": limit}).json()
    assert ask("cs-137") == [{"kind": "nuclide", "label": "¹³⁷Cs", "note": "30.007 y", "slug": "Cs-137", "url": "/nuclide/Cs-137"}]
    assert [x["slug"] for x in ask("cs")][:2] == ["Cs-133", "Cs-135"] and len(ask("cs")) == 8          # no element row first
    assert len(ask("cs", 60)) == 42 and {x["kind"] for x in ask("k", 60)} == {"nuclide"}              # every caesium; no kaon
    assert [x["slug"] for x in ask("137")] == [x["url"].split("/")[-1] for x in ask("137")] and len(ask("137")) == 8      # no energy row last
    assert ask("1460.8") == ask("lam") == ask(" ") == []
    assert client.get("/api/suggest", params={"q": "k", "kind": "particle"}).status_code == 422
    prefixed = TestClient(app, root_path="/twister/particle-playground")
    assert prefixed.get("/api/suggest", params={"q": "cs137"}).json()[0]["url"] == "/twister/particle-playground/nuclide/Cs-137"
    page = prefixed.get("/").text
    assert 'data-suggest="/twister/particle-playground/api/suggest"' in page and 'src="/twister/particle-playground/static/suggest.js"' in page


@built
def test_particle_api():
    x = client.get("/api/particle/K+").json()
    assert (x["pdgid"], x["name"], x["kind"]) == ("S010", "K±", "meson")
    assert [s["mcid"] for s in x["states"]] == [321, -321]
    assert x["properties"][0] == {"pdgid": "S010M", "description": "K± MASS", "value": "493.677 ± 0.015 MeV", "type": "M"}
    first = next(d for d in x["decays"] if d["pdgid"] == "S010.1")
    assert first == {"pdgid": "S010.1", "description": "K+ → mu+ nu_mu", "value": "(63.56 ± 0.11) %", "indent": 0, "inclusive": False,
                     "fraction": pytest.approx(0.6356, abs=1e-4), "limit": False, "range": None}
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


def test_a_redirect_to_a_page_of_this_site_names_no_host():
    # behind two proxies the host this server is asked under is not the one the reader asked
    under = "/twister/particle-playground"          # as uvicorn's --root-path hands it on: in the path as well
    prefixed = TestClient(app, root_path=under, follow_redirects=False)
    for asked, to in [("/chart-of-nuclides", "/chart-of-nuclides/"), ("/nuclide/U-238/", "/nuclide/U-238"),
                      ("/search/?q=x", "/search?q=x"), ("/static", "/static/")]:
        r = prefixed.get(under + asked)
        assert (r.status_code, r.headers["location"]) == (307, under + to), asked
    assert client.get("/s-process").headers["location"] == "/s-process/"


@built
def test_the_api_is_not_advertised():
    for address in ("/docs", "/redoc", "/openapi.json"):
        assert client.get(address).status_code == 404, address
    for page in ("/", "/nuclide/U-238"):
        text = client.get(page).text
        assert 'href="/api/' not in text and "/docs" not in text and "github.com" not in text, page


def test_apps_are_served_here():
    from playground.apps import APPS
    for folder, *_ in APPS:
        r = client.get(f"/{folder}/")
        assert r.status_code == 200 and 'class="playground-home' in r.text and 'rel="icon" href="../static/icon.svg"' in r.text, folder
    assert client.get("/no-such-app/").status_code == 404


@pytest.mark.parametrize("folder", ["chart-of-nuclides", "nuclide-trends", "double-beta", "detector-response", "kinematics", "activity", "neutron-captures", "nuclide-island"])
def test_a_page_has_what_its_script_asks_for(folder):
    """These pages are drawn by their scripts: every element the script looks up by its id is on the page."""
    from playground.apps import HERE
    page = client.get(f"/{folder}/").text
    asked = set(re.findall(r"""\$\('#([\w-]+)'\)""", (HERE / folder / "app.js").read_text()))
    assert len(asked) > 20 and not [i for i in sorted(asked) if f'id="{i}"' not in page]


@built
def test_page_links_to_the_apps():
    links = client.get("/api/particle/S010").json()["links"]
    assert links["Particle Pins"] == "/particle-pins/#p=S010"
    prefixed = TestClient(app, root_path="/twister/particle-playground")
    assert prefixed.get("/api/particle/S010").json()["links"]["Particle Pins"] == "/twister/particle-playground/particle-pins/#p=S010"


# ---- what the apps ask for as they go ----

@apps_built
def test_decay_chains_asks_for_the_lines_of_its_states():
    """A state is Z·200+N and its place among the nuclide's states; the answer is in the shape the app keeps."""
    lines = lambda states: client.get("/api/decay-chains/lines", params={"states": states}).json()
    assert lines("11082.0,11281.1,16926.0") == {                       # 137Cs, 137mBa, 210Po
        "11082.0.B-": [[283.5, 0.00058], []],                          # the 662 keV line is the isomer's, not 137Cs's
        "11281.1.IT": [[661.66, 89.9], []],
        "16926.0.a": [[803.04, 0.00122], [4516.6, 0.001233, 5304.3, 100.0]]}
    assert lines("16482.0") == {} and lines("99999.9") == {}            # 208Pb is stable; no such nuclide
    assert sorted(lines("16729.0")) == ["16729.0.B-", "16729.0.a"]     # 212Bi: every mode of a state at once
    assert client.get("/api/decay-chains/lines").status_code == 422
    assert client.get("/api/decay-chains/lines", params={"states": "137Cs"}).status_code == 422

    # one line against the ENSDF record it was made from, by way of the site's own gamma search
    k40 = client.get("/api/gammas", params={"energy": 1460.8}).json()[0]
    assert (k40["parent"]["slug"], k40["energy"], k40["intensity"]) == ("K-40", "1460.820(5)", "99.46")
    assert lines("3821.0") == {"3821.0.EC": [[1460.82, 99.46], []]}

    con = connect(APPDATA)
    count = lambda sql: con.execute(sql).fetchone()[0]
    decays = "SELECT 1 FROM decay_chains_line {} GROUP BY z, n, state, mode"
    assert count("SELECT count(*) FROM decay_chains_line") == 101035
    assert count(f"SELECT count(*) FROM ({decays.format('')})") == 2987
    assert count(f"SELECT count(*) FROM ({decays.format('WHERE NOT followed')})") == 33
    assert count(f"SELECT count(*) FROM ({decays.format('')} HAVING min(intensity) < 0)") == 341      # relative intensities only
    assert count("SELECT count(*) FROM decay_chains_line WHERE kind = 'a' AND intensity < 0") == 0


@apps_built
def test_decay_chains_searches_the_lines_by_energy():
    near = lambda **q: client.get("/api/decay-chains/lines/near", params=q).json()
    found = near(energy=661.66, window=0.05)
    assert found["total"] == 7 and found["lines"][0] == [11281, 1, "IT", 661.66, 89.9]
    assert found["lines"][3:] == [[15902, 0, "EC", 661.7, -61.54], [16113, 1, "EC", 661.7, -0.5614],       # equally near:
                                  [12291, 0, "B-", 661.7, 0.2355], [12293, 1, "B-", 661.7, 0.126]]         # the stronger first
    assert [x[4] for x in near(energy=661.66, window=0.05, least=1)["lines"]] == [89.9, -61.54]            # a relative one by its size
    alphas = near(energy=5304, window=5, kind="a", limit=2)
    assert alphas == {"total": 9, "lines": [[16926, 0, "a", 5304.3, 100.0], [19349, 0, "a", 5304.3, 5.0]]}
    assert near(energy=1e6, window=1) == {"total": 0, "lines": []}
    everything = near(energy=0, window=1e9, limit=0)["total"]
    con = connect(APPDATA)
    assert everything == con.execute("SELECT count(*) FROM decay_chains_line WHERE kind = 'g' AND followed").fetchone()[0] == 98678
    assert client.get("/api/decay-chains/lines/near", params={"energy": 1, "window": 1, "kind": "x"}).status_code == 422


@apps_built
def test_capture_skyline_asks_for_a_level_scheme():
    """Hydrogen whole: two levels, and the one gamma ray from the capture state to the ground state."""
    assert client.get("/api/capture-skyline/levels/2H_1H-N-G-E-THERMAL").json() == {
        "A": 2, "cap": 1, "gs": 0, "lv": [[0.0, "0.0", "1+", 0], [2224.573, "2224.5725", "0+,1+", 0]],
        "g": [[1, 0, "2223.245 3", 100.0, None, 1.0]], "un": 0, "nr": 1.0, "extra": []}
    ar = client.get("/api/capture-skyline/levels/41AR_40AR-N-G-POL-N-G-E-THERMAL").json()
    assert (ar["A"], ar["cap"], ar["gs"], len(ar["lv"]), len(ar["g"]), ar["un"], ar["nr"]) == (41, 20, 0, 21, 38, 8, 0.93)
    assert ar["lv"][ar["cap"]][:3] == [6098.9, "6098.9", "1/2+"]
    assert [20, 4, "4745.0 8", 55.0, None, 1.0] in ar["g"] and ar["lv"][4][1] == "1353.9"        # the strongest primary: 55 × 0.93 = 51.2 per 100
    assert client.get("/api/capture-skyline/levels/nope").status_code == 404

    brief = client.get("/api/capture-skyline/levels").json()
    assert brief["2H_1H-N-G-E-THERMAL"] == [2, 1, 0] and brief["41AR_40AR-N-G-POL-N-G-E-THERMAL"] == [21, 20, 0]
    assert (len(brief), sum(1 for _, cap, gs in brief.values() if cap >= 0 and gs >= 0)) == (287, 246)
    con = connect(APPDATA)
    count = lambda sql: con.execute(sql).fetchone()[0]
    assert sum(b[0] for b in brief.values()) == count("SELECT count(*) FROM capture_skyline_level") == 17228
    assert (count("SELECT count(*) FROM capture_skyline_gamma"), count("SELECT count(*) FROM capture_skyline_gamma WHERE to_level < 0")) == (51186, 4)
    # every scheme is of a CapGam dataset, and every CapGam dataset has one
    nuclear = connect(NUCLEAR)
    assert set(brief) == {r[0] for r in nuclear.execute("SELECT file_name FROM capgam_dataset")}


@pytest.mark.skipif(not PDG.exists(), reason="PDG file not in data/")
def test_pdg_history_asks_for_a_particle():
    """The neutron: its lifetime as the 2026 Summary Table has it, and the newest measurement with its reference."""
    n = client.get("/api/pdg-history/entry/S017").json()
    assert (list(n), len(n["q"]), len(n["refs"])) == (["q", "refs"], 33, 166)
    lifetime = n["q"]["S017T"]
    assert (list(lifetime), len(lifetime["d"]), len(lifetime["m"])) == (["d", "m", "t"], 25, 30)
    assert lifetime["d"][-1] == [[[53, 53, 0]], "AC", 1, "", 878.34745, 0.435740610729, 0.41281788864, 1.81, "s", "878.3+-0.4", 0, 0, 0, ""]
    stored = connect(PDG).execute("SELECT value, error_positive, display_value_text FROM pdgdata WHERE pdgid = 'S017T' AND edition = '2026' AND value_type = 'AC'").fetchone()
    assert tuple(stored) == (878.34744955067299, 0.43574061072923193, "878.3+-0.4")       # copied, rounded far below the error
    first = lifetime["m"][0]
    assert first == [13, "CNTR", "UCN magneto-gravit. trap", "877.82 +-0.22 +0.20-0.17", 0, 0, "s", "", 3, 877.82, 0.297321374946, 0.278028775489]
    assert n["refs"][first[0]][:4] == ["MUSEDINOVIC 2025 ", 2025, "PR C111 045501", "10.1103/PhysRevC.111.045501"]
    assert client.get("/api/pdg-history/entry/S017T").status_code == 404        # below a root
    assert client.get("/api/pdg-history/entry/nope").status_code == 404


ENTRIES = DATA / "work" / "pdg-history-entries.json"


@pytest.mark.skipif(not (PDG.exists() and ENTRIES.exists()), reason="pdg-history not built (python -m playground.build apps)")
def test_pdg_history_entries_hold_every_measurement_and_value_of_the_pdg():
    """All entries, as the app's build made them with the function the API uses, recounted against the PDG's file."""
    entries = json.loads(ENTRIES.read_text())
    db = connect(PDG)
    count = lambda sql: db.execute(sql).fetchone()[0]
    nodes = [n for e in entries.values() for n in e["q"].values()]
    assert len(entries) == 460 and all(e is not None for e in entries.values())
    assert sum(len(n.get("m", ())) for n in nodes) == count("SELECT count(*) FROM pdgmeasurement") == 43872
    # a run stands for the editions it spans: together they are every row of pdgdata, less the 109 rows of the file that
    # repeat another row of the same identifier and edition column for column (69 of them in 1970, 32 in 1965)
    rows = sum(last - first + 1 for n in nodes for run in n.get("d", ()) for first, last, _ in run[0])
    repeats = count("""SELECT sum(c - 1) FROM (SELECT count(*) c FROM pdgdata GROUP BY pdgid, edition, value_type, in_summary_table,
        limit_type, value, error_positive, error_negative, scale_factor, unit_text, display_value_text, display_power_of_ten,
        display_in_percent, confidence_level, comment)""")
    assert (rows, repeats) == (count("SELECT count(*) FROM pdgdata") - repeats, 109) and rows + repeats == 352047
    assert sum(1 for n in nodes if "d" in n) == count("SELECT count(DISTINCT pdgid) FROM pdgdata") == 18915
    for root in ("S017", "S003", "B130"):                                        # what the page is given is the same
        assert client.get(f"/api/pdg-history/entry/{root}").json() == entries[root], root


STATS = DATA / "work" / "pdg-history-stats.json"


@pytest.mark.skipif(not (APPDATA.exists() and STATS.exists()), reason="pdg-history not built (python -m playground.build apps)")
def test_pdg_history_asks_for_its_statistics():
    """The tables give back what the app's engine worked out (tools/stats.mjs), whole."""
    stats = client.get("/api/pdg-history/stats").json()
    assert stats == json.loads(STATS.read_text())
    assert (len(stats["cal"]), len(stats["jumps"]), len(stats["tense"]), len(stats["hunts"])) == (47, 120, 174, 158)
    assert stats["jumps"][0] == ["M004.20", 2007, 2008, 33.6] and stats["tense"][0] == ["B130M0", 7.22, 0, 1] and stats["hunts"][0] == ["S000M", 27, 1968, 2025]
    c = next(c for c in stats["cal"] if c["year"] == 1990)
    assert sum(c["hist"]) + c["out"] == c["n"] and c["w1"] <= c["w2"] <= c["w3"] <= c["n"] and len(c["hist"]) == 50
    assert {k: stats[k] for k in ("counted", "moves3", "moves5", "withS", "ideograms")} == {"counted": 7112, "moves3": 328, "moves5": 117, "withS": 1040, "ideograms": 2112}


@built
def test_api_answers_carry_a_validator_and_an_unchanged_one_is_not_sent_again(monkeypatch):
    import playground.app
    for path in ("/api/nuclide/Cs-137", "/api/suggest?q=cs", "/api/gammas?energy=1460.8", "/api/particle/S010", "/api/pdg-history/entry/S017"):
        first = client.get(path)
        tag = first.headers["etag"]
        assert first.status_code == 200 and first.headers["cache-control"] == "no-cache" and tag == f'W/"{playground.app.validator()}"', path
        again = client.get(path, headers={"If-None-Match": tag})
        assert (again.status_code, again.content, again.headers["etag"], again.headers["cache-control"]) == (304, b"", tag, "no-cache"), path
    # the same validator as a compressing proxy hands it back, or among others
    assert client.get("/api/nuclide/Cs-137", headers={"If-None-Match": tag[2:-1] + '-gzip"'}).status_code == 304
    assert client.get("/api/nuclide/Cs-137", headers={"If-None-Match": f'"other", {tag}'}).status_code == 304
    assert client.get("/api/nuclide/Cs-137", headers={"If-None-Match": 'W/"0123456789abcdef0123"'}).status_code == 200
    # behind the proxy's prefix too
    prefixed = TestClient(app, root_path="/twister/particle-playground")
    assert prefixed.get("/api/particle/S010", headers={"If-None-Match": tag}).status_code == 304
    # a rebuilt database or updated code is another validator: what a browser holds is then sent anew
    monkeypatch.setattr(playground.app, "CODE", "changed")
    changed = client.get("/api/nuclide/Cs-137", headers={"If-None-Match": tag})
    assert changed.status_code == 200 and changed.headers["etag"] != tag and changed.json()["slug"] == "Cs-137"
    monkeypatch.undo()
    # only answers: not a refusal, and not the pages or the files, which have their own
    assert "etag" not in client.get("/api/nuclide/Xx-1").headers and "etag" not in client.get("/api/decay-chains/lines").headers
    assert "etag" not in client.get("/nuclide/Cs-137").headers
    for path in ("/static/suggest.js", "/chart-of-nuclides/", "/chart-of-nuclides/app.js"):         # the files too, each by its own ETag
        first = client.get(path)
        again = client.get(path, headers={"If-None-Match": first.headers["etag"]})
        assert first.headers["etag"].startswith('"') and (first.status_code, again.status_code) == (200, 304), path
        assert first.headers["cache-control"] == again.headers["cache-control"] == "no-cache", path


@apps_built
def test_an_apps_list_is_made_once_for_all_readers(monkeypatch):
    import playground.app
    site, path = playground.app, "/api/capture-skyline/datasets"
    made, skyline = [], site.capture.skyline
    monkeypatch.setattr(site.capture, "skyline", lambda con: made.append(1) or skyline(con))
    monkeypatch.setattr(site, "KEPT", {})

    with TestClient(app) as one, ThreadPoolExecutor(6) as pool:                 # six readers of one server at once
        answers = [*pool.map(lambda _: one.get(path), range(6)), one.get(path, params={"anything": 1})]
    assert len(made) == 1 and {a.status_code for a in answers} == {200} and len({a.content for a in answers}) == 1
    con = connect(NUCLEAR)
    assert answers[0].json() == json.loads(json.dumps(skyline(con)))
    con.close()
    assert answers[0].headers["content-type"] == "application/json" and answers[0].headers["etag"] == answers[-1].headers["etag"]
    monkeypatch.setattr(site, "CODE", "changed")                                # a rebuilt database or updated code: made anew
    assert client.get(path).headers["etag"] != answers[0].headers["etag"] and len(made) == 2
    # only what is the same for every reader
    assert {path, "/api/home/map"} < site.lists() and not site.lists() & {"/api/gammas", "/api/search", "/api/suggest", "/api/decay-chains/lines/near", "/api/nuclide/{name}"}


@apps_built
def test_particle_pins_asks_for_its_pins():
    pins = client.get("/api/particle-pins/pins").json()
    assert (list(pins), len(pins["p"]), len(pins["left"]), pins["file"], pins["hbar"]) == (["info", "file", "hbar", "p", "left"], 397, 41, "pdgall-2026.0.sqlite", 6.582119569e-22)
    assert pins["p"][0] == {"i": "S043", "n": "W", "f": "G", "m": {"id": "S043M", "x": "80.3625+-0.0077", "u": "GeV", "p": 0, "v": 80362.5, "hi": 7.7, "lo": 7.7},
                            "k": "G", "w": {"id": "S043W", "x": "2.14+-0.05", "u": "GeV", "p": 0, "v": 2137.328174, "hi": 53.656225, "lo": 53.656225},
                            "J": "1", "c": [-1.0, 1.0], "fl": 24}                           # a key only where there is a value: no I, G, P, C, q
    rho = next(p for p in pins["p"] if p["i"] == "M009")
    assert (rho["cs"], rho["q"], rho["c"], rho["m"]["id"], rho["w"]["id"]) == ("0", "lL", [-1.0, 0.0, 1.0], "M009M0", "M009W0")
    assert pins["left"][:2] == [["S000", "gamma", "mass is a limit"], ["G021", "g", "no mass"]]
    assert sum(1 for p in pins["p"] if "w" in p) == sum(1 for p in pins["p"] if "k" in p) == 360
    assert "Particle Data Group" in pins["info"]["citation"] and pins["info"]["license"] == "CC BY 4.0"


@apps_built
def test_chart_of_nuclides_asks_for_its_chart():
    chart = client.get("/api/chart-of-nuclides/chart").json()
    assert (list(chart), chart["date"], chart["ensdf"], len(chart["sym"]), len(chart["rows"])) == (["date", "ensdf", "sym", "names", "cols", "rows"], "2026-11-23", "2026-12-07", 119, 3614)
    assert (chart["sym"][55], chart["names"][55], chart["names"][0], chart["sym"][118]) == ("Cs", "caesium", "neutron", "Og")
    cols = chart["cols"]
    assert len(cols) == 45 and list(cols)[:3] == ["bea", "ldm", "gap"] and list(cols)[-7:] == ["z", "n", "lt", "ab", "me", "dme", "yr"]
    # a column that is mostly empty comes by index, the others whole
    assert sorted(k for k, v in cols.items() if isinstance(v, dict)) == sorted(
        ["e0", "e2", "e22", "e3", "e4", "r42", "beta2", "be42", "sng", "snf", "ab"] + [f + y for f in ("fy", "cfy") for y in ("235", "238", "239", "241", "252")])
    assert all(len(v) == 3614 for v in cols.values() if isinstance(v, list)) and len(cols["ab"]) == 287
    i = next(i for i in range(3614) if (cols["z"][i], cols["n"][i]) == (55, 82))                # 137Cs
    assert (cols["me"][i], cols["dme"][i], cols["qb"][i], cols["yr"][i]) == (-86545.772, 0.302, 1175.629, 1951)      # NuDat's Q is 1175.6285: seven figures
    assert chart["rows"][i] == ["30.007 ± 0.023 y", "30.01 y", "7/2+", [["B-", 100, ""]], 0, [], "Argonne, USA", 3, [[661.66, 85.1, 1]]]   # 662 keV, by way of 137mBa
    con = connect(APPDATA)
    assert con.execute("SELECT count(*), sum(lt = 99) FROM chart_of_nuclides_nuclide").fetchone()[:] == (3614, 253)


@apps_built
def test_decay_chains_asks_for_its_nuclides():
    chains = client.get("/api/decay-chains/nuclides").json()
    assert (list(chains), chains["date"], len(chains["sym"]), chains["sym"][0], chains["sym"][55], len(chains["nuc"])) == (["date", "sym", "nuc"], "2026-11-23", 119, "n", "Cs", 3614)
    cs = next(r for r in chains["nuc"] if r[:2] == [55, 82])
    assert cs == [55, 82, 8.976327, "30.007 ± 0.023 y", "7/2+", [["B-", 100, ""]], None, [1175.6, -3113.4, -4162.4], [], -86545.772, 0, 3, {"0:B-": [[1, 0.947]]}]
    con = connect(APPDATA)
    assert con.execute("SELECT count(*), sum(lt = 99), sum(feeds != '{}') FROM decay_chains_nuclide").fetchone()[:] == (3614, 253, 209)
    assert sum(len(r[12]) for r in chains["nuc"]) == 235                          # decays that feed an isomer, among 209 nuclides


@built
def test_capture_skyline_asks_for_its_datasets():
    """Packed on request from the CapGam and NIST tables; hydrogen whole, and the counts."""
    sky = client.get("/api/capture-skyline/datasets").json()
    assert (list(sky), sky["baked"], len(sky["ds"]), len(sky["el"]), len(sky["nat"]), len(sky["sym"])) == (["baked", "ds", "el", "nat", "sym"], "2026-12-01", 287, 89, 84, 84)
    assert sky["ds"][0] == {"z": 1, "a": 1, "sym": "H", "dsid": "1H(N,G) E=THERMAL", "file": "2H_1H-N-G-E-THERMAL", "mod": "2026-12-01",
                            "pdf": "https://www.nndc.bnl.gov/ensnds/2/H/ng_E_thermal.pdf", "xs": [0.3326, "0.3326 7"], "nr": 1, "sn": 2224.57,
                            "ab": 0.999885, "e": "2223.245 3", "i": [100], "p": "1"}
    assert [(d["z"], d["a"], d["dsid"]) for d in sky["ds"]] == sorted((d["z"], d["a"], d["dsid"]) for d in sky["ds"])
    con = connect(NUCLEAR)
    assert sum(len(d["i"]) for d in sky["ds"]) == sum(d["e"].count("|") + 1 for d in sky["ds"]) == con.execute("SELECT count(*) FROM capgam_gamma").fetchone()[0] == 79038
    assert all(len(d["p"]) == len(d["i"]) for d in sky["ds"]) and sum(d["nr"] is not None for d in sky["ds"]) == con.execute("SELECT count(*) FROM capgam_dataset WHERE nr IS NOT NULL").fetchone()[0]
    assert (sky["el"]["18"], sky["sym"]["1"], sky["nat"]["1"][0][:2]) == (["Ar", "Argon"], "H", [1, 0.999885])
    # every product is the target plus a neutron, which the separation energy takes for granted
    assert con.execute("SELECT count(*) FROM capgam_dataset WHERE product_id != target_id + 1").fetchone()[0] == 0


@apps_built
def test_particle_flora_asks_for_its_table():
    flora = client.get("/api/particle-flora/table").json()
    assert (list(flora), flora["pdg"]["file"], len(flora["rows"]), len(flora["anti"]), flora["anti"][0]) == (["baked", "pdg", "rows", "anti"], "pdgall-2026.0.sqlite", 147, 122, [-1, "d_bar"])
    neutron = next(r for r in flora["rows"] if r[0] == 2112)
    assert neutron[:6] == [2112, "neutron", "Baryon", 0, 0.9395654219, 7.49416e-28]                # GeV; the width is hbar over the lifetime
    assert neutron[7] == {"id": "S017", "m": "939.5654219 ± 0.0000005 MeV", "om": 0.939565, "ow": 0.0, "w": "878.3 ± 0.4 s", "k": "T"}
    higgs = next(r for r in flora["rows"] if r[0] == 25)
    assert [0.53, [5, -5], ["S126.4", "53 ± 8 %", ""]] in higgs[6] and [0.0, [2, -2]] in higgs[6]   # a channel with the PDG's number, and one without
    # the PDG has an entry for each of the particles, and a value for half of the channels drawn
    channels = [ch for r in flora["rows"] for ch in r[6]]
    assert (all(r[7]["id"] for r in flora["rows"]), len(channels), sum(ch[0] > 0 for ch in channels), sum(len(ch) > 2 and ch[2][0] != "" for ch in channels)) == (True, 1012, 930, 465)
    codes = {r[0] for r in flora["rows"]}
    assert {12, 14, 16, 21, 22, 20413} <= codes and not {0, 81, 2101, 5212, 1000022} & codes      # the massless ones stay; what the PDG has not measured does not
    con = connect(APPDATA)
    assert con.execute("SELECT count(*), count(pdgid) FROM particle_flora_channel").fetchone()[:] == (1012, 467)       # with gg and cc of the Higgs, whose identifier is empty


@apps_built
def test_pdg_history_asks_for_its_list_of_identifiers():
    index = client.get("/api/pdg-history/index").json()
    assert (list(index), index["file"], index["info"]["edition"], index["editions"][0], index["editions"][-1], len(index["editions"]), len(index["nodes"])) == (
        ["info", "file", "editions", "nodes"], "pdgall-2026.0.sqlite", "2026", 1958, 2026, 54, 21572)
    nodes = index["nodes"]
    assert nodes[0] == ["S000", -1, "gamma", "PART", "G", 0, 0, 0]
    lifetime = next(n for n in nodes if n[0] == "S017T")
    assert lifetime == ["S017T", 16483, "n MEAN LIFE", "T", "D0", 52, 1958, 30] and nodes[lifetime[1]][0] == "S017"       # it stands under the neutron
    assert all(-1 <= n[1] < k for k, n in enumerate(nodes))                                       # a parent comes before its children
    db = connect(PDG)
    count = lambda sql: db.execute(sql).fetchone()[0]
    assert sum(n[1] == -1 for n in nodes) == 460
    assert sum(n[7] for n in nodes) == count("SELECT count(*) FROM pdgmeasurement") == 43872
    assert sum(n[5] > 0 for n in nodes) == count("SELECT count(DISTINCT pdgid) FROM pdgdata") == 18915
    assert sum(n[5] for n in nodes) == count("SELECT count(*) FROM (SELECT DISTINCT pdgid, edition FROM pdgdata)")


@apps_built
def test_who_measured_the_book_asks_for_its_bill():
    """The shape and a few rows; tests/test_apps.py recounts the numbers from the PDG's file."""
    bill = client.get("/api/pdg-playbill/bill").json()
    assert list(bill) == ["info", "total", "blank", "coded", "codes", "off", "offMeas", "shown", "keyed", "keyedMeas", "fields", "book", "oldest", "acts", "roots", "q"]
    assert (bill["total"], bill["blank"], bill["coded"], bill["codes"], bill["offMeas"], bill["shown"]) == (43872, 954, 42918, 422, 7917, 35001)
    assert (len(bill["acts"]), len(bill["off"]), len(bill["q"]), len(bill["roots"]), len(bill["oldest"]), len(bill["fields"])) == (407, 15, 841, 390, 14, 6)
    babar = bill["acts"][0]
    assert babar[:8] == ["BABR", "BaBar Collab", 0, 3359, 2000, 564, 803.57, 519] and babar[8][0] == [2001, 31, 3, 0.05] and babar[10][0] == [0, 1, 2013, "LEES 2013Q"]
    assert sum(y[1] for y in babar[8]) == babar[3] and sum(y[2] for y in babar[8]) == babar[4]
    assert bill["off"][0] == ["DPWA", "Energy-dependent partial-wave analysis", 4918, 475.3] and bill["oldest"][0] == [1965, 95, "HBC", "PJERROU 1965B", 0.67]
    assert bill["q"][0] == ["M004.1", "φ(1020) → K<sup>+</sup> K<sup>−</sup>", 33] and bill["roots"][0] == "γ"
    assert {k: v for k, v in bill["book"].items() if k not in ("byYear", "before")} == {
        "values": 6783, "several": 2112, "single": 3534, "untraced": 1137, "limits": 2133, "uncoded": 86.66, "off": 526.89, "onBill": 5032.45, "traced": 5646, "median": 2013}
    assert bill["info"]["edition"] == 2026 and bill["info"]["keyDate"] == "November 17, 2014"


@pytest.mark.skipif(not (NUCLEAR.exists() and APPDATA.exists()), reason="data/ not built")
def test_reactor_antineutrinos_asks_for_its_nuclides():
    reactor = client.get("/api/reactor-antineutrinos/nuclides").json()
    assert reactor["fuels"] == [{"name": "U235", "file": "nfy-092_U_235.endf", "e": 0.0253}, {"name": "U238", "file": "nfy-092_U_238.endf", "e": 500000.0},
                                {"name": "Pu239", "file": "nfy-094_Pu_239.endf", "e": 0.0253}, {"name": "Pu241", "file": "nfy-094_Pu_241.endf", "e": 0.0253}]
    mix = reactor["mix"]                 # the Review's, for the oscillation
    assert (mix["s12"], round(mix["s13"], 4), mix["text"]["dm21"], mix["text"]["dm32"]) == (0.307, 0.0217, "(7.60 ± 0.17) × 10⁻⁵ eV²", ["(2.445 ± 0.023) × 10⁻³ eV²", "(−2.52 ± 0.04) × 10⁻³ eV²"])
    assert mix["dm32"][1] < 0 < mix["dm32"][0]
    nuc = reactor["nuc"]
    rb = next(n for n in nuc if (n["z"], n["a"], n["m"]) == (37, 92, 0))
    assert {k: v for k, v in rb.items() if k != "b"} == {"z": 37, "a": 92, "m": 0, "l": 1, "yi": [0.0313173, 0.0147487, 0.0160755, 0.0133357],
                                                         "yc": [0.0481523, 0.0415435, 0.0192056, 0.0195926], "s": 0, "t": 4.492,
                                                         "md": [["1", 0.999893, 330, 8094.8], ["15", 0.000107, 329, 808.9]], "mnu": 4275.0}
    assert (len(rb["b"]), rb["b"][0]) == (19, [8095, 0.95, 1]) and (nuc[330]["z"], nuc[330]["a"]) == (38, 92)       # its strongest branch; it decays to 92Sr
    # its yields against the library's own, by way of the site's list of a fission's products
    for k, fuel in enumerate(("U-235", "U-238", "Pu-239", "Pu-241")):
        group = next(g for g in client.get(f"/api/endf/fission/{fuel}").json() if g["neutron_energy"] == reactor["fuels"][k]["e"])
        product = next(p for p in group["products"] if (p["z"], p["a"], p["state"]) == (37, 92, 0))
        assert (product["independent"], product["cumulative"]) == (rb["yi"][k], rb["yc"][k]), fuel
    assert client.get("/api/endf/decay/Rb-92").json()[0]["half_life_s"] == rb["t"]
    # 1,324 nuclides; 734 with beta-minus branches, 273 of them fitted to the library's continuous spectrum
    assert (len(nuc), sum("b" in n for n in nuc), sum(n.get("f", 0) for n in nuc), sum(len(n.get("b", ())) for n in nuc)) == (1324, 734, 273, 17308)
    assert (sum(n["l"] for n in nuc), sum(n["s"] for n in nuc), sum(n["m"] > 0 for n in nuc)) == (1156, 137, 201)


@built
def test_neutron_cross_sections_of_a_nuclide():
    """40Ar in Lib81: the table, its reactions, one curve, and the page's section. Numbers are the table's own."""
    tables = client.get("/api/lib81/Ar-40").json()
    assert [{k: v for k, v in t.items() if k != "reactions"} for t in tables] == [{
        "file": "18040.10c", "archive": "Lib81.tgz", "zaid": "18040.10c", "state": "ground state", "awr": 39.6191, "kt": 2.53e-08,
        "processed": "10/10/24", "points": 23581}]
    by = {r["mt"]: r for r in tables[0]["reactions"]}
    assert len(by) == 38 and 444 not in by and 18 not in by
    assert by[102] == {"mt": 102, "reaction": "capture (n,γ)", "q": 6.099042, "summed": False, "thermal": 0.660019, "points": 9362, "from": 1e-11, "to": 20.0}
    assert by[16] == {"mt": 16, "reaction": "(n,2n)", "q": -9.869134, "summed": False, "thermal": None, "points": 17, "from": 10.11824, "to": 20.0}
    assert by[4] == {"mt": 4, "reaction": "inelastic scattering (n,n′)", "q": None, "summed": True, "thermal": None, "points": 45, "from": 1.497739, "to": 20.0}
    assert by[4]["from"] == by[51]["from"] and by[1]["thermal"] == 1.315197

    curve = client.get("/api/lib81/Ar-40/102").json()
    assert {k: v for k, v in curve.items() if k not in ("energy", "sigma")} == {"file": "18040.10c", "mt": 102, "reaction": "capture (n,γ)"}
    assert len(curve["energy"]) == len(curve["sigma"]) == 9362 and curve["energy"] == sorted(curve["energy"])
    assert (curve["energy"][:2], curve["energy"][-1], curve["sigma"][:2], curve["sigma"][-1]) == ([1e-11, 5.3125e-06], 20.0, [33.20043, 0.04509216], 1.881076e-05)
    assert client.get("/api/lib81/Ar-40/18").status_code == 404 and client.get("/api/lib81/Ar-40/102?state=1").status_code == 404
    assert client.get("/api/lib81/Cs-111").json() == [] and client.get("/api/lib81/Nope").status_code == 404

    # hydrogen's capture at 0.0253 eV; 240U's fission is given only by its parts and is added up here
    h = {r["mt"]: r for r in client.get("/api/lib81/H-1").json()[0]["reactions"]}
    assert (h[102]["thermal"], h[102]["q"], h[2]["thermal"]) == (0.3326076, 2.224648, 30.08117)
    assert [(r["mt"], r["summed"]) for r in client.get("/api/lib81/U-240").json()[0]["reactions"] if r["summed"]] == [(4, True), (18, True)]
    # an isomer as the target: 180mTa, from the erratum
    ta = client.get("/api/lib81/Ta-180").json()
    assert [(t["file"], t["archive"], t["state"], t["processed"], t["points"]) for t in ta] == [
        ("73180.10c", "Lib81.tgz", "ground state", "10/10/24", 591), ("1073180.10c", "Pt-Ta-Lib81.tar.gz", "first isomer", "01/12/26", 13335)]
    assert client.get("/api/lib81/Ta-180/102?state=1").json()["file"] == "1073180.10c"

    x = client.get("/api/nuclide/Ar-40").json()["cross_sections"][0]
    assert {k: v for k, v in x.items() if k != "reactions"} == {"state": "ground state", "state_number": 0, "file": "18040.10c", "erratum": False,
                                                              "made": "2024-10-10", "points": 23581, "top": "20 MeV"}
    assert [(r["mt"], r["slot"], r["open"]) for r in x["reactions"][:8]] == [
        (1, 1, True), (2, 2, True), (102, 3, True), (4, 5, False), (16, 6, False), (103, 7, False), (107, 8, False), (17, 0, False)]
    assert x["reactions"][2] == {"mt": 102, "reaction": "capture (n,γ)", "summed": False, "points": 9362, "q": "6.099042", "starts": "", "thermal": "0.660019", "slot": 3, "open": True}
    assert x["reactions"][4]["starts"] == "10.11824 MeV"
    page = client.get("/nuclide/Ar-40").text
    assert 'data-curves="/api/lib81/Ar-40" data-state="0"' in page and page.count('type="checkbox"') == 38 and "static/cross-sections.js" in page
    assert 'value="102" data-name="capture (n,γ)" data-slot="3" checked' in page
    assert "On the first isomer" in client.get("/nuclide/Ag-110").text              # the library has 110mAg and not 110Ag
    bare = client.get("/nuclide/Cs-111").text
    assert 'id="neutrons"' not in bare and "cross-sections.js" not in bare and 'id="neutrons"' in page


@built
def test_every_reaction_number_of_lib81_has_a_name():
    from playground import fmt
    con = connect(NUCLEAR)
    assert con.execute("SELECT count(*), count(DISTINCT nuclide_id), sum(points) FROM lib81_table").fetchone()[:] == (558, 546, 6178742)
    assert con.execute("SELECT count(*), sum(points), sum(length(energy) = 8 * points AND length(sigma) = 8 * points) FROM lib81_reaction").fetchone()[:] == (32769, 7375643, 32769)
    numbers = [r[0] for r in con.execute("SELECT DISTINCT mt FROM lib81_reaction")]
    assert len(numbers) == 343 and not [mt for mt in numbers if fmt.reaction(mt) == f"reaction {mt}"]
    assert (fmt.reaction(53), fmt.reaction(91), fmt.reaction(600), fmt.reaction(849), fmt.reaction(28)) == (
        "(n,n′) to level 3", "(n,n′) to the continuum", "(n,p) to the ground state", "(n,α) to the continuum", "(n,np)")


@apps_built
def test_a_neutron_in_matter_asks_for_its_elements():
    import base64
    import struct
    index = client.get("/api/neutron-in-matter/index").json()
    assert {k: v for k, v in index.items() if k not in ("el", "cap", "angE")} == {
        "library": "ENDF/B-VIII.1", "ace": "Lib81 (LANL, released 2025-09-11; Pt and 180mTa from its erratum of 2026-06-15)",
        "kT": 0.0253, "T": 293.6, "tol": 0.01, "emax": 20000000.0}
    assert (len(index["el"]), len(index["cap"]), len(index["angE"])) == (84, 260, 44)
    assert index["el"]["Ar"] == {"z": 18, "name": "argon", "sum": 100.0, "iso": [[36, 0.3336, 35.967478], [38, 0.0629, 37.962718], [40, 99.6035, 39.962396]], "w": 39.94781}
    assert index["el"]["H"]["iso"][2] == [3, 0.0, 3.015501]                         # tritium, which is not in nature
    con = connect(NUCLEAR)                                                          # the abundances are NIST's
    assert [[a, ab] for a, ab, _ in index["el"]["Ar"]["iso"]] == [[r["a"], round(r["abundance"] * 100, 8)] for r in con.execute(
        "SELECT a, abundance FROM nist_isotope WHERE z = 18 AND abundance IS NOT NULL ORDER BY a")]

    argon = client.get("/api/neutron-in-matter/element/Ar").json()
    assert (argon["sym"], argon["z"]) == ("Ar", 18)
    assert [(n["a"], n["ab"], n["awr"], n["m"], n["np"]) for n in argon["iso"]] == [
        (36, 0.3336, 35.6585, 35.967478, 185), (38, 0.0629, 37.6366, 37.962718, 220), (40, 99.6035, 39.6191, 39.962396, 12061)]
    assert all(set(n) == {"a", "ab", "awr", "m", "np", "E", "el", "g", "x", "xl", "ang", "n", "nn"} for n in argon["iso"])
    first = argon["iso"][0]
    energies = struct.unpack("<185f", base64.b64decode(first["E"]))
    assert (energies[0], energies[-1]) == (struct.unpack("<f", struct.pack("<f", 1e-5))[0], 2e7) and list(energies) == sorted(energies)
    assert (len(base64.b64decode(first["el"])), len(base64.b64decode(first["ang"]))) == (2 * 185, 33 * 44)
    assert [(n["a"], n["np"]) for n in client.get("/api/neutron-in-matter/element/H").json()["iso"]] == [(1, 34), (2, 43), (3, 41)]
    assert sum(len(e["iso"]) for e in index["el"].values()) == 289
    assert sum(n["np"] for s in index["el"] for n in client.get(f"/api/neutron-in-matter/element/{s}").json()["iso"]) == 1673459

    water = client.get("/api/neutron-in-matter/bound/h2o").json()
    assert (water["id"], water["title"], water["emax"], water["ne"]) == ("h2o", "H in H2O - ENDF/B-VIII.1 - 293.6 K - October 13, 2024", 10.0, 118)
    assert set(water) == {"id", "title", "emax", "ne", "E", "s", "eo", "em", "mu"} and len(base64.b64decode(water["eo"])) == 118 * 17 * 4
    poly = client.get("/api/neutron-in-matter/bound/poly").json()
    assert (poly["ne"], poly["nc"]) == (109, 20) and set(poly) == set(water) | {"Ee", "se", "nc", "emu"}
    assert client.get("/api/neutron-in-matter/element/Tc").status_code == 404 and client.get("/api/neutron-in-matter/bound/d2o").status_code == 404
    # its page is gone: the old address, with or without the slash, leads to the app that took its place
    under = TestClient(app, root_path="/twister/particle-playground", follow_redirects=False)
    for old in ("/neutron-in-matter/", "/neutron-in-matter"):
        assert under.get(old).headers["location"] == "/twister/particle-playground/detector-response/#s=neutron+2.45"
    assert client.get("/neutron-in-matter/core.js").status_code == client.get("/detector-response/").status_code == 200
    assert "neutron-in-matter" not in client.get("/").text and client.get("/neutron-in-matter/app.js").status_code == 404


@apps_built
def test_shielding_asks_for_an_element_s_photon_cross_sections():
    import base64
    import struct
    lead = client.get("/api/shielding/element/Pb").json()
    assert list(lead) == ["sym", "z", "e", "coh", "inc", "pe", "pair"] and (lead["sym"], lead["z"]) == ("Pb", 82)
    e = lead["e"]
    assert (len(e), e[0], e[-1]) == (419, 1000.0, 20000000.0) and all(len(lead[k]) == 419 for k in ("coh", "inc", "pe", "pair"))
    assert e == sorted(e)
    edges = [k for k in range(len(e) - 1) if e[k] == e[k + 1]]                  # an absorption edge is there twice: below, then above
    assert len(edges) == 9 and (e[edges[-1]], lead["pe"][edges[-1]], lead["pe"][edges[-1] + 1]) == (88011.0, 531.754, 2502.78)      # the K edge
    k = e.index(1e6)
    assert [lead[name][k] for name in ("coh", "inc", "pe", "pair")] == [0.956686, 17.159, 6.23139, 0.0]     # barns per atom at 1 MeV
    hydrogen = client.get("/api/shielding/element/H").json()
    assert (len(hydrogen["e"]), hydrogen["pair"][0], hydrogen["pair"][-1], hydrogen["inc"][-1]) == (294, 0.0, 0.005651, 0.0302381)
    assert tuple(connect(APPDATA).execute("SELECT count(*), sum(points), min(z), max(z) FROM shielding_photon").fetchone()) == (100, 40490, 1, 100)
    # the γ rays of capture: one CapGam dataset a target, with the energy the capture releases
    h = client.get("/api/shielding/capture/H").json()
    assert h == {"sym": "H", "z": 1, "iso": [
        {"a": 1, "file": "2H_1H-N-G-E-THERMAL", "dsid": "1H(N,G) E=THERMAL", "normalized": 1, "sn": 2224.57, "listed": 2223.24, "e": [2223.245], "i": [100.0]},
        {"a": 2, "file": "3H_2H-N-G-E-THERMAL", "dsid": "2H(N,G) E=THERMAL", "normalized": 1, "sn": 6257.23, "listed": 6250.26, "e": [6250.258], "i": [100.0]}]}
    iron = client.get("/api/shielding/capture/Fe").json()["iso"]
    assert [(i["a"], i["normalized"], i["sn"], i["listed"], len(i["e"])) for i in iron] == [
        (54, 0, 9298.1, None, 42), (56, 1, 7646.08, 7762.14, 252), (57, 1, 10044.6, 9693.93, 99), (58, 1, 6581.01, 6582.56, 141)]
    assert all(i["e"] == sorted(i["e"]) and len(i["i"]) == len(i["e"]) and min(i["i"]) > 0 for i in iron)
    assert client.get("/api/shielding/capture/He").json() == {"sym": "He", "z": 2, "iso": []}                # CapGam has nothing for helium
    assert tuple(connect(APPDATA).execute("SELECT count(*), sum(normalized), sum(lines) FROM shielding_capture").fetchone()) == (254, 182, 63088)
    assert client.get("/api/shielding/capture/Xx").status_code == client.get("/api/shielding/fast/Xx").status_code == 404
    # the γ rays of the other reactions: iron-56 gives one photon of 847 keV a collision under its second level
    fast = client.get("/api/shielding/fast/Fe").json()
    i56 = next(i for i in fast["iso"] if i["a"] == 56)["n"]
    k, many = next(k for k, e in enumerate(i56["e"]) if e > 1.2e6), len(i56["lines"]) + len(fast["bins"]) - 1
    row = struct.unpack(f"<{many}H", base64.b64decode(i56["w"])[2 * many * k:2 * many * (k + 1)])
    assert i56["y"][k] == pytest.approx(1, abs=0.01) and i56["lines"][row.index(65535)] == pytest.approx(846800, abs=200) and sum(row) < 66000
    assert 8.6e5 < i56["e"][0] < 8.65e5 and [i["a"] for i in client.get("/api/shielding/fast/Xe").json()["iso"] if "n" in i] == [124, 131]
    assert dict(connect(APPDATA).execute("SELECT channel, count(*) FROM shielding_fast GROUP BY channel").fetchall()) == {"n": 208, "x": 167}
    assert client.get("/api/shielding/element/Xx").status_code == 404
    assert client.get("/api/shielding/element/pb").status_code == 404
    assert 'href="/shielding/"' in client.get("/").text


@apps_built
def test_hadron_cross_sections_asks_for_its_measurements():
    d = client.get("/api/hadron-cross-sections/data").json()
    assert list(d) == ["beams", "nucleons", "fit", "glauber", "pdg", "sets", "points", "targets", "data"]
    assert (d["sets"], d["points"], len(d["data"]), len(d["targets"]), sum(len(s["points"]) for s in d["data"])) == (229, 6204, 229, 29, 6204)
    assert list(d["beams"]) == ["pi+", "pi-", "K+", "K-", "p", "pbar", "n", "Lambda", "Sigma-"] and d["beams"]["pi+"] == {"label": "π⁺", "mass": 0.13957}
    first = d["data"][0]                                    # the PDG's file of the π⁺p total cross section
    assert {k: first[k] for k in ("beam", "target", "kind", "word", "source", "given", "note")} == {
        "beam": "pi+", "target": "p", "kind": "total", "word": "total", "source": "pdg", "given": "p", "note": None}
    assert first["points"][0] == [0.10149, 0.09364, 0.10897, 6.4, 2.1, 2.1, 2.1, 2.1, None, None, 0] and first["refs"][0] == "LEONARD 54 PR 93, 568"
    argon = [s for s in d["data"] if s["target"] == "Ar"]
    assert [(s["beam"], s["word"], s["source"], len(s["points"])) for s in argon] == [
        ("pi+", "total inelastic", "hepdata", 3), ("pi+", "absorption", "hepdata", 3), ("pi+", "charge exchange", "hepdata", 3),
        ("pi+", "other inelastic", "hepdata", 3), ("pi-", "total hadronic", "paper", 6), ("pi-", "total hadronic", "paper", 10),
        ("K+", "total inelastic", "paper", 4), ("K+", "total inelastic", "paper", 2)]
    assert argon[4]["points"][0][3:6] == [1460.0, 100.0, 100.0] and argon[6]["points"][0][3:] == [369.0, 47.0, 47.0, 16.4012195, 16.4012195, 44.0, 44.0, 0]
    assert {t["sym"]: (t["material"], t["density"]) for t in d["targets"] if t["sym"] in ("p", "n", "Ar")} == {
        "p": ("hydrogen_liquid", 0.0708), "n": (None, None), "Ar": ("argon_liquid", 1.396)}
    # what the page calculates on a nucleus from: the rms charge radius of the most abundant isotope
    assert {t["sym"]: (t["isotope"], t["radius"]) for t in d["targets"] if t["sym"] in ("d", "Ar", "Pb")} == {"d": (None, None), "Ar": (40, 3.4274), "Pb": (208, 5.5012)}
    assert {k: d["glauber"][k] for k in ("from", "to", "oscillator", "surface")} == {"from": 5.0, "to": 1000.0, "oscillator": 8, "surface": 2.4}
    assert d["fit"]["rows"]["pi/p"] == [18.75, 9.56, 1.767] and (d["fit"]["M"], d["fit"]["H"]) == (2.1206, 0.272)
    assert tuple(connect(APPDATA).execute("SELECT count(*), sum(n), count(DISTINCT target) FROM hadron_xs_set").fetchone()) == (229, 6204, 29)
    assert 'href="/hadron-cross-sections/"' in client.get("/").text
    assert re.findall(r"<summary>(.*?)</summary>", client.get("/hadron-cross-sections/").text) == ["What is drawn", "What a cross section is", "Data sources", "Accuracy"]


@apps_built
def test_neutrino_cross_sections_asks_for_its_constants_and_measurements():
    d = client.get("/api/neutrino-cross-sections/data").json()
    assert list(d) == ["constants", "deep", "materials", "genie", "marley", "averaged", "sets", "points", "data"]
    assert (d["sets"], d["points"], len(d["data"]), sum(len(s["points"]) for s in d["data"])) == (55, 256, 55, 256)
    c = d["constants"]
    assert (c["GF"], c["Vud"], c["gLV"], c["gLA"], c["sin2"], c["MV2"], c["MA"], c["helm"]) == (1.1663785e-05, 0.97367, -0.0395, -0.5063, 0.23873, 0.71, 1.0, 0.9)
    assert c["mass"]["e"] == 0.00051099895069 and c["mass"]["tau"] == 1.77693246513 and c["mass"]["W"] == 80.3625 and c["WtoMuNu"] == 0.1063 and round(c["gA"], 4) == -1.2753
    # Cooper-Sarkar, Mertsch and Sarkar's two tables: 31 energies each, the first and the last row as printed
    assert [len(d["deep"][k]) for k in ("nu", "nubar")] == [31, 31]
    assert d["deep"]["nu"][0] == [50.0, 3.2e-37, 4.1, 2.3, 1e-37, 3.8, 1.9] and d["deep"]["nubar"][-1] == [5e11, 7.5e-32, 4.2, 2.0, 3.1e-32, 4.2, 2.0]
    assert [(m["key"], m["density"], [(a["sym"], a["count"], a["a"], a["radius"]) for a in m["atoms"]]) for m in d["materials"]] == [
        ("lead", 11.35, [("Pb", 1, 208, 5.5012)]), ("argon", 1.396, [("Ar", 1, 40, 3.4274)]), ("water", 1.0, [("H", 2, 1, None), ("O", 1, 16, 2.6991)]),
        ("scintillator", 1.06, [("C", 1, 12, 2.4702), ("H", 1, 1, None)]), ("iron", 7.874, [("Fe", 1, 56, 3.7377)])]
    first = d["data"][0]                                    # Gargamelle's neutrino cross section of 1973
    assert {k: first[k] for k in ("nu", "kind", "per", "target", "given", "reaction", "note")} == {
        "nu": "numu", "kind": "cc", "per": "nucleon", "target": None, "given": "ratio", "reaction": "νμ N → μ⁻ X", "note": None}
    assert first["ref"] == "Eichten et al., Phys.Lett.B 46 (1973) 274-280 · HEPData ins84484, table 1"
    assert first["points"] == [[6.0, 2.0, 10.0, 7.4e-39, 8.54400375e-40, 8.54400375e-40, 3e-40, 3e-40, 8e-40, 8e-40]]
    argon = [s for s in d["data"] if s["target"] == "argon"]
    assert len(argon) == 1 and argon[0]["given"] == "sigma" and argon[0]["points"][0] == [0.3818, 0.2, 0.54, 3.367e-39, 4.369e-40, 4.369e-40, None, None, None, None]
    assert sorted({(s["nu"], s["kind"]) for s in d["data"]}) == [("numu", "cc"), ("numu", "e"), ("numu", "qe"), ("numubar", "cc"), ("numubar", "e"), ("numubar", "qe")]
    assert tuple(connect(APPDATA).execute("SELECT count(*), sum(n), count(DISTINCT ref) FROM neutrino_xs_set").fetchone()) == (55, 256, 52)
    # GENIE's cross sections by kind, for one atom, GeV^-2: the value at 1 GeV lies between the file's own two knots
    g = d["genie"]
    assert (g["tune"], g["release"], len(g["E"]), g["E"][0], g["E"][50], g["E"][-1]) == ("AR23_20i_00_000", "3.6.0", 199, 0.1, 1.0, 912.011)
    assert sorted(g["atoms"]) == ["Ar40", "C12", "Fe56", "H1", "O16", "Pb208"] and sorted(g["atoms"]["Ar40"]) == ["nue", "nuebar", "numu", "numubar", "nutau", "nutaubar"]
    assert sorted(g["atoms"]["Ar40"]["numu"]) == ["cc:coh", "cc:dis", "cc:mec", "cc:other", "cc:qe", "cc:res", "e:IMD", "e:NuEEL", "nc:coh", "nc:dis", "nc:mec", "nc:qe", "nc:res"]
    assert "cc:qe" not in g["atoms"]["H1"]["numu"] and "cc:mec" not in g["atoms"]["H1"]["numubar"]          # a neutrino finds no neutron in hydrogen
    assert g["atoms"]["Ar40"]["numu"]["cc:qe"][50] == 4.7643e-10 and g["atoms"]["Ar40"]["numu"]["cc:qe"][0] == 0.0
    assert g["models"]["cc:qe"] == ["NievesQELCCPXSec/ZExp"] and g["models"]["cc:mec"] == ["SuSAv2MECPXSec/Default"]
    # measurements averaged over a spectrum, from the papers' own text
    assert len(d["averaged"]) == 15 and {m["given"] for m in d["averaged"]} == {"sigma", "ratio", "times"}
    kamioka = [m for m in d["averaged"] if m["nus"] == ["nutau", "nutaubar"]]
    assert len(kamioka) == 1 and (kamioka[0]["value"], kamioka[0]["up"], kamioka[0]["E"]) == (1.46875, 0.3125, [3.5, 70])
    # the page's notes: each has its own title
    page = client.get("/neutrino-cross-sections/").text
    assert re.findall(r"<summary>(.*?)</summary>", page) == ["What is drawn", "Calculations", "Measurements", "Accuracy"]
    # MARLEY's table of strengths for 40Ar -> 40K
    m = d["marley"]
    assert (m["file"], m["z"], m["a"], m["mass"], m["daughter"], len(m["levels"])) == ("ve40ArCC_Bhattacharya1998.react", 18, 40, 37.224724498, 37.226228901, 98)
    assert m["levels"][0] == [2.289868, 0.9, 1] and [l for l in m["levels"] if l[2] == 0] == [[4.3837, 4.0, 0]]
    assert 'href="/neutrino-cross-sections/"' in client.get("/").text


@apps_built
def test_stopping_power_asks_for_its_materials():
    s = client.get("/api/stopping-power/materials").json()
    assert (len(s["materials"]), len(s["particles"]), len(s["atoms"])) == (359, 10, 118)
    argon = next(m for m in s["materials"] if m["name"] == "argon_liquid")
    assert {k: argon[k] for k in ("id", "title", "state", "density", "i_ev", "z_over_a", "cbar", "x0", "x1", "a", "k", "delta0", "parts")} == {
        "id": 289, "title": "argon liquid (Ar)", "state": "liquid", "density": 1.396, "i_ev": 188.0, "z_over_a": 0.45059,
        "cbar": 5.2146, "x0": 0.2, "x1": 3.0, "a": 0.19559, "k": 3.0, "delta0": 0.0, "parts": [[18, 1.0, 1.0]]}
    assert (argon["minimum"], argon["minimum_t"], argon["critical"]) == (1.508, 266.4, 484500.0)        # the PDG's muon table
    water = next(m for m in s["materials"] if m["name"] == "water_liquid")
    assert water["title"] == "water (liquid) (H₂O)" and water["parts"] == [[1, 2.0, 0.111894], [8, 1.000044, 0.888106]]
    assert s["atoms"]["18"] == ["Ar", 39.948, 188.0, "gas"]
    masses = {p["name"]: (p["mass"], p["charge"]) for p in s["particles"]}
    assert masses["mu"] == (105.6583755, 1) and masses["p"] == (938.27208943, 1) and masses["alpha"][1] == 2
    assert abs(masses["alpha"][0] - 3727.3794) < 2e-4 and abs(masses["d"][0] - 1875.6129) < 2e-4
    t = client.get("/api/stopping-power/muons/argon_liquid").json()
    k = t["t"].index(100.0)
    assert (len(t["t"]), t["ionization"][k], t["total"][k], t["csda"][k], t["delta"][k]) == (145, 1.669, 1.670, 42.50, 0.0010)
    assert t["b"]["e"][:2] == [2.0, 5.0] and t["b"]["total"][:2] == [1.2751, 1.9093]
    # an electron's radiative loss in each element up to fermium: Seltzer and Berger's spectra, integrated by the build
    lost = s["radiative"]
    assert (len(lost["t"]), lost["t"][0], lost["t"][-1], sorted(map(int, lost["z"])) == list(range(1, 101))) == (57, 0.001, 10000.0, True)
    assert [lost["z"]["18"][lost["t"].index(t)] for t in (1.0, 100.0)] == [0.0273588, 4.59778]
    assert client.get("/api/stopping-power/muons/hydrogen_gas").status_code == 404           # the PDG's site has no table of it
    assert client.get("/api/stopping-power/muons/unobtainium").status_code == 404
    assert 'href="/stopping-power/"' in client.get("/").text
    page = client.get("/stopping-power/").text
    assert re.findall(r"<summary>(.*?)</summary>", page) == ["Your own", "Reading the page", "Method", "Accuracy", "Data sources"]


@apps_built
def test_the_s_process_asks_for_its_nuclides():
    s = client.get("/api/s-process/nuclides").json()
    assert {k: v for k, v in s.items() if k not in ("nuc", "sym", "names", "el")} == {
        "library": "ENDF/B-VIII.1", "ace": "10/10/24", "temperature": 293.6, "nudat": "2026-11-23",
        "solar": "Lodders 2020, arXiv:1912.00844, Tables 8 and 9 (Si = 1e6, 4.567 Ga ago)",
        "kT": [5, 8, 10, 15, 20, 23, 25, 30, 40, 50, 60, 80, 90, 100], "seed": [26, 56]}
    assert (len(s["nuc"]), len(s["sym"]), len(s["names"]), len(s["el"])) == (399, 85, 85, 56)
    assert (s["sym"][26], s["names"][79], s["el"]["Fe"], s["el"]["Au"]) == ("Fe", "gold", [26, 872000.0, 38000.0], [79, 0.195, 0.016])
    rows = {(r[0], r[1]): r for r in s["nuc"]}
    assert rows[79, 197] == [79, 197, None, None, [], [2095.87, 1475.37, 1256.29, 950.48, 788.96, 723.44, 687.82, 617.98, 526.92, 469.2, 428.43, 372.46, 351.67, 333.84],
                             0.195, 1, [], [582.0, 9.0, ""], 1]
    assert rows[36, 85][2:5] == [338613290.4423299, "10.73 y", [[1, 0, 1.0]]] and rows[36, 85][8:] == [[[304.9, "4.48 h", 78.8]], [55.0, 45.0, "T"], 0]
    assert rows[26, 59][3:6] == ["44.49 d", [[1, 0, 1.0]], None]                    # on the path, and the library has no evaluation of it
    assert (sum(r[7] for r in s["nuc"]), sum(r[5] is not None for r in s["nuc"]), sum(r[9] is not None for r in s["nuc"])) == (363, 325, 267)
    # a half-life is NuDat's, as the chart has it
    chart = client.get("/api/chart-of-nuclides/chart").json()
    k = next(i for i, (z, n) in enumerate(zip(chart["cols"]["z"], chart["cols"]["n"])) if (z, n) == (36, 49))
    assert rows[36, 85][2] == 10 ** chart["cols"]["lt"][k] and rows[36, 85][3] == chart["rows"][k][1]


@built
def test_the_neutrino_and_quark_pages_have_their_mixing():
    page = client.get("/particle/S001").text
    assert "Neutrino mixing" in page and "0.307 ±&nbsp;0.012" in page and 'href="https://czczc.github.io/nuglass/"' in page
    u = client.get("/api/particle/S001").json()["mixing"]
    assert [round(sum(line), 9) for line in u["shares"]] == [1, 1, 1] == [round(sum(line), 9) for line in zip(*u["shares"])]        # unitary
    assert u["cells"][0] == ["0.823", "0.548", "0.147"] and (u["row"], u["column"]) == (0, None)
    strange = client.get("/api/particle/Q003").json()["mixing"]
    assert (strange["row"], strange["column"], strange["measured"][0]) == (None, 1, ["us", "0.22431 ± 0.00085"])
    # the global fit is unitary, and its matrix is the one its angles give
    from playground import mixing
    fit = [[float(cell.split("+")[0].split(" ")[0]) for cell in line] for line in mixing.FIT]
    assert all(abs(sum(v * v for v in line) - 1) < 2e-5 for line in [*fit, *zip(*fit)])
    again = mixing.matrix(0.22517 ** 2, 0.04189 ** 2, 0.003763 ** 2, 1.154)
    assert all(abs(abs(a) - b) < 2e-5 for x, y in zip(again, fit) for a, b in zip(x, y))
    top = client.get("/particle/Q007").text
    assert "Quark mixing" in top and "1.002 ±&nbsp;0.024" in top and "nuglass" not in top
    assert client.get("/api/particle/S010").json()["mixing"] is None and "id=\"mixing\"" not in client.get("/particle/S010").text
    assert "nuglass" not in client.get("/").text                           # the home page lists this site's own apps


@built
def test_search_finds_the_apps():
    ask = lambda q: [(x["kind"], x["label"], x["url"]) for x in client.get("/api/suggest", params={"q": q}).json()]
    assert ask("neutron capture")[0] == ("app", "Neutron Captures", "/neutron-captures/") and ask("garden")[0] == ("app", "Particle Garden", "/particle-flora/")
    assert ask("s-process") == [("app", "The s-process", "/s-process/")]
    assert not [x for q in ("K", "pi", "cs", "argon", "the") for x in ask(q) if x[0] == "app"]
    found = lambda q: [(x["title"], x["named"]) for x in client.get("/api/search", params={"q": q}).json()["apps"]]
    assert found("neutron")[:3] == [("Neutron Captures", True), ("Neutrons", True), ("Irradiation", True)] and ("Detector Response", False) in found("neutron") and ("A Neutron in Matter", True) not in found("neutron in matter") and found("isotones") == [("Isotones", True), ("Nuclide Trends", False)]
    # the views in an app, by name or by what else people call them, but not for the app's own name
    assert ask("spallation") == [("app", "Muon spallation", "/activity/#v=muons")] == ask("cosmogenic") and ask("activity") == [("app", "Activity", "/activity/")]
    assert [x[1] for x in ask("radioactivity")] == ["Irradiation", "Detector impurity", "Muon spallation"]
    assert ask("impurity") == [("app", "Detector impurity", "/activity/#v=parts")] and ("app", "Neutrino mass", "/double-beta/#v=mass") in ask("neutrino mass") and ("app", "Compare two", "/neutrino-cross-sections/#v=compare") in ask("ratio")
    assert client.get("/api/suggest", params={"q": "spallation"}).json()[0]["note"] == "in Activity" and "In Activity. What cosmic-ray muons" in client.get("/search?q=spallation").text
    assert ask("level scheme")[0] == ("app", "Level scheme", "/neutron-captures/#v=scheme") and "/neutron-captures/#v=scheme" in [x[2] for x in ask("cascade")]
    assert {"/neutron-captures/#in=200-5", "/neutron-captures/#v=find&in=scintillator_LAB-400-5"} <= {x[2] for x in ask("sum peak")}
    assert ask("inverse beta") == [("app", "Detector", "/reactor-antineutrinos/")] and [x[2] for x in ask("fission") if x[0] == "app"] == ["/fission-sands/", "/reactor-antineutrinos/#v=products", "/nuclide-island/#f=235U"]
    from playground.apps import APPS, VIEWS
    assert set(VIEWS) <= {a[0] for a in APPS}
    # an app of that name stands at the top of the page, one that only mentions it at the end
    top, end = client.get("/search?q=particle").text, client.get("/search?q=argon").text
    assert 'id="s-apps"' in top and 0 < end.index('id="s-materials"') < end.index('id="s-apps"')
    prefixed = TestClient(app, root_path="/twister/particle-playground")
    assert prefixed.get("/api/suggest", params={"q": "garden"}).json()[0]["url"] == "/twister/particle-playground/particle-flora/"


@built
def test_unequal_errors_stand_one_above_the_other():
    page = client.get("/particle/Q007").text
    assert page.count('1.42<span class="ss"><sup>+0.19</sup><sub>−0.15</sub></span> GeV') == 2 and "+0.19-0.15" not in page       # at the side and in the table
    assert "−0.15 ±&nbsp;0.20 GeV" in page


@built
def test_particles_by_what_people_call_them():
    ask = lambda q: [(x["label"], x["note"]) for x in client.get("/api/suggest", params={"q": q}).json()]
    assert ask("neutron")[:2] == [("Neutron", "particle n"), ("Neutron Captures", "app")]
    assert ask("muons")[0] == ("Muon", "particle μ") and [x[1] for x in ask("pion")] == ["particle π±", "particle π⁰"]
    assert [x[1] for x in ask("quark")] == [f"particle {q}" for q in "udscbt"] and ("Iron", "element Fe") == ask("iron")[0]
    assert [x[1] for x in ask("neutr")][:5] == ["particle n", "particle νe", "particle νμ", "particle ντ", "app"] and ask("neutral pion") == [("Neutral pion", "particle π⁰")]
    found = lambda q: [(x["name"], x["called"]) for x in client.get("/api/search", params={"q": q}).json()["particles"]]
    assert found("higgs") == [("H", "Higgs boson")] and found("proton") == [("p", "proton")] and found("K+")[0] == ("K±", "charged kaon")
    page = client.get("/search?q=neutron").text                             # the particle, then the apps
    assert page.count('id="s-particles"') == 1 and page.index('id="s-particles"') < page.index('id="s-apps"')
    assert client.get("/particle/muon", follow_redirects=False).headers["location"] == "/particle/S004"
    con = connect(PDG)
    from playground import particles
    kinds = dict(con.execute("SELECT pdgid, flags FROM pdgid WHERE data_type = 'PART'").fetchall())
    names = {pdgid: con.execute("SELECT name FROM pdgparticle WHERE pdgid = ?", (pdgid,)).fetchall() for pdgid, *_ in particles.NAMES}
    assert all(kinds[pdgid] == ("Q" if "quark" in name else "M" if re.search("pion|kaon|meson|K-", name) else kinds[pdgid]) for pdgid, _, name, *_ in particles.NAMES)
    assert len(names) == len(particles.NAMES) == len(set(particles.CALLED.values()))


@apps_built
def test_double_beta_decay_has_the_reviews_measurements_and_the_natural_lines():
    data = client.get("/api/double-beta/data").json()
    con = connect(PDG)
    count = lambda pdgid: con.execute("SELECT count(*) FROM pdgmeasurement WHERE pdgid = ?", (pdgid,)).fetchone()[0]
    assert (len(data["h0"]), len(data["h2"]), len(data["mass"])) == (count("S076H0N"), count("S076H2N"), count("S076MW")) == (46, 35, 25)
    best = data["h0"][0]
    assert (best["iso"], best["by"], best["t"], best["lim"], best["tr"], best["doi"]) == ("136Xe", "KamLAND-Zen", 3.8e26, "L", "", "10.1103/jkf6-48j8")
    assert {k: data["mass"][0][k] for k in ("iso", "lo", "hi")} == {"iso": "136Xe", "lo": 0.028, "hi": 0.122}
    # two half-lives the file has as text only, and none is without a number
    te, se = (next(e for e in data["h2"] if e["ref"] == ref) for ref in ("Adams 2022B", "Arnold 2005A"))
    assert (te["iso"], te["t"], te["up"]) == ("128Te", 2.19e24, pytest.approx(7e22)) and (se["t"], se["up"], se["both"]) == (0.96e20, pytest.approx(1.044e19, rel=1e-3), True)
    assert all(e["t"] > 0 for e in data["h0"] + data["h2"])
    iso = {i["id"]: i for i in data["iso"]}
    assert len(iso) == 33 and (iso["76Ge"]["q"], iso["76Ge"]["to"], iso["48Ca"]["ab"]) == (2039.061, "Se", 0.187)
    # a chain in equilibrium: 208Tl is on 36% of the ways down from 232Th, and 234Pa decays from its isomer
    from playground import doublebeta
    app_con = connect(APPDATA)
    thorium, uranium = doublebeta.activities(app_con, (90, 142)), doublebeta.activities(app_con, (92, 146))
    assert thorium[81, 127, 0] == pytest.approx(0.3592) and thorium[82, 126, 0] == pytest.approx(1, abs=1e-3) and uranium[82, 124, 0] == pytest.approx(1, abs=1e-3)
    assert uranium[91, 143, 1] == pytest.approx(0.9933, abs=1e-4) and uranium[91, 143, 0] < 0.01
    # the pages that lead there
    links = lambda path: client.get(path).json()["links"]["Double Beta Decay"]
    assert links("/api/nuclide/Ge-76") == "/double-beta/#i=76Ge" and links("/api/nuclide/U-238") is links("/api/nuclide/Cs-137") is None and links("/api/particle/S001") == "/double-beta/#v=mass"


def test_the_plain_headers_are_one():
    """The apps with a plain header have the shared one, the name first and the way back to the site last."""
    for folder in ("chart-of-nuclides", "nuclide-trends", "decay-chains", "double-beta", "neutrino-cross-sections", "hadron-cross-sections", "stopping-power", "shielding", "detector-response", "kinematics", "activity", "neutron-captures"):
        page = client.get(f"/{folder}/").text
        header = re.search(r'<header class="app-header.*?</header>', page, re.S)[0]
        assert re.match(r"<header[^>]*>\s*<h1>", header) and header.rstrip().endswith('<a class="playground-home inline" href="../"><i class="saw" aria-hidden="true"></i>Particle Playground</a>\n</header>'), folder
        assert page.index("style.css") < page.index("app-header.css") and page.count("playground-home foot") == 1, folder


@built
def test_detector_response_gets_a_source_with_its_short_lived_daughters():
    ask = lambda name: client.get(f"/api/detector-response/decay/{name}")
    nodes = lambda name: ask(name).json()["nodes"]
    cs, = nodes("Cs-137")
    mode, = cs["modes"]
    assert (cs["name"], cs["z"], mode["mode"], mode["share"], mode["to"]) == ("137Cs", 55, "B-", 1, {}) and mode["q"] == pytest.approx(1175.63)
    energy, half_life, gammas = mode["levels"][2]
    assert energy == 661.659 and half_life == pytest.approx(153.12) and [g[0] for g in gammas] == [0] and gammas[0][3] == pytest.approx(0.112, abs=0.003)
    assert [f[3] for f in sorted(mode["feed"], key=lambda f: -f[1])][0] == 1                                    # unique first forbidden
    assert [n["name"] for n in nodes("214Bi")] == ["214Bi", "214Po", "210Tl"] and nodes("214bi")[0]["modes"][0]["to"] == {"0": 1}
    link = 'href="/detector-response/#s=214Bi"'                                                                # the nuclide's page leads there
    assert link in client.get("/nuclide/Bi-214").text and "/detector-response/" not in client.get("/nuclide/Pb-208").text
    assert [n["name"] for n in nodes("212Pb")] == ["212Pb", "212Bi", "212Po", "208Tl"] and "234mPa" in [n["name"] for n in nodes("234Th")]
    assert nodes("99mTc")[0]["modes"][-1]["mode"] == "IT" and nodes("252Cf")[0]["left"] == pytest.approx(0.031, abs=0.001) and nodes("Pb-208")[0]["modes"] == []
    assert ask("Xx-1").status_code == ask("137").status_code == 404
    levels = lambda name: client.get(f"/api/detector-response/levels/{name}")
    ar = levels("40Ar").json()
    assert [round(lv[0]) for lv in ar[:3]] == [0, 1461, 2121] and ar[1][2] == [[0, 1460.82, 100, 0]] and ar[2][2][0][0] == 1 and ar[-1] == [pytest.approx(9869.02, abs=0.1), None, []]
    assert all(g[0] < k for k, (_, _, ways) in enumerate(ar) for g in ways or []) and levels("1H").json() == [[0, None, []]] and levels("Xx-1").status_code == 404
    assert [lv[2] for lv in levels("129Xe").json() if round(lv[0]) == 236] == [[]]                             # lives nine days
    carbon = {round(lv[0]): lv[2] for lv in levels("12C").json()}
    assert carbon[4440] and carbon[7654] == [] and None in [lv[2] for lv in ar]                                # three α; no γ ray known
    ways = client.get("/api/detector-response/reactions/40Ar").json()
    at = min(range(len(ways["e"])), key=lambda i: abs(ways["e"][i] - 14.1))
    assert [round(lv[0]) for lv in ways["levels"][:3]] == [1461, 2121, 2524] and ways["start"] == 4428 and all(len(lv[1]) == len(ways["e"]) for lv in ways["levels"])
    assert 0.4 < ways["rest"][at] < 0.7 and 0.4 < ways["many"][at] < 0.8 and ways["levels"][0][1][0] >= 0 and client.get("/api/detector-response/reactions/1H").status_code == 404
    for name in ("222Rn", "60Co", "40K", "208Tl", "22Na"):
        for node in nodes(name):
            for m in node["modes"]:
                assert all(g[0] < k and g[1] > 0 and g[2] > 0 for k, (_, _, ways) in enumerate(m["levels"]) for g in ways), name    # the way is down


@apps_built
def test_kinematics_gets_masses_decays_and_levels():
    d = client.get("/api/kinematics/data").json()
    assert d["nuc"]["1n"][:2] == [0, 1] and d["nuc"]["210Po"][4] == [["a", 100.0]] and d["nuc"]["40Ar"][3:] == [0, []] and d["nuc"]["40K"][4] == [["B-", 89.28], ["EC+B+", 10.72]]
    particles = {p[0]: p for p in d["par"]}
    assert particles[2212][1:4] == ["proton", 1, pytest.approx(938.27209)] and particles[211][5] == "S008" and not {1, 21} & set(particles)
    assert d["dec"]["321"][0] == [pytest.approx(0.6356, abs=1e-3), [-13, 14], "63.56 ± 0.11 %", ""]
    levels = client.get("/api/kinematics/levels", params={"of": "7Be,40K,nothing"}).json()
    assert levels["7Be"][:2] == [[0, "3/2-"], [0.42908, "1/2-"]] and any(abs(lv[0] - 4.384) < 1e-3 for lv in levels["40K"]) and levels["nothing"] == [[0, ""]]
    assert all(a[0] <= b[0] for a, b in zip(levels["40K"], levels["40K"][1:]))
    links = lambda path: client.get(path).json()["links"]["Kinematics"]                                          # the pages that lead there
    assert links("/api/nuclide/Bi-214") == "/kinematics/#b=214Bi" and links("/api/nuclide/Ar-40") == "/kinematics/#b=neutron&t=40Ar"
    assert links("/api/particle/S010") == "/kinematics/#b=321" and links("/api/particle/S016") is None


@apps_built
def test_activity_gets_cross_sections_decays_and_materials():
    d = client.get("/api/activity/data").json()
    capture = {r[0]: r for r in d["xs"]["59Co"]}[102]
    assert capture[1] == pytest.approx(37.17, abs=0.05) and capture[2] == pytest.approx(75.8, abs=0.5)                 # the full table's: the thinned one gives 81.5
    assert sum(len(v[1]) for v in d["iso"].values()) == len(d["xs"]) + 1 == 288 and "4He" not in d["xs"] and d["iso"]["Co"] == [27, [[59, pytest.approx(58.9332), 1.0]]]
    states = d["st"]
    assert states["60Co"][3] == pytest.approx(5.271 * 31557600, rel=1e-3) and [g[0] for g in states["60Co"][5][:2]] == [1332.49, 1173.23] and states["60Co"][6] == 0
    assert states["22Na"][6] == pytest.approx(0.9, abs=0.01) and states["64Cu"][6] == pytest.approx(0.175, abs=0.003)
    assert states["116In"][7][0] == "116m1In" and ["99m1Tc", 0.8778] in states["99Mo"][4] and states["206Pb"][3] is None
    assert all(way[0] in states for s in states.values() for way in s[4]) and set(d["others"]) <= set(states)
    heavy = next(m for m in d["mat"] if m[0] == "deuterium_dioxide_liquid")
    assert [p[2:] for p in heavy[4] if p[0] == "H"] == [[2]] and all(sum(p[1] for p in m[4]) == pytest.approx(1, abs=3e-3) for m in d["mat"])        # as the PDG rounds them
    assert 'href="/activity/#m=copper_Cu"' in client.get("/material/copper_Cu").text


@apps_built
def test_neutron_captures_has_its_materials_and_the_links_to_it():
    data = client.get("/api/neutron-captures/data").json()
    mats = {m[0]: m for m in data["mat"]}
    assert data["cc"]["156GD_155GD-N-G-E-TH"] and 3.88 in data["cc"]["156GD_155GD-N-G-E-TH"].values()
    assert set(data["continuum"]) == {"155Gd", "157Gd"} and data["continuum"]["157Gd"]["facts"]["separation"] == pytest.approx(7.9375, abs=1e-3)
    assert data["sn"]["40Ar"] == pytest.approx(6098.9, abs=0.1) and data["sn"]["1H"] == pytest.approx(2224.6, abs=0.1) and len(data["sn"]) > 280
    assert data["sigma"]["207Pb"] == pytest.approx(0.712, abs=0.01)
    assert mats["water_liquid"][1] == "Liquid water" and dict(p[:2] for p in mats["water_liquid"][4])["O"] == pytest.approx(0.888, abs=1e-3) and "technetium_Tc" not in mats
    assert client.get("/api/nuclide/Ar-40").json()["links"]["Neutron Captures"] == "/neutron-captures/#t=40Ar"
    page = client.get("/material/argon_liquid").text
    assert 'href="/neutron-captures/#t=argon_liquid"' in page
    tc = client.get("/material/technetium_Tc").text                              # no isotope in nature: nothing to capture or activate
    assert "/neutron-captures/#" not in tc and "/activity/#" not in tc and "/stopping-power/#m=technetium_Tc" in tc
    assert "Capture Skyline" in client.get("/capture-skyline/").text


@apps_built
def test_activity_gets_what_muons_make():
    d = client.get("/api/activity/data").json()
    assert set(d["muons"]) == {"ls", "water", "argon", "xenon", "germanium"} and len(d["sites"]) == 10
    lithium = d["muons"]["ls"]["9Li"]
    assert lithium[0] == pytest.approx(0.033 * 260 ** 0.76 * 1.289, abs=0.01) and lithium[9:] == [0.178, pytest.approx(13.607), "β⁻", 0.51]
    assert d["muons"]["ls"]["8He"][0] < lithium[0] / 30                                 # Daya Bay's, not KamLAND's older one
    assert {k for m in d["muons"].values() for k in m} == set(d["branches"]) and all(sum(b[0] for b in v[1]) == pytest.approx(1, abs=2e-3) for v in d["branches"].values())
    assert d["branches"]["16N"][0] == 8 and [0.66152, 4.291, 6.1299, 0] == [pytest.approx(x, abs=2e-3) for x in d["branches"]["16N"][1][2]]
    assert d["muons"]["germanium"]["77m1Ge"][9] == pytest.approx(53.7) and d["muons"]["ls"]["11C"][11] == "β⁺" and d["muons"]["ls"]["7Be"][11] == "EC"


def test_the_notes_of_an_app_are_in_a_dialog():
    """What an app says about itself opens from its header, so that the app itself fits the window."""
    for folder, dialogs in {"detector-response": ["about"], "kinematics": ["about"], "activity": ["about"], "neutron-captures": ["about"], "shielding": ["about"], "stopping-power": ["values", "about"], "neutrino-cross-sections": ["about"], "hadron-cross-sections": ["points", "about"]}.items():
        page = client.get(f"/{folder}/").text
        header = re.search(r'<header class="app-header.*?</header>', page, re.S)[0]
        assert re.findall(r'command="show-modal" commandfor="(\w+)"', header) == dialogs, folder
        for name in dialogs:
            assert page.count(f'<dialog id="{name}" class="app-notes" closedby="any"') == page.count(f'command="close" commandfor="{name}"') == 1, folder
        assert "<details" not in re.sub(r"<dialog.*?</dialog>", "", page, flags=re.S).replace('<details id="own"', ""), folder


def test_long_sections_stand_side_by_side_or_fold():
    page = client.get("/nuclide/Ar-40").text
    pair = page[page.index('<div class="xs-pair">'):]
    assert pair.index('<figure class="xs"') < pair.index('class="xs-table"') < pair.index("</section>")       # the plot, and the reactions beside it
    many = client.get("/nuclide/Cf-252").text
    decays = many[many.index('id="decays"'):many.index('id="endf-decay"')]
    assert decays.count("<details>") == decays.count("</details>") > 100 and "<article" not in decays
    few = client.get("/nuclide/Bi-214").text
    assert "<details>\n    <summary>β" not in few and '<div class="flow">' in few
    assert client.get("/particle/S010").text.count('class="axis"') == 2                                         # a scale above each of the two columns


def test_a_decay_scheme_accounts_for_every_decay():
    scheme = lambda n, mode: next(d for d in client.get(f"/api/nuclide/{n}").json()["decays"] if d["mode"] == mode)
    cs = scheme("Cs-137", "β⁻")
    assert [(b["energy"], b["intensity"]) for b in cs["scheme"]["branches"]] == [("1175.6", "5.3"), ("892.1", "0.00058"), ("514.0", "94.7")]      # Q less the level
    line = next(g for g in cs["scheme"]["gammas"] if g["energy"].startswith("661"))
    assert (line["intensity"], line["electrons"]) == ("85.1", "9.57") and abs(85.1 + 9.57 + 5.3 - 100) < 0.1
    assert [g["electrons"] for g in cs["gammas"]] == ["9.57", ""]
    am = scheme("Am-241", "α")["scheme"]
    assert next(b["energy"] for b in am["branches"] if b["intensity"] == "84.8") == "5485.56(12)"                                                  # α: as ENSDF has it
    line = next(g for g in am["gammas"] if g["energy"].startswith("59.5"))
    assert float(line["electrons"]) > float(line["intensity"]) > 35
    assert next(b["energy"] for b in scheme("Na-22", "ε")["scheme"]["branches"] if b["intensity"] == "99.94") == "1568.7"
    # a transition can have no photon to speak of, and none is counted more than once a decay
    tc = next(d["scheme"] for d in client.get("/api/nuclide/Tc-99").json()["decays"] if d["mode"] == "IT")
    assert any(g["energy"].startswith("2.17") and float(g["electrons"]) == pytest.approx(99.1, abs=0.1) for g in tc["gammas"])
    for n in ("Ag-113", "Nb-101", "Kr-83"):
        for d in client.get(f"/api/nuclide/{n}").json()["decays"]:
            assert not d["scheme"] or d["scheme"]["relative"] or all(float(g["electrons"] or 0) <= 103 for g in d["scheme"]["gammas"] if "×" not in g["electrons"]), n
    assert "<th>Conversion electrons</th>" in client.get("/nuclide/Cs-137").text


def test_raised_digits_come_with_all_pages():
    """The larger superscripts of static/raised.css, which the site's pages and the apps load by one of two style sheets."""
    for sheet in ("site.css", "home-link.css"):
        assert client.get(f"/static/{sheet}").text.startswith('@import url("raised.css");')
    css = client.get("/static/raised.css").text
    for font in re.findall(r'url\("([^"]+)"\)', css):
        assert client.get(f"/static/{font}").content[:4] == b"wOF2"
    assert "SIL OPEN FONT LICENSE" in client.get("/static/raised-LICENSE.txt").text
    assert all("home-link.css" in page.read_text() for page in APPS.glob("*/index.html"))


@built
def test_what_a_particle_in_flight_is_worked_out_from():
    motion = lambda p: client.get(f"/api/particle/{p}").json()["motion"]
    mu, kl, z = motion("S004"), motion("S013"), motion("S044")
    assert (mu["mass"], mu["by"]) == (105.6583755, "life") and abs(mu["life"] * 299792458 - 658.64) < 0.02            # cτ of the muon, m
    assert abs(kl["life"] * 299792458 - 15.34) < 0.03 and abs(kl["mass"] - 497.611) < 1e-3 and kl["mass_of"] == "K0"   # the Review's 15.34 m
    assert z["by"] == "width" and abs(z["life"] / 2.6376e-25 - 1) < 1e-3
    assert motion("S016")["life"] is None and motion("S000") is motion("S001") is motion("Q004") is None and motion("Q007")
    page = client.get("/particle/S013").text
    assert 'href="#in-flight"' in page and "Calculated from the mass of K<sup>0</sup> and the mean life." in page and "data-far" in page
    assert "data-far" not in client.get("/particle/S016").text and "in-flight" not in client.get("/particle/S000").text


@pytest.mark.skipif(shutil.which("node") is None, reason="node is not installed")
def test_the_numbers_of_a_particle_in_flight():
    """static/in-flight.js against fifty digits of Python's own, from a thousandth of the mass to a million times it."""
    from decimal import Decimal as D, getcontext
    getcontext().prec = 50
    script = """import { at, from, read, energy, inUnits } from './playground/static/in-flight.js';
        const out = []; for (const [m, x] of JSON.parse(process.argv[1])) { const s = at(x, m, 2.6033e-8); out.push([s, Object.fromEntries(Object.keys(from).map((k) => [k, from[k](s[k], m)]))]); }
        console.log(JSON.stringify({ out, read: [read('3 GeV', 'MeV'), read('3', 'GeV'), read('1,5e3 kev', 'GeV'), read('0.8', null)], not: [read('fast', 'GeV'), from.E(100, 139.57), from.beta(1), from.gamma(0.5)].map(Number.isNaN), energy: [energy(139.57), energy(1e3), energy(2.5e7)], time: inUnits(1.746e-21, [[1, 's'], [1e-15, 'fs']], 4) }));"""
    cases = [(m, x) for m in (0.51099895, 139.57039, 125130.0) for x in (1e-3, 0.05, 1.0, 7.1, 1e3, 1e6)]
    run = subprocess.run(["node", "--input-type=module", "-e", script, json.dumps(cases)], cwd=Path(__file__).parent.parent, capture_output=True, text=True, check=True)
    got = json.loads(run.stdout)
    near = lambda a, b, tol=1e-12: abs(D(a) / b - 1) < D(tol)
    for (m, x), (s, back) in zip(cases, got["out"]):
        m, x = D(m), D(x)
        g = (1 + x * x).sqrt()
        assert near(s["p"], m * x) and near(s["E"], m * g) and near(s["T"], m * (g - 1)) and near(s["gamma"], g) and near(s["beta"], x / g), (m, x)
        assert near(s["far"], x * D(299792458) * D(2.6033e-8)) and near(s["lab"], g * D(2.6033e-8))
        assert all(near(back[k], x, 1e-9) for k in ("p", "T")), (m, x, back)
        assert near(back["E"], x, 1e-6) and near(back["gamma"], x, 1e-6) and near(back["beta"], x, 1e-3), (m, x, back)       # these forget x where it is very small or very large
    assert got["read"] == [3000, 3000, 1.5, 0.8] and all(got["not"]) and got["energy"] == ["139.57 MeV", "1 GeV", "25 TeV"] and got["time"] == "1.746 × 10⁻²¹ s"
