#!/usr/bin/env python3
"""Pack NuDat 3's chart data into the playground's tables chart_of_nuclides_nuclide, _element and _info, which the page
asks the API for (/api/chart-of-nuclides/chart). The records are read from the playground's
database, which hands them over as NuDat's file had them (playground/build/export.py).

Every number is NuDat's, as it stands in the file the NuDat chart itself is drawn from. Kept per nuclide:
the ground state (half-life, spin and parity, decay modes with their shares, abundance, mass excess), its isomers,
binding and separation energies, ten Q values, the first excited states, deformation, thermal cross sections,
fission yields, and the discovery record.

The gamma lines are not in NuDat's chart file. They come from the ENSDF decay datasets as already read for the
decay-chains piece (its tables decay_chains_line and decay_chains_nuclide in the playground's apps.sqlite; ENSDF
distribution of 7 December 2026): this script only selects from them and rescales them to photons per 100 decays of
the nuclide.
Which nuclides have a tower in the capture-skyline piece (a CapGam dataset with them as the target) is read from
../capture-skyline/data.js, so the page offers that link only where it leads somewhere.

  python tools/bake.py /path/to/nuclear.sqlite /path/to/apps.sqlite      (python -m playground.build apps chart-of-nuclides)
"""
import json, math, os, re, sys
HERE = os.path.dirname(os.path.abspath(__file__))
import sqlite3, email.utils
from playground.build import export
from playground import appdata
CON = sqlite3.connect(f'file:{sys.argv[1]}?mode=ro', uri=True); CON.row_factory = sqlite3.Row
DC = os.path.join(HERE, '..', '..', 'decay-chains')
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
    """(text as NuDat states it, log10 of seconds or None; 99 for stable)"""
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

def short(h):
    """the half-life without its uncertainty, for the small squares: '30.007 y'"""
    if not h: return None
    if str(h.get('value')).upper() == 'STABLE': return 'stable'
    unit = h.get('unit')
    if unit in ('eV', 'keV', 'MeV'):
        if 'inSeconds' not in h: return None
        s, _, _, exp = num(f"{h['inSeconds']['value']:.2g}")
        return f'{s}{exp} s'
    v = float(h['value'])
    if v == 0: return f'0 {UNIT.get(unit, unit)}'
    e = math.floor(math.log10(abs(v)))
    if e >= 4 or e < -3:
        m = f'{v / 10.0 ** e:.3g}'
        body = (m + ' × ' if m != '1' else '') + '10' + str(e).translate(SUP)
    else:
        body = f'{v:.4g}'
    u = h.get('uncertainty') or {}
    pre = ''
    if u.get('type') == 'limit': pre = {'upper': '< ', 'lower': '> '}[u['limitType']]
    if u.get('type') == 'approximation': pre = '≈ '
    return f'{pre}{body} {UNIT.get(unit, unit)}'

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

def sig(v, n=7):
    return None if v is None else float(f'{float(v):.{n}g}')
def val(o, *path):
    for k in path:
        if not isinstance(o, dict) or k not in o: return None
        o = o[k]
    if isinstance(o, dict): o = o.get('value')
    return None if o is None else sig(o)

# column name -> where it is in a NuDat record
COLS = {
    'bea': ('bindingEnergy',), 'ldm': ('bindingEnergyLDMFit',), 'gap': ('pairingGap',),
    'sn': ('separationEnergies', 'neutronSeparationEnergy'), 'sp': ('separationEnergies', 'protonSeparationEnergy'),
    's2n': ('separationEnergies', 'twoNeutronSeparationEnergy'), 's2p': ('separationEnergies', 'twoProtonSeparationEnergy'),
    'qb': ('qValues', 'betaMinus'), 'qec': ('qValues', 'electronCapture'), 'qbp': ('qValues', 'positronEmission'),
    'qa': ('qValues', 'alpha'), 'dqa': ('qValues', 'deltaAlpha'), 'q2b': ('qValues', 'doubleBetaMinus'),
    'q2ec': ('qValues', 'doubleElectronCapture'), 'qecp': ('qValues', 'electronCaptureOneProtonEmission'),
    'qbn': ('qValues', 'betaMinusOneNeutronEmission'), 'qb2n': ('qValues', 'betaMinusTwoNeutronEmission'),
    'ex1': ('excitedStateEnergies', 'firstExcitedStateEnergy'), 'e0': ('excitedStateEnergies', 'firstZeroPlusEnergy'),
    'e2': ('excitedStateEnergies', 'firstTwoPlusEnergy'), 'e22': ('excitedStateEnergies', 'secondTwoPlusEnergy'),
    'e3': ('excitedStateEnergies', 'firstThreeMinusEnergy'), 'e4': ('excitedStateEnergies', 'firstFourPlusEnergy'),
    'r42': ('excitedStateEnergies', 'firstFourPlusOverFirstTwoPlusEnergy'),
    'beta2': ('quadrupoleDeformation',), 'be42': ('BE4DBE2',),
    'sng': ('thermalNeutronCapture',), 'snf': ('thermalNeutronFission',),
}
for f in ('235U', '238U', '239Pu', '241Pu', '252Cf'):
    k = re.sub(r'\D', '', f)
    COLS['fy' + k] = ('fissionYields', 'FY' + f); COLS['cfy' + k] = ('fissionYields', 'cFY' + f)

