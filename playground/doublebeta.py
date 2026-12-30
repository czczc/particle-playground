"""What Double Beta Decay asks for: the isotopes, the Review's measurements, the natural gamma lines and the mixing."""
import json
import math
import re
import sqlite3
from collections import defaultdict

from . import mixing

STEP = {"B-": (1, -1), "a": (-2, -2), "EC": (-1, 1), "EC+B+": (-1, 1), "IT": (0, 0)}
NATURAL = {"U": (92, 146), "Th": (90, 142), "K": (19, 21)}       # what heads each: 238U, 232Th and 40K
LEAST, FROM = 0.003, 300                                         # lines kept: photons per 100 decays of the head, and keV


def isotopes(app: sqlite3.Connection) -> list[dict]:
    """The nuclides found in nature that can decay by two β⁻ at once, heaviest elements aside, by Q value (keV)."""
    symbol = {r["z"]: r["symbol"] for r in app.execute("SELECT z, symbol FROM chart_of_nuclides_element")}
    return [{"id": f"{r['z'] + r['n']}{symbol[r['z']]}", "a": r["z"] + r["n"], "s": symbol[r["z"]], "to": symbol[r["z"] + 2], "q": r["q2b"], "ab": r["ab"]}
            for r in app.execute("SELECT z, n, q2b, ab FROM chart_of_nuclides_nuclide WHERE q2b > 0 AND ab IS NOT NULL AND z < 90 ORDER BY q2b DESC")]


def half_life(v: sqlite3.Row) -> dict:
    """A half-life of the Listings in years. Two have a text the file gives no number for: "(219 +-7) E2 E20"."""
    if v["value"] is not None:
        return {"t": v["value"], "up": v["error_positive"], "dn": v["error_negative"], "lim": v["limit_type"], "both": v["syst_error_positive"] is not None}
    text = v["value_text"]
    number, *errors = (float(x) for x in re.findall(r"(?<![E\d.])\d+(?:\.\d+)?", text))
    scale = 10.0 ** sum(int(x) for x in re.findall(r"E(\d+)", text))
    if "+-" not in text or len(errors) > 2:
        raise ValueError(f"a half-life written in a new way: {text}")
    error = math.hypot(*errors) * scale
    return {"t": float(f"{number * scale:.10g}"), "up": error, "dn": error, "lim": None, "both": len(errors) == 2}


def measurements(pdg: sqlite3.Connection) -> dict:
    """The Listings' double beta decay, in their order. `h0` and `h2`: half-lives without and with neutrinos, `t` years
    (`lim` L for a lower limit), `up` and `dn` its uncertainty, `both` whether a systematic one is part of it, `tr` the
    transition where it is not between ground states. `mass`: limits on the effective Majorana mass, `lo` to `hi` eV by
    the nuclear matrix elements the experiment used. Each with its isotope, experiment, year, reference and DOI."""
    out = {"h0": [], "h2": [], "mass": []}
    values = defaultdict(dict)
    rows = pdg.execute("""SELECT m.id, m.pdgid, r.document_id, r.publication_year, r.publication_name, r.doi FROM pdgmeasurement m
                          JOIN pdgreference r ON r.id = m.pdgreference_id WHERE m.pdgid IN ('S076H0N', 'S076H2N', 'S076MW') ORDER BY m.sort""").fetchall()
    for v in pdg.execute("SELECT v.* FROM pdgmeasurement_values v JOIN pdgmeasurement m ON m.id = v.pdgmeasurement_id WHERE m.pdgid IN ('S076H0N', 'S076H2N', 'S076MW')"):
        values[v["pdgmeasurement_id"]][v["column_name"]] = v
    clean = lambda v: re.sub(r"\s+", " ", v["value_text"] or "").strip() if v else ""
    for m in rows:
        v = values[m["id"]]
        e = {"iso": clean(v["ISOTOPE"]).replace(" ", ""), "by": clean(v["METHOD"]), "y": m["publication_year"], "ref": m["document_id"].strip().title(), "pub": m["publication_name"], "doi": m["doi"]}
        if m["pdgid"] == "S076MW":
            lo, hi = re.findall(r"[\d.]+", v["VALUE"]["value_text"])[:2]
            out["mass"].append(e | {"lo": float(lo), "hi": float(hi)})
        else:
            out["h0" if m["pdgid"] == "S076H0N" else "h2"].append(e | half_life(v["t(1/2)"]) | {"tr": clean(v.get("TRANSITION")).replace("-->", "→")})
    return out


def activities(app: sqlite3.Connection, head: tuple[int, int]) -> dict:
    """Decays of each state per decay of the head of a chain in equilibrium: {(Z, N, state): decays}, with the isomers that
    ENSDF says a decay ends in."""
    nuclide = {(r["z"], r["n"]): r for r in app.execute("SELECT z, n, modes, iso, feeds FROM decay_chains_nuclide")}
    waiting, out = {(*head, 0): 1.0}, {}
    while waiting:
        z, n, state = at = max(waiting, key=lambda s: (s[0] + s[1], -s[0], s[2]))          # parents before daughters
        out[at] = much = waiting.pop(at)
        r = nuclide[z, n]
        modes = json.loads(r["modes"]) if state == 0 else json.loads(r["iso"])[state - 1][4] or [["IT", 100, ""]]
        for mode, percent, *_ in modes:
            if mode not in STEP or not percent:
                continue
            dz, dn = STEP[mode]
            left, part = 1.0, much * percent / 100
            for isomer, share in json.loads(r["feeds"]).get(f"{state}:{'EC' if mode.startswith('EC') else mode}", []) if mode != "IT" else []:
                waiting[z + dz, n + dn, isomer] = waiting.get((z + dz, n + dn, isomer), 0) + part * share
                left -= share
            if left > 1e-9:
                waiting[z + dz, n + dn, 0] = waiting.get((z + dz, n + dn, 0), 0) + part * left
    return out


def lines(app: sqlite3.Connection) -> list[list]:
    """The gamma lines of natural uranium, thorium and potassium: [U, Th or K, nuclide, keV, photons per 100 decays of the
    head of the chain, all its members in equilibrium]."""
    symbol = {r["z"]: r["symbol"] for r in app.execute("SELECT z, symbol FROM chart_of_nuclides_element")}
    percent = {}
    for r in app.execute("SELECT z, n, modes, iso FROM decay_chains_nuclide"):
        for state, modes in enumerate([json.loads(r["modes"]), *(i[4] or [] for i in json.loads(r["iso"]))]):
            for mode, p, *_ in modes:
                percent[r["z"], r["n"], state, "EC" if mode == "EC+B+" else mode] = p or 0
    out = []
    for chain, head in NATURAL.items():
        for (z, n, state), much in activities(app, head).items():
            for l in app.execute("SELECT mode, energy, intensity FROM decay_chains_line WHERE z = ? AND n = ? AND state = ? AND +kind = 'g' AND +energy >= ? AND intensity > 0", (z, n, state, FROM)):
                photons = much * percent.get((z, n, state, l["mode"]), 0) / 100 * l["intensity"]
                if photons >= LEAST:
                    out.append([chain, f"{z + n}{symbol[z]}", l["energy"], float(f"{photons:.3g}")])
    return sorted(out, key=lambda x: x[2])


def data(app: sqlite3.Connection, pdg: sqlite3.Connection) -> dict:
    return {"iso": isotopes(app), **measurements(pdg), "lines": lines(app), "mix": mixing.neutrinos(pdg)}
