"""The pages of the elements and of the materials: finding them, and what each page shows. The materials are those of the
PDG's Atomic and Nuclear Properties of Materials, as the Stopping Power app has them, and some liquids of detectors that
the PDG has not, worked out from their recipes as a reader's own are (own.py); the photon cross sections are Shielding's, the neutron ones those of its neutron engine."""
import json
import math
import re
import sqlite3
from functools import lru_cache
from threading import Lock, Semaphore
from urllib.parse import quote

from . import apps, fmt, own, passage
from .data import APPDATA, NUCLEAR, connect

SUBSCRIPTS = str.maketrans("₀₁₂₃₄₅₆₇₈₉", "0123456789")
LOWERED = {v: chr(k) for k, v in SUBSCRIPTS.items()}
AMERICAN = {"aluminium": "aluminum", "caesium": "cesium", "sulfur": "sulphur"}      # another spelling to be found by
# What people call a material that its title does not say.
ALIASES = {
    "argon_liquid": "LAr", "xenon_liquid_Xe": "LXe", "krypton_liquid_Kr": "LKr", "neon_liquid": "LNe", "helium_liquid": "LHe", "hydrogen_liquid": "LH2",
    "nitrogen_liquid": "LN2", "oxygen_liquid": "LO2", "polyimide_film": "kapton", "polymethylmethacrylate_acrylic": "PMMA plexiglas lucite perspex",
    "polyvinyltoluene": "plastic scintillator PVT", "polytetrafluoroethylene_Teflon": "PTFE", "lead_tungstate": "PWO", "lutetium_silicon_oxide": "LSO",
    "gadolinium_silicate": "GSO", "yttrium_aluminum_oxide_1": "YAP", "yttrium_aluminum_oxide_2": "YAG", "lutetium_aluminum_oxide_1": "LuAP",
    "lutetium_aluminum_oxide_2": "LuAG", "deuterium_dioxide_liquid": "deuterium oxide", "carbon_tetrafluoride": "CF4", "borosilicate_glass_Pyrex_Corning_7740": "pyrex",
    "heavymet_in_ATLAS_calorimeter": "tungsten alloy", "polyethylene": "poly HDPE", "shielding_concrete": "concrete",
    "scintillator_LAB": "LS linear alkylbenzene JUNO", "scintillator_LAB_Gd": "GdLS LAB loaded gadolinium", "scintillator_LAB_Te": "TeLS LAB loaded tellurium SNO+",
    "scintillator_dodecane": "LS pseudocumene KamLAND", "water_Gd_003": "loaded gadolinium Super-Kamiokande SK", "water_Gd_01": "loaded gadolinium",
}
# Liquids of detectors: title, recipe by mass, g/cm3, and where the recipe is from.
LIQUIDS = {
    "scintillator_LAB": ("liquid scintillator (LAB)", "C18H30", 0.86, None),
    "scintillator_LAB_Gd": ("liquid scintillator with 0.1% Gd", "C18H30 99.9 + Gd 0.1", 0.86, None),
    "scintillator_LAB_Te": ("liquid scintillator with 0.5% Te", "C18H30 99.5 + Te 0.5", 0.86, ("SNO+", "https://arxiv.org/abs/2104.11687")),
    "scintillator_dodecane": ("liquid scintillator (dodecane, pseudocumene)", "C12H26 77.4 + C9H12 22.6", 0.78, ("KamLAND", "https://arxiv.org/abs/0907.0066")),      # 80 and 20 by volume, of 0.7526 and 0.8797 g/cm3
    "water_Gd_003": ("water with 0.03% Gd", "H2O 99.93 + Gd2(SO4)3(H2O)8 0.07", 1.0, ("Super-Kamiokande", "https://arxiv.org/abs/2511.03921")),
    "water_Gd_01": ("water with 0.1% Gd", "H2O 99.76 + Gd2(SO4)3(H2O)8 0.24", 1.0, None),
}
# Titles the file has otherwise than a page should: abbreviated, misprinted, or not in the shape titled() reads.
RENAMED = {
    "a-150_tissue-equivalent_plastic": ("A-150 tissue-equivalent plastic", ""), "b-100_Bone-equivalent_plastic": ("B-100 bone-equivalent plastic", ""),
    "ag_halides_in_phot_emulsion": ("silver halides in photographic emulsion", ""), "naphtalene": ("naphthalene", "C₁₀H₈"),
    "12-dichloroethane": ("1,2-dichloroethane", "C₂H₄Cl₂"), "ethyl_cellulose": ("ethyl cellulose", "(C₁₂H₂₂O₅)n"), "lithium_carbonate": ("lithium carbonate", "Li₂CO₃"),
    "glucose_dextrose_monohydrate": ("glucose (dextrose monohydrate)", "C₆H₁₂O₆·H₂O"), "valine": ("valine", "C₅H₁₁NO₂"),
    "Nylon_type_11_Rilsan": ("Nylon type 11 (Rilsan)", "(C₁₁H₂₁ON)n"), "paraffin": ("paraffin", "CH₃(CH₂)₂₃CH₃"),
    "polyvinyltoluene": ("polyvinyltoluene", "(CH₃C₆H₄CHCH₂)n"), "polycarbonate_Lexan": ("polycarbonate (Lexan)", "(OC₆H₄C(CH₃)₂C₆H₄OCO)n"),
    "cellulose_nitrate": ("cellulose nitrate", ""), "gypsum_plaster_of_Paris": ("gypsum", "CaSO₄·2H₂O"), "polyvinylidene_fluoride": ("polyvinylidene fluoride", "(CH₂CF₂)n"),
    "parylene": ("parylene", "(CH₂C₆H₄CH₂)n"), "polyvinyl_alcohol": ("polyvinyl alcohol", "(C₂H₃OH)n"), "polyvinyl_butyral": ("polyvinyl butyral", "(C₈H₁₃O₂)n"),
    "polyvinylchloride_PVC": ("polyvinylchloride (PVC)", "(CH₂CHCl)n"), "bismuth_silicate_BSO": ("bismuth silicate (BSO)", "(Bi₂O₃)₂(SiO₂)₃"),
    "rubber_butyl": ("butyl rubber", "(C₄H₈)n"), "rubber_natural": ("natural rubber", "(C₅H₈)n"), "rubber_neoprene": ("neoprene rubber", "(C₄H₅Cl)n"),
    "viton_fluoroelastomer": ("viton fluoroelastomer", "(C₅H₂F₈)n"), "silica_aerogel": ("silica aerogel (0.2 g/cm³)", ""),
    "heavymet_in_Rochester_gamma_stop": ("heavymet in Rochester gamma stop", ""), "deuterium_dioxide_liquid": ("heavy water", "D₂O"),
    "water_vapor": ("water vapor", "H₂O"), "water_ice": ("ice", "H₂O"), "lead_glass_SF5": ("lead glass SF5", ""),
    "UD_rock": ("UD rock", ""), "LMP_rock": ("LMP rock", ""), "UM_rock": ("UM rock", ""),
}
UNLISTED = {"bubble_chamber_H_liquid", "water_as_calc_from_steam_to_check_code", "nonsense"}     # the file's checks of its own code
DEUTERIUM = {"deuterium_gas", "deuterium_liquid", "deuterium_dioxide_liquid"}      # their hydrogen is 2H
HEAVY = 2.014101778                                                                  # its atomic mass, u
BOUND = {"water_liquid": "h2o", "water_Gd_003": "h2o", "water_Gd_01": "h2o", "polyethylene": "poly"}      # hydrogen's thermal scattering is known as bound in these
DETECTORS = {"argon_liquid": "lar", "xenon_liquid_Xe": "lxe", "sodium_iodide_NaI": "nai", "germanium_Ge": "ge", "scintillator_LAB": "ls", "scintillator_LAB_Gd": "gdls"}      # as Detector Response calls them
MUON, PROTON = 105.6583755, 938.27208943                                             # MeV


