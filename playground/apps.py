"""The apps, as listed on the home page. Each is a folder under apps/, served at /<folder>/."""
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
    ("neutron-in-matter", "A Neutron in Matter", "Release neutrons in any material and follow their paths.", "ENDF/B-VIII.1"),
    ("s-process", "The s-process", "Slow neutron capture from iron to lead compared with solar abundances.", "ENDF/B-VIII.1"),
    ("shielding", "Shielding", "Send γ rays or neutrons through a wall and see what gets through.", "ENDF/B-VIII.1"),
    ("stopping-power", "Stopping Power", "Range and energy loss of charged particles in liquid argon and other materials.", "PDG 2026"),
    ("hadron-cross-sections", "Hadron Cross Sections", "Measured cross sections of pions, kaons and nucleons on protons and nuclei.", "PDG 2026, HEPData"),
    ("neutrino-cross-sections", "Neutrino Cross Sections", "Neutrino interactions by process, with measured, calculated and generator cross sections.", "PDG 2026, HEPData, GENIE, MARLEY"),
    ("particle-pins", "Particle Pins", "Particles by mass and lifetime, or by spin and mass squared.", "PDG 2026"),
    ("particle-flora", "Particle Garden", "Particle decays drawn as plants, with a fork for each decay channel.", "PDG 2026"),
    ("pdg-history", "PDG History", "How values in the Review of Particle Physics changed over the editions.", "PDG 2026"),
    ("pdg-playbill", "Particle Experiments", "The experiments behind the Review of Particle Physics as a playbill.", "PDG 2026"),
]
