"""A material of a reader's own, from formulas, a density and a state: the same row a material of the PDG's has, so that
its page is worked out the same way (materials.worked). Nothing of it is kept here: the whole recipe is in the page's
address, and the reader's browser remembers the ones they save (static/own.js).

A recipe is a formula, or formulas with their shares of the mass joined by a plus: "CsI", "Sn 63 + Pb 37". The
Stopping Power app reads the same (apps/stopping-power/core.js, `formula` and `custom`, whose rules these are), and so
does Shielding."""
import math
import re
from functools import lru_cache
from urllib.parse import urlencode

from . import passage
from .data import APPDATA, connect

# Mean excitation energies of atoms bound in a compound, eV: ICRU Report 37, table 5.1, as GMS Appendix A cites it. Any
# other element has 1.13 times its own.
IN_GAS = {1: 19.2, 6: 70.0, 7: 82.0, 8: 97.0}
CONDENSED = {1: 19.2, 6: 81.0, 7: 82.0, 8: 106.0, 9: 112.0, 17: 180.0}
STATES = ("solid", "liquid", "gas")
LONGEST, MOST = 200, 12           # characters of a recipe and of its parts; elements in it: more takes the server too long


class Unreadable(ValueError):
    """What is wrong with a recipe, said to the reader."""


class Busy(Exception):
    """Too many new recipes at once (materials.own_material), said to the reader."""


@lru_cache
def atoms() -> dict[str, tuple[int, float, float]]:
    """Symbol -> Z, atomic weight, mean excitation energy (eV)."""
    con = connect(APPDATA)
    out = {r["symbol"]: (r["z"], r["weight"], r["i_ev"]) for r in con.execute("SELECT z, symbol, weight, i_ev FROM stopping_power_atom")}
    con.close()
    return out


def formula(text: str) -> dict[str, float]:
    """"Ca(OH)2" as {"Ca": 1, "O": 2, "H": 2}."""
    tokens = re.findall(r"([A-Z][a-z]?)|(\()|(\))|(\d+(?:\.\d+)?)|(.)", text)
    stack: list[dict[str, float]] = [{}]
    last = None                       # what a number would multiply
    for symbol, opens, closes, number, other in tokens:
        if other or number and last is None:
            raise Unreadable(f"“{text}” cannot be read as a formula.")
        if number:
            for k in last:
                stack[-1][k] += last[k] * (float(number) - 1)
            last = None
            continue
        if opens:
            stack.append({})
            last = None
            continue
        if closes:
            if len(stack) == 1:
                raise Unreadable(f"“{text}” has a “)” with no “(” before it.")
            last = stack.pop()
        else:
            if symbol not in atoms():
                raise Unreadable(f"“{symbol}” in “{text}” is not the symbol of an element.")
            last = {symbol: 1.0}
        for k, n in last.items():
            stack[-1][k] = stack[-1].get(k, 0) + n
    if len(stack) > 1:
        raise Unreadable(f"“{text}” has a “(” that is not closed.")
    if not stack[0] or any(not 0 < n < 1e6 for n in stack[0].values()):
        raise Unreadable("Give a formula such as H2O." if not stack[0] else f"“{text}” cannot be read as a formula.")
    return stack[0]


def recipe(made: str) -> list[tuple[str, float]]:
    """"Sn 63 + Pb 37" as [("Sn", 63), ("Pb", 37)]. A line's end parts formulas too."""
    if len(made) > LONGEST:
        raise Unreadable(f"A recipe can have {LONGEST} characters.")
    out = []
    for part in filter(None, (p.strip() for p in re.split(r"[+\n]", made))):
        m = re.fullmatch(r"(\S+)(?:\s+(\d+(?:\.\d+)?|\.\d+)\s*%?)?", part)
        if not m or m[2] and not float(m[2]) > 0:
            raise Unreadable(f"“{part}” cannot be read. Write a formula, or parts by mass such as Sn 63 + Pb 37.")
        out.append((m[1], float(m[2]) if m[2] else None))
    if not out:
        raise Unreadable("Give a formula such as H2O.")
    if len(out) > 1 and any(s is None for _, s in out):
        raise Unreadable("Give each formula its share of the mass, such as Sn 63 + Pb 37.")
    return [(f, s or 1.0) for f, s in out]


def number(text: str, what: str, most: float) -> float:
    try:
        v = float(text.strip().replace(",", "."))
    except ValueError:
        v = math.nan
    if not 0 < v <= most:
        raise Unreadable(f"Give {what}, up to {most:g}.")
    return v


def compose(made: str, density: str, state: str = "solid", i: str = "", name: str = "") -> dict:
    """The material as materials.materials() has the PDG's, and `recipe`: the five things it was made from, as text."""
    rows = recipe(made)
    rho = number(density, "the density in g/cm³", 100)
    given = number(i, "the mean excitation energy in eV", 2000) if i.strip() else None
    state = state if state in STATES else "solid"
    whole = sum(s for _, s in rows)
    mass: dict[str, float] = {}
    for f, share in rows:
        counts = formula(f)
        weight = sum(n * atoms()[k][1] for k, n in counts.items())
        for k, n in counts.items():
            mass[k] = mass.get(k, 0) + share / whole * n * atoms()[k][1] / weight
    if len(mass) > MOST:
        raise Unreadable(f"A material can have {MOST} elements.")
    parts = [{"z": atoms()[k][0], "atoms": w / atoms()[k][1], "w": w, "a": atoms()[k][1]} for k, w in mass.items()]
    z_over_a = sum(p["w"] * p["z"] / p["a"] for p in parts)
    # Bragg's rule, as ICRU Report 37 extends it to atoms that are bound
    bound = IN_GAS if state == "gas" else CONDENSED
    one = len(mass) == 1
    rule = math.exp(sum(w * atoms()[k][0] / atoms()[k][1] * math.log(atoms()[k][2] if one else bound.get(atoms()[k][0], 1.13 * atoms()[k][2])) for k, w in mass.items()) / z_over_a)
    text = " + ".join(f"{f} {s:g}" for f, s in rows) if len(rows) > 1 else rows[0][0]
    name = " ".join(name.split())[:60]
    m = {"id": None, "name": "own", "title": name or " + ".join(f for f, _ in rows), "formula": text, "kind": "own", "state": state, "parts": parts,
         "z": parts[0]["z"] if one else None, "z_over_a": z_over_a, "density": rho, "density_fit": rho, "i_ev": given or rule, "cbar": 0, "minimum": None, "critical": None,
         "recipe": {"made": text, "density": f"{rho:g}", "state": state, "i": f"{given:g}" if given else "", "name": name}}
    m["fit"] = passage.fitted(m)
    return m


def query(r: dict) -> str:
    """A recipe as the end of an address."""
    return urlencode({k: v for k, v in r.items() if v})
