"""CapGam, and the NIST isotope table its app needs, into nuclear.sqlite.

CapGam (NNDC, Brookhaven, https://www.nndc.bnl.gov/capgam/): the gamma rays of thermal-neutron capture, one
dataset per target (a few targets have two), from its REST API under /capgam/api/. Built by NNDC from ENSDF.
NIST: Atomic Weights and Isotopic Compositions with Relative Atomic Masses, all isotopes, linearized ASCII.
Nothing is changed on the way; each value keeps the text the evaluator wrote.
"""
import hashlib
import json
import re
import sqlite3
import subprocess
import time
import urllib.parse
from pathlib import Path

API = "https://www.nndc.bnl.gov/capgam/api/"
NIST = "https://physics.nist.gov/cgi-bin/Compositions/stand_alone.pl?ele=&all=all&ascii=ascii2&isotype=all"

SCHEMA = """
CREATE TABLE capgam_dataset (
    id INTEGER PRIMARY KEY,
    file_name TEXT NOT NULL UNIQUE,      -- CapGam's name for the dataset: 41AR_40AR-N-G-E-THERMAL
    dsid TEXT NOT NULL,                  -- the ENSDF dataset it is made from: 40AR(N,G) E=THERMAL
    target_id INTEGER NOT NULL,          -- 1000 Z + A
    target_element TEXT NOT NULL,
    product_id INTEGER NOT NULL,
    modified TEXT,
    ensdf_link TEXT,
    cross_section REAL,                  -- thermal capture cross section, barns
    cross_section_text TEXT, cross_section_unc TEXT,
    nr REAL,                             -- ENSDF's normalization; intensities are per 100 captures only where it exists
    nr_text TEXT, nr_unc TEXT, nr_comments TEXT
);
CREATE INDEX capgam_dataset_target ON capgam_dataset (target_id);

CREATE TABLE capgam_gamma (
    dataset_id INTEGER NOT NULL REFERENCES capgam_dataset,
    idx INTEGER NOT NULL,                -- order in CapGam's list
    gamma_id TEXT NOT NULL,              -- CapGam's own id for the line
    energy REAL NOT NULL, energy_text TEXT, energy_unc TEXT, energy_comments TEXT,       -- keV
    is_primary INTEGER NOT NULL,         -- leaves the capture state
    multipolarity TEXT,                  -- JSON list of the multipolarities CapGam names: ["E2", "M1"]
    original REAL, original_text TEXT, original_unc TEXT, original_comments TEXT,         -- as in ENSDF (relative)
    absolute REAL, absolute_text TEXT, absolute_unc TEXT, absolute_comments TEXT,         -- per 100 captures
    ratio REAL, ratio_text TEXT, ratio_unc TEXT,                                          -- to the strongest line (100)
    PRIMARY KEY (dataset_id, idx)
) WITHOUT ROWID;
CREATE INDEX capgam_gamma_energy ON capgam_gamma (energy);

CREATE TABLE nist_isotope (
    z INTEGER NOT NULL,
    a INTEGER NOT NULL,
    symbol TEXT NOT NULL,                -- NIST writes hydrogen's isotopes H, D, T
    mass REAL, mass_text TEXT,           -- relative atomic mass, u
    abundance REAL, abundance_text TEXT, -- isotopic composition, as a fraction
    standard_weight TEXT,
    PRIMARY KEY (z, a)
) WITHOUT ROWID;
"""
DATASET_KEYS = {"target", "product", "dsid", "fileName", "modificationDate", "ensdfLink", "crossSection", "normalizationFactor", "strongestGamma", "gammaRecords"}
GAMMA_KEYS = {"gammaID", "energy", "isPrimaryGamma", "originalIntensity", "absoluteIntensity", "intensityRatio", "multipolarity"}


def curl(url: str) -> bytes:
    """With curl, as for NuDat: this Python cannot verify NNDC's certificate chain."""
    return subprocess.run(["curl", "-fsS", "-A", "Mozilla/5.0", url], check=True, capture_output=True).stdout


