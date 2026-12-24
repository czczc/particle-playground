"""What PDG History asks the API for: everything the PDG's file holds under one particle or section of the Review.

Nothing is computed here: numbers are copied as stored, rounded only far below their own error. Series, units,
breaks and statistics are the business of the app's core.js. The app's build (apps/pdg-history/tools/bake.py)
uses the same function for the statistics it works out over every entry.
"""
import collections
import math
import sqlite3

# Everything below a root of the tree of identifiers, the root included. The queries name it first and CROSS JOIN the
# rest, which in SQLite keeps that order: from the few identifiers into the large tables by their indexes.
TREE = """WITH RECURSIVE tree(id) AS (
    SELECT id FROM pdgid WHERE pdgid = ? AND parent_id IS NULL
    UNION ALL SELECT p.id FROM pdgid p JOIN tree ON p.parent_id = tree.id)
"""


def num(v, err=None):
    """A float as short text: about four digits finer than its error."""
    if v is None:
        return None
    if v == 0:
        return 0
    sig = 12
    if err:
        sig = int(math.ceil(math.log10(abs(v) / err))) + 5 if abs(v) > 0 else 6
        sig = max(5, min(15, sig))
    f = float("%.*g" % (sig, v))
    return int(f) if f == int(f) and abs(f) < 1e15 else f


def spans(eds):
    """[(edition index, place)] -> [[first, last, place], ...] over consecutive editions."""
    res = []
    for e, p in eds:
        if res and res[-1][1] == e - 1 and res[-1][2] == p:
            res[-1][1] = e
        else:
            res.append([e, e, p])
    return res


def editions(db: sqlite3.Connection) -> list[str]:
    return [r[0] for r in db.execute("SELECT DISTINCT edition FROM pdgdata ORDER BY edition")]


