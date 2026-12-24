#!/usr/bin/env python3
"""Pack NuDat 3's chart data into the playground's tables decay_chains_nuclide and _info, and ENSDF's decay lines into
its table decay_chains_line: the page asks the API for all of them.

Both are read from the playground's database, which hands them over in the shapes this script was
written for (playground/build/export.py): NuDat's records, and ENSDF's decay datasets.

Kept per nuclide: Z, N, the ground state's half-life (as NuDat gives it and as log10 of seconds),
spin and parity, decay modes with their shares, natural abundance, isomers with a half-life, three Q values,
the mass excess, and which of NuDat's own pages exist for the nuclide.
Nothing is computed here beyond formatting; every number is NuDat's.

  python tools/bake.py /path/to/nuclear.sqlite /path/to/apps.sqlite      (python -m playground.build apps decay-chains)
"""
import json, math, os, re, sqlite3, sys, email.utils, urllib.request
from playground.build import export
HERE = os.path.dirname(os.path.abspath(__file__))
CON = sqlite3.connect(f'file:{sys.argv[1]}?mode=ro', uri=True); CON.row_factory = sqlite3.Row
SUP = str.maketrans('-0123456789', '⁻⁰¹²³⁴⁵⁶⁷⁸⁹')
UNIT = {'us': 'µs', 'm': 'min'}

def num(v, errs=()):
    """A number as text, with as many decimals as the smallest uncertainty needs (two digits of it)."""
    v = float(v)
    if v == 0: return '0', 1.0, 0, ''
    e = math.floor(math.log10(abs(v)))
    sci = e >= 6 or e < -3
    scale = 10.0 ** e if sci else 1.0
    errs = [abs(float(x)) for x in errs if x and float(x) != 0]
    if errs:
        dec = max(0, 1 - math.floor(math.log10(min(errs) / scale)))
        dec = min(dec, 8)
    else:
        dec = max(0, 3 - (0 if sci else max(e, 0)))
    s = f'{v / scale:.{dec}f}'
    if not errs and '.' in s: s = s.rstrip('0').rstrip('.')
    return s, scale, dec, (' × 10' + str(e).translate(SUP)) if sci else ''

def halflife(h):
    """(text as NuDat states it, log10 of seconds or None, 'stable' flag)"""
    if not h: return None, None
    if str(h.get('value')).upper() == 'STABLE': return 'stable', 99
    v, unit, u = h['value'], h.get('unit'), h.get('uncertainty') or {}
    lt = round(math.log10(h['inSeconds']['value']), 6) if 'inSeconds' in h else None
    t = u.get('type')
    if t == 'symmetric' and u.get('value'):
        s, scale, dec, exp = num(v, [u['value']])
        body = f"{s} ± {float(u['value']) / scale:.{dec}f}"
        body = f'({body}){exp}' if exp else body
    elif t == 'asymmetric' and u.get('upperLimit') == u.get('lowerLimit') and u.get('upperLimit'):
        s, scale, dec, exp = num(v, [u['upperLimit']])
        body = f"{s} ± {float(u['upperLimit']) / scale:.{dec}f}"
        body = f'({body}){exp}' if exp else body
    elif t == 'asymmetric':
        s, scale, dec, exp = num(v, [u.get('upperLimit'), u.get('lowerLimit')])
        body = f"{s} +{float(u['upperLimit']) / scale:.{dec}f} −{float(u['lowerLimit']) / scale:.{dec}f}"
        body = f'({body}){exp}' if exp else body
    else:
        s, scale, dec, exp = num(v)
        pre = ''
        if t == 'limit': pre = {'upper': '< ', 'lower': '> '}[u['limitType']]
        if t == 'approximation': pre = '≈ '
        body = pre + s + exp
    text = f'{body} {UNIT.get(unit, unit)}'
    if unit in ('eV', 'keV', 'MeV') and lt is not None:
        s, _, _, exp = num(f"{h['inSeconds']['value']:.2g}")
        text = f'width {text} ({s}{exp} s)'
    return text, lt

def modes(l):
    out = []
    for m in (l.get('decayModes') or {}).get('observed', []):
        u = m.get('uncertainty') or {}
        q = ''
        if u.get('type') == 'limit': q = '<' if u.get('limitType') == 'upper' else '>'
        if u.get('type') == 'approximation': q = '≈'
        out.append([m['mode'], m.get('value'), q])
    out.sort(key=lambda m: -(m[1] or 0) if m[2] != '<' else 1e9)
    return out

