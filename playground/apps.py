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
    ("neutron-captures", "Neutron Captures", "Capture γ rays of any material, which of them come together, and the isotopes that fit measured peaks.", "CapGam, ENSDF"),
    ("reactor-antineutrinos", "Reactor Antineutrinos", "Events a day in a detector from any set of reactor cores, and the fission products that send them.", "ENDF/B-VIII.1"),
    ("double-beta", "Double Beta Decay", "Double beta isotopes among the natural γ lines, their half-life limits, and the neutrino mass these reach.", "PDG 2026, NuDat 3, ENSDF"),
    ("detector-response", "Detector Response", "What a detector sees of a decay, a γ ray or a neutron, from inside and outside, and in what order.", "ENSDF, ENDF/B-VIII.1"),
    ("kinematics", "Kinematics", "Thresholds, open channels, energies and angles of any reaction or decay.", "NuDat 3, ENSDF, PDG 2026"),
    ("activity", "Activity", "What neutrons make of a sample, the impurities of detector parts, and the isotopes muons make underground.", "ENDF/B-VIII.1, NuDat 3, ENSDF"),
    ("nuclide-island", "Nuclide Island", "The chart of nuclides as a 3D island, where β decays and the fragments of a fission run downhill.", "NuDat 3, ENSDF, ENDF/B-VIII.1"),
    ("s-process", "The s-process", "Slow neutron capture from iron to lead compared with solar abundances.", "ENDF/B-VIII.1"),
    ("shielding", "Shielding", "Send γ rays or neutrons through a wall and see what gets through.", "ENDF/B-VIII.1"),
    ("stopping-power", "Stopping Power", "Range and energy loss of charged particles in liquid argon and other materials.", "PDG 2026"),
    ("hadron-cross-sections", "Hadron Cross Sections", "Measured cross sections of pions, kaons and nucleons on protons and nuclei.", "PDG 2026, HEPData"),
    ("neutrino-cross-sections", "Neutrino Cross Sections", "Neutrino interactions by process and energy, with measurements, and the ratio of any two.", "PDG 2026, HEPData, GENIE, MARLEY"),
    ("fission-sands", "Fission Sands", "Fissions fall as sand and grow into the reactor antineutrino spectrum.", "ENDF/B-VIII.1"),
    ("capture-skyline", "Capture Skyline", "Thermal-neutron capture γ rays drawn as a city at night, and one nucleus capture by capture.", "CapGam, ENSDF"),
    ("particle-pins", "Particle Pins", "Particles by mass and lifetime, or by spin and mass squared.", "PDG 2026"),
    ("particle-flora", "Particle Garden", "Particle decays drawn as plants, with momentum, energy and flight length at any speed.", "PDG 2026"),
    ("pdg-history", "PDG History", "How values in the Review of Particle Physics changed over the editions.", "PDG 2026"),
    ("pdg-playbill", "Particle Experiments", "What each experiment measured for the Review of Particle Physics, by year and field, as a playbill.", "PDG 2026"),
]

# The apps to look around in more than to work with. The home page lists them by themselves, after the others,
# and leaves them off its map
GALLERY = ("nuclide-island", "s-process", "fission-sands", "capture-skyline", "particle-flora", "pdg-playbill", "particle-pins")

