#!/usr/bin/env python3
"""Pack the PDG's SQLite file for the page and for the tools that work on all of it.

    python3 -I tools/bake.py /path/to/pdgall-2026.0.sqlite      (python -m playground.build apps pdg-history)

Writes data/index.js for the page: every identifier with a value or a measurement, and its ancestors.
What stands under one particle or section (the values of every edition, the measurements, the references, the
Listings' header notes) the page asks the site for, one at a time: /api/pdg-history/entry/<root>, read from the
PDG's file by playground/history.py. The tools here (stats.mjs, check.mjs) and the playbill's build need all of
them at once, so this script writes them, made by that same function, to the playground's work folder:
data/work/pdg-history-entries.json. That file is not served.
Nothing is computed here: numbers are copied as stored, rounded only far below
their own error.  Series, units, breaks and statistics are core.js's business.
"""
import sqlite3, sys, json, os
from playground import history
from playground.data import DATA

src = sys.argv[1]
here = os.path.dirname(os.path.abspath(__file__))
out = os.path.join(here, '..', 'data')
os.makedirs(out, exist_ok=True)
work = DATA / 'work'; work.mkdir(exist_ok=True)
db = sqlite3.connect('file:%s?mode=ro' % src, uri=True)

info = dict(db.execute('select name, value from pdginfo'))
ids = db.execute('select id, pdgid, parent_id, description, data_type, flags, mode_number, sort from pdgid order by sort').fetchall()
by_id = {r[0]: r for r in ids}
editions = history.editions(db)

# ---- which nodes are kept: those with something to show, and their ancestors
eds = {r[0]: (r[1], int(r[2])) for r in db.execute('select pdgid, count(distinct edition), min(edition) from pdgdata group by pdgid')}
meas = dict(db.execute('select pdgid, count(*) from pdgmeasurement group by pdgid'))
keep = set()
for r in ids:
    if r[1] in eds or r[1] in meas:
        i = r[0]
        while i is not None and i not in keep:
            keep.add(i); i = by_id[i][2]
kept = [r for r in ids if r[0] in keep]
pos = {r[0]: n for n, r in enumerate(kept)}
index_nodes = [[pid, pos[parent] if parent is not None else -1, desc, dtype or '', flags or '', *eds.get(pid, (0, 0)), meas.get(pid, 0)]
               for i, pid, parent, desc, dtype, flags, mode, _ in kept]

def dump(o): return json.dumps(o, separators=(',', ':'), ensure_ascii=False)

index = {'info': {k: info.get(k) for k in ('edition', 'citation', 'license', 'data_release_timestamp', 'schema_version')},
         'file': os.path.basename(src), 'editions': [int(e) for e in editions], 'nodes': index_nodes}
s = 'globalThis.PDG_INDEX=%s;\n' % dump(index)
with open(os.path.join(out, 'index.js'), 'w') as f: f.write(s)

# ---- every particle and section, for the tools
chunks = {r[1]: history.entry(db, r[1], editions) for r in kept if r[2] is None}
size = {root: len(dump(ch).encode()) for root, ch in chunks.items()}
with open(work / 'pdg-history-entries.json', 'w') as f: f.write(dump(chunks))
print('editions', len(editions), editions[0], editions[-1])
print('nodes kept', len(kept), 'of', len(ids), '; with values', len(eds), '; with measurements', len(meas))
print('runs', sum(len(n.get('d', ())) for ch in chunks.values() for n in ch['q'].values()),
      'measurements', sum(len(n.get('m', ())) for ch in chunks.values() for n in ch['q'].values()), 'references used', sum(len(c['refs']) for c in chunks.values()))
print('index.js %d bytes; %d particles and sections, %d bytes; largest %s' % (len(s.encode()), len(chunks), sum(size.values()), sorted(((n, r) for r, n in size.items()), reverse=True)[:5]))