def entry(db: sqlite3.Connection, root: str, eds: list[str] | None = None) -> dict | None:
    """One particle or section, by the identifier at the root of its tree (S010): {"q": {identifier: node}, "refs": [...]}.
    A node has what there is of: d, the values of every edition as runs of identical rows, each [[first edition, last,
    place in the edition], ...] followed by the row; m, the measurements of the latest Listings, each starting with its
    place in refs; t, the Listings' header notes; map, for a decay mode the blocks that measure it. An identifier is
    here if it has a value or a measurement, or stands above one that does. None if the root has nothing of the kind."""
    ed_ix = {e: i for i, e in enumerate(eds or editions(db))}
    ids = db.execute(TREE + "SELECT p.id, p.pdgid, p.parent_id FROM tree CROSS JOIN pdgid p ON p.id = tree.id ORDER BY p.sort, p.id", (root,)).fetchall()

    # values of every edition, grouped into runs of identical rows
    runs = collections.defaultdict(dict)
    for r in db.execute(TREE + """SELECT d.pdgid_id, d.edition, d.value_type, d.in_summary_table, d.limit_type, d.value, d.error_positive,
            d.error_negative, d.scale_factor, d.unit_text, d.display_value_text, d.display_power_of_ten, d.display_in_percent,
            d.confidence_level, d.comment FROM tree CROSS JOIN pdgdata d ON d.pdgid_id = tree.id
            ORDER BY d.pdgid_id, d.edition, d.sort, d.id""", (root,)):
        pid, ed = r[0], r[1]
        err = min(x for x in (r[6], r[7]) if x) if (r[6] or r[7]) else None
        key = (r[2], int(r[3]), r[4] or "", num(r[5], err), num(r[6]) if r[6] is not None else None,
               num(r[7]) if r[7] is not None else None, round(r[8], 2) if r[8] else 0, r[9] or "", r[10],
               r[11], int(r[12]), r[13] or 0, r[14] or "")
        d = runs[pid]
        d.setdefault(key, [])
        # the order of rows inside one edition is kept: (edition index, place in that edition)
        place = sum(1 for k, v in d.items() if v and v[-1][0] == ed_ix[ed] and k != key)
        if not d[key] or d[key][-1][0] != ed_ix[ed]:
            d[key].append((ed_ix[ed], place))

    # measurements, their values and their references
    meas = collections.defaultdict(list)
    for r in db.execute(TREE + """SELECT m.pdgid_id, m.id, m.pdgreference_id, m.event_count, m.confidence_level, m.technique, m.charge, m.comment
            FROM tree CROSS JOIN pdgmeasurement m ON m.pdgid_id = tree.id ORDER BY m.pdgid_id, m.sort, m.id""", (root,)):
        meas[r[0]].append(r[1:])
    vals = collections.defaultdict(list)
    for r in db.execute(TREE + """SELECT v.pdgmeasurement_id, v.column_name, v.display_value_text, v.display_power_of_ten, v.display_in_percent,
            v.unit_text, v.limit_type, v.used_in_average, v.used_in_fit, v.value, v.error_positive, v.error_negative, v.value_text
            FROM tree CROSS JOIN pdgmeasurement m ON m.pdgid_id = tree.id CROSS JOIN pdgmeasurement_values v ON v.pdgmeasurement_id = m.id
            ORDER BY v.pdgmeasurement_id, v.sort, v.id""", (root,)):
        vals[r[0]].append(r[1:])
    refs = {r[0]: r[1:] for r in db.execute(TREE + """SELECT DISTINCT r.id, r.document_id, r.publication_year, r.publication_name, r.doi, r.inspire_id, r.title
            FROM tree CROSS JOIN pdgmeasurement m ON m.pdgid_id = tree.id CROSS JOIN pdgreference r ON r.id = m.pdgreference_id""", (root,))}

    texts = collections.defaultdict(list)
    for pid, text in db.execute(TREE + "SELECT t.pdgid_id, t.text FROM tree CROSS JOIN pdgtext t ON t.pdgid_id = tree.id WHERE t.type = 'h' ORDER BY t.pdgid_id, t.sort, t.id", (root,)):
        if text:
            texts[pid].append(" ".join(text.split()))
    maps = collections.defaultdict(list)       # decay mode -> the blocks that measure it
    for s, t in db.execute(TREE + "SELECT m.source_id, m.target FROM tree CROSS JOIN pdgid_map m ON m.source_id = tree.id ORDER BY m.source_id, m.sort, m.id", (root,)):
        maps[s].append(t)

    # which identifiers are kept: those with something to show, and their ancestors
    parent = {i: p for i, _, p in ids}
    keep = set()
    for i, _, _ in ids:
        if i in runs or i in meas:
            while i is not None and i not in keep:
                keep.add(i)
                i = parent[i]
    if not keep:
        return None

    q, ref_list, ref_pos = {}, [], {}
    for i, pdgid, _ in ids:
        if i not in keep:
            continue
        node = {}
        if i in runs:
            node["d"] = [[spans(e)] + list(key) for key, e in runs[i].items()]
        if i in meas:
            ms = []
            for mid, rid, evts, cl, tecn, charge, comment in meas[i]:
                if rid not in ref_pos:
                    ref_pos[rid] = len(ref_list)
                    ref_list.append(list(refs[rid]))
                vs = vals.get(mid, [])
                main = next((v for v in vs if v[0] == "VALUE"), None) or next((v for v in vs if v[8] is not None), None) or (vs[0] if vs else None)
                extra = [[v[0], v[1] or v[11] or ""] for v in vs if v is not main]
                if main:
                    col, dv, p10, pct, unit, lt, ua, uf, v, ep, en, vt = main
                    err = min(x for x in (ep, en) if x) if (ep or en) else None
                    row = [ref_pos[rid], tecn or "", comment or "", dv or vt or "", p10 or 0, int(pct or 0), unit or "", lt or "",
                           int(bool(ua)) + 2 * int(bool(uf)), num(v, err), num(ep) if ep is not None else None,
                           num(en) if en is not None else None, cl or 0, charge or "", evts or "", "" if col == "VALUE" else col, extra]
                else:
                    row = [ref_pos[rid], tecn or "", comment or "", "", 0, 0, "", "", 0, None, None, None, cl or 0, charge or "", evts or "", "", extra]
                while row and row[-1] in ("", [], 0, None) and len(row) > 12:
                    row.pop()
                ms.append(row)
            node["m"] = ms
        if i in texts:
            node["t"] = texts[i]
        if i in maps:
            node["map"] = maps[i]
        if node:
            q[pdgid] = node
    return {"q": q, "refs": ref_list}
