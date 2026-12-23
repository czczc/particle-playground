"""Build data/nuclear.sqlite from the sources under data/raw/.

    python -m playground.build fetch     download the sources
    python -m playground.build           build the database
"""
import os
import sqlite3
import sys

from playground.data import DATA, NUCLEAR

from . import ensdf, nudat

RAW = DATA / "raw"

if sys.argv[1:] == ["fetch"]:
    nudat.fetch(RAW / "nudat")
    ensdf.fetch(RAW / "ensdf")
elif not sys.argv[1:]:
    tmp = NUCLEAR.with_suffix(".tmp")
    tmp.unlink(missing_ok=True)
    con = sqlite3.connect(tmp)
    con.execute("CREATE TABLE source (name TEXT PRIMARY KEY, url TEXT, version TEXT, sha256 TEXT)")
    nudat.load(con, RAW / "nudat")
    ensdf.load(con, RAW / "ensdf")
    con.commit()
    con.execute("VACUUM")
    con.close()
    os.replace(tmp, NUCLEAR)             # a running server never sees a half-built file
    print(f"wrote {NUCLEAR} ({NUCLEAR.stat().st_size / 1e6:.1f} MB)")
else:
    sys.exit(__doc__)
