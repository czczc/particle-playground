/* The s-process engine: no drawing in this file.
 *
 * Every nucleus starts as 56Fe. A nuclide can catch a neutron (Z, A) -> (Z, A+1) or decay as NuDat says.
 * Temperature and neutron density are held constant (the classical model), so the abundances obey a linear
 * system dN/d(tau) = M N in the neutron exposure tau = n_n v_T t, in which a capture has the rate <sigma> (mb)
 * and a decay the rate lambda / (n_n v_T) (also mb).
 *
 *   timeExposure  the answer for an exponential distribution of exposures, (1 - tau0 M)^-1 N0: one pass
 *   snapshots     the answer for one exposure tau, N(tau), on a grid of tau
 *   walk          one nucleus at a time, by chance
 */
(function (root) {
  'use strict';

  const C = 2.99792458e10;            // cm/s
  const MN = 939565.42052;            // keV
  const YEAR = 365.25 * 86400;
  const AFTER = 1e9 * YEAR;           // shorter-lived than this has decayed by the time the solar system forms

  function make(D) {
    const KT = D.kT, sym = D.sym;
    const nuc = D.nuc.map((r, i) => ({
      i, z: r[0], a: r[1], n: r[1] - r[0], hl: r[2], hlText: r[3], dec: r[4], macs: r[5], solar: r[6], inNet: !!r[7],
      iso: r[8], kad: r[9] || null, tower: !!r[10], key: r[1] + sym[r[0]], stable: r[2] === null, el: sym[r[0]],
    }));
    const at = new Map(nuc.map(u => [u.z * 1000 + u.a, u]));
    const get = (z, a) => at.get(z * 1000 + a);
    const byKey = new Map(nuc.map(u => [u.key.toLowerCase(), u]));
    const seed = get(D.seed[0], D.seed[1]);

    /** "88Sr", "Sr88", "sr-88" -> nuclide */
    function find(text) {
      const m = String(text).replace(/[\s\-_]/g, '').match(/^(\d+)([A-Za-z]{1,2})$|^([A-Za-z]{1,2})(\d+)$/);
      if (!m) return null;
      return byKey.get(((m[1] || m[4]) + (m[2] || m[3])).toLowerCase()) || null;
    }

    // ---- the network: nodes reachable from the seed, edges forward (captures, beta, EC) and back (alpha)
    const nodes = nuc.filter(u => u.inNet);
    nodes.forEach((u, k) => { u.k = k; });
    const order = (function topo() {
      const indeg = new Int32Array(nodes.length), outs = nodes.map(() => []);
      for (const u of nodes) {
        const to = [];
        if (u.macs) to.push(get(u.z, u.a + 1));
        for (const [dz, da] of u.dec) if (da === 0) to.push(get(u.z + dz, u.a));
        for (const v of to) if (v && v.inNet) { outs[u.k].push(v.k); indeg[v.k]++; }
      }
      const q = [], out = [];
      for (let k = 0; k < nodes.length; k++) if (!indeg[k]) q.push(k);
      while (q.length) {
        q.sort((x, y) => nodes[y].a - nodes[x].a || nodes[y].z - nodes[x].z);
        const k = q.pop(); out.push(k);
        for (const j of outs[k]) if (!--indeg[j]) q.push(j);
      }
      if (out.length !== nodes.length) throw new Error('the network has a loop among its forward steps');
      return out;
    })();

    function vT(kT) { return C * Math.sqrt(2 * kT / MN); }                    // cm/s, kT in keV
    /** years for one unit of exposure (1 / mb) at this density and temperature */
    function yearsPerTau(p) { return 1e27 / (p.nn * vT(p.kT)) / YEAR; }

    /** Maxwellian-averaged cross section in mb as the engine uses it, or null */
    function sigma(u, p) {
      if (p.src === 'kad' && u.kad) return u.kad[0];
      if (!u.macs) return null;
      return u.macs[KT.indexOf(p.kT)];
    }

    /** rates in mb for every node: cap, dec (total), and the list of ways out [{to, w, kind}] */
    function rates(p) {
      const perTau = 1e27 / (p.nn * vT(p.kT));                                // seconds per (1/mb)
      return nodes.map(u => {
        const s = sigma(u, p);
        const cap = s ? s * Math.sqrt((u.a + 1) / u.a) : 0;                   // v_T is taken with the neutron mass
        const dec = u.stable ? 0 : Math.LN2 / u.hl * perTau;
        const ways = [];
        const nx = get(u.z, u.a + 1);
        if (cap && nx && nx.inNet) ways.push({ to: nx.k, w: cap, kind: 'n' });
        if (dec) for (const [dz, da, share] of u.dec) {
          const v = get(u.z + dz, u.a + da);
          if (v && v.inNet) ways.push({ to: v.k, w: dec * share, kind: da ? 'a' : dz > 0 ? 'b-' : 'ec', back: da < 0 });
        }
        return { cap, dec, tot: ways.reduce((t, w) => t + w.w, 0), ways };
      });
    }

    /** The route: the chance that a nucleus on its way up passes through each node (alpha decays not followed back). */
    function visits(R) {
      const v = new Float64Array(nodes.length); v[seed.k] = 1;
      for (const k of order) if (R[k].tot) for (const w of R[k].ways) if (!w.back) v[w.to] += v[k] * w.w / R[k].tot;
      return v;
    }

    /** the scale G that brings y (per seed, on all nuclides) onto the solar values of `set`, by least squares on the log */
    function scaleTo(set, y) {
      let s = 0; for (const u of set) s += Math.log(u.solar / y[u.i]);
      return Math.exp(s / set.length);
    }
    /** rms of ln(model / solar) over a set */
    function rms(set, y) {
      let s = 0; for (const u of set) s += Math.log(y[u.i] / u.solar) ** 2;
      return Math.sqrt(s / set.length);
    }

    /** Exponential distribution of exposures with mean tau0, per seed nucleus: Float64Array over nodes. */
    function timeExposure(p, tau0, R) {
      R = R || rates(p);
      const x = new Float64Array(nodes.length), feed = new Float64Array(nodes.length), back = new Float64Array(nodes.length);
      for (let lap = 0; lap < 400; lap++) {
        feed.fill(0); feed[seed.k] = 1;
        for (let k = 0; k < nodes.length; k++) feed[k] += back[k];
        let moved = 0; const nextBack = new Float64Array(nodes.length);
        for (const k of order) {
          x[k] = feed[k] / (1 + tau0 * R[k].tot);
          for (const w of R[k].ways) {
            const f = tau0 * w.w * x[k];
            if (w.back) nextBack[w.to] += f; else feed[w.to] += f;
          }
        }
        for (let k = 0; k < nodes.length; k++) { moved += Math.abs(nextBack[k] - back[k]); back[k] = nextBack[k]; }
        if (moved < 1e-13) break;
      }
      return x;
    }

    /** One exposure: N(tau) at each of `taus` (ascending, from 0), per seed nucleus. Returns [Float32Array]. */
    function snapshots(p, taus, R, hMax) {
      R = R || rates(p);
      hMax = hMax || 0.002;
      const n = nodes.length;
      let N = new Float64Array(n); N[seed.k] = 1;
      let out0 = new Float64Array(n);                    // each node's outflow rate at the start of the step
      for (let k = 0; k < n; k++) out0[k] = R[k].tot * N[k];
      const frames = [Float32Array.from(N)];
      const S0 = new Float64Array(n), S1 = new Float64Array(n), backRate = new Float64Array(n);
      let t = 0;
      for (let f = 1; f < taus.length; f++) {
        const steps = Math.max(1, Math.ceil((taus[f] - t) / hMax)), h = (taus[f] - t) / steps;
        for (let s = 0; s < steps; s++) {
          S0.fill(0); S1.fill(0);
          for (let k = 0; k < n; k++) {                  // inflow at the start of the step, and what comes back by alpha decay
            const r = R[k]; if (!r.tot) continue;
            for (const w of r.ways) {
              const fl = w.w * N[k];
              S0[w.to] += fl;
              if (w.back) S1[w.to] += fl;                // carried through the step unchanged
            }
          }
          const Nn = new Float64Array(n);
          for (const k of order) {
            const lam = R[k].tot, x = lam * h, dS = S1[k] - S0[k];
            let e, p1, p2;                               // exp(-x); (1-e)/lam; (h-p1)/x
            if (x < 1e-6) { e = 1 - x; p1 = h * (1 - x / 2); p2 = h * (0.5 - x / 6); }
            else { e = Math.exp(-x); p1 = (1 - e) / lam; p2 = (h - p1) / x; }
            Nn[k] = N[k] * e + S0[k] * p1 + dS * p2;
            for (const w of R[k].ways) if (!w.back) S1[w.to] += w.w * Nn[k];
          }
          N = Nn; t += h;
        }
        frames.push(Float32Array.from(N));
      }
      return frames;
    }

    // ---- after the neutrons stop: everything short-lived decays to what is found in nature
    const settle = (function () {
      const memo = new Map();
      function go(u) {
        if (memo.has(u.i)) return memo.get(u.i);
        let res;
        if (u.stable || u.hl > AFTER || !u.dec.length) res = [[u.i, 1]];
        else {
          const acc = new Map();
          for (const [dz, da, share] of u.dec) {
            const v = get(u.z + dz, u.a + da);
            if (!v) continue;
            for (const [i, s] of go(v)) acc.set(i, (acc.get(i) || 0) + s * share);
          }
          res = [...acc];
        }
        memo.set(u.i, res);
        return res;
      }
      return nodes.map(u => go(u));
    })();

    /** node abundances -> abundances over all listed nuclides (index = nuc index), after decay */
    function settled(x) {
      const out = new Float64Array(nuc.length);
      for (let k = 0; k < nodes.length; k++) if (x[k]) for (const [i, s] of settle[k]) out[i] += x[k] * s;
      return out;
    }
    /** the same without decay: node abundances laid on the nuclide index */
    function asIs(x) {
      const out = new Float64Array(nuc.length);
      for (let k = 0; k < nodes.length; k++) out[nodes[k].i] = x[k];
      return out;
    }

    // ---- which natural nuclides the r-process cannot reach: a stable isobar of lower Z stands in the way
    const natural = nuc.filter(u => u.solar !== null);
    for (const u of natural) {
      u.shielded = natural.some(v => v.a === u.a && v.z < u.z);
    }

    // an isomer that lives over an hour and mostly beta-decays takes part of the captures away from the ground
    // state; this engine does not follow isomers, so such a nuclide is overcounted
    for (const u of nuc) u.betaIsomer = u.iso.some(e => e[2] > 50);

    /**
     * The comparison nuclides for a result x (nodes) with rates R: natural nuclides the r-process cannot
     * reach and the s-path does. `std` take at least 90% of the capture flow at their mass number and have
     * no beta-decaying isomer; `branch` are the rest, whose abundance hangs on a branching.
     */
    function comparison(x, R) {
      const share = flowShare(x, R), y = settled(x), std = [], branch = [];
      for (const u of natural) {
        if (!u.shielded || !(y[u.i] > 0) || y[u.i] / u.solar < 1e-12) continue;
        if (u.inNet && share[u.k] >= 0.9 && !u.betaIsomer) std.push(u); else branch.push(u);
      }
      return { std, branch, share };
    }

    /** sum of components [{tau0, G}] -> {x: per 1e6 Si on the nodes, y: the same on all nuclides after decay} */
    function mixture(p, comps, R) {
      R = R || rates(p);
      const x = new Float64Array(nodes.length);
      for (const c of comps) { const xi = timeExposure(p, c.tau0, R); for (let k = 0; k < x.length; k++) x[k] += c.G * xi[k]; }
      return { x, y: settled(x), R };
    }

    /** mean number of neutrons caught per seed */
    function captures(x) { let t = 0; for (let k = 0; k < nodes.length; k++) t += x[k] * (nodes[k].a - seed.a); return t; }

    /** share of the capture flow at its mass number that goes through each node (time exposure, per seed) */
    function flowShare(x, R) {
      const byA = new Map();
      for (let k = 0; k < nodes.length; k++) {
        const f = x[k] * R[k].cap;
        byA.set(nodes[k].a, (byA.get(nodes[k].a) || 0) + f);
      }
      return nodes.map((u, k) => { const t = byA.get(u.a); return t ? x[k] * R[k].cap / t : 0; });
    }

    /**
     * Fit the seeds G (per 1e6 Si) and the mean exposure tau0 to the comparison nuclides in `set`
     * (array of nuclides): least squares on ln(calculated / solar). `base` is an abundance already there.
     */
    function fit(p, set, lo, hi, base) {
      const R = rates(p);
      function score(tau0) {
        const y = settled(timeExposure(p, tau0, R));
        // G: one-dimensional search on the log, because of `base`
        const f = g => { let s = 0; for (const u of set) { const m = (base ? base[u.i] : 0) + g * y[u.i]; s += Math.log(Math.max(m, 1e-300) / u.solar) ** 2; } return s; };
        const g = golden(lg => f(Math.exp(lg)), Math.log(1e-3), Math.log(1e6));
        return { tau0, G: Math.exp(g.x), chi: g.y, y };
      }
      const best = golden(lt => score(Math.exp(lt)).chi, Math.log(lo), Math.log(hi));
      const r = score(Math.exp(best.x));
      r.rms = Math.sqrt(r.chi / set.length);
      return r;
    }
    function golden(f, a, b) {
      const g = (Math.sqrt(5) - 1) / 2;
      let c = b - g * (b - a), d = a + g * (b - a), fc = f(c), fd = f(d);
      for (let i = 0; i < 60; i++) {
        if (fc < fd) { b = d; d = c; fd = fc; c = b - g * (b - a); fc = f(c); }
        else { a = c; c = d; fc = fd; d = a + g * (b - a); fd = f(d); }
      }
      return fc < fd ? { x: c, y: fc } : { x: d, y: fd };
    }

    /** One nucleus by chance. Calls on(step) for each stay: {u, dwell (in tau), kind of the step that ends it}. */
    function walk(p, rng, on, limit, R) {
      R = R || rates(p);
      let k = seed.k, tau = 0;
      for (let n = 0; n < (limit || 5000); n++) {
        const r = R[k];
        if (!r.tot) { on({ u: nodes[k], dwell: Infinity, kind: null, tau }); return; }
        const dwell = -Math.log(1 - rng()) / r.tot;
        let pick = rng() * r.tot, w = r.ways[0];
        for (const c of r.ways) { w = c; pick -= c.w; if (pick <= 0) break; }
        if (on({ u: nodes[k], dwell, kind: w.kind, tau, to: nodes[w.to] }) === false) return;
        tau += dwell; k = w.to;
      }
    }

    function mulberry(a) {
      return function () {
        a |= 0; a = a + 0x6D2B79F5 | 0;
        let t = Math.imul(a ^ a >>> 15, 1 | a);
        t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
        return ((t ^ t >>> 14) >>> 0) / 4294967296;
      };
    }

    // ---- words and numbers
    function sig(x, n) {
      if (x === 0) return '0';
      if (!isFinite(x)) return '∞';
      n = n || 3;
      const e = Math.floor(Math.log10(Math.abs(x)));
      if (e < -4 || e >= 6) {
        const m = (x / Math.pow(10, e)).toFixed(n - 1);
        return m + ' × 10' + sup(e);
      }
      const d = Math.max(0, n - 1 - e);
      return Number(x.toFixed(d)).toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: d });
    }
    function sup(n) { return String(n).replace(/[-0-9]/g, c => '⁻⁰¹²³⁴⁵⁶⁷⁸⁹'['-0123456789'.indexOf(c)]); }
    function years(y) {
      if (!isFinite(y)) return 'for ever';
      if (y >= 1e9) return sig(y / 1e9) + ' billion years';
      if (y >= 1e6) return sig(y / 1e6) + ' million years';
      if (y >= 1) return sig(y) + (y === 1 ? ' year' : ' years');
      const d = y * 365.25;
      if (d >= 1) return sig(d) + ' days';
      const h = d * 24;
      if (h >= 1) return sig(h) + ' hours';
      const s = h * 3600;
      if (s >= 60) return sig(s / 60) + ' minutes';
      return sig(s) + ' s';
    }
    function name(u) { return sup(u.a) + u.el; }

    return {
      D, KT, nuc, nodes, natural, seed, get, find, order, vT, yearsPerTau, sigma, rates, visits, scaleTo, rms, timeExposure, snapshots,
      settled, asIs, captures, flowShare, comparison, mixture, fit, walk, mulberry, sig, sup, years, name, YEAR,
    };
  }

  if (typeof module !== 'undefined' && module.exports) module.exports = make;
  else root.SP = make(root.SP_DATA);
})(typeof window !== 'undefined' ? window : globalThis);