def fetch(raw: Path) -> None:
    """One request per dataset, with a pause: about two minutes."""
    (raw / "capgam" / "ds").mkdir(parents=True, exist_ok=True)
    (raw / "nist").mkdir(parents=True, exist_ok=True)
    (raw / "nist" / "nist-compositions.html").write_bytes(curl(NIST))
    listing = curl(API + "datasets")
    (raw / "capgam" / "datasets.json").write_bytes(listing)
    for d in json.loads(listing):
        data = curl(API + "json?" + urllib.parse.urlencode({"file-name": d["fileName"]}))
        json.loads(data)
        (raw / "capgam" / "ds" / (d["fileName"] + ".json")).write_bytes(data)
        time.sleep(0.25)
    print(f"capgam: {len(json.loads(listing))} datasets; nist: the isotope table")


def measured(o: dict | None) -> list:
    """value, the evaluator's text, the uncertainty record and the comments (both JSON)"""
    o = o or {}
    unc = o.get("uncertainty")
    text = lambda x: None if x is None else json.dumps(x, sort_keys=True)
    return [o.get("value"), o.get("evaluatorInput"), text(unc), text(o.get("comments"))]


def nist_table(path: Path) -> dict:
    """(Z, A) -> symbol, relative atomic mass, isotopic composition, from NIST's linearized ASCII page."""
    t = re.sub(r"<[^>]+>", "", path.read_text(encoding="utf-8", errors="replace")).replace("&nbsp;", " ")
    num = lambda s: float(re.sub(r"\(.*?\)|#", "", s)) if s.strip() else None
    out = {}
    for block in re.split(r"\n\s*\n", t):
        f = dict(re.findall(r"^([A-Za-z ]+?) = ?(.*)$", block, flags=re.M))
        if "Mass Number" in f:
            out[int(f["Atomic Number"]), int(f["Mass Number"])] = dict(
                sym=f["Atomic Symbol"].strip(), mass=num(f["Relative Atomic Mass"]), mass_txt=f["Relative Atomic Mass"].strip(),
                ab=num(f.get("Isotopic Composition", "")), ab_txt=f.get("Isotopic Composition", "").strip(),
                saw=f.get("Standard Atomic Weight", "").strip())
    return out


def load(con: sqlite3.Connection, raw: Path) -> None:
    con.executescript(SCHEMA)
    files = sorted((raw / "capgam" / "ds").glob("*.json"))
    digest = hashlib.sha256()
    lines = 0
    for i, f in enumerate(files, 1):
        blob = f.read_bytes()
        digest.update(blob)
        d = json.loads(blob)
        assert set(d) <= DATASET_KEYS, (f.name, sorted(d))
        t, p = d["target"], d["product"]
        xs, nr = measured(d.get("crossSection")), measured(d.get("normalizationFactor"))
        con.execute(
            "INSERT INTO capgam_dataset VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
            (i, d["fileName"], d["dsid"], 1000 * t["z"] + t["a"], t["element"], 1000 * p["z"] + p["a"],
             d.get("modificationDate"), d.get("ensdfLink"), *xs[:3], *nr),
        )
        for j, g in enumerate(d["gammaRecords"]):
            assert set(g) <= GAMMA_KEYS, (f.name, j, sorted(g))
            con.execute(
                "INSERT INTO capgam_gamma VALUES (" + ",".join("?" * 20) + ")",
                (i, j, g["gammaID"], *measured(g["energy"]), int(bool(g.get("isPrimaryGamma"))), json.dumps(sorted(g["multipolarity"])) if g.get("multipolarity") else None,
                 *measured(g.get("originalIntensity")), *measured(g.get("absoluteIntensity")), *measured(g.get("intensityRatio"))[:3]),
            )
        lines += len(d["gammaRecords"])
    con.execute("INSERT INTO source VALUES ('capgam', ?, ?, ?)", (API, max(json.loads(f.read_bytes()).get("modificationDate") or "" for f in files), digest.hexdigest()))
    page = raw / "nist" / "nist-compositions.html"
    table = nist_table(page)
    con.executemany(
        "INSERT INTO nist_isotope VALUES (?,?,?,?,?,?,?,?)",
        [(z, a, v["sym"], v["mass"], v["mass_txt"], v["ab"], v["ab_txt"], v["saw"]) for (z, a), v in sorted(table.items())],
    )
    con.execute("INSERT INTO source VALUES ('nist', ?, NULL, ?)", (NIST, hashlib.sha256(page.read_bytes()).hexdigest()))
    print(f"capgam: {len(files)} datasets, {lines} gamma rays; nist: {len(table)} isotopes")
