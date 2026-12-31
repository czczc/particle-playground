"""What Kinematics asks for: the masses of nuclides and particles with their main decays, and the levels of nuclides."""
import json
import sqlite3
from functools import lru_cache

from .data import APPDATA, connect

NOT_FREE = (1, 2, 3, 4, 5, 6, 21)                   # Monte Carlo numbers of quarks and the gluon
MODES = ("a", "B-", "EC", "EC+B+", "B+", "p", "n")  # the decays of nuclides the app can work out


def data(con: sqlite3.Connection, apps: sqlite3.Connection) -> dict:
    """`nuc`: per nuclide with a mass [Z, A, mass excess in keV, 1 if it is an estimate, [[decay mode, percent or null], ...]]
    (NuDat, ground states). `par`: [Monte Carlo number, name, charge, mass in MeV, width in GeV, entry of the Review], of
    antiparticles only the particle. `dec`: per Monte Carlo number [[fraction, [products], the fraction as the Review
    prints it, what was done to it], ...] for the channels the Review gives a fraction for."""
    modes: dict[int, list] = {}
    marks = ",".join("?" * len(MODES))
    for r in con.execute(f"SELECT l.nuclide_id, m.mode, m.value FROM decay_mode m JOIN level l ON l.id = m.level_id WHERE l.idx = 0 AND m.observed = 1 AND m.mode IN ({marks}) ORDER BY m.level_id, m.idx", MODES):
        modes.setdefault(r["nuclide_id"], []).append([r["mode"], r["value"]])
    nuclides = {"1n" if r["z"] == 0 and r["a"] == 1 else r["name"]: [r["z"], r["a"], r["mass_excess"], r["sy"], modes.get(r["id"], [])] for r in con.execute(
        "SELECT n.id, n.name, n.z, n.a, l.mass_excess, coalesce(l.mass_excess_systematics, 0) AS sy FROM nuclide n JOIN level l ON l.nuclide_id = n.id AND l.idx = 0 WHERE l.mass_excess IS NOT NULL ORDER BY n.z, n.a")}
    free = ",".join(map(str, NOT_FREE))
    particles = [[r["code"], r["name"], r["charge"] // 3, round(r["mass"] * 1000, 9), r["width"], r["pdgid"]]
                 for r in apps.execute(f"SELECT * FROM particle_flora_particle WHERE code NOT IN ({free}) ORDER BY idx")]
    known, decays = {p[0] for p in particles}, {}
    for r in apps.execute("SELECT p.code, c.br, c.daughters, c.printed, c.note FROM particle_flora_channel c JOIN particle_flora_particle p ON p.idx = c.particle WHERE c.printed IS NOT NULL AND c.br > 0 ORDER BY p.idx, c.br DESC, c.idx"):
        made = json.loads(r["daughters"])
        if r["code"] in known and all(abs(d) in known for d in made):
            decays.setdefault(r["code"], []).append([r["br"], made, r["printed"], r["note"] or ""])
    return {"nuc": nuclides, "par": particles, "dec": decays}


def opens(con: sqlite3.Connection, nid: int) -> str | None:
    """What a nuclide's page opens the app with, before its name: its own decay, or neutrons on it if it has none the app
    can work out. None without a mass."""
    ground = con.execute("SELECT id FROM level WHERE nuclide_id = ? AND idx = 0 AND mass_excess IS NOT NULL", (nid,)).fetchone()
    if not ground:
        return None
    marks = ",".join("?" * len(MODES))
    return "b=" if con.execute(f"SELECT 1 FROM decay_mode WHERE level_id = ? AND observed = 1 AND mode IN ({marks})", (ground["id"], *MODES)).fetchone() else "b=neutron&t="


@lru_cache
def decaying() -> set[int]:
    """The Monte Carlo numbers of the particles whose decays the app lists."""
    if not APPDATA.exists():
        return set()
    con = connect(APPDATA)
    try:
        return {r[0] for r in con.execute("SELECT DISTINCT p.code FROM particle_flora_channel c JOIN particle_flora_particle p ON p.idx = c.particle WHERE c.printed IS NOT NULL AND c.br > 0")} - set(NOT_FREE)
    finally:
        con.close()


def levels(con: sqlite3.Connection, names: list[str]) -> dict[str, list]:
    """The adopted levels of nuclides in ENSDF, [[MeV, spin and parity], ...] from the ground state up, without those that
    stand on an unknown energy or are marked doubtful. A nuclide without any has its ground state alone."""
    out = {}
    for name in names:
        rows = con.execute("""SELECT DISTINCT l.energy, l.spin_parity FROM ensdf_level l
                              WHERE l.dataset_id = (SELECT d.id FROM ensdf_dataset d JOIN nuclide n ON n.id = d.nuclide_id WHERE n.name = ? AND d.kind = 'adopted' ORDER BY d.id LIMIT 1)
                              AND l.energy IS NOT NULL AND l.energy_offset IS NULL AND l.questionable IS NULL ORDER BY l.energy, l.idx""", (name,)).fetchall()
        out[name] = [[round(r["energy"] / 1000, 7), r["spin_parity"] or ""] for r in rows]
        if not out[name] or out[name][0][0] > 0:
            out[name].insert(0, [0, ""])
    return out
