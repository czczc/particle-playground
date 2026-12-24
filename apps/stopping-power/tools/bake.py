"""Build the playground's tables stopping_power_info, _material, _element, _atom, _muon, _b, _brems and _particle,
which the page asks the API for (/api/stopping-power/materials, /api/stopping-power/muons/<material>).

    python3 -I tools/bake.py <pdg dir> <BREMX.DAT> <pdgall sqlite> <nuclear.sqlite> <apps.sqlite>
    (python -m playground.build apps stopping-power)

  <pdg dir>   the PDG's "Atomic and Nuclear Properties of Materials" files, as `python -m playground.build fetch
              materials` leaves them in data/raw/materials/pdg/: properties8.dat, muE_*.txt, muB_*.txt
  <BREMX.DAT> S. M. Seltzer's bremsstrahlung spectra (data/raw/materials/openmc/BREMX.DAT)

One thing is worked out here: an electron's radiative loss in each element, by integrating Seltzer's spectra over the
photon's energy (`radiative`). Every other number is the file's, or the database's. The masses of the particles are the PDG's
2026 values; those of the four light nuclei are NIST's atomic masses less their electrons, with the atomic mass unit
taken from the PDG's own two values of the proton's mass (in MeV and in u).
"""
import json, re, sqlite3, sys
from pathlib import Path

SUB = str.maketrans("0123456789", "₀₁₂₃₄₅₆₇₈₉")
STATE = {"S": "solid", "L": "liquid", "G": "gas", "D": "gas"}        # D: a diatomic gas
KIND = {"E": "element", "R": "radioactive element", "I": "inorganic compound", "O": "organic compound", "P": "polymer",
        "M": "mixture", "B": "biological"}
PARTICLES = [   # name, as shown, PDG entry of the mass, charge
    ("e-", "e⁻", "S003M", -1), ("e+", "e⁺", "S003M", 1), ("mu", "μ", "S004M", 1), ("pi", "π±", "S008M", 1),
    ("K", "K±", "S010M", 1), ("p", "p", "S016M", 1),
]
NUCLEI = [("d", "d", 1, 2), ("t", "t", 1, 3), ("He-3", "³He", 2, 3), ("alpha", "α", 2, 4)]

SCHEMA = """
DROP TABLE IF EXISTS stopping_power_info;
DROP TABLE IF EXISTS stopping_power_material;
DROP TABLE IF EXISTS stopping_power_element;
DROP TABLE IF EXISTS stopping_power_atom;
DROP TABLE IF EXISTS stopping_power_muon;
DROP TABLE IF EXISTS stopping_power_b;
DROP TABLE IF EXISTS stopping_power_brems;
DROP TABLE IF EXISTS stopping_power_particle;
CREATE TABLE stopping_power_info (name TEXT PRIMARY KEY, value TEXT NOT NULL);
-- a material of properties8.dat. i_ev: mean excitation energy, eV. cbar .. delta0: Sternheimer's density-effect
-- parameters at density_fit (g/cm3). cbar = 0 where the file has none. density: the one the PDG's tables are made with.
CREATE TABLE stopping_power_material (
  id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE, title TEXT NOT NULL, symbol TEXT, kind TEXT NOT NULL, state TEXT NOT NULL,
  diatomic INTEGER NOT NULL, weight REAL, z_over_a REAL NOT NULL, density_fit REAL NOT NULL, density REAL NOT NULL,
  i_ev REAL NOT NULL, cbar REAL NOT NULL, x0 REAL NOT NULL, x1 REAL NOT NULL, a REAL NOT NULL, k REAL NOT NULL, delta0 REAL NOT NULL,
  -- of its muon table: the kinetic energy (MeV) and value (MeV cm2/g) of minimum ionization, the muon critical energy (MeV),
  -- and the parameters its header says the table was made with, as JSON [a, k, x0, x1, I, Cbar, delta0]
  minimum_t REAL, minimum REAL, critical REAL, used TEXT);
-- what a material is made of, in the file's order: atoms of element z in the formula, and its share of the mass
CREATE TABLE stopping_power_element (material_id INTEGER NOT NULL, sort INTEGER NOT NULL, z INTEGER NOT NULL, atoms REAL NOT NULL,
  weight REAL NOT NULL, PRIMARY KEY (material_id, sort)) WITHOUT ROWID;
-- an element as such: its atomic weight and the mean excitation energy of its own entry in the file (its first one)
CREATE TABLE stopping_power_atom (z INTEGER PRIMARY KEY, symbol TEXT NOT NULL, weight REAL NOT NULL, i_ev REAL NOT NULL, state TEXT NOT NULL);
-- a row of a muon table (muE_*.txt): t, p in MeV and MeV/c. the losses in MeV cm2/g. csda in g/cm2
CREATE TABLE stopping_power_muon (material_id INTEGER NOT NULL, t REAL NOT NULL, p REAL, ionization REAL, brems REAL, pair REAL,
  photonuclear REAL, radiative REAL, total REAL, csda REAL, delta REAL, beta REAL, restricted REAL,
  PRIMARY KEY (material_id, t)) WITHOUT ROWID;
-- a row of a table of b(E) (muB_*.txt): e in GeV, the four b in 1e-6 cm2/g
CREATE TABLE stopping_power_b (material_id INTEGER NOT NULL, e REAL NOT NULL, brems REAL, pair REAL, nuclear REAL, total REAL,
  PRIMARY KEY (material_id, e)) WITHOUT ROWID;
-- an electron's radiative loss in element z at kinetic energy t (MeV), MeV cm2/g: Seltzer's spectra integrated
CREATE TABLE stopping_power_brems (z INTEGER NOT NULL, t REAL NOT NULL, loss REAL NOT NULL, PRIMARY KEY (z, t)) WITHOUT ROWID;
CREATE TABLE stopping_power_particle (sort INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE, label TEXT NOT NULL, mass REAL NOT NULL,
  mass_text TEXT NOT NULL, charge INTEGER NOT NULL, source TEXT NOT NULL)
"""


