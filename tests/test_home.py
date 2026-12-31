"""The home page: its map's data against the databases, and the apps on it."""

import pytest
from fastapi.testclient import TestClient

from playground import homemap
from playground.app import app
from playground.apps import APPS, GALLERY
from playground.data import APPDATA, NUCLEAR, PDG, connect

client = TestClient(app, follow_redirects=False)
built = pytest.mark.skipif(not (NUCLEAR.exists() and PDG.exists()), reason="data/ not built")
apps_built = pytest.mark.skipif(not (NUCLEAR.exists() and APPDATA.exists()), reason="data/apps.sqlite not built (python -m playground.build apps)")


def test_every_app_has_a_sign_and_one_place_on_the_map_or_in_the_gallery():
    placed = [folder for p in homemap.PLACES for folder in p[-1]] + homemap.ISLANDS + [homemap.WHOLE]
    folders = [folder for folder, *_ in APPS]
    assert sorted([*placed, *GALLERY]) == sorted(folders)
    assert set(folders) <= set(homemap.SIGNS)


@built
def test_the_page_links_every_app_from_the_list_and_all_but_the_gallery_from_the_map():
    under = "/twister/particle-playground"
    text = TestClient(app, root_path=under).get("/").text
    for folder, title, *_ in APPS:
        assert text.count(f'href="{under}/{folder}/"') == (1 if folder in GALLERY else 3), title           # at its place, in the narrow page's grid, in the list
    first, last = text[text.index('id="apps"'):].split('id="gallery"')
    assert all((f"/{folder}/" in last) == (folder in GALLERY) != (f"/{folder}/" in first) for folder, *_ in APPS)
    assert f'data-map="{under}/api/home/map"' in text and f'href="{under}/static/home.css"' in text
    assert '<h1 class="seesaw"><i class="saw" aria-hidden="true"></i>Particle Playground</h1>' in text
    assert "home.css" not in client.get("/nuclide/Cs-137").text


@built
def test_the_flight_to_the_island_and_back():
    """The home page and Nuclide Island show the same land where they meet: both have the flight's script and the frame."""
    home, isle = client.get("/").text, client.get("/nuclide-island/").text
    assert 'href="/nuclide-island/#fly"' in home and 'flight.js" data-page="home"' in home and "flight.css" in home
    assert 'flight.js" data-page="island"' in isle and "flight.css" in isle and 'id="landing"' in isle
    script, f = client.get("/nuclide-island/app.js").text, homemap.FRAME
    assert f"FRAME = {{ n0: {f['n0']}, z1: {f['z1']}, w: {f['w']}, h: {f['h']} }}" in script
    assert client.get("/static/flight.js").status_code == client.get("/static/flight.css").status_code == 200


@built
def test_the_video_is_offered_where_it_is(tmp_path, monkeypatch):
    """The entry stands on the home page only if both files are there; a player can ask for a part of one."""
    import playground.app as site
    monkeypatch.setattr(site, "MEDIA", tmp_path)
    assert "Watch the video" not in client.get("/").text
    for shape in ("wide", "tall"):
        (tmp_path / f"tour-{shape}.mp4").write_bytes(bytes(range(100)))
    text = client.get("/").text
    assert 'href="/media/tour-wide.mp4" data-tall="/media/tour-tall.mp4"' in text and '<dialog id="tour"' in text
    part = client.get("/media/tour-tall.mp4", headers={"Range": "bytes=10-19"})
    assert (part.status_code, part.content, part.headers["content-type"]) == (206, bytes(range(10, 20)), "video/mp4")
    assert client.get("/media/nothing.mp4").status_code == client.get("/media/..%2Fapps.sqlite").status_code == 404


