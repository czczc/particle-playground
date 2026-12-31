/* Detector Response: the page. core.js has the physics; this draws it. */
(function () {
  'use strict';
  const X = window.RESPONSE, $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
  const PRESETS = ['137Cs', '60Co', '40K', '214Bi', '208Tl', 'γ 2.6', 'n 2.45'];
  const MANY = 100000, PAIRS = 8000;
  const MARK = '⁰¹²³⁴⁵⁶⁷⁸⁹', esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const pretty = s => /^(γ|n) /.test(s) ? `${s} MeV` : s.replace(/^(\d+)(m\d?)?/, (_, a, m) => a.replace(/\d/g, c => MARK[c]) + (m ? 'ᵐ' + m.slice(1).replace(/\d/g, c => MARK[c]) : ''));
  const fig = (x, n = 3) => String(+x.toPrecision(n));
  const mev = e => e < 0.1 ? `${fig(1e3 * e, 2)} keV` : `${e.toFixed(2)} MeV`;
  const TIMES = [[31557600, 'y'], [86400, 'd'], [3600, 'h'], [60, 'min'], [1, 's'], [1e-3, 'ms'], [1e-6, 'µs'], [1e-9, 'ns'], [1e-12, 'ps']];
  const time = t => { const u = TIMES.find(x => t >= 0.9995 * x[0]) || TIMES.at(-1); return `${fig(t / u[0])} ${u[1]}`; };
  const S = { view: 'sum', src: null, g: null, spec: null, gate: 1e-6, shown: null, pair: null, hist: null, all: null };
  let run = 0;                                               // what is being worked out; an older one stops
  const R = X.mulberry(20261230);

  /* ---------- working in slices, so that the page stays awake ---------- */
  function slices(n, one, each, done) {
    const mine = run; let i = 0;
    (function go() {
      if (mine !== run) return;
      const until = performance.now() + 14;
      while (i < n && performance.now() < until) { one(i); i++; }
      each(i); if (i < n) setTimeout(go); else if (done) done();
    })();
  }

  /* ---------- one event drawn ---------- */
  const KIND = { beta: 'β', electron: 'conversion electron', gamma: 'γ', alpha: 'α', recoil: 'recoils' };
  function shot(inside, wantTwo) {                           // an event that is seen, with its lines
    for (let i = 0, n = wantTwo && S.src.kind === 'neutron' ? 4000 : 400; i < n; i++) {
      const lines = [], h = X.history(S.g, S.src, inside, R, lines), s = X.signals(h, S.gate), two = wantTwo && X.pair(h, S.gate);
      if (two && (S.src.kind !== 'neutron' || h.caught)) return { h, lines, s: two };
      if (s.length && (!wantTwo || i > n - 10)) return { h, lines, s: wantTwo ? s.slice(0, 1) : s };
    }
    return null;
  }
  const split = (ev, d) => d.t - ev.s[0].t > S.gate;         // is this deposit part of a later signal
  function merged(ev, near) {                                // deposits closer than `near` cm of one kind and one signal, as one
    const out = [];
    for (const d of ev.h) { if (!d.e) continue; const late = split(ev, d), q = out.find(n => n.w === d.w && n.late === late && Math.hypot(n.p[0] - d.p[0], n.p[1] - d.p[1], n.p[2] - d.p[2]) < near); if (q) q.e += d.e; else out.push({ p: d.p, e: d.e, w: d.w, late }); }
    return out.sort((a, b) => b.e - a.e);
  }
  function drawLines(ev, x, y) {
    const path = l => 'M' + l.p.map(q => `${x(q).toFixed(1)} ${y(q).toFixed(1)}`).join('L');
    return ev.lines.map(l => `<path class="${l.w === 'neutron' ? 'walk' : 'ray'}${l.air ? ' air' : ''}" d="${path(l)}"/>`).join('');
  }
  function drawDots(list, x, y, most, W, H) {
    let out = ''; const used = [];
    const size = e => Math.max(1.5, 15 * Math.sqrt(e / most));
    for (const d of list) out += `<circle class="dot d-${d.late ? 'late' : d.w}" cx="${x(d.p).toFixed(1)}" cy="${y(d.p).toFixed(1)}" r="${size(d.e).toFixed(1)}"/>`;
    for (const d of list.slice(0, 7)) {
      if (d.e < 0.05 * most) break;
      const text = `${d.w === 'beta' ? 'β ' : d.w === 'alpha' ? 'α ' : ''}${d.e.toFixed(2)}`, w = 8 * text.length, r = size(d.e) + 3;
      const spot = [[x(d.p) + r, 'start'], [x(d.p) - r, 'end']].map(([a, k]) => ({ a, k, l: k === 'start' ? a : a - w, y: y(d.p) + 4 })).find(s => s.l > 2 && s.l + w < W && !used.some(u => u.l < s.l + w && s.l < u.l + u.w && Math.abs(u.y - s.y) < 14));
      if (!spot) continue;
      used.push({ l: spot.l, w, y: spot.y }); out += `<text class="b halo d-${d.late ? 'late' : d.w}" x="${spot.a.toFixed(1)}" y="${spot.y.toFixed(1)}" text-anchor="${spot.k}">${text}</text>`;
    }
    return out;
  }
  const cross = (x, y) => `<path class="axis" d="M${x - 7} ${y}h14m-7 -7v14" style="stroke-width:1.8"/>`;
  function ruler(x, y, scale, width) {                       // a bar of a round length
    const want = 90 / scale, d = Math.pow(10, Math.floor(Math.log10(want))), cm = [5, 2, 1].map(m => m * d).find(v => v <= want) || d;
    return `<path class="axis" d="M${x} ${y}h${cm * scale}m0 -4v8m${-cm * scale} 0v-8"/><text x="${x + cm * scale + 6}" y="${y + 4.5}">${cm >= 100 ? fig(cm / 100) + ' m' : cm < 1 ? fig(10 * cm) + ' mm' : fig(cm) + ' cm'}</text>`;
  }
  function tank(svg, ev, inside) {
    const b = svg.getBoundingClientRect(), W = b.width, H = b.height, g = S.g;
    if (W < 60 || H < 80) return;
    const wide = 2 * X.apart(g) + g.r * 0.12, k = Math.min((H - 50) / (2 * g.h), (W - 230 + (W < 420 ? 140 : 0)) / (2 * g.r + wide)), cx = W / 2 + (W < 420 ? 20 : 55) - wide * k / 2, cy = (H - 22) / 2, x = q => cx + q[0] * k, y = q => cy - q[2] * k;
    let out = `<rect class="tank" x="${cx - g.r * k}" y="${cy - g.h * k}" width="${2 * g.r * k}" height="${2 * g.h * k}"/>${ruler(cx - g.r * k, cy + g.h * k + 14, k)}`;
    if (ev) { const list = merged(ev, 0.012 * g.r); out += drawLines(ev, x, y) + drawDots(list, x, y, Math.max(0.5, ...list.map(d => d.e)), W, H) + cross(x(ev.h.from), y(ev.h.from)); }
    else if (!inside) out += cross(x(X.beside(g)), y(X.beside(g)));
    if (!inside) out += `<text class="b" x="${x(X.beside(g)) + 9}" y="${y(X.beside(g)) + 20}">${esc(pretty(S.src.name).replace(' MeV', ''))}</text>`;
    svg.innerHTML = out;
    svg.setAttribute('aria-label', ev ? `${pretty(S.src.name)} ${inside ? 'inside' : 'outside'}: ${ev.s[0].n} deposits, ${mev(ev.s[0].e)} seen` : 'Nothing is seen');
  }
  const rows = s => Object.entries(s.w).filter(([, e]) => e > 0.0005).sort((a, b) => b[1] - a[1]).map(([w, e]) => `<tr><td><i class="d-${w}"></i>${KIND[w]}${s.raw[w] ? ` <small>${mev(s.raw[w])}, seen as</small>` : ''}</td><td>${mev(e)}</td></tr>`).join('');
  function ledger(at, ev, title, cls) {
    $(at).innerHTML = `<h3 class="${cls}">${title}</h3>` + (!ev ? '<p>Nothing is seen.</p>' : `<table>${rows(ev.s[0])}<tr class="sum"><td>seen together</td><td>${mev(ev.s[0].e)}</td></tr></table>` +
      ev.s.slice(1).filter(s => s.e >= 0.05).slice(0, 2).map(s => `<p><b class="late-h">Then ${mev(s.e)}</b> after ${time(s.t - ev.s[0].t)}</p>`).join(''));
  }

  /* ---------- view 1: inside and outside ---------- */
  function events() {
    S.shown = { in: shot(true), out: shot(false) };
    drawEvents();
  }
  function drawEvents() {
    const { in: a, out: b } = S.shown;
    tank($('#in'), a, true); tank($('#out'), b, false);
    ledger('#led-in', a, 'Inside', 'in-h'); ledger('#led-out', b, 'Outside', 'out-h');
    drawSpectrum();
  }
  function count() {                                         // the spectra
    const top = 1.04 * X.most(S.g, S.src) + 3 * X.spread(S.g, X.most(S.g, S.src));
    const bins = S.g.sigma < 0.5 ? 1500 : 300, H = S.hist = { top, bins, n: 0, a: new Float64Array(bins), b: new Float64Array(bins) };
    const E = Ends();
    const add = (h, inside) => { const all = X.history(S.g, S.src, inside, R); if (inside) ended(E, all.caught); for (const s of X.signals(all, S.gate)) { const i = Math.floor(X.blurred(S.g, s.e, R) / top * bins); if (i >= 0 && i < bins) h[i]++; } };
    let last = 0;
    slices(MANY, () => { add(H.a, true); add(H.b, false); H.n++; }, i => { if (i === MANY || performance.now() - last > 150) { last = performance.now(); drawSpectrum(); fate(E, H.n); } });
  }
  // the neutrons captured inside: how many, by what, and how far from the start, how late and after how many collisions
  const Ends = () => ({ caught: 0, by: new Map(), far: [], t: [], n: [] });
  function ended(E, c) {
    if (!c) return;
    E.caught++; const who = c.iso.a + c.iso.sym; E.by.set(who, (E.by.get(who) || 0) + 1);
    if (E.far.length < 20000) { E.far.push(c.far); E.t.push(c.t); E.n.push(c.n); }
  }
  const middle = a => a.slice().sort((p, q) => p - q)[a.length >> 1], cm = d => d < 1 ? `${fig(10 * d, 2)} mm` : d < 100 ? `${fig(d, 2)} cm` : `${fig(d / 100, 2)} m`;
  function fate(E, n) {
    const at = $(S.view === 'sum' ? '#fate' : '#fate-pair');
    at.hidden = S.src.kind !== 'neutron'; if (at.hidden) return;
    const share = E.caught / n, pc = v => v > 0 && v < 0.001 ? 'under 0.1%' : `${fig(100 * v, v < 0.1 ? 1 : 2)}%`;
    const by = [...E.by].sort((a, b) => b[1] - a[1]).slice(0, 2).map(([w, k]) => `${pretty(w)} ${pc(k / E.caught)}`).join(', ');
    at.innerHTML = `<table><tr><td>captured <small>${by}</small></td><td>${pc(share)}</td></tr>` + (E.caught < 10 ? '' : `<tr><td>median distance, time</td><td>${cm(middle(E.far))}, ${time(+middle(E.t).toPrecision(2))}</td></tr><tr><td>median collisions</td><td>${middle(E.n)}</td></tr>`) + '</table>';
  }
  // for a neutron in argon, whose cross section is used
  function argon() {
    for (const p of $$('.argon')) p.hidden = S.src.kind !== 'neutron' || S.spec.id !== 'lar';
    for (const b of $$('.argon button')) b.setAttribute('aria-pressed', (b.value === 'artie') === !!S.spec.artie);
  }
  // to the pages of the source and of the daughters that decay in the detector; an isomer is on its nuclide's page
  function pages() {
    const at = new Map((S.src.nodes || []).map(n => { const [, a, sym] = /^(\d+)(?:m\d?)?([A-Z][a-z]?)$/.exec(n.name); return [`${sym}-${a}`, a + sym]; }));
    for (const p of $$('.pages')) { p.hidden = !at.size; p.innerHTML = `Nuclide page${at.size > 1 ? 's' : ''} ${[...at].map(([slug, name]) => `<a href="../nuclide/${slug}">${pretty(name)}</a>`).join(' ')}`; }
  }
  let axes = null;
  function drawSpectrum() {
    const H = S.hist; if (!H || S.view !== 'sum') return;
    const svg = $('#spec'), r = svg.getBoundingClientRect(), W = r.width, T = 8, B = r.height - 36, L = 50, log = $('#ylog').checked, w = H.top / H.bins, per = h => Array.from(h, v => v / Math.max(1, H.n) / w);
    const a = per(H.a), b = per(H.b), max = Math.max(...a, ...b, 1e-9), lo = Math.max(1 / Math.max(H.n, 1) / w * 0.8, max / 1e5);
    const x = e => L + e / H.top * (W - L - 6), y = log ? v => B - (Math.log(Math.max(v, lo)) - Math.log(lo)) / (Math.log(1.6 * max) - Math.log(lo)) * (B - T) : v => B - v / (1.08 * max) * (B - T);
    let out = '';
    const step = [0.05, 0.1, 0.2, 0.5, 1, 2, 5].find(s => H.top / s <= 9) || 5;
    for (let e = 0; e <= H.top; e += step) out += `<path class="grid" d="M${x(e)} ${T}V${B}"/><text x="${x(e)}" y="${B + 16}" text-anchor="middle">${fig(e)}</text>`;
    if (log) for (let d = Math.ceil(Math.log10(lo)); d <= Math.log10(1.6 * max); d++) out += `<path class="grid" d="M${L} ${y(10 ** d)}H${W - 6}"/><text x="${L - 6}" y="${y(10 ** d) + 4}" text-anchor="end">${d < -3 ? `10${String(d).replace('-', '⁻').replace(/\d/g, c => MARK[c])}` : fig(10 ** d)}</text>`;
    else { const s = max / 3, d = 10 ** Math.floor(Math.log10(s)), g = [1, 2, 5, 10].map(m => m * d).find(v => v >= s); for (let v = 0; v <= 1.05 * max; v += g) out += `<path class="grid" d="M${L} ${y(v)}H${W - 6}"/><text x="${L - 6}" y="${y(v) + 4}" text-anchor="end">${fig(v)}</text>`; }
    const line = h => h.map((v, i) => `${i ? 'L' : 'M'}${x(i * w).toFixed(1)} ${y(v).toFixed(1)}H${x((i + 1) * w).toFixed(1)}`).join('');
    out += `<path class="f-in" d="${line(a)}V${B}H${x(0)}Z"/><path class="c-in" d="${line(a)}"/><path class="c-out" d="${line(b)}"/><path class="axis" d="M${L} ${B}H${W - 6}"/><text class="b" x="${(L + W) / 2}" y="${B + 32}" text-anchor="middle">MeV</text>`;
    const marks = [['in', S.shown.in], ['out', S.shown.out]].filter(m => m[1]).map(([c, ev]) => ({ c, e: ev.s[0].e })), close = marks.length === 2 && marks[1].e < marks[0].e;
    marks.forEach((m, i) => { const left = i === 0 ? !close : close, near = x(m.e) - L < 110 ? false : W - x(m.e) < 120 ? true : left; out += `<path class="c-${m.c} mark" d="M${x(m.e)} ${T}V${B}"/><text class="b halo" style="fill:var(--${m.c})" x="${x(m.e) + (near ? -7 : 7)}" y="${T + 13 + (i ? 17 : 0)}" text-anchor="${near ? 'end' : 'start'}">this one ${m.e.toFixed(2)}</text>`; });
    svg.innerHTML = out + '<path class="cross"/>';
    axes = { L, W, T, B, w, a, b, bins: H.bins };
  }
  $('#spec').addEventListener('pointermove', e => {
    if (!axes) return;
    const px = e.clientX - $('#spec').getBoundingClientRect().left, i = Math.floor((px - axes.L) / (axes.W - axes.L - 6) * axes.bins);
    if (i < 0 || i >= axes.bins) return;
    $('#spec .cross').setAttribute('d', `M${px} ${axes.T}V${axes.B}`);
    const above = h => h.slice(i).reduce((s, v) => s + v, 0) * axes.w;
    $('#read').innerHTML = `${((i + 0.5) * axes.w).toFixed(2)} MeV. Above it, <b class="in-h">${fig(100 * above(axes.a), 3)}%</b> inside and <b class="out-h">${fig(100 * above(axes.b), 3)}%</b> outside`;
  });
  $('#spec').addEventListener('pointerleave', () => { $('#read').textContent = ''; $('#spec .cross')?.setAttribute('d', ''); });
  $('#ylog').addEventListener('change', drawSpectrum);

  /* ---------- view 2: first and second ---------- */
  function onePair() { S.pair = shot(true, true); drawPair(); }
  function drawPair() {
    const svg = $('#one'), ev = S.pair, b = svg.getBoundingClientRect(), W = b.width, H = b.height;
    if (W < 60 || H < 80) return;
    if (!ev) { svg.innerHTML = ''; $('#led-pair').innerHTML = '<p>Nothing is seen.</p>'; $('#one-say').textContent = ''; return; }
    const list = merged(ev, 0.4), pts = [ev.h.from, ...list.filter(d => d.e > 0.002).map(d => d.p)], lo = c => Math.min(...pts.map(p => p[c])), hi = c => Math.max(...pts.map(p => p[c]));
    const k = Math.min((W - 190) / Math.max(1, hi(0) - lo(0)), (H - 116) / Math.max(1, hi(2) - lo(2)), 60), mx = (lo(0) + hi(0)) / 2, mz = (lo(2) + hi(2)) / 2, x = q => W / 2 + 20 + (q[0] - mx) * k, y = q => H / 2 + (q[2] - mz) * -k + 4;
    let out = drawLines(ev, x, y) + drawDots(list, x, y, Math.max(0.5, ...list.map(d => d.e)), W, H) + cross(x(ev.h.from), y(ev.h.from)) + ruler(24, H - 16, k);
    if (ev.h.caught) out += `<path d="M${x(ev.h.caught.p) - 5} ${y(ev.h.caught.p) - 5}l10 10m0 -10l-10 10" stroke="var(--late)" stroke-width="2.4"/>`;
    svg.innerHTML = out;
    svg.setAttribute('aria-label', `One ${pretty(S.src.name)}: ${ev.s.map(s => mev(s.e)).join(', then ')}`);
    const c = ev.h.caught; $('#one-say').textContent = c ? `captured by ${pretty(c.iso.a + c.iso.sym)} ${cm(c.far)} away after ${c.n} collisions` : '';
    const later = ev.s[1];
    $('#led-pair').innerHTML = `<h3 class="in-h">First</h3><table>${rows(ev.s[0])}<tr class="sum"><td>seen together</td><td>${mev(ev.s[0].e)}</td></tr></table>` +
      (later ? `<h3 class="late-h">Second <small>after ${time(later.t - ev.s[0].t)}</small></h3><table>${rows(later).replace(/class="d-\w+"/g, 'class="d-late"')}<tr class="sum"><td>seen together</td><td>${mev(later.e)}</td></tr></table>` : '<p>No second signal.</p>');
  }
  // the source's events, kept as [time, energy] so that the gate can move over them
  function pairs() {
    const A = S.all = { ev: [], delay: [] }, E = Ends();
    let last = 0;
    slices(PAIRS, () => {
      const all = X.history(S.g, S.src, true, R), h = all.filter(d => d.e), first = h.length ? Math.min(...h.map(d => d.t)) : 0;
      A.ev.push(Array.from(h, d => ({ t: d.t, e: d.e, w: d.w })));
      ended(E, all.caught);
      const next = S.src.kind === 'neutron' ? all.caught && all.caught.t : X.pair(h, 1e-9)?.[1].t;
      if (next) A.delay.push(Math.max(1e-12, next - first));
    }, i => { if (i === PAIRS || performance.now() - last > 300) { last = performance.now(); drawTimes(); drawCloud(); fate(E, A.ev.length); } });
  }
  const TX = { lo: -9, hi: 4, per: 5 };                      // powers of ten of seconds, and bars in each
  let times0 = null;
  function drawTimes() {
    if (S.view !== 'pair' || !S.all) return;
    const svg = $('#times'), r = svg.getBoundingClientRect(), W = r.width, H = r.height, L = 50, T = 24, B = H - 24, x = p => L + (p - TX.lo) / (TX.hi - TX.lo) * (W - L - 8), gate = Math.log10(S.gate), gx = x(gate);
    if (H < 80) return;
    times0 = { L, W };
    const { ev, delay } = S.all, n = ev.length, f = new Array((TX.hi - TX.lo) * TX.per).fill(0);
    for (const t of delay) { const i = Math.floor((Math.log10(t) - TX.lo) * TX.per); if (i >= 0 && i < f.length) f[i] += 100 / n; }
    const max = Math.max(...f, 0.01) * 1.12, y = v => B - v / max * (B - T), step = [0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50].find(s => max / s <= 4.5) || 50;
    let out = `<rect class="together" x="${L}" y="${T}" width="${Math.max(0, gx - L)}" height="${B - T}"/>`;
    for (let p = TX.lo; p <= TX.hi; p++) out += `<path class="grid" d="M${x(p)} ${T}V${B}"/>${W < 700 && p % 2 ? '' : `<text x="${x(p)}" y="${B + 17}" text-anchor="middle">${p > 2 ? `10${MARK[p]} s` : p === 2 ? '100 s' : time(10 ** p)}</text>`}`;
    if (delay.length) for (let v = 0; v < max; v += step) out += `<path class="grid" d="M${L} ${y(v)}H${W - 8}"/><text x="${L - 6}" y="${y(v) + 4}" text-anchor="end">${fig(v)}%</text>`;
    f.forEach((v, i) => {                                    // a bar the gate cuts has both colours
      if (!v) return;
      const a = TX.lo + i / TX.per, b = a + 1 / TX.per, c = Math.min(b, Math.max(a, gate)), bar = (from, to, w) => to > from ? `<rect class="${w}" x="${x(from).toFixed(1)}" y="${y(v).toFixed(1)}" width="${(x(to) - x(from)).toFixed(1)}" height="${(B - y(v)).toFixed(1)}"/>` : '';
      out += bar(a, c, 'bar-in') + bar(c, b, 'bar-late');
    });
    const as = v => v > 0 && v < 0.01 ? 'under 1%' : v < 1 && v > 0.99 ? 'over 99%' : `${Math.round(100 * v)}%`, within = delay.filter(t => t <= S.gate).length / Math.max(1, delay.length), some = delay.length > 20;
    out += `<path class="axis" d="M${L} ${B}H${W - 8}"/><g class="grab"><rect x="${gx - 13}" y="0" width="26" height="${B}"/><path class="gateline" d="M${gx} 11V${B}"/><circle class="knob" cx="${gx}" cy="11" r="7"/></g>`;
    out += `<text class="b in-h" x="${gx - 13}" y="15" text-anchor="end">${gx < 170 ? '' : some ? `${as(within)} seen as one` : 'seen as one'}</text><text class="b late-h" x="${gx + 13}" y="15">${W - gx < 130 ? '' : some ? `${as(1 - within)} seen apart` : 'seen apart'}</text>`;
    svg.innerHTML = out;
    svg.setAttribute('aria-label', `${pretty(S.src.name)}: ${delay.length ? `${as(within)} of the second signals come within ${time(S.gate)}` : 'no second signal'}`);
    $('#times-say').textContent = n < 100 ? '' : delay.length ? `${as(delay.length / n)} of the events inside have a second` : `${pretty(S.src.name)} has no second signal`;
  }
  function drawCloud() {
    if (S.view !== 'pair' || !S.all) return;
    const svg = $('#cloud'), r = svg.getBoundingClientRect(), W = r.width, H = r.height, L = 50, T = 42, B = H - 42;
    if (H < 120) return;
    const p = S.all.ev.map((ev, i) => { const s = X.pair(ev, S.gate); return s && [X.blurred(S.g, s[0].e, X.mulberry(i + 1)), X.blurred(S.g, s[1].e, X.mulberry(i + 7777))]; }).filter(Boolean);
    const far = c => { const v = p.map(q => q[c]).sort((a, b) => a - b); return Math.max(0.5, 1.12 * (v[Math.floor(0.997 * (v.length - 1))] || 1)); }, mx = far(0), my = far(1), x = v => L + v / mx * (W - L - 16), y = v => B - v / my * (B - T);
    let out = '';
    const step = m => [0.1, 0.2, 0.5, 1, 2, 5].find(s => m / s <= 6) || 5;
    for (let v = 0; v <= mx; v += step(mx)) out += `<path class="grid" d="M${x(v)} ${T}V${B}"/><text x="${x(v)}" y="${B + 16}" text-anchor="middle">${fig(v)}</text>`;
    for (let v = 0; v <= my; v += step(my)) out += `<path class="grid" d="M${L} ${y(v)}H${W - 16}"/><text x="${L - 6}" y="${y(v) + 4}" text-anchor="end">${fig(v)}</text>`;
    const inside = p.filter(q => q[0] < mx && q[1] < my);
    out += `<g class="d-late" fill-opacity="${inside.length > 2000 ? 0.35 : 0.65}">${inside.map(q => `<circle cx="${x(q[0]).toFixed(1)}" cy="${y(q[1]).toFixed(1)}" r="1.5"/>`).join('')}</g>`;
    if (!p.length && S.all.ev.length > 100) out += `<text class="b halo" x="${(L + W) / 2}" y="${(T + B) / 2}" text-anchor="middle">${S.all.delay.length ? 'All seen as one signal' : 'No second signal'}</text>`;
    svg.innerHTML = out + `<path class="axis" d="M${L} ${T}V${B}H${W - 16}"/><text class="b" x="${(L + W) / 2}" y="${H - 8}" text-anchor="middle">first, MeV</text><text class="b" transform="translate(14 ${(T + B) / 2}) rotate(-90)" text-anchor="middle">second, MeV</text>`;
  }
  $('#times').addEventListener('pointerdown', e => {
    if (!e.target.closest('.grab')) return;
    e.preventDefault(); $('#times').setPointerCapture(e.pointerId);
    const move = q => { const px = q.clientX - $('#times').getBoundingClientRect().left, p = TX.lo + (px - times0.L) / (times0.W - times0.L - 8) * (TX.hi - TX.lo); gate(Math.round(10 * Math.min(3, Math.max(-9, p))) / 10); };
    const up = () => { $('#times').removeEventListener('pointermove', move); regate(); };
    $('#times').addEventListener('pointermove', move); $('#times').addEventListener('lostpointercapture', up, { once: true });
  });

  /* ---------- what is set ---------- */
  function gate(p) {
    S.gate = 10 ** p; $('#gate').value = p; $('#gate-out').textContent = time(S.gate); $('#gate').setAttribute('aria-valuetext', time(S.gate));
    if (S.view === 'pair') { drawTimes(); drawCloud(); }
  }
  function regate() { if (S.view === 'sum') { ++run; events(); count(); } else onePair(); address(); }
  function say() {
    const s = S.src, only = s.kind === 'decay' && s.nodes[0].modes.every(m => m.mode === 'a');
    $('#in-say').textContent = s.kind === 'neutron' ? 'Recoils first, then the γ rays of its capture.' : s.kind === 'gamma' ? 'The γ ray starts in the detector.' : only ? 'The α is seen with its γ rays.' : 'The β and the γ rays are seen together.';
    $('#out-say').textContent = s.kind === 'neutron' ? 'Some neutrons get in.' : 'Only γ rays get in.';
  }
  function show() {
    $('#sum').hidden = S.view !== 'sum'; $('#pair').hidden = S.view !== 'pair';
    for (const b of $$('#views button')) b.setAttribute('aria-pressed', b.dataset.v === S.view);
    for (const b of $$('#presets button')) b.setAttribute('aria-pressed', b.dataset.n === S.src.name);
    $('#q').value = S.src.name; document.title = `${pretty(S.src.name)} in ${X.DETECTORS.find(d => d.id === S.spec.id).name.toLowerCase().replace('nai', 'NaI')}`;
    ++run; say(); argon(); pages(); address(); $('#fate').hidden = $('#fate-pair').hidden = true;
    if (S.view === 'sum') { S.hist = null; events(); count(); } else { S.all = null; onePair(); pairs(); }
  }
  let asked = 0;
  async function choose(name) {
    const mine = ++asked, note = $('#q-note');
    note.textContent = '';
    try { const src = await X.source(name); if (mine !== asked) return false; S.src = src; show(); return true; } catch (e) { if (mine === asked) note.textContent = e.message; return false; }
  }
  async function build(spec) {
    const mine = ++asked;
    $('#wait').textContent = S.g ? '' : 'Loading the cross sections…';
    try { const g = await X.detector(spec); if (mine !== asked) return; S.g = g; S.spec = spec; $('#wait').textContent = ''; return true; } catch (e) { $('#wait').textContent = `${e.message}`; }
  }
  const fields = () => { $('#apart').textContent = +X.apart(S.g).toFixed(1); $('#det').value = S.spec.id; $('#wide').value = S.spec.d; $('#high').value = S.spec.h; $('#sigma').value = S.spec.sigma; };
  function address() {
    const d = X.DETECTORS.find(x => x.id === S.spec.id), q = new URLSearchParams({ s: S.src.name.replace('γ', 'gamma').replace(/^n /, 'neutron ') });
    if (S.spec.id !== 'lar') q.set('d', S.spec.id);
    for (const k of ['d', 'h', 'sigma']) if (S.spec[k] !== d[k]) q.set({ d: 'wide', h: 'high', sigma: 'sigma' }[k], S.spec[k]);
    if (Math.abs(Math.log10(S.gate) + 6) > 0.04) q.set('gate', Math.log10(S.gate).toFixed(1));
    if (S.spec.artie) q.set('xs', 'artie');
    if (S.view !== 'sum') q.set('v', S.view);
    history.replaceState(null, '', '#' + q);
  }
  async function open() {
    const q = new URLSearchParams(location.hash.slice(1)), d = X.DETECTORS.find(x => x.id === q.get('d')) || X.DETECTORS[0], num = (k, or, lo, hi) => { const v = parseFloat(q.get(k)); return v >= lo && v <= hi ? v : or; };
    S.view = q.get('v') === 'pair' ? 'pair' : 'sum';
    if (!await build({ ...d, d: num('wide', d.d, 1, 10000), h: num('high', d.h, 1, 10000), sigma: num('sigma', d.sigma, 0.01, 50), artie: d.id === 'lar' && q.get('xs') === 'artie' })) return;
    fields(); gate(num('gate', -6, -9, 3));
    if (!await choose(q.get('s') || '214Bi') && !S.src) await choose('214Bi');
  }

  $('#det').append(...X.DETECTORS.map(d => new Option(d.name, d.id)));
  $('#presets').append(...PRESETS.map(n => { const b = document.createElement('button'); b.type = 'button'; b.dataset.n = n; b.textContent = pretty(n).replace(' MeV', ''); b.addEventListener('click', () => choose(n)); return b; }));
    $('#source').addEventListener('submit', e => { e.preventDefault(); choose($('#q').value); });
  $('#source').suggestions = items => items.slice(0, 8).map(x => ({ label: x.name || x.label, note: x.note || '', pick: () => choose(x.slug || x.label) }));
  $('#det').addEventListener('change', async e => { if (await build({ ...X.DETECTORS.find(d => d.id === e.target.value) })) { fields(); show(); } });
  for (const [id, k] of [['#wide', 'd'], ['#high', 'h'], ['#sigma', 'sigma']]) $(id).addEventListener('change', async e => { const v = parseFloat(e.target.value); if (!e.target.checkValidity() || !(v > 0)) { e.target.value = S.spec[k]; return; } if (await build({ ...S.spec, [k]: v })) { fields(); show(); } });
  $('#gate').addEventListener('input', e => gate(+e.target.value)); $('#gate').addEventListener('change', regate);
  for (const b of $$('.argon button')) b.addEventListener('click', async () => { if (await build({ ...S.spec, artie: b.value === 'artie' })) show(); });
  $('#views').addEventListener('click', e => { const b = e.target.closest('button'); if (b && S.src) { S.view = b.dataset.v; show(); } });
  for (const b of $$('.next')) b.addEventListener('click', () => S.view === 'sum' ? events() : onePair());
  let sized = 0;
  addEventListener('resize', () => { cancelAnimationFrame(sized); sized = requestAnimationFrame(() => { if (!S.src) return; if (S.view === 'sum') drawEvents(); else { drawPair(); drawTimes(); drawCloud(); } }); });
  addEventListener('hashchange', open);
  window.DETECTOR_APP = { S, X, choose, gate, regate };
  open();
})();
