"""ENDF/B-VIII.1 fission yields and decay data into the endf_* tables.

Two sublibraries of the Evaluated Nuclear Data File, as NNDC distributes them
(https://www.nndc.bnl.gov/endf-releases/?version=B-VIII.1), one ENDF-6 file per nuclide:

    nfy     neutron-induced fission yields of 31 nuclides: MF8 MT454 (independent) and MT459 (cumulative)
    decay   radioactive decay data of 3,821 nuclides and isomers: MF8 MT457

Loaded: the description of every file (the text of MF1 MT451), every yield, and all of MT457: half-life,
mean energies, decay modes, and every spectrum with its lines and its continuous part.
Left out: the law for interpolating yields between incident energies (linear in all 31 files), and the
spontaneous-fission neutron data that 27 decay files carry (MF1 MT452, 455, 456, MF5, MF31, MF35).

Numbers are REAL as the files give them: energies in eV, half-lives in s, branchings and yields as
fractions. An uncertainty of 0 is how the format writes "not given".

A record is 80 columns: six fields of 11, then the material (67-70), the file MF (71-72), the section MT
(73-75). A number is written without its E: 1.234567+3.
"""
import hashlib
import json
import re
import sqlite3
import subprocess
import tarfile
from pathlib import Path

RELEASE = "ENDF/B-VIII.1"
URL = "https://www.nndc.bnl.gov/endf-releases/releases/B-VIII.1/"
ARCHIVES = {"nfy": "nfy-version.VIII.1.tar.gz", "decay": "decay-version.VIII.1.tar.gz"}

SCHEMA = """
CREATE TABLE endf_material (             -- one file of a sublibrary
    id INTEGER PRIMARY KEY,              -- in the order of the archives
    sublibrary TEXT NOT NULL,            -- nfy, decay
    file TEXT NOT NULL,                  -- dec-037_Rb_092.endf
    mat INTEGER NOT NULL,                -- the material number
    nuclide_id INTEGER NOT NULL,         -- 1000 Z + A: the nuclide that decays, or the one that fissions
    state INTEGER NOT NULL,              -- 0 ground state, 1 first isomer, 2 second (LISO)
    level_energy REAL NOT NULL,          -- of that state, eV (ELIS)
    awr REAL NOT NULL,                   -- its mass, in neutron masses
    description TEXT NOT NULL            -- the evaluators' text, lines of up to 66 columns
);
CREATE INDEX endf_material_nuclide ON endf_material (nuclide_id, state);

CREATE TABLE endf_yield (                -- nfy: what one fission makes, per fission
    material_id INTEGER NOT NULL REFERENCES endf_material,
    energy REAL NOT NULL,                -- of the neutron that causes the fission, eV: 0.0253, 5e5, 2e6, 1.4e7
    product_id INTEGER NOT NULL,         -- 1000 Z + A
    product_state INTEGER NOT NULL,      -- 0 ground state, 1 first isomer, 2 second
    independent REAL, independent_unc REAL,     -- made directly, before any decay (MT454)
    cumulative REAL, cumulative_unc REAL,       -- made directly or through the decays of others (MT459)
    PRIMARY KEY (material_id, energy, product_id, product_state)
) WITHOUT ROWID;
CREATE INDEX endf_yield_product ON endf_yield (product_id, product_state);

CREATE TABLE endf_decay (                -- decay: one row per material
    material_id INTEGER PRIMARY KEY REFERENCES endf_material,
    stable INTEGER NOT NULL,
    half_life_s REAL, half_life_unc REAL,       -- NULL where stable
    e_light REAL, e_light_unc REAL,      -- mean energy per decay, eV: electrons and positrons
    e_em REAL, e_em_unc REAL,            -- photons
    e_heavy REAL, e_heavy_unc REAL,      -- alphas, protons, neutrons, fragments, recoils
    spin REAL,                           -- NULL where the file has none
    parity INTEGER                       -- 1, -1, NULL
);

-- rtyp says what is emitted, one digit per step: 1 beta-, 2 electron capture or beta+, 3 isomeric transition,
-- 4 alpha, 5 neutron, 6 spontaneous fission, 7 proton. 1.5 is beta- then a neutron, 1.55 beta- then two.
CREATE TABLE endf_decay_mode (
    material_id INTEGER NOT NULL REFERENCES endf_material,
    idx INTEGER NOT NULL,
    rtyp REAL NOT NULL,
    daughter_state INTEGER NOT NULL,     -- 0 ground state, 1 first isomer (RFS)
    q REAL, q_unc REAL,                  -- eV
    branching REAL, branching_unc REAL,
    PRIMARY KEY (material_id, idx)
) WITHOUT ROWID;

CREATE TABLE endf_spectrum (             -- what a decay emits, one row per kind of radiation
    id INTEGER PRIMARY KEY,
    material_id INTEGER NOT NULL REFERENCES endf_material,
    styp INTEGER NOT NULL,               -- 0 gamma, 1 beta-, 2 electron capture and beta+, 4 alpha, 5 neutrons,
                                         -- 6 fission fragments, 7 protons, 8 conversion and Auger electrons, 9 X-rays
    lcon INTEGER NOT NULL,               -- 0 lines only, 1 a continuous spectrum only, 2 both
    fd REAL, fd_unc REAL,                -- a line's intensity x fd = per decay
    mean_energy REAL, mean_energy_unc REAL,     -- eV
    fc REAL, fc_unc REAL,                -- the continuous spectrum x fc = per decay per eV
    continuum_rtyp REAL,                 -- the decay mode the continuous spectrum belongs to
    continuum_law INTEGER,               -- between its points: 1 constant, 2 straight line (ENDF's INT)
    continuum TEXT,                      -- its points as JSON: [[energy in eV, per eV], ...]
    UNIQUE (material_id, styp)
);

CREATE TABLE endf_line (                 -- the lines of a spectrum; beta lines are branches, energy their endpoint
    spectrum_id INTEGER NOT NULL REFERENCES endf_spectrum,
    idx INTEGER NOT NULL,
    energy REAL NOT NULL, energy_unc REAL,      -- eV
    rtyp REAL NOT NULL,                  -- the decay mode it belongs to
    type INTEGER NOT NULL,               -- beta and capture: 1 allowed and non-unique forbidden, 2 first forbidden
                                         -- unique, 3 second forbidden unique; 0 not given
    intensity REAL, intensity_unc REAL,  -- x fd of the spectrum = per decay
    ris REAL, ris_unc REAL,              -- gamma: internal pair formation coefficient; capture: the beta+ intensity
    ricc REAL, ricc_unc REAL,            -- gamma: total internal conversion coefficient, where the file gives it
    rick REAL, rick_unc REAL,            -- K shell
    ricl REAL, ricl_unc REAL,            -- L shell
    PRIMARY KEY (spectrum_id, idx)
) WITHOUT ROWID;
"""

