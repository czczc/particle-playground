"""How the neutrinos and the quarks mix, as their pages and Reactor Antineutrinos have it.

The neutrinos' parameters are in the PDG's file. The quarks' matrix is not: its numbers are copied from the 2026
review "CKM Quark-Mixing Matrix" by A. Ceccucci, Z. Ligeti and Y. Sakai (revised March 2026), the global fit from
equations 12.26 to 12.28 and the direct determinations from 12.7 to 12.15."""
import cmath
import math
import re
import sqlite3

from markupsafe import Markup, escape

from . import apps, fmt
from .data import EDITION

REVIEW = "https://pdg.lbl.gov/2026/reviews/rpp2026-rev-ckm-matrix.pdf"
FLAVOURS = [("nu_e", "S001"), ("nu_mu", "S002"), ("nu_tau", "S036")]
UP, DOWN = [("u", "Q002"), ("c", "Q004"), ("t", "Q007")], [("d", "Q001"), ("s", "Q003"), ("b", "Q005")]
FIT = [["0.97431 ± 0.00016", "0.22517 ± 0.00068", "0.003763+0.000088-0.000083"],
       ["0.22503 ± 0.00068", "0.97345 ± 0.00016", "0.04189+0.00081-0.00069"],
       ["0.00863+0.00019-0.00017", "0.04117+0.00079-0.00068", "0.999115+0.000029-0.000034"]]
DIRECT = [["0.97367 ± 0.00032", "0.22431 ± 0.00085", "(3.89 ± 0.16) × 10⁻³"],
          ["0.2247 ± 0.0022", "0.969 ± 0.005", "(40.7 ± 1.3) × 10⁻³"],
          ["(8.6 ± 0.2) × 10⁻³", "(41.5 ± 0.9) × 10⁻³", "1.002 ± 0.024"]]
ANGLES = [("sin θ₁₂", "0.22517 ± 0.00068"), ("sin θ₂₃", "0.04189+0.00081-0.00069"), ("sin θ₁₃", "0.003763+0.000088-0.000083"), ("δ", "1.154 ± 0.025 rad"),
          ("λ", "0.22517 ± 0.00068"), ("A", "0.826+0.017-0.015"), ("ρ̄", "0.1576+0.0092-0.0091"), ("η̄", "0.3556+0.0071-0.0069"), ("Jarlskog invariant J", "(3.16+0.13-0.11) × 10⁻⁵")]


def matrix(s12: float, s23: float, s13: float, delta: float) -> list[list[complex]]:
    """The mixing matrix from the squared sines of its angles and its phase, in the PDG's convention."""
    (s12, c12), (s23, c23), (s13, c13) = ((math.sqrt(v), math.sqrt(1 - v)) for v in (s12, s23, s13))
    phase = cmath.exp(1j * delta)
    return [[c12 * c13, s12 * c13, s13 / phase],
            [-s12 * c23 - c12 * s23 * s13 * phase, c12 * c23 - s12 * s23 * s13 * phase, s23 * c13],
            [s12 * s23 - c12 * c23 * s13 * phase, -c12 * s23 - s12 * c23 * s13 * phase, c23 * c13]]


def neutrinos(con: sqlite3.Connection) -> dict:
    """The Review's sin²θ₁₂, sin²θ₁₃, Δm²₂₁ and δ (radians), and [normal, inverted ordering] of sin²θ₂₃ and Δm²₃₂,
    in eV², each with the text the Review prints."""
    def of(pdgid, comment=""):
        d = con.execute("SELECT * FROM pdgdata WHERE pdgid = ? AND edition = ? AND coalesce(comment, '') = ?", (pdgid, EDITION, comment)).fetchone()
        text = fmt.pdg(d["display_value_text"], d["display_power_of_ten"], d["display_in_percent"], d["unit_text"])
        return d["value"], text.replace("eV**2", "eV²").replace("pi rad", "π").replace("(-", "(−")
    found = {"s12": of("S067P12"), "s13": of("S067P13"), "dm21": of("S067DM3"), "delta": of("S067DEL")}
    found["delta"] = (found["delta"][0] * math.pi, found["delta"][1])
    two = {"s23": [of("S067P23", f"Assuming {o} mass ordering") for o in ("normal", "inverted")],
           "dm32": [of("S067DM1", f"Assuming {o} ordering") for o in ("normal", "inverted")]}
    return {k: v for k, (v, _) in found.items()} | {k: [v for v, _ in both] for k, both in two.items()} | {
        "text": {k: t for k, (_, t) in found.items()} | {k: [t for _, t in both] for k, both in two.items()}}


def of(con: sqlite3.Connection, pdgid: str) -> dict | None:
    """What the page of a neutrino or a quark says of its mixing, None for the others: the magnitudes `cells` with their
    `rows` and `columns` as [name, page or None], `row` or `column` the particle's own, `values`, and for a quark its
    three elements as `measured`."""
    rows = [p for _, p in FLAVOURS]
    if pdgid in rows:
        m = neutrinos(con)
        t, u = m["text"], matrix(m["s12"], m["s23"][0], m["s13"], m["delta"])
        return {"kind": "neutrino", "rows": FLAVOURS, "columns": [("nu_1", None), ("nu_2", None), ("nu_3", None)], "row": rows.index(pdgid), "column": None,
                "cells": [[f"{abs(v):.3f}" for v in line] for line in u], "shares": [[abs(v) ** 2 for v in line] for line in u],
                "values": [("sin²θ₁₂", t["s12"]), ("sin²θ₂₃, normal ordering", t["s23"][0]), ("sin²θ₂₃, inverted ordering", t["s23"][1]), ("sin²θ₁₃", t["s13"]), ("δ", t["delta"]),
                           ("Δm²₂₁", t["dm21"]), ("Δm²₃₂, normal ordering", t["dm32"][0]), ("Δm²₃₂, inverted ordering", t["dm32"][1])],
                "link": apps.NUGLASS}
    up, down = [p for _, p in UP], [p for _, p in DOWN]
    if pdgid not in up + down:
        return None
    i, j = up.index(pdgid) if pdgid in up else None, down.index(pdgid) if pdgid in down else None
    own = [(i, k) for k in range(3)] if j is None else [(k, j) for k in range(3)]
    return {"kind": "quark", "rows": UP, "columns": DOWN, "row": i, "column": j, "cells": FIT, "shares": [[float(re.match(r"[\d.]+", v)[0]) ** 2 for v in line] for line in FIT],
            "values": ANGLES, "measured": [(UP[a][0] + DOWN[b][0], DIRECT[a][b]) for a, b in own], "link": REVIEW}


def errors(text: str) -> Markup:
    """A value with unequal errors one above the other, 0.826+0.017-0.015, and no line break after a ±."""
    return Markup(re.sub(r"\+([\d.]+)-([\d.]+)", r'<span class="ss"><sup>+\1</sup><sub>−\2</sub></span>', str(escape(text)).replace("± ", "±&nbsp;")))
