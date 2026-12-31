"""Where the databases live, and how the app opens them."""
import os
import sqlite3
from pathlib import Path

DATA = Path(os.environ.get("PLAYGROUND_DATA", Path(__file__).resolve().parent.parent / "data"))
NUCLEAR = DATA / "nuclear.sqlite"
PDG = DATA / "pdgall-2026.0.sqlite"
EDITION = "2026"                       # of the Review whose values are shown
APPDATA = DATA / "apps.sqlite"         # what the apps' build scripts work out from the other two
MEDIA = DATA / "media"                 # the videos about the site: tour-wide.mp4 and tour-tall.mp4


def connect(path: Path) -> sqlite3.Connection:
    """Open a database read-only."""
    # one connection per request, used by whichever worker thread runs it
    con = sqlite3.connect(f"file:{path}?mode=ro", uri=True, check_same_thread=False)
    con.row_factory = sqlite3.Row
    return con
