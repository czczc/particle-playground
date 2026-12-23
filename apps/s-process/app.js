/* The s-process: the plate, its paper jacket and the trace. The physics is in core.js. */
(function () {
'use strict';
const SP = window.SP, D = SP.D, KT = SP.KT;
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const plate = $('#plate'), ctx = plate.getContext('2d');
const plot = $('#plot'), pc = plot.getContext('2d');
const tag = $('#tag'), slip = $('#slip');

const N0 = 27.5, N1 = 128.5, Z0 = 23.5, Z1 = 85.5;       // the field of the plate, in neutron and proton number
const INK = '29,43,82', RED = '179,38,27', BLACK = '16,13,9';
const HAND = '"Caveat", cursive', TYPED = '"Special Elite", monospace', TEXT = '"Source Serif 4", serif';
const TAU_MAX = 4, FRAMES = 240;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const SUPS = '⁻⁰¹²³⁴⁵⁶⁷⁸⁹';
/** superscript characters to <sup> elements: the hand and typewriter faces lack some of them */
const SUP = t => String(t).replace(/[⁻⁰¹²³⁴⁵⁶⁷⁸⁹]+/g, m => '<sup>' + [...m].map(ch => '−0123456789'[SUPS.indexOf(ch)]).join('') + '</sup>');

const S = { mode: 'one', tauI: 0, tau0: 0.30, nn: 1e8, kT: 30, src: 'endf', weak: false, view: 'n', pin: null, fast: false };
const V = { s: 10, cx: 78, cy: 55, fit: 10 };
let W = 0, H = 0, DPR = 1, dirty = true, plotDirty = true;
let M = null;                                             // everything that follows from the star's conditions
let I = { img: new Float64Array(SP.nodes.length), y: null };   // what is on the plate now
let hover = null, playing = false;

// ---------------------------------------------------------------- the model
function compute() {
  const p = { kT: S.kT, nn: S.nn, src: S.src };
  const R = SP.rates(p), visit = SP.visits(R);
  const per = SP.timeExposure(p, S.tau0, R), y1 = SP.settled(per);
  const cmp = SP.comparison(per, R);
  const mainSet = cmp.std.filter(u => u.a > 90), lightSet = cmp.std.filter(u => u.a <= 90);
  const G = mainSet.length ? SP.scaleTo(mainSet, y1) : 600;
  const comps = [{ tau0: S.tau0, G }];
  let weak = null;
  if (S.weak && lightSet.length) {
    weak = SP.fit(p, lightSet, 0.01, 0.3, y1.map(v => v * G));
    comps.push({ tau0: weak.tau0, G: weak.G });
  }
  const mix = SP.mixture(p, comps, R);
  const edges = [];
  R.forEach((r, k) => { for (const w of r.ways) edges.push({ k, to: w.to, kind: w.kind, st: visit[k] * w.w / r.tot }); });
  M = { p, R, visit, ypt: SP.yearsPerTau(p), cmp, mainSet, lightSet, G, comps, weak, mix, edges, nc: SP.captures(per),
        std: new Set(cmp.std), branch: new Set(cmp.branch), flash: null,
        rms: mainSet.length ? SP.rms(mainSet, mix.y) : NaN };
}
function frames() {
  if (!M.flash) {
    const taus = []; for (let i = 0; i <= FRAMES; i++) taus.push(TAU_MAX * (i / FRAMES) ** 2);
    M.flash = { taus, F: SP.snapshots(M.p, taus, M.R) };
  }
  return M.flash;
}
function image() {
  const n = SP.nodes.length;
  if (S.mode === 'mix') I = { img: M.mix.x, y: M.mix.y };
  else if (S.mode === 'flash') {
    const f = frames().F[S.tauI], img = new Float64Array(n);
    for (let k = 0; k < n; k++) img[k] = M.G * f[k];
    I = { img, y: SP.settled(img) };
  } else {
    const img = new Float64Array(n);
    if (!one.walkers) img[SP.seed.k] = M.G;
    else for (let k = 0; k < n; k++) img[k] = 10 * one.dwell[k] / one.walkers;      // the image grows with the time spent
    I = { img, y: null };
  }
  dirty = plotDirty = true;
}

// ---------------------------------------------------------------- one nucleus at a time
const one = { dwell: new Float64Array(SP.nodes.length), walkers: 0, edges: new Map(), cur: null, seed: 20261221 };
function clearOne() { one.dwell.fill(0); one.walkers = 0; one.edges.clear(); one.cur = null; }
function stepsOf() {
  const rng = SP.mulberry(one.seed++), steps = [];
  SP.walk(M.p, rng, st => { steps.push(st); if (st.kind === 'a') return false; }, 5000, M.R);
  return steps;
}
function walked(st) { const key = st.u.k + '>' + st.to.k; one.edges.set(key, (one.edges.get(key) || 0) + 1); }
function releaseOne() {
  one.cur = { steps: stepsOf(), i: 0, t: 0, tau: 0, caps: 0, betas: 0, done: false };
  one.walkers++;
}
function release100() {
  one.cur = null;
  for (let w = 0; w < 100; w++) for (const st of stepsOf()) { one.dwell[st.u.k] += st.dwell; walked(st); }
  one.walkers += 100;
}
function tickWalker(ms) {
  const c = one.cur; if (!c || c.done) return;
  let d = ms / 1000 * 0.05 * (S.fast ? 10 : 1);           // 1/mb of exposure per second of watching
  while (d > 0 && !c.done) {
    const st = c.steps[c.i], left = st.dwell - c.t;
    if (d < left) { c.t += d; c.tau += d; one.dwell[st.u.k] += d; d = 0; }
    else {
      one.dwell[st.u.k] += left; c.tau += left; d -= left; c.t = 0; walked(st);
      if (st.kind === 'n') c.caps++; else if (st.kind === 'b-') c.betas++;
      if (++c.i >= c.steps.length) c.done = true;
    }
  }
  image(); reads();
}

// ---------------------------------------------------------------- the plate
function rad(n) {                                          // image radius in squares
  if (!(n > 0)) return 0;
  return clamp(0.08 + 0.135 * (Math.log10(n) + 3.3), 0, 1.0);
}
const X = n => W / 2 + (n - V.cx) * V.s, Y = z => H / 2 - (z - V.cy) * V.s;
const lift = () => V.s * (0.15 * clamp((V.s - 26) / 10, 0, 1) + 0.08 * clamp((V.s - 48) / 8, 0, 1));     // images move up when a label appears under them

let grain = null;
function makeGrain() {
  grain = document.createElement('canvas'); grain.width = grain.height = 256;
  const g = grain.getContext('2d'), im = g.createImageData(256, 256), rng = SP.mulberry(3);
  for (let i = 0; i < im.data.length; i += 4) { const v = 90 + rng() * 120; im.data[i] = im.data[i + 1] = im.data[i + 2] = v; im.data[i + 3] = 34; }
  g.putImageData(im, 0, 0);
}
const rows = (function () {                                // natural nuclides by element: where a row starts and ends
  const m = new Map();
  for (const u of SP.natural) { const r = m.get(u.z) || { z: u.z, el: u.el, n0: 1e9, n1: -1e9 }; r.n0 = Math.min(r.n0, u.n); r.n1 = Math.max(r.n1, u.n); m.set(u.z, r); }
  return [...m.values()];
})();
function magic() {
  const out = [];
  for (const n of [50, 82, 126]) { const zs = SP.natural.filter(u => u.n === n).map(u => u.z); out.push({ n, a: Math.min(...zs) - 2.6, b: Math.max(...zs) + 2.6 }); }
  for (const z of [28, 50, 82]) { const ns = SP.natural.filter(u => u.z === z).map(u => u.n); out.push({ z, a: Math.min(...ns) - 2.6, b: Math.max(...ns) + 2.6 }); }
  return out;
}
const MAGIC = magic();

function nameOn(c, u, x, y, px, font, align) {              // "88Sr" with a raised mass number
  c.font = `${px * 0.66}px ${font}`; const wa = c.measureText(u.a).width;
  c.font = `${px}px ${font}`; const ws = c.measureText(u.el).width;
  let x0 = align === 'center' ? x - (wa + ws) / 2 : align === 'right' ? x - wa - ws : x;
  c.textAlign = 'left';
  c.font = `${px * 0.66}px ${font}`; c.fillText(u.a, x0, y - px * 0.3);
  c.font = `${px}px ${font}`; c.fillText(u.el, x0 + wa, y);
}

function draw() {
  const c = ctx, s = V.s;
  c.setTransform(DPR, 0, 0, DPR, 0, 0);
  c.fillStyle = '#0b0d10'; c.fillRect(0, 0, W, H);
  // the glass on the light table
  const m = 10, pw = W - 2 * m, ph = H - 2 * m;
  c.save();
  c.beginPath(); c.roundRect(m, m, pw, ph, 5); c.clip();
  const g = c.createRadialGradient(W * 0.5, H * 0.52, Math.min(W, H) * 0.1, W * 0.5, H * 0.5, Math.hypot(W, H) * 0.62);
  g.addColorStop(0, '#e6e9e3'); g.addColorStop(0.7, '#d3d8d2'); g.addColorStop(1, '#b3bab6');
  c.fillStyle = g; c.fillRect(m, m, pw, ph);
  if (!grain) makeGrain();
  c.globalCompositeOperation = 'multiply'; c.fillStyle = c.createPattern(grain, 'repeat'); c.fillRect(m, m, pw, ph);
  c.globalCompositeOperation = 'source-over';
  // the emulsion thins toward the edge of the glass
  for (const [w, a] of [[26, 0.05], [14, 0.07], [5, 0.12]]) { c.strokeStyle = `rgba(40,36,28,${a})`; c.lineWidth = w; c.strokeRect(m, m, pw, ph); }

  const nA = Math.floor(V.cx - W / 2 / s) - 1, nB = Math.ceil(V.cx + W / 2 / s) + 1;
  const zA = Math.floor(V.cy - H / 2 / s) - 1, zB = Math.ceil(V.cy + H / 2 / s) + 1;
  const seen = u => u.n >= nA && u.n <= nB && u.z >= zA && u.z <= zB;
  const up = lift();

  // reseau when close
  if (s >= 26) {
    c.strokeStyle = 'rgba(40,50,70,0.10)'; c.lineWidth = 1; c.beginPath();
    for (let n = Math.max(nA, 27); n <= Math.min(nB, 129); n++) { c.moveTo(X(n - 0.5), Y(Math.max(zA, 24) - 0.5)); c.lineTo(X(n - 0.5), Y(Math.min(zB, 86) + 0.5)); }
    for (let z = Math.max(zA, 24); z <= Math.min(zB, 86); z++) { c.moveTo(X(Math.max(nA, 27) - 0.5), Y(z - 0.5)); c.lineTo(X(Math.min(nB, 129) + 0.5), Y(z - 0.5)); }
    c.stroke();
  }
  // nuclides found in nature: a pencilled square each
  c.strokeStyle = 'rgba(38,46,66,0.42)'; c.lineWidth = s > 20 ? 1.2 : 0.8;
  c.beginPath();
  for (const u of SP.natural) if (seen(u)) c.rect(X(u.n) - s / 2 + 0.5, Y(u.z) - s / 2 + 0.5, s - 1, s - 1);
  c.stroke();

  // closed shells
  c.setLineDash([5, 4]); c.strokeStyle = `rgba(${INK},0.55)`; c.lineWidth = 1.1;
  c.fillStyle = `rgba(${INK},0.95)`; c.textBaseline = 'alphabetic';
  const fs = s < 8 ? 12 : clamp(s * 1.25, 17, 30);
  for (const l of MAGIC) {
    c.beginPath();
    if (l.n) { c.moveTo(X(l.n), Y(l.a)); c.lineTo(X(l.n), Y(l.b)); } else { c.moveTo(X(l.a + 2.1), Y(l.z)); c.lineTo(X(l.b), Y(l.z)); }
    c.stroke();
    c.font = `700 ${fs}px ${HAND}`;
    if (l.n) { c.textAlign = 'center'; c.fillText('N = ' + l.n, X(l.n), Y(l.a) + fs * 0.85 + s * 1.2); }
    else {
      const t = 'Z = ' + l.z, wd = c.measureText(t).width;
      if (X(l.b) + 5 + wd < W - 16) { c.textAlign = 'left'; c.fillText(t, X(l.b) + 5, Y(l.z) + fs * 0.3); }
      else { c.textAlign = 'right'; c.fillText(t, X(l.a + 2.1) - s * 1.9 - 6, Y(l.z) + fs * 0.3); }
    }
  }
  c.setLineDash([]);

  // the route, in ink
  c.lineCap = 'round';
  const k0 = clamp(s / 14, 1, 2.4);
  for (const e of M.edges) {
    let st = e.st;
    if (S.mode === 'one') { st = one.walkers ? Math.min(1, (one.edges.get(e.k + '>' + e.to) || 0) / one.walkers) : 0; }
    if (st < 0.004) continue;
    const a = SP.nodes[e.k], b = SP.nodes[e.to];
    if (!seen(a) && !seen(b)) continue;
    c.strokeStyle = `rgba(${INK},${0.3 + 0.7 * Math.sqrt(st)})`; c.lineWidth = (0.6 + 1.7 * st) * k0;
    c.beginPath(); c.moveTo(X(a.n), Y(a.z) - up);
    if (e.kind === 'a') c.quadraticCurveTo(X(a.n - 2.6), Y(a.z + 0.4) - up, X(b.n), Y(b.z) - up);
    else c.lineTo(X(b.n), Y(b.z) - up);
    c.stroke();
  }

  // the images
  const img = I.img;
  for (let k = 0; k < img.length; k++) {
    const u = SP.nodes[k]; if (!img[k] || !seen(u)) continue;
    const r = rad(img[k]) * s; if (r < 0.45) continue;
    const x = X(u.n), y = Y(u.z) - up, L = Math.log10(img[k]) + 3.3, a = clamp(0.5 + 0.13 * L, 0.3, 0.97);
    const gr = c.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, `rgba(${BLACK},${a})`); gr.addColorStop(0.6, `rgba(${BLACK},${a * 0.94})`); gr.addColorStop(1, `rgba(${BLACK},0)`);
    c.fillStyle = gr; c.beginPath(); c.arc(x, y, r, 0, 6.2832); c.fill();
    if (img[k] > 3) {                                       // halation round a heavy image
      c.strokeStyle = `rgba(${BLACK},0.07)`; c.lineWidth = r * 0.28; c.beginPath(); c.arc(x, y, r * 1.28, 0, 6.2832); c.stroke();
    }
  }

  // the test nuclides, ringed in red ink
  c.lineWidth = clamp(s / 9, 1.3, 2.6);
  for (const set of [M.cmp.std, M.cmp.branch]) {
    c.setLineDash(set === M.cmp.branch ? [s * 0.2, s * 0.16] : []);
    c.strokeStyle = `rgba(${RED},0.95)`; c.beginPath();
    for (const u of set) if (seen(u)) { const x = X(u.n), y = Y(u.z) - up; c.moveTo(x + s * 0.6, y); c.arc(x, y, s * 0.6, 0, 6.2832); }
    c.stroke();
  }
  c.setLineDash([]);

  // element symbols at the start of each row
  const es = clamp(s * 0.98, 13, 26);
  c.fillStyle = `rgba(${INK},0.96)`; c.font = `700 ${es}px ${HAND}`; c.textAlign = 'right';
  if (s >= 8) for (const r of rows) if (r.z >= zA && r.z <= zB) c.fillText(r.el, X(r.n0) - s / 2 - 3, Y(r.z) + es * 0.3);

  // labels under the images when close
  if (s >= 34) {
    const px = clamp(s * 0.26, 10, 19), two = s >= 54;
    for (const u of SP.nuc) {
      if (!seen(u)) continue;
      const onRoute = u.inNet && (M.visit[u.k] > 2e-3 || img[u.k] > 0);
      if (u.solar === null && !onRoute) continue;
      const x = X(u.n), y = Y(u.z), top = y + s * (two ? 0.02 : 0.14), hgt = s * (two ? 0.48 : 0.36) - 1;
      c.fillStyle = 'rgba(244,239,225,0.93)'; c.fillRect(x - s / 2 + 1.5, top, s - 3, hgt);
      c.fillStyle = '#1b1610'; c.textBaseline = 'alphabetic';
      nameOn(c, u, x, top + px * 1.05, px, TYPED, 'center');
      if (s >= 54) {
        const sg = SP.sigma(u, M.p);
        c.font = `${px * 0.8}px ${TEXT}`; c.textAlign = 'center';
        c.fillStyle = u.stable ? '#1b1610' : `rgb(${RED})`;
        c.fillText(u.stable ? (sg ? SP.sig(sg) + ' mb' : '') : u.hlText, x, top + px * 2.0);
      }
    }
  }

  // notes in the astronomer's hand, on the whole plate only
  if (s < 26 && s >= 8) {
    c.fillStyle = `rgba(${INK},0.96)`; c.strokeStyle = `rgba(${INK},0.8)`; c.lineWidth = 1.1;
    const note = (u, text, dx, dy, align) => {
      const x = X(u.n), y = Y(u.z);
      c.font = `700 ${clamp(s * 1.45, 19, 26)}px ${HAND}`; c.textAlign = align || 'left';
      c.beginPath(); c.moveTo(x + Math.sign(dx) * s * 0.9, y + Math.sign(dy) * s * 0.9); c.lineTo(x + dx * s * 0.82, y + dy * s * 0.82); c.stroke();
      c.fillText(text, x + dx * s + (align === 'right' ? -3 : 3), y + dy * s + (dy > 0 ? 12 : 0));
    };
    note(SP.seed, 'iron-56: every nucleus starts here', 3.4, 1.1);
    for (const [key, text, dx, dy, al] of [['88Sr', 'strontium-88', 3.4, 2.3], ['138Ba', 'barium-138', 3.4, 2.3], ['208Pb', 'lead-208', -3.4, -2.3, 'right']]) {
      const u = SP.find(key); if (img[u.k] > 0.05) note(u, text, dx, dy, al);
    }
    const tc = SP.find('99Tc'); if (S.mode !== 'one' && img[tc.k] > 0.01) note(tc, 'technetium-99', 3, 3);
  }

  // the nucleus being followed
  const cur = S.mode === 'one' && one.cur;
  if (cur) {
    const st = cur.steps[Math.min(cur.i, cur.steps.length - 1)], u = cur.done ? st.to : st.u;
    const x = X(u.n), y = Y(u.z) - up;
    c.fillStyle = `rgb(${RED})`; c.beginPath(); c.arc(x, y, clamp(s * 0.22, 3.4, 7), 0, 6.2832); c.fill();
    c.strokeStyle = `rgb(${RED})`; c.lineWidth = 1.6; c.beginPath(); c.arc(x, y, clamp(s * 0.62, 8.5, 22), 0, 6.2832); c.stroke();
  }
  // what the pointer is on, and what is pinned
  for (const [u, col] of [[hover, `rgba(${INK},0.9)`], [S.pin, `rgb(${RED})`]]) {
    if (!u || !seen(u)) continue;
    c.strokeStyle = col; c.lineWidth = 2; c.strokeRect(X(u.n) - s / 2 - 1, Y(u.z) - s / 2 - 1, s + 2, s + 2);
  }
  c.restore();
  placeSlip();
}

function key() {
  const k = $('#key'), c = k.getContext('2d'), r = Math.min(2, window.devicePixelRatio || 1);
  k.width = 250 * r; k.height = 44 * r; c.setTransform(r, 0, 0, r, 0, 0);
  c.clearRect(0, 0, 250, 44);
  [0.001, 0.01, 0.1, 1, 10, 100].forEach((n, i) => {
    const x = 20 + i * 42, R = rad(n) * 22, a = clamp(0.5 + 0.13 * (Math.log10(n) + 3.3), 0.3, 0.97);
    const g = c.createRadialGradient(x, 15, 0, x, 15, R);
    g.addColorStop(0, `rgba(${BLACK},${a})`); g.addColorStop(0.6, `rgba(${BLACK},${a * 0.94})`); g.addColorStop(1, `rgba(${BLACK},0)`);
    c.fillStyle = g; c.beginPath(); c.arc(x, 15, R, 0, 6.2832); c.fill();
    c.fillStyle = '#1b1610'; c.font = `12px ${TYPED}`; c.textAlign = 'center'; c.fillText(String(n), x, 42);
  });
}

// ---------------------------------------------------------------- words about a nuclide
const html = u => `<sup>${u.a}</sup>${u.el}`;
const dens = () => { const e = Math.log10(S.nn), f = Math.floor(e + 1e-9), m = Math.pow(10, e - f); return (m > 1.05 ? m.toFixed(1) + ' × ' : '') + '10' + SP.sup(f); };
const waitYears = u => { const r = M.R[u.k]; return r && r.cap ? M.ypt / r.cap : Infinity; };
function onPlate(u) { return u.inNet ? I.img[u.k] : 0; }
function tagHTML(u) {
  const sg = SP.sigma(u, M.p), bits = [u.stable ? 'stable' : 'half-life ' + u.hlText];
  if (sg) bits.push(`⟨σ⟩ ${SP.sig(sg)} mb`);
  if (u.inNet && sg) bits.push(`a neutron every ${SP.years(waitYears(u))}`);
  let line2 = '';
  if (S.mode === 'one') { if (u.inNet && one.walkers && one.dwell[u.k]) line2 = `time spent here: ${SP.years(one.dwell[u.k] / one.walkers * M.ypt)} per nucleus`; }
  else {
    const n = onPlate(u), y = I.y ? I.y[u.i] : 0;
    if (n > 1e-9) line2 = `on the plate ${SP.sig(n)}`;
    if (u.solar !== null) line2 += (line2 ? ' · ' : '') + `solar system ${SP.sig(u.solar)}` + (y > 1e-9 ? ` (${pct(y / u.solar)} made here)` : '');
  }
  return `<b>${html(u)}</b> ${bits.join(' · ')}${line2 ? '<br>' + line2 : ''}`;
}
const pct = f => f >= 9.995 ? '×' + SP.sig(f, 2) : (100 * f >= 10 ? Math.round(100 * f) : SP.sig(100 * f, 2)) + '%';
function slipHTML(u) {
  const sg = SP.sigma(u, M.p), el = D.el[u.el], out = [];
  out.push(`<h2>${html(u)} <small>${D.names[u.z]}, ${u.stable ? 'stable' : 'half-life ' + u.hlText}</small></h2>`);
  if (u.macs) {
    const at = k => SP.sig(u.macs[KT.indexOf(k)]);
    let fine = `ENDF/B-VIII.1 at 8, 23, 30, 90 keV: ${at(8)}, ${at(23)}, ${at(30)}, ${at(90)} mb`;
    if (u.kad) fine += `<br>KADoNiS at 30 keV: ${SP.sig(u.kad[0])} ± ${SP.sig(u.kad[1], 2)} mb${u.kad[2] === 'T' ? ' (theory)' : u.kad[2] === 'C' ? ' (calculated)' : ''}`;
    out.push(`<p>Capture cross section in use: <span class="num">${SP.sig(sg)} mb</span><br><span class="fine">${fine}</span></p>`);
  } else out.push('<p>The library has no evaluation for it: here it only decays.</p>');
  if (u.inNet) {
    const r = M.R[u.k];
    if (r.cap) out.push(`<p>A neutron comes every <span class="num">${SP.years(waitYears(u))}</span> at ${dens()} per cm³.</p>`);
    if (r.dec) {
      const modes = u.dec.map(d => `${d[1] ? 'α' : d[0] > 0 ? 'β<sup>−</sup>' : 'electron capture'}${u.dec.length > 1 ? ' ' + SP.sig(100 * d[2]) + '%' : ''}`).join(', ');
      const f = r.cap / (r.cap + r.dec);
      out.push(`<p>It decays (${modes}). <span class="num">${f < 1e-4 ? 'almost none' : pct(f)}</span> catch a neutron first.</p>`);
    }
    out.push(`<p><span class="num">${M.visit[u.k] > 0.9995 ? 'Every nucleus' : pct(M.visit[u.k]) + ' of the nuclei'}</span> pass${M.visit[u.k] > 0.9995 ? 'es' : ''} through it on the way up.</p>`);
  }
  if (S.mode !== 'one') {
    const n = onPlate(u), y = I.y[u.i];
    let t = n > 1e-9 ? `On the plate: <span class="num">${SP.sig(n)}</span> per 10⁶ Si. ` : 'Nothing on the plate. ';
    if (u.solar !== null) t += `Solar system: ${SP.sig(u.solar)} ± ${SP.sig(u.solar * el[2] / el[1], 2)}` + (y > 1e-9 ? `; after the short-lived have decayed, <span class="num">${pct(y / u.solar)}</span> of that is made here.` : '.');
    out.push(`<p>${t}</p>`);
  } else if (u.inNet && one.walkers) out.push(`<p>Time spent here: <span class="num">${SP.years(one.dwell[u.k] / one.walkers * M.ypt)}</span> per nucleus followed.</p>`);
  if (u.solar !== null) {
    const shield = SP.natural.filter(v => v.a === u.a && v.z < u.z).map(html).join(' and ');
    const y = I.y ? I.y[u.i] / u.solar : null;
    let t;
    if (M.std.has(u)) t = `A test nuclide: stable ${shield} stands between it and the r-process, so all of it should be made here.`;
    else if (M.branch.has(u)) t = u.betaIsomer
      ? `The r-process cannot reach it (${shield} is in the way), but the captures that make it also feed an isomer (${u.iso[0][1]}) that β-decays and that this page does not follow: it is overcounted.`
      : `The r-process cannot reach it (${shield} is in the way), but only ${pct(M.cmp.share[u.k] || 0)} of the flow at A = ${u.a} goes through it: its amount hangs on a branching.`;
    else if (u.shielded) t = `Neither process reaches it: ${shield} shields it from the r-process and the s-path passes it by. A p-nuclide.`;
    else if (!u.inNet || M.visit[u.k] < 1e-3) t = 'The s-path passes it by: the r-process made it.';
    else t = 'Both processes can make it: what the s-process does not account for is the r-process share.';
    out.push(`<p class="fine">${t}</p>`);
  }
  if (u.betaIsomer && !M.branch.has(u)) out.push(`<p class="fine">It has an isomer (${u.iso[0][1]}) that β-decays; isomers are not followed here.</p>`);
  const plain = u.a + u.el, links = [`<a class="btn" href="../chart-of-nuclides/index.html#p=${plain}">Chart of nuclides</a>`];
  if (!u.stable) links.push(`<a class="btn" href="../decay-chains/index.html#${plain}">Its decay chain</a>`);
  if (u.tower) links.push(`<a class="btn" href="../capture-skyline/index.html#n=${u.el}${u.a}">Its capture γ rays</a>`);
  links.push(`<a class="btn" href="../nuclide/${u.el}-${u.a}">Its page</a>`);
  out.push(`<div class="links">${links.join('')}</div>`);
  return out.join('');
}
function placeSlip() {
  if (!S.pin || matchMedia('(max-width: 900px)').matches) return;
  const x = X(S.pin.n), y = Y(S.pin.z), w = slip.offsetWidth, h = slip.offsetHeight;
  let left = x + V.s * 0.7 + 12, top = y + V.s * 0.7 + 8;
  if (left + w > W - 8) left = x - V.s * 0.7 - 12 - w;
  if (top + h > H - 8) top = y - V.s * 0.7 - 8 - h;
  slip.style.left = clamp(left, 8, W - w - 8) + 'px'; slip.style.top = clamp(top, 8, H - h - 8) + 'px';
}
function setPin(u) {
  S.pin = u || null;
  slip.hidden = !S.pin;
  if (S.pin) $('#slip-body').innerHTML = SUP(slipHTML(S.pin));
  dirty = true; saveHash();
}
function showTag(u, cx, cy) {
  if (!u) { tag.hidden = true; return; }
  tag.innerHTML = SUP(tagHTML(u)); tag.hidden = false;
  const w = tag.offsetWidth, h = tag.offsetHeight;
  tag.style.left = clamp(cx + 16, 6, innerWidth - w - 6) + 'px';
  tag.style.top = clamp(cy - h - 12, 6, innerHeight - h - 6) + 'px';
}

// ---------------------------------------------------------------- the readings on the jacket
function reads() {
  const rows = [];
  if (S.mode === 'one') {
    const c = one.cur;
    if (c) {
      const st = c.steps[Math.min(c.i, c.steps.length - 1)];
      if (c.done) rows.push(['Now', `back at <b>${html(st.to)}</b>: polonium-210 α-decayed. The road ends in a loop.`]);
      else rows.push(['Now at', `<b>${html(st.u)}</b> ${st.u.stable || M.R[st.u.k].cap > M.R[st.u.k].dec ? 'waiting for a neutron' : 'about to decay'}; the average stay here is ${SP.years(M.ypt / M.R[st.u.k].tot)}`]);
      rows.push(['Clock', `year <b>${SP.sig(c.tau * M.ypt, 4)}</b>`]);
      rows.push(['So far', `<b>${c.caps}</b> neutrons caught, <b>${c.betas}</b> β decays`]);
    } else if (!one.walkers) rows.push(['Plate', 'unexposed. Nothing is released yet.']);
    if (one.walkers) {
      const top = [...one.dwell].map((v, k) => [v, k]).sort((a, b) => b[0] - a[0]).slice(0, 3).filter(t => t[0] > 0);
      rows.push(['Longest stays', top.map(t => `${html(SP.nodes[t[1]])} ${SP.years(t[0] / one.walkers * M.ypt)}`).join(', ') + (one.walkers > 1 ? ` (mean of ${one.walkers})` : '')]);
    }
  } else if (S.mode === 'flash') {
    const fl = frames(), tau = fl.taus[S.tauI], f = fl.F[S.tauI];
    let nc = 0; f.forEach((v, k) => { nc += v * (SP.nodes[k].a - 56); });
    const top = [...f].map((v, k) => [v, k]).sort((a, b) => b[0] - a[0]).slice(0, 3).filter(t => t[0] > 0.005);
    rows.push(['Caught', `<b>${SP.sig(nc)}</b> neutrons per nucleus`]);
    rows.push(['Largest piles', top.map(t => `${html(SP.nodes[t[1]])} ${pct(t[0])}`).join(', ')]);
    if (tau > 0 && M.mainSet.length) {
      const y = SP.settled(f), ok = M.mainSet.every(u => y[u.i] > 0);
      const r = ok ? SP.rms(M.mainSet, y.map(v => v * SP.scaleTo(M.mainSet, y))) : Infinity;
      rows.push(['Against the Sun', isFinite(r) && r < 20 ? `the ${M.mainSet.length} test nuclides above A = 90 miss by a factor of <b>${SP.sig(Math.exp(r), 2)}</b> (rms), whatever the scale` : 'most test nuclides are not made at all']);
    }
  } else {
    const fe = SP.find('56Fe').solar;
    rows.push(['Seeds', `<b>${SP.sig(100 * M.G / fe, 2)}%</b> of the solar system's iron-56, <b>${SP.sig(M.nc)}</b> neutrons each on average`]);
    rows.push(['Against the Sun', M.mainSet.length ? `the ${M.mainSet.length} test nuclides above A = 90 agree to <b>${pct(Math.exp(M.rms) - 1)}</b> (rms)` : 'no test nuclide is free of branchings at this density']);
    if (M.weak) rows.push(['Second exposure', `τ₀ = <b>${SP.sig(M.weak.tau0, 2)}</b> mb⁻¹ on <b>${SP.sig(100 * M.weak.G / fe, 2)}%</b> of the iron-56 (fitted to ${M.lightSet.map(html).join(', ')})`]);
    const share = el => { let a = 0, b = 0; for (const u of SP.natural) if (u.el === el) { a += M.mix.y[u.i]; b += u.solar; } return `${el} ${pct(a / b)}`; };
    rows.push(['Made here', ['Sr', 'Ba', 'Eu', 'Au', 'Pb'].map(share).join(' · ')]);
  }
  $('#reads').innerHTML = SUP(rows.map(r => `<div><dt>${r[0]}</dt><dd>${r[1]}</dd></div>`).join(''));
}

// ---------------------------------------------------------------- the trace
let pts = [];                                              // points of the plot that stand for a nuclide
function drawPlot() {
  const r = Math.min(2, window.devicePixelRatio || 1), w = plot.clientWidth, h = plot.clientHeight;
  if (!w || !h) return;
  if (plot.width !== Math.round(w * r) || plot.height !== Math.round(h * r)) { plot.width = Math.round(w * r); plot.height = Math.round(h * r); }
  const c = pc; c.setTransform(r, 0, 0, r, 0, 0); c.clearRect(0, 0, w, h);
  const L = 50, Rr = 8, T = 8, B = 30, A0 = 54, A1 = 212;
  let lo, hi, title, view = S.mode === 'one' ? 'one' : S.view;
  let expect = null, got = null;
  if (view === 'one') {
    expect = new Map(); got = new Map();
    SP.nodes.forEach((u, k) => { const r0 = M.R[k]; if (r0.tot) expect.set(u.a, (expect.get(u.a) || 0) + M.visit[k] / r0.tot * M.ypt); if (one.walkers && one.dwell[k]) got.set(u.a, (got.get(u.a) || 0) + one.dwell[k] / one.walkers * M.ypt); });
    const vals = [...expect.values()].filter(v => v > 0);
    hi = Math.ceil(Math.log10(Math.max(...vals)) + 0.2); lo = hi - 5; title = 'years spent at each mass number';
  } else if (view === 'n') { lo = -4; hi = 3; title = 'atoms per million Si'; }
  else if (view === 'sn') { lo = -0.5; hi = 4; title = 'σ × N  (mb × atoms per million Si)'; }
  else { lo = -4; hi = 2; title = 'solar system − made here'; }
  const x = a => L + (a - A0) / (A1 - A0) * (w - L - Rr), y = v => T + (hi - Math.log10(v)) / (hi - lo) * (h - T - B);
  const yc = v => clamp(y(Math.max(v, 1e-30)), T, h - B);
  // chart paper
  c.lineWidth = 1; c.font = `12px ${TYPED}`; c.fillStyle = '#4a3d2c';
  for (let d = Math.ceil(lo); d <= hi; d++) {
    c.strokeStyle = 'rgba(200,96,60,0.38)'; c.beginPath(); c.moveTo(L, y(10 ** d)); c.lineTo(w - Rr, y(10 ** d)); c.stroke();
    c.textAlign = 'right';
    if (d >= -2 && d <= 3) c.fillText(String(10 ** d), L - 5, y(10 ** d) + 4);
    else { const e = String(d).replace('-', '−'); c.font = `9.5px ${TYPED}`; const we = c.measureText(e).width; c.fillText(e, L - 5, y(10 ** d) - 1); c.font = `12px ${TYPED}`; c.fillText('10', L - 6 - we, y(10 ** d) + 4); }
    c.strokeStyle = 'rgba(200,96,60,0.15)';
    for (const m of [2, 5]) if (d + Math.log10(m) < hi) { const yy = y(m * 10 ** d); c.beginPath(); c.moveTo(L, yy); c.lineTo(w - Rr, yy); c.stroke(); }
  }
  for (let a = 60; a <= 210; a += 10) {
    c.strokeStyle = a % 20 ? 'rgba(200,96,60,0.15)' : 'rgba(200,96,60,0.38)'; c.beginPath(); c.moveTo(x(a), T); c.lineTo(x(a), h - B); c.stroke();
    if (a % 20 === 0) { c.textAlign = 'center'; c.fillText(a, x(a), h - B + 14); }
  }
  c.strokeStyle = '#1b1610'; c.strokeRect(L, T, w - L - Rr, h - T - B);
  c.textAlign = 'right'; c.fillText('mass number A', w - Rr, h - 3);
  c.textAlign = 'right'; c.fillText(title, w - Rr - 6, T + 15);
  pts = [];
  c.save(); c.beginPath(); c.rect(L, T - 4, w - L - Rr, h - T - B + 8); c.clip();
  const dot = (px, py, rr, fill, stroke, dash) => {
    c.beginPath(); c.arc(px, py, rr, 0, 6.2832);
    if (fill) { c.fillStyle = fill; c.fill(); }
    if (stroke) { c.setLineDash(dash || []); c.strokeStyle = stroke; c.lineWidth = 1.5; c.stroke(); c.setLineDash([]); }
  };
  if (view === 'one') {
    c.strokeStyle = `rgb(${RED})`; c.lineWidth = 1.2; c.beginPath();
    let first = true; for (const a of [...expect.keys()].sort((p, q) => p - q)) { const v = expect.get(a); if (first) { c.moveTo(x(a), yc(v)); first = false; } else c.lineTo(x(a), yc(v)); }
    c.stroke();
    c.fillStyle = '#16130e';
    for (const [a, v] of got) { const yy = yc(v); c.fillRect(x(a) - 1.4, yy, 2.8, h - B - yy); }
  } else if (view === 'n') {
    for (const u of SP.natural) {
      if (u.solar > 10 ** hi) continue;
      const px = x(u.a), ys = yc(u.solar), v = I.y[u.i];
      dot(px, ys, 2.6, null, 'rgba(60,60,60,0.55)');
      if (M.std.has(u) || M.branch.has(u)) dot(px, ys, 5.4, null, `rgb(${RED})`, M.branch.has(u) ? [3, 2.5] : null);
      if (v > 10 ** lo) dot(px, yc(v), 2.7, '#16130e');
      pts.push({ u, x: px, y: v > 10 ** lo ? yc(v) : ys, y2: ys });
    }
  } else if (view === 'sn') {
    const flow = new Map();
    SP.nodes.forEach((u, k) => { const f = M.R[k].cap * I.img[k]; if (f > 0) flow.set(u.a, (flow.get(u.a) || 0) + f); });
    c.strokeStyle = '#16130e'; c.lineWidth = 1.6; c.beginPath();
    let first = true; for (const a of [...flow.keys()].sort((p, q) => p - q)) { const v = flow.get(a); if (v < 10 ** (lo - 1)) continue; if (first) { c.moveTo(x(a), y(v)); first = false; } else c.lineTo(x(a), y(v)); }
    c.stroke();
    for (const set of [M.cmp.branch, M.cmp.std]) for (const u of set) {
      const sg = M.R[u.k].cap, v = sg * u.solar, px = x(u.a), el = D.el[u.el], rel = el[2] / el[1];
      if (set === M.cmp.std) { c.strokeStyle = `rgb(${RED})`; c.lineWidth = 1.2; c.beginPath(); c.moveTo(px, yc(v * (1 + rel))); c.lineTo(px, yc(v / (1 + rel))); c.stroke(); }
      dot(px, yc(v), 4.6, set === M.cmp.std ? `rgba(${RED},0.25)` : null, `rgb(${RED})`, set === M.cmp.branch ? [3, 2.5] : null);
      pts.push({ u, x: px, y: yc(v) });
    }
  } else {
    for (const u of SP.natural) {
      const rest = u.solar - I.y[u.i], px = x(u.a);
      if (rest > 0) { dot(px, yc(rest), u.shielded ? 2.2 : 3, u.shielded ? null : `rgb(${INK})`, u.shielded ? 'rgba(60,60,60,0.5)' : null); pts.push({ u, x: px, y: yc(rest) }); }
      else { c.strokeStyle = `rgb(${RED})`; c.lineWidth = 1.5; c.beginPath(); c.moveTo(px, h - B); c.lineTo(px, h - B - 9); c.stroke(); pts.push({ u, x: px, y: h - B - 4 }); }
    }
  }
  if (hover) for (const p of pts) if (p.u === hover) { c.strokeStyle = `rgb(${INK})`; c.lineWidth = 2; c.strokeRect(p.x - 7, p.y - 7, 14, 14); }
  c.restore();
  $('#plot-read').textContent = view === 'one' ? 'bars: the nuclei followed · red line: what the cross sections say'
    : view === 'n' ? '○ solar system · ● made here · red ring: a test nuclide (dashed: it hangs on a branching)'
    : view === 'sn' ? 'line: the flow up the chain as calculated · red: σ × solar abundance of the test nuclides'
    : 'blue: what the r-process must supply · grey: shielded from it · red tick: more made here than the Sun has';
}

// ---------------------------------------------------------------- moving about the plate
function resize() {
  const narrow = matchMedia('(max-width: 900px)').matches;
  W = plate.clientWidth; H = plate.clientHeight; DPR = Math.min(2, window.devicePixelRatio || 1);
  plate.width = Math.round(W * DPR); plate.height = Math.round(H * DPR);
  const was = V.fit, m = narrow ? 14 : 22;
  V.fit = Math.min((W - 2 * m) / (N1 - N0), (H - 2 * m) / (Z1 - Z0));
  if (Math.abs(V.s - was) < 1e-6 || !was) home();
  if (M) tidy();
  dirty = plotDirty = true;
}
function home(e) {
  V.s = V.fit; V.cx = (N0 + N1) / 2; V.cy = (Z0 + Z1) / 2; dirty = true;
  // on a phone the whole plate is too small to read: open on the start of the road (the button still shows it whole)
  if (!e && V.fit < 8) { V.s = 9; V.cx = 30 + W / 18 - 2.5; V.cy = 26 + H / 18 - 3; }
}
function bound() {
  V.s = clamp(V.s, V.fit * 0.9, 120);
  V.cx = clamp(V.cx, N0, N1); V.cy = clamp(V.cy, Z0, Z1);
}
function zoomAt(px, py, f) {
  const n = V.cx + (px - W / 2) / V.s, z = V.cy - (py - H / 2) / V.s;
  V.s = clamp(V.s * f, V.fit * 0.9, 120);
  V.cx = n - (px - W / 2) / V.s; V.cy = z + (py - H / 2) / V.s; bound(); dirty = true;
}
function hit(px, py) {
  const n = Math.round(V.cx + (px - W / 2) / V.s), z = Math.round(V.cy - (py + lift() * 0.5 - H / 2) / V.s);
  return SP.get(z, z + n) || null;
}
const fingers = new Map(); let moved = 0, pinch = 0;
plate.addEventListener('pointerdown', e => {
  plate.setPointerCapture(e.pointerId); fingers.set(e.pointerId, { x: e.offsetX, y: e.offsetY });
  moved = 0; pinch = 0; plate.classList.add('drag');
});
plate.addEventListener('pointermove', e => {
  const f = fingers.get(e.pointerId);
  if (!f) { const u = hit(e.offsetX, e.offsetY); if (u !== hover) { hover = u; dirty = plotDirty = true; } showTag(u, e.clientX, e.clientY); return; }
  const dx = e.offsetX - f.x, dy = e.offsetY - f.y;
  if (fingers.size === 1) { V.cx -= dx / V.s; V.cy += dy / V.s; moved += Math.abs(dx) + Math.abs(dy); bound(); }
  f.x = e.offsetX; f.y = e.offsetY;
  if (fingers.size === 2) {
    const [a, b] = [...fingers.values()], d = Math.hypot(a.x - b.x, a.y - b.y);
    if (pinch) zoomAt((a.x + b.x) / 2, (a.y + b.y) / 2, d / pinch);
    pinch = d; moved = 99;
  }
  tag.hidden = true; dirty = true;
});
function lifted(e) {
  if (!fingers.has(e.pointerId)) return;
  fingers.delete(e.pointerId); pinch = 0;
  if (!fingers.size) plate.classList.remove('drag');
  if (e.type === 'pointerup' && moved < 5) { const u = hit(e.offsetX, e.offsetY); setPin(u === S.pin ? null : u); }
}
plate.addEventListener('pointerup', lifted); plate.addEventListener('pointercancel', lifted);
plate.addEventListener('pointerleave', () => { if (hover) { hover = null; dirty = plotDirty = true; } tag.hidden = true; });
plate.addEventListener('wheel', e => { e.preventDefault(); zoomAt(e.offsetX, e.offsetY, Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0018))); tag.hidden = true; }, { passive: false });
plate.addEventListener('dblclick', e => zoomAt(e.offsetX, e.offsetY, 2.2));
plate.addEventListener('keydown', e => {
  const st = 3 * 14 / V.s;
  if (e.key === 'ArrowLeft') V.cx -= st; else if (e.key === 'ArrowRight') V.cx += st;
  else if (e.key === 'ArrowUp') V.cy += st; else if (e.key === 'ArrowDown') V.cy -= st;
  else if (e.key === '+' || e.key === '=') return zoomAt(W / 2, H / 2, 1.3);
  else if (e.key === '-') return zoomAt(W / 2, H / 2, 1 / 1.3);
  else if (e.key === '0') return home(true);
  else if (e.key === 'Escape') return setPin(null);
  else return;
  e.preventDefault(); bound(); dirty = true;
});
function flyTo(u) { if (V.s < 30) V.s = 44; V.cx = u.n; V.cy = u.z; bound(); dirty = true; }

