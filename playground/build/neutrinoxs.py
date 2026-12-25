"""Measured neutrino cross sections against the neutrino's energy, one published calculation and what two event
generators give: what the neutrino cross-section app is built from.

    hepdata/    records of HEPData (https://www.hepdata.net, CC0) that give a cross section, or a cross section
                divided by the energy, at stated neutrino energies: for each record its description (ins<id>.json)
                and its tables as HEPData serves them as JSON. Which records is the list below: a choice made by
                hand from what a search of HEPData by reaction found, not everything there is. Most are bubble-chamber
                and counter experiments of 1973 to 1996; of the newer ones HEPData has few. HEPData slows a client
                that asks too fast: one request in 2.5 s.
    arxiv/      the source of one paper, as arXiv keeps it (a .tar.gz, never unpacked: the build reads the two tables
                out of the TeX inside): A. Cooper-Sarkar, P. Mertsch and S. Sarkar, "The high energy neutrino
                cross-section in the Standard Model and its uncertainty", JHEP 08 (2011) 042, arXiv:1106.3723, whose
                tables give the cross sections on an isoscalar nucleon from 50 GeV to 5 x 10^11 GeV.
    radii/      the table of measured rms charge radii of nuclei that the IAEA's Nuclear Data Services serve
                (https://www-nds.iaea.org/radii/, charge_radii.csv: I. Angeli and K. P. Marinova, At. Data Nucl.
                Data Tables 99, 69 (2013)), from which the app takes the size of each nucleus it calculates coherent
                scattering on. The same file the hadron cross-section app reads; each has its own copy.

    marley/     one file of MARLEY, the generator of low-energy neutrino reactions on argon (S. Gardiner, Comput.
                Phys. Commun. 269, 108123 (2021); https://github.com/MARLEY-MC/marley, GPL-3.0), at the commit below:
                its table of the Fermi and Gamow-Teller strengths of 40Ar -> 40K, the one its version 1.2 uses by
                default. The app calculates a cross section from the table; nothing of MARLEY's code is used.
    genie/      GENIE's pre-computed cross sections ("splines") for its tune AR23_20i_00_000 in release 3.6.0: the
                README and gxspl-NUbig.xml.gz, 180 MB, every process on 127 nuclei for six neutrinos from 10 MeV to
                1 TeV. GENIE's site sends readers to scisoft.fnal.gov for these, which answers only a browser; the
                same files are published for machines in the CVMFS repository larsoft.opensciencegrid.org
                (/products/genie_xsec), whose mirrors serve it over plain HTTP. Read here with the few lines below
                and not with a CVMFS client: the catalogue of a folder is a compressed SQLite file named by its hash,
                and so is each piece of a file.

Nothing of this goes into the nuclear database: the app's own build reads it
(python -m playground.build apps neutrino-cross-sections).
"""
import hashlib
import json
import re
import sqlite3
import struct
import subprocess
import tempfile
import time
import urllib.parse
import zlib
from pathlib import Path

from .hadronxs import AGENT, ARXIV, HEPDATA, RADII, curl

PAPERS = {"1106.3723v2": "e38910686c1ceb55486f1d31d077793c6db8a8dbc8874556f2b32b1d2f6e96f2"}       # sha256 as downloaded on 2026-12-24

# record -> the tables wanted by name, or None for all of them
RECORDS = {
    # charged current, everything, on a nucleon
    84484: None, 121301: None, 5994: None, 4240: None, 7237: None, 130941: None, 130963: None, 141175: None, 141742: None,
    141975: None, 143176: None, 157494: None, 9011: None, 165895: ["Table 1", "Table 2"], 169123: ["Table 1", "Table 2"],
    177607: ["Table 1"], 182030: None, 183068: None, 194360: None, 246156: ["Table 1", "Table 2"], 252954: ["Table 1"],
    27761: ["Table 1"], 400486: None, 767013: None, 1394549: None, 1954078: ["sigmaEnu"],
    2855783: ["fig_3_top_numu_cross_section", "fig_3_top_numubar_cross_section"],
    # quasi-elastic
    5566: None, 124163: None, 144819: None, 170354: None, 195139: None, 26520: None, 203433: ["Table 3"], 1329784: ["Table 1"],
    # on electrons
    246621: None, 281020: None, 306084: ["Table 1"],
}

MARLEY = "https://raw.githubusercontent.com/MARLEY-MC/marley/d206a7c5cb55a8796670e9dfa5295641d660233d/"     # its main branch on 2026-10-23
REACT = ("data/react/v1/ve40ArCC_Bhattacharya1998.react", "5db64fc52e65ae21884e7fcf01d4692d0ddef776a5ce8057969aa237001014eb")

CVMFS = "http://cvmfs-s1bnl.opensciencegrid.org:8000/cvmfs/larsoft.opensciencegrid.org/"      # Brookhaven's mirror
GENIE = "/products/genie_xsec/v3_06_00/NULL/AR2320i00000-k250-e1000/data/"
SPLINES = {"README": "1a1f65e850339108a3ca234e23f1459c4c14e72896c52e8dfa8f7f753829162b",       # sha256 as read on 2026-12-24
           "gxspl-NUbig.xml.gz": "53367fec87cc07ff70dc36409c22a21910c132833badaa11c47cc59f840eb113"}


