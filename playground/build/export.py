"""The databases back in the shapes the apps' build scripts were written for.

The apps were built from NuDat's chart file, ENSDF's 80-column records and ENDF files. Their build scripts keep
their own rules; these functions hand them the same records, read from nuclear.sqlite.
"""
import json
import re
import sqlite3

# ---- NuDat: the records of data/output.json ----

BARE = ("thermalNeutronCapture", "thermalNeutronFission")       # plain numbers in the file, no uncertainty


def whole(x):
    """A number as NuDat's JSON had it: 100, not 100.0."""
    return int(x) if isinstance(x, float) and x.is_integer() and abs(x) < 1e15 else x


def nudat_records(con: sqlite3.Connection) -> list[dict]:
    values, levels, modes = {}, {}, {}
    for r in con.execute("SELECT * FROM nuclide_value ORDER BY nuclide_id, quantity"):
        if r["quantity"] in BARE:
            leaf = repr(r["value"])
        else:
            leaf = {"value": repr(r["value"])}
            if r["qualifier"] or r["uncertainty"] is not None:
                leaf["uncertainty"] = r["qualifier"] or repr(r["uncertainty"])
            if r["unit"]:
                leaf["unit"] = r["unit"]
            if r["nds"] is not None:
                leaf["formats"] = {"NDS": r["nds"]}
            if r["systematics"]:
                leaf["isSystematics"] = "true"
        group, _, key = r["quantity"].partition(".")
        target = values.setdefault(r["nuclide_id"], {})
        if key:
            target.setdefault(group, {})[key] = leaf
        else:
            target[group] = leaf
    for r in con.execute("SELECT * FROM decay_mode ORDER BY level_id, idx"):
        m = {"mode": r["mode"]}
        if r["observed"]:
            m |= {"value": whole(r["value"]), "uncertainty": json.loads(r["uncertainty"]) if r["uncertainty"] else None}
        modes.setdefault(r["level_id"], {"observed": [], "predicted": []})["observed" if r["observed"] else "predicted"].append(m)
    for r in con.execute("SELECT * FROM level ORDER BY nuclide_id, idx"):
        lv = {"energy": {"value": r["energy"], "unit": "keV"}}
        if r["energy_offset"]:
            lv["energy"]["offset"] = r["energy_offset"]
        if r["mass_excess"] is not None:
            lv["massExcess"] = {"value": repr(r["mass_excess"]), "unit": "keV", "uncertainty": repr(r["mass_excess_unc"])}
            if r["mass_excess_nds"] is not None:
                lv["massExcess"]["formats"] = {"NDS": r["mass_excess_nds"]}
            if r["mass_excess_systematics"]:
                lv["massExcess"]["isSystematics"] = "true"
        if r["spin_parity"] is not None:
            lv["spinParity"] = r["spin_parity"]
        if r["stable"]:
            lv["halflife"] = {"value": "STABLE"}
        elif r["half_life"] is not None:
            lv["halflife"] = {
                "value": whole(r["half_life"]), "unit": r["half_life_unit"], "uncertainty": json.loads(r["half_life_unc"]),
                "inSeconds": {"value": r["half_life_s"]} | ({} if r["half_life_s_unc"] is None else {"uncertainty": r["half_life_s_unc"]}),
            }
        if r["id"] in modes:
            lv["decayModes"] = modes[r["id"]]
        if r["abundance"] is not None:
            lv["abundance"] = {"value": whole(r["abundance"]), "uncertainty": json.loads(r["abundance_unc"]), "evaluatorInput": r["abundance_text"]}
        levels.setdefault(r["nuclide_id"], []).append(lv)
    out = []
    for r in con.execute("SELECT * FROM nuclide ORDER BY z, a"):
        x = {"name": r["name"], "z": r["z"], "n": r["n"], "a": r["a"], **values.get(r["id"], {})}
        if r["discovery_status"]:
            x["discovery"] = {k[10:]: (str(r[k]) if k == "discovery_year" else r[k]) for k in r.keys() if k.startswith("discovery_") and r[k] is not None}
        if links := json.loads(r["web_links"]):
            x["webLinks"] = links
        if r["id"] in levels:
            x["levels"] = levels[r["id"]]
        out.append(x)
    return out


