"""Build data.js for the s-process piece.

    python3 -I tools/bake.py <Lib81 dir> <lodders-2020.txt> [<pritychenko-2012.txt>]

  <Lib81 dir>   LANL's ACE tables of ENDF/B-VIII.1 (the *.10c files, 293.6 K), as used by ../neutron-in-matter
  <lodders>     `pdftotext -layout` of K. Lodders, "Solar Elemental Abundances" (2020), arXiv:1912.00844
  <pritychenko> optional, `pdftotext -layout` of Pritychenko & Mughabghab, Nucl. Data Sheets 113 (2012) 3120,
                arXiv:1208.2879: its 30 keV table is only compared with, never copied into the page

Half-lives and decay modes are NuDat's, read from ../chart-of-nuclides/data.js.
Writes ../data.js and tools/bake-report.json.
"""
import json, math, os, re, sys
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, os.path.join(ROOT, '..', 'neutron-in-matter', 'tools'))
from ace import Ace                                                     # noqa: E402

KT = [5, 8, 10, 15, 20, 23, 25, 30, 40, 50, 60, 80, 90, 100]            # keV
ZMIN, ZMAX = 26, 84
YEAR = 365.25 * 86400
STABLE_Y = 1e12            # longer than this counts as stable (Lodders' own line)
SEED = (26, 56)


def macs(E, sig, awr, kT):
    """Maxwellian-averaged cross section, barns. E in eV (lab), kT in eV.
    <sigma> = 2/sqrt(pi) (a/kT)^2 Int sigma(E) E exp(-aE/kT) dE, a = A/(A+1): the centre-of-mass energy is aE."""
    a = awr / (awr + 1.0)
    fine = np.logspace(math.log10(max(E[0], 1e-5)), math.log10(E[-1]), 6000)
    x = np.union1d(E, fine)
    s = np.interp(x, E, sig)
    w = x * np.exp(-a * x / kT)
    return 2.0 / math.sqrt(math.pi) * (a / kT) ** 2 * np.trapezoid(s * w, x)


def read_nudat():
    txt = open(os.path.join(ROOT, '..', 'chart-of-nuclides', 'data.js')).read()
    C = json.loads(txt[txt.index('window.CHART=') + 13:].rstrip().rstrip(';'))
    out = {}
    for i, (z, n) in enumerate(zip(C['cols']['z'], C['cols']['n'])):
        row = C['rows'][i]
        out[(z, z + n)] = dict(lt=C['cols']['lt'][i], hl=row[1], modes=row[3], iso=row[5], tower=1 if row[7] & 4 else 0, ab=C['cols']['ab'].get(str(i)) if isinstance(C['cols']['ab'], dict) else C['cols']['ab'][i])
    return out, C['sym'], C['names'], C['date']


def read_lodders(path):
    """Table 9 (nuclides, Si = 1e6, 4.567 Ga ago) and the proto-solar column of Table 8 (elements, with sigma)."""
    lines = open(path).read().split('\n')
    t9 = next(i for i, l in enumerate(lines) if l.strip().startswith('Table 9. Abundances of the Isotopes'))
    end = next(i for i, l in enumerate(lines) if l.strip().startswith('Footnote for Table 9'))
    iso, totals = {}, {}
    ent = re.compile(r'(\d+)\s+([A-Z][a-z]?)[*^]?\s+(\d+)\s+([\d.]+)\s+([\dE.+-]+)')
    for l in lines[t9:end]:
        for m in ent.finditer(l):
            z, a = int(m.group(1)), int(m.group(3))
            iso[(z, a)] = (float(m.group(4)), float(m.group(5)))
    t8 = next(i for i, l in enumerate(lines) if l.strip().startswith('Table 8. Recommended Atomic Solar System'))
    f8 = next(i for i, l in enumerate(lines) if l.strip().startswith('Footnote for Table 8'))
    el = {}
    num = r'[\d.]+(?:E[+-]?\d+)?'
    for l in lines[t8:f8]:
        m = re.match(r'\s*(\d+)\s+([A-Z][a-z]?)\s+(.*)', l)
        if not m:
            continue
        z = int(m.group(1))
        # the proto-solar pair is the last "value sigma" pair before the two log columns
        vals = re.findall(num, m.group(3))
        if z < ZMIN or z > 83 or len(vals) < 8:
            continue
        logs = vals[-4:]                    # log present, sigma, log proto, sigma
        proto = vals[-6:-4]
        el[z] = (float(proto[0]), float(proto[1]), float(logs[2]))
    return iso, el


