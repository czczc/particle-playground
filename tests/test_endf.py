"""The ENDF loader on two small files written here in ENDF's records (92Rb's decay with numbers from its
real file, and yields of 235U), so it runs without the archives."""
import io
import json
import sqlite3
import tarfile

import pytest

from playground.build import endf, export


def field(x) -> str:
    """One of the six fields of a record: an integer, or a number written as ENDF does, 8.094836+6."""
    if x is None:
        return " " * 11
    if isinstance(x, int):
        return f"{x:11d}"
    mantissa, power = f"{x:.6e}".split("e")
    return f"{mantissa}{int(power):+d}".rjust(11)


def records(mat: int, mf: int, mt: int, *rows) -> str:
    return "".join("".join(field(x) for x in row).ljust(66) + f"{mat:4d}{mf:2d}{mt:3d}\n" for row in rows)


def text(mat: int, *lines: str) -> str:
    return "".join(line.ljust(66) + f"{mat:4d} 1451\n" for line in lines)


def head(mat: int, za: float, awr: float, state: int, level_energy: float, words: list[str]) -> str:
    return (records(mat, 1, 451, (za, awr, -1, 0, 0, 1), (level_energy, 1.0, 0, state, 0, 6),
                    (0.0, 0.0, 1, 0, 4, 8), (0.0, 0.0, 0, 0, len(words), 2))
            + text(mat, *words) + records(mat, 1, 451, (None, None, 1, 451, 9, 0)) + records(mat, 1, 0, (0.0, 0.0, 0, 0, 0, 0)))


RB92 = " ENDF/B-VIII.1".ljust(66) + "   0 0  0\n" + head(925, 37092.0, 91.13009, 0, 0.0, ["37-RB- 92  BNL        EVAL-NOV05", "Mean Neutrino Energy:   4.275E3 +- 4.381E2 keV"]) + records(
    925, 8, 457,
    (37092.0, 91.13009, 0, 0, 0, 3),                        # not stable, three spectra
    (4.492, 0.02, 0, 0, 6, 0), (3627971.0, 372356.0, 169664.9, 8647.64, 20.40733, 0.0),
    (0.0, -1.0, 0, 0, 12, 2),                               # spin 0, parity -, two modes
    (1.0, 0.0, 8094836.0, 6424.0, 0.999893, 5e-6), (1.5, 0.0, 808920.0, 7770.0, 0.000107, 5e-6),
    (0.0, 0.0, 0, 0, 6, 2), (1.0, 0.0, 169664.4, 8647.64, 0.0, 0.0),           # gamma: two lines
    (386100.0, 300.0, 0, 0, 12, 0), (1.0, 0.0, 0.0002432, 5.152397e-5, 0.0, 0.0), (0.00485, 7e-5, 0.00429, 6e-5, 0.000472, 7e-6),
    (393500.0, 100.0, 0, 0, 6, 0), (1.0, 0.0, 0.001216, 0.0001649242, 0.0, 0.0),
    (0.0, 1.0, 0, 0, 6, 1), (1.0, 0.0, 3627932.0, 372356.0, 0.0, 0.0),         # beta-: one branch
    (8095000.0, 6000.0, 0, 0, 6, 0), (1.0, 1.0, 0.95, 0.1, 0.0, 0.0),
    (0.0, 5.0, 1, 0, 6, 0), (0.0, 0.0, 20.40733, 0.0, 0.000107, 0.0),          # neutrons: a continuous spectrum
    (1.0, 0.0, 0, 0, 1, 3), (3, 1), (0.0, 1e-6, 500000.0, 2e-6, 1000000.0, 0.0),
)
HE4 = " ENDF/B-VIII.1".ljust(66) + "   0 0  0\n" + head(8, 2004.0, 3.968219, 1, 20210000.0, ["a stable one, in an isomer's file"]) + records(
    8, 8, 457, (2004.0, 3.968219, 0, 1, 1, 0), (0.0, 0.0, 0, 0, 6, 0), (0.0,) * 6, (-77.777, 0.0, 0, 0, 6, 0), (0.0,) * 6)
