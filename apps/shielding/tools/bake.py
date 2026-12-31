"""Build the playground's tables shielding_info, shielding_photon, shielding_capture and shielding_fast, which the page
asks the API for (/api/shielding/element/<symbol>, /capture/<symbol> and /fast/<symbol>).

    python3 -I tools/bake.py <photoat archive> <nuclear.sqlite> <apps.sqlite> <Lib81 dir>
    (python -m playground.build apps shielding)

  <photoat archive>   the photo-atomic sublibrary of ENDF/B-VIII.1 as NNDC distributes it, one ENDF-6 file an element,
                      Z = 1 to 100 (`python -m playground.build fetch photoat` leaves it in data/raw/photoat/)
  <Lib81 dir>         LANL's ACE tables of ENDF/B-VIII.1, as ../neutron-in-matter reads them, which is built first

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

The γ rays of a neutron's other reactions are the library's own photon production, from Lib81, for the nuclides that
../neutron-in-matter has. Two sets a nuclide, as that engine has two channels for them: `n`, the reactions with a
neutron out (inelastic scattering, (n,2n) and the like, and photons given for all nonelastic reactions together), and
`x`, those without ((n,p), (n,α) and the like; not ¹⁰B's, whose one line the page has itself). Capture and fission are left out.
For each set, at STEPS energies a decade from its threshold (where it passes TRACE, 10 keV at the least) to 20 MeV: the photons per collision of that channel, and how
they share out over a list of energies. The list: the lines that carry over LEAST of the photons or of their energy at any of the
energies, at most MOST of them, and BINS equal steps in log energy from 10 keV to 20 MeV for the rest.
"""
import hashlib, io, json, re, sqlite3, sys, tarfile
from multiprocessing import Pool
from pathlib import Path
import numpy as np
from playground import capture
from playground.build.ace import Ace

EMIN, EMAX = 1e3, 2e7            # eV
TOL = 0.001
FLOOR = 1e-12                    # barns: what a zero is taken as in log-log
MTS = {"coh": "502", "inc": "504", "pair": "516", "pe": "522"}
STEPS, LEAST, MOST = 12, 0.005, 80
TRACE = 1e-5                                     # barns: ⁵⁶Fe has 1e-9 b of MT 5 far under its first level
EDGES = np.geomspace(1e4, EMAX, 67)               # 66 bins, 20 a decade
EXPONENT = re.compile(r"(?<=[\d.])([+-]\d+)$")

