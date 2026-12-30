"""Build the playground's tables neutrino_xs_info and neutrino_xs_set, which the page asks the API for
(/api/neutrino-cross-sections/data).

    python3 -I tools/bake.py <data/raw/neutrinoxs> <pdgall.sqlite> <nuclear.sqlite> <apps.sqlite>
    (python -m playground.build apps neutrino-cross-sections, after stopping-power, whose densities it reads)

  <data/raw/neutrinoxs>   what `python -m playground.build fetch neutrinoxs` leaves:
      hepdata/  records of HEPData with a cross section at stated neutrino energies
      arxiv/    the source of Cooper-Sarkar, Mertsch and Sarkar's paper (arXiv:1106.3723)
      radii/    the IAEA's table of measured rms charge radii of nuclei
      marley/   MARLEY's table of the Fermi and Gamow-Teller strengths of 40Ar -> 40K
      genie/    GENIE's pre-computed cross sections for its tune AR23_20i_00_000

Most of what the page draws it calculates itself, in core.js, from the constants gathered here: each has its source
beside it. What is baked besides:

  * the measurements. Every point is a published one; nothing is fitted, smoothed or interpolated. A point keeps the
    neutrino energy and its bin, the value as the source gives it (a cross section, or a cross section divided by
    the energy: `given` says which), and its errors. The error is the quadrature sum of what the source gives: the
    statistical and the systematic one, or the one error it gives. A systematic error in percent is taken of the
    value. Where a row gives a bin and no energy, the energy kept is the middle of the bin.
  * Cooper-Sarkar, Mertsch and Sarkar's calculated cross sections on an isoscalar nucleon, 50 GeV to 5 x 10^11 GeV,
    as the two tables of their paper print them: not a measurement and not calculated here.
  * GENIE's cross sections on the nuclei of the page's materials, 100 MeV to 912 GeV, added up by kind of
    interaction: not a measurement and not calculated here.
  * MARLEY's table of strengths, from which the page calculates nu_e 40Ar -> e- 40K* by MARLEY's formula.

From HEPData only the tables listed in HEPDATA below, chosen by hand: those that give a cross section against the
neutrino's energy and say which reaction. Left out, and why, is in the app's README.
"""
import csv, gzip, json, math, re, sqlite3, sys, tarfile
from pathlib import Path

SCHEMA = """
DROP TABLE IF EXISTS neutrino_xs_info;
DROP TABLE IF EXISTS neutrino_xs_set;
CREATE TABLE neutrino_xs_info (name TEXT PRIMARY KEY, value TEXT NOT NULL);
-- one column of one table of one record. nu: numu, numubar. kind: cc (charged current, everything that comes out),
-- qe (quasi-elastic) or e (elastic, off an electron). per: what one target is: nucleon, neutron, proton or electron.
-- target: the detector's nuclei where the record names them. given: sigma where the source gives the cross section
-- (cm2), ratio where it gives the cross section divided by the energy (cm2/GeV). points: JSON, one row a point,
-- [E, E low, E high (GeV), value, + error, - error, + stat, - stat, + syst, - syst]; an error the source does not
-- give apart is null
CREATE TABLE neutrino_xs_set (id INTEGER PRIMARY KEY, nu TEXT NOT NULL, kind TEXT NOT NULL, per TEXT NOT NULL, target TEXT,
    given TEXT NOT NULL, reaction TEXT NOT NULL, note TEXT, ref TEXT NOT NULL, n INTEGER NOT NULL, points TEXT NOT NULL)
"""

# ---- the constants the page calculates with ----