def title(text):
    """'barium fluoride (BaF%2#)' as 'barium fluoride (BaF₂)'."""
    return re.sub(r"%([^#]*)#", lambda m: m.group(1).translate(SUB), text.strip())


def number(text):
    """A number of the file, also where FORTRAN left the E out ('1.9340-03')."""
    return float(re.sub(r"(?<=\d)([+-]\d+)$", r"E\1", text))


def records(path):
    """The materials of properties8.dat, as the key to the file (Properties8_Key.pdf) lays a record out."""
    out, lines = [], path.read_text(encoding="latin-1").splitlines()
    starts = [0] + [i + 1 for i, line in enumerate(lines) if line.startswith("-----")]
    for s in starts:
        if s >= len(lines) or not lines[s].strip():
            continue
        head = lines[s].split()
        kind, extra, first, elements, state = head[-1], int(head[-2]), int(head[-3]), int(head[-4]), head[-5]
        density, density_fit, z_over_a = number(head[-6]), number(head[-7]), number(head[-8])
        second = lines[s + 1].split()
        i_ev, cbar, x0, x1, a, k, delta0 = (float(x) for x in lines[s + 3].split())
        parts = [(int(z), float(n), float(w)) for z, n, w in (lines[s + 4 + j].split()[:3] for j in range(elements))]
        out.append(dict(
            id=int(head[0]), name=second[-1], symbol=second[0] if len(second) == 2 else None, title=title(lines[s + 2]),
            kind=KIND[kind], state=STATE[state], diatomic=int(state == "D"), weight=float(head[3]) if float(head[3]) > 0 else None,
            z_over_a=z_over_a, density_fit=density_fit, density=density, i_ev=i_ev, cbar=cbar, x0=x0, x1=x1, a=a, k=k, delta0=delta0,
            parts=parts))
    # heavy water names its deuterium by that material's number in the file (298), not by an atomic number
    own = {m["id"]: m["parts"][0][0] for m in out if len(m["parts"]) == 1}
    for m in out:
        m["parts"] = [(z if z <= 118 else own[z], n, w) for z, n, w in m["parts"]]
    return out


