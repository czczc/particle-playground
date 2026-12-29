#!/usr/bin/env python3
"""Pack the Particles app's table, with the numbers of the 2026 Review of Particle Physics, into the playground's tables
particle_flora_particle, _channel, _antiparticle and _info, which the page asks the API for (/api/particle-flora/table).

    python3 -I tools/bake.py /path/to/pdg_table.json /path/to/pdgall-2026.0.sqlite /path/to/apps.sqlite [-v]
        (python -m playground.build apps particle-flora)

The rows and their channels are the app's (an event generator's table), those the PDG lists. Masses and
widths are the PDG's, and so is a channel's branching fraction where the PDG has one. A channel without
one keeps the table's and is marked on the page. The rules are in README.md.

Row:  [pdg, name, class, charge, mass, width, [[br, [daughter codes], source?], ...], source?]
      row source      {id, m: printed mass, w: printed width or life, om, ow: the app's old numbers}
      channel source  [PDG identifier, printed value, what was done to it or ""]
Anti: [pdg, name]   (the table lists antiparticles by name only; with them the generator's codes and diquarks that channels end in)
"""
import sqlite3, json, sys, pathlib, datetime, re, collections, itertools

table = json.loads(pathlib.Path(sys.argv[1]).expanduser().read_text())["particles"]
db = sqlite3.connect(str(pathlib.Path(sys.argv[2]).expanduser())); db.row_factory = sqlite3.Row
V = '-v' in sys.argv
HBAR = 6.582119569e-25  # GeV s
GEV = {'eV': 1e-9, 'keV': 1e-6, 'MeV': 1e-3, 'GeV': 1.0}

# ---------- which PDG entry a row is ----------
ENTRY = {}
for r in db.execute('select pdgid, mcid from pdgparticle where mcid > 0'): ENTRY.setdefault(r['mcid'], r['pdgid'])
# entries the PDG lists without a code, and the a0(980), whose old codes now mean the a0(1450)
ENTRY.update({10111: 'M036', 10211: 'M036', 4412: 'S065', 4422: 'S068', 5312: 'B169', 5314: 'B170', 5324: 'B161', 10513: 'M244', 10523: 'M244', 10533: 'M187',
              20413: 'M180'})                              # the charged D_1(2430), which the PDG has as a daughter of the B0 only
BARE = {c: ENTRY.pop(c) for c in (12, 14, 16, 21, 22)}     # massless in this table, and only limits in the PDG: the entry is kept, no numbers
for c in (5212, 5214): ENTRY.pop(c, None)                  # the neutral Sigma_b and Sigma_b* have not been measured

ids = {r['id']: r for r in db.execute('select * from pdgid')}
under = collections.defaultdict(list)
for r in ids.values():
    if r['data_type'] in ('M', 'G', 'T'):
        k = r
        while k['parent_id'] is not None: k = ids[k['parent_id']]
        under[k['pdgid']].append(r)

NUM = re.compile(r'\d+(?:\.\d+)?')
def printed(d):
    """the value as the Review prints it, powers of ten gathered, as in (1511.3 ± 2.7) × 10⁻¹⁵ s"""
    x = (d['display_value_text'] or d['value_text'] or '').strip()
    if x == 'DEFINEDAS1': return 'defined as 1'
    k = d['display_power_of_ten'] or 0
    if d['display_in_percent']: k += 2
    m = re.search(r'\s*E(-?\d+)$', x)
    if m: k += int(m[1]); x = x[:m.start()].strip()
    x = re.sub(r'\s*\+-\s*', ' ± ', x)
    x = re.sub(r'^\(([^()]*)\)$', r'\1', x)
    x = re.sub(r'(\d)\+([\d.]+)-([\d.]+)', r'\1 +\2 −\3', x)
    if k: x = ('(%s)' % x if ' ' in x else x) + ' × 10' + str(k).translate(str.maketrans('-0123456789', '⁻⁰¹²³⁴⁵⁶⁷⁸⁹'))
    u = '%' if d['display_in_percent'] else (d['unit_text'] or '')
    return x + (' ' + u if u and x else '')

