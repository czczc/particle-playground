"""What the pages and the API read from nuclear.sqlite."""
import json
import re
import sqlite3
import struct
from urllib.parse import quote

from . import apps, fmt, kinematics, response, scheme

NUDAT = "https://www.nndc.bnl.gov/nudat3"

# (dZ, dN) of the product for NuDat's decay modes
STEP = {
    "B-": (1, -1), "2B-": (2, -2), "EC": (-1, 1), "EC+B+": (-1, 1), "2EC": (-2, 2), "a": (-2, -2), "IT": (0, 0),
    "p": (-1, 0), "2p": (-2, 0), "3p": (-3, 0), "n": (0, -1), "2n": (0, -2), "3n": (0, -3), "4n": (0, -4),
    "B-n": (1, -2), "B-2n": (1, -3), "B-3n": (1, -4), "B-4n": (1, -5), "B-a": (-1, -3), "B-p": (0, -1),
    "ECp": (-2, 1), "EC2p": (-3, 1), "EC3p": (-4, 1), "ECa": (-3, -1),
}
# NuDat's keys, in the order shown, with a label and a unit where the file gives none
VALUES = [
    ("bindingEnergy", "Binding energy per nucleon", None),
    ("separationEnergies.neutronSeparationEnergy", "Neutron separation energy", None),
    ("separationEnergies.protonSeparationEnergy", "Proton separation energy", None),
    ("separationEnergies.twoNeutronSeparationEnergy", "Two-neutron separation energy", None),
    ("separationEnergies.twoProtonSeparationEnergy", "Two-proton separation energy", None),
    ("qValues.betaMinus", "Q(β⁻)", None),
    ("qValues.electronCapture", "Q(ε)", None),
    ("qValues.positronEmission", "Q(β⁺)", None),
    ("qValues.alpha", "Q(α)", None),
    ("qValues.doubleBetaMinus", "Q(2β⁻)", None),
    ("qValues.doubleElectronCapture", "Q(2ε)", None),
    ("qValues.betaMinusOneNeutronEmission", "Q(β⁻n)", None),
    ("qValues.betaMinusTwoNeutronEmission", "Q(β⁻2n)", None),
    ("qValues.electronCaptureOneProtonEmission", "Q(εp)", None),
    ("excitedStateEnergies.firstExcitedStateEnergy", "First excited state", None),
    ("excitedStateEnergies.firstTwoPlusEnergy", "First 2⁺ state", None),
    ("excitedStateEnergies.firstFourPlusEnergy", "First 4⁺ state", None),
    ("excitedStateEnergies.firstFourPlusOverFirstTwoPlusEnergy", "E(4⁺) / E(2⁺)", None),
    ("excitedStateEnergies.secondTwoPlusEnergy", "Second 2⁺ state", None),
    ("excitedStateEnergies.firstZeroPlusEnergy", "First excited 0⁺ state", None),
    ("excitedStateEnergies.firstThreeMinusEnergy", "First 3⁻ state", None),
    ("quadrupoleDeformation", "Quadrupole deformation β₂", None),
    ("thermalNeutronCapture", "Thermal neutron capture cross section", "b"),
    ("thermalNeutronFission", "Thermal neutron fission cross section", "b"),
    ("pairingGap", "Pairing gap", None),
] + [
    (f"fissionYields.{c}FY{a}{sym}", f"Fission yield from {fmt.SUPER_A(a)}{sym}, {'cumulative' if c else 'independent'}", "per fission")
    for a, sym in ((235, "U"), (238, "U"), (239, "Pu"), (241, "Pu"), (252, "Cf")) for c in ("", "c")
]


# ENDF: what each digit of a decay type does to (Z, A); the kinds of radiation; the kinds of beta branch
ENDF_STEP = {"1": (1, 0), "2": (-1, 0), "3": (0, 0), "4": (-2, -4), "5": (0, -1), "7": (-1, -1)}
ENDF_RADIATION = {
    0: "γ", 1: "β⁻", 2: "ε and β⁺", 4: "α", 5: "neutrons", 6: "fission fragments", 7: "protons",
    8: "conversion and Auger electrons", 9: "X-rays",
}
ENDF_BRANCH = {1: "allowed or non-unique forbidden", 2: "first forbidden unique", 3: "second forbidden unique"}
STATE = ["ground state", "first isomer", "second isomer", "third isomer"]


def slug(symbol: str, a: int) -> str:
    return f"{symbol}-{a}"


