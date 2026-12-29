"""Build the playground's tables shielding_info, shielding_photon and shielding_capture, which the page asks the
API for (/api/shielding/element/<symbol>, /api/shielding/capture/<symbol>).

    python3 -I tools/bake.py <photoat archive> <nuclear.sqlite> <apps.sqlite>
    (python -m playground.build apps shielding)

  <photoat archive>   the photo-atomic sublibrary of ENDF/B-VIII.1 as NNDC distributes it, one ENDF-6 file an element,
                      Z = 1 to 100 (`python -m playground.build fetch photoat` leaves it in data/raw/photoat/)

Read from each file: File 23, the cross sections in barns per atom against the photon's energy in eV, of
    MT 502  coherent (Rayleigh) scattering
    MT 504  incoherent (Compton) scattering
    MT 516  pair production, in the field of the nucleus and of the electrons together (MT 517 + MT 515)
    MT 522  photoelectric absorption, all subshells together
The files are linearised: every section is to be read with straight lines between its points (INT = 2), which is
checked. An absorption edge is two points at one energy.

Kept: 1 keV to 20 MeV, on one grid an element, thinned so that straight lines in log-log between the kept points
give every one of the four back within TOL at every point of the file (a curve under 1e-5 of the total is not
held to that); the two sides of every edge are kept. Left out: the subshells (MT 534 and on), the form factors and
scattering functions of File 27, and everything outside the energy range.

The γ rays of neutron capture are CapGam's, from the nuclear database: for each target one dataset, its lines of
1 keV and more that have an intensity, as CapGam gives them (per 100 captures where the dataset is normalized, else
relative), and beside them what the page needs to make the energy add up: the neutron separation energy of the
product (from NIST's atomic masses, as Neutron Captures works it out) and the energy the listed lines carry. Where a
target has several datasets the one taken is, among those per 100 captures, the one whose lines carry the most
energy, and if none is normalized the one with the most lines.
"""
import hashlib, io, json, re, sqlite3, sys, tarfile
from pathlib import Path
import numpy as np
from playground import capture

EMIN, EMAX = 1e3, 2e7            # eV
TOL = 0.001
FLOOR = 1e-12                    # barns: what a zero is taken as in log-log
MTS = {"coh": "502", "inc": "504", "pair": "516", "pe": "522"}
EXPONENT = re.compile(r"(?<=[\d.])([+-]\d+)$")

SCHEMA = """
DROP TABLE IF EXISTS shielding_info;
DROP TABLE IF EXISTS shielding_photon;
DROP TABLE IF EXISTS shielding_capture;
CREATE TABLE shielding_info (name TEXT PRIMARY KEY, value TEXT NOT NULL);
-- one element. e: energies in eV, JSON, an edge twice. coh, inc, pe, pair: barns per atom at each, JSON
CREATE TABLE shielding_photon (z INTEGER PRIMARY KEY, sym TEXT NOT NULL UNIQUE, awr REAL NOT NULL, file TEXT NOT NULL,
    points INTEGER NOT NULL, e TEXT NOT NULL, coh TEXT NOT NULL, inc TEXT NOT NULL, pe TEXT NOT NULL, pair TEXT NOT NULL);
-- the capture gamma rays of one target nuclide. file, dsid: CapGam's dataset. normalized: 1 where i is per 100 captures
-- and 0 where it is relative. sn: the energy a thermal capture releases, keV. listed: the energy the lines carry per
-- capture, keV, NULL where relative. e: energies in keV, JSON, rising. i: the intensity of each, JSON
CREATE TABLE shielding_capture (z INTEGER NOT NULL, a INTEGER NOT NULL, sym TEXT NOT NULL, file TEXT NOT NULL, dsid TEXT NOT NULL,
    normalized INTEGER NOT NULL, sn REAL NOT NULL, listed REAL, lines INTEGER NOT NULL, e TEXT NOT NULL, i TEXT NOT NULL,
    PRIMARY KEY (z, a)) WITHOUT ROWID
"""