def cvmfs(paths: list[str], folder: Path) -> None:
    """Files of the CVMFS repository, each to the folder under its own name. The repository's .cvmfspublished names
    the root catalogue; a catalogue lists its entries by the MD5 of their path, and the catalogues nested in it."""
    with tempfile.TemporaryDirectory() as tmp:
        def get(rel: str) -> bytes:
            out = Path(tmp) / "object"
            subprocess.run(["curl", "-fsS", "--retry", "2", "-A", AGENT, "-o", str(out), CVMFS + rel], check=True)
            return out.read_bytes()

        def catalogue(sha: str) -> sqlite3.Connection:
            db = Path(tmp) / f"{sha}.sqlite"
            if not db.exists():
                db.write_bytes(zlib.decompress(get(f"data/{sha[:2]}/{sha[2:]}C")))
            return sqlite3.connect(f"file:{db}?mode=ro", uri=True)

        root = next(line[1:].decode() for line in get(".cvmfspublished").split(b"\n") if line.startswith(b"C"))
        for path in paths:
            sha = root
            while True:                         # down through the nested catalogues to the one that holds the path
                con = catalogue(sha)
                inner = [(p, h) for p, h in con.execute("SELECT path, sha1 FROM nested_catalogs") if path.startswith(p + "/")]
                if not inner:
                    break
                sha = max(inner, key=lambda x: len(x[0]))[1]
            key = struct.unpack("<qq", hashlib.md5(path.encode()).digest())
            whole, = con.execute("SELECT hash FROM catalog WHERE md5path_1 = ? AND md5path_2 = ?", key).fetchone()
            pieces = [h.hex() + "P" for h, in con.execute("SELECT hash FROM chunks WHERE md5path_1 = ? AND md5path_2 = ? ORDER BY offset", key)]
            with open(folder / Path(path).name, "wb") as f:
                for piece in pieces or [whole.hex()]:
                    f.write(zlib.decompress(get(f"data/{piece[:2]}/{piece[2:]}")))


def fetch(raw: Path) -> None:
    tables = missing = 0
    for ins, wanted in RECORDS.items():
        folder = raw / "hepdata" / f"ins{ins}"
        folder.mkdir(parents=True, exist_ok=True)
        record = raw / "hepdata" / f"ins{ins}.json"
        if not curl(f"{HEPDATA}record/ins{ins}?format=json", record, 2.5):
            missing += 1
            continue
        named = {t["name"]: t for t in json.loads(record.read_text())["data_tables"]}
        for name in wanted or named:
            to = folder / (re.sub(r"[^A-Za-z0-9]+", "_", name) + ".json")
            ok = curl(urllib.parse.quote(named[name]["data"]["json"], safe=":/"), to, 2.5)
            tables += ok
            missing += not ok
    print(f"neutrinoxs: {tables} tables of {len(RECORDS)} HEPData records" + (f", {missing} NOT fetched: run it again" if missing else ""))
    (raw / "arxiv").mkdir(exist_ok=True)
    for paper, sha in PAPERS.items():
        to = raw / "arxiv" / f"{paper}.tar.gz"
        if not (to.exists() and to.stat().st_size):
            subprocess.run(["curl", "-fsSL", "-A", AGENT, "-o", str(to), ARXIV + paper], check=True)
            time.sleep(3)
        same = hashlib.sha256(to.read_bytes()).hexdigest() == sha
        print(f"neutrinoxs: arXiv:{paper}" + ("" if same else ": NOT the source of 2026-12-24, by its checksum"))
    (raw / "radii").mkdir(exist_ok=True)
    print("neutrinoxs: the IAEA's table of charge radii" + ("" if curl(RADII, raw / "radii" / "charge_radii.csv", 1.0) else ": NOT fetched"))
    (raw / "marley").mkdir(exist_ok=True)
    to = raw / "marley" / Path(REACT[0]).name
    ok = curl(MARLEY + REACT[0], to, 1.0) and hashlib.sha256(to.read_bytes()).hexdigest() == REACT[1]
    print("neutrinoxs: MARLEY's table of strengths" + ("" if ok else ": NOT fetched, or not the file of 2026-12-24 by its checksum"))
    (raw / "genie").mkdir(exist_ok=True)
    wanted = [name for name in SPLINES if not ((raw / "genie" / name).exists() and (raw / "genie" / name).stat().st_size)]
    if wanted:
        cvmfs([GENIE + name for name in wanted], raw / "genie")
    for name, sha in SPLINES.items():
        digest = hashlib.sha256()
        with open(raw / "genie" / name, "rb") as f:
            for block in iter(lambda: f.read(1 << 20), b""):
                digest.update(block)
        print(f"neutrinoxs: GENIE's {name}" + ("" if digest.hexdigest() == sha else ": NOT the file of 2026-12-24, by its checksum"))
    files = sorted(p for p in raw.rglob("*") if p.is_file() and p.name != "sources.json")
    (raw / "sources.json").write_text(json.dumps({
        "fetched": time.strftime("%Y-%m-%d"), "hepdata": HEPDATA, "arxiv": ARXIV, "radii": RADII, "marley": MARLEY, "genie": CVMFS + GENIE.lstrip("/"),
        "sha256": {str(p.relative_to(raw)): hashlib.sha256(p.read_bytes()).hexdigest() for p in files},
    }, indent=1))
