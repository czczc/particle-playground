#!/usr/bin/env python3
"""Builds the playground's tables neutron_in_matter_info, _element, _nuclide and _bound, which the page asks the
API for (/api/neutron-in-matter/...), from LANL's Lib81 (ENDF/B-VIII.1 neutron sublibrary in ACE form).

  python3 -I tools/bake.py /path/to/data/raw/lib81 /path/to/nuclear.sqlite /path/to/apps.sqlite
  (python -m playground.build apps neutron-in-matter; the folder is the one `fetch lib81` fills, holding
  18040.10c and the rest, and h-h2o.70t and h-poly.70t)

Sources: https://nucleardata.lanl.gov/ace/lib81 and https://nucleardata.lanl.gov/ace/endf81sab
(both released 2025-09-11; tables ending .10c and .70t are at 293.6 K). The tables of the platinum isotopes
and of 180mTa are those of the erratum Pt-Ta-Lib81 (2026-06-15).
Which nuclides: every one in NIST's table of isotopic compositions (as Neutron Captures has it from the
nuclear database, with its abundances; element names as the Chart of Nuclides has them in the apps'
database, so that app is built first), plus tritium. NuDat's own abundances were not used: its chart file has 8.84% for 126Te (NIST 18.84%)
and none for 148Sm. 180Ta in nature is the isomer, Lib81's 1073180. For each, on a thinned copy of the library's own energy grid (1e-5 eV to 20 MeV):

  el   elastic scattering
  g    radiative capture (MT 102)
  x    other reactions with no neutron out, e.g. (n,alpha), (n,p), (n,t)
  f    fission
  n    every other reaction with a neutron out: inelastic levels and continuum, (n,2n), (n,n'alpha)...

The thinning keeps a point wherever a straight line in log-log between its neighbours would be off
by more than TOL in the total, elastic or capture cross section (and in the others where they are
more than 1e-5 of the total). Cross sections are stored as 16-bit logs (steps of 0.072%, from 1e-12 to 3e8 b).

Two summaries replace the library's distributions:
  ang  elastic scattering angle in the centre of mass: 32 equally likely cosine bins at 10 energies
       per decade from 1 keV; each is the library's tables in that energy bin averaged with weight
       (elastic cross section x d ln E).
       Six evaluations (105Pd, 131Xe, 133Cs, 141Pr, 109Ag, 101Ru) carry their first anisotropic
       table down to 1e-5 eV; where the library is anisotropic below 1 keV the flag a0 says so and
       the page uses the 1 keV row below 1 keV.
  nn   the lumped channel "n": at 12 energies per decade from its threshold, the mean number of
       neutrons out, 16 equally likely bins of E_out/E in the laboratory with the mean of E_out/E
       and the mean laboratory cosine in each, from a sampling of the library's laws 3, 4, 7, 9, 44, 61 and 66.

neutron_in_matter_bound, h2o and poly: hydrogen bound in water and in polyethylene. The inelastic
cross section on the table's own incident energies, and for each of them 16 equally likely bins of
the outgoing energy with the mean energy and the mean cosine in each; for polyethylene also the incoherent elastic
cross section and its 20 equally likely cosines.
"""
import json, math, os, sqlite3, sys
from multiprocessing import Pool
import numpy as np
from playground import capture
from playground.build.ace import Ace

EMAX = 2.0e7
TOL = 0.01
M_N = 1.00866491595            # neutron mass in u (CODATA 2018)
FISSION = (18, 19, 20, 21, 38)
MT_NAME = {103: '(n,p)', 104: '(n,d)', 105: '(n,t)', 106: '(n,³He)', 107: '(n,α)', 108: '(n,2α)', 111: '(n,2p)'}
ANG_E = 10 ** np.arange(3.0, math.log10(EMAX) + 1e-9, 0.1)          # 44 energies
N_SAMPLE = 6000


def b64(a):
    """The bytes of an array; the API hands them on in base64."""
    return np.ascontiguousarray(a).tobytes()


def q16(s):
    with np.errstate(divide='ignore'):
        q = np.rint((np.log10(np.maximum(s, 1e-300)) + 12.0) * 3200.0)
    q = np.clip(q, 1, 65535)
    q[s <= 1e-12] = 0
    return q.astype('<u2')