# ---- ENSDF: datasets as the apps' own readers returned them ----

UNIT_S = {"Y": 31557600.0, "D": 86400.0, "H": 3600.0, "M": 60.0, "S": 1.0, "MS": 1e-3, "US": 1e-6, "NS": 1e-9, "PS": 1e-12, "FS": 1e-15, "AS": 1e-18}
DECAY = re.compile(r"^\s*(\d+)([A-Z]{1,2})\s+(\S+)\s+DECAY\b\s*(?:\((.*?)\))?")


def fnum(s):
    s = (s or "").strip().strip("()")
    try:
        return float(s)
    except ValueError:
        return None


def level_energy(s):
    """'76.5' -> 76.5; '0+X', 'X', '1234.5+Y' -> the number before the letter (0 for a bare letter), flagged as offset"""
    s = (s or "").strip().strip("()")
    v = fnum(s)
    if v is not None:
        return v, False
    m = re.match(r"^([0-9.]+(?:E[+-]?\d+)?)?\+?[A-Z]$", s) or re.match(r"^[A-Z]\+([0-9.]+)$", s)
    if m:
        return (float(m.group(1)) if m.group(1) else 0.0), True
    return None, False


def halflife_s(s):
    p = (s or "").split()
    if len(p) >= 2 and p[1] in UNIT_S:
        v = fnum(p[0])
        return v * UNIT_S[p[1]] if v is not None else None
    return None


def by_dataset(con, table, kind, order="id"):
    out = {}
    for r in con.execute(f"SELECT t.* FROM {table} t JOIN ensdf_dataset d ON d.id = t.dataset_id WHERE d.kind = ? ORDER BY t.dataset_id, t.{order}", (kind,)):
        out.setdefault(r["dataset_id"], []).append(r)
    return out


def decay_datasets(con: sqlite3.Connection):
    """Every decay dataset with one parent named, as decay-chains' reader gave it (see apps/decay-chains/tools/ensdf_decay.py)."""
    levels, gammas, feedings = (by_dataset(con, t, "decay") for t in ("ensdf_level", "ensdf_gamma", "ensdf_feeding"))
    parents, norms = by_dataset(con, "ensdf_parent", "decay", "idx"), by_dataset(con, "ensdf_normalization", "decay", "idx")
    for ds in con.execute("SELECT * FROM ensdf_dataset WHERE kind = 'decay' ORDER BY id"):
        m = DECAY.match(ds["dsid"])
        if not m:
            continue
        i = ds["id"]
        d = dict(parent_e=None, parent_offset=False, parent_t=None, nr=None, nt=None, br=None, nb=None, levels=[], gammas=[], alphas=[])
        if p := next((p for p in parents.get(i, []) if p["designator"] is None), None):
            d["parent_e"], d["parent_offset"] = level_energy(p["energy_text"])
            d["parent_t"] = halflife_s(p["half_life"])
        for n in norms.get(i, []):
            if n["designator"] is None and d["nr"] is None and d["nt"] is None and d["br"] is None:
                d["nr"], d["nt"], d["br"], d["nb"] = n["nr"], n["nt"], n["br"], n["nb"]
        index = {}
        for lv in levels.get(i, []):
            e, off = level_energy(lv["energy_text"])
            index[lv["id"]] = len(d["levels"])
            d["levels"].append(dict(e=e, offset=off, t=halflife_s(lv["half_life"]), ms=lv["isomer"] or "", feed=0.0, feed_known=False))
        for g in gammas.get(i, []):
            more = g["continuation"] or ""
            fl = re.findall(r"FL=\s*([0-9.]+)", more)
            d["gammas"].append(dict(
                e=g["energy"], ri=None if g["ri_unc"] in ("LT", "LE") else g["ri"], cc=g["cc"], ti=g["ti"],
                lv=index.get(g["level_id"], -1), fl=float(fl[-1]) if fl else None,
            ))
        for f in feedings.get(i, []):
            if f["level_id"] is None:
                continue
            cur = index[f["level_id"]]
            limit = f["intensity_unc"] in ("LT", "LE")
            if f["kind"] == "E":
                x = f["total"]
                if x is None:
                    parts = [v for v in (f["intensity"], f["ec"]) if v is not None]
                    x = sum(parts) if parts else None
            else:
                x = f["intensity"]
            if f["kind"] == "A" and f["energy"] is not None and x is not None and not limit:
                d["alphas"].append((f["energy"], x))
            if x is not None and not limit:
                d["levels"][cur]["feed"] += x
                d["levels"][cur]["feed_known"] = True
            d["levels"][cur].setdefault("kinds", set()).add(f["kind"])
        nucid = ds["nucid"]
        d.update(parent_a=int(m.group(1)), parent_sym=m.group(2), mode=m.group(3), tag=m.group(4) or "",
                 daughter_a=int(nucid[:-2] if nucid[-2:].isalpha() else nucid[:-1]), daughter_sym=re.sub(r"^\d+", "", nucid), dsid=ds["dsid"])
        yield d


