"""Numbers as text, the way each source writes them."""
import json
import math
import re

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
