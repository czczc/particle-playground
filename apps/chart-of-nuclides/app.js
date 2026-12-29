// Chart of Nuclides: the wall chart. The chart is drawn through a "pen" with two forms, one for the canvas and one that
// writes SVG, so the exported vector file is the same drawing as the screen. The numbers and formulas are in core.js.
(function () {
'use strict';
const E = window.CN, C = E.col, $ = (s) => document.querySelector(s);
const NARROW = '"Archivo Narrow", "Arial Narrow", Arial, sans-serif';
const INK = '#14242e', SOFT = '#4b5c67', HOT = '#b3122b', MINE = '#6a1fa8', LINE = '#c9d4da', WHITE = '#ffffff';
// the printed charts' colours, light enough to print on
const MODE = { stable: '#c3cbd1', bm: '#a5d4f5', ec: '#f8b1a4', a: '#ffe474', sf: '#a9dca0', p: '#fcc98a', n: '#aee3dc', cl: '#dcbdea', it: WHITE, none: '#eef0f0' };
const KEY = ['stable', 'bm', 'ec', 'a', 'sf', 'p', 'n', 'cl', 'none'];
const HIDDEN = '#f4f6f7', YES = '#68b2d6', NO = '#eef0f0';
const LEFT = 92, FOOT = 28;                                   // the element column and the row of neutron numbers
const SMALL = 9, LARGE = 230;                                 // a square's side, px
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

const S = { lens: 'decay', colour: 'Eth(nu,e-)', where: '', fam: 'neutrino', pin: -1, over: -1 };
const V = { s: 118, n0: 0, z0: 0 };                           // the view: the side of a square, and N and Z at the lower left corner
let W = 0, H = 0, start = 118, own = E.compile(S.colour), where = null;

const A = (i) => E.Z[i] + E.N[i];
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const nameHTML = (i) => `<sup>${A(i)}</sup>${E.sym(E.Z[i])}`;
const minus = (s) => String(s).replace('-', '−');
const mev = (kev, digits) => (isNaN(kev) ? '' : minus((kev / 1000).toFixed(digits)));
const kev = (v, digits = 1) => minus(+v.toFixed(digits));

// ---------- what the squares say ----------
// Each: its name; what its colour measures, a formula, or none for the decay modes; the lines of a square under the
// half-life, most important first. As many are written as fit, and what is false or empty is left out.
const share = (g) => (g[2] === 2 ? '' : `  ${E.sig(g[1], 3)}%${g[2] === 1 ? ' via m' : ''}`);
const isomers = (r) => r.iso.slice(0, 2).map((m) => `m ${kev(m[0], 0)}  ${m[5] || ''}`);
const LENS = {
  decay: ['Decay', null, (i, r) => [C.ab[i] > 0 && `in nature ${E.sig(C.ab[i], 6)}%`,
    ...r.md.slice(0, 3).map((m) => { const q = C[E.MODE_Q[m[0]]]?.[i]; return E.modeText(m) + (q > 0 ? `  Q ${kev(q / 1000, 2)}` : ''); }),
    ...r.g.slice(0, 3).map((g) => `γ ${kev(g[0])}${share(g)}`), ...isomers(r)]],
  gamma: ['γ lines', null, (i, r) => r.g.map((g) => kev(g[0], 2) + (g[2] === 2 ? '  relative' : share(g)))],
  neutron: ['Neutrons', 'sng', (i) => [C.sng[i] >= 0 && `σγ ${E.fmt(C.sng[i], 'barn')}`, C.snf[i] > 0 && `σf ${E.fmt(C.snf[i], 'barn')}`, isFinite(C.sn[i]) && `Sn ${mev(C.sn[i], 3)}`,
    C.cfy235[i] >= 1e-4 && `²³⁵U yield ${E.sig(C.cfy235[i] * 100, 3)}%`, C.cfy239[i] >= 1e-4 && `²³⁹Pu yield ${E.sig(C.cfy239[i] * 100, 3)}%`, E.branch(i, ['B-n']) > 0 && `β−n ${E.sig(E.branch(i, ['B-n']), 3)}%`]],
  mass: ['Masses', 'sn', (i, r) => [['Δ', 'me'], ['Sn', 'sn'], ['Sp', 'sp'], ['S2n', 's2n'], ['S2p', 's2p'], ['Qβ−', 'qb'], ['Qε', 'qec'], ['Qα', 'qa']]
    .map(([t, k]) => isFinite(C[k][i]) && `${t} ${mev(C[k][i], 3)}${k === 'me' && r.sys ? ' #' : ''}`)],
  level: ['Levels', 'ex1', (i, r) => [C.ex1[i] > 0 && `first ${kev(C.ex1[i])}`, C.e2[i] > 0 && `2⁺ ${kev(C.e2[i])}`, C.r42[i] > 0 && `4⁺/2⁺ ${C.r42[i].toFixed(2)}`, C.e3[i] > 0 && `3⁻ ${kev(C.e3[i])}`,
    isFinite(C.beta2[i]) && `β₂ ${kev(C.beta2[i], 3)}`, ...isomers(r)]],
  own: ['Your formula', '', (i) => [!own.mode && !['t', 'my'].includes(own.src.toLowerCase()) && E.fmt(+own.f(i), own.kind)]],
};
const LOG = ['time', 'barn', 'yield'];                        // kinds of number that go on a logarithmic scale; so do the first levels

const label = (c) => E.presetLabel(c.src) || c.src;

// the colours, by nuclide, and the key under the small chart
const fill = new Array(E.count), pass = new Uint8Array(E.count);
let by = null, npass = 0;                                     // what the colours measure, a compiled formula (its `mode` is true for the decay modes), and how many nuclides are shown
let key = [];                                                 // [colour, words], or [[low, middle, high], low's words, high's words]
function ramp(t) {                                            // pale straw to blue
  const stops = [[250, 247, 226], [186, 222, 214], [104, 178, 214]], k = t < 0.5 ? 0 : 1, u = t * 2 - k;
  return '#' + stops[k].map((v, j) => Math.round(v + (stops[k + 1][j] - v) * u).toString(16).padStart(2, '0')).join('');
}
function recolour() {
  const c = by = S.lens === 'own' ? own : E.compile(LENS[S.lens][1] || 'mode'), log = LOG.includes(c.kind) || S.lens === 'level', values = [];
  npass = 0;
  for (let i = 0; i < E.count; i++) { pass[i] = !where || where.f(i) ? 1 : 0; npass += pass[i]; }
  if (c.mode) {
    for (let i = 0; i < E.count; i++) fill[i] = MODE[E.cls(i)];
    key = KEY.map((k) => [MODE[k], E.CLASS_NAME[k]]);
  } else if (c.bool) {
    for (let i = 0; i < E.count; i++) fill[i] = c.f(i) ? YES : NO;
    key = [['', label(c)], [YES, 'yes'], [NO, 'no']];
  } else {
    // the 3rd to the 97th percentile of the nuclides shown, so that one wild value does not flatten the rest
    const at = (i) => (log ? Math.log10(c.f(i)) : +c.f(i));
    for (let i = 0; i < E.count; i++) if (pass[i] && isFinite(at(i))) values.push(at(i));
    values.sort((a, b) => a - b);
    const trim = values.length >= 60 ? 0.03 : 0, lo = values[Math.floor(values.length * trim)] ?? 0, hi = values[Math.ceil(values.length * (1 - trim)) - 1] ?? 1;
    for (let i = 0; i < E.count; i++) {
      const v = at(i);
      fill[i] = v === Infinity && c.kind === 'time' ? MODE.stable : isFinite(v) ? ramp(Math.max(0, Math.min(1, (v - lo) / (hi - lo || 1)))) : WHITE;
    }
    const words = (v) => E.fmt(log ? 10 ** v : v, c.kind);
    key = [['', label(c)], ...(values.length ? [[[ramp(0), ramp(0.5), ramp(1)], words(lo), words(hi)]] : []), ...(c.kind === 'time' ? [[MODE.stable, 'stable']] : []), [WHITE, 'no value']];
  }
  if (where) { key.push([HIDDEN, 'not shown']); for (let i = 0; i < E.count; i++) if (!pass[i]) fill[i] = HIDDEN; }
  $('#key').innerHTML = key.map(([colour, words, high]) => (!colour ? `<li><b>${esc(words)}</b></li>`
    : high !== undefined ? `<li>${esc(words)}<i class="ramp" style="background: linear-gradient(90deg, ${colour})"></i>${esc(high)}</li>` : `<li><i style="background: ${colour}"></i>${esc(words)}</li>`)).join('');
  $('#csv-what').textContent = `${where ? `the ${npass.toLocaleString('en-US')} shown` : `all ${npass.toLocaleString('en-US')} nuclides`}, with ${c.mode ? 'their decay modes' : label(c)}`;
  small = null; paint();
}

// ---------- where a nuclide goes ----------
const FAMILY = {
  neutrino: ['Neutrino', [['nu', 'e-', '(νₑ,e⁻)'], ['nu', 'e-n', '(νₑ,e⁻n)'], ['nu', 'e-p', '(νₑ,e⁻p)'], ['nubar', 'e+', '(ν̄ₑ,e⁺)'], ['nubar', 'e+n', '(ν̄ₑ,e⁺n)']]],
  neutron: ['Neutron', [['n', 'g', '(n,γ)'], ['n', '2n', '(n,2n)'], ['n', 'p', '(n,p)'], ['n', 'a', '(n,α)'], ['n', 'np', '(n,np)']]],
  proton: ['Proton', [['p', 'g', '(p,γ)'], ['p', 'n', '(p,n)'], ['p', '2n', '(p,2n)'], ['p', 'a', '(p,α)']]],
  alpha: ['α', [['a', 'n', '(α,n)'], ['a', 'p', '(α,p)'], ['a', 'g', '(α,γ)']]],
  photon: ['Photon', [['g', 'n', '(γ,n)'], ['g', 'p', '(γ,p)'], ['g', '2n', '(γ,2n)'], ['g', 'a', '(γ,α)']]],
  decay: ['Its decays'],
};
// what a decay adds to Z and N
const STEP = { 'B-': [1, -1], 'B-n': [1, -2], 'B-2n': [1, -3], 'B-3n': [1, -4], 'B-4n': [1, -5], '2B-': [2, -2], 'B-p': [0, -1], 'B-a': [-1, -3], 'EC+B+': [-1, 1], EC: [-1, 1], ECp: [-2, 1], EC2p: [-3, 1], EC3p: [-4, 1], ECa: [-3, -1],
  a: [-2, -2], p: [-1, 0], '2p': [-2, 0], '3p': [-3, 0], n: [0, -1], '2n': [0, -2], '3n': [0, -3] };
/** [{t: how it is written, to: the nuclide it leaves or -1, q: Q in keV, eth: threshold or share: of the decays, sys: a mass is from systematics}] */
function ways(i) {
  const guessed = (to) => E.row(i).sys || (to >= 0 && E.row(to).sys);
  if (S.fam === 'decay') {
    return E.row(i).md.map((m) => {
      const step = STEP[m[0]], to = step ? E.index(E.Z[i] + step[0], E.N[i] + step[1]) : -1, q = C[E.MODE_Q[m[0]]]?.[i] ?? NaN;
      return { t: E.modeName(m[0]), to, q, sys: isFinite(q) && guessed(to), share: m[1] === null ? 'seen' : E.modeText(m).slice(E.modeName(m[0]).length).trim() };
    });
  }
  return FAMILY[S.fam][1].map(([a, b, t]) => {
    const r = E.reaction(a, b), to = E.index(E.Z[i] + r.dz, E.N[i] + r.dn);
    return { t, to, q: r.q(i), eth: r.eth(i), sys: guessed(to) };
  }).filter((w) => w.to >= 0);
}
let now = [];                                                 // those of the chosen nuclide

// ---------- pens ----------
const fontOf = (o) => `${o.weight || 400} ${o.size}px ${NARROW}`;
const ruler = document.createElement('canvas').getContext('2d');
const width = (s, o) => { ruler.font = fontOf(o); return ruler.measureText(s).width; };
/** on a canvas; `d` is its pixels per CSS pixel, to which `snap` rounds, so that squares are even and sharp */
function canvasPen(g, d) {
  const trace = (pts) => { g.beginPath(); pts.forEach(([x, y], k) => (k ? g.lineTo(x, y) : g.moveTo(x, y))); };
  return {
    snap: (v) => Math.round(v * d) / d,
    rect(x, y, w, h, colour) { g.fillStyle = colour; g.fillRect(x, y, w, h); },
    frame(x, y, w, h, colour, lw = 1) { g.strokeStyle = colour; g.lineWidth = lw; g.strokeRect(x, y, w, h); },
    poly(pts, colour) { trace(pts); g.closePath(); g.fillStyle = colour; g.fill(); },
    line(pts, colour, lw = 1, dash = []) { trace(pts); g.strokeStyle = colour; g.lineWidth = lw; g.setLineDash(dash); g.stroke(); g.setLineDash([]); },
    dot(x, y, r, colour) { g.beginPath(); g.arc(x, y, r, 0, 7); g.fillStyle = colour; g.fill(); },
    text(s, x, y, o) { g.font = fontOf(o); g.fillStyle = o.fill || INK; g.textAlign = o.align || 'left'; g.fillText(s, x, y); },
    clip(x, y, w, h) { g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); },
    unclip() { g.restore(); },
  };
}
function svgPen() {
  const out = [], defs = [], r = (v) => +v.toFixed(2), points = (pts) => pts.map(([x, y]) => `${r(x)},${r(y)}`).join(' ');
  return {
    snap: r,
    rect(x, y, w, h, colour) { out.push(`<rect x="${r(x)}" y="${r(y)}" width="${r(w)}" height="${r(h)}" fill="${colour}"/>`); },
    frame(x, y, w, h, colour, lw = 1) { out.push(`<rect x="${r(x)}" y="${r(y)}" width="${r(w)}" height="${r(h)}" fill="none" stroke="${colour}" stroke-width="${r(lw)}"/>`); },
    poly(pts, colour) { out.push(`<polygon points="${points(pts)}" fill="${colour}"/>`); },
    line(pts, colour, lw = 1, dash = []) { out.push(`<polyline points="${points(pts)}" fill="none" stroke="${colour}" stroke-width="${r(lw)}"${dash.length ? ` stroke-dasharray="${dash.join(' ')}"` : ''}/>`); },
    dot(x, y, rad, colour) { out.push(`<circle cx="${r(x)}" cy="${r(y)}" r="${r(rad)}" fill="${colour}"/>`); },
    text(s, x, y, o) { out.push(`<text x="${r(x)}" y="${r(y)}" font-size="${r(o.size)}" font-weight="${o.weight || 400}" fill="${o.fill || INK}" text-anchor="${{ left: 'start', center: 'middle', right: 'end' }[o.align || 'left']}" xml:space="preserve">${esc(s)}</text>`); },
    clip(x, y, w, h) { defs.push(`<clipPath id="k${defs.length}"><rect x="${r(x)}" y="${r(y)}" width="${r(w)}" height="${r(h)}"/></clipPath>`); out.push(`<g clip-path="url(#k${defs.length - 1})">`); },
    unclip() { out.push('</g>'); },
    done: (w, h) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" font-family='${NARROW.replace(/"/g, '')}'><defs>${defs.join('')}</defs><rect width="${w}" height="${h}" fill="${WHITE}"/>\n${out.join('\n')}\n</svg>`,
  };
}

