"""ENSDF into the level and gamma tables.

One distribution archive of the Evaluated Nuclear Structure Data File (NNDC, Brookhaven,
https://www.nndc.bnl.gov/ensdfarchivals/), one text file per mass number, 80-column records.

Loaded: the adopted levels and gammas of every nuclide, every decay dataset, and every (n,gamma) dataset,
with their history and cross-reference records, and the reference lists.
Left out: the other reaction datasets, comments, Q-value records, and the records of delayed and prompt
particles.

Every field is kept as the evaluator wrote it (`*_text`, and its uncertainty in `*_unc`: "3" is 3 in the
last digit, or LT, GT, LE, GE, AP, CA, SY, or +5-3). The plain columns are the same numbers as REAL, for
searching and sorting; they are NULL where the text is not a number.

Columns of a record (1-based): 1-5 nuclide, 6 continuation mark, 7 comment mark, 8-9 record type.
A G, B, E or A record belongs to the level record before it; a G before the first level is unplaced.
"""
import hashlib
import json
import math
import re
import sqlite3
import subprocess
import zipfile
from pathlib import Path

ARCHIVE = "ensdf_261207.zip"
URL = "https://www.nndc.bnl.gov/ensdfarchivals/distributions/dist26/" + ARCHIVE

SCHEMA = """
CREATE TABLE ensdf_dataset (
    id INTEGER PRIMARY KEY,              -- in the order of the archive
    nucid TEXT NOT NULL,                 -- the nuclide the levels belong to, as written: 137BA
    nuclide_id INTEGER NOT NULL,         -- 1000 Z + A
    dsid TEXT NOT NULL,                  -- the dataset's name: 137CS B- DECAY
    kind TEXT NOT NULL,                  -- adopted, decay, capture
    dsref TEXT,
    pub TEXT,
    date TEXT,
    parent TEXT,                         -- decay: the parent named in dsid, 137CS (NULL if several are named)
    parent_nuclide_id INTEGER,
    decay_mode TEXT,                     -- decay: B-, EC, A, IT, SF, B-N, ...
    history TEXT                         -- H records, newest first, one per line: TYP=FUL$AUT=...$CIT=...$CUT=...
);
CREATE INDEX ensdf_dataset_nuclide ON ensdf_dataset (nuclide_id, kind);
CREATE INDEX ensdf_dataset_parent ON ensdf_dataset (parent_nuclide_id);

CREATE TABLE ensdf_xref (                -- X records of an adopted dataset: the nuclide's other datasets, lettered.
    dataset_id INTEGER NOT NULL REFERENCES ensdf_dataset,       -- A level's XREF=ABC names those it was seen in.
    symbol TEXT NOT NULL,
    dsid TEXT NOT NULL,
    PRIMARY KEY (dataset_id, symbol)
) WITHOUT ROWID;

CREATE TABLE ensdf_reference (           -- the reference lists: what a key such as 1983BE18 stands for
    keynumber TEXT PRIMARY KEY,
    citation TEXT NOT NULL               -- JOUR NUPAB 123 456, in NNDC's journal codes
) WITHOUT ROWID;

CREATE TABLE ensdf_parent (              -- P records of a decay dataset
    dataset_id INTEGER NOT NULL REFERENCES ensdf_dataset,
    idx INTEGER NOT NULL,
    designator TEXT,                     -- column 9: blank, or 1, 2 ... where a dataset has several parents
    nucid TEXT NOT NULL,
    energy REAL, energy_offset TEXT, energy_text TEXT, energy_unc TEXT,     -- level energy, keV
    spin_parity TEXT,
    half_life TEXT, half_life_unc TEXT, half_life_s REAL,
    q REAL, q_text TEXT, q_unc TEXT,     -- ground state to ground state, keV
    PRIMARY KEY (dataset_id, idx)
) WITHOUT ROWID;

-- RI x NR x BR = photons per 100 decays of the parent; TI x NT x BR = transitions per 100 decays;
-- BR = the share of this mode; beta, capture and alpha intensities x NB x BR = feedings per 100 decays.
CREATE TABLE ensdf_normalization (       -- N records
    dataset_id INTEGER NOT NULL REFERENCES ensdf_dataset,
    idx INTEGER NOT NULL,
    designator TEXT,                     -- column 9, as for the parents
    nr REAL, nr_text TEXT, nr_unc TEXT,
    nt REAL, nt_text TEXT, nt_unc TEXT,
    br REAL, br_text TEXT, br_unc TEXT,
    nb REAL, nb_text TEXT, nb_unc TEXT,
    np REAL, np_text TEXT, np_unc TEXT,
    PRIMARY KEY (dataset_id, idx)
) WITHOUT ROWID;

CREATE TABLE ensdf_level (
    id INTEGER PRIMARY KEY,
    dataset_id INTEGER NOT NULL REFERENCES ensdf_dataset,
    idx INTEGER NOT NULL,                -- order in the dataset
    energy REAL,                         -- keV
    energy_offset TEXT,                  -- X, Y, SN ...: the energy is above an unknown or named offset
    energy_text TEXT, energy_unc TEXT,
    spin_parity TEXT,
    half_life TEXT,                      -- "30.08 Y", "STABLE", or a width, "5.57 EV"
    half_life_unc TEXT,
    half_life_s REAL,                    -- a width as hbar ln2 / width
    isomer TEXT,                         -- columns 78-79 as written: M, M1, M2 ... for an isomer
    questionable TEXT,                   -- column 80: ? doubtful, S expected but not seen
    continuation TEXT                    -- the continuation records as written, joined with $
);
CREATE INDEX ensdf_level_dataset ON ensdf_level (dataset_id, idx);

CREATE TABLE ensdf_gamma (
    id INTEGER PRIMARY KEY,
    dataset_id INTEGER NOT NULL REFERENCES ensdf_dataset,
    level_id INTEGER REFERENCES ensdf_level,     -- the level it leaves; NULL if unplaced
    idx INTEGER NOT NULL,
    energy REAL, energy_text TEXT, energy_unc TEXT,      -- keV
    ri REAL, ri_text TEXT, ri_unc TEXT,                  -- relative photon intensity
    multipolarity TEXT,
    mixing_ratio TEXT, mixing_ratio_unc TEXT,
    cc REAL, cc_text TEXT, cc_unc TEXT,                  -- total conversion coefficient; from CC= of the
                                                         -- continuation where the record's own field is blank
    ti REAL, ti_text TEXT, ti_unc TEXT,                  -- relative total transition intensity
    flag TEXT,                           -- column 77: * or & placed more than once, intensity not divided;
                                         -- @ placed more than once, intensity divided; other letters: a comment
    coincidence TEXT,                    -- column 78: C seen in coincidence, ? probable
    questionable TEXT,                   -- column 80: ? doubtful placement, S expected but not seen
    continuation TEXT
);
CREATE INDEX ensdf_gamma_dataset ON ensdf_gamma (dataset_id, idx);
CREATE INDEX ensdf_gamma_level ON ensdf_gamma (level_id);
CREATE INDEX ensdf_gamma_energy ON ensdf_gamma (energy);

CREATE TABLE ensdf_feeding (             -- B (beta-minus), E (capture and beta-plus) and A (alpha) records
    id INTEGER PRIMARY KEY,
    dataset_id INTEGER NOT NULL REFERENCES ensdf_dataset,
    level_id INTEGER REFERENCES ensdf_level,     -- the level that is fed
    kind TEXT NOT NULL,                  -- B, E, A
    energy REAL, energy_text TEXT, energy_unc TEXT,      -- endpoint or alpha energy, keV
    intensity REAL, intensity_text TEXT, intensity_unc TEXT,     -- B: beta-minus; E: beta-plus; A: alpha
    ec REAL, ec_text TEXT, ec_unc TEXT,                  -- E: capture intensity
    total REAL, total_text TEXT, total_unc TEXT,         -- E: capture and beta-plus together
    logft TEXT, logft_unc TEXT,                          -- B, E
    hindrance TEXT, hindrance_unc TEXT,                  -- A: hindrance factor
    forbiddenness TEXT,                  -- B, E: 1U, 2U ...
    questionable TEXT
);
CREATE INDEX ensdf_feeding_dataset ON ensdf_feeding (dataset_id);
"""