SCHEMA = """
DROP TABLE IF EXISTS shielding_info;
DROP TABLE IF EXISTS shielding_photon;
DROP TABLE IF EXISTS shielding_capture;
DROP TABLE IF EXISTS shielding_fast;
CREATE TABLE shielding_info (name TEXT PRIMARY KEY, value TEXT NOT NULL);
-- one element. e: energies in eV, JSON, an edge twice. coh, inc, pe, pair: barns per atom at each, JSON
CREATE TABLE shielding_photon (z INTEGER PRIMARY KEY, sym TEXT NOT NULL UNIQUE, awr REAL NOT NULL, file TEXT NOT NULL,
    points INTEGER NOT NULL, e TEXT NOT NULL, coh TEXT NOT NULL, inc TEXT NOT NULL, pe TEXT NOT NULL, pair TEXT NOT NULL);
-- the capture gamma rays of one target nuclide. file, dsid: CapGam's dataset. normalized: 1 where i is per 100 captures
-- and 0 where it is relative. sn: the energy a thermal capture releases, keV. listed: the energy the lines carry per
-- capture, keV, NULL where relative. e: energies in keV, JSON, rising. i: the intensity of each, JSON
CREATE TABLE shielding_capture (z INTEGER NOT NULL, a INTEGER NOT NULL, sym TEXT NOT NULL, file TEXT NOT NULL, dsid TEXT NOT NULL,
    normalized INTEGER NOT NULL, sn REAL NOT NULL, listed REAL, lines INTEGER NOT NULL, e TEXT NOT NULL, i TEXT NOT NULL,
    PRIMARY KEY (z, a)) WITHOUT ROWID;
-- the gamma rays of a neutron's reactions but capture and fission. channel: n with a neutron out, x without. e: the neutron's
-- energies, eV, JSON. y: photons per collision at each, JSON. lines: photon energies, eV, JSON. After them come the bins of the
-- info table's bins. w: per neutron energy the shares of the lines and the bins, two bytes each, 65535 the largest of the row.
-- A nuclide the library has no such photons for has no row
CREATE TABLE shielding_fast (z INTEGER NOT NULL, a INTEGER NOT NULL, channel TEXT NOT NULL, e TEXT NOT NULL, y TEXT NOT NULL,
    lines TEXT NOT NULL, w BLOB NOT NULL, PRIMARY KEY (z, a, channel)) WITHOUT ROWID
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


FISSION, CAPTURE = (18, 19, 20, 21, 38), 102


def spread(what: tuple, E: float) -> tuple[list, np.ndarray]:
    """Where the photons of one law go at the neutron energy E: [(line eV, share)], and the shares of the bins."""
    lines, bins = [], np.zeros(len(EDGES) - 1)
    if what[0] != "tables":
        return [(what[1] + (E if what[0] == "primary" else 0), 1.0)], bins
    _, ein, tabs = what
    j = int(np.clip(np.searchsorted(ein, E, "right") - 1, 0, len(ein) - 1))
    k = min(j + 1, len(ein) - 1)
    f = float(np.clip((E - ein[j]) / (ein[k] - ein[j]), 0, 1)) if k > j else 0.0
    for t, share in ((tabs[j], 1 - f), (tabs[k], f)):
        if not share:
            continue
        p = np.diff(np.concatenate(([0.0], t["cdf"]))) / t["cdf"][-1]
        nd = t["nd"]
        lines += [(abs(float(e)), share * float(q)) for e, q in zip(t["e"][:nd], p[:nd]) if q > 0]
        if len(t["e"]) - nd > 1:
            c = np.interp(EDGES, t["e"][nd:], t["cdf"][nd:] / t["cdf"][-1])
            c[0], c[-1] = t["cdf"][nd] / t["cdf"][-1], 1.0          # what is outside goes to the end bins
            bins += share * np.diff(c)
    return lines, bins


def fast(job: tuple) -> list[tuple]:
    """The rows of shielding_fast of one nuclide."""
    path, z, a_ = job
    a = Ace(path)
    kinds = {"n": [], "x": []}
    for k in range(a.nxs[6]):
        mt, x = a.photon(k)
        if mt == CAPTURE or mt in FISSION or not x.any():
            continue
        channel = "x" if mt > CAPTURE and not (mt in a.mt and a.mt.index(mt) < a.nr) else "n"
        if channel == "n" or (z, a_) != (5, 10):
            kinds[channel].append((x, a.photon_energies(k)))
    whole = {"n": sum((a.xs(k) for k in range(a.nr) if a.mt[k] not in FISSION), np.zeros(a.nes))}
    whole["x"] = np.maximum(a.absorb - a.xs_mt(CAPTURE), 0)
    rows = []
    for channel, photons in kinds.items():
        on = (a.E >= 1e4) & (a.E <= EMAX) & (whole[channel] > TRACE) & (sum((x for x, _ in photons), np.zeros(a.nes)) > 0)
        if not on.any():
            continue
        lo = float(a.E[np.argmax(on)]) * 1.0001
        grid = np.geomspace(lo, EMAX * 0.99999, 1 + max(1, int(np.ceil(STEPS * np.log10(EMAX / lo)))))
        table, y = [], []
        for E in grid:
            lines, bins, sigma = {}, np.zeros(len(EDGES) - 1), max(float(np.interp(E, a.E, whole[channel])), 1e-12)
            for x, laws in photons:
                s = float(np.interp(E, a.E, x)) / sigma
                if s <= 0:
                    continue
                for e, pr, what in laws:
                    share = s * float(np.interp(E, e, pr))
                    if share <= 0:
                        continue
                    ls, bs = spread(what, E)
                    bins += share * bs
                    for energy, q in ls:
                        key = round(energy, -2)              # lines within 0.1 keV are one
                        lines[key] = lines.get(key, 0.0) + share * q
            table.append((lines, bins))
            y.append(sum(lines.values()) + bins.sum())
        mids = np.sqrt(EDGES[1:] * EDGES[:-1])
        worth = {}
        for lines, bins in table:
            n, en = sum(lines.values()) + bins.sum(), sum(e * w for e, w in lines.items()) + (mids * bins).sum()
            for e, w in lines.items():
                if n > 0:
                    worth[e] = max(worth.get(e, 0), w / n, e * w / en)
        kept = sorted(sorted((e for e, w in worth.items() if w > LEAST and 1e4 <= e <= EMAX), key=lambda e: -worth[e])[:MOST])
        place, w = {e: i for i, e in enumerate(kept)}, np.zeros((len(grid), len(kept) + len(mids)))
        for i, (lines, bins) in enumerate(table):
            w[i, len(kept):] = bins
            for e, v in lines.items():
                w[i, place[e] if e in place else len(kept) + int(np.clip(np.searchsorted(EDGES, e, "right") - 1, 0, len(mids) - 1))] += v
        top = np.maximum(w.max(axis=1, keepdims=True), 1e-30)
        short = lambda v: json.dumps([float(f"{q:.6g}") for q in v], separators=(",", ":"))
        rows.append((z, a_, channel, short(grid), short(y), short(kept), np.rint(65535 * w / top).astype("<u2").tobytes()))
    return rows


def main(archive: Path, nuclear: Path, db: Path, lib: Path) -> None:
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
    jobs = [(lib / f"{1000 * z + a + (1000000 if (z, a) == (73, 180) else 0)}.10c", z, a) for z, a in con.execute("SELECT z, a FROM neutron_in_matter_nuclide ORDER BY z, a").fetchall()]
    with Pool(8) as pool:
        for rows in pool.imap(fast, jobs, chunksize=1):
            con.executemany("INSERT INTO shielding_fast VALUES (?,?,?,?,?,?,?)", rows)
    info = {
        "bins": [float(f"{e:.6g}") for e in EDGES], "fast": "ENDF/B-VIII.1's photon production, from Lib81 (LANL)",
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
    n, size = con.execute("SELECT count(DISTINCT 1000 * z + a), sum(length(w) + length(lines) + length(e) + length(y)) FROM shielding_fast WHERE channel = 'n'").fetchone()
    print(f"shielding: γ rays of the other reactions of {n} of {len(jobs)} nuclides, {size / 1e6:.2f} MB")


if __name__ == "__main__":
    main(*map(Path, sys.argv[1:5]))
