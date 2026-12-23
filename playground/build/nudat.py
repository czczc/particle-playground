"""NuDat 3's chart file into the nuclide tables.

The chart at https://www.nndc.bnl.gov/nudat3/ is drawn from one file, data/output.json, with one record
per nuclide. Every number here is NuDat's, unchanged; a field this module does not know stops the build.
"""
import hashlib
import json
import re
import sqlite3
import subprocess
from pathlib import Path

URL = "https://www.nndc.bnl.gov/nudat3/data/output.json"

SCHEMA = """
CREATE TABLE nuclide (
    id INTEGER PRIMARY KEY,              -- 1000 Z + A
    name TEXT NOT NULL UNIQUE,           -- as NuDat writes it: 137Cs
    symbol TEXT NOT NULL,
    z INTEGER NOT NULL,
    n INTEGER NOT NULL,
    a INTEGER NOT NULL,
    discovery_status TEXT,
    discovery_year INTEGER,
    discovery_method TEXT,
    discovery_country TEXT,
    discovery_lab TEXT,
    web_links TEXT NOT NULL              -- JSON list: which pages NuDat has for the nuclide
);

-- Every quantity NuDat gives per nuclide as a value with an uncertainty: binding and separation
-- energies, Q values, first excited states, fission yields, deformation, thermal cross sections.
-- `quantity` is NuDat's own key, with a dot inside a group: qValues.betaMinus
CREATE TABLE nuclide_value (
    nuclide_id INTEGER NOT NULL REFERENCES nuclide,
    quantity TEXT NOT NULL,
    value REAL NOT NULL,
    uncertainty REAL,
    qualifier TEXT,                      -- given in place of an uncertainty: AP about, LT less than,
                                         -- GE at least, SY from systematics, CA calculated
    unit TEXT,                           -- NULL where the file gives none
    systematics INTEGER NOT NULL,        -- 1: from systematics, not measured
    nds TEXT,                            -- value and uncertainty in Nuclear Data Sheets style: 1175.63 17
    PRIMARY KEY (nuclide_id, quantity)
) WITHOUT ROWID;

-- The ground state and the isomers the chart lists, in NuDat's order.
CREATE TABLE level (
    id INTEGER PRIMARY KEY,              -- 10 nuclide_id + idx
    nuclide_id INTEGER NOT NULL REFERENCES nuclide,
    idx INTEGER NOT NULL,
    energy REAL NOT NULL,                -- keV
    energy_offset TEXT,                  -- X: the energy is above an unknown offset
    mass_excess REAL,                    -- keV
    mass_excess_unc REAL,
    mass_excess_systematics INTEGER,
    mass_excess_nds TEXT,
    spin_parity TEXT,
    stable INTEGER NOT NULL,
    half_life REAL,                      -- in half_life_unit; a width where the unit is an energy
    half_life_unit TEXT,
    half_life_unc TEXT,                  -- NuDat's uncertainty record, JSON
    half_life_s REAL,
    half_life_s_unc REAL,
    abundance REAL,                      -- percent
    abundance_unc TEXT,                  -- JSON
    abundance_text TEXT,                 -- as the evaluator wrote it
    UNIQUE (nuclide_id, idx)
);

CREATE TABLE decay_mode (
    level_id INTEGER NOT NULL REFERENCES level,
    idx INTEGER NOT NULL,
    mode TEXT NOT NULL,                  -- B-, EC+B+, a, IT, B-n, ...
    observed INTEGER NOT NULL,           -- 0: predicted only
    value REAL,                          -- percent
    uncertainty TEXT,                    -- JSON
    PRIMARY KEY (level_id, idx)
) WITHOUT ROWID;
"""

VALUE_KEYS = {"value", "uncertainty", "unit", "formats", "isSystematics"}
QUALIFIERS = {"AP", "LT", "GE", "SY", "CA"}
LEVEL_KEYS = {"energy", "massExcess", "spinParity", "halflife", "decayModes", "abundance"}


def fetch(raw: Path) -> None:
    """Download the chart file and note its date beside it.

    With curl: the Python that uv installs cannot verify the certificate chain NNDC's server sends.
    """
    raw.mkdir(parents=True, exist_ok=True)
    cmd = ["curl", "-fsS", "-A", "Mozilla/5.0", "-D", "-", "-o", str(raw / "output.json"), URL]
    head = subprocess.run(cmd, check=True, capture_output=True, text=True).stdout
    modified = re.search(r"(?im)^last-modified:\s*(.+?)\s*$", head).group(1)
    (raw / "output.json.meta").write_text(json.dumps({"url": URL, "last_modified": modified}) + "\n")
    print(f"nudat: output.json, Last-Modified {modified}")


