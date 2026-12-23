"""The built databases against their sources. Skipped where data/ has not been built."""
import json

import pytest

from playground.data import DATA, NUCLEAR, PDG, connect

RAW = DATA / "raw" / "nudat" / "output.json"


def number(x):
    return None if x is None else float(x)


def loaded(text):
    return None if text is None else json.loads(text)


@pytest.mark.skipif(not (NUCLEAR.exists() and RAW.exists()), reason="data/ not built")
def test_nuclear_holds_every_number_of_nudat():
    """Walk NuDat's file on its own terms and look each number up in the database."""
    con = connect(NUCLEAR)
    nuclides = {r["id"]: r for r in con.execute("SELECT * FROM nuclide")}
    values = {(r["nuclide_id"], r["quantity"]): r for r in con.execute("SELECT * FROM nuclide_value")}
    levels = {r["id"]: r for r in con.execute("SELECT * FROM level")}
    modes = {}
    for r in con.execute("SELECT * FROM decay_mode ORDER BY level_id, idx"):
        modes.setdefault(r["level_id"], []).append((r["mode"], r["observed"], r["value"], loaded(r["uncertainty"])))

    for x in json.loads(RAW.read_text())["nuclides"]:
        nid = 1000 * x["z"] + x["a"]
        row = nuclides.pop(nid)
        d = x.get("discovery", {})
        assert (row["name"], row["z"], row["n"], row["a"]) == (x["name"], x["z"], x["n"], x["a"])
        assert (row["discovery_status"], row["discovery_method"], row["discovery_country"], row["discovery_lab"]) == (
            d.get("status"), d.get("method"), d.get("country"), d.get("lab"))
        assert row["discovery_year"] == (int(d["year"]) if "year" in d else None)
        assert json.loads(row["web_links"]) == x.get("webLinks", [])

        for key, v in x.items():
            if key in ("name", "z", "n", "a", "discovery", "webLinks", "levels"):
                continue
            leaves = {key: v} if isinstance(v, str) or "value" in v else {f"{key}.{k}": w for k, w in v.items()}
            for quantity, w in leaves.items():
                got = values.pop((nid, quantity))
                if isinstance(w, str):
                    w = {"value": w}
                unc = w.get("uncertainty")
                try:
                    want_unc, want_qualifier = number(unc), None
                except ValueError:
                    want_unc, want_qualifier = None, unc
                assert (got["value"], got["uncertainty"], got["qualifier"], got["unit"]) == (
                    float(w["value"]), want_unc, want_qualifier, w.get("unit")), (x["name"], quantity)
                assert got["nds"] == w.get("formats", {}).get("NDS")
                assert got["systematics"] == (w.get("isSystematics") == "true")

        for i, lv in enumerate(x.get("levels", [])):
            got = levels.pop(10 * nid + i)
            me, h, ab = lv.get("massExcess", {}), lv.get("halflife", {}), lv.get("abundance", {})
            stable = h.get("value") == "STABLE"
            assert (got["energy"], got["energy_offset"], got["spin_parity"]) == (
                lv["energy"]["value"], lv["energy"].get("offset"), lv.get("spinParity")), x["name"]
            assert (got["mass_excess"], got["mass_excess_unc"], got["mass_excess_nds"]) == (
                number(me.get("value")), number(me.get("uncertainty")), me.get("formats", {}).get("NDS"))
            assert got["mass_excess_systematics"] == ((me.get("isSystematics") == "true") if me else None)
            assert got["stable"] == stable
            assert got["half_life"] == (None if stable else number(h.get("value"))), x["name"]
            assert (got["half_life_unit"], loaded(got["half_life_unc"])) == (h.get("unit"), h.get("uncertainty"))
            assert (got["half_life_s"], got["half_life_s_unc"]) == (
                number(h.get("inSeconds", {}).get("value")), number(h.get("inSeconds", {}).get("uncertainty")))
            assert (got["abundance"], loaded(got["abundance_unc"]), got["abundance_text"]) == (
                ab.get("value"), ab.get("uncertainty"), ab.get("evaluatorInput"))
            want = [(m["mode"], int(kind == "observed"), m.get("value"), m.get("uncertainty"))
                    for kind in ("observed", "predicted") for m in lv.get("decayModes", {}).get(kind, [])]
            assert modes.pop(10 * nid + i, []) == want, x["name"]

    assert not nuclides and not values and not levels and not modes      # and nothing NuDat does not have


@pytest.mark.skipif(not NUCLEAR.exists(), reason="data/ not built")
def test_nuclear_counts_are_the_ones_the_exhibition_charts_state():
    """chart-of-nuclides in the exhibition, built from the same file: 3,614 nuclides, 253 stable,
    2,892 more with a half-life, 3,355 with a mass excess, 807 of those from systematics."""
    con = connect(NUCLEAR)
    one = lambda sql: con.execute(sql).fetchone()[0]
    assert one("SELECT count(*) FROM nuclide") == 3614
    assert one("SELECT count(*) FROM level WHERE idx = 0 AND stable") == 253
    assert one("SELECT count(*) FROM level WHERE idx = 0 AND half_life_s IS NOT NULL") == 2892
    assert one("SELECT count(*) FROM level WHERE idx = 0 AND mass_excess IS NOT NULL") == 3355
    assert one("SELECT count(*) FROM level WHERE idx = 0 AND mass_excess_systematics") == 807


@pytest.mark.skipif(not PDG.exists(), reason="PDG file not in data/")
def test_pdg_is_the_2026_edition():
    con = connect(PDG)
    info = {r["name"]: r["value"] for r in con.execute("SELECT name, value FROM pdginfo")}
    assert (info["edition"], info["license"]) == ("2026", "CC BY 4.0")
    assert con.execute("SELECT count(*) FROM pdgmeasurement").fetchone()[0] == 43872
