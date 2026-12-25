"""Build the playground's tables hadron_xs_info, hadron_xs_target and hadron_xs_set, which the page asks the API
for (/api/hadron-cross-sections/data).

    python3 -I tools/bake.py <data/raw/hadronxs> <apps.sqlite>
    (python -m playground.build apps hadron-cross-sections, after stopping-power, whose densities it reads)

  <data/raw/hadronxs>   what `python -m playground.build fetch hadronxs` leaves:
      pdg/      the PDG's files of total and elastic cross sections on protons, neutrons and deuterons
      hepdata/  records of HEPData with cross sections on nuclei
      arxiv/    the sources of two papers with measurements on argon that HEPData does not have
      radii/    the IAEA's table of measured rms charge radii of nuclei

Every point is a published measurement; nothing here is fitted, smoothed or interpolated. (The page also draws
cross sections it calculates on a nucleus, in core.js; for those each nucleus gets here the measured rms charge
radius of its most abundant isotope, and GLAUBER below says the rest.) A point keeps the beam
momentum and its bin, the cross section, its errors as the source gives them, and where it comes from. Numbers
worked out here (a momentum from a kinetic energy, an error added in quadrature) are kept to nine figures.

Momentum is what the PDG's files give. Where a source gives the kinetic energy T instead, the momentum kept is
sqrt(T^2 + 2 T m) with the beam's mass m as the PDG's files have it, and the set says the source gave T.

Five rows of the PDG's files give a momentum bin that does not hold the momentum: in four (K+ d, Weiss 94) the two
ends are the wrong way round and are put right; in one (pi- p, row 65) the upper end is below the momentum, and
the point is kept without a bin.

The error drawn is the quadrature sum of what the source gives: the statistical and the systematic one, or the
one error it gives where it gives one. A systematic error in percent is taken of the value.

From HEPData only the tables listed in HEPDATA below, chosen by hand: those where the reaction written on each
column is unambiguous. Each column says its reaction as "<beam> <target> --> X" (the total cross section) or
"--> INELASTIC", which the experiments themselves call by different names (absorption, reaction, inelastic): the
name kept is the paper's. Left out, and why, is in the app's README.
"""
import csv, io, json, math, re, sqlite3, sys, tarfile
from pathlib import Path

SCHEMA = """
DROP TABLE IF EXISTS hadron_xs_info;
DROP TABLE IF EXISTS hadron_xs_target;
DROP TABLE IF EXISTS hadron_xs_set;
CREATE TABLE hadron_xs_info (name TEXT PRIMARY KEY, value TEXT NOT NULL);
-- what a beam is aimed at. weight: g/mol. material, density (g/cm3): the PDG's entry the page works a mean free
-- path out for, NULL where there is none (a free neutron, a separated isotope). isotope: the mass number of the
-- element's most abundant isotope, radius: that isotope's measured rms charge radius in fm (Angeli and Marinova 2013),
-- from which the page takes the size of the nucleus in what it calculates; NULL for a nucleon and the deuteron
CREATE TABLE hadron_xs_target (sym TEXT PRIMARY KEY, sort INTEGER NOT NULL, name TEXT NOT NULL, z INTEGER NOT NULL,
    weight REAL NOT NULL, material TEXT, density REAL, isotope INTEGER, radius REAL);
-- one table of one source. kind: total, elastic, inelastic or part (one channel of the inelastic). word: what the
-- source calls it. given: p where the source gives momentum, T where kinetic energy. points: JSON, one row a point,
-- [p, p low, p high (GeV/c), sigma, + error, - error, + stat, - stat, + syst, - syst (mb), index into refs]; an
-- error the source does not give apart is null. refs: JSON, the references the points name
CREATE TABLE hadron_xs_set (id INTEGER PRIMARY KEY, beam TEXT NOT NULL, target TEXT NOT NULL, kind TEXT NOT NULL,
    word TEXT NOT NULL, source TEXT NOT NULL, given TEXT NOT NULL, note TEXT, n INTEGER NOT NULL,
    points TEXT NOT NULL, refs TEXT NOT NULL)
"""

# the beams, with the mass in GeV the PDG's files give each
BEAMS = {"pi+": ("π⁺", 0.139570), "pi-": ("π⁻", 0.139570), "K+": ("K⁺", 0.493680), "K-": ("K⁻", 0.493680), "p": ("p", 0.938270),
         "pbar": ("p̄", 0.938270), "n": ("n", 0.939570), "Lambda": ("Λ", 1.115700), "Sigma-": ("Σ⁻", 1.197400)}