def find(con: sqlite3.Connection, text: str) -> sqlite3.Row | None:
    """A nuclide from 'Cs-137', '137Cs', 'cs137', '137 CS' or 'Tc-99m' (the isomer mark is dropped)."""
    t = text.strip()
    m = re.fullmatch(r"(\d{1,3})m?\d?\s*-?\s*([A-Za-z]{1,2})", t) or re.fullmatch(r"([A-Za-z]{1,2})\s*-?\s*(\d{1,3})m?\d?", t)
    if not m:
        return None
    a, sym = (m.group(1), m.group(2)) if m.group(1).isdigit() else (m.group(2), m.group(1))
    return con.execute("SELECT * FROM nuclide WHERE upper(symbol) = ? AND a = ?", (sym.upper(), int(a))).fetchone()


def product(con: sqlite3.Connection, z: int, n: int, mode: str) -> dict | None:
    """The nuclide a decay mode leads to, if NuDat has it; None for fission and modes with no single product."""
    step = STEP.get(mode)
    if step is None and (m := re.fullmatch(r"(\d+)([A-Z][a-z]?)", mode)):        # cluster emission: 14C, 24Ne
        row = con.execute("SELECT z FROM nuclide WHERE symbol = ? LIMIT 1", (m.group(2),)).fetchone()
        if row:
            step = (-row["z"], -(int(m.group(1)) - row["z"]))
    if step is None:
        return None
    row = con.execute("SELECT symbol, a, name FROM nuclide WHERE z = ? AND n = ?", (z + step[0], n + step[1])).fetchone()
    return {"slug": slug(row["symbol"], row["a"]), "name": row["name"]} if row else None


def citation(history: str | None) -> dict:
    """Who evaluated a dataset and where it was published, from its newest full history record."""
    for record in (history or "").split("\n"):
        fields = dict(f.split("=", 1) for f in record.split("$") if "=" in f)
        if fields.get("TYP") in ("FUL", "UPD", "MOD") and (fields.get("AUT") or fields.get("CIT")):
            return {"authors": fields.get("AUT", "").title(), "citation": fields.get("CIT"), "cutoff": fields.get("CUT")}
    return {}


# a nuclide's ENSDF decay datasets, each with its parent, its factors and its product
DECAYS = """SELECT d.*, p.energy_text, p.energy_unc, p.spin_parity, p.half_life, p.half_life_unc, p.q_text, p.q_unc,
                   nm.nr, nm.nt, nm.nb, nm.br, nm.br_text, nm.br_unc, p.energy, p.q, k.symbol AS dsym, k.a AS da, k.name AS dname
            FROM ensdf_dataset d
            LEFT JOIN ensdf_parent p ON p.dataset_id = d.id AND p.idx = 0
            LEFT JOIN ensdf_normalization nm ON nm.dataset_id = d.id AND nm.idx = 0
            LEFT JOIN nuclide k ON k.id = d.nuclide_id
            WHERE d.parent_nuclide_id = ? AND d.kind = 'decay' ORDER BY p.energy, d.id"""


