"""Read the decay datasets out of an ENSDF distribution archive.

ENSDF is 80-column records. Columns used (1-based):
  1-5 nuclide, 6 continuation mark, 7 comment mark, 8-9 record type
  first record of a dataset: 10-39 its name, such as "234TH B- DECAY" or "234PA IT DECAY (1.159 M)";
      the nuclide in 1-5 is the daughter
  P (parent):  10-19 level energy, 40-49 half-life
  N (normalization): 10-19 NR, 22-29 NT, 32-39 BR, 42-49 NB
      RI x NR  = photons per 100 decays by this mode;  TI x NT = transitions per 100 decays by this mode
      BR       = the share of this mode in all decays of the parent;  IB x NB = beta or capture feeding per 100 decays by this mode
  L (level):   10-19 energy, 40-49 half-life, 78-79 "M", "M1", "M2" for an isomer
  G (gamma):   10-19 energy, 22-29 relative photon intensity RI, 30-31 its uncertainty (LT, LE, AP ...),
               56-62 conversion coefficient CC, 65-74 total transition intensity TI
               a continuation record may carry FL=<energy>, the final level named outright
  B, E, A (beta-minus, capture and beta-plus, alpha): 10-19 energy, 22-29 intensity (E: also 32-39 capture, 65-74 total)
A G, B, E or A record belongs to the level record before it; gammas before the first level are unplaced.
"""
import re, zipfile

UNIT_S = {'Y': 31557600.0, 'D': 86400.0, 'H': 3600.0, 'M': 60.0, 'S': 1.0, 'MS': 1e-3, 'US': 1e-6, 'NS': 1e-9, 'PS': 1e-12, 'FS': 1e-15, 'AS': 1e-18}

def fnum(s):
    s = s.strip().strip('()')
    try: return float(s)
    except ValueError: return None

def level_energy(s):
    """'76.5' -> 76.5; '0+X', 'X', '1234.5+Y' -> the number before the letter (0 for a bare letter), flagged as offset"""
    s = s.strip().strip('()')
    v = fnum(s)
    if v is not None: return v, False
    m = re.match(r'^([0-9.]+(?:E[+-]?\d+)?)?\+?[A-Z]$', s) or re.match(r'^[A-Z]\+([0-9.]+)$', s)
    if m: return (float(m.group(1)) if m.group(1) else 0.0), True
    return None, False

def halflife_s(s):
    p = s.split()
    if len(p) >= 2 and p[1] in UNIT_S:
        v = fnum(p[0])
        return v * UNIT_S[p[1]] if v is not None else None
    return None

def datasets(zip_path):
    """every dataset whose name contains DECAY, parsed"""
    z = zipfile.ZipFile(zip_path)
    for name in sorted(z.namelist()):
        text = z.read(name).decode('latin-1')
        for block in re.split(r'\n[ \t]*\n', text):
            lines = [l.ljust(80) for l in block.split('\n') if l.strip()]
            if not lines: continue
            m = re.match(r'^\s*(\d+)([A-Z]{1,2})\s+(\S+)\s+DECAY\b\s*(?:\((.*?)\))?', lines[0][9:39])
            if not m: continue
            d = parse(lines)
            d.update(parent_a=int(m.group(1)), parent_sym=m.group(2), mode=m.group(3), tag=m.group(4) or '',
                     daughter_a=int(lines[0][0:3]), daughter_sym=lines[0][3:5].strip(), dsid=lines[0][9:39].strip())
            yield d