NUCLEONS = {"p": 0.938270, "n": 0.939570, "d": 1.875600}        # target masses, as in the same files

# the PDG's files: name -> beam, target, kind, and the reaction the file must say it holds
PDG = {
    "pipp_total": ("pi+", "p", "total", "PI+ P --> X"), "pipp_elastic": ("pi+", "p", "elastic", "PI+ P --> P PI+"),
    "pimp_total": ("pi-", "p", "total", "PI- P --> X"), "pimp_elastic": ("pi-", "p", "elastic", "PI- P --> P PI-"),
    "kpp_total": ("K+", "p", "total", "K+ P --> X"), "kpp_elastic": ("K+", "p", "elastic", "K+ P --> P K+"),
    "kmp_total": ("K-", "p", "total", "K- P --> X"), "kmp_elastic": ("K-", "p", "elastic", "K- P --> P K-"),
    "pp_total": ("p", "p", "total", "P P --> ANYTHING"), "pp_elastic": ("p", "p", "elastic", "P P --> 2P"),
    "pbarp_total": ("pbar", "p", "total", "PBAR P --> X"), "pbarp_elastic": ("pbar", "p", "elastic", "PBAR P --> P PBAR"),
    "np_total": ("n", "p", "total", "N P --> ANYTHING"), "np_elastic": ("n", "p", "elastic", "N P --> P N"),
    "lambdap_total": ("Lambda", "p", "total", "LAMBDA P --> X"), "lambdap_elastic": ("Lambda", "p", "elastic", "LAMBDA P --> P LAMBDA"),
    "sigmamp_total": ("Sigma-", "p", "total", "SIGMA- P --> X"),
    "kpn_total": ("K+", "n", "total", "K+ N --> X"),
    "kmn_total": ("K-", "n", "total", "K- N --> X"), "kmn_elastic": ("K-", "n", "elastic", "K- N --> N K-"),
    "pn_total": ("p", "n", "total", "P N --> X"), "pn_elastic": ("p", "n", "elastic", "P N --> P N"),
    "pbarn_total": ("pbar", "n", "total", "PBAR N --> X"), "pbarn_elastic": ("pbar", "n", "elastic", "PBAR N --> N PBAR"),
    "pipdeut_total": ("pi+", "d", "total", "PI+ DEUT --> X"), "pimdeut_total": ("pi-", "d", "total", "PI- DEUT --> X"),
    "kpdeut_total": ("K+", "d", "total", "K+ DEUT --> X"), "kmdeut_total": ("K-", "d", "total", "K- DEUT --> X"),
    "pdeut_total": ("p", "d", "total", "P DEUT --> X"), "pbardeut_total": ("pbar", "d", "total", "PBAR DEUT --> X"),
}

# The PDG's fit to the total cross sections above sqrt(s) = 5 GeV, as its 2016 Review printed it, the last to print
# the numbers (section 51, "Plots of cross sections and related quantities", updated June 2016 by the COMPAS group):
#   sigma = H ln^2(s/sM) + P + R1 (s/sM)^-eta1 +- R2 (s/sM)^-eta2,   sM = (m_beam + m_target + M)^2,
# with + for the antiparticle beam of a pair (pbar, pi-, K-) and - for the particle (p, pi+, K+, and n, Sigma-);
# on a deuteron H is lambda times as large. mb and GeV. Each row: P, R1, R2. The Review's row for a nucleon on a
# neutron ("N/n") is also the neutron beam's on a proton, which the page takes from it.
FIT = {"M": 2.1206, "H": 0.2720, "eta1": 0.4473, "eta2": 0.5486, "lambda": 1.624, "from": 5.0,
       "rows": {"N/p": [34.41, 13.07, 7.394], "N/n": [34.71, 12.52, 6.66], "Sigma/p": [34.7, -46.0, -48.0],
                "pi/p": [18.75, 9.56, 1.767], "K/p": [16.36, 4.29, 3.408], "K/n": [16.31, 3.70, 1.826],
                "N/d": [64.45, 29.66, 14.94], "pi/d": [36.65, 18.75, 0.341], "K/d": [32.06, 7.70, 5.616]},
       # beam -> the row's first half, and the sign of R2
       "beams": {"p": ["N", -1], "pbar": ["N", 1], "n": ["N", -1], "pi+": ["pi", -1], "pi-": ["pi", 1],
                 "K+": ["K", -1], "K-": ["K", 1], "Sigma-": ["Sigma", -1]}}

