// Nuclide Trends: the drawing and the controls. The curves are drawn through a "pen" with two forms, one for the canvas
// and one that writes SVG, so an exported file is the drawing on the screen. The numbers are in core.js.
(function () {
'use strict';
const T = window.TRENDS, E = T.E, $ = (s) => document.querySelector(s);
const INK = '#10131a', SOFT = '#50586a', GRID = '#e4e9f0', SHELL = '#9db4cd', NAME = '#41597a', BLUE = '#0b4f8a', WHITE = '#ffffff';
const PICK = ['#c1121f', '#0b4f8a', '#a85f00', '#1a7446', '#7b2d8b', '#007a8f'];
// the chart's colours of the decay modes, for the nuclide's card and the list
const MODE = { stable: '#c3cbd1', bm: '#a5d4f5', ec: '#f8b1a4', a: '#ffe474', sf: '#a9dca0', p: '#fcc98a', n: '#aee3dc', cl: '#dcbdea', it: WHITE, none: '#eef0f0' };
const LEFT = 78, RIGHT = 14, TOP = 22, FOOT = 46, NARROWEST = 8;

// `curves` are those in colour. A click changes the one at `cur`, whose points are listed; another is added only on
// asking for it (`adding`). `x` is the range of the axis, `own` whether it was set by hand.
const S = { along: 'z', key: 's2n', formula: '', curves: [], cur: 0, adding: false, x: null, own: false, pin: -1, over: -1 };
let set, whole, L = null, sel = null;                          // the curves of now, the widest range, the plot's scales, and the part of the strip being dragged

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const nameHTML = (i) => `<sup>${T.A(i)}</sup>${E.sym(E.Z[i])}`;
const nameText = (i) => E.plain(i).replace(/^\d+/, E.sup);
const now = () => (S.over >= 0 ? S.over : S.pin);              // the nuclide read: under the pointer, or the chosen one, which the card shows
const point = (i) => (i < 0 ? undefined : set.points.find((p) => p.i === i));
const heading = () => (S.key ? T.Q[S.key][2] : E.presetLabel(S.formula)?.replace(/^[a-z](?=[a-z])/, (a) => a.toUpperCase()) || S.formula);
const unit = () => (set.kind === 'energy' && !set.log ? ', MeV' : '');

// ---------- the curves ----------
function build() {
  set = T.curves(S.along, S.key, S.formula);
  whole = [-2, (S.along === 'z' ? E.NMAX : E.ZMAX) + 3];
  if (!S.own) S.x = home();
  for (const p of set.points) p.h = set.kind === 'energy' && !set.log ? p.v / 1000 : p.y;       // the height on the axis: MeV, or what the logarithm is of
}

/** the range where none was set by hand: all of it, and for isobars that of the curves in colour, which are narrow */
function home() {
  const at = S.along === 'a' ? S.curves.flatMap((k) => (set.curves.get(k) || []).map((p) => p.x)) : [];
  return at.length ? [Math.min(...at) - 2, Math.max(...at) + 3] : [...whole];
}

// ---------- drawing ----------
const paper = document.createElement('canvas').getContext('2d');
const fontOf = (o) => `${o.weight || 400} ${o.size}px Literata, Georgia, serif`;
const width = (s, o) => { paper.font = fontOf(o); return paper.measureText(s).width; };
function canvasPen(g) {
  return {
    line(pts, colour, lw = 1, dash = []) { g.beginPath(); pts.forEach(([x, y], k) => (k ? g.lineTo(x, y) : g.moveTo(x, y))); g.strokeStyle = colour; g.lineWidth = lw; g.lineJoin = 'round'; g.setLineDash(dash); g.stroke(); g.setLineDash([]); },
    dot(x, y, r, colour, open) { g.beginPath(); g.arc(x, y, r, 0, 7); g.fillStyle = open ? WHITE : colour; g.fill(); if (open) { g.strokeStyle = colour; g.lineWidth = Math.min(1.6, r * 0.7); g.stroke(); } },
    text(s, x, y, o) {
      g.save(); g.translate(x, y); if (o.turn) g.rotate(-Math.PI / 2);
      g.font = fontOf(o); g.textAlign = o.align || 'left';
      if (o.halo) { g.strokeStyle = WHITE; g.lineWidth = o.halo; g.lineJoin = 'round'; g.strokeText(s, 0, 0); }
      g.fillStyle = o.fill || INK; g.fillText(s, 0, 0); g.restore();
    },
    clip(x, y, w, h) { g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); },
    unclip() { g.restore(); },
  };
}
function svgPen() {
  const out = [], defs = [], r = (v) => +v.toFixed(2);
  return {
    line(pts, colour, lw = 1, dash = []) { out.push(`<polyline points="${pts.map(([x, y]) => `${r(x)},${r(y)}`).join(' ')}" fill="none" stroke="${colour}" stroke-width="${r(lw)}" stroke-linejoin="round"${dash.length ? ` stroke-dasharray="${dash.join(' ')}"` : ''}/>`); },
    dot(x, y, rad, colour, open) { out.push(`<circle cx="${r(x)}" cy="${r(y)}" r="${r(rad)}" fill="${open ? WHITE : colour}"${open ? ` stroke="${colour}" stroke-width="${r(Math.min(1.6, rad * 0.7))}"` : ''}/>`); },
    text(s, x, y, o) { out.push(`<text transform="translate(${r(x)} ${r(y)})${o.turn ? ' rotate(-90)' : ''}" font-size="${o.size}" font-weight="${o.weight || 400}" fill="${o.fill || INK}" text-anchor="${{ left: 'start', center: 'middle', right: 'end' }[o.align || 'left']}"${o.halo ? ` paint-order="stroke" stroke="${WHITE}" stroke-width="${o.halo}" stroke-linejoin="round"` : ''}>${esc(s)}</text>`); },
    clip(x, y, w, h) { defs.push(`<clipPath id="k${defs.length}"><rect x="${r(x)}" y="${r(y)}" width="${r(w)}" height="${r(h)}"/></clipPath>`); out.push(`<g clip-path="url(#k${defs.length - 1})">`); },
    unclip() { out.push('</g>'); },
    done: (w, h) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" font-family="Literata, Georgia, serif"><defs>${defs.join('')}</defs><rect width="${w}" height="${h}" fill="${WHITE}"/>\n${out.join('\n')}\n</svg>`,
  };
}
/** the plot, w by h; `at` is the nuclide read */
function plot(p, w, h, at) {
  const [x0, x1] = S.x, seen = set.points.filter((q) => q.x >= x0 && q.x <= x1), kept = S.curves;
  L = null;
  if (!seen.length) { p.text(set.points.length ? 'No nuclide in view has a value.' : 'No nuclide has a value.', LEFT, 60, { size: 17 }); return; }
  // the axis takes in all but the few wildest values, and all of the curves in colour; for isobars it follows those alone
  const hs = seen.map((q) => q.h).sort((a, b) => a - b), cut = (f) => hs[Math.min(hs.length - 1, Math.floor(f * hs.length))], mine = seen.filter((q) => kept.includes(q.k)).map((q) => q.h);
  const all = S.along === 'a' && mine.length > 1 ? [] : [cut(0.002), cut(0.998)];
  let lo = Math.min(...all, ...mine), hi = Math.max(...all, ...mine);
  const pad = (hi - lo || 1) * 0.05;
  lo -= pad; hi += pad;
  const u = (w - LEFT - RIGHT) / (x1 - x0), X = (x) => LEFT + (x + 0.5 - x0) * u, Y = (y) => TOP + (hi - y) / (hi - lo) * (h - TOP - FOOT);
  L = { X, Y, u, w, h };

  const marks = set.log ? E.logTicks(10 ** lo, 10 ** hi, set.kind, 7).map((v) => [Math.log10(v), set.kind === 'energy' ? (v >= 1000 ? `${E.sig(v / 1000)} MeV` : `${E.sig(v)} keV`) : set.kind === 'barn' && (v >= 1e4 || v < 0.01) ? `10${E.sup(Math.round(Math.log10(v)))} b` : E.fmt(v, set.kind)])
    : E.ticks(lo, hi, 6).map((v) => [v, set.kind === 'energy' || !set.kind ? String(+v.toFixed(4)).replace('-', '−') : E.fmt(v, set.kind)]);
  for (const [y, s] of marks) { p.line([[LEFT, Y(y)], [w - RIGHT, Y(y)]], GRID); p.text(s, LEFT - 8, Y(y) + 5, { size: 14, fill: SOFT, align: 'right' }); }
  if (!set.log && lo < 0 && hi > 0) p.line([[LEFT, Y(0)], [w - RIGHT, Y(0)]], INK, 1, [6, 5]);
  let last = 0;                                                // where the last magic number is written, for the next to keep clear of it
  for (const m of E.MAGIC) if (X(m) > LEFT + 4 && X(m) < w - RIGHT - 4) {
    p.line([[X(m), TOP], [X(m), h - FOOT]], SHELL);
    if (X(m) - last > 19) { p.text(String(m), X(m), TOP - 7, { size: 13, fill: NAME, align: 'center' }); last = X(m); }
  }

  p.clip(LEFT, 0, w - LEFT - RIGHT, h - FOOT + 4);
  const near = (q) => q.x >= x0 - 3 && q.x <= x1 + 3, size = Math.max(1, Math.min(3, u * 0.17)), chosen = point(at);
  const lines = (c) => T.lines(c.filter(near), S.along, set.step).map((run) => run.map((q) => [X(q.x), Y(q.h)]));
  const faint = S.along === 'a' ? ['#cfdbe8', '#c2d1e1'] : ['#a9c0d7', '#c7d6e4'];
  for (const [k, c] of set.curves) if (!kept.includes(k)) for (const l of lines(c)) if (l.length > 1) p.line(l, faint[k % 2], 1.1);
  for (const q of seen) if (!kept.includes(q.k)) p.dot(X(q.x), Y(q.h), q.open ? size + 0.5 : size, S.along === 'a' ? '#a3b8cd' : '#6d93b8', q.open);
  const strong = (k, colour) => {
    const c = set.curves.get(k);
    if (!c) return;
    for (const l of lines(c)) if (l.length > 1) { p.line(l, WHITE, 6); p.line(l, colour, 2.4); }
    for (const q of c) if (near(q)) p.dot(X(q.x), Y(q.h), Math.max(2.6, size + 1), colour, q.open);
  };
  kept.forEach((k, j) => strong(k, PICK[j]));
  const passing = at === S.over && chosen && !kept.includes(chosen.k);      // a curve under the pointer that is not in colour
  if (passing) strong(chosen.k, INK);

  // the names: of the curves in colour always, of the others where there is room and the curve is long enough to tell
  const put = [];
  const name = (k, o, must) => {
    const c = (set.curves.get(k) || []).filter((q) => q.x >= x0 && q.x < x1);
    if (!c.length || (!must && (c.at(-1).x - c[0].x) * u < 80)) return;
    const s = must ? T.title(k, S.along) : S.along === 'z' ? E.sym(k) : String(k), a = width(s, o);
    for (const q of [c[0], c.at(-1)]) {
      const left = q === c[0];
      let x = X(q.x) + (left ? -1 : 1) * (a / 2 + 8), y = Y(q.h);
      if (x - a / 2 < LEFT + 2) { x = X(q.x) + a / 2 + 5; y -= 13; }
      x = Math.min(w - RIGHT - a / 2, x); y = Math.max(TOP + 9, Math.min(h - FOOT - 9, y));
      if (put.some((b) => Math.abs(b[0] - x) < (b[2] + a) / 2 + 3 && Math.abs(b[1] - y) < (b[3] + o.size) / 2) && !(must && !left)) continue;
      put.push([x, y, a, o.size]);
      p.text(s, x, y + o.size * 0.35, { ...o, align: 'center' });
      return;
    }
  };
  kept.forEach((k, j) => name(k, { size: 17, weight: 700, fill: PICK[j], halo: 5 }, true));
  if (passing) name(chosen.k, { size: 17, weight: 700, halo: 5 }, true);
  if (S.along !== 'a' || u > 14) for (const k of set.curves.keys()) if (!kept.includes(k) && !(passing && k === chosen.k)) name(k, { size: 13, fill: NAME, halo: 3 });
  if (chosen && near(chosen)) {
    const o = { size: 16, weight: 600, halo: 7 }, s = `${nameText(chosen.i)}  ${T.text(chosen.v, set)}`, a = width(s, o), y = Y(chosen.h);
    p.dot(X(chosen.x), y, 6, INK, true); p.dot(X(chosen.x), y, 2.6, INK);
    p.text(s, Math.max(LEFT + 8, Math.min(w - RIGHT - 8 - a, X(chosen.x) - a / 2)), y < TOP + 34 ? y + 27 : y - 15, o);
  }
  p.unclip();

  p.line([[LEFT, TOP], [LEFT, h - FOOT], [w - RIGHT, h - FOOT]], INK, 1.2);
  for (const x of E.ticks(x0, x1, Math.max(4, w / 110))) if (Number.isInteger(x) && x >= 0 && X(x) > LEFT + 4 && X(x) < w - RIGHT - 8) p.text(String(x), X(x), h - FOOT + 18, { size: 14, align: 'center' });
  p.text(T.ALONG[S.along].words, LEFT + (w - LEFT - RIGHT) / 2, h - 7, { size: 15, align: 'center' });
  p.text(heading() + unit(), 15, TOP + 2, { size: 15, align: 'right', turn: true });
}

// ---------- the chart under the curves ----------
// Each column of the chart is moved up or down so that its longest-lived nuclides lie on one level line. `level` is
// that line, by N for the isotopes and by Z for the others: the mean over eleven columns.
const other = { n: E.Z, z: E.N }, of = { n: E.N, z: E.Z }, level = {};
for (const by of ['n', 'z']) {
  const best = [];
  for (let i = 0; i < E.count; i++) {
    const c = (best[of[by][i]] ??= { t: -1, at: [] }), t = E.T[i] || 0;
    if (t > c.t) { c.t = t; c.at = []; }
    if (t === c.t) c.at.push(other[by][i]);
  }
  const middle = best.map((c) => c.at.reduce((a, b) => a + b) / c.at.length);
  level[by] = middle.map((_, k) => { const part = middle.slice(Math.max(0, k - 5), k + 6).filter(isFinite); return part.reduce((a, b) => a + b) / part.length; });
}
const ramp = (t) => `rgb(${[[226, 235, 245], [11, 79, 138]].reduce((a, b) => a.map((v, k) => Math.round(v + (b[k] - v) * t)))})`;
let B = null;
function strip(g, w, h) {
  const by = S.along === 'z' ? 'n' : 'z', [x0, x1] = S.x, u = (w - LEFT - RIGHT) / (x1 - x0), tall = h - 2, v = tall / (by === 'n' ? 34 : 56), mid = tall / 2 + (by === 'n' ? 0 : 4);
  B = { by, u, v, mid };
  const values = new Map(set.points.map((p) => [p.i, p.y])), s = [...values.values()].sort((a, b) => a - b), lo = s[Math.floor(s.length * 0.03)], hi = s[Math.floor(s.length * 0.97)], gap = u > 5 ? 1 : 0, at = now(), kept = S.curves;
  g.save(); g.beginPath(); g.rect(LEFT, 0, w - LEFT - RIGHT, tall); g.clip();
  const y = (i) => mid - (other[by][i] - level[by][of[by][i]]) * v;
  for (let i = 0; i < E.count; i++) {
    const x = LEFT + (of[by][i] - x0) * u;
    if (x < LEFT - u || x > w) continue;
    const j = kept.indexOf(T.group[S.along](i)), t = values.get(i);
    g.fillStyle = j >= 0 ? PICK[j] : t === undefined ? '#f0f2f5' : ramp(Math.max(0, Math.min(1, (t - lo) / (hi - lo || 1))));
    g.fillRect(x, y(i), u - gap + (gap ? 0 : 0.3), v - (v > 5 ? 1 : -0.3));
  }
  if (at >= 0) { g.strokeStyle = INK; g.lineWidth = 2; g.strokeRect(LEFT + (of[by][at] - x0) * u - 1.5, y(at) - 1.5, u + 3, v + 3); }
  if (sel) { g.fillStyle = '#c1121f2e'; g.fillRect(Math.min(...sel), 0, Math.abs(sel[0] - sel[1]), tall); }
  g.restore();
  const p = canvasPen(g);
  p.text(by === 'n' ? 'more p' : 'more n', LEFT - 8, 16, { size: 13, fill: SOFT, align: 'right' });
  p.text(by === 'n' ? 'fewer p' : 'fewer n', LEFT - 8, tall - 4, { size: 13, fill: SOFT, align: 'right' });
}

/** a canvas as sharp as the screen; the function returned draws it again at the next frame */
function surface(canvas, draw) {
  const g = canvas.getContext('2d');
  let due = 0;
  const paint = () => {
    due = 0;
    const { width: w, height: h } = canvas.getBoundingClientRect(), d = devicePixelRatio || 1;
    if (!w || !h) return;
    canvas.width = Math.round(w * d); canvas.height = Math.round(h * d);
    g.setTransform(d, 0, 0, d, 0, 0);
    draw(g, w, h);
  };
  const again = () => { due ||= requestAnimationFrame(paint); };
  new ResizeObserver(again).observe(canvas);
  return again;
}

// ---------- the words beside ----------
const capital = (s) => s[0].toUpperCase() + s.slice(1);
function side() {                                              // what follows the pointer
  const a = T.ALONG[S.along], at = now(), x = T.across[S.along](at);
  $('#curves').hidden = S.curves.length < 2;
  $('#curves').innerHTML = S.curves.length < 2 ? '' : S.curves.map((k, j) => {
    const q = set.curves.get(k)?.find((r) => r.x === x), t = esc(capital(T.title(k, S.along)));
    return `<li style="--c: ${PICK[j]}"><button type="button" class="one" data-j="${j}" aria-current="${j === S.cur}"><span><b>${t}</b> <small>${q ? nameHTML(q.i) : `${a.axis} = ${x}`}</small></span>${q ? `<strong>${esc(T.text(q.v, set))}</strong>` : '<em>no value</em>'}</button><button type="button" class="drop" data-drop="${j}" aria-label="Remove ${t}">×</button></li>`;
  }).join('');
  for (const b of $('#points').querySelectorAll('.over')) b.classList.remove('over');
  $(`#points [data-i="${S.over}"]`)?.classList.add('over');
}
/** the points of the curve chosen, and the words that change with it. Written anew only when something is chosen, not
    as the pointer moves, so that a row stays the same under the pointer. */
function points() {
  const k = S.curves[S.cur], list = $('#points'), was = list.scrollTop;
  const rows = new Map((set.curves.get(k) || []).map((q) => [q.i, q]));
  if (S.key === 't') for (let i = 0; i < E.count; i++) if (T.group[S.along](i) === k && E.T[i] === Infinity) rows.set(i, null);       // stable: no point, but worth a row
  $('#name').textContent = heading();
  $('#line').innerHTML = S.key ? T.Q[S.key][3] : '';
  $('#curve').textContent = `${capital(T.title(k, S.along))} ${T.ALONG[S.along].name.toLowerCase()}`;
  $('#open-key').hidden = !set.points.some((q) => q.open);
  $('#b-add').textContent = S.adding ? 'Cancel' : 'Add a curve';
  $('#b-add').setAttribute('aria-pressed', S.adding);
  $('#b-add').disabled = S.curves.length === PICK.length;
  $('#b-show').textContent = S.adding ? 'Add' : 'Show';
  document.body.classList.toggle('adding', S.adding);
  list.innerHTML = rows.size ? [...rows].sort((a, b) => T.across[S.along](a[0]) - T.across[S.along](b[0])).map(([i, q]) => `<li><button type="button" data-i="${i}" aria-current="${i === S.pin}" style="--mode: ${MODE[E.cls(i)]}" title="${esc(E.T[i] === Infinity ? 'stable' : T.decays(i).map((m) => E.modeText(m)).join(', ') || 'no decay data')}"><span>${nameHTML(i)}${q?.open ? '<i title="uses an extrapolated mass"></i>' : ''}</span>${q ? `<strong>${esc(T.text(q.v, set))}</strong>` : '<em>stable</em>'}</button></li>`).join('')
    : '<li><em>No nuclide on it has a value.</em></li>';
  list.scrollTop = was;
  const row = list.querySelector('[aria-current="true"]')?.parentElement;
  if (row) { const top = row.offsetTop - list.offsetTop; if (top < list.scrollTop || top + row.offsetHeight > list.scrollTop + list.clientHeight) list.scrollTop = top - list.clientHeight / 2; }
}
const decayHTML = (i) => T.decays(i).map((m) => `<span>${esc(E.modeText(m)).replace(/β([−+])/g, 'β<sup>$1</sup>')}</span>`).join(', ');
function card() {                                              // the chosen nuclide, as on the chart, and where else it can be opened
  const i = S.pin, r = E.row(i), z = E.Z[i], ab = E.col.ab[i];
  $('#who').style.setProperty('--tint', MODE[E.cls(i)]);
  $('#who').innerHTML = `<h2>${nameHTML(i)}</h2><p><b>${esc(r.hl || (r.md.length ? 'Half-life not given' : 'No decay data'))}</b>${r.md.length ? `, ${decayHTML(i)}` : ''}</p>${ab > 0 ? `<p>${E.sig(ab, 6)}% of natural ${E.DATA.names[z]}</p>` : ''}
    <p class="go">${z ? `<a class="ours" href="../nuclide/${E.sym(z)}-${T.A(i)}">Nuclide page</a>` : ''}<a class="ours" href="../chart-of-nuclides/index.html#p=${E.plain(i)}">Chart of Nuclides</a>${z && r.md.length ? `<a class="ours" href="../decay-chains/index.html#${E.plain(i)}">Decay Chains</a>` : ''}${z ? `<a class="ours" href="../nuclide-island/#p=${E.plain(i)}">Nuclide Island</a>` : ''}</p>`;
}
const drawPlot = surface($('#c'), (g, w, h) => plot(canvasPen(g), w, h, now())), drawStrip = surface($('#s'), strip);
const paint = () => { side(); drawPlot(); drawStrip(); };
const settle = () => { build(); mark(); card(); points(); paint(); saveHash(); };      // after a choice

// ---------- choosing ----------
const buttons = (el, items) => { el.innerHTML = items.map(([k, html]) => `<button type="button" data-k="${k}">${html}</button>`).join(''); };
function show() {                                              // after another quantity, formula or direction
  buttons($('#what'), T.ALONG[S.along].offer.map((k) => [k, T.Q[k][1]]));
  for (const b of $('#what').children) b.setAttribute('aria-pressed', b.dataset.k === S.key);
  for (const b of $('#along').children) b.setAttribute('aria-pressed', b.dataset.k === S.along);
  $('#q').placeholder = { z: 'Sn or 132Sn', n: '82 or 132Sn', a: '132 or 132Sn' }[S.along];
  S.over = -1;
  settle();
}
function say(words) { $('#msg').textContent = words; }
const mark = () => { $('#b-whole').hidden = S.x[1] - S.x[0] >= whole[1] - whole[0] - 0.5; };
/** a curve is chosen: it takes the place of the one before, or is added if that was asked for. False if there is none. */
function turnTo(k) {
  const there = S.curves.indexOf(k);
  if (there < 0 && !set.curves.has(k)) { say('No nuclide on it has a value.'); return false; }
  if (there >= 0) S.cur = there; else if (S.adding) { S.curves.push(k); S.cur = S.curves.length - 1; } else S.curves[S.cur] = k;
  S.adding = false; say('');
  const c = set.curves.get(k) || [];
  if (S.own && c.length && (c.at(-1).x < S.x[0] || c[0].x > S.x[1])) S.own = false;       // out of the range set by hand
  return true;
}
function chief(k) {                                            // the nuclide a curve is known by: the most abundant, else the longest-lived
  let best = -1, most = -Infinity;
  for (let i = 0; i < E.count; i++) {
    const s = (E.col.ab[i] || 0) * 1e3 + (isNaN(E.col.lt[i]) ? -100 : E.col.lt[i]);
    if (T.group[S.along](i) === k && s > most) { most = s; best = i; }
  }
  return best;
}
function take(hit) {                                           // from the box: a curve, or a nuclide and its curve
  say('');
  if (!hit) { say($('#q').value.trim() ? 'No curve by that name.' : ''); return; }
  if (!turnTo(hit.k)) return;
  $('#q').value = '';
  S.pin = hit.i >= 0 ? hit.i : chief(hit.k);
  settle();
}
buttons($('#along'), Object.entries(T.ALONG).map(([k, a]) => [k, a.name]));
$('#along').addEventListener('click', (e) => {
  const to = e.target.closest('button')?.dataset.k;
  if (!to || to === S.along) return;
  S.along = to; S.own = false; S.adding = false; say('');
  if (S.key) { const offer = T.ALONG[to].offer; S.key = offer.includes(S.key) ? S.key : offer.includes(T.TWIN[S.key]) ? T.TWIN[S.key] : offer[0]; }
  S.curves = [T.group[to](S.pin)]; S.cur = 0;                  // the curve through the same nuclide
  show();
});
$('#what').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  S.key = b.dataset.k; S.formula = ''; $('#i-f').value = ''; wrong('');
  show();
  $(`#what [data-k="${S.key}"]`).focus();
});
const wrong = (words) => { $('#m-f').textContent = words && `${words[0].toUpperCase()}${words.slice(1)}.`; $('#i-f').toggleAttribute('aria-invalid', false); if (words) $('#i-f').setAttribute('aria-invalid', 'true'); };
function read() {
  const text = $('#i-f').value.trim(), c = text ? T.curves(S.along, '', text) : null;
  wrong(c && !c.ok ? c.err : '');
  if (c?.ok) { S.key = ''; S.formula = text; show(); } else if (!text) { S.key ||= T.ALONG[S.along].offer[0]; S.formula = ''; show(); }
}
// The formulas to choose from open under the box: all of them, or while one types those with that in the formula or
// in its name. The arrow keys go through them, Enter takes one, Escape closes the list.
const box = $('#i-f'), list = $('#l-f'), options = () => [...list.querySelectorAll('[role="option"]')];
let on = -1;
const plainText = (s) => s.toLowerCase().replace(/\s+/g, '').replace(/−/g, '-').replace(/β/g, 'b').replace(/α/g, 'a').replace(/γ/g, 'g').replace(/ν/g, 'nu').replace(/σ/g, 's');
function offer(typed) {
  const want = plainText(typed), hits = E.PRESETS.filter((x) => x.f !== 'mode' && (plainText(x.f).includes(want) || plainText(x.label).includes(want) || plainText(x.group).includes(want)));
  let group = '';
  list.innerHTML = hits.map((x, k) => `${x.group === group ? '' : `<li class="group" role="presentation">${group = x.group}</li>`}<li role="option" id="f-${k}" aria-selected="false" data-f="${esc(x.f)}"><span>${esc(x.label)}</span><code>${esc(x.f)}</code></li>`).join('');
  on = -1; list.scrollTop = 0; open(hits.length > 0);
  return hits.length;
}
function open(yes) { list.hidden = !yes; box.setAttribute('aria-expanded', yes); if (!yes) { on = -1; box.removeAttribute('aria-activedescendant'); } }
function go(to) {
  const all = options();
  on = (to + all.length) % all.length;
  all.forEach((o, k) => o.setAttribute('aria-selected', k === on));
  all[on].scrollIntoView({ block: 'nearest' }); box.setAttribute('aria-activedescendant', all[on].id);
}
function choose(o) { box.value = o.dataset.f; open(false); read(); }
box.addEventListener('input', () => { read(); if (offer(box.value)) wrong(''); });        // while names match, what is typed may be one of them
box.addEventListener('click', () => { if (list.hidden) offer(''); });
box.addEventListener('blur', () => { open(false); read(); });
box.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (list.hidden) offer(''); if (options().length) go(e.key === 'ArrowDown' ? on + 1 : on < 0 ? -1 : on - 1); }
  else if (e.key === 'Enter') { if (on >= 0) choose(options()[on]); else open(false); }
  else if (e.key === 'Escape' && !list.hidden) { e.preventDefault(); open(false); }
});
list.addEventListener('pointerdown', (e) => e.preventDefault());       // a press must not take the focus out first
list.addEventListener('mousedown', (e) => e.preventDefault());
list.addEventListener('click', (e) => { const o = e.target.closest('[role="option"]'); if (o) choose(o); });
$('#b-add').addEventListener('click', () => {
  S.adding = !S.adding; settle();
  say(S.adding ? 'Click a curve on the plot, or type its name.' : '');
});
addEventListener('keydown', (e) => { if (e.key === 'Escape' && S.adding) $('#b-add').click(); });
$('#curves').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  const was = S.curves[S.cur];
  if (b.dataset.drop) { S.curves.splice(+b.dataset.drop, 1); S.cur = Math.max(0, S.curves.indexOf(was)); } else S.cur = +b.dataset.j;
  if (T.group[S.along](S.pin) !== S.curves[S.cur]) S.pin = chief(S.curves[S.cur]);
  S.over = -1; S.adding = false; say(''); settle();
});
$('#points').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  S.pin = +b.dataset.i; S.over = -1; settle();
  $(`#points [data-i="${S.pin}"]`)?.focus({ preventScroll: true });
});
$('#points').addEventListener('pointerover', (e) => { if (e.pointerType !== 'touch') { const i = +(e.target.closest('button')?.dataset.i ?? -1); over(point(i) ? i : -1); } });
$('#points').addEventListener('pointerleave', () => over(-1));
$('#find').addEventListener('submit', (e) => { e.preventDefault(); take(T.named($('#q').value, S.along)); });
$('#find').suggestions = (items) => items.map((x) => ({ x, hit: x.slug && T.named(x.slug, S.along) })).filter((o) => o.hit?.i >= 0)
  .map(({ x, hit }) => ({ label: x.label, note: E.row(hit.i).hs || '', pick: () => take(hit) }));