# from the PDG's 2026 Review of Particle Physics, table 1.1 "Physical constants"
GF = 1.1663785e-5            # GeV^-2, the Fermi coupling constant G_F/(hbar c)^3
HBARC = 0.1973269804         # GeV fm
HBARC2 = 0.3893793721        # GeV^2 mbarn
ALPHA = 1 / 137.035999177
AVOGADRO = 6.02214076e23
AMU = 0.93149410372          # GeV, the unified atomic mass unit
# from its review "CKM quark-mixing matrix", eq. (12.7): |V_ud| = 0.97367 +- 0.00032
VUD = 0.97367
# The low-energy couplings of a neutrino to an electron, and the weak mixing angle at zero momentum transfer, are in
# the 2024 Review ("Electroweak model and constraints on new physics", tables 10.2 and 10.3); the 2026 Review's
# rewritten chapter no longer prints them. g_LV and g_LA are for nu_mu, with radiative corrections; nu_e has 1 more
# in each, from the charged current.
G_LV, G_LA = -0.0395, -0.5063
SIN2_0 = 0.23873             # MS-bar, at zero momentum transfer: +- 0.00005
# the nucleon's form factors as Strumia and Vissani take them (Phys. Lett. B 564, 42 (2003), eq. 7): dipoles, the
# vector one with M_V^2 = 0.71 GeV^2 and the axial one with M_A = 1 GeV
MV2, MA = 0.71, 1.0
RADIATIVE_TO = 0.2           # GeV: their radiative correction (eq. 14) holds for energies well below the proton's mass
# Helm's form factor of a nucleus: a uniform sphere folded with a Gaussian surface of this thickness, fm
HELM_S = 0.9

# the PDG's database of the 2026 Review: name -> the identifier of its entry, and the factor to GeV (or 1)
BOOK = {"e": ("S003M", 1e-3), "mu": ("S004M", 1e-3), "tau": ("S035M", 1e-3), "p": ("S016M", 1e-3), "n": ("S017M", 1e-3), "pi": ("S008M", 1e-3),
        "W": ("S043M", 1), "Z": ("S044M", 1), "W_width": ("S043W", 1), "W_to_mu_nu": ("S043.2", 1),
        "lambda": ("S017AV", 1), "mu_p": ("S016MM", 1), "mu_n": ("S017MM", 1)}

# What a neutrino flies through: key -> name, the PDG material its density is from, and its atoms as
# (symbol, Z, how many in the formula, the mass number of the element's most abundant isotope)
MATERIALS = {
    "lead": ("lead", "lead_Pb", [("Pb", 82, 1, 208)]),
    "argon": ("liquid argon", "argon_liquid", [("Ar", 18, 1, 40)]),
    "water": ("water", "water_liquid", [("H", 1, 2, 1), ("O", 8, 1, 16)]),
    "scintillator": ("plastic scintillator", "polystyrene", [("C", 6, 1, 12), ("H", 1, 1, 1)]),
    "iron": ("iron", "iron_Fe", [("Fe", 26, 1, 56)]),
}

# ---- HEPData ----