# targets in the order the page lists them: symbol -> name, Z, the PDG material a mean free path is worked out for,
# and for a nucleus the mass number of the element's most abundant isotope
TARGETS = {
    "p": ("proton", 1, "hydrogen_liquid", None), "n": ("neutron", 0, None, None), "d": ("deuteron", 1, "deuterium_liquid", None),
    "He": ("helium", 2, "helium_liquid", 4), "6Li": ("lithium-6", 3, None, 6), "Li": ("lithium", 3, "lithium_Li", 7),
    "Be": ("beryllium", 4, "beryllium_Be", 9), "C": ("carbon", 6, "carbon_graphite_C", 12), "O": ("oxygen", 8, "oxygen_liquid", 16),
    "Al": ("aluminium", 13, "aluminum_Al", 27), "S": ("sulfur", 16, "sulfur_S", 32), "Ar": ("argon", 18, "argon_liquid", 40),
    "Ca": ("calcium", 20, "calcium_Ca", 40), "Ti": ("titanium", 22, "titanium_Ti", 48), "V": ("vanadium", 23, "vanadium_V", 51),
    "Mn": ("manganese", 25, "manganese_Mn", 55), "Fe": ("iron", 26, "iron_Fe", 56), "Co": ("cobalt", 27, "cobalt_Co", 59),
    "Cu": ("copper", 29, "copper_Cu", 63), "Zr": ("zirconium", 40, "zirconium_Zr", 90), "Ag": ("silver", 47, "silver_Ag", 107),
    "Cd": ("cadmium", 48, "cadmium_Cd", 114), "Sn": ("tin", 50, "tin_Sn", 120), "Ce": ("cerium", 58, "cerium_Ce", 140),
    "Ta": ("tantalum", 73, "tantalum_Ta", 181), "W": ("tungsten", 74, "tungsten_W", 184), "Pb": ("lead", 82, "lead_Pb", 208),
    "Bi": ("bismuth", 83, "bismuth_Bi", 209), "U": ("uranium", 92, "uranium_U", 238),
}
# What the page calculates on a nucleus (core.js): Glauber's optical limit, between the beam momenta `from` and `to`
# (GeV/c), from the fit above and a density of nucleons with the measured rms charge radius: for Z up to `oscillator`
# the oscillator shell model's (1 + (Z - 2)/3 r^2/a^2) exp(-r^2/a^2), for heavier nuclei a Fermi shape whose surface
# falls from 90% to 10% of the central density over `surface` fm (2.4 fm: Hahn, Ravenhall and Hofstadter,
# Phys. Rev. 101, 1131 (1956)).
GLAUBER = {"from": 5.0, "to": 1000.0, "oscillator": 8, "surface": 2.4,
           "radii": "I. Angeli and K. P. Marinova, At. Data Nucl. Data Tables 99, 69 (2013), as the IAEA’s Nuclear Data Services serve it"}
LI6 = 6.0151229           # u, the atomic mass of 6Li (AME2020)

# HEPData's codes
HBEAM = {"PI+": "pi+", "PI-": "pi-", "K+": "K+", "K-": "K-", "P": "p", "PBAR": "pbar", "N": "n", "SIGMA-": "Sigma-"}
HTARGET = {"HE": "He", "LI6": "6Li", "LI": "Li", "BE": "Be", "C": "C", "O": "O", "AL": "Al", "S": "S", "CA": "Ca", "TI": "Ti",
           "VA": "V", "MN": "Mn", "FE": "Fe", "CO": "Co", "CU": "Cu", "ZR": "Zr", "AG": "Ag", "CD": "Cd", "SN": "Sn",
           "CE": "Ce", "TA": "Ta", "WT": "W", "PB": "Pb", "BI": "Bi", "U": "U"}
REACTION = re.compile(r"(PI\+|PI-|K\+|K-|PBAR|P|N|SIGMA-) ([A-Z]+\d*) --> (X|INELASTIC)")
# x axes as the tables head them: -> what is given, and the factor to GeV
AXES = {"P [GEV]": ("p", 1.0), "P(P=1) [GEV]": ("p", 1.0), "PLAB [GEV]": ("p", 1.0), "EKIN [GEV]": ("T", 1.0), "EKIN [MEV]": ("T", 1e-3)}