# ---- CapGam and NIST, for capture-skyline ----

def capgam_records(con: sqlite3.Connection) -> list[dict]:
    """CapGam's datasets as its API gave them (the fields the app's scripts read), in the order of their file names."""
    name = {r["id"]: r for r in con.execute("SELECT id, symbol, z, n, a FROM nuclide")}
    gammas = {}
    for g in con.execute("SELECT * FROM capgam_gamma ORDER BY dataset_id, idx"):
        rec = {"gammaID": g["gamma_id"], "energy": {"value": g["energy"], "evaluatorInput": g["energy_text"]}, "isPrimaryGamma": bool(g["is_primary"])}
        for key, col in (("originalIntensity", "original"), ("absoluteIntensity", "absolute")):
            if g[col + "_text"] is not None or g[col] is not None:
                rec[key] = {"value": g[col], "evaluatorInput": g[col + "_text"]}
        gammas.setdefault(g["dataset_id"], []).append(rec)
    out = []
    for d in con.execute("SELECT * FROM capgam_dataset"):
        t, p = name[d["target_id"]], name[d["product_id"]]
        rec = {
            "target": {"z": t["z"], "n": t["n"], "a": t["a"], "element": d["target_element"], "symbol": t["symbol"]},
            "product": {"z": p["z"], "n": p["n"], "a": p["a"], "symbol": p["symbol"]},
            "dsid": d["dsid"], "fileName": d["file_name"], "modificationDate": d["modified"], "ensdfLink": d["ensdf_link"],
            "gammaRecords": gammas.get(d["id"], []),
        }
        if d["cross_section_text"] is not None or d["cross_section"] is not None:
            rec["crossSection"] = {"value": d["cross_section"], "evaluatorInput": d["cross_section_text"]}
        if d["nr_text"] is not None or d["nr"] is not None:
            rec["normalizationFactor"] = {"value": d["nr"], "evaluatorInput": d["nr_text"]}
        out.append(rec)
    return sorted(out, key=lambda r: r["fileName"] + ".json")       # as the files sorted on disk


def nist_table(con: sqlite3.Connection) -> dict:
    return {(r["z"], r["a"]): dict(sym=r["symbol"], mass=r["mass"], mass_txt=r["mass_text"], ab=r["abundance"],
                                   ab_txt=r["abundance_text"], saw=r["standard_weight"]) for r in con.execute("SELECT * FROM nist_isotope")}


def plain(s):
    """capture-skyline's reader took a field as a number only if it was written bare (no parentheses)."""
    try:
        return float((s or "").strip())
    except ValueError:
        return None