EXPONENT = re.compile(r"(?<=[\d.])([+-])")


def fetch(raw: Path) -> None:
    """Download the two archives (with curl, as for NuDat). The server gives them no date of their own."""
    raw.mkdir(parents=True, exist_ok=True)
    for sub, archive in ARCHIVES.items():
        subprocess.run(["curl", "-fsS", "-A", "Mozilla/5.0", "-o", str(raw / archive), f"{URL}{sub}/{archive}"], check=True)
        print(f"endf: {archive}, {(raw / archive).stat().st_size / 1e6:.1f} MB")


def number(s: str) -> float:
    s = s.strip()
    return float(EXPONENT.sub(r"e\1", s)) if s else 0.0


class Records:
    """The records of one section, 66 columns each, read in order."""

    def __init__(self, lines: list[str]):
        self.lines, self.i = lines, 0

    def cont(self) -> tuple:
        """Two numbers and four integers."""
        s = self.lines[self.i]
        self.i += 1
        return (number(s[0:11]), number(s[11:22]), *(int(s[k:k + 11].strip() or 0) for k in (22, 33, 44, 55)))

    def numbers(self, n: int) -> list[float]:
        out = []
        while len(out) < n:
            s = self.lines[self.i]
            self.i += 1
            out += [number(s[k:k + 11]) for k in range(0, 66, 11)][:n - len(out)]
        return out

    def list(self) -> tuple[tuple, list[float]]:
        """A head record, then as many numbers as its fifth field says."""
        head = self.cont()
        return head, self.numbers(head[4])


def files(path: Path):
    """(name, text) of every ENDF file in an archive, read without unpacking it."""
    with tarfile.open(path) as tar:
        for member in tar:
            if member.name.endswith(".endf"):
                yield member.name.rsplit("/", 1)[-1], tar.extractfile(member).read().decode("latin-1")


def sections(text: str) -> dict[tuple[int, int], list[str]]:
    """{(MF, MT): its records}. Records with MT 0 only close a section."""
    out = {}
    for line in text.splitlines():
        mf, mt = int(line[70:72]), int(line[72:75])
        if mt:
            out.setdefault((mf, mt), []).append(line[:66])
    return out


