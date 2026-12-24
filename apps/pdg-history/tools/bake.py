#!/usr/bin/env python3
"""Pack the PDG's SQLite file for the page and for the tools that work on all of it.

    python3 -I tools/bake.py /path/to/pdgall-2026.0.sqlite /path/to/apps.sqlite      (python -m playground.build apps pdg-history)

Writes the list of identifiers, every one with a value or a measurement and its ancestors, as the playground's
tables pdg_history_node and pdg_history_info: the page asks the site for it as it starts (/api/pdg-history/index).
What stands under one particle or section (the values of every edition, the measurements, the references, the
Listings' header notes) the page asks the site for, one at a time: /api/pdg-history/entry/<root>, read from the
PDG's file by playground/history.py. The tools here (stats.mjs, check.mjs) and the playbill's build need the list
and all the entries at once, so this script writes them, the entries made by that same function, to the
playground's work folder: data/work/pdg-history-index.json and pdg-history-entries.json. Those are not served.
Nothing is computed here: numbers are copied as stored, rounded only far below
their own error.  Series, units, breaks and statistics are core.js's business.
"""
import sqlite3, sys, json, os
from playground import history
from playground.data import DATA

src = sys.argv[1]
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
s = dump(index)
with open(work / 'pdg-history-index.json', 'w') as f: f.write(s)

out = sqlite3.connect(sys.argv[2], isolation_level=None)
out.execute('BEGIN')                   # the tables are replaced in one step: a running server sees the old ones or the new ones
for t in ('node', 'info'): out.execute(f'DROP TABLE IF EXISTS pdg_history_{t}')
out.execute("""
CREATE TABLE pdg_history_node (        -- the PDG's tree of identifiers, those with a value or a measurement and their ancestors
    idx INTEGER PRIMARY KEY,           -- the Review's order
    pdgid TEXT NOT NULL UNIQUE,
    parent INTEGER NOT NULL,           -- the idx of the identifier it stands under; -1 at the root of a particle or section
    description TEXT NOT NULL, data_type TEXT NOT NULL, flags TEXT NOT NULL,       -- as the file has them
    editions INTEGER NOT NULL,         -- editions of the Review that hold a value for it
    first_edition INTEGER NOT NULL,    -- the earliest of them; 0 if none
    measurements INTEGER NOT NULL      -- measurements in the latest Listings
)""")
out.execute("CREATE TABLE pdg_history_info (name TEXT PRIMARY KEY, value TEXT) WITHOUT ROWID    -- the PDG's edition, citation, licence, release and schema; the file's name; editions: JSON list of all of them")
out.executemany('INSERT INTO pdg_history_node VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)', [(n, *node) for n, node in enumerate(index_nodes)])
out.executemany('INSERT INTO pdg_history_info VALUES (?, ?)', [*index['info'].items(), ('file', index['file']), ('editions', dump(index['editions']))])
out.execute('COMMIT'); out.close()

# ---- every particle and section, for the tools
chunks = {r[1]: history.entry(db, r[1], editions) for r in kept if r[2] is None}
size = {root: len(dump(ch).encode()) for root, ch in chunks.items()}
with open(work / 'pdg-history-entries.json', 'w') as f: f.write(dump(chunks))
print('editions', len(editions), editions[0], editions[-1])
print('nodes kept', len(kept), 'of', len(ids), '; with values', len(eds), '; with measurements', len(meas))
print('runs', sum(len(n.get('d', ())) for ch in chunks.values() for n in ch['q'].values()),
      'measurements', sum(len(n.get('m', ())) for ch in chunks.values() for n in ch['q'].values()), 'references used', sum(len(c['refs']) for c in chunks.values()))
print('the list %d bytes; %d particles and sections, %d bytes; largest %s' % (len(s.encode()), len(chunks), sum(size.values()), sorted(((n, r) for r, n in size.items()), reverse=True)[:5]))
