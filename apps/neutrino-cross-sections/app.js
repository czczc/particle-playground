/* Neutrino Cross Sections: the page. What is worked out is core.js (window.NXS); this file asks, draws and writes.
   The chart is every cross section of the neutrino chosen against its energy: curves for what is calculated or
   predicted, points for what was measured. The dark panel above it is a hundred interactions of that neutrino at
   one energy in the material chosen, each drawn as the kind it is, in the shares the cross sections give. */
(function () {
  'use strict';
  const X = window.NXS, C = X.constants, $ = s => document.querySelector(s), NS = 'http://www.w3.org/2000/svg';
  // what a neutrino can hit, in a fixed order, each with its colour (style.css) and its words
  const GROUPS = [['electron', 1, 'an electron'], ['nucleus', 2, 'a whole nucleus'], ['quasi', 3, 'a nucleon, turned over'],
    ['res', 4, 'a nucleon, excited'], ['deep', 5, 'a nucleon, broken up'], ['neutral', 6, 'the neutrino flying on'], ['all', 0, 'all charged-current, added up']];
  const COLOUR = Object.fromEntries(GROUPS.map(g => [g[0], g[1]]));
  const MARK = { cc: 'circle', qe: 'up', e: 'diamond' };
  const SUB = { nue: ['ν', 'e'], nuebar: ['ν̄', 'e'], numu: ['ν', 'μ'], numubar: ['ν̄', 'μ'] };
  const PER = { electron: 'electron', nucleus: 'nucleus', nucleon: 'nucleon', neutron: 'neutron', proton: 'proton' };
  // roughly where the neutrinos of each source are, GeV, and the row of the chart's head each is written in
  const SOURCES = [['the Sun', 1e-4, 1.88e-2, 0], ['reactors', 1.8e-3, 8e-3, 1], ['supernovae', 5e-3, 5e-2, 2], ['accelerator beams', 0.2, 300, 0],
    ['the atmosphere', 0.1, 1e5, 1], ['the LHC', 100, 5e3, 2], ['the cosmos, at IceCube', 1e4, 1e7, 0]];
  const WITHIN = 1.1;           // a measurement counts as "at" the crosshair within this factor of it, or with the crosshair in its bin
  const LISTED = 600;
  const L = 70, R = 16, T = 50, B = 44;
  const state = { nu: 'numu', material: 'argon', groups: new Set(GROUPS.map(g => g[0])), per: false, ylog: true, zoom: null, at: { E: 2.5, key: 'g-cc', q: null } };
  let all = [];                 // every series of the neutrino in the material
  let drawn = null;             // what the chart shows now

  // ---- words and numbers ----

  const el = (tag, attrs = {}, ...kids) => {
    const node = attrs.svg ? document.createElementNS(NS, tag) : document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) if (k !== 'svg' && v !== null && v !== false && v !== undefined) node.setAttribute(k, v);
    node.append(...kids);
    return node;
  };
  const g = (tag, attrs, ...kids) => el(tag, { ...attrs, svg: true }, ...kids);
  const sup = n => String(n).replace(/[-0-9]/g, c => '⁻⁰¹²³⁴⁵⁶⁷⁸⁹'['-0123456789'.indexOf(c)]);
  function fig(x, n = 3) {
    if (x === null || !Number.isFinite(x)) return '–';
    if (x === 0) return '0';
    const a = Math.abs(x);
    if (a >= 1e5 || a < 1e-3) { const [m, e] = x.toExponential(n - 1).split('e'); return `${+m}×10${sup(+e)}`; }
    return String(+x.toPrecision(n));
  }
  const tick = v => fig(v, 2).replace(/^1×/, '');           // on an axis, a power of ten without the 1 before it
  const grouped = (x, n = 3) => (+x.toPrecision(n)).toLocaleString('en-US');
  // an energy in GeV, in the unit that reads best
  function energy(v, n = 3) {
    const [div, unit] = v >= 1e9 ? [1e9, 'EeV'] : v >= 1e6 ? [1e6, 'PeV'] : v >= 1e3 ? [1e3, 'TeV'] : v >= 1 ? [1, 'GeV'] : v >= 1e-3 ? [1e-3, 'MeV'] : [1e-6, 'keV'];
    return `${+(v / div).toPrecision(n)} ${unit}`;
  }
  const label = nu => X.LABEL[nu];
  const list = words => words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`;
  const mat = () => X.material(state.material);
  const one = (s, q) => { const per = q.per || s.per; return per === 'nucleus' ? `nucleus of ${s.atom.sym}-${s.atom.a}` : PER[per] + (s.of ? ` in ${s.of}` : ''); };
  // a cross section in cm² with its errors, all with one power of ten
  function sigma(q, k = 1) {
    const v = q.s * k;
    if (!(q.up > 0 || q.dn > 0)) return q.pc ? `${fig(v, 3)} +${fig(q.pc[0], 2)}% −${fig(q.pc[1], 2)}%` : fig(v, 4);
    const e = Math.floor(Math.log10(v)), f = 10 ** e, least = Math.min(...[q.up, q.dn].filter(x => x > 0)) * k / f;
    const places = Math.min(6, Math.max(0, 1 - Math.floor(Math.log10(least)))), w = x => (x * k / f).toFixed(places);
    return `(${w(q.s)}${w(q.up) === w(q.dn) ? ` ± ${w(q.up)}` : ` +${w(q.up)} −${w(q.dn)}`})×10${sup(e)}`;
  }
  // ---- marks ----

  function shape(name, x, y, r) {
    const f = v => v.toFixed(1);
    switch (name) {
      case 'circle': return `M${f(x - r)} ${f(y)}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`;
      case 'up': return `M${f(x)} ${f(y - 1.25 * r)}L${f(x + 1.15 * r)} ${f(y + 0.85 * r)}L${f(x - 1.15 * r)} ${f(y + 0.85 * r)}Z`;
      default: return `M${f(x)} ${f(y - 1.35 * r)}L${f(x + 1.35 * r)} ${f(y)}L${f(x)} ${f(y + 1.35 * r)}L${f(x - 1.35 * r)} ${f(y)}Z`;
    }
  }
  const lineClass = s => `curve ${s.key === 'muon' || s.key === 'resonance' ? s.key : s.table ? 'table' : s.source === 'genie' ? (s.key === 'g-mec' ? 'model two' : 'model') : ''} c${COLOUR[s.group]}`;
  const sample = s => s.calc
    ? g('svg', { class: 'line', viewBox: '0 0 30 16', 'aria-hidden': 'true' }, g('line', { class: lineClass(s), x1: 1, x2: 29, y1: 8, y2: 8 }))
    : g('svg', { viewBox: '0 0 16 16', 'aria-hidden': 'true' }, g('path', { class: `marks c${COLOUR[s.group]} f${COLOUR[s.group]}`, d: shape(MARK[s.kind], 8, 8, 4.6), 'stroke-width': 1.5 }));
  const shown = () => all.filter(s => state.groups.has(s.group));

  // ---- axes ----

  const scale = (log, lo, hi) => log
    ? { f: v => Math.log(v / lo) / Math.log(hi / lo), inv: f => lo * (hi / lo) ** f }
    : { f: v => (v - lo) / (hi - lo), inv: f => lo + f * (hi - lo) };
  const step125 = raw => { const p = 10 ** Math.floor(Math.log10(raw)), m = raw / p; return (m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10) * p; };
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
  function bounds(lo, hi, log) {
    if (!(hi > lo)) return log ? [lo / 1.3, hi * 1.3] : [lo - Math.abs(lo) * 0.2 - 1e-60, hi + Math.abs(hi) * 0.2 + 1e-60];
    if (log) { const pad = (hi / lo) ** 0.05; return [lo / pad, hi * pad]; }
    const pad = (hi - lo) * 0.05;
    return [lo - pad, hi + pad];
  }

  // ---- the chart ----

  const svg = $('#plot');
  const up = (s, E) => state.per ? s / E : s;           // what is drawn up the chart
  function draw() {
    const visible = shown();
    const W = Math.max(320, Math.round(svg.parentElement.clientWidth)), H = Math.round(Math.min(540, Math.max(340, W * 0.56)));
    svg.replaceChildren();
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    $('#legend').replaceChildren();
    $('#whole').hidden = !state.zoom;
    drawn = null;
    const unit = state.per ? 'cm²/GeV' : 'cm²';
    $('#caption').textContent = visible.length ? `Cross sections of a ${label(state.nu)}, ${state.per ? 'divided by its energy, in cm²/GeV' : 'in cm²'}, against its energy: solid curves are calculated here, broken ones are GENIE’s or a published table’s, points are measured` : 'Tick something for the neutrino to hit.';
    if (!visible.length) { read(); numbers(); return; }

    const full = [X.BOTTOM, X.TOP], x = state.zoom || full, sx = scale(true, x[0], x[1]);
    const px = v => L + (W - L - R) * sx.f(v);
    // each curve at every other pixel across, and where it begins, ends and peaks
    const N = Math.round((W - L - R) / 2);
    for (const s of visible.filter(s => s.calc)) {
      const at = new Set([s.from, s.to, s.peak].filter(v => v >= x[0] && v <= x[1]));
      for (let i = 0; i <= N; i++) at.add(sx.inv(i / N));
      s.line = [...at].sort((a, b) => a - b).map(E => s.at(E)).filter(Boolean);
    }
    const inside = visible.filter(s => !s.calc).flatMap(s => s.points.filter(q => q.E >= x[0] && q.E <= x[1]).map(q => ({ q, s })));
    // a curve that starts at a threshold falls without end as it nears it: the chart keeps what is within 10⁴ of its top
    const kept = s => { const top = Math.max(...s.line.map(q => up(q.s, q.E))); return s.from > X.BOTTOM && state.ylog ? s.line.filter(q => up(q.s, q.E) > top / 1e4) : s.line; };
    const values = [...visible.filter(s => s.calc).flatMap(s => kept(s).map(q => [up(q.s, q.E), up(q.s, q.E)])),
      ...inside.map(({ q }) => [up(Math.max(q.s - q.dn, q.s / 2), q.E), up(Math.min(q.s + q.up, q.s * 2), q.E)])];
    if (!values.length) { $('#caption').textContent += '. Nothing in this part of the chart.'; read(); numbers(); return; }
    const y = bounds(Math.min(...values.map(v => v[0])), Math.max(...values.map(v => v[1])), state.ylog);
    if (!state.ylog) y[0] = 0;
    const sy = scale(state.ylog, y[0], y[1]), py = v => H - B - (H - T - B) * sy.f(v);
    for (const i of inside) { i.X = px(i.q.E); i.Y = py(up(i.q.s, i.q.E)); }
    drawn = { list: visible, x, y, full, sx, sy, px, py, points: inside, W, H };

    const grid = g('g', {}), text = g('g', { 'aria-hidden': 'true' });
    for (const v of ticks(y[0], y[1], state.ylog, 7)) {
      grid.append(g('line', { class: 'grid', x1: L, x2: W - R, y1: py(v), y2: py(v) }));
      text.append(g('text', { x: L - 8, y: py(v) + 4, 'text-anchor': 'end' }, tick(v)));
    }
    let last = -Infinity;
    for (const v of ticks(x[0], x[1], true, W / 95)) {
      grid.append(g('line', { class: 'grid', x1: px(v), x2: px(v), y1: T, y2: H - B }));
      const words = energy(v), half = words.length * 3.6;
      if (px(v) - half < last + 8) continue;               // a label that would run into the one before is left out
      last = px(v) + half;
      text.append(g('text', { x: px(v), y: H - B + 18, 'text-anchor': px(v) > W - R - 24 ? 'end' : px(v) < L + 16 ? 'start' : 'middle' }, words));
    }
    text.append(g('text', { x: (L + W - R) / 2, y: H - 6, 'text-anchor': 'middle' }, 'energy of the neutrino'));
    text.append(g('text', { x: 12, y: (T + H - B) / 2, 'text-anchor': 'middle', transform: `rotate(-90 12 ${(T + H - B) / 2})` }, `cross section${state.per ? ' ÷ energy' : ''}, ${unit}`));
    // along the top: roughly where each source's neutrinos are
    const head = g('g', { 'aria-hidden': 'true' });
    for (const [name, lo, hi, row] of SOURCES) {
      const a = Math.max(px(Math.max(lo, x[0])), L), b = Math.min(px(Math.min(hi, x[1])), W - R), top = 4 + row * 14;
      if (!(b - a > 3) || lo > x[1] || hi < x[0]) continue;
      head.append(g('rect', { class: 'source', x: a, y: top, width: b - a, height: 11, rx: 2 }));
      if (b - a > name.length * 6.2 + 6) head.append(g('text', { class: 'where', x: (a + b) / 2, y: top + 9, 'text-anchor': 'middle' }, name));
    }
    svg.append(g('defs', {}, g('clipPath', { id: 'inside' }, g('rect', { x: L, y: T, width: W - L - R, height: H - T - B }))),
      head, grid, g('rect', { class: 'frame', x: L, y: T, width: W - L - R, height: H - T - B }), text);

    const plot = g('g', { 'clip-path': 'url(#inside)' }), tags = [];
    const r = W < 520 ? 2.4 : 3;
    for (const s of visible) {
      if (s.calc) {
        if (!s.line.length) continue;
        const d = s.line.map((q, i) => `${i ? 'L' : 'M'}${px(q.E).toFixed(1)} ${py(up(q.s, q.E)).toFixed(1)}`).join('');
        plot.append(g('path', { class: lineClass(s), d }));
        // its name beside it: at its peak, or where it leaves the chart on the right
        const end = s.peak && s.peak >= x[0] && s.peak <= x[1] ? s.at(s.peak) : s.line.at(-1);
        tags.push({ x: px(end.E), y: py(up(end.s, end.E)), words: s.word.replace(' → anything', '') + (s.source === 'genie' ? ' (GENIE)' : '') });
        $('#legend').append(el('li', {}, sample(s), el('span', {}, s.word, ' ', el('small', {}, s.table ? 'from a published table' : `${s.source === 'genie' ? 'GENIE, ' : s.source === 'marley' ? 'MARLEY’s strengths, ' : ''}for one ${one(s, {})}`))));
        continue;
      }
      const bars = [], marks = [];
      for (const q of s.points) {
        if (q.E < x[0] || q.E > x[1]) continue;
        const X0 = px(q.E), Y0 = py(up(q.s, q.E)), top = py(Math.min(y[1], up(q.s + q.up, q.E))), low = py(Math.max(y[0], up(Math.max(q.s - q.dn, 0), q.E), state.ylog ? y[0] : 0));
        if (low - top > 1) bars.push(`M${X0.toFixed(1)} ${top.toFixed(1)}V${low.toFixed(1)}`);
        // its bin, across; one that starts at zero is drawn from a tenth of the point's energy
        if (q.hi > q.lo) { const a = px(Math.max(x[0], q.lo || q.E / 10)), b = px(Math.min(x[1], q.hi)); if (b - a > 2 * r) bars.push(`M${a.toFixed(1)} ${Y0.toFixed(1)}H${b.toFixed(1)}`); }
        marks.push(shape(MARK[s.kind], X0, Y0, r));
      }
      const k = COLOUR[s.group];
      if (bars.length) plot.append(g('path', { class: `bars c${k}`, d: bars.join('') }));
      if (marks.length) plot.append(g('path', { class: `marks c${k} f${k}`, d: marks.join('') }));
      $('#legend').append(el('li', {}, sample(s), el('span', {}, s.word, ' ', el('small', {}, `${s.points.length} point${s.points.length > 1 ? 's' : ''} of ${s.papers} paper${s.papers > 1 ? 's' : ''}`))));
    }
    // the names, kept inside the frame and off one another
    const names = g('g', { 'aria-hidden': 'true' });
    tags.sort((a, b) => a.y - b.y);
    const set = [];
    const crowded = Math.log10(x[1] / x[0]) > 7;         // GENIE's curves, close together, are named only once the chart is looked at closer
    for (const t of W < 520 ? [] : tags.filter(t => !(crowded && t.words.endsWith('(GENIE)')))) {           // a narrow chart has no room for them: the legend says which is which
      const wide = t.words.length * 6.9, tx = Math.min(t.x - 6, W - R - 4);
      if (tx - wide < L + 2) continue;
      const free = ty => ty > T + 10 && ty < H - B - 3 && !set.some(o => Math.abs(o.y - ty) < 12 && o.x - o.wide < tx && tx - wide < o.x);
      const ty = [t.y - 7, t.y + 15, t.y - 19, t.y + 27].find(free);
      if (ty === undefined) continue;
      set.push({ x: tx, y: ty, wide });
      names.append(g('text', { class: 'tag', x: tx, y: ty, 'text-anchor': 'end' }, t.words));
    }
    svg.append(plot, names, g('rect', { class: 'zoom', id: 'band', y: T, height: H - T - B, visibility: 'hidden' }),
      g('line', { class: 'cross', id: 'cross', y1: T, y2: H - B, visibility: 'hidden' }), g('circle', { class: 'picked', id: 'picked', r: r + 4, visibility: 'hidden' }));
    state.at.E = Math.min(x[1], Math.max(x[0], state.at.E));
    read();
    numbers();
  }

  // ---- the reading at the crosshair ----

  // of every series drawn: a curve where the crosshair is, and of the measurements the one nearest in energy among
  // those within 10% of the crosshair or with it in their bin
  function readings() {
    if (!drawn) return [];
    const E = state.at.E, got = [];
    for (const s of drawn.list) {
      if (s.calc) { const q = s.at(E); if (q) got.push({ s, q: s.table ? { ...q, pc: [q.up, q.dn], up: 0, dn: 0 } : q }); continue; }
      if (state.at.key === s.key && state.at.q) { got.push({ s, q: state.at.q }); continue; }
      let best = null, far = Infinity;
      for (const q of s.points) {
        const d = Math.abs(Math.log(q.E / E));
        if ((d <= Math.log(WITHIN) || q.lo <= E && E <= q.hi) && d < far) { far = d; best = q; }
      }
      if (best) got.push({ s, q: best });
    }
    return got;
  }
  let saying = 0;
  function read() {
    const head = $('#read').tHead, body = $('#read').tBodies[0], cross = $('#cross'), ring = $('#picked');
    head.replaceChildren(); body.replaceChildren();
    hundred();
    if (!drawn) { $('#at').textContent = 'Nothing is drawn.'; return; }
    const got = readings(), E = state.at.E;
    // the one picked: the series named, or where that does not reach this energy the first there of a short list
    const pick = got.find(r => r.s.key === state.at.key) || ['g-cc', 'capture', 'quasi', 'deep', 'coherent'].map(key => got.find(r => r.s.key === key)).find(Boolean) || got[0];
    const inView = E >= drawn.x[0] && E <= drawn.x[1];
    cross.setAttribute('x1', drawn.px(E)); cross.setAttribute('x2', drawn.px(E)); cross.setAttribute('visibility', inView ? 'visible' : 'hidden');
    if (pick) { ring.setAttribute('cx', drawn.px(pick.q.E)); ring.setAttribute('cy', drawn.py(up(pick.q.s, pick.q.E))); }
    ring.setAttribute('visibility', pick && inView ? 'visible' : 'hidden');
    const said = pick ? `${pick.s.calc ? '' : 'Measured, '}${pick.q.reaction || pick.s.word} at ${energy(pick.q.E, 4)}: ${sigma(pick.q)} cm² for one ${one(pick.s, pick.q)}${pick.q.target ? ` of ${pick.q.target}` : ''}`
      : `Nothing drawn reaches ${energy(E, 4)}.`;
    $('#at').textContent = said;
    clearTimeout(saying);
    saying = setTimeout(() => { $('#say').textContent = said; }, 700);          // read out once the crosshair has come to rest
    head.append(el('tr', {}, ...['What happens', 'Energy', 'Cross section, cm²', '÷ energy, cm²/GeV', 'From'].map(h => el('th', { scope: 'col' }, h))));
    for (const { s, q } of got) {
      const bin = q.hi > q.lo ? (q.lo ? `, bin ${energy(q.lo)} to ${energy(q.hi)}` : `, bin up to ${energy(q.hi)}`) : '';
      body.append(el('tr', { class: s === pick?.s ? 'picked' : null },
        el('th', { scope: 'row' }, sample(s), q.reaction || s.word, el('small', {}, `${s.calc ? '' : 'measured, '}for one ${one(s, q)}${q.target ? ` of ${q.target}` : ''}`)),
        el('td', {}, energy(q.E, 4) + bin),
        el('td', {}, sigma(q)),
        el('td', {}, sigma(q, 1 / q.E)),
        el('td', { class: 'words' }, (q.ref || s.ref) + (q.given === 'ratio' ? '. Given divided by the energy' : '') + (q.note ? `. ${q.note}` : ''))));
    }
  }

  // ---- a hundred interactions: what a neutrino of this energy does in the material when it does something ----

  // each kind of interaction X.shares can give, in the order they are drawn: its colour (a GROUP's; 0 is ink), what
  // it is in words for the neutrino chosen, and what its mark is made of
  const lep = () => ({ nue: 'e⁻', nuebar: 'e⁺', numu: 'μ⁻', numubar: 'μ⁺' }[state.nu]);
  const KINDS = [
    ['electron', 1, () => `${label(state.nu)} e⁻ → ${label(state.nu)} e⁻: an electron knocked forward`, ['shower0'], 'off an electron'],
    ['muon', 1, () => 'νμ e⁻ → μ⁻ νe: an electron turned into a muon', ['track0'], 'an electron turned into a muon'],
    ['resonance', 1, () => 'ν̄e e⁻ → W⁻ → hadrons, μ or τ: a W made', ['burst'], 'a W made'],
    ['coherent', 2, () => 'the whole nucleus recoils, and nothing else', ['dot'], 'off a whole nucleus'],
    ['free', 3, () => `${label(state.nu)} p → ${lep()} n on a proton of hydrogen`, ['lepton', 'blip'], 'on a proton of hydrogen'],
    ['capture', 3, () => 'νe ⁴⁰Ar → e⁻ ⁴⁰K*: a bound neutron turned into a proton, the nucleus left excited', ['lepton', 'blip', 'blip2'], 'a bound neutron turned into a proton'],
    ['ccqe', 3, () => `quasi-elastic: ${X.anti(state.nu) ? `${label(state.nu)} p → ${lep()} n` : `${label(state.nu)} n → ${lep()} p`} in the nucleus`, () => X.anti(state.nu) ? ['lepton'] : ['lepton', 'stub'], 'quasi-elastic'],
    ['ccmec', 3, () => `${lep()} and two nucleons at once (2p2h)`, ['lepton', 'stub', 'stub2'], 'off two nucleons at once'],
    ['ccres', 4, () => `${lep()} and a resonance, which gives a pion`, ['lepton', 'stub', 'pion'], 'a resonance made'],
    ['ccdis', 5, () => `${lep()} and a nucleon broken up`, ['lepton', 'spray'], 'a nucleon broken up'],
    ['ccother', 0, () => `${lep()} and something rarer: a pion off the whole nucleus, charm, a hyperon`, ['lepton', 'pion'], 'rarer charged-current kinds'],
    ['ncel', 6, () => 'neutral current, elastic: a nucleon knocked, the neutrino flying on', ['stub'], 'neutral current, elastic'],
    ['ncother', 6, () => 'neutral current, the rest: pions or a nucleon broken up, the neutrino flying on', ['spray'], 'neutral current, the rest'],
  ];
  const FROM = { here: 'calculated here', marley: 'calculated here from MARLEY’s strengths', genie: 'GENIE', table: 'the published table' };
  // the mark of one interaction in a cell w by h, the neutrino coming in from the left: a path for its lines and one
  // for its dots. `r` gives numbers between 0 and 1, so that no two marks are quite alike
  function mark(parts, x, y, w, h, r) {
    const cx = x + w * 0.2, cy = y + h * 0.5, long = w * 0.72, lines = [], thick = [], dots = [];
    const ray = (deg, from, to) => { const a = deg * Math.PI / 180; return `M${(cx + from * Math.cos(a)).toFixed(1)} ${(cy - from * Math.sin(a)).toFixed(1)}L${(cx + to * Math.cos(a)).toFixed(1)} ${(cy - to * Math.sin(a)).toFixed(1)}`; };
    const disc = (px, py, rad) => `M${(px - rad).toFixed(1)} ${py.toFixed(1)}a${rad} ${rad} 0 1 0 ${2 * rad} 0a${rad} ${rad} 0 1 0 ${-2 * rad} 0Z`;
    const electronLike = X.flavour(state.nu) === 'e', tilt = (r() - 0.5) * 24;
    const shower = deg => { for (const d of [-9, 0, 9]) lines.push(ray(deg + d, d ? long * 0.12 : 0, long * (d ? 0.42 : 0.5) * (0.85 + 0.3 * r()))); };
    for (const part of parts) switch (part) {
      case 'lepton': electronLike ? shower(18 + tilt) : lines.push(ray(14 + tilt, 0, long)); break;
      case 'shower0': shower(tilt / 6); break;
      case 'track0': lines.push(ray(tilt / 6, 0, long)); break;
      case 'stub': thick.push(ray(-38 + tilt, 0, long * 0.2)); break;
      case 'stub2': thick.push(ray(-80 - tilt, 0, long * 0.16)); break;
      case 'pion': { const a = -18 + tilt * 0.6, bend = long * 0.3, rad = a * Math.PI / 180; lines.push(ray(a, 0, bend) + `l${(long * 0.2 * Math.cos(rad - 0.6)).toFixed(1)} ${(-long * 0.2 * Math.sin(rad - 0.6)).toFixed(1)}`); break; }
      case 'spray': for (const d of [-52, -30, -12, 8]) lines.push(ray(d + tilt * 0.5, 0, long * (0.25 + 0.3 * r()))); thick.push(ray(-70 + tilt, 0, long * 0.14)); break;
      case 'burst': for (let d = 0; d < 360; d += 40) lines.push(ray(d + tilt, long * 0.05, long * (0.2 + 0.16 * r()))); break;
      case 'blip': dots.push(disc(cx + long * (0.45 + 0.2 * r()), cy + h * (0.1 + 0.2 * r()), 1.5)); break;
      case 'blip2': dots.push(disc(cx + long * (0.2 + 0.2 * r()), cy - h * (0.12 + 0.2 * r()), 1.5)); break;
      case 'dot': dots.push(disc(cx + long * 0.3, cy, 1.9)); break;
    }
    if (!parts.includes('dot') && !parts.includes('shower0') && !parts.includes('track0')) dots.push(disc(cx, cy, 1.3));          // where it happened
    return { lines: lines.join(''), thick: thick.join(''), dots: dots.join('') };
  }
  function glyph(r) {           // one mark by itself, for the table
    const d = mark(r.parts, 0, 0, 40, 22, () => 0.5);
    return g('svg', { class: `glyph k${r.colour}`, viewBox: '0 0 40 22', 'aria-hidden': 'true' }, g('path', { class: 'trace', d: d.lines }), g('path', { class: 'trace thick', d: d.thick }), g('path', { class: 'spot', d: d.dots }));
  }
  const screen = $('#hundred');
  function hundred() {
    const m = mat(), l = label(state.nu), E = state.at.E, got = X.shares(state.nu, m, E), body = $('#ledger').tBodies[0], head = $('#ledger').tHead, foot = $('#ledger').tFoot;
    const rows = KINDS.map(([key, colour, words, parts, short]) => ({ key, colour, short, words: words(), parts: typeof parts === 'function' ? parts() : parts, ...got.rows.find(r => r.key === key) })).filter(r => r.s > 0);
    // a hundred, shared out: each kind its whole number of hundredths, and the ones left over to the largest remainders
    for (const r of rows) r.n = Math.floor(r.share * 100);
    const left = 100 - rows.reduce((sum, r) => sum + r.n, 0);
    for (const r of [...rows].sort((a, b) => (b.share * 100 - b.n) - (a.share * 100 - a.n)).slice(0, left)) r.n++;

    const W = Math.max(300, Math.round(screen.parentElement.clientWidth)), cols = W >= 640 ? 20 : 10, pad = 12, top = cols === 20 ? 38 : 56, w = (W - 2 * pad) / cols, h = Math.min(46, w * 0.92), H = Math.round(top + (100 / cols) * h + pad);
    screen.replaceChildren();
    screen.setAttribute('viewBox', `0 0 ${W} ${H}`);
    const wires = g('g', { 'aria-hidden': 'true' });
    for (let k = 0; k <= 100 / cols; k++) wires.append(g('line', { class: 'wire', x1: pad, x2: W - pad, y1: top + k * h, y2: top + k * h }));
    wires.append(g('text', { class: 'stamp', x: pad, y: 25 }, '100 INTERACTIONS'),
      g('text', { class: 'where', x: cols === 20 ? W - pad : pad, y: cols === 20 ? 24 : 45, 'text-anchor': cols === 20 ? 'end' : 'start' }, `${l} · ${energy(E, 3)} · ${m.name.replace('plastic ', '').toUpperCase()}`));          // on a narrow screen, under the stamp
    screen.append(wires);
    let seed = 20261224, i = 0;
    const random = () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296;
    for (const r of rows) {
      const lines = [], thick = [], dots = [];
      for (let k = 0; k < r.n; k++, i++) { const d = mark(r.parts, pad + (i % cols) * w, top + Math.floor(i / cols) * h, w, h, random); lines.push(d.lines); thick.push(d.thick); dots.push(d.dots); }
      if (!r.n) continue;
      screen.append(g('g', { class: `k${r.colour}`, 'aria-hidden': 'true' }, g('path', { class: 'trace', d: lines.join('') }), g('path', { class: 'trace thick', d: thick.join('') }), g('path', { class: 'spot', d: dots.join('') })));
    }

    const per = v => fig(v / got.nucleons, 3), share = v => v >= 0.9995 ? '100%' : v < 0.0005 ? '<0.1%' : `${(v * 100).toFixed(1)}%`;
    head.replaceChildren(el('tr', {}, ...['What happens', 'Of 100', 'Share', 'For one nucleon, cm²', 'From'].map(t => el('th', { scope: 'col' }, t))));
    body.replaceChildren(...rows.map(r => el('tr', {},
      el('th', { scope: 'row' }, glyph(r), r.words), el('td', {}, String(r.n)), el('td', {}, share(r.share)), el('td', {}, per(r.s)), el('td', { class: 'words' }, FROM[r.from]))));
    foot.replaceChildren(el('tr', {}, el('th', { scope: 'row' }, 'Everything counted'), el('td', {}, '100'), el('td', {}, '100%'), el('td', {}, per(got.total)), el('td', { class: 'words' }, '')));
    const most = [...rows].sort((a, b) => b.share - a.share).slice(0, 3).filter(r => r.n).map(r => `${r.short} (${r.n})`);
    const needs = X.forOne(m, got.total);
    $('#hundred-cap').textContent = `Of every 100 ${l} of ${energy(E, 3)} that interact in ${m.name}, ${rows.length > most.length ? 'the most are' : 'there are'}: ${list(most)}. `
      + `For one interaction in a kiloton of it, ${needs >= 1 ? `${needs >= 100 ? grouped(needs, 2) : fig(needs, 2)} ${l} must cross each square centimetre` : `one ${l} must cross every ${fig(1 / needs, 2)} cm²`}.`;
    $('#hundred-note').textContent = E < X.GENIE.from
      ? `Below ${energy(X.GENIE.from)} this leaves out what a neutrino does to a nucleon bound in a nucleus, for which the page has a prediction only for νe on argon (MARLEY’s): so the shares of what is listed are upper limits, except in hydrogen.`
      : E > X.GENIE.to ? `Above ${energy(X.GENIE.to, 3)} the nucleons are counted as isoscalar ones from the published table, charged and neutral current, without its parts.` : `From ${energy(X.GENIE.from)} to ${energy(X.GENIE.to, 3)} what happens on a nucleus is GENIE’s prediction (tune ${X.data.genie.tune}), not a measurement.`;
    const slider = $('#energy'), f = Math.log(E / X.BOTTOM) / Math.log(X.TOP / X.BOTTOM);
    if (document.activeElement !== slider || Math.abs(slider.value / 1000 - f) > 0.0006) slider.value = Math.round(f * 1000);
    slider.setAttribute('aria-valuetext', energy(E, 3));
    $('#energy-out').textContent = energy(E, 3);
  }

  // ---- what is in view, as a table ----

  function numbers() {
    const box = $('.numbers'), head = $('#numbers').tHead, body = $('#numbers').tBodies[0];
    head.replaceChildren(); body.replaceChildren();
    box.hidden = !drawn;
    if (!drawn) return;
    const [lo, hi] = drawn.x, rows = [];
    // the curves at round energies: 1, 2 and 5 in each decade, or 1 alone where more than six decades are in view
    const steps = Math.log10(hi / lo) > 6 ? [1] : [1, 2, 5];
    for (const s of drawn.list.filter(s => s.calc)) for (let e = Math.floor(Math.log10(lo)); 10 ** e <= hi; e++) for (const k of steps) {
      const q = s.at(+(k * 10 ** e).toPrecision(3));
      if (q && q.E >= lo && q.E <= hi) rows.push({ s, q });
    }
    const curves = rows.length;
    rows.push(...drawn.points);
    $('#numbers-note').textContent = `${curves} value${curves === 1 ? '' : 's'} of the curves at round energies, and ${drawn.points.length} measured point${drawn.points.length === 1 ? '' : 's'} in view${rows.length > LISTED ? `; the ${LISTED} of lowest energy are listed` : ''}.`;
    if (!box.open) return;
    head.append(el('tr', {}, ...['What happens', 'For one', 'Energy, GeV', 'Cross section, cm²', '+', '−', 'From'].map(h => el('th', { scope: 'col' }, h))));
    for (const { q, s } of rows.sort((a, b) => a.q.E - b.q.E).slice(0, LISTED)) {
      const pc = s.table ? [q.s * q.up / 100, q.s * q.dn / 100] : [q.up, q.dn];
      body.append(el('tr', {}, el('th', { scope: 'row' }, (s.calc ? '' : 'measured: ') + (q.reaction || s.word)), el('td', {}, one(s, q)), el('td', {}, fig(q.E, 5)),
        el('td', {}, fig(q.s, 4)), el('td', {}, pc[0] ? fig(pc[0], 2) : '–'), el('td', {}, pc[1] ? fig(pc[1], 2) : '–'), el('td', { class: 'words' }, q.ref || s.ref)));
    }
  }
  $('.numbers').addEventListener('toggle', numbers);

  // ---- the controls ----

  function choose() {           // a neutrino or a material was picked: its series, and the page again
    all = X.series(state.nu, state.material);
    state.at.q = null;
    const n = all.filter(s => !s.calc).reduce((sum, s) => sum + s.points.length, 0), m = mat(), k = X.inside(m);
    $('#nu-note').textContent = n ? `${n} measured points are here for ${label(state.nu)}.` : `Nothing measured is here for ${label(state.nu)}: everything drawn is calculated.`;
    $('#material-note').textContent = `${m.density} g/cm³: ${fig(k.electrons, 3)} electrons and ${fig(k.nucleons, 3)} nucleons in a cubic centimetre${k.free ? `, ${fig(k.free, 3)} of them the protons of hydrogen` : ''}.`;
    draw();
  }
  const radio = (name, value, words, on) => { const box = el('input', { type: 'radio', name, value }); box.checked = on; return [box, el('label', {}, box, ...words)]; };
  $('#nus').replaceChildren(...X.NUS.map(nu => {
    const [box, lab] = radio('nu', nu, [el('span', {}, SUB[nu][0], el('sub', {}, SUB[nu][1]))], nu === state.nu);
    box.addEventListener('change', () => { state.nu = nu; choose(); });
    return lab;
  }));
  $('#materials').replaceChildren(...X.data.materials.map(m => {
    const [box, lab] = radio('material', m.key, [m.name], m.key === state.material);
    box.addEventListener('change', () => { state.material = m.key; choose(); });
    return lab;
  }));
  $('#groups').replaceChildren(...GROUPS.map(([key, colour, words]) => {
    const box = el('input', { type: 'checkbox', value: key });
    box.checked = true;
    box.addEventListener('change', () => { box.checked ? state.groups.add(key) : state.groups.delete(key); state.at.q = null; draw(); });
    return el('label', {}, box, el('i', { style: `--c: var(${colour ? `--s${colour}` : '--ink'})` }), words);
  }));
  for (const form of [$('#ask'), $('#chart-ask')]) form.addEventListener('submit', e => e.preventDefault());
  for (const key of ['per', 'ylog']) $(`#${key}`).addEventListener('change', e => { state[key] = e.target.checked; draw(); });
  // the energy, by hand: a thousand steps from one end of the page's range to the other, each 3.7% further
  $('#energy').addEventListener('input', e => {
    const E = X.BOTTOM * (X.TOP / X.BOTTOM) ** (e.target.value / 1000);
    state.at = { E, key: state.at.key, q: null };
    if (state.zoom && (E < state.zoom[0] || E > state.zoom[1])) { state.zoom = null; draw(); } else read();
  });

  // ---- reading the chart, and looking closer ----

  const place = e => { const box = svg.getBoundingClientRect(), k = drawn.W / box.width; return [(e.clientX - box.left) * k, (e.clientY - box.top) * k]; };
  const fraction = e => Math.min(1, Math.max(0, (place(e)[0] - L) / (drawn.W - L - R)));
  function point(e) {           // the crosshair goes to the pointer: onto a measured point within reach, else onto the curve nearest up or down
    const [mx, my] = place(e), E = drawn.sx.inv(Math.min(1, Math.max(0, (mx - L) / (drawn.W - L - R))));
    let best = null, far = 14 ** 2;
    for (const i of drawn.points) { const d = (i.X - mx) ** 2 + (i.Y - my) ** 2; if (d < far) { far = d; best = i; } }
    if (best) { state.at = { E: best.q.E, key: best.s.key, q: best.q }; return read(); }
    let key = state.at.key, off = Infinity;
    for (const s of drawn.list.filter(s => s.calc)) { const q = s.at(E); if (!q) continue; const d = Math.abs(drawn.py(up(q.s, E)) - my); if (d < off) { off = d; key = s.key; } }
    state.at = { E, key, q: null };
    read();
  }
  function zoom(to) {           // to: [lo, hi] in GeV, or null for the whole range
    if (!drawn) return;
    const [a, b] = drawn.full;
    state.zoom = to && to[1] > to[0] * 1.02 && (to[0] > a * 1.0000001 || to[1] < b * 0.9999999) ? [Math.max(a, to[0]), Math.min(b, to[1])] : null;
    draw();
  }
  function around(factor) {     // closer (factor below 1) or wider, about the crosshair
    const s = drawn.sx, c = s.f(state.at.E);
    zoom([s.inv(-c * (factor - 1)), s.inv(1 + (1 - c) * (factor - 1))]);
  }
  let drag = null;
  svg.addEventListener('pointerdown', e => {
    if (!drawn || e.button) return;
    svg.setPointerCapture(e.pointerId);
    drag = fraction(e);
    point(e);
  });
  svg.addEventListener('pointermove', e => {
    if (!drawn) return;
    if (drag === null) return point(e);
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
    const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key], turn = { ArrowUp: -1, ArrowDown: 1 }[e.key];
    if (step) {               // a fortieth of the chart's width, a tenth with shift
      const f = Math.min(1, Math.max(0, drawn.sx.f(state.at.E) + step * (e.shiftKey ? 0.1 : 0.025)));
      state.at = { E: drawn.sx.inv(f), key: state.at.key, q: null };
    } else if (turn) {        // the next thing drawn at this energy, in the order of the table
      const got = readings(), now = got.findIndex(r => r.s.key === state.at.key);
      if (!got.length) return;
      const next = got[(now + turn + got.length) % got.length];
      state.at = { E: state.at.E, key: next.s.key, q: next.s.calc ? null : next.q };
    } else if (e.key === 'Home') state.at = { E: drawn.x[0], key: state.at.key, q: null };
    else if (e.key === 'End') state.at = { E: drawn.x[1], key: state.at.key, q: null };
    else if (e.key === '+' || e.key === '=') { e.preventDefault(); return around(0.5); }
    else if (e.key === '-' || e.key === '_') { e.preventDefault(); return around(2); }
    else if (e.key === '0') { e.preventDefault(); return zoom(null); }
    else return;
    e.preventDefault();
    read();
  });

  // the chart and the panel are drawn to the width they have
  let wide = 0;
  new ResizeObserver(() => { const w = svg.parentElement.clientWidth; if (w && Math.abs(w - wide) > 1) { wide = w; draw(); } }).observe(svg.parentElement);

  // ---- the prose's numbers, from what the page was given ----
  {
    const D = X.data, then = { ...C, GF: 1.16637e-5, Vud: 0.9746, gA: -1.270, xi: 3.706 };          // Strumia and Vissani's constants
    const shift = (X.quasi('nuebar', 0.004) / X.quasi('nuebar', 0.004, then) - 1) * 100, ma = v => (X.quasi('numu', 1, { ...C, MA: v }) / X.quasi('numu', 1) - 1) * 100;
    const argon = X.material('argon'), top = X.GENIE.to, e39 = v => (v * 1e39).toFixed(1);
    const say = { resonance: energy(X.resonanceAt(), 2), gLV: C.gLV, gLA: C.gLA, GF: (C.GF * 1e5).toFixed(7), sin2: C.sin2, helm: C.helm, argon: X.heavy(argon).radius,
      MV2: C.MV2, xi: C.xi.toFixed(4), gA: C.gA.toFixed(4), MA: C.MA, Vud: C.Vud, points: D.points, papers: new Set(D.data.map(s => s.ref.split(' · ')[0])).size,
      shift: `${Math.abs(shift).toFixed(1)}% ${shift > 0 ? 'higher' : 'lower'}`, axial: `${(-ma(0.9)).toFixed(0)}% lower or ${ma(1.1).toFixed(0)}% higher`,
      tune: D.genie.tune, release: D.genie.release, genieTo: energy(top, 3), levels: D.marley.levels.length, capAt: energy(X.captureThreshold(), 3),
      seamM: e39(X.capture(X.GENIE.from)), seamG: e39(X.genieIn(argon, 'nue', X.CC, X.GENIE.from)),
      join: `${((X.genieIn(argon, 'numu', X.CC, top) / X.nucleons(argon) / X.deep('numu', 'cc', top).s - 1) * 100).toFixed(0)}%` };
    for (const span of document.querySelectorAll('[data-say]')) span.textContent = String(say[span.dataset.say]).replace('-', '−');
  }
  $('#result').hidden = false;
  choose();
})();