def yields(lines: list[str]) -> dict[float, dict[tuple[int, int], tuple[float, float]]]:
    """MT454 or MT459 as {incident energy: {(product, state): (yield, uncertainty)}}."""
    r = Records(lines)
    n = r.cont()[2]
    out = {}
    for _ in range(n):
        head, v = r.list()
        out[head[0]] = {(int(v[k]), int(v[k + 1])): (v[k + 2], v[k + 3]) for k in range(0, 4 * head[5], 4)}
    return out


def load_decay(con: sqlite3.Connection, name: str, material: int, spectrum: int, lines: list[str]) -> int:
    """MT457 of one file into the decay tables. Returns the last spectrum id given out."""
    r = Records(lines)
    *_, stable, n_spectra = r.cont()
    (half_life, half_life_unc, *_), energies = r.list()
    (spin, parity, *_, n_modes), modes = r.list()
    con.execute(
        "INSERT INTO endf_decay VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
        (material, stable, None if stable else half_life, None if stable else half_life_unc, *energies,
         None if spin < 0 else spin, int(parity) or None),
    )
    con.executemany(
        "INSERT INTO endf_decay_mode VALUES (?,?,?,?,?,?,?,?)",
        [(material, k, modes[6 * k], int(modes[6 * k + 1]), *modes[6 * k + 2:6 * k + 6]) for k in range(n_modes)],
    )
    for _ in range(n_spectra):
        (_, styp, lcon, covariance, _, n_lines), norm = r.list()
        spectrum += 1
        rows = []
        if lcon != 1:
            for k in range(n_lines):
                (energy, energy_unc, _, _, n, _), v = r.list()
                rows.append((spectrum, k, energy, energy_unc, v[0], int(v[1]), *v[2:], *[None] * (12 - n)))
        rtyp = law = points = None
        if lcon != 0:
            rtyp, _, _, covariance, ranges, n = r.cont()
            law = r.numbers(2 * ranges)[1]
            xy = r.numbers(2 * n)
            if ranges != 1:
                raise ValueError(f"{name}: a continuous spectrum in {ranges} ranges")
            points = json.dumps([list(p) for p in zip(xy[0::2], xy[1::2])])
        if covariance:
            raise ValueError(f"{name}: a spectrum with a covariance, which is not read here")
        con.execute(
            "INSERT INTO endf_spectrum VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)",
            (spectrum, material, int(styp), lcon, *norm, rtyp, law and int(law), points),
        )
        con.executemany("INSERT INTO endf_line VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)", rows)
    if r.i != len(r.lines):
        raise ValueError(f"{name}: {len(r.lines) - r.i} records of MT457 left unread")
    return spectrum


def load(con: sqlite3.Connection, raw: Path) -> None:
    con.executescript(SCHEMA)
    material = spectrum = 0
    for sub, archive in ARCHIVES.items():
        path = raw / archive
        con.execute(
            "INSERT INTO source VALUES (?,?,?,?)",
            (f"endf-{sub}", f"{URL}{sub}/{archive}", RELEASE, hashlib.sha256(path.read_bytes()).hexdigest()),
        )
        for name, text in files(path):
            sec = sections(text)
            head = Records(sec[1, 451])
            za, awr, *_ = head.cont()
            level_energy, _, _, state, *_ = head.cont()
            head.cont()
            n_text = head.cont()[4]
            material += 1
            con.execute(
                "INSERT INTO endf_material VALUES (?,?,?,?,?,?,?,?,?)",
                (material, sub, name, int(text.splitlines()[1][66:70]), int(za), state, level_energy, awr,
                 "\n".join(line.rstrip() for line in head.lines[4:4 + n_text])),
            )
            if sub == "decay":
                spectrum = load_decay(con, name, material, spectrum, sec[8, 457])
            else:
                independent, cumulative = yields(sec[8, 454]), yields(sec[8, 459])
                con.executemany(
                    "INSERT INTO endf_yield VALUES (?,?,?,?,?,?,?,?)",
                    [(material, energy, *product,
                      *independent.get(energy, {}).get(product, (None, None)),
                      *cumulative.get(energy, {}).get(product, (None, None)))
                     for energy in sorted(independent.keys() | cumulative.keys())
                     for product in sorted(independent.get(energy, {}).keys() | cumulative.get(energy, {}).keys())],
                )
    n = lambda table: con.execute(f"SELECT count(*) FROM {table}").fetchone()[0]
    print(f"endf: {n('endf_material')} files, {n('endf_yield')} yields, {n('endf_decay_mode')} decay modes, "
          f"{n('endf_spectrum')} spectra, {n('endf_line')} lines")