# record -> the tables taken (by number), and what the paper calls its "--> INELASTIC"
HEPDATA = {
    84864: (range(1, 11), "absorption"),         # Gorin et al.: pi, K, p, pbar on Li to U, 6.65 to 60 GeV/c
    63289: ([2], "absorption"),                  # Allaby et al.: pi-, K-, pbar on He to U, 20 to 60 GeV/c
    2076: (range(3, 12), None),                  # Ramana Murthy et al.: n on Be to U, 34 to 273 GeV/c
    80943: ([2, 3], None),                       # n on C to Pb, 27 to 54 GeV
    928257: ([1], None),                         # n on He to Pb at 10 GeV/c
    263460: ([1, 2], None),                      # n on Be to U, 160 to 575 MeV
    530755: ([*range(2, 11), *range(12, 21)], "reaction"),       # pi- on 6Li to Pb at 410, 464 and 492 MeV
    1392556: (range(1, 6), "inelastic"),         # K+-, p, pbar on C, Al, Ti, Cd, 1.45 to 1.8 GeV/c
}


ODD = []                  # rows of the PDG's files whose momentum is outside its own bin


def momentum(t: float, m: float) -> float:
    return math.sqrt(t * t + 2 * t * m)


def quad(*parts: float | None) -> float:
    return math.sqrt(sum(x * x for x in parts if x))


def pdg_file(path: Path, expect: str) -> tuple[list, list]:
    """One of the PDG's files: its points and the references they name. The numbers are read by their order on the
    line, since the later lines of some files do not keep to the columns the header declares."""
    lines = path.read_text(encoding="latin-1").splitlines()
    rule = next(k for k, line in enumerate(lines) if line.strip() and set(line.strip()) == {"-"})
    assert lines[rule + 2].strip() == expect, (path.name, lines[rule + 2])
    refs, points = [], []
    for line in lines[rule + 5:]:
        if not line.strip():
            continue
        tokens = line.split()
        _, p, lo, hi, sig, ep, em, sp, sm = (float(x) for x in tokens[:9])
        rest = line
        for token in tokens[:9]:
            rest = rest[rest.index(token) + len(token):]
        ref = re.sub(r"\s+", " ", rest.strip())
        if ref not in refs:
            refs.append(ref)
        if not lo <= p <= hi:                    # five rows of the files: the two ends of the bin swapped, or one of them a slip
            lo, hi = (hi, lo) if hi <= p <= lo else (p, p)
            ODD.append(f"{path.name[8:-4]} {int(_)}")
        syp, sym = sp * sig / 100, sm * sig / 100
        points.append([p, lo, hi, sig, quad(ep, syp), quad(em, sym), ep, em, syp or None, sym or None, refs.index(ref)])
    assert [int(line.split()[0]) for line in lines[rule + 5:] if line.strip()] == list(range(1, len(points) + 1)), path.name
    points.sort(key=lambda r: r[0])
    return points, refs


def errors(y: dict) -> list | None:
    """A HEPData value's errors as [+ error, - error, + stat, - stat, + syst, - syst]; None where the cell is empty."""
    try:
        value = float(y["value"])
    except ValueError:
        return None
    got = {}
    for e in y.get("errors", []):
        label = (e.get("label") or "").split(",")[0] or "given"
        if "asymerror" in e:
            up, dn = (abs(float(e["asymerror"][k])) for k in ("plus", "minus"))
        else:
            s = str(e["symerror"])
            up = dn = float(s[:-1]) * value / 100 if s.endswith("%") else float(s)
        assert label in ("given", "stat", "sys", "total") and label not in got, (label, y)
        got[label] = (up, dn)
    stat = got.get("stat") or (got.get("given") if "sys" in got else None)
    sys_ = got.get("sys")
    whole = got.get("total") or tuple(quad(*(v[k] for name, v in got.items())) for k in (0, 1))
    return [value, *whole, *(stat or (None, None)), *(sys_ or (None, None))]


def hepdata_ref(record: dict) -> str:
    r = record["record"]
    author = (r.get("first_author") or {}).get("full_name", "").split(",")[0]
    who = ", ".join(r["collaborations"]) or (author + " et al." if author else "")
    return f"{who}, {r['journal_info']} · HEPData ins{r['inspire_id']}"