# ---------- thinning ----------
def thin(E, major, minor, tol=TOL):
    """Indices to keep (Douglas-Peucker in log-log)."""
    lx = np.log(E)
    ly = [np.log(np.maximum(c, 1e-12)) for c in major]
    total = major[0]
    lm = [(np.log(np.maximum(c, 1e-12)), c > 1e-5 * total) for c in minor if c.max() > 0]
    lt = math.log(1 + tol)
    keep = np.zeros(len(E), bool)
    keep[0] = keep[-1] = True
    stack = [(0, len(E) - 1)]
    while stack:
        i, j = stack.pop()
        if j - i < 2:
            continue
        t = (lx[i + 1:j] - lx[i]) / (lx[j] - lx[i])
        dev = np.zeros(j - i - 1)
        for y in ly:
            dev = np.maximum(dev, np.abs(y[i + 1:j] - (y[i] + t * (y[j] - y[i]))))
        for y, on in lm:
            d = np.abs(y[i + 1:j] - (y[i] + t * (y[j] - y[i])))
            dev = np.maximum(dev, np.where(on[i + 1:j] | on[i] | on[j], d, 0))
        k = int(np.argmax(dev))
        if dev[k] > lt:
            k += i + 1
            keep[k] = True
            stack.append((i, k)); stack.append((k, j))
    return np.nonzero(keep)[0]


# ---------- sampling the library's distributions ----------
def strat(n, rng):
    return rng.permutation((np.arange(n) + rng.random(n)) / n)


def sample_table(tab, u):
    if tab is None:
        return 2 * u - 1
    return np.interp(u, tab[1], tab[0])


def sample_ang(ang, E, n, rng):
    if ang is None or ang == 'law':
        return 2 * rng.random(n) - 1
    e, tabs = ang
    i = int(np.clip(np.searchsorted(e, E, side='right') - 1, 0, len(e) - 1))
    j = min(i + 1, len(e) - 1)
    f = 0.0 if j == i else float(np.clip((E - e[i]) / (e[j] - e[i]), 0, 1))
    u = strat(n, rng)
    up = rng.random(n) < f
    return np.where(up, sample_table(tabs[j], u), sample_table(tabs[i], u))


def kalbach(r, a, rng):
    n = len(r)
    u1, u2 = rng.random(n), rng.random(n)
    a = np.maximum(a, 1e-9)
    t = (2 * u2 - 1) * np.sinh(a)
    m1 = np.log(t + np.sqrt(t * t + 1)) / a
    m2 = np.log(u2 * np.exp(a) + (1 - u2) * np.exp(-a)) / a
    return np.where(u1 > r, m1, m2)


def maxwell(n, rng):
    r1, r2, r3 = rng.random(n), rng.random(n), rng.random(n)
    return -np.log(r1) - np.log(r2) * np.cos(0.5 * math.pi * r3) ** 2