plot.addEventListener('pointermove', e => {
  let best = null, bd = 12;
  for (const p of pts) { const d = Math.min(Math.hypot(p.x - e.offsetX, p.y - e.offsetY), p.y2 === undefined ? 99 : Math.hypot(p.x - e.offsetX, p.y2 - e.offsetY)); if (d < bd) { bd = d; best = p.u; } }
  if (best !== hover) { hover = best; dirty = plotDirty = true; }
  showTag(best, e.clientX, e.clientY);
});
plot.addEventListener('pointerleave', () => { hover = null; tag.hidden = true; dirty = plotDirty = true; });
plot.addEventListener('click', () => { if (hover) { const u = hover; flyTo(u); setPin(u); } });

// ---------------------------------------------------------------- the controls
function press(sel, attr, val) { for (const b of $$(sel)) b.setAttribute('aria-pressed', String(b.dataset[attr] === val)); }
function outputs() {
  const fl = S.mode === 'flash' ? frames() : null;
  if (fl) { const t = fl.taus[S.tauI]; $('#o-tau').innerHTML = SUP(`${SP.sig(t)} mb⁻¹ = ${SP.sig(t * M.ypt, 2)} y`); $('#r-tau').setAttribute('aria-valuetext', SP.sig(t) + ' per millibarn'); }
  $('#o-tau0').innerHTML = SUP(`${SP.sig(S.tau0, 2)} mb⁻¹ = ${SP.sig(S.tau0 * M.ypt, 2)} y`); $('#r-tau0').setAttribute('aria-valuetext', SP.sig(S.tau0, 2) + ' per millibarn');
  $('#o-nn').innerHTML = SUP(dens() + ' per cm³'); $('#r-nn').setAttribute('aria-valuetext', S.nn.toExponential(1) + ' per cubic centimetre');
  const mk = S.kT * 11.6045;                                // million kelvin per keV
  $('#o-kt').textContent = `kT ${S.kT} keV, ${SP.sig(mk, 2)} ${matchMedia('(max-height: 830px)').matches ? 'MK' : 'million K'}`; $('#r-kt').setAttribute('aria-valuetext', S.kT + ' keV');
}
function show() {
  press('.modes button', 'mode', S.mode); press('.src button', 'src', S.src); press('.tabs button[data-view]', 'view', S.view);
  for (const m of ['one', 'flash', 'mix']) $('#pane-' + m).hidden = S.mode !== m;
  for (const b of $$('.tabs button[data-view]')) b.disabled = S.mode === 'one';
  $('#r-tau').value = S.tauI; $('#r-tau0').value = Math.round(100 * Math.log10(S.tau0 / 0.03));
  $('#r-nn').value = Math.log10(S.nn); $('#r-kt').value = KT.indexOf(S.kT); $('#r-kt').disabled = S.src === 'kad';
  $('#c-weak').checked = S.weak; $('#b-fast').setAttribute('aria-pressed', String(S.fast));
  $('#b-play').textContent = playing ? 'Close the shutter' : 'Open the shutter';
  outputs();
}
function refresh(conditions) {
  if (conditions) { compute(); clearOne(); }
  image(); show(); reads();
  if (S.pin) $('#slip-body').innerHTML = SUP(slipHTML(S.pin));
  saveHash();
}
for (const b of $$('.modes button')) b.addEventListener('click', () => { S.mode = b.dataset.mode; playing = false; refresh(false); });
for (const b of $$('.src button')) b.addEventListener('click', () => { S.src = b.dataset.src; if (S.src === 'kad') S.kT = 30; refresh(true); });
for (const b of $$('.tabs button[data-view]')) b.addEventListener('click', () => { S.view = b.dataset.view; show(); plotDirty = true; saveHash(); });
$('#r-tau').addEventListener('input', e => { S.tauI = +e.target.value; playing = false; refresh(false); });
$('#r-tau0').addEventListener('input', e => { S.tau0 = 0.03 * Math.pow(10, e.target.value / 100); refresh(true); });
$('#r-nn').addEventListener('input', e => { S.nn = Math.pow(10, +e.target.value); refresh(true); });
$('#r-kt').addEventListener('input', e => { S.kT = KT[+e.target.value]; refresh(true); });
$('#c-weak').addEventListener('change', e => { S.weak = e.target.checked; refresh(true); });
$('#b-fit').addEventListener('click', () => {
  if (!M.mainSet.length) return tip('no test nuclide to fit');
  S.tau0 = SP.fit(M.p, M.mainSet, 0.03, 3).tau0; refresh(true); tip('τ₀ = ' + SP.sig(S.tau0, 3) + ' per mb');
});
$('#b-play').addEventListener('click', () => { playing = !playing; if (playing && S.tauI >= FRAMES) S.tauI = 0; playT = 0; playFrom = S.tauI; show(); });
$('#b-one').addEventListener('click', () => { releaseOne(); image(); reads(); });
$('#b-100').addEventListener('click', () => { release100(); image(); reads(); });
$('#b-clear').addEventListener('click', () => { clearOne(); image(); reads(); });
$('#b-fast').addEventListener('click', () => { S.fast = !S.fast; show(); });
$('#b-home').addEventListener('click', home);
$('#slip-close').addEventListener('click', () => setPin(null));
$('#fold').addEventListener('click', e => { const f = $('#jacket').classList.toggle('folded'); e.target.textContent = f ? '+' : '–'; e.target.setAttribute('aria-expanded', String(!f)); e.target.title = f ? 'Unfold the record' : 'Fold this record away'; });
let rulesByHand = false;
$('#rules-fold').addEventListener('click', e => { rulesByHand = true; const f = $('#rules').classList.toggle('folded'); e.target.setAttribute('aria-expanded', String(!f)); });
/** which nuclides of the whole plate a paper lies on */
function under(el) {
  const r = el.getBoundingClientRect(), s = V.fit, x = n => W / 2 + (n - (N0 + N1) / 2) * s, y = z => H / 2 - (z - (Z0 + Z1) / 2) * s;
  return SP.nuc.filter(u => (u.solar !== null || (u.inNet && M.visit[u.k] > 0.02)) && x(u.n) + s / 2 > r.left && x(u.n) - s / 2 < r.right && y(u.z) + s / 2 > r.top && y(u.z) - s / 2 < r.bottom);
}
function tidy() {
  const rules = $('#rules');
  if (rulesByHand || matchMedia('(max-width: 900px)').matches) return;
  rules.classList.remove('folded', 'tab');
  if (under(rules).length) rules.classList.add('folded', 'tab');
  $('#rules-fold').setAttribute('aria-expanded', String(!rules.classList.contains('folded')));
}
$('#trace-fold').addEventListener('click', e => { const f = $('#trace').classList.toggle('folded'); e.target.textContent = f ? '+' : '–'; e.target.setAttribute('aria-expanded', String(!f)); plotDirty = true; });
let tipT = 0;
function tip(t) { $('#tip').textContent = t; clearTimeout(tipT); tipT = setTimeout(() => { $('#tip').textContent = ''; }, 2600); }
$('#b-link').addEventListener('click', async () => { saveHash(); try { await navigator.clipboard.writeText(location.href); tip('link copied'); } catch (e) { tip('the link is in the address bar'); } });
$('#b-csv').addEventListener('click', () => {
  const y = I.y || new Float64Array(SP.nuc.length);
  const head = ['Z', 'A', 'nuclide', 'half-life', `MACS mb at kT ${S.kT} keV (${S.src === 'kad' ? 'KADoNiS where given' : 'ENDF/B-VIII.1'})`, 'KADoNiS 30 keV mb', 'share of nuclei passing', 'on the plate (per 1e6 Si)', 'after decay (per 1e6 Si)', 'solar system (per 1e6 Si)', 'made here / solar', 'class'];
  const lines = [`# s-process, classical model: ${S.mode === 'mix' ? M.comps.map(c => `tau0 ${c.tau0.toPrecision(3)} /mb on ${c.G.toPrecision(3)} seeds per 1e6 Si`).join(' + ') : S.mode === 'flash' ? `one exposure of ${frames().taus[S.tauI].toPrecision(3)} /mb on ${M.G.toPrecision(3)} seeds per 1e6 Si` : 'nuclei followed one at a time (no abundances)'}; neutron density ${S.nn.toExponential(2)} per cm3; kT ${S.kT} keV`, head.join(',')];
  for (const u of SP.nuc) {
    const sg = SP.sigma(u, M.p), cls = M.std.has(u) ? 'test' : M.branch.has(u) ? 'test (branching)' : u.solar === null ? '' : u.shielded ? 'shielded' : '';
    lines.push([u.z, u.a, u.key, u.stable ? 'stable' : u.hlText, sg ? sg : '', u.kad ? u.kad[0] : '', u.inNet ? M.visit[u.k].toPrecision(4) : '', u.inNet && I.img[u.k] ? I.img[u.k].toPrecision(4) : '', y[u.i] ? y[u.i].toPrecision(4) : '', u.solar === null ? '' : u.solar, u.solar && y[u.i] ? (y[u.i] / u.solar).toPrecision(4) : '', cls].join(','));
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([lines.join('\n') + '\n'], { type: 'text/csv' })); a.download = 's-process.csv'; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
});