def number(pid, kind, q):
    """-> (value in GeV or s, is it an upper or lower limit, printed text) for charge q (in units of e)"""
    sign = {0: '0', 1: '1+', -1: '1-', 2: '2+'}[q]
    fl = lambda r: re.sub('[Ds]', '', r['flags'] or '').replace('+-', '1')
    ks = sorted((r for r in under[pid] if r['data_type'] == kind), key=lambda r: r['sort'])
    dd = [r for r in ks if 'D' in (r['flags'] or '')]
    dd.sort(key=lambda r: 0 if fl(r) == sign else 1 if fl(r) in ('', '1') else 2)
    for r in dd + [k for k in ks if k not in dd]:
        for d in db.execute("select * from pdgdata where pdgid=? and edition='2026' order by in_summary_table desc, sort", (r['pdgid'],)):
            u = GEV.get(d['unit_text']) if kind != 'T' else {'s': 1.0, 'yr': 3.15576e7, 'years': 3.15576e7}.get(d['unit_text'])
            if u is None: continue
            t = d['value_text'] or ''
            if d['limit_type'] == 'R':
                near, n = re.search(r'~\s*([\d.]+)', d['display_value_text'] or ''), [float(a) for a in NUM.findall(t)]
                if not n or ' i' in t: continue
                v = float(near[1]) if near else d['value'] if d['value'] is not None else (n[0] + n[-1]) / 2
            elif d['value'] is not None: v = d['value']
            else: continue
            if d['limit_type'] is None:                        # carry the printed digits, not the ten stored ones
                n = re.match(r'\(?\s*(\d+(?:\.(\d+))?)', d['display_value_text'] or '')
                e = d['display_power_of_ten'] or 0
                z = re.search(r'E(-?\d+)$', d['display_value_text'] or '')
                if z: e += int(z[1])
                if n: v = round(v / 10 ** e, len(n[2] or '')) * 10 ** e
            return v * u, d['limit_type'] in ('U', 'L'), printed(d)
    return None

def sig(v, n=7): return float('%.*g' % (n, v))

# ---------- branching fractions ----------
byname = collections.defaultdict(set)
for r in db.execute('select pdgitem_id i, mcid m from pdgparticle where mcid is not null'): byname[r['i']].add(abs(r['m']))
tomap = collections.defaultdict(list)
for r in db.execute('select pdgitem_id i, target_id t from pdgitem_map'): tomap[r['i']].append(r['t'])
def codes(i, seen=()):
    s = set(byname.get(i, ()))
    if not s:
        for x in tomap.get(i, ()):
            if x not in seen: s |= codes(x, seen + (i,))
    return frozenset(s)

# items the PDG names only in words
WORDS = {'omega': [223], 'rho0': [113], 'rho+': [213], 'rho-': [213], 'rho': [113, 213], 'rho(770)+': [213], 'Kbar': [321, 311, 130, 310], 'e-+': [11], 'mu-+': [13], 'lepton+': [11, 13], 'lepton-': [11, 13],
         'nu_lepton': [12, 14], 'nubar_lepton': [12, 14], 'N': [2212, 2112], 'Lambda_b()0': [5122], 'K-+': [321], 'pi-+': [211]}
