"""The materials a charged particle goes through: what the stopping-power app is built and checked with.

    pdg/    the PDG's "Atomic and Nuclear Properties of Materials" (D. E. Groom): properties8.dat, the file its own
            tables are made from (composition, density, mean excitation energy and density-effect parameters of
            every material), and for each material its muon table (muE_*.txt) and its table of b(E) (muB_*.txt).
    nist/   NIST's ESTAR, PSTAR and ASTAR tables, one page a material as its forms answer, and ESTAR's answer for
            liquid argon entered as a material of one's own. FOR CHECKING ONLY: they are NIST Standard Reference
            Database 124, of which NIST says "None of our SRD may be reproduced, stored in a retrieval system or
            transmitted ... without prior permission" (https://www.nist.gov/srd/public-law). Nothing of them goes
            into a database or to a reader; the app's check compares its own numbers with them on this machine.
    openmc/ BREMX.DAT, S. M. Seltzer's file of 1984 of electron-atom bremsstrahlung spectra for Z = 1 to 100, 1 keV to
            10 GeV (the tabulation of Seltzer and Berger, Atomic Data and Nuclear Data Tables 35, 345 (1986)), as the
            OpenMC code distributes it (MIT licence): an electron's radiative loss is worked out from it.
    lar/    the two curves of https://lar.bnl.gov/properties/pass.html, BNL's page on liquid argon that the PDG's own
            entry for liquid argon links to.

Nothing of this goes into the nuclear database: the app's own build reads pdg/ (python -m playground.build apps
stopping-power), and its check reads nist/ and lar/ where they are there.
"""
import hashlib
import json
import re
import subprocess
import time
from pathlib import Path

PDG = "https://pdg.lbl.gov/2026/AtomicNuclearProperties/"
NIST = "https://physics.nist.gov/"
LAR = "https://lar.bnl.gov/properties/data/"
OPENMC = "https://raw.githubusercontent.com/openmc-dev/openmc/v0.15.2/openmc/data/BREMX.DAT"
BREMX = "a573f950eea64a092cc939a636de2db76bae912cfc3aca7ba9c7f12052285c20"        # sha256 of the file of that release
AGENT = "particle-playground build (curl)"
LIQUID_ARGON = {"Name": "liquid argon", "Density": "1.396", "Formulae": "Ar 1"}      # the PDG's density, at the boiling point


def curl(url: str, to: Path, *more: str, wait: float = 0.0) -> bool:
    """Download once; a file that is there is kept. False where the server has no such file."""
    if to.exists() and to.stat().st_size:
        return True
    part = to.with_suffix(to.suffix + ".part")
    done = subprocess.run(["curl", "-fsS", "--retry", "2", "-A", AGENT, "-o", str(part), *more, url])
    time.sleep(wait)
    if done.returncode:
        part.unlink(missing_ok=True)
        return False
    part.rename(to)
    return True


def names(properties: Path) -> list[str]:
    """The file name of every material in properties8.dat: the second line of each record, its last word."""
    lines = properties.read_text(encoding="latin-1").splitlines()
    return [lines[i + 2].split()[-1] for i, line in enumerate(lines[:-2]) if line.startswith("-----") and lines[i + 1].strip()]


def options(page: Path) -> list[str]:
    """The numbers of the materials a NIST form offers."""
    return re.findall(r'<option value="(\d+)"', page.read_text(encoding="latin-1"))


def fetch(raw: Path) -> None:
    pdg, nist, lar, openmc = raw / "pdg", raw / "nist", raw / "lar", raw / "openmc"
    for folder in (pdg, nist, lar, openmc):
        folder.mkdir(parents=True, exist_ok=True)

    assert curl(OPENMC, openmc / "BREMX.DAT")
    assert hashlib.sha256((openmc / "BREMX.DAT").read_bytes()).hexdigest() == BREMX, "BREMX.DAT is not the file of OpenMC 0.15.2"

    assert curl(PDG + "properties8.dat", pdg / "properties8.dat")
    missing = []
    for name in names(pdg / "properties8.dat"):
        for kind in ("muE", "muB"):
            if not curl(f"{PDG}{kind.upper()}/{kind}_{name}.txt", pdg / f"{kind}_{name}.txt", wait=0.1):
                missing.append(f"{kind}_{name}.txt")
    print(f"materials: PDG, {len(list(pdg.glob('muE_*.txt')))} muon tables; not there: {', '.join(missing) or 'none'}")

    for name in ("dedx-ke.json", "dedx-residual-range.json"):
        assert curl(LAR + name, lar / name)

    # NIST: a second between requests
    star = NIST + "PhysRefData/Star/Text/"
    for form in ("PSTAR", "ASTAR", "ESTAR"):
        assert curl(f"{star}{form}.html", nist / f"{form}.html", wait=1)
    for form, prog in (("PSTAR", "ap_table.pl"), ("ASTAR", "ap_table.pl"), ("ESTAR", "e_table.pl")):
        for number in options(nist / f"{form}.html"):
            assert curl(f"{NIST}cgi-bin/Star/{prog}", nist / f"{form.lower()}_{number}.html", "-F", f"prog={form}",
                        "-F", f"matno={number}", "-F", "GraphType=None", "-F", "ShowDefault=on", wait=1), (form, number)
    # liquid argon in ESTAR: its form for a material of one's own answers with a second form, which is sent back as it is
    first = nist / "estar_liquid_argon_form.html"
    assert curl(f"{NIST}cgi-bin/Star/estar-u.pl", first, *[x for k, v in LIQUID_ARGON.items() for x in ("--data-urlencode", f"{k}={v}")], wait=1)
    hidden = dict(re.findall(r'<input type=hidden name="([^"]+)" value="([^"]*)"', first.read_text(encoding="latin-1")))
    energy = re.search(r'name="I" value="([^"]+)"', first.read_text(encoding="latin-1")).group(1)
    assert curl(f"{NIST}cgi-bin/Star/e_table-u.pl", nist / "estar_liquid_argon.html", "-F", f"I={energy}", "-F", "GraphType=None",
                "-F", "ShowDefault=on", *[x for k, v in hidden.items() for x in ("-F", f"{k}={v}")], wait=1)
    print(f"materials: NIST, {len(list(nist.glob('pstar_*.html')))} PSTAR, {len(list(nist.glob('astar_*.html')))} ASTAR, "
          f"{len(list(nist.glob('estar_[0-9]*.html')))} ESTAR tables, and ESTAR's for liquid argon (I = {energy} eV)")

    files = sorted(p for p in raw.rglob("*") if p.is_file() and p.name != "sources.json")
    (raw / "sources.json").write_text(json.dumps({
        "fetched": time.strftime("%Y-%m-%d"),
        "pdg": PDG, "nist": star, "lar": "https://lar.bnl.gov/properties/pass.html", "openmc": OPENMC,
        "sha256": {str(p.relative_to(raw)): hashlib.sha256(p.read_bytes()).hexdigest() for p in files},
    }, indent=1))
