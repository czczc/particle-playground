/* The cross-section plot of a nuclide page. A figure.xs names the API address of its curves (data-curves, data-state)
   and the table whose checkboxes say which reactions are drawn (data-table). A curve is asked for when its box is
   first ticked: /api/lib81/<nuclide>/<mt> gives MeV and barns; the plot is log-log, in eV and barns.
   Between two kept points a curve is a straight line in log-log, which is how the site thinned it. */
const SVG = 'http://www.w3.org/2000/svg';
const FLOOR = Math.log(1e-12);                 // barns: nothing
const DEEP = Math.log(1e8);                    // the plot shows at most this far below its highest point
const M = { l: 58, r: 14, t: 22, b: 30 };
const SUP = { '-': '⁻', 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹' };
const UNITS = [[1e6, 'MeV'], [1e3, 'keV'], [1, 'eV'], [1e-3, 'meV'], [1e-6, 'µeV']];

const el = (name, attrs = {}) => { const e = document.createElementNS(SVG, name); for (const k in attrs) e.setAttribute(k, attrs[k]); return e; };
const html = (name, cls, text) => { const e = document.createElement(name); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const trim = (v, digits) => String(Number(v.toPrecision(digits)));
const power = k => '10' + [...String(k)].map(c => SUP[c]).join('');

function energy(ev, digits = 4) {
  const [size, unit] = UNITS.find(u => ev >= u[0] * 0.99995) || UNITS[UNITS.length - 1];
  return trim(ev / size, digits) + ' ' + unit;
}
function barns(b, digits = 4) {
  if (!(b > 1e-12)) return 'none';
  if (b >= 1e-3 && b < 1e6) return Number(b.toPrecision(digits)).toLocaleString('en-US', { maximumSignificantDigits: digits }) + ' b';
  const k = Math.floor(Math.log10(b) + 1e-9);
  return trim(b / 10 ** k, digits) + ' × ' + power(k) + ' b';
}

/* Where to put the marks on a logarithmic axis from 10^l0 to 10^l1 with room for about `room` labels:
   whole decades, or 1-2-5 within decades, or evenly spaced values once less than a decade is in view. */
function marks(l0, l1, room) {
  const span = l1 - l0, out = [];
  if (span >= 1) {
    const every = 3 * span <= room * 1.25 ? 0 : Math.max(1, Math.ceil(span / room));
    for (let k = Math.floor(l0); k <= Math.ceil(l1); k++) {
      for (const m of every ? [1] : [1, 2, 5]) {
        const at = k + Math.log10(m);
        if (at >= l0 - 1e-9 && at <= l1 + 1e-9 && (!every || k % every === 0)) out.push({ at, digits: 1, decade: m === 1 ? k : null });
      }
    }
    return out;
  }
  const v0 = 10 ** l0, v1 = 10 ** l1, rough = (v1 - v0) / room, unit = 10 ** Math.floor(Math.log10(rough));
  const step = unit * [1, 2, 5, 10].find(m => m * unit >= rough);
  for (let i = Math.ceil(v0 / step - 1e-9); i * step <= v1 * (1 + 1e-12); i++) {
    out.push({ at: Math.log10(i * step), digits: Math.max(1, Math.ceil(Math.log10(i * step / step) + 1e-9) + 1), decade: null });
  }
  return out;
}

function seat(xs, x) {                         // the last index i with xs[i] <= x, or -1
  let lo = -1, hi = xs.length;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (xs[m] <= x) lo = m; else hi = m; }
  return lo;
}
function at(c, x) {                            // ln of barns at ln of eV, or null where the curve does not reach
  if (x < c.x[0] || x > c.x[c.x.length - 1]) return null;
  const i = Math.min(seat(c.x, x), c.x.length - 2);
  return c.y[i] + (c.y[i + 1] - c.y[i]) * (x - c.x[i]) / (c.x[i + 1] - c.x[i]);
}

function plot(figure) {
  const table = document.getElementById(figure.dataset.table);
  const boxes = [...table.querySelectorAll('input[type=checkbox]')];
  const frame = figure.querySelector('.xs-plot'), svg = frame.querySelector('svg');
  const legend = figure.querySelector('.xs-legend'), where = figure.querySelector('.xs-at'), said = figure.querySelector('.xs-said');
  const note = figure.querySelector('.xs-note'), form = figure.querySelector('form');
  const curves = new Map();                    // reaction number -> { x, y }: natural logs of eV and of barns
  let view = null, cross = null, drag = null, scale = null;

  const drawn = () => boxes.filter(b => b.checked && curves.has(b.value)).map(b => ({ box: b, mt: b.value, name: b.dataset.name, slot: +b.dataset.slot, c: curves.get(b.value) }));
  const whole = list => [Math.min(...list.map(d => d.c.x[0])), Math.max(...list.map(d => d.c.x[d.c.x.length - 1]))];
  const look = d => 's' + d.slot + (d.slot ? '' : ' d' + d.mt % 3);

  async function load(box) {
    note.textContent = `Loading ${box.dataset.name}…`;
    note.setAttribute('role', 'status');
    try {
      const answer = await fetch(`${figure.dataset.curves}/${box.value}?state=${figure.dataset.state}`, { signal: AbortSignal.timeout(30000) });
      if (!answer.ok) throw new Error(`${answer.status} from ${answer.url}`);
      const d = await answer.json();
      curves.set(box.value, { x: Float64Array.from(d.energy, e => Math.log(e * 1e6)), y: Float64Array.from(d.sigma, s => (s > 1e-12 ? Math.log(s) : FLOOR)) });
      if (note.textContent.includes(box.dataset.name)) note.textContent = '';
    } catch (e) {
      const again = html('button', '', 'Try again');
      again.type = 'button';
      again.addEventListener('click', () => load(box));
      note.setAttribute('role', 'alert');
      note.replaceChildren(`The curve for ${box.dataset.name} could not be loaded: the site did not answer. `, again);
    }
    draw();
  }

  function draw() {
    const list = drawn(), W = frame.clientWidth, H = svg.clientHeight;
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    svg.replaceChildren();
    legend.replaceChildren(...list.map(d => {
      const li = html('li');
      li.append(html('span', 'xs-key ' + look(d)), html('span', '', d.name), html('b', 'num'));
      return li;
    }));
    if (!list.length || W < 120) { scale = null; where.textContent = list.length ? '' : 'Tick a reaction in the table below to draw it.'; return; }
    const [x0, x1] = view || whole(list);
    let top = -Infinity, low = Infinity;
    for (const { c } of list) {
      const i = Math.max(seat(c.x, x0), 0), j = Math.min(seat(c.x, x1) + 1, c.x.length - 1);
      for (const y of [at(c, x0), at(c, x1)]) if (y != null) { top = Math.max(top, y); low = Math.min(low, y); }
      for (let k = i; k <= j; k++) if (c.x[k] >= x0 && c.x[k] <= x1) { top = Math.max(top, c.y[k]); low = Math.min(low, c.y[k]); }
    }
    if (top === -Infinity) { top = 0; low = -1; }                       // nothing drawn reaches this window
    low = Math.max(low, top - DEEP);
    let l0 = low / Math.LN10, l1 = top / Math.LN10;
    if (l1 - l0 >= 2) { l0 = Math.floor(l0 + 1e-9); l1 = Math.ceil(l1 - 1e-9); } else { const pad = Math.max(0.06 * (l1 - l0), 0.004); l0 -= pad; l1 += pad; }
    const y0 = l0 * Math.LN10, y1 = l1 * Math.LN10;
    const X = x => M.l + (x - x0) / (x1 - x0) * (W - M.l - M.r), Y = y => H - M.b - (y - y0) / (y1 - y0) * (H - M.t - M.b);
    scale = { x0, x1, X, W, H, list };

    const grid = el('g', { class: 'xs-grid' }), text = el('g', { class: 'xs-text' });
    for (const m of marks(x0 / Math.LN10, x1 / Math.LN10, Math.max(2, Math.floor((W - M.l - M.r) / 84)))) {
      const x = X(m.at * Math.LN10).toFixed(1);
      grid.append(el('line', { x1: x, x2: x, y1: M.t, y2: H - M.b }));
      const t = el('text', { x, y: H - M.b + 17, 'text-anchor': +x > W - 34 ? 'end' : 'middle' });
      t.textContent = energy(10 ** m.at, Math.max(m.digits, 3));
      text.append(t);
    }
    for (const m of marks(l0, l1, Math.max(2, Math.floor((H - M.t - M.b) / 44)))) {
      const y = Y(m.at * Math.LN10).toFixed(1);
      grid.append(el('line', { x1: M.l, x2: W - M.r, y1: y, y2: y }));
      const t = el('text', { x: M.l - 7, y: +y + 4, 'text-anchor': 'end' });
      t.textContent = m.decade != null && (m.decade < -3 || m.decade > 3) ? power(m.decade) : trim(10 ** m.at, Math.max(m.digits, 3));
      text.append(t);
    }
    const unit = el('text', { x: M.l - 7, y: 12, 'text-anchor': 'end' });
    unit.textContent = 'barns';
    text.append(unit);
    const id = 'clip-' + figure.dataset.table;
    const clip = el('clipPath', { id });
    clip.append(el('rect', { x: M.l, y: M.t, width: W - M.l - M.r, height: H - M.t - M.b }));
    const lines = el('g', { 'clip-path': `url(#${id})` });
    const px = v => Math.max(-9999, Math.min(9999, v)).toFixed(1);
    for (const d of list) {                                             // the total first, so under the others
      const { x, y } = d.c, i = Math.max(seat(x, x0), 0), j = Math.min(seat(x, x1) + 1, x.length - 1);
      let path = '';
      if (j - i < 3 * W) {
        for (let k = i; k <= j; k++) path += (k === i ? 'M' : 'L') + px(X(x[k])) + ' ' + px(Y(y[k]));
      } else {                                                          // many points to a pixel: its first, lowest, highest and last
        let col = null, first, lo, hi, last;
        const put = () => { path += (path ? 'L' : 'M') + col + ' ' + px(Y(first)) + 'L' + col + ' ' + px(Y(lo)) + 'L' + col + ' ' + px(Y(hi)) + 'L' + col + ' ' + px(Y(last)); };
        for (let k = i; k <= j; k++) {
          const c = px(Math.round(X(x[k]) * 2) / 2);
          if (c !== col) { if (col != null) put(); col = c; first = lo = hi = y[k]; }
          lo = Math.min(lo, y[k]); hi = Math.max(hi, y[k]); last = y[k];
        }
        put();
      }
      lines.append(el('path', { class: 'xs-curve ' + look(d), d: path }));
    }
    const frameBox = el('rect', { class: 'xs-frame', x: M.l, y: M.t, width: W - M.l - M.r, height: H - M.t - M.b });
    const hair = el('g', { class: 'xs-hair' }), band = el('rect', { class: 'xs-band', y: M.t, height: H - M.t - M.b, width: 0 });
    svg.append(clip, grid, frameBox, text, lines, band, hair);
    svg.setAttribute('aria-label', `Cross sections against the neutron's energy from ${energy(Math.exp(x0))} to ${energy(Math.exp(x1))}, both on logarithmic scales: ${list.map(d => d.name).join('; ')}.`);
    if (document.activeElement !== form.lo) form.lo.value = trim(Math.exp(x0), 5);
    if (document.activeElement !== form.hi) form.hi.value = trim(Math.exp(x1), 5);
    scale.Y = Y; scale.hair = hair; scale.band = band;
    read(cross, false);
  }

  function read(x, aloud) {                    // the reading line at ln of eV, or none
    if (!scale) return;
    cross = x == null ? null : Math.max(scale.x0, Math.min(scale.x1, x));
    scale.hair.replaceChildren();
    const values = scale.list.map(d => (cross == null ? null : at(d.c, cross)));
    [...legend.children].forEach((li, k) => { li.lastChild.textContent = cross == null ? '' : values[k] == null ? 'none here' : barns(Math.exp(values[k])); });
    where.textContent = cross == null ? 'Point at the plot, or use the arrow keys on it, to read the curves at an energy.' : `At ${energy(Math.exp(cross), 5)}`;
    if (cross == null) return;
    const x1 = scale.X(cross).toFixed(1);
    scale.hair.append(el('line', { x1, x2: x1, y1: M.t, y2: scale.H - M.b }));
    scale.list.forEach((d, k) => { if (values[k] != null && values[k] > FLOOR) scale.hair.append(el('circle', { class: look(d), cx: x1, cy: scale.Y(values[k]).toFixed(1), r: 4 })); });
    if (aloud) said.textContent = `At ${energy(Math.exp(cross), 5)}: ` + scale.list.map((d, k) => `${d.name} ${values[k] == null ? 'none' : barns(Math.exp(values[k])).replace(/ b$/, ' barns')}`).join('; ');
  }

  const zoom = (a, b) => { if (b - a > 1e-7) { view = [a, b]; draw(); } };
  const all = () => { view = null; draw(); };
  const inside = e => { const r = svg.getBoundingClientRect(), s = scale; return s.x0 + (Math.max(M.l, Math.min(s.W - M.r, e.clientX - r.left)) - M.l) / (s.W - M.l - M.r) * (s.x1 - s.x0); };

  svg.addEventListener('pointerdown', e => {
    if (!scale || e.button) return;
    svg.setPointerCapture(e.pointerId);
    drag = inside(e);
  });
  svg.addEventListener('pointermove', e => {
    if (!scale) return;
    const x = inside(e);
    if (drag == null) return read(x, false);
    const a = scale.X(Math.min(drag, x)), b = scale.X(Math.max(drag, x));
    scale.band.setAttribute('x', a.toFixed(1));
    scale.band.setAttribute('width', (b - a).toFixed(1));
  });
  svg.addEventListener('pointerup', e => {
    if (!scale || drag == null) return;
    const x = inside(e), from = drag;
    drag = null;
    scale.band.setAttribute('width', 0);
    if (Math.abs(scale.X(x) - scale.X(from)) > 6) zoom(Math.min(from, x), Math.max(from, x)); else read(x, false);
  });
  svg.addEventListener('pointercancel', () => { drag = null; if (scale) scale.band.setAttribute('width', 0); });
  svg.addEventListener('pointerleave', e => { if (drag == null && e.pointerType === 'mouse') read(null, false); });
  svg.addEventListener('dblclick', all);
  frame.addEventListener('keydown', e => {
    if (!scale) return;
    const { x0, x1 } = scale, span = x1 - x0, here = cross ?? (x0 + x1) / 2, step = span / (e.shiftKey ? 10 : 100);
    if (e.key === 'ArrowLeft') read(here - step, true);
    else if (e.key === 'ArrowRight') read(here + step, true);
    else if (e.key === 'Home') read(x0, true);
    else if (e.key === 'End') read(x1, true);
    else if (e.key === '+' || e.key === '=') { zoom(here - span / 4, here + span / 4); read(here, true); }
    else if (e.key === '-') { const [a, b] = whole(scale.list); zoom(Math.max(a, here - span), Math.min(b, here + span)); read(here, true); }
    else if (e.key === 'Escape') all();
    else return;
    e.preventDefault();
  });
  form.addEventListener('submit', e => {
    e.preventDefault();
    const a = Number(form.lo.value), b = Number(form.hi.value);
    form.lo.setCustomValidity(a > 0 && b > a ? '' : 'Two energies in eV, the first the lower: 1 and 1e4.');
    if (form.reportValidity()) zoom(Math.log(a), Math.log(b));
  });
  form.addEventListener('input', () => form.lo.setCustomValidity(''));
  form.querySelector('.xs-all').addEventListener('click', all);
  for (const box of boxes) box.addEventListener('change', () => (box.checked && !curves.has(box.value) ? load(box) : draw()));
  new ResizeObserver(draw).observe(frame);
  figure.hidden = false;
  table.classList.add('xs-live');
  for (const box of boxes) if (box.checked) load(box);
}

for (const figure of document.querySelectorAll('figure.xs')) plot(figure);
