"""What Neutron Captures asks the API for as it starts: CapGam's datasets and NIST's isotope table, packed for the page.

Nothing is changed on the way: energies are kept as the evaluator wrote them ("4745.0 8"), intensities as CapGam
gives them. One thing is worked out: the neutron separation energy of each product, from NIST's atomic masses.
The level schemes of the second view are another matter: the app's build writes those (appdata.capture_scheme).
"""
import sqlite3

MN = 1.00866491595          # the neutron's mass, u
U = 931494.10242            # 1 u in keV (CODATA 2018)


def num(v):
    """A number to six figures; whole where it is whole."""
    if v is None:
        return None
    s = float("%.6g" % v)
    return int(s) if s == int(s) and abs(s) < 1e15 else s


def skyline(con: sqlite3.Connection) -> dict:
    """{baked, ds, el, nat, sym}. ds, one per CapGam dataset in the order of Z, A and dataset name: z, a, sym the target;
    dsid, file, mod, pdf CapGam's names, date and link; xs the thermal capture cross section in barns [value, as
    written] or null; nr ENSDF's normalization or null; sn the neutron separation energy of the product in keV;
    ab the target's natural abundance; e the lines' energies as written, joined by "|", in order of energy; i per line
    the intensity per 100 captures where nr is given, else relative; p per line 1 for a primary. el: per Z the
    targets' symbol and element name. nat: per element with natural isotopes [[A, abundance, relative atomic mass],
    ...]; sym: its symbol. baked: the day CapGam was read."""
    nist = {(r["z"], r["a"]): r for r in con.execute("SELECT z, a, symbol, mass, abundance FROM nist_isotope")}
    lines = {}
    for g in con.execute("SELECT dataset_id, energy, energy_text, is_primary, original, absolute FROM capgam_gamma ORDER BY dataset_id, idx"):
        lines.setdefault(g["dataset_id"], []).append(g)
    ds, names = [], {}
    for d in con.execute("""SELECT d.*, t.z, t.a, t.symbol FROM capgam_dataset d JOIN nuclide t ON t.id = d.target_id
                            ORDER BY d.file_name || '.json'"""):
        z, a = d["z"], d["a"]
        names[z] = [d["symbol"], d["target_element"].capitalize()]
        g = sorted(lines.get(d["id"], []), key=lambda x: x["energy"])
        col = "absolute" if d["nr"] is not None else "original"
        ds.append({"z": z, "a": a, "sym": d["symbol"], "dsid": d["dsid"], "file": d["file_name"], "mod": d["modified"], "pdf": d["ensdf_link"],
                   "xs": [num(d["cross_section"]), d["cross_section_text"]] if d["cross_section"] is not None else None,
                   "nr": num(d["nr"]), "sn": round((nist[z, a]["mass"] + MN - nist[z, a + 1]["mass"]) * U, 2), "ab": nist[z, a]["abundance"],
                   "e": "|".join(x["energy_text"] for x in g), "i": [num(x[col]) for x in g], "p": "".join("1" if x["is_primary"] else "0" for x in g)})
    ds.sort(key=lambda r: (r["z"], r["a"], r["dsid"]))
    nat = {}
    for (z, a), v in sorted(nist.items()):
        if v["abundance"]:
            nat.setdefault(z, []).append([a, v["abundance"], v["mass"]])
    sym = {z: nist[z, nat[z][0][0]]["symbol"] for z in nat} | {1: "H"}       # NIST lists hydrogen's isotopes as H, D, T
    read = con.execute("SELECT version FROM source WHERE name = 'capgam'").fetchone()[0]
    return {"baked": read, "ds": ds, "el": dict(sorted(names.items())), "nat": nat, "sym": sym}


def separation(con: sqlite3.Connection) -> dict[str, float]:
    """The energy of a capture, keV, by target (40Ar): NuDat's neutron separation energy of the nuclide made, for the isotopes found in nature."""
    return {f"{r['a']}{r['symbol']}": num(r["value"]) for r in con.execute("""SELECT i.a, n.symbol, v.value FROM nist_isotope i JOIN nuclide n ON n.z = i.z AND n.a = i.a + 1
        JOIN nuclide_value v ON v.nuclide_id = n.id AND v.quantity = 'separationEnergies.neutronSeparationEnergy' WHERE i.abundance > 0""")}


COEFFICIENTS: dict[str, dict[int, float]] = {}       # worked out once: it takes most of a second


def conversion(con: sqlite3.Connection, app: sqlite3.Connection) -> dict[str, dict[int, float]]:
    """The total conversion coefficients the level schemes lack and ENSDF has in another dataset of the same nuclide, its
    adopted levels first: CapGam's name of the dataset -> place among the scheme's gamma rays -> coefficient. Taken within
    0.4 keV, and from 0.01 on. Without them a line such as the 89 keV of 156Gd would count as a photon every time."""
    if COEFFICIENTS:
        return COEFFICIENTS
    known = {}
    for r in con.execute("""SELECT c.file_name AS file, d.kind, g.energy, g.cc FROM capgam_dataset c JOIN ensdf_dataset d ON d.nuclide_id = c.product_id
                            JOIN ensdf_gamma g ON g.dataset_id = d.id WHERE g.cc >= 0.01 AND g.energy > 0"""):
        known.setdefault(r["file"], []).append((r["energy"], r["kind"] != "adopted", r["cc"]))
    out = {}
    for g in app.execute("SELECT file, idx, energy_text FROM capture_skyline_gamma WHERE cc IS NULL AND ri > 0"):
        e = float(g["energy_text"].split()[0])
        if near := [(abs(x - e) > 0.15, other, abs(x - e), cc) for x, other, cc in known.get(g["file"], []) if abs(x - e) < 0.4]:
            out.setdefault(g["file"], {})[g["idx"]] = num(min(near)[3])
    COEFFICIENTS.update(out)
    return out
