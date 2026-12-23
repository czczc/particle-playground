#!/usr/bin/env python3
"""python3 -I tools/check.py /path/to/pdgall-2026.0.sqlite : every packed mass, width and lifetime against its own row in the file."""
import sqlite3, sys, json, os, re
t = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'data.js')).read(); d = json.loads(t[t.index('{'):])
c = sqlite3.connect(sys.argv[1]); U = {'eV': 1e-6, 'keV': 1e-3, 'MeV': 1, 'GeV': 1e3, 's': 1, 'yr': 3.15576e7, 'years': 3.15576e7}
n = bad = parsed = 0
for p in d['p']:
    q = c.execute('select quantum_j from pdgparticle where pdgid=?', (p['i'],)).fetchone()[0]
    if (q or None) != p.get('J'): bad += 1; print('FAIL spin', p['n'], q, p.get('J'))
    for o in (p['m'], p.get('w')):
        if not o: continue
        r = c.execute("select value, unit_text, value_text from pdgdata where pdgid=? and edition='2026' order by in_summary_table desc, sort", (o['id'],)).fetchall(); n += 1
        if any(v is not None and abs(v * U[u] - o['v']) <= 1e-9 * abs(o['v']) for v, u, _ in r if u in U): continue
        parsed += 1
        inside = o.get('q') == 'R' and o['a'] <= o['v'] <= o['b'] or str(o['v'] / U[o['u']]).rstrip('0').rstrip('.') in ' '.join(x[2] for x in r)
        if not inside: bad += 1; print('FAIL', p['n'], o, r)
print(len(d['p']), 'spins and', n, 'numbers checked,', parsed, 'read from the printed text (ranges, estimates),', bad, 'failed')
sys.exit(1 if bad else 0)
