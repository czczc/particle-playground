"""What the apps ask the API for as they go: the tables their build scripts wrote in apps.sqlite."""
import base64
import json
import sqlite3

W = 200         # Decay Chains names a nuclide by Z * 200 + N


def chain_lines(con: sqlite3.Connection, states: list[tuple[int, int]]) -> dict[str, list[list[float]]]:
    """The lines of every decay mode of the states asked for, each state a (Z * 200 + N, state) pair.
    {"Z*200+N.state.mode": [gammas, alphas]}, each a flat list energy, intensity, energy, intensity ..."""
    out = {}
    for zn, state in states:
        for mode, kind, energy, intensity in con.execute(
                "SELECT mode, kind, energy, intensity FROM decay_chains_line WHERE z = ? AND n = ? AND state = ? ORDER BY rowid",
                (zn // W, zn % W, state)):
            out.setdefault(f"{zn}.{state}.{mode}", [[], []])[kind == "a"] += [energy, intensity]
    return out


def chain_lines_near(con: sqlite3.Connection, kind: str, energy: float, window: float, least: float = 0, limit: int = 300) -> dict:
    """Lines of one kind (g or a) within the window of an energy, of at least an intensity, among the states Decay Chains
    follows: how many there are, and the nearest, the stronger first of two equally near.
    Each is [Z * 200 + N, state, mode, energy, intensity]."""
    where = "FROM decay_chains_line WHERE kind = ? AND followed AND abs(energy - ?) <= ? AND abs(intensity) >= ?"
    args = (kind, energy, window, least)
    rows = con.execute(f"SELECT z * {W} + n, state, mode, energy, intensity {where} ORDER BY abs(energy - ?), abs(intensity) DESC, rowid LIMIT ?",
                       (*args, energy, limit))
    return {"total": con.execute(f"SELECT count(*) {where}", args).fetchone()[0], "lines": [list(r) for r in rows]}


def capture_schemes(con: sqlite3.Connection) -> dict[str, list[int]]:
    """Every level scheme Neutron Captures has, in brief: {CapGam's file name: [levels, capture state, ground state]},
    the two states by their place among the levels, -1 where the dataset has none."""
    return {r[0]: list(r[1:]) for r in con.execute(
        "SELECT s.file, (SELECT count(*) FROM capture_skyline_level l WHERE l.file = s.file), s.cap, s.gs FROM capture_skyline_scheme s")}


def capture_scheme(con: sqlite3.Connection, file: str) -> dict | None:
    """One level scheme, in the shape the cascade view reads (apps/capture-skyline/tools/bake_levels.py describes it)."""
    s = con.execute("SELECT * FROM capture_skyline_scheme WHERE file = ?", (file,)).fetchone()
    if s is None:
        return None
    rows = lambda table, columns: [list(r) for r in con.execute(f"SELECT {columns} FROM capture_skyline_{table} WHERE file = ? ORDER BY idx", (file,))]
    return {"A": s["a"], "cap": s["cap"], "gs": s["gs"], "lv": rows("level", "energy, energy_text, spin_parity, doubtful"),
            "g": rows("gamma", "from_level, to_level, energy_text, ri, cc, share"),
            "un": s["unplaced"], "nr": s["nr"], "extra": json.loads(s["extra"])}


def history_stats(con: sqlite3.Connection) -> dict:
    """What PDG History's build worked out over every entry, in the shape the page reads: the report card (cal), the
    largest moves between editions (jumps), the widest scale factors (tense), the searches (hunts), and single counts."""
    rows = lambda table: [list(r)[1:] for r in con.execute(f"SELECT * FROM pdg_history_{table} ORDER BY idx")]
    cal = [dict(r) | {"hist": json.loads(r["hist"])} for r in con.execute("SELECT * FROM pdg_history_calibration ORDER BY year")]
    return {"cal": cal, "jumps": rows("jump"), "tense": rows("tense"), "hunts": rows("hunt")} | dict(con.execute("SELECT name, value FROM pdg_history_count"))


def pins(con: sqlite3.Connection) -> dict:
    """Particle Pins whole, in the shape the page reads: {info, file, hbar, p: the pins, left: the entries without one}.
    A pin has what there is of: i identifier, n name, f family, m its mass and w its width or lifetime (k says which: G
    or T), each {id, x text, u unit, p power of ten, v value, hi, lo, q qualifier, a, b}; I, G, J, P, C; c charges;
    q quarks; cs the charge state taken; fl its plant in the Flora."""
    keys = ("id", "x", "u", "p", "v", "hi", "lo", "q", "a", "b")
    columns = ("id", "text", "unit", "power", "value", "hi", "lo", "q", "a", "b")
    part = lambda r, m: {k: r[f"{m}_{c}"] for k, c in zip(keys, columns)}
    out = []
    for r in con.execute("SELECT * FROM particle_pins_pin ORDER BY idx"):
        pin = {"i": r["pdgid"], "n": r["name"], "f": r["family"], "m": part(r, "m"), "k": r["how"], "w": part(r, "w") if r["w_id"] else None,
               "I": r["i"], "G": r["g"], "J": r["j"], "P": r["p"], "C": r["c"], "c": json.loads(r["charges"]) if r["charges"] else None,
               "q": r["quarks"], "cs": r["charge_state"], "fl": r["flora"]}
        for part_ in (pin["m"], pin["w"] or {}, pin):                 # a key is there only where there is a value
            for k in [k for k, v in part_.items() if v is None]:
                del part_[k]
        out.append(pin)
    info = dict(con.execute("SELECT name, value FROM particle_pins_info"))
    return {"info": {k: info[k] for k in ("citation", "license", "data_release_timestamp") if k in info}, "file": info["file"], "hbar": info["hbar"],
            "p": out, "left": [list(r) for r in con.execute("SELECT pdgid, name, why FROM particle_pins_left ORDER BY idx")]}


def chart(con: sqlite3.Connection) -> dict:
    """The Chart of Nuclides whole, in the shape the page reads: {date, ensdf, sym, names, cols, rows}. cols: one number
    per nuclide and column, in the order of Z and N; a column that is mostly empty is {index: value}. rows: per nuclide
    [half-life as stated, half-life short, spin and parity, decay modes, 1 if the mass is from systematics, isomers,
    where discovered, page flags, gamma lines]."""
    cur = con.execute("SELECT * FROM chart_of_nuclides_nuclide ORDER BY idx")
    names = [d[0] for d in cur.description]
    first = names.index("hl")                          # the numbers stand before it, after idx; then the row
    table = cur.fetchall()
    cols = {}
    for k in range(1, first):
        col = [r[k] for r in table]
        filled = sum(v is not None for v in col)
        cols[names[k]] = col if filled * 2 > len(col) else {str(i): v for i, v in enumerate(col) if v is not None}
    rows = [[r["hl"], r["hs"], r["jp"], json.loads(r["md"]), r["sys"], json.loads(r["iso"]), r["lab"], r["lnk"], json.loads(r["g"])] for r in table]
    elements = con.execute("SELECT symbol, name FROM chart_of_nuclides_element ORDER BY z").fetchall()
    return dict(con.execute("SELECT name, value FROM chart_of_nuclides_info")) | {
        "sym": [e["symbol"] for e in elements], "names": [e["name"] for e in elements], "cols": cols, "rows": rows}


def chains(con: sqlite3.Connection) -> dict:
    """Decay Chains' nuclides whole, in the shape the page reads: {date, sym, nuc}. Each of nuc: [Z, N, log10 of the
    half-life in s (99 stable, null none), half-life as stated, spin and parity, [mode, percent, qualifier] ...,
    abundance %, [Q(beta-), Q(alpha), Q(EC)] keV, isomers, mass excess keV, 1 if that is from systematics, NuDat page
    flags, {"state:mode": [[isomer of the product, share], ...]}]."""
    info = dict(con.execute("SELECT name, value FROM decay_chains_info"))
    nuc = [[r["z"], r["n"], r["lt"], r["hl"], r["jp"], json.loads(r["modes"]), r["ab"], [r["qb"], r["qa"], r["qec"]], json.loads(r["iso"]),
            r["me"], r["me_syst"], r["pages"], json.loads(r["feeds"])] for r in con.execute("SELECT * FROM decay_chains_nuclide ORDER BY idx")]
    return {"date": info["date"], "sym": json.loads(info["sym"]), "nuc": nuc}


def flora(con: sqlite3.Connection) -> dict:
    """Particle Garden whole, in the shape the page reads: {baked, pdg, rows, anti}. A row: [Monte Carlo
    number, name, class, charge in thirds, mass, width in GeV, channels, source?]; a channel: [branching fraction,
    [daughters], source?]. A row's source: {id, m and w as the Review prints them, k
    (G a width, T a lifetime), om, ow the table's old numbers}; a channel's: [PDG identifier, printed value, what was
    done to it], the identifier empty where the number is not the PDG's. anti: [number, name] of what has a name only,
    the antiparticles and the generator's codes that some channels end in."""
    channels = {}
    for c in con.execute("SELECT * FROM particle_flora_channel ORDER BY particle, idx"):
        channels.setdefault(c["particle"], []).append([c["br"], json.loads(c["daughters"])] + ([[c["pdgid"], c["printed"], c["note"]]] if c["pdgid"] is not None else []))
    rows = []
    for r in con.execute("SELECT * FROM particle_flora_particle ORDER BY idx"):
        row = [r["code"], r["name"], r["class"], r["charge"], r["mass"], r["width"], channels.get(r["idx"], [])]
        if r["pdgid"] is not None:
            source = {"id": r["pdgid"], "m": r["mass_text"], "om": r["old_mass"], "ow": r["old_width"], "w": r["width_text"], "k": r["width_from"]}
            row.append({k: v for k, v in source.items() if v is not None})
        rows.append(row)
    info = dict(con.execute("SELECT name, value FROM particle_flora_info"))
    return {"baked": info["baked"], "pdg": {k: info[k] for k in ("citation", "license", "file")}, "rows": rows,
            "anti": [list(a) for a in con.execute("SELECT code, name FROM particle_flora_antiparticle ORDER BY idx")]}


def history_index(con: sqlite3.Connection) -> dict:
    """PDG History's list of identifiers, in the shape the page reads: {info, file, editions, nodes}. A node: [identifier,
    the place in nodes of the one it stands under (-1 at a root), description, data type, flags, editions that hold
    a value for it, the earliest of them, measurements in the latest Listings]."""
    info = dict(con.execute("SELECT name, value FROM pdg_history_info"))
    return {"info": {k: info[k] for k in ("edition", "citation", "license", "data_release_timestamp", "schema_version")}, "file": info["file"],
            "editions": json.loads(info["editions"]),
            "nodes": [list(r) for r in con.execute("SELECT pdgid, parent, description, data_type, flags, editions, first_edition, measurements FROM pdg_history_node ORDER BY idx")]}


def playbill(con: sqlite3.Connection) -> dict:
    """Particle Experiments whole, in the shape the page reads. acts: per technique code on the bills [code, name,
    kind, measurements, used, papers, values held, values resting on it alone, by year, most-measured particles,
    largest holdings, by field and year]. off: the codes left off. q, roots: the quantities and particles named.
    book: the Summary Table's values and who holds them. And the counts."""
    one = {name: json.loads(value) for name, value in con.execute("SELECT name, value FROM pdg_playbill_info")}
    rows = lambda table, columns: [list(r) for r in con.execute(f"SELECT {columns} FROM pdg_playbill_{table} ORDER BY idx")]
    acts = [[*list(r)[1:9], *(json.loads(r[k]) for k in ("by_year", "roots", "top", "by_field"))] for r in con.execute("SELECT * FROM pdg_playbill_act ORDER BY idx")]
    return {"info": one["info"], "total": one["total"], "blank": one["blank"], "coded": one["coded"], "codes": one["codes"],
            "off": rows("off", "code, name, measurements, held"), "offMeas": one["offMeas"], "shown": one["shown"], "keyed": one["keyed"], "keyedMeas": one["keyedMeas"],
            "fields": rows("field", "key, label, sections"), "book": one["book"], "oldest": rows("oldest", "year, quantity, code, reference, held"),
            "acts": acts, "roots": [r[0] for r in con.execute("SELECT html FROM pdg_playbill_root ORDER BY idx")], "q": rows("quantity", "pdgid, html, root")}


def reactor(con: sqlite3.Connection) -> dict:
    """Reactor Antineutrinos whole, in the shape the page reads: {fuels, nuc}. A nuclide has z, a, m (isomer number), l (1
    if the decay sublibrary has it), yi and yc (independent and cumulative yield per fission of each fuel), s (1 if
    stable), t (half-life in s), md (decay modes), and what there is of: b (beta-minus branches), f (1 if they are
    fitted), mnu (the file's mean neutrino energy), src and mb (what its beta data rest on)."""
    fuels = [{"name": r["name"], "file": r["file"], "e": r["energy"]} for r in con.execute("SELECT * FROM reactor_antineutrinos_fuel ORDER BY idx")]
    nuc = []
    for r in con.execute("SELECT * FROM reactor_antineutrinos_nuclide ORDER BY idx"):
        n = {"z": r["z"], "a": r["a"], "m": r["m"], "l": r["l"], "yi": json.loads(r["yi"]), "yc": json.loads(r["yc"]), "s": r["s"], "t": r["t"], "md": json.loads(r["md"])}
        n |= {k: json.loads(r[k]) if k in ("b", "mb") else r[k] for k in ("b", "f", "mnu", "src", "mb") if r[k] is not None}
        nuc.append(n)
    return {"fuels": fuels, "nuc": nuc}


def packed(v: bytes | None) -> str | None:
    return None if v is None else base64.b64encode(v).decode()


def neutron_index(con: sqlite3.Connection) -> dict:
    """A Neutron in Matter's list, in the shape the page reads: {library, ace, kT, T, tol, emax, cap, angE, el}. el, per
    element symbol: z, name, sum of the natural abundances in percent, iso [[A, abundance %, atomic mass u], ...] and
    w the atomic weight that follows from them."""
    out = {k: json.loads(v) for k, v in con.execute("SELECT name, value FROM neutron_in_matter_info")}
    iso = {}
    for r in con.execute("SELECT z, a, ab, m FROM neutron_in_matter_nuclide ORDER BY z, a"):
        iso.setdefault(r["z"], []).append([r["a"], r["ab"], r["m"]])
    out["el"] = {e["sym"]: {"z": e["z"], "name": e["name"], "sum": e["sum"], "iso": iso[e["z"]], "w": e["w"]}
                 for e in con.execute("SELECT * FROM neutron_in_matter_element ORDER BY z")}
    return out


def neutron_element(con: sqlite3.Connection, sym: str) -> dict | None:
    """One element's nuclides, in the shape the page reads: {sym, z, iso}; the packed arrays in base64."""
    e = con.execute("SELECT z FROM neutron_in_matter_element WHERE sym = ?", (sym,)).fetchone()
    if e is None:
        return None
    iso = []
    for r in con.execute("SELECT * FROM neutron_in_matter_nuclide WHERE z = ? ORDER BY a", (e["z"],)):
        d = {k: r[k] for k in ("a", "ab", "awr", "m", "np")}
        d |= {k: r[k] if k in ("xl", "a0") else packed(r[k]) for k in ("E", "el", "g", "x", "xl", "f", "ang", "a0", "n") if r[k] is not None}
        if r["nn_e"] is not None:
            d["nn"] = {"e": json.loads(r["nn_e"]), "y": json.loads(r["nn_y"]), "r": packed(r["nn_r"]), "rm": packed(r["nn_rm"]), "mu": packed(r["nn_mu"])}
        iso.append(d)
    return {"sym": sym, "z": e["z"], "iso": iso}


def neutron_bound(con: sqlite3.Connection, name: str) -> dict | None:
    """Hydrogen bound in water (h2o) or polyethylene (poly), in the shape the page reads; the packed arrays in base64."""
    r = con.execute("SELECT * FROM neutron_in_matter_bound WHERE id = ?", (name,)).fetchone()
    return r and {k: packed(r[k]) if isinstance(r[k], bytes) else r[k] for k in r.keys() if r[k] is not None}


def shielding_element(con: sqlite3.Connection, sym: str) -> dict | None:
    """One element's photon cross sections, in the shape the page reads: {sym, z, e, coh, inc, pe, pair}: energies in
    eV (an absorption edge twice) and barns per atom of coherent and incoherent scattering, photoelectric absorption
    and pair production at each."""
    r = con.execute("SELECT * FROM shielding_photon WHERE sym = ?", (sym,)).fetchone()
    return r and {"sym": r["sym"], "z": r["z"]} | {k: json.loads(r[k]) for k in ("e", "coh", "inc", "pe", "pair")}


def shielding_capture(con: sqlite3.Connection, sym: str) -> dict | None:
    """The capture γ rays of one element's nuclides, in the shape the page reads: {sym, z, iso: [{a, file, dsid,
    normalized, sn, listed, e, i}]}; iso is empty where CapGam has nothing for the element. None: no such element."""
    el = con.execute("SELECT z FROM shielding_photon WHERE sym = ?", (sym,)).fetchone()
    if el is None:
        return None
    iso = [{k: json.loads(r[k]) if k in ("e", "i") else r[k] for k in ("a", "file", "dsid", "normalized", "sn", "listed", "e", "i")}
           for r in con.execute("SELECT * FROM shielding_capture WHERE z = ? ORDER BY a", (el["z"],))]
    return {"sym": sym, "z": el["z"], "iso": iso}


def shielding_fast(con: sqlite3.Connection, sym: str) -> dict | None:
    """The γ rays of the reactions of fast neutrons with one element's nuclides, in the shape the page reads: {sym, z, bins,
    iso: [{a, n: {e, y, lines, w}, x: the same}]}, w in base64; n or x is left out where the library has none."""
    el = con.execute("SELECT z FROM shielding_photon WHERE sym = ?", (sym,)).fetchone()
    if el is None:
        return None
    iso = {}
    for r in con.execute("SELECT * FROM shielding_fast WHERE z = ? ORDER BY a, channel", (el["z"],)):
        iso.setdefault(r["a"], {"a": r["a"]})[r["channel"]] = {k: json.loads(r[k]) for k in ("e", "y", "lines")} | {"w": base64.b64encode(r["w"]).decode()}
    bins = json.loads(con.execute("SELECT value FROM shielding_info WHERE name = 'bins'").fetchone()[0])
    return {"sym": sym, "z": el["z"], "bins": bins, "iso": list(iso.values())}


def sprocess(con: sqlite3.Connection) -> dict:
    """The s-process whole, in the shape the page reads: {library, ace, temperature, nudat, solar, kT, seed, sym, names,
    el, nuc}. el: symbol -> [Z, solar abundance (Si = 1e6), its 1 sigma]. A nuc row: [Z, A, half-life in s or null,
    half-life as NuDat prints it, decays followed [[dZ, dA, share]], Maxwellian-averaged (n,gamma) cross section in mb
    at each kT or null, solar abundance, 1 if the path from 56Fe can reach it, isomers living over an hour, KADoNiS at
    30 keV [mb, uncertainty, flag] or null, 1 if Neutron Captures has a tower for it]."""
    out = {k: json.loads(v) for k, v in con.execute("SELECT name, value FROM s_process_info")}
    elements = con.execute("SELECT * FROM s_process_element ORDER BY z").fetchall()
    load = lambda v: None if v is None else json.loads(v)
    return out | {
        "sym": [e["sym"] for e in elements], "names": [e["name"] for e in elements],
        "el": {e["sym"]: [e["z"], e["solar"], e["sigma"]] for e in elements if e["solar"] is not None},
        "nuc": [[r["z"], r["a"], r["half_life"], r["half_life_text"], json.loads(r["decays"]), load(r["macs"]), r["solar"], r["reachable"],
                 json.loads(r["isomers"]), load(r["kadonis"]), r["tower"]] for r in con.execute("SELECT * FROM s_process_nuclide ORDER BY idx")],
    }


def hadron_cross_sections(con: sqlite3.Connection) -> dict:
    """The hadron cross-section app's whole set: {beams, nucleons, fit, glauber, pdg, sets (a count), points (a count),
    targets, data}. beams: code -> {label, mass in GeV}. targets: [{sym, name, z, weight (g/mol), material, density
    (g/cm3), isotope, radius (fm)}], material and density null where no mean free path is worked out, isotope (the
    most abundant one's mass number) and its rms charge radius null for a nucleon and the deuteron. A set of `data`: {id, beam, target,
    kind, word, source, given, note, refs, points}, a point being [p, p low, p high (GeV/c), sigma, + error, - error,
    + stat, - stat, + syst, - syst (mb), index into refs]."""
    out = {k: json.loads(v) for k, v in con.execute("SELECT name, value FROM hadron_xs_info")}
    return out | {
        "targets": [dict(r) for r in con.execute("SELECT sym, name, z, weight, material, density, isotope, radius FROM hadron_xs_target ORDER BY sort")],
        "data": [dict(r) | {"refs": json.loads(r["refs"]), "points": json.loads(r["points"])}
                 for r in con.execute("SELECT id, beam, target, kind, word, source, given, note, refs, points FROM hadron_xs_set ORDER BY id")],
    }


def neutrino_cross_sections(con: sqlite3.Connection) -> dict:
    """The neutrino cross-section app's whole set: {constants, deep, materials, genie, marley, sets (a count), points (a
    count), data}.
    constants: what the page calculates with (GeV, fm, cm). deep: {nu, nubar}, each a list of [E (GeV), charged-current
    cross section (cm2), + and - uncertainty (%), neutral-current cross section, + and - uncertainty] on an isoscalar
    nucleon, as Cooper-Sarkar, Mertsch and Sarkar calculated them. materials: [{key, name, density (g/cm3), atoms:
    [{sym, z, count, a, weight (g/mol), radius (fm)}]}], a and radius being the most abundant isotope's mass number and
    its rms charge radius (null for hydrogen). genie: {tune, release, E: 199 energies (GeV), models, atoms: {Ar40: {numu:
    {"cc:qe": [...]}}}}, GENIE's cross sections for one atom in its own unit, GeV^-2, at those energies, added up by
    kind. marley: {file, z, a, sym, mass and daughter (the atoms' masses, GeV), radius (fm, times A^(1/3)), levels: [[the
    excitation energy of 40K (MeV), the strength, 0 Fermi or 1 Gamow-Teller]]}. A set of `data`: {id, nu, kind, per, target, given, reaction, note, ref,
    points}, a point being [E, E low, E high (GeV), value, + error, - error, + stat, - stat, + syst, - syst], the value
    a cross section in cm2 where `given` is sigma, and one divided by the energy, in cm2/GeV, where it is ratio."""
    out = {k: json.loads(v) for k, v in con.execute("SELECT name, value FROM neutrino_xs_info")}
    return out | {"data": [dict(r) | {"points": json.loads(r["points"])}
                           for r in con.execute("SELECT id, nu, kind, per, target, given, reaction, note, ref, points FROM neutrino_xs_set ORDER BY id")]}


def stopping_materials(con: sqlite3.Connection) -> dict:
    """The stopping-power app's whole set but the muon tables: {source, url, method, parameters, bremsstrahlung,
    electron, u, particles, atoms, radiative, materials}. radiative: {t: kinetic energies in MeV, z: {Z: an electron's
    radiative loss in that element at each, MeV cm2/g}}. A particle: {name, label, mass (MeV), mass_text, charge, source}. atoms: Z ->
    [symbol, atomic weight, mean excitation energy of the element's own entry (eV), its state]. A material: the columns
    of stopping_power_material, `used` as a list, and parts: [[Z, atoms in the formula, share of the mass]]."""
    out = {k: json.loads(v) for k, v in con.execute("SELECT name, value FROM stopping_power_info")}
    parts = {}
    for r in con.execute("SELECT material_id, z, atoms, weight FROM stopping_power_element ORDER BY material_id, sort"):
        parts.setdefault(r[0], []).append(list(r[1:]))
    lost = {}
    for z, loss in con.execute("SELECT z, loss FROM stopping_power_brems ORDER BY z, t"):
        lost.setdefault(z, []).append(float(f"{loss:.6g}"))
    return out | {
        "radiative": {"t": [r[0] for r in con.execute("SELECT DISTINCT t FROM stopping_power_brems ORDER BY t")], "z": lost},
        "particles": [dict(r) for r in con.execute("SELECT name, label, mass, mass_text, charge, source FROM stopping_power_particle ORDER BY sort")],
        "atoms": {r["z"]: [r["symbol"], r["weight"], r["i_ev"], r["state"]] for r in con.execute("SELECT * FROM stopping_power_atom ORDER BY z")},
        "materials": [dict(r) | {"used": r["used"] and json.loads(r["used"]), "parts": parts[r["id"]]}
                      for r in con.execute("SELECT * FROM stopping_power_material ORDER BY id")],
    }


def stopping_muons(con: sqlite3.Connection, name: str) -> dict | None:
    """The PDG's muon table of a material, by columns: t, p (MeV, MeV/c), ionization, brems, pair, photonuclear,
    radiative, total, restricted (MeV cm2/g), csda (g/cm2), delta, beta; and its table of b(E): e (GeV) and the four b
    (1e-6 cm2/g). None where there is no such material or it has no table."""
    m = con.execute("SELECT id FROM stopping_power_material WHERE name = ?", (name,)).fetchone()
    rows = m and con.execute("SELECT * FROM stopping_power_muon WHERE material_id = ? ORDER BY t", (m["id"],)).fetchall()
    if not rows:
        return None
    b = con.execute("SELECT e, brems, pair, nuclear, total FROM stopping_power_b WHERE material_id = ? ORDER BY e", (m["id"],)).fetchall()
    return {k: [r[k] for r in rows] for k in rows[0].keys() if k != "material_id"} | {"b": {k: [r[k] for r in b] for k in (b[0].keys() if b else [])}}