src = sorted(export.nudat_records(CON), key=lambda x: (x['z'], x['n']))
sym = {}
rows = []                       # the structured part of each nuclide
cols = {k: [] for k in COLS}
for k in ('z', 'n', 'lt', 'ab', 'me', 'dme', 'yr'): cols[k] = []
for x in src:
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
        iso.append([l['energy']['value'], t, l.get('spinParity') or '', ltl, modes(l), short(l.get('halflife'))])
    me = (ground or {}).get('massExcess')
    d = x.get('discovery') or {}
    links = x.get('webLinks') or []
    cols['z'].append(z); cols['n'].append(n); cols['lt'].append(lt)
    cols['ab'].append((ground.get('abundance') or {}).get('value') if ground else None)
    cols['me'].append(sig(me['value'], 9) if me else None)
    cols['dme'].append(sig(me.get('uncertainty'), 4) if me and me.get('uncertainty') else None)
    cols['yr'].append(int(d['year']) if d.get('year') else None)
    for k, path in COLS.items(): cols[k].append(val(x, *path))
    rows.append({
        'hl': hl, 'hs': short(ground.get('halflife')) if ground else None,
        'jp': (ground or {}).get('spinParity') or '', 'md': modes(ground) if ground else [],
        'sys': 1 if me and me.get('isSystematics') else 0, 'iso': iso,
        'lab': ', '.join(v for v in (d.get('lab'), d.get('country')) if v) if d.get('status') == 'DISCOVERED' else '',
        'lnk': (1 if 'canGetLH' in links else 0) + (2 if 'canGetDI' in links else 0), 'g': [],
    })
for z in range(max(sym) + 1): assert z in sym, z
INDEX = {(cols['z'][i], cols['n'][i]): i for i in range(len(rows))}

# ---- gamma lines per 100 decays of the nuclide, from what decay-chains already read out of ENSDF ----
def load_js(path):
    s = open(path, encoding='utf-8').read()
    s = s[s.index('=', s.index('window.')) + 1:].rstrip().rstrip(';')
    return json.loads(s)
APPS_DB = sqlite3.connect(f'file:{sys.argv[2]}?mode=ro', uri=True); APPS_DB.row_factory = sqlite3.Row
DCD = appdata.chains(APPS_DB)                 # decay-chains' nuclides, as that page is given them
LINES = {}                                    # {'Z*200+N.state.mode': [gammas, alphas]}, each a flat list energy, intensity
for z, n, state, mode, kind, e, inten in APPS_DB.execute(
        'SELECT z, n, state, mode, kind, energy, intensity FROM decay_chains_line ORDER BY rowid'):
    LINES.setdefault(f'{z * 200 + n}.{state}.{mode}', [[], []])[kind == 'a'] += [e, inten]
captured = 0
for z, a in {(d['z'], d['a']) for d in load_js(os.path.join(HERE, '..', '..', 'capture-skyline', 'data.js'))['ds']}:
    rows[INDEX[(z, a - z)]]['lnk'] += 4; captured += 1
