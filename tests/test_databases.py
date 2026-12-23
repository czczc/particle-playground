"""The built databases against their sources. Skipped where data/ has not been built."""
import collections
import json
import re
import zipfile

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


ENSDF = DATA / "raw" / "ensdf" / "ensdf_261207.zip"


@pytest.mark.skipif(not (NUCLEAR.exists() and ENSDF.exists()), reason="data/ not built")
def test_nuclear_has_every_ensdf_record_of_the_kinds_loaded():
    """Count the records in the archive line by line, without the loader, and compare."""
    want = collections.Counter()
    z = zipfile.ZipFile(ENSDF)
    for name in z.namelist():
        for block in re.split(r"\n[ \t]*\n", z.read(name).decode("latin-1")):
            lines = [line for line in block.split("\n") if line.strip()]
            if not lines:
                continue
            dsid = lines[0][9:39]
            kind = "adopted" if dsid.startswith("ADOPTED LEVELS") else "decay" if "DECAY" in dsid else "capture" if "(N,G)" in dsid else None
            if kind is None:
                continue
            want[kind, "dataset"] += 1
            for line in lines[1:]:
                line = line.ljust(80)
                if line[5] in " 1" and line[6] == " " and re.fullmatch(r"[LGBEA] |[PN][ 0-9]", line[7:9]):
                    want[kind, line[7]] += 1
    con = connect(NUCLEAR)
    got = collections.Counter()
    tables = {"ensdf_level": "'L'", "ensdf_gamma": "'G'", "ensdf_feeding": "t.kind", "ensdf_parent": "'P'", "ensdf_normalization": "'N'"}
    for table, letter in tables.items():
        for kind, record, n in con.execute(
            f"SELECT d.kind, {letter}, count(*) FROM {table} t JOIN ensdf_dataset d ON d.id = t.dataset_id GROUP BY 1, 2"
        ):
            got[kind, record] = n
    for kind, n in con.execute("SELECT kind, count(*) FROM ensdf_dataset GROUP BY 1"):
        got[kind, "dataset"] = n
    assert got == want
    assert (got["adopted", "dataset"], got["adopted", "L"], got["adopted", "G"]) == (3446, 195309, 299670)


@pytest.mark.skipif(not NUCLEAR.exists(), reason="data/ not built")
def test_nuclear_ensdf_known_decays():
    con = connect(NUCLEAR)
    gammas = """SELECT g.energy, g.ri * n.nr AS per100, g.multipolarity, g.cc, l.energy_text, l.half_life, l.isomer
                FROM ensdf_gamma g JOIN ensdf_dataset d ON d.id = g.dataset_id
                JOIN ensdf_normalization n ON n.dataset_id = d.id AND n.idx = 0
                JOIN ensdf_level l ON l.id = g.level_id WHERE d.dsid = ? ORDER BY g.ri DESC"""
    co = [tuple(r) for r in con.execute(gammas, ("60CO B- DECAY (1925.28 D)",))][:2]
    assert co == [(1332.492, 99.9826, "E2", 0.0001625, "1332.508", "0.9 PS", None),
                  (1173.228, 99.85, "E2(+M3)", 0.0001722, "2505.748", "3.3 PS", None)]
    cs = [tuple(r) for r in con.execute(gammas, ("137CS B- DECAY",))][0]
    assert cs == (661.657, 85.1, "M4", 0.1124, "661.659", "2.552 M", "M")
    feeds = con.execute("""SELECT l.energy_text, f.intensity, f.logft FROM ensdf_feeding f JOIN ensdf_dataset d ON d.id = f.dataset_id
                           JOIN ensdf_level l ON l.id = f.level_id WHERE d.dsid = '137CS B- DECAY' ORDER BY l.idx""")
    assert [tuple(r) for r in feeds] == [("0.0", 5.3, "12.079"), ("283.50", 0.00058, "16.61"), ("661.659", 94.7, "9.625")]


@pytest.mark.skipif(not NUCLEAR.exists(), reason="data/ not built")
def test_nuclear_capgam_counts_are_the_ones_capture_skyline_states():
    """capture-skyline in the exhibition: 287 datasets, 79,038 gamma lines, 260 targets, 92 datasets without a
    normalization, 6 without a cross section."""
    con = connect(NUCLEAR)
    one = lambda sql: con.execute(sql).fetchone()[0]
    assert one("SELECT count(*) FROM capgam_dataset") == 287
    assert one("SELECT count(*) FROM capgam_gamma") == 79038
    assert one("SELECT count(DISTINCT target_id) FROM capgam_dataset") == 260
    assert one("SELECT count(*) FROM capgam_dataset WHERE nr IS NULL") == 92
    assert one("SELECT count(*) FROM capgam_dataset WHERE cross_section IS NULL") == 6
    assert one("SELECT count(*) FROM capgam_dataset WHERE target_id NOT IN (SELECT id FROM nuclide)") == 0