HBAR_LN2 = 6.582119569e-16 * math.log(2)         # eV s
SECONDS = {
    "Y": 31557600.0, "D": 86400.0, "H": 3600.0, "M": 60.0, "S": 1.0,
    "MS": 1e-3, "US": 1e-6, "NS": 1e-9, "PS": 1e-12, "FS": 1e-15, "AS": 1e-18,
}
WIDTH_EV = {"EV": 1.0, "KEV": 1e3, "MEV": 1e6}
CC = re.compile(r"(?<![A-Z])CC=\s*([0-9.E+-]+)(?:\s+([0-9A-Z+-]+))?")
DECAY = re.compile(r"^(\d+)([A-Z]{1,2}|\d\d)(?:[\[{].*?[\]}])?\s+(\S+)\s+DECAY\b")


def fetch(raw: Path) -> None:
    """Download the archive and note its date beside it (with curl, as for NuDat)."""
    raw.mkdir(parents=True, exist_ok=True)
    cmd = ["curl", "-fsS", "-A", "Mozilla/5.0", "-D", "-", "-o", str(raw / ARCHIVE), URL]
    head = subprocess.run(cmd, check=True, capture_output=True, text=True).stdout
    modified = re.search(r"(?im)^last-modified:\s*(.+?)\s*$", head).group(1)
    (raw / (ARCHIVE + ".meta")).write_text(json.dumps({"url": URL, "last_modified": modified}) + "\n")
    print(f"ensdf: {ARCHIVE}, Last-Modified {modified}")