// ---------------------------------------------------------------- about
const about = $('#about');
function aboutHTML() {
  const noEval = SP.nodes.filter(u => !u.macs && !u.stable && u.hl > 86400 && M.visit[u.k] > 1e-3).map(u => `${html(u)} (${u.hlText})`).join(', ');
  const isom = SP.nodes.filter(u => u.betaIsomer && M.visit[u.k] > 0.05).map(u => `${html(u)} (${u.iso[0][1]})`).join(', ');
  return `<h2 id="about-h">The s-process, on one plate</h2>
<p>About half of what the solar system holds of the elements between copper and bismuth was built by slow neutron capture, most of it in the helium-burning layers of red giants. A nucleus catches a neutron; if that leaves it unstable it β-decays before the next one arrives, because neutrons are scarce; and so it climbs the valley of stability from iron to lead and bismuth, where polonium-210 α-decays and the road closes on itself. How long a nucleus waits at each stop is set by that nuclide's neutron-capture cross section, so the amounts left along the road are a negative of the cross sections: most where capture is least likely, at the closed neutron shells N = 50, 82 and 126. This page runs that process from a nuclear data library and lays the result beside the solar system.</p>
<h3>Three exposures</h3>
<ul>
<li><b>One nucleus.</b> A random walk with the true odds: a stay drawn from the capture and decay rates, then one step. The clock runs evenly, so the long waits at <sup>88</sup>Sr, <sup>138</sup>Ba and <sup>208</sup>Pb are to scale. An image grows with the time spent at a nuclide.</li>
<li><b>One exposure.</b> Every nucleus is given the same neutron exposure τ (neutron density × thermal velocity × time, in mb⁻¹). The abundances move up the chart as a wave.</li>
<li><b>A star's mixture.</b> Exposures distributed as e<sup>−τ/τ₀</sup> (Seeger, Fowler and Clayton 1965): the classical model, whose solution is the product formula σN(A) ∝ Π (1 + 1/(σ<sub>i</sub>τ₀))⁻¹. The scale (how much iron was irradiated) is always set by least squares on the test nuclides above A = 90; "Best fit" also moves τ₀. With the library alone, at kT = 30 keV and 10⁸ per cm³, it returns τ₀ = 0.30 mb⁻¹, the value of the classical analyses (0.30 ± 0.01, Käppeler, Beer and Wisshak 1989), and the test nuclides agree to about 10%. The review below quotes a mean square deviation of 3% for the classical model on the s-only nuclides free of branchings, with cross sections measured for the purpose.</li>
</ul>
<h3>Reading the plate</h3>
<p>Neutron number runs across and proton number up. Pencilled squares are the nuclides found in nature. The ink line is the route, as heavy as the share of nuclei that take it. A red ring marks a nuclide that the r-process cannot reach, because a stable nuclide of the same mass and lower charge stops the β-decay chains coming from the neutron-rich side: whatever the solar system has of it, the s-process must have made. A solid ring means at least 90% of the flow at that mass number passes through it; a dashed one hangs on a branching (or on an isomer, see below). The trace shows the same numbers against mass number: the abundances, the classic σ × N curve, and what is left of the solar system after the s-process is taken away, which is the r-process with its peaks near A = 80, 130 and 195.</p>
<h3>Sources</h3>
<ul>
<li>Capture cross sections: ENDF/B-VIII.1 (National Nuclear Data Center, Brookhaven), in the form Los Alamos processes for transport codes (Lib81, 293.6 K), averaged here over a Maxwellian at ${KT.join(', ')} keV. Of the 337 nuclides in common with NNDC's own published 30 keV averages for ENDF/B-VII.1 (Pritychenko and Mughabghab, Nucl. Data Sheets 113, 3120, 2012), 214 agree within 2%; the rest are evaluations that have changed since.</li>
<li>KADoNiS values at 30 keV: the column printed beside the ENDF values in that same paper (KADoNiS as downloaded in April 2010).</li>
<li>Half-lives and decay modes: NuDat 3 (file of ${D.nudat}).</li>
<li>Solar system abundances: K. Lodders, "Solar Elemental Abundances" (2020), arXiv:1912.00844, Tables 8 and 9, for 4.567 billion years ago. Two rows missing from its Table 9 (<sup>152</sup>Gd, <sup>156</sup>Dy) are filled in as the remainder to 100%. The abundances of krypton and xenon are not measured: that paper derives them from s-process systematics, so their agreement here is partly circular.</li>
<li>The physics and the history: F. Käppeler, R. Gallino, S. Bisterzo and W. Aoki, "The s process: nuclear physics, stellar models, and observations", Rev. Mod. Phys. 83, 157 (2011), arXiv:1012.5218. From it: the neutrons come from <sup>13</sup>C(α,n)<sup>16</sup>O at about 0.9 × 10⁸ K (kT ≈ 8 keV), for some 10,000 years at 10⁶ to 10⁸ per cm³, and from <sup>22</sup>Ne(α,n)<sup>25</sup>Mg for a few years at up to 10¹⁰ per cm³ (kT ≈ 23 keV); Merrill found technetium in red giants in 1952, which has no stable isotope, so it is being made there now.</li>
</ul>
<h3>What is left out</h3>
<ul>
<li>Temperature and neutron density are constant, and every seed is <sup>56</sup>Fe. Real stars pulse; the classical model was given up when it could not fit <sup>142</sup>Nd (Arlandini et al. 1999).</li>
<li>Half-lives are the laboratory ones. In a star some are much shorter: the review names <sup>79</sup>Se, and <sup>151</sup>Sm by about a factor of 30 (Takahashi and Yokoi 1987). Branchings through such nuclides are wrong here: <sup>80</sup>Kr and <sup>152</sup>Gd come out near zero, and <sup>154</sup>Gd, which hangs on <sup>154</sup>Eu, comes out low.</li>
<li>Isomers are not followed. On the route now: ${isom || 'none'}. <sup>176</sup>Lu is overcounted and <sup>176</sup>Hf missed for that reason, and part of the flow that should skip <sup>85</sup>Kr through its isomer does not.</li>
<li>Cross sections are for nuclei in their ground state (no stellar enhancement factors), and only (n,γ) is followed.</li>
<li>Unstable nuclides on the route that the library has no evaluation for, and that live longer than a day, can only decay here: ${noEval || 'none'}.</li>
<li>The second, weaker exposure is a fit to two or three nuclides; the review calls the weak component "not firmly described by the classical analysis".</li>
</ul>
<p>Made for the exhibition at Brookhaven with the pieces beside it: <a href="../chart-of-nuclides/index.html">the chart of nuclides</a>, <a href="../decay-chains/index.html">decay chains</a>, <a href="../capture-skyline/index.html">capture γ rays</a>, <a href="../neutron-in-matter/index.html">a neutron in matter</a>.</p>`;
}
$('#b-about').addEventListener('click', () => { $('#about-body').innerHTML = SUP(aboutHTML()); about.showModal(); about.scrollTop = 0; });
if (!('closedBy' in HTMLDialogElement.prototype)) {
  about.addEventListener('click', e => {
    if (e.target !== about) return;
    const r = about.getBoundingClientRect();
    if (r.top <= e.clientY && e.clientY <= r.bottom && r.left <= e.clientX && e.clientX <= r.right) return;
    about.close();
  });
}

