"""Neutron cross sections of ENDF/B-VIII.1 at 293.6 K, from the tables Los Alamos makes for transport codes.

Lib81 (https://nucleardata.lanl.gov/ace/lib81, released 2025-09-11) is the neutron sublibrary of
ENDF/B-VIII.1 processed into ACE tables at eight temperatures; the tables ending .10c are at 293.6 K.
Its erratum Pt-Ta-Lib81 (2026-06-15) replaces the tables of 190-198Pt and 180mTa: their capture gamma
spectra were wrong. ENDF81SaB (https://nucleardata.lanl.gov/ace/endf81sab, released 2025-09-11) is the
thermal scattering sublibrary; of it only hydrogen in water and in polyethylene at 293.6 K are kept,
for the Neutron in Matter app.

The archives are 9.5, 0.5 and 12.4 GB. They are read as they arrive and only the wanted tables are
written, to data/raw/lib81/; a table that the erratum replaces is moved to superseded/.

Loaded, into lib81_table and lib81_reaction: of every table the cross section of every reaction against
the neutron's energy, in the table's own numbers (MeV, barns), thinned: a point is dropped where a straight
line in log-log between its kept neighbours is within 1% of it. Two sums are added where a table gives only
the parts: inelastic scattering (4) and fission (18).
Left out: the damage energy (444, not a cross section), heating numbers, every angular and energy distribution,
photon production, the probability tables of the unresolved resonances and delayed-neutron data.
"""
import hashlib
import json
import re
import sqlite3
import subprocess
import tarfile
from pathlib import Path

URL = "https://nucleardata.lanl.gov/lib/"
# archive, the day Los Alamos gives for it, the sha512 its page gives, the members kept
ARCHIVES = [
    ("Lib81.tgz", "2025-09-11", "2642388e7f5e0366ed3d3e53f846d5762ac02380087d629d36326294e5f316a232c47dfbeae70993b0868bb4710cee731c9db746fd1f0cfc2085604fc3522e6b", r"\d+\.10c"),
    ("Pt-Ta-Lib81.tar.gz", "2026-06-15", "262deecacb867678b8e4ddfac355acdd0259daa7668fea145c9d2afb0197852bf2e1908b5e07172639615b673ba0770d0dd7b3581c519e9a3edcf7c7bb1b613c", r"\d+\.10c"),
    ("ENDF81SaB.tgz", "2025-09-11", "2679a40bdd6f8ea0fa276ae6f9461b33631a80226dd853b24c66500f30846ed205ee591adf84a76b10961e95a93e643d68608b335f53f47786882b60c9f76dfe", r"h-(h2o|poly)\.70t"),
]


class Hashed:
    """What curl hands over, hashed on the way to the tar reader."""

    def __init__(self, stream):
        self.stream, self.sha512, self.sha256, self.size = stream, hashlib.sha512(), hashlib.sha256(), 0

    def read(self, n: int = -1) -> bytes:
        data = self.stream.read(n)
        self.sha512.update(data)
        self.sha256.update(data)
        self.size += len(data)
        return data