def nuclide(con: sqlite3.Connection, row: sqlite3.Row, root: str = "", n_levels: int = 40, n_gammas: int = 12) -> dict:
    nid, z, n, a, sym = row["id"], row["z"], row["n"], row["a"], row["symbol"]
    links = json.loads(row["web_links"])
    out = {
        "name": row["name"], "slug": slug(sym, a), "symbol": sym, "z": z, "n": n, "a": a,
        "discovery": {k[10:]: row[k] for k in row.keys() if k.startswith("discovery_") and row[k] is not None},
    }

    out["states"] = []
    for lv in con.execute("SELECT * FROM level WHERE nuclide_id = ? ORDER BY idx", (nid,)):
        modes = []
        for m in con.execute("SELECT * FROM decay_mode WHERE level_id = ? ORDER BY idx", (lv["id"],)):
            modes.append({
                "mode": m["mode"], "label": fmt.mode(m["mode"]), "observed": bool(m["observed"]),
                "share": fmt.with_uncertainty(m["value"], m["uncertainty"], "%"),
                "product": {"slug": out["slug"], "name": row["name"]} if m["mode"] == "IT" else product(con, z, n, m["mode"]),
            })
        out["states"].append({
            "energy": lv["energy"], "energy_offset": lv["energy_offset"], "spin_parity": lv["spin_parity"],
            "stable": bool(lv["stable"]), "half_life_s": lv["half_life_s"],
            "half_life": "stable" if lv["stable"] else ("width " if (lv["half_life_unit"] or "").endswith("eV") else "")
            + fmt.with_uncertainty(lv["half_life"], lv["half_life_unc"], lv["half_life_unit"] or ""),
            "abundance": fmt.with_uncertainty(lv["abundance"], lv["abundance_unc"], "%"),
            "mass_excess": fmt.nds(lv["mass_excess_nds"]) or (fmt.number(lv["mass_excess"]) if lv["mass_excess"] is not None else ""),
            "mass_excess_systematics": bool(lv["mass_excess_systematics"]),
            "decay_modes": modes,
        })

    have = {r["quantity"]: r for r in con.execute("SELECT * FROM nuclide_value WHERE nuclide_id = ?", (nid,))}
    out["values"] = []
    for key, label, unit in VALUES:
        if r := have.pop(key, None):
            out["values"].append(value(r, label, unit))
    out["values"] += [value(r, f"{key} (NuDat's name)", None) for key, r in sorted(have.items())]

    # ENSDF: the decays of this nuclide, each with its strongest gamma rays
    out["decays"] = []
    for d in con.execute(DECAYS, (nid,)):
        gammas = con.execute(
            """SELECT energy_text, energy_unc, ri, ti, ti_unc, cc, cc_unc, multipolarity FROM ensdf_gamma
               WHERE dataset_id = ? AND ri IS NOT NULL AND energy IS NOT NULL AND coalesce(ri_unc, '') NOT IN ('LT', 'LE')
               ORDER BY ri DESC LIMIT ?""",
            (d["id"], n_gammas),
        ).fetchall()
        factor = d["nr"] if d["nr"] is not None else 100 / gammas[0]["ri"] if gammas else None
        carried = [scheme.carried(g, factor, d["nt"] if d["nt"] is not None else factor, d["nr"] is not None) for g in gammas]
        out["decays"].append({
            "dsid": d["dsid"], "mode": fmt.mode(d["decay_mode"]),
            "product": {"slug": slug(d["dsym"], d["da"]), "name": d["dname"]} if d["dsym"] else None,
            "parent_energy": fmt.ensdf(d["energy_text"], d["energy_unc"]), "parent_spin_parity": d["spin_parity"],
            "half_life": fmt.ensdf_half_life(d["half_life"], d["half_life_unc"]),
            "q": fmt.ensdf(d["q_text"], d["q_unc"]), "branching": fmt.ensdf(d["br_text"], d["br_unc"]),
            "share": None if d["br"] is None else d["br"] * 100,
            "normalized": d["nr"] is not None,
            "n_gammas": con.execute("SELECT count(*) FROM ensdf_gamma WHERE dataset_id = ?", (d["id"],)).fetchone()[0],
            "gammas": [{
                "energy": fmt.ensdf(g["energy_text"], g["energy_unc"]),
                # photons per 100 decays by this mode, or relative to the strongest line where ENSDF gives no factor
                "intensity": fmt.number(float(f"{photons:.4g}")),
                "electrons": "" if electrons is None else fmt.number(float(f"{electrons:.3g}")),      # conversion electrons in its place
            } for g, (photons, electrons) in zip(gammas, carried)],
            **citation(d["history"]),
            "scheme": scheme.decay(con, d),
        })

    # what decays into this nuclide, by the ENSDF decay datasets filed under it
    out["parents"] = [
        {"slug": slug(r["symbol"], r["a"]), "name": r["name"], "mode": fmt.mode(r["decay_mode"])}
        for r in con.execute(
            """SELECT DISTINCT k.symbol, k.a, k.name, d.decay_mode FROM ensdf_dataset d JOIN nuclide k ON k.id = d.parent_nuclide_id
               WHERE d.nuclide_id = ? AND d.kind = 'decay' AND d.parent_nuclide_id != d.nuclide_id ORDER BY k.z, k.a""",
            (nid,),
        )
    ]

    out["adopted"], out["ladder"] = None, None
    if d := con.execute("SELECT * FROM ensdf_dataset WHERE nuclide_id = ? AND kind = 'adopted' ORDER BY id LIMIT 1", (nid,)).fetchone():
        count = lambda table: con.execute(f"SELECT count(*) FROM {table} WHERE dataset_id = ?", (d["id"],)).fetchone()[0]
        out["adopted"] = {
            "dsid": d["dsid"], "n_levels": count("ensdf_level"), "n_gammas": count("ensdf_gamma"), **citation(d["history"]),
            "xref": [dict(r) for r in con.execute("SELECT symbol, dsid FROM ensdf_xref WHERE dataset_id = ? ORDER BY symbol", (d["id"],))],
            "levels": [{
                "energy": fmt.ensdf(lv["energy_text"], lv["energy_unc"]), "spin_parity": lv["spin_parity"] or "",
                "half_life": fmt.ensdf_half_life(lv["half_life"], lv["half_life_unc"]),
                "seen_in": (m.group(1) if (m := re.search(r"XREF=([^$]*)", lv["continuation"] or "")) else ""),
                "gammas": ", ".join(g[0] for g in con.execute("SELECT energy_text FROM ensdf_gamma WHERE level_id = ? ORDER BY idx", (lv["id"],))),
            } for lv in con.execute("SELECT * FROM ensdf_level WHERE dataset_id = ? ORDER BY idx LIMIT ?", (d["id"], n_levels))],
        }

        if not any(x["scheme"] for x in out["decays"]):         # no decay to draw: its own levels instead
            out["ladder"] = scheme.ladder(con, d["id"])

    out["endf"] = endf(con, nid, z, a)
    out["cross_sections"] = cross_sections(con, nid)

    plain = f"{a}{sym.upper()}"
    out["links"] = {
        "Chart of Nuclides": f"{apps.address('chart-of-nuclides', root)}#p={a}{sym}",
        "Nuclide Trends": f"{apps.address('nuclide-trends', root)}#p={a}{sym}" if z else None,
        "Decay Chains": f"{apps.address('decay-chains', root)}#{a}{sym}" if any(s["decay_modes"] for s in out["states"]) else None,
        "Nuclide Island": f"{apps.address('nuclide-island', root)}#p={a}{sym}" if z else None,
        "Detector Response": f"{apps.address('detector-response', root)}#s={a}{sym}"
        if z and any(s["decay_modes"] for s in out["states"]) and response.chain(con, f"{a}{sym}")["nodes"][0]["modes"] else None,
        "Kinematics": f"{apps.address('kinematics', root)}#{beam}{a}{sym}" if z and (beam := kinematics.opens(con, nid)) else None,
        "Neutron Captures": f"{apps.address('neutron-captures', root)}#t={a}{sym}"
        if con.execute("SELECT 1 FROM capgam_dataset WHERE target_id = ?", (nid,)).fetchone() else None,
        "Double Beta Decay": f"{apps.address('double-beta', root)}#i={a}{sym}" if z < 90 and any(m["mode"].startswith("2B-") for s in out["states"] for m in s["decay_modes"]) else None,
        "NuDat levels and gammas": f"{NUDAT}/getdataset.jsp?nucleus={plain}&unc=NDS" if "canGetLH" in links else None,
        "NuDat decay radiation": f"{NUDAT}/decaysearchdirect.jsp?nuc={plain}&unc=NDS" if "canGetDI" in links else None,
    }
    return out