// ---------------------------------------------------------------- the address
let hashT = 0;
function saveHash() {
  clearTimeout(hashT);
  hashT = setTimeout(() => {
    const q = new URLSearchParams();
    if (S.mode !== 'one') q.set('m', S.mode);
    if (S.mode === 'flash' && S.tauI) q.set('t', S.tauI);
    if (Math.abs(S.tau0 - 0.3) > 1e-9) q.set('t0', S.tau0.toPrecision(4));
    if (S.nn !== 1e8) q.set('n', Math.log10(S.nn).toFixed(2));
    if (S.kT !== 30) q.set('k', S.kT);
    if (S.src !== 'endf') q.set('s', S.src);
    if (S.weak) q.set('w', 1);
    if (S.view !== 'n') q.set('v', S.view);
    if (S.pin) q.set('p', S.pin.key);
    const s = q.toString();
    try { history.replaceState(null, '', location.pathname + location.search + (s ? '#' + s : '')); } catch (e) { /* a page opened from disk may refuse */ }
  }, 250);
}
function loadHash() {
  const q = new URLSearchParams(location.hash.slice(1));
  if (['flash', 'mix'].includes(q.get('m'))) S.mode = q.get('m');
  const t = +q.get('t'); if (t > 0 && t <= FRAMES) S.tauI = Math.round(t);
  const t0 = +q.get('t0'); if (t0 >= 0.03 && t0 <= 3) S.tau0 = t0;
  const n = +q.get('n'); if (n >= 6 && n <= 12) S.nn = Math.pow(10, n);
  const k = +q.get('k'); if (KT.includes(k)) S.kT = k;
  if (q.get('s') === 'kad') { S.src = 'kad'; S.kT = 30; }
  S.weak = q.get('w') === '1';
  if (['sn', 'rest'].includes(q.get('v'))) S.view = q.get('v');
  return q.get('p') ? SP.find(q.get('p')) : null;
}

