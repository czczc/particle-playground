/* Reactor antineutrinos: the picture and the controls. The numbers come from core.js. */
(function () {
  'use strict';
  const R = window.RNU, { DE, NE, IBD_THR, SIGMA } = R;
  const $ = (s) => document.querySelector(s);
  const DAY = 86400, YEAR = 365.25 * DAY;
  // edges of the "wait" layers: time since the fission, seconds
  const EDGES = [0, 1e-3, 1e-2, 0.1, 1, 2, 5, 10, 30, 60, 120, 300, 600, 1800, 3600, 7200, 21600, 43200, DAY, 2 * DAY, 5 * DAY, 10 * DAY, 30 * DAY,
    60 * DAY, 100 * DAY, 200 * DAY, YEAR, 1.5 * YEAR, 2 * YEAR, 5 * YEAR, 10 * YEAR, 30 * YEAR, 100 * YEAR, 1000 * YEAR, Infinity];
  const NC = EDGES.length - 1;
  const ON = [1, 10, 60, 600, 3600, 21600, DAY, 2 * DAY, 5 * DAY, 10 * DAY, 30 * DAY, 60 * DAY, 100 * DAY, 200 * DAY, YEAR, 1.5 * YEAR, 2 * YEAR, 5 * YEAR, Infinity];
  const OFF = [0, 1, 10, 60, 600, 3600, 21600, DAY, 2 * DAY, 5 * DAY, 10 * DAY, 30 * DAY, 100 * DAY, YEAR, 2 * YEAR, 5 * YEAR, 10 * YEAR, 30 * YEAR, 100 * YEAR];
  const FUEL = ['²³⁵U', '²³⁸U', '²³⁹Pu', '²⁴¹Pu'];
  const EFIS = [202.36, 205.99, 211.12, 214.26];           // MeV per fission, Ma et al., Phys. Rev. C 88, 014605 (2013)
  const XMAX = 10000, NX = XMAX / DE;                      // the picture shows 0 to 10 MeV
  const CB = 5, NB = NE / CB;                              // sand columns: 50 keV
  const CAP = 2200000, FMAX = 300000;                      // antineutrinos kept, fissions poured at most
  const OTHER = '#1746c8';                                 // the line of the other mass ordering
  const INK = '#1c2a33', PAPER = '#f4ead2';

  /* ---------- colours ---------- */
  const RAMP = [[-3.3, [255, 241, 184]], [0, [255, 209, 102]], [1.8, [247, 157, 60]], [3.6, [228, 87, 46]], [4.9, [184, 50, 58]],
    [6.4, [125, 42, 74]], [7.5, [74, 42, 94]], [9, [39, 48, 95]], [10.9, [22, 32, 56]]];
  function ramp(lt) {
    if (lt <= RAMP[0][0]) return RAMP[0][1];
    for (let i = 1; i < RAMP.length; i++) if (lt <= RAMP[i][0]) {
      const [a, ca] = RAMP[i - 1], [b, cb] = RAMP[i], u = (lt - a) / (b - a);
      return ca.map((v, j) => Math.round(v + (cb[j] - v) * u));
    }
    return RAMP[RAMP.length - 1][1];
  }
  const rgb = (c) => `rgb(${c[0]},${c[1]},${c[2]})`;
  const logT = (t) => (t <= 1e-3 ? -3.3 : t === Infinity ? 10.9 : Math.log10(t));
  const CLS = [];
  for (let k = 0; k < NC; k++) {
    const lt = k === 0 ? -3.3 : EDGES[k + 1] === Infinity ? 10.9 : (Math.log10(EDGES[k]) + Math.log10(EDGES[k + 1])) / 2;
    CLS.push({ lt, c: ramp(lt), col: rgb(ramp(lt)) });
  }
  const classOf = (t) => { let lo = 0, hi = NC - 1; while (lo < hi) { const m = lo + hi + 1 >> 1; if (EDGES[m] <= t) lo = m; else hi = m - 1; } return lo; };
  const PARENT = ['#e4572e', '#f2a541', '#f6d55c', '#8fb339', '#3caea3', '#20639b', '#7d2a4a', '#b56576', '#e56b6f', '#eaac8b', '#6d597a', '#355070', '#99c1b9', '#d8a47f', '#588157', '#c9ada7'];

  /* ---------- words ---------- */
  function fmtT(t) {
    if (t === Infinity) return 'for ever';
    if (t === 0) return '0';
    const f = (v, u) => (v >= 100 ? Math.round(v) : v >= 10 ? +v.toFixed(1) : +v.toPrecision(2)) + ' ' + u;
    if (t < 1) return f(t * 1000, 'ms');
    if (t < 60) return f(t, 's');
    if (t < 3600) return f(t / 60, 'min');
    if (t < DAY) return f(t / 3600, 'h');
    if (t < YEAR) return f(t / DAY, 'd');
    const y = t / YEAR;
    if (y >= 1e6) { const [m, x] = y.toExponential(1).split('e+'); return m + '×10' + x.replace(/\d/g, (c) => '⁰¹²³⁴⁵⁶⁷⁸⁹'[c]) + ' y'; }
    return (y >= 100 ? Math.round(y).toLocaleString('en-US') : +y.toPrecision(3)) + ' y';
  }
  const fmtHalf = (n) => (!n.l ? 'not in the decay library' : n.s ? 'stable' : fmtT(n.t));
  const num = (v, d) => v.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
  const sig = (v, s) => (v === 0 ? '0' : Math.abs(v) >= 0.001 && Math.abs(v) < 1e5 ? String(+v.toPrecision(s)) : v.toExponential(s - 1).replace('e', '×10^').replace('^-', '^−').replace('+', ''));
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  /* ---------- state ---------- */
  const S = { fr: [1, 0, 0, 0], raw: [100, 0, 0, 0], on: Infinity, off: 0, view: 'emit', layers: 'wait', mode: 'sand', win: [5000, 7000], pick: -1, more: false, L: 1000, inverted: false, res: 0, other: false };
  let M = null, X = null;                                  // the model, and what is computed for the present state
  // the distance in m, and what it does to the detectable spectrum: the survival by bin, and that times the cross section
  let alive = null, seen = null, blur = null, blurOf = 0, detected = new WeakMap();
  function travel() {
    alive = R.survival(window.RNU_DATA.mix, S.L, S.inverted); seen = SIGMA.map((v, i) => v * alive[i]);
    if (blurOf !== S.res) { blur = R.blur(S.res / 100); blurOf = S.res; }
    detected = new WeakMap(); if (X) { X.parents = null; X.lines = null; }
  }
  // what the picture shows of a spectrum per bin: per MeV, and at a detector times the cross section and the survival, as reconstructed
  const PER = 1 / (DE / 1000), at = (sp, sigma) => R.smear(blur, sp.map((v, i) => v * sigma[i] * 1e43 * PER));
  function shown(sp) {
    if (S.view !== 'det') return sp.map((v) => v * PER);
    if (!detected.has(sp)) detected.set(sp, at(sp, seen));
    return detected.get(sp);
  }
  // for comparison: no oscillation, and the other mass ordering
  function lines() {
    if (!X.lines) X.lines = { free: at(X.tot, SIGMA), other: S.other ? at(X.tot, R.survival(window.RNU_DATA.mix, S.L, !S.inverted).map((v, i) => v * SIGMA[i])) : null };
    return X.lines;
  }
  // who gives what is seen between a and b
  const between = (a, b) => (S.view === 'det' ? R.contributors(M, X.W, 0, NE * DE, true, R.accepted(blur, a, b).map((v, i) => v * seen[i])) : R.contributors(M, X.W, a, b, false));
  const classCache = [new Map(), new Map(), new Map(), new Map()];
  function classSpec(f, k) {
    let s = classCache[f].get(k);
    if (!s) { s = R.spectrum(M, R.decaysPerFission(M, f, EDGES[k + 1] - EDGES[k], EDGES[k])); classCache[f].set(k, s); }
    return s;
  }
  function compute() {
    const lo = S.off, hi = S.off + S.on, cls = [];
    for (let k = 0; k < NC; k++) {
      const a = Math.max(EDGES[k], lo), b = Math.min(EDGES[k + 1], hi);
      if (!(b > a)) continue;
      let sp;
      if (a === EDGES[k] && b === EDGES[k + 1]) {
        sp = new Float64Array(NE);
        for (let f = 0; f < 4; f++) if (S.fr[f] > 0) { const c = classSpec(f, k); for (let i = 0; i < NE; i++) sp[i] += S.fr[f] * c[i]; }
      } else {
        const w = new Float64Array(M.N);
        for (let f = 0; f < 4; f++) if (S.fr[f] > 0) { const d = R.decaysPerFission(M, f, b - a, a); for (let i = 0; i < M.N; i++) w[i] += S.fr[f] * d[i]; }
        sp = R.spectrum(M, w);
      }
      cls.push({ k, sp, col: CLS[k].col });
    }
    const W = R.weights(M, S.fr, S.on, S.off, false), tot = new Float64Array(NE);
    for (const c of cls) for (let i = 0; i < NE; i++) tot[i] += c.sp[i];
    let last = 0; for (let i = 0; i < NE; i++) if (tot[i] > 1e-14) last = i + 1;
    X = { cls, W, tot, last: Math.min(last, NX), T: R.totals(tot), parents: null };
  }
  // the sixteen nuclides that matter most in the present view, each as its own layer
  function parents() {
    if (X.parents && X.parents.view === S.view) return X.parents;
    const score = new Float64Array(M.N), a = Math.ceil(IBD_THR / DE), b = Math.min(900, X.last);
    for (let i = 0; i < M.N; i++) {
      const w = X.W[i]; if (!(w > 0) || !(M.perDecay[i] > 0)) continue;
      const o = i * NE, n = M.top[i]; let s = 0;
      if (S.view === 'emit') s = w * M.perDecay[i];
      else if (S.view === 'det') { for (let e = a; e < n; e++) s += M.spec[o + e] * seen[e]; s *= w; }
      else { for (let e = a; e < Math.min(n, b); e++) s += w * M.spec[o + e] / X.tot[e]; }
      score[i] = s;
    }
    const ids = [...score.keys()].filter((i) => score[i] > 0).sort((p, q) => score[q] - score[p]).slice(0, PARENT.length);
    const centre = (i) => { let s = 0, e = 0; const o = i * NE; for (let j = 0; j < M.top[i]; j++) { const v = M.spec[o + j] * (S.view === 'emit' ? 1 : SIGMA[j] + 1e-50); s += v; e += v * j; } return e / s; };
    const lay = ids.map((i, j) => { const sp = new Float64Array(NE), o = i * NE; for (let e = 0; e < M.top[i]; e++) sp[e] = X.W[i] * M.spec[o + e]; return { i, sp, col: PARENT[j], label: M.nuc[i].label, c: centre(i) }; });
    lay.sort((p, q) => q.c - p.c);
    const rest = Float64Array.from(X.tot);
    for (const l of lay) for (let e = 0; e < NE; e++) rest[e] = Math.max(0, rest[e] - l.sp[e]);
    X.parents = { view: S.view, layers: [{ i: -1, sp: rest, col: '#8d9aa0', label: 'all others' }, ...lay] };
    return X.parents;
  }
  // layers from the bottom up
  const layersNow = () => (S.layers === 'parent' ? parents().layers : X.cls.slice().reverse());

  /* ---------- the sand ---------- */
  const evE = new Float32Array(CAP), evT = new Float32Array(CAP), evN = new Uint16Array(CAP);
  const mc = new Float64Array(NB * NC);
  const P = { n: 0, fissions: 0, run: true, t0: 0, acc: 0, samplers: [], rand: R.rng((Date.now() ^ 0x5bd1e995) >>> 0), grains: [], lastTrace: 0, full: false };
  function rebin() {
    mc.fill(0);
    const lo = S.off, hi = S.off + S.on;
    for (let j = 0; j < P.n; j++) { const t = evT[j]; if (t < lo || t >= hi) continue; mc[Math.min(NB - 1, evE[j] / (DE * CB) | 0) * NC + classOf(t)]++; }
  }
  function clearSand() { P.n = 0; P.fissions = 0; P.acc = 0; P.grains.length = 0; P.full = false; P.t0 = performance.now(); mc.fill(0); $('#trace').innerHTML = ''; P.lastTrace = 0; }
  function pickFuel() { let u = P.rand(); for (let f = 0; f < 4; f++) { if (u < S.fr[f]) return f; u -= S.fr[f]; } return S.fr.indexOf(Math.max(...S.fr)); }
  // one fission: returns what happened, and puts its antineutrinos in the pile (at once, or as falling grains)
  function fission(show) {
    const f = pickFuel();
    if (!P.samplers[f]) P.samplers[f] = R.sampler(M, f);
    const pair = P.samplers[f](P.rand);
    if (!pair) return null;
    const lo = S.off, hi = S.off + S.on, chains = [];
    for (const frag of [pair.light, pair.heavy]) {
      const steps = R.follow(M, frag, P.rand); chains.push({ frag, steps });
      for (const s of steps) {
        if (!s.listed || P.n >= CAP) continue;
        const j = P.n++; evE[j] = s.e; evT[j] = s.t; evN[j] = s.from.i;
        if (s.t < lo || s.t >= hi) continue;
        const cell = Math.min(NB - 1, s.e / (DE * CB) | 0) * NC + classOf(s.t);
        if (show && s.e < XMAX) P.grains.push({ e: s.e, y: G.yTop - 8 - Math.random() * 14, vy: 0, cell, col: CLS[classOf(s.t)].col, lab: show > 1 && G.w >= 700 ? s.from.label : '', slow: show > 1 });
        else mc[cell]++;
      }
    }
    P.fissions++;
    if (P.n >= CAP || P.fissions >= FMAX) { P.full = true; P.run = false; }
    return { f, pair, chains };
  }
  function traceHtml(ev) {
    const cn = R.FISSILE[ev.f], nn = ev.pair.neutrons;
    let nu = 0, above = 0, lastT = 0, missing = 0;
    const chain = ({ frag, steps }) => {
      let h = `<span class="nuc${frag.live ? '' : ' end'}">${frag.label}</span>`;
      for (const s of steps) {
        const beta = R.isBeta(s.mode);
        let what = '';
        if (beta && s.listed) { nu++; if (s.e > IBD_THR) above++; lastT = Math.max(lastT, s.t); what = `<b><span class="dot" style="background:${CLS[classOf(s.t)].col}"></span>ν̄ ${(s.e / 1000).toFixed(2)} MeV</b>`; }
        else if (beta) { missing++; what = '<b>ν̄ not listed</b>'; }
        else if (s.mode === '3') what = '<b>γ, no ν̄</b>';
        else what = '<b>no ν̄</b>';
        if (beta && s.mode.length > 1) what += ' + ' + (s.mode.length > 2 ? (s.mode.length - 1) + ' ' : '') + 'n';
        h += `<span class="step"><span>after ${fmtT(s.t)}</span><i></i>${what}</span><span class="nuc${s.to && s.to.live ? '' : ' end'}">${s.to ? s.to.label : '?'}</span>`;
      }
      return `<div class="chain">${h}</div>`;
    };
    const body = ev.chains.map(chain).join('');
    return `<div class="head">Fission ${num(P.fissions, 0)}: ${FUEL[ev.f]} + n → ${ev.pair.light.label} + ${ev.pair.heavy.label}${nn > 0 ? ' + ' + (nn > 1 ? nn + ' ' : '') + 'n' : ''}</div>${body}` +
      `<div class="foot">${nu} antineutrino${nu === 1 ? '' : 's'}, ${above} above the detection threshold${nu ? '. Nothing more decays ' + fmtT(lastT) + ' after the fission' : ''}.${missing ? ' ' + missing + ' decay' + (missing > 1 ? 's have' : ' has') + ' no branch in the library' : ''}</div>`;
  }
  function pour(now, dt) {
    if (!P.run || S.mode !== 'sand') return;
    const el = (now - P.t0) / 1000;
    // slow at first, so that single fissions can be read; then faster and faster
    const rate = P.fissions < 3 ? 0.55 : P.fissions < 10 ? 2.2 : Math.min(9000, 3 * Math.pow(2, (el - 8) / 1.1));
    P.acc += rate * dt;
    let n = Math.floor(P.acc); P.acc -= n; n = Math.min(n, 400);
    for (let j = 0; j < n && P.run; j++) {
      const slow = P.fissions < 10, show = slow ? 2 : P.grains.length < 260 ? 1 : 0;
      const ev = fission(show);
      if (ev && (slow || now - P.lastTrace > 1700)) { $('#trace').innerHTML = traceHtml(ev); P.lastTrace = now; }
    }
    if (P.full) { $('#b-run').textContent = 'Pour'; }
  }

  /* ---------- geometry and drawing ---------- */
  const cv = $('#c'), cx = cv.getContext('2d'), stage = $('#stage');
  const G = { w: 0, h: 0, dpr: 1, x0: 58, x1: 0, yTop: 178, yBase: 0 };
  let grainTex = null;
  function resize() {
    const r = stage.getBoundingClientRect();
    G.w = stage.clientWidth; G.h = stage.clientHeight; G.dpr = Math.min(2, window.devicePixelRatio || 1);
    cv.width = Math.round(G.w * G.dpr); cv.height = Math.round(G.h * G.dpr);
    const pl = document.querySelector('.plate').getBoundingClientRect(), tr = $('#trace').getBoundingClientRect();
    const small = G.w < 700;
    G.x0 = small ? 44 : 58; G.x1 = G.w - 18; G.yBase = G.h - (small ? 150 : 96);
    G.yTop = Math.min(G.yBase - 140, Math.max(pl.bottom - r.top, S.mode === 'sand' ? tr.top - r.top + (small ? 176 : 104) : 0) + 30);
    dirty = true;
  }
  const xOf = (e) => G.x0 + (e / XMAX) * (G.x1 - G.x0);
  const eOf = (x) => (x - G.x0) / (G.x1 - G.x0) * XMAX;
  // the value drawn for `s` antineutrinos in bin i of width `bins` 10-keV bins
  function scale() {
    const v = S.view, H = G.yBase - G.yTop;
    if (v === 'share') return { y: (u) => G.yBase - u * H, max: 1, unit: '' };
    let max = 0;
    for (let i = 0; i < X.last; i++) { const u = X.tot[i] * (v === 'det' ? SIGMA[i] * 1e43 : 1) / (DE / 1000); if (u > max) max = u; }      // without oscillation, so that the scale stands still
    if (!(max > 0)) max = 1;
    if (v === 'log') {
      const top = Math.ceil(Math.log10(max) + 0.05), bot = top - 6;
      return { y: (u) => (u > 0 ? G.yBase - Math.min(1, Math.max(0, (Math.log10(u) - bot) / (top - bot))) * H : G.yBase), max: Math.pow(10, top), top, bot, unit: 'per fission per MeV' };
    }
    max *= 1.12;
    return { y: (u) => G.yBase - (u / max) * H, max, unit: v === 'det' ? '10⁻⁴³ cm² per fission per MeV' : 'per fission per MeV' };
  }
  const mean = (a, i, n) => { let s = 0; for (let j = i; j < i + n; j++) s += a[j]; return s / n; };

  function sky() {
    const g = cx.createLinearGradient(0, 0, 0, G.yBase);
    g.addColorStop(0, '#1f5468'); g.addColorStop(0.26, '#5d9d99'); g.addColorStop(0.55, '#c9d6a8'); g.addColorStop(0.8, '#f3d9a0'); g.addColorStop(1, '#f7c487');
    cx.fillStyle = g; cx.fillRect(0, 0, G.w, G.yBase);
    cx.fillStyle = 'rgba(255,240,196,.85)'; cx.beginPath(); cx.arc(G.x1 - (G.x1 - G.x0) * 0.13, G.yTop + (G.yBase - G.yTop) * 0.2, Math.min(54, G.w * 0.05 + 14), 0, 7); cx.fill();
    cx.fillStyle = 'rgba(255,248,225,.5)';
    const band = (x, y, w) => { cx.beginPath(); cx.roundRect(x, y, w, 9, 5); cx.fill(); };
    const pw = G.x1 - G.x0, ph = G.yBase - G.yTop;
    band(G.x0 + pw * 0.52, G.yTop + ph * 0.14, pw * 0.2); band(G.x0 + pw * 0.6, G.yTop + ph * 0.14 + 15, pw * 0.26); band(G.x0 + pw * 0.3, G.yTop + ph * 0.3, pw * 0.14);
  }
  function hillExact(sc) {
    const lay = layersNow(), n = X.last; if (n < 2) return;
    const cum = new Float64Array(n), prev = new Float64Array(n), share = S.view === 'share';
    const yv = (i, c) => sc.y(share ? (X.tot[i] > 0 ? Math.min(1, c / X.tot[i]) : 0) : c);
    const xs = new Float64Array(n); for (let i = 0; i < n; i++) xs[i] = xOf((i + 0.5) * DE);
    const boxes = [];
    for (const l of lay) {
      prev.set(cum);
      const part = share ? l.sp : shown(l.sp);
      for (let i = 0; i < n; i++) cum[i] += part[i];
      cx.beginPath(); cx.moveTo(xs[0], yv(0, cum[0]));
      for (let i = 1; i < n; i++) cx.lineTo(xs[i], yv(i, cum[i]));
      for (let i = n - 1; i >= 0; i--) cx.lineTo(xs[i], yv(i, prev[i]));
      cx.closePath(); cx.fillStyle = l.col; cx.fill();
      if (S.layers === 'parent') {
        cx.strokeStyle = 'rgba(28,42,51,.55)'; cx.lineWidth = 0.75; cx.stroke();
        let best = 0, bi = -1;
        for (let i = 20; i < n - 4; i += 4) { const t = yv(i, prev[i]) - yv(i, cum[i]); if (t > best) { best = t; bi = i; } }
        if (best > 17 && l.i >= 0) boxes.push({ x: xs[bi], y: (yv(bi, prev[bi]) + yv(bi, cum[bi])) / 2, t: l.label, col: l.col });
      }
    }
    if (S.view === 'det' && S.L > 0) {                      // what it would be without oscillation
      cx.beginPath(); for (let i = 0; i < n; i++) cx.lineTo(xs[i], sc.y(lines().free[i]));
      cx.setLineDash([7, 5]); cx.strokeStyle = INK; cx.lineWidth = 1.6; cx.stroke(); cx.setLineDash([]);
    }
    const other = S.view === 'det' && lines().other;
    // the ink edge along the top
    cx.beginPath(); cx.moveTo(xs[0], yv(0, cum[0])); for (let i = 1; i < n; i++) cx.lineTo(xs[i], yv(i, cum[i]));
    cx.strokeStyle = INK; cx.lineWidth = 2; cx.lineJoin = 'round'; cx.stroke();
    if (other) { cx.beginPath(); for (let i = 0; i < n; i++) cx.lineTo(xs[i], sc.y(other[i])); cx.strokeStyle = OTHER; cx.lineWidth = 1.8; cx.stroke(); }
    cx.font = '700 14px Raised, "Source Sans 3", sans-serif'; cx.textAlign = 'center'; cx.textBaseline = 'middle';
    for (const b of boxes) { cx.fillStyle = lum(b.col) > 0.5 ? INK : '#fff8e6'; cx.fillText(b.t, b.x, b.y + 1); }
  }
  const lum = (hex) => { const v = parseInt(hex.slice(1), 16); return (0.299 * (v >> 16) + 0.587 * (v >> 8 & 255) + 0.114 * (v & 255)) / 255; };
  // the sand as a detector sees it: each column's grains weighted, and spread over the columns where they are reconstructed
  function sandSeen() {
    if (!detected.sand) {
      detected.sand = Array.from({ length: NB }, (_, c) => { const one = new Float64Array(NE); for (let i = c * CB; i < (c + 1) * CB; i++) one[i] = seen[i] * 1e43 / CB; const s = R.smear(blur, one), out = []; for (let d = 0; d < NB; d++) { const v = mean(s, d * CB, CB) * CB; if (v > 0) out.push([d, v]); } return out; });
    }
    const out = new Float64Array(NB * NC);
    for (let c = 0; c < NB; c++) for (let j = 0; j < NC; j++) { const v = mc[c * NC + j]; if (v) for (const [d, k] of detected.sand[c]) out[d * NC + j] += v * k; }
    return out;
  }
  function hillSand(sc) {
    const F = Math.max(1, P.fissions), colW = (G.x1 - G.x0) / (XMAX / (DE * CB)), wMeV = DE * CB / 1000, H = G.yBase - G.yTop;
    const lin = S.view === 'emit' || S.view === 'det';
    // while there are few grains, each is drawn as tall as a column is wide; the pile grows into the dashed line
    const F0 = lin ? (H / sc.max) / (wMeV * colW) * (S.view === 'det' ? 6 : 1) : 1, grow = lin ? Math.min(1, F / F0) : 1;
    const pile = S.view === 'det' ? sandSeen() : mc, k = 1 / (F * wMeV);
    for (let c = 0; c < XMAX / (DE * CB); c++) {
      const o = c * NC;
      let tot = 0; for (let j = 0; j < NC; j++) tot += pile[o + j];
      if (!tot) continue;
      const x = G.x0 + c * colW; let cum = 0, y0 = G.yBase;
      for (let j = NC - 1; j >= 0; j--) {
        const v = pile[o + j]; if (!v) continue;
        cum += v;
        const y1 = S.view === 'share' ? sc.y(cum / tot) : S.view === 'log' ? sc.y(cum * k) : G.yBase - (G.yBase - sc.y(cum * k)) * grow;
        cx.fillStyle = CLS[j].col; cx.fillRect(x, y1, colW + 0.5, y0 - y1 + 0.5); y0 = y1;
      }
      if (S.view === 'emit' && grow < 1 && colW >= 3) {
        cx.fillStyle = 'rgba(28,42,51,.4)';
        for (let g = 1; g <= tot && g < 90; g++) cx.fillRect(x, G.yBase - g * colW, colW, 0.75);
        cx.fillRect(x + colW - 0.5, G.yBase - tot * colW, 0.75, tot * colW);
      }
    }
    if (S.view !== 'share' && X.last > 1) {                 // the shape it is heading for
      cx.beginPath(); const goal = shown(X.tot);
      for (let i = 0; i < X.last; i++) { const y = sc.y(goal[i]); if (i) cx.lineTo(xOf((i + 0.5) * DE), y); else cx.moveTo(xOf(0.5 * DE), y); }
      cx.setLineDash([7, 5]); cx.strokeStyle = INK; cx.lineWidth = 1.6; cx.stroke(); cx.setLineDash([]);
    }
  }
  function grainOverlay() {
    if (!grainTex) {
      const t = document.createElement('canvas'); t.width = t.height = 128; const c = t.getContext('2d'), d = c.createImageData(128, 128);
      for (let i = 0; i < d.data.length; i += 4) { const v = Math.random(); d.data[i] = d.data[i + 1] = d.data[i + 2] = v < 0.5 ? 0 : 255; d.data[i + 3] = Math.abs(v - 0.5) * 46; }
      c.putImageData(d, 0, 0); grainTex = cx.createPattern(t, 'repeat');
    }
    cx.save(); cx.globalCompositeOperation = 'source-atop'; cx.fillStyle = grainTex; cx.fillRect(G.x0, G.yTop - 40, G.x1 - G.x0, G.yBase - G.yTop + 40); cx.restore();
  }
  function axes(sc) {
    // the ground: energy scale and the key to the colours
    cx.fillStyle = INK; cx.fillRect(0, G.yBase, G.w, G.h - G.yBase);
    cx.fillStyle = PAPER; cx.font = '600 15px Raised, "Source Sans 3", sans-serif'; cx.textAlign = 'center'; cx.textBaseline = 'top';
    for (let e = 0; e <= 10; e++) { const x = xOf(e * 1000); cx.fillRect(x - 1, G.yBase, 2, 7); if (G.w > 560 || e % 2 === 0) cx.fillText(String(e), x, G.yBase + 9); }
    cx.font = '400 14px Raised, "Source Sans 3", sans-serif'; cx.fillStyle = 'rgba(244,234,210,.8)';
    cx.fillText((S.view === 'det' && blur ? 'reconstructed ' : '') + 'antineutrino energy, MeV', xOf(5000), G.yBase + 29);
    // the threshold
    const xt = xOf(IBD_THR);
    cx.setLineDash([3, 4]); cx.strokeStyle = INK; cx.lineWidth = 1.5; cx.beginPath(); cx.moveTo(xt, G.yTop - 24); cx.lineTo(xt, G.yBase); cx.stroke(); cx.setLineDash([]);
    cx.fillStyle = INK; cx.textAlign = 'left'; cx.textBaseline = 'bottom'; cx.font = '600 13.5px Raised, "Source Sans 3", sans-serif';
    cx.fillText('1.806 MeV inverse beta decay threshold', xt + 6, G.yTop - 8);
    // the height scale
    cx.textAlign = 'right'; cx.textBaseline = 'middle'; cx.font = '600 13px Raised, "Source Sans 3", sans-serif';
    const tick = (y, t) => { cx.fillStyle = INK; cx.fillRect(G.x0 - 6, y - 0.75, 6, 1.5); cx.fillText(t, G.x0 - 9, y); };
    if (S.view === 'share') [0, 0.25, 0.5, 0.75, 1].forEach((u) => tick(sc.y(u), Math.round(u * 100) + '%'));
    else if (S.view === 'log') for (let d = sc.bot + 1; d <= sc.top; d++) tick(sc.y(Math.pow(10, d)), d === 0 ? '1' : d === 1 ? '10' : '10' + String(d).replace('-', '⁻').replace(/\d/g, (c) => '⁰¹²³⁴⁵⁶⁷⁸⁹'[c]));
    else { const step = niceStep(sc.max / 4); for (let u = 0; u <= sc.max * 0.96; u += step) tick(sc.y(u), String(+u.toPrecision(3))); }
    if (sc.unit) { cx.save(); cx.translate(13, (G.yTop + G.yBase) / 2); cx.rotate(-Math.PI / 2); cx.textAlign = 'center'; cx.font = '400 13px Raised, "Source Sans 3", sans-serif'; cx.fillStyle = INK; cx.fillText(sc.unit, 0, 0); cx.restore(); }
    legend();
  }
  const narrow = () => G.w < 700;
  const niceStep = (v) => { const p = Math.pow(10, Math.floor(Math.log10(v))), m = v / p; return (m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10) * p; };
  function legend() {
    const y = G.yBase + (narrow() ? 70 : 52), h = 16, x0 = G.x0, w = narrow() ? G.w - x0 - 16 : Math.max(150, Math.min(470, G.w - 470));
    cx.textBaseline = 'top'; cx.textAlign = 'left'; cx.font = '400 13px Raised, "Source Sans 3", sans-serif'; cx.fillStyle = 'rgba(244,234,210,.85)';
    if (S.layers === 'parent') {
      const L = parents().layers.slice().reverse(), per = narrow() ? 6 : 9, cw2 = Math.min(62, (G.w - x0 - (narrow() ? 10 : 330)) / per);
      cx.font = '600 13px Raised, "Source Sans 3", sans-serif'; cx.textBaseline = 'middle';
      L.forEach((l, j) => {
        const gx = x0 + (j % per) * cw2, gy = y + 6 + Math.floor(j / per) * 19;
        cx.fillStyle = l.col; cx.fillRect(gx, gy - 6, 11, 11); cx.strokeStyle = PAPER; cx.lineWidth = 0.75; cx.strokeRect(gx, gy - 6, 11, 11);
        cx.fillStyle = PAPER; cx.fillText(l.i < 0 ? 'the rest' : l.label, gx + 15, gy + 0.5);
      });
      return;
    }
    const lo = S.off, hi = S.off + S.on, cw = w / NC;
    for (let k = 0; k < NC; k++) {
      const inside = Math.min(EDGES[k + 1], hi) > Math.max(EDGES[k], lo);
      cx.fillStyle = inside ? CLS[k].col : 'rgba(244,234,210,.14)'; cx.fillRect(x0 + k * cw, y, cw + 0.5, h);
    }
    cx.strokeStyle = PAPER; cx.lineWidth = 1; cx.strokeRect(x0 - 0.5, y - 0.5, w + 1, h + 1);
    cx.fillStyle = 'rgba(244,234,210,.85)'; cx.textAlign = 'center';
    const marks = [[1, '1 s'], [60, '1 min'], [3600, '1 h'], [DAY, '1 d'], [30 * DAY, '30 d'], [YEAR, '1 y'], [30 * YEAR, '30 y']];
    for (const [t, s] of marks) { if (w < 300 && (s === '1 min' || s === '30 d' || s === '30 y')) continue; const x = x0 + EDGES.indexOf(t) * cw; cx.fillRect(x - 0.5, y + h, 1, 4); cx.fillText(s, x, y + h + 5); }
    cx.textAlign = 'left'; cx.fillText('time from fission to emission', x0, y - 17);
  }
  function overlays(sc) {
    // the chosen energy window
    const xa = xOf(Math.min(S.win[0], XMAX)), xb = xOf(Math.min(S.win[1], XMAX));
    cx.fillStyle = 'rgba(255,250,235,.16)'; cx.fillRect(xa, G.yTop, Math.max(1, xb - xa), G.yBase - G.yTop);
    cx.fillStyle = 'rgba(28,42,51,.55)'; cx.fillRect(xa - 0.5, G.yTop, 1, G.yBase - G.yTop); cx.fillRect(xb - 0.5, G.yTop, 1, G.yBase - G.yTop);
    cx.fillStyle = PAPER; cx.fillRect(xa - 1, G.yBase, Math.max(2, xb - xa + 2), 5);
    // one nuclide picked out
    if (S.pick >= 0 && X.W[S.pick] > 0) {
      const i = S.pick, o = i * NE, n = Math.min(M.top[i], X.last), w = X.W[i]; if (n > 1) {
        if (X.one?.i !== i) X.one = { i, sp: Float64Array.from({ length: NE }, (_, e) => w * M.spec[o + e]) };
        const mine = S.view === 'share' ? null : shown(X.one.sp), yv = (e) => sc.y(mine ? mine[e] : X.tot[e] > 0 ? X.one.sp[e] / X.tot[e] : 0);
        cx.beginPath(); cx.moveTo(xOf(0.5 * DE), G.yBase);
        let py = G.yBase, pe = 0;
        for (let e = 0; e < n; e++) { const y = yv(e); cx.lineTo(xOf((e + 0.5) * DE), y); if (y < py) { py = y; pe = e; } }
        cx.lineTo(xOf((n - 0.5) * DE), G.yBase); cx.closePath();
        cx.fillStyle = 'rgba(255,255,255,.42)'; cx.fill(); cx.strokeStyle = INK; cx.lineWidth = 3.5; cx.stroke(); cx.strokeStyle = '#fffdf5'; cx.lineWidth = 1.6; cx.stroke();
        cx.font = '700 15px Raised, "Source Sans 3", sans-serif'; cx.textAlign = 'center'; cx.textBaseline = 'bottom';
        const t = M.nuc[i].label, tw = cx.measureText(t).width + 10, tx = Math.min(G.x1 - tw / 2, Math.max(G.x0 + tw / 2, xOf((pe + 0.5) * DE)));
        cx.fillStyle = INK; cx.fillRect(tx - tw / 2, py - 25, tw, 21); cx.fillStyle = PAPER; cx.fillText(t, tx, py - 6);
      }
    }
    // falling grains
    for (const g of P.grains) {
      const x = xOf(g.e), s = g.slow ? 7 : 3.5;
      cx.fillStyle = g.col; cx.fillRect(x - s / 2, g.y - s / 2, s, s); cx.strokeStyle = 'rgba(28,42,51,.7)'; cx.lineWidth = 0.75; cx.strokeRect(x - s / 2, g.y - s / 2, s, s);
      if (g.lab) { cx.font = '700 13.5px Raised, "Source Sans 3", sans-serif'; cx.textAlign = 'left'; cx.textBaseline = 'middle'; cx.fillStyle = INK; cx.fillText(g.lab, x + 7, g.y); }
    }
    if (hover) { cx.fillStyle = 'rgba(28,42,51,.75)'; cx.fillRect(xOf(hover.e) - 0.5, G.yTop - 8, 1, G.yBase - G.yTop + 8); }
  }
  let dirty = true, hover = null, lastFrame = 0;
  function pileTop(c, sc) {                                  // where a grain falling into column c comes to rest
    if (S.view !== 'emit') return G.yBase - 4;
    let tot = 0; for (let j = 0; j < NC; j++) tot += mc[c * NC + j];
    const F = Math.max(1, P.fissions), colW = (G.x1 - G.x0) / (XMAX / (DE * CB)), wMeV = DE * CB / 1000, F0 = ((G.yBase - G.yTop) / sc.max) / (wMeV * colW);
    return G.yBase - (G.yBase - sc.y(tot / (F * wMeV))) * Math.min(1, F / F0);
  }
  function frame(now) {
    requestAnimationFrame(frame);
    if (!X || document.hidden) { lastFrame = now; return; }
    const dt = Math.min(0.05, (now - lastFrame) / 1000 || 0.016); lastFrame = now;
    pour(now, dt);
    const sc = scale();
    if (P.grains.length) {
      for (const g of P.grains) {
        g.vy += (g.slow ? 420 : 1500) * dt; g.y += g.vy * dt;
        if (g.y >= pileTop(Math.floor(g.cell / NC), sc)) { g.done = true; mc[g.cell]++; }
      }
      P.grains = P.grains.filter((g) => !g.done); dirty = true;
    }
    if (S.mode === 'sand' && P.run) dirty = true;
    if (!dirty) return; dirty = false;
    cx.setTransform(G.dpr, 0, 0, G.dpr, 0, 0);
    cx.clearRect(0, 0, G.w, G.h);
    // the hill is drawn alone first, so that the grain texture can be laid on it only
    cx.save(); cx.beginPath(); cx.rect(G.x0, 0, G.x1 - G.x0, G.yBase); cx.clip();
    if (S.mode === 'sand') hillSand(sc); else hillExact(sc);
    grainOverlay();
    cx.restore();
    cx.globalCompositeOperation = 'destination-over'; sky(); cx.globalCompositeOperation = 'source-over';
    axes(sc); overlays(sc);
    $('#count').textContent = S.mode === 'sand' ? `${num(P.fissions, 0)} fission${P.fissions === 1 ? '' : 's'}, ${num(P.n, 0)} antineutrinos${P.full ? ' (full)' : ''}` : '';
  }

  /* ---------- the panel ---------- */
  function who() {
    const [a, b] = S.win, det = S.view === 'det';
    const list = between(a, b), key = det ? 'ibd' : 'n', tot = list.reduce((s, x) => s + x[key], 0);
    const shown = list.slice(0, S.more ? 40 : 10);
    $('#who-sum').innerHTML = tot > 0
      ? `${num(list.length, 0)} nuclides emit ${det ? 'a yield of <b>' + sig(tot * 1e43, 3) + '</b> ×10⁻⁴³ cm²' : '<b>' + sig(tot, 3) + '</b> antineutrinos'} per fission in this window. Shares of ${det ? 'that yield' : 'them'}`
      : 'Nothing is emitted in this window.';
    $('#who').innerHTML = shown.map((x) => {
      const n = M.nuc[x.i], p = 100 * x[key] / tot;
      return `<li><button type="button" data-i="${x.i}"><span class="nm">${n.label}</span><span class="bar"><i style="width:${Math.min(100, p / (100 * shown[0][key] / tot) * 100).toFixed(1)}%"></i></span><span class="pc">${p >= 10 ? p.toFixed(1) : p.toFixed(2)}%</span><span></span><span class="hl">half-life ${fmtHalf(n)}${n.f ? ' · <span class="model">model spectrum</span>' : ''}</span></button></li>`;
    }).join('');
    $('#b-more').hidden = list.length <= 10; $('#b-more').textContent = S.more ? 'Show fewer' : 'Show more';
    who.list = list; who.tot = tot; who.key = key;
  }
  function readout() {
    const T = X.T;
    $('#r-n').textContent = num(T.n, 3);
    $('#r-above').innerHTML = `${num(T.above, 3)} <small>${T.n > 0 ? (100 * T.above / T.n).toFixed(1) + '%' : ''}</small>`;
    $('#r-ibd').innerHTML = `${num(T.ibd * 1e43, 3)} <small>×10⁻⁴³ cm²</small>`;
    $('#r-mean').innerHTML = `${num(T.mean / 1000, 3)} <small>MeV</small>`;
    const p = +$('#d-p').value, l = S.L, np = +$('#d-n').value * 1e30;
    const efis = S.fr.reduce((s, f, i) => s + f * EFIS[i], 0), fis = p * 1e9 / (efis * 1.602176634e-13);
    let y = 0; for (let i = 0; i < NE; i++) y += X.tot[i] * seen[i];
    const power = (v) => sig(v, 3).replace(/\^(.+)$/, '<sup>$1</sup>'), rate = fis * y * np / (4 * Math.PI * l * l * 1e4) * DAY;
    $('#d-out').innerHTML = p > 0 && l > 0 && np > 0 ? `${power(rate < 1 ? rate * 365.25 : rate)} <small>events a ${rate < 1 ? 'year' : 'day'} · ${power(fis)} fissions a second${T.ibd > 0 ? ` · ${(100 * y / T.ibd).toFixed(1)}% of the rate without oscillation` : ''}</small>` : '';
    $('#time-note').textContent = S.off > 0 ? 'Counts are per fission before shutdown.' : S.on === Infinity ? 'In equilibrium.' : '';
    const sum = S.raw.reduce((s, v) => s + v, 0);
    $('#fuel-note').textContent = Math.abs(sum - 100) > 0.05 && sum > 0 ? `These add up to ${+sum.toFixed(1)} and are scaled to 100.` : '';
    $('#view-note').textContent = { emit: '', log: '', det: `Each antineutrino is weighted by the inverse beta decay cross section and its chance to reach ${km()} km without changing flavour.` + (S.mode === 'exact' && S.L > 0 ? ' The dashed line is without oscillation.' + (S.other ? ` The blue line is ${S.inverted ? 'normal' : 'inverted'} ordering.` : '') : ''), share: 'Share of each layer at each energy.' }[S.view] + (S.mode === 'sand' && S.layers === 'wait' && S.view !== 'share' ? (S.view === 'emit' || S.view === 'log' ? '' : ' ') + 'The dashed line is the full spectrum.' : '');
  }
  function refresh(keepSand) {
    compute(); if (!keepSand) rebin();
    readout(); who(); writeHash(); dirty = true;
  }
  function syncSliders() {
    for (const [id, arr, key] of [['#t-on', ON, 'on'], ['#t-off', OFF, 'off']]) {
      const el = $(id), v = arr[+el.value]; S[key] = v;
      el.style.setProperty('--p', (100 * el.value / el.max) + '%');
      const txt = key === 'off' && v === 0 ? 'no time (still running)' : fmtT(v);
      $(id === '#t-on' ? '#o-on' : '#o-off').textContent = txt; el.setAttribute('aria-valuetext', txt);
    }
  }
  // the distance slider: 10 m to 300 km, logarithmic
  const km = () => +(S.L / 1000).toPrecision(4);
  function syncDistance(typed) {
    const el = $('#d-s'), v = Math.min(1000, Math.max(0, 1000 * Math.log(S.L / 10) / Math.log(3e4)));
    if (!typed) $('#d-l').value = km();
    el.value = v; el.style.setProperty('--p', v / 10 + '%'); el.setAttribute('aria-valuetext', km() + ' km');
    const r = $('#d-r'), txt = S.res ? S.res + '%' : 'perfect';
    r.value = S.res; r.style.setProperty('--p', 10 * S.res + '%'); r.setAttribute('aria-valuetext', txt); $('#o-r').textContent = txt; $('#d-c').checked = S.other;
  }
  function setFuel(raw, fromInputs) {
    const v = raw.map((x) => (x > 0 && isFinite(x) ? x : 0)), s = v.reduce((a, b) => a + b, 0);
    if (!(s > 0)) return false;
    S.raw = v; S.fr = v.map((x) => x / s);
    if (!fromInputs) v.forEach((x, i) => { $('#f' + i).value = x; });
    return true;
  }
  function writeHash() {
    const h = `f=${S.raw.join(',')}&on=${$('#t-on').value}&off=${$('#t-off').value}&v=${S.view}&l=${S.layers}&m=${S.mode}&w=${S.win[0] / 1000},${S.win[1] / 1000}&d=${km()}${S.inverted ? '&o=io' : ''}${S.res ? '&r=' + S.res : ''}${S.other ? '&c=1' : ''}`;
    try { history.replaceState(null, '', '#' + h); } catch (e) { /* opened from a file in a browser that forbids it */ }
  }
  function readHash() {
    const q = new URLSearchParams(location.hash.slice(1));
    if (q.get('f')) setFuel(q.get('f').split(',').map(Number).slice(0, 4).concat([0, 0, 0, 0]).slice(0, 4));
    for (const [k, id, arr] of [['on', '#t-on', ON], ['off', '#t-off', OFF]]) { const v = parseInt(q.get(k), 10); if (v >= 0 && v < arr.length) $(id).value = v; }
    const set = (name, val, ok) => { if (ok.includes(val)) { S[name === 'view' ? 'view' : name] = val; const el = document.querySelector(`input[name="${name}"][value="${val}"]`); if (el) el.checked = true; } };
    set('view', q.get('v'), ['emit', 'log', 'det', 'share']); set('layers', q.get('l'), ['wait', 'parent']); set('mode', q.get('m'), ['sand', 'exact']);
    if (S.layers === 'parent') { S.mode = 'exact'; document.querySelector('input[name="mode"][value="exact"]').checked = true; }
    if (+q.get('d') > 0) S.L = Math.min(1000, +q.get('d')) * 1000;
    if (q.get('o') === 'io') { S.inverted = true; document.querySelector('input[name="order"][value="io"]').checked = true; }
    if (+q.get('r') > 0) S.res = Math.min(10, +(+q.get('r')).toFixed(1));
    S.other = q.get('c') === '1';
    const w = (q.get('w') || '').split(',').map(Number);
    if (w.length === 2 && w[1] > w[0] && w[0] >= 0) setWin(w[0] * 1000, w[1] * 1000, true);
  }
  function setWin(a, b, quiet) {
    a = Math.max(0, Math.round(a / DE) * DE); b = Math.min(NE * DE, Math.round(b / DE) * DE); if (b <= a) b = a + DE;
    S.win = [a, b]; $('#w-a').value = +(a / 1000).toFixed(2); $('#w-b').value = +(b / 1000).toFixed(2);
    if (!quiet) { who(); writeHash(); dirty = true; }
  }

  /* ---------- one nuclide ---------- */
  function openNuclide(i) {
    const n = M.nuc[i]; mark(i);
    $('#nuc-h').textContent = n.label;
    const per = [0, 1, 2, 3].map((f) => R.decaysPerFission(M, f, S.on, S.off)[i]);
    let ibd = 0, o = i * NE; for (let e = 0; e < M.top[i]; e++) ibd += M.spec[o + e] * SIGMA[e];
    const shareN = X.T.n > 0 ? 100 * X.W[i] * M.perDecay[i] / X.T.n : 0, shareI = X.T.ibd > 0 ? 100 * X.W[i] * ibd / X.T.ibd : 0;
    const modes = (n.md || []).map((m) => `${({ 1: 'β⁻', 15: 'β⁻ n', 155: 'β⁻ 2n', 1555: 'β⁻ 3n', 2: 'electron capture or β⁺', 3: 'isomeric transition', 4: 'α', 11: 'double β⁻', 14: 'β⁻ α', 5: 'n' }[m[0]] || 'mode ' + m[0])} ${sig(100 * m[1], 4)}%${m[2] >= 0 ? ' to ' + M.nuc[m[2]].label : ''}`).join('; ');
    const br = (n.b || []).slice().sort((p, q) => q[1] - p[1]).slice(0, 8);
    const src = !n.l ? 'Not in the decay sublibrary. It is assumed to β-decay at once and its antineutrinos are not counted.'
      : n.f ? `The library gives only a calculated electron spectrum for it. Here that spectrum is fitted with ${n.b.length} allowed branches to get the antineutrinos.`
      : n.b ? `${n.b.length} β⁻ branch${n.b.length > 1 ? 'es' : ''} in the library${n.src ? '' : ', from ENSDF'}.` : n.s ? '' : 'The library lists no β⁻ spectrum for it.';
    const TAGS = { G: 'Greenwood et al. (1997)', A: 'Algora et al. (2010)', R: 'Rasco et al. (2016)' };
    const basis = !n.src ? '' : n.src === 'T' ? ' The library adjusted the intensities to the electron spectrum measured by Tengblad et al.'
      : n.src[1] === 'i' ? ` Intensities are from the total absorption measurement of ${TAGS[n.src[0]]}.`
      : ` The library takes the mean energies from the total absorption measurement of ${TAGS[n.src[0]]}${n.mb ? ` (mean β energy ${num(n.mb[0], 0)} keV)` : ''}, but the spectrum used here is ${n.f ? 'the calculated one' : 'from the branches seen with γ rays'}${n.mb ? `, which gives ${num(n.mb[1], 0)} keV` : ''}.`;
    const sym = R.SYM[n.z];
    $('#nuc-b').innerHTML = `
      <dl class="facts">
      <dt>Half-life</dt><dd>${fmtHalf(n)}</dd>
      ${modes ? `<dt>Decays</dt><dd>${modes}</dd>` : ''}
      ${n.qBeta ? `<dt>Q(β⁻)</dt><dd>${num(n.qBeta / 1000, 3)} MeV</dd>` : ''}
      ${M.perDecay[i] > 0 ? `<dt>Antineutrinos</dt><dd>${num(M.perDecay[i], 3)} per decay, with an IBD yield of ${num(ibd * 1e43, 3)} ×10⁻⁴³ cm² per decay</dd>` : ''}
      ${X.W[i] > 0 ? `<dt>In this spectrum</dt><dd>${sig(X.W[i], 3)} decays per fission, ${sig(shareN, 3)}% of the antineutrinos and ${sig(shareI, 3)}% of the IBD yield</dd>` : ''}
    </dl>
    <p>${src}${basis}</p>
    ${M.perDecay[i] > 0 ? '<canvas id="nuc-c" width="1280" height="300" role="img" aria-label="Antineutrino spectrum per decay"></canvas><p class="note">Antineutrinos per decay per MeV from 0 to 10 MeV. Ticks mark the branch endpoints.</p>' : ''}
    <h3>Yield per fission</h3>
    <table><tr><th>Fuel</th><th>Independent</th><th>Cumulative (library)</th><th>Decays now</th></tr>
    ${[0, 1, 2, 3].map((f) => `<tr><td>${FUEL[f]}</td><td>${sig(n.yi[f], 4)}</td><td>${sig(n.yc[f], 4)}</td><td>${sig(per[f], 4)}</td></tr>`).join('')}</table>
    ${br.length ? `<h3>${n.f ? 'Fitted' : 'Strongest'} branches</h3><table><tr><th>Endpoint, MeV</th><th>Per 100 decays</th><th>Shape</th></tr>${br.map((b) => `<tr><td>${num(b[0] / 1000, 3)}</td><td>${sig(100 * b[1], 4)}</td><td>${['', 'allowed shape', 'first forbidden unique', 'second forbidden unique'][b[2] || 1]}</td></tr>`).join('')}</table>` : ''}
    ${n.l && !n.f && n.b ? `<p><a href="https://www.nndc.bnl.gov/nudat3/decaysearchdirect.jsp?nuc=${n.a}${sym}&amp;unc=NDS" target="_blank" rel="noopener">Decay radiation in NuDat</a></p>` : ''}
    ${n.l ? `<p><a class="ours" href="../nuclide/${sym}-${n.a}">Nuclide page</a></p>` : ''}
    <p><button type="button" id="nuc-clear">Stop marking it</button></p>`;
    $('#nuc-d').showModal();
    const c = $('#nuc-c');
    if (c) {
      const g = c.getContext('2d'), w = c.width, h = c.height; let max = 0;
      for (let e = 0; e < M.top[i]; e++) max = Math.max(max, M.spec[o + e]);
      g.fillStyle = '#e4572e'; g.beginPath(); g.moveTo(0, h);
      for (let e = 0; e < Math.min(NX, M.top[i]); e++) g.lineTo((e + 0.5) / NX * w, h - 8 - (M.spec[o + e] / max) * (h - 44));
      g.lineTo(Math.min(NX, M.top[i]) / NX * w, h); g.closePath(); g.fill(); g.strokeStyle = INK; g.lineWidth = 3; g.stroke();
      g.fillStyle = INK; for (const b of n.b) g.fillRect(b[0] / XMAX * w - 1, 0, 2, 8 + 22 * Math.sqrt(Math.min(1, b[1])));
      g.font = '600 26px Raised, "Source Sans 3", sans-serif'; g.textBaseline = 'bottom';
      for (let e = 1; e < 10; e++) { g.fillRect(e / 10 * w - 1, h - 10, 2, 10); g.fillText(String(e), e / 10 * w + 6, h - 2); }
      g.textAlign = 'right'; g.textBaseline = 'top'; g.fillText('peak ' + sig(max / (DE / 1000), 3) + ' per MeV', w - 10, 40);
    }
    $('#nuc-clear').addEventListener('click', () => { mark(-1); $('#nuc-d').close(); });
  }
  function mark(i) {
    S.pick = i; dirty = true;
    $('#marked').hidden = i < 0;
    if (i >= 0) $('#marked-name').textContent = M.nuc[i].label;
  }
  function find(text) {
    const m = String(text).trim().match(/^(?:(\d{1,3})\s*-?\s*([A-Za-z]{1,2})|([A-Za-z]{1,2})\s*-?\s*(\d{1,3}))\s*(m\d?)?$/i);
    if (!m) return -1;
    const a = +(m[1] || m[4]), s = (m[2] || m[3]).toLowerCase(), z = R.SYM.findIndex((x) => x.toLowerCase() === s), iso = m[5] ? (+m[5].slice(1) || 1) : 0;
    return M.nuc.findIndex((n) => n.z === z && n.a === a && n.m === iso);
  }

  /* ---------- sources ---------- */
  function about() {
    const one = (f) => [0, 1, 2, 3].map((j) => (j === f ? 1 : 0)), mix = window.RNU_DATA.mix.text;
    const rows = [0, 1, 2, 3].map((f) => {
      const a = R.totals(R.spectrum(M, R.weights(M, one(f), Infinity, 0, false))), c = R.totals(R.spectrum(M, R.weights(M, one(f), Infinity, 0, true)));
      return { a, c };
    });
    const lit = [['6.69 ± 0.15', '6.28', '6.17 ± 0.17'], ['10.1', '10.14', ''], ['4.36 ± 0.11', '4.42', '4.27 ± 0.26'], ['6.05', '6.23', '']];
    // how much of the present hill rests on what
    const wm = X.W.map((v, i) => (M.nuc[i].f ? v : 0)), sm = R.spectrum(M, wm);
    const part = (a) => { let s = 0, t = 0; for (let e = Math.round(a / DE); e < NE; e++) { s += sm[e]; t += X.tot[e]; } return t > 0 ? (100 * s / t).toFixed(1) + '%' : 'none'; };
    let nb = 0, nm = 0, nmeas = 0, missing = 0, beta = 0;
    for (const n of M.nuc) { if (n.b && n.b.length) { if (n.f) nm++; else nmeas++; nb += n.f ? 0 : n.b.length; } const v = X.W[n.i] * n.brBeta; beta += v; if (!(n.b && n.b.length)) missing += v; }
    const rb = M.nuc[find('92Rb')], rb0 = rb && rb.b ? rb.b.reduce((p, q) => (q[0] > p[0] ? q : p)) : null;
    const tagged = (re) => M.nuc.filter((n) => n.src && re.test(n.src)).map((n) => n.label);
    const gi = tagged(/^Gi$/), ai = tagged(/^Ai$/), ri = tagged(/^Ri$/), mo = M.nuc.filter((n) => n.src && n.src[1] === 'm'), te = tagged(/^T$/);
    // of the mean-only ones, those where the spectrum used here is far from the measured mean
    const off = mo.filter((n) => n.mb && Math.abs(n.mb[1] / n.mb[0] - 1) > 0.1).map((n) => `${n.label} (${num(n.mb[1], 0)} against ${num(n.mb[0], 0)} keV)`);
    $('#about-b').innerHTML = `
      <p>The spectrum is calculated from the neutron-induced fission yields and decay data of <a href="https://www.nndc.bnl.gov/endf-releases/?version=B-VIII.1" target="_blank" rel="noopener">ENDF/B-VIII.1</a> (2024). Yields are for thermal neutrons on ²³⁵U, ²³⁹Pu and ²⁴¹Pu, and for 0.5 MeV neutrons on ²³⁸U. Of ${num(M.N, 0)} nuclides, ${num(nmeas, 0)} have β⁻ branches (${num(nb, 0)} in all) and ${nm} have only a calculated electron spectrum.</p>
  <h3>Method</h3>
  <ul>
  <li>Each fission product starts at its independent yield and decays with the library's half-lives and branchings, including isomers and delayed neutrons. Neutron capture on fission products is not included.</li>
  <li>β⁻ branches have the allowed shape with a point-nucleus Fermi function, or the unique forbidden shape where the library says so. Finite-size, radiative and weak-magnetism corrections are not applied.</li>
  <li>The sand is a simulation. The library does not say which two fragments are produced together, so pairs are drawn with matching charges.</li>
  <li>The detectable spectrum includes the survival of ν̄<sub>e</sub> with three flavours in vacuum, averaged over 10 keV bins. The <a href="https://pdg.lbl.gov/" target="_blank" rel="noopener">PDG 2026</a> values are sin²θ₁₂ = ${mix.s12}, sin²θ₁₃ = ${mix.s13}, Δm²₂₁ = ${mix.dm21} and Δm²₃₂ = ${mix.dm32[0]} (normal ordering) or ${mix.dm32[1]} (inverted ordering). Matter effects are left out. They would raise the yield at 52.5 km by about 1%.</li>
  <li>With an energy resolution r at 1 MeV, the positron's visible energy E is spread by r/√E. The energy shown is the reconstructed E plus 0.78 MeV. The buttons use measured values. JUNO's is 3.4%, from a ⁶⁸Ge source at the centre (<a href="https://arxiv.org/abs/2511.14590" target="_blank" rel="noopener">arXiv:2511.14590</a>). KamLAND's is 6.4% (<a href="https://arxiv.org/abs/1303.4667" target="_blank" rel="noopener">arXiv:1303.4667</a>). Daya Bay's is 8.7%, from its three-term formula at 1 MeV (<a href="https://arxiv.org/abs/1610.04802" target="_blank" rel="noopener">arXiv:1610.04802</a>).</li>
  <li>The line for the other ordering uses PDG's values for that ordering. An experiment also fits the mass splittings, so the difference it can use is smaller than the one drawn.</li>
  <li>The inverse beta decay cross section is from Strumia and Vissani (Phys. Lett. B 564, 42, eq. 25). Energies per fission are from Ma et al. (Phys. Rev. C 88, 014605).</li>
  </ul>
  <h3>Accuracy</h3>
  <p>The library is summed without corrections, so this is not a prediction for an analysis. The table compares IBD yields per fission in equilibrium, in 10⁻⁴³ cm².</p>
  <table><tr><th>Fuel</th><th>This page</th><th>Library's cumulative yields</th><th>Huber and Mueller model</th><th>Summation, Estienne et al. 2019</th><th>Daya Bay, measured</th></tr>
  ${rows.map((r, f) => `<tr><td>${FUEL[f]}</td><td>${num(r.a.ibd * 1e43, 2)}</td><td>${num(r.c.ibd * 1e43, 2)}</td><td>${lit[f][0]}</td><td>${lit[f][1]}</td><td>${lit[f][2]}</td></tr>`).join('')}</table>
  <p class="note">Model and measured values and the "Power reactor" fuel shares (57.1 : 7.6 : 29.9 : 5.4) are from Daya Bay, Phys. Rev. Lett. 118, 251801 (2017). Summation values are from Estienne et al., Phys. Rev. Lett. 123, 022502 (2019), Table I.</p>
  <ul>
  <li>Calculated spectra supply ${part(0)} of all antineutrinos here, ${part(IBD_THR)} above 1.806 MeV, ${part(5000)} above 5 MeV and ${part(8000)} above 8 MeV. ${sig(missing, 2)} of the ${num(beta, 2)} β⁻ decays per fission have no spectrum in the library and are not counted.</li>
  <li>Most decay schemes come from germanium detectors, which miss weak feeding of high-lying levels and so overestimate high-energy branches. Total absorption measurements avoid this. The library uses them for the intensities of ${gi.length + ai.length + ri.length} nuclides, which are ${gi.join(', ')} (Greenwood et al., 1997), ${ai.join(', ')} (Algora et al., 2010) and ${ri.join(', ')} (Rasco et al., 2016). For ${te.length} more (${te.join(', ')}) it uses electron spectra measured by Tengblad et al.</li>
  <li>For ${mo.length} other nuclides the library takes only the mean energies from Greenwood's measurements and keeps the older spectrum. The two differ by more than 10% for ${off.join(', ')}.</li>
  <li>Later total absorption measurements are not in the library, except ¹⁴²Cs. They include ⁸⁶Br, ⁸⁷Br, ⁸⁸Br, ⁹¹Rb, ⁹²Rb, ⁹⁴Rb, ¹⁰⁰Nb and ¹⁰²Nb.</li>
  ${rb0 ? `<li>For ⁹²Rb the library has a ground-state branch of ${Math.round(100 * rb0[1])}%. Two total absorption measurements give 87.5 ± 2.5% (Zakari-Issoufou et al., Phys. Rev. Lett. 115, 102503) and 91 ± 3% (Rasco et al., Phys. Rev. Lett. 117, 092501).</li>` : ''}
  </ul>`;
    $('#about-d').showModal();
  }

  /* ---------- wiring ---------- */
  function csv() {
    const L = [`# Reactor antineutrinos by summation, ENDF/B-VIII.1 yields and decay data (see the page's Sources and limits)`,
      `# fission shares 235U:238U:239Pu:241Pu = ${S.fr.map((v) => +(100 * v).toFixed(2)).join(':')} %; run for ${fmtT(S.on)}; off for ${fmtT(S.off)}`,
      `# per fission: ${X.T.n.toFixed(4)} antineutrinos, ${X.T.above.toFixed(4)} above 1.806 MeV, IBD yield ${(X.T.ibd * 1e43).toFixed(4)}e-43 cm2`,
      `# survival: electron antineutrinos after ${km()} km in vacuum, three flavours, PDG 2026 values, ${S.inverted ? 'inverted' : 'normal'} ordering`,
      `# last column: yield times survival by reconstructed antineutrino energy, ${S.res ? 'energy resolution ' + S.res + '% at 1 MeV' : 'perfect energy resolution'}`,
      'E_low_MeV,E_high_MeV,antineutrinos_per_fission_per_MeV,ibd_yield_1e-43cm2_per_fission_per_MeV,survival,detected_1e-43cm2_per_fission_per_MeV'];
    const end = at(X.tot, seen);
    for (let i = 0; i < NE; i++) L.push(`${(i * DE / 1000).toFixed(2)},${((i + 1) * DE / 1000).toFixed(2)},${(X.tot[i] / (DE / 1000)).toExponential(5)},${(X.tot[i] * SIGMA[i] * 1e43 / (DE / 1000)).toExponential(5)},${alive[i].toFixed(6)},${end[i].toExponential(5)}`);
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([L.join('\n') + '\n'], { type: 'text/csv' })); a.download = 'reactor-antineutrinos.csv';
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }
  function copyList() {
    const rows = [`Nuclide\tHalf-life\t${who.key === 'ibd' ? `IBD yield per fission in window after ${km()} km, cm2` : 'Antineutrinos per fission in window'}\tShare, %`];
    for (const x of who.list.slice(0, 60)) rows.push(`${M.nuc[x.i].plain}\t${fmtHalf(M.nuc[x.i])}\t${x[who.key].toExponential(4)}\t${(100 * x[who.key] / who.tot).toFixed(3)}`);
    const txt = `# ${S.win[0] / 1000} to ${S.win[1] / 1000} MeV; fission shares ${S.fr.map((v) => +(100 * v).toFixed(2)).join(':')} %; run ${fmtT(S.on)}, off ${fmtT(S.off)}\n` + rows.join('\n');
    const done = () => { $('#b-copy').textContent = 'Copied'; setTimeout(() => { $('#b-copy').textContent = 'Copy this list'; }, 1400); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt).then(done, () => {});
  }
  function wire() {
    document.querySelectorAll('input[name="view"]').forEach((el) => el.addEventListener('change', () => { S.view = el.value; X.parents = null; readout(); who(); writeHash(); dirty = true; }));
    const setMode = (m) => { S.mode = m; document.querySelector(`input[name="mode"][value="${m}"]`).checked = true; $('#pour').hidden = m !== 'sand'; $('#trace').hidden = m !== 'sand'; resize(); };
    document.querySelectorAll('input[name="mode"]').forEach((el) => el.addEventListener('change', () => {
      if (el.value === 'sand' && S.layers === 'parent') { S.layers = 'wait'; document.querySelector('input[name="layers"][value="wait"]').checked = true; }
      setMode(el.value); readout(); writeHash(); dirty = true;
    }));
    document.querySelectorAll('input[name="layers"]').forEach((el) => el.addEventListener('change', () => { S.layers = el.value; if (el.value === 'parent') setMode('exact'); readout(); writeHash(); dirty = true; }));
    $('#pour').hidden = S.mode !== 'sand'; $('#trace').hidden = S.mode !== 'sand';
    for (let i = 0; i < 4; i++) $('#f' + i).addEventListener('input', () => { if (setFuel([0, 1, 2, 3].map((j) => +$('#f' + j).value), true)) { clearSand(); P.run = true; $('#b-run').textContent = 'Pause'; refresh(); } });
    $('#presets').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; setFuel(b.dataset.f.split(',').map(Number)); clearSand(); P.run = true; $('#b-run').textContent = 'Pause'; refresh(); });
    for (const id of ['#t-on', '#t-off']) $(id).addEventListener('input', () => { syncSliders(); refresh(); });
    for (const id of ['#d-p', '#d-n']) $(id).addEventListener('input', readout);
    // a new distance or ordering shows in the detectable spectrum, so the picture turns to that
    const moved = (typed) => {
      travel(); syncDistance(typed);
      if (S.view !== 'det') { S.view = 'det'; document.querySelector('input[name="view"][value="det"]').checked = true; }
      if (S.mode !== 'exact') setMode('exact');
      readout(); who(); writeHash(); dirty = true;
    };
    $('#d-s').addEventListener('input', (e) => { S.L = +(10 * Math.pow(3e4, e.target.value / 1000)).toPrecision(3); moved(); });
    $('#d-l').addEventListener('input', (e) => { const v = +e.target.value; if (v > 0 && v <= 1000) { S.L = v * 1000; moved(true); } });
    $('#d-l').addEventListener('change', () => syncDistance());
    $('#sites').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { S.L = b.dataset.l * 1000; S.res = +b.dataset.r; moved(); } });
    $('#d-r').addEventListener('input', (e) => { S.res = +e.target.value; moved(); });
    $('#d-c').addEventListener('change', (e) => { S.other = e.target.checked; moved(); });
    document.querySelectorAll('input[name="order"]').forEach((el) => el.addEventListener('change', () => { S.inverted = el.value === 'io'; moved(); }));
    for (const id of ['#w-a', '#w-b']) $(id).addEventListener('change', () => { const a = +$('#w-a').value, b = +$('#w-b').value; if (isFinite(a) && isFinite(b)) setWin(Math.min(a, b) * 1000, Math.max(a, b) * 1000); });
    $('#who').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) openNuclide(+b.dataset.i); });
    $('#b-more').addEventListener('click', () => { S.more = !S.more; who(); });
    $('#b-copy').addEventListener('click', copyList);
    $('#b-csv').addEventListener('click', csv);
    $('#b-about').addEventListener('click', about);
    $('#find').addEventListener('submit', (e) => { e.preventDefault(); const i = find($('#q').value); $('#find-note').textContent = i < 0 ? 'Not among the fission products here. Write it as 92Rb or Rb-92, and add m for an isomer.' : ''; if (i >= 0) openNuclide(i); });
    // As a name is typed the site suggests nuclides (../static/suggest.js). Kept here: the fission products followed,
    // a nuclide's isomers after its ground state, each with its half-life as this page has it (ENDF/B-VIII.1).
    $('#find').suggestions = (items) => items.flatMap((x) => ['', 'm', 'm2'].map((m) => find(x.slug + m)).filter((i) => i >= 0)).slice(0, 8)
      .map((i) => ({ label: M.nuc[i].label, note: fmtHalf(M.nuc[i]), pick: () => { $('#q').value = M.nuc[i].plain; $('#find-note').textContent = ''; openNuclide(i); } }));
    $('#b-run').addEventListener('click', () => { if (P.full) return; P.run = !P.run; $('#b-run').textContent = P.run ? 'Pause' : 'Pour'; dirty = true; });
    $('#b-one').addEventListener('click', () => { if (P.full) return; P.run = false; $('#b-run').textContent = 'Pour'; const ev = fission(2); if (ev) $('#trace').innerHTML = traceHtml(ev); dirty = true; });
    $('#b-again').addEventListener('click', () => { clearSand(); P.run = true; $('#b-run').textContent = 'Pause'; dirty = true; });
    document.querySelectorAll('dialog').forEach((d) => {
      d.querySelector('[data-close]').addEventListener('click', () => d.close());
      if (!('closedBy' in HTMLDialogElement.prototype)) d.addEventListener('click', (e) => {
        if (e.target !== d) return;
        const r = d.getBoundingClientRect();
        if (r.top <= e.clientY && e.clientY <= r.bottom && r.left <= e.clientX && e.clientX <= r.right) return;
        d.close();
      });
    });
    // the hill: point for a reading, click for a window of 0.1 MeV, drag for a wider one
    const tip = $('#tip'); let down = null;
    const at = (e) => { const r = cv.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
    cv.addEventListener('pointerdown', (e) => { const p = at(e); if (p.x < G.x0 || p.x > G.x1) return; down = { x: p.x, e: eOf(p.x) }; cv.setPointerCapture(e.pointerId); });
    cv.addEventListener('pointermove', (e) => {
      const p = at(e), en = eOf(p.x);
      if (down && Math.abs(p.x - down.x) > 5) setWin(Math.min(down.e, en), Math.max(down.e, en));
      if (p.x < G.x0 || p.x > G.x1 || p.y < G.yTop - 30 || p.y > G.yBase || en > X.last * DE) { hover = null; tip.hidden = true; dirty = true; return; }
      hover = { e: en };
      const top = between(en - 50, en + 50), key = S.view === 'det' ? 'ibd' : 'n', tot = top.reduce((s, x) => s + x[key], 0);
      const bin = Math.min(NE - 1, Math.floor(en / DE));
      tip.innerHTML = `<b>${(en / 1000).toFixed(2)} MeV</b> · ${sig(shown(X.tot)[bin], 3)}${S.view === 'det' ? ' ×10⁻⁴³ cm²' : ''} per MeV${S.view === 'det' ? ` · ${lines().free[bin] > 0 ? (100 * shown(X.tot)[bin] / lines().free[bin]).toFixed(0) : 0}% survive` : ''}<br>${top.slice(0, 3).map((x) => `${M.nuc[x.i].label} ${(100 * x[key] / tot).toFixed(0)}%`).join(' · ')}${top.length > 3 ? ' · ' + (top.length - 3) + ' more' : ''}`;
      tip.hidden = false; tip.style.left = Math.min(G.w - 150, Math.max(150, p.x)) + 'px'; tip.style.top = (Math.max(G.yTop - 34, p.y - 14)) + 'px';
      dirty = true;
    });
    cv.addEventListener('pointerup', (e) => { if (!down) return; const p = at(e); if (Math.abs(p.x - down.x) <= 5) setWin(down.e - 50, down.e + 50); down = null; });
    cv.addEventListener('pointerleave', () => { hover = null; tip.hidden = true; dirty = true; });
    cv.addEventListener('pointercancel', () => { down = null; });
    new ResizeObserver(resize).observe(stage);
    window.addEventListener('keydown', (e) => { if (e.key === 'Escape' && S.pick >= 0 && !document.querySelector('dialog[open]')) mark(-1); });
    $('#b-unmark').addEventListener('click', () => mark(-1));
  }

  function start() {
    M = R.build(window.RNU_DATA);
    readHash(); travel(); syncSliders(); syncDistance(); wire(); resize();
    compute(); rebin(); readout(); who();
    $('#loading').remove();
    P.t0 = performance.now();
    window.RNU_APP = { S, P, M, get X() { return X; }, G, openNuclide, find };
    requestAnimationFrame(frame);
  }
  (document.fonts && document.fonts.ready ? document.fonts.ready : Promise.resolve()).then(() => setTimeout(start, 30), () => setTimeout(start, 30));
})();