def kind_of(dsid: str) -> str | None:
    if dsid.startswith("ADOPTED LEVELS"):
        return "adopted"
    if "DECAY" in dsid:
        return "decay"
    if "(N,G)" in dsid:
        return "capture"
    return None


def text(s: str) -> str | None:
    return s.strip() or None


def number(s: str) -> float | None:
    """'85.1' and '(85.1)' are 85.1; anything that is not a number is None."""
    try:
        return float(s.strip().strip("()"))
    except ValueError:
        return None


def level_energy(s: str) -> tuple[float | None, str | None]:
    """'76.5' is (76.5, None); 'X' is (0, 'X'); '1234.5+Y' and 'Y+1234.5' are (1234.5, 'Y'); 'SN-0.4' is (-0.4, 'SN')."""
    s = s.strip().strip("()").upper()
    if (v := number(s)) is not None:
        return v, None
    if m := re.fullmatch(r"([A-Z]+)([+-][0-9.]+(?:E[+-]?\d+)?)?", s):
        return float(m.group(2) or 0), m.group(1)
    if m := re.fullmatch(r"([0-9.]+(?:E[+-]?\d+)?)\+([A-Z]+)", s):
        return float(m.group(1)), m.group(2)
    return None, None


def half_life_s(s: str) -> float | None:
    p = s.split()
    if len(p) != 2 or (v := number(p[0])) is None:
        return None
    if p[1] in SECONDS:
        return v * SECONDS[p[1]]
    if p[1] in WIDTH_EV and v > 0:
        return HBAR_LN2 / (v * WIDTH_EV[p[1]])
    return None


def nuclide_id(nucid: str, z_of: dict[str, int]) -> int:
    """'137BA' is 56137. An element past 109 is written as two digits, Z - 100."""
    a, sym = int(nucid[:3]), nucid[3:5].strip()
    return 1000 * (100 + int(sym) if sym.isdigit() else z_of[sym]) + a


def measured(line: str, *spans) -> list:
    """For each (start, mid, end): the number, its text, and the uncertainty text."""
    out = []
    for start, mid, end in spans:
        out += [number(line[start:mid]), text(line[start:mid]), text(line[mid:end])]
    return out


def datasets(path: Path):
    """Every dataset of the archive as a list of 80-column lines, in order."""
    z = zipfile.ZipFile(path)
    for name in sorted(z.namelist()):
        for block in re.split(r"\n[ \t]*\n", z.read(name).decode("latin-1")):
            lines = [line.rstrip("\r").ljust(80) for line in block.split("\n") if line.strip()]
            if lines:
                yield lines