def hepdata_table(raw: Path, ins: int, number: int, word: str | None) -> list[dict]:
    """One table of one record: a set for each column."""
    record = json.loads((raw / "hepdata" / f"ins{ins}.json").read_text())
    table = json.loads((raw / "hepdata" / f"ins{ins}" / f"Table_{number}.json").read_text())
    given, scale = AXES[table["headers"][0]["name"]]
    columns = [q["value"] for q in table["qualifiers"]["RE"]]
    assert len(columns) == len(table["values"][0]["y"]) and set(columns) <= set(table["keywords"]["reactions"]) | {"N MN --> X"}, (ins, number)
    note = table["description"].strip(" .")
    note = None if note in ("", "No description provided") else note.capitalize()
    sets = []
    for j, reaction in enumerate(columns):
        beam, target, final = REACTION.fullmatch(reaction).groups()
        mass = BEAMS[HBEAM[beam]][1]
        points = []
        for row in table["values"]:
            x, got = row["x"][0], errors(row["y"][j])
            if got is None:
                continue
            ends = [float(x[k]) * scale for k in ("low", "high")] if "low" in x else [float(x["value"]) * scale] * 2
            mid = (ends[0] + ends[1]) / 2
            p, lo, hi = (momentum(v, mass) for v in (mid, *ends)) if given == "T" else (mid, *ends)
            points.append([p, lo, hi, *got, 0])
        if points:
            assert final == "X" or word, (ins, number)
            sets.append({"beam": HBEAM[beam], "target": HTARGET[target], "kind": "total" if final == "X" else "inelastic",
                         "word": "total" if final == "X" else word, "source": "hepdata", "given": given, "note": note,
                         "points": sorted(points), "refs": [hepdata_ref(record) + f", table {number}"]})
    return sets


def selex(raw: Path) -> list[dict]:
    """SELEX's total cross sections near 600 GeV/c (HEPData ins509036): one row a reaction, with its mean momentum."""
    record = json.loads((raw / "hepdata" / "ins509036.json").read_text())
    table = json.loads((raw / "hepdata" / "ins509036" / "Table_1.json").read_text())
    assert [h["name"] for h in table["headers"]] == ["RE", "PLAB [GEV]", "SIG [MB]"]
    sets = {}
    for row in table["values"]:
        reaction = row["x"][0]["value"]
        if "CH2" in reaction:                    # polyethylene: not one nucleus
            continue
        beam, target, final = REACTION.fullmatch(reaction).groups()
        assert final == "X"
        p = float(row["y"][0]["value"])
        sets.setdefault((HBEAM[beam], HTARGET[target]), []).append([p, p, p, *errors(row["y"][1]), 0])
    return [{"beam": beam, "target": target, "kind": "total", "word": "total", "source": "hepdata", "given": "p", "note": None,
             "points": sorted(points), "refs": [hepdata_ref(record) + ", table 1"]} for (beam, target), points in sets.items()]


def duet(raw: Path) -> list[dict]:
    """DUET's absorption plus charge exchange of pi+ on carbon (HEPData ins1377940): the last column of its table."""
    record = json.loads((raw / "hepdata" / "ins1377940.json").read_text())
    table = json.loads((raw / "hepdata" / "ins1377940" / "Table_1.json").read_text())
    heads = [h["name"] for h in table["headers"]]
    assert heads[0] == "$p_\\pi$ [MeV/c]" and heads[-1] == "$\\sigma_{\\mathrm{ABS}+\\mathrm{CX}}$ [mbarn]"
    points = []
    for row in table["values"]:
        p = float(row["x"][0]["value"]) * 1e-3
        points.append([p, p, p, *errors(row["y"][-1]), 0])
    return [{"beam": "pi+", "target": "C", "kind": "part", "word": "absorption + charge exchange", "source": "hepdata", "given": "p",
             "note": "The momentum is the pion's at the fibre tracker", "points": sorted(points), "refs": [hepdata_ref(record) + ", table 1"]}]


