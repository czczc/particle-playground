#!/usr/bin/env python3
"""Stage 1 of the build: read NNDC's ENDF/B-VIII.1 fission-yield and decay
sublibraries and write raw.json (everything the page needs, before the
continuous spectra are turned into branches by fit.mjs).

Both are read from the playground's database, which hands them over in the shapes this script was
written for (playground/build/export.py).

  python tools/bake.py /path/to/nuclear.sqlite <out raw.json>      (python -m playground.build apps reactor-antineutrinos)
"""
import sys, re, json, sqlite3
from playground.build import export

CON = sqlite3.connect(f'file:{sys.argv[1]}?mode=ro', uri=True); CON.row_factory = sqlite3.Row
OUT = sys.argv[2]

# fuel, file, incident neutron energy (eV) used: thermal where the nuclide
# fissions with thermal neutrons, 0.5 MeV ("fast") for 238U
FUELS = [('U235', '092_U_235', 0.0253), ('U238', '092_U_238', 5.0e5),
         ('Pu239', '094_Pu_239', 0.0253), ('Pu241', '094_Pu_241', 0.0253)]

def mean_nu(text):
    """'Mean Neutrino Energy' (keV) from the file's own description, for checking."""
    for l in text.splitlines():
        m = re.match(r'\s*Mean Neutrino Energy:\s+([-+0-9.Ee]+)', l)
        if m: return float(m.group(1))
    return None

def source(head):
    """What the file's own description says its beta data rest on, where it says so:
    first letter G (Greenwood et al. 1997), A (Algora et al. 2010) or R (Rasco et al. 2016), all
    total absorption measurements, then i (beta intensities taken from it) or m (mean energies
    only: the branch list is still the one from gamma-ray spectroscopy); or T (beta intensities
    adjusted to Tengblad's measured electron spectra)."""
    if re.search(r'Rasco|2016RA25', head, re.I): return 'Ri'
    if re.search(r'Tengblad', head, re.I): return 'T'
    who = 'A' if re.search(r'Algora', head, re.I) else 'G' if re.search(r'Greenwood', head, re.I) else None
    if not who: return None
    if re.search(r"IB('s)?[^\n]*from (TAGS|Greenwood)", head, re.I): return who + 'i'
    if re.search(r'from TAGS', head, re.I) and not re.search(r'from Ge (data|measurements)', head, re.I): return who + 'm'
    return None

dec = export.endf_decays(CON)
for d in dec.values():
    d['mnu'] = mean_nu(d['description'])
    d['src'] = source(d['description'])

Y = []
keys = set()
for name, f, e in FUELS:
    yi, yc = export.endf_yields(CON, 'nfy-%s.endf' % f, e)
    Y.append((yi, yc)); keys |= set(yi) | set(yc)

def code(rtyp):
    return ('%.6g' % rtyp).replace('.', '').rstrip('0') or '0'

def daughter(za, c):
    z, a = divmod(za, 1000)
    for ch in c:
        if ch == '1': z += 1
        elif ch == '2': z -= 1
        elif ch == '4': z -= 2; a -= 4
        elif ch == '5': a -= 1
        elif ch == '7': z -= 1; a -= 1
        elif ch == '3': pass
        else: return None
    return z * 1000 + a

# close the set under decay
todo = list(keys)
while todo:
    k = todo.pop()
    d = dec.get(k)
    if not d:                                           # not in the decay library: assumed to beta-decay on
        kk = (k[0] + 1000, 0)
        if kk not in keys: keys.add(kk); todo.append(kk)
        continue
    for m in d['modes']:
        c = code(m['rtyp'])
        if c == '11' or c == '6': continue          # double beta, spontaneous fission: not followed
        dz = daughter(k[0], c)
        if dz is None: continue
        kk = (dz, int(m['rfs']))
        if kk not in dec and (dz, 0) in dec: kk = (dz, 0)
        if kk not in keys: keys.add(kk); todo.append(kk)

nuc = []
for k in sorted(keys):
    z, a = divmod(k[0], 1000)
    d = dec.get(k)
    r = dict(z=z, a=a, m=k[1],
             yi=[y[0].get(k, (0, 0))[0] for y in Y], yc=[y[1].get(k, (0, 0))[0] for y in Y],
             dyc=[y[1].get(k, (0, 0))[1] for y in Y])
    if d is None:
        r['lib'] = 0                                   # not in the decay sublibrary
    else:
        r['lib'] = 1
        r['stable'] = 1 if d['stable'] else 0
        r['t12'] = d['t12']
        r['modes'] = []
        for m in d['modes']:
            c = code(m['rtyp'])
            dz = daughter(k[0], c) if c not in ('11', '6') else None
            fs = int(m['rfs'])
            if dz is not None and (dz, fs) not in dec and (dz, 0) in dec: fs = 0
            r['modes'].append(dict(c=c, br=m['br'], q=m['q'] / 1e3, d=dz, fs=fs))
        sp = d['spectra'].get(1.0)
        if sp:
            if sp['lines']:
                r['beta'] = [[l['e'] / 1e3, l['ri'] * sp['fd'], int(l['type'])] for l in sp['lines'] if l['ri'] > 0 and l['e'] > 0]
            if sp['cont']:
                r['cont'] = dict(fc=sp['fc'], pts=[[e / 1e3, v * 1e3] for e, v in sp['cont']['pts']])   # keV, per keV
        r['mnu'] = d['mnu']
        r['ebeta'] = d['eavg'][0] / 1e3 if d['eavg'] else None
        if d['src']:
            r['src'] = d['src']
            if sp: r['erav'] = sp['erav'] / 1e3          # mean beta energy of the branch list itself
    nuc.append(r)

json.dump(dict(fuels=[dict(name=n, file='nfy-%s.endf' % f, e=e) for n, f, e in FUELS], nuc=nuc), open(OUT, 'w'))
print('nuclides', len(nuc), 'in decay library', sum(n['lib'] for n in nuc),
      'with measured branches', sum(1 for n in nuc if 'beta' in n), 'with a model spectrum', sum(1 for n in nuc if 'cont' in n),
      'branches', sum(len(n.get('beta', [])) for n in nuc))