def number(s: str) -> float:
    s = s.strip()
    return float(EXPONENT.sub(r"e\1", s)) if s else 0.0


def section(lines: list[str], mt: str) -> tuple[np.ndarray, np.ndarray]:
    """The one table of File 23's section mt: energies and cross sections."""
    rows = [l for l in lines if l[70:72] == "23" and l[72:75].strip() == mt]
    nr, n = int(rows[1][44:55]), int(rows[1][55:66])
    assert nr == 1 and int(rows[2][0:11]) == n and int(rows[2][11:22]) == 2, f"MT {mt}: not one range of straight lines"
    flat = [number(l[k:k + 11]) for l in rows[3:] for k in range(0, 66, 11)][:2 * n]
    return np.array(flat[0::2]), np.array(flat[1::2])


def at(x: np.ndarray, y: np.ndarray, e: float, above: bool) -> float:
    """The curve at e; at an edge, its value just above or just below."""
    if e <= x[0]:
        return float(y[0]) if e == x[0] else 0.0
    i = int(np.searchsorted(x, e, "right")) - 1 if above else int(np.searchsorted(x, e, "left"))
    if x[i] == e:
        return float(y[i])
    lo = i if above else i - 1
    return float(y[lo] + (y[lo + 1] - y[lo]) * (e - x[lo]) / (x[lo + 1] - x[lo]))


def thin(le: np.ndarray, curves: list[np.ndarray], on: list[np.ndarray]) -> np.ndarray:
    """Which points of one stretch between edges to keep (Douglas-Peucker in log-log, all curves at once)."""
    keep = np.zeros(len(le), bool)
    keep[0] = keep[-1] = True
    stack, limit = [(0, len(le) - 1)], np.log1p(TOL)
    while stack:
        i, j = stack.pop()
        if j - i < 2:
            continue
        t = (le[i + 1:j] - le[i]) / (le[j] - le[i])
        dev = np.zeros(j - i - 1)
        for y, o in zip(curves, on):
            dev = np.maximum(dev, np.where(o[i + 1:j] | o[i] | o[j], np.abs(y[i + 1:j] - (y[i] + t * (y[j] - y[i]))), 0))
        k = int(np.argmax(dev))
        if dev[k] > limit:
            keep[i + 1 + k] = True
            stack += [(i, i + 1 + k), (i + 1 + k, j)]
    return keep


def element(lines: list[str]) -> dict:
    raw = {k: section(lines, mt) for k, mt in MTS.items()}
    every = np.unique(np.concatenate([x[(x >= EMIN) & (x <= EMAX)] for x, _ in raw.values()] + [[EMIN, EMAX]]))
    edges = sorted({float(x[i]) for x, _ in raw.values() for i in np.nonzero(x[1:] == x[:-1])[0] if EMIN < x[i] < EMAX})
    out = {k: [] for k in ("e", *MTS)}
    for a, b in zip([EMIN, *edges], [*edges, EMAX]):
        e = every[(every >= a) & (every <= b)]
        ys = {}
        for k, (x, y) in raw.items():
            v = np.interp(e, x, y, left=0.0)
            v[0], v[-1] = at(x, y, a, True), at(x, y, b, False)
            ys[k] = v
        total = sum(ys.values())
        keep = thin(np.log(e), [np.log(np.maximum(v, FLOOR)) for v in ys.values()], [v > 1e-5 * total for v in ys.values()])
        out["e"] += e[keep].tolist()
        for k in MTS:
            out[k] += ys[k][keep].tolist()
    return out


