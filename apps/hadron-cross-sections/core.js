/* Hadron Cross Sections: what the page works out from the measured points (window.HXS in the page, module.exports
   under node). Nothing here changes a measurement: it groups them, changes the variable they are drawn against,
   finds the one nearest a place, and turns a cross section into an area and a mean free path. Apart from the
   measurements, and kept apart from them, it calculates the total and the inelastic cross section of a beam on a
   nucleus (glauber, calculated). */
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
  // The calculation as series like the measured ones, a point at each round momentum; `calc` marks them, and at(p)
  // gives the point at any momentum in range.
  const ROUND = [5, 6, 7, 8, 10, 12, 15, 20, 25, 30, 40, 50, 60, 70, 80, 100, 120, 150, 200, 250, 300, 400, 500, 600, 700, 800, 1000];
  function calculated(sym) {
    const out = [];
    for (const beam of BEAMS) {
      const G = glauber(beam, sym);
      if (!G) continue;
      for (const kind of ['total', 'inelastic']) {
        const at = p => p >= G.from && p <= G.to ? { p, lo: p, hi: p, s: G.at(p)[kind], up: 0, dn: 0, stat: null, syst: null, ref: 'Calculated here, not measured', note: null, source: 'calculated', given: 'p' } : null;
        out.push({ beam, kind, word: `calculated ${kind}`, key: `${beam}|${kind}|calculated`, calc: true, at, points: ROUND.map(at).filter(Boolean) });
      }
    }
    return out;
  }

  // ---- a cross section as a size ----
  const area = mb => mb / 10;                                   // fm²: a millibarn is a tenth of a square femtometre
  const radius = mb => Math.sqrt(area(mb) / Math.PI);           // fm, of the disc with that area
  // how far, in cm, a particle goes on average between such collisions in the target's material; null where the
  // target has none here
  function free(sym, mb) {
    const t = target(sym);
    return t && t.density ? t.weight / (NA * t.density * mb * MB) : null;
  }

  // the point of a series nearest x (in the variable `to` gives), if it is within the factor `within` of it
  function near(points, to, x, within) {
    let best = null, far = Math.log(within);
    for (const q of points) {
      const d = Math.abs(Math.log(to(q.p) / x));
      if (d <= far) { far = d; best = q; }
    }
    return best;
  }

  return { data: D, KINDS, BEAMS, beams: D.beams, nucleons: D.nucleons, target, targetsOf, series, across, kinetic, momentum, rootS, momentumAt, fit, optical, glauber, calculated, area, radius, free, near };
  }

  if (typeof module !== 'undefined' && module.exports) module.exports = make;
  else root.HXS = make(root.HXS_DATA);
})(typeof window !== 'undefined' ? window : globalThis);