def protodune_pion(raw: Path) -> list[dict]:
    """ProtoDUNE-SP's pi+ on argon in three bins of kinetic energy (HEPData ins3084014): the inelastic cross section
    and its three channels. The error is the one the record gives, which is the whole of it."""
    record = json.loads((raw / "hepdata" / "ins3084014.json").read_text())
    mass, sets = BEAMS["pi+"][1], []
    for name, kind, word in (("Total", "inelastic", "total inelastic"), ("Absorption", "part", "absorption"),
                             ("Charge_Exchange", "part", "charge exchange"), ("Other", "part", "other inelastic")):
        table = json.loads((raw / "hepdata" / "ins3084014" / f"{name}_Cross_Section.json").read_text())
        assert table["headers"][0]["name"] == "$T_{\\pi}$ [MeV]" and table["headers"][1]["name"].endswith("[mb]")
        points = []
        for row in table["values"]:
            lo, hi = (float(row["x"][0][k]) * 1e-3 for k in ("low", "high"))
            points.append([momentum((lo + hi) / 2, mass), momentum(lo, mass), momentum(hi, mass), *errors(row["y"][0]), 0])
        sets.append({"beam": "pi+", "target": "Ar", "kind": kind, "word": word, "source": "hepdata", "given": "T", "note": None,
                     "points": points, "refs": [hepdata_ref(record) + f", table “{table['name']}”"]})
    return sets


def member(archive: Path, name: str) -> str:
    """One file's text out of a paper's source, read from the archive without unpacking it."""
    with tarfile.open(archive) as tar:
        return tar.extractfile(name).read().decode()


def lariat(raw: Path) -> list[dict]:
    """LArIAT's pi- on argon (Phys. Rev. D 106, 052009), from the table of results in the paper's source: the last table
    there (an earlier copy of it is commented out). Barns in the table; one set for each beam tune."""
    tex = member(raw / "arxiv" / "2108.00040v2.tar.gz", "PionCrossSection_prd.tex")
    start = tex.rindex("\\begin{tabular}")
    assert tex.rindex("\\end{comment}") < start and "\\label{tab:XSsummary}" in tex[tex.rindex("\\begin{table*}"):start]
    body = tex[start:tex.index("\\end{tabular}", start)]
    assert "(MeV)& (Barn)& (Barn) & Uncertainty (Barn)" in body
    row = re.compile(r"\$\[ (\d+)\. , (\d+)\. \]\$& ([\d.]+)\s+& ([\d.]+) &\+([\d.]+)/-([\d.]+) &")
    mass, sets = BEAMS["pi-"][1], []
    for tune, part in zip(("Low", "High"), body.split("Low E Tune")[1].split("High E Tune")):
        points = []
        for lo, hi, _, sig, up, dn in row.findall(part):
            lo, hi = float(lo) * 1e-3, float(hi) * 1e-3
            points.append([momentum((lo + hi) / 2, mass), momentum(lo, mass), momentum(hi, mass),
                           float(sig) * 1e3, float(up) * 1e3, float(dn) * 1e3, None, None, None, None, 0])
        assert len(points) == part.count("$[")
        sets.append({"beam": "pi-", "target": "Ar", "kind": "total", "word": "total hadronic", "source": "paper", "given": "T",
                     "note": f"{tune}-energy beam tune. Elastic scattering by less than 5° is not counted",
                     "points": points, "refs": ["LArIAT, Phys. Rev. D 106, 052009 (2022) · arXiv:2108.00040, table I"]})
    assert [len(s["points"]) for s in sets] == [6, 10]
    return sets


def protodune_kaon(raw: Path) -> list[dict]:
    """ProtoDUNE-SP's K+ on argon (Phys. Rev. D 110, 092011), from the two tables of results in the paper's source, one
    for each beam setting: bins of kinetic energy in MeV, millibarns."""
    tex = member(raw / "arxiv" / "2408.00582v1.tar.gz", "Results.tex")
    mass, sets = BEAMS["K+"][1], []
    for label, setting in (("\\label{tab:final6GeV}", "6"), ("\\label{tab:final7GeV}", "7")):
        body = tex[tex.rindex("\\begin{tabular}", 0, tex.index(label)):tex.index(label)]
        assert "Energy bin (MeV) & $\\mathrm{\\sigma_{inel}}$ (mbarns) & $\\mathrm{\\delta_{tot}}$  & $\\mathrm{\\delta_{syst}}$" in body
        points = []
        for lo, hi, sig, tot, syst, data, sim in re.findall(r"(\d+)-(\d+) & (\d+) & (\d+) & (\d+) & (\d+) & (\d+)", body):
            lo, hi, tot, stat = float(lo) * 1e-3, float(hi) * 1e-3, float(tot), quad(float(data), float(sim))
            points.append([momentum((lo + hi) / 2, mass), momentum(lo, mass), momentum(hi, mass),
                           float(sig), tot, tot, stat, stat, float(syst), float(syst), 0])
        sets.append({"beam": "K+", "target": "Ar", "kind": "inelastic", "word": "total inelastic", "source": "paper", "given": "T",
                     "note": f"Beam setting {setting} GeV/c. The statistical error is that of the data and of the simulation together",
                     "points": points, "refs": [f"DUNE, Phys. Rev. D 110, 092011 (2024) · arXiv:2408.00582, table {'I' if setting == '6' else 'II'}"]})
    assert [len(s["points"]) for s in sets] == [4, 2]
    return sets