PAIRS = {'b bbar': [[5], [5]], 'c cbar': [[4], [4]], 'rho0 gamma (including non-resonant pi+ pi- gamma)': [[113], [22]]}
BAD = re.compile(r' , |total|nonres|ex\.|excl|helicity|>=|c\.c\.|wave|anything|\bX\b|total|\[|-->.*-->|searched|transverse')
def modes(pid):
    out = []
    for r in db.execute("select i.pdgid, i.description de, i.data_type dt from pdgid i where i.pdgid like ? and i.data_type like 'BF%' order by i.sort", (pid + '.%',)).fetchall():
        d = db.execute("select * from pdgdata where pdgid=? and edition='2026' and value_type != 'DR' order by in_summary_table desc, sort", (r['pdgid'],)).fetchone()
        if not d: continue
        whole = d['display_in_percent'] and re.fullmatch(r'(presumably )?[(~]?100\)?', d['display_value_text'] or '')      # "~100", "(100)": printed, but without a number beside it
        items = []
        for k in db.execute('select * from pdgdecay where pdgid=? and is_outgoing=1 order by sort', (r['pdgid'],)): items += [frozenset(a) for a in PAIRS[k['name']]] if k['name'] in PAIRS else [codes(k['pdgitem_id']) or frozenset(WORDS.get(k['name'], ()))] * (k['multiplier'] or 1)
        out.append(dict(id=r['pdgid'], de=r['de'].split('-->', 1)[-1].strip(), full=r['de'], v=1.0 if whole and d['value'] is None else d['value'], lim=d['limit_type'], x=printed(d), sets=items, auto=(not BAD.search(r['de'].split('-->', 1)[-1]) or 'including non' in r['de']) and r['dt'] != 'BFI'))
    return out

LONG = {130, 310}
def matches(sets, ds):
    """1 if the daughters can be told off against the items, 2 if a K0 or K0bar stands for a K0S (half of them), else 0"""
    if len(sets) != len(ds) or not all(sets): return 0
    for p in itertools.permutations(range(len(ds))):
        f = 1
        for s, i in zip(sets, p):
            a = abs(ds[i])
            if a in s or a in LONG and 311 in s and len(s) > 1: continue
            if a == 311 and s == frozenset({310}): f *= 2; continue
            break
        else: return 2 if f == 4 else f                        # K0 K0bar is K0S K0S half of the time, not a quarter
    return 0

HEAVY = {411, 421, 431, 511, 521, 531, 4122, 5122}          # many-body modes overlap with resonant ones there: take two-body and leptonic modes only
LEP = {11, 12, 13, 14, 15, 16}
def pick(ms, de): 
    m = [m for m in ms if m['de'] == de]
    if not m: raise SystemExit('no PDG mode "%s" in %s' % (de, ms and ms[0]['id']))
    return m[0]