# the head of a column -> what it gives, and the factor to cm2 or cm2/GeV
UNITS = {
    "SIG/E [10**-38 CM**2/GEV]": ("ratio", 1e-38), "(SIG/E)*10**(-38) [CM**2/GEV]": ("ratio", 1e-38), "(SIG/E)*10**38 [CM**2/GEV]": ("ratio", 1e-38),
    "SIG/E(P=1) [10**-38CM**2/GEV]": ("ratio", 1e-38), "SIG/E [FB/GEV]": ("ratio", 1e-39), "SIG/E [CM**2/GEV]": ("ratio", 1.0),
    "SIG/A/E [CM**2/GEV]": ("ratio", 1.0), "SIG/E [CM**2/GEV/NUCLEON]": ("ratio", 1.0),
    "(SIG/E(P=1))*10**42 [CM**2/GEV]": ("ratio", 1e-42), "(10**42/E(P=1))*SIG [CM**2/GEV]": ("ratio", 1e-42), "(10**42) * SIG/E [CM**2/GEV]": ("ratio", 1e-42),
    "SIG [10**-38 CM**2]": ("sigma", 1e-38), "SIG [FB]": ("sigma", 1e-39), "SIG [CM**2]": ("sigma", 1.0),
    "$\\sigma(E)$ [$10^{-38}$ cm$^{2}$]": ("sigma", 1e-38), "$\\sigma$ [10$^{-38}$ cm$^2$/nucleon]": ("sigma", 1e-38),
    "$\\sigma$ [$10^{-38}cm^2$/nucleon]": ("sigma", 1e-38), "Data [$\\mathrm{cm^2 / nucleon}$]": ("sigma", 1.0),
}
# a reaction as HEPData writes it -> the neutrino, the kind, what one target is, and the reaction in print
REACTIONS = {
    "NUMU NUCLEON --> MU- X": ("numu", "cc", "nucleon", "νμ N → μ⁻ X"), "NUMUBAR NUCLEON --> MU+ X": ("numubar", "cc", "nucleon", "ν̄μ N → μ⁺ X"),
    "NU NUCLEON --> X": ("numu", "cc", "nucleon", "νμ N → μ⁻ X"), "NUBAR NUCLEON --> X": ("numubar", "cc", "nucleon", "ν̄μ N → μ⁺ X"),
    "NUMU DEUT --> MU- X": ("numu", "cc", "nucleon", "νμ d → μ⁻ X"),
    "NUMU C --> MU- X": ("numu", "cc", "nucleon", "νμ N → μ⁻ X"), "NUMUBAR C --> MU+ X": ("numubar", "cc", "nucleon", "ν̄μ N → μ⁺ X"),
    "NUMU FE --> MU- X": ("numu", "cc", "nucleon", "νμ Fe → μ⁻ X"),
    "NUMU AR --> MU- X": ("numu", "cc", "nucleon", "νμ Ar → μ⁻ X"), "NUMU W --> MU- X": ("numu", "cc", "nucleon", "νμ W → μ⁻ X"),
    "NUMUBAR W --> MU+ X": ("numubar", "cc", "nucleon", "ν̄μ W → μ⁺ X"),
    "NUMU N --> MU- P": ("numu", "qe", "neutron", "νμ n → μ⁻ p"), "NUMUBAR P --> MU+ N": ("numubar", "qe", "proton", "ν̄μ p → μ⁺ n"),
    "NUMU E- --> NUMU E-": ("numu", "e", "electron", "νμ e⁻ → νμ e⁻"), "NUMUBAR E- --> NUMUBAR E-": ("numubar", "e", "electron", "ν̄μ e⁻ → ν̄μ e⁻"),
}
# record -> its tables: (the table's name, the reactions of its columns where the table itself does not say them,
# the detector's nuclei where the record names them, a note)
ASIS = "HEPData writes the reaction without the muon; the paper is of charged-current cross sections"
HEPDATA = {
    84484: [("Table 1",), ("Table 2",)], 121301: [("Table 1",), ("Table 2",)], 5994: [("Table 1",), ("Table 2",)],
    4240: [("Table 1",)], 7237: [("Table 1",)], 130941: [("Table 1",), ("Table 2",)], 130963: [("Table 1",)],
    141175: [("Table 1",), ("Table 2",)], 141742: [("Table 1",), ("Table 2",)], 141975: [("Table 1",), ("Table 2",)],
    143176: [("Table 1",)], 157494: [("Table 1",)], 9011: [("Table 1",)], 165895: [("Table 1",), ("Table 2",)],
    169123: [("Table 1",), ("Table 2",)], 177607: [("Table 1",)],
    182030: [("Table 1", ["NUMU DEUT --> MU- X"], "deuterium", "Per nucleon of the deuteron")],
    183068: [("Table 1",), ("Table 2", None, None, ASIS)], 194360: [("Table 1", None, None, ASIS), ("Table 2", None, None, ASIS)],
    246156: [("Table 1",), ("Table 2",)], 252954: [("Table 1",)], 27761: [("Table 1",)], 400486: [("Table 1",), ("Table 2",)],
    767013: [("Table 1",)], 1394549: [("Table 1", None, "iron")],
    1954078: [("sigmaEnu", ["NUMU AR --> MU- X"], "argon")],
    2855783: [("fig_3_top_numu_cross_section", ["NUMU W --> MU- X"], "tungsten"), ("fig_3_top_numubar_cross_section", ["NUMUBAR W --> MU+ X"], "tungsten")],
    5566: [("Table 1",)], 124163: [("Table 1",)], 144819: [("Table 1",)], 170354: [("Table 1",)], 195139: [("Table 1",)], 26520: [("Table 1",)],
    203433: [("Table 3",)], 1329784: [("Table 1", None, "carbon", "Per neutron of the carbon nucleus")],
    246621: [("Table 1",)], 281020: [("Table 1",)], 306084: [("Table 1",)],
}

