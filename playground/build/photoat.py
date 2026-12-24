"""The photo-atomic sublibrary of ENDF/B-VIII.1: how photons interact with each element, Z = 1 to 100.

One archive of 100 ENDF-6 files, as NNDC distributes it (https://www.nndc.bnl.gov/endf-releases/?version=B-VIII.1).
Nothing of it goes into the nuclear database: the shielding app's own build reads it
(python -m playground.build apps shielding).

    nist/   NIST's "X-Ray Mass Attenuation Coefficients" (Hubbell and Seltzer), one page an element for Z = 1 to 92
            and three mixtures. FOR CHECKING ONLY: they are NIST Standard Reference Database 126, of which NIST
            says "None of our SRD may be reproduced, stored in a retrieval system or transmitted ... without prior
            permission" (https://www.nist.gov/srd/public-law). Nothing of them goes into a database or to a reader;
            the app's check compares its own numbers with them on this machine. One request a second.
"""
import hashlib
import subprocess
import time
from pathlib import Path

NIST = "https://physics.nist.gov/PhysRefData/XrayMassCoef/"
MIXTURES = ["air", "water", "polyethylene"]
AGENT = "particle-playground build (curl)"

URL = "https://www.nndc.bnl.gov/endf-releases/releases/B-VIII.1/photoat/"
ARCHIVE = "photoat-version.VIII.1.tar.gz"
SHA256 = "d39dfc8708b62dd8647bd7ff0af36741f629260d70724f71be13c949c62aa79f"      # of the archive as downloaded on 2026-12-24


def fetch(raw: Path) -> None:
    """Download the archive (with curl, as for the other sublibraries) and say whether it is the one this was built with."""
    raw.mkdir(parents=True, exist_ok=True)
    to = raw / ARCHIVE
    if not (to.exists() and to.stat().st_size):
        subprocess.run(["curl", "-fsS", "-A", "Mozilla/5.0", "-o", str(to), URL + ARCHIVE], check=True)
    same = hashlib.sha256(to.read_bytes()).hexdigest() == SHA256
    print(f"photoat: {ARCHIVE}, {to.stat().st_size / 1e6:.1f} MB" + ("" if same else ": NOT the archive of 2026-12-24, by its checksum"))
    (raw / "nist").mkdir(exist_ok=True)
    pages = [(f"ElemTab/z{z:02d}.html", f"z{z:02d}.html") for z in range(1, 93)] + [(f"ComTab/{m}.html", f"{m}.html") for m in MIXTURES]
    got = 0
    for page, name in pages:
        to = raw / "nist" / name
        if not (to.exists() and to.stat().st_size):
            if subprocess.run(["curl", "-fsS", "--retry", "2", "-A", AGENT, "-o", str(to), NIST + page]).returncode:
                to.unlink(missing_ok=True)
            time.sleep(1)
        got += to.exists()
    print(f"photoat: {got} of {len(pages)} of NIST's tables, for checking only")