def captures(nuclear: Path) -> list[tuple]:
    """One row of shielding_capture for each target CapGam has lines for."""
    con = sqlite3.connect(f"file:{nuclear}?mode=ro", uri=True)
    con.row_factory = sqlite3.Row
    mass = {(r["z"], r["a"]): r["mass"] for r in con.execute("SELECT z, a, mass FROM nist_isotope")}
    best = {}
    for d in con.execute("""SELECT d.id, d.file_name, d.dsid, d.nr, t.z, t.a, t.symbol FROM capgam_dataset d JOIN nuclide t ON t.id = d.target_id
                            ORDER BY d.file_name"""):
        column = "absolute" if d["nr"] is not None else "original"
        lines = [(e, i) for e, i in con.execute(f"SELECT energy, {column} FROM capgam_gamma WHERE dataset_id = ? ORDER BY energy, idx", (d["id"],))
                 if e >= EMIN / 1e3 and i is not None and i > 0]
        if not lines:
            continue
        listed = sum(e * i for e, i in lines) / 100 if d["nr"] is not None else None
        rank = (1, listed) if listed is not None else (0, len(lines))
        z, a = d["z"], d["a"]
        if (z, a) not in best or rank > best[z, a][0]:
            sn = (mass[z, a] + capture.MN - mass[z, a + 1]) * capture.U
            best[z, a] = (rank, (z, a, d["symbol"], d["file_name"], d["dsid"], int(listed is not None), round(sn, 2), listed and round(listed, 2), len(lines),
                                 json.dumps([e for e, _ in lines], separators=(",", ":")), json.dumps([float(f"{i:.6g}") for _, i in lines], separators=(",", ":"))))
    return [row for _, row in sorted(best.values(), key=lambda v: v[1][:2])]


def main(archive: Path, nuclear: Path, db: Path) -> None:
    con = sqlite3.connect(db, isolation_level=None)
    con.execute("BEGIN")
    for statement in SCHEMA.split(";"):
        con.execute(statement)
    files = 0
    with tarfile.open(archive) as tar:
        for member in sorted((m for m in tar.getmembers() if m.name.endswith(".endf")), key=lambda m: m.name):
            z, sym = re.search(r"photoat-(\d{3})_([A-Za-z]+)_000\.endf$", member.name).groups()
            lines = io.TextIOWrapper(tar.extractfile(member), "ascii").read().splitlines()
            assert int(number(lines[1][0:11])) == 1000 * int(z), member.name
            d = element(lines)
            short = lambda v: json.dumps([float(f"{x:.6g}") for x in v], separators=(",", ":"))
            con.execute("INSERT INTO shielding_photon VALUES (?,?,?,?,?,?,?,?,?,?)",
                        (int(z), sym, number(lines[1][11:22]), member.name.rsplit("/", 1)[-1], len(d["e"]),
                         short(d["e"]), short(d["coh"]), short(d["inc"]), short(d["pe"]), short(d["pair"])))
            files += 1
    con.executemany("INSERT INTO shielding_capture VALUES (?,?,?,?,?,?,?,?,?,?,?)", captures(nuclear))
    info = {
        "library": "ENDF/B-VIII.1, photo-atomic sublibrary (the Livermore Evaluated Photon Data Library, D. E. Cullen et al.)",
        "url": "https://www.nndc.bnl.gov/endf-releases/?version=B-VIII.1",
        "archive": archive.name, "sha256": hashlib.sha256(archive.read_bytes()).hexdigest(),
        "emin": EMIN, "emax": EMAX, "tol": TOL, "floor": FLOOR,
        "capture": "CapGam (NNDC), thermal neutron capture γ rays, as the nuclear database has it; the read date is in its source table",
    }
    con.executemany("INSERT INTO shielding_info VALUES (?,?)", [(k, json.dumps(v)) for k, v in info.items()])
    con.execute("COMMIT")
    n, most, size = con.execute("SELECT sum(points), max(points), sum(length(e) + length(coh) + length(inc) + length(pe) + length(pair)) FROM shielding_photon").fetchone()
    print(f"shielding: {files} elements, {n} points kept ({most} in the largest), {size / 1e6:.2f} MB of numbers")
    c, norm, lines = con.execute("SELECT count(*), sum(normalized), sum(lines) FROM shielding_capture").fetchone()
    print(f"shielding: capture γ rays of {c} targets ({norm} per 100 captures, {c - norm} relative), {lines} lines")


if __name__ == "__main__":
    main(Path(sys.argv[1]), Path(sys.argv[2]), Path(sys.argv[3]))