def muons(path):
    """A muon table: its rows of twelve numbers, the row of minimum ionization (t, value), the critical energy, and
    the parameters of its header."""
    rows, minimum, critical = [], (None, None), None
    lines = path.read_text(encoding="latin-1").splitlines()
    assert lines[3].split()[:2] == ["Sternheimer", "coef:"], path.name
    used = [float(x) for x in lines[4].split()]
    for line in lines[10:]:
        f = line.split()
        if "Minimum ionization" in line:
            minimum = (float(f[0]), float(f[2]))
        elif "critical energy" in line:
            critical = float(f[0])
        elif len(f) == 12:
            rows.append([float(x) for x in f])
        elif line.strip():
            raise SystemExit(f"{path.name}: a line that is no row: {line!r}")
    return rows, minimum, critical, used


def b_values(path):
    return [[float(x) for x in line.split()] for line in path.read_text(encoding="latin-1").splitlines() if re.match(r"\s+\d+\.\s", line)]


AVOGADRO = 6.02214076e23


def radiative(path, weight, electron):
    """An electron's radiative loss in each element, MeV cm2/g: {z: [loss at each energy]}, and the energies (MeV).

    The file has chi = (beta^2 / Z^2) k dsigma/dk in mb at 30 values of kappa = k / T for 57 kinetic energies T and
    Z = 1 to 100 (nuclear and electron bremsstrahlung together). The energy radiated per atom is the integral of
    k dsigma/dk over k, which is (Z^2 / beta^2) T times the integral of chi over kappa from 0 to 1; times the atoms
    in a gram it is the loss. The integral is taken with a parabola through each three neighbouring points."""
    words = path.read_text().rstrip("\x1a\n ").split()          # the file ends with the end-of-file mark of DOS
    n, k = int(words[37]), int(words[38])
    energies, kappa = [float(x) for x in words[39:39 + n]], [float(x) for x in words[39 + n:39 + n + k]]
    assert (n, k, energies[0], energies[-1], kappa[0], kappa[-1]) == (57, 30, 0.001, 10000.0, 0.0, 1.0)

    def integral(y):
        total = 0.0
        for i in range(0, k - 1):               # each interval by the parabola through it and a neighbour
            j = min(max(i, 1), k - 2)           # the middle point of the three
            x0, x1, x2 = kappa[j - 1], kappa[j], kappa[j + 1]
            a, b = kappa[i], kappa[i + 1]
            for x, f, o1, o2 in ((x0, y[j - 1], x1, x2), (x1, y[j], x0, x2), (x2, y[j + 1], x0, x1)):
                # the integral from a to b of (s - o1)(s - o2) / ((x - o1)(x - o2))
                primitive = lambda s: s ** 3 / 3 - (o1 + o2) * s ** 2 / 2 + o1 * o2 * s
                total += f * (primitive(b) - primitive(a)) / ((x - o1) * (x - o2))
        return total

    out, at = {}, 39 + n + k
    for z in range(1, 101):
        losses = []
        for i, t in enumerate(energies):
            chi = [float(x) for x in words[at + i * k:at + (i + 1) * k]]
            gamma = 1 + t / electron
            losses.append(AVOGADRO / weight[z] * z * z / (1 - 1 / gamma ** 2) * t * integral(chi) * 1e-27)
        out[z] = losses
        at += n * k
    assert at == len(words), "BREMX.DAT has more in it than 100 elements"
    return energies, out