# Measurements averaged over a spectrum, typed in from the papers' own text (read 2026-12-29), for the neutrinos and
# energies HEPData has no cross section at a stated energy for. Each: the neutrinos it is drawn for, what they were,
# the layer of the page it belongs to, how the value is given, the value, its errors (up and down, added in
# quadrature), one of what, the energy (a mean) or the range, and the paper with the place in it. How it is given:
#   sigma   a cross section, cm2          ratio   divided by the energy, cm2/GeV
#   times   times the prediction: what the paper measured over what it expected, or its own scale factor
# The range is the paper's, except where the neutrinos are from pions and muons decaying at rest: there it is the
# central 68% of the known spectrum (nu_e 12 x^2 (1 - x), nu_mu-bar 2 x^2 (3 - 2 x), x = E/52.83 MeV; nu_mu 29.8 MeV).
AT_REST_E, AT_REST = [0.0202, 0.0430], [0.0260, 0.0436]
ALL = ["nue", "nuebar", "numu", "numubar", "nutau", "nutaubar"]
ICECUBE = "IceCube, Phys.Rev.D 104 (2021) 022001 · arXiv:2011.03560, table of the 68.3% confidence intervals"
AVERAGED = [
    (["nue"], "νe ¹²C → e⁻ ¹²N, ground state", "low", "sigma", 8.9e-42, (0.3e-42, 0.9e-42), None, "C", AT_REST_E, "LSND, Phys.Rev.C 64 (2001) 065501 · arXiv:hep-ex/0105068, abstract"),
    (["nue"], "νe ¹²C → e⁻ ¹²N*, excited states", "low", "sigma", 4.3e-42, (0.4e-42, 0.6e-42), None, "C", AT_REST_E, "LSND, Phys.Rev.C 64 (2001) 065501 · arXiv:hep-ex/0105068, abstract"),
    (["nue"], "νe e⁻ → νe e⁻", "e", "ratio", 10.1e-42, (1.1e-42, 1.0e-42), None, "electron", AT_REST_E, "LSND, Phys.Rev.D 63 (2001) 112001 · arXiv:hep-ex/0101039, abstract"),
    (["nue"], "νe e⁻ → νe e⁻", "e", "sigma", 3.18e-43, (0.48e-43, 0.29e-43), None, "electron", [0.0317], "Allen et al., Phys.Rev.D 47 (1993) 11 · HEPData ins33287, table 1"),
    (["nue", "numu", "numubar"], "ν Ar → ν Ar, νμ, ν̄μ and νe together", "nuc", "times", 2.2 / 1.8, (0.7 / 1.8,), None, "Ar", AT_REST, "COHERENT, Phys.Rev.Lett. 126 (2021) 012002 · arXiv:2003.10630, abstract and table"),
    (["nue"], "νe C → e⁻ X", "cc", "sigma", 1.11e-38, (0.09e-38, 0.18e-38), None, "nucleon", [1.3], "T2K, Phys.Rev.Lett. 113 (2014) 241803 · arXiv:1407.7389, abstract"),
    (["nue"], "νe and ν̄e on Ar together", "cc", "sigma", 6.84e-39, (1.51e-39, 2.33e-39), None, "nucleon", [0.905], "MicroBooNE, Phys.Rev.D 104 (2021) 052002 · arXiv:2101.04228, abstract"),
    (["nue"], "νe and ν̄e on W together", "cc", "ratio", 1.2e-38, (0.8e-38,), (0.7e-38,), "nucleon", [560, 1740], "FASER, Phys.Rev.Lett. 133 (2024) 021802 · arXiv:2403.12520, abstract"),
    (["numu"], "νμ and ν̄μ on W together", "cc", "ratio", 0.5e-38, (0.2e-38,), None, "nucleon", [520, 1760], "FASER, Phys.Rev.Lett. 133 (2024) 021802 · arXiv:2403.12520, abstract"),
    (["nutau", "nutaubar"], "ντ and ν̄τ on water together", "cc", "times", 0.94 / 0.64, (0.20 / 0.64,), None, "nucleon", [3.5, 70], "Super-Kamiokande, Phys.Rev.D 98 (2018) 052006 · arXiv:1711.09436, text"),
    (["numu", "numubar"], "νμ and ν̄μ through the Earth", "cc", "times", 1.30, (0.21, 0.39), (0.19, 0.43), "nucleon", [6.3e3, 9.8e5], "IceCube, Nature 551 (2017) 596 · arXiv:1711.08119, abstract"),
    *((ALL, "all neutrinos through the Earth", "cc", "times", v, (up,), (dn,), "nucleon", span, ICECUBE) for v, up, dn, span in [
        (0.48, 0.49, 0.37, [6e4, 1e5]), (1.50, 1.03, 0.60, [1e5, 2e5]), (0.54, 0.60, 0.35, [2e5, 5e5]), (2.44, 5.10, 1.47, [5e5, 1e7])]),
]