// ---------- the range ----------
function range(a, b) {
  const w = Math.max(NARROWEST, Math.min(whole[1] - whole[0], b - a));
  a = Math.max(whole[0], Math.min(whole[1] - w, a));
  S.x = [a, a + w]; S.own = true;
  mark();
  drawPlot(); drawStrip(); saveHash();
}
$('#b-whole').addEventListener('click', () => { range(...whole); $('#c').focus(); });

// ---------- hands ----------
const c = $('#c'), s = $('#s');
const over = (i) => { if (i !== S.over) { S.over = i; paint(); } };
function near(e) {                                             // the nearest point within 30 px, those of curves in colour a little sooner
  if (!L) return -1;
  const r = c.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
  let best = -1, least = 900;
  for (const p of set.points) {
    if (p.x < S.x[0] || p.x > S.x[1]) continue;
    const d = (L.X(p.x) - x) ** 2 + (L.Y(p.h) - y) ** 2 - (S.curves.includes(p.k) ? 30 : 0);
    if (d < least) { least = d; best = p.i; }
  }
  return best;
}
function press(i) { if (i >= 0 && turnTo(point(i).k)) { S.pin = i; settle(); } }
c.addEventListener('pointermove', (e) => over(near(e)));
c.addEventListener('pointerleave', () => over(-1));
c.addEventListener('click', (e) => press(near(e)));
c.addEventListener('wheel', (e) => {
  e.preventDefault();
  const r = c.getBoundingClientRect(), [a, b] = S.x, m = a + (b - a) * Math.max(0, Math.min(1, (e.clientX - r.left - LEFT) / (r.width - LEFT - RIGHT))), k = Math.exp(e.deltaY * (e.ctrlKey ? 0.012 : 0.0018));
  range(m - (m - a) * k, m + (b - m) * k);
}, { passive: false });
c.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') return over(-1);
  const p = point(now()) || set.curves.get(S.curves[0])?.[0] || set.points[0];
  if (!p) return;
  let to = p;
  if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { const curve = set.curves.get(p.k); to = curve[curve.indexOf(p) + (e.key === 'ArrowRight' ? 1 : -1)] || p; }
  else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { const d = e.key === 'ArrowUp' ? 1 : -1; for (let n = 1; n < 12 && to === p; n++) to = set.curves.get(p.k + d * n)?.find((q) => q.x === p.x) || p; }
  else if (e.key === 'Enter') return press(p.i);
  else return;
  e.preventDefault(); over(to.i);
  $('#said').textContent = `${E.plain(to.i)}, ${T.text(to.v, set)}${to.open ? ', uses an extrapolated mass' : ''}`;
});
const along = (e) => { const r = s.getBoundingClientRect(); return Math.max(LEFT, Math.min(r.width - RIGHT, e.clientX - r.left)); };
s.addEventListener('pointerdown', (e) => { s.setPointerCapture(e.pointerId); sel = [along(e), along(e)]; });
s.addEventListener('pointermove', (e) => {
  if (sel) { sel[1] = along(e); drawStrip(); return; }
  const r = s.getBoundingClientRect(), k = Math.floor((e.clientX - r.left - LEFT) / B.u + S.x[0]), row = Math.round(level[B.by][k] + (B.mid + B.v / 2 - (e.clientY - r.top)) / B.v);
  over(k >= 0 && row >= 0 ? point(B.by === 'n' ? E.index(row, k) : E.index(k, row))?.i ?? -1 : -1);
});
s.addEventListener('pointerup', () => { if (!sel) return; const [a, b] = sel.map((x) => S.x[0] + (x - LEFT) / B.u).sort((p, q) => p - q); sel = null; if ((b - a) * B.u > 6) range(a, b); else drawStrip(); });
s.addEventListener('pointercancel', () => { sel = null; drawStrip(); });
s.addEventListener('pointerleave', () => { if (!sel) over(-1); });