src = export.nudat_records(CON)
sym = {}
nuc = []
ISO = {}
for x in sorted(src, key=lambda x: (x['z'], x['n'])):
    z, n = x['z'], x['n']
    sym[z] = 'n' if z == 0 else re.sub(r'^\d+', '', x['name'])
    levels = x.get('levels') or []
    ground = next((l for l in levels if l['energy']['value'] == 0), levels[0] if levels else None)
    hl, lt = halflife(ground.get('halflife')) if ground else (None, None)
    iso = []
    for l in levels:
        if l is ground: continue
        t, ltl = halflife(l.get('halflife'))
        if not t: continue
        ms = modes(l)
        it = next((m[1] or 0 for m in ms if m[0] == 'IT'), 0)
        # An isomer stands in the network as a nuclide of its own when NuDat gives it decay modes and it either lasts
        # a second or does something other than drop to the ground state. The rest are only listed on the card.
        own = bool(ms) and ltl is not None and ltl != 99 and (ltl >= 0 or it < 99.9)
        iso.append([l['energy']['value'], ltl, t, l.get('spinParity') or '', (l.get('abundance') or {}).get('value'), ms if own else None, bool(l['energy'].get('offset'))])
    q = x.get('qValues') or {}
    qv = [round(float(q[k]['value']), 1) if k in q else None for k in ('betaMinus', 'alpha', 'electronCapture')]
    me = (ground or {}).get('massExcess'); links = x.get('webLinks') or []
    nuc.append([z, n, lt, hl, (ground or {}).get('spinParity') or '', modes(ground) if ground else [],
                (ground.get('abundance') or {}).get('value') if ground else None, qv, [[i[0], i[2], i[3], i[1], i[5]] for i in iso],
                round(float(me['value']), 3) if me else None, 1 if me and me.get('isSystematics') else 0,
                (1 if 'canGetLH' in links else 0) + (2 if 'canGetDI' in links else 0), {}])
    ISO[(z, n)] = iso

for z in range(max(sym) + 1): assert z in sym, z

# ---- ENSDF decay datasets: gamma and alpha lines, and how much of each decay ends in an isomer of the daughter ----
sys.path.insert(0, HERE)
import ensdf_decay as ED            # only its cascade(); the datasets come from the database
ROW = {(r[0], r[1]): r for r in nuc}
Z_OF = {s.upper(): z for z, s in sym.items()}; Z_OF['NN'] = 0
STEP = {'B-': (1, -1), '2B-': (2, -2), 'EC': (-1, 1), '2EC': (-2, 2), 'a': (-2, -2), 'p': (-1, 0), '2p': (-2, 0), 'n': (0, -1), '2n': (0, -2), 'IT': (0, 0),
        'B-n': (1, -2), 'B-2n': (1, -3), 'B-a': (-1, -3), 'B-p': (0, -1), 'ECp': (-2, 1), 'EC2p': (-3, 1), 'EC3p': (-4, 1), 'ECa': (-3, -1), '14C': (-6, -8)}
CODE = {'B-': 'B-', 'EC': 'EC', 'B+': 'EC', 'EC+B+': 'EC', 'A': 'a', 'IT': 'IT', 'B-N': 'B-n', 'B-2N': 'B-2n', 'ECP': 'ECp', 'B+P': 'ECp', 'P': 'p', '2B-': '2B-',
        'B-A': 'B-a', 'EC2P': 'EC2p', 'B+2P': 'EC2p', '2P': '2p', 'ECA': 'ECa', 'B+A': 'ECa', 'B+3P': 'EC3p', 'EC3P': 'EC3p', '2EC': '2EC', '2B+': '2EC', '14C': '14C',
        'B-P': 'B-p', '2N': '2n', 'N': 'n'}
def state_of(z, n, e, t):
    """which of NuDat's states of this nuclide an ENSDF parent is: 0 the ground state, k the k-th isomer listed; None if neither"""
    row = ROW.get((z, n))
    if row is None: return None
    near = lambda a, b: a is not None and b is not None and abs(a - b) <= max(1.0, 0.01 * max(a, b))
    same_t = lambda lt: t is not None and lt not in (None, 99) and abs(math.log10(t) - lt) < 0.07
    if e is not None and e < 0.5: return 0
    for k, i in enumerate(ISO[(z, n)]):
        if not i[6] and near(e, i[0]): return k + 1
    if same_t(row[2]): return 0
    for k, i in enumerate(ISO[(z, n)]):
        if same_t(i[1]): return k + 1
    return None