def quad(*parts: float | None) -> float:
    return math.sqrt(sum(x * x for x in parts if x))


def errors(y: dict) -> list:
    """A HEPData value's errors as [+ error, - error, + stat, - stat, + syst, - syst], in the value's own unit."""
    value, got = float(y["value"]), {}
    for e in y.get("errors", []):
        label = (e.get("label") or "").split(",")[0] or "given"
        label = {"stat+syst": "total", "Total uncertainty": "total"}.get(label, label)
        if "asymerror" in e:
            up, dn = (abs(float(e["asymerror"][k])) for k in ("plus", "minus"))
        else:
            s = str(e["symerror"])
            up = dn = float(s[:-1]) * value / 100 if s.endswith("%") else float(s)
        assert label in ("given", "stat", "sys", "total") and label not in got, (label, y)
        got[label] = (up, dn)
    stat = got.get("stat") or (got.get("given") if "sys" in got else None)
    whole = got.get("total") or tuple(quad(*(v[k] for v in got.values())) for k in (0, 1))
    return [*whole, *(stat or (None, None)), *(got.get("sys") or (None, None))]


def hepdata_ref(record: dict, table: str) -> str:
    r = record["record"]
    author = (r.get("first_author") or {}).get("full_name", "").split(",")[0]
    one = [c for c in r["collaborations"] if re.fullmatch(r"\w+", c)]           # a collaboration with a name of one word; else the first author
    who = one[0] if one else author + " et al."
    name = table.lower() if table.startswith("Table ") else f"table “{table}”"
    return f"{who}, {r['journal_info']} · HEPData ins{r['inspire_id']}, {name}"


def hepdata_table(raw: Path, ins: int, name: str, columns: list | None = None, target: str | None = None, note: str | None = None) -> list[dict]:
    """One table of one record: a set for each of its columns that holds a cross section."""
    record = json.loads((raw / "hepdata" / f"ins{ins}.json").read_text())
    table = json.loads((raw / "hepdata" / f"ins{ins}" / (re.sub(r"[^A-Za-z0-9]+", "_", name) + ".json")).read_text())
    columns = columns or [q["value"] for q in table["qualifiers"]["RE"]]
    heads = [h["name"] for h in table["headers"]]
    sets = []
    for j, reaction in enumerate(columns):
        assert len(heads) in (2, 1 + len(table["values"][0]["y"])), (ins, name)
        given, scale = UNITS[heads[1 + j] if len(heads) > 2 else heads[1]]         # one head may stand for all the columns
        nu, kind, per, printed = REACTIONS[reaction]
        points = []
        for row in table["values"]:
            x, y = row["x"][0], row["y"][j]
            ends = [float(x[k]) for k in ("low", "high")] if "low" in x else [float(x["value"])] * 2
            e = float(x["value"]) if "value" in x else (ends[0] + ends[1]) / 2
            assert ends[0] <= e <= ends[1] and float(y["value"]) > 0, (ins, name, row)
            points.append([e, *ends, float(y["value"]) * scale, *(v if v is None else v * scale for v in errors(y))])
        sets.append({"nu": nu, "kind": kind, "per": per, "target": target, "given": given, "reaction": printed, "note": note,
                     "ref": hepdata_ref(record, name), "points": sorted(points)})
    return sets


# ---- the calculation of Cooper-Sarkar, Mertsch and Sarkar ----

def member(archive: Path, name: str) -> str:
    """One file's text out of a paper's source, read from the archive without unpacking it."""
    with tarfile.open(archive) as tar:
        return tar.extractfile(name).read().decode()