# by hand: (PDG mode, factor, note, channels it covers); a channel is a tuple of codes and may be new to the table
pi0, pip, rho0, rhop = 111, 211, 113, 213
HAND = {
    15: [('pi- pi0 nu_tau', 1, 'π⁻π⁰, taken as ρ⁻', [(16, -213), (16, -211, 111)]), ('pi- 2pi0 nu_tau (ex.K0)', 1, 'π⁻π⁰π⁰, taken as ρ⁻π⁰', [(16, -213, 111), (16, -211, 111, 111)]), ('pi- pi+ pi- nu_tau (ex.K0,omega)', 1, 'π⁻π⁺π⁻, shared', [(16, -211, 113), (16, -211, 211, -211)]),
         ('pi- pi+ pi- pi0 nu_tau (ex.K0,omega)', 1, 'π⁻π⁺π⁻π⁰, shared', [(16, -211, 113, 111), (16, -213, 211, -211), (16, -213, 113), (16, -211, 211, -211, 111)]), ('pi- 3pi0 nu_tau (ex.K0)', 1, 'π⁻3π⁰, shared', [(16, -213, 111, 111), (16, -211, 111, 111, 111)])],
    411: [('K0S rho+', 2, 'the K-short mode, × 2', [(-311, 213)])],
    23: [('invisible', 1, 'invisible, in three', [(12, -12), (14, -14), (16, -16)])],
    333: [('rho pi + pi+ pi- pi0', 1, 'ρπ and 3π together', [(-213, 211), (113, 111), (213, -211), (211, -211, 111)])],
    313: [('(K pi)0', 1, 'all Kπ', [(321, -211), (311, 111)])], 323: [('(K pi)+-', 1, 'all Kπ', [(311, 211), (321, 111)])],
    100443: [], 25: [('W W^*', 1, '', [(24, -24)]), ('Z Z^*', 1, '', [(23, 23)])],
    421: [('K^*(892)- pi+ , K^*()- --> K0S pi-', 3, 'its K-short π⁻ mode, × 3', [(-323, 211)]), ('Kbar^*(892)0 pi0 , Kbar^*(892)0 --> K- pi+', 1.5, 'its K⁻π⁺ mode, × 3/2', [(-313, 111)]), ('K- a_1(1260)+ , a_1()+ --> rho0 pi+', 2, 'from a₁⁺ → ρ⁰π⁺, × 2', [(-321, 20213)])],
    431: [('K+ Kbar^*(892)0 , Kbar^*()0 --> K- pi+', 1.5, 'its K⁻π⁺ mode, × 3/2', [(321, -313)])],
    20223: [('4pi', 1, 'all 4π', [(113, 211, -211), (213, -211, 111), (113, 111, 111), (-213, 211, 111)]), ('a_0(980) pi [ignoring a_0(980) --> K Kbar]', 1, 'a₀(980)π', [(10211, -211), (10111, 111), (-10211, 211)]), ('eta pi pi [excluding a_0(980) pi]', 1, 'ηππ outside a₀π', [(221, 211, -211), (221, 111, 111)]), ('K Kbar pi', 1, 'all KK̄π', [(321, -321, 111), (321, -311, -211), (311, -311, 111), (311, -321, 211)])],
    115: [('3 pi', 1, 'all 3π', [(213, -211), (-213, 211)])], 215: [('3 pi', 1, 'all 3π', [(213, 111), (113, 211)])],
    10441: [], 10443: [('gamma eta_c(1S)', 1, '', [(22, 441)])], 10553: [('eta_b(1S) gamma', 1, '', [(22, 551)])],
    10311: [('K eta', 1, '', [(311, 221)])], 10321: [('K eta', 1, '', [(321, 221)])],
    10313: [('K_0^*(1430) pi', 1, 'shared 2 to 1', [(10321, -211, 2), (10311, 111, 1)]), ('K f_0(1370)', 1, '', [(311, 10221)])],
    10323: [('K_0^*(1430) pi', 1, 'shared 2 to 1', [(10311, 211, 2), (10321, 111, 1)]), ('K f_0(1370)', 1, '', [(321, 10221)])],
    20313: [('K rho', 1, 'shared 2 to 1', [(321, -213, 2), (311, 113, 1)]), ('K f_0(1370)', 1, '', [(311, 10221)]), ('K omega', 1, '', [(311, 223)])],
    20323: [('K rho', 1, 'shared 2 to 1', [(311, 213, 2), (321, 113, 1)]), ('K f_0(1370)', 1, '', [(321, 10221)]), ('K omega', 1, '', [(321, 223)])],
    20433: [('D_s+ gamma', 1, '', [(431, 22)]), ('D_s+ pi+ pi-', 1, '', [(431, 211, -211)]), ('D_s0^*(2317)+ gamma', 1, '', [(10431, 22)])],
    3214: [('Lambda gamma', 1, '', [(3122, 22)])], 3224: [('Sigma+ gamma', 1, '', [(3222, 22)])], 3124: [('Sigma0 gamma', 1, '', [(3212, 22)])],
}
Z = lambda ms: {a: pick(ms, b)['v'] for a, b in (('up', '(u ubar + c cbar)/2'), ('dn', '(d dbar + s sbar + b bbar)/3'), ('c', 'c cbar'), ('b', 'b bbar'))}
OFF = {15: ['K- pi0 nu_tau', 'K- eta nu_tau', 'pi- pi+ pi- pi0 nu_tau', 'pi- pi+ pi- nu_tau', 'pi- pi0 nu_tau'], 24: ['c sbar'], 100553: ['g g g'], 431: ['K+ Kbar^*(892)0']}     # PDG numbers not used: README says why
REL = {535: {(521, -321): (1, 'B+ K-'), (523, -321): (1, 'B^*()+ K-'), (511, -311): (2, 'B0 K0S'), (513, -311): (2, 'B^*0 K0S')}}   # printed as ratios to the first
DROP = {10431: [(431, 22)]}                                    # above the PDG's limit