found = {}; stat = dict(datasets=0, used=0, no_parent=0, wrong_product=0, relative=0, lines=0)
for d in export.decay_datasets(CON):
    stat['datasets'] += 1
    code = CODE.get(d['mode'])
    if code is None or d['parent_sym'] not in Z_OF or d['daughter_sym'] not in Z_OF: continue
    pz = Z_OF[d['parent_sym']]; pn = d['parent_a'] - pz; dz = Z_OF[d['daughter_sym']]; dn = d['daughter_a'] - dz
    if (pz + STEP[code][0], pn + STEP[code][1]) != (dz, dn): stat['wrong_product'] += 1; continue
    s = state_of(pz, pn, None if d['parent_offset'] else d['parent_e'], d['parent_t'])
    if s is None: stat['no_parent'] += 1; continue
    # the daughter's isomers that stand on their own, as levels of this dataset
    stops = {}
    for k, i in enumerate(ISO.get((dz, dn), [])):
        if i[5] is None or i[6]: continue
        if code == 'IT' and (s == 0 or i[0] >= ISO[(pz, pn)][s - 1][0] - 1.0): continue        # only the isomers below the one that decays
        # a level of the dataset is that isomer only if ENSDF marks it as one, or gives it the isomer's half-life:
        # an ordinary level can sit within a keV of an isomer's energy
        isomer = lambda l: l['ms'].startswith('M') or (l['t'] is not None and abs(math.log10(l['t']) - i[1]) < 0.1)
        best = min(((abs(l['e'] - i[0]), j) for j, l in enumerate(d['levels']) if l['e'] is not None and not l['offset'] and isomer(l)), default=None)
        if best and best[0] <= max(1.0, 0.005 * i[0]): stops[best[1]] = k + 1
    feeds, gammas = ED.cascade(d, set(stops))
    absolute = d['nr'] is not None
    if not absolute:                                              # no normalization: keep the lines, relative to the strongest
        rel = [(g['e'], g['ri']) for g in d['gammas'] if g['e'] is not None and g['ri']]
        top = max((x for _, x in rel), default=0)
        gammas = [(e, -100 * x / top) for e, x in rel] if top > 0 else []
        if gammas: stat['relative'] += 1
    found.setdefault((pz, pn, s, code), []).append(dict(br=d['br'], feeds={stops[j]: v / 100 for j, v in feeds.items()}, gammas=gammas, alphas=d['alphas'], absolute=absolute))
    stat['used'] += 1

def merged(lines, digits=2):
    """lines within 0.05 keV of each other are one line"""
    out = []
    for e, x in sorted(lines):
        if out and abs(out[-1][0] - e) < 0.05 and (out[-1][1] < 0) == (x < 0): out[-1][1] += x
        else: out.append([e, x])
    return out
LINES = []; DECAYS = 0                 # rows of decay_chains_line, in the order the decays were found
for (pz, pn, s, code), sets in found.items():
    tot = sum(x['br'] for x in sets if x['br']) if all(x['br'] for x in sets) else 0
    w = [x['br'] / tot if tot else 1 / len(sets) for x in sets]                # capture and beta-plus are sometimes two datasets
    feeds = {}
    for x, wi in zip(sets, w):
        for k, v in x['feeds'].items(): feeds[k] = feeds.get(k, 0) + wi * v
    total = sum(feeds.values())
    if total > 1: feeds = {k: v / total for k, v in feeds.items()}
    feeds = [[k, round(v, 6)] for k, v in sorted(feeds.items()) if v > 1e-9]
    if feeds: ROW[(pz, pn)][12][f'{s}:{code}'] = feeds
    absolute = [x for x in sets if x['absolute']]
    use = absolute or sets
    wu = [wi for x, wi in zip(sets, w) if x in use]; wsum = sum(wu) or 1
    g = merged([(e, v * wi / wsum if v > 0 else v) for x, wi in zip(use, wu) for e, v in x['gammas']])
    a = merged([(e, v * wi / wsum) for x, wi in zip(use, wu) for e, v in x['alphas']])
    sig = lambda v: float(f'{v:.4g}')
    if g or a:
        followed = int(s == 0 or ISO[(pz, pn)][s - 1][5] is not None)          # an isomer the page gives no tile has lines all the same
        LINES += [(pz, pn, s, code, followed, 'g', round(e, 2), sig(v)) for e, v in g] + [(pz, pn, s, code, followed, 'a', round(e, 1), sig(v)) for e, v in a]
        DECAYS += 1; stat['lines'] += len(g) + len(a)
