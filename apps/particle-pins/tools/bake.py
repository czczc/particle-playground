#!/usr/bin/env python3
"""Pack the particles of the PDG's SQLite file into ../data.js.

    python3 -I tools/bake.py /path/to/pdgall-2026.0.sqlite

One pin per particle entry that has a mass in the 2026 edition. The value taken is the one
the file flags as the entry's default (flag D), the Summary Table row first. Where charge
states have their own defaults, one is taken for both numbers: neutral first, then +, ++, -.
"""
import sqlite3, sys, json, re, os

ED = '2026'
c = sqlite3.connect(sys.argv[1]); c.row_factory = sqlite3.Row
HBAR = 6.582119569e-22  # MeV s
U = {'eV': 1e-6, 'keV': 1e-3, 'MeV': 1.0, 'GeV': 1e3, 'TeV': 1e6}
TU = {'s': 1.0, 'yr': 3.15576e7, 'years': 3.15576e7}
ids = {r['id']: r for r in c.execute('select * from pdgid')}

def root(r):
    while r['parent_id'] is not None: r = ids[r['parent_id']]
    return r

under = {}
for r in ids.values():
    if r['data_type'] in ('M', 'G', 'T'):
        under.setdefault(root(r)['pdgid'], []).append(r)

def rows(pid):
    return c.execute("select * from pdgdata where pdgid=? and edition=? order by in_summary_table desc, sort", (pid, ED)).fetchall()

NUM = re.compile(r'\d+(?:\.\d+)?')
def read(r, kind):
    """-> dict(v, hi, lo, q, x, id): value, errors, qualifier, text"""
    for d in rows(r['pdgid']):
        k = (U if kind in 'MG' else TU).get(d['unit_text'])
        if k is None: continue
        t = (d['display_value_text'] or d['value_text'] or '').strip()
        p = d['display_power_of_ten'] or 0
        o = dict(id=r['pdgid'], x=t, u=d['unit_text'], p=p, q='')
        lim = d['limit_type']
        if lim == 'R':
            n = [float(a) for a in NUM.findall(d['value_text'])]
            if not n or 'i' in re.sub('to|TO', '', d['value_text']).lower(): continue
            near = re.search(r'~\s*([\d.]+)', t)  # "1410 to 1470 (~1440)": the PDG's own estimate, else the middle
            ends = [a for a in n if not near or a != float(near[1])] if len(n) > 2 else n
            mid = float(near[1]) if near else d['value'] if d['value'] is not None else (n[0] + n[-1]) / 2
            o.update(v=mid * k, a=min(ends) * k, b=max(ends) * k, q='R')
        elif lim in ('U', 'L'):
            if d['value'] is None: continue
            o.update(v=d['value'] * k, q=lim)
        elif d['value'] is not None:
            o.update(v=d['value'] * k, hi=(d['error_positive'] or 0) * k, lo=(d['error_negative'] or 0) * k)
            if '~' in t: o['q'] = '~'
        elif re.match(r'\(([\d.]+)\+-([\d.]+)\) - i', d['value_text'] or ''):  # a pole: its real part
            n = NUM.findall(d['value_text'])
            o.update(v=float(n[0]) * k, hi=float(n[1]) * k, lo=float(n[1]) * k, q='P')
        else:
            n = NUM.findall(d['value_text'] or '')
            if len(n) != 1: continue
            o.update(v=float(n[0]) * k, q='~')
        return o
    return None

ORDER = ['0', '+', '1+', '2+', '-', '1-', '1', '']
def charge(f): return f.replace('D', '').replace('s', '').replace('+-', '1')
def pick(pid, kind, want=None):
    ks = sorted([k for k in under.get(pid, []) if k['data_type'] == kind], key=lambda k: k['sort'])
    dd = [k for k in ks if 'D' in (k['flags'] or '')] or ks
    if want is not None:
        same = [k for k in dd if charge(k['flags'] or '') == want]
        dd = same or dd
    dd.sort(key=lambda k: ORDER.index(charge(k['flags'] or '')) if charge(k['flags'] or '') in ORDER else 9)
    for k in dd + [k for k in ks if k not in dd]:
        v = read(k, kind)
        if v: return v, charge(k['flags'] or '')
    return None, None