def csms(raw: Path) -> dict:
    """The two tables of arXiv:1106.3723 (JHEP 08 (2011) 042): for neutrinos and for antineutrinos, the charged- and
    the neutral-current cross section on an isoscalar nucleon in pb at 31 energies, each with its uncertainty in
    percent upwards and downwards (downwards without and with the paper's "member 9", which lets the gluon density
    go negative). Kept: the energies in GeV, the cross sections in cm2, and the uncertainties up and down, the
    downward one without member 9."""
    tex = member(raw / "arxiv" / "1106.3723v2.tar.gz", "nuxsec.tex")
    out = {}
    for label, key in (("\\label{tbl:nuHERA}", "nu"), ("\\label{tbl:nubarHERA}", "nubar")):
        body = tex[tex.rindex("\\begin{tabular}", 0, tex.index(label)):tex.index(label)]
        assert "$\\sigma_{\\text{CC}} [ \\text{pb} ]$" in body and "$\\sigma_{\\text{NC}} [ \\text{pb} ]$" in body and "(w/o mem. 9)" in body
        rows = []
        for line in body.split("\\hline")[3].split("\\\\"):
            cells = [c.strip() for c in re.sub(r"\\hspace\{[^}]*\}", "", line).split("&")]
            if len(cells) < 17:
                continue
            power = re.fullmatch(r"\$(\d+)\s*\\times\s*10\^\{?(\d+)\}?\$", cells[0])
            energy = float(power.group(1)) * 10 ** int(power.group(2)) if power else float(cells[0])
            number = lambda whole, part: float(whole + ("." + part if part else ""))
            barn = lambda pb: float(f"{pb * 1e-36:.6g}")
            rows.append([energy, barn(number(cells[1], cells[2])), float(cells[3]), -float(cells[5]),
                         barn(number(cells[9], cells[10])), float(cells[11]), -float(cells[13])])
        assert len(rows) == 31 and rows[0][0] == 50 and rows[-1][0] == 5e11 and all(a[0] < b[0] and a[1] < b[1] and a[4] < b[4] for a, b in zip(rows, rows[1:]))
        out[key] = rows
    return out


# ---- GENIE ----

# The energies the page keeps GENIE's cross sections at, GeV: 50 in a decade from 100 MeV. Below 100 MeV the page
# does not draw GENIE; the file's last knot, at 1000 GeV, is left out because on every nucleus the deep-inelastic
# cross sections there are a fraction of what they are one knot below (on argon a fourteenth).
GRID = [float(f"{0.1 * 10 ** (k / 50):.6g}") for k in range(199)]
SPLINE = re.compile(r'<spline name="genie::(\w+)/([^/]+)/nu:(-?\d+);tgt:(\d+);(.*?)" nknots="(\d+)"')
KNOT = re.compile(r"<E>\s*(\S+)\s*</E>\s*<xsec>\s*(\S+)\s*</xsec>")
PROCESS = re.compile(r"proc:Weak\[([^\]]+)\],(\w+)")
NUS = {"12": "nue", "-12": "nuebar", "14": "numu", "-14": "numubar", "16": "nutau", "-16": "nutaubar"}


def kind(model: str, rest: str) -> str:
    """Which of the page's kinds one of GENIE's splines is added to: cc or nc, then qe (quasi-elastic; for nc,
    elastic), mec (off two nucleons at once), res (a resonance), dis (deep inelastic, charm included), coh (a pion made
    off the whole nucleus, and diffractive) or other (quasi-elastic to a charmed baryon or a hyperon); and e: for what
    happens to an electron, kept as GENIE names it."""
    current, process = PROCESS.search(rest).groups()
    if process in ("NuEEL", "IMD", "IMDAnh"):
        return "e:" + process
    current = current.lower()
    assert current in ("cc", "nc"), rest
    if process == "QES":
        return current + (":other" if "charm" in rest or model == "PaisQELLambdaPXSec" else ":qe")
    return current + ":" + {"MEC": "mec", "RES": "res", "DIS": "dis", "COH": "coh", "DFR": "coh"}[process]


