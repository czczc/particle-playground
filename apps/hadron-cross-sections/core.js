/* Hadron Cross Sections: what the page works out from the measured points (window.HXS in the page, module.exports
   under node). Nothing here changes a measurement: it groups them, changes the variable they are drawn against and
   turns a cross section into a mean free path. Apart from the measurements, and kept apart from them, it works out a
   running mean through them (ridge), the total and the inelastic cross section of a beam on a nucleus (glauber) with
   how opaque the nucleus is at each distance from its centre (veil), and how likely a pion is to interact in argon
   while it slows down (slowing). */
(function (root) {
  'use strict';
  function make(D) {
  const NA = 6.02214076e23;               // per mole
  const MB = 1e-27;                       // cm² in a millibarn
  const KINDS = ['total', 'elastic', 'inelastic', 'part'];
  const BEAMS = Object.keys(D.beams);     // in the order the page lists them
  const target = sym => D.targets.find(t => t.sym === sym);

  // ---- kinematics, in GeV: a beam of mass m and momentum p on a target at rest ----
  const kinetic = (p, m) => Math.hypot(p, m) - m;
  const momentum = (t, m) => Math.sqrt(t * t + 2 * t * m);
  const rootS = (p, m, mt) => Math.sqrt(m * m + mt * mt + 2 * mt * Math.hypot(p, m));
  function momentumAt(w, m, mt) {         // the beam momentum that gives the centre-of-mass energy w
    const e = (w * w - m * m - mt * mt) / (2 * mt);
    return e > m ? Math.sqrt(e * e - m * m) : 0;
  }
  // what a point is drawn against: p (GeV/c), T (kinetic energy, GeV) or w (centre-of-mass energy, GeV; a nucleon
  // or deuteron target only)
  function across(axis, beam, sym) {
    const m = D.beams[beam].mass, mt = D.nucleons[sym];
    if (axis === 'T') return { to: p => kinetic(p, m), from: t => momentum(t, m) };
    if (axis === 'w') return { to: p => rootS(p, m, mt), from: w => momentumAt(w, m, mt) };
    return { to: p => p, from: p => p };
  }

  // ---- the measurements of one target, as series: one for each beam and each thing counted ----
  // a series: {beam, kind, word, key, points}, a point: {p, lo, hi, s, up, dn, stat, syst, ref, note, source}
  function series(sym) {
    const out = new Map();
    for (const set of D.data) {
      if (set.target !== sym) continue;
      const key = `${set.beam}|${set.kind}|${set.word}`;
      if (!out.has(key)) out.set(key, { beam: set.beam, kind: set.kind, word: set.word, key, points: [] });
      for (const r of set.points) out.get(key).points.push({
        p: r[0], lo: r[1], hi: r[2], s: r[3], up: r[4], dn: r[5], stat: r[6] === null ? null : [r[6], r[7]], syst: r[8] === null ? null : [r[8], r[9]],
        ref: set.refs[r[10]], note: set.note, source: set.source, given: set.given,
      });
    }
    const list = [...out.values()];
    for (const s of list) s.points.sort((a, b) => a.p - b.p);
    return list.sort((a, b) => BEAMS.indexOf(a.beam) - BEAMS.indexOf(b.beam) || KINDS.indexOf(a.kind) - KINDS.indexOf(b.kind) || (a.word < b.word ? -1 : 1));
  }
  const targetsOf = () => D.targets.map(t => ({ ...t, beams: BEAMS.filter(b => D.data.some(s => s.target === t.sym && s.beam === b)) }));

  // ---- the PDG's fit of 2016 to a total cross section, in mb, where it has one: {from, at(p)} ----
  function fit(beam, sym) {
    // a neutron on a proton is, by isospin, a proton on a neutron, and the fit has it in that row
    const F = D.fit, who = F.beams[beam], row = who && F.rows[beam === 'n' && sym === 'p' ? 'N/n' : `${who[0]}/${sym}`];
    if (!row) return null;
    const m = D.beams[beam].mass, mt = D.nucleons[sym], sm = (m + mt + F.M) ** 2, h = F.H * (sym === 'd' ? F.lambda : 1);
    const [P, R1, R2] = row;
    return {
      from: momentumAt(F.from, m, mt),
      at(p) { const x = rootS(p, m, mt) ** 2 / sm; return h * Math.log(x) ** 2 + P + R1 * x ** -F.eta1 + who[1] * R2 * x ** -F.eta2; },
    };
  }

  // ---- a calculated cross section on a nucleus: Glauber's optical limit ----
  // The beam goes straight through a nucleus of A nucleons spread with the density rho(r), meeting each with the
  // mean total cross section sN it has on a nucleon. With T(b) = the integral of rho along the line at the distance
  // b from the centre (nucleons per fm²):
  //   inelastic = ∫ d²b [1 − exp(−sN T(b))]            every collision but elastic scattering off the whole nucleus
  //   total     = 2 ∫ d²b [1 − exp(−sN T(b) / 2)]      the forward amplitude taken as imaginary
  // rho has the measured rms charge radius of the element's most abundant isotope, the same for protons and
  // neutrons, and the shape D.glauber names: to oxygen the oscillator shell model's (1 + α r²/a²) exp(−r²/a²) with
  // α = (Z − 2)/3, above it a Fermi shape 1/(1 + exp((r − c)/d)) whose surface is D.glauber.surface fm thick from
  // 90% to 10%, so d = surface / (4 ln 3). The atomic weight stands for A.
  const STEP = 0.1, REACH = 20;            // fm: the grid of r, b and z, and how far out it goes
  const mids = Array.from({ length: Math.round(REACH / STEP) }, (_, i) => (i + 0.5) * STEP);
  const thick = new Map();
  function thickness(t) {                  // T at each b of `mids`, per fm²
    if (thick.has(t.sym)) return thick.get(t.sym);
    const G = D.glauber, rms = r => { let n = 0, m = 0; for (const x of mids) { const w = x * x * r(x); n += w; m += w * x * x; } return Math.sqrt(m / n); };
    let shape;
    if (t.z <= G.oscillator) {
      const al = (t.z - 2) / 3, a = t.radius / Math.sqrt(1.5 * (2 + 5 * al) / (2 + 3 * al));
      shape = r => (1 + al * (r / a) ** 2) * Math.exp(-((r / a) ** 2));
    } else {
      const d = G.surface / (4 * Math.log(3)), fermi = c => r => 1 / (1 + Math.exp((r - c) / d));
      let lo = 0, hi = REACH / 2;          // the half-density radius c that gives the measured rms radius
      for (let i = 0; i < 50; i++) { const c = (lo + hi) / 2; if (rms(fermi(c)) < t.radius) lo = c; else hi = c; }
      shape = fermi((lo + hi) / 2);
    }
    const line = mids.map(b => mids.reduce((sum, z) => sum + shape(Math.hypot(b, z)), 0));
    const k = t.weight / line.reduce((sum, v, i) => sum + 2 * Math.PI * mids[i] * STEP * v, 0);      // over all b it holds the A nucleons
    const T = line.map(v => k * v);
    thick.set(t.sym, T);
    return T;
  }
  // the two integrals over b for a cross section of `mb` on a nucleon: {total, inelastic} in mb
  function optical(sym, mb) {
    const T = thickness(target(sym)), sN = mb / 10;       // fm²
    let total = 0, inelastic = 0;
    mids.forEach((b, i) => { const ring = 2 * Math.PI * b * STEP; total += ring * 2 * (1 - Math.exp(-sN * T[i] / 2)); inelastic += ring * (1 - Math.exp(-sN * T[i])); });
    return { total: 10 * total, inelastic: 10 * inelastic };
  }
  // The beam's total cross section on a proton and on a neutron, from the PDG's fit. The fit has no row for a pion on
  // a neutron, which by isospin is the other pion on a proton, nor for a neutron on a neutron, which is a proton on a
  // proton. For Λ and Σ⁻ it has not both, and nothing is calculated.
  function onNucleons(beam) {
    const other = { 'pi+': 'pi-', 'pi-': 'pi+' }[beam];
    const p = fit(beam, 'p'), n = other ? fit(other, 'p') : beam === 'n' ? fit('p', 'p') : fit(beam, 'n');
    return p && n ? [p, n] : null;
  }
  // {from, to (GeV/c), at(p) -> {nucleon, total, inelastic} in mb}, or null where there is no calculation: on a
  // nucleon or the deuteron, and for a beam the fit does not cover. Below sqrt(s) = 5 GeV on a nucleon (12 to 13
  // GeV/c) the fit is used outside the range it was fitted in.
  function glauber(beam, sym) {
    const t = target(sym), on = t && t.radius ? onNucleons(beam) : null;
    if (!on) return null;
    const protons = t.z / t.weight;
    return {
      from: D.glauber.from, to: D.glauber.to,
      at(p) { const nucleon = protons * on[0].at(p) + (1 - protons) * on[1].at(p); return { nucleon, ...optical(sym, nucleon) }; },
    };
  }
  // how opaque a nucleus is to a beam with `mb` on a nucleon: the chance of an inelastic collision at each distance b
  // (fm) from its centre, [[b, 1 − exp(−sN T(b))], ...]
  const veil = (sym, mb) => { const T = thickness(target(sym)); return mids.map((b, i) => [b, 1 - Math.exp(-mb / 10 * T[i])]); };

  // ---- a cross section as a length ----

  // how far, in cm, a particle goes on average between such collisions in the target's material; null where the
  // target has none here
  function free(sym, mb) {
    const t = target(sym);
    return t && t.density ? t.weight / (NA * t.density * mb * MB) : null;
  }

  // ---- a running mean through measured points ----

  // The mean at each of `at` of points {x, s, up, dn}, in the order of x: the straight line through the points around
  // it, each weighted by its error (3% of the value besides) and by a Gaussian of its distance, whose width is a share
  // of the distance to the sixth nearest point and at least `least`. NaN beyond the points, and where the two points on
  // either side are further apart than gap(x): where nothing was measured there is no mean.
  function ridge(points, at, least, gap) {
    if (points.length < 4) return at.map(() => NaN);
    const w = points.map(p => 1 / (Math.max(p.up, p.dn) ** 2 + (0.03 * p.s) ** 2)), last = points.at(-1).x;
    return at.map(x => {
      if (x < points[0].x || x > last) return NaN;
      const next = points.findIndex(p => p.x >= x);
      if (next > 0 && points[next].x - points[next - 1].x > gap(x)) return NaN;
      const far = points.map(p => Math.abs(p.x - x)).sort((a, b) => a - b), h = Math.max(least, 0.55 * far[Math.min(5, far.length - 1)]);
      let n = 0, nx = 0, nxx = 0, ns = 0, nxs = 0;
      points.forEach((p, i) => {
        const d = p.x - x, z = d / h;
        if (Math.abs(z) > 3.5) return;
        const k = w[i] * Math.exp(-z * z / 2);
        n += k; nx += k * d; nxx += k * d * d; ns += k * p.s; nxs += k * d * p.s;
      });
      const det = n * nxx - nx * nx;
      return Math.max(0, det > 1e-12 * n * nxx ? (ns * nxx - nx * nxs) / det : ns / n);
    });
  }

  // ---- a slow pion in argon ----

  // The chance that a π⁻ scatters or interacts in liquid argon while it slows down to the lowest energy LArIAT measured
  // its total hadronic cross section at. `loss` gives its mean energy loss in MeV cm²/g at a kinetic energy in MeV.
  // LArIAT's bins, the two beam tunes averaged by their errors where both have one: [{T (MeV), cm, chance, error}],
  // at the edges of the bins, the error taken as common to all of them.
  function slowing(loss) {
    const ar = target('Ar'), m = D.beams['pi-'].mass, bins = new Map();
    for (const s of series('Ar')) if (s.beam === 'pi-' && s.kind === 'total') for (const q of s.points) {
      const lo = Math.round(1000 * kinetic(q.lo, m)), hi = Math.round(1000 * kinetic(q.hi, m)), e = (q.up + q.dn) / 2;
      if (!bins.has(lo)) bins.set(lo, { lo, hi, w: 0, s: 0 });
      const b = bins.get(lo);
      b.w += 1 / e ** 2; b.s += q.s / e ** 2;
    }
    const list = [...bins.values()].sort((a, b) => a.lo - b.lo), out = [{ T: list[0].lo, cm: 0, chance: 0, error: 0 }], per = NA * ar.density / ar.weight * MB;
    let cm = 0, met = 0, off = 0;
    for (const b of list) {
      const step = (b.hi - b.lo) / 20;
      for (let i = 0; i < 20; i++) {
        const dx = step / (loss(b.lo + (i + 0.5) * step) * ar.density);
        cm += dx; met += per * b.s / b.w * dx; off += per / Math.sqrt(b.w) * dx;
      }
      out.push({ T: b.hi, cm, chance: 1 - Math.exp(-met), error: off * Math.exp(-met) });
    }
    return out;
  }

  return { data: D, KINDS, BEAMS, beams: D.beams, nucleons: D.nucleons, target, targetsOf, series, across, kinetic, momentum, rootS, momentumAt, fit, optical, glauber, veil, free, ridge, slowing };
  }

  if (typeof module !== 'undefined' && module.exports) module.exports = make;
  else root.HXS = make(root.HXS_DATA);
})(typeof window !== 'undefined' ? window : globalThis);
