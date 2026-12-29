"""Numbers as text, the way each source writes them."""
import json
import math
import re
from decimal import Decimal
from itertools import groupby

SUPER = str.maketrans("-0123456789", "⁻⁰¹²³⁴⁵⁶⁷⁸⁹")


def SUPER_A(a: int) -> str:
    """A mass number raised: 235 is ²³⁵."""
    return str(a).translate(SUPER)

UNITS = {
    "Y": "y", "D": "d", "H": "h", "M": "min", "S": "s", "MS": "ms", "US": "µs", "NS": "ns", "PS": "ps",
    "FS": "fs", "AS": "as", "EV": "eV", "KEV": "keV", "MEV": "MeV", "us": "µs", "m": "min",
}
QUALIFIER = {"LT": "< ", "GT": "> ", "LE": "≤ ", "GE": "≥ ", "AP": "≈ "}
NOTE = {"CA": " (calculated)", "SY": " (from systematics)"}


def number(v: float) -> str:
    """A float without noise: 30.007, 2.34 × 10²⁴."""
    if v == 0 or 1e-4 <= abs(v) < 1e6:
        return format(v, ".10g")
    mantissa, exponent = format(v, ".9e").split("e")
    mantissa = mantissa.rstrip("0").rstrip(".")
    return (mantissa + " × " if mantissa != "1" else "") + "10" + str(int(exponent)).translate(SUPER)


def plain(v: float) -> str:
    """A float written out, without noise and without an exponent: 0.00000003."""
    s = format(v, ".10g")
    return format(Decimal(s), "f") if "e" in s else s


def plus_minus(value: float | None, unc: float | None = None, unit: str = "") -> str:
    """An ENDF value with its uncertainty, where 0 means none is given: 0.0618832 ± 0.000309416,
    (9.49252 ± 0.00284) × 10⁸ s."""
    if value is None:
        return ""
    scale, power = 1.0, ""
    if value and not 1e-4 <= abs(value) < 1e6:
        exponent = math.floor(math.log10(abs(value)))
        scale, power = 10.0 ** exponent, " × 10" + str(exponent).translate(SUPER)
    v = plain(value / scale)
    if unc:
        v = f"{v} ± {plain(unc / scale)}"
    if power:
        v = (f"({v})" if unc else v) + power
    return f"{v} {unit}".strip()


# a year of 365.25 days, which is how the ENDF decay files turned ENSDF's years into seconds
SECONDS = [("y", 31557600.0), ("d", 86400.0), ("h", 3600.0), ("min", 60.0), ("s", 1.0), ("ms", 1e-3), ("µs", 1e-6),
           ("ns", 1e-9), ("ps", 1e-12), ("fs", 1e-15), ("as", 1e-18)]


def in_units(seconds: float | None, unc: float | None = None) -> str:
    """A time given in seconds, in the unit that suits it, rounded to six figures (its uncertainty to three):
    949252600 ± 2840184 is 30.08 ± 0.09 y. Empty where seconds suit it, from 1 s up to a minute."""
    if not seconds:
        return ""
    unit, size = next((u for u in SECONDS if seconds >= u[1]), SECONDS[-1])
    if unit == "s":
        return ""
    rounded = lambda x, figures: float(format(x / size, f".{figures}g"))
    return plus_minus(rounded(seconds, 6), unc and rounded(unc, 3), unit)


def endf_mode(rtyp: float) -> str:
    """ENDF's decay type in symbols, one digit per step: 1 is β⁻, 1.5 β⁻n, 1.55 β⁻2n, 2 ε+β⁺, 2.7 εp, 3 IT."""
    digits = format(rtyp, ".6g").replace(".", "")
    if digits == "2":
        return "ε+β⁺"
    names = {"1": "β⁻", "2": "ε", "3": "IT", "4": "α", "5": "n", "6": "SF", "7": "p"}
    counted = ((d, len(list(g))) for d, g in groupby(digits))
    return "".join((str(n) if n > 1 else "") + names.get(d, "?") for d, n in counted)


def spin_parity(spin: float | None, parity: int | None) -> str:
    """ENDF's spin and parity as J and a sign: (3.5, 1) is 7/2+."""
    if spin is None:
        return ""
    j = str(int(spin)) if spin == int(spin) else f"{int(2 * spin)}/2"
    return j + {1: "+", -1: "-"}.get(parity, "")


