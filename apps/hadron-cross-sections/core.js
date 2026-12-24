/* Hadron Cross Sections: what the page works out from the measured points (window.HXS in the page, module.exports
   under node). Nothing here changes a measurement: it groups them, changes the variable they are drawn against,
   finds the one nearest a place, and turns a cross section into an area and a mean free path. */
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

  return { data: D, KINDS, BEAMS, beams: D.beams, nucleons: D.nucleons, target, targetsOf, series, across, kinetic, momentum, rootS, momentumAt, fit, area, radius, free, near };
  }

  if (typeof module !== 'undefined' && module.exports) module.exports = make;
  else root.HXS = make(root.HXS_DATA);
})(typeof window !== 'undefined' ? window : globalThis);