def at(knots: list, energy: float) -> float:
    """A spline between its knots: a straight line in the logarithms, or in the values where one end is zero (below
    a threshold). GENIE itself draws a smooth curve through them."""
    for (ea, sa), (eb, sb) in zip(knots, knots[1:]):
        if energy <= eb:
            if sa > 0 and sb > 0:
                return math.exp(math.log(sa) + math.log(energy / ea) / math.log(eb / ea) * math.log(sb / sa))
            return sa + (energy - ea) / (eb - ea) * (sb - sa)
    raise ValueError(energy)


def genie(raw: Path, atoms: set) -> dict:
    """GENIE's splines for the nuclei given as (symbol, Z, A), for the three neutrinos and their antineutrinos: for each
    kind of interaction the sum of its splines at the energies of GRID, in GENIE's own unit, GeV^-2 for one atom."""
    target = {str(1000000000 + z * 10000 + a * 10): f"{sym}{a}" for sym, z, a in atoms}
    splines, models, tune, knots = {}, {}, None, None
    with gzip.open(raw / "genie" / "gxspl-NUbig.xml.gz", "rt", encoding="latin-1") as f:
        for line in f:
            if "<knot>" in line:
                if knots is not None:
                    e, xsec = KNOT.search(line).groups()
                    knots.append((float(e), float(xsec)))
            elif "<spline" in line:
                model, config, nu, tgt, rest, n = SPLINE.search(line).groups()
                knots = None
                if tgt in target and nu in NUS:
                    assert n == "250", line
                    k = kind(model, rest)
                    models.setdefault(k, set()).add(f"{model}/{config}")
                    knots = []
                    splines.setdefault((target[tgt], NUS[nu], k), []).append(knots)
            elif "<genie_tune" in line:
                assert tune is None
                tune = re.search(r'name="([^"]+)"', line).group(1)
    assert tune == "AR23_20i_00_000" and {t for t, _, _ in splines} == set(target.values()), (tune, target)
    out = {}
    for (atom, nu, k), group in sorted(splines.items()):
        assert all(len(s) == 250 and s[0][0] == 0.01 and s[-1][0] == 1000 for s in group), (atom, nu, k)
        out.setdefault(atom, {}).setdefault(nu, {})[k] = [float(f"{sum(at(s, e) for s in group):.5g}") for e in GRID]
    return {"tune": tune, "release": "3.6.0", "E": GRID, "models": {k: sorted(v) for k, v in sorted(models.items())}, "atoms": out}


# ---- MARLEY ----

def marley(raw: Path, nuclear: Path, mass: dict) -> dict:
    """MARLEY's table for nu_e 40Ar -> e- 40K*: after a line that names the process and the target, one line a level
    of 40K: its excitation energy in MeV, the strength B, 0 for a Fermi and 1 for a Gamow-Teller transition, and (not
    kept) the strength's uncertainty. With it the atomic masses the cross section needs, GeV, from the nuclear
    database's binding energies: Z hydrogen atoms and N neutrons less the binding energy, the hydrogen atom taken as
    a proton and an electron (its own binding, 13.6 eV, left out); and the daughter's from the Q-value of the decay."""
    name = "ve40ArCC_Bhattacharya1998.react"
    lines = [l.split() for l in (raw / "marley" / name).read_text().splitlines() if l.strip() and not l.startswith("#")]
    assert lines[0] == ["0", "1000180400", "0"], lines[0]
    levels = [[float(ex), float(b), int(t)] for ex, b, t, *_ in lines[1:]]
    assert len(levels) == 98 and all(t in (0, 1) and b > 0 for _, b, t in levels) and levels == sorted(levels) and sum(t == 0 for *_, t in levels) == 1
    con = sqlite3.connect(f"file:{nuclear}?mode=ro", uri=True)
    value = lambda quantity: con.execute("SELECT value FROM nuclide_value WHERE nuclide_id = 18040 AND quantity = ? AND unit = 'keV'", (quantity,)).fetchone()[0]
    atom = 18 * (mass["p"] + mass["e"]) + 22 * mass["n"] - 40 * value("bindingEnergy") * 1e-6
    return {"file": name, "z": 18, "a": 40, "sym": "Ar", "mass": float(f"{atom:.11g}"), "daughter": float(f"{atom - value('qValues.betaMinus') * 1e-6:.11g}"),
            "radius": 1.2, "levels": levels}