# ---- the lists, read once ----

@lru_cache
def elements() -> dict[int, dict]:
    """Z -> {z, symbol, name, a}: `a` the atomic weight, None where there is none."""
    con = connect(APPDATA)
    weights = dict(con.execute("SELECT z, weight FROM stopping_power_atom"))
    out = {r["z"]: {"z": r["z"], "symbol": r["symbol"], "name": r["name"], "a": weights.get(r["z"])}
           for r in con.execute("SELECT z, symbol, name FROM chart_of_nuclides_element WHERE z > 0 ORDER BY z")}
    con.close()
    return out


def titled(title: str, symbols: set[str]) -> tuple[str, str]:
    """A PDG title as a name and a formula: "argon liquid (Ar)" is liquid argon, Ar."""
    title = title.replace("$\\cdot$", "·").replace("std rock", "standard rock")
    made = re.compile(r"(?:%s|[()\[\]₀-₉0-9.·\- ]|n)+" % "|".join(sorted(symbols | {"D"}, key=len, reverse=True)))
    name, formula = title, ""
    for m in re.finditer(r"(?<=[\s(\[])[(\[]*[A-Z]", title):
        rest = title[m.start():]
        if made.fullmatch(rest):
            name, formula = title[:m.start()], rest.strip()
            break
    formula = formula.strip(". ")
    while formula and formula.count(")") > formula.count("("):          # a bracket around the formula, or one too many in the file
        formula = formula[:-1] if formula.endswith(")") else formula.replace(")", "", 1)
    while formula and formula.count("]") > formula.count("["):
        formula = formula[:-1]
    for a, b in ("()", "[]"):
        while formula.startswith(a) and formula.endswith(b) and closes(formula, a, b):
            formula = formula[1:-1]
    name = re.sub(r"\s+", " ", re.sub(r"[\s(\[,]+$", "", name))
    name += ")" * (name.count("(") - name.count(")"))
    if m := re.fullmatch(r"(?:Liquid (.+)|(.+) liquid|(.+) \(liquid\))", name):
        name = "liquid " + next(filter(None, m.groups()))
    return name, formula