DRAWN = (1, 2, 102, 18, 4, 16, 103, 107)       # the reactions the page gives a colour of their own, in this order


GROUPS = (("Binding", ("bindingEnergy", "separationEnergies", "pairingGap")), ("Q values", ("qValues",)), ("Levels and neutrons", ("",)))


def grouped(values: list[dict]) -> dict:
    """A nuclide's NuDat values as its page sets them: `groups` of [title, values], and `yields` of fission, a row for
    each fissioning nuclide with its independent and cumulative yield."""
    groups, yields = [(title, []) for title, _ in GROUPS], {}
    for v in values:
        if m := re.fullmatch(r"Fission yield from (\S+), (independent|cumulative)", v["label"]):
            yields.setdefault(m[1], {})[m[2]] = v
            continue
        next(kept for (_, kept), (_, starts) in zip(groups, GROUPS) if v["quantity"].startswith(starts)).append(v)
    return {"groups": [g for g in groups if g[1]], "yields": yields}


def lib81(con: sqlite3.Connection, nid: int) -> list[dict]:
    """The Lib81 tables of a nuclide (ground state, isomers) and the reactions each has, in the tables' own numbers:
    MeV and barns. `from` and `to`: the energies a reaction's curve runs between. `thermal`: barns at 2.53e-08 MeV."""
    energy = lambda b: struct.unpack("<d", b)[0]
    return [{
        "file": t["file"], "archive": t["archive"], "zaid": t["zaid"], "state": STATE[t["state"]], "awr": t["awr"], "kt": t["kt"],
        "processed": t["processed"], "points": t["points"],
        "reactions": [{
            "mt": r["mt"], "reaction": fmt.reaction(r["mt"]), "q": r["q"], "summed": bool(r["summed"]), "thermal": r["thermal"],
            "points": r["points"], "from": energy(r["first"]), "to": energy(r["last"]),
        } for r in con.execute("""SELECT mt, q, summed, thermal, points, substr(energy, 1, 8) AS first, substr(energy, -8) AS last
                                  FROM lib81_reaction WHERE table_id = ? ORDER BY mt""", (t["id"],))],
    } for t in con.execute("SELECT * FROM lib81_table WHERE nuclide_id = ? ORDER BY state", (nid,))]


