"""Build each app's data bundle from the databases, with the app's own script.

The bundles are written inside apps/<name>/ and are not in git. What an app asks the API for as it goes
is written as tables in data/apps.sqlite. Order matters where one app reads another's data.
"""
import subprocess
import sys
import tempfile
from pathlib import Path

from playground.data import APPDATA, DATA, NUCLEAR, PDG

APPS = DATA.parent / "apps"
PYTHON = [sys.executable, "-I"]
RAW = Path(tempfile.gettempdir()) / "reactor-antineutrinos-raw.json"     # between the reactor app's two stages

BUILDS = {
    "particle-flora": [*PYTHON, "tools/bake.py", DATA / "raw" / "particles" / "pdg_table.json", PDG, APPDATA],
    "particle-pins": [*PYTHON, "tools/bake.py", PDG, APPDATA],           # after particle-flora, which it links to
    "pdg-history": [[*PYTHON, "tools/bake.py", PDG, APPDATA], ["node", "tools/stats.mjs"], [*PYTHON, "tools/tables.py", APPDATA]],
    "pdg-playbill": [["node", "tools/bake.mjs"], [*PYTHON, "tools/tables.py", APPDATA]],     # from what pdg-history's build left in data/work/
    "decay-chains": [*PYTHON, "tools/bake.py", NUCLEAR, APPDATA],
    "capture-skyline": [*PYTHON, "tools/bake_levels.py", NUCLEAR, APPDATA],
    "chart-of-nuclides": [*PYTHON, "tools/bake.py", NUCLEAR, APPDATA],  # after decay-chains and capture-skyline, whose data it reads
    "reactor-antineutrinos": [[*PYTHON, "tools/bake.py", NUCLEAR, RAW], ["node", "tools/fit.mjs", RAW], [*PYTHON, "tools/tables.py", APPDATA]],
}


def build(names: list[str]) -> None:
    for name in names or BUILDS:
        print(f"--- {name}")
        steps = BUILDS[name] if isinstance(BUILDS[name][0], list) else [BUILDS[name]]
        for step in steps:
            subprocess.run([str(x) for x in step], cwd=APPS / name, check=True)