def closes(text: str, a: str, b: str) -> bool:
    """Whether the bracket a text begins with is closed only by its last character."""
    depth = 0
    for k, c in enumerate(text):
        depth += (c == a) - (c == b)
        if not depth:
            return k == len(text) - 1
    return False


@lru_cache
def materials() -> dict[str, dict]:
    """The PDG's name for a material -> its row, with `title` and `formula` for the page, `parts` (its elements by mass:
    `z`, `atoms` in the formula, `w`, atomic weight `a`), the density effect `fit`, and `words` to be found by. Those of
    LIQUIDS stand with them under names of their own, with a `recipe` and without an `id`."""
    con = connect(APPDATA)
    symbols, parts, out = {e["symbol"] for e in elements().values()}, {}, {}
    for r in con.execute("SELECT material_id, z, atoms, weight FROM stopping_power_element ORDER BY material_id, sort"):
        parts.setdefault(r["material_id"], []).append({"z": r["z"], "atoms": r["atoms"], "w": r["weight"], "a": elements()[r["z"]]["a"]})
    for r in con.execute("SELECT * FROM stopping_power_material ORDER BY id"):
        if r["name"] in UNLISTED:
            continue
        name, formula = RENAMED.get(r["name"]) or titled(r["title"], symbols)
        m = dict(r) | {"title": name, "formula": formula, "parts": parts[r["id"]], "z": parts[r["id"]][0]["z"] if len(parts[r["id"]]) == 1 else None}
        if m["name"] in DEUTERIUM:
            m["parts"] = [p | ({"a": HEAVY, "isotope": 2} if p["z"] == 1 else {}) for p in m["parts"]]
        m["fit"] = passage.fitted(m)
        known = elements()[m["z"]]["name"] if m["z"] else ""
        text = f"{name} {formula} {r['name'].replace('_', ' ')} {ALIASES.get(r['name'], '')} {known} {AMERICAN.get(known, '')}"
        m["words"] = words(text) + [words(formula.replace("(", "").replace(")", ""))[0]] if formula else words(text)
        out[r["name"]] = m
    con.close()
    for key, (title, made, density, _) in LIQUIDS.items():
        m = own.compose(made, str(density), "liquid", name=title)
        out[key] = m | {"name": key, "kind": "detector", "minimum": float(f"{passage.minimum(m, MUON):.4g}"), "formula": re.sub(r"(?<=[A-Za-z)])\d+", lambda n: n[0].translate(LOWERED), m["formula"]), "words": words(f"{title} {made} {ALIASES[key]}")}
    return out


def words(text: str) -> list[str]:
    return re.findall(r"[a-z0-9]+", text.translate(SUBSCRIPTS).lower()) or [""]


# ---- finding ----

def find_element(text: str) -> dict | None:
    """By symbol, name or Z."""
    t = text.strip().lower()
    for e in elements().values():
        if t in (e["symbol"].lower(), e["name"], AMERICAN.get(e["name"]), str(e["z"])):
            return e
    return None


def find_material(text: str) -> dict | None:
    """By the PDG's name for it (argon_liquid), or by a title or another name that is one material's alone."""
    if m := materials().get(text):
        return m
    t = words(text.replace("_", " "))
    exact = [m for m in materials().values() if t in (words(m["title"]), words(ALIASES.get(m["name"], "")))]
    return exact[0] if len(exact) == 1 else None


def search_elements(q: str) -> list[dict]:
    """The element of that symbol or name, or those whose name begins with the text."""
    t = q.strip().lower()
    if not re.fullmatch(r"[a-z]+", t):
        return []
    if e := find_element(t):
        return [e]
    return [e for e in elements().values() if len(t) > 2 and (e["name"].startswith(t) or AMERICAN.get(e["name"], "").startswith(t))]