LIGHT = {'pi': 'll', 'rho': 'll', 'a': 'll', 'b': 'll', 'omega': 'll', 'h': 'll', 'f': 'll', 'eta': 'll', 'phi': 'ss', "f'": 'ss', "eta'": 'ss', 'X': 'll'}
def quarks(pid, name, flags):
    """Quark content as letters, l for u or d, capitals for antiquarks. None when not a hadron."""
    b = re.sub(r'\(.*', '', name).strip()
    if pid[0] == 'B' or flags == 'B':
        for k, q in (('Xi_bc', 'bcl'), ('Xi_cc', 'ccl'), ('P_c_cbar_s', 'cCsll'), ('P_c_cbar', 'cClll'), ('Lambda_c', 'cll'), ('Sigma_c', 'cll'), ('Xi_c', 'csl'), ('Omega_c', 'css'),
                     ('Lambda_b', 'bll'), ('Sigma_b', 'bll'), ('Xi_b', 'bsl'), ('Omega_b', 'bss'), ('Lambda', 'sll'), ('Sigma', 'sll'), ('Xi', 'ssl'), ('Omega', 'sss')):
            if b.startswith(k): return q
        return 'lll'
    if b.startswith('T_'):
        return {'T_cbar_sbar_0^*': 'CSll', 'T_cbar_sbar_1^*': 'CSll', 'T_c_sbar_0^*': 'cSlL', 'T_c_c': 'ccLL', 'T_c_cbar_sbar_1': 'cCSl', 'T_b_sbar': 'bSlL',
                'T_b_bbar_1': 'bBlL'}.get(b) or ('cCcC' if b in ('T_c c cbar cbar', 'T_c_c_cbar_cbar') else 'cClL' if b.startswith('T_c_cbar') else None)
    if b.startswith('K'): return 'lS'
    if b.startswith('D_s'): return 'cS'
    if b.startswith('D'): return 'cL'
    if b.startswith('B_c'): return 'cB'
    if b.startswith('B_s'): return 'sB'
    if b.startswith('B'): return 'lB'
    if re.match(r'(eta_c|J/psi|psi|chi_c|h_c)', b): return 'cC'
    if re.match(r'(eta_b|Upsilon|chi_b|h_b)', b): return 'bB'
    if b == 'X' and name in ('X(3940)', 'X(4160)', 'X(4350)', 'X(4630)'): return 'cC'
    if b.startswith('phi') or name == "f_2^'(1525)": return 'sS'
    return 'lL'

SKIP = {'S011'}  # K0 itself: K_S and K_L stand for it, with its mass
out, left = [], []
for r in sorted([x for x in ids.values() if x['parent_id'] is None and x['data_type'] == 'PART'], key=lambda x: x['sort']):
    pid, fl = r['pdgid'], r['flags']
    ps = c.execute('select * from pdgparticle where pdgid=?', (pid,)).fetchall()
    name = r['description'].strip()
    if pid == 'B205': name = 'P_c_cbar_s(4459)0'  # the file repeats the name P_c_cbar(4312)+ here; its own decay modes say P_c_cbar_s(4459)0 -> J/psi Lambda
    m, q = pick('S011' if pid in ('S012', 'S013') else pid, 'M')
    if pid in SKIP: continue
    if not m or m['q'] in 'UL' and m['q'] or not ps or fl == 'Q' and name != 't':
        left.append([pid, name, 'no mass' if not m else 'mass is a limit' if m['q'] in ('U', 'L') else 'quark']); continue
    if pid in ('S012', 'S013'): q = None
    w, _ = pick(pid, 'T', q); how = 'T'
    if not w: w, _ = pick(pid, 'G', q); how = 'G'
    p = ps[0]
    o = dict(i=pid, n=name, f=fl, m=m, k=how if w else '', w=w, I=p['quantum_i'], G=p['quantum_g'], J=p['quantum_j'], P=p['quantum_p'], C=p['quantum_c'],
             c=[0.0] if pid == 'B205' else sorted({x['charge'] for x in ps if x['charge'] is not None}), q=quarks(pid, name, fl) if fl in 'MB' else None)
    if q and len([k for k in under.get(pid, []) if k['data_type'] == 'M' and 'D' in (k['flags'] or '')]) > 1: o['cs'] = q
    out.append(o)

# the plant of the same particle in ../particle-flora, if it decays there: the charge state of the pin first
flora = {}
fp = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'particle-flora', 'data.js')
if os.path.exists(fp):
    t = open(fp).read()
    for r in json.loads(t[t.index('{'):t.rindex('}') + 1])['rows']:
        if len(r) > 7 and any(c[0] > 0 for c in r[6]): flora.setdefault(r[7]['id'], []).append((r[3] / 3, r[0]))
for o in out:
    want = {'0': 0, '+': 1, '1+': 1, '2+': 2, '-': -1, '1-': -1}.get(o.get('cs'))
    ks = sorted(flora.get(o['i'], []), key=lambda a: (a[0] != want, a[1]))
    if ks: o['fl'] = ks[0][1]

def clean(o):
    if isinstance(o, float): return float('%.10g' % o)
    if isinstance(o, dict): return {k: clean(v) for k, v in o.items() if v not in (None, '', [])}
    if isinstance(o, list): return [clean(v) for v in o]
    return o
info = {r[0]: r[1] for r in c.execute('select name,value from pdginfo')}
here = os.path.dirname(os.path.abspath(__file__))
with open(os.path.join(here, '..', 'data.js'), 'w') as f:
    f.write('// built by tools/bake.py from ' + os.path.basename(sys.argv[1]) + '; do not edit by hand\nglobalThis.PINS = ')
    json.dump(dict(info={k: info[k] for k in ('citation', 'license', 'data_release_timestamp') if k in info}, file=os.path.basename(sys.argv[1]), hbar=HBAR, p=clean(out), left=left), f, separators=(',', ':'), ensure_ascii=False)
print(len(out), 'pins;', len(left), 'left out')
if '-v' in sys.argv:
    for o in out: print(o['i'], o['n'], o['q'], o['J'], o['P'], o['m']['x'], o['m']['q'], '|', o['k'], (o['w'] or {}).get('x'), (o['w'] or {}).get('u'), (o['w'] or {}).get('v'), (o['w'] or {}).get('q'), o.get('cs'))
    for l in left: print('LEFT', *l)
