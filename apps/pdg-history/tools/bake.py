#!/usr/bin/env python3
"""Pack the PDG's SQLite file into scripts the page can load from disk.

    python3 -I tools/bake.py /path/to/pdgall-2026.0.sqlite

Writes data/index.js (every identifier with a value or a measurement, and its
ancestors) and data/p/<root>.js (one file per particle or section: the values of
every edition, the measurements, the references, the Listings' header notes).
Nothing is computed here: numbers are copied as stored, rounded only far below
their own error.  Series, units, breaks and statistics are core.js's business.
"""
import sqlite3, sys, json, os, math, collections

src = sys.argv[1]
here = os.path.dirname(os.path.abspath(__file__))
out = os.path.join(here, '..', 'data')
os.makedirs(os.path.join(out, 'p'), exist_ok=True)
db = sqlite3.connect('file:%s?mode=ro' % src, uri=True)

info = dict(db.execute('select name, value from pdginfo'))
ids = db.execute('select id, pdgid, parent_id, description, data_type, flags, mode_number, sort from pdgid order by sort').fetchall()
by_id = {r[0]: r for r in ids}

def root_of(i):
    while by_id[i][2] is not None: i = by_id[i][2]
    return i

def num(v, err=None):
    """A float as short text: about four digits finer than its error."""
    if v is None: return None
    if v == 0: return 0
    sig = 12
    if err:
        sig = int(math.ceil(math.log10(abs(v) / err))) + 5 if abs(v) > 0 else 6
        sig = max(5, min(15, sig))
    f = float('%.*g' % (sig, v))
    return int(f) if f == int(f) and abs(f) < 1e15 else f

editions = [r[0] for r in db.execute('select distinct edition from pdgdata order by edition')]
ed_ix = {e: i for i, e in enumerate(editions)}

# ---- values of every edition, grouped into runs of identical rows
runs = collections.defaultdict(lambda: collections.OrderedDict())
for r in db.execute('''select pdgid, edition, value_type, in_summary_table, limit_type, value, error_positive,
        error_negative, scale_factor, unit_text, display_value_text, display_power_of_ten, display_in_percent,
        confidence_level, comment, sort from pdgdata order by pdgid, edition, sort, id'''):
    pid, ed = r[0], r[1]
    err = min(x for x in (r[6], r[7]) if x) if (r[6] or r[7]) else None
    key = (r[2], int(r[3]), r[4] or '', num(r[5], err), num(r[6]) if r[6] is not None else None,
           num(r[7]) if r[7] is not None else None, round(r[8], 2) if r[8] else 0, r[9] or '', r[10],
           r[11], int(r[12]), r[13] or 0, r[14] or '')
    d = runs[pid]
    d.setdefault(key, [])
    # the order of rows inside one edition is kept: (edition index, place in that edition)
    place = sum(1 for k, v in d.items() if v and v[-1][0] == ed_ix[ed] and k != key)
    if not d[key] or d[key][-1][0] != ed_ix[ed]:
        d[key].append((ed_ix[ed], place))

def spans(eds):
    """[(edition index, place)] -> [[first, last, place], ...] over consecutive editions."""
    res = []
    for e, p in eds:
        if res and res[-1][1] == e - 1 and res[-1][2] == p: res[-1][1] = e
        else: res.append([e, e, p])
    return res

# ---- measurements
refs = {r[0]: r[1:] for r in db.execute('select id, document_id, publication_year, publication_name, doi, inspire_id, title from pdgreference')}
vals = collections.defaultdict(list)
for r in db.execute('''select pdgmeasurement_id, column_name, display_value_text, display_power_of_ten, display_in_percent,
        unit_text, limit_type, used_in_average, used_in_fit, value, error_positive, error_negative, value_text
        from pdgmeasurement_values order by pdgmeasurement_id, sort'''):
    vals[r[0]].append(r[1:])
meas = collections.defaultdict(list)
for r in db.execute('select id, pdgid, pdgreference_id, event_count, confidence_level, technique, charge, comment from pdgmeasurement order by pdgid, sort'):
    meas[r[1]].append(r)

texts = collections.defaultdict(list)
for pid, text, typ in db.execute("select pdgid, text, type from pdgtext order by pdgid, sort"):
    if typ == 'h' and text: texts[pid].append(' '.join(text.split()))