// ---------- drawing ----------
const X = (n) => LEFT + (n - V.n0) * V.s, Y = (z) => H - FOOT - (z - V.z0 + 1) * V.s;
const gap = () => (V.s > 40 ? 3 : 1);
function short(s, o, room) {
  if (width(s, o) <= room) return s;
  while (s.length > 1 && width(s + '…', o) > room) s = s.slice(0, -1);
  return s + '…';
}
/** a nuclide's name with the mass number raised; `x` is its left edge, or its middle */
function name(p, i, x, y, size, colour, middle) {
  const a = { size: size * 0.6, weight: 700, fill: colour }, b = { size, weight: 700, fill: colour }, wa = width(String(A(i)), a) + 1, w = wa + width(E.sym(E.Z[i]), b);
  if (middle) x -= w / 2;
  p.text(String(A(i)), x, y - size * 0.36, a); p.text(E.sym(E.Z[i]), x + wa, y, b);
  return w;
}
function square(p, i) {
  const s = V.s, x = p.snap(X(E.N[i])), y = p.snap(Y(E.Z[i])), b = p.snap(X(E.N[i] + 1)) - x - gap(), r = E.row(i), ink = pass[i] ? INK : '#a3adb4';
  p.rect(x, y, b, b, fill[i]);
  if (fill[i] === WHITE || !pass[i]) p.frame(x + 0.5, y + 0.5, b - 1, b - 1, LINE);
  if (pass[i] && by.mode && C.lt[i] !== 99) {           // a second mode in the corner, small under 5%
    const second = E.parts(i)[1];
    if (second) { const k = b * (second.share >= 5 ? 0.5 : 0.24); p.poly([[x + b, y + b - k], [x + b, y + b], [x + b - k, y + b]], MODE[second.c]); }
  }
  if (C.ab[i] > 0) p.rect(x, y, b, Math.max(2, s * 0.035), ink);
  if (E.user.has(i)) p.frame(x + 1.5, y + 1.5, b - 3, b - 3, MINE, Math.max(2, Math.min(4, s * 0.035)));
  if (s < 34) return;
  if (s < 76) { name(p, i, x + b / 2, y + b * 0.62, s * 0.32, ink, true); return; }

  const pad = 6, big = Math.min(27, s * 0.2), used = name(p, i, x + pad, y + pad + big, big, ink), room = b - pad * 2;
  if (r.jp && s > 96) { const o = { size: 13, fill: ink, align: 'right' }; p.text(short(r.jp, o, b - used - 16), x + b - pad, y + pad + big * 0.8, o); }
  const size = s < 100 ? 12.5 : Math.min(16, 13 + (s - 100) / 60), high = size * 1.2, bold = { size, weight: 700, fill: ink }, plain = { size, fill: ink };
  const here = now.filter((w) => w.to === i), tag = 19, floor = y + b - 4 - here.length * tag;
  let ty = y + pad + big + high * 1.05;
  p.text(short(r.hs || (r.md.length ? 'half-life not given' : 'no decay data'), bold, room), x + pad, ty, bold);
  const mine = E.user.has(i) && !isNaN(E.user.get(i)) && `yours ${E.sig(E.user.get(i), 6)}`;
  for (const t of [mine, ...LENS[S.lens][2](i, r)]) {
    if (!t) continue;
    if ((ty += high) > floor) break;
    const q = t.indexOf('  Q ');                              // a decay's Q value goes first where there is no room for both
    p.text(short(q > 0 && width(t, plain) > room ? t.slice(0, q) : t, plain, room), x + pad, ty, plain);
  }
  here.forEach((w, k) => {
    const o = { size: 14, weight: 700, fill: WHITE }, top = y + b - (here.length - k) * tag;
    p.rect(x, top, b, tag, HOT);
    p.text(short(`${w.t} ${isNaN(w.q) ? w.share || '' : (w.q > 0 ? '+' : '') + mev(w.q, 2) + (w.sys ? ' #' : '')}`, o, room), x + pad, top + 14.5, o);
  });
}
/** a short arrow over the edge between the chosen square and a neighbour */
function arrow(p, x, y, b, dx, dy) {
  const far = Math.hypot(dx, dy), ux = dx / far, uy = dy / far, edge = V.s / 2 / Math.max(Math.abs(ux), Math.abs(uy)), cx = x + b / 2, cy = y + b * (dy ? 0.5 : 0.83);
  const at = (along, aside) => [cx + ux * (edge + along) - uy * aside, cy + uy * (edge + along) + ux * aside];
  for (const [colour, m] of [[WHITE, 3], [HOT, 0]]) p.poly([at(-17 - m, 3 + m), at(-6 - m, 3 + m), at(-6 - m, 9 + m), at(6 + m * 1.4, 0), at(-6 - m, -9 - m), at(-6 - m, -3 - m), at(-17 - m, -3 - m)], colour);
}
function draw(p) {
  const s = V.s, n1 = Math.min(E.NMAX, Math.ceil(V.n0 + (W - LEFT) / s)), z1 = Math.min(E.ZMAX, Math.ceil(V.z0 + (H - FOOT) / s)), n0 = Math.max(0, Math.floor(V.n0)), z0 = Math.max(0, Math.floor(V.z0));
  p.clip(LEFT, 0, W - LEFT, H - FOOT);
  for (let z = z0; z <= z1; z++) for (let n = n0; n <= n1; n++) {
    const i = E.index(z, n);
    if (i >= 0) square(p, i); else if (s > 40) p.dot(X(n) + s / 2, Y(z) + s / 2, 1.6, '#d8dfe3');
  }
  if (s > 12) for (const m of E.MAGIC) for (const k of [0, 1]) {
    const x = X(m + k) - gap() / 2, y = Y(m + k - 1) - gap() / 2;
    p.line([[x, 0], [x, H - FOOT]], SOFT, 1.5, [2, 5]); p.line([[LEFT, y], [W, y]], SOFT, 1.5, [2, 5]);
  }
  const x = X(E.N[S.pin]), y = Y(E.Z[S.pin]), b = s - gap();
  p.frame(x - 1, y - 1, b + 2, b + 2, HOT, Math.max(2, Math.min(5, s * 0.04)));
  if (s > 50) for (const to of new Set(now.map((w) => w.to))) {
    const dx = E.N[to] - E.N[S.pin], dy = E.Z[S.pin] - E.Z[to];
    if (to >= 0 && Math.max(Math.abs(dx), Math.abs(dy)) === 1) arrow(p, x, y, b, dx, dy);
  }
  if (S.over >= 0 && S.over !== S.pin) p.frame(X(E.N[S.over]), Y(E.Z[S.over]), b, b, INK, 2);
  p.unclip();

  // the elements down the side, the neutron numbers along the foot
  const each = s < 16 ? 10 : s < 34 ? 2 : 1;
  p.line([[LEFT - 3.5, 0], [LEFT - 3.5, H - FOOT + 0.5], [W, H - FOOT + 0.5]], INK);
  p.clip(0, 0, LEFT - 4, H - FOOT);
  for (let z = z0; z <= z1; z++) {
    const mid = Y(z) + s / 2;
    if (z % each) continue;
    if (s < 60) { p.text(E.sym(z), 12, mid + 5, { size: 14, weight: 700 }); p.text(String(z), 46, mid + 5, { size: 13 }); continue; }
    const at = Math.max(44, Math.min(H - FOOT - 28, mid)), o = { size: 14 };          // a row that is cut off keeps its name in sight, while it fits
    if (Math.abs(at - mid) > s / 2 - 28) continue;
    p.text(`Z ${z}`, 12, at - 27, { size: 14, weight: 600 }); p.text(E.sym(z), 12, at + 4, { size: 34, weight: 700 }); p.text(short(E.DATA.names[z], o, LEFT - 18), 12, at + 22, o);
  }
  p.unclip();
  for (let n = n0; n <= n1; n++) {
    const mid = X(n) + s / 2;
    if (n % each === 0 && mid > LEFT + 8 && mid < W - 14) p.text(s > 60 ? `N ${n}${s > 100 && E.MAGIC.includes(n) ? ', magic' : ''}` : String(n), mid, H - 9, { size: 14, weight: 600, align: 'center' });
  }
}

