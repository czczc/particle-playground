#!/usr/bin/env python3
"""Pack the level schemes of the same 287 datasets, read from the ENSDF archive, into the playground's tables
capture_skyline_scheme, _level and _gamma, which the cascade view asks the API for, a dataset at a time.

  python tools/bake_levels.py /path/to/nuclear.sqlite /path/to/apps.sqlite      (python -m playground.build apps capture-skyline)

CapGam lists gamma rays without saying which level each one leaves or reaches, so a single capture cannot be
followed from it. ENSDF, which CapGam is built from, has that: every gamma record sits under the level it leaves.
The level it reaches is found here as ENSDF itself defines it: the level nearest to (level energy - gamma energy -
recoil), or the one named by FL= on a continuation record.

Per dataset (key: CapGam's file name), as the API hands it to the page:
  A        mass number of the product
  cap      index of the capture state in lv, or -1 if the dataset has none
  gs       index of the ground state in lv, or -1
  lv       levels: [energy in keV, energy as written, spin and parity as written, 1 if marked doubtful]
  g        gamma rays under a level: [from, to, energy as written, RI, CC, share]
             from, to: indexes in lv (to = -1 if no level fits)
             RI: relative photon intensity as written (number) or null;  CC: total conversion coefficient or null
             share: 1, or 1/n for a gamma placed under n levels with its intensity not divided ('&' or '*')
  un       number of gamma records that sit under no level
  nr       normalization (photons per 100 captures = RI x nr), null if ENSDF gives none
  extra    gamma records ENSDF has and CapGam's list does not (energies as written), usually empty
"""
import json, os, sys, math, collections
HERE = os.path.dirname(os.path.abspath(__file__))
import sqlite3
from playground.build import export          # the playground's database, in the shapes this script was written for
CON = sqlite3.connect(f'file:{sys.argv[1]}?mode=ro', uri=True); CON.row_factory = sqlite3.Row
N = export.nist_table(CON); MN = 1.00866491595; U = 931494.10242

def unc(txt, de):
    """uncertainty in keV from the digits ENSDF gives for the last places of txt"""
    if not de.isdigit(): return 1.0
    dec = len(txt.split('.')[1]) if '.' in txt else 0
    return int(de) * 10.0 ** (-dec)

out = {}; report = []
for d in export.capgam_records(CON):
    t = d['target']; p = d['product']; A = p['a']
    hits = export.capture_dataset(CON, A, p['symbol'], d['dsid']); assert len(hits) == 1, d['dsid']
    P = hits[0]; L = P['levels']; G = P['gammas']
    sn = (N[(t['z'], t['a'])]['mass'] + MN - N[(p['z'], p['a'])]['mass']) * U
    # level energies: numbers, or SN (+ a neutron energy) for a capture state written that way
    for l in L:
        if l['e'] is None and l['e_txt'].upper().startswith('SN'):
            rest = l['e_txt'][2:].replace('+', '').strip()
            l['e'] = sn + (float(rest) if rest else 0.0); l['is_sn'] = True
    usable = [i for i, l in enumerate(L) if l['e'] is not None]
    gs = next((i for i in usable if L[i]['e'] == 0), -1)
    has_g = collections.Counter(g['lv'] for g in G)
    # the capture state: the level marked S (or written SN) nearest to the separation energy, that has gamma rays
    cands = [i for i in usable if has_g[i] and (L[i]['q'] == 'S' or L[i].get('is_sn')) and abs(L[i]['e'] - sn) < 60]
    if not cands: cands = [i for i in usable if has_g[i] and abs(L[i]['e'] - sn) < 15]
    cap = min(cands, key=lambda i: abs(L[i]['e'] - sn)) if cands else -1
    placed = collections.Counter(g['tok'] for g in G if g['lv'] >= 0)
    gout = []
    for g in G:
        i = g['lv']
        if i < 0 or L[i]['e'] is None or g['e'] is None: continue
        target = g['fl'] if g['fl'] is not None else L[i]['e'] - g['e'] - g['e'] ** 2 / (2 * A * U)
        best, bd = -1, 1e9
        for j in usable:
            if j == i or L[j]['e'] >= L[i]['e']: continue
            dd = abs(L[j]['e'] - target)
            if dd < bd: bd, best = dd, j
        if best >= 0:
            tol = max(1.5, 3 * math.sqrt(unc(g['tok'].split()[0], g['de']) ** 2 + unc(L[i]['e_txt'], L[i]['de']) ** 2 + unc(L[best]['e_txt'], L[best]['de']) ** 2))
            if bd > max(tol, 6.0) and g['fl'] is None: best = -1
        share = 1.0 / placed[g['tok']] if g['flag'] in '&*' and placed[g['tok']] > 1 else 1
        gout.append([i, best, g['tok'], g['ri'], g['cc'], round(share, 4)])
    capset = set(x['energy']['evaluatorInput'] for x in d['gammaRecords'])
    extra = sorted({g['tok'] for g in G if g['tok'] not in capset})
    out[d['fileName']] = dict(A=A, cap=cap, gs=gs, lv=[[round(l['e'], 3) if l['e'] is not None else None, l['e_txt'], l['j'], 1 if l['q'] == '?' else 0] for l in L],
                              g=gout, un=sum(1 for g in G if g['lv'] < 0), nr=P['nr'], extra=extra)
    # CapGam's primary flag should mean "leaves the capture state"
    if cap >= 0:
        mine = {g[2] for g in gout if g[0] == cap}; theirs = {x['energy']['evaluatorInput'] for x in d['gammaRecords'] if x.get('isPrimaryGamma')}
        if mine != theirs: report.append((d['dsid'], 'primaries differ', len(mine), len(theirs), sorted(mine ^ theirs)[:4]))
    elif any(x.get('isPrimaryGamma') for x in d['gammaRecords']): report.append((d['dsid'], 'CapGam has primaries, no capture state found here'))
