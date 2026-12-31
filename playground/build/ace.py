"""A reader for continuous-energy neutron ACE tables (ASCII, type 1), as LANL distributes Lib81.

Only what the site's loader (lib81.py) and the two cross-section apps' builds need: the principal cross sections, each reaction's cross section, Q value and
neutron yield, the angular distributions, the outgoing-energy laws 3, 4, 7, 9, 44, 61 and 66, and the photons the reactions give.
Energies are converted to eV on reading; cross sections are in barns.
"""
import numpy as np

MEV = 1.0e6


class Ace:
    def __init__(self, path):
        with open(path, 'r') as f:
            head = [f.readline() for _ in range(12)]
            body = f.read()
        self.zaid = head[0][:10].strip()
        self.awr = float(head[0][10:22])
        self.kT = float(head[0][22:34]) * MEV          # eV
        self.date = head[0][34:].strip()
        self.comment = head[1][:70].strip()
        ints = []
        for line in head[6:12]:
            ints += [int(line[i:i + 9]) for i in range(0, 72, 9)]
        self.nxs = [0] + ints[:16]                      # 1-based, as in the format manual
        self.jxs = [0] + ints[16:48]
        xss = np.array(body.split(), dtype=np.float64)
        assert len(xss) == self.nxs[1], (path, len(xss), self.nxs[1])
        self.xss = np.concatenate(([0.0], xss))         # 1-based
        self.za = self.nxs[2]
        nes, ntr, nr = self.nxs[3], self.nxs[4], self.nxs[5]
        self.nes, self.ntr, self.nr = nes, ntr, nr
        j = self.jxs[1]
        X = self.xss
        self.E = X[j:j + nes] * MEV
        self.total = X[j + nes:j + 2 * nes].copy()
        self.absorb = X[j + 2 * nes:j + 3 * nes].copy()     # disappearance: no neutron out, no fission
        self.elastic = X[j + 3 * nes:j + 4 * nes].copy()
        self.mt = [int(v) for v in X[self.jxs[3]:self.jxs[3] + ntr]]
        self.q = [float(v) * MEV for v in X[self.jxs[4]:self.jxs[4] + ntr]]
        self.ty = [int(v) for v in X[self.jxs[5]:self.jxs[5] + ntr]]
        self.sig = []                                    # (first index, values) per reaction
        for k in range(ntr):
            loc = self.jxs[7] + int(X[self.jxs[6] + k]) - 1
            ie, ne = int(X[loc]), int(X[loc + 1])
            self.sig.append((ie - 1, X[loc + 2:loc + 2 + ne]))

    def xs(self, k):
        """Reaction k on the full energy grid."""
        out = np.zeros(self.nes)
        ie, v = self.sig[k]
        out[ie:ie + len(v)] = v
        return out

    def xs_mt(self, mt):
        return self.xs(self.mt.index(mt)) if mt in self.mt else np.zeros(self.nes)

    # ---- neutron yield of reaction k at energy E (eV) ----
    def yield_(self, k, E):
        ty = abs(self.ty[k])
        if ty <= 100:
            return float(ty)
        X = self.xss
        loc = self.jxs[11] + ty - 101
        nr = int(X[loc]); loc += 1 + 2 * nr
        ne = int(X[loc])
        e = X[loc + 1:loc + 1 + ne] * MEV
        y = X[loc + 1 + ne:loc + 1 + 2 * ne]
        return float(np.interp(E, e, y))

    # ---- angular distribution: index 0 is elastic, k+1 is reaction k (k < nr) ----
    def angular(self, idx):
        """None if isotropic; 'law' if it is given with the energy law; else (E[], tables[]),
        where a table is None (isotropic) or (cos[], cdf[]) with cdf from 0 to 1."""
        X = self.xss
        lc = int(X[self.jxs[8] + idx])
        if lc == 0:
            return None
        if lc == -1:
            return 'law'
        loc = self.jxs[9] + lc - 1
        ne = int(X[loc])
        e = X[loc + 1:loc + 1 + ne] * MEV
        tabs = []
        for i in range(ne):
            l = int(X[loc + 1 + ne + i])
            if l == 0:
                tabs.append(None)
            elif l > 0:                                   # 32 equally probable bins
                p = self.jxs[9] + l - 1
                tabs.append((X[p:p + 33].copy(), np.linspace(0, 1, 33)))
            else:
                p = self.jxs[9] - l - 1
                n = int(X[p + 1])
                tabs.append((X[p + 2:p + 2 + n].copy(), X[p + 2 + 2 * n:p + 2 + 3 * n].copy()))
        return e, tabs

    # ---- outgoing-energy laws of reaction k (k < nr) ----
    def laws(self, k):
        """A list of (law number, E[], probability[], data location)."""
        X = self.xss
        base = self.jxs[11]
        loc = base + int(X[self.jxs[10] + k]) - 1
        out = []
        while True:
            lnw, law, idat = int(X[loc]), int(X[loc + 1]), int(X[loc + 2])
            p = loc + 3
            nr = int(X[p]); p += 1 + 2 * nr
            ne = int(X[p])
            e = X[p + 1:p + 1 + ne] * MEV
            pr = X[p + 1 + ne:p + 1 + 2 * ne]
            out.append((law, e, pr, base + idat - 1))
            if lnw == 0:
                break
            loc = base + lnw - 1
        return out

    def law3(self, d):
        X = self.xss
        return X[d] * MEV, X[d + 1]                       # threshold term (eV), (A/(A+1))^2

    def law_tab(self, d, law):
        """Laws 4, 44, 61: incident energies and, for each, the outgoing table.
        A table is a dict: e (eV), cdf, and for 44 r, a; for 61 ang (a list of None or (cos, cdf))."""
        X = self.xss
        base = self.jxs[11]
        nr = int(X[d]); p = d + 1 + 2 * nr
        ne = int(X[p])
        ein = X[p + 1:p + 1 + ne] * MEV
        locs = [int(v) for v in X[p + 1 + ne:p + 1 + 2 * ne]]
        tabs = []
        for l in locs:
            q = base + l - 1
            n = int(X[q + 1])
            t = {'e': X[q + 2:q + 2 + n] * MEV, 'cdf': X[q + 2 + 2 * n:q + 2 + 3 * n].copy()}
            if law == 44:
                t['r'] = X[q + 2 + 3 * n:q + 2 + 4 * n].copy()
                t['a'] = X[q + 2 + 4 * n:q + 2 + 5 * n].copy()
            if law == 61:
                ang = []
                for lc in X[q + 2 + 3 * n:q + 2 + 4 * n]:
                    lc = int(lc)
                    if lc == 0:
                        ang.append(None)
                    else:
                        a = base + abs(lc) - 1
                        m = int(X[a + 1])
                        ang.append((X[a + 2:a + 2 + m].copy(), X[a + 2 + 2 * m:a + 2 + 3 * m].copy()))
                t['ang'] = ang
            tabs.append(t)
        return ein, tabs

    def law_temp(self, d):
        """Laws 7 and 9: temperature T(E) and the restriction energy U (both eV)."""
        X = self.xss
        nr = int(X[d]); p = d + 1 + 2 * nr
        ne = int(X[p])
        e = X[p + 1:p + 1 + ne] * MEV
        t = X[p + 1 + ne:p + 1 + 2 * ne] * MEV
        return e, t, X[p + 1 + 2 * ne] * MEV

    def law66(self, d):
        X = self.xss
        return int(X[d]), X[d + 1]                        # number of bodies, total mass ratio

    # ---- photon production: k counts the table's nxs[6] kinds of photon, not its reactions ----
    def reaction(self, mt):
        """A reaction's cross section on the full grid, added up from its parts where the table has only those."""
        if mt in self.mt:
            return self.xs_mt(mt)
        if mt == 3:
            return np.maximum(self.total - self.elastic, 0)
        lo, hi = {4: (51, 91), 18: (19, 38), 103: (600, 649), 104: (650, 699), 105: (700, 749), 106: (750, 799), 107: (800, 849)}.get(mt, (1, 0))
        parts = [m for m in self.mt if lo <= m <= hi and (mt != 18 or m in (19, 20, 21, 38))]
        assert parts, f"{self.zaid}: no MT {mt}"
        return sum(self.xs_mt(m) for m in parts)

    def photon(self, k):
        """The reaction the photons of kind k come from, and their production cross section on the full grid, barns."""
        X = self.xss
        loc = self.jxs[15] + int(X[self.jxs[14] + k]) - 1
        if int(X[loc]) == 13:                            # given as a cross section
            out, ie, n = np.zeros(self.nes), int(X[loc + 1]), int(X[loc + 2])
            out[ie - 1:ie - 1 + n] = X[loc + 3:loc + 3 + n]
            return int(X[self.jxs[13] + k]) // 1000, out
        mt, p = int(X[loc + 1]), loc + 2                 # 12 or 16: a yield of the reaction mt
        nr = int(X[p])
        steps = [(int(b), int(i)) for b, i in zip(X[p + 1:p + 1 + nr], X[p + 1 + nr:p + 1 + 2 * nr])]
        p += 1 + 2 * nr
        n = int(X[p])
        e, y = X[p + 1:p + 1 + n] * MEV, X[p + 1 + n:p + 1 + 2 * n]
        out, j = np.interp(self.E, e, y, left=0), np.clip(np.searchsorted(e, self.E, 'right') - 1, 0, n - 1)
        before = 0
        for upto, how in steps:                          # a range of points where the yield goes in steps
            if how == 1:
                m = (j + 1 >= max(before, 1)) & (j + 1 < upto) & (self.E >= e[0])
                out[m] = y[j[m]]
            before = upto
        return mt, out * self.reaction(mt)

    def photon_energies(self, k):
        """The energies of the photons of kind k, a list of (E[], probability[], what): what is ('line', eV), ('primary', eV)
        for a line that has the neutron's energy on top, or ('tables', incident E[], tables) with a table's e (eV),
        cdf, and nd, how many of its first points are lines and not a continuum."""
        X, base = self.xss, self.jxs[19]
        out, loc = [], base + int(X[self.jxs[18] + k]) - 1
        while True:
            lnw, law, d, p = int(X[loc]), int(X[loc + 1]), base + int(X[loc + 2]) - 1, loc + 3
            p += 1 + 2 * int(X[p])
            ne = int(X[p])
            e, pr = X[p + 1:p + 1 + ne] * MEV, X[p + 1 + ne:p + 1 + 2 * ne]
            if law == 2:
                what = ('primary' if int(X[d]) == 2 else 'line', float(X[d + 1]) * MEV)
            else:
                assert law in (4, 44, 61), (self.zaid, law)
                p = d + 1 + 2 * int(X[d])
                n = int(X[p])
                tabs = []
                for l in X[p + 1 + n:p + 1 + 2 * n]:
                    q = base + int(l) - 1
                    m = int(X[q + 1])
                    tabs.append({'nd': int(X[q]) // 10, 'e': X[q + 2:q + 2 + m] * MEV, 'cdf': X[q + 2 + 2 * m:q + 2 + 3 * m]})
                what = ('tables', X[p + 1:p + 1 + n] * MEV, tabs)
            out.append((e, pr, what))
            if lnw == 0:
                return out
            loc = base + lnw - 1

    def photon_total(self):
        """The table's own total photon production cross section on the full grid, barns."""
        return self.xss[self.jxs[12]:self.jxs[12] + self.nes] if self.jxs[12] else np.zeros(self.nes)