def search_materials(q: str, limit: int = 40) -> list[dict]:
    """Materials with a word that begins with each word asked for; first those whose own name does, the shorter first."""
    t = words(q)
    if not any(re.search("[a-z]", w) for w in t) or len(q.strip()) < 2 or re.search(r"[+±*]|-\s*$", q):         # K+ is a particle
        return []
    out = []
    for m in materials().values():
        if all(any(w.startswith(a) for w in m["words"]) for a in t):
            own = words(m["title"])
            whole = all(a in m["words"] for a in t)
            out.append((not whole, not any(w.startswith(t[0]) for w in own), len(m["parts"]), len(m["title"]), m["id"] or 0, m))
    if len("".join(t)) < 3:                          # two letters begin too many words: only a whole one counts (Pb, LN2)
        out = [x for x in out if not x[0]]
    return [x[-1] for x in sorted(out, key=lambda x: x[:-1])[:limit]]


def listed(m: dict) -> dict:
    """A material as a list shows it."""
    return {"name": m["name"], "title": m["title"], "formula": m["formula"], "density": fmt.number(m["density"]), "state": m["state"]}


# the PDG's kinds as the list of all materials has them, in its order
KINDS = {"Elements": ("element", "radioactive element"), "Inorganic compounds": ("inorganic compound",), "Organic compounds": ("organic compound",),
         "Polymers": ("polymer",), "Mixtures": ("mixture",), "Detector liquids": ("detector",), "Biological materials": ("biological",)}


@lru_cache
def everything() -> list[tuple[str, list[dict]]]:
    """All the materials by kind, the elements in the order of their number and the others in that of their names."""
    out = []
    for title, kinds in KINDS.items():
        rows = [m for m in materials().values() if m["kind"] in kinds]
        rows.sort(key=lambda m: (m["z"] or 0, m["id"]) if title == "Elements" else (0, m["title"].lower()))
        out.append((title, [listed(m) | {"x0": length(1 / sum(p["w"] / passage.radiation_length(p["z"], p["a"]) for p in m["parts"]) / m["density"]),
                                         "minimum": m["minimum"], "words": " ".join(m["words"])} for m in rows]))
    return out


@lru_cache
def natural() -> frozenset[int]:
    """The elements with isotopes found in nature, by Z (NIST)."""
    con = connect(NUCLEAR)
    out = frozenset(r["z"] for r in con.execute("SELECT DISTINCT z FROM nist_isotope WHERE abundance > 0"))
    con.close()
    return out


def mixtures() -> list[list]:
    """The materials made of elements found in nature: [name, title, formula, g/cm³, [[symbol, share of the mass, mass number
    if it is one isotope], ...]]."""
    symbol = {z: e["symbol"] for z, e in elements().items()}
    return [[m["name"], sentence(m["title"]), m["formula"], m["density"], [[symbol[p["z"]], round(p["w"], 6), *([p["isotope"]] if "isotope" in p else [])] for p in m["parts"]]]
            for _, rows in everything() for m in (materials()[x["name"]] for x in rows) if all(p["z"] in natural() for p in m["parts"])]


def suggest(q: str, root: str = "", limit: int = 4) -> list[dict]:
    out = [{"kind": "element", "label": e["name"].capitalize(), "note": f"element {e['symbol']}", "url": f"{root}/element/{e['symbol']}"}
           for e in search_elements(q)[:2] if len(q.strip()) > 2]
    return out + [{"kind": "material", "label": sentence(m["title"]), "note": f"{fmt.number(m['density'])} g/cm³", "url": f"{root}/material/{quote(m['name'])}"}
                  for m in search_materials(q, limit)]


def sentence(name: str) -> str:
    return name[:1].upper() + name[1:]


# ---- a material's page ----

LEAST, MOST = 1e-9, 1e5          # MeV: the energies the figure runs between
PHOTONS = [(0.0595, "²⁴¹Am"), (0.1405, "⁹⁹ᵐTc"), (0.511, "annihilation"), (0.6617, "¹³⁷Cs"), (1.3325, "⁶⁰Co"), (2.6145, "²⁰⁸Tl"), (6.0, ""), (10.0, "")]      # and what is known by that energy
NEUTRONS = [(0.0253, "0.0253 eV (thermal)"), (1e3, "1 keV"), (1e6, "1 MeV"), (2.45e6, "2.45 MeV (D-D fusion)"), (1.41e7, "14.1 MeV (D-T fusion)")]
KINETIC = [1, 3, 10, 30, 100, 300, 1000]
OWN_WORK = 4e6            # a second of the server's time at most for the neutron curve of a reader's own material


def length(cm: float | None) -> str:
    """A length in the unit that suits it, to three figures."""
    if cm is None:
        return ""
    for size, unit in ((1e5, "km"), (100, "m"), (1, "cm"), (0.1, "mm"), (1e-4, "µm")):
        if cm >= size * 0.9995:
            return f"{fmt.number(float(f'{cm / size:.3g}'))} {unit}"
    return f"{fmt.number(float(f'{cm * 1e7:.3g}'))} nm"