def sample_reaction(a, k, E, n, rng):
    """n neutrons from reaction k at E: laboratory energy and cosine."""
    A = a.awr
    cm = a.ty[k] < 0
    laws = a.laws(k)
    pr = np.array([float(np.interp(E, e, p)) for (_, e, p, _) in laws])
    if pr.sum() <= 0:
        pr = np.ones(len(laws))
    pr = pr / pr.sum()
    Es, Ms = [], []
    left = n
    for li, (law, _, _, d) in enumerate(laws):
        m = left if li == len(laws) - 1 else int(round(n * pr[li]))
        m = min(m, left); left -= m
        if m <= 0:
            continue
        if law == 3:
            c1, c2 = a.law3(d)
            eo = np.full(m, max(c2 * (E - c1), 0.0))
            mu = sample_ang(a.angular(k + 1), E, m, rng)
        elif law in (4, 44, 61):
            ein, tabs = a.law_tab(d, law)
            i = int(np.clip(np.searchsorted(ein, E, side='right') - 1, 0, len(ein) - 1))
            j = min(i + 1, len(ein) - 1)
            f = 0.0 if j == i else float(np.clip((E - ein[i]) / (ein[j] - ein[i]), 0, 1))
            u = strat(m, rng)
            ti, tj = tabs[i], tabs[j]
            ei = np.interp(u, ti['cdf'], ti['e'])
            eo = (1 - f) * ei + f * np.interp(u, tj['cdf'], tj['e'])
            if law == 4:
                mu = sample_ang(a.angular(k + 1), E, m, rng)
            elif law == 44:
                mu = kalbach(np.interp(ei, ti['e'], ti['r']), np.interp(ei, ti['e'], ti['a']), rng)
            else:
                b = np.clip(np.searchsorted(ti['cdf'], u, side='right') - 1, 0, len(ti['e']) - 1)
                mu = np.empty(m)
                for bb in np.unique(b):
                    sel = b == bb
                    mu[sel] = sample_table(ti['ang'][bb], rng.random(int(sel.sum())))
        elif law in (7, 9):
            e, t, U = a.law_temp(d)
            T = float(np.interp(E, e, t))
            top = max(E - U, 1e-3)
            x = np.linspace(0, top, 600)
            pdf = (np.sqrt(x) if law == 7 else x) * np.exp(-x / T)
            cdf = np.concatenate(([0], np.cumsum(0.5 * (pdf[1:] + pdf[:-1]))))
            eo = np.interp(strat(m, rng), cdf / cdf[-1], x)
            mu = sample_ang(a.angular(k + 1), E, m, rng)
        elif law == 66:
            nb, ap = a.law66(d)
            emax = (ap - 1) / ap * (A / (A + 1) * E + a.q[k])
            x = maxwell(m, rng)
            if nb == 3:
                y = maxwell(m, rng)
            elif nb == 4:
                y = -np.log(rng.random(m) * rng.random(m) * rng.random(m))
            else:
                y = -np.log(rng.random(m) * rng.random(m) * rng.random(m) * rng.random(m)) \
                    - np.log(rng.random(m)) * np.cos(0.5 * math.pi * rng.random(m)) ** 2
            eo = max(emax, 0.0) * x / (x + y)
            mu = 2 * rng.random(m) - 1
        else:
            raise ValueError('law %d in %s MT %d' % (law, a.zaid, a.mt[k]))
        if cm:
            el = eo + (E + 2 * mu * (A + 1) * np.sqrt(E * eo)) / (A + 1) ** 2
            el = np.maximum(el, 1e-6)
            mu = mu * np.sqrt(eo / el) + np.sqrt(E / el) / (A + 1)
            eo = el
        Es.append(eo); Ms.append(np.clip(mu, -1, 1))
    return np.concatenate(Es), np.concatenate(Ms)


def lump(a, ks, E, rng):
    """All reactions ks at E as one: mean neutrons out, 17 quantile edges of E_out/E, 16 mean cosines."""
    sig = np.array([float(np.interp(E, a.E, a.xs(k))) for k in ks])
    if sig.sum() <= 0:
        return None
    y = np.array([a.yield_(k, E) for k in ks])
    w = sig * y
    if w.sum() <= 0:
        return None
    R, M, W = [], [], []
    for k, wk in zip(ks, w):
        if wk <= 0:
            continue
        n = max(64, int(math.ceil(N_SAMPLE * wk / w.sum())))
        e, m = sample_reaction(a, k, E, n, rng)
        R.append(e / E); M.append(m); W.append(np.full(len(e), wk / len(e)))
    R, M, W = np.concatenate(R), np.concatenate(M), np.concatenate(W)
    o = np.argsort(R)
    R, M, W = R[o], M[o], W[o]
    c = np.cumsum(W); c /= c[-1]
    edges = np.interp(np.linspace(0, 1, 17), np.concatenate(([0], c)), np.concatenate(([R[0]], R)))
    b = np.minimum((c * 16 - 1e-12).astype(int), 15)
    mu = np.array([np.average(M[b == i], weights=W[b == i]) if np.any(b == i) else 0.0 for i in range(16)])
    rm = np.array([np.average(R[b == i], weights=W[b == i]) if np.any(b == i) else 0.5 * (edges[i] + edges[i + 1]) for i in range(16)])
    return float(w.sum() / sig.sum()), np.clip(edges, 0, 1.2), mu, np.clip(rm, edges[:-1], edges[1:])


