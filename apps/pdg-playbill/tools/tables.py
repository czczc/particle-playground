#!/usr/bin/env python3
"""Store what tools/bake.mjs worked out as tables in the playground's apps.sqlite, where the page asks for it
(/api/pdg-playbill/bill).

    python3 -I tools/tables.py /path/to/apps.sqlite      (python -m playground.build apps pdg-playbill)
"""
import json, sqlite3, sys
from playground.data import DATA

B = json.loads((DATA / 'work' / 'pdg-playbill.json').read_text())
SINGLE = ('info', 'total', 'blank', 'coded', 'codes', 'offMeas', 'shown', 'keyed', 'keyedMeas', 'book')
assert set(B) == {'off', 'fields', 'oldest', 'acts', 'roots', 'q', *SINGLE}, sorted(B)
text = lambda v: json.dumps(v, ensure_ascii=False, separators=(',', ':'))
db = sqlite3.connect(sys.argv[1], isolation_level=None)
db.execute('BEGIN')                    # the tables are replaced in one step: a running server sees the old ones or the new ones
for t in ('act', 'off', 'field', 'oldest', 'root', 'quantity', 'info'): db.execute(f'DROP TABLE IF EXISTS pdg_playbill_{t}')
db.execute("""
CREATE TABLE pdg_playbill_act (        -- one technique code of the PDG's Listings that stays on the bills
    idx INTEGER PRIMARY KEY,           -- by the number of measurements, the most first
    code TEXT NOT NULL UNIQUE,         -- BABR
    name TEXT NOT NULL,                -- the PDG's key to the code; empty where the key does not have it
    kind INTEGER NOT NULL,             -- 0 a named detector or collaboration, 1 a kind of apparatus, 2 a code the key does not have
    measurements INTEGER NOT NULL,     -- in the latest Listings
    used INTEGER NOT NULL,             -- of these, used in an average or a fit
    papers INTEGER NOT NULL,
    held REAL NOT NULL,                -- Summary Table values it holds: each value shared among the measurements behind it by weight
    solo INTEGER NOT NULL,             -- values that rest on one measurement, which is this code's
    by_year TEXT NOT NULL,             -- JSON: [[year of publication, measurements, used, values held], ...]
    roots TEXT NOT NULL,               -- JSON: the six particles or sections it measured most, [[idx in pdg_playbill_root, measurements], ...]
    top TEXT NOT NULL,                 -- JSON: its twelve largest holdings, [[idx in pdg_playbill_quantity, share of the value, year, reference], ...]
    by_field TEXT NOT NULL             -- JSON: [[idx in pdg_playbill_field, year, measurements, used, values held], ...]
)""")
db.execute("CREATE TABLE pdg_playbill_off (idx INTEGER PRIMARY KEY, code TEXT NOT NULL, name TEXT NOT NULL, measurements INTEGER NOT NULL, held REAL NOT NULL)    -- codes left off every bill: analyses, reviews, fits, theory")
db.execute("CREATE TABLE pdg_playbill_field (idx INTEGER PRIMARY KEY, key TEXT NOT NULL, label TEXT NOT NULL, sections TEXT NOT NULL)    -- the page's grouping of the Review's sections")
db.execute("""
CREATE TABLE pdg_playbill_oldest (     -- the oldest measurements that still hold more than half of a Summary Table value
    idx INTEGER PRIMARY KEY, year INTEGER NOT NULL,
    quantity INTEGER NOT NULL,         -- idx in pdg_playbill_quantity
    code TEXT NOT NULL, reference TEXT NOT NULL, held REAL NOT NULL
)""")
db.execute("CREATE TABLE pdg_playbill_root (idx INTEGER PRIMARY KEY, html TEXT NOT NULL)    -- the particles and sections named, as the page writes them")
db.execute("CREATE TABLE pdg_playbill_quantity (idx INTEGER PRIMARY KEY, pdgid TEXT NOT NULL, html TEXT NOT NULL, root INTEGER NOT NULL)    -- the quantities named; root: idx in pdg_playbill_root")
db.execute("CREATE TABLE pdg_playbill_info (name TEXT PRIMARY KEY, value TEXT NOT NULL) WITHOUT ROWID    -- each value as JSON: the counts, the PDG's citation (info), and the book's holdings (book)")
db.executemany('INSERT INTO pdg_playbill_act VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)', [(i, *a[:8], *(text(x) for x in a[8:])) for i, a in enumerate(B['acts'])])
db.executemany('INSERT INTO pdg_playbill_off VALUES (?, ?, ?, ?, ?)', [(i, *o) for i, o in enumerate(B['off'])])
db.executemany('INSERT INTO pdg_playbill_field VALUES (?, ?, ?, ?)', [(i, *f) for i, f in enumerate(B['fields'])])
db.executemany('INSERT INTO pdg_playbill_oldest VALUES (?, ?, ?, ?, ?, ?)', [(i, *o) for i, o in enumerate(B['oldest'])])
db.executemany('INSERT INTO pdg_playbill_root VALUES (?, ?)', list(enumerate(B['roots'])))
db.executemany('INSERT INTO pdg_playbill_quantity VALUES (?, ?, ?, ?)', [(i, *q) for i, q in enumerate(B['q'])])
db.executemany('INSERT INTO pdg_playbill_info VALUES (?, ?)', [(k, text(B[k])) for k in SINGLE])
db.execute('COMMIT')
print('stored:', len(B['acts']), 'codes on the bills,', len(B['off']), 'left off,', len(B['q']), 'quantities,', len(B['roots']), 'particles and sections')