U235 = " ENDF/B-VIII.1".ljust(66) + "   0 0  0\n" + head(9228, 92235.0, 233.025, 0, 0.0, ["92-U -235 LANL       EVAL-NOV11"]) + records(
    9228, 8, 454, (92235.0, 233.025, 2, 0, 0, 0),
    (0.0253, 0.0, 1, 0, 8, 2), (55137.0, 0.0, 0.000599988, 6.59986e-5, 56137.0, 1.0), (1.5e-6, 1e-6),
    (500000.0, 0.0, 2, 0, 4, 1), (55137.0, 0.0, 0.00228352, 0.000730726),
) + records(
    9228, 8, 459, (92235.0, 233.025, 2, 0, 0, 0),
    (0.0253, 0.0, 1, 0, 4, 1), (55137.0, 0.0, 0.0618832, 0.000309416),
    (500000.0, 0.0, 2, 0, 4, 1), (55137.0, 0.0, 0.0622142, 0.000311071),
)


def archive(path, files: dict[str, str]) -> None:
    with tarfile.open(path, "w:gz") as tar:
        for name, body in files.items():
            info = tarfile.TarInfo("x/" + name)
            info.size = len(body.encode())
            tar.addfile(info, io.BytesIO(body.encode()))
        info = tarfile.TarInfo("x/README.md")
        tar.addfile(info, io.BytesIO(b""))


def loaded(tmp_path, decay_files: dict[str, str]) -> sqlite3.Connection:
    archive(tmp_path / endf.ARCHIVES["nfy"], {"nfy-092_U_235.endf": U235})
    archive(tmp_path / endf.ARCHIVES["decay"], decay_files)
    con = sqlite3.connect(":memory:")
    con.row_factory = sqlite3.Row
    con.execute("CREATE TABLE source (name TEXT PRIMARY KEY, url TEXT, version TEXT, sha256 TEXT)")
    endf.load(con, tmp_path)
    return con


@pytest.fixture
def con(tmp_path):
    return loaded(tmp_path, {"dec-002_He_004m1.endf": HE4, "dec-037_Rb_092.endf": RB92})


def test_numbers_are_read_without_their_e():
    assert [endf.number(s) for s in (" 8.094836+6", "-1.00000+0", " 5.999999-5", " 1.0E+3", "          ")] == [8094836.0, -1.0, 5.999999e-5, 1000.0, 0.0]


def test_materials_and_sources(con):
    rows = [tuple(r) for r in con.execute("SELECT sublibrary, file, mat, nuclide_id, state, level_energy, awr, description FROM endf_material")]
    assert rows == [
        ("nfy", "nfy-092_U_235.endf", 9228, 92235, 0, 0.0, 233.025, "92-U -235 LANL       EVAL-NOV11"),
        ("decay", "dec-002_He_004m1.endf", 8, 2004, 1, 20210000.0, 3.968219, "a stable one, in an isomer's file"),
        ("decay", "dec-037_Rb_092.endf", 925, 37092, 0, 0.0, 91.13009, "37-RB- 92  BNL        EVAL-NOV05\nMean Neutrino Energy:   4.275E3 +- 4.381E2 keV"),
    ]
    assert [tuple(r)[:3] for r in con.execute("SELECT * FROM source")] == [
        ("endf-nfy", endf.URL + "nfy/nfy-version.VIII.1.tar.gz", "ENDF/B-VIII.1"),
        ("endf-decay", endf.URL + "decay/decay-version.VIII.1.tar.gz", "ENDF/B-VIII.1"),
    ]


