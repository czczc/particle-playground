// Decay Chains: everything that is not drawing.
// Reads window.NUDAT (the site's /api/decay-chains/nuclides), and asks the site's API for the lines. Builds the whole decay network below a nuclide or
// an isomer, the share of atoms on every branch, where the atoms are after a given time, and the gamma and alpha
// lines of each decay. Checked by tools/check.mjs.
(function (root) {
  'use strict';
  const D = root.NUDAT;
  const STABLE = 99, YEAR_S = 31557600, LN2 = Math.LN2, W = 200, AVOGADRO = 6.02214076e23;
  const INSTANT_S = 1e-22;      // stands in for a half-life NuDat does not give, when the nuclide is known to decay

  const nuc = D.nuc.map((r, i) => ({
    i, z: r[0], n: r[1], a: r[0] + r[1], lt: r[2], hl: r[3], jp: r[4], modes: r[5], ab: r[6], q: r[7], iso: r[8], me: r[9], meSyst: !!r[10],
    hasLevels: !!(r[11] & 1), hasDecay: !!(r[11] & 2), feeds: r[12] || {}, sym: D.sym[r[0]],
    name: r[0] === 0 ? (r[1] === 1 ? 'n' : r[1] + 'n') : (r[0] + r[1]) + D.sym[r[0]],
  }));
  const at = new Map(nuc.map(u => [u.z * W + u.n, u]));
  const get = (z, n) => at.get(z * W + n);
  const ELEMENT = new Map(D.sym.map((s, z) => [s, z]));
  // A state is what stands in the network: a nuclide's ground state (s = 0), or an isomer that NuDat gives decay modes
  // and that lasts long enough to matter (s = its place in the nuclide's isomer list, from 1). tools/bake.py decides which.
  const states = new Map();
  for (const u of nuc) {
    const many = u.iso.length > 1;
    u.states = [{ id: u.i * 8, u, s: 0, e: 0, lt: u.lt, hl: u.hl, jp: u.jp, modes: u.modes, m: '', name: u.name }];
    u.iso.forEach((x, k) => {
      if (!x[4]) return;
      const m = 'm' + (many ? k + 1 : '');
      u.states.push({ id: u.i * 8 + k + 1, u, s: k + 1, e: x[0], lt: x[3], hl: x[1], jp: x[2], modes: x[4], m, name: `${u.a}${m}${u.sym}` });
    });
    for (const st of u.states) states.set(st.id, st);
  }
  const stateOf = (u, s) => u.states.find(x => x.s === s) || null;

  // ---- one decay ----
  const STEP = { 'B-': [1, -1], '2B-': [2, -2], 'EC': [-1, 1], 'EC+B+': [-1, 1], '2EC': [-2, 2], 'a': [-2, -2], 'p': [-1, 0], '2p': [-2, 0], '3p': [-3, 0],
    'n': [0, -1], '2n': [0, -2], '3n': [0, -3], '4n': [0, -4], 'B-n': [1, -2], 'B-2n': [1, -3], 'B-3n': [1, -4], 'B-4n': [1, -5], 'B-a': [-1, -3],
    'B-p': [0, -1], 'ECp': [-2, 1], 'EC2p': [-3, 1], 'EC3p': [-4, 1], 'ECa': [-3, -1] };
  const FISSION = new Set(['f', 'ECf', 'B-f']);
  // The product of a mode: a nuclide, 'fission', or null when NuDat does not say (or does not list the product).
  function product(u, code) {
    if (FISSION.has(code)) return 'fission';
    if (code === 'IT') return u;
    const s = STEP[code];
    if (s) return get(u.z + s[0], u.n + s[1]) || null;
    const c = /^(\d+)([A-Z][a-z]?)$/.exec(code);
    if (c && ELEMENT.has(c[2])) { const cz = ELEMENT.get(c[2]); return get(u.z - cz, u.n - (c[1] - cz)) || null; }
    return null;
  }
  // The colour family a mode is drawn in, and the particle that follows a beta decay, if any.
  function family(code) {
    if (/^\d{2,}[A-Z]|^(Si|Mg|Ne)$/.test(code)) return { main: 'cluster' };   // 14C, 24Ne ...; not 2B-
    const main = code === 'IT' ? 'it' : /^2?B-/.test(code) ? 'beta' : /^2?EC/.test(code) ? 'ec' : code === 'a' ? 'alpha' : code === 'f' ? 'fission' : /p$/.test(code) ? 'p' : /n$/.test(code) ? 'n' : 'other';
    const tail = /^(B-|EC)\d?([npaf])$/.exec(code);
    return { main, after: tail ? { n: 'n', p: 'p', a: 'alpha', f: 'fission' }[tail[2]] : null };
  }
  // The decay energy Q of a mode, from one state to another, in keV, from NuDat's mass excesses and level energies:
  // parent minus product minus whatever is emitted (atomic masses, so beta-minus and capture need nothing more).
  // null for fission, or when a mass is missing; approx is set when a mass used is from systematics.
  const EMIT = { a: [[2, 2, 1]], p: [[1, 0, 1]], '2p': [[1, 0, 2]], '3p': [[1, 0, 3]], n: [[0, 1, 1]], '2n': [[0, 1, 2]], '3n': [[0, 1, 3]], '4n': [[0, 1, 4]],
    'B-n': [[0, 1, 1]], 'B-2n': [[0, 1, 2]], 'B-3n': [[0, 1, 3]], 'B-4n': [[0, 1, 4]], 'B-a': [[2, 2, 1]], 'B-p': [[1, 0, 1]], ECp: [[1, 0, 1]], EC2p: [[1, 0, 2]], EC3p: [[1, 0, 3]], ECa: [[2, 2, 1]] };
  function energy(st, code, toState) {
    const u = st.u, to = toState ? toState.u : product(u, code);
    if (!to || to === 'fission' || u.me == null || to.me == null) return null;
    let q = u.me + st.e - to.me - (toState ? toState.e : 0), approx = u.meSyst || to.meSyst;
    const c = /^(\d+)([A-Z][a-z]?)$/.exec(code);
    const out = EMIT[code] || (c ? [[ELEMENT.get(c[2]), c[1] - ELEMENT.get(c[2]), 1]] : []);
    for (const [z, n, k] of out) { const x = get(z, n); if (!x || x.me == null) return null; q -= k * x.me; }
    // an alpha leaves with Q less the recoil of the daughter
    return { q, approx, alpha: code === 'a' ? q * (u.a - 4) / u.a : null };
  }
  const keV = x => String(+x.toFixed(Math.abs(x) < 100 ? 2 : 1));

  const modeText = m => m === 'a' ? 'α' : m === 'f' ? 'SF' : /^\d{2,}[A-Z]/.test(m) ? m.replace(/^\d+/, d => sup(d)) : m.replace('EC+B+', 'ε+β⁺').replace(/^2B-/, '2β⁻').replace(/^B-/, 'β⁻').replace('EC', 'ε').replace(/a$/, 'α').replace(/f$/, 'f');

  // The branches of a nuclide as shares that add up to 1.
  //  - NuDat's percentage for beta-minus (or for capture) includes the decays followed by a particle, which it also
  //    lists on their own; the plain branch is the difference.
  //  - An upper limit ("< 20%") is drawn but carries nothing.
  //  - A mode with no percentage gets what the listed ones leave over ('rest'); if every mode has one and they fall
  //    short of 100, the remainder is a branch of its own with no product ('not given').
  //  - Percentages that add up to more than 100 are scaled down.
  //  - An isomer's internal transition (IT) leads to a lower state of the same nuclide.
  const B_AFTER = new Set(['B-n', 'B-2n', 'B-3n', 'B-4n', 'B-a', 'B-p', 'B-f']), E_AFTER = new Set(['ECp', 'EC2p', 'EC3p', 'ECa', 'ECf']);
  const norm = code => code === 'EC+B+' ? 'EC' : code;           // the name a mode has in the ENSDF tables
  function branches(st) {
    const u = st.u, ms = st.modes; if (!ms.length) return [];
    const val = m => (m[2] === '<' || m[1] == null ? 0 : m[1]);
    const bAfter = ms.reduce((s, m) => s + (B_AFTER.has(m[0]) ? val(m) : 0), 0), eAfter = ms.reduce((s, m) => s + (E_AFTER.has(m[0]) ? val(m) : 0), 0);
    const raw = ms.map(m => {
      let pc = val(m);
      if (m[0] === 'B-') pc = Math.max(0, pc - bAfter);
      if (m[0] === 'EC' || m[0] === 'EC+B+') pc = Math.max(0, pc - eAfter);
      const to = product(u, m[0]);
      return { code: m[0], stated: m[1], qual: m[2], pc, kind: m[2] === '<' ? 'limit' : 'stated', nuclide: to === 'fission' ? null : to, end: to === 'fission' ? 'fission' : to ? null : 'unknown' };
    });
    let sum = raw.reduce((s, b) => s + b.pc, 0);
    if (sum > 100 + 1e-9) { for (const b of raw) b.pc *= 100 / sum; sum = 100; }
    if (sum < 99.5) {
      const open = raw.filter(b => b.pc === 0 && b.kind !== 'limit');
      if (open.length) for (const b of open) { b.pc = (100 - sum) / open.length; b.kind = 'rest'; }
      else raw.push({ code: '?', stated: null, qual: '', pc: 100 - sum, kind: 'notgiven', nuclide: null, end: 'unknown' });
      sum = 100;
    }
    // A mode's decays are shared between the states of the product: ENSDF says how many end in each isomer, the rest
    // reach the ground state. Without an ENSDF dataset everything is put on the ground state.
    const out = [];
    for (const b of raw) {
      const mode = b.pc / sum;
      if (!b.nuclide) { out.push({ ...b, to: null, share: mode, part: 1, en: null }); continue; }
      let left = 1;
      for (const [k, f] of u.feeds[`${st.s}:${norm(b.code)}`] || []) {
        const to = stateOf(b.nuclide, k); if (!to || to === st) continue;
        out.push({ ...b, to, share: mode * f, part: f, en: energy(st, b.code, to) }); left -= f;
      }
      const ground = b.nuclide.states[0];
      if (ground === st) { if (left > 1e-9) out.push({ ...b, to: null, end: 'unknown', share: mode * left, part: left, en: null }); continue; }
      if (left > 1e-9 || !out.some(x => x.code === b.code)) out.push({ ...b, to: ground, share: mode * Math.max(0, left), part: Math.max(0, left), en: energy(st, b.code, ground) });
    }
    return out;
  }

  // ---- the whole network below one state ----
  // nodes come out parents first; reach is the share of the starting atoms that ever get there; flow the share on an edge.
  function network(st0) {
    const u0 = st0, seen = new Map(), order = [], state = new Map();
    const visit = u => {                                   // depth first; a node is placed after everything that can lead to it
      state.set(u.id, 1);
      const bs = branches(u);
      for (const b of bs) if (b.to) { if (!state.has(b.to.id)) visit(b.to); else if (state.get(b.to.id) === 1) { b.to = null; b.end = 'unknown'; b.loop = true; } }
      state.set(u.id, 2); order.push(u); seen.set(u.id, bs);
    };
    visit(u0);
    order.reverse();
    const index = new Map(order.map((u, k) => [u.id, k]));
    const nodes = order.map((st, k) => {
      const bs = seen.get(st.id), u = st;
      const kind = st.lt === STABLE ? 'stable' : !bs.length ? 'nodecay' : st.lt === null ? 'instant' : 'unstable';
      const half = kind === 'unstable' ? Math.pow(10, u.lt) : kind === 'instant' ? INSTANT_S : Infinity;
      return { k, st, u: st.u, kind, lambda: half === Infinity ? 0 : LN2 / half, reach: 0, depth: 0 };
    });
    const edges = [];
    nodes[0].reach = 1;
    for (const nd of nodes) {
      for (const b of seen.get(nd.st.id)) {
        const to = b.to ? index.get(b.to.id) : -1;
        edges.push({ from: nd.k, to, code: b.code, share: b.share, part: b.part, pc: b.pc, stated: b.stated, qual: b.qual, kind: b.kind, end: b.end, en: b.en, flow: nd.reach * b.share });
        if (to >= 0) { nodes[to].reach += nd.reach * b.share; nodes[to].depth = Math.max(nodes[to].depth, nd.depth + 1); }
      }
    }
    return { start: u0, nodes, edges };
  }

  // ---- where the atoms are after t seconds ----
  // Returns, per starting atom: here[k] the share sitting in node k, gone[k] the share that has decayed out of node k so far.
  // The decay equations are a flow between compartments, so exp(At) has no negative entry. It is built from sums of
  // positive terms only (a positive series for a short step, then repeated squaring), which keeps even a share of
  // 10^-30 accurate; the usual closed formula loses such numbers to cancellation.
  function evolve(net, t) {
    const n = net.nodes.length, here = new Float64Array(n), gone = new Float64Array(n);
    if (!(t > 0)) { here[0] = 1; return { here, gone }; }
    if (t === Infinity) { net.nodes.forEach((nd, k) => { if (nd.lambda > 0) gone[k] = nd.reach; else here[k] = nd.reach; }); return { here, gone }; }
    const lmax = Math.max(...net.nodes.map(nd => nd.lambda));
    if (lmax === 0) { here[0] = 1; return { here, gone }; }
    const s = Math.max(0, Math.ceil(Math.log2(t * lmax / 0.5))), p = step(net, t / Math.pow(2, s));
    for (let q = 0; q < s; q++) p.double();
    for (let k = 0; k < n; k++) { here[k] = p.E[k * n]; gone[k] = p.G[k * n]; }
    return { here, gone };
  }
  // exp(Ah) for a step h short beside every half-life, as { E, G }: E[i*n+j] is the share of node j's atoms sitting in
  // node i after the step, G[i*n+j] the share that has decayed out of i. double() makes the step twice as long.
  // counted = false leaves G out.
  function step(net, h, counted = true) {
    const n = net.nodes.length, lam = net.nodes.map(nd => nd.lambda), lmax = Math.max(...lam), theta = lmax * h;
    // P = I + A h / theta for the nodes; S moves decays into the counters
    const P = new Float64Array(n * n), S1 = new Float64Array(n * n);
    for (let k = 0; k < n; k++) { P[k * n + k] = 1 - lam[k] / lmax; S1[k * n + k] = lam[k] / lmax; }
    for (const e of net.edges) if (e.to >= 0) P[e.to * n + e.from] += e.share * lam[e.from] / lmax;
    const mul = (A, B) => {                               // lower triangular product
      const C = new Float64Array(n * n);
      for (let i = 0; i < n; i++) for (let k = 0; k <= i; k++) { const a = A[i * n + k]; if (a === 0) continue; for (let j = 0; j <= k; j++) C[i * n + j] += a * B[k * n + j]; }
      return C;
    };
    const depth = Math.max(...net.nodes.map(nd => nd.depth)), K = depth + 18;
    let Ek = new Float64Array(n * n), Gk = new Float64Array(n * n); for (let k = 0; k < n; k++) Ek[k * n + k] = 1;
    let E = new Float64Array(n * n), G = new Float64Array(n * n), w = Math.exp(-theta), wsum = 0;
    for (let k = 0; k <= K; k++) {
      for (let j = 0; j < n * n; j++) { E[j] += w * Ek[j]; G[j] += w * Gk[j]; }
      wsum += w;
      if (counted) { const Gn = mul(Gk, P); for (let j = 0; j < n * n; j++) Gn[j] += S1[j]; Gk = Gn; }
      Ek = mul(Ek, P); w *= theta / (k + 1);
    }
    for (let j = 0; j < n * n; j++) { E[j] /= wsum; G[j] /= wsum; }
    // A nuclide's own survival is known exactly; writing it in at every stage stops rounding from doubling with each
    // squaring, and keeps a slow nuclide decaying beside a fast one (1 - 10^-21 is not a number a double can hold).
    const exact = tau => { for (let k = 0; k < n; k++) { E[k * n + k] = Math.exp(-lam[k] * tau); G[k * n + k] = -Math.expm1(-lam[k] * tau); } };
    exact(h);
    return {
      get E() { return E; }, get G() { return G; }, get t() { return h; },
      double() { if (counted) { const GE = mul(G, E); for (let j = 0; j < n * n; j++) GE[j] += G[j]; G = GE; } E = mul(E, E); h *= 2; exact(h); },
    };
  }

  // ---- the activity of every nuclide as time goes by ----
  // From t0 to t1 seconds, at least `per` times for each doubling of the time: { t: [s], a: [per node, the activities at
  // those times] }, as shares of the activity the starting nuclide begins with. The doublings of one short step pass
  // through all times h, 2h, 4h ..., so a few steps of slightly different length fill the whole range.
  function history(net, t0, t1, per = 6) {
    const n = net.nodes.length, lam = net.nodes.map(nd => nd.lambda), lmax = Math.max(...lam), at = [];
    const top = Math.log2(t1), down = Math.max(0, Math.ceil(top - Math.log2(Math.min(0.5 / lmax, t0))));
    for (let i = 0; i < per; i++) {
      const p = step(net, Math.pow(2, top - i / per - down), false);
      for (let q = 0; ; q++) { if (p.t >= t0) at.push({ t: p.t, x: net.nodes.map((nd, k) => p.E[k * n]) }); if (q === down) break; p.double(); }
    }
    at.sort((a, b) => a.t - b.t);
    return { t: at.map(p => p.t), a: lam.map((l, k) => at.map(p => l * p.x[k] / lam[0])) };
  }

  // ---- looking things up ----
  const allStates = [...states.values()];
  // Every decay that produces a state directly: [{ from, b }] with b a branch of the parent state.
  let feeders = null;
  function parents(st) {
    if (!feeders) { feeders = new Map(); for (const p of allStates) for (const b of branches(p)) if (b.to) { if (!feeders.has(b.to.id)) feeders.set(b.to.id, []); feeders.get(b.to.id).push({ from: p, b }); } }
    return (feeders.get(st.id) || []).slice().sort((x, y) => y.b.share - x.b.share);
  }
  // States whose half-life is within tol decades of 10^L seconds, nearest first. st is null for an isomer that does
  // not stand in the network (NuDat lists it without decay modes, or it only drops to the ground state at once).
  function byHalfLife(L, tol) {
    const out = [];
    for (const u of nuc) {
      if (u.lt !== null && u.lt !== STABLE && Math.abs(u.lt - L) <= tol) out.push({ u, st: u.states[0], lt: u.lt, hl: u.hl, iso: null });
      u.iso.forEach((s, k) => { if (s[3] !== null && s[3] !== STABLE && Math.abs(s[3] - L) <= tol) out.push({ u, st: stateOf(u, k + 1), lt: s[3], hl: s[1], iso: s }); });
    }
    return out.sort((a, b) => Math.abs(a.lt - L) - Math.abs(b.lt - L));
  }
  // Decays of one kind whose Q is within win keV of e, nearest first.
  const KINDS = { beta: c => c === 'B-', ec: c => c === 'EC' || c === 'EC+B+', p: c => c === 'p', '2p': c => c === '2p', n: c => c === 'n',
    betan: c => c === 'B-n', ecp: c => c === 'ECp', '2beta': c => c === '2B-', cluster: c => /^\d{2,}[A-Z]/.test(c), it: c => c === 'IT', alphaQ: c => c === 'a' };
  function byDecay(kind, e, win) {
    const out = [], is = KINDS[kind];
    for (const st of allStates) for (const b of branches(st)) {
      if (!is(b.code) || !b.en || !b.to) continue;
      if (Math.abs(b.en.q - e) <= win) out.push({ st, b, e: b.en.q });
    }
    return out.sort((a, b) => Math.abs(a.e - e) - Math.abs(b.e - e));
  }
  // The gamma and alpha lines ENSDF gives for one mode of one state: { g: [[keV, per 100 decays]], a: [...] } or null.
  // A negative gamma intensity is relative to the strongest line (the dataset has no normalization).
  // The lines are the site's (its table decay_chains_line, which tools/bake.py writes) and are asked for a network at a
  // time: lines() answers from what loadLines() has fetched so far, and null for a state it has not.
  const API = root.EWD_API || '../api/decay-chains/';
  const ask = async path => {
    const r = await fetch(API + path, { signal: AbortSignal.timeout(20000) });
    if (!r.ok) throw new Error(`${r.status} from ${r.url}`);
    return r.json();
  };
  const pairs = flat => { const out = []; for (let k = 0; k < flat.length; k += 2) out.push([flat[k], flat[k + 1]]); return out; };
  const lineCache = new Map(), fetched = new Set();                // by 'zn.state.mode', and the 'zn.state' asked for
  const stateKey = st => `${st.u.z * W + st.u.n}.${st.s}`;
  const lines = (st, code) => lineCache.get(`${stateKey(st)}.${norm(code)}`) || null;
  // Fetch the lines of every mode of these states, those not fetched before. Rejects if the site does not answer.
  async function loadLines(sts) {
    const want = [...new Set(sts.map(stateKey))].filter(k => !fetched.has(k));
    if (!want.length) return;
    const got = await ask('lines?states=' + want.join(','));
    for (const key in got) lineCache.set(key, { g: pairs(got[key][0]), a: pairs(got[key][1]) });
    for (const k of want) fetched.add(k);
  }
  // Measured lines of one kind ('g' or 'a') within win keV of e, with at least min per 100 decays, nearest first and
  // the stronger first of two equally near: the site searches them. Resolves to the nearest 300, with .total the
  // number found.
  async function byLine(kind, e, win, min = 0) {
    const got = await ask('lines/near?' + new URLSearchParams({ kind, energy: e, window: win, least: min }));
    const out = got.lines.map(([zn, s, code, e, i]) => { const u = at.get(zn); return { st: stateOf(u, s), code, to: product(u, code), e, i }; });
    out.total = got.total;
    return out;
  }
  // The lines a whole network gives off: for every decay mode that has happened (gone[k] is the share of starting atoms
  // that have left node k), its lines times how often it happened. Strongest first; x is per starting atom.
  function chainLines(net, gone, kind = 'g') {
    const mode = new Map();
    for (const e of net.edges) { const k = e.from + '|' + e.code; mode.set(k, (mode.get(k) || 0) + e.share * gone[e.from]); }
    const out = []; let relative = 0;
    for (const [k, f] of mode) {
      if (!(f > 0)) continue;
      const [from, code] = k.split('|'), ls = lines(net.nodes[+from].st, code); if (!ls) continue;
      if (ls[kind].some(l => l[1] < 0)) relative++;
      for (const [e, i] of ls[kind]) if (i > 0) out.push({ e, x: f * i / 100, from: +from, code });
    }
    out.sort((a, b) => b.x - a.x); out.relative = relative;
    return out;
  }
  // decays per second per gram of the pure state (the mass number stands in for the atomic mass)
  const specificActivity = st => st.lt === null || st.lt === STABLE ? null : LN2 / Math.pow(10, st.lt) * AVOGADRO / st.u.a;

  // ---- text ----
  const SUP = { '-': '⁻', 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹' };
  const sup = x => String(x).replace(/[-\d]/g, c => SUP[c]);
  const pretty = st => st.u.z === 0 ? st.name : sup(st.u.a) + (st.m ? 'ᵐ' + sup(st.m.slice(1)) : '') + st.u.sym;
  const fig = (x, n = 3) => String(+x.toPrecision(n));
  // m × 10^e with the mantissa rounded to n figures (9.9996 becomes 1 × 10^(e+1), never 10 × 10^e)
  const sci = (x, n) => { let e = Math.floor(Math.log10(x)), m = +(x / Math.pow(10, e)).toPrecision(n); if (m >= 10) { m /= 10; e++; } return `${m} × 10${sup(e)}`; };
  const SMALL = [[-24, 'ys'], [-21, 'zs'], [-18, 'as'], [-15, 'fs'], [-12, 'ps'], [-9, 'ns'], [-6, 'µs'], [-3, 'ms'], [0, 's']];
  // 10^L seconds, short, to three figures: "60.6 min", "24.1 d", "4.46 × 10⁹ y"
  function timeShort(L, n = 3) {
    const t = Math.pow(10, L);
    if (t < 60) { let k = 0; while (k + 1 < SMALL.length && L >= SMALL[k + 1][0]) k++; return `${fig(t / Math.pow(10, SMALL[k][0]), n)} ${SMALL[k][1]}`; }
    if (t < 3600) return `${fig(t / 60, n)} min`;
    if (t < 86400) return `${fig(t / 3600, n)} h`;
    if (t < YEAR_S) return `${fig(t / 86400, n)} d`;
    const y = t / YEAR_S;
    if (y < 1e4) return `${fig(y, n)} y`;
    return `${sci(y, n)} y`;
  }
  // a share or a count: "35.92%", "0.021%", "2.2 × 10⁻¹⁰%"
  function percent(x) {
    const p = x * 100;
    if (p === 0) return '0%';
    if (p >= 0.001) return `${fig(p, 4)}%`;
    return `${sci(p, 2)}%`;
  }
  function count(x) {
    if (x === 0) return '0';
    if (x < 0.01) return sci(x, 2);
    if (x < 1e6) return x >= 100 ? Math.round(x).toLocaleString('en-US') : fig(x, 3);
    return sci(x, 3);
  }
  // the mass of N atoms of mass number A, in everyday units (the mass number stands in for the atomic mass)
  function massText(N, a) {
    const g = N * a / AVOGADRO; if (!(g > 0)) return '';
    const U = [[1e6, 't'], [1e3, 'kg'], [1, 'g'], [1e-3, 'mg'], [1e-6, 'µg'], [1e-9, 'ng'], [1e-12, 'pg'], [1e-15, 'fg'], [1e-18, 'ag'], [1e-21, 'zg'], [1e-24, 'yg']];
    const u = U.find(x => g >= x[0]) || U.at(-1);
    return `${fig(g / u[0], 2)} ${u[1]}`;
  }
  // "238U", "U238", "u-238", "U 238", and isomers as "99mTc", "Tc-99m", "178m2Hf"; a bare symbol gives the element's
  // longest-lived nuclide. Returns a state, or null.
  function find(q) {
    q = String(q).trim();
    if (/^n(eutron)?$/i.test(q)) return get(0, 1) ? get(0, 1).states[0] : null;
    const symOf = s => s[0].toUpperCase() + s.slice(1).toLowerCase();
    const m = /^(\d{1,3})\s*(m\d?)?\s*-?\s*([A-Za-z]{1,2})$/.exec(q), r = !m && /^([A-Za-z]{1,2})\s*-?\s*(\d{1,3})\s*(m\d?)?$/.exec(q);
    if (m || r) {
      const a = +(m ? m[1] : r[2]), z = ELEMENT.get(symOf(m ? m[3] : r[1])), iso = (m ? m[2] : r[3]) || '';
      const u = z === undefined ? null : get(z, a - z); if (!u) return null;
      if (!iso) return u.states[0];
      const own = u.states.filter(x => x.s > 0);
      return own.find(x => x.m === iso.toLowerCase()) || (iso.toLowerCase() === 'm' && own.length === 1 ? own[0] : iso.toLowerCase() === 'm1' && own.length ? own[0] : null);
    }
    if (/^[A-Za-z]{1,2}$/.test(q)) { const z = ELEMENT.get(symOf(q)); if (z === undefined) return null; const u = nuc.filter(u => u.z === z && u.lt !== null).sort((a, b) => b.lt - a.lt)[0]; return u ? u.states[0] : null; }
    return null;
  }

  root.EWD = { nuc, get, find, states, stateOf, lines, loadLines, byLine, chainLines, norm, STABLE, YEAR_S, AVOGADRO, date: D.date, product, family, modeText, energy, keV, branches, network, evolve, history, parents, byHalfLife, byDecay, specificActivity, sup, pretty, fig, timeShort, percent, count, massText };
})(typeof window !== 'undefined' ? window : globalThis);
