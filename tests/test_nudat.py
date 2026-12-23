"""The NuDat loader on a small hand-written file, so it runs without the real data."""
import json
import sqlite3

from playground.build import nudat

RECORDS = [
    {
        "name": "3He", "z": 2, "n": 1, "a": 3,
        "thermalNeutronCapture": "3.101046E-5",
        "qValues": {"alpha": {"value": "-1.5", "unit": "keV", "uncertainty": "0.2", "isSystematics": "true",
                              "formats": {"NDS": "-1.5 2", "STD": "-1.5 0.2"}}},
        "excitedStateEnergies": {"firstExcitedStateEnergy": {"value": "100", "unit": "keV", "uncertainty": "AP",
                                                             "formats": {"NDS": "100", "STD": "1.00E+2"}}},
        "webLinks": ["canGetLH"],
        "discovery": {"status": "DISCOVERED", "year": "1934", "method": "LP", "country": "UK", "lab": "Cambridge"},
        "levels": [{"energy": {"value": 0.0, "unit": "keV"}, "spinParity": "1/2+", "halflife": {"value": "STABLE"},
                    "abundance": {"value": 0.0002, "uncertainty": {"type": "symmetric", "value": 0.0001},
                                  "evaluatorInput": "0.0002 1"},
                    "decayModes": {"observed": [], "predicted": []}}],
    },
    {
        "name": "128Te", "z": 52, "n": 76, "a": 128,
        "levels": [
            {"energy": {"value": 0.0, "unit": "keV"},
             "massExcess": {"value": "-88993.7", "unit": "keV", "uncertainty": "0.9"},
             "halflife": {"value": 2340000000000000000000000, "unit": "y",
                          "uncertainty": {"type": "limit", "limitType": "lower", "isInclusive": False},
                          "inSeconds": {"value": 73844179200000000000000000000000, "uncertainty": 0}},
             "decayModes": {"observed": [{"mode": "2B-", "value": 100, "uncertainty": {"type": "unreported"}}],
                            "predicted": [{"mode": "a"}]}},
            {"energy": {"value": 12.5, "unit": "keV", "offset": "X"}},
        ],
    },
]


def build(tmp_path):
    (tmp_path / "output.json").write_text(json.dumps({"nuclides": RECORDS}))
    (tmp_path / "output.json.meta").write_text(json.dumps({"url": "u", "last_modified": "d"}))
    con = sqlite3.connect(":memory:")
    con.row_factory = sqlite3.Row
    con.execute("CREATE TABLE source (name TEXT PRIMARY KEY, url TEXT, version TEXT, sha256 TEXT)")
    nudat.load(con, tmp_path)
    return con


def test_nuclide_and_values(tmp_path):
    con = build(tmp_path)
    he = dict(con.execute("SELECT * FROM nuclide WHERE name = '3He'").fetchone())
    assert (he["id"], he["symbol"], he["discovery_year"], he["web_links"]) == (2003, "He", 1934, '["canGetLH"]')
    values = {r["quantity"]: dict(r) for r in con.execute("SELECT * FROM nuclide_value WHERE nuclide_id = 2003")}
    assert values["thermalNeutronCapture"]["value"] == 3.101046e-5
    q = values["qValues.alpha"]
    assert (q["value"], q["uncertainty"], q["qualifier"], q["unit"], q["systematics"], q["nds"]) == (
        -1.5, 0.2, None, "keV", 1, "-1.5 2")
    e = values["excitedStateEnergies.firstExcitedStateEnergy"]
    assert (e["value"], e["uncertainty"], e["qualifier"]) == (100.0, None, "AP")


def test_levels_and_decay_modes(tmp_path):
    con = build(tmp_path)
    he = dict(con.execute("SELECT * FROM level WHERE id = 20030").fetchone())
    assert (he["stable"], he["half_life"], he["abundance"], he["abundance_text"]) == (1, None, 0.0002, "0.0002 1")
    te, isomer = [dict(r) for r in con.execute("SELECT * FROM level WHERE nuclide_id = 52128 ORDER BY idx")]
    assert (te["stable"], te["half_life"], te["half_life_unit"], te["half_life_s"]) == (0, 2.34e24, "y", 7.38441792e31)
    assert json.loads(te["half_life_unc"]) == {"type": "limit", "limitType": "lower", "isInclusive": False}
    assert (te["mass_excess"], te["mass_excess_unc"], te["mass_excess_systematics"]) == (-88993.7, 0.9, 0)
    assert (isomer["energy"], isomer["energy_offset"], isomer["mass_excess"]) == (12.5, "X", None)
    modes = [tuple(r) for r in con.execute("SELECT mode, observed, value FROM decay_mode WHERE level_id = 521280 ORDER BY idx")]
    assert modes == [("2B-", 1, 100.0), ("a", 0, None)]