def fetch(raw: Path) -> None:
    """Stream the three archives with curl; about ten minutes on a fast line. Nothing is kept of an
    archive whose sha512 is not the one Los Alamos publishes."""
    raw.mkdir(parents=True, exist_ok=True)
    (raw / "superseded").mkdir(exist_ok=True)
    notes, written = {}, set()
    for archive, released, sha512, keep in ARCHIVES:
        new = []
        curl = subprocess.Popen(["curl", "-fsS", URL + archive], stdout=subprocess.PIPE)
        stream = Hashed(curl.stdout)
        with tarfile.open(fileobj=stream, mode="r|gz", bufsize=1 << 20) as tar:
            for member in tar:
                name = member.name.rsplit("/", 1)[-1]            # the archive's own folders are not followed
                if member.isfile() and re.fullmatch(keep, name):
                    (raw / (name + ".part")).write_bytes(tar.extractfile(member).read())
                    new.append(name)
        while stream.read(1 << 20):                              # what follows the last member
            pass
        if curl.wait() or stream.sha512.hexdigest() != sha512:
            for name in new:
                (raw / (name + ".part")).unlink()
            raise SystemExit(f"lib81: {archive} did not arrive whole ({stream.size} bytes); nothing of it was kept")
        for name in new:
            if name in written:
                (raw / name).replace(raw / "superseded" / name)
            (raw / (name + ".part")).replace(raw / name)
        written.update(new)
        notes[archive] = {"url": URL + archive, "released": released, "sha256": stream.sha256.hexdigest(), "bytes": stream.size, "kept": sorted(new)}
        print(f"lib81: {archive}, {stream.size / 1e9:.2f} GB read, {len(new)} tables kept")
    (raw / "sources.json").write_text(json.dumps(notes, indent=1))


# ---- into the database ----

SCHEMA = """
CREATE TABLE lib81_table (               -- one table of Lib81: a target nuclide at 293.6 K
    id INTEGER PRIMARY KEY,              -- in the order of Z, A and state
    file TEXT NOT NULL,                  -- 1073180.10c
    archive TEXT NOT NULL,               -- Lib81.tgz, or Pt-Ta-Lib81.tar.gz for a table the erratum replaced
    zaid TEXT NOT NULL,                  -- what the table calls itself: 73580.10c (an isomer's A is 400 higher)
    nuclide_id INTEGER NOT NULL,         -- 1000 Z + A of the target
    state INTEGER NOT NULL,              -- 0 ground state, 1 first isomer, 2 second
    awr REAL NOT NULL,                   -- the target's mass, in neutron masses
    kt REAL NOT NULL,                    -- the temperature the table was broadened to, MeV (2.53e-08 is 293.6 K)
    processed TEXT NOT NULL,             -- the day in the table's first line, month/day/year
    points INTEGER NOT NULL              -- energies on the table's own grid
);
CREATE INDEX lib81_table_nuclide ON lib81_table (nuclide_id, state);

CREATE TABLE lib81_reaction (            -- one reaction's cross section against the neutron's energy
    table_id INTEGER NOT NULL REFERENCES lib81_table,
    mt INTEGER NOT NULL,                 -- the ENDF reaction number: 1 total, 2 elastic, 102 capture, 18 fission;
                                         -- 101 is the table's absorption column: no neutron out and no fission
    q REAL,                              -- the energy the reaction releases, MeV; NULL for 1, 2, 101 and a sum made here
    summed INTEGER NOT NULL,             -- 1: not in the table, added up here: 4 (inelastic) from 51 to 91,
                                         -- 18 (fission) from 19, 20, 21 and 38
    thermal REAL,                        -- barns at 2.53e-08 MeV, on a straight line between the table's two points
                                         -- around it; NULL for a reaction that starts above
    points INTEGER NOT NULL,             -- how many of the table's points for it are kept
    energy BLOB NOT NULL,                -- MeV, 8-byte floats, little-endian, rising
    sigma BLOB NOT NULL,                 -- barns at those energies, 8-byte floats, little-endian
    PRIMARY KEY (table_id, mt)
) WITHOUT ROWID;
"""

TOLERANCE = 0.01                         # a straight line in log-log between kept points is this close to the table
FLOOR = 1e-12                            # barns: below this a cross section counts as nothing
THERMAL = 2.53e-8                        # MeV


