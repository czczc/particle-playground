"""The ENSDF loader on one real dataset (60Co beta decay, cut short), so it runs without the archive."""
import json
import sqlite3
import zipfile

import pytest

from playground.build import ensdf, nudat

CO60 = """\
 60NI    60CO B- DECAY (1925.28 D)                               13NDS    201312
 60NI  H TYP=FUL$AUT=E. BROWNE, J. K. TULI$CIT=NDS 114, 1849 (2013)$
 60NI c  A comment record
 60CO  P 0.0          5+               1925.28 D 14              2822.8   2
 60NI  N 1.0         1.0       1.0       1.0
 60NI  G 9999      1  0.5    LT
 60NI  L 0.0          0+               STABLE
 60NI  L 1332.508  4  2+               0.9 PS    3
 60NI  B 1492      20 0.12   3             14.70 11                          2U
 60NIS B EAV=625.87 21
 60NI  G 1332.492  4 99.9826 6  E2
 60NIS G CC=0.0001625 23$KC=0.0001137 16$LC=1.108E-5 16$MC=1.560E-6 22
 60NIS G NC=6.73E-8 10$IPC=3.61E-5 5
 60NI  L 2505.748   4 4+               3.3 PS     10                         M1
 60NI  B 317.88    10 99.88  3            7.512  2
"""
# the last gamma as in the file, with a conversion coefficient put in columns 56-64, C in 78 and ? in 80
CO60 += " 60NI  G 1173.228  3  99.85  3  E2(+M3)  -0.0025  22".ljust(55) + "0.00017" + "2 " + " " * 13 + "C ?\n"
OTHER = """\
 60NI    ADOPTED LEVELS, GAMMAS                                  13NDS    201312
 60NI  XA60CO B- DECAY (1925.28 D)
 60NI  XB58FE(A,2NG)
 60NI  L 0+X          0+               5.57 EV   25

 60NI    58FE(A,2NG)                                             13NDS    201312
 60NI  L 0.0          0+

 60      REFERENCES
 60    R 1983BE18 JOUR NUPAB 400 1
 60    R 2013BR01 JOUR NDSBA 114 1849
"""


@pytest.fixture
def con(tmp_path):
    with zipfile.ZipFile(tmp_path / ensdf.ARCHIVE, "w") as z:
        z.writestr("ensdf.060", CO60 + "\n" + OTHER)
    (tmp_path / (ensdf.ARCHIVE + ".meta")).write_text(json.dumps({"url": "u", "last_modified": "d"}))
    con = sqlite3.connect(":memory:")
    con.row_factory = sqlite3.Row
    con.execute("CREATE TABLE source (name TEXT PRIMARY KEY, url TEXT, version TEXT, sha256 TEXT)")
    con.executescript(nudat.SCHEMA)
    con.execute("INSERT INTO nuclide (id, name, symbol, z, n, a, web_links) VALUES (27060, '60Co', 'Co', 27, 33, 60, '[]')")
    con.execute("INSERT INTO nuclide (id, name, symbol, z, n, a, web_links) VALUES (28060, '60Ni', 'Ni', 28, 32, 60, '[]')")
    ensdf.load(con, tmp_path)
    return con


def test_datasets(con):
    rows = [tuple(r) for r in con.execute("SELECT nucid, nuclide_id, dsid, kind, pub, date, parent, parent_nuclide_id, decay_mode FROM ensdf_dataset")]
    assert rows == [
        ("60NI", 28060, "60CO B- DECAY (1925.28 D)", "decay", "13NDS", "201312", "60CO", 27060, "B-"),
        ("60NI", 28060, "ADOPTED LEVELS, GAMMAS", "adopted", "13NDS", "201312", None, None, None),
    ]                                     # the reaction dataset is left out
    p = dict(con.execute("SELECT * FROM ensdf_parent").fetchone())
    assert (p["nucid"], p["energy"], p["spin_parity"], p["half_life"], p["half_life_unc"]) == ("60CO", 0.0, "5+", "1925.28 D", "14")
    assert (p["half_life_s"], p["q"], p["q_text"], p["q_unc"]) == (1925.28 * 86400, 2822.8, "2822.8", "2")
    n = dict(con.execute("SELECT * FROM ensdf_normalization").fetchone())
    assert (n["nr"], n["nt"], n["br"], n["nb"], n["np"]) == (1.0, 1.0, 1.0, 1.0, None)


