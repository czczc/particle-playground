"""The CapGam and NIST loader on a small hand-written dataset."""
import json
import sqlite3

from playground.build import capgam

DATASET = {
    "target": {"z": 1, "n": 0, "a": 1, "element": "HYDROGEN", "symbol": "H"},
    "product": {"z": 1, "n": 1, "a": 2, "element": "HYDROGEN", "symbol": "H"},
    "dsid": "1H(N,G) E=THERMAL", "fileName": "2H_1H-N-G-E-THERMAL", "modificationDate": "2026-12-01", "ensdfLink": "https://example.org/x.pdf",
    "crossSection": {"value": 0.3326, "uncertainty": {"value": 0.0007, "type": "symmetric"}, "evaluatorInput": "0.3326 7"},
    "normalizationFactor": {"value": 1.0, "uncertainty": {"type": "none"}, "evaluatorInput": "1.0", "comments": ["a note"]},
    "gammaRecords": [{
        "gammaID": "2H_1H-N-G-E-THERMAL-0", "isPrimaryGamma": True, "multipolarity": {"M1": {}, "E2": {}},
        "energy": {"value": 2223.245, "uncertainty": {"value": 0.003, "type": "symmetric"}, "evaluatorInput": "2223.245 3", "unit": "keV"},
        "originalIntensity": {"value": 100, "uncertainty": {"type": "none"}, "evaluatorInput": "100"},
        "absoluteIntensity": {"value": 100.0, "uncertainty": {"type": "none"}, "evaluatorInput": "100"},
        "intensityRatio": {"value": 100.0, "uncertainty": {"type": "none"}, "evaluatorInput": "100"},
    }, {
        "gammaID": "2H_1H-N-G-E-THERMAL-1", "isPrimaryGamma": False,
        "energy": {"value": 10, "uncertainty": {"type": "none"}, "evaluatorInput": "10", "unit": "keV"},
    }],
}
NIST = """<pre>
Atomic Number = 1
Atomic Symbol = H
Mass Number = 1
Relative Atomic Mass = 1.00782503223(9)
Isotopic Composition = 0.999885(70)
Standard Atomic Weight = [1.00784,1.00811]
Notes = m

Atomic Number = 1
Atomic Symbol = T
Mass Number = 3
Relative Atomic Mass = 3.0160492779(24)
Isotopic Composition =
Standard Atomic Weight = [1.00784,1.00811]
Notes = m
</pre>"""


def test_load(tmp_path):
    (tmp_path / "capgam" / "ds").mkdir(parents=True)
    (tmp_path / "nist").mkdir()
    (tmp_path / "capgam" / "ds" / "2H_1H-N-G-E-THERMAL.json").write_text(json.dumps(DATASET))
    (tmp_path / "nist" / "nist-compositions.html").write_text(NIST)
    con = sqlite3.connect(":memory:")
    con.row_factory = sqlite3.Row
    con.execute("CREATE TABLE source (name TEXT PRIMARY KEY, url TEXT, version TEXT, sha256 TEXT)")
    capgam.load(con, tmp_path)

    d = dict(con.execute("SELECT * FROM capgam_dataset").fetchone())
    assert (d["file_name"], d["dsid"], d["target_id"], d["product_id"], d["target_element"]) == (
        "2H_1H-N-G-E-THERMAL", "1H(N,G) E=THERMAL", 1001, 1002, "HYDROGEN")
    assert (d["cross_section"], d["cross_section_text"], json.loads(d["cross_section_unc"])) == (0.3326, "0.3326 7", {"type": "symmetric", "value": 0.0007})
    assert (d["nr"], d["nr_text"], d["nr_comments"]) == (1.0, "1.0", '["a note"]')
    a, b = [dict(r) for r in con.execute("SELECT * FROM capgam_gamma ORDER BY idx")]
    assert (a["gamma_id"], a["energy"], a["energy_text"], a["is_primary"], a["multipolarity"]) == (
        "2H_1H-N-G-E-THERMAL-0", 2223.245, "2223.245 3", 1, '["E2", "M1"]')
    assert (a["original"], a["absolute"], a["absolute_text"], a["ratio"]) == (100, 100.0, "100", 100.0)
    assert (b["energy"], b["is_primary"], b["original"], b["absolute"], b["multipolarity"]) == (10, 0, None, None, None)
    h, t = [dict(r) for r in con.execute("SELECT * FROM nist_isotope ORDER BY a")]
    assert (h["symbol"], h["mass"], h["mass_text"], h["abundance"]) == ("H", 1.00782503223, "1.00782503223(9)", 0.999885)
    assert (t["symbol"], t["a"], t["mass"], t["abundance"], t["abundance_text"]) == ("T", 3, 3.0160492779, None, "")
    assert dict(con.execute("SELECT name, version FROM source")) == {"capgam": "2026-12-01", "nist": None}