def thin(lx, y, tolerance: float = TOLERANCE):
    """Which points of a curve to keep (Douglas-Peucker on log energy and log cross section)."""
    import numpy as np

    ly = np.log(np.maximum(y, FLOOR))
    limit = np.log1p(tolerance)
    keep = np.zeros(len(lx), bool)
    keep[0] = keep[-1] = True
    stack = [(0, len(lx) - 1)]
    while stack:
        i, j = stack.pop()
        if j - i < 2:
            continue
        line = ly[i] + (lx[i + 1:j] - lx[i]) * ((ly[j] - ly[i]) / (lx[j] - lx[i]))
        off = np.abs(ly[i + 1:j] - line)
        k = int(np.argmax(off))
        if off[k] > limit:
            k += i + 1
            keep[k] = True
            stack += [(i, k), (k, j)]
    return np.nonzero(keep)[0]


def curves(path: Path) -> tuple[dict, list[tuple]]:
    """One table: what its first lines say, and each reaction thinned. Numbers are the table's own: MeV and barns."""
    import numpy as np

    from .ace import Ace

    t = Ace(path)
    energy = t.xss[t.jxs[1]:t.jxs[1] + t.nes]                              # as written; the reader's are in eV
    lx = np.log(energy)
    rows = [(1, None, 0, 0, t.total), (2, None, 0, 0, t.elastic), (101, None, 0, 0, t.absorb)]
    rows += [(mt, float(t.xss[t.jxs[4] + k]), 0, t.sig[k][0], t.sig[k][1]) for k, mt in enumerate(t.mt) if mt != 444]
    for whole, parts in ((4, range(51, 92)), (18, (19, 20, 21, 38))):       # where a table gives only the parts
        ks = [k for k, mt in enumerate(t.mt) if mt in parts]
        if ks and whole not in t.mt:
            first = min(t.sig[k][0] for k in ks)
            rows.append((whole, None, 1, first, sum(t.xs(k) for k in ks)[first:]))
    out = []
    for mt, q, summed, first, y in sorted(rows, key=lambda r: r[0]):
        e = energy[first:first + len(y)]
        keep = thin(lx[first:first + len(y)], y) if len(y) > 2 else np.arange(len(y))
        thermal = float(np.interp(THERMAL, e, y)) if len(e) and e[0] <= THERMAL else None
        out.append((mt, q, summed, thermal, len(keep), e[keep].astype("<f8").tobytes(), y[keep].astype("<f8").tobytes()))
    with open(path) as f:
        kt = float(f.readline()[22:34])
    return {"zaid": t.zaid, "awr": t.awr, "kt": kt, "processed": t.date, "points": t.nes}, out


def load(con: sqlite3.Connection, raw: Path) -> None:
    """About two minutes: every table is read whole."""
    con.executescript(SCHEMA)
    notes = json.loads((raw / "sources.json").read_text())
    for name, archive in (("lib81", "Lib81.tgz"), ("lib81-erratum", "Pt-Ta-Lib81.tar.gz")):
        con.execute("INSERT INTO source VALUES (?,?,?,?)", (name, notes[archive]["url"], notes[archive]["released"], notes[archive]["sha256"]))
    replaced = set(notes["Pt-Ta-Lib81.tar.gz"]["kept"])
    # a file is named 1000 Z + A, with 1,000,000 more for each step up in isomer: 1073180.10c is 180mTa
    targets = sorted((int(p.stem) % 1000000, int(p.stem) // 1000000, p) for p in raw.glob("*.10c"))
    kept = 0
    for i, (nuclide, state, path) in enumerate(targets, 1):
        head, rows = curves(path)
        con.execute(
            "INSERT INTO lib81_table VALUES (?,?,?,?,?,?,?,?,?,?)",
            (i, path.name, "Pt-Ta-Lib81.tar.gz" if path.name in replaced else "Lib81.tgz", head["zaid"],
             nuclide, state, head["awr"], head["kt"], head["processed"], head["points"]),
        )
        con.executemany("INSERT INTO lib81_reaction VALUES (?,?,?,?,?,?,?,?)", [(i, *r) for r in rows])
        kept += sum(r[4] for r in rows)
    print(f"lib81: {len(targets)} tables, {kept:,} points kept")
