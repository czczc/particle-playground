// Radioactivity of a sample: what neutrons make of it, what it holds from nature, and what muons make underground. Seconds, becquerel, grams, neutrons
// per cm² and second. No drawing. The page and tools/check.mjs give it the answer of /api/activity/data.
(root => {
  const NA = 6.02214076e23, YEAR = 31557600;
  // what a reaction leaves of the target, in Z and in mass number, and how it is written
  const REACTIONS = { 102: [0, 1, '(n,γ)'], 16: [0, -1, '(n,2n)'], 103: [-1, 0, '(n,p)'], 107: [-2, -3, '(n,α)'], 28: [-1, -1, '(n,np)'], 104: [-1, -1, '(n,d)'], 105: [-1, -2, '(n,t)'], 17: [0, -2, '(n,3n)'], 22: [-2, -4, '(n,nα)'] };
  const UP = '⁰¹²³⁴⁵⁶⁷⁸⁹', raise = s => String(s).replace('-', '⁻').replace(/\d/g, c => UP[c]);

  function core(DATA) {
    const S = DATA.st, by = {};
    for (const m of DATA.mat) { by[m[0].toLowerCase()] = m; by[m[1].toLowerCase()] ??= m; }
    const half = k => S[k]?.[3] || 0, lam = k => half(k) ? Math.LN2 / half(k) : 0;
    const pretty = k => k.replace(/^(\d+)(?:m(\d))?/, (_, a, m) => raise(a) + (m ? 'ᵐ' + (m > 1 ? raise(m) : '') : ''));
    const plain = k => k.replace(/m1/, 'm');

    // ---- a sample: a material by its name, a formula by atoms (Gd2O3), or elements by mass (Fe 70 Cr 20 Ni 10) ----
    const weight = s => { const L = DATA.iso[s][1]; return L.reduce((a, x) => a + x[1] * x[2], 0); };
    function formula(text) {
      let i = 0; const read = () => { const out = {}; while (i < text.length && text[i] !== ')') { let part, m; if (text[i] === '(') { i++; part = read(); if (!part || text[i] !== ')') return null; i++; } else { m = text.slice(i).match(/^[A-Z][a-z]?/); if (m && !DATA.iso[m[0]]) m = [m[0][0]]; if (!m || !DATA.iso[m[0]]) return null; i += m[0].length; part = { [m[0]]: 1 }; } m = text.slice(i).match(/^\d+(\.\d+)?/); if (m) i += m[0].length; for (const s in part) out[s] = (out[s] || 0) + part[s] * (m ? +m[0] : 1); } return out; };
      const out = read(); return out && i === text.length && Object.keys(out).length ? Object.entries(out).map(([s, n]) => [s, n * weight(s)]) : null;
    }
    function sample(text) {
      const t = text.trim(), m = by[t.toLowerCase()]; if (m) { const all = m[4].reduce((a, x) => a + x[1], 0); return { name: m[1], density: m[3], parts: m[4].map(([s, w, ...one]) => [s, w / all, ...one]) }; }
      const words = t.split(/[\s,;]+/).filter(Boolean); let parts = null;
      if (words.length === 1) parts = formula(words[0]);
      else { parts = []; const flat = t.replace(/%/g, ' ').replace(/([A-Za-z])(\d)/g, '$1 $2').split(/[\s,;]+/).filter(Boolean); for (let i = 0; i < flat.length; i += 2) { if (!DATA.iso[flat[i]] || !(+flat[i + 1] >= 0)) return null; parts.push([flat[i], +flat[i + 1]]); } }
      const all = parts && parts.reduce((a, x) => a + x[1], 0); return all > 0 ? { name: t, density: null, parts: parts.map(([s, w]) => [s, w / all]) } : null;
    }
    const isotopes = ([s, w, only]) => { const [z, L] = DATA.iso[s], some = only ? [L.find(x => x[0] === only)].map(x => [x[0], x[1], 1]) : L, W = some.reduce((a, x) => a + x[1] * x[2], 0); return some.map(([A, , ab]) => ({ z, A, name: A + s, atoms: w / W * NA * ab })); };      // atoms a gram

    // ---- irradiation. A flux: [thermal, epithermal per unit of ln E, of the fission spectrum, of 14.1 MeV, of 2.45 MeV] ----
    const dot = (v, flux) => v.reduce((a, x, i) => a + x * (flux[i] || 0), 0) * 1e-24;
    // what is made: [{k, rate in atoms a second, ways: [[isotope, reaction, rate], ...]}, ...], the most first
    function make(parts, grams, flux) {
      const out = {};
      for (const p of parts) for (const i of isotopes(p)) for (const [mt, ...v] of DATA.xs[i.name] || []) {
        const [dz, da, written] = REACTIONS[mt], k = i.A + da + (DATA.sym[i.z + dz] || '?'), rate = i.atoms * grams * dot(v, flux); if (!rate || !half(k)) continue;
        const o = out[k] ??= { k, rate: 0, ways: [] }; o.rate += rate; o.ways.push([i.name, written, rate]);
      }
      for (const o of Object.values(out)) o.ways.sort((a, b) => b[2] - a[2]);
      return Object.values(out).sort((a, b) => b.rate - a.rate);
    }
    // what the rates leave out: the isotope used up the most, and the grams per cm² that halve thermal neutrons
    function limits(parts, flux, on) {
      let used = [0, ''], absorb = 0;
      for (const p of parts) for (const i of isotopes(p)) { const xs = DATA.xs[i.name] || [], gone = 1 - Math.exp(-xs.reduce((a, [, ...v]) => a + dot(v, flux), 0) * on); if (gone > used[0]) used = [gone, i.name]; absorb += i.atoms * xs.reduce((a, x) => a + x[1], 0) * 1e-24; }
      return { used, halves: absorb ? Math.LN2 / absorb : Infinity, fissile: parts.some(p => p[0] === 'U' || p[0] === 'Th') };
    }

    // ---- decay ----
    const nets = {};                                         // the states below a list of heads, parents before daughters
    function net(heads) { const id = heads.join(); if (nets[id]) return nets[id]; const seen = new Set(), order = []; const go = k => { if (seen.has(k) || !S[k]) return; seen.add(k); for (const [c] of S[k][4]) go(c); order.push(k); }; heads.forEach(go); return nets[id] = order.reverse(); }
    // atoms after a time t of atoms at the start and atoms made at a steady rate: the exponential of the decay matrix, by
    // its series over a small step, squared up. All its terms off the diagonal are positive, so nothing cancels.
    function step(order, start, made, t) {
      const m = order.length, N = m + 1, place = Object.fromEntries(order.map((k, i) => [k, i])), L = order.map(lam), k = Math.max(0, Math.ceil(Math.log2(Math.max(1e-300, ...L) * t * 4))), d = t / 2 ** k, zero = () => Array.from({ length: N }, () => new Float64Array(N));
      const A = zero(); order.forEach((s, j) => { A[j][j] = -L[j] * d; for (const [c, f] of S[s][4]) if (place[c] !== undefined) A[place[c]][j] += L[j] * d * f; A[j][m] = (made[j] || 0) * d; });
      const times = (X, Y) => { const Z = zero(); for (let i = 0; i < N; i++) for (let q = 0; q < N; q++) { const x = X[i][q]; if (x) for (let j = 0; j < N; j++) Z[i][j] += x * Y[q][j]; } return Z; };
      let M = zero(), T = zero(); for (let i = 0; i < N; i++) M[i][i] = T[i][i] = 1;
      for (let q = 1; q < 13; q++) { T = times(A, T); for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) M[i][j] += T[i][j] /= q; }
      for (let q = 0; q < k; q++) M = times(M, M);
      return order.map((_, i) => { let s = M[i][m]; for (let j = 0; j < m; j++) s += M[i][j] * (start[j] || 0); return s; });
    }
    // the activity of all states a time t after the beam came on, for a beam that stays on for `on`
    function after(products, on, t) {
      const act = {};
      for (const { k, rate } of products) {
        const o = net([k]), made = o.map(x => x === k ? rate : 0); let n = step(o, [], made, Math.min(t, on)); if (t > on) n = step(o, n, [], t - on);
        o.forEach((x, i) => { const l = lam(x); if (l) act[x] = (act[x] || 0) + l * n[i]; });
      }
      return act;
    }
    // decays of each state per decay of the head in equilibrium, down to but not with the state `until`
    function chain(head, until) {
      const o = net([head]), r = Object.fromEntries(o.map(k => [k, 0])); r[head] = 1;
      for (const k of o) if (lam(k) && k !== until) for (const [c, f] of S[k][4]) if (r[c] !== undefined) r[c] += r[k] * f;
      if (until) { const below = new Set(net([until])); for (const k of below) delete r[k]; }
      return Object.fromEntries(Object.entries(r).filter(([k, v]) => lam(k) && v > 1e-9));
    }
    // photons per 100 decays, with the two of an annihilation
    const photons = k => S[k][6] > 0 ? [...S[k][5], [511, 200 * S[k][6]]].sort((a, b) => b[1] - a[1]) : S[k][5];
    const mass = (s, A) => DATA.iso[s][1].find(x => x[0] === A), share = (s, A) => { const x = mass(s, A); return x[1] * x[2] / weight(s); };
    // becquerel in a gram of the natural element
    const natural = (s, A) => lam(A + s) * NA / mass(s, A)[1] * share(s, A);

    // ---- impurities of detector parts ----
    const UNIT = { U: natural('U', 238) * 1e3 * 1e-12 * 1e3, Th: natural('Th', 232) * 1e3 * 1e-12 * 1e3, K: natural('K', 40) * 1e3 * 1e-9 * 1e3 };        // mBq/kg of ²³⁸U, ²³²Th and ⁴⁰K in a ppt, a ppt and a ppb
    const U5 = natural('U', 235) / natural('U', 238);
    // the γ rays and decays of a becquerel of each kind: {rays: [{E, k, per}], decays}
    const kind = heads => { const rays = [], out = { rays, decays: 0 }; for (const [head, much, until] of heads) for (const [k, f] of Object.entries(chain(head, until))) { out.decays += much * f; for (const [E, I] of photons(k)) rays.push({ E, k, per: much * f * I / 100 }); } return out; };
    const KINDS = { U: kind([['238U', 1, '226Ra'], ['235U', U5]]), Ra: kind([['226Ra', 1]]), Th: kind([['232Th', 1]]), K: kind([['40K', 1]]) }, other = {};
    const kinds = o => ({ ...KINDS, X: other[o] ??= kind([[o, 1]]) });

    // ---- cosmic-ray muons underground ----
    // `window`: the MeV the energy view counts in at first, for ββ decay around its Q value. `area`, m²: where a muon counts for the veto; without one, the cross-section of a sphere of the detector's mass
    const MEDIA = { ls: { name: 'Liquid scintillator', density: 0.86, tonnes: 1000, window: [0.7, 12] }, water: { name: 'Water', density: 1, tonnes: 22500, window: [3.5, 20] }, argon: { name: 'Liquid argon', density: 1.396, tonnes: 10000, window: [5, 20] }, xenon: { name: 'Enriched xenon', density: 2.95, tonnes: 5, area: 100, window: [2.3, 2.6] }, germanium: { name: 'Enriched germanium', density: 5.32, tonnes: 1, area: 100, window: [1.94, 2.14] } };
    const crossing = (medium, tonnes) => MEDIA[medium].area || Math.PI * (3 * tonnes / MEDIA[medium].density / (4 * Math.PI)) ** (2 / 3);
    // under a flat overburden of h km of water: muons per cm² and s, and their mean energy in GeV (Mei and Hime, equations 4 and 9)
    const flat = h => ({ flux: 67.97e-6 * Math.exp(-h / 0.285) + 2.071e-6 * Math.exp(-h / 0.698), energy: 693 * (1 - Math.exp(-0.4 * h)) / 1.77 });
    const TUBE = 3, INSIDE = 0.916;                          // m around a muon's track, and the share of ¹²B KamLAND finds in there
    // what muons make a day, and what is left in a live day by a veto of so many seconds after each muon, in the whole detector or near the track
    function spallation({ medium, tonnes, flux, energy, veto, near, area }) {
      const tube = near && Math.PI * TUBE ** 2 < area, hits = flux * area * 1e4, cut = tube ? INSIDE : 1;
      const rows = Object.entries(DATA.muons[medium]).map(([k, [rate, spread, f, E, power, measured, source, published, other, half, q, kind, neutron]]) => { const s = tonnes / 1000 * flux / f * (energy / E) ** power, made = rate * s; return { k, made, spread: spread && spread * s, left: made * (1 - cut + cut * 2 ** (-veto / half)), measured, source, published, other, half, q, kind, neutron }; });
      return { rows: rows.sort((a, b) => b.made - a.made), hits, tube, live: Math.exp(-(tube ? flux * Math.PI * TUBE ** 2 * 1e4 : hits) * veto) };
    }

    // The energy a decay leaves where nothing escapes, in bins of BIN MeV up to 21 MeV: the β's with its γ rays, and with the two of
    // an annihilation, or (alone) the β's by itself. The β spectra are Detector Response's: phase space, Fermi's function of a point
    // nucleus, and the shape of a unique forbidden decay. {bins: share of the decays in each, none: the share that leaves nothing, as a capture without γ rays}
    const ME = 0.51099895, BIN = 0.02, BINS = 1050, spectra = {};
    function lnGamma(x, y) {                                 // ln|Γ(x + iy)| (Lanczos)
      const C = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5]; let re = 1.000000000190015, im = 0;
      for (let j = 0; j < 6; j++) { const a = x + 1 + j, m = a * a + y * y; re += C[j] * a / m; im -= C[j] * y / m; }
      return (x + 0.5) * Math.log(Math.hypot(x + 5.5, y)) - y * Math.atan2(y, x + 5.5) - (x + 5.5) + 0.5 * Math.log(re * re + im * im) + 0.5 * Math.log(2 * Math.PI) - Math.log(Math.hypot(x, y));
    }
    const SHAPE = [() => 1, (p, q) => p * p + q * q, (p, q) => p ** 4 + 10 / 3 * p * p * q * q + q ** 4, (p, q) => p ** 6 + 7 * p ** 4 * q * q + 7 * p * p * q ** 4 + q ** 6];
    function betas(z) {                                      // the part that is the same for all branches, by the middle of each bin
      const g = Math.sqrt(1 - (z / 137.036) ** 2); return Array.from({ length: BINS }, (_, i) => { const W = (i + 0.5) * BIN + ME, p = Math.sqrt(W * W - ME * ME), y = z / 137.036 * W / p; return [p, W * Math.pow(p, 2 * g - 1) * Math.exp(Math.PI * y + 2 * lnGamma(g, y))]; });
    }
    const common = {};
    function energies(k, alone) {
      const id = k + (alone ? ' β' : ''); if (spectra[id]) return spectra[id];
      const [z, list] = DATA.branches[k], bins = new Float64Array(BINS), base = common[z] ??= betas(z); let none = 0;
      for (const [share, Q, more, u] of list) {
        if (!Q) { if (alone || !more) none += share; else bins[Math.min(BINS - 1, Math.floor(more / BIN))] += share; continue; }
        const n = Math.max(1, Math.ceil(Q / BIN)), f = [], at = alone ? 0 : more / BIN, i0 = Math.floor(at), part = at - i0;
        for (let i = 0; i < n; i++) { const T = (i + 0.5) * BIN, q = Q - T; f.push(q > 0 ? base[i][1] * q * q * SHAPE[Math.min(u, 3)](base[i][0], q) : 0); }
        const sum = f.reduce((a, b) => a + b, 0) || (f[0] = 1); f.forEach((x, i) => { const s = share * x / sum; if (i + i0 < BINS) bins[i + i0] += s * (1 - part); if (i + i0 + 1 < BINS) bins[i + i0 + 1] += s * part; });
      }
      return spectra[id] = { bins, none };
    }
    // the share of the decays between two energies in MeV
    function within(k, a, b, alone) { const { bins } = energies(k, alone); let s = 0; for (let i = Math.max(0, Math.floor(a / BIN)); i < BINS && i * BIN < b; i++) s += bins[i] * Math.max(0, Math.min(1, (b - i * BIN) / BIN) - Math.max(0, (a - i * BIN) / BIN)); return s; }

    // ---- numbers ----
    const num = (x, d = 3) => { if (!(Math.abs(x) > 0)) return '0'; const e = Math.floor(Math.log10(Math.abs(+x.toPrecision(d)))); if (e >= 6 || e < -3) return `${(x / 10 ** e).toFixed(d - 1)} × 10${raise(e)}`; return e > d - 1 ? (+x.toPrecision(d)).toLocaleString('en') : x.toFixed(d - 1 - e); };
    const tidy = s => s.replace(/(\.\d*?)0+(?= |$)/, '$1').replace(/\.(?= |$)/, '');
    const TIMES = [[YEAR, 'y'], [86400, 'd'], [3600, 'h'], [60, 'min'], [1, 's'], [1e-3, 'ms'], [1e-6, 'µs'], [1e-9, 'ns']], BQ = [[1e15, 'PBq'], [1e12, 'TBq'], [1e9, 'GBq'], [1e6, 'MBq'], [1e3, 'kBq'], [1, 'Bq'], [1e-3, 'mBq'], [1e-6, 'µBq'], [1e-9, 'nBq']];
    const unit = (L, x, d) => { const u = L.find(q => x >= 0.9995 * q[0]) || L.at(-1); return `${num(x / u[0], d)} ${u[1]}`; };
    const time = (t, d = 3) => t > 0 ? unit(TIMES, t, d) : '0 s', bq = (x, d = 3) => x > 0 ? unit(BQ, x, d) : '0 Bq';
    // a time as typed: "6 h", "3 d", "1.5 y"; days without a unit
    const typed = text => { const m = text.trim().match(/^(\d*\.?\d+(?:e[+-]?\d+)?)\s*(y|yr|years?|a|mo|months?|w|weeks?|d|days?|h|hr|hours?|min|minutes?|ms|m|s|sec|seconds?)?$/i); if (!m) return null; const u = (m[2] || 'd').toLowerCase(); return +m[1] * (u.startsWith('mo') ? YEAR / 12 : u === 'ms' ? 1e-3 : { y: YEAR, a: YEAR, w: 604800, d: 86400, h: 3600, m: 60, s: 1 }[u[0]]); };
    return { DATA, S, YEAR, half, lam, pretty, plain, sample, make, limits, net, step, after, chain, photons, natural, UNIT, kinds, MEDIA, crossing, flat, spallation, energies, within, BIN, num, tidy, time, bq, typed, by };
  }
  if (typeof module !== 'undefined') module.exports = core; else root.ACTIVITY = core;
})(typeof window === 'undefined' ? globalThis : window);
