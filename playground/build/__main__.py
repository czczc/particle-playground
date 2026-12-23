"""Build data/nuclear.sqlite from the sources under data/raw/.

    python -m playground.build fetch          download the sources
    python -m playground.build                build the database
    python -m playground.build apps [name]    build the apps' data bundles from the databases
"""
import os
import sqlite3
import sys

from playground.data import DATA, NUCLEAR

from . import apps, capgam, ensdf, nudat

RAW = DATA / "raw"

if sys.argv[1:] == ["fetch"]:
    nudat.fetch(RAW / "nudat")
    ensdf.fetch(RAW / "ensdf")
    capgam.fetch(RAW)
elif sys.argv[1:2] == ["apps"]:
    apps.build(sys.argv[2:])
elif not sys.argv[1:]:
    tmp = NUCLEAR.with_suffix(".tmp")
    tmp.unlink(missing_ok=True)
    con = sqlite3.connect(tmp)
    con.execute("CREATE TABLE source (name TEXT PRIMARY KEY, url TEXT, version TEXT, sha256 TEXT)")
    nudat.load(con, RAW / "nudat")
    ensdf.load(con, RAW / "ensdf")
    capgam.load(con, RAW)
    con.commit()
    con.execute("VACUUM")
    con.close()
    os.replace(tmp, NUCLEAR)             # a running server never sees a half-built file
    print(f"wrote {NUCLEAR} ({NUCLEAR.stat().st_size / 1e6:.1f} MB)")
else:
    sys.exit(__doc__)
