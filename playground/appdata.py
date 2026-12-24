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
