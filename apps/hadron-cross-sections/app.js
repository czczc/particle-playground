/* Hadron Cross Sections: the page. What is worked out is core.js (window.HXS); this file asks, draws and writes.
   The chart is every measured point of the beams and the target chosen, and on a nucleus the cross sections
   core.js calculates, as dashed curves. The wall above it paints, for the measurements nearest the chart's
   crosshair, each cross section as a disc of that area, and a calculated one as a dotted ring. */
(function () {
  'use strict';
  const X = window.HXS, $ = s => document.querySelector(s), NS = 'http://www.w3.org/2000/svg';
  // a colour for each beam, in a fixed order (style.css has them); the neutron is the ink
  const COLOUR = { 'pi+': 1, 'pi-': 2, 'K+': 3, 'K-': 4, p: 5, pbar: 6, n: 0, Lambda: 7, 'Sigma-': 8 };
  // marks for each thing counted, [shape, hollow]: where a target has it under several of the papers' words, or
  // several channels, they take the marks in turn
  const MARKS = { total: [['circle', false], ['square', false]], elastic: [['circle', true]], inelastic: [['up', false], ['down', false], ['diamond', false]],
    part: [['diamond', true], ['square', true], ['down', true], ['cross', true]] };
  const KIND = { total: 'total', elastic: 'elastic', inelastic: 'inelastic', part: 'one channel of the inelastic' };
  const LIQUID = { hydrogen_liquid: 'liquid hydrogen', deuterium_liquid: 'liquid deuterium', helium_liquid: 'liquid helium', oxygen_liquid: 'liquid oxygen', argon_liquid: 'liquid argon', carbon_graphite_C: 'graphite' };
  const AXIS = { p: ['beam momentum', 'GeV/c'], T: ['kinetic energy', 'GeV'], w: ['centre-of-mass energy √s', 'GeV'] };
  const WITHIN = 1.1;           // a measurement counts as "at" the crosshair within this factor of it
  const LISTED = 600;           // rows of the table of points at most
  const L = 58, R = 14, T = 12, B = 44;
  const state = { target: 'p', want: new Set(['pi+', 'pi-']), asked: new Set(['pi+', 'pi-']), kinds: new Set(X.KINDS), fit: true, axis: 'p', xlog: true, ylog: true, zoom: null, pick: null };
  let drawn = null;             // what the chart shows now: {list, x, y, full, sx, sy, px, py, points, W, H}

  // ---- words and numbers ----

  const el = (tag, attrs = {}, ...kids) => {
    const node = attrs.svg ? document.createElementNS(NS, tag) : document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) if (k !== 'svg' && v !== null && v !== false && v !== undefined) node.setAttribute(k, v);
    node.append(...kids);
    return node;
  };
  const g = (tag, attrs, ...kids) => el(tag, { ...attrs, svg: true }, ...kids);
  const sup = n => String(n).replace(/[-0-9]/g, c => '⁻⁰¹²³⁴⁵⁶⁷⁸⁹'['-0123456789'.indexOf(c)]);
  function fig(x, n = 4) {
    if (x === null || !Number.isFinite(x)) return '–';
    if (x === 0) return '0';
    const a = Math.abs(x);
    if (a >= 1e5 || a < 1e-3) { const [m, e] = x.toExponential(n - 1).split('e'); return `${+m}×10${sup(+e)}`; }
    return String(+x.toPrecision(n));
  }
  // a momentum or an energy in GeV, in the unit that reads best
  function gev(v, per = '', n = 4) {
    const [div, unit] = v >= 1e6 ? [1, 'GeV'] : v >= 1e3 ? [1e3, 'TeV'] : v >= 1 ? [1, 'GeV'] : [1e-3, 'MeV'];
    return `${fig(v / div, n)} ${unit}${per}`;
  }
  const length = cm => cm >= 1e5 ? `${fig(cm / 1e5, 3)} km` : cm >= 100 ? `${fig(cm / 100, 3)} m` : `${fig(cm, 3)} cm`;
  const millibarn = mb => mb >= 1000 ? `${fig(mb / 1000, 4)} b` : `${fig(mb, 4)} mb`;
  const label = beam => X.beams[beam].label;
  const named = s => `${label(s.beam)} ${s.word}`;
  const list = words => words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`;
  const target = () => X.target(state.target);
  const nucleon = () => state.target in X.nucleons;
  const onWhat = () => { const t = target(); return t.z && state.target !== 'p' && state.target !== 'd' ? `${t.name}` : `a ${t.name}`; };
  const stuff = () => { const t = target(); return t.material ? LIQUID[t.material] || t.name : null; };
  // a measurement with its errors, all to the decimals that give the smallest error two figures
  function measured(q) {
    const parts = q.stat && q.syst ? [[...q.stat, ' (stat)'], [...q.syst, ' (syst)']] : [[q.up, q.dn, '']];
    const least = Math.min(...parts.flatMap(e => [e[0], e[1]]).filter(e => e > 0));
    if (!Number.isFinite(least)) return fig(q.s, 4);
    const places = Math.min(8, Math.max(0, 1 - Math.floor(Math.log10(least)))), f = v => v.toFixed(places);
    return f(q.s) + parts.map(([up, dn, what]) => (f(up) === f(dn) ? ` ± ${f(up)}` : ` +${f(up)} −${f(dn)}`) + what).join('');
  }

  // ---- marks ----

  function shape(name, x, y, r) {
    const f = v => v.toFixed(1);
    switch (name) {
      case 'circle': return `M${f(x - r)} ${f(y)}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`;
      case 'up': return `M${f(x)} ${f(y - 1.25 * r)}L${f(x + 1.15 * r)} ${f(y + 0.85 * r)}L${f(x - 1.15 * r)} ${f(y + 0.85 * r)}Z`;
      case 'down': return `M${f(x)} ${f(y + 1.25 * r)}L${f(x + 1.15 * r)} ${f(y - 0.85 * r)}L${f(x - 1.15 * r)} ${f(y - 0.85 * r)}Z`;
      case 'diamond': return `M${f(x)} ${f(y - 1.35 * r)}L${f(x + 1.35 * r)} ${f(y)}L${f(x)} ${f(y + 1.35 * r)}L${f(x - 1.35 * r)} ${f(y)}Z`;
      case 'square': return `M${f(x - r)} ${f(y - r)}h${2 * r}v${2 * r}h${-2 * r}Z`;
      default: return `M${f(x - r)} ${f(y - r)}L${f(x + r)} ${f(y + r)}M${f(x - r)} ${f(y + r)}L${f(x + r)} ${f(y - r)}`;
    }
  }
  // how a series looks: its beam's colour, and the mark of what it counts
  // a calculated one is a dashed line instead, long dashes for the total and dots for the inelastic
  function look(s, all) {
    if (s.calc) return { colour: COLOUR[s.beam], line: s.kind };
    const words = [...new Set(all.filter(a => a.kind === s.kind && !a.calc).map(a => a.word))], marks = MARKS[s.kind];
    const [mark, hollow] = marks[words.indexOf(s.word) % marks.length];
    return { colour: COLOUR[s.beam], mark, hollow };
  }
  const sample = k => k.line
    ? g('svg', { class: 'line', viewBox: '0 0 30 16', 'aria-hidden': 'true' }, g('line', { class: `calc ${k.line} c${k.colour}`, x1: 1, x2: 29, y1: 8, y2: 8 }))
    : g('svg', { viewBox: '0 0 16 16', 'aria-hidden': 'true' },
      g('path', { class: `marks c${k.colour} ${k.hollow ? 'hollow' : `f${k.colour}`}`, d: shape(k.mark, 8, 8, 4.6), 'stroke-width': 1.5 }));

  // ---- what is shown ----

  let all = [];                 // every series of the target: the measured ones, then on a nucleus the calculated ones
  const shown = () => all.filter(s => beams().has(s.beam) && state.kinds.has(s.kind) && (!s.calc || state.fit));
  function beams() {            // the beams ticked that the target has; all it has, if none of those ticked is among them
    const has = new Set(all.map(s => s.beam)), mine = [...state.want].filter(b => has.has(b));
    return new Set(mine.length || state.want.size === 0 ? mine : has);
  }

  // ---- axes ----

  const step125 = raw => { const p = 10 ** Math.floor(Math.log10(raw)), m = raw / p; return (m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10) * p; };
  const scale = (log, lo, hi) => log
    ? { f: v => Math.log(v / lo) / Math.log(hi / lo), inv: f => lo * (hi / lo) ** f }
    : { f: v => (v - lo) / (hi - lo), inv: f => lo + f * (hi - lo) };
  function linearTicks(lo, hi, about = 6) {
    const step = step125((hi - lo) / about), out = [];
    for (let v = Math.ceil(lo / step - 1e-9) * step; v <= hi + step * 1e-9; v += step) out.push(Math.abs(v) < step * 1e-9 ? 0 : +v.toPrecision(12));
    return out;
  }
  function ticks(lo, hi, log, room) {
    if (!log) return linearTicks(lo, hi, room);
    const out = [], decades = Math.log10(hi / lo), every = Math.max(1, Math.ceil(decades / room));
    for (let e = Math.floor(Math.log10(lo) - 1e-9); 10 ** e <= hi * 1.0001; e++)
      for (const m of decades <= 3.01 ? [1, 2, 5] : [1]) { const v = +(10 ** e * m).toPrecision(12); if (v >= lo * 0.9999 && v <= hi * 1.0001 && (decades <= 3.01 || e % every === 0)) out.push(v); }
    return out.length >= 2 ? out : linearTicks(lo, hi, room);
  }
  function bounds(lo, hi, log) {            // a little room around what is drawn
    if (!(hi > lo)) return log ? [lo / 1.3, hi * 1.3] : [lo - Math.abs(lo) * 0.2 - 1e-9, hi + Math.abs(hi) * 0.2 + 1e-9];
    if (log) { const pad = (hi / lo) ** 0.04; return [lo / pad, hi * pad]; }
    const pad = (hi - lo) * 0.04;
    return [lo - pad, hi + pad];
  }

  // ---- the chart ----

  const svg = $('#plot');
  function draw() {
    const visible = shown(), [what, unit] = AXIS[state.axis];
    const W = Math.max(320, Math.round(svg.parentElement.clientWidth)), H = Math.round(Math.min(500, Math.max(300, W * 0.56)));
    svg.replaceChildren();
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    $('#legend').replaceChildren();
    $('#whole').hidden = !state.zoom;
    drawn = null;
    const who = [...new Set(visible.map(s => s.beam))].map(label);
    $('#caption').textContent = visible.length ? `Cross sections of ${list(who)} on ${onWhat()}, in millibarns, against the ${what}${visible.some(s => s.calc) ? '; the dashed curves are calculated, not measured' : ''}` : 'Tick a beam, and something to count, to draw its measurements.';
    if (!visible.length) { state.pick = null; read(); numbers(); return; }

    for (const s of visible) {
      const to = X.across(state.axis, s.beam, state.target).to;
      s.to = to; s.look = look(s, all);
      for (const q of s.points) { q.x = to(q.p); q.xlo = to(q.lo); q.xhi = to(q.hi); }
    }
    const xs = visible.flatMap(s => s.points.map(q => q.x));
    const full = bounds(Math.min(...xs), Math.max(...xs), state.xlog);
    if (!state.xlog) full[0] = Math.max(0, full[0]);
    const x = state.zoom ? [Math.max(full[0], state.zoom[0]), Math.min(full[1], state.zoom[1])] : full;
    const inside = visible.flatMap(s => s.points.filter(q => q.x >= x[0] && q.x <= x[1]).map(q => ({ q, s })));
    if (!inside.length) { $('#caption').textContent += '. No measurement in this part of the chart.'; state.pick = null; read(); numbers(); return; }
    // up the chart: the points and their error bars, a bar counting for no more than a factor of two from its point
    const y = bounds(Math.min(...inside.map(i => Math.max(i.q.s - i.q.dn, i.q.s / 2))), Math.max(...inside.map(i => Math.min(i.q.s + i.q.up, i.q.s * 2))), state.ylog);
    if (!state.ylog) y[0] = Math.max(0, y[0]);
    const sx = scale(state.xlog, x[0], x[1]), sy = scale(state.ylog, y[0], y[1]);
    const px = v => L + (W - L - R) * sx.f(v), py = v => H - B - (H - T - B) * sy.f(v);
    for (const i of inside) { i.X = px(i.q.x); i.Y = py(i.q.s); }
    inside.sort((a, b) => a.q.x - b.q.x);
    drawn = { list: visible, x, y, full, sx, sy, px, py, points: inside, W, H };

    const grid = g('g', {}), text = g('g', { 'aria-hidden': 'true' });
    for (const v of ticks(y[0], y[1], state.ylog, 6)) {
      grid.append(g('line', { class: 'grid', x1: L, x2: W - R, y1: py(v), y2: py(v) }));
      text.append(g('text', { x: L - 8, y: py(v) + 4, 'text-anchor': 'end' }, fig(v, 3)));
    }
    let last = -Infinity;
    for (const v of ticks(x[0], x[1], state.xlog, W / 90)) {
      grid.append(g('line', { class: 'grid', x1: px(v), x2: px(v), y1: T, y2: H - B }));
      const words = fig(v, 3), half = words.length * 3.6;
      if (px(v) - half < last + 8) continue;               // a label that would run into the one before is left out
      last = px(v) + half;
      text.append(g('text', { x: px(v), y: H - B + 18, 'text-anchor': px(v) > W - R - 24 ? 'end' : px(v) < L + 16 ? 'start' : 'middle' }, words));
    }
    text.append(g('text', { x: (L + W - R) / 2, y: H - 6, 'text-anchor': 'middle' }, `${what}, ${unit}`));
    text.append(g('text', { x: 13, y: (T + H - B) / 2, 'text-anchor': 'middle', transform: `rotate(-90 13 ${(T + H - B) / 2})` }, 'cross section, mb'));
    svg.append(g('defs', {}, g('clipPath', { id: 'inside' }, g('rect', { x: L, y: T, width: W - L - R, height: H - T - B }))),
      grid, g('rect', { class: 'frame', x: L, y: T, width: W - L - R, height: H - T - B }), text);

    const plot = g('g', { 'clip-path': 'url(#inside)' });
    let fitted = false;
    for (const s of visible) {
      const F = state.fit && s.kind === 'total' && nucleon() ? X.fit(s.beam, state.target) : null;
      if (!F) continue;
      const a = Math.max(s.to(F.from), x[0]), b = x[1], from = X.across(state.axis, s.beam, state.target).from;
      if (b <= a) continue;
      const fa = sx.f(a), fb = sx.f(b), d = [];
      for (let i = 0; i <= 120; i++) { const v = sx.inv(fa + (fb - fa) * i / 120); d.push(`${i ? 'L' : 'M'}${px(v).toFixed(1)} ${py(F.at(from(v))).toFixed(1)}`); }
      plot.append(g('path', { class: `fit c${s.look.colour}`, d: d.join('') }));
      fitted = true;
    }
    const r = W < 520 ? 2.3 : 2.8;
    for (const s of visible) {
      const bars = [], marks = [], k = s.look;
      if (s.calc) {             // a curve through its points, the whole of it: the chart's frame cuts it
        plot.append(g('path', { class: `calc ${k.line} c${k.colour}`, d: s.points.map((q, i) => `${i ? 'L' : 'M'}${px(q.x).toFixed(1)} ${py(q.s).toFixed(1)}`).join('') }));
        continue;
      }
      for (const q of s.points) {
        if (q.x < x[0] || q.x > x[1]) continue;
        const X0 = px(q.x), Y0 = py(q.s), top = py(Math.min(y[1], q.s + q.up)), low = py(Math.max(y[0], q.s - q.dn));
        if (low - top > 1) bars.push(`M${X0.toFixed(1)} ${top.toFixed(1)}V${low.toFixed(1)}`);
        if (q.xhi > q.xlo) { const a = px(Math.max(x[0], q.xlo)), b = px(Math.min(x[1], q.xhi)); if (b - a > 2 * r) bars.push(`M${a.toFixed(1)} ${Y0.toFixed(1)}H${b.toFixed(1)}`); }
        marks.push(shape(k.mark, X0, Y0, r));
      }
      if (bars.length) plot.append(g('path', { class: `bars c${k.colour}`, d: bars.join('') }));
      if (marks.length) plot.append(g('path', { class: `marks c${k.colour} ${k.hollow ? 'hollow' : `f${k.colour}`}`, d: marks.join('') }));
      $('#legend').append(el('li', {}, sample(k), named(s), el('small', {}, `${s.points.length} point${s.points.length > 1 ? 's' : ''}`)));
    }
    // the curves of a kind share one entry: the colour is the beam's, as on its points and beside its name above
    for (const kind of ['total', 'inelastic']) if (visible.some(s => s.calc && s.kind === kind))
      $('#legend').append(el('li', {}, g('svg', { class: 'line', viewBox: '0 0 30 16', 'aria-hidden': 'true' }, g('line', { class: `calc ${kind}`, stroke: 'currentColor', x1: 1, x2: 29, y1: 8, y2: 8 })), `calculated ${kind}`));
    if (fitted) $('#legend').append(el('li', {}, g('svg', { class: 'line', viewBox: '0 0 30 16', 'aria-hidden': 'true' }, g('line', { class: 'fit', stroke: 'currentColor', x1: 1, x2: 29, y1: 8, y2: 8 })), 'the PDG’s fit of 2016'));
    svg.append(plot, g('rect', { class: 'band', id: 'band', y: T, height: H - T - B, visibility: 'hidden' }),
      g('line', { class: 'cross', id: 'cross', y1: T, y2: H - B, visibility: 'hidden' }), g('circle', { class: 'picked', id: 'picked', r: r + 4, visibility: 'hidden' }));

    if (!state.pick || !inside.some(i => i.q === state.pick.q)) {        // to begin with: the highest point of the first series, a measured one if there is one
      const lead = visible.find(s => !s.calc) || visible[0], first = inside.filter(i => i.s === lead);
      state.pick = (first.length ? first : inside).reduce((a, b) => b.q.s > a.q.s ? b : a);
    } else state.pick = inside.find(i => i.q === state.pick.q);
    read();
    numbers();
  }

  // ---- the reading at the crosshair: the picked point, and beside it the nearest of each other series ----

  function readings() {
    if (!drawn || !state.pick) return [];
    const at = state.pick.q.x;
    // of every series drawn, its measurement nearest the crosshair; `far` where that is more than 10% away. A
    // calculated series is worked out at the crosshair itself, and left out where that is outside its range
    return drawn.list.map(s => {
      if (s.calc && s !== state.pick.s) {
        const q = s.at(X.across(state.axis, s.beam, state.target).from(at));
        return q && { s, q: Object.assign(q, { x: at }), far: false };
      }
      const q = s === state.pick.s ? state.pick.q : X.near(s.points, s.to, at, Infinity);
      return { s, q, far: Math.abs(Math.log(q.x / at)) > Math.log(WITHIN) };
    }).filter(Boolean);
  }
  // where a measurement is, in the chart's own variable
  const spot = q => state.axis === 'p' ? gev(q.x, '/c') : state.axis === 'T' ? gev(q.x) : `√s = ${gev(q.x)}`;
  // where the crosshair is, in the chart's own variable
  const where = () => state.axis === 'p' ? gev(state.pick.q.x, '/c') : state.axis === 'T' ? `a kinetic energy of ${gev(state.pick.q.x)}` : `√s = ${gev(state.pick.q.x)}`;
  function read() {
    const head = $('#read').tHead, body = $('#read').tBodies[0], cross = $('#cross'), ring = $('#picked');
    head.replaceChildren(); body.replaceChildren();
    $('#read-note').textContent = '';
    if (!drawn || !state.pick) { $('#at').textContent = 'Nothing is drawn.'; wall([]); return; }
    const pick = state.pick, got = readings(), mat = stuff();
    cross.setAttribute('x1', pick.X); cross.setAttribute('x2', pick.X); cross.setAttribute('visibility', 'visible');
    ring.setAttribute('cx', pick.X); ring.setAttribute('cy', pick.Y); ring.setAttribute('visibility', 'visible');
    $('#at').textContent = `${named(pick.s)} on ${onWhat()} at ${where()}: ${measured(pick.q)} mb`;
    head.append(el('tr', {}, ...['Beam, and what is counted', 'Momentum', 'Kinetic energy', nucleon() ? '√s' : null, 'Cross section, mb', 'As an area', mat ? `A collision every` : null, 'From']
      .filter(Boolean).map(h => el('th', { scope: 'col', class: h === '√s' ? 'asis' : null }, h))));
    for (const { s, q, far } of got) {
      const m = X.beams[s.beam].mass, bin = q.hi > q.lo ? `, bin ${gev(q.lo, '/c')} to ${gev(q.hi, '/c')}` : '', free = X.free(state.target, q.s);
      body.append(el('tr', { class: far ? 'far' : null },
        el('th', { scope: 'row' }, sample(s.look), named(s)),
        el('td', {}, gev(q.p, '/c') + bin),
        el('td', {}, gev(X.kinetic(q.p, m))),
        nucleon() ? el('td', {}, gev(X.rootS(q.p, m, X.nucleons[state.target]))) : '',
        el('td', {}, measured(q)),
        el('td', {}, `${fig(X.area(q.s), 3)} fm², ${fig(2 * X.radius(q.s), 3)} fm across`),
        mat ? el('td', {}, `${length(free)} of ${mat}`) : '',
        el('td', { class: 'words' }, q.ref + (q.given === 'T' ? '. Given as kinetic energy' : '') + (q.note ? `. ${q.note}` : ''))));
    }
    const away = got.filter(r => r.far).map(r => named(r.s));
    if (away.length) $('#read-note').textContent = `Nothing was measured within 10% of the crosshair for ${list(away)}: the faint row${away.length > 1 ? 's are their' : ' is its'} nearest measurement${away.length > 1 ? 's' : ''}, at the momentum the row gives.`;
    wall(got);
  }

  // ---- the wall: each reading as a disc of its area ----

  const board = $('#board');
  function wall(got) {
    const W = Math.max(300, Math.round(board.parentElement.clientWidth)), narrow = W < 520, rowH = narrow ? 220 : 300, pad = narrow ? 14 : 26, gap = narrow ? 14 : 30, foot = 50, top = 18;
    board.replaceChildren();
    if (!got.length) {
      board.setAttribute('viewBox', `0 0 ${W} ${rowH}`);
      board.append(g('text', { class: 'none', x: W / 2, y: rowH / 2, 'text-anchor': 'middle' }, 'Nothing to paint yet.'));
      $('#board-cap').textContent = 'Tick a beam to paint its targets.';
      return;
    }
    const by = new Map();
    for (const r of got) { if (!by.has(r.s.beam)) by.set(r.s.beam, []); by.get(r.s.beam).push(r); }
    const groups = [...by.values()].map(rows => rows.sort((a, b) => b.q.s - a.q.s));
    const biggest = Math.max(...got.map(r => r.q.s)), rmax = X.radius(biggest), across = rows => 2 * X.radius(rows[0].q.s);
    // the door: a square of a round area, the largest that is no wider than the largest disc
    const door = [10000, 1000, 100, 10, 1].find(a => Math.sqrt(X.area(a)) <= 2 * rmax) || 1, side = Math.sqrt(X.area(door));
    const tall = (rowH - top - foot) / (2 * rmax), column = Math.max(86, side * tall);       // the door's column also holds the scale
    // the beams in one row, or on a narrow screen in two or three where that lets everything be drawn much larger
    function plan(n) {
      const per = Math.ceil(groups.length / n), lines = [];
      for (let i = 0; i < groups.length; i += per) lines.push(groups.slice(i, i + per));
      const room = (line, i) => W - 2 * pad - gap * line.length - (i ? 0 : column);
      return { lines, room, k: Math.min(tall, ...lines.map((line, i) => room(line, i) / line.reduce((sum, rows) => sum + across(rows), 0))) };     // k: pixels in a femtometre
    }
    let best = plan(1);
    if (narrow) for (const n of [2, 3]) { const more = groups.length >= 2 * n && plan(n); if (more && more.k > best.k * 1.3) best = more; }
    const { lines, room, k } = best, H = rowH * lines.length;
    board.setAttribute('viewBox', `0 0 ${W} ${H}`);
    lines.forEach((line, i) => {
      const base = i * rowH, mid = base + top + (rowH - top - foot) / 2;
      const slack = (room(line, i) - line.reduce((sum, rows) => sum + across(rows), 0) * k) / (line.length + (i ? 0 : 1));
      let x = pad + slack / 2;
      if (!i) {           // the door, with its brace, and under it the scale
        const d = side * k, dx = x + (column - d) / 2, dy = mid - d / 2;
        board.append(g('path', { class: 'door', d: `M${dx} ${dy}h${d}v${d}h${-d}ZM${dx} ${dy}l${d} ${d}M${dx + d} ${dy}l${-d} ${d}` }),
          g('text', { x: dx + d / 2, y: dy - 6 < 12 ? dy + d + 15 : dy - 6, 'text-anchor': 'middle' }, door >= 1000 ? `${door / 1000} b` : `${door} mb`));
        const bar = [20, 10, 5, 2, 1, 0.5, 0.2, 0.1].find(f => f * k <= 44) || 0.1;
        board.append(g('line', { class: 'bar', x1: x, x2: x + bar * k, y1: rowH - 14, y2: rowH - 14 }), g('text', { x: x + bar * k + 6, y: rowH - 10 }, `${bar} fm`));
        x += column + gap + slack;
      }
      for (const rows of line) {
        const r0 = across(rows) * k / 2, cx = x + r0;
        // each disc in its beam's colour, as on the chart, with a pale edge; one from further off than 10% is faint, its edge broken
        // a calculated one is a dotted ring, with nothing painted
        for (const row of rows) {
          const at = { cx, cy: mid, r: Math.max(0.6, X.radius(row.q.s) * k) };
          if (row.s.calc) { board.append(g('circle', { ...at, class: 'under' }), g('circle', { ...at, class: 'ring' })); continue; }
          if (row.far) board.append(g('circle', { ...at, class: 'pale' }));            // so that a faint disc is a tint of its own colour, not of the wall's red
          board.append(g('circle', { ...at, class: `disc f${COLOUR[row.s.beam]}${row.far ? ' far' : ''}` }), g('circle', { ...at, class: 'under' }), g('circle', { ...at, class: `edge${row.far ? ' far' : ''}` }));
        }
        const top = rows.find(r => !r.s.calc) || rows[0];           // the number under a beam: its largest measured one, if it has one
        board.append(g('text', { class: 'who', x: cx, y: base + rowH - foot + 26, 'text-anchor': 'middle' }, label(top.s.beam)),
          g('text', { x: cx, y: base + rowH - foot + 42, 'text-anchor': 'middle' }, narrow && line.length > 3 ? '' : top.far ? `${narrow ? '' : 'at '}${spot(top.q)}` : millibarn(top.q.s)));
        x += 2 * r0 + gap + slack;
      }
    });
    const said = groups.map(rows => `${label(rows[0].s.beam)}: ${rows.map(r => `${r.s.word} ${millibarn(r.q.s)}${r.far ? ` (the nearest there is, at ${spot(r.q)})` : ''}`).join(', ')}`);
    $('#board-cap').textContent = `On ${onWhat()} near ${where()}, from the outside in. ${said.join('. ')}. The braced square is ${door >= 1000 ? `${door / 1000} b` : `${door} mb`}, ${fig(side, 3)} fm on a side.`;
  }

  // ---- the points in view, as a table ----

  function numbers() {
    const box = $('.numbers'), head = $('#numbers').tHead, body = $('#numbers').tBodies[0];
    head.replaceChildren(); body.replaceChildren();
    box.hidden = !drawn;
    if (!drawn) return;
    const n = drawn.points.length;
    $('#numbers-note').textContent = n > LISTED ? `${n} points are in view; the ${LISTED} of lowest momentum are listed. Look closer at a part of the chart for the others.` : `${n} point${n > 1 ? 's' : ''} in view.`;
    if (!box.open) return;
    head.append(el('tr', {}, ...['Beam, and what is counted', 'Momentum, GeV/c', 'Kinetic energy, GeV', 'Cross section, mb', '+', '−', 'From'].map(h => el('th', { scope: 'col' }, h))));
    for (const { q, s } of [...drawn.points].sort((a, b) => a.q.p - b.q.p).slice(0, LISTED))
      body.append(el('tr', {}, el('th', { scope: 'row' }, named(s)), el('td', {}, fig(q.p, 6)), el('td', {}, fig(X.kinetic(q.p, X.beams[s.beam].mass), 6)),
        el('td', {}, fig(q.s, 5)), el('td', {}, s.calc ? '–' : fig(q.up, 3)), el('td', {}, s.calc ? '–' : fig(q.dn, 3)), el('td', { class: 'words' }, q.ref)));
  }
  $('.numbers').addEventListener('toggle', numbers);

  // ---- the controls ----

  // the one tick for what is not a measurement: on a nucleon the PDG's fit, on a nucleus the calculation
  function fitted() {
    const calc = all.some(s => s.calc), G = X.data.glauber;
    $('#fit-row').hidden = !(calc || nucleon() && shown().some(s => s.kind === 'total' && X.fit(s.beam, state.target)));
    $('#fit-what').textContent = calc ? `calculated from ${gev(G.from, '/c')} to ${gev(G.to, '/c')}` : 'the PDG’s fit above √s = 5 GeV';
  }
  function controls() {            // built again for each target: the beams and the things counted that it has
    const t = target(), has = X.BEAMS.filter(b => all.some(s => s.beam === b)), on = beams(), mat = stuff();
    const bare = has.filter(b => !all.some(s => s.beam === b && !s.calc));      // beams with nothing measured here
    $('#beams').replaceChildren(...has.map(b => {
      const box = el('input', { type: 'checkbox', value: b });
      box.checked = on.has(b);
      box.addEventListener('change', () => {
        state.want = new Set([...$('#beams').querySelectorAll('input:checked')].map(i => i.value));
        if (nucleon()) state.asked = state.want;
        state.zoom = null; state.pick = null; fitted(); draw();
      });
      return el('label', {}, box, el('i', { style: `--c: var(--s${COLOUR[b]})` }), label(b));
    }));
    $('#beam-note').textContent = bare.length ? `Nothing measured is here for ${list(bare.map(label))} on ${onWhat()}: for ${bare.length > 1 ? 'them' : 'it'} there is the calculation alone.`
      : has.length === 1 ? `Only ${label(has[0])} has been measured here on ${onWhat()}.` : '';
    const kinds = X.KINDS.filter(k => all.some(s => s.kind === k));
    $('#kinds').replaceChildren(...kinds.map(k => {
      const box = el('input', { type: 'checkbox', value: k }), words = [...new Set(all.filter(s => s.kind === k && !s.calc).map(s => s.word))].filter(w => w !== k);
      box.checked = state.kinds.has(k);
      box.addEventListener('change', () => { box.checked ? state.kinds.add(k) : state.kinds.delete(k); state.zoom = null; state.pick = null; fitted(); draw(); });
      const mark = MARKS[k][0];
      return el('label', {}, box, g('svg', { viewBox: '0 0 16 16', 'aria-hidden': 'true' }, g('path', { class: mark[1] ? 'hollow' : 'solid', d: shape(mark[0], 8, 8, 4.6) })),
        KIND[k] + (words.length ? ` (${k === 'part' ? '' : 'the papers’ '}${list(words)})` : ''));
    }));
    fitted();
    $('[name=axis][value=w]').disabled = !nucleon();
    $('[name=axis][value=w]').parentElement.hidden = !nucleon();
    $('#target-note').textContent = mat ? `Mean free paths are worked out for ${mat}, ${t.density} g/cm³.`
      : state.target === 'n' ? 'No mean free path: there is no target of free neutrons.' : 'No mean free path: the PDG’s materials have no entry for the separated isotope.';
  }
  function choose(sym) {
    state.target = sym; state.zoom = null; state.pick = null;
    all = X.series(sym).concat(X.calculated(sym));
    // on a nucleus, where the measurements are few, every beam measured on it is ticked to begin with; on a nucleon, the beams last ticked there
    state.want = nucleon() ? state.asked : new Set(all.filter(s => !s.calc).map(s => s.beam));
    if (state.axis === 'w' && !nucleon()) { state.axis = 'p'; $('[name=axis][value=p]').checked = true; }
    controls(); draw();
  }
  {
    const menu = $('#target'), groups = [['Nucleons and the deuteron', t => t.sym in X.nucleons], ['Nuclei', t => !(t.sym in X.nucleons)]];
    for (const [title, test] of groups)
      menu.append(el('optgroup', { label: title }, ...X.targetsOf().filter(test).map(t => el('option', { value: t.sym }, `${t.name}${t.sym.length > 1 || t.z > 1 ? ` (${t.sym})` : ''} · ${t.beams.map(label).join(' ')}`))));
    menu.value = state.target;
    menu.addEventListener('change', () => choose(menu.value));
  }
  for (const form of [$('#ask'), $('#chart-ask')]) form.addEventListener('submit', e => e.preventDefault());
  for (const radio of document.querySelectorAll('[name=axis]')) radio.addEventListener('change', () => { state.axis = radio.value; state.zoom = null; draw(); });
  for (const key of ['xlog', 'ylog']) $(`#${key}`).addEventListener('change', e => { state[key] = e.target.checked; if (key === 'xlog') state.zoom = null; draw(); });
  $('#fit').addEventListener('change', e => { state.fit = e.target.checked; if (!nucleon()) { state.zoom = null; state.pick = null; } draw(); });

  // ---- reading the chart, and looking closer ----

  const place = e => { const box = svg.getBoundingClientRect(), k = drawn.W / box.width; return [(e.clientX - box.left) * k, (e.clientY - box.top) * k]; };
  const fraction = e => Math.min(1, Math.max(0, (place(e)[0] - L) / (drawn.W - L - R)));
  function nearest(e) {         // the drawn point nearest the pointer
    const [mx, my] = place(e);
    let best = null, far = Infinity;
    for (const i of drawn.points) { const d = (i.X - mx) ** 2 + (i.Y - my) ** 2; if (d < far) { far = d; best = i; } }
    return best;
  }
  function zoom(to) {           // to: [lo, hi] in the chart's x, or null for the whole range
    if (!drawn) return;
    const [a, b] = drawn.full;
    state.zoom = to && to[1] > to[0] && (to[0] > a * 1.0000001 || to[1] < b * 0.9999999) ? [Math.max(a, to[0]), Math.min(b, to[1])] : null;
    draw();
  }
  function around(factor) {     // closer (factor below 1) or wider, about the crosshair
    const s = drawn.sx, c = state.pick ? s.f(state.pick.q.x) : 0.5, lo = s.inv(-c * (factor - 1)), hi = s.inv(1 + (1 - c) * (factor - 1));
    zoom([Math.max(drawn.full[0], state.xlog || lo > drawn.full[0] ? lo : drawn.full[0]), Math.min(drawn.full[1], hi)]);
  }
  let drag = null;
  svg.addEventListener('pointerdown', e => {
    if (!drawn || e.button) return;
    svg.setPointerCapture(e.pointerId);
    drag = fraction(e);
    state.pick = nearest(e); read();
  });
  svg.addEventListener('pointermove', e => {
    if (!drawn) return;
    if (drag === null) { const now = nearest(e); if (now !== state.pick) { state.pick = now; read(); } return; }
    const f = fraction(e), band = $('#band'), a = Math.min(drag, f), b = Math.max(drag, f), wide = drawn.W - L - R;
    band.setAttribute('x', L + wide * a); band.setAttribute('width', wide * (b - a)); band.setAttribute('visibility', b - a > 0.015 ? 'visible' : 'hidden');
  });
  const release = e => {
    if (drag === null || !drawn) { drag = null; return; }
    const f = e.type === 'pointerup' ? fraction(e) : drag, a = Math.min(drag, f), b = Math.max(drag, f);
    drag = null;
    $('#band')?.setAttribute('visibility', 'hidden');
    if (b - a > 0.015) zoom([drawn.sx.inv(a), drawn.sx.inv(b)]);
  };
  svg.addEventListener('pointerup', release);
  svg.addEventListener('pointercancel', release);
  svg.addEventListener('dblclick', () => zoom(null));
  $('#whole').addEventListener('click', () => { zoom(null); svg.focus(); });
  svg.addEventListener('keydown', e => {
    if (!drawn) return;
    const pts = drawn.points, now = pts.indexOf(state.pick), step = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (step) state.pick = pts[Math.min(pts.length - 1, Math.max(0, now + step * (e.shiftKey ? 10 : 1)))];
    else if (e.key === 'Home') state.pick = pts[0];
    else if (e.key === 'End') state.pick = pts.at(-1);
    else if (e.key === '+' || e.key === '=') { e.preventDefault(); return around(0.5); }
    else if (e.key === '-' || e.key === '_') { e.preventDefault(); return around(2); }
    else if (e.key === '0') { e.preventDefault(); return zoom(null); }
    else return;
    e.preventDefault();
    read();
  });

  // the chart and the wall are drawn to the width they have
  let wide = 0;
  new ResizeObserver(() => { const w = svg.parentElement.clientWidth; if (w && Math.abs(w - wide) > 1) { wide = w; draw(); } }).observe(svg.parentElement);

  {
    const F = X.data.fit;
    $('#fit-numbers').textContent = `Here M = ${F.M} GeV, H = ${F.H.toFixed(4)} mb (${F.lambda} times that on a deuteron), η₁ = ${F.eta1} and η₂ = ${F.eta2}; for a pion on a proton P = ${F.rows['pi/p'][0]}, R₁ = ${F.rows['pi/p'][1]} and R₂ = ${F.rows['pi/p'][2]} mb.`;
  }
  $('#result').hidden = false;
  choose(state.target);
})();