def lib81_curve(con: sqlite3.Connection, nid: int, mt: int, state: int = 0) -> dict | None:
    """One reaction's cross section against the neutron's energy: MeV and barns, the kept points of the table."""
    r = con.execute("""SELECT t.file, r.points, r.energy, r.sigma FROM lib81_reaction r JOIN lib81_table t ON t.id = r.table_id
                       WHERE t.nuclide_id = ? AND t.state = ? AND r.mt = ?""", (nid, state, mt)).fetchone()
    if r is None:
        return None
    numbers = lambda b: list(struct.unpack(f"<{r['points']}d", b))
    return {"file": r["file"], "mt": mt, "reaction": fmt.reaction(mt), "energy": numbers(r["energy"]), "sigma": numbers(r["sigma"])}


def mev(e: float) -> str:
    return fmt.plain(e) + " MeV" if e >= 1 else fmt.plain(e * 1e3) + " keV" if e >= 1e-3 else fmt.plain(e * 1e6) + " eV"


def cross_sections(con: sqlite3.Connection, nid: int) -> list[dict]:
    """The same for the page, as text: per table its reactions, those the plot opens with marked."""
    out = []
    for k, t in enumerate(lib81(con, nid)):
        month, day, year = t["processed"].split("/")
        lowest = min(r["from"] for r in t["reactions"])
        have = {r["mt"] for r in t["reactions"]}
        out.append({
            "state": t["state"], "state_number": STATE.index(t["state"]), "file": t["file"], "erratum": t["archive"] != "Lib81.tgz",
            "made": f"20{year}-{month}-{day}", "points": t["points"], "top": mev(max(r["to"] for r in t["reactions"])),
            "reactions": [{
                "mt": r["mt"], "reaction": r["reaction"], "summed": r["summed"], "points": r["points"],
                "q": "" if r["q"] is None else fmt.plain(r["q"]),
                "starts": "" if r["from"] == lowest else mev(r["from"]),
                "thermal": "" if r["thermal"] is None else fmt.number(float(f"{r['thermal']:.6g}")),
                "slot": DRAWN.index(r["mt"]) + 1 if r["mt"] in DRAWN else 0,
                "open": r["mt"] in (1, 2, 102, 18),
            } for r in sorted(t["reactions"], key=lambda r: (DRAWN.index(r["mt"]) if r["mt"] in DRAWN else len(DRAWN), r["mt"]))],
        })
    return out


def neutron_energy(ev: float) -> str:
    return fmt.plain(ev) + " eV" if ev < 1e3 else fmt.plain(ev / 1e6) + " MeV"