// ---------- the canvases ----------
/** a canvas's pen, with its bitmap as sharp as the screen, or null while it has no size */
function ready(canvas) {
  const box = canvas.getBoundingClientRect(), d = Math.min(3, devicePixelRatio || 1), w = Math.round(box.width * d), h = Math.round(box.height * d), g = canvas.getContext('2d');
  if (!w || !h) return null;
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, box.width, box.height);
  return { g, d, w: box.width, h: box.height, pen: canvasPen(g, d) };
}
const chart = $('#c'), locator = $('#m');
let due = 0, small = null;                                    // the whole chart, drawn once for each colouring
function paint() { due ||= requestAnimationFrame(() => { due = 0; const r = ready(chart); if (!r) return; limit(); draw(r.pen); locate(); }); }
function limit() {
  V.s = Math.max(SMALL, Math.min(LARGE, V.s));
  V.n0 = Math.max(-1, Math.min(E.NMAX + 2 - (W - LEFT) / V.s, V.n0)); V.z0 = Math.max(-1, Math.min(E.ZMAX + 2 - (H - FOOT) / V.s, V.z0));
}
const scale = (w, h) => { const k = Math.min(w / (E.NMAX + 3), h / (E.ZMAX + 3)); return { k, x: (w - k * (E.NMAX + 1)) / 2, y: h - 2 }; };
function locate() {
  const r = ready(locator); if (!r) return;
  const { k, x, y } = scale(r.w, r.h);
  if (!small || small.width !== locator.width || small.height !== locator.height) {
    small = document.createElement('canvas'); small.width = locator.width; small.height = locator.height;
    const g = small.getContext('2d'); g.scale(r.d, r.d);
    for (let i = 0; i < E.count; i++) { g.fillStyle = !pass[i] ? '#e9edef' : C.lt[i] === 99 ? '#5b6a74' : fill[i] === WHITE ? '#dfe5e8' : fill[i]; g.fillRect(x + E.N[i] * k, y - (E.Z[i] + 1) * k, k + 0.3, k + 0.3); }
    g.fillStyle = MINE; for (const i of E.user.keys()) g.fillRect(x + (E.N[i] + 0.5) * k - 2, y - (E.Z[i] + 0.5) * k - 2, 4, 4);
  }
  r.g.drawImage(small, 0, 0, r.w, r.h);
  const w = (W - LEFT) / V.s * k, h = (H - FOOT) / V.s * k;
  r.pen.frame(x + V.n0 * k, y - V.z0 * k - h, w, h, HOT, 2.5);
}