// ---------------------------------------------------------------- go
let last = 0;
function frame(t) {
  const dt = Math.min(100, t - last); last = t;
  if (!document.hidden) {
    if (S.mode === 'one' && one.cur && !one.cur.done) tickWalker(dt);
    if (S.mode === 'flash' && playing) {
      playT += dt;
      const i = Math.min(FRAMES, Math.round(playFrom + playT / 24000 * FRAMES));
      if (i !== S.tauI) { S.tauI = i; image(); reads(); $('#r-tau').value = i; outputs(); if (S.pin) $('#slip-body').innerHTML = SUP(slipHTML(S.pin)); }
      if (i >= FRAMES) { playing = false; show(); saveHash(); }
    } else { playT = 0; playFrom = S.tauI; }
    if (dirty) { dirty = false; draw(); }
    if (plotDirty) { plotDirty = false; drawPlot(); }
  }
  requestAnimationFrame(frame);
}
let playT = 0, playFrom = 0;

const pin0 = loadHash();
compute(); resize(); key(); image(); show(); reads();
if (pin0) setPin(pin0);
new ResizeObserver(resize).observe(plate);
new ResizeObserver(() => { plotDirty = true; }).observe(plot);
if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { dirty = plotDirty = true; key(); tidy(); });
requestAnimationFrame(frame);
window.SP_APP = { S, V, one, get M() { return M; }, get I() { return I; }, home, flyTo, setPin, refresh };
})();