def main(folder, brems, pdg, nuclear, out):
    folder = Path(folder)
    found = records(folder / "properties8.dat")
    con = sqlite3.connect(out, isolation_level=None)
    con.execute("BEGIN")
    for statement in SCHEMA.split(";"):
        con.execute(statement)
    atoms, tables = {}, 0
    for m in found:
        rows, (minimum_t, minimum), critical, used = muons(folder / f"muE_{m['name']}.txt") if (folder / f"muE_{m['name']}.txt").exists() else ([], (None, None), None, None)
        con.execute("INSERT INTO stopping_power_material VALUES (" + ",".join("?" * 22) + ")", (
            m["id"], m["name"], m["title"], m["symbol"], m["kind"], m["state"], m["diatomic"], m["weight"], m["z_over_a"], m["density_fit"],
            m["density"], m["i_ev"], m["cbar"], m["x0"], m["x1"], m["a"], m["k"], m["delta0"], minimum_t, minimum, critical, used and json.dumps(used)))
        con.executemany("INSERT INTO stopping_power_element VALUES (?,?,?,?,?)", [(m["id"], i, *p) for i, p in enumerate(m["parts"])])
        con.executemany("INSERT INTO stopping_power_muon VALUES (" + ",".join("?" * 13) + ")", [(m["id"], *r) for r in rows])
        tables += bool(rows)
        if (folder / f"muB_{m['name']}.txt").exists():
            con.executemany("INSERT INTO stopping_power_b VALUES (?,?,?,?,?,?)", [(m["id"], *r) for r in b_values(folder / f"muB_{m['name']}.txt")])
        if m["weight"] and m["symbol"] and len(m["parts"]) == 1 and m["parts"][0][0] not in atoms:
            atoms[m["parts"][0][0]] = (m["parts"][0][0], m["symbol"], m["weight"], m["i_ev"], m["state"])
    con.executemany("INSERT INTO stopping_power_atom VALUES (?,?,?,?,?)", sorted(atoms.values()))

    book = sqlite3.connect(f"file:{pdg}?mode=ro", uri=True)
    value = lambda entry: book.execute("""SELECT d.value, d.display_value_text, d.unit_text FROM pdgid i JOIN pdgdata d ON d.pdgid_id = i.id
        WHERE i.pdgid = ? AND d.edition = '2026' ORDER BY d.in_summary_table DESC, d.sort LIMIT 1""", (entry,)).fetchone()
    particles = [(name, label, value(entry)[0], f"{value(entry)[1].replace('+-', ' ± ')} MeV", charge, f"PDG 2026, {entry}") for name, label, entry, charge in PARTICLES]
    electron, u = value("S003M")[0], value("S016M")[0] / value("S016AMU")[0]
    energies, lost = radiative(Path(brems), {z: a[2] for z, a in atoms.items()}, electron)
    con.executemany("INSERT INTO stopping_power_brems VALUES (?,?,?)", [(z, t, v) for z, values in lost.items() for t, v in zip(energies, values)])
    masses = sqlite3.connect(f"file:{nuclear}?mode=ro", uri=True)
    for name, label, z, a in NUCLEI:
        atomic, text = masses.execute("SELECT mass, mass_text FROM nist_isotope WHERE z = ? AND a = ?", (z, a)).fetchone()
        mass = atomic * u - z * electron
        particles.append((name, label, mass, f"{mass:.4f} MeV", z, f"NIST atomic mass {text} u less {z} electron{'s' * (z > 1)}; u = {u:.8f} MeV (PDG 2026, S016M / S016AMU)"))
    con.executemany("INSERT INTO stopping_power_particle VALUES (?,?,?,?,?,?,?)", [(i, *p) for i, p in enumerate(particles)])

    info = {
        "source": "Atomic and Nuclear Properties of Materials, Particle Data Group (D. E. Groom), 2026 edition",
        "url": "https://pdg.lbl.gov/2026/AtomicNuclearProperties/",
        "method": "D. E. Groom, N. V. Mokhov and S. I. Striganov, Atomic Data and Nuclear Data Tables 78, 183 (2001)",
        "parameters": "R. M. Sternheimer, M. J. Berger and S. M. Seltzer, Atomic Data and Nuclear Data Tables 30, 261 (1984)",
        "bremsstrahlung": "S. M. Seltzer and M. J. Berger, Atomic Data and Nuclear Data Tables 35, 345 (1986): Seltzer's file BREMX.DAT of 1984 as OpenMC 0.15.2 distributes it",
        "electron": electron, "u": u,
    }
    con.executemany("INSERT INTO stopping_power_info VALUES (?,?)", [(k, json.dumps(v)) for k, v in info.items()])
    con.execute("COMMIT")
    n = lambda t: con.execute(f"SELECT count(*) FROM {t}").fetchone()[0]
    print(f"stopping-power: {n('stopping_power_material')} materials ({tables} with a muon table, "
          f"{con.execute('SELECT count(*) FROM stopping_power_material WHERE cbar = 0').fetchone()[0]} without density-effect parameters), "
          f"{n('stopping_power_atom')} elements, {n('stopping_power_muon')} muon rows, {n('stopping_power_particle')} particles")


if __name__ == "__main__":
    main(*sys.argv[1:6])