// ---------- moving and choosing ----------
const middle = (i) => ({ n0: E.N[i] + 0.5 - (W - LEFT) / V.s / 2, z0: E.Z[i] + 0.5 - (H - FOOT) / V.s / 2 });
let flight = 0;
function centre(i, at_once) {
  cancelAnimationFrame(flight);
  const from = { ...V }, to = middle(i), t0 = performance.now();
  if (at_once || reduced || Math.hypot(to.n0 - from.n0, to.z0 - from.z0) > 30) { Object.assign(V, to); paint(); saveHash(); return; }
  const step = (t) => {
    const u = Math.max(0, Math.min(1, (t - t0) / 320)), e = 1 - (1 - u) ** 3;
    V.n0 = from.n0 + (to.n0 - from.n0) * e; V.z0 = from.z0 + (to.z0 - from.z0) * e; paint();
    if (u < 1) flight = requestAnimationFrame(step); else saveHash();
  };
  flight = requestAnimationFrame(step);
}
function resize(k, x = (W + LEFT) / 2, y = (H - FOOT) / 2) {  // what is under x, y stays there
  cancelAnimationFrame(flight);
  const n = V.n0 + (x - LEFT) / V.s, z = V.z0 + (H - FOOT - y) / V.s;
  V.s = Math.max(SMALL, Math.min(LARGE, V.s * k)); V.n0 = n - (x - LEFT) / V.s; V.z0 = z - (H - FOOT - y) / V.s;
  paint(); saveHash();
}
function choose(i, move) {
  S.pin = i;
  const r = E.row(i), z = E.Z[i];
  $('#who').style.setProperty('--tint', MODE[E.cls(i)]);
  $('#who').innerHTML = `<h2>${nameHTML(i)}</h2><p><b>${esc(r.hl || (r.md.length ? 'Half-life not given' : 'No decay data'))}</b>${C.ab[i] > 0 ? `, ${E.sig(C.ab[i], 6)}% of natural ${E.DATA.names[z]}` : ''}</p>
    <p>${r.jp ? `<i>J</i><sup>π</sup> ${esc(r.jp)}. ` : ''}${z ? `<a href="../nuclide/${E.sym(z)}-${A(i)}">Everything about it</a>` : ''}</p>`;
  lead();
  if (move) centre(i); else paint();
  saveHash();
}
function lead() {
  now = ways(S.pin);
  const decays = S.fam === 'decay';
  $('#tab').innerHTML = !now.length ? `<p>${!decays ? 'None leads to a nuclide on the chart.' : E.T[S.pin] === Infinity ? 'Stable: it stays where it is.' : 'NuDat lists none.'}</p>`
    : `<table><thead><tr><th scope="col">${decays ? 'Decay' : 'Reaction'}</th><th scope="col">Leaves</th><th scope="col">Q, MeV</th><th scope="col">${decays ? 'Share' : 'Threshold'}</th></tr></thead><tbody>${now.map((w) => `<tr><td>${w.t}</td>
      <td>${w.to >= 0 ? `<button type="button" data-i="${w.to}">${nameHTML(w.to)}</button>` : ''}</td><td>${isNaN(w.q) ? decays ? '' : 'no mass' : mev(w.q, 3) + (w.sys ? ' #' : '')}</td><td>${decays ? w.share : w.eth === 0 ? 'none' : mev(w.eth, 3)}</td></tr>`).join('')}</tbody></table>
      ${decays ? '' : '<p>From atomic masses, ground state to ground state, target at rest. No Coulomb barrier.</p>'}`;
}
$('#tab').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) choose(+b.dataset.i, true); });