def endf(con: sqlite3.Connection, nid: int, z: int, a: int, n_branches: int = 12, n_products: int = 40) -> dict:
    """ENDF/B-VIII.1 for one nuclide: its decay files (ground state and isomers), how much of it fission makes,
    and what its own fission makes. Energies are given in keV here; the files have eV."""
    kev = lambda v, u=None: fmt.plus_minus(v / 1e3, u and u / 1e3)
    named = {r["id"]: {"slug": slug(r["symbol"], r["a"]), "name": r["name"]} for r in con.execute(
        "SELECT id, symbol, a, name FROM nuclide WHERE id IN (SELECT nuclide_id FROM endf_material WHERE sublibrary = 'nfy') OR a BETWEEN ? AND ?",
        (a - 5, a))}
    decays = []
    for m in con.execute("""SELECT m.*, d.* FROM endf_material m JOIN endf_decay d ON d.material_id = m.id
                            WHERE m.nuclide_id = ? AND m.sublibrary = 'decay' ORDER BY m.state""", (nid,)):
        modes = []
        for r in con.execute("SELECT * FROM endf_decay_mode WHERE material_id = ? ORDER BY idx", (m["id"],)):
            steps = [ENDF_STEP.get(d) for d in format(r["rtyp"], ".6g").replace(".", "")]
            to = None if None in steps else named.get(1000 * (z + sum(s[0] for s in steps)) + a + sum(s[1] for s in steps))
            modes.append({
                "label": fmt.endf_mode(r["rtyp"]), "rtyp": r["rtyp"],
                "branching": fmt.plus_minus(100 * r["branching"], 100 * r["branching_unc"], "%"),
                "q": kev(r["q"], r["q_unc"]), "product": to, "product_state": STATE[r["daughter_state"]] if to else None,
            })
        spectra = con.execute("SELECT * FROM endf_spectrum WHERE material_id = ? ORDER BY styp", (m["id"],)).fetchall()
        radiations = [{
            "label": ENDF_RADIATION[s["styp"]],
            "lines": con.execute("SELECT count(*) FROM endf_line WHERE spectrum_id = ?", (s["id"],)).fetchone()[0],
            "continuous": s["continuum"] is not None, "mean_energy": kev(s["mean_energy"], s["mean_energy_unc"]),
        } for s in spectra]
        branches = []
        for s in spectra:
            if s["styp"] == 1:
                branches = [{
                    "endpoint": kev(r["energy"], r["energy_unc"]),
                    "per_100": fmt.plus_minus(100 * s["fd"] * r["intensity"], 100 * s["fd"] * r["intensity_unc"]),
                    "kind": ENDF_BRANCH.get(r["type"], ""),
                } for r in con.execute("SELECT * FROM endf_line WHERE spectrum_id = ? ORDER BY intensity DESC, idx LIMIT ?", (s["id"], n_branches))]
        decays.append({
            "file": m["file"], "state": STATE[m["state"]], "level_energy": fmt.plain(m["level_energy"] / 1e3),
            "stable": bool(m["stable"]), "half_life_s": m["half_life_s"],
            "half_life": "stable" if m["stable"] else fmt.plus_minus(m["half_life_s"], m["half_life_unc"], "s"),
            "half_life_converted": fmt.in_units(m["half_life_s"], m["half_life_unc"]),
            "spin_parity": fmt.spin_parity(m["spin"], m["parity"]),
            "mean_energy": {"electrons": kev(m["e_light"], m["e_light_unc"]), "photons": kev(m["e_em"], m["e_em_unc"]),
                            "heavy_particles": kev(m["e_heavy"], m["e_heavy_unc"])},
            "modes": modes, "radiations": radiations, "beta_branches": branches,
            "n_beta_branches": next((r["lines"] for r in radiations if r["label"] == "β⁻"), 0),
            "description": m["description"],
        })
    yields = [{
        "fissioning": named[r["nuclide_id"]], "fissioning_state": STATE[r["state"]],
        "neutron_energy": neutron_energy(r["energy"]),
        "state": STATE[r["product_state"]],
        "independent": fmt.plus_minus(r["independent"], r["independent_unc"]),
        "cumulative": fmt.plus_minus(r["cumulative"], r["cumulative_unc"]),
    } for r in con.execute("""SELECT m.nuclide_id, m.state, y.* FROM endf_yield y JOIN endf_material m ON m.id = y.material_id
                              WHERE y.product_id = ? ORDER BY m.nuclide_id, m.state, y.energy, y.product_state""", (nid,))]
    fission = []
    for m in con.execute("""SELECT m.id, m.state, y.energy, count(*) AS n FROM endf_material m JOIN endf_yield y ON y.material_id = m.id
                            WHERE m.nuclide_id = ? AND m.sublibrary = 'nfy' GROUP BY m.id, y.energy ORDER BY m.state, y.energy""", (nid,)):
        fission.append({
            "state": STATE[m["state"]], "neutron_energy": neutron_energy(m["energy"]), "n_products": m["n"],
            "products": [{
                "product": {"slug": slug(r["symbol"], r["a"]), "name": r["name"]}, "state": STATE[r["product_state"]],
                "independent": fmt.plus_minus(r["independent"], r["independent_unc"]),
                "cumulative": fmt.plus_minus(r["cumulative"], r["cumulative_unc"]),
            } for r in con.execute("""SELECT y.*, k.symbol, k.a, k.name FROM endf_yield y JOIN nuclide k ON k.id = y.product_id
                                      WHERE y.material_id = ? AND y.energy = ?
                                      ORDER BY y.cumulative DESC, y.product_id, y.product_state LIMIT ?""", (m["id"], m["energy"], n_products))],
        })
    return {"library": "ENDF/B-VIII.1", "decays": decays, "yields": yields, "fission": fission}


def endf_decay(con: sqlite3.Connection, nid: int) -> list[dict]:
    """A nuclide's ENDF decay files with every spectrum and every line, in the files' own numbers and units:
    eV, seconds, intensities to be multiplied by the spectrum's fd to give them per decay."""
    out = []
    for m in con.execute("""SELECT m.id, m.file, m.state, d.half_life_s, d.half_life_unc FROM endf_material m JOIN endf_decay d ON d.material_id = m.id
                            WHERE m.nuclide_id = ? AND m.sublibrary = 'decay' ORDER BY m.state""", (nid,)):
        spectra = []
        for s in con.execute("SELECT * FROM endf_spectrum WHERE material_id = ? ORDER BY styp", (m["id"],)):
            spectra.append({
                "radiation": ENDF_RADIATION[s["styp"]],
                **{k: s[k] for k in ("styp", "lcon", "fd", "fd_unc", "mean_energy", "mean_energy_unc", "fc", "fc_unc")},
                "continuum": s["continuum"] and {"rtyp": s["continuum_rtyp"], "law": s["continuum_law"], "points": json.loads(s["continuum"])},
                "lines": [{k: r[k] for k in r.keys() if k not in ("spectrum_id", "idx") and r[k] is not None}
                          for r in con.execute("SELECT * FROM endf_line WHERE spectrum_id = ? ORDER BY idx", (s["id"],))],
            })
        out.append({"file": m["file"], "state": STATE[m["state"]], "half_life_s": m["half_life_s"], "half_life_unc": m["half_life_unc"], "spectra": spectra})
    return out