def test_yields_sit_side_by_side_and_one_kind_may_be_missing(con):
    rows = [tuple(r)[1:] for r in con.execute("SELECT * FROM endf_yield")]
    assert rows == [
        (0.0253, 55137, 0, 0.000599988, 6.59986e-5, 0.0618832, 0.000309416),
        (0.0253, 56137, 1, 1.5e-6, 1e-6, None, None),
        (500000.0, 55137, 0, 0.00228352, 0.000730726, 0.0622142, 0.000311071),
    ]


def test_decay(con):
    rb, he = 3, 2
    assert tuple(con.execute("SELECT * FROM endf_decay WHERE material_id = ?", (rb,)).fetchone()) == (
        rb, 0, 4.492, 0.02, 3627971.0, 372356.0, 169664.9, 8647.64, 20.40733, 0.0, 0.0, -1)
    assert tuple(con.execute("SELECT * FROM endf_decay WHERE material_id = ?", (he,)).fetchone()) == (
        he, 1, None, None, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, None, None)             # stable; spin and parity not given
    assert [tuple(r)[1:] for r in con.execute("SELECT * FROM endf_decay_mode")] == [
        (0, 1.0, 0, 8094836.0, 6424.0, 0.999893, 5e-6), (1, 1.5, 0, 808920.0, 7770.0, 0.000107, 5e-6)]


def test_spectra_lines_and_the_continuous_part(con):
    spectra = [tuple(r) for r in con.execute("SELECT * FROM endf_spectrum")]
    assert spectra == [
        (1, 3, 0, 0, 1.0, 0.0, 169664.4, 8647.64, 0.0, 0.0, None, None, None),
        (2, 3, 1, 0, 1.0, 0.0, 3627932.0, 372356.0, 0.0, 0.0, None, None, None),
        (3, 3, 5, 1, 0.0, 0.0, 20.40733, 0.0, 0.000107, 0.0, 1.0, 1, json.dumps([[0.0, 1e-6], [500000.0, 2e-6], [1000000.0, 0.0]])),
    ]
    assert [tuple(r) for r in con.execute("SELECT * FROM endf_line")] == [
        (1, 0, 386100.0, 300.0, 1.0, 0, 0.0002432, 5.152397e-5, 0.0, 0.0, 0.00485, 7e-5, 0.00429, 6e-5, 0.000472, 7e-6),
        (1, 1, 393500.0, 100.0, 1.0, 0, 0.001216, 0.0001649242, 0.0, 0.0, None, None, None, None, None, None),
        (2, 0, 8095000.0, 6000.0, 1.0, 1, 0.95, 0.1, 0.0, 0.0, None, None, None, None, None, None),
    ]


def test_a_record_left_unread_stops_the_build(tmp_path):
    with pytest.raises(ValueError, match="dec-037_Rb_092.endf: 1 records of MT457 left unread"):
        loaded(tmp_path, {"dec-037_Rb_092.endf": RB92 + records(925, 8, 457, (0.0, 0.0, 0, 0, 0, 0))})


def test_export_hands_the_reactor_app_what_its_reader_did(con):
    decays = export.endf_decays(con)
    assert set(decays) == {(2004, 1), (37092, 0)}
    rb = decays[37092, 0]
    assert (rb["stable"], rb["t12"], rb["eavg"][0]) == (False, 4.492, 3627971.0)
    assert rb["spectra"] == {1.0: dict(fd=1.0, erav=3627932.0, fc=0.0, lines=[dict(e=8095000.0, type=1, ri=0.95)], cont=None)}
    assert rb["modes"] == [dict(rtyp=1.0, rfs=0, q=8094836.0, br=0.999893), dict(rtyp=1.5, rfs=0, q=808920.0, br=0.000107)]
    assert "Mean Neutrino Energy" in rb["description"]
    assert (decays[2004, 1]["stable"], decays[2004, 1]["t12"]) == (True, 0.0)
    assert export.endf_yields(con, "nfy-092_U_235.endf", 0.0253) == (
        {(55137, 0): (0.000599988, 6.59986e-5), (56137, 1): (1.5e-6, 1e-6)}, {(55137, 0): (0.0618832, 0.000309416)})