def elastic_angles(a):
    ang = a.angular(0)
    if ang is None:
        return None
    e, tabs = ang
    cosg = np.linspace(-1, 1, 401)
    cdfs = np.array([(cosg + 1) / 2 if t is None else np.interp(cosg, t[0], t[1], left=0, right=1) for t in tabs])
    sel = np.interp(e, a.E, a.elastic)
    le = np.log(e)
    wid = np.gradient(le) if len(e) > 2 else np.ones(len(e))
    out = np.zeros((len(ANG_E), 33), dtype='i1')
    half = 0.05 * math.log(10)
    any_ = False
    u = np.linspace(0, 1, 33)
    for gi, eg in enumerate(ANG_E):
        m = (le >= math.log(eg) - half) & (le < math.log(eg) + half)
        if m.sum() >= 1:
            wgt = sel[m] * wid[m]
            cdf = (cdfs[m] * wgt[:, None]).sum(0) / wgt.sum()
        else:
            cdf = np.array([np.interp(math.log(eg), le, cdfs[:, c]) for c in range(len(cosg))])
        cdf = np.maximum.accumulate(cdf)
        cdf = (cdf - cdf[0]) / (cdf[-1] - cdf[0])
        qs = np.interp(u, cdf, cosg)
        out[gi] = np.rint(qs * 127)
        if abs(np.mean(0.5 * (qs[1:] + qs[:-1]))) > 0.003:
            any_ = True
    # the mean cosine just below the table's start, to report
    lo = e < ANG_E[0] / 10 ** 0.05
    worst = 0.0
    for t in [tabs[i] for i in np.nonzero(lo)[0]]:
        if t is not None:
            qs = np.interp(u, t[1], t[0])
            worst = max(worst, abs(float(np.mean(0.5 * (qs[1:] + qs[:-1])))))
    return (out if any_ else None), worst


def bake_one(job):
    path, z, A, sym, ab = job
    a = Ace(path)
    rng = np.random.default_rng(z * 1000 + A)
    top = int(np.searchsorted(a.E, EMAX, side='right'))
    E = a.E[:top]
    el = a.elastic[:top]
    g = a.xs_mt(102)[:top]
    x = np.maximum(a.absorb[:top] - g, 0.0)
    x[x < 1e-12] = 0
    fis = (a.xs_mt(18) if 18 in a.mt else sum(a.xs_mt(m) for m in FISSION[1:]))[:top]
    ks = [k for k in range(a.nr) if a.mt[k] not in FISSION]
    nn = sum((a.xs(k)[:top] for k in ks), np.zeros(top))
    total = el + g + x + fis + nn
    resid = float(np.max(np.abs(total - a.total[:top]) / a.total[:top]))
    keep = thin(E, [total, el, g], [x, fis, nn])
    d = {'a': A, 'ab': ab, 'awr': a.awr, 'm': round(a.awr * M_N, 6), 'np': int(len(keep)),
         'E': b64(E[keep].astype('<f4')), 'el': b64(q16(el[keep])), 'g': b64(q16(g[keep]))}
    info = {'z': z, 'a': A, 'sym': sym, 'full': int(top), 'kept': int(len(keep)), 'resid': resid,
            'date': a.date, 'kT': a.kT, 'name': a.comment.split()[0]}
    it = int(np.searchsorted(E, 0.0253))
    f = (0.0253 - E[it - 1]) / (E[it] - E[it - 1])
    info['th'] = {c: float(v[it - 1] + f * (v[it] - v[it - 1])) for c, v in (('el', el), ('g', g), ('x', x), ('f', fis))}
    if x.max() > 0:
        d['x'] = b64(q16(x[keep]))
        best, bv = None, 0
        for mt in MT_NAME:
            v = a.xs_mt(mt)[:top]
            s = float(np.trapezoid(v, np.log(E)))
            if s > bv:
                best, bv = mt, s
        d['xl'] = MT_NAME.get(best, 'no neutron out')
    if fis.max() > 0:
        d['f'] = b64(q16(fis[keep]))
    ang = elastic_angles(a)
    if ang is not None:
        info['mu_below'] = ang[1]
        if ang[0] is not None:
            d['ang'] = b64(ang[0])
            if ang[1] > 0.005:
                d['a0'] = 1
    if nn.max() > 0:
        d['n'] = b64(q16(nn[keep]))
        eth = float(E[np.argmax(nn > 0)])
        grid = [eth * 1.0005] + [v for v in 10 ** np.arange(math.ceil(math.log10(eth) * 12 + 0.5) / 12, math.log10(EMAX) + 1e-9, 1 / 12)]
        ge, gy, gr, gm, gq = [], [], [], [], []
        for eg in grid:
            r = lump(a, ks, eg, rng)
            if r is None:
                continue
            ge.append(eg); gy.append(r[0]); gr.append(r[1]); gm.append(r[2]); gq.append(r[3])
        d['nn'] = {'e': [float('%.5g' % v) for v in ge], 'y': [round(v, 4) for v in gy],
                   'r': b64(np.rint(np.array(gr) * 50000).astype('<u2')),
                   'rm': b64(np.rint(np.array(gq) * 50000).astype('<u2')),
                   'mu': b64(np.rint(np.array(gm) * 127).astype('i1'))}
        info['nn'] = len(ge)
    return z, sym, d, info