def ensdf(text: str | None, unc: str | None = None) -> str:
    """ENSDF's value and uncertainty fields: ('661.657', '3') is 661.657(3); ('0.5', 'LT') is < 0.5."""
    if not text:
        return ""
    if m := re.fullmatch(r"(.+?)E([+-]?\d+)", text):       # 1.248E+9 with 3 is 1.248(3) × 10⁹
        return f"{ensdf(m.group(1), unc)} × 10{str(int(m.group(2))).translate(SUPER)}"
    if not unc:
        return text
    if unc in QUALIFIER:
        return QUALIFIER[unc] + text
    if unc in NOTE:
        return text + NOTE[unc]
    return f"{text}({unc.replace('-', '−')})"


def ensdf_half_life(text: str | None, unc: str | None = None) -> str:
    """('30.08 Y', '9') is 30.08(9) y."""
    if not text:
        return ""
    if text == "STABLE":
        return "stable"
    parts = text.split()
    if len(parts) != 2:
        return text
    return f"{ensdf(parts[0], unc)} {UNITS.get(parts[1], parts[1])}"


def nds(text: str | None) -> str:
    """NuDat's Nuclear Data Sheets style: '1175.63 17' is 1175.63(17)."""
    if not text:
        return ""
    parts = text.split()
    return ensdf(parts[0], parts[1]) if len(parts) == 2 else ensdf(text)


def with_uncertainty(value: float | None, unc_json: str | None, unit: str = "") -> str:
    """A NuDat value with its uncertainty record: 30.007 ± 0.023 y, > 2.34 × 10²⁴ y, ≈ 5 %."""
    if value is None:
        return ""
    u = json.loads(unc_json) if unc_json else {}
    kind = u.get("type")
    hi, lo = (u.get("value"),) * 2 if kind == "symmetric" else (u.get("upperLimit"), u.get("lowerLimit"))
    scale, power = 1.0, ""
    if kind in ("symmetric", "asymmetric") and hi and value and not 1e-4 <= abs(value) < 1e6:
        exponent = math.floor(math.log10(abs(value)))        # (4.4632301 ± 0.0052223) × 10⁹
        scale, power = 10.0 ** exponent, " × 10" + str(exponent).translate(SUPER)
    v = number(value / scale) if power else number(value)
    if kind in ("symmetric", "asymmetric") and hi:
        part = lambda x: format(x / scale, ".5g") if power else number(x)
        v = f"{v} ± {part(hi)}" if hi == lo else f"{v} +{part(hi)} −{part(lo)}"
        v = f"({v}){power}" if power else v
    elif kind == "limit":
        sign = {("upper", False): "<", ("upper", True): "≤", ("lower", False): ">", ("lower", True): "≥"}
        v = f"{sign[u['limitType'], bool(u.get('isInclusive'))]} {v}"
    elif kind == "approximation":
        v = f"≈ {v}"
    unit = UNITS.get(unit, unit)
    return f"{v} {unit}".strip()


def pdg(display: str, power: int, percent: int, unit: str) -> str:
    """The PDG's display value: ('63.56+-0.11', -2, 1, '') is (63.56 ± 0.11) %."""
    if m := re.fullmatch(r"\((.+)\)E(-?\d+)", display):         # (1637+-4)E-3 with -12 is (1637 ± 4) × 10⁻¹⁵
        display, extra = m.group(1), int(m.group(2))
        power, tail = (power, extra) if percent else (power + extra, 0)
    else:
        tail = 0
    v = re.sub(r"E(-?\d+)$", lambda m: " × 10" + m.group(1).translate(SUPER), display.replace("+-", " ± "))
    grouped = f"({v})" if re.search(r"[±+]|\d-", v) else v
    if percent:
        v = grouped + (" × 10" + str(tail).translate(SUPER) if tail else "") + " %"
    elif power:
        v = grouped + " × 10" + str(power).translate(SUPER)
    return f"{v} {unit}".strip()


def pdg_name(text: str) -> str:
    """The PDG's plain-text names, with its arrows and charge pairs as symbols."""
    return text.replace("-->", "→").replace("+-", "±")