def main(raw: Path, apps: Path) -> None:
    sets = []
    for name, (beam, target, kind, reaction) in PDG.items():
        points, refs = pdg_file(raw / "pdg" / f"rpp2022-{name}.dat", reaction)
        sets.append({"beam": beam, "target": target, "kind": kind, "word": kind, "source": "pdg", "given": "p", "note": None,
                     "points": points, "refs": refs})
    for ins, (tables, word) in HEPDATA.items():
        for number in tables:
            sets += hepdata_table(raw, ins, number, word)
    sets += selex(raw) + duet(raw) + protodune_pion(raw) + lariat(raw) + protodune_kaon(raw)
    for s in sets:
        assert all(r[3] > 0 and r[1] <= r[0] <= r[2] and r[4] >= 0 and r[5] >= 0 for r in s["points"]), (s["refs"], s["beam"], s["target"])

    con = sqlite3.connect(apps)
    density = dict(con.execute("SELECT name, density FROM stopping_power_material"))
    weight = dict(con.execute("SELECT symbol, weight FROM stopping_power_atom"))
    with open(raw / "radii" / "charge_radii.csv", newline="") as f:
        radius = {(int(r["z"]), int(r["a"])): float(r["radius_val"]) for r in csv.DictReader(f) if r["radius_val"]}
    weight |= {"p": weight["H"], "n": 1.00866491595, "d": con.execute("SELECT weight FROM stopping_power_material WHERE name = 'deuterium_liquid'").fetchone()[0], "6Li": LI6}
    used = {s["target"] for s in sets}
    assert used <= set(TARGETS), used - set(TARGETS)
    con.executescript(SCHEMA)
    con.executemany("INSERT INTO hadron_xs_target VALUES (?,?,?,?,?,?,?,?,?)", [
        (sym, k, name, z, weight[sym], material, material and density[material], a, a and radius[z, a])
        for k, (sym, (name, z, material, a)) in enumerate(TARGETS.items()) if sym in used])
    con.executemany("INSERT INTO hadron_xs_set (beam, target, kind, word, source, given, note, n, points, refs) VALUES (?,?,?,?,?,?,?,?,?,?)", [
        (s["beam"], s["target"], s["kind"], s["word"], s["source"], s["given"], s["note"], len(s["points"]),
         json.dumps([[x if x is None or isinstance(x, int) else float(f"{x:.9g}") for x in r] for r in s["points"]], separators=(",", ":")),
         json.dumps(s["refs"], ensure_ascii=False)) for s in sets])
    info = {"beams": {code: {"label": label, "mass": mass} for code, (label, mass) in BEAMS.items()}, "nucleons": NUCLEONS, "fit": FIT, "glauber": GLAUBER,
            "pdg": "the data files of the 2022 Review of Particle Physics, as the 2026 Review serves them (pdg.lbl.gov/2026/hadronic-xsections)",
            "sets": len(sets), "points": sum(len(s["points"]) for s in sets)}
    con.executemany("INSERT INTO hadron_xs_info VALUES (?,?)", [(k, json.dumps(v, ensure_ascii=False)) for k, v in info.items()])
    con.commit()
    by = {}
    for s in sets:
        by[s["source"]] = by.get(s["source"], 0) + len(s["points"])
    print(f"hadron-cross-sections: {len(sets)} sets, {info['points']} points ({by}), {len(used)} targets")
    print(f"hadron-cross-sections: momentum outside its bin in {', '.join(ODD)}")


if __name__ == "__main__":
    main(Path(sys.argv[1]), Path(sys.argv[2]))