def bake_sab(path, name):
    with open(path) as f:
        head = [f.readline() for _ in range(12)]
        X = np.concatenate(([0.0], np.array(f.read().split(), dtype=float)))
    ints = []
    for line in head[6:12]:
        ints += [int(line[i:i + 9]) for i in range(0, 72, 9)]
    nxs, jxs = [0] + ints[:16], [0] + ints[16:48]
    assert nxs[7] == 2, 'expected continuous outgoing energies'
    ne = int(X[jxs[1]])
    e = X[jxs[1] + 1:jxs[1] + 1 + ne] * 1e6
    sig = X[jxs[2]:jxs[2] + ne]
    w = nxs[3] + 2
    u = np.linspace(0, 1, 17)
    uf = (np.arange(16 * 64) + 0.5) / (16 * 64)
    eo, mu, em = np.zeros((ne, 17), '<f4'), np.zeros((ne, 16), 'i1'), np.zeros((ne, 16), '<f4')
    for i in range(ne):
        loc, n = int(X[jxs[3] + i]), int(X[jxs[3] + ne + i])
        blk = X[loc + 1:loc + 1 + n * w].reshape(n, w)
        eout, cdf, m = blk[:, 0] * 1e6, blk[:, 2], blk[:, 3:].mean(1)
        eo[i] = np.interp(u, cdf, eout)
        ef = np.interp(uf, cdf, eout)
        em[i] = ef.reshape(16, 64).mean(1)
        mu[i] = np.rint(np.interp(ef, eout, m).reshape(16, 64).mean(1) * 127)
    d = {'id': name, 'title': head[1][:70].strip(), 'emax': float(e[-1]), 'ne': ne, 'E': b64(e.astype('<f4')),
         's': b64(q16(sig)), 'eo': b64(eo), 'em': b64(em), 'mu': b64(mu)}
    if jxs[4]:
        assert nxs[5] != 4, 'expected incoherent elastic'
        nel = int(X[jxs[4]])
        d['Ee'] = b64((X[jxs[4] + 1:jxs[4] + 1 + nel] * 1e6).astype('<f4'))
        d['se'] = b64(q16(X[jxs[4] + 1 + nel:jxs[4] + 1 + 2 * nel]))
        nc = nxs[6] + 1
        d['nc'] = nc
        d['emu'] = b64(np.rint(X[jxs[6]:jxs[6] + nel * nc] * 127).astype('i1'))
    print('bound in %s: %s; %d incident energies up to %.3g eV; %.1f b at 0.0253 eV%s' % (
        name, d['title'], ne, e[-1], float(np.interp(0.0253, e, sig)), ' (+ elastic)' if jxs[4] else ''))
    return d


