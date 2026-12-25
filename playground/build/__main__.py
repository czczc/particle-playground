"""Build data/nuclear.sqlite from the sources under data/raw/.

    python -m playground.build fetch [name]   download the sources, or one: nudat, ensdf, capgam, endf, lib81, arxiv, materials, photoat, hadronxs, neutrinoxs
    python -m playground.build                build the database
    python -m playground.build apps [name]    build the apps' data bundles from the databases
"""
import os
import sqlite3
import sys

from playground.data import DATA, NUCLEAR

from . import apps, arxiv, capgam, endf, ensdf, hadronxs, lib81, materials, neutrinoxs, nudat, photoat

RAW = DATA / "raw"

FETCH = {"nudat": (nudat, RAW / "nudat"), "ensdf": (ensdf, RAW / "ensdf"), "capgam": (capgam, RAW), "endf": (endf, RAW / "endf"), "lib81": (lib81, RAW / "lib81"), "arxiv": (arxiv, RAW / "arxiv"), "materials": (materials, RAW / "materials"), "photoat": (photoat, RAW / "photoat"), "hadronxs": (hadronxs, RAW / "hadronxs"), "neutrinoxs": (neutrinoxs, RAW / "neutrinoxs")}

if sys.argv[1:2] == ["fetch"]:
    for name in sys.argv[2:] or FETCH:
        module, folder = FETCH[name]
        module.fetch(folder)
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
    endf.load(con, RAW / "endf")
    lib81.load(con, RAW / "lib81")
    con.commit()
    con.execute("VACUUM")
    con.close()
    os.replace(tmp, NUCLEAR)             # a running server never sees a half-built file
    print(f"wrote {NUCLEAR} ({NUCLEAR.stat().st_size / 1e6:.1f} MB)")
else:
    sys.exit(__doc__)