def parts(ds): return tuple(sorted(ds))
def decays(row, pid, log):
    code, old = row['pdg'], [[c['br'], c['ds']] for c in row.get('decay', [])]
    live = [i for i, c in enumerate(old) if c[0] > 0]
    if not live: return old
    ms, new, src = modes(pid), {}, {}
    chan = {parts(c[1]): i for i, c in enumerate(old)}
    def put(i, v, m, note): new[i] = v; src[i] = [m['id'], m['x'], note]
    for de, f, note, cov in HAND.get(code, []):
        m, idx, w = pick(ms, de), [], []
        for ch in cov:
            share = None
            if len(cov) > 1 and note.endswith('2 to 1'): ch, share = ch[:-1], ch[-1]
            if parts(ch) not in chan: chan[parts(ch)] = len(old); old.append([0.0, list(ch)])
            i = chan[parts(ch)]; idx.append(i); w.append(share or old[i][0] or 1)
        for i, a in zip(idx, w): put(i, m['v'] * f * a / sum(w), m, note)
    if code in REL:
        for ch, (f, de) in REL[code].items(): m = pick(ms, de); put(chan[parts(ch)], f * (m['v'] or 1), m, 'relative to B⁺K⁻' + (', the K-short mode, × 2' if f == 2 else ''))
    if code == 23:
        z = Z(ms); up, dn = pick(ms, '(u ubar + c cbar)/2'), pick(ms, '(d dbar + s sbar + b bbar)/3')
        put(chan[(-2, 2)], 2 * z['up'] - z['c'], up, 'twice the uū, cc̄ mean less cc̄')
        for q in (1, 3): put(chan[(-q, q)], (3 * z['dn'] - z['b']) / 2, dn, 'three times the down-type mean less bb̄, halved')
    cand = []
    for m in ms:
        if not m['auto'] or m['v'] is None or m['lim'] or m['de'] in OFF.get(code, []) or not m['sets'] or 'DEFINED' in m['x']: continue
        n = 1
        for s in m['sets']: n *= max(1, len(s))
        cand.append((n, m))
    cand.sort(key=lambda a: a[0])
    for _, m in cand:
        hit = [(i, matches(m['sets'], old[i][1])) for i in range(len(old))]
        hit = [(i, f) for i, f in hit if f and (old[i][0] > 0 or i in new)]
        if not hit: continue
        lep = any(abs(d) in LEP for d in old[hit[0][0]][1])
        if code in HEAVY and sum(abs(d) not in LEP for d in old[hit[0][0]][1]) > (1 if lep else 2): continue
        if code == 25 and m['v'] is None: continue
        free = [(i, f) for i, f in hit if i not in new]
        if not free: continue
        if re.search(r'lepton', m['full']):                    # "lepton" is e or mu, the value is for each
            for i, f in free: put(i, m['v'] * f, m, 'for e and μ each')
            continue
        v = m['v'] - sum(new[i] / f for i, f in hit if i in new)
        W = sum(old[i][0] for i, f in free)
        for i, f in free: put(i, v * f * old[i][0] / W, m, 'the K-short mode, × 2' if f == 2 else 'shared as in the old table' if len(free) > 1 else '')
    for ch in DROP.get(code, []): new[chan[parts(ch)]] = 0.0
    if not new: return [c for c in old]
    rest = [i for i in range(len(old)) if i not in new and old[i][0] > 0]
    M, U = sum(new.values()), sum(old[i][0] for i in rest)
    if code == 25:                                             # nothing measured for gg and cc: the Standard Model's ratio at 125 GeV
        g, c = chan[(21, 21)], chan[(-4, 4)]; small = sum(old[i][0] for i in rest if i not in (g, c)); R = 1 - M - small
        for i, a in ((g, 8.18), (c, 2.88)): new[i] = R * a / (8.18 + 2.88); src[i] = ['', '', 'what is left, shared as the Standard Model expects (8.2 to 2.9)']
        for i in rest: new.setdefault(i, old[i][0])
        how = 'higgs'
    elif not rest: how = 'all from the PDG'; 
    elif U < 0.03 or M > 0.985: how = 'small rest kept'; new.update({i: old[i][0] for i in rest}) if U < 0.03 else new.update({i: 0.0 for i in rest})
    else:
        how = 'rest × %.3f' % ((1 - M) / U); new.update({i: old[i][0] * (1 - M) / U for i in rest})
    T = sum(new.values())
    log.append((code, row['name'], round(M, 4), round(U, 4), how, round(T, 4)))
    out = []
    for i, c in enumerate(old):
        e = [sig(new.get(i, 0.0) / T, 5), c[1]]
        if i in src: e.append(src[i])
        out.append(e)
    if V:
        print('\n%d %s %s  PDG %.4f, rest %.4f, %s, sum before scaling %.4f' % (code, row['name'], pid, M, U, how, T))
        for i in sorted(range(len(out)), key=lambda i: -max(out[i][0], c[0]))[:70]:
            o = row['decay'][i]['br'] if i < len(row.get('decay', [])) else None
            if (o or 0) > 0 or out[i][0] > 0: print('   %-9s -> %-9s %-36s %s' % (o, out[i][0], ' '.join(NAME.get(d, str(d)) for d in out[i][1]), out[i][2] if len(out[i]) > 2 else ''))
    return out