NUCLIDE = ('ab', 'awr', 'm', 'np', 'E', 'el', 'g', 'x', 'xl', 'f', 'ang', 'a0', 'n')
BOUND = ('id', 'title', 'emax', 'ne', 'E', 's', 'eo', 'em', 'mu', 'Ee', 'se', 'nc', 'emu')
SCHEMA = """
CREATE TABLE neutron_in_matter_info (name TEXT PRIMARY KEY, value TEXT NOT NULL      -- JSON
);
CREATE TABLE neutron_in_matter_element (
    z INTEGER PRIMARY KEY, sym TEXT NOT NULL UNIQUE, name TEXT NOT NULL,
    sum REAL NOT NULL,                 -- of the natural abundances below, percent
    w REAL                             -- the atomic weight that follows from them, u
);
CREATE TABLE neutron_in_matter_nuclide (   -- a nuclide of NIST's table of isotopic compositions, or tritium, at 293.6 K
    z INTEGER NOT NULL, a INTEGER NOT NULL,
    ab REAL NOT NULL,                  -- natural abundance, percent; 0 for tritium
    awr REAL NOT NULL,                 -- its mass in neutron masses, as the library has it
    m REAL NOT NULL,                   -- that in u
    np INTEGER NOT NULL,               -- points kept of the library's energy grid
    E BLOB NOT NULL,                   -- their energies, eV: 4-byte floats, little-endian
    el BLOB NOT NULL,                  -- elastic scattering at those energies. A cross section is two bytes, little-endian:
                                       -- 3200 (log10 of barns + 12), rounded; 0 where there is none
    g BLOB NOT NULL,                   -- radiative capture
    x BLOB,                            -- other reactions with no neutron out
    xl TEXT,                           -- the largest of them: (n,α)
    f BLOB,                            -- fission
    ang BLOB,                          -- elastic scattering angle: 32 equally likely cosines (times 127, one signed byte each)
                                       -- at each of the info table's angE energies
    a0 INTEGER,                        -- 1: the library is anisotropic below 1 keV as well
    n BLOB,                            -- every other reaction with a neutron out, as one
    nn_e TEXT, nn_y TEXT,              -- of that one: JSON, its energies in eV and the mean number of neutrons out at each
    nn_r BLOB, nn_rm BLOB,             -- per energy 17 edges of 16 equally likely bins of E_out/E, and the mean in each bin:
                                       -- two bytes each, 50000 times the ratio
    nn_mu BLOB,                        -- per energy and bin the mean laboratory cosine: one signed byte, 127 times it
    PRIMARY KEY (z, a)
) WITHOUT ROWID;
CREATE TABLE neutron_in_matter_bound (     -- hydrogen bound in a molecule: the library's thermal scattering table
    id TEXT PRIMARY KEY,               -- h2o, poly
    title TEXT NOT NULL,               -- the table's own
    emax REAL NOT NULL,                -- eV: above it hydrogen is taken as free
    ne INTEGER NOT NULL,               -- incident energies
    E BLOB NOT NULL,                   -- those, eV: 4-byte floats
    s BLOB NOT NULL,                   -- the inelastic cross section at each, two bytes as above
    eo BLOB NOT NULL, em BLOB NOT NULL,    -- per incident energy 17 edges of 16 equally likely bins of the outgoing energy, and
                                       -- the mean in each bin, eV: 4-byte floats
    mu BLOB NOT NULL,                  -- the mean cosine in each bin: one signed byte, 127 times it
    Ee BLOB, se BLOB,                  -- polyethylene: incoherent elastic scattering, its energies and cross section
    nc INTEGER, emu BLOB               -- and per energy nc equally likely cosines
);
"""


