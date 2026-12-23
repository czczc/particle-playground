"""Build each app's data bundle from the databases, with the app's own script.

The bundles are written inside apps/<name>/ and are not in git. Order matters where one app reads
another's bundle for its cross-links.
"""
import subprocess
import sys

from playground.data import DATA, NUCLEAR, PDG

APPS = DATA.parent / "apps"
PYTHON = [sys.executable, "-I"]

BUILDS = {
    "particle-flora": [*PYTHON, "tools/bake.py", DATA / "raw" / "particles" / "pdg_table.json", PDG],
    "particle-pins": [*PYTHON, "tools/bake.py", PDG],           # after particle-flora, which it links to
    "pdg-history": [[*PYTHON, "tools/bake.py", PDG], ["node", "tools/stats.mjs"]],
    "pdg-playbill": ["node", "tools/bake.mjs"],                 # from pdg-history's bundle
    "decay-chains": [*PYTHON, "tools/bake.py", NUCLEAR],
    "capture-skyline": [[*PYTHON, "tools/bake.py", NUCLEAR], [*PYTHON, "tools/bake_levels.py", NUCLEAR]],
    "chart-of-nuclides": [*PYTHON, "tools/bake.py", NUCLEAR],  # after decay-chains and capture-skyline, whose bundles it reads
}


def build(names: list[str]) -> None:
    for name in names or BUILDS:
        print(f"--- {name}")
        steps = BUILDS[name] if isinstance(BUILDS[name][0], list) else [BUILDS[name]]
        for step in steps:
            subprocess.run([str(x) for x in step], cwd=APPS / name, check=True)