def endf_fission(con: sqlite3.Connection, nid: int) -> list[dict]:
    """Every yield of a nuclide's fission, per neutron energy (eV), in the files' own numbers: per fission."""
    out = {}
    for r in con.execute("""SELECT m.file, m.state, y.* FROM endf_yield y JOIN endf_material m ON m.id = y.material_id
                            WHERE m.nuclide_id = ? ORDER BY m.state, y.energy, y.product_id, y.product_state""", (nid,)):
        group = out.setdefault((r["file"], r["energy"]), {"file": r["file"], "state": STATE[r["state"]], "neutron_energy": r["energy"], "products": []})
        z, a = divmod(r["product_id"], 1000)
        group["products"].append({"z": z, "a": a, "state": r["product_state"], **{k: r[k] for k in ("independent", "independent_unc", "cumulative", "cumulative_unc")}})
    return list(out.values())


def betas(con: sqlite3.Connection, endpoint: float, tolerance: float = 5.0, limit: int = 100) -> list[dict]:
    """Beta-minus branches of the ENDF decay files with an endpoint within the tolerance of an energy (keV), strongest first."""
    rows = con.execute(
        """SELECT l.energy, l.energy_unc, l.type, l.intensity * s.fd AS per_decay, l.intensity_unc * s.fd AS per_decay_unc,
                  m.state, d.half_life_s, d.half_life_unc, k.symbol, k.a, k.name
           FROM endf_spectrum s JOIN endf_line l ON l.spectrum_id = s.id
           JOIN endf_material m ON m.id = s.material_id JOIN endf_decay d ON d.material_id = m.id JOIN nuclide k ON k.id = m.nuclide_id
           WHERE s.styp = 1 AND l.energy BETWEEN ? AND ?
           ORDER BY per_decay DESC, abs(l.energy - ?) LIMIT ?""",
        (1e3 * (endpoint - tolerance), 1e3 * (endpoint + tolerance), 1e3 * endpoint, limit),
    )
    return [{
        "endpoint": fmt.plus_minus(r["energy"] / 1e3, r["energy_unc"] and r["energy_unc"] / 1e3),
        "per_100": fmt.plus_minus(100 * r["per_decay"], 100 * r["per_decay_unc"]),
        "kind": ENDF_BRANCH.get(r["type"], ""),
        "parent": {"slug": slug(r["symbol"], r["a"]), "name": r["name"]}, "state": STATE[r["state"]],
        "half_life": fmt.in_units(r["half_life_s"], r["half_life_unc"]) or fmt.plus_minus(r["half_life_s"], r["half_life_unc"], "s"),
    } for r in rows]


def value(r: sqlite3.Row, label: str, unit: str | None) -> dict:
    text = fmt.nds(r["nds"]) or fmt.number(r["value"])
    return {
        "quantity": r["quantity"], "label": label, "unit": r["unit"] or unit or "",
        "value": fmt.QUALIFIER.get(r["qualifier"], "") + text + fmt.NOTE.get(r["qualifier"], ""),
        "systematics": bool(r["systematics"]),
    }


def gammas(con: sqlite3.Connection, energy: float, tolerance: float = 1.0, limit: int = 100) -> list[dict]:
    """Gamma rays of the decay datasets within the tolerance of an energy (keV), strongest first."""
    rows = con.execute(
        """SELECT g.energy_text, g.energy_unc, g.ri * nm.nr AS per100, d.dsid, d.decay_mode, k.symbol, k.a, k.name,
                  p.half_life, p.half_life_unc
           FROM ensdf_gamma g JOIN ensdf_dataset d ON d.id = g.dataset_id AND d.kind = 'decay'
           JOIN nuclide k ON k.id = d.parent_nuclide_id
           LEFT JOIN ensdf_normalization nm ON nm.dataset_id = d.id AND nm.idx = 0
           LEFT JOIN ensdf_parent p ON p.dataset_id = d.id AND p.idx = 0
           WHERE g.energy BETWEEN ? AND ? AND coalesce(g.ri_unc, '') NOT IN ('LT', 'LE')
           ORDER BY per100 IS NULL, per100 DESC, abs(g.energy - ?) LIMIT ?""",
        (energy - tolerance, energy + tolerance, energy, limit),
    )
    return [{
        "energy": fmt.ensdf(r["energy_text"], r["energy_unc"]),
        "intensity": fmt.number(float(f"{r['per100']:.4g}")) if r["per100"] is not None else "",
        "parent": {"slug": slug(r["symbol"], r["a"]), "name": r["name"]},
        "mode": fmt.mode(r["decay_mode"]), "half_life": fmt.ensdf_half_life(r["half_life"], r["half_life_unc"]),
        "dsid": r["dsid"],
    } for r in rows]