@apps_built
def test_the_heights_are_masses_above_the_most_bound_isobar():
    d = client.get("/api/home/map").json()
    nuclides = {(z, n): (height, half) for z, n, height, half in d["nuc"]}
    assert len(nuclides) == len(d["nuc"]) == connect(NUCLEAR).execute("SELECT count(*) FROM nuclide").fetchone()[0]
    assert (d["sym"][55], d["sym"][92]) == ("Cs", "U")
    assert nuclides[56, 81] == (0, "stable") and nuclides[55, 82] == (1.18, "30.01 y")        # Q(β⁻) of 137Cs: 1175.63 keV
    assert nuclides[26, 30][0] == nuclides[18, 22][0] == 0
    by_mass = {}
    for (z, n), (height, _) in nuclides.items():
        if height is not None:
            by_mass.setdefault(z + n, []).append(height)
    assert all(min(heights) == 0 for heights in by_mass.values())
    assert sum(height is None for height, _ in nuclides.values()) == connect(APPDATA).execute(
        "SELECT count(*) FROM chart_of_nuclides_nuclide WHERE me IS NULL").fetchone()[0]


@apps_built
def test_the_ways_over_the_land():
    d = client.get("/api/home/map").json()
    name = lambda at: f"{d['sym'][at[0]]}-{sum(at)}"
    assert [name(at) for at in d["chain"]] == ["U-238", "Th-234", "Pa-234", "U-234", "Th-230", "Ra-226", "Rn-222", "Po-218", "Pb-214", "Bi-214",
                                               "Po-214", "Pb-210", "Bi-210", "Po-210", "Pb-206"]
    slow = [name(at) for at in d["slow"]]
    assert (slow[:5], slow[-2:]) == (["Fe-56", "Fe-57", "Fe-58", "Fe-59", "Co-59"], ["Pb-209", "Bi-209"])
    assert {"Sr-88", "Ba-138", "Pb-208"} <= set(slow)
    steps = {(b[0] - a[0], b[1] - a[1]) for a, b in zip(d["slow"], d["slow"][1:])}
    assert steps == {(0, 1), (1, -1), (-1, 1)}                                   # a neutron, β⁻, electron capture
    humps = [sum(at) for at in d["humps"]]
    assert {"I-133", "Cs-133", "Mo-99"} <= {name(at) for at in d["humps"]} and not [a for a in humps if 106 < a < 129]


@apps_built
def test_the_islands_are_the_particles_with_a_mass_and_a_lifetime():
    isles = {i: (name, mass, lifetime) for i, name, mass, lifetime in client.get("/api/home/map").json()["isles"]}
    assert isles["S017"][0] == "n" and isles["S017"][2] == pytest.approx(878.3, abs=0.2)
    assert isles["S044"][1] == pytest.approx(91187.9, abs=0.2) and isles["S044"][2] == pytest.approx(6.582119569e-22 / 2495.5)
    assert "S003" not in isles and "S016" not in isles                            # only limits on the electron and the proton
    assert client.get("/api/home/map").json()["still"] == [["S003", "e", pytest.approx(0.51099895)], ["S016", "p", pytest.approx(938.2720894)]]
    limits = connect(APPDATA).execute("SELECT count(*) FROM particle_pins_pin WHERE w_value IS NULL OR w_q IN ('U', 'L')").fetchone()[0]
    assert len(isles) == connect(APPDATA).execute("SELECT count(*) FROM particle_pins_pin").fetchone()[0] - limits


@apps_built
def test_the_effective_masses_of_the_neutrinos():
    nu = client.get("/api/home/map").json()["nu"]
    e, mu, tau = (nu["flavours"][i] for i in ("S001", "S002", "S036"))
    assert e == pytest.approx(0.0088, abs=0.0002)                                            # the least m_β of normal ordering
    assert e ** 2 + mu ** 2 + tau ** 2 == pytest.approx(2 * 7.60e-5 + 2.445e-3, rel=0.003)    # the mixing is unitary: m₂² + m₃²
    assert mu > tau > e and nu["limit"] == 0.45


@built
def test_the_footer_and_the_links_out():
    text = client.get("/nuclide/Cs-137").text
    footer = text[text.index("<footer"):]
    assert "© 2026 Particle Playground" in footer and footer.index("<details>") < footer.index("NuDat 3") < footer.index("</details>")
    apps, others = text[text.index('class="opens"'):text.index('class="elsewhere"')], text[text.index('class="elsewhere"'):text.index('class="data"')]
    assert "Decay Chains" in apps and "http" not in apps
    assert "NuDat levels and gammas" in others and others.count("<a ") == others.count('href="http') == 2
