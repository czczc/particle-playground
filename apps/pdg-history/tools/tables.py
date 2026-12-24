#!/usr/bin/env python3
"""Store what tools/stats.mjs worked out as tables in the playground's apps.sqlite, where the page asks for it
(/api/pdg-history/stats).

    python3 -I tools/tables.py /path/to/apps.sqlite      (python -m playground.build apps pdg-history)
"""
import json, sqlite3, sys
from playground.data import DATA

S = json.loads((DATA / 'work' / 'pdg-history-stats.json').read_text())
COUNTS = ('counted', 'moves3', 'moves5', 'series', 'scaled', 'units', 'broken', 'withS', 'ideograms')
assert set(S) == {'cal', 'jumps', 'tense', 'hunts', *COUNTS}, sorted(S)
db = sqlite3.connect(sys.argv[1], isolation_level=None)
db.execute('BEGIN')                    # the tables are replaced in one step: a running server sees the old ones or the new ones
for t in ('count', 'calibration', 'jump', 'tense', 'hunt'): db.execute(f'DROP TABLE IF EXISTS pdg_history_{t}')
db.execute("""
CREATE TABLE pdg_history_count (       -- single numbers
    name TEXT PRIMARY KEY,             -- counted: Summary Table series with a value and an error.  moves3, moves5: moves between
    value INTEGER NOT NULL             -- two editions of 3 (5) of the earlier error bars or more.  series: all series; of these
) WITHOUT ROWID""")                    # scaled: rescaled by a power of ten, units: unit converted, broken: with a change of meaning.
                                       # withS: Summary Table values of the latest edition printed with a scale factor above 1.
                                       # ideograms: Summary Table series the page can draw an ideogram for.
db.execute("""
CREATE TABLE pdg_history_calibration ( -- the report card: where the latest value lies, in the error bars of an earlier edition
    year INTEGER PRIMARY KEY,          -- the earlier edition; those with 50 values or more to compare
    n INTEGER NOT NULL,                -- Summary Table values of that edition that still exist, with an error
    same INTEGER NOT NULL,             -- of these, unchanged since
    w1 INTEGER NOT NULL, w2 INTEGER NOT NULL, w3 INTEGER NOT NULL,    -- the latest value within 1, 2, 3 of the old error bars
    over5 INTEGER NOT NULL,            -- beyond 5
    broken INTEGER NOT NULL,           -- set aside, not in n: the entry changed its meaning in between
    out INTEGER NOT NULL,              -- beyond the histogram's ends
    hist TEXT NOT NULL                 -- JSON list of 50 counts: bins of 0.2 error bars from -5 to +5
)""")
db.execute("""
CREATE TABLE pdg_history_jump (        -- the largest moves between two editions, the largest first (the first 120)
    idx INTEGER PRIMARY KEY, pdgid TEXT NOT NULL,
    from_year INTEGER NOT NULL, to_year INTEGER NOT NULL,      -- the two editions
    pull REAL NOT NULL                 -- the move in units of the earlier edition's error bar
)""")
db.execute("""
CREATE TABLE pdg_history_tense (       -- Summary Table values of the latest edition printed with a scale factor of 2 or more
    idx INTEGER PRIMARY KEY, pdgid TEXT NOT NULL,              -- the largest factor first
    scale_factor REAL NOT NULL,
    series INTEGER NOT NULL,           -- which of the identifier's series
    ideogram INTEGER NOT NULL          -- 1 if the page can draw its ideogram
)""")
db.execute("""
CREATE TABLE pdg_history_hunt (        -- searches: entries with ten or more published limits, in the Review's order
    idx INTEGER PRIMARY KEY, pdgid TEXT NOT NULL,
    limits INTEGER NOT NULL,
    first_year INTEGER NOT NULL, last_year INTEGER NOT NULL    -- of publication
)""")
db.executemany('INSERT INTO pdg_history_count VALUES (?, ?)', [(k, S[k]) for k in COUNTS])
db.executemany('INSERT INTO pdg_history_calibration VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
               [(c['year'], c['n'], c['same'], c['w1'], c['w2'], c['w3'], c['over5'], c['broken'], c['out'], json.dumps(c['hist'], separators=(',', ':'))) for c in S['cal']])
for table in ('jump', 'tense', 'hunt'):
    rows = S[table + 's' if table != 'tense' else table]
    db.executemany(f'INSERT INTO pdg_history_{table} VALUES (?, ?, ?, ?, ?)', [(i, *r) for i, r in enumerate(rows)])
db.execute('COMMIT')
print('stored:', len(S['cal']), 'editions of the report card,', len(S['jumps']), 'moves,', len(S['tense']), 'scale factors,', len(S['hunts']), 'searches')