def three(v: float) -> str:
    return fmt.number(float(f"{v:.3g}"))


def photon_curve(m: dict, tables: dict) -> list[tuple[float, float]]:
    """[(MeV, mean free path in g/cm2)], 1 keV to 20 MeV, with both sides of every absorption edge."""
    grid = {10 ** (-3 + k * math.log10(2e4) / 160) for k in range(161)}
    for t in tables.values():
        grid |= {math.exp(a) * f for a, b in zip(t["e"], t["e"][1:]) if a == b for f in (1 - 1e-9, 1 + 1e-9)}
    return [(e, 1 / sum(passage.attenuation(tables, m["parts"], e).values())) for e in sorted(grid) if 1e-3 <= e <= 20]


def photon_shares(tables: dict, e: dict) -> dict | None:
    """Of photons in an element, from 1 keV to 20 MeV: `e` in MeV, cm2/g of each interaction, and the K edge in MeV."""
    if not tables or not e["a"]:
        return None
    t, parts = tables[e["z"]], [{"z": e["z"], "a": e["a"], "w": 1}]
    edges = [math.exp(a) for a, b in zip(t["e"], t["e"][1:]) if a == b]
    grid = sorted({10 ** (-3 + k * math.log10(2e4) / 160) for k in range(161)} | {v * f for v in edges for f in (1 - 1e-9, 1 + 1e-9)})
    mu = [passage.attenuation(tables, parts, v) for v in grid]
    return {"e": [float(f"{v:.10g}") for v in grid]} | {k: [float(f"{m[k]:.4g}") for m in mu] for k in passage.PHOTON[:3]} | {
        "pair": [float(f"{m['pair']:.4g}") if v > 2 * passage.ME else 0 for v, m in zip(grid, mu)], "edge": max(edges) if edges and e["z"] > 10 else None}


def neutron_shares(tables: list[dict]) -> dict:
    """Of neutrons in the natural element, barns per atom from 1 meV to 20 MeV: per reaction [energies in MeV, barns].
    `el` elastic, `n` every other with a neutron out, `gone` all with none and fission, `f` fission. Of the library's own
    energies those with the least and the most in each of 400 equal steps of the logarithm, and the thermal one."""
    whole, sums = sum(t["ab"] for t in tables), {}
    for key, of in (("el", ("el",)), ("n", ("n",)), ("gone", ("g", "x", "f")), ("f", ("f",))):
        have = [(t, [t[k] for k in of if t[k] is not None]) for t in tables]
        if not any(any(c) for _, codes in have for c in codes):
            continue
        grid = sorted({v for t, codes in have if codes for v in t["E"] if 1e-3 <= v <= 2e7} | {1e-3, passage.THERMAL, 2e7})
        total = [0.0] * len(grid)
        for t, codes in have:
            for c in codes:
                passage.add_along(t["E"], c, grid, t["ab"] / whole, total)
        bins: dict[int, list] = {}
        for v, b in zip(grid, total):
            if b > 1e-9:
                bins.setdefault(int(400 * math.log10(v / 1e-3) / math.log10(2e10)), []).append((v, b))
        kept = {(v, b) for v, b in zip(grid, total) if v == passage.THERMAL and b > 1e-9}
        for part in bins.values():
            kept |= {part[0], min(part, key=lambda x: x[1]), max(part, key=lambda x: x[1])}
        kept = sorted(kept)
        sums[key] = [[float(f"{v * 1e-6:.5g}") for v, _ in kept], [float(f"{b:.4g}") for _, b in kept]]
    return sums


