"""The apps, as listed on the home page. One that has not moved here yet is linked in the exhibition."""
from pathlib import Path

EXHIBITION = "https://www.phy.bnl.gov/~chao/exhibition"
HERE = Path(__file__).resolve().parent.parent / "apps"


def is_here(folder: str) -> bool:
    return (HERE / folder / "index.html").exists()


def address(folder: str, root: str = "") -> str:
    """Where an app is: under this site's own prefix, or in the exhibition."""
    return f"{root}/{folder}/" if is_here(folder) else f"{EXHIBITION}/{folder}/"

APPS = [
    # (folder, title, one line, data)
    ("chart-of-nuclides", "Chart of Nuclides", "The chart as one figure you can recolour by any formula, zoom, cut through and export.", "NuDat 3, ENSDF"),
    ("decay-chains", "Decay Chains", "Every way down from any nuclide or isomer, with branchings, energies and γ lines.", "NuDat 3, ENSDF"),
    ("capture-skyline", "Capture Skyline", "Every thermal-neutron capture γ ray as a city at night, and one capture at a time.", "CapGam, ENSDF"),
    ("reactor-antineutrinos", "Reactor Antineutrinos", "The reactor spectrum taken apart: which fission products emit which antineutrinos.", "ENDF/B-VIII.1"),
    ("neutron-in-matter", "A Neutron in Matter", "Release neutrons in any material and follow each one's whole life, drawn to scale.", "ENDF/B-VIII.1"),
    ("s-process", "The s-process", "Iron to lead, one neutron at a time, beside the solar system's abundances.", "ENDF/B-VIII.1"),
    ("particle-pins", "Particle Pins", "Every particle with a measured mass as an enamel pin: mass against lifetime, spin against mass squared.", "PDG 2026"),
    ("particle-flora", "A Flora of the Particle Table", "Each particle that decays as a plant whose forks are its decay channels.", "PDG 2026"),
    ("pdg-history", "PDG History", "How every value in the Review of Particle Physics changed, edition by edition.", "PDG 2026"),
    ("pdg-playbill", "Who Measured the Book", "The experiments behind the Review of Particle Physics, set as a playbill for any year.", "PDG 2026"),
]