def num(x):
    return None if x is None else float(x)


def js(x):
    return None if x is None else json.dumps(x, sort_keys=True)


def value_row(nid, quantity, v):
    if isinstance(v, str):               # the thermal cross sections are bare numbers
        return (nid, quantity, float(v), None, None, None, 0, None)
    assert set(v) <= VALUE_KEYS, (quantity, sorted(v))
    unc = v.get("uncertainty")
    qualifier = unc if unc in QUALIFIERS else None
    return (
        nid, quantity, float(v["value"]), None if qualifier else num(unc), qualifier, v.get("unit"),
        1 if v.get("isSystematics") else 0, (v.get("formats") or {}).get("NDS"),
    )


def load(con: sqlite3.Connection, raw: Path) -> None:
    path = raw / "output.json"
    blob = path.read_bytes()
    meta = json.loads((raw / "output.json.meta").read_text())
    con.executescript(SCHEMA)
    con.execute(
        "INSERT INTO source VALUES ('nudat', ?, ?, ?)",
        (meta["url"], meta["last_modified"], hashlib.sha256(blob).hexdigest()),
    )
    for x in sorted(json.loads(blob)["nuclides"], key=lambda x: (x["z"], x["a"])):
        nid = 1000 * x["z"] + x["a"]
        assert x["a"] == x["z"] + x["n"], x["name"]
        d = x.get("discovery") or {}
        assert set(d) <= {"status", "year", "method", "country", "lab"}, (x["name"], sorted(d))
        con.execute(
            "INSERT INTO nuclide VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
            (
                nid, x["name"], "n" if x["z"] == 0 else re.sub(r"^\d+", "", x["name"]),
                x["z"], x["n"], x["a"], d.get("status"), int(d["year"]) if d.get("year") else None,
                d.get("method"), d.get("country"), d.get("lab"), js(x.get("webLinks") or []),
            ),
        )
        for key, v in x.items():
            if key in ("name", "z", "n", "a", "discovery", "webLinks", "levels"):
                continue
            if isinstance(v, str) or "value" in v:
                rows = [value_row(nid, key, v)]
            else:
                rows = [value_row(nid, f"{key}.{k}", w) for k, w in v.items()]
            con.executemany("INSERT INTO nuclide_value VALUES (?,?,?,?,?,?,?,?)", rows)
        for i, lv in enumerate(x.get("levels") or []):
            assert set(lv) <= LEVEL_KEYS, (x["name"], sorted(lv))
            me, h, ab = lv.get("massExcess") or {}, lv.get("halflife") or {}, lv.get("abundance") or {}
            stable = h.get("value") == "STABLE"
            secs = h.get("inSeconds") or {}
            con.execute(
                "INSERT INTO level VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
                (
                    10 * nid + i, nid, i, lv["energy"]["value"], lv["energy"].get("offset"),
                    num(me.get("value")), num(me.get("uncertainty")),
                    (1 if me.get("isSystematics") else 0) if me else None,
                    (me.get("formats") or {}).get("NDS"), lv.get("spinParity"), int(stable),
                    None if stable else num(h.get("value")), h.get("unit"), js(h.get("uncertainty")),
                    num(secs.get("value")), num(secs.get("uncertainty")),   # some are integers too long for SQLite
                    ab.get("value"), js(ab.get("uncertainty")), ab.get("evaluatorInput"),
                ),
            )
            modes = lv.get("decayModes") or {}
            assert set(modes) <= {"observed", "predicted"}, x["name"]
            con.executemany(
                "INSERT INTO decay_mode VALUES (?,?,?,?,?,?)",
                [
                    (10 * nid + i, j, m["mode"], int(kind == "observed"), m.get("value"), js(m.get("uncertainty")))
                    for j, (kind, m) in enumerate(
                        (kind, m) for kind in ("observed", "predicted") for m in modes.get(kind, [])
                    )
                ],
            )
    counts = [con.execute(f"SELECT count(*) FROM {t}").fetchone()[0] for t in ("nuclide", "level", "decay_mode", "nuclide_value")]
    print("nudat: %d nuclides, %d levels, %d decay modes, %d values" % tuple(counts))