class Neutrons:
    """The natural isotopes of a material's elements, and hydrogen as it is bound in water or polyethylene."""

    def __init__(self, con: sqlite3.Connection, m: dict):
        self.parts, self.bound = [], None
        for p in m["parts"]:
            for t in passage.neutron_tables(con, p["z"]):
                if "isotope" in p and t["a"] != p["isotope"]:
                    continue
                share = 1 if "isotope" in p else t["ab"]
                self.parts.append((passage.AVOGADRO * p["w"] / p["a"] * share, p["z"], t))
        self.complete = {p["z"] for p in m["parts"]} == {z for _, z, _ in self.parts}
        if r := m["name"] in BOUND and con.execute("SELECT * FROM neutron_in_matter_bound WHERE id = ?", (BOUND[m["name"]],)).fetchone():
            tables = [(r["E"], r["s"]), (r["Ee"], r["se"])]
            self.bound = r["emax"], [{"E": passage.array("f", e), "s": passage.codes(s)} for e, s in tables if e]

    def reactions(self, e: float) -> list[tuple[float, int, int, dict]]:
        """Per nuclide [atoms x 1e-24 per g, Z, A, barns by reaction] at an energy in eV."""
        out = []
        for n, z, t in self.parts:
            b = {k: passage.barns(t, k, e) for k in passage.REACTIONS}
            if self.bound and (z, t["a"]) == (1, 1) and e < self.bound[0]:
                b["el"] = sum(passage.barns(x, "s", e) for x in self.bound[1])
            out.append((n, z, t["a"], b))
        return out

    def curve(self, most: float = math.inf) -> list[tuple[float, float]]:
        """[(MeV, mean free path in g/cm2)] from 1 meV to 20 MeV: of the library's own energies, the least and the most
        in each of 500 equal steps of the logarithm, so that no resonance is lost. With `most`, a limit to the energies
        times the isotopes, every so many of the energies."""
        grid = sorted({e for _, _, t in self.parts for e in t["E"] if 1e-3 <= e <= 2e7} | {1e-3, 2e7})
        if len(grid) * len(self.parts) > most:
            grid = grid[::math.ceil(len(grid) * len(self.parts) / most)]
        total = [0.0] * len(grid)
        for n, z, t in self.parts:
            every = [passage.codes_total(t, k) for k in range(len(t["E"]))]
            for i, v in enumerate(passage.along(list(t["E"]), every, grid)):
                total[i] += n * v
            if self.bound and (z, t["a"]) == (1, 1):
                for i, e in enumerate(grid):
                    if e >= self.bound[0]:
                        break
                    total[i] += n * (sum(passage.barns(x, "s", e) for x in self.bound[1]) - passage.barns(t, "el", e))
        bins: dict[int, list] = {}
        for e, s in zip(grid, total):
            bins.setdefault(int(500 * math.log10(e / 1e-3) / math.log10(2e10)), []).append((e, 1 / s))
        out = []
        for b in bins.values():
            out += sorted({min(b, key=lambda x: x[1]), max(b, key=lambda x: x[1]), b[0]})
        return [(e * 1e-6, d) for e, d in out]


@lru_cache(maxsize=64)
def material(name: str) -> dict:
    """What the page of a listed material shows; for one of LIQUIDS also its recipe, as the end of an address, and `source`."""
    m = materials()[name]
    return worked(m) | ({"made": own.query(m["recipe"]), "source": LIQUIDS[name][3]} if name in LIQUIDS else {})


# A new recipe takes half a second or more of calculation, and the other pages wait for it. So one is worked out at a
# time, a few wait for their turn, and the rest are sent away. One in the cache needs no turn.
TURN, ROOM = Lock(), Semaphore(4)


@lru_cache(maxsize=64)
def own_material(made: str, density: str, state: str, i: str, name: str) -> dict:
    """What the page of a reader's own material shows, and its `recipe`; own.Unreadable where it cannot be read, own.Busy
    where too many others wait."""
    m = own.compose(made, density, state, i, name)
    if not ROOM.acquire(blocking=False):
        raise own.Busy("The server is busy with other recipes. Try again in a few seconds.")
    try:
        with TURN:
            return worked(m) | {"recipe": m["recipe"]}
    finally:
        ROOM.release()