def load(con: sqlite3.Connection, raw: Path) -> None:
    path = raw / ARCHIVE
    meta = json.loads((raw / (ARCHIVE + ".meta")).read_text())
    con.executescript(SCHEMA)
    con.execute(
        "INSERT INTO source VALUES ('ensdf', ?, ?, ?)",
        (meta["url"], meta["last_modified"], hashlib.sha256(path.read_bytes()).hexdigest()),
    )
    z_of = {sym.upper(): z for sym, z in con.execute("SELECT DISTINCT symbol, z FROM nuclide")}
    z_of["NN"] = 0
    ds = lv = gm = fd = 0                 # last ids given out
    levels, gammas, feedings = [], [], []
    for lines in datasets(path):
        head = lines[0]
        dsid = head[9:39].strip()
        kind = kind_of(dsid)
        if dsid.startswith("REFERENCES"):
            con.executemany(
                "INSERT OR IGNORE INTO ensdf_reference VALUES (?,?)",
                [(line[9:17].strip(), line[17:].strip()) for line in lines[1:] if line[6:9] == " R "],
            )
        if not kind:
            continue
        ds += 1
        parent = parent_id = mode = None
        if kind == "decay" and (m := DECAY.match(dsid)):
            parent, mode = m.group(1) + m.group(2), m.group(3)
            parent_id = nuclide_id(parent.rjust(5) if m.group(2).isdigit() else f"{int(m.group(1)):3d}{m.group(2):<2}", z_of)
        con.execute(
            "INSERT INTO ensdf_dataset VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
            (ds, head[0:5].strip(), nuclide_id(head[0:5], z_of), dsid, kind,
             text(head[39:65]), text(head[65:74]), text(head[74:80]), parent, parent_id, mode, None),
        )
        history = []
        level = None                      # id of the level the next G, B, E, A belongs to
        last = None                       # the L or G row a continuation record adds to
        n_level = n_gamma = n_parent = n_norm = 0
        for line in lines[1:]:
            if line[6] != " ":            # a comment
                continue
            typ = line[7:9]
            if line[5] not in " 1":       # a continuation record
                if typ == "H " and history:
                    history[-1] += line[9:].strip()
                elif last is not None and typ == last[0]:
                    more = line[9:].strip()
                    last[1][-1] = more if last[1][-1] is None else f"{last[1][-1]}${more}"
                continue
            last = None
            if typ == "H ":
                history.append(line[9:].strip())
            elif typ[0] == "X" and kind == "adopted":
                con.execute("INSERT OR IGNORE INTO ensdf_xref VALUES (?,?,?)", (ds, typ[1], line[9:39].strip()))
            elif typ == "L ":
                lv += 1
                energy, offset = level_energy(line[9:19])
                row = [lv, ds, n_level, energy, offset, text(line[9:19]), text(line[19:21]), text(line[21:39]),
                       text(line[39:49]), text(line[49:55]), half_life_s(line[39:49]),
                       text(line[77:79]), text(line[79]), None]
                levels.append(row)
                level, last, n_level = lv, ("L ", row), n_level + 1
            elif typ == "G ":
                gm += 1
                row = [gm, ds, level, n_gamma, *measured(line, (9, 19, 21), (21, 29, 31)), text(line[31:41]),
                       text(line[41:49]), text(line[49:55]), *measured(line, (55, 62, 64), (64, 74, 76)),
                       text(line[76]), text(line[77]), text(line[79]), None]
                gammas.append(row)
                last, n_gamma = ("G ", row), n_gamma + 1
            elif typ in ("B ", "E ", "A "):
                fd += 1
                e = typ == "E "
                a = typ == "A "
                feedings.append([
                    fd, ds, level, typ[0], *measured(line, (9, 19, 21), (21, 29, 31)),
                    *(measured(line, (31, 39, 41), (64, 74, 76)) if e else [None] * 6),
                    *([None, None] if a else [text(line[41:49]), text(line[49:55])]),
                    *([text(line[31:39]), text(line[39:41])] if a else [None, None]),
                    None if a else text(line[77:79]), text(line[79]),
                ])
            elif typ[0] == "P" and (typ[1] == " " or typ[1].isdigit()):
                energy, offset = level_energy(line[9:19])
                con.execute(
                    "INSERT INTO ensdf_parent VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
                    (ds, n_parent, text(typ[1]), line[0:5].strip(), energy, offset, text(line[9:19]), text(line[19:21]),
                     text(line[21:39]), text(line[39:49]), text(line[49:55]), half_life_s(line[39:49]),
                     *measured(line, (64, 74, 76))),
                )
                n_parent += 1
            elif typ[0] == "N" and (typ[1] == " " or typ[1].isdigit()):
                con.execute(
                    "INSERT INTO ensdf_normalization VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
                    (ds, n_norm, text(typ[1]), *measured(line, (9, 19, 21), (21, 29, 31), (31, 39, 41), (41, 49, 55), (55, 62, 64))),
                )
                n_norm += 1
        if history:
            con.execute("UPDATE ensdf_dataset SET history = ? WHERE id = ?", ("\n".join(history), ds))
    for row in gammas:                    # row[13:16] is cc, cc_text, cc_unc
        if row[14] is None and row[-1] and (m := CC.search(row[-1])):
            row[13:16] = number(m.group(1)), m.group(1), m.group(2)
    for table, rows in (("ensdf_level", levels), ("ensdf_gamma", gammas), ("ensdf_feeding", feedings)):
        con.executemany(f"INSERT INTO {table} VALUES ({','.join('?' * len(rows[0]))})", rows)
    refs = con.execute("SELECT count(*) FROM ensdf_reference").fetchone()[0]
    print(f"ensdf: {ds} datasets, {lv} levels, {gm} gammas, {fd} feedings, {refs} references")
