"""The apps, as listed on the home page. Each is a folder under apps/, served at /<folder>/."""
from pathlib import Path

HERE = Path(__file__).resolve().parent.parent / "apps"


def address(folder: str, root: str = "") -> str:
    """Where an app is, under this site's own prefix."""
    return f"{root}/{folder}/"

APPS = [
    # (folder, title, one line, data)
    ("chart-of-nuclides", "Chart of Nuclides", "The wall chart at reading size: what each square says, any formula of yours, and where a reaction takes a nuclide.", "NuDat 3, ENSDF"),
    ("decay-chains", "Decay Chains", "Every way down from any nuclide or isomer, with branchings, energies and γ lines.", "NuDat 3, ENSDF"),
    ("capture-skyline", "Capture Skyline", "Every thermal-neutron capture γ ray as a city at night, and one capture at a time.", "CapGam, ENSDF"),
    ("reactor-antineutrinos", "Reactor Antineutrinos", "The reactor spectrum taken apart: which fission products emit which antineutrinos.", "ENDF/B-VIII.1"),
    ("neutron-in-matter", "A Neutron in Matter", "Release neutrons in any material and follow each one's whole life, drawn to scale.", "ENDF/B-VIII.1"),
    ("s-process", "The s-process", "Iron to lead, one neutron at a time, beside the solar system's abundances.", "ENDF/B-VIII.1"),
    ("shielding", "Shielding", "Put a wall of lead, concrete, water or anything else between a γ-ray or neutron source and a counter, and see what gets through.", "ENDF/B-VIII.1"),
    ("stopping-power", "Stopping Power", "Send a muon, pion or proton into liquid argon or any material and see how far it gets, as tracks in a bubble chamber.", "PDG 2026"),
    ("hadron-cross-sections", "Hadron Cross Sections", "How big a target a proton or a nucleus is to a pion, a kaon or a proton: every measured point, from the Δ resonance to the LHC.", "PDG 2026, HEPData"),
    ("neutrino-cross-sections", "Neutrino Cross Sections", "What a neutrino does when it does hit something, from reactor energies to the highest in cosmic rays: a hundred interactions shared out, and every cross section calculated, predicted or measured.", "PDG 2026, HEPData, GENIE, MARLEY"),
    ("particle-pins", "Particle Pins", "Every particle with a measured mass as an enamel pin: mass against lifetime, spin against mass squared.", "PDG 2026"),
    ("particle-flora", "A Flora of the Particle Table", "Each particle that decays as a plant whose forks are its decay channels.", "PDG 2026"),
    ("pdg-history", "PDG History", "How every value in the Review of Particle Physics changed, edition by edition.", "PDG 2026"),
    ("pdg-playbill", "Who Measured the Book", "The experiments behind the Review of Particle Physics, set as a playbill for any year.", "PDG 2026"),
]
