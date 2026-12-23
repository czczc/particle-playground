#!/usr/bin/env python3
"""Pack the CapGam datasets and the NIST isotope table into ../data.js for the page.

    python tools/bake.py /path/to/nuclear.sqlite      (python -m playground.build apps capture-skyline)

Nothing is changed on the way: energies are kept as the evaluator wrote them ("4745.0 8"), intensities as CapGam's
JSON gives them. One entry per CapGam dataset (287), in order of Z, then A, then dataset name.

Per dataset:
  z, a, sym      target
  dsid, file     CapGam's dataset id and file name;  mod: CapGam's modification date;  pdf: ENSDF dataset (PDF)
  xs             thermal capture cross section in barns [value, as written] or null
  nr             ENSDF normalization factor NR, or null. CapGam gives intensities per 100 captures only when NR exists.
  sn             neutron separation energy of the product in keV = (M(target) + m_n - M(product)) c^2, from the NIST
                 relative atomic masses (AME2016), m_n = 1.00866491595 u, 1 u = 931494.10242 keV (CODATA 2018)
  ab             natural isotopic abundance of the target (NIST), or null
  e              line energies as written, joined by "|", sorted by energy
  i              per line: absoluteIntensity (per 100 captures) when nr is not null, else originalIntensity (relative);
                 null where the dataset gives no intensity
  p              per line "1" if CapGam flags it a primary gamma, else "0"
nat: for every element with natural isotopes, [[A, abundance, relative atomic mass], ...] (NIST), for the material mixer.
"""
import json, os, sys, datetime
HERE = os.path.dirname(os.path.abspath(__file__))
import sqlite3
from playground.build import export          # the playground's database, in the shapes this script was written for
CON = sqlite3.connect(f'file:{sys.argv[1]}?mode=ro', uri=True); CON.row_factory = sqlite3.Row
N = export.nist_table(CON)
MN = 1.00866491595; U = 931494.10242

def num(v):
    if v is None: return None
    s = float('%.6g' % v)
    return int(s) if s == int(s) and abs(s) < 1e15 else s

ds = []; names = {}
for d in export.capgam_records(CON):
    t = d['target']; z, a = t['z'], t['a']
    names[z] = (t['symbol'], t['element'].capitalize())
    assert d['product']['z'] == z and d['product']['a'] == a + 1, d['dsid']
    nr = (d.get('normalizationFactor') or {}).get('value')
    xs = d.get('crossSection')
    g = sorted(d['gammaRecords'], key=lambda x: x['energy']['value'])
    es = []; iv = []; ps = []
    for x in g:
        tok = x['energy']['evaluatorInput']; assert abs(float(tok.split()[0]) - x['energy']['value']) < 1e-9 and '|' not in tok
        es.append(tok)
        src = x.get('absoluteIntensity') if nr is not None else x.get('originalIntensity')
        iv.append(num(src['value']) if src and src.get('value') is not None else None)
        ps.append('1' if x.get('isPrimaryGamma') else '0')
    sn = (N[(z, a)]['mass'] + MN - N[(z, a + 1)]['mass']) * U
    ds.append(dict(z=z, a=a, sym=t['symbol'], dsid=d['dsid'], file=d['fileName'], mod=d['modificationDate'], pdf=d['ensdfLink'],
                   xs=[num(xs['value']), xs['evaluatorInput']] if xs and xs.get('value') is not None else None,
                   nr=num(nr), sn=round(sn, 2), ab=N[(z, a)]['ab'], e='|'.join(es), i=iv, p=''.join(ps)))
ds.sort(key=lambda r: (r['z'], r['a'], r['dsid']))

nat = {}
for (z, a), v in sorted(N.items()):
    if v['ab']: nat.setdefault(z, []).append([a, v['ab'], v['mass']])
sym = {z: N[(z, nat[z][0][0])]['sym'] for z in nat}
sym[1] = 'H'   # NIST lists hydrogen's isotopes as H, D, T
out = dict(baked=datetime.date.today().isoformat(), ds=ds, el={z: list(v) for z, v in sorted(names.items())},
           nat={z: v for z, v in nat.items()}, sym=sym)
js = 'window.CAPGAM = ' + json.dumps(out, separators=(',', ':'), ensure_ascii=False) + ';\n'
open(os.path.join(HERE, '..', 'data.js'), 'w', encoding='utf-8').write(js)
print('datasets', len(ds), 'targets', len({(r['z'], r['a']) for r in ds}), 'elements', len(names),
      'lines', sum(len(r['i']) for r in ds), 'with NR', sum(1 for r in ds if r['nr'] is not None), 'bytes', len(js.encode()))
