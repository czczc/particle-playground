#!/usr/bin/env python3
"""Recounts the playbill's numbers straight from the PDG's SQLite file, without the page's engine.

    python3 -I tools/check.py /path/to/pdgall-2026.0.sqlite
"""
import sqlite3, sys, json, os, collections
here = os.path.dirname(os.path.abspath(__file__))
raw = open(os.path.join(here, '..', 'data.js')).read()
B = json.loads(raw[raw.index('{'):raw.rindex('}') + 1])
db = sqlite3.connect('file:%s?mode=ro' % sys.argv[1], uri=True)
bad = 0
def ok(name, cond, got=''):
    global bad
    if not cond: bad += 1
    print(('ok   ' if cond else 'FAIL ') + name + (('  [%s]' % (got,)) if got != '' else ''))

total = db.execute('select count(*) from pdgmeasurement').fetchone()[0]
coded = db.execute("select count(*) from pdgmeasurement where technique<>''").fetchone()[0]
codes = db.execute("select count(distinct technique) from pdgmeasurement where technique<>''").fetchone()[0]
ok('measurements, coded, codes', (B['total'], B['coded'], B['codes']) == (total, coded, codes), (total, coded, codes))

# per code and year: measurements, those used in an average or fit (by their first-choice value column), papers
used = {}
for mid, col, ua, uf, v in db.execute('select pdgmeasurement_id, column_name, used_in_average, used_in_fit, value from pdgmeasurement_values order by pdgmeasurement_id, sort'):
    used.setdefault(mid, []).append((col, bool(ua) or bool(uf), v))
def main_used(mid):
    vs = used.get(mid, [])
    m = next((x for x in vs if x[0] == 'VALUE'), None) or next((x for x in vs if x[2] is not None), None) or (vs[0] if vs else None)
    return bool(m and m[1])
cnt = collections.Counter(); cu = collections.Counter(); papers = collections.defaultdict(set)
for mid, tecn, year, doc in db.execute("select m.id, m.technique, r.publication_year, r.document_id from pdgmeasurement m join pdgreference r on r.id=m.pdgreference_id where m.technique<>''"):
    cnt[(tecn, year)] += 1; papers[tecn].add(doc.strip())
    if main_used(mid): cu[(tecn, year)] += 1
mine = {(a[0], r[0]): (r[1], r[2]) for a in B['acts'] for r in a[8]}
off = {o[0]: o[2] for o in B['off']}
on = {k: v for k, v in cnt.items() if k[0] not in off}
ok('every code on the bills, every year: measurements and those used', set(mine) == set(on) and all(mine[k] == (cnt[k], cu[k]) for k in on), '%d code-years' % len(on))
per = collections.Counter()
for (t, y), n in cnt.items(): per[t] += n
ok('codes left off: their rows, and the sum', all(per[c] == n for c, n in off.items()) and B['offMeas'] == sum(off.values()) and B['shown'] == coded - sum(off.values()) and len(B['acts']) + len(off) == codes, (len(off), sum(off.values()), B['shown']))
ok('papers per code', all(a[5] == len(papers[a[0]]) for a in B['acts']))
ok('totals per code', all(a[3] == sum(r[1] for r in a[8]) and a[4] == sum(r[2] for r in a[8]) for a in B['acts']))

# the key
key = {}
for line in open(os.path.join(here, 'technique.txt')):
    p = line.rstrip('\n')
    if len(p) > 8 and p[0] == ' ' and p[1] not in ' -' and not p.startswith(' CODE'):
        key[p.split()[0]] = 1
ok('codes named by the key', B['keyed'] == sum(1 for a in B['acts'] if a[0] in key) and all((a[1] != '') == (a[0] in key) for a in B['acts']), B['keyed'])
ok('measurements under a named code', B['keyedMeas'] == sum(a[3] for a in B['acts'] if a[0] in key), B['keyedMeas'])

# the holdings add up: every traced value is held exactly once
K = B['book']
held = sum(a[6] for a in B['acts']) + K['uncoded'] + K['off']
ok('holdings add up to the traced values', abs(held - K['traced']) < 0.6 and K['traced'] == K['single'] + K['several'] and K['values'] == K['traced'] + K['untraced'], '%.1f of %d' % (held, K['traced']))
ok('alone-held values', sum(a[7] for a in B['acts']) <= K['single'], sum(a[7] for a in B['acts']))
ok('weight by year adds up, median inside', abs(sum(y[1] for y in K['byYear']) - K['onBill']) < 0.6 and K['byYear'][0][0] <= K['median'] <= K['byYear'][-1][0], K['median'])
# one holding by hand: the neutron lifetime, eight measurements, weight 1/error²
rows = db.execute("""select r.document_id, m.technique, v.value, v.error_positive, v.error_negative from pdgmeasurement m
    join pdgmeasurement_values v on v.pdgmeasurement_id=m.id join pdgreference r on r.id=m.pdgreference_id
    where m.pdgid='S017T' and v.used_in_average=1""").fetchall()
w = [1 / ((r[3] + r[4]) / 2) ** 2 for r in rows]
share = max(w) / sum(w)
ok('neutron lifetime: 8 used, the heaviest holds %.0f%%, all counters' % (100 * share), len(rows) == 8 and set(r[1] for r in rows) == {'CNTR'} and 0.5 < share < 0.9, rows[w.index(max(w))][0].strip())
# a field recounted from the tree of identifiers: neutrino physics is five sections of the Review
parent = dict(db.execute('select pdgid, parent_pdgid from pdgid'))
def root(p):
    while parent.get(p): p = parent[p]
    return p
NU = {'S066', 'S007', 'S076', 'S067', 'S077'}
nu = collections.Counter()
for pid, tecn in db.execute("select pdgid, technique from pdgmeasurement where technique<>''"):
    if tecn not in off and root(pid) in NU: nu[tecn] += 1
mine_nu = {a[0]: sum(r[2] for r in a[11] if r[0] == 0) for a in B['acts']}
ok('neutrino physics, per code', B['fields'][0][0] == 'neutrinos' and all(mine_nu[c] == n for c, n in nu.items()) and sum(mine_nu.values()) == sum(nu.values()), '%d rows under %d codes' % (sum(nu.values()), len(nu)))
print('%d checks FAILED' % bad if bad else 'all checks passed')
sys.exit(1 if bad else 0)