def worked(m: dict) -> dict:
    """`curves`: per particle [energies in MeV, lengths in cm]: the mean free path of a photon and of a neutron, the
    range of an electron, a muon and a proton."""
    con = connect(APPDATA)
    rho, zs = m["density"], [p["z"] for p in m["parts"]]
    out = {"name": m["name"], "title": m["title"], "formula": m["formula"], "state": m["state"], "kind": m["kind"], "density": rho, "density_text": fmt.number(rho),
           "z_over_a": m["z_over_a"], "i_ev": m["i_ev"], "curves": {}}
    out["parts"] = [{"symbol": elements()[p["z"]]["symbol"], "name": "deuterium" if "isotope" in p else elements()[p["z"]]["name"], "z": p["z"], "mass": three(100 * p["w"]),
                     "atoms": three(100 * p["w"] / p["a"] / sum(q["w"] / q["a"] for q in m["parts"]))} for p in m["parts"]]
    plot = lambda points: [[float(f"{e:.5g}") for e, _ in points], [float(f"{d / rho:.4g}") for _, d in points]]

    # charged particles
    x0 = 1 / sum(p["w"] / passage.radiation_length(p["z"], p["a"]) for p in m["parts"])
    critical = passage.critical_energy(m, x0)
    out["x0"], out["critical"], out["moliere"] = x0, critical, x0 * passage.SCATTER / critical
    out["x0_text"], out["moliere_text"] = length(x0 / rho), length(out["moliere"] / rho)
    logs, lost = passage.radiated(str(APPDATA))
    slow = {}
    if all(z in lost for z in zs):
        rad = lambda t: sum(p["w"] * passage.between(logs, lost[p["z"]], math.log(t)) for p in m["parts"]) * (t + passage.ME)
        slow["electron"] = passage.ranges(lambda t: passage.electronic(m, t) + rad(t), 0.01, critical)
    t0 = PROTON * (math.sqrt(1 + passage.SLOWEST ** 2) - 1)
    slow["proton"] = passage.ranges(lambda t: passage.electronic(m, t, PROTON), t0, 1000)
    if m["id"] is None:                                     # the PDG has no table of it: without radiative loss, and so not far
        slow["muon"] = passage.ranges(lambda t: passage.electronic(m, t, MUON), MUON * (math.sqrt(1 + passage.SLOWEST ** 2) - 1), 1000)
    elif rows := con.execute("SELECT t, csda FROM stopping_power_muon WHERE material_id = ? AND t BETWEEN 10 AND ? ORDER BY t", (m["id"], MOST)).fetchall():
        slow["muon"] = [(r["t"], r["csda"]) for r in rows]
    out["curves"] |= {k: plot(v) for k, v in slow.items()}
    at = lambda points, t: None if not points or not points[0][0] <= t * 1.0001 or t > points[-1][0] * 1.0001 else math.exp(
        passage.between([math.log(e) for e, _ in points], [math.log(d) for _, d in points], math.log(t))) / rho
    out["ranges"] = [[fmt.number(t)] + [length(at(slow.get(k), t)) for k in ("electron", "muon", "proton")] for t in KINETIC]
    out["minimum"], out["muon_critical"] = float(f"{passage.minimum(m, MUON):.4g}") if m["id"] is None else m["minimum"], m["critical"] and m["critical"] / 1000

    # photons
    tables = passage.photon_tables(con, zs)
    out["photons"] = []
    if len(tables) == len(set(zs)):
        out["curves"]["photon"] = plot(photon_curve(m, tables))
        for e, known in PHOTONS:
            mu = passage.attenuation(tables, m["parts"], e)
            whole = sum(mu.values())
            out["photons"].append({"energy": fmt.number(e * 1000), "known": known, "mu": three(whole), "free": length(1 / whole / rho), "half": length(math.log(2) / whole / rho),
                                   "shares": [f"{100 * mu[k] / whole:.1f}" for k in ("pe", "inc", "pair", "coh")]})

    # neutrons
    neutrons = Neutrons(con, m)
    out["neutrons"], out["bound"] = [], bool(neutrons.bound)
    if neutrons.complete:
        out["curves"]["neutron"] = plot(neutrons.curve(math.inf if m["id"] else OWN_WORK))
        for e, known in NEUTRONS:
            by = neutrons.reactions(e)
            whole, gone = sum(n * sum(b.values()) for n, _, _, b in by), sum(n * (b["g"] + b["x"] + b["f"]) for n, _, _, b in by)
            out["neutrons"].append({"energy": known, "free": length(1 / whole / rho), "absorbed": length(1 / gone / rho) if gone else "", "share": three(100 * gone / whole)})
        by = neutrons.reactions(passage.THERMAL)
        took = sorted(((n * (b["g"] + b["x"] + b["f"]), z, a) for n, z, a, b in by), reverse=True)
        whole = sum(t[0] for t in took)
        out["absorbers"] = [{"name": f"{a}{elements()[z]['symbol']}", "slug": f"{elements()[z]['symbol']}-{a}", "share": three(100 * t / whole)} for t, z, a in took[:5] if t > 0.005 * whole]
    con.close()
    return out


def links(m: dict, root: str = "") -> dict:
    """The apps a material can be opened in."""
    power = apps.address("stopping-power", root)
    r = m.get("recipe")
    if r and m["name"] == "own":
        return {"Stopping Power": f"{power}#{own.query(r)}"}
    out = {"Stopping Power": f"{power}#{m.get('made') or 'm=' + quote(m['name'])}"}
    if all(p["z"] in natural() for p in m["parts"]):
        out |= {"Activity": f"{apps.address('activity', root)}#m={quote(m['name'])}", "Neutron Captures": f"{apps.address('neutron-captures', root)}#t={quote(m['name'])}"}
    if m["name"] in DETECTORS:
        out["Detector Response"] = f"{apps.address('detector-response', root)}#d={DETECTORS[m['name']]}"
    return out


# ---- an element's page ----

COMMON = 86400.0            # s: a radioisotope is listed if it lives at least this long
ISOMER = (73, 180, "9-")    # tantalum-180 occurs in nature as its isomer; the chart has the ground state, which lives 8 h


