"""Measured cross sections of hadrons on protons, neutrons, deuterons and nuclei: what the hadron cross-section
app is built from.

    pdg/        the PDG's data files of total and elastic cross sections (https://pdg.lbl.gov/2026/hadronic-xsections/),
                one plain-text file a reaction: every published point with its momentum, errors and reference. The
                files are the compilation of the COMPAS group (IHEP, Protvino) as it stood for the 2022 Review, and
                the 2026 Review still serves them under that name. The Review is CC BY 4.0.
    hepdata/    records of HEPData (https://www.hepdata.net, CC0) with cross sections of hadrons on nuclei: for each
                record its description (ins<id>.json) and its tables as HEPData serves them as JSON. Which records,
                and which of their tables, is the list below: a choice made by hand from what a search of HEPData
                found, not everything there is. HEPData slows a client that asks too fast: one request in 2.5 s.
    arxiv/      the sources of two papers whose measurements on argon are not in HEPData, as arXiv keeps them
                (one .tar.gz a version, never unpacked: the build reads the table out of the TeX inside):
                LArIAT's pi- on argon (Phys. Rev. D 106, 052009) and ProtoDUNE-SP's K+ on argon
                (Phys. Rev. D 110, 092011).
    radii/      the table of measured rms charge radii of nuclei that the IAEA's Nuclear Data Services serve
                (https://www-nds.iaea.org/radii/, charge_radii.csv: I. Angeli and K. P. Marinova, At. Data Nucl.
                Data Tables 99, 69 (2013)), one row an isotope. The app takes from it the size of each nucleus
                it calculates a cross section for.

Nothing of this goes into the nuclear database: the app's own build reads it
(python -m playground.build apps hadron-cross-sections).
"""
import hashlib
import json
import re
import subprocess
import time
import urllib.parse
from pathlib import Path

PDG = "https://pdg.lbl.gov/2026/hadronic-xsections/"
HEPDATA = "https://www.hepdata.net/"
AGENT = "particle-playground build (curl)"

# beams of hadrons only: the PDG's files for photons (gammap, gammadeut, gammagamma) and for R in e+e- are left out
FILES = [f"rpp2022-{name}.dat" for name in (
    "pp_total", "pp_elastic", "pbarp_total", "pbarp_elastic", "np_total", "np_elastic", "pn_total", "pn_elastic",
    "pbarn_total", "pbarn_elastic", "pdeut_total", "pbardeut_total",
    "pipp_total", "pipp_elastic", "pimp_total", "pimp_elastic", "pipdeut_total", "pimdeut_total",
    "kpp_total", "kpp_elastic", "kmp_total", "kmp_elastic", "kpn_total", "kmn_total", "kmn_elastic", "kpdeut_total", "kmdeut_total",
    "lambdap_total", "lambdap_elastic", "sigmamp_total")]

ARXIV = "https://arxiv.org/e-print/"
PAPERS = {"2108.00040v2": "e8c5eb15ccd9df268588a25ec51dad9cd7c30599f09724cf92915144c0c420b0",        # sha256 as downloaded on 2026-12-24
          "2408.00582v1": "8c30010cf9c6b6f4814457bcd0a83bf2eb0135907c4b07ccb58f9bb6bc785964"}

RADII = "https://www-nds.iaea.org/radii/charge_radii.csv"

RECORDS = [944999, 1389662, 928257, 83895, 80943, 2076, 215359, 214120, 1392556, 263460, 362848, 411141, 509036,
           530755, 1377940, 3084014, 84864, 63289, 215612, 209026, 363976]


def curl(url: str, to: Path, wait: float) -> bool:
    """Download once; a file that is there is kept. False where the server did not give the file."""
    if to.exists() and to.stat().st_size:
        return True
    part = to.with_suffix(to.suffix + ".part")
    ok = subprocess.run(["curl", "-fsSL", "--retry", "2", "-A", AGENT, "-H", "Accept: application/json", "-o", str(part), url]).returncode == 0
    time.sleep(wait)
    if ok and to.suffix == ".json":
        try:
            json.loads(part.read_text())
        except ValueError:                       # HEPData answers a hurried client with a page of HTML
            ok = False
    if ok:
        part.replace(to)
    else:
        part.unlink(missing_ok=True)
    return ok


def fetch(raw: Path) -> None:
    (raw / "pdg").mkdir(parents=True, exist_ok=True)
    got = sum(curl(PDG + name, raw / "pdg" / name, 1.0) for name in FILES)
    print(f"hadronxs: {got} of {len(FILES)} of the PDG's files")
    tables = missing = 0
    for ins in RECORDS:
        folder = raw / "hepdata" / f"ins{ins}"
        folder.mkdir(parents=True, exist_ok=True)
        record = raw / "hepdata" / f"ins{ins}.json"
        if not curl(f"{HEPDATA}record/ins{ins}?format=json", record, 2.5):
            missing += 1
            continue
        for table in json.loads(record.read_text())["data_tables"]:
            if "Covariance" in table["name"] or "Correlation" in table["name"]:
                continue
            to = folder / (re.sub(r"[^A-Za-z0-9]+", "_", table["name"]) + ".json")
            ok = curl(urllib.parse.quote(table["data"]["json"], safe=":/"), to, 2.5)
            tables += ok
            missing += not ok
    print(f"hadronxs: {tables} tables of {len(RECORDS)} HEPData records" + (f", {missing} NOT fetched: run it again" if missing else ""))
    (raw / "arxiv").mkdir(exist_ok=True)
    for paper, sha in PAPERS.items():
        to = raw / "arxiv" / f"{paper}.tar.gz"
        if not (to.exists() and to.stat().st_size):
            subprocess.run(["curl", "-fsSL", "-A", AGENT, "-o", str(to), ARXIV + paper], check=True)
            time.sleep(3)
        same = hashlib.sha256(to.read_bytes()).hexdigest() == sha
        print(f"hadronxs: arXiv:{paper}" + ("" if same else ": NOT the source of 2026-12-24, by its checksum"))
    (raw / "radii").mkdir(exist_ok=True)
    print("hadronxs: the IAEA's table of charge radii" + ("" if curl(RADII, raw / "radii" / "charge_radii.csv", 1.0) else ": NOT fetched"))
    files = sorted(p for p in raw.rglob("*") if p.is_file() and p.name != "sources.json")
    (raw / "sources.json").write_text(json.dumps({
        "fetched": time.strftime("%Y-%m-%d"), "pdg": PDG, "hepdata": HEPDATA, "arxiv": ARXIV, "radii": RADII,
        "sha256": {str(p.relative_to(raw)): hashlib.sha256(p.read_bytes()).hexdigest() for p in files},
    }, indent=1))
