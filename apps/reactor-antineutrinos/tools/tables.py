#!/usr/bin/env python3
"""Store what tools/bake.py and tools/fit.mjs made as tables in the playground's apps.sqlite, where the page asks for
it (/api/reactor-antineutrinos/nuclides).

    python3 -I tools/tables.py /path/to/apps.sqlite      (python -m playground.build apps reactor-antineutrinos)
"""
import json, sqlite3, sys
from playground.data import DATA

D = json.loads((DATA / 'work' / 'reactor-antineutrinos.json').read_text())
KEYS = ('z', 'a', 'm', 'l', 'yi', 'yc', 's', 't', 'md', 'b', 'f', 'mnu', 'src', 'mb')
assert set(D) == {'fuels', 'nuc'} and all(set(n) <= set(KEYS) for n in D['nuc'])
text = lambda v: None if v is None else json.dumps(v, separators=(',', ':'))
db = sqlite3.connect(sys.argv[1], isolation_level=None)
db.execute('BEGIN')                    # the tables are replaced in one step: a running server sees the old ones or the new ones
for t in ('nuclide', 'fuel'): db.execute(f'DROP TABLE IF EXISTS reactor_antineutrinos_{t}')
db.execute("""
CREATE TABLE reactor_antineutrinos_fuel (  -- the four fissioning nuclides, in the order of the yields below
    idx INTEGER PRIMARY KEY, name TEXT NOT NULL,
    file TEXT NOT NULL,                -- the ENDF/B-VIII.1 fission-yield file
    energy REAL NOT NULL               -- the incident neutron energy used, eV: thermal, or 0.5 MeV for 238U
)""")
db.execute("""
CREATE TABLE reactor_antineutrinos_nuclide (   -- a fission product, or a nuclide its decays lead to (ENDF/B-VIII.1)
    idx INTEGER PRIMARY KEY,
    z INTEGER NOT NULL, a INTEGER NOT NULL,
    m INTEGER NOT NULL,                -- isomer number: 0 the ground state
    l INTEGER NOT NULL,                -- 1 if the decay sublibrary has it; 0: taken to beta-decay at once
    yi TEXT NOT NULL, yc TEXT NOT NULL,        -- JSON: independent and cumulative yield per fission of each fuel, six figures
    s INTEGER NOT NULL,                -- 1 if stable
    t REAL NOT NULL,                   -- half-life, seconds
    md TEXT NOT NULL,                  -- JSON: decay modes [[ENDF's code as digits (1 beta-, 5 n, 15 beta- then n ...), branching, idx of the
                                       -- product here or -1, Q in keV], ...]
    b TEXT,                            -- JSON: beta-minus branches [[endpoint keV, per decay, kind], ...], the highest endpoint first
    f INTEGER,                         -- 1 if those branches are fitted to the library's continuous electron spectrum (tools/fit.mjs)
    mnu REAL,                          -- the mean neutrino energy the file's own description states, keV
    src TEXT,                          -- what the file says its beta data rest on: G, A or R (a total absorption measurement) with i
                                       -- (intensities from it) or m (mean energies only), or T (adjusted to Tengblad's spectra)
    mb TEXT                            -- JSON, for src ending in m: [mean beta energy, mean of the electron and photon radiation], keV
)""")
db.executemany('INSERT INTO reactor_antineutrinos_fuel VALUES (?, ?, ?, ?)', [(i, f['name'], f['file'], f['e']) for i, f in enumerate(D['fuels'])])
db.executemany('INSERT INTO reactor_antineutrinos_nuclide VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
               [(i, n['z'], n['a'], n['m'], n['l'], text(n['yi']), text(n['yc']), n['s'], n['t'], text(n['md']), text(n.get('b')), n.get('f'), n.get('mnu'), n.get('src'), text(n.get('mb')))
                for i, n in enumerate(D['nuc'])])
db.execute('COMMIT')
print('stored:', len(D['nuc']), 'nuclides,', sum(len(n.get('b', ())) for n in D['nuc']), 'beta branches,', len(D['fuels']), 'fuels')