NAME = {p['pdg']: p['name'] for p in table}
rows, log = [], []
for p in table:
    if p["pdg"] < 0: continue
    row = [p["pdg"], p["name"], p["class_name"], p["charge"], p["mass"], p["width"]]
    pid = ENTRY.get(p['pdg'])
    m = pid and number(pid, 'M', round(p['charge'] / 3))
    if p['pdg'] in (130, 310): m = number('S011', 'M', 0)
    if p['pdg'] in BARE: rows.append(row + [[[c["br"], c["ds"]] for c in p.get("decay", [])], dict(id=BARE[p['pdg']])]); continue
    if not m: continue                                     # not in the PDG, or not measured
    s = dict(id=pid, m=m[2], om=p['mass'], ow=p['width'])
    row[4] = sig(m[0], 12)
    q = round(p['charge'] / 3); t = None if p['pdg'] == 311 else number(pid, 'T', q); w = None if t or p['pdg'] == 311 else number(pid, 'G', q)
    if t: s['w'] = t[2]; s['k'] = 'T'; row[5] = 0.0 if t[1] else sig(HBAR / t[0], 6)
    elif w: s['w'] = w[2]; s['k'] = 'G'; row[5] = 0.0 if w[1] else sig(w[0], 6)
    if row[5]: row[5] = sig(row[5], 6)
    rows.append(row + [decays(p, pid, log), s])