/** a row of buttons of which one is pressed */
function pick(at, items, field, then) {
  const el = $(at);
  el.innerHTML = Object.entries(items).map(([k, v]) => `<button type="button" data-k="${k}">${v[0]}</button>`).join('');
  const mark = () => { for (const b of el.children) b.setAttribute('aria-pressed', b.dataset.k === S[field]); };
  el.addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; S[field] = b.dataset.k; mark(); then(); saveHash(); });
  return mark;
}
const markLens = pick('#lens', LENS, 'lens', () => { showOwn(); recolour(); });
const markFamily = pick('#fam', FAMILY, 'fam', () => { lead(); paint(); });

// ---------- a formula of one's own, and which nuclides are shown ----------
const message = $('#m-own');
function showOwn() { $('#own').hidden = S.lens !== 'own' && !S.where; }
function say(words, bad) { message.textContent = words; message.classList.toggle('bad', !!bad); }
function told() {
  if (own.mode) return say(where ? `${npass.toLocaleString('en-US')} nuclides shown.` : '');
  let n = 0; for (let i = 0; i < E.count; i++) n += pass[i] && (own.bool ? !!own.f(i) : !isNaN(own.f(i))) ? 1 : 0;
  say(`${where ? `${npass.toLocaleString('en-US')} nuclides shown, ` : ''}${n.toLocaleString('en-US')} ${own.bool ? 'where it is true' : 'with a value'}.`);
}
function read(input, take) {
  const text = input.value.trim(), c = text ? E.compile(text) : null, wrong = c && !c.ok ? c.err : c?.mode && input.id === 'i-where' ? 'a condition is needed here, such as br(a) > 50' : !c && input.id === 'i-colour' ? 'type a formula, or pick one from the list' : '';
  input.toggleAttribute('aria-invalid', false);
  if (wrong) { input.setAttribute('aria-invalid', 'true'); say(wrong[0].toUpperCase() + wrong.slice(1) + '.', true); return; }
  take(c, text); recolour(); told(); saveHash();
}
$('#i-colour').addEventListener('input', (e) => read(e.target, (c, text) => { own = c; S.colour = text; S.lens = 'own'; markLens(); }));
$('#i-where').addEventListener('input', (e) => read(e.target, (c, text) => { where = c; S.where = text; }));
$('#l-colour').innerHTML = E.PRESETS.map((x) => `<option value="${esc(x.f)}">${esc(x.label)}</option>`).join('');
$('#l-where').innerHTML = E.WHERE_EXAMPLES.map(([f, t]) => `<option value="${esc(f)}">${esc(t)}</option>`).join('');