def mode(m: str | None) -> str:
    """A decay mode in symbols: B- is β⁻, EC+B+ is ε+β⁺, a and A are α, B-N is β⁻n."""
    if not m:
        return ""
    if m in ("a", "A"):
        return "α"
    if m in ("f", "SF"):
        return "SF"
    out = m.replace("EC", "ε").replace("B-", "β⁻").replace("B+", "β⁺")
    head = re.match(r"^(?:2?(?:ε|β⁻|β⁺)\+?)+", out)
    if head:                              # what follows a beta decay: delayed particles, in lower case
        rest = out[head.end():]
        out = head.group(0) + {"A": "α"}.get(rest, rest.lower())
    return out


# ENDF's reaction numbers (MT) for a neutron, by what comes out: appendix B of the ENDF-6 formats manual
OUT = {
    11: "2nd", 16: "2n", 17: "3n", 22: "nα", 23: "n3α", 24: "2nα", 25: "3nα", 28: "np", 29: "n2α", 30: "2n2α", 32: "nd",
    33: "nt", 34: "n³He", 35: "nd2α", 36: "nt2α", 37: "4n", 41: "2np", 42: "3np", 44: "n2p", 45: "npα", 102: "γ",
    103: "p", 104: "d", 105: "t", 106: "³He", 107: "α", 108: "2α", 109: "3α", 111: "2p", 112: "pα", 113: "t2α",
    114: "d2α", 115: "pd", 116: "pt", 117: "dα", 152: "5n", 153: "6n", 154: "2nt", 155: "tα", 156: "4np", 157: "3nd",
    158: "ndα", 159: "2npα", 160: "7n", 161: "8n", 162: "5np", 163: "6np", 164: "7np", 165: "4nα", 166: "5nα",
    167: "6nα", 168: "7nα", 169: "4nd", 170: "5nd", 171: "6nd", 172: "3nt", 173: "4nt", 174: "5nt", 175: "6nt",
    176: "2n³He", 177: "3n³He", 178: "4n³He", 179: "3n2p", 180: "3n2α", 181: "3npα", 182: "dt", 183: "npd",
    184: "npt", 185: "ndt", 186: "np³He", 187: "nd³He", 188: "nt³He", 189: "ntα", 190: "2n2p", 191: "p³He",
    192: "d³He", 193: "³Heα", 194: "4n2p", 195: "4n2α", 196: "4npα", 197: "3p", 198: "n3p", 199: "3n2pα", 200: "5n2p",
}
WHOLE = {
    1: "total", 2: "elastic scattering", 3: "everything but elastic scattering", 4: "inelastic scattering (n,n′)",
    5: "reactions not listed separately", 18: "fission", 19: "fission at once (n,f)", 20: "fission after a neutron (n,nf)",
    21: "fission after two neutrons (n,2nf)", 38: "fission after three neutrons (n,3nf)",
    101: "absorption: no neutron out, no fission", 102: "capture (n,γ)",
    203: "protons made, by any reaction", 204: "deuterons made, by any reaction", 205: "tritons made, by any reaction",
    206: "³He made, by any reaction", 207: "α particles made, by any reaction",
}
TO_LEVELS = {50: "n′", 600: "p", 650: "d", 700: "t", 750: "³He", 800: "α"}         # 50 + k, 600 + k ...: leaving level k


def reaction(mt: int) -> str:
    """An ENDF reaction number in words and symbols: 102 is capture (n,γ), 16 (n,2n), 53 (n,n′) to level 3,
    600 (n,p) to the ground state, 849 (n,α) to the continuum."""
    if mt in WHOLE:
        return WHOLE[mt]
    if mt in OUT:
        return f"(n,{OUT[mt]})"
    for base, particle in TO_LEVELS.items():
        if base <= mt <= base + 49 and mt != 50:
            k = mt - base
            where = "the continuum" if k == (41 if base == 50 else 49) else "the ground state" if k == 0 else f"level {k}"
            return f"(n,{particle}) to {where}"
    return f"reaction {mt}"


# ---- the PDG's plain-text names, typeset ----
# The same steps as `pretty` in apps/pdg-history/core.js, which has long been read against the Review; tests/test_fmt.py
# holds the two together over every name of the 2026 edition.

GREEK = dict(zip(
    "Upsilon Lambda Sigma Delta Omega Gamma Theta Xi Pi Psi Phi alpha beta gamma delta epsilon zeta eta theta kappa lambda mu nu xi pi rho sigma tau phi chi psi omega".split(),
    "ΥΛΣΔΩΓΘΞΠΨΦαβγδεζηθκλμνξπρστφχψω"))
