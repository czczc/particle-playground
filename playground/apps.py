"""The apps, as listed on the home page. Each is a folder under apps/, served at /<folder>/."""
import re
from pathlib import Path

HERE = Path(__file__).resolve().parent.parent / "apps"


NUGLASS = "https://czczc.github.io/nuglass/"           # the neutrino oscillation app, on its own site


def address(folder: str, root: str = "") -> str:
    """Where an app is, under this site's own prefix."""
    return f"{root}/{folder}/"

APPS = [
    # (folder, title, one line, data)
    ("chart-of-nuclides", "Chart of Nuclides", "A wall chart with half-lives, γ lines, cross sections or masses in the squares, and the products of reactions.", "NuDat 3, ENSDF"),
    ("nuclide-trends", "Nuclide Trends", "Separation energies, Q values, half-lives and first excited states as curves along elements, isotones and isobars.", "NuDat 3"),
    ("decay-chains", "Decay Chains", "Decay network of any nuclide or isomer with branchings, energies and γ lines.", "NuDat 3, ENSDF"),
    ("capture-skyline", "Neutron Captures", "Thermal-neutron capture γ rays drawn as a city at night.", "CapGam, ENSDF"),
    ("reactor-antineutrinos", "Reactor Antineutrinos", "The reactor antineutrino spectrum by fission product, and what reaches a detector after oscillation.", "ENDF/B-VIII.1"),
    ("double-beta", "Double Beta Decay", "Double beta isotopes among the natural γ lines, their half-life limits, and the neutrino mass these reach.", "PDG 2026, NuDat 3, ENSDF"),
    ("detector-response", "Detector Response", "What a detector sees of a decay, a γ ray or a neutron, from inside and outside, and in what order.", "ENSDF, ENDF/B-VIII.1"),
    ("kinematics", "Kinematics", "Thresholds, open channels, energies and angles of any reaction or decay.", "NuDat 3, ENSDF, PDG 2026"),
    ("activity", "Activity", "What neutrons make of a sample, how it decays afterwards, and the radioactivity of detector parts.", "ENDF/B-VIII.1, NuDat 3, ENSDF"),
    ("s-process", "The s-process", "Slow neutron capture from iron to lead compared with solar abundances.", "ENDF/B-VIII.1"),
    ("shielding", "Shielding", "Send γ rays or neutrons through a wall and see what gets through.", "ENDF/B-VIII.1"),
    ("stopping-power", "Stopping Power", "Range and energy loss of charged particles in liquid argon and other materials.", "PDG 2026"),
    ("hadron-cross-sections", "Hadron Cross Sections", "Measured cross sections of pions, kaons and nucleons on protons and nuclei.", "PDG 2026, HEPData"),
    ("neutrino-cross-sections", "Neutrino Cross Sections", "Neutrino interactions by process and energy, with measurements, and the ratio of any two.", "PDG 2026, HEPData, GENIE, MARLEY"),
    ("particle-pins", "Particle Pins", "Particles by mass and lifetime, or by spin and mass squared.", "PDG 2026"),
    ("particle-flora", "Particle Garden", "Particle decays drawn as plants, with a fork for each decay channel.", "PDG 2026"),
    ("pdg-history", "PDG History", "How values in the Review of Particle Physics changed over the editions.", "PDG 2026"),
    ("pdg-playbill", "Particle Experiments", "The experiments behind the Review of Particle Physics as a playbill.", "PDG 2026"),
]

# The neutron engine of Shielding and Detector Response keeps the folder of the app it was made for. Detector Response
# took that app's place, so its old address leads there.
ENGINE, SUCCESSOR = "neutron-in-matter", "detector-response"


def words(text: str) -> list[str]:
    return [w for w in re.findall(r"[^\W_]+", text.lower().replace("γ", "gamma")) if w not in ("a", "an", "and", "by", "in", "of", "or", "the", "to", "with")]


def search(q: str, root: str = "") -> list[dict]:
    """The apps with a word that begins with each word asked for: in the title or the folder's name (`named`), those whose
    title begins with the text first, then those with it in their line on the home page. From three letters on."""
    asked, out = words(q), []
    if len("".join(asked)) < 3:
        return []
    begins = lambda text: all(any(w.startswith(a) if len(a) > 1 else w == a for w in words(text)) for a in asked)
    for folder, title, line, _ in APPS:
        named = begins(f"{title} {folder}")
        if named or begins(f"{title} {line}"):
            first = " ".join(words(title)).startswith(" ".join(asked))
            out.append((not first, not named, {"title": title, "line": line, "url": address(folder, root), "first": first, "named": named}))
    return [x for *_, x in sorted(out, key=lambda x: x[:2])]
