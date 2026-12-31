/* Neutron Captures: what a detector sees of whole captures. Each is drawn with all its γ rays, they are followed through a cylinder
   by Detector Response's transport (window.RESPONSE), and what they leave is one signal. The captures lie evenly in the detector.
   A target that is itself a detector is followed in its own material, another one as if spread thinly through one. */
(root => {
  'use strict';
  const K = root.CAPTURES, { load, capture } = root.CASCADE;
  const BIN = 0.01, BINS = 1400;                             // MeV: the raw sums are kept this fine and spread at the drawing
  // the materials that are detectors, the usual ones first: width and height in cm and σ at 1 MeV in %, to begin with.
  // Water's σ is near Super-Kamiokande's for electrons of 5 to 10 MeV (arXiv:2312.12907)
  const MEDIA = { argon_liquid: [200, 5], scintillator_LAB: [400, 5], scintillator_LAB_Gd: [400, 5], scintillator_LAB_Te: [400, 5], scintillator_dodecane: [400, 6], polyvinyltoluene: [100, 7], water_liquid: [1000, 40], water_Gd_003: [1000, 40], water_Gd_01: [1000, 40], deuterium_dioxide_liquid: [1000, 40],
    xenon_liquid_Xe: [100, 2], sodium_iodide_NaI: [7.62, 2.4], cesium_iodide_CsI: [7.62, 2.4], bismuth_germanate_BGO: [7.62, 4], lanthanum_bromide: [7.62, 1], barium_fluoride: [7.62, 4], germanium_Ge: [6, 0.08] };
  // what another target can be spread through
  const HOSTS = ['scintillator_LAB', 'water_liquid', 'argon_liquid', 'xenon_liquid_Xe', 'sodium_iodide_NaI', 'germanium_Ge'];
  const spec = (id, size, sigma) => ({ id, size: size || MEDIA[id][0], sigma: sigma || MEDIA[id][1] });
  // the detector of a sample: {id, own: whether the sample is it}. One element or nuclide of argon, xenon or germanium is its liquid or crystal
  function suits(s) {
    if (MEDIA[s.key]) return { id: s.key, own: true };
    const only = s.one ? s.one.id.replace(/^\d+/, '') : s.comps.length === 1 && s.comps[0].atoms.size === 1 ? [...s.comps[0].atoms.keys()][0] : '', own = { Ar: 'argon_liquid', Xe: 'xenon_liquid_Xe', Ge: 'germanium_Ge' }[only];
    if (own) return { id: own, own: true };
    const main = s.one ? [] : [...s.comps].sort((a, b) => b.parts - a.parts)[0].atoms, at = k => main.get?.(k) || 0;
    return { id: main.size === 2 && at('H') + at('D') === 2 && at('O') === 1 ? 'water_liquid' : 'scintillator_LAB', own: false };
  }

  /* Water sees an electron by its Cherenkov light, and nothing of one under 0.26 MeV. The light on its way to rest is
     ∫ (1 − 1/β²n²) dE / (dE/dx), with the loss by collisions of ICRU Report 37 and the radiative one as T Z / 800 of it. The energy
     seen of a capture is that of the one electron with as much light, so what is common to all, as the light per cm, drops out. */
  const ME = 0.51099895, WATER = { n: 1.34, I: 78e-6, Z: 7.4 }, STEP = 0.01, LIGHT = [0];
  for (let i = 1; i <= BINS + 200; i++) { const T = (i - 0.5) * STEP, g = 1 + T / ME, b2 = 1 - 1 / g / g, y = 1 - 1 / (b2 * WATER.n ** 2), loss = (Math.log((T / WATER.I) ** 2 * (1 + g) / 2) + (1 + T * T / ME / ME / 8 - (2 * g - 1) * Math.LN2) / g / g) / b2 * (1 + T * WATER.Z / 800); LIGHT.push(LIGHT[i - 1] + (y > 0 ? y * STEP / loss : 0)); }
  const light = T => { const x = Math.min(LIGHT.length - 1.001, T / STEP), i = Math.floor(x); return LIGHT[i] + (x - i) * (LIGHT[i + 1] - LIGHT[i]); };
  const alike = L => { if (!(L > 0)) return 0; const i = Math.min(LIGHT.length - 1, lower(LIGHT, L)); return STEP * (i - 1 + (L - LIGHT[i - 1]) / (LIGHT[i] - LIGHT[i - 1])); };
  function random(seed) { let x = seed; return () => { x = x + 0x6D2B79F5 | 0; let r = Math.imul(x ^ x >>> 15, 1 | x); r = r + Math.imul(r ^ r >>> 7, 61 | r) ^ r; return ((r ^ r >>> 14) >>> 0) / 4294967296; }; }      // mulberry32

  /* The γ rays of one capture, as [MeV, 1 for a γ ray or 0 for a conversion electron]. Gadolinium's are drawn by the model of
     tools/continuum.py. Where the listed first γ rays cover 80 captures in 100 or more, a walk down the level scheme.
     Elsewhere lines of the list are drawn by their intensity until the energy of a capture is used up, as in Detector Response. */
  const kept = new Map();
  function source(t, fetchEvents) {
    if (!kept.has(t.id)) kept.set(t.id, (async () => {
      if (K.CONTINUUM[t.id]) { const all = await fetchEvents(t.id); return { how: 'model', draw: R => all[Math.floor(R() * all.length)].map(e => [Math.abs(e) / 1000, e > 0 ? 1 : 0]) }; }
      if (!t.use.length) return null;
      const d = t.use[0], sn = d.sn / 1000; await load(d); const s = K.scheme(d);
      if (s.cap >= 0 && s.gs >= 0 && d.scale !== 'none' && d.first >= 80) return { how: 'scheme', draw: R => { const c = capture(s, R), out = c.steps.map(q => [q.t.E / 1000, q.kind === 'gamma' ? 1 : 0]), left = sn - out.reduce((a, q) => a + q[0], 0); if (left > 0.03) out.push([left, 1]); return out; } };
      const E = [], cum = []; let sum = 0; for (const x of t.use) for (let j = 0; j < x.n; j++) if (x.I[j] > 0) { E.push(x.E[j] / 1000); cum.push(sum += x.I[j] / x.imax); }
      return { how: 'list', draw: R => { const out = []; let left = sn; for (let n = 0; n < 40 && left > 0.05; n++) { const u = R() * sum; let lo = 0, hi = cum.length - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (cum[m] > u) hi = m; else lo = m + 1; } if (E[lo] <= left) { out.push([E[lo], 1]); left -= E[lo]; } } if (left > 0.001) out.push([left, 1]); return out; } };
    })().catch(e => { kept.delete(t.id); throw e; }));
    return kept.get(t.id);
  }

  // rows: [{t, share}] of a sample; spec: {id of a material, size in cm, sigma in % at 1 MeV}. Gives run(n) to follow n more captures
  async function setup(X, rows, spec, fetchEvents) {
    const some = rows.filter(r => r.share > 1e-3), list = (await Promise.all(some.map(async r => ({ ...r, source: await source(r.t, fetchEvents) })))), have = list.filter(r => r.source), known = have.reduce((a, r) => a + r.share, 0);
    const m = K.MATERIALS.find(q => q[0] === spec.id), water = /^(water|deuterium)/.test(spec.id), g = { r: spec.size / 2, h: spec.size / 2, mat: await X.SHIELD.compile({ name: m[1], rho: m[3], f: m[4].map(([s, w, a]) => `${a ? `[${a}]` : ''}${s} ${w.toFixed(6)}`).join(' + ') }) }, R = random(11);
    const hist = have.map(() => new Float64Array(BINS)), out = { rows: have, bare: list.filter(r => !r.source), known, n: 0, hist, whole: have.map(() => 0), g, water };
    out.run = n => {
      for (let q = 0; q < n && have.length; q++) {
        let u = R() * known, i = 0; while (i < have.length - 1 && (u -= have[i].share) >= 0) i++;
        let x, y; do { x = 2 * R() - 1; y = 2 * R() - 1; } while (x * x + y * y >= 1);
        const p = [x * g.r, y * g.r, (2 * R() - 1) * g.h], left = []; let sum = 0, all = 0;
        for (const [e, photon] of have[i].source.draw(R)) { all += e; if (photon) X.photon(g, e, p, X.isotropic(R), 0, R, left); else left.push({ e }); }
        for (const d of left) sum += d.e || 0;
        if (sum > 0.98 * all) out.whole[i]++;
        if (water) sum = alike(left.reduce((a, d) => a + (d.two ? light(d.two[0]) + light(d.two[1]) : light(d.e || 0)), 0));
        hist[i][Math.min(BINS - 1, Math.floor(sum / BIN))]++; out.n++;
      }
    };
    // captures per 100 of the sample and `wide` MeV, at the energies asked for, with the detector's resolution
    out.seen = (i, at, wide) => {
      const f = at.map(() => 0), h = hist[i], scale = 100 * known / Math.max(1, out.n) * wide;
      for (let b = 2; b < BINS; b++) if (h[b]) { const e = (b + 0.5) * BIN, s = Math.max(0.006, spec.sigma / 100 * Math.sqrt(e)), k = h[b] * scale / s / 2.5066283; for (let j = lower(at, e - 4.5 * s); j < at.length && at[j] < e + 4.5 * s; j++) f[j] += k * Math.exp(-(((at[j] - e) / s) ** 2) / 2); }
      return f;
    };
    return out;
  }
  function lower(a, x) { let lo = 0, hi = a.length; while (lo < hi) { const m = (lo + hi) >> 1; if (a[m] < x) lo = m + 1; else hi = m; } return lo; }
  root.SUMMED = { setup, source, suits, spec, random, light, alike, MEDIA, HOSTS };
})(typeof window !== 'undefined' ? window : globalThis);