// ---------- exports ----------
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const longDate = (d) => { const [y, m, dd] = d.split('-').map(Number); return `${dd} ${MONTHS[m - 1]} ${y}`; };
const SOURCE = `Data from NuDat 3 (NNDC, Brookhaven), file of ${longDate(E.DATA.date)}.`;
const OF = { z: 'element', n: 'neutron number', a: 'mass number' };
function caption() {
  return `${heading()}${S.key || heading() === S.formula ? '' : ` (${S.formula})`}, one curve per ${OF[S.along]}, against the ${T.ALONG[S.along].words.toLowerCase().replace(/ [nz]$/, (m) => m.toUpperCase())}.${set.points.some((p) => p.open) ? ' Open points use extrapolated masses.' : ''} ${SOURCE}`;
}
function figure(p, w, h) {                                     // the plot and the caption; returns the height
  const o = { size: 14 }, lines = [''];
  for (const word of caption().split(' ')) { const next = `${lines.at(-1)} ${word}`.trim(); if (width(next, o) < w - 30) lines[lines.length - 1] = next; else lines.push(word); }
  if (p) { plot(p, w, h, S.pin); lines.forEach((l, k) => p.text(l, 15, h + 28 + k * 19, o)); }
  return Math.ceil(h + 28 + lines.length * 19);
}
function download(name, blob) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); }
const fileName = () => `nuclide-trends-${S.key || 'formula'}`;
const sizeOf = () => { const r = c.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)]; };
$('#b-svg').onclick = () => { const p = svgPen(), [w, h] = sizeOf(); const tall = figure(p, w, h); download(`${fileName()}.svg`, new Blob([p.done(w, tall)], { type: 'image/svg+xml' })); drawPlot(); };
$('#b-png').onclick = () => {
  const [w, h] = sizeOf(), sheet = document.createElement('canvas'), g = sheet.getContext('2d');
  sheet.width = w * 3; sheet.height = figure(null, w, h) * 3; g.fillStyle = WHITE; g.fillRect(0, 0, sheet.width, sheet.height); g.scale(3, 3);
  figure(canvasPen(g), w, h); sheet.toBlob((b) => download(`${fileName()}.png`, b), 'image/png'); drawPlot();
};
$('#b-csv').onclick = () => {
  const q = (t) => (/[",\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t), units = { energy: ' [keV]', time: ' [s]', barn: ' [b]', pct: ' [%]' }[set.kind] || '';
  const rows = set.points.filter((p) => p.x >= S.x[0] && p.x <= S.x[1]).sort((a, b) => a.k - b.k || a.x - b.x)
    .map((p) => [E.plain(p.i), E.Z[p.i], E.N[p.i], T.A(p.i), +p.v.toPrecision(10), p.open ? 'yes' : 'no', S.curves.includes(p.k) ? 'yes' : 'no'].join(','));
  download(`${fileName()}.csv`, new Blob([`# ${caption()}\n${['nuclide', 'Z', 'N', 'A', heading() + units, 'uses an extrapolated mass', 'in colour'].map(q).join(',')}\n${rows.join('\n')}\n`], { type: 'text/csv' }));
};
let tipTimer = 0;
$('#b-link').onclick = async () => {
  saveHash(true);
  let ok = true;
  try { await navigator.clipboard.writeText(location.href); } catch { ok = false; }
  clearTimeout(tipTimer); $('#link-tip').textContent = ok ? 'Link copied' : 'Copy failed. The link is in the address bar.';
  tipTimer = setTimeout(() => ($('#link-tip').textContent = ''), 2400);
};

// ---------- the notes ----------
$('#about').innerHTML = `
  <p>Data are from <a href="https://www.nndc.bnl.gov/nudat3/" target="_blank" rel="noopener">NuDat 3</a> of the National Nuclear Data Center at Brookhaven (chart file of ${longDate(E.DATA.date)}, ${E.count.toLocaleString('en-US')} nuclides). They are the numbers of the <a href="../chart-of-nuclides/">Chart of Nuclides</a>.</p>
  <h3>Extrapolated masses</h3>
  <p>NuDat extrapolates the masses of many nuclides far from stability. An open point uses at least one of these. The marks on separation energies and Q values are worked out here, since NuDat marks only the masses and binding energies.</p>
  <h3>Curves</h3>
  <p>A curve breaks where a nuclide has no value. Isobars with an even mass number have one curve for even Z and one for odd Z. The vertical lines are the magic numbers 2, 8, 20, 28, 50, 82 and 126. The axis leaves out the 0.2% most extreme values at each end unless their curve is in colour. For isobars it follows the curve in colour.</p>
  <p>Click a curve to list its points. It takes the place of the one before. To compare curves, press Add a curve and then choose another, up to six. Scroll or drag across the strip to zoom.</p>
  <h3>The strip</h3>
  <p>The strip is the chart of nuclides on the same axis. Each column is shifted to put the longest-lived nuclides on a level line. Darker blue is a larger value.</p>
  <h3>Your formula</h3>
  <p>Formulas work as in the Chart of Nuclides, where the About page lists all names. Examples are <code>sn - sp</code>, <code>bea</code>, <code>beta2</code>, <code>cfy235</code> and <code>Q(p,n)</code>.</p>`;
$('#b-about').onclick = () => $('#about-d').showModal();
$('#about-x').onclick = () => $('#about-d').close();

// ---------- the address remembers the view ----------
// by: what a curve runs along, q: the quantity or c: the formula, k: the curves in colour, p: the nuclide chosen,
// whose curve is the one listed, x: the range if set by hand. A link with only a nuclide or a curve (#p=132Sn, #k=Sn) will do.
let hashTimer = 0;
const curveName = (k) => (S.along === 'z' ? E.sym(k) : String(k));
function saveHash(atOnce) {
  clearTimeout(hashTimer);
  const write = () => {
    const q = new URLSearchParams();
    if (S.along !== 'z') q.set('by', S.along);
    if (S.key) q.set('q', S.key); else q.set('c', S.formula);
    q.set('k', S.curves.map(curveName).join(','));
    q.set('p', E.plain(S.pin));
    if (S.own && !$('#b-whole').hidden) q.set('x', S.x.map((v) => +v.toFixed(1)).join(','));
    history.replaceState(null, '', `${location.pathname}${location.search}#${q}`);
  };
  if (atOnce) write(); else hashTimer = setTimeout(write, 300);
}
function loadHash() {
  const q = new URLSearchParams(location.hash.slice(1)), has = (o, k) => k !== null && Object.hasOwn(o, k);
  if (has(T.ALONG, q.get('by'))) S.along = q.get('by');
  const offer = T.ALONG[S.along].offer, formula = q.get('c');
  if (formula && T.curves(S.along, '', formula).ok) { S.key = ''; S.formula = formula; } else { S.key = offer.includes(q.get('q')) ? q.get('q') : offer[0]; S.formula = ''; }
  $('#i-f').value = S.formula; wrong('');
  const neutrons = /^(\d)n$/.exec(q.get('p') ?? '');          // the neutron, which Find takes for nitrogen
  S.pin = neutrons ? E.index(0, +neutrons[1]) : q.get('p') ? E.find(q.get('p'))?.i ?? -1 : -1;
  S.curves = [...new Set((q.get('k') || '').split(',').filter(Boolean).map((t) => T.named(t, S.along)?.k).filter((k) => k !== undefined))].slice(0, PICK.length);
  if (S.pin < 0) S.pin = S.curves.length ? chief(S.curves[0]) : E.find(T.ALONG[S.along].start).i;
  const k = T.group[S.along](S.pin);
  if (!S.curves.includes(k)) S.curves = S.curves.length ? [...S.curves.slice(0, -1), k] : [k];
  S.cur = S.curves.indexOf(k); S.adding = false; S.own = false;
  build();
  const x = (q.get('x') || '').split(',').map(Number);
  if (x.length === 2 && x.every(isFinite) && x[1] - x[0] >= NARROWEST - 0.1) { S.x = [Math.max(whole[0], x[0]), Math.min(whole[1], x[1])]; S.own = true; }
}

// ---------- start ----------
$('#wait').remove();
loadHash(); show();
addEventListener('hashchange', () => { loadHash(); show(); });
document.fonts.ready.then(paint);
})();