def read_pritychenko(path):
    """ENDF/B-VII.1 and KADoNiS columns of the 30 keV capture table, barns."""
    lines = open(path).read().split('\n')
    a = next(i for i, l in enumerate(lines) if l.strip() == 'Maxwellian-averaged 30-keV Capture Cross Sections')
    b = next(i for i, l in enumerate(lines) if l.strip() == 'Maxwellian-averaged 30-keV Fission Cross Sections')
    out = {}
    for l in lines[a:b]:
        m = re.match(r'\s*(\d+)-([A-Z][a-z]?)-\s*(\d+)(M?)\s+(\S+)(.*)', l)
        if not m or m.group(4):
            continue
        first = m.group(5).split('±')[0]
        kad = None
        k = re.search(r'(\d\.\d+E[+-]\d+)±(\d\.\d+E[+-]\d+)([TCG]?)\s*$', l)
        if k and k.start() > 85:                         # the last column of the layout
            kad = (float(k.group(1)), float(k.group(2)), k.group(3))
        try:
            out[(int(m.group(1)), int(m.group(3)))] = (float(first), kad)
        except ValueError:
            pass
    return out


def kad_row(r):
    if not r or not r[1]:
        return None
    v, dv, flag = r[1]
    return [round(v * 1e3, 4), round(dv * 1e3, 4), flag]