kept = {r[0] for r in rows}
for r in rows: r[6] = [c for c in r[6] if c[0] > 0 or all(abs(d) in kept for d in c[1])]        # closed channels to particles left out
ends = {abs(d) for r in rows for c in r[6] for d in c[1]} - kept                                # generator's codes and diquarks: names only
if odd := [NAME[c] for c in ends if c not in (81, 82) and c // 10 % 10]: raise SystemExit('channels end in particles left out: %s' % odd)
anti = [[p['pdg'], p['name']] for p in table if p['pdg'] < 0 and -p['pdg'] in kept or abs(p['pdg']) in ends]
info = dict(db.execute('select name, value from pdginfo').fetchall())
out = sqlite3.connect(sys.argv[3], isolation_level=None)
out.execute('BEGIN')                   # the tables are replaced in one step: a running server sees the old ones or the new ones
for t in ('particle', 'channel', 'antiparticle', 'info'): out.execute(f'DROP TABLE IF EXISTS particle_flora_{t}')
out.execute("""
CREATE TABLE particle_flora_particle ( -- the particles of the Particles app's table (an event generator's list) that the PDG lists, with the PDG's numbers
    idx INTEGER PRIMARY KEY,           -- the table's order
    code INTEGER NOT NULL UNIQUE,      -- Monte Carlo number
    name TEXT NOT NULL, class TEXT NOT NULL,       -- as the table has them
    charge INTEGER NOT NULL,           -- in thirds of e
    mass REAL NOT NULL, width REAL NOT NULL,       -- GeV; the PDG's where mass_text is given, else the table's
    pdgid TEXT NOT NULL,               -- the entry of the Review
    mass_text TEXT,                    -- the mass as the Review prints it
    width_text TEXT,                   -- the width or the lifetime as the Review prints it
    width_from TEXT,                   -- G: from a width, T: from a lifetime (width = hbar / lifetime)
    old_mass REAL, old_width REAL      -- the table's numbers that were replaced
)""")
out.execute("""
CREATE TABLE particle_flora_channel (
    particle INTEGER NOT NULL REFERENCES particle_flora_particle,   -- its idx
    idx INTEGER NOT NULL,              -- the table's order
    br REAL NOT NULL,                  -- branching fraction: the PDG's where pdgid is given, else what fills the rest
    daughters TEXT NOT NULL,           -- JSON list of Monte Carlo numbers
    pdgid TEXT,                        -- the PDG identifier of the mode; null or empty: not from the PDG
    printed TEXT,                      -- the fraction as the Review prints it
    note TEXT,                         -- what was done to it (the rules are in the app's README)
    PRIMARY KEY (particle, idx)
) WITHOUT ROWID""")
out.execute("CREATE TABLE particle_flora_antiparticle (idx INTEGER PRIMARY KEY, code INTEGER NOT NULL, name TEXT NOT NULL)    -- codes with a name only: antiparticles, and what channels end in outside the list (generator's codes, diquarks)")
out.execute("CREATE TABLE particle_flora_info (name TEXT PRIMARY KEY, value TEXT NOT NULL) WITHOUT ROWID    -- baked: the day of this build; the PDG's citation, licence and file")
src = lambda r: r[7]
out.executemany('INSERT INTO particle_flora_particle VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
                [(i, *r[:6], src(r).get('id'), src(r).get('m'), src(r).get('w'), src(r).get('k'), src(r).get('om'), src(r).get('ow')) for i, r in enumerate(rows)])
out.executemany('INSERT INTO particle_flora_channel VALUES (?, ?, ?, ?, ?, ?, ?)',
                [(i, k, c[0], json.dumps(c[1], separators=(',', ':')), *(c[2] if len(c) > 2 else (None, None, None))) for i, r in enumerate(rows) for k, c in enumerate(r[6])])
out.executemany('INSERT INTO particle_flora_antiparticle VALUES (?, ?, ?)', [(i, *a) for i, a in enumerate(anti)])
out.executemany('INSERT INTO particle_flora_info VALUES (?, ?)', [('baked', datetime.date.today().isoformat()), ('citation', info['citation']), ('license', info['license']), ('file', pathlib.Path(sys.argv[2]).name)])
out.execute('COMMIT'); out.close()
n = [r for r in rows if 'm' in r[7]]
print(len(rows), "rows,", len(n), "with PDG numbers;", sum(1 for r in rows for c in r[6] if len(c) > 2 and c[2][0]), "channels in", len(log), "rows from the PDG;", len(anti), "names only")
if V:
    for r in n: print('MASS %-8d %-10s %-11s -> %-14s %-28s| %-11s -> %-12s %s' % (r[0], r[1], r[7]['om'], r[4], r[7]['m'], r[7]['ow'], r[5], r[7].get('w')))
