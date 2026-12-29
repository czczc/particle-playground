"""The figures of the nuclide and particle pages: what playground/scheme.py picks, against the databases."""
import json
import re

import pytest
from fastapi.testclient import TestClient

from playground import nuclear, particles, scheme
from playground.app import app
from playground.data import NUCLEAR, PDG, connect

client = TestClient(app, follow_redirects=False)
built = pytest.mark.skipif(not (NUCLEAR.exists() and PDG.exists()), reason="data/ not built")
pytestmark = built


def decay(slug, dsid):
    return next(d for d in client.get(f"/api/nuclide/{slug}").json()["decays"] if d["dsid"].startswith(dsid))["scheme"]


def test_the_decay_scheme_of_137cs():
    s = decay("Cs-137", "137CS B- DECAY")
    assert [(v["energy"], v["spin_parity"], v["half_life"]) for v in s["levels"]] == [
        ("0.0", "3/2+", ""), ("283.50(10)", "1/2+", ""), ("661.659(3)", "11/2-", "2.552(1) min")]
    assert [(b["to"], b["what"], b["intensity"]) for b in s["branches"]] == [(0, "β⁻", "5.3"), (1, "β⁻", "0.00058"), (2, "β⁻", "94.7")]
    assert {(g["from"], g["to"], g["energy"], g["intensity"]) for g in s["gammas"]} == {(2, 0, "661.657(3)", "85.1"), (1, 0, "283.5(1)", "0.00058")}
    assert (s["q"], s["relative"], s["isomer"], s["n_levels"], s["n_gammas"]) == (1175.63, False, None, 3, 2)


def test_intensities_are_per_100_decays_by_the_mode():
    # the records are per 100 decays by any mode; ENSDF's factor NB makes them per 100 of this one
    assert [b["intensity"] for b in decay("K-40", "40K B-")["branches"]] == ["99.99"]
    both = decay("Eu-152", "152EU EC DECAY (13.517 Y)")
    assert 95 < sum(b["often"] for b in both["branches"] if not b["limit"]) < 100.5 and both["n_levels"] > len(both["levels"]) == scheme.LEVELS
    # alpha intensities are per 100 alpha decays as they stand
    assert [b["intensity"] for b in decay("U-238", "238U A DECAY")["branches"]] == ["77.01", "22.92", "0.068"]


def test_an_isomer_goes_down_through_its_own_levels():
    s = decay("Co-60", "60CO IT DECAY")
    assert s["isomer"] == len(s["levels"]) - 1 and s["branches"] == [] and s["gammas"][0]["to"] == 0


def test_a_nuclide_without_a_decay_scheme_shows_its_own_levels():
    x = client.get("/api/nuclide/Ar-40").json()
    assert [v["energy"] for v in x["ladder"]["levels"][:3]] == ["0", "1460.849(5)", "2120.91(17)"] and x["ladder"]["n_levels"] == 179
    assert {"from": 1, "to": 0, "energy": "1460.820"} in x["ladder"]["gammas"]
    assert client.get("/api/nuclide/Cs-137").json()["ladder"] is None


def test_every_scheme_holds_together():
    con = connect(NUCLEAR)
    schemes = [(d["dsid"], scheme.decay(con, d)) for (nid,) in con.execute("SELECT id FROM nuclide").fetchall() for d in con.execute(nuclear.DECAYS, (nid,)).fetchall()]
    schemes += [(d["dsid"], scheme.ladder(con, d["id"])) for d in con.execute("SELECT * FROM ensdf_dataset WHERE kind = 'adopted'").fetchall()]
    drawn = [(name, s) for name, s in schemes if s]
    for name, s in drawn:
        energies = [v["e"] for v in s["levels"]]
        assert energies == sorted(energies) and 1 <= len(energies) <= max(scheme.LEVELS, scheme.RUNGS), name
        assert len(s["gammas"]) <= max(scheme.LINES, scheme.STEPS) and all(energies[g["from"]] > energies[g["to"]] for g in s["gammas"]), name
        assert all(b["to"] < len(energies) for b in s.get("branches", [])), name
    assert len(schemes) > 7000 and len(drawn) > 5000


def test_a_page_leaves_out_none_of_nudats_values():
    con = connect(NUCLEAR)
    for name in ("Cs-137", "U-238", "Ar-40", "Fe-56", "n-1", "Cs-111", "Og-294", "Eu-152"):
        values = nuclear.nuclide(con, nuclear.find(con, name))["values"]
        set_ = nuclear.grouped(values)
        assert sorted(v["quantity"] for _, kept in set_["groups"] for v in kept) + sorted(v["quantity"] for y in set_["yields"].values() for v in y.values()) \
            == sorted(v["quantity"] for v in values if not v["quantity"].startswith("fissionYields")) + sorted(v["quantity"] for v in values if v["quantity"].startswith("fissionYields")), name


def test_the_modes_a_particle_page_draws():
    k = client.get("/api/particle/S010").json()
    assert [(m["description"], round(m["fraction"], 4)) for m in k["drawn"]["modes"][:2]] == [("K+ → mu+ nu_mu", 0.6356), ("K+ → pi+ pi0", 0.2067)]
    assert k["drawn"]["apart"] and k["drawn"]["total"] == pytest.approx(1, abs=0.001)          # without mu+ nu_mu gamma, which mu+ nu_mu has in it
    tau = client.get("/api/particle/S035").json()["drawn"]
    assert not tau["apart"] and tau["total"] > scheme.OVERLAP and not tau["ranges"] and len(tau["modes"]) == scheme.RIBBONS
    n = client.get("/api/particle/B005").json()
    assert next(d for d in n["decays"] if d["description"] == "N(2060) → N pi")["range"] == pytest.approx([0.07, 0.12]) and n["drawn"]["ranges"]
    assert client.get("/api/particle/S003").json()["drawn"] is None


def test_the_list_of_modes_keeps_every_mode_and_marks_what_has_a_number():
    con = connect(PDG)
    for (pdgid,) in con.execute("SELECT pdgid FROM pdgid WHERE data_type = 'PART'").fetchall():
        decays = particles.particle(con, pdgid)["decays"]
        rows = scheme.listed(decays)["modes"]
        assert sorted(d["order"] for d in rows) == list(range(len(decays))), pdgid
        assert all(0 <= at <= 100 for d in rows for at in [d["at"], *(d["span"] or [])] if at is not None), pdgid


def test_the_pages_carry_their_figure():
    page = client.get("/nuclide/Eu-152").text
    d = json.loads(re.search(r'id="drawn">(.*?)</script>', page, re.S)[1])
    assert d["nuclide"] == "152Eu" and len(d["decays"]) == 5 and d["decays"][0]["product"]["slug"] == "Sm-152"
    assert "K<sup>+</sup> → μ<sup>+</sup> ν<sub>μ</sub>" in client.get("/particle/S010").text
    for path in ("/nuclide/Cs-111", "/particle/S003"):                           # nothing to draw
        text = client.get(path).text
        assert 'id="drawn"' not in text and "entry.js" not in text, path