// ---------- your own nuclides ----------
const STORE = 'chart-of-nuclides.mine', mineD = $('#mine-d'), mineT = $('#mine-t');
function useMine(colourToo) {
  const r = E.setUser(mineT.value);
  try { localStorage.setItem(STORE, mineT.value); } catch (e) { /* private mode: the list lasts until the page closes */ }
  $('#mine-m').textContent = r.bad.length ? `Not understood: ${r.bad.slice(0, 4).join('; ')}${r.bad.length > 4 ? ' …' : ''}` : '';
  $('#mine-m').classList.toggle('bad', r.bad.length > 0);
  if (colourToo && r.n) { S.lens = 'own'; S.colour = $('#i-colour').value = 'my'; own = E.compile('my'); markLens(); showOwn(); }
  recolour(); told(); mineButton(); saveHash();
  if (!r.bad.length) mineD.close();
}
function mineButton() { $('#b-mine').textContent = E.user.size ? `Your list (${E.user.size})` : 'Your list'; }
$('#b-mine').onclick = () => { $('#mine-m').textContent = ''; mineD.showModal(); };
$('#mine-ok').onclick = () => useMine(false); $('#mine-colour').onclick = () => useMine(true);
$('#mine-clear').onclick = () => { mineT.value = ''; useMine(false); };

// ---------- dialogs ----------
for (const d of document.querySelectorAll('dialog')) {
  d.querySelectorAll('[data-close]').forEach((b) => (b.onclick = () => d.close()));
  if (!('closedBy' in HTMLDialogElement.prototype)) {         // browsers without closedby: a click on the backdrop closes
    d.addEventListener('click', (e) => { if (e.target !== d) return; const r = d.getBoundingClientRect(); if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) d.close(); });
  }
}
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const longDate = (d) => { const [y, m, dd] = d.split('-').map(Number); return `${dd} ${MONTHS[m - 1]} ${y}`; };
const SOURCE = `Data: NuDat 3 (NNDC, Brookhaven), file of ${longDate(E.DATA.date)}; γ lines from ENSDF, ${longDate(E.DATA.ensdf)}.`;
function about() {
  const UNIT = { energy: ', keV', time: ', seconds', barn: ', barns', pct: ', %' };
  $('#about').innerHTML = `
  <p>The chart of nuclides at the size of the printed wall chart. Every number on it is from <a href="https://www.nndc.bnl.gov/nudat3/" target="_blank" rel="noopener">NuDat 3</a> of the National Nuclear Data Center at Brookhaven: the file NuDat’s own chart is drawn from, dated ${longDate(E.DATA.date)}, ${E.count.toLocaleString('en-US')} nuclides. The γ lines are from the ENSDF decay datasets (distribution of ${longDate(E.DATA.ensdf)}).</p>
  <h3>Reading the squares</h3>
  <p>Colours by decay mode follow the printed charts, with the stable nuclides grey. A corner in a second colour is a second decay mode, small when its share is under 5%. Inside a square, <code>m</code> is an isomer; a γ line marked <code>via m</code> is sent out by the product’s isomer. <code>Δ</code> is the mass excess, <code>σγ</code> and <code>σf</code> are thermal neutron capture and fission, a yield is the cumulative one from fission by thermal neutrons.</p>
  <h3>What is worked out here, not read from NuDat</h3>
  <ul>
    <li><b>Reactions.</b> <i>Q</i> is the mass excess of target and projectile minus that of the products, with NuDat’s atomic mass excesses, ground state to ground state. The threshold is the exact kinematic one in the laboratory for a target at rest. It knows nothing of the Coulomb barrier or of selection rules. Neutrino capture is to the ground state of the product, which is often not the state that is actually reached.</li>
    <li><b>Masses from systematics.</b> NuDat marks ${E.DATA.rows.filter((r) => r[4]).length.toLocaleString('en-US')} mass excesses as extrapolated. <code>#</code> marks them, and the reactions and decays that use one; a colour computed from one is not marked.</li>
    <li><b>γ lines per 100 decays</b> are ENSDF’s intensities scaled by NuDat’s share of the decay mode. Lines sent out by a shorter-lived isomer of the product (the 661.7 keV line of <sup>137</sup>Cs) are counted in, once per decay that feeds the isomer, and marked. Kept: the lines of at least 1 per 100 decays, or the three strongest.</li>
    <li><b>Colour scales</b> run from the 3rd to the 97th percentile of the nuclides shown, so that a few extreme values do not flatten the rest. Times, cross sections, fission yields and first excited states are on a logarithmic scale.</li>
  </ul>
  <h3>Writing a formula</h3>
  <p>Arithmetic, comparisons, <code>and</code>, <code>or</code>, <code>not</code>, and numbers with units (<code>3 d</code>, <code>1.5 MeV</code>, <code>10 My</code>, <code>5%</code>). Names are not case sensitive. Energies are in keV and times in seconds unless a unit is written.</p>
  <dl class="names">${Object.entries(E.VARS).map(([k, v]) => `<div><dt><code>${k}</code></dt><dd>${esc(v[2])}${UNIT[v[1]] || ''}</dd></div>`).join('')}</dl>
  <dl class="calls">
    <div><dt><code>mode</code></dt><dd>the decay modes, as colours (stands alone)</dd></div>
    <div><dt><code>br(x)</code></dt><dd>share of a mode in %: <code>b-</code>, <code>ec</code>, <code>a</code>, <code>sf</code>, <code>p</code>, <code>n</code>, <code>bn</code>, <code>b2n</code>, <code>ecp</code>, <code>2b</code></dd></div>
    <div><dt><code>Q(in,out)</code>, <code>Eth(in,out)</code></dt><dd>a reaction on each nuclide: <code>n p d t h a g</code> (h is <sup>3</sup>He), with a count in front (<code>2n</code>, <code>np</code>); and <code>(nu,e-)</code>, <code>(nubar,e+)</code>, <code>(e,nu)</code></dd></div>
    <div><dt><code>at(dz,dn,x)</code></dt><dd>x at the nuclide dz protons and dn neutrons away: <code>s2n - at(0,2,s2n)</code></dd></div>
    <div><dt><code>M(dz,dn)</code></dt><dd>the mass excess there; <code>m_n</code>, <code>m_h</code>, <code>m_e</code>, <code>u</code> are the neutron, <sup>1</sup>H, electron and atomic mass unit in keV</dd></div>
    <div><dt><code>gamma(E,dE)</code></dt><dd>true if a kept γ line lies within dE of E (keV)</dd></div>
    <div><dt><code>even(x) odd(x) magic(x) has(x)</code></dt><dd>tests; <code>has</code> is true where x has a value</dd></div>
    <div><dt><code>abs sqrt log10 ln exp min max round floor if(c,x,y)</code></dt><dd>the usual</dd></div>
  </dl>
  <h3>Keys</h3>
  <p>With the chart in focus: the arrow keys go from nuclide to nuclide, <code>+</code> and <code>−</code> change the size of the squares. <code>/</code> goes to Find.</p>`;
}
const openAbout = () => { about(); $('#about-d').showModal(); };
$('#b-about').onclick = openAbout; $('[data-open="about"]').onclick = openAbout;