def main(raw: Path, book: Path, nuclear: Path, apps: Path) -> None:
    sets = []
    for ins, tables in HEPDATA.items():
        for table in tables:
            sets += hepdata_table(raw, ins, *table)
    for s in sets:
        assert all(r[3] > 0 and r[4] >= 0 and r[5] >= 0 for r in s["points"]), s["ref"]

    pdg = sqlite3.connect(f"file:{book}?mode=ro", uri=True)
    value = lambda entry: pdg.execute("""SELECT d.value FROM pdgid i JOIN pdgdata d ON d.pdgid_id = i.id
        WHERE i.pdgid = ? AND d.edition = '2026' ORDER BY d.in_summary_table DESC, d.sort LIMIT 1""", (entry,)).fetchone()[0]
    got = {name: float(f"{value(entry) * scale:.12g}") for name, (entry, scale) in BOOK.items()}
    constants = {
        "GF": GF, "hbarc": HBARC, "hbarc2": HBARC2, "alpha": ALPHA, "avogadro": AVOGADRO, "amu": AMU, "Vud": VUD,
        "gLV": G_LV, "gLA": G_LA, "sin2": SIN2_0, "MV2": MV2, "MA": MA, "radiativeTo": RADIATIVE_TO, "helm": HELM_S,
        "mass": {k: got[k] for k in ("e", "mu", "tau", "p", "n", "pi", "W", "Z")}, "widthW": got["W_width"], "WtoMuNu": got["W_to_mu_nu"],
        "gA": got["lambda"], "xi": float(f"{got['mu_p'] - 1 - got['mu_n']:.9g}"),
    }

    con = sqlite3.connect(apps)
    density = dict(con.execute("SELECT name, density FROM stopping_power_material"))
    weight = dict(con.execute("SELECT symbol, weight FROM stopping_power_atom"))
    with open(raw / "radii" / "charge_radii.csv", newline="") as f:
        radius = {(int(r["z"]), int(r["a"])): float(r["radius_val"]) for r in csv.DictReader(f) if r["radius_val"]}
    materials = [{"key": key, "name": name, "density": density[material],
                  "atoms": [{"sym": sym, "z": z, "count": count, "a": a, "weight": weight[sym], "radius": radius[z, a] if z > 1 else None}
                            for sym, z, count, a in atoms]} for key, (name, material, atoms) in MATERIALS.items()]

    con.executescript(SCHEMA)
    con.executemany("INSERT INTO neutrino_xs_set (nu, kind, per, target, given, reaction, note, ref, n, points) VALUES (?,?,?,?,?,?,?,?,?,?)", [
        (s["nu"], s["kind"], s["per"], s["target"], s["given"], s["reaction"], s["note"], s["ref"], len(s["points"]),
         json.dumps([[x if x is None else float(f"{x:.9g}") for x in r] for r in s["points"]], separators=(",", ":"))) for s in sets])
    info = {"constants": constants, "deep": csms(raw), "materials": materials,
            "genie": genie(raw, {(sym, z, a) for _, _, atoms in MATERIALS.values() for sym, z, _, a in atoms}),
            "marley": marley(raw, nuclear, constants["mass"]),
            "averaged": [{"nus": nus, "reaction": what, "layer": layer, "given": given, "value": float(f"{v:.6g}"), "up": float(f"{quad(*up):.6g}"),
                          "dn": float(f"{quad(*(dn or up)):.6g}"), "per": per, "E": e, "ref": ref} for nus, what, layer, given, v, up, dn, per, e, ref in AVERAGED],
            "sets": len(sets), "points": sum(len(s["points"]) for s in sets)}
    con.executemany("INSERT INTO neutrino_xs_info VALUES (?,?)", [(k, json.dumps(v, ensure_ascii=False)) for k, v in info.items()])
    con.commit()
    by = {}
    for s in sets:
        by[s["nu"], s["kind"]] = by.get((s["nu"], s["kind"]), 0) + len(s["points"])
    print(f"neutrino-cross-sections: {len(sets)} sets, {info['points']} points of {len(HEPDATA)} records: {by}; "
          f"GENIE {info['genie']['tune']} on {', '.join(info['genie']['atoms'])}; MARLEY's {len(info['marley']['levels'])} levels")


if __name__ == "__main__":
    main(*(Path(arg) for arg in sys.argv[1:5]))