def main():
    lib, lod = sys.argv[1], sys.argv[2]
    nud, sym, names, nudat_date = read_nudat()
    iso, el = read_lodders(lod)

    # ---- the solar table has to add up: isotopes to elements, percentages to 100
    solar_checks, filled = [], []
    for z in range(ZMIN, 84):
        if z in (43, 61):
            continue
        part = [(a, v) for (zz, a), v in iso.items() if zz == z]
        pct = sum(v[0] for _, v in part)
        if pct < 99.98:
            # a row the preprint's table dropped: the one natural isotope NuDat lists and the table does not
            gone = [a for (zz, a), v in nud.items() if zz == z and v['ab'] and (z, a) not in iso]
            assert len(gone) == 1, (sym[z], pct, gone)
            iso[(z, gone[0])] = (round(100 - pct, 3), round((100 - pct) / 100 * el[z][0], 5))
            filled.append([f'{gone[0]}{sym[z]}', round(100 - pct, 3), nud[(z, gone[0])]['ab']])
            part = [(a, v) for (zz, a), v in iso.items() if zz == z]
            pct = 100.0
        tot = sum(v[1] for _, v in part)
        solar_checks.append((sym[z], round(tot, 4), el[z][0], round(pct, 3)))
        assert abs(pct - 100) < 0.02, (sym[z], pct)
        assert abs(tot / el[z][0] - 1) < 0.03, (sym[z], tot, el[z][0])

    # ---- Maxwellian averages from the library
    macs_of, lib_date = {}, None
    for fn in sorted(os.listdir(lib)):
        if not fn.endswith('.10c'):
            continue
        zaid = int(fn.split('.')[0])
        if zaid >= 1000000:
            continue                                    # isomeric targets are not followed
        z, a = zaid // 1000, zaid % 1000
        if z < ZMIN or z > ZMAX:
            continue
        t = Ace(os.path.join(lib, fn))
        cap = t.xs_mt(102)
        macs_of[(z, a)] = [float(macs(t.E, cap, t.awr, k * 1e3)) * 1e3 for k in KT]     # mb
        lib_date = lib_date or t.date
    print(len(macs_of), 'nuclides with a capture cross section, Z', ZMIN, 'to', ZMAX)

    def half_life_s(key):
        lt = nud[key]['lt']
        return None if lt is None else (math.inf if lt == 99 else 10 ** lt)

    def stable(key):
        h = half_life_s(key)
        return h is not None and h > STABLE_Y * YEAR

    def decays(key):
        """[(dz, da, share)] of the modes that are followed, shares summing to 1."""
        out = []
        for mode, pct, _ in nud[key]['modes']:
            if pct is None:
                continue
            if mode == 'B-':
                out.append((1, 0, pct))
            elif mode in ('EC', 'EC+B+'):
                out.append((-1, 0, pct))
            elif mode == 'a':
                out.append((-2, -4, pct))
        s = sum(p for _, _, p in out)
        return [(dz, da, p / s) for dz, da, p in out if p / s > 1e-6] if s > 0 else []

    # ---- everything the path can reach from the seed
    net, todo = {}, [SEED]
    while todo:
        k = todo.pop()
        if k in net or k not in nud:
            continue
        net[k] = 1
        if k in macs_of:
            todo.append((k[0], k[1] + 1))
        if not stable(k):
            for dz, da, _ in decays(k):
                todo.append((k[0] + dz, k[1] + da))
    keys = sorted(set(net) | {k for k in iso if ZMIN <= k[0] <= 83})

    ref = read_pritychenko(sys.argv[3]) if len(sys.argv) > 3 else {}
    rows, missing = [], []
    for k in keys:
        z, a = k
        h = half_life_s(k)
        st = stable(k)
        d = [] if st else decays(k)
        if k in net and not st and k not in macs_of and h and h > 86400:
            missing.append([f'{a}{sym[z]}', nud[k]['hl']])
        sol = iso.get(k)
        rows.append([z, a,
                     None if st else h,
                     None if st else nud[k]['hl'],
                     [[dz, da, round(p, 6)] for dz, da, p in d],
                     [round(v, 4 if v < 10 else 2) for v in macs_of[k]] if k in macs_of else None,
                     sol[1] if sol else None,
                     1 if k in net else 0,
                     [[round(e[0], 1), e[5], round(sum(m[1] or 0 for m in e[4] if m[0] != 'IT'), 2)]
                      for e in nud[k]['iso'] if e[3] and e[3] != 99 and 10 ** e[3] > 3600],
                     kad_row(ref.get(k)),
                     nud[k]['tower']])

    elements = {sym[z]: [z, names[z], el[z][0], el[z][1]] for z in el}
    data = dict(
        library='ENDF/B-VIII.1', ace=lib_date, temperature=293.6, nudat=nudat_date,
        solar='Lodders 2020, arXiv:1912.00844, Tables 8 and 9 (Si = 1e6, 4.567 Ga ago)',
        kT=KT, seed=list(SEED), sym=sym[:ZMAX + 1], names=names[:ZMAX + 1],
        el={s: [v[0], v[2], v[3]] for s, v in elements.items()},
        nuc=rows)
    head = ('// The s-process piece: data packed by tools/bake.py.\n'
            '//   kT: thermal energies, keV. el: symbol -> [Z, solar abundance (Si = 1e6), its 1 sigma].\n'
            '//   nuc rows: [Z, A, half-life in s (null stable or longer than 1e12 y), half-life as NuDat prints it,\n'
            '//     decays followed [[dZ, dA, share]], Maxwellian-averaged (n,gamma) cross section in mb at each kT\n'
            '//     (null: the library has no evaluation), solar abundance of the nuclide (Si = 1e6), 1 if the path\n'
            '//     from 56Fe can reach it, isomers living over an hour [[keV, half-life, % of its decays that are not to the ground state]]\n'
            '//     (isomers are not followed),\n'
            '//     KADoNiS at 30 keV [mb, its uncertainty, T theoretical | C calculated] or null: the column printed\n'
            '//     beside the ENDF values in Pritychenko and Mughabghab, Nucl. Data Sheets 113 (2012) 3120, Table XI\n'
            '//     (KADoNiS as downloaded on 7 April 2010), 1 if ../capture-skyline has a tower for it].\n'
            '// Cross sections: ENDF/B-VIII.1 as processed by LANL (Lib81, 293.6 K), averaged here over a Maxwellian.\n'
            '// Half-lives and decay modes: NuDat 3. Solar abundances: Lodders 2020.\n')
    with open(os.path.join(ROOT, 'data.js'), 'w') as f:
        f.write(head + 'window.SP_DATA=' + json.dumps(data, separators=(',', ':')) + ';\n')

    report = dict(nuclides=len(rows), in_network=sum(r[7] for r in rows), with_macs=len(macs_of),
                  no_evaluation_but_lives_over_a_day=missing, solar_rows_filled_in=filled, solar_checks=solar_checks)
    if ref:
        i30 = KT.index(30)
        cmp_ = []
        for k in sorted(macs_of):
            if k in ref and ref[k][0] > 0:
                mine = macs_of[k][i30]
                cmp_.append([f'{k[1]}{sym[k[0]]}', round(mine, 3), round(ref[k][0] * 1e3, 3),
                             None if ref[k][1] is None else round(ref[k][1][0] * 1e3, 3)])
        r = np.array([c[1] / c[2] for c in cmp_])
        report['vs_endf71_30keV'] = dict(n=len(cmp_), median_ratio=float(np.median(r)),
                                         within_2pct=int((abs(r - 1) < 0.02).sum()),
                                         within_10pct=int((abs(r - 1) < 0.10).sum()),
                                         rows=cmp_)
        print('against ENDF/B-VII.1 at 30 keV:', len(cmp_), 'nuclides, median ratio', np.median(r),
              ', within 2%:', int((abs(r - 1) < 0.02).sum()), ', within 10%:', int((abs(r - 1) < 0.10).sum()))
    with open(os.path.join(HERE, 'bake-report.json'), 'w') as f:
        json.dump(report, f, indent=1)
    print(len(rows), 'nuclides written,', report['in_network'], 'reachable from the seed')
    print('reachable, lives over a day, no evaluation:', missing)
    print('solar rows filled in as the remainder to 100%:', filled)


if __name__ == '__main__':
    main()