// ---------- finding ----------
function found(i) { $('#q').value = E.plain(i); $('#find-msg').textContent = ''; choose(i, true); chart.focus({ preventScroll: true }); }
$('#find').addEventListener('submit', (e) => {
  e.preventDefault();
  const hit = E.find($('#q').value);
  if (hit) found(hit.i); else $('#find-msg').textContent = $('#q').value.trim() ? 'No nuclide by that name.' : '';
});
// As a name is typed the site suggests nuclides (../static/suggest.js): those on this chart, each with its half-life
// as the chart has it. Choosing one does what Find does.
$('#find').suggestions = (items) => items.map((x) => ({ x, hit: E.find(x.slug) })).filter((o) => o.hit)
  .map(({ x, hit }) => ({ label: x.label, note: E.row(hit.i).hs || '', pick: () => found(hit.i) }));
$('#q').addEventListener('input', () => { $('#find-msg').textContent = ''; });
addEventListener('keydown', (e) => { if (e.key === '/' && !/INPUT|TEXTAREA/.test(document.activeElement.tagName)) { e.preventDefault(); $('#q').focus(); } });

// ---------- exports ----------
function caption() {
  const c = by, of = S.lens === 'own' ? '' : ` In the squares: ${LENS[S.lens][0]}.`;
  return `Chart of nuclides around ${E.plain(S.pin).replace(/^\d+/, E.sup)}, coloured by ${c.mode ? 'decay mode' : label(c)}.${of}${where ? ` Shown: the ${npass.toLocaleString('en-US')} nuclides where ${S.where}.` : ''}`
    + ` In red: ${FAMILY[S.fam][1] ? 'reactions on it and their Q values' : 'its decays and their Q values'}, MeV. Dark bar: found in nature.${E.user.size ? ` Ringed: a list of ${E.user.size}.` : ''} γ lines and isomers (m) in keV. ${SOURCE}`;
}
/** the key and the caption under the picture; returns the height they take */
function foot(p, y) {
  const o = { size: 14 }, lines = [];
  let x = 12, row = y + 10;
  for (const [colour, words, high] of key) {
    const bold = { size: 14, weight: colour ? 400 : 700 }, long = width(words, bold) + (high === undefined ? (colour ? 33 : 14) : 110 + width(high, o));
    if (x > 12 && x + long > W) { x = 12; row += 21; }
    if (high !== undefined) {
      const at = x + width(words, o) + 6;
      p?.text(words, x, row + 12, o); for (let k = 0; k < 28; k++) p?.rect(at + k * 3, row, 3.4, 14, ramp(k / 27)); p?.text(high, at + 90, row + 12, o);
    } else if (colour) { p?.rect(x, row, 14, 14, colour); p?.frame(x, row, 14, 14, LINE); p?.text(words, x + 19, row + 12, o); } else p?.text(words, x, row + 12, bold);
    x += long;
  }
  for (const word of caption().split(' ')) { const last = lines.length - 1; if (last >= 0 && width(`${lines[last]} ${word}`, o) < W - 24) lines[last] += ` ${word}`; else lines.push(word); }
  lines.forEach((line, k) => p?.text(line, 12, row + 36 + k * 19, o));
  return row - y + 36 + lines.length * 19;
}
function download(name, blob) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); }
const fileName = () => 'chart-of-nuclides-' + E.plain(S.pin);
function picture(p) { S.over = -1; draw(p); foot(p, H); }
$('#b-svg').onclick = () => { const p = svgPen(); picture(p); download(fileName() + '.svg', new Blob([p.done(W, H + foot(null, 0))], { type: 'image/svg+xml' })); };
$('#b-png').onclick = () => {
  const c = document.createElement('canvas'), g = c.getContext('2d'), k = 3;
  c.width = W * k; c.height = (H + foot(null, 0)) * k; g.fillStyle = WHITE; g.fillRect(0, 0, c.width, c.height); g.scale(k, k);
  picture(canvasPen(g, k)); c.toBlob((b) => download(fileName() + '.png', b), 'image/png');
};
$('#b-csv').onclick = () => {
  const c = by, q = (s) => (/[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s);
  const unit = { energy: ' [keV]', time: ' [s]', barn: ' [b]', pct: ' [%]' }[c.kind] || '';
  const rows = [['nuclide', 'Z', 'N', 'A', c.mode ? 'decay mode' : c.src + unit, 'half-life', 'half-life [s]', 'decay modes'].map(q).join(',')];
  for (let i = 0; i < E.count; i++) {
    if (!pass[i]) continue;
    const r = E.row(i), v = c.mode ? E.CLASS_NAME[E.cls(i)] : c.f(i);
    rows.push([E.plain(i), E.Z[i], E.N[i], A(i), c.mode ? v : c.bool ? (v ? 'true' : 'false') : isNaN(v) ? '' : v, r.hl || '', isNaN(E.T[i]) ? '' : E.T[i] === Infinity ? 'stable' : E.T[i].toPrecision(7), r.md.map((m) => E.modeText(m)).join('; ')].map((s) => q(String(s))).join(','));
  }
  download('nuclides.csv', new Blob([`# Coloured by ${c.mode ? 'decay mode' : label(c)}${where ? `, where ${S.where}` : ''}. ${SOURCE}\n${rows.join('\n')}\n`], { type: 'text/csv' }));
};
let tipTimer = 0;
$('#b-link').onclick = async () => {
  saveHash(true);
  const tip = $('#link-tip'); let ok = true;
  try { await navigator.clipboard.writeText(location.href); } catch (e) { ok = false; }
  clearTimeout(tipTimer); tip.textContent = ok ? 'Link copied' : 'Copy failed: the link is in the address bar';
  tipTimer = setTimeout(() => (tip.textContent = ''), 2400);
};

// ---------- the address remembers the view ----------
// p: the chosen nuclide, l: what the squares say, c: the formula, w: the condition, x: the reactions, v: the middle's N
// and Z and the side of a square. A link with only a formula, as the chart's links were before, opens the formula.
let hashTimer = 0;
function saveHash(at_once) {
  clearTimeout(hashTimer);
  const write = () => {
    const q = new URLSearchParams(), home = middle(S.pin);
    if (S.lens === 'own') q.set('c', S.colour); else if (S.lens !== 'decay') q.set('l', S.lens);
    if (S.where) q.set('w', S.where);
    if (S.fam !== 'neutrino') q.set('x', S.fam);
    q.set('p', E.plain(S.pin));
    if (V.s !== start || Math.hypot(V.n0 - home.n0, V.z0 - home.z0) > 0.01) q.set('v', [V.n0 + (W - LEFT) / V.s / 2, V.z0 + (H - FOOT) / V.s / 2, V.s].map((v) => +v.toFixed(2)).join(','));
    history.replaceState(null, '', `${location.pathname}${location.search}#${q}`);
  };
  if (at_once) write(); else hashTimer = setTimeout(write, 300);
}
function loadHash() {
  const q = new URLSearchParams(location.hash.slice(1)), c = E.compile(q.get('c')), w = E.compile(q.get('w')), v = (q.get('v') || '').split(',').map(Number);
  if (c.ok) { S.lens = 'own'; S.colour = c.src; own = c; } else if (Object.hasOwn(LENS, q.get('l') ?? '')) S.lens = q.get('l');
  if (w.ok && !w.mode) { S.where = w.src; where = w; }
  if (Object.hasOwn(FAMILY, q.get('x') ?? '')) S.fam = q.get('x');
  $('#i-colour').value = S.colour; $('#i-where').value = S.where;
  const neutrons = /^(\d)n$/.exec(q.get('p') ?? '');         // the neutron, which Find takes for nitrogen
  let pin = neutrons ? E.index(0, +neutrons[1]) : E.find(q.get('p'))?.i ?? -1;
  if (pin < 0) pin = E.find('40Ar').i;
  if (v.length === 3 && v.every(isFinite) && v[2] > 0) { V.s = Math.max(SMALL, Math.min(LARGE, v[2])); V.n0 = v[0] - (W - LEFT) / V.s / 2; V.z0 = v[1] - (H - FOOT) / V.s / 2; } else Object.assign(V, middle(pin));
  return pin;
}

// ---------- hands ----------
const spot = (e) => { const r = chart.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
const under = (e) => { const [x, y] = spot(e); return x < LEFT || y > H - FOOT ? -1 : E.index(Math.floor(V.z0 + (H - FOOT - y) / V.s), Math.floor(V.n0 + (x - LEFT) / V.s)); };
const fingers = new Map(); let moved = 0, spread = 0;
chart.addEventListener('pointerdown', (e) => { cancelAnimationFrame(flight); chart.setPointerCapture(e.pointerId); fingers.set(e.pointerId, spot(e)); moved = fingers.size > 1 ? 99 : 0; spread = 0; });
chart.addEventListener('pointermove', (e) => {
  const was = fingers.get(e.pointerId), at = spot(e);
  if (!was) { const i = under(e); if (i !== S.over) { S.over = i; chart.classList.toggle('on', i >= 0); paint(); } return; }
  const dx = at[0] - was[0], dy = at[1] - was[1];
  moved += Math.abs(dx) + Math.abs(dy); fingers.set(e.pointerId, at);
  if (fingers.size === 2) { const [a, b] = [...fingers.values()], now = Math.hypot(a[0] - b[0], a[1] - b[1]); if (spread) resize(now / spread, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2); spread = now; return; }
  if (moved > 5) { chart.classList.add('drag'); V.n0 -= dx / V.s; V.z0 += dy / V.s; paint(); saveHash(); }
});
function lift(e) {
  if (!fingers.delete(e.pointerId)) return;
  chart.classList.remove('drag'); spread = 0;
  if (e.type === 'pointerup' && moved <= 5) { const i = under(e); if (i >= 0) choose(i); }
}
chart.addEventListener('pointerup', lift); chart.addEventListener('pointercancel', lift);
chart.addEventListener('pointerleave', () => { S.over = -1; paint(); });
chart.addEventListener('wheel', (e) => { e.preventDefault(); resize(Math.exp(-e.deltaY * (e.ctrlKey ? 0.012 : 0.0018)), ...spot(e)); }, { passive: false });
chart.addEventListener('keydown', (e) => {
  const step = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [1, 0], ArrowDown: [-1, 0] }[e.key];
  if (step) { e.preventDefault(); for (let k = 1; k < 6; k++) { const i = E.index(E.Z[S.pin] + step[0] * k, E.N[S.pin] + step[1] * k); if (i >= 0) { choose(i, true); return; } } }      // over a gap in the row
  if (e.key === '+' || e.key === '=') resize(1.25); if (e.key === '-') resize(0.8);
});
$('#z-in').onclick = () => resize(1.3); $('#z-out').onclick = () => resize(1 / 1.3);
function jump(e) {
  const r = locator.getBoundingClientRect(), { k, x, y } = scale(r.width, r.height);
  V.n0 = (e.clientX - r.left - x) / k - (W - LEFT) / V.s / 2; V.z0 = (y - (e.clientY - r.top)) / k - (H - FOOT) / V.s / 2; paint(); saveHash();
}
locator.addEventListener('pointerdown', (e) => { cancelAnimationFrame(flight); locator.setPointerCapture(e.pointerId); jump(e); });
locator.addEventListener('pointermove', (e) => { if (e.buttons) jump(e); });

// ---------- start ----------
$('#wait').remove();
try { const t = localStorage.getItem(STORE); if (t) { mineT.value = t; E.setUser(t); } } catch (e) { /* no storage */ }
{ const box = chart.getBoundingClientRect(); W = box.width; H = box.height; if (W < 600) V.s = start = 92; }
const first = loadHash();
showOwn(); markLens(); markFamily(); mineButton(); choose(first); recolour(); told();
// a window of another size keeps its middle
new ResizeObserver(() => { const box = chart.getBoundingClientRect(); if (!box.width) return; V.n0 += (W - box.width) / V.s / 2; V.z0 += (H - box.height) / V.s / 2; W = box.width; H = box.height; paint(); }).observe(chart);
document.fonts.ready.then(paint);
})();