@lru_cache(maxsize=128)
def element(z: int) -> dict:
    """What an element's page shows. `isotopes`: per nuclide of NuDat [A, log10 of the half-life in seconds (99 stable, null
    not known), the half-life as written, main decay mode, abundance in %]. Abundances are NIST's, those of the materials'
    pages: NuDat has the middle of a range for lithium, 8.84% for 126Te where NIST has 18.84%, and none for 148Sm. `photon`
    and `neutron`: photon_shares and neutron_shares. `absorbs`: an isotope's share of the thermal neutrons absorbed, %."""
    e, con = elements()[z], connect(APPDATA)
    out = dict(e) | {"isotopes": [], "natural": [], "radioactive": [], "average": None}
    rows = con.execute("SELECT z, n, lt, ab, hs, jp, md, g FROM chart_of_nuclides_nuclide WHERE z = ? ORDER BY n", (z,)).fetchall()
    tables = {t["a"]: t for t in passage.neutron_tables(con, z)}
    masses = {r["a"]: r["m"] for r in con.execute("SELECT a, m FROM neutron_in_matter_nuclide WHERE z = ?", (z,))}
    for r in rows:
        a, modes = z + r["n"], sorted(json.loads(r["md"]), key=lambda d: -(d[1] or 0))
        ab = float(f"{100 * tables[a]['ab']:.6g}") if a in tables else None if tables else r["ab"]
        out["isotopes"].append([a, r["lt"], r["hs"], modes[0][0] if modes else "", ab])
        slug = f"{e['symbol']}-{a}"
        if ab:
            b = tables.get(a) and {k: passage.barns(tables[a], k, passage.THERMAL) for k in passage.REACTIONS}
            out["natural"].append({"a": a, "slug": slug, "abundance": fmt.number(ab), "share": ab, "mass": masses.get(a), "half_life": "stable, as an isomer" if (z, a) == ISOMER[:2] else r["hs"], "spin": ISOMER[2] if (z, a) == ISOMER[:2] else r["jp"], "barns": b,
                                   "elastic": b and three(b["el"]), "capture": b and three(b["g"]), "other": three(b["x"] + b["f"]) if b and b["x"] + b["f"] else ""})
        elif r["lt"] is not None and 10 ** r["lt"] >= COMMON:
            gammas = [g for g in json.loads(r["g"]) if g[2] != 2]
            strongest = max(gammas, key=lambda g: g[1], default=None)
            out["radioactive"].append({"a": a, "slug": slug, "half_life": r["hs"], "seconds": 10 ** r["lt"], "modes": ", ".join(fmt.mode(d[0]) for d in modes[:3]),
                                       "gamma": strongest and f"{strongest[0]:g} keV, {strongest[1]:g}"})
    out["radioactive"].sort(key=lambda r: -r["seconds"])
    if out["natural"] and all(i["barns"] for i in out["natural"]):
        mean = {k: sum(i["share"] * i["barns"][k] for i in out["natural"]) / sum(i["share"] for i in out["natural"]) for k in passage.REACTIONS}
        out["average"] = {"elastic": three(mean["el"]), "capture": three(mean["g"]), "other": three(mean["x"] + mean["f"]) if mean["x"] + mean["f"] else "",
                          "absorption": three(mean["g"] + mean["x"] + mean["f"])}
    out["photon"] = photon_shares(passage.photon_tables(con, [z]), e)
    out["neutron"] = neutron_shares([tables[i["a"]] for i in out["natural"]]) if out["average"] else None
    if out["average"]:
        took = [i["share"] * sum(i["barns"][k] for k in ("g", "x", "f")) for i in out["natural"]]
        for i, t in zip(out["natural"], took):
            i["absorbs"] = 100 * t / sum(took)
    con.close()
    every = [m for m in materials().values() if any(p["z"] == z for p in m["parts"])]
    out["x0"] = e["a"] and passage.radiation_length(z, e["a"])
    out["forms"] = [listed(m) | {"x0": length(passage.radiation_length(z, m["parts"][0]["a"]) / m["density"]), "i_ev": fmt.number(m["i_ev"])} for m in every if m["z"] == z]
    out["compounds"] = [listed(m) for m in sorted((m for m in every if not m["z"]), key=lambda m: -next(p["w"] for p in m["parts"] if p["z"] == z))]
    return out


def element_links(e: dict, root: str = "") -> dict:
    best = max(e["isotopes"], key=lambda i: (i[4] or 0, i[1] if i[1] is not None else -99))[0]
    return {"Chart of Nuclides": f"{apps.address('chart-of-nuclides', root)}#p={best}{e['symbol']}",
            "Nuclide Trends": f"{apps.address('nuclide-trends', root)}#k={e['symbol']}"}
