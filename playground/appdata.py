"""What the apps ask the API for as they go: the tables their build scripts wrote in apps.sqlite."""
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
    """Every level scheme Capture Skyline has, in brief: {CapGam's file name: [levels, capture state, ground state]},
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