def parse(lines):
    d = dict(parent_e=None, parent_offset=False, parent_t=None, nr=None, nt=None, br=None, nb=None, levels=[], gammas=[], alphas=[])
    cur = -1; last = None; seen_p = False
    for l in lines[1:]:
        if l[6] != ' ': continue                                     # comments
        typ = l[7:9]
        if l[5] not in ' 1':                                         # continuation
            if typ == 'G ' and last is not None:
                m = re.search(r'FL=\s*([0-9.]+)', l[9:])
                if m: last['fl'] = float(m.group(1))
                m = re.search(r'(?<![A-Z])CC=\s*([0-9.Ee+-]+)', l[9:])
                if m and last['cc'] is None: last['cc'] = fnum(m.group(1))
            continue
        if typ == 'P ' and not seen_p:
            seen_p = True
            d['parent_e'], d['parent_offset'] = level_energy(l[9:19]); d['parent_t'] = halflife_s(l[39:49])
        elif typ == 'N ' and d['nr'] is None and d['nt'] is None and d['br'] is None:
            d['nr'], d['nt'], d['br'], d['nb'] = fnum(l[9:19]), fnum(l[21:29]), fnum(l[31:39]), fnum(l[41:49])
        elif typ == 'L ':
            e, off = level_energy(l[9:19])
            d['levels'].append(dict(e=e, offset=off, t=halflife_s(l[39:49]), ms=l[77:79].strip(), feed=0.0, feed_known=False))
            cur = len(d['levels']) - 1; last = None
        elif typ == 'G ':
            limit = l[29:31].strip() in ('LT', 'LE')
            g = dict(e=fnum(l[9:19]), ri=None if limit else fnum(l[21:29]), cc=fnum(l[55:62]), ti=fnum(l[64:74]), lv=cur, fl=None)
            d['gammas'].append(g); last = g
        elif typ in ('B ', 'E ', 'A ') and cur >= 0:
            limit = l[29:31].strip() in ('LT', 'LE')
            if typ == 'E ':
                total = fnum(l[64:74])
                if total is None:
                    parts = [x for x in (fnum(l[21:29]), fnum(l[31:39])) if x is not None]
                    total = sum(parts) if parts else None
                x = total
            else:
                x = fnum(l[21:29])
            if typ == 'A ' and fnum(l[9:19]) is not None and x is not None and not limit:
                d['alphas'].append((fnum(l[9:19]), x))
            if x is not None and not limit:
                d['levels'][cur]['feed'] += x; d['levels'][cur]['feed_known'] = True
            d['levels'][cur].setdefault('kinds', set()).add(typ[0])
    return d

def cascade(d, stops):
    """Follow the dataset's own intensities down the level scheme.

    stops: indices of levels that are isomers standing as nuclides of their own. What reaches one of them promptly
    stays there; what leaves it is not prompt, and neither is whatever that feeds below.
    Returns (feeds, gammas): feeds[i] = decays per 100 that end promptly in stop level i; gammas = [(energy, photons
    per 100 decays by this mode, prompt only)]. Photon intensities need NR; without it gammas is empty.
    """
    L = d['levels']; nr = d['nr']; nt = d['nt'] if d['nt'] is not None else d['nr']; nb = d['nb'] if d['nb'] is not None else 1.0
    order = sorted([i for i, l in enumerate(L) if l['e'] is not None], key=lambda i: -L[i]['e'])
    # where each gamma ends, and how much goes through it in all (photons and conversion electrons)
    G = []
    for g in d['gammas']:
        ti = None
        if g['ti'] is not None and nt is not None: ti = g['ti'] * nt
        elif g['ri'] is not None and nr is not None: ti = g['ri'] * (1 + (g['cc'] or 0)) * nr
        fin = None
        if g['lv'] >= 0 and L[g['lv']]['e'] is not None and g['e'] is not None:
            target = g['fl'] if g['fl'] is not None else L[g['lv']]['e'] - g['e']
            best = min((i for i in order if L[i]['e'] < L[g['lv']]['e']), key=lambda i: abs(L[i]['e'] - target), default=None)
            if best is not None and abs(L[best]['e'] - target) <= 1.5 + 0.002 * g['e']: fin = best
        G.append((g, ti, fin))
    out = [0.0] * len(L); into = [[] for _ in L]
    for g, ti, fin in G:
        if ti is None or g['lv'] < 0: continue
        out[g['lv']] += ti
        if fin is not None: into[fin].append((g['lv'], ti))
    via = [0.0] * len(L); prompt = [1.0] * len(L); feeds = {}
    for i in order:
        if i in stops:
            arrived = L[i]['feed'] * (nb if 'A' not in L[i].get('kinds', ()) else 1.0) + sum(ti * prompt[j] for j, ti in into[i])
            # a dataset that gives no direct feeding but lists the isomer's own gammas in equilibrium: what leaves it is what reached it
            feeds[i] = arrived if (arrived > 0 or not out[i]) else out[i]
            prompt[i] = 0.0
        else:
            prompt[i] = max(0.0, min(1.0, 1 - via[i] / out[i])) if out[i] > 0 else 1.0
        for g, ti, fin in G:
            if g['lv'] == i and ti is not None and fin is not None: via[fin] += ti * (1 - prompt[i])
    gammas = []
    if nr is not None:
        for g, ti, fin in G:
            if g['e'] is None or g['ri'] is None: continue
            x = g['ri'] * nr * (prompt[g['lv']] if g['lv'] >= 0 else 1.0)
            if x > 0: gammas.append((g['e'], x))
    return feeds, gammas
