"""Build what each app asks the API for, with the app's own script: tables in data/apps.sqlite.

Order matters where one app reads another's tables.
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
    # the unlisted part of a capture on gadolinium; after capture-skyline, whose schemes it reads
    "neutron-captures": [*PYTHON, "tools/continuum.py", NUCLEAR, APPDATA],
    # the two cross-section apps read Los Alamos's tables themselves (`fetch lib81`), and the chart's tables for names
    "neutron-in-matter": [*PYTHON, "tools/bake.py", DATA / "raw" / "lib81", NUCLEAR, APPDATA],
    "s-process": [*PYTHON, "tools/bake.py", DATA / "raw" / "lib81", APPDATA, DATA / "raw" / "arxiv" / "lodders.txt", DATA / "raw" / "arxiv" / "pritychenko.txt"],
    # the PDG's material files (`fetch materials`)
    # the photo-atomic sublibrary of ENDF/B-VIII.1 (`fetch photoat`) and CapGam's lines; its neutrons are neutron-in-matter's, built before it, and their γ rays Los Alamos's tables'
    "shielding": [*PYTHON, "tools/bake.py", DATA / "raw" / "photoat" / "photoat-version.VIII.1.tar.gz", NUCLEAR, APPDATA, DATA / "raw" / "lib81"],
    # after decay-chains, whose half-lives and lines it reads; the cross sections are Los Alamos's tables'
    "activity": [[*PYTHON, "tools/bake.py", DATA / "raw" / "lib81", NUCLEAR, APPDATA], [*PYTHON, "tools/muons.py", NUCLEAR, APPDATA]],
    "stopping-power": [*PYTHON, "tools/bake.py", DATA / "raw" / "materials" / "pdg", DATA / "raw" / "materials" / "openmc" / "BREMX.DAT", PDG, NUCLEAR, APPDATA],
    # measured cross sections (`fetch hadronxs`); after stopping-power, whose densities it reads
    "hadron-cross-sections": [*PYTHON, "tools/bake.py", DATA / "raw" / "hadronxs", APPDATA],
    # measured cross sections and one published calculation (`fetch neutrinoxs`), constants from the PDG's database;
    # after stopping-power, whose densities it reads
    "neutrino-cross-sections": [*PYTHON, "tools/bake.py", DATA / "raw" / "neutrinoxs", PDG, NUCLEAR, APPDATA],
}


def build(names: list[str]) -> None:
    for name in names or BUILDS:
        print(f"--- {name}")
        steps = BUILDS[name] if isinstance(BUILDS[name][0], list) else [BUILDS[name]]
        for step in steps:
            subprocess.run([str(x) for x in step], cwd=APPS / name, check=True)