def search(con: sqlite3.Connection, q: str) -> dict:
    """Nuclides for a name or an element symbol; gamma rays and beta-minus endpoints for a number (keV)."""
    q = q.strip()
    out = {"nuclides": [], "gammas": [], "betas": [], "energy": None}
    if row := find(con, q):
        out["nuclides"] = [row]
    elif re.fullmatch(r"[A-Za-z]{1,2}", q):
        out["nuclides"] = con.execute("SELECT * FROM nuclide WHERE upper(symbol) = ? ORDER BY a", (q.upper(),)).fetchall()
    out["nuclides"] = [{"slug": slug(r["symbol"], r["a"]), "name": r["name"], "z": r["z"], "n": r["n"]} for r in out["nuclides"]]
    if m := re.fullmatch(r"(\d+(?:\.\d+)?)\s*(?:keV)?", q, re.I):
        out["energy"] = float(m.group(1))
        out["gammas"] = gammas(con, out["energy"])
        out["betas"] = betas(con, out["energy"])
    return out


def suggest(con: sqlite3.Connection, q: str, root: str = "", limit: int = 5) -> list[dict]:
    """What a few typed characters could become: nuclides for a symbol, a mass number, or both in either order
    (cs, 137, cs13, 137c), the best known first; and for a number, the gamma rays and beta endpoints near it."""
    out = []
    t = re.sub(r"^([A-Za-z]{1,2}\d{1,3})m\d?$", r"\1", re.sub(r"[\s-]", "", q))       # Tc-99m is looked up as Tc-99
    if m := re.fullmatch(r"([A-Za-z]{1,2})(\d{0,3})|(\d{1,3})([A-Za-z]{0,2})", t):
        sym, a = (m.group(1) or m.group(4) or "").upper(), m.group(2) or m.group(3) or ""
        if not a:                             # letters only: the elements they begin, the one they spell first
            for r in con.execute("""SELECT symbol, count(*) AS n FROM nuclide WHERE upper(symbol) LIKE ? GROUP BY symbol
                                    ORDER BY upper(symbol) != ?, min(z) LIMIT 2""", (sym + "%", sym)):
                out.append({"kind": "element", "label": r["symbol"], "note": f"element, {r['n']} nuclides", "url": f"{root}/element/{r['symbol']}"})
        like = sym if m.group(2) else sym + "%"       # followed by a mass number, the symbol is taken as complete
        for r in con.execute(
            """SELECT k.symbol, k.a, k.z, l.stable, l.abundance, l.half_life, l.half_life_unit
               FROM nuclide k LEFT JOIN level l ON l.nuclide_id = k.id AND l.idx = 0
               WHERE upper(k.symbol) LIKE ? AND CAST(k.a AS TEXT) LIKE ?
               ORDER BY upper(k.symbol) != ?, CAST(k.a AS TEXT) != ?, coalesce(l.stable, 0) DESC, coalesce(l.abundance, 0) DESC,
                        coalesce(l.half_life_s, 0) DESC, k.z LIMIT ?""",
            (like if sym else "%", a + "%", sym, a, limit - len(out)),
        ):
            note = (fmt.with_uncertainty(r["abundance"], None, "%") if r["abundance"] is not None else "stable") if r["stable"] \
                else ("width " if (r["half_life_unit"] or "").endswith("eV") else "") + fmt.with_uncertainty(r["half_life"], None, r["half_life_unit"] or "")
            out.append({"kind": "nuclide", "label": fmt.SUPER_A(r["a"]) + r["symbol"], "note": note, "slug": slug(r["symbol"], r["a"]),
                        "url": f"{root}/nuclide/{slug(r['symbol'], r['a'])}"})
    if m := re.fullmatch(r"(\d+(?:\.\d+)?)\s*(?:keV)?", q.strip(), re.I):
        near = gammas(con, float(m.group(1)), limit=1)
        energy = {"kind": "energy", "label": f"{m.group(1)} keV", "url": f"{root}/search?q={quote(m.group(1))}",
                  "note": f"γ rays and β⁻ endpoints near it; {near[0]['energy']} keV from {fmt.SUPER_A(int(near[0]['parent']['slug'].split('-')[1]))}{near[0]['parent']['slug'].split('-')[0]}"
                  if near else "γ rays and β⁻ endpoints near it"}
        out = out + [energy] if out else [energy]       # a whole number is first a mass number
    return out