OUT_DB = sqlite3.connect(sys.argv[2], isolation_level=None)
OUT_DB.execute('BEGIN')                # the tables are replaced in one step: a running server sees the old ones or the new ones
for t in ('scheme', 'level', 'gamma'): OUT_DB.execute(f'DROP TABLE IF EXISTS capture_skyline_{t}')
OUT_DB.execute("""
CREATE TABLE capture_skyline_scheme (  -- the level scheme of a CapGam dataset, from the ENSDF dataset it is made from
    file TEXT PRIMARY KEY,             -- CapGam's name for the dataset: 2H_1H-N-G-E-THERMAL
    a INTEGER NOT NULL,                -- mass number of the product
    cap INTEGER NOT NULL,              -- the capture state: idx in capture_skyline_level, or -1 if the dataset has none
    gs INTEGER NOT NULL,               -- the ground state, likewise
    unplaced INTEGER NOT NULL,         -- gamma records that sit under no level
    nr REAL,                           -- normalization (photons per 100 captures = RI x nr), null if ENSDF gives none
    extra TEXT NOT NULL                -- JSON list: gamma records ENSDF has and CapGam's list does not, energies as written
) WITHOUT ROWID""")
OUT_DB.execute("""
CREATE TABLE capture_skyline_level (
    file TEXT NOT NULL REFERENCES capture_skyline_scheme,
    idx INTEGER NOT NULL,              -- order in the ENSDF dataset
    energy REAL,                       -- keV; for a capture state written SN (+ a neutron energy), worked out from NIST's masses
    energy_text TEXT NOT NULL,         -- as written
    spin_parity TEXT NOT NULL,         -- as written
    doubtful INTEGER NOT NULL,         -- 1 if ENSDF marks the level with a question mark
    PRIMARY KEY (file, idx)
) WITHOUT ROWID""")
OUT_DB.execute("""
CREATE TABLE capture_skyline_gamma (   -- the gamma rays that sit under a level
    file TEXT NOT NULL REFERENCES capture_skyline_scheme,
    idx INTEGER NOT NULL,              -- order in the ENSDF dataset
    from_level INTEGER NOT NULL,       -- idx of the level it leaves
    to_level INTEGER NOT NULL,         -- idx of the level it reaches: the nearest to (level - gamma - recoil), or the one
                                       -- FL= names; -1 if no level fits
    energy_text TEXT NOT NULL,         -- energy and its uncertainty as written
    ri REAL,                           -- relative photon intensity
    cc REAL,                           -- total conversion coefficient
    share REAL NOT NULL,               -- 1, or 1/n for a gamma placed under n levels with its intensity not divided
    PRIMARY KEY (file, idx)
) WITHOUT ROWID""")
for file, v in out.items():
    OUT_DB.execute('INSERT INTO capture_skyline_scheme VALUES (?, ?, ?, ?, ?, ?, ?)', (file, v['A'], v['cap'], v['gs'], v['un'], v['nr'], json.dumps(v['extra'], ensure_ascii=False)))
    OUT_DB.executemany('INSERT INTO capture_skyline_level VALUES (?, ?, ?, ?, ?, ?)', [(file, i, *l) for i, l in enumerate(v['lv'])])
    OUT_DB.executemany('INSERT INTO capture_skyline_gamma VALUES (?, ?, ?, ?, ?, ?, ?, ?)', [(file, i, *g) for i, g in enumerate(v['g'])])
OUT_DB.execute('COMMIT'); OUT_DB.close()
print('datasets', len(out), 'with a capture state', sum(1 for v in out.values() if v['cap'] >= 0), 'levels', sum(len(v['lv']) for v in out.values()),
      'placed gammas', sum(len(v['g']) for v in out.values()), 'no final level', sum(1 for v in out.values() for g in v['g'] if g[1] < 0))
print('differences from CapGam flags:', len(report)); [print('  ', r) for r in report[:30]]