def test_history_xref_references(con):
    history = [r[0] for r in con.execute("SELECT history FROM ensdf_dataset ORDER BY id")]
    assert history == ["TYP=FUL$AUT=E. BROWNE, J. K. TULI$CIT=NDS 114, 1849 (2013)$", None]
    assert [tuple(r) for r in con.execute("SELECT * FROM ensdf_xref")] == [
        (2, "A", "60CO B- DECAY (1925.28 D)"), (2, "B", "58FE(A,2NG)")]
    assert [tuple(r) for r in con.execute("SELECT * FROM ensdf_reference")] == [
        ("1983BE18", "JOUR NUPAB 400 1"), ("2013BR01", "JOUR NDSBA 114 1849")]


def test_levels(con):
    a, b, c = [dict(r) for r in con.execute("SELECT * FROM ensdf_level WHERE dataset_id = 1 ORDER BY idx")]
    assert (a["energy"], a["half_life"], a["half_life_s"]) == (0.0, "STABLE", None)
    assert (b["energy"], b["energy_text"], b["energy_unc"], b["spin_parity"]) == (1332.508, "1332.508", "4", "2+")
    assert (b["half_life"], b["half_life_unc"], b["half_life_s"], b["isomer"]) == ("0.9 PS", "3", 0.9e-12, None)
    assert (c["energy_unc"], c["isomer"]) == ("4", "M1")
    adopted = dict(con.execute("SELECT * FROM ensdf_level WHERE dataset_id = 2").fetchone())
    assert (adopted["energy"], adopted["energy_offset"], adopted["energy_text"]) == (0.0, "X", "0+X")
    assert adopted["half_life_s"] == pytest.approx(8.1910e-17, rel=1e-4)      # a width: hbar ln2 / 5.57 eV


def test_gammas(con):
    unplaced, g1, g2 = [dict(r) for r in con.execute("SELECT * FROM ensdf_gamma ORDER BY idx")]
    assert (unplaced["level_id"], unplaced["ri"], unplaced["ri_unc"]) == (None, 0.5, "LT")
    assert (g1["level_id"], g1["energy"], g1["energy_unc"], g1["ri"], g1["ri_text"], g1["ri_unc"]) == (
        2, 1332.492, "4", 99.9826, "99.9826", "6")
    assert (g1["multipolarity"], g1["mixing_ratio"]) == ("E2", None)
    assert (g1["cc"], g1["cc_text"], g1["cc_unc"]) == (0.0001625, "0.0001625", "23")   # from the continuation
    assert g1["continuation"].startswith("CC=0.0001625 23$KC=") and g1["continuation"].endswith("$NC=6.73E-8 10$IPC=3.61E-5 5")
    assert (g2["level_id"], g2["multipolarity"], g2["mixing_ratio"], g2["mixing_ratio_unc"]) == (3, "E2(+M3)", "-0.0025", "22")
    assert (g2["cc"], g2["cc_unc"], g2["coincidence"], g2["questionable"], g2["continuation"]) == (0.00017, "2", "C", "?", None)


def test_feedings(con):
    a, b = [dict(r) for r in con.execute("SELECT * FROM ensdf_feeding ORDER BY id")]
    assert (a["level_id"], a["kind"], a["energy"], a["energy_unc"], a["intensity"], a["intensity_unc"]) == (2, "B", 1492.0, "20", 0.12, "3")
    assert (a["logft"], a["logft_unc"], a["forbiddenness"], a["ec"], a["hindrance"]) == ("14.70", "11", "2U", None, None)
    assert (b["level_id"], b["intensity"], b["logft"], b["logft_unc"]) == (3, 99.88, "7.512", "2")


def test_reading_fields():
    assert ensdf.level_energy("76.5") == (76.5, None)
    assert ensdf.level_energy("X") == (0.0, "X")
    assert ensdf.level_energy("1234.5+Y") == (1234.5, "Y")
    assert ensdf.level_energy("W+95") == (95.0, "W")
    assert ensdf.level_energy("SN-0.377") == (-0.377, "SN")
    assert ensdf.level_energy("SN+X") == (None, None)
    assert ensdf.half_life_s("30.08 Y") == 30.08 * 31557600
    assert ensdf.half_life_s("STABLE") is None
    assert ensdf.number("(85.1)") == 85.1 and ensdf.number("WEAK") is None
    assert ensdf.nuclide_id("137BA", {"BA": 56}) == 56137
    assert ensdf.nuclide_id("26710", {}) == 110267
    assert ensdf.DECAY.match("163DY[+66] B- DECAY (48 D)").groups() == ("163", "DY", "B-")
    assert ensdf.DECAY.match("248CM,252CF SF DECAY") is None