def capture_dataset(con: sqlite3.Connection, product_a: int, product_sym: str, dsid: str) -> list[dict]:
    """The (n,gamma) datasets of that name, as capture-skyline's reader parsed them: levels, gammas under them, NR."""
    hits = []
    for ds in con.execute("SELECT * FROM ensdf_dataset WHERE kind = 'capture' AND nucid = ? AND dsid = ?", (f"{product_a}{product_sym.upper()}", dsid.strip())):
        levels, index = [], {}
        for lv in con.execute("SELECT * FROM ensdf_level WHERE dataset_id = ? ORDER BY idx", (ds["id"],)):
            index[lv["id"]] = len(levels)
            levels.append(dict(e_txt=lv["energy_text"] or "", de=lv["energy_unc"] or "", e=plain(lv["energy_text"]), j=lv["spin_parity"] or "", q=lv["questionable"] or " "))
        gammas = []
        for g in con.execute("SELECT * FROM ensdf_gamma WHERE dataset_id = ? ORDER BY idx", (ds["id"],)):
            fl = re.findall(r"FL=\s*([0-9.]+)", g["continuation"] or "")
            gammas.append(dict(
                tok=((g["energy_text"] or "") + " " + (g["energy_unc"] or "")).strip(), e=plain(g["energy_text"]), de=g["energy_unc"] or "",
                ri=plain(g["ri_text"]), ri_txt=g["ri_text"] or "", cc=plain(g["cc_text"]), ti=plain(g["ti_text"]),
                flag=g["flag"] or " ", q=g["questionable"] or " ", lv=index.get(g["level_id"], -1), fl=float(fl[-1]) if fl else None,
            ))
        nr = None
        for n in con.execute("SELECT nr, designator FROM ensdf_normalization WHERE dataset_id = ? ORDER BY idx", (ds["id"],)):
            if n["designator"] is None and nr is None:
                nr = n["nr"]
        hits.append(dict(levels=levels, gammas=gammas, nr=nr))
    return hits


# ---- ENDF: the decay and yield files as the reactor app's reader returned them ----

def endf_decays(con: sqlite3.Connection) -> dict[tuple[int, int], dict]:
    """{(ZA, isomer): decay data}, with what the reactor app's build reads: half-life, mean light-particle energy,
    decay modes, the beta- spectrum (branches, and the continuous curve where the file has one), the description."""
    out = {}
    for m in con.execute("SELECT m.id, m.nuclide_id, m.state, m.description, d.* FROM endf_material m JOIN endf_decay d ON d.material_id = m.id ORDER BY m.file"):
        out[m["nuclide_id"], m["state"]] = dict(
            id=m["id"], stable=bool(m["stable"]), t12=m["half_life_s"] or 0.0, eavg=[m["e_light"], m["e_em"], m["e_heavy"]],
            description=m["description"], modes=[], spectra={})
    by_id = {d.pop("id"): d for d in out.values()}
    for r in con.execute("SELECT * FROM endf_decay_mode ORDER BY material_id, idx"):
        by_id[r["material_id"]]["modes"].append(dict(rtyp=r["rtyp"], rfs=r["daughter_state"], q=r["q"], br=r["branching"]))
    beta = {}
    for s in con.execute("SELECT * FROM endf_spectrum WHERE styp = 1"):
        beta[s["id"]] = by_id[s["material_id"]]["spectra"][1.0] = dict(
            fd=s["fd"], erav=s["mean_energy"], fc=s["fc"], lines=[],
            cont=dict(pts=[tuple(p) for p in json.loads(s["continuum"])]) if s["continuum"] else None)
    for r in con.execute("SELECT l.* FROM endf_line l JOIN endf_spectrum s ON s.id = l.spectrum_id WHERE s.styp = 1 ORDER BY l.spectrum_id, l.idx"):
        beta[r["spectrum_id"]]["lines"].append(dict(e=r["energy"], type=r["type"], ri=r["intensity"]))
    return out


def endf_yields(con: sqlite3.Connection, file: str, energy: float) -> tuple[dict, dict]:
    """The independent and the cumulative yields of one fissioning nuclide at one neutron energy,
    each as {(ZA, isomer): (yield, uncertainty)}."""
    rows = con.execute(
        "SELECT y.* FROM endf_yield y JOIN endf_material m ON m.id = y.material_id WHERE m.file = ? AND y.energy = ?", (file, energy)
    ).fetchall()
    return tuple({(r["product_id"], r["product_state"]): (r[kind], r[kind + "_unc"]) for r in rows if r[kind] is not None}
                 for kind in ("independent", "cumulative"))