OUT_DB = sqlite3.connect(sys.argv[2], isolation_level=None)
OUT_DB.execute('BEGIN')                # the table is replaced in one step: a running server sees the old one or the new one
OUT_DB.execute('DROP TABLE IF EXISTS decay_chains_line')
OUT_DB.execute("""
CREATE TABLE decay_chains_line (       -- gamma and alpha lines from the ENSDF decay datasets, as Decay Chains shows them
    z INTEGER NOT NULL, n INTEGER NOT NULL,    -- the nuclide that decays
    state INTEGER NOT NULL,            -- 0 the ground state, k the k-th isomer NuDat lists for it (the order in the app's data.js)
    mode TEXT NOT NULL,                -- B-, EC (with beta-plus), a, IT, B-n ...
    followed INTEGER NOT NULL,         -- 1 if the app follows this state as a nuclide of its own
    kind TEXT NOT NULL,                -- g: a gamma ray, a: an alpha line
    energy REAL NOT NULL,              -- keV; lines within 0.05 keV of each other are one line
    intensity REAL NOT NULL            -- g: photons per 100 decays by that mode, prompt only (what an isomer of the daughter
                                       --    emits later is under the isomer); negative: relative to the strongest line (-100),
                                       --    for a dataset without a normalization.  a: per 100 alpha decays
)""")
OUT_DB.executemany('INSERT INTO decay_chains_line VALUES (?, ?, ?, ?, ?, ?, ?, ?)', LINES)
OUT_DB.execute('CREATE INDEX decay_chains_line_state ON decay_chains_line (z, n, state)')
OUT_DB.execute('CREATE INDEX decay_chains_line_energy ON decay_chains_line (kind, energy)')
OUT_DB.execute('COMMIT'); OUT_DB.close()
print('ENSDF:', stat, '| decays with lines:', DECAYS,
      '| states with a feeding into an isomer:', sum(len(r[12]) for r in nuc), '| isomers standing on their own:', sum(1 for v in ISO.values() for i in v if i[5] is not None))
date = email.utils.parsedate_to_datetime(CON.execute("SELECT version FROM source WHERE name = 'nudat'").fetchone()[0]).date().isoformat()
text = lambda v: json.dumps(v, ensure_ascii=False, separators=(',', ':'))
OUT_DB = sqlite3.connect(sys.argv[2], isolation_level=None)
OUT_DB.execute('BEGIN')
for t in ('nuclide', 'info'): OUT_DB.execute(f'DROP TABLE IF EXISTS decay_chains_{t}')
OUT_DB.execute("""
CREATE TABLE decay_chains_nuclide (    -- NuDat 3's chart data as Decay Chains has it, with the isomer feeding worked out from ENSDF
    idx INTEGER PRIMARY KEY,           -- in the order of Z, then N
    z INTEGER NOT NULL, n INTEGER NOT NULL,
    lt REAL,                           -- log10 of the ground state's half-life in seconds; 99 stable, null none given
    hl TEXT,                           -- the half-life as NuDat states it
    jp TEXT NOT NULL,                  -- spin and parity
    modes TEXT NOT NULL,               -- JSON: decay modes [[mode, percent, qualifier], ...]
    ab REAL,                           -- abundance, %
    qb REAL, qa REAL, qec REAL,        -- Q(beta-), Q(alpha), Q(EC) in keV as NuDat lists them
    iso TEXT NOT NULL,                 -- JSON: isomers [[keV, half-life, spin and parity, log10 s, modes or null], ...]; with modes
                                       -- an isomer stands in the network on its own
    me REAL,                           -- mass excess, keV
    me_syst INTEGER NOT NULL,          -- 1 if that is from systematics
    pages INTEGER NOT NULL,            -- NuDat's pages there are: 1 levels, 2 decay radiation
    feeds TEXT NOT NULL                -- JSON, from ENSDF: {"state:mode": [[isomer of the product, share of those decays that end in it], ...]}
)""")
OUT_DB.execute("CREATE TABLE decay_chains_info (name TEXT PRIMARY KEY, value TEXT NOT NULL) WITHOUT ROWID    -- date: of NuDat's file; sym: JSON list, the elements' symbols by Z")
OUT_DB.executemany('INSERT INTO decay_chains_nuclide VALUES (' + ', '.join('?' * 16) + ')',
                   [(i, r[0], r[1], r[2], r[3], r[4], text(r[5]), r[6], *r[7], text(r[8]), r[9], r[10], r[11], text(r[12])) for i, r in enumerate(nuc)])
OUT_DB.executemany('INSERT INTO decay_chains_info VALUES (?, ?)', [('date', date), ('sym', text([sym[z] for z in range(max(sym) + 1)]))])
OUT_DB.execute('COMMIT'); OUT_DB.close()
print(len(nuc), 'nuclides;', sum(1 for r in nuc if r[2] == 99), 'stable;', sum(1 for r in nuc if r[2] not in (None, 99)), 'with a half-life;',
      sum(1 for r in nuc if r[2] is None), 'without')
for name in ((90, 144), (91, 143), (42, 57), (55, 82)):
    print([r for r in nuc if (r[0], r[1]) == name][0])