def main():
    lib = sys.argv[1]
    nuclear = sqlite3.connect(sys.argv[2])
    nuclear.row_factory = sqlite3.Row
    sky = capture.skyline(nuclear)
    nat = sky['nat']
    cap = sorted(set(d['sym'] + str(d['a']) for d in sky['ds']))
    db = sqlite3.connect(sys.argv[3], isolation_level=None)
    sym, names = zip(*db.execute('SELECT symbol, name FROM chart_of_nuclides_element ORDER BY z'))
    jobs, missing = [], []
    for z, lst in sorted(((int(z), v) for z, v in nat.items())):
        for A, frac, _ in lst:
            za = z * 1000 + A + (1000000 if (z, A) == (73, 180) else 0)
            p = os.path.join(lib, '%d.10c' % za)
            (jobs if os.path.exists(p) else missing).append((p, z, A, sym[z], round(frac * 100, 8)))
    jobs.append((os.path.join(lib, '1003.10c'), 1, 3, 'H', 0))
    print('%d nuclides in NIST\'s table; missing from Lib81: %s' % (len(jobs) - 1, [(m[3], m[2]) for m in missing]))
    with Pool(8) as pool:
        res = pool.map(bake_one, jobs, chunksize=1)
    by = {}
    for z, s, d, info in res:
        by.setdefault((z, s), []).append((d, info))
    meta = {'library': 'ENDF/B-VIII.1', 'ace': 'Lib81 (LANL, released 2025-09-11; Pt and 180mTa from its erratum of 2026-06-15)',
            'kT': 0.0253, 'T': 293.6, 'tol': TOL, 'emax': EMAX, 'cap': cap, 'angE': [float('%.5g' % v) for v in ANG_E]}
    text = lambda v: json.dumps(v, separators=(',', ':'), ensure_ascii=False)
    db.execute('BEGIN')                    # the tables are replaced in one step: a running server sees the old ones or the new ones
    for t in ('info', 'element', 'nuclide', 'bound'):
        db.execute('DROP TABLE IF EXISTS neutron_in_matter_' + t)
    for statement in SCHEMA.split(';\n'):
        db.execute(statement)
    db.executemany('INSERT INTO neutron_in_matter_info VALUES (?, ?)', [(k, text(v)) for k, v in meta.items()])
    sums, report = {}, []
    for (z, s), lst in sorted(by.items()):
        lst.sort(key=lambda t: t[0]['a'])
        isos = [t[0] for t in lst]
        tot = sum(i['ab'] for i in isos)
        sums[s] = round(tot, 4)
        db.execute('INSERT INTO neutron_in_matter_element VALUES (?, ?, ?, ?, ?)',
                   (z, s, names[z], sums[s], round(sum(i['ab'] * i['m'] for i in isos) / tot, 5) if tot else None))
        for d in isos:
            assert set(d) <= set(NUCLIDE) | {'a', 'nn'}, set(d)
            nn = d.get('nn') or {}
            db.execute('INSERT INTO neutron_in_matter_nuclide VALUES (%s)' % ', '.join('?' * 20),
                       (z, d['a'], *(d.get(k) for k in NUCLIDE), text(nn['e']) if nn else None, text(nn['y']) if nn else None, nn.get('r'), nn.get('rm'), nn.get('mu')))
        report += [t[1] for t in lst]
    for name in ('h2o', 'poly'):
        d = bake_sab(os.path.join(lib, 'h-%s.70t' % name), name)
        assert set(d) <= set(BOUND), set(d)
        db.execute('INSERT INTO neutron_in_matter_bound VALUES (%s)' % ', '.join('?' * 13), [d.get(k) for k in BOUND])
    db.execute('COMMIT')
    work = os.path.join(os.path.dirname(os.path.abspath(sys.argv[3])), 'work')
    os.makedirs(work, exist_ok=True)
    with open(os.path.join(work, 'neutron-in-matter-report.json'), 'w') as f:
        json.dump({'missing': [(m[3], m[2]) for m in missing], 'nuclides': report}, f, indent=0)
    print('%d elements, %d nuclides, %d points kept of %d' % (
        len(sums), len(report), sum(r['kept'] for r in report), sum(r['full'] for r in report)))
    print('largest total mismatch against the library\'s own total: %.2e' % max(r['resid'] for r in report))
    print('largest |mean cosine| of elastic scattering below 1 keV: %.4f' % max(r.get('mu_below', 0) for r in report))
    print('abundance sums away from 100%:', [(k, v) for k, v in sums.items() if abs(v - 100) > 0.02])


if __name__ == '__main__':
    main()