maps = collections.defaultdict(list)   # decay mode -> the blocks that measure it
for s, t in db.execute('select source, target from pdgid_map order by source, sort'):
    maps[s].append(t)

# ---- which nodes are kept: those with something to show, and their ancestors
keep = set()
for r in ids:
    if r[1] in runs or r[1] in meas:
        i = r[0]
        while i is not None and i not in keep:
            keep.add(i); i = by_id[i][2]
kept = [r for r in ids if r[0] in keep]
pos = {r[0]: n for n, r in enumerate(kept)}

index_nodes = []
chunks = collections.defaultdict(lambda: {'q': {}, 'refs': []})
ref_pos = collections.defaultdict(dict)
n_runs = n_meas = 0
for r in kept:
    i, pid, parent, desc, dtype, flags, mode, _ = r
    root = by_id[root_of(i)][1]
    ch = chunks[root]
    node = {}
    eds = set()
    if pid in runs:
        rows = []
        for key, e in runs[pid].items():
            rows.append([spans(e)] + list(key))
            eds.update(x[0] for x in e)
            n_runs += 1
        node['d'] = rows
    if pid in meas:
        ms = []
        for m in meas[pid]:
            mid, _, rid, evts, cl, tecn, charge, comment = m
            rp = ref_pos[root]
            if rid not in rp:
                rp[rid] = len(ch['refs']); ch['refs'].append(list(refs[rid]))
            vs = vals.get(mid, [])
            main = next((v for v in vs if v[0] == 'VALUE'), None) or next((v for v in vs if v[8] is not None), None) or (vs[0] if vs else None)
            extra = [[v[0], v[1] or v[11] or ''] for v in vs if v is not main]
            if main:
                col, dv, p10, pct, unit, lt, ua, uf, v, ep, en, vt = main
                err = min(x for x in (ep, en) if x) if (ep or en) else None
                row = [rp[rid], tecn or '', comment or '', dv or vt or '', p10 or 0, int(pct or 0), unit or '', lt or '',
                       int(bool(ua)) + 2 * int(bool(uf)), num(v, err), num(ep) if ep is not None else None,
                       num(en) if en is not None else None, cl or 0, charge or '', evts or '', '' if col == 'VALUE' else col, extra]
            else:
                row = [rp[rid], tecn or '', comment or '', '', 0, 0, '', '', 0, None, None, None, cl or 0, charge or '', evts or '', '', extra]
            while row and row[-1] in ('', [], 0, None) and len(row) > 12: row.pop()
            ms.append(row); n_meas += 1
        node['m'] = ms
    if pid in texts: node['t'] = texts[pid]
    if pid in maps: node['map'] = maps[pid]
    if node: ch['q'][pid] = node
    index_nodes.append([pid, pos[parent] if parent is not None else -1, desc, dtype or '', flags or '',
                        len(eds), int(editions[min(eds)]) if eds else 0, len(meas.get(pid, ()))])

def dump(o): return json.dumps(o, separators=(',', ':'), ensure_ascii=False)

total = 0
for root, ch in chunks.items():
    s = '(globalThis.PDG_CHUNK)(%s,%s);\n' % (dump(root), dump(ch))
    with open(os.path.join(out, 'p', root + '.js'), 'w') as f: f.write(s)
    total += len(s.encode())
index = {'info': {k: info.get(k) for k in ('edition', 'citation', 'license', 'data_release_timestamp', 'schema_version')},
         'file': os.path.basename(src), 'editions': [int(e) for e in editions], 'nodes': index_nodes}
s = 'globalThis.PDG_INDEX=%s;\n' % dump(index)
with open(os.path.join(out, 'index.js'), 'w') as f: f.write(s)
big = sorted(((os.path.getsize(os.path.join(out, 'p', r + '.js')), r) for r in chunks), reverse=True)[:5]
print('editions', len(editions), editions[0], editions[-1])
print('nodes kept', len(kept), 'of', len(ids), '; with values', len(runs), '; with measurements', len(meas))
print('runs', n_runs, 'measurements', n_meas, 'references used', sum(len(c['refs']) for c in chunks.values()))
print('index.js %d bytes; %d chunk files, %d bytes; largest %s' % (len(s.encode()), len(chunks), total, big))