DROW = {(r[0], r[1]): r for r in DCD['nuc']}
STEP = {'B-': (1, -1), 'EC': (-1, 1), 'a': (-2, -2), 'IT': (0, 0), 'B-n': (1, -2), 'ECp': (-2, 1), 'p': (-1, 0), 'n': (0, -1)}
def share(md, code):
    """percent of the nuclide's decays that go by this ENSDF decay code, from NuDat's modes; None if NuDat gives none"""
    names = {'EC': ('EC+B+', 'EC'), 'B-': ('B-',)}.get(code, (code,))
    m = [x for x in md if x[0] in names and x[2] != '<']
    if not m: return None
    if m[0][1] is None: return 100.0 if len(md) == 1 else None
    pct = m[0][1]
    if code == 'B-':            # NuDat's beta-minus percentage includes the decays followed by a neutron or an alpha
        pct -= sum(x[1] or 0 for x in md if x[0] in ('B-n', 'B-2n', 'B-3n', 'B-a') and x[2] != '<')
    return max(pct, 0.0)

nlines = 0; with_lines = 0
for (z, n), i in INDEX.items():
    row = rows[i]; got = []; relative = []
    for key, (gam, _) in ((k, v) for k, v in LINES.items() if k.startswith(f'{z * 200 + n}.0.')):
        code = key.split('.', 2)[2]
        br = share(row['md'], code)
        for j in range(0, len(gam), 2):
            e, inten = gam[j], gam[j + 1]
            if inten < 0 or br is None: relative.append([e, abs(inten)])
            else: got.append([e, inten * br / 100, 0])
        # what a shorter-lived isomer of the product emits, in equilibrium with this nuclide
        drow = DROW.get((z, n))
        if br is None or drow is None or code not in STEP: continue
        dz, dn = z + STEP[code][0], n + STEP[code][1]
        prod = DROW.get((dz, dn))
        for k, f in (drow[12].get(f'0:{code}') or []):
            isomer = prod[8][k - 1]                       # [keV, half-life, J-pi, log10 s, modes]
            if cols['lt'][i] in (None, 99) or isomer[3] is None or isomer[3] >= cols['lt'][i] or not isomer[4]: continue
            it = next((m[1] for m in isomer[4] if m[0] == 'IT' and m[1]), None)
            ig = LINES.get(f'{dz * 200 + dn}.{k}.IT')
            if not it or not ig: continue
            for j in range(0, len(ig[0]), 2):
                if ig[0][j + 1] > 0: got.append([ig[0][j], ig[0][j + 1] * (it / 100) * f * br / 100, 1])
    got.sort(key=lambda g: -g[1])
    keep = [g for g in got if g[1] >= 1.0]
    if len(keep) < 3: keep = got[:3]
    keep = [[g[0], float(f'{g[1]:.3g}'), g[2]] for g in keep if g[1] >= 0.001]
    if not keep and relative:                              # no normalization in ENSDF: the strongest lines, marked relative
        relative.sort(key=lambda g: -g[1])
        keep = [[g[0], float(f'{g[1]:.3g}'), 2] for g in relative[:4] if g[1] >= 10]
    row['g'] = keep; nlines += len(keep); with_lines += bool(keep)

NAMES = ('neutron hydrogen helium lithium beryllium boron carbon nitrogen oxygen fluorine neon sodium magnesium aluminium silicon '
         'phosphorus sulfur chlorine argon potassium calcium scandium titanium vanadium chromium manganese iron cobalt nickel copper '
         'zinc gallium germanium arsenic selenium bromine krypton rubidium strontium yttrium zirconium niobium molybdenum technetium '
         'ruthenium rhodium palladium silver cadmium indium tin antimony tellurium iodine xenon caesium barium lanthanum cerium '
         'praseodymium neodymium promethium samarium europium gadolinium terbium dysprosium holmium erbium thulium ytterbium lutetium '
         'hafnium tantalum tungsten rhenium osmium iridium platinum gold mercury thallium lead bismuth polonium astatine radon francium '
         'radium actinium thorium protactinium uranium neptunium plutonium americium curium berkelium californium einsteinium fermium '
         'mendelevium nobelium lawrencium rutherfordium dubnium seaborgium bohrium hassium meitnerium darmstadtium roentgenium '
         'copernicium nihonium flerovium moscovium livermorium tennessine oganesson').split()
assert len(NAMES) == 119 and NAMES[55] == 'caesium' and NAMES[92] == 'uranium' and NAMES[118] == 'oganesson'

