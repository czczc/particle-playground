/* Neutron Captures: what is not drawing. It stands on the two cores of Capture Skyline, loaded before it: window.CORE has CapGam's
   datasets, window.CASCADE the level schemes. Here: samples as typed, which datasets
   count per capture, the lines of a sample, what comes in one capture with a γ ray, and which targets fit some peaks. */
(root => {
  'use strict';
  const { C, DS, byTarget, sup, elMass, speakers, lowerBound } = root.CORE, { mat: MATERIALS, sigma: SIGMA, cc: CONVERSION, continuum: CONTINUUM, sn: SEPARATION } = root.CAPTURE_DATA;
  const Z = Object.fromEntries(Object.entries(C.sym).map(([z, s]) => [s, +z])), name = (z, a) => sup(a) + (z === 1 ? 'H' : C.sym[z] || C.el[z][0]), plain = (z, a) => a + (z === 1 ? 'H' : C.sym[z] || C.el[z][0]);

  /* ---- which intensities are per 100 captures ----
     A capture gives out the neutron separation energy, and its first γ ray leaves the capture state. So a dataset with ENSDF's
     normalization is not believed where its lines carry over 1.2 times that energy, and one without is taken to be per 100
     captures where its lines carry 0.9 to 1.12 of it and its first γ rays come to 85 to 112 in 100. */
  // ¹⁵⁵Gd's intensities are relative in ENSDF. The IAEA's table for prompt γ activation analysis has cross sections for two of its lines,
  // in barns per atom of the natural element, which set the scale: [keV, b, uncertainty]
  const MEASURED = { '155Gd': [[88.967, 1380, 40], [199.213, 2020, 60]] };
  for (const d of DS) {
    const set = d.nr == null && MEASURED[plain(d.z, d.a)];
    if (set) { let up = 0, down = 0; for (const [E, b, u] of set) { const j = root.CORE.nearestLine(d, E, 0.3), f = 100 * b / d.ab / d.xs[0] / d.I[j], w = (b / u) ** 2 / f / f; up += w * f; down += w; } d.I = d.I.map(i => i == null ? null : i * up / down); d.imax *= up / down; d.measured = up / down; }
    let e = 0, first = 0;
    for (let j = 0; j < d.n; j++) { const i = d.I[j] || 0; e += d.E[j] * i / 100; if (d.P[j] === '1') first += i; }
    d.carries = e / d.sn; d.first = first;
    d.scale = d.measured ? 'measured' : d.nr != null ? (d.carries <= 1.2 ? 'listed' : 'none') : d.carries > 0.9 && d.carries < 1.12 && first > 85 && first < 112 ? 'found' : 'none';
  }
  const TARGETS = [...byTarget.keys()].sort((a, b) => a - b).map(id => { const z = Math.floor(id / 1000), a = id % 1000, sp = speakers(z, a); return { z, a, id: plain(z, a), name: name(z, a), use: sp.use, xs: sp.all.find(d => d.xs)?.xs[0] ?? null, counts: sp.use.every(d => d.scale !== 'none') }; });
  const target = Object.fromEntries(TARGETS.map(t => [t.id, t]));
  // what CapGam has no cross section for has the library's, and an isotope it does not have at all stands without lines
  for (const [z, iso] of Object.entries(C.nat)) for (const [a] of iso) { const id = plain(+z, a), t = target[id] ??= { z: +z, a, id, name: name(+z, a), use: [], xs: null, counts: false }; if (t.xs === null && SIGMA[id]) { t.xs = SIGMA[id]; t.library = true; } }
  const ABSORB = { '3He': 'He', '6Li': 'Li', '10B': 'B', '14N': 'N', '235U': 'U' };          // these take thermal neutrons without a capture

  /* ---- a sample: a nuclide (40Ar), a material by name, a formula, or formulas and elements by mass (H2O 99.9 Gd 0.1) ---- */
  const byName = {};
  const add = m => { byName[m[0].toLowerCase()] = m; byName[m[1].toLowerCase()] ??= m; };
  MATERIALS.forEach(add);
  function atoms(f) {
    let i = 0;
    const read = () => { const out = {}; while (i < f.length && f[i] !== ')') { let part, m; if (f[i] === '(') { i++; part = read(); if (!part || f[i] !== ')') return null; i++; } else { m = f.slice(i).match(/^[A-Z][a-z]?/); if (m && !Z[m[0]] && m[0] !== 'D') m = [m[0][0]]; if (!m || !Z[m[0]] && m[0] !== 'D') return null; i += m[0].length; part = { [m[0]]: 1 }; } m = f.slice(i).match(/^\d+(\.\d+)?/); if (m) i += m[0].length; for (const s in part) out[s] = (out[s] || 0) + part[s] * (m ? +m[0] : 1); } return out; };
    const out = read();
    return out && i === f.length && Object.keys(out).length ? new Map(Object.entries(out)) : null;
  }
  function sample(text) {
    const t = text.trim(), m = byName[t.toLowerCase()], n = t.match(/^(\d{1,3})([A-Z][a-z]?)$/) || t.match(/^([A-Z][a-z]?)-(\d{1,3})$/)?.map((x, i, all) => i ? all[3 - i] : x);
    if (m) return { name: m[1], key: m[0], comps: m[4].map(([s, w, only]) => ({ atoms: new Map([[only === 2 && s === 'H' ? 'D' : s, 1]]), parts: w })) };
    if (n) return target[n[1] + n[2]]?.use.length ? { name: n[1] + n[2], key: n[1] + n[2], one: target[n[1] + n[2]] } : null;
    const words = t.replace(/%/g, ' ').split(/[\s,;+]+/).filter(Boolean), comps = [];
    for (let i = 0; i < words.length; i++) { const a = atoms(words[i]); if (!a) return null; const w = /^\d*\.?\d+$/.test(words[i + 1] || '') ? +words[++i] : null; comps.push({ atoms: a, parts: w }); }
    if (!comps.length || comps.length > 1 && comps.some(c => !(c.parts > 0))) return null;
    if (comps.length === 1) comps[0].parts = 1;
    return { name: t, key: t, comps };
  }
  // who captures in a sample, and its lines per 100 captures of it, the strongest first: {rows: [{t, share}], lines: [{t, d, j, E, I, own, first}],
  // left: the rows with relative lines, bare: those with none, others: nuclei that take neutrons without a capture, relative}
  function lines(s) {
    let rows;
    if (s.one) rows = [{ t: s.one, share: 1 }];
    else {
      const moles = {}, heavy = C.nat[1].find(i => i[0] === 2)[2], weigh = x => x === 'D' ? heavy : elMass(Z[x]); let all = 0;
      for (const c of s.comps) { let M = 0; for (const [x, n] of c.atoms) M += n * weigh(x); for (const [x, n] of c.atoms) moles[x] = (moles[x] || 0) + c.parts / M * n; }
      const rate = {}; for (const [x, n] of Object.entries(moles)) for (const [a, ab] of x === 'D' ? [[2, 1]] : C.nat[Z[x]]) { const id = plain(x === 'D' ? 1 : Z[x], a), r = n * ab * (target[id].xs || 0); if (r) { rate[id] = (rate[id] || 0) + r; all += r; } }
      rows = Object.entries(rate).map(([id, r]) => ({ t: target[id], share: r / all })).sort((p, q) => q.share - p.share);
    }
    const others = Object.entries(ABSORB).filter(([id, x]) => s.one ? s.one.id === id : s.comps.some(c => c.atoms.has(x))).map(([id]) => target[id].name);
    const relative = Boolean(s.one && !s.one.counts), out = [];
    for (const { t, share } of rows) if (t.counts || relative) for (const d of t.use) for (let j = 0; j < d.n; j++) if (d.I[j] > 0) { const own = relative ? 100 * d.I[j] / d.imax : d.I[j]; out.push({ t, d, j, E: d.E[j], own, I: own * share, first: d.P[j] === '1' }); }
    return { rows, others, relative, left: relative ? [] : rows.filter(r => r.t.use.length && !r.t.counts && r.share > 0.001), bare: rows.filter(r => !r.t.use.length && r.share > 0.001), lines: out.sort((a, b) => b.I - a.I) };
  }

  // the γ rays that no list has, by the model of tools/continuum.py: photons per 100 captures in bins of `step` keV, of all rows or of one
  function unlisted({ rows, relative }, only) {
    const some = relative ? [] : rows.filter(r => CONTINUUM[r.t.id] && (!only || only === r.t.id)); if (!some.length) return null;
    const step = 1000 * CONTINUUM[some[0].t.id].step, bins = [];
    for (const r of some) CONTINUUM[r.t.id].bins.forEach((n, i) => { bins[i] = (bins[i] || 0) + n * r.share; });
    return { step, bins };
  }

  /* ---- one capture ---- */
  // the scheme of a dataset, with the conversion coefficients it lacks
  function scheme(d) {
    const s = root.CASCADE.scheme(d), more = CONVERSION[d.file];
    if (more && !s.filled) { for (const [i, cc] of Object.entries(more)) { const t = s.trans[i]; if (t.cc != null) continue; t.cc = cc; t.w = t.ri == null ? 0 : t.ri * (1 + cc) * t.share; t.photon = 1 / (1 + cc); } for (const l of s.lv) l.wsum = l.out.reduce((a, t) => a + t.w, 0); if (s.cap >= 0) root.CASCADE.flow(s); }
    s.filled = true; return s;
  }
  // the way down that a line of a dataset stands for in its scheme, the one taken most where there are several
  const way = (s, l) => s.trans.filter(t => Math.abs(t.E - l.E) < 0.51 && t.w > 0).sort((a, b) => Math.abs(a.E - l.E) - Math.abs(b.E - l.E) || b.flow - a.flow)[0] || null;
  // from each level reached from a start: the chance to pass it
  function reach(s, from) {
    const memo = s.reach ??= []; if (memo[from]) return memo[from];
    const p = memo[from] = new Float64Array(s.lv.length); p[from] = 1;
    for (const l of s.down ??= s.lv.filter(l => l.e != null).sort((a, b) => b.e - a.e)) if (p[l.k] && l.wsum > 0) for (const t of l.out) if (t.to >= 0 && t.w && s.lv[t.to].e < l.e) p[t.to] += p[l.k] * t.w / l.wsum;
    return p;
  }
  // the γ rays that come in the same capture as one: [{t, chance}], the likeliest first. Those before it need the capture state's own ways
  function together(s, t) {
    const after = t.to >= 0 ? reach(s, t.to) : null, before = s.cap >= 0 ? reach(s, s.cap) : null, passed = before?.[t.from] || 0, out = [];
    for (const u of s.trans) {
      if (u === t || !u.w) continue;
      const odds = u.w / s.lv[u.from].wsum * u.photon, later = after ? after[u.from] * odds : 0;
      const earlier = passed && u.to >= 0 && before[u.from] ? before[u.from] * odds * reach(s, u.to)[t.from] / passed : 0;
      if (later + earlier > 5e-4) out.push({ t: u, chance: later + earlier });
    }
    return out.sort((a, b) => b.chance - a.chance);
  }
  // the chances of 0, 1, 2 ... γ rays in one capture
  function number(s) {
    const N = 16, m = s.lv.map(() => null), up = s.lv.filter(l => l.e != null).sort((a, b) => a.e - b.e);
    for (const l of up) { const p = m[l.k] = new Float64Array(N); if (!(l.wsum > 0) || l.k === s.gs) { p[0] = 1; continue; } for (const t of l.out) if (t.w) { const q = t.to >= 0 && m[t.to] || Float64Array.of(1, ...Array(N - 1).fill(0)), w = t.w / l.wsum; for (let i = 0; i < N; i++) { p[Math.min(N - 1, i + 1)] += w * t.photon * q[i]; p[i] += w * (1 - t.photon) * q[i]; } } }
    return s.cap >= 0 ? m[s.cap] : null;
  }

  /* ---- targets that fit some peaks ----
     Scored by how many of the peaks a target has, how strong its lines there are beside its strongest, and how much of its
     strength between the outermost peaks (and 50 keV beyond) they make up. */
  function fits(peaks, tol, elements) {
    const lo = Math.min(...peaks) - 50, hi = Math.max(...peaks) + 50, out = [];
    for (const t of TARGETS) {
      if (elements && !elements.includes(t.id.replace(/^\d+/, ''))) continue;
      const hit = peaks.map(() => null); let all = 0;
      for (const d of t.use) for (let j = lowerBound(d.E, lo); j < d.n && d.E[j] <= hi; j++) { const r = (d.I[j] || 0) / d.imax; if (!r) continue; all += r; peaks.forEach((E, i) => { if (Math.abs(d.E[j] - E) <= tol && (!hit[i] || r > hit[i].r)) hit[i] = { d, j, E: d.E[j], r }; }); }
      const got = [...new Map(hit.filter(Boolean).map(h => [h.d.k + ':' + h.j, h])).values()], n = hit.filter(Boolean).length; if (!n) continue;
      const sum = got.reduce((a, h) => a + h.r, 0);
      out.push({ t, hit, n, part: sum / all, score: (n / peaks.length) ** 2 * Math.sqrt(sum / all * sum / got.length) });
    }
    return out.sort((a, b) => b.score - a.score);
  }

  /* ---- captures whose whole energy fits a peak ----
     Inside a detector the γ rays of a capture add up to the neutron separation energy, one peak for each isotope. Many are within
     the resolution of a peak, so the order goes by how many captures there would be as well: atoms × cross section, with
     the detector's own atoms as they are and one atom in 10,000 of anything else. An element that fits other peaks too comes earlier. */
  const TRACE = 1e-4;
  function sums(peaks, spread, elements, host) {
    const moles = new Map(); let all = 0; for (const [s, w, only] of host[4]) for (const [a, ab, m] of C.nat[Z[s]]) { if (only && a !== only) continue; const n = w / (only ? m : elMass(Z[s])) * (only ? 1 : ab); moles.set(plain(Z[s], a), n); all += n; }
    const T = Object.values(target).map(t => { const nat = C.nat[t.z]?.find(i => i[0] === t.a), el = t.id.replace(/^\d+/, ''), sn = t.use[0]?.sn ?? SEPARATION[t.id]; return { t, el, sn, ab: nat ? nat[1] : 0, own: moles.has(t.id), rate: (moles.has(t.id) ? moles.get(t.id) / all : TRACE * (nat ? nat[1] : 0)) * (t.xs || 0) }; }).filter(c => c.sn && (!elements || elements.includes(c.el)));
    const near = peaks.map(E => T.map(c => ({ ...c, off: c.sn - E, pull: (c.sn - E) / spread(E) })).filter(c => Math.abs(c.pull) <= 2.5));
    return near.map((L, i) => ({ E: peaks[i], fits: L.map(c => { const also = near.some((M, j) => j !== i && M.some(o => o.el === c.el && o.t !== c.t && o.rate > 0)); return { ...c, also, score: Math.log(c.rate + 1e-12) - c.pull ** 2 / 2 + (also ? 2 : 0) }; }).sort((a, b) => b.score - a.score) }));
  }

  const num = (x, d = 3) => { if (!(x > 0)) return '0'; const e = Math.floor(Math.log10(+x.toPrecision(d))); return e < -3 ? '<0.001' : e > d - 1 ? (+x.toPrecision(d)).toLocaleString('en') : x.toFixed(Math.min(6, d - 1 - e)); };
  root.CAPTURES = { TARGETS, target, MATERIALS, CONTINUUM, add, sample, lines, unlisted, scheme, way, together, number, fits, sums, num };
})(typeof window !== 'undefined' ? window : globalThis);