@pytest.mark.skipif(not NUCLEAR.exists(), reason="data/ not built")
def test_nuclear_endf_counts_and_known_values():
    """ENDF/B-VIII.1: 31 yield files and 3,821 decay files; 92Rb and the 137Cs yield as their files print them."""
    con = connect(NUCLEAR)
    one = lambda sql: con.execute(sql).fetchone()[0]
    assert [tuple(r) for r in con.execute("SELECT sublibrary, count(*) FROM endf_material GROUP BY 1")] == [("decay", 3821), ("nfy", 31)]
    assert one("SELECT count(*) FROM endf_yield") == 64636
    assert one("SELECT count(*) FROM endf_yield WHERE independent IS NULL OR cumulative IS NULL") == 0
    assert one("SELECT count(*) FROM endf_decay WHERE stable") == 245
    assert (one("SELECT count(*) FROM endf_decay_mode"), one("SELECT count(*) FROM endf_spectrum"), one("SELECT count(*) FROM endf_line")) == (5212, 7115, 224118)
    assert one("SELECT count(*) FROM endf_material WHERE sublibrary = 'decay' AND nuclide_id NOT IN (SELECT id FROM nuclide)") == 0
    rb = "(SELECT id FROM endf_material WHERE file = 'dec-037_Rb_092.endf')"
    assert tuple(con.execute(f"SELECT half_life_s, half_life_unc, spin, parity FROM endf_decay WHERE material_id = {rb}").fetchone()) == (4.492, 0.02, 0.0, -1)
    assert [tuple(r) for r in con.execute(f"SELECT rtyp, q, q_unc, branching, branching_unc FROM endf_decay_mode WHERE material_id = {rb} ORDER BY idx")] == [
        (1.0, 8094836.0, 6424.0, 0.999893, 5e-6), (1.5, 808920.0, 7770.0, 0.000107, 5e-6)]
    top = con.execute(f"SELECT l.energy, l.type, l.intensity * s.fd FROM endf_line l JOIN endf_spectrum s ON s.id = l.spectrum_id "
                      f"WHERE s.material_id = {rb} AND s.styp = 1 ORDER BY l.intensity DESC").fetchone()
    assert tuple(top) == (8095000.0, 1, 0.95)                # the ground-state branch, 95 per 100 decays
    cs = con.execute("""SELECT y.energy, independent, cumulative, cumulative_unc FROM endf_yield y JOIN endf_material m ON m.id = y.material_id
                        WHERE m.file = 'nfy-092_U_235.endf' AND product_id = 55137 AND product_state = 0 ORDER BY y.energy""")
    assert [tuple(r) for r in cs] == [(0.0253, 0.000599988, 0.0618832, 0.000309416), (500000.0, 0.00228352, 0.0622142, 0.000311071),
                                      (14000000.0, 0.00947521, 0.0492666, 0.00295599)]


@pytest.mark.skipif(not (NUCLEAR.exists() and RAW.exists()), reason="data/ not built")
def test_nudat_comes_back_out_as_it_went_in():
    """The apps' build scripts are handed NuDat's records from the database: they must be the file's."""
    from playground.build import export

    def same(a, b):
        if isinstance(a, dict):
            a = {k: v for k, v in a.items() if k != "STD"}              # the second number format is not kept
            return isinstance(b, dict) and set(a) == set(b) and all(same(a[k], b[k]) for k in a)
        if isinstance(a, list):
            return isinstance(b, list) and len(a) == len(b) and all(same(x, y) for x, y in zip(a, b))
        if isinstance(a, str) and isinstance(b, str) and a != b:        # a number written as text
            return float(a) == float(b)
        if isinstance(a, int) and isinstance(b, float):                 # five half-lives are integers too long for SQLite
            return float(a) == b
        return a == b

    raw = sorted(json.loads(RAW.read_text())["nuclides"], key=lambda x: (x["z"], x["a"]))
    mine = export.nudat_records(connect(NUCLEAR))
    assert len(raw) == len(mine)
    assert [r["name"] for r, m in zip(raw, mine) if not same(r, m)] == []


@pytest.mark.skipif(not PDG.exists(), reason="PDG file not in data/")
def test_pdg_is_the_2026_edition():
    con = connect(PDG)
    info = {r["name"]: r["value"] for r in con.execute("SELECT name, value FROM pdginfo")}
    assert (info["edition"], info["license"]) == ("2026", "CC BY 4.0")
    assert con.execute("SELECT count(*) FROM pdgmeasurement").fetchone()[0] == 43872