GREEK_NAME = re.compile(r"(?<![A-Za-z])(" + "|".join(sorted(GREEK, key=len, reverse=True)) + r")(?=bar(?![a-z])|(?![a-z]))")
CAPITALS = {"HFLAV", "CODATA", "ATLAS", "LHCB", "CKM", "PMNS", "CPT", "QCD", "QED", "LEP", "SLC", "SUSY"}
A, G = re.ASCII, "A-Za-zΑ-ω"


def pdg_html(text: str) -> str:
    """'K+ --> pi0 mu+ nu_mu' as HTML with Greek letters, raised charges, lowered indices and barred antiparticles."""
    s = (text or "").replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
    s = s.replace("±", "+-").replace("→", "--&gt;")                 # as pdg_name leaves them
    s = re.sub(r"``|''", '"', s.replace("hboxbgroup", "").replace("egroup", ""))
    s = re.sub(r"\s*--&gt;\s*", " → ", s)
    s = re.sub(r"\b[A-Z]{4,}\b", lambda m: m[0] if m[0] in CAPITALS else m[0].lower(), s, flags=A)
    s = re.sub(r"\b(OF|ON|IN|THE|AND|FOR|TO|WITH|FROM|BY|AT|PER|NOT)\b", lambda m: m[0].lower(), s, flags=A)
    s = re.sub(r"\bG\(", "Γ(", s, flags=A)
    s = re.sub(r"\bDelta\(m\)", "Δm", re.sub(r"\bDeltam(?=bar)", "Δm", re.sub(r"\bDeltam(ass)?\b", "Δm", s, flags=A), flags=A), flags=A)
    s = GREEK_NAME.sub(lambda m: GREEK[m[1]], s)
    for kaon in (r"\bK\(([LS])\)0", r"\bK0([LS])\b", r"\bK([LS])0\b"):
        s = re.sub(kaon, r"K<sup>0</sup><sub>\1</sub>", s, flags=A)
    s = re.sub(r"ν\((e|μ|τ)\)", r"ν<sub>\1</sub>", s)
    s = re.sub(r"(θ|Δm)\((\d\d)\)", r"\1<sub>\2</sub>", s, flags=A)
    s = re.sub(rf"([{G}])bar(?![a-z])", r'<span class="bar">\1</span>', s)
    s = re.sub(rf"\*\*\(?(-?[\d/]+|[{G}]+)\)?", lambda m: f"<sup>{m[1].replace('-', '−', 1)}</sup>", s, flags=A)
    s = re.sub(rf"([{G}])\*(?=[(\s+\-0,)/]|$)", r"\1<sup>*</sup>", s)
    s = re.sub(r"\^\{([^}]*)\}", r"<sup>\1</sup>", s)
    s = re.sub(r"\^(\*+|'+|[A-Za-z0-9]+)", lambda m: f"<sup>{m[1].replace(chr(39), '′')}</sup>", s)
    s = re.sub(rf"(</span>|[{G}])_\{{([^}}]*)\}}", r"\1<sub>\2</sub>", s)

    def lowered(m):
        z = re.fullmatch(r"([a-z]+)0", m[2])
        return f"{m[1]}<sub>{z[1]}</sub><sup>0</sup>" if z and re.fullmatch("[BDΞΣΛΩT]", m[1]) else f"{m[1]}<sub>{m[2]}</sub>"

    s = re.sub(rf"(</span>|</sup>|[{G}])_([A-Za-z0-9Α-ω]+)", lowered, s)
    s = s.replace("()", "").replace("'", "′")

    def charge(m):
        if m[2] == "-" and re.search(r"[a-z)]$", m[1]) and re.match(r"[a-z(]", m.string[m.end():]):
            return m[0]                                               # a minus sign in a formula
        return f"{m[1]}<sup>{m[2].replace('+-', '±', 1).replace('-+', '∓', 1).replace('-', '−')}</sup>"

    s = re.sub(rf"([{G})]|</su[bp]>|</span>)(\+-|-\+|\+\+|--|\+|-|0)(?=$|[\s,)/\]]|<)", charge, s)
    s = re.sub(r"<sub>([^<]*)</sub><sup>([^<]*)</sup>", r'<span class="ss"><sup>\2</sup><sub>\1</sub></span>', s.replace("</sup><sup>", ""))
    return re.sub(r"\s+", " ", s).strip()
