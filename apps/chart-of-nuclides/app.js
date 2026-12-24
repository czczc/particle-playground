// Chart of Nuclides: the figure. Everything is drawn through a "pen" with two forms, one for the canvas and one that
// writes SVG, so the exported vector file is the same drawing as the screen. The numbers and the formulas are in core.js.
(function () {
'use strict';
const E = window.CN, $ = (s) => document.querySelector(s);
const SERIF = '"STIX Two Text", "Times New Roman", Times, serif', SANS = '"Roboto Condensed", "Arial Narrow", Arial, sans-serif';
const INK = '#141414', SOFT = '#5d5d5d', MARK = '#c8102e', PALE = '#f0efeb', NOVAL = '#dddcd6', BLACK = '#1b1b1b';
// the wall-chart convention (Karlsruhe): black stable, blue beta-minus, red capture and beta-plus, yellow alpha, green fission
const MODE_COL = { stable: BLACK, bm: '#55a5e0', ec: '#ee6a5b', a: '#f7d948', sf: '#5cb85f', p: '#f5a04a', n: '#86d0cc', cl: '#c58fd6', it: '#ffffff', none: NOVAL };
const KEY_ORDER = ['stable', 'bm', 'ec', 'a', 'sf', 'p', 'n', 'cl', 'none'];
const VIRIDIS = ['#440154', '#482475', '#414487', '#355f8d', '#2a788e', '#21918c', '#22a884', '#44bf70', '#7ad151', '#bddf26', '#fde725'];
const RDBU = ['#2166ac', '#4393c3', '#92c5de', '#d1e5f0', '#f7f7f7', '#fddbc7', '#f4a582', '#d6604d', '#b2182b'];
const YES = '#1d6f6a', NO = '#e6e4dc';

const S = { colour: 'mode', where: '', scale: 'auto', range: 'all', pin: -1, hover: -1 };
const V = { s: 4, n0: 0, z0: 0 };            // the view: pixels per nucleon, and the N and Z at the lower left corner of panel (a)
let W = 0, H = 0, dpr = 1, L = {}, home = null, dirty = true, anim = null;
const canvas = $('#c'), ctx = canvas.getContext('2d'), fig = $('#fig');
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---------- colour ----------
const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
function lut(stops) {
  const rgb = stops.map(hex), out = [];
  for (let k = 0; k < 256; k++) {
    const t = (k / 255) * (rgb.length - 1), a = Math.min(rgb.length - 2, Math.floor(t)), f = t - a;
    out.push('#' + [0, 1, 2].map((c) => Math.round(rgb[a][c] + (rgb[a + 1][c] - rgb[a][c]) * f).toString(16).padStart(2, '0')).join(''));
  }
  return out;
}
const LUT = { seq: lut(VIRIDIS), rev: lut(VIRIDIS.slice().reverse()), div: lut(RDBU) };
const lum = (h) => { const [r, g, b] = hex(h); return (0.299 * r + 0.587 * g + 0.114 * b) / 255; };
const inkOn = (h) => (lum(h) < 0.5 ? '#ffffff' : INK);

// ---------- the lens: what the squares are coloured by, and which are shown ----------
const lens = { val: new Float64Array(E.count), pass: new Uint8Array(E.count), fill: new Array(E.count), ink: new Array(E.count), bar: new Uint8Array(E.count) };
let good = { colour: E.compile('mode'), where: null };
function relens() {
  const c = good.colour, w = good.where;
  lens.c = c; lens.mode = !!c.mode; lens.bool = !!c.bool; lens.numeric = !c.mode && !c.bool; lens.kind = c.kind;
  lens.label = E.presetLabel(c.src) || c.src; lens.custom = !E.presetLabel(c.src);
  let n = 0;
  for (let i = 0; i < E.count; i++) { lens.val[i] = c.mode ? NaN : c.f(i); lens.pass[i] = !w || w.f(i) ? 1 : 0; n += lens.pass[i]; }
  lens.npass = n;
  // the scale of a numeric lens: the 2nd to 98th percentile of what is shown, so one wild value does not flatten the rest
  lens.log = false; lens.div = false; lens.lo = 0; lens.hi = 1; lens.ramp = LUT.seq;
  if (lens.numeric) {
    const inView = (i) => S.range !== 'view' || (E.N[i] + 1 > V.n0 && E.N[i] < V.n0 + L.a.w / V.s && E.Z[i] + 1 > V.z0 && E.Z[i] < V.z0 + L.a.h / V.s);
    let vals = [];
    for (let i = 0; i < E.count; i++) if (lens.pass[i] && isFinite(lens.val[i]) && inView(i)) vals.push(lens.val[i]);
    vals.sort((a, b) => a - b);
    const q = (f) => vals[Math.min(vals.length - 1, Math.max(0, Math.round(f * (vals.length - 1))))];
    const trim = vals.length >= 60 ? 0.02 : 0;
    let lo = vals.length ? q(trim) : 0, hi = vals.length ? q(1 - trim) : 1;
    const pos = vals.filter((v) => v > 0);
    const canLog = pos.length > 1 && vals[0] >= 0;              // zeros are allowed: they take the lowest colour
    lens.canLog = canLog;
    const auto = lens.kind === 'time' || lens.kind === 'yield' || lens.kind === 'barn' || (lo > 0 && hi / lo > 300);
    lens.log = canLog && (S.scale === 'log' || (S.scale === 'auto' && auto));
    if (lens.log) {
      const pq = (f) => pos[Math.min(pos.length - 1, Math.max(0, Math.round(f * (pos.length - 1))))];
      lo = pq(trim); hi = pq(1 - trim);
      if (lens.kind === 'yield') lo = Math.max(lo, hi * 1e-8);
    } else if (lo < 0 && hi > 0) { lens.div = true; const m = Math.max(-lo, hi); lo = -m; hi = m; }
    if (!(hi > lo)) { hi = lo + (lo === 0 ? 1 : Math.abs(lo) * 0.1); if (lens.log) hi = lo * 10; }
    lens.lo = lo; lens.hi = hi;
    lens.ramp = lens.div ? LUT.div : lens.kind === 'time' ? LUT.rev : LUT.seq;
  }
  for (let i = 0; i < E.count; i++) {
    let f; lens.bar[i] = 0;
    if (!lens.pass[i]) { lens.fill[i] = PALE; lens.ink[i] = '#b9b8b2'; continue; }
    if (lens.mode) { f = MODE_COL[E.cls(i)]; lens.bar[i] = E.col.lt[i] !== 99 && E.col.ab[i] > 0 && E.parts(i).length ? 1 : 0; }
    else if (lens.bool) f = lens.val[i] ? YES : NO;
    else { const v = lens.val[i]; f = isNaN(v) ? NOVAL : v === Infinity && lens.kind === 'time' ? BLACK : lens.ramp[Math.round(255 * tOf(v))]; }
    lens.fill[i] = f; lens.ink[i] = f === NOVAL ? '#77766f' : inkOn(f);
  }
  dirty = true;
}
/** where a value sits on the colour scale, 0 to 1 */
function tOf(v) {
  let t = lens.log ? (v > 0 ? Math.log(v / lens.lo) / Math.log(lens.hi / lens.lo) : 0) : (v - lens.lo) / (lens.hi - lens.lo);
  if (v === Infinity) t = 1; if (v === -Infinity) t = 0;
  return Math.max(0, Math.min(1, t));
}
/** what panels (b) and (c) plot: the lens when it is a number, the half-life otherwise */
function prof() {
  return lens.numeric ? { f: (i) => lens.val[i], kind: lens.kind, log: lens.log, label: lens.label, custom: lens.custom }
    : { f: (i) => E.T[i], kind: 'time', log: true, label: 'half-life', custom: false };
}

// ---------- pens ----------
const fontOf = (o) => `${o.style || ''} ${o.weight || 400} ${o.size}px ${o.family || SANS}`;
const meas = document.createElement('canvas').getContext('2d');
function canvasPen(c) {
  return {
    svg: false,
    rect(x, y, w, h, fill, stroke, lw = 1) { if (fill) { c.fillStyle = fill; c.fillRect(x, y, w, h); } if (stroke) { c.strokeStyle = stroke; c.lineWidth = lw; c.strokeRect(x, y, w, h); } },
    poly(pts, fill, stroke, lw = 1) { c.beginPath(); pts.forEach((q, k) => (k ? c.lineTo(q[0], q[1]) : c.moveTo(q[0], q[1]))); c.closePath(); if (fill) { c.fillStyle = fill; c.fill(); } if (stroke) { c.strokeStyle = stroke; c.lineWidth = lw; c.stroke(); } },
    line(pts, stroke, lw = 1, dash) { c.beginPath(); pts.forEach((q, k) => (k ? c.lineTo(q[0], q[1]) : c.moveTo(q[0], q[1]))); c.strokeStyle = stroke; c.lineWidth = lw; c.setLineDash(dash || []); c.stroke(); c.setLineDash([]); },
    circle(x, y, r, fill, stroke, lw = 1) { c.beginPath(); c.arc(x, y, r, 0, 6.2832); if (fill) { c.fillStyle = fill; c.fill(); } if (stroke) { c.strokeStyle = stroke; c.lineWidth = lw; c.stroke(); } },
    text(s, x, y, o) {
      c.font = fontOf(o); c.fillStyle = o.fill || INK; c.textAlign = o.align || 'left'; c.textBaseline = o.base || 'alphabetic';
      if (o.rot) { c.save(); c.translate(x, y); c.rotate(o.rot * Math.PI / 180); c.fillText(s, 0, 0); c.restore(); } else c.fillText(s, x, y);
    },
    width(s, o) { c.font = fontOf(o); return c.measureText(s).width; },
    clip(x, y, w, h) { c.save(); c.beginPath(); c.rect(x, y, w, h); c.clip(); },
    unclip() { c.restore(); },
    bar(x, y, w, h, ramp) { for (let k = 0; k < w; k++) { c.fillStyle = ramp[Math.round(255 * k / (w - 1))]; c.fillRect(x + k, y, 1.5, h); } },
    alpha(a) { c.globalAlpha = a; },
  };
}
function svgPen(w, h) {
  const out = [], defs = []; let ids = 0, alpha = 1;
  const r = (v) => +v.toFixed(2), esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const paint = (fill, stroke, lw) => `fill="${fill || 'none'}"${stroke ? ` stroke="${stroke}" stroke-width="${lw}"` : ''}${alpha < 1 ? ` opacity="${alpha}"` : ''}`;
  const pts = (p) => p.map((q) => r(q[0]) + ',' + r(q[1])).join(' ');
  return {
    svg: true,
    rect(x, y, ww, hh, fill, stroke, lw = 1) { out.push(`<rect x="${r(x)}" y="${r(y)}" width="${r(ww)}" height="${r(hh)}" ${paint(fill, stroke, lw)}/>`); },
    poly(p, fill, stroke, lw = 1) { out.push(`<polygon points="${pts(p)}" ${paint(fill, stroke, lw)}/>`); },
    line(p, stroke, lw = 1, dash) { out.push(`<polyline points="${pts(p)}" fill="none" stroke="${stroke}" stroke-width="${lw}"${dash ? ` stroke-dasharray="${dash.join(' ')}"` : ''}${alpha < 1 ? ` opacity="${alpha}"` : ''} shape-rendering="geometricPrecision"/>`); },
    circle(x, y, rr, fill, stroke, lw = 1) { out.push(`<circle cx="${r(x)}" cy="${r(y)}" r="${r(rr)}" ${paint(fill, stroke, lw)} shape-rendering="geometricPrecision"/>`); },
    text(s, x, y, o) {
      const dy = o.base === 'middle' ? o.size * 0.34 : o.base === 'top' ? o.size * 0.8 : 0;
      const anchor = { left: 'start', center: 'middle', right: 'end' }[o.align || 'left'];
      out.push(`<text x="${r(x)}" y="${r(y + dy)}" font-family="${(o.family || SANS).replace(/"/g, "'")}" font-size="${o.size}"${o.weight ? ` font-weight="${o.weight}"` : ''}${o.style ? ` font-style="${o.style}"` : ''} fill="${o.fill || INK}" text-anchor="${anchor}"${o.rot ? ` transform="rotate(${o.rot} ${r(x)} ${r(y)})"` : ''}>${esc(s)}</text>`);
    },
    width(s, o) { meas.font = fontOf(o); return meas.measureText(s).width; },
    clip(x, y, ww, hh) { const id = 'k' + (++ids); defs.push(`<clipPath id="${id}"><rect x="${r(x)}" y="${r(y)}" width="${r(ww)}" height="${r(hh)}"/></clipPath>`); out.push(`<g clip-path="url(#${id})">`); },
    unclip() { out.push('</g>'); },
    bar(x, y, ww, hh, ramp) {
      const id = 'g' + (++ids);
      defs.push(`<linearGradient id="${id}">${[0, 32, 64, 96, 128, 160, 192, 224, 255].map((k) => `<stop offset="${r(k / 255)}" stop-color="${ramp[k]}"/>`).join('')}</linearGradient>`);
      out.push(`<rect x="${r(x)}" y="${r(y)}" width="${r(ww)}" height="${r(hh)}" fill="url(#${id})"/>`);
    },
    alpha(a) { alpha = a; },
    done() { return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" shape-rendering="crispEdges"><defs>${defs.join('')}</defs><rect width="${w}" height="${h}" fill="#ffffff"/>${out.join('\n')}</svg>`; },
  };
}

// ---------- layout and view ----------
function layout() {
  const narrow = W < 720;
  const left = 56, right = 8, top = 6, bottom = 38, gap = 10;
  const cw = narrow ? 0 : Math.round(Math.max(130, Math.min(176, W * 0.15))), bh = Math.round(Math.max(96, Math.min(146, H * 0.2)));
  const a = { x: left, y: top, w: W - left - right - (cw ? cw + gap : 0), h: H - top - bottom - bh - gap };
  L = { a, b: { x: a.x, y: a.y + a.h + gap, w: a.w, h: bh }, c: cw ? { x: a.x + a.w + gap, y: a.y, w: cw, h: a.h } : null, k: cw ? { x: a.x + a.w + gap, y: a.y + a.h + gap, w: cw, h: bh } : null };
  const s = Math.min(a.w / (E.NMAX + 5), a.h / (E.ZMAX + 5));
  home = { s, n0: -2.5 - (a.w / s - (E.NMAX + 5)) / 2, z0: -2.5 - (a.h / s - (E.ZMAX + 5)) / 2 };
  const z = $('#zoom'); z.style.right = (W - a.x - a.w + 8) + 'px'; z.style.bottom = (H - a.y - a.h + 8) + 'px';
}
const X = (n) => L.a.x + (n - V.n0) * V.s;
const Y = (z) => L.a.y + L.a.h - (z - V.z0 + 1) * V.s;
function clampView() {
  V.s = Math.max(home.s * 0.7, Math.min(320, V.s));
  const nw = L.a.w / V.s, zh = L.a.h / V.s;
  V.n0 = Math.max(-nw + 6, Math.min(E.NMAX - 5, V.n0)); V.z0 = Math.max(-zh + 6, Math.min(E.ZMAX - 5, V.z0));
}
function zoomAt(px, py, k) {
  const n = V.n0 + (px - L.a.x) / V.s, z = V.z0 + (L.a.y + L.a.h - py) / V.s;
  V.s = Math.max(home.s * 0.7, Math.min(320, V.s * k));
  V.n0 = n - (px - L.a.x) / V.s; V.z0 = z - (L.a.y + L.a.h - py) / V.s;
  viewChanged();
}
let settle = 0;
function viewChanged() {
  clampView(); dirty = true;
  clearTimeout(settle);
  settle = setTimeout(() => { if (S.range === 'view' && lens.numeric) { relens(); caption(); } saveHash(); }, 220);
}
function fly(to, ms = 480) {
  if (reduced || ms === 0) { Object.assign(V, to); anim = null; viewChanged(); return; }
  const from = { ...V }, t0 = performance.now();
  // interpolate the centre and the logarithm of the scale, so the move reads as one zoom
  const c0 = [from.n0 + L.a.w / from.s / 2, from.z0 + L.a.h / from.s / 2], c1 = [to.n0 + L.a.w / to.s / 2, to.z0 + L.a.h / to.s / 2];
  anim = () => {
    let t = Math.min(1, (performance.now() - t0) / ms); t = t * t * (3 - 2 * t);
    V.s = Math.exp(Math.log(from.s) + (Math.log(to.s) - Math.log(from.s)) * t);
    const w = Math.abs(to.s - from.s) < 1e-9 ? t : (1 / from.s - 1 / V.s) / (1 / from.s - 1 / to.s);
    V.n0 = c0[0] + (c1[0] - c0[0]) * w - L.a.w / V.s / 2; V.z0 = c0[1] + (c1[1] - c0[1]) * w - L.a.h / V.s / 2;
    dirty = true;
    if (t >= 1) { anim = null; viewChanged(); }
  };
}
const centred = (i, s) => ({ s, n0: E.N[i] + 0.5 - L.a.w / s / 2, z0: E.Z[i] + 0.5 - L.a.h / s / 2 });
function reveal(i) {                        // slide the view just enough to bring a nuclide inside it
  const m = 1.2, nw = L.a.w / V.s, zh = L.a.h / V.s, to = { ...V };
  if (E.N[i] - m < V.n0) to.n0 = E.N[i] - m; if (E.N[i] + 1 + m > V.n0 + nw) to.n0 = E.N[i] + 1 + m - nw;
  if (E.Z[i] - m < V.z0) to.z0 = E.Z[i] - m; if (E.Z[i] + 1 + m > V.z0 + zh) to.z0 = E.Z[i] + 1 + m - zh;
  if (to.n0 !== V.n0 || to.z0 !== V.z0) fly(to, 220);
}

// ---------- extents of the magic-number bands, and the silhouette for the locator ----------
const bands = { n: {}, z: {} };
for (let i = 0; i < E.count; i++) {
  const z = E.Z[i], n = E.N[i];
  if (E.MAGIC.includes(n)) { const b = bands.n[n] || (bands.n[n] = [z, z]); b[0] = Math.min(b[0], z); b[1] = Math.max(b[1], z); }
  if (E.MAGIC.includes(z)) { const b = bands.z[z] || (bands.z[z] = [n, n]); b[0] = Math.min(b[0], n); b[1] = Math.max(b[1], n); }
}
const mini = document.createElement('canvas'); mini.width = E.NMAX + 1; mini.height = E.ZMAX + 1;
{ const m = mini.getContext('2d'); for (let i = 0; i < E.count; i++) { m.fillStyle = E.col.lt[i] === 99 ? '#222' : '#a9a8a2'; m.fillRect(E.N[i], E.ZMAX - E.Z[i], 1, 1); } }

// ---------- drawing ----------
function fit(p, t, o, max) {
  if (p.width(t, o) <= max) return t;
  let s = t;
  while (s.length > 1 && p.width(s + '…', o) > max) s = s.slice(0, -1);
  return s.length > 1 ? s + '…' : '';
}
/** a nuclide's name with the mass number raised: returns the width drawn */
function nuclide(p, i, x, y, size, fill, align, weight = 700) {
  const A = String(E.Z[i] + E.N[i]), sy = E.sym(E.Z[i]);
  const oa = { size: size * 0.62, weight, fill }, os = { size, weight, fill };
  const wa = p.width(A, oa), ws = p.width(sy, os), w = wa + ws + size * 0.04;
  const x0 = align === 'center' ? x - w / 2 : x;
  p.text(A, x0, y - size * 0.36, oa); p.text(sy, x0 + wa + size * 0.04, y, os);
  return w;
}
/** the lines of text in a square, most important first; as many are drawn as fit */
function cellLines(i, n) {
  const r = E.row(i), out = [], kev = (v) => (Math.round(v * 10) / 10).toString().replace('-', '−');
  if (r.hl) out.push({ t: n <= 3 || r.hl.length > 22 ? r.hs : r.hl, b: 1 });
  else if (!r.md.length) out.push({ t: 'no decay data', soft: 1 });
  if (!lens.mode && lens.pass[i] && lens.c.src.toLowerCase() !== 't') { const v = E.fmt(lens.val[i], lens.kind); if (v) out.push({ t: (lens.custom ? '= ' : lens.label + ' ') + v, alt: v, b: 1 }); }
  if (E.col.ab[i] > 0) out.push({ t: 'in nature ' + E.sig(E.col.ab[i], 5) + '%', alt: E.sig(E.col.ab[i], 4) + '%' });
  for (const m of r.md.slice(0, 4)) { const q = E.MODE_Q[m[0]], v = q ? E.col[q][i] : NaN; out.push({ t: E.modeText(m) + (n >= 6 && isFinite(v) ? '  Q ' + kev(v) : '') }); }
  if (n >= 4) for (const g of r.g.slice(0, n >= 9 ? 4 : 2)) out.push({ t: 'γ ' + g[0] + (g[2] === 2 ? '' : '  ' + E.sig(g[1], 3) + '%') + (g[2] === 1 ? ' via isomer' : '') });
  if (n >= 6) for (const m of r.iso.slice(0, 2)) out.push({ t: 'm ' + E.sig(m[0], 4) + ' keV  ' + (m[5] || '') });
  if (n >= 7 && isFinite(E.col.me[i])) out.push({ t: 'Δ ' + E.col.me[i].toFixed(1).replace('-', '−') + ' keV' + (r.sys ? ' #' : '') });
  if (n >= 8 && isFinite(E.col.sn[i])) out.push({ t: 'Sn ' + kev(E.col.sn[i]) + (isFinite(E.col.sp[i]) ? '  Sp ' + kev(E.col.sp[i]) : '') });
  if (n >= 9 && isFinite(E.col.sng[i])) out.push({ t: 'σ(n,γ) ' + E.sig(E.col.sng[i], 3) + ' b' });
  return out.slice(0, n);
}
function drawCell(p, i, s) {
  const z = E.Z[i], n = E.N[i];
  let x = X(n), y = Y(z), w = s, h = s;
  if (!p.svg) {                              // whole device pixels, so neighbours meet without a seam
    const x1 = Math.round((x + s) * dpr) / dpr, y1 = Math.round((y + s) * dpr) / dpr;
    x = Math.round(x * dpr) / dpr; y = Math.round(y * dpr) / dpr; w = x1 - x; h = y1 - y;
  }
  const g = s >= 12 ? Math.min(2, s * 0.05) : 0;
  x += g / 2; y += g / 2; w -= g; h -= g;
  const fill = lens.fill[i], pass = lens.pass[i];
  p.rect(x, y, w, h, fill);
  if (s >= 12 && (fill === PALE || fill === NO || fill === '#ffffff')) p.rect(x, y, w, h, null, '#d5d4ce', 0.6);
  if (pass && lens.mode && s >= 6 && E.col.lt[i] !== 99) {
    const pr = E.parts(i);
    if (pr[1]) { const k = (pr[1].share >= 5 ? 0.64 : 0.38) * w; p.poly([[x + w, y + h - k], [x + w, y + h], [x + w - k, y + h]], MODE_COL[pr[1].c]); }
    if (pr[2]) { const k = 0.38 * w; p.poly([[x, y + h - k], [x + k, y + h], [x, y + h]], MODE_COL[pr[2].c]); }
    if (lens.bar[i]) p.rect(x, y, w, h * 0.3, BLACK);
  }
  if (s < 26) return;
  const ink = lens.ink[i], top = lens.bar[i] ? '#ffffff' : ink;
  if (s < 58) { nuclide(p, i, x + w / 2, y + h * (lens.bar[i] ? 0.72 : 0.5) + s * 0.12, Math.max(8.5, Math.min(15, s * 0.34)), lens.bar[i] ? ink : top, 'center'); return; }
  const pad = Math.max(3, s * 0.045), size = Math.max(13, Math.min(34, s * 0.2));
  const used = nuclide(p, i, x + pad, y + pad + size * 0.84, size, top, 'left');
  const fs = s < 90 ? 9.5 : s < 150 ? 10.5 : s < 230 ? 11.5 : 12.5, lh = fs * 1.24;
  const jp = E.row(i).jp;
  if (s >= 100 && jp) p.text(fit(p, jp, { size: fs + 1, fill: top }, w - used - pad * 3), x + w - pad, y + pad + fs + 1, { size: fs + 1, fill: top, align: 'right' });
  const y0 = y + Math.max(pad + size * 1.05, lens.bar[i] ? h * 0.3 + 1 : 0) + 2;
  const nl = Math.floor((y + h - pad - y0) / lh);
  if (nl < 1) return;
  cellLines(i, nl).forEach((ln, k) => {
    const o = { size: fs, weight: ln.b ? 700 : 400, fill: pass ? ink : '#a9a8a2' };
    p.text(fit(p, ln.alt && p.width(ln.t, o) > w - pad * 2 ? ln.alt : ln.t, o, w - pad * 2), x + pad, y0 + (k + 0.82) * lh, o);
  });
}
/** a panel's label on a white ground, so it reads over whatever is drawn there */
function chip(p, t, x, y, o) { p.rect(x - 4, y - o.size, p.width(t, o) + 8, o.size + 6, 'rgba(255,255,255,0.92)'); p.text(t, x, y, o); }
function axisStep(px) { for (const k of [1, 2, 5, 10, 20, 50]) if (k * px >= 34) return k; return 50; }
function draw(p, opt = {}) {
  const { a, b, c, k } = L, s = V.s;
  const n1 = Math.max(0, Math.floor(V.n0)), n2 = Math.min(E.NMAX, Math.ceil(V.n0 + a.w / s)), z1 = Math.max(0, Math.floor(V.z0)), z2 = Math.min(E.ZMAX, Math.ceil(V.z0 + a.h / s));
  const focus = S.hover >= 0 ? S.hover : S.pin;
  // (a) the chart
  p.clip(a.x, a.y, a.w, a.h);
  for (let z = z1; z <= z2; z++) for (let n = n1; n <= n2; n++) { const i = E.index(z, n); if (i >= 0) drawCell(p, i, s); }
  // magic numbers
  if (s >= 2.5) {
    const col = 'rgba(0,0,0,0.62)', o = { size: 10.5, fill: SOFT, family: SANS };
    for (const m of E.MAGIC) {
      const bn = bands.n[m], bz = bands.z[m];
      if (bn) { p.rect(X(m), Y(bn[1]), s, (bn[1] - bn[0] + 1) * s, null, col, 1); if (s < 40) p.text(String(m), X(m) + s / 2, Y(bn[0]) + s + 12, { ...o, align: 'center' }); }
      if (bz) { p.rect(X(bz[0]), Y(m), (bz[1] - bz[0] + 1) * s, s, null, col, 1); if (s < 40) p.text(String(m), X(bz[0]) - 5, Y(m) + s / 2, { ...o, align: 'right', base: 'middle' }); }
    }
  }
  // the visitor's own nuclides
  for (const i of E.user.keys()) { const r = Math.max(5, s * 0.74), cx = X(E.N[i]) + s / 2, cy = Y(E.Z[i]) + s / 2; p.circle(cx, cy, r, null, '#ffffff', 3.5); p.circle(cx, cy, r, null, INK, 1.6); }
  // the cuts through the nuclide in focus
  if (focus >= 0) {
    const fz = E.Z[focus], fn = E.N[focus], cx = X(fn) + s / 2, cy = Y(fz) + s / 2, edge = 'rgba(200,16,46,0.6)';
    p.line([[a.x, Y(fz)], [a.x + a.w, Y(fz)]], edge, 0.75); p.line([[a.x, Y(fz) + s], [a.x + a.w, Y(fz) + s]], edge, 0.75);
    p.line([[X(fn), a.y], [X(fn), a.y + a.h]], edge, 0.75); p.line([[X(fn) + s, a.y], [X(fn) + s, a.y + a.h]], edge, 0.75);
    const far = (a.w + a.h);
    if (s < 58) p.line([[cx - far, cy - far], [cx + far, cy + far]], edge, 0.9, [5, 4]);      // the isobars; left out once the squares hold text
  }
  for (const [i, lw] of [[S.pin, 2.2], [S.hover, 1.2]]) {
    if (i < 0 || (lw < 2 && i === S.pin)) continue;
    const q = Math.max(s, 7), cx = X(E.N[i]) + s / 2, cy = Y(E.Z[i]) + s / 2;
    p.rect(cx - q / 2, cy - q / 2, q, q, null, MARK, lw);
  }
  p.unclip();
  // the locator, once the chart no longer fits the panel
  if (!p.svg && !opt.export && s > home.s * 2.4 && a.w > 500) {
    const mw = mini.width, mh = mini.height, mx = a.x + 8, my = a.y + 26;
    ctx.fillStyle = '#fff'; ctx.fillRect(mx - 3, my - 3, mw + 6, mh + 6);
    ctx.imageSmoothingEnabled = false; ctx.drawImage(mini, mx, my);
    p.rect(mx - 3, my - 3, mw + 6, mh + 6, null, '#8d8d88', 1);
    const vx = Math.max(0, V.n0), vy = Math.max(0, V.z0), vx2 = Math.min(mw, V.n0 + a.w / s), vy2 = Math.min(mh, V.z0 + a.h / s);
    p.rect(mx + vx, my + mh - vy2, Math.max(3, vx2 - vx), Math.max(3, vy2 - vy), null, MARK, 1.5);
  }
  // frames and axes
  const frame = '#1a1a1a', tick = { size: 11.5, fill: INK, family: SANS };
  p.rect(a.x, a.y, a.w, a.h, null, frame, 1); p.rect(b.x, b.y, b.w, b.h, null, frame, 1); if (c) p.rect(c.x, c.y, c.w, c.h, null, frame, 1);
  const st = axisStep(s);
  for (let n = Math.ceil(Math.max(0, V.n0) / st) * st; n <= Math.min(E.NMAX, V.n0 + a.w / s - 0.5); n += st) {
    const x = X(n) + s / 2; if (x < a.x + 2 || x > a.x + a.w - 2) continue;
    p.line([[x, a.y + a.h], [x, a.y + a.h - 4]], frame, 1); p.line([[x, b.y + b.h], [x, b.y + b.h - 4]], frame, 1);
    p.text(String(n), x, b.y + b.h + 13, { ...tick, align: 'center' });
  }
  for (let z = Math.ceil(Math.max(0, V.z0) / st) * st; z <= Math.min(E.ZMAX, V.z0 + a.h / s - 0.5); z += st) {
    const y = Y(z) + s / 2; if (y < a.y + 2 || y > a.y + a.h - 2) continue;
    p.line([[a.x, y], [a.x + 4, y]], frame, 1); if (c) p.line([[c.x, y], [c.x + 4, y]], frame, 1);
    p.text(s >= 20 ? E.sym(z) + ' ' + z : String(z), a.x - 5, y, { ...tick, align: 'right', base: 'middle' });
  }
  const ax = { size: 14, family: SERIF, fill: INK };
  { const t1 = 'Neutron number ', w1 = p.width(t1, ax), x0 = a.x + a.w / 2 - (w1 + 9) / 2, y0 = b.y + b.h + 31; p.text(t1, x0, y0, ax); p.text('N', x0 + w1, y0, { ...ax, style: 'italic' }); }
  { const t1 = 'Proton number ', w1 = p.width(t1, ax), y0 = a.y + a.h / 2 + (w1 + 9) / 2; p.text(t1, 13, y0, { ...ax, rot: -90 }); p.text('Z', 13, y0 - w1, { ...ax, style: 'italic', rot: -90 }); }
  chip(p, '(a)', a.x + 7, a.y + 17, { size: 15, family: SERIF });
  profiles(p, focus);
  if (k) key(p, k);
}
function profiles(p, focus) {
  const { a, b, c } = L, s = V.s, q = prof(), lab = { size: 13.5, family: SERIF, fill: INK }, small = { size: 10.5, fill: INK, family: SANS };
  const name = q.custom ? 'the formula' : q.label;
  if (focus < 0) {
    p.text('(b)', b.x + 7, b.y + 16, { ...lab, size: 15 }); if (c) p.text('(c)', c.x + 7, c.y + 17, { ...lab, size: 15 });
    p.text('Move over the chart: this panel follows the row under the pointer.', b.x + 34, b.y + 16, { ...lab, style: 'italic', fill: SOFT });
    return;
  }
  const fz = E.Z[focus], fn = E.N[focus];
  const run = (items) => {                   // range of the finite values along a cut
    let lo = Infinity, hi = -Infinity;
    for (const i of items) { const v = q.f(i); if (isFinite(v) && (!q.log || v > 0)) { lo = Math.min(lo, v); hi = Math.max(hi, v); } }
    if (!(hi >= lo)) return null;
    if (q.log) { if (hi / lo < 10) { lo /= 3; hi *= 3; } const pad = Math.pow(hi / lo, 0.07); return { lo: lo / pad, hi: hi * pad }; }
    if (hi === lo) { const d = Math.abs(lo) * 0.1 || 1; lo -= d; hi += d; }
    const pad = (hi - lo) * 0.08; return { lo: lo - pad, hi: hi + pad };
  };
  const tv = (v, r) => (q.log ? Math.log(v / r.lo) / Math.log(r.hi / r.lo) : (v - r.lo) / (r.hi - r.lo));
  const marks = (r, n) => (q.log ? E.logTicks(r.lo, r.hi, q.kind, n) : E.ticks(r.lo, r.hi, n).filter((v) => v >= r.lo && v <= r.hi));
  const tickText = (v) => (q.kind === 'energy' ? (Math.abs(v) >= 1e4 || (Math.abs(v) >= 1000 && v % 1000 === 0) ? E.sig(v / 1000, 4) + ' MeV' : E.sig(v, 4) + (q.log ? ' keV' : '')) : E.fmt(v, q.kind));
  const dot = (i, x, y, m) => {
    if (lens.pass[i]) p.rect(x - m, y - m, 2 * m, 2 * m, lens.fill[i], '#222', 0.8);
    else p.rect(x - m * 0.7, y - m * 0.7, 1.4 * m, 1.4 * m, '#ffffff', '#a9a8a2', 0.8);          // not among the nuclides shown
    if (i === focus) p.rect(x - m - 2.5, y - m - 2.5, 2 * m + 5, 2 * m + 5, null, MARK, 1.8);
  };
  const m = Math.max(2.5, Math.min(5.5, s * 0.36));
  // (b) along the isotopes: one point under each square of the row
  {
    const items = []; for (let n = 0; n <= E.NMAX; n++) { const i = E.index(fz, n); if (i >= 0) items.push(i); }
    const r = run(items), top = b.y + 35, bot = b.y + b.h - 9;
    p.text('(b)', b.x + 7, b.y + 16, { ...lab, size: 15 });
    p.text(fit(p, `${name} along the isotopes of ${E.DATA.names[fz]} (Z = ${fz})`, lab, b.w - 44), b.x + 34, b.y + 16, lab);
    if (r) {
      for (const v of marks(r, 3)) { const y = bot - tv(v, r) * (bot - top); p.line([[b.x, y], [b.x + 4, y]], '#1a1a1a', 1); p.text(tickText(v), b.x - 5, y, { ...small, align: 'right', base: 'middle' }); }
      p.clip(b.x + 1, b.y + 1, b.w - 2, b.h - 2);
      p.line([[X(fn) + s / 2, b.y], [X(fn) + s / 2, b.y + b.h]], 'rgba(200,16,46,0.55)', 0.75);
      const pt = (i) => { const v = q.f(i); return v === Infinity ? [X(E.N[i]) + s / 2, top - 7, 1] : isFinite(v) && (!q.log || v > 0) ? [X(E.N[i]) + s / 2, bot - tv(v, r) * (bot - top), 0] : null; };
      let seg = [];
      for (const i of items) { const u = pt(i); if (u && !u[2] && seg.length && E.N[i] - seg[seg.length - 1][2] === 1) seg.push([u[0], u[1], E.N[i]]); else { if (seg.length > 1) p.line(seg, '#6b6b66', 1); seg = u && !u[2] ? [[u[0], u[1], E.N[i]]] : []; } }
      if (seg.length > 1) p.line(seg, '#6b6b66', 1);
      for (const i of items) { const u = pt(i); if (u && u[0] > b.x - 10 && u[0] < b.x + b.w + 10) dot(i, u[0], u[1], m); }
      p.unclip();
    } else p.text('no values along this row', b.x + 34, b.y + 36, { ...lab, style: 'italic', fill: SOFT });
  }
  // (c) along the isotones: one point beside each square of the column
  if (c) {
    const items = []; for (let z = 0; z <= E.ZMAX; z++) { const i = E.index(z, fn); if (i >= 0) items.push(i); }
    const r = run(items), left = c.x + 12, right = c.x + c.w - 14;
    if (r) {
      for (const v of marks(r, 2)) { const x = left + tv(v, r) * (right - left); p.line([[x, c.y + c.h], [x, c.y + c.h - 4]], '#1a1a1a', 1); p.text(tickText(v), x, c.y + c.h + 12, { ...small, align: 'center' }); }
      p.clip(c.x + 1, c.y + 1, c.w - 2, c.h - 2);
      p.line([[c.x, Y(fz) + s / 2], [c.x + c.w, Y(fz) + s / 2]], 'rgba(200,16,46,0.55)', 0.75);
      const pt = (i) => { const v = q.f(i); return v === Infinity ? [right + 7, Y(E.Z[i]) + s / 2, 1] : isFinite(v) && (!q.log || v > 0) ? [left + tv(v, r) * (right - left), Y(E.Z[i]) + s / 2, 0] : null; };
      let seg = [];
      for (const i of items) { const u = pt(i); if (u && !u[2] && seg.length && E.Z[i] - seg[seg.length - 1][2] === 1) seg.push([u[0], u[1], E.Z[i]]); else { if (seg.length > 1) p.line(seg, '#6b6b66', 1); seg = u && !u[2] ? [[u[0], u[1], E.Z[i]]] : []; } }
      if (seg.length > 1) p.line(seg, '#6b6b66', 1);
      for (const i of items) { const u = pt(i); if (u && u[1] > c.y - 10 && u[1] < c.y + c.h + 10) dot(i, u[0], u[1], m); }
      p.unclip();
    }
    chip(p, `(c)  isotones N = ${fn}`, c.x + 7, c.y + 17, lab);
  }
}
function key(p, k) {
  const o = { size: 12, fill: INK, family: SANS }, x = k.x + 2;
  let y = k.y + 30;
  if (lens.mode) {
    KEY_ORDER.forEach((c, j) => {
      const cx = x + (j % 2) * (k.w / 2), cy = y + Math.floor(j / 2) * 17;
      p.rect(cx, cy - 9, 11, 11, MODE_COL[c], c === 'none' ? '#b5b4ae' : null, 0.6);
      p.text(E.CLASS_NAME[c], cx + 15, cy, o);
    });
    return;
  }
  const title = lens.custom ? 'formula' : lens.label;
  p.text(fit(p, title, { ...o, size: 12.5, weight: 700 }, k.w - 4), x, y, { ...o, size: 12.5, weight: 700 });
  y += 8;
  if (lens.bool) {
    p.rect(x, y, 11, 11, YES); p.text('yes', x + 15, y + 9.5, o); p.rect(x + 56, y, 11, 11, NO, '#b5b4ae', 0.6); p.text('no', x + 71, y + 9.5, o);
    return;
  }
  const bw = k.w - 8;
  p.bar(x, y, bw, 11, lens.ramp); p.rect(x, y, bw, 11, null, '#1a1a1a', 0.8);
  const marks = lens.log ? E.logTicks(lens.lo, lens.hi, lens.kind, 3) : E.ticks(lens.lo, lens.hi, 2).filter((v) => v >= lens.lo && v <= lens.hi);
  const txt = (v) => (lens.kind === 'energy' ? (Math.abs(lens.hi) >= 1e4 || Math.abs(lens.lo) >= 1e4 ? E.sig(v / 1000, 3) : E.sig(v, 3)) : lens.kind === 'time' ? E.fmtTime(v) : E.fmt(v, lens.kind));
  marks.forEach((v, j) => {
    const t = tOf(v), tx = x + t * bw;
    p.line([[tx, y + 11], [tx, y + 15]], '#1a1a1a', 1);
    p.text(txt(v), tx, y + 26, { ...o, size: 10.5, align: j === 0 && t < 0.12 ? 'left' : j === marks.length - 1 && t > 0.88 ? 'right' : 'center' });
  });
  y += 42;
  const unit = lens.kind === 'energy' ? (Math.abs(lens.hi) >= 1e4 || Math.abs(lens.lo) >= 1e4 ? 'MeV' : 'keV') : lens.kind === 'yield' ? 'per fission' : '';
  const notes = [unit ? `${unit}${lens.log ? ', logarithmic' : ''}` : lens.log ? 'logarithmic' : ''];
  if (lens.kind === 'time') notes.push('black: stable');
  notes.push('grey: no value');
  notes.filter(Boolean).forEach((t, j) => p.text(t, x, y + j * 14, { ...o, size: 11, fill: SOFT }));
}

// ---------- the frame loop ----------
function resize() {
  const r = fig.getBoundingClientRect();
  if (r.width < 50 || r.height < 50) return;
  const first = !home, wasHome = home && Math.abs(V.s - home.s) < 1e-6;
  const centre = first ? null : [V.n0 + L.a.w / V.s / 2, V.z0 + L.a.h / V.s / 2];
  W = Math.round(r.width); H = Math.round(r.height); dpr = Math.min(window.devicePixelRatio || 1, 3);
  canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
  layout();
  if (first || wasHome) Object.assign(V, home); else { V.n0 = centre[0] - L.a.w / V.s / 2; V.z0 = centre[1] - L.a.h / V.s / 2; clampView(); }
  dirty = true;
}
function frame() {
  if (anim) anim();
  if (dirty && home) {
    dirty = false;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H);
    draw(canvasPen(ctx));
  }
  requestAnimationFrame(frame);
}

// ---------- pointer, wheel, keys ----------
function cellAt(px, py) {
  const { a } = L;
  if (px < a.x || px > a.x + a.w || py < a.y || py > a.y + a.h) return -1;
  return E.index(Math.floor(V.z0 + (a.y + a.h - py) / V.s), Math.floor(V.n0 + (px - a.x) / V.s));
}
const inRect = (r, x, y) => r && x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
const ptrs = new Map(); let drag = null, pinch = null;
const local = (e) => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
canvas.addEventListener('pointerdown', (e) => {
  anim = null;
  const [x, y] = local(e); ptrs.set(e.pointerId, [x, y]); canvas.setPointerCapture(e.pointerId);
  if (ptrs.size === 1) drag = { x, y, n0: V.n0, z0: V.z0, moved: false, inA: inRect(L.a, x, y) };
  if (ptrs.size === 2) { const q = [...ptrs.values()]; pinch = { d: Math.hypot(q[0][0] - q[1][0], q[0][1] - q[1][1]) }; drag = null; }
});
canvas.addEventListener('pointermove', (e) => {
  const [x, y] = local(e);
  if (ptrs.has(e.pointerId)) ptrs.set(e.pointerId, [x, y]);
  if (pinch && ptrs.size === 2) {
    const q = [...ptrs.values()], d = Math.hypot(q[0][0] - q[1][0], q[0][1] - q[1][1]);
    if (pinch.d > 0) zoomAt((q[0][0] + q[1][0]) / 2, (q[0][1] + q[1][1]) / 2, d / pinch.d);
    pinch.d = d; return;
  }
  if (drag && drag.inA) {
    if (!drag.moved && Math.hypot(x - drag.x, y - drag.y) > 4) { drag.moved = true; canvas.classList.add('drag'); setHover(-1); }
    if (drag.moved) { V.n0 = drag.n0 - (x - drag.x) / V.s; V.z0 = drag.z0 + (y - drag.y) / V.s; viewChanged(); }
    return;
  }
  if (e.pointerType !== 'touch') setHover(cellAt(x, y), x, y);
});
function up(e) {
  const [x, y] = local(e), d = drag;
  ptrs.delete(e.pointerId); if (ptrs.size < 2) pinch = null;
  canvas.classList.remove('drag');
  if (d && !d.moved && e.type === 'pointerup') click(x, y);
  drag = null;
}
canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
canvas.addEventListener('pointerleave', () => setHover(-1));
canvas.addEventListener('wheel', (e) => { e.preventDefault(); anim = null; const [x, y] = local(e); zoomAt(Math.max(L.a.x, Math.min(L.a.x + L.a.w, x)), Math.max(L.a.y, Math.min(L.a.y + L.a.h, y)), Math.exp(-e.deltaY * (e.ctrlKey ? 0.012 : 0.0018))); setHover(cellAt(x, y), x, y); }, { passive: false });
canvas.addEventListener('dblclick', (e) => { const [x, y] = local(e); if (!inRect(L.a, x, y)) return; const n = V.n0 + (x - L.a.x) / V.s, z = V.z0 + (L.a.y + L.a.h - y) / V.s, s = Math.min(320, V.s * 2.4); fly({ s, n0: n - (x - L.a.x) / s, z0: z - (L.a.y + L.a.h - y) / s }, 300); });
function click(x, y) {
  const focus = S.pin;
  if (inRect(L.a, x, y)) { setPin(cellAt(x, y)); return; }
  if (focus < 0) return;
  // a point in (b) or (c): the nuclide of the cut nearest the pointer
  if (inRect(L.b, x, y)) { const i = E.index(E.Z[focus], Math.floor(V.n0 + (x - L.a.x) / V.s)); if (i >= 0) setPin(i); }
  else if (inRect(L.c, x, y)) { const i = E.index(Math.floor(V.z0 + (L.a.y + L.a.h - y) / V.s), E.N[focus]); if (i >= 0) setPin(i); }
}
const tag = $('#tag');
function setHover(i, x, y) {
  if (i !== S.hover) { S.hover = i; dirty = true; }
  if (i < 0 || V.s >= 58) { tag.hidden = true; return; }          // once the squares hold text the tag would only repeat it
  const r = E.row(i);
  const bits = [r.hs || '', r.md.length ? E.modeText(r.md[0]) : ''];
  if (lens.numeric || lens.bool) bits.push((lens.custom ? 'formula' : lens.label) + ': ' + (E.fmt(lens.val[i], lens.kind) || 'no value'));
  tag.innerHTML = `<b>${nucHTML(i)}</b> ${bits.filter(Boolean).map(esc).join(' · ')}`;
  tag.hidden = false;
  const tw = tag.offsetWidth;
  tag.style.left = Math.max(4, Math.min(W - tw - 4, x + 14)) + 'px'; tag.style.top = Math.max(4, y - 34) + 'px';
}
canvas.addEventListener('keydown', (e) => {
  const step = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [1, 0], ArrowDown: [-1, 0] }[e.key];
  if (step) {
    e.preventDefault();
    const from = S.pin >= 0 ? S.pin : E.find('40Ar').i;
    for (let k = 1; k <= 4; k++) { const i = E.index(E.Z[from] + step[0] * k, E.N[from] + step[1] * k); if (i >= 0) { setPin(i); reveal(i); break; } }
  } else if (e.key === '+' || e.key === '=') { e.preventDefault(); zoomBy(1.6); }
  else if (e.key === '-' || e.key === '_') { e.preventDefault(); zoomBy(1 / 1.6); }
  else if (e.key === '0' || e.key === 'Home') { e.preventDefault(); fly(home); }
  else if (e.key === 'Escape') setPin(-1);
});
function zoomBy(k) {
  const i = S.pin, s = Math.max(home.s * 0.7, Math.min(320, V.s * k));
  const inside = i >= 0 && E.N[i] + 1 > V.n0 && E.N[i] < V.n0 + L.a.w / V.s && E.Z[i] + 1 > V.z0 && E.Z[i] < V.z0 + L.a.h / V.s;
  const cn = inside ? E.N[i] + 0.5 : V.n0 + L.a.w / V.s / 2, cz = inside ? E.Z[i] + 0.5 : V.z0 + L.a.h / V.s / 2;
  // keep the pinned nuclide (or the middle) where it is on the screen
  const fx = (cn - V.n0) * V.s, fy = (cz - V.z0) * V.s;
  fly({ s, n0: cn - fx / s, z0: cz - fy / s }, 260);
}
$('#z-in').onclick = () => zoomBy(1.8); $('#z-out').onclick = () => zoomBy(1 / 1.8); $('#z-home').onclick = () => fly(home);

// ---------- the pinned nuclide: Table I and panel (d) ----------
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const nucHTML = (i) => `<sup>${E.Z[i] + E.N[i]}</sup>${E.sym(E.Z[i])}`;
function setPin(i) {
  if (i === S.pin) return;
  S.pin = i; dirty = true; side(); saveHash();
}
function side() {
  const i = S.pin, T = $('#table'), D = $('#isobar');
  if (i < 0) {
    T.innerHTML = `<h2><b>How to read it.</b></h2><ol class="how">
      <li>Scroll or pinch to zoom, drag to move. Keep zooming: each square fills in with its half-life, decay branches, isomers and γ lines.</li>
      <li>Move over the chart: panels (b) and (c) plot the row and the column under the pointer. Click a square to pin it and get its table here.</li>
      <li>The underlined words in the caption change what is drawn. Any formula works.</li></ol>`;
    D.innerHTML = ''; return;
  }
  const r = E.row(i), z = E.Z[i], n = E.N[i], A = z + n, c = E.col, plain = E.plain(i);
  const kev = (v, d = 1) => (isFinite(v) ? v.toFixed(d).replace('-', '−') + ' keV' : '');
  const rows = [];
  const add = (k, v, cls = '') => { if (v) rows.push(`<tr${cls ? ` class="${cls}"` : ''}><th>${k}</th><td>${v}</td></tr>`); };
  if (!lens.mode && lens.c.src.toLowerCase() !== 't') add(esc(lens.custom ? lens.c.src : lens.label), esc(E.fmt(lens.val[i], lens.kind) || 'no value'), 'lens');
  if (E.user.has(i)) add('Your value', isNaN(E.user.get(i)) ? 'in your list' : esc(E.sig(E.user.get(i), 6)));
  add('Half-life', esc(r.hl || '') || (r.md.length ? 'not given' : ''));
  add('<i>J</i><sup>π</sup>', esc(r.jp));
  add('Natural abundance', c.ab[i] > 0 ? E.sig(c.ab[i], 6) + '%' : '');
  add('Decay', r.md.map((m) => { const q = E.MODE_Q[m[0]], v = q ? c[q][i] : NaN; return esc(E.modeText(m)) + (isFinite(v) ? ` <small>Q ${kev(v)}</small>` : ''); }).join('<br>'), 'sep');
  add('γ lines<br><small>per 100 decays</small>', r.g.slice(0, 8).map((g) => `${g[0]} keV${g[2] === 2 ? ' <small>relative ' + g[1] + '</small>' : ' ' + E.sig(g[1], 3) + '%'}${g[2] === 1 ? ' <small>from the product’s isomer</small>' : ''}`).join('<br>') + (r.g.length > 8 ? `<br><small>and ${r.g.length - 8} more</small>` : ''));
  add('Isomers', r.iso.map((m) => `${E.sig(m[0], 5)} keV, ${esc(m[1])}${m[2] ? ', ' + esc(m[2]) : ''}${m[4].length ? '<br><small>' + m[4].map((x) => esc(E.modeText(x))).join(', ') + '</small>' : ''}`).join('<br>'));
  add('Mass excess', isFinite(c.me[i]) ? `${c.me[i].toFixed(3).replace('-', '−')}${isFinite(c.dme[i]) ? ' ± ' + c.dme[i] : ''} keV${r.sys ? '<br><small>from systematics</small>' : ''}` : '', 'sep');
  add('Binding per nucleon', kev(c.bea[i], 2));
  add('<i>S</i><sub>n</sub>, <i>S</i><sub>p</sub>', [kev(c.sn[i]), kev(c.sp[i])].filter(Boolean).join(', '));
  add('<i>S</i><sub>2n</sub>, <i>S</i><sub>2p</sub>', [kev(c.s2n[i]), kev(c.s2p[i])].filter(Boolean).join(', '));
  add('First excited state', kev(c.ex1[i], 2) + (isFinite(c.e2[i]) && c.e2[i] !== c.ex1[i] ? `<br><small>first 2<sup>+</sup> at ${kev(c.e2[i], 2)}</small>` : ''), 'sep');
  add('<i>E</i>(4<sup>+</sup>)/<i>E</i>(2<sup>+</sup>)', isFinite(c.r42[i]) ? c.r42[i].toFixed(3) : '');
  add('Thermal σ(n,γ)', isFinite(c.sng[i]) ? E.sig(c.sng[i], 4) + ' b' : '');
  add('Thermal σ(n,f)', isFinite(c.snf[i]) ? E.sig(c.snf[i], 4) + ' b' : '');
  add('<sup>235</sup>U fission yield', isFinite(c.fy235[i]) ? `${E.sig(c.fy235[i], 3)} independent<br>${E.sig(c.cfy235[i], 3)} cumulative` : '');
  add('Discovered', isFinite(c.yr[i]) ? `${c.yr[i]}${r.lab ? ', ' + esc(r.lab) : ''}` : '', 'sep');
  const links = [];
  if (z) links.push(`<a href="../nuclide/${E.sym(z)}-${A}">Its page, with every value</a>`);
  if (r.md.length && c.lt[i] !== 99) links.push(`<a href="../decay-chains/index.html#${plain}">Its decay chain</a>`);
  if (r.lnk & 4) links.push(`<a href="../capture-skyline/index.html#n=${E.sym(z)}${A}">Its neutron capture γ rays</a>`);
  if (r.lnk & 1) links.push(`<a href="https://www.nndc.bnl.gov/nudat3/getdataset.jsp?nucleus=${plain}&amp;unc=NDS" target="_blank" rel="noopener">NuDat levels and γ rays</a>`);
  if (r.lnk & 2) links.push(`<a href="https://www.nndc.bnl.gov/nudat3/decaysearchdirect.jsp?nuc=${plain}&amp;unc=NDS" target="_blank" rel="noopener">NuDat decay radiation</a>`);
  T.innerHTML = `<h2><b>TABLE I.</b> ${nucHTML(i)}, ${E.DATA.names[z]}-${A}: ${z} protons and ${n} neutrons.</h2><table>${rows.join('')}</table><div class="links">${links.join('')}<button type="button" id="b-go">Zoom to it</button></div>`;
  $('#b-go').onclick = () => fly(centred(i, Math.max(V.s, 150)));
  isobar(i);
}
function isobar(i) {
  const A = E.Z[i] + E.N[i], D = $('#isobar');
  const items = []; for (let z = 0; z <= Math.min(A, E.ZMAX); z++) { const j = E.index(z, A - z); if (j >= 0 && isFinite(E.col.me[j])) items.push(j); }
  if (items.length < 2) { D.innerHTML = ''; return; }
  const w = 298, h = 186, x0 = 34, x1 = w - 8, y0 = 10, y1 = h - 24;
  const min = Math.min(...items.map((j) => E.col.me[j])), max = Math.max(...items.map((j) => E.col.me[j]));
  const span = Math.max(1, (max - min) / 1000), zmin = E.Z[items[0]], zmax = E.Z[items[items.length - 1]];
  const px = (z) => x0 + 8 + (z - zmin) / Math.max(1, zmax - zmin) * (x1 - x0 - 16), py = (v) => y1 - 6 - ((v - min) / 1000) / span * (y1 - y0 - 12);
  const every = items.length > 13 ? 2 : 1;
  let s = `<rect x="${x0}" y="${y0}" width="${x1 - x0}" height="${y1 - y0}" fill="none" stroke="#1a1a1a"/>`;
  for (const v of E.ticks(0, span, 3)) if (v <= span) s += `<line x1="${x0}" x2="${x0 + 4}" y1="${py(min + v * 1000)}" y2="${py(min + v * 1000)}" stroke="#1a1a1a"/><text x="${x0 - 5}" y="${py(min + v * 1000) + 3.5}" text-anchor="end" font-size="10.5">${v}</text>`;
  s += `<polyline fill="none" stroke="#6b6b66" points="${items.map((j) => px(E.Z[j]).toFixed(1) + ',' + py(E.col.me[j]).toFixed(1)).join(' ')}"/>`;
  items.forEach((j, k) => {
    const cx = px(E.Z[j]).toFixed(1), cy = py(E.col.me[j]).toFixed(1);
    s += `<g class="pt" data-i="${j}"><title>${E.plain(j)}</title>${j === i ? `<rect x="${cx - 7.5}" y="${cy - 7.5}" width="15" height="15" fill="none" stroke="${MARK}" stroke-width="1.8"/>` : ''}<rect x="${cx - 4.5}" y="${cy - 4.5}" width="9" height="9" fill="${MODE_COL[E.cls(j)]}" stroke="#222" stroke-width="0.8"/></g>`;
    if (k % every === 0 || j === i) s += `<text x="${cx}" y="${h - 9}" text-anchor="middle" font-size="10.5"${j === i ? ' font-weight="700"' : ''}>${E.sym(E.Z[j])}</text>`;
  });
  D.innerHTML = `<h2><b>(d)</b> Mass excess of the <i>A</i> = ${A} isobars above the lowest of them, in MeV. This is the cut along the dashed line; β decays run downhill.</h2><svg viewBox="0 0 ${w} ${h}" font-family='${SANS.replace(/"/g, '')}' role="img" aria-label="Mass excess of the isobars of mass ${A}">${s}</svg>`;
  D.querySelectorAll('.pt').forEach((g) => g.addEventListener('click', () => { const j = +g.dataset.i; setPin(j); reveal(j); }));
}

// ---------- the caption, which is also the controls ----------
const cap = $('#caption');
cap.innerHTML = `<b>FIG. 1.</b> (a) The chart of nuclides, coloured by <button type="button" class="slot" id="s-colour" popovertarget="pop-colour"></button><span id="cap-scale"> on a <button type="button" class="slot" id="s-scale"></button> scale fitted to <button type="button" class="slot" id="s-range"></button></span>. <span id="cap-note"></span> Shown: <span id="cap-count"></span><button type="button" class="slot" id="s-where" popovertarget="pop-where"></button>. <span id="cap-cuts"></span> <span id="cap-mine"></span><button type="button" class="slot" id="s-mine"></button>. <span class="src" id="cap-src"></span>`;
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const longDate = (d) => { const [y, m, dd] = d.split('-').map(Number); return `${dd} ${MONTHS[m - 1]} ${y}`; };
const SRC = `Data: NuDat 3 (NNDC, Brookhaven), file of ${longDate(E.DATA.date)}; γ lines from ENSDF, ${longDate(E.DATA.ensdf)}.`;
const MODE_NOTE = 'A corner in a second colour is a second decay mode, small when its share is under 5%; a black bar marks a radioactive nuclide found in nature.';
function capParts(forExport) {
  const what = lens.numeric ? 'The same quantity' : 'The half-life';
  const cuts = !forExport ? `(b), (c) ${what} along the row and the column through the nuclide under the pointer, or the pinned one (red); the dashed line runs along its isobars, which panel (d) plots.`
    : S.pin < 0 ? '' : `(b), (c) ${what} along the row and the column through ${E.plain(S.pin).replace(/^(\d+)/, (m) => E.sup(m))}, marked in red; the dashed line runs along its isobars.`;
  return {
    colour: lens.custom ? lens.c.src : lens.label,
    scale: lens.numeric ? [lens.log ? 'logarithmic' : 'linear', S.range === 'view' ? 'this view' : 'the whole chart'] : null,
    note: lens.mode ? MODE_NOTE : lens.kind === 'time' ? 'Stable nuclides are black.' : '',
    count: good.where ? `the ${lens.npass.toLocaleString('en-US')} of ${E.count.toLocaleString('en-US')} nuclides where ` : '',
    where: good.where ? good.where.src : `all ${E.count.toLocaleString('en-US')} nuclides`,
    cuts,
    mine: E.user.size ? ['Ringed: ', `your ${E.user.size} nuclide${E.user.size > 1 ? 's' : ''}`] : ['', 'Add your own nuclides'],
  };
}
function caption() {
  const c = capParts();
  const sc = $('#s-colour'); sc.textContent = c.colour; sc.classList.toggle('formula-text', lens.custom);
  $('#cap-scale').hidden = !c.scale;
  if (c.scale) { $('#s-scale').textContent = c.scale[0]; $('#s-range').textContent = c.scale[1]; }
  $('#cap-note').textContent = c.note;
  $('#cap-count').textContent = c.count;
  const sw = $('#s-where'); sw.textContent = c.where; sw.classList.toggle('formula-text', !!good.where);
  $('#cap-cuts').textContent = c.cuts;
  $('#cap-mine').textContent = c.mine[0]; $('#s-mine').textContent = c.mine[1];
  $('#cap-src').textContent = SRC;
}
function captionText() {
  const c = capParts(true);
  return `FIG. 1. (a) The chart of nuclides, coloured by ${c.colour}${c.scale ? ` on a ${c.scale[0]} scale fitted to ${c.scale[1]}` : ''}. ${c.note ? c.note + ' ' : ''}Shown: ${c.count}${c.where}. ${c.cuts} ${E.user.size ? c.mine[0] + c.mine[1] + '. ' : ''}${SRC}`;
}
$('#s-scale').onclick = () => { if (!lens.canLog && !lens.log) { flash($('#s-scale'), 'needs positive values'); return; } S.scale = lens.log ? 'lin' : 'log'; relens(); caption(); side(); saveHash(); };
$('#s-range').onclick = () => { S.range = S.range === 'view' ? 'all' : 'view'; relens(); caption(); saveHash(); };
function flash(el, text) { el.textContent = text; setTimeout(() => { if (el.textContent === text) caption(); }, 1200); }

// the two editors
function apply(which, src) {
  const input = $(which === 'colour' ? '#i-colour' : '#i-where'), msg = $(which === 'colour' ? '#m-colour' : '#m-where');
  const empty = !src.trim();
  const c = empty ? null : E.compile(src);
  if (which === 'colour' && empty) { msg.textContent = 'Type a formula, or pick one below.'; msg.classList.remove('bad'); input.removeAttribute('aria-invalid'); return false; }
  if (c && !c.ok) { msg.textContent = c.err[0].toUpperCase() + c.err.slice(1) + '.'; msg.classList.add('bad'); input.setAttribute('aria-invalid', 'true'); return false; }
  if (which === 'where' && c && c.mode) { msg.textContent = 'A condition is needed here, such as br(a) > 50.'; msg.classList.add('bad'); input.setAttribute('aria-invalid', 'true'); return false; }
  input.removeAttribute('aria-invalid'); msg.classList.remove('bad');
  if (which === 'colour') { S.colour = src.trim(); good.colour = c; S.scale = 'auto'; } else { S.where = src.trim(); good.where = c; }
  relens(); caption(); side(); saveHash();
  if (which === 'colour') {
    if (lens.mode) msg.textContent = 'Each square is coloured by how the nuclide decays.';
    else if (lens.bool) { let k = 0; for (let i = 0; i < E.count; i++) k += lens.val[i] ? 1 : 0; msg.textContent = `True for ${k.toLocaleString('en-US')} nuclides.`; }
    else { let k = 0, lo = Infinity, hi = -Infinity; for (let i = 0; i < E.count; i++) { const v = lens.val[i]; if (isFinite(v)) { k++; lo = Math.min(lo, v); hi = Math.max(hi, v); } } msg.textContent = k ? `${k.toLocaleString('en-US')} nuclides have a value, from ${E.fmt(lo, lens.kind)} to ${E.fmt(hi, lens.kind)}.` : 'No nuclide has a value for this.'; }
    document.querySelectorAll('#presets button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.f.replace(/\s+/g, '').toLowerCase() === S.colour.replace(/\s+/g, '').toLowerCase())));
  } else msg.textContent = empty ? 'Every nuclide is shown.' : `${lens.npass.toLocaleString('en-US')} of ${E.count.toLocaleString('en-US')} nuclides.`;
  return true;
}
{
  const groups = [...new Set(E.PRESETS.map((x) => x.group))];
  $('#presets').innerHTML = groups.map((g) => `<span class="g">${g}</span><span class="items">${E.PRESETS.filter((x) => x.group === g).map((x) => `<button type="button" data-f="${esc(x.f)}" title="${esc(x.f)}" aria-pressed="false">${esc(x.label)}</button>`).join('')}</span>`).join('');
  $('#where-examples').innerHTML = E.WHERE_EXAMPLES.map(([f, t]) => `<button type="button" data-f="${esc(f)}"><code>${esc(f)}</code> &nbsp;${esc(t)}</button>`).join('') + '<button type="button" data-f="">every nuclide</button>';
  for (const [which, pop, input, list, slot] of [['colour', '#pop-colour', '#i-colour', '#presets', '#s-colour'], ['where', '#pop-where', '#i-where', '#where-examples', '#s-where']]) {
    const P = $(pop), I = $(input);
    P.addEventListener('toggle', (e) => {
      const open = e.newState === 'open'; $(slot).setAttribute('aria-expanded', String(open));
      if (open) { I.value = which === 'colour' ? S.colour : S.where; apply(which, I.value); I.focus(); I.select(); }
    });
    I.addEventListener('input', () => apply(which, I.value));
    I.form.addEventListener('submit', (e) => { e.preventDefault(); if (apply(which, I.value)) P.hidePopover(); });
    $(list).addEventListener('click', (e) => { const b = e.target.closest('button[data-f]'); if (!b) return; I.value = b.dataset.f; apply(which, I.value); });
  }
}

// ---------- your own nuclides ----------
const KEY = 'chart-of-nuclides.mine';
const mineD = $('#mine-d'), mineT = $('#mine-t');
function useMine(colourToo) {
  const r = E.setUser(mineT.value);
  try { localStorage.setItem(KEY, mineT.value); } catch (e) { /* private mode: the list lasts until the page closes */ }
  $('#mine-m').textContent = r.bad.length ? `Not understood: ${r.bad.slice(0, 4).join('; ')}${r.bad.length > 4 ? ' …' : ''}` : r.n ? `${r.n} nuclides ringed.` : '';
  $('#mine-m').classList.toggle('bad', r.bad.length > 0);
  if (colourToo && r.n) { S.colour = 'my'; good.colour = E.compile('my'); S.scale = 'auto'; }
  relens(); caption(); side(); saveHash();
  if (!r.bad.length) mineD.close();
}
$('#s-mine').onclick = () => { $('#mine-m').textContent = ''; mineD.showModal(); };
$('#mine-ok').onclick = () => useMine(false); $('#mine-colour').onclick = () => useMine(true);
$('#mine-clear').onclick = () => { mineT.value = ''; useMine(false); };

// ---------- dialogs ----------
for (const d of document.querySelectorAll('dialog')) {
  d.querySelectorAll('[data-close]').forEach((b) => (b.onclick = () => d.close()));
  if (!('closedBy' in HTMLDialogElement.prototype)) {          // browsers without closedby: a click on the backdrop closes
    d.addEventListener('click', (e) => { if (e.target !== d) return; const r = d.getBoundingClientRect(); if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) d.close(); });
  }
}
function about() {
  const rowsV = Object.entries(E.VARS).map(([k, v]) => `<tr><td><code>${k}</code></td><td>${esc(v[2])}${v[1] === 'energy' ? ', keV' : v[1] === 'time' ? ', seconds' : v[1] === 'barn' ? ', barns' : v[1] === 'pct' ? ', %' : ''}</td></tr>`);
  const half = Math.ceil(rowsV.length / 2);
  $('#about').innerHTML = `
  <p>The chart of nuclides as a single figure, with its caption for controls. Every number on it is from <a href="https://www.nndc.bnl.gov/nudat3/" target="_blank" rel="noopener">NuDat 3</a> of the National Nuclear Data Center at Brookhaven: the file NuDat’s own chart is drawn from, dated ${longDate(E.DATA.date)}, ${E.count.toLocaleString('en-US')} nuclides. The γ lines are from the ENSDF decay datasets (distribution of ${longDate(E.DATA.ensdf)}).</p>
  <h3>What is worked out here, not read from NuDat</h3>
  <ul>
    <li><b>Reactions.</b> <code>Q(in,out)</code> is the mass excess of target and projectile minus that of products, with NuDat’s atomic mass excesses, ground state to ground state. <code>Eth(in,out)</code> is the exact kinematic threshold in the laboratory for a target at rest, and zero when Q is positive. It knows nothing of the Coulomb barrier or of selection rules. Neutrino capture is to the ground state of the product, which is often not the state that is actually reached.</li>
    <li><b>Masses from systematics.</b> NuDat marks ${E.DATA.rows.filter((r) => r[4]).length.toLocaleString('en-US')} mass excesses as extrapolated. Table I says so; a colour computed from one does not.</li>
    <li><b>γ lines per 100 decays</b> are ENSDF’s intensities scaled by NuDat’s share of the decay mode. Lines sent out by a shorter-lived isomer of the product (the 661.7 keV line of <sup>137</sup>Cs) are counted in, once per decay that feeds the isomer, and marked. Kept: the lines of at least 1 per 100 decays, or the three strongest.</li>
    <li><b>Colour scales</b> run from the 2nd to the 98th percentile of the nuclides shown, so that a few extreme values do not flatten the rest.</li>
  </ul>
  <h3>Writing a formula</h3>
  <p>Arithmetic, comparisons, <code>and</code>, <code>or</code>, <code>not</code>, and numbers with units (<code>3 d</code>, <code>1.5 MeV</code>, <code>10 My</code>, <code>5%</code>). Names are not case sensitive. Energies are in keV and times in seconds unless a unit is written.</p>
  <table class="ref"><tr><td><table>${rowsV.slice(0, half).join('')}</table></td><td><table>${rowsV.slice(half).join('')}</table></td></tr></table>
  <table class="ref">
    <tr><td><code>mode</code></td><td>the decay modes, as colours (stands alone)</td></tr>
    <tr><td><code>br(x)</code></td><td>share of a mode in %: <code>b-</code>, <code>ec</code>, <code>a</code>, <code>sf</code>, <code>p</code>, <code>n</code>, <code>bn</code>, <code>b2n</code>, <code>ecp</code>, <code>2b</code></td></tr>
    <tr><td><code>Q(in,out)</code>, <code>Eth(in,out)</code></td><td>a reaction on each nuclide: <code>n p d t h a g</code> (h is <sup>3</sup>He), with a count in front (<code>2n</code>, <code>np</code>); and <code>(nu,e-)</code>, <code>(nubar,e+)</code>, <code>(e,nu)</code></td></tr>
    <tr><td><code>at(dz,dn,x)</code></td><td>x at the nuclide dz protons and dn neutrons away: <code>s2n - at(0,2,s2n)</code></td></tr>
    <tr><td><code>M(dz,dn)</code></td><td>the mass excess there; <code>m_n</code>, <code>m_h</code>, <code>m_e</code>, <code>u</code> are the neutron, <sup>1</sup>H, electron and atomic mass unit in keV</td></tr>
    <tr><td><code>gamma(E,dE)</code></td><td>true if a kept γ line lies within dE of E (keV)</td></tr>
    <tr><td><code>even(x) odd(x) magic(x) has(x)</code></td><td>tests; <code>has</code> is true where x has a value</td></tr>
    <tr><td><code>abs sqrt log10 ln exp min max round floor if(c,x,y)</code></td><td>the usual</td></tr>
  </table>
  <h3>Reading the squares</h3>
  <p>Colours by decay mode follow the printed wall charts: black stable, blue β−, red electron capture and β+, yellow α, green fission, orange proton. Inside a square, <code>m</code> is an isomer, <code>#</code> a mass from systematics, and a γ line marked “via isomer” is sent out by the product’s isomer.</p>
  <h3>Keys</h3>
  <p>With the chart in focus: the arrow keys step from nuclide to nuclide, <code>+</code> and <code>−</code> zoom, <code>0</code> shows the whole chart, <code>Esc</code> lets go of the pinned nuclide.</p>
  <h3>What NuDat has that this does not</h3>
  <p>Level schemes, the tables of levels and γ rays, band plots, uncertainties on every quantity, and a choice of palettes. Table I links to NuDat’s pages for the pinned nuclide. The colour ramps are matplotlib’s viridis and ColorBrewer’s red–blue.</p>`;
}
$('#b-about').onclick = () => { about(); $('#about-d').showModal(); };
document.addEventListener('click', (e) => { const b = e.target.closest('[data-open="about"]'); if (!b) return; document.querySelectorAll('.pop').forEach((p) => { try { p.hidePopover(); } catch (err) { /* not open */ } }); about(); $('#about-d').showModal(); });

// ---------- finding ----------
$('#find').addEventListener('submit', (e) => {
  e.preventDefault();
  const hit = E.find($('#q').value), msg = $('#find-msg');
  if (!hit) { msg.textContent = $('#q').value.trim() ? 'No nuclide by that name.' : ''; return; }
  msg.textContent = '';
  showFound(hit);
});
function showFound(hit) {
  setPin(hit.i); fly(centred(hit.i, Math.max(V.s, hit.z === undefined ? 150 : 40)));
  canvas.focus({ preventScroll: true });
}
// As a name is typed the site suggests nuclides (../static/suggest.js): those on this chart, each with its half-life
// as the chart has it. Choosing one does what Find does.
$('#find').suggestions = (items) => items.map((x) => ({ x, hit: E.find(x.slug) })).filter((o) => o.hit)
  .map(({ x, hit }) => ({ label: x.label, note: E.row(hit.i).hs || '', pick: () => { $('#q').value = E.plain(hit.i); $('#find-msg').textContent = ''; showFound(hit); } }));
$('#q').addEventListener('input', () => { $('#find-msg').textContent = ''; });
addEventListener('keydown', (e) => { if (e.key === '/' && !/INPUT|TEXTAREA/.test(document.activeElement.tagName)) { e.preventDefault(); $('#q').focus(); } });

// ---------- exports ----------
function download(name, blob) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); }
function withCaption(p, y) {                 // the caption as plain lines under the figure; returns the height used
  const o = { size: 14, family: SERIF, fill: INK }, max = W - 60, words = captionText().split(/\s+/);
  let line = '', k = 0; const lines = [];
  for (const w of words) { if (line && p.width(line + ' ' + w, o) > max) { lines.push(line); line = w; } else line = line ? line + ' ' + w : w; }
  if (line) lines.push(line);
  if (y !== null) for (const l of lines) p.text(l, 46, y + 18 + 19 * k++, o);
  return lines.length * 19 + 28;
}
const fileName = () => 'chart-of-nuclides' + (S.pin >= 0 ? '-' + E.plain(S.pin) : '');
$('#b-svg').onclick = () => {
  const hover = S.hover; S.hover = -1;
  const capH = withCaption(svgPen(1, 1), null), p = svgPen(W, H + capH);
  draw(p, { export: true }); withCaption(p, H);
  S.hover = hover;
  download(fileName() + '.svg', new Blob([p.done()], { type: 'image/svg+xml' }));
};
$('#b-png').onclick = () => {
  const hover = S.hover, k = 3; S.hover = -1;
  const c = document.createElement('canvas'), cx = c.getContext('2d'), keep = dpr;
  const capH = withCaption(canvasPen(cx), null);
  c.width = W * k; c.height = (H + capH) * k; cx.scale(k, k); cx.fillStyle = '#fff'; cx.fillRect(0, 0, W, H + capH);
  dpr = k; const p = canvasPen(cx); draw(p, { export: true }); withCaption(p, H); dpr = keep; S.hover = hover;
  c.toBlob((b) => download(fileName() + '.png', b), 'image/png');
};
$('#b-csv').onclick = () => {
  const q = (s) => (/[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s);
  const unit = { energy: ' [keV]', time: ' [s]', barn: ' [b]', pct: ' [%]' }[lens.kind] || '';
  const rows = [['nuclide', 'Z', 'N', 'A', lens.mode ? 'decay mode' : S.colour + unit, 'half-life', 'half-life [s]', 'decay modes'].map(q).join(',')];
  for (let i = 0; i < E.count; i++) {
    if (!lens.pass[i]) continue;
    const r = E.row(i), v = lens.val[i];
    rows.push([E.plain(i), E.Z[i], E.N[i], E.Z[i] + E.N[i], lens.mode ? E.CLASS_NAME[E.cls(i)] : isNaN(v) ? '' : lens.bool ? (v ? 'true' : 'false') : String(v), r.hl || '', isNaN(E.T[i]) ? '' : E.T[i] === Infinity ? 'stable' : E.T[i].toPrecision(7), r.md.map((m) => E.modeText(m)).join('; ')].map((s) => q(String(s))).join(','));
  }
  download('nuclides.csv', new Blob(['# ' + captionText().replace(/\n/g, ' ') + '\n' + rows.join('\n') + '\n'], { type: 'text/csv' }));
};
let tipTimer = 0;
$('#b-link').onclick = async () => {
  saveHash(true);
  const tip = $('#link-tip'); let ok = true;
  try { await navigator.clipboard.writeText(location.href); } catch (e) { ok = false; }
  clearTimeout(tipTimer); tip.textContent = '';
  requestAnimationFrame(() => (tip.textContent = ok ? 'Link copied' : 'Copy failed: the link is in the address bar'));
  tipTimer = setTimeout(() => (tip.textContent = ''), 2400);
};

// ---------- the address remembers the figure ----------
let hashTimer = 0;
function saveHash(now) {
  clearTimeout(hashTimer);
  const write = () => {
    const q = new URLSearchParams();
    if (S.colour !== 'mode') q.set('c', S.colour);
    if (S.where) q.set('w', S.where);
    if (S.scale !== 'auto') q.set('s', S.scale);
    if (S.range === 'view') q.set('r', 'view');
    if (S.pin >= 0) q.set('p', E.plain(S.pin));
    if (home && Math.abs(V.s - home.s) > 1e-6) q.set('v', [(V.n0 + L.a.w / V.s / 2).toFixed(2), (V.z0 + L.a.h / V.s / 2).toFixed(2), V.s.toFixed(2)].join(','));
    history.replaceState(null, '', location.pathname + location.search + (q.toString() ? '#' + q.toString() : ''));
  };
  if (now) write(); else hashTimer = setTimeout(write, 300);
}
function loadHash() {
  const q = new URLSearchParams(location.hash.slice(1));
  const c = q.get('c') && E.compile(q.get('c')); if (c && c.ok) { S.colour = c.src; good.colour = c; }
  const w = q.get('w') && E.compile(q.get('w')); if (w && w.ok && !w.mode) { S.where = w.src; good.where = w; }
  if (['lin', 'log'].includes(q.get('s'))) S.scale = q.get('s');
  if (q.get('r') === 'view') S.range = 'view';
  const p = q.has('p') ? E.find(q.get('p')) : E.find('40Ar'); S.pin = p ? p.i : -1;
  const v = (q.get('v') || '').split(',').map(Number);
  if (v.length === 3 && v.every(isFinite) && v[2] > 0) { V.s = v[2]; V.n0 = v[0] - L.a.w / v[2] / 2; V.z0 = v[1] - L.a.h / v[2] / 2; clampView(); }
}

// ---------- start ----------
try { const t = localStorage.getItem(KEY); if (t) { mineT.value = t; E.setUser(t); } } catch (e) { /* no storage */ }
resize(); loadHash(); relens(); caption(); side();
new ResizeObserver(() => { resize(); }).observe(fig);
if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { dirty = true; });
requestAnimationFrame(frame);
window.CHART_APP = { S, V, lens, fly, setPin, get home() { return home; }, get L() { return L; }, apply, captionText };
})();