date = email.utils.parsedate_to_datetime(CON.execute("SELECT version FROM source WHERE name = 'nudat'").fetchone()[0]).date().isoformat()
# ---- the playground's tables: the page asks the site for the chart (/api/chart-of-nuclides/chart)
ROW = ('hl', 'hs', 'jp', 'md', 'sys', 'iso', 'lab', 'lnk', 'g')
NOTE = {'z': 'INTEGER NOT NULL', 'n': 'INTEGER NOT NULL', 'lt': 'REAL,    -- log10 of the half-life in seconds; 99 stable', 'ab': 'REAL,    -- abundance, %',
        'me': 'REAL,    -- mass excess, keV', 'dme': 'REAL,   -- its uncertainty', 'yr': 'INTEGER, -- year of discovery'}
db = sqlite3.connect(sys.argv[2], isolation_level=None)
db.execute('BEGIN')                    # the tables are replaced in one step: a running server sees the old ones or the new ones
for t in ('nuclide', 'element', 'info'): db.execute(f'DROP TABLE IF EXISTS chart_of_nuclides_{t}')
db.execute('CREATE TABLE chart_of_nuclides_nuclide (   -- one row per nuclide of NuDat, as the Chart of Nuclides has it\n'
           '    idx INTEGER PRIMARY KEY,           -- in the order of Z, then N\n'
           '    -- one number per nuclide, in the page\'s order of columns: energies in keV, cross sections in barns, fission yields\n'
           '    -- per fission (fy independent, cfy cumulative), each to seven figures\n'
           + ''.join(f"    {k} REAL,    -- NuDat's {'.'.join(COLS[k])}\n" if k in COLS else f'    {k} {NOTE[k]}{"," if k in ("z", "n") else ""}\n' for k in cols) +
           """    hl TEXT,                           -- the ground state's half-life as NuDat states it, and
    hs TEXT,                           -- short
    jp TEXT NOT NULL,                  -- spin and parity
    md TEXT NOT NULL,                  -- JSON: decay modes [[mode, percent, qualifier], ...]
    sys INTEGER NOT NULL,              -- 1 if the mass is from systematics
    iso TEXT NOT NULL,                 -- JSON: isomers [[keV, half-life, spin and parity, log10 s, modes, half-life short], ...]
    lab TEXT NOT NULL,                 -- where it was discovered
    lnk INTEGER NOT NULL,              -- pages there are: 1 NuDat levels, 2 NuDat decay radiation, 4 a tower in Capture Skyline
    g TEXT NOT NULL                    -- JSON: gamma lines [[keV, photons per 100 decays, 0 prompt | 1 from a shorter-lived isomer
                                       -- of the product | 2 relative only], ...], from Decay Chains' lines
)""")
db.execute('CREATE TABLE chart_of_nuclides_element (z INTEGER PRIMARY KEY, symbol TEXT NOT NULL, name TEXT NOT NULL)')
db.execute('CREATE TABLE chart_of_nuclides_info (name TEXT PRIMARY KEY, value TEXT NOT NULL) WITHOUT ROWID    -- the dates of the NuDat file and the ENSDF distribution')
text = lambda v: json.dumps(v, ensure_ascii=False, separators=(',', ':'))
db.executemany(f"INSERT INTO chart_of_nuclides_nuclide VALUES ({', '.join('?' * (1 + len(cols) + len(ROW)))})",
               [(i, *(cols[k][i] for k in cols), r['hl'], r['hs'], r['jp'], text(r['md']), r['sys'], text(r['iso']), r['lab'], r['lnk'], text(r['g'])) for i, r in enumerate(rows)])
db.executemany('INSERT INTO chart_of_nuclides_element VALUES (?, ?, ?)', [(z, sym[z], NAMES[z]) for z in range(max(sym) + 1)])
db.executemany('INSERT INTO chart_of_nuclides_info VALUES (?, ?)', [('date', date), ('ensdf', '2026-12-07')])
db.execute('COMMIT'); db.close()
print(len(rows), 'nuclides;', sum(1 for v in cols['lt'] if v == 99), 'stable;', sum(1 for v in cols['lt'] if v not in (None, 99)), 'with a half-life;',
      sum(1 for v in cols['me'] if v is not None), 'with a mass;', captured, 'capture targets;', with_lines, 'with gamma lines,', nlines, 'lines')
for key in ((55, 82), (19, 21), (42, 57), (92, 146), (27, 33)):
    i = INDEX[key]
    print(key, rows[i]['hl'], '|', rows[i]['hs'], rows[i]['jp'], rows[i]['md'], cols['me'][i], rows[i]['g'][:6], rows[i]['iso'][:2])