# What a visitor may look for inside an app: (title as the app has it, one line, where it is in the app, other words for it)
VIEWS = {
    "neutron-captures": [
        ("Spectrum", "Capture γ rays of a material or a nuclide, with the level scheme of each.", "", "coincidence prompt gamma"),
        ("In a detector", "The energy a detector sees of whole captures, with the peak where their γ rays add up.", "in=200-5", "sum peak total energy Cherenkov"),
        ("Level scheme", "All levels and γ rays of a capture, how many γ rays it gives and its commonest decay paths.", "v=scheme", "cascade multiplicity"),
        ("Find a line", "The isotopes whose capture γ rays fit your peaks.", "v=find", "identify peak unknown"),
        ("Find a line in a detector", "The isotopes whose whole captures fit the peaks of a detector.", "v=find&in=scintillator_LAB-400-5", "identify sum peak unknown")],
    "chart-of-nuclides": [
        ("γ lines", "The strongest γ rays of each nuclide in its square.", "l=gamma", ""),
        ("Neutrons", "Capture and fission cross sections, separation energies and fission yields in the squares.", "l=neutron", ""),
        ("Masses", "Mass excess, separation energies and Q values in the squares.", "l=mass", ""),
        ("Levels", "The first excited states in the squares.", "l=level", "")],
    "nuclide-trends": [
        ("Isotones", "Curves along nuclides of the same neutron number.", "by=n", ""),
        ("Isobars", "Curves along nuclides of the same mass number, with the mass parabolas.", "by=a", "parabola")],
    "reactor-antineutrinos": [
        ("Detector", "Reactor antineutrino events a day by energy after oscillation, for your cores and detector.", "", "IBD inverse beta decay oscillation JUNO TAO mass ordering"),
        ("Fission products", "What each fission product adds to the reactor antineutrino spectrum.", "v=products", "")],
    "double-beta": [
        ("Backgrounds", "Double beta isotopes at their decay energies above the natural γ lines.", "", ""),
        ("Neutrino mass", "The neutrino mass that a half-life limit reaches.", "v=mass", "Majorana effective")],
    "nuclide-island": [
        ("Decays", "The way of a nuclide down to a stable one, decay by decay.", "", "valley of stability 3D"),
        ("Fission", "Uranium or plutonium splits, and both fragments decay to stable nuclides.", "f=235U", "fragments split"),
        ("One mass number", "The island cut at one mass number, with its mass parabolas.", "a=132", "isobars parabola slice")],
    "detector-response": [
        ("Inside and outside", "What a detector sees of a source inside it and outside it.", "", ""),
        ("First and second", "The prompt and the delayed signal of a source.", "v=pair", "prompt delayed coincidence")],
    "kinematics": [
        ("Open channels", "What a beam can make on a target, with thresholds.", "", "threshold"),
        ("Detector hall", "What a detector at any angle sees of a reaction.", "v=hall", "")],
    "activity": [
        ("Irradiation", "What neutrons make of a sample, in the beam and as it cools.", "", "neutron activation cooling radioactivity"),
        ("Detector impurity", "γ rays from uranium, thorium, potassium and cobalt in detector parts.", "v=parts", "impurities radiopurity contamination radioactivity"),
        ("Muon spallation", "What cosmic-ray muons make in an underground detector, by half-life and by energy.", "v=muons", "cosmogenic cosmic rays veto underground radioactivity")],
    "s-process": [
        ("One exposure", "Abundances after a single exposure to neutrons.", "m=flash", ""),
        ("A star's mix", "Abundances from a mix of exposures.", "m=mix", ""),
        ("Solar minus s-process", "What the s-process leaves for the r-process.", "v=rest", "r-process residual")],
    "hadron-cross-sections": [
        ("Nucleons", "Cross sections on protons, neutrons and deuterons.", "", ""),
        ("Nuclei", "Cross sections on nuclei, with slow pions.", "v=nuclei", "nucleus")],
    "neutrino-cross-sections": [
        ("Processes", "Cross sections by process and energy.", "", ""),
        ("Compare two", "The ratio of any two neutrino cross sections.", "v=compare", "ratio")],
    "particle-pins": [
        ("Mass and lifetime", "Particles by mass and lifetime.", "", ""),
        ("Spin and mass²", "Particles by spin and mass squared.", "v=spin", "Regge trajectory")],
}

# The neutron engine of Shielding and Detector Response keeps the folder of the app it was made for. Detector Response
# took that app's place, so its old address leads there.
ENGINE, SUCCESSOR = "neutron-in-matter", "detector-response"


def words(text: str) -> list[str]:
    return [w for w in re.findall(r"[^\W_]+", text.lower().replace("γ", "gamma")) if w not in ("a", "an", "and", "by", "in", "of", "or", "the", "to", "with")]


def search(q: str, root: str = "") -> list[dict]:
    """The apps with a word that begins with each word asked for: in the title or the folder's name (`named`), those whose
    title begins with the text first, then those with it in their line on the home page. From three letters on. After the
    apps of each kind their views (`app`: the app a view is in), which an app's own name does not bring up."""
    asked, out = words(q), []
    if len("".join(asked)) < 3:
        return []
    has = lambda a, text: any(w.startswith(a) if len(a) > 1 else w == a for w in words(text))
    begins = lambda text: all(has(a, text) for a in asked)
    starts = lambda title: " ".join(words(title)).startswith(" ".join(asked))
    for folder, title, line, _ in APPS:
        url = address(folder, root)
        named = begins(f"{title} {folder}")
        if named or begins(f"{title} {line}"):
            out.append({"title": title, "app": None, "line": line, "url": url, "first": starts(title), "named": named})
        for view, about, place, more in VIEWS.get(folder, []):
            own = f"{view} {more}"
            called = not named and begins(f"{own} {title}") and any(has(a, own) for a in asked)
            if called or (not named and begins(about)):
                out.append({"title": view, "app": title, "line": about, "url": url + (f"#{place}" if place else ""), "first": called and starts(view), "named": called})
    return sorted(out, key=lambda x: (not x["first"], not x["named"], x["app"] is not None))
