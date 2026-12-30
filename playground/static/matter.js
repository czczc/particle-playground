// The figure at the head of an element's or a material's page, from the JSON the page carries (#drawn): what
// photons and neutrons meet in an element with its isotopes, or how far particles go in a material against their energy.
const figure = document.querySelector('.figure'), drawing = figure.querySelector('.drawing'), X = JSON.parse(document.querySelector('#drawn').textContent);
const RAISED = '⁰¹²³⁴⁵⁶⁷⁸⁹', raise = (n) => String(n).replace('-', '⁻').replace(/\d/g, (d) => RAISED[d]);
const text = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const three = (v) => (v >= 1000 ? Math.round(v).toLocaleString('en-US') : String(+v.toPrecision(3)));
const unit = (v, units) => { const [size, name] = units.find(([size]) => v >= size * 0.9995) ?? units.at(-1); return `${three(v / size)} ${name}`; };
const energy = (mev) => unit(mev * 1e6, [[1e12, 'TeV'], [1e9, 'GeV'], [1e6, 'MeV'], [1e3, 'keV'], [1, 'eV'], [1e-3, 'meV']]);
const length = (cm) => unit(cm, [[1e5, 'km'], [100, 'm'], [1, 'cm'], [0.1, 'mm'], [1e-4, 'µm'], [1e-7, 'nm']]);
const line = (x1, y1, x2, y2, more = '') => `<path d="M${x1.toFixed(1)} ${y1.toFixed(1)}L${x2.toFixed(1)} ${y2.toFixed(1)}" stroke="var(--rule)" ${more}/>`;

// ---- an element: photons and neutrons in it, what its isotopes do, and all of them ----

const YEAR = 31557600, STABLE = 99, SHORT = -9;                // the decimal logarithm of a half-life in seconds: shorter ones are as low as this
const TIMES = [[-9, '1 ns'], [-6, '1 µs'], [-3, '1 ms'], [0, '1 s'], [Math.log10(3600), '1 h'], [Math.log10(86400), '1 d'], ...[[0, '1 y'], [3, '1 ky'], [6, '1 My'], [9, '1 Gy']].map(([e, s]) => [Math.log10(YEAR) + e, s])];
const KIND = { a: 'alpha', f: 'fission', p: 'proton', '2p': 'proton', '3p': 'proton', n: 'neutron', '2n': 'neutron', '3n': 'neutron' };
const NAMES = { stable: 'stable', minus: 'β⁻', plus: 'ε or β⁺', alpha: 'α', fission: 'fission', proton: 'proton', neutron: 'neutron', other: 'other' };
const kind = ([, lt, , mode]) => (lt === STABLE ? 'stable' : KIND[mode] ?? (/^2?B-/.test(mode) ? 'minus' : /^2?EC/.test(mode) ? 'plus' : 'other'));
const named = (a) => raise(a) + X.symbol, percent = (v) => (v > 99.95 ? '100' : v < 0.01 ? 'under 0.01' : String(+v.toPrecision(v < 10 ? 2 : 3)));
const link = (a, said, inside) => `<a href="${X.root}/nuclide/${X.symbol}-${a}" aria-label="${text(said)}"><title>${text(said)}</title>${inside}</a>`;

/** every isotope as a column, the taller the longer it lives; `alone`: with a scale, where there is nothing else to draw */
function isotopes(w, h, alone) {
  const list = X.isotopes, l = alone ? 62 : 0, top = 26, foot = h - 22, low = list[0][0], step = Math.min(alone ? 170 : 110, (w - l) / (list.at(-1)[0] - low + 1)), x = (a) => l + (a - low) * step;
  const times = list.map((i) => i[1]).filter((t) => t !== null && t !== STABLE), t0 = Math.max(SHORT, Math.min(0, ...times) - 1), t1 = Math.max(4, ...times) + 1.5;
  const y = (t) => (t === STABLE ? top : foot - (t === null ? 3 : Math.max(4, (Math.max(t, t0) - t0) / (t1 - t0) * 0.86 * (foot - top))));
  const every = [1, 2, 5, 10, 20].find((n) => n * step >= 31), gap = Math.max(1, Math.min(3, step * 0.08)), natural = new Set(X.natural.map(([a]) => a));
  let out = w < 600 ? '' : `<text class="head" x="0" y="13">Isotopes</text>`, at = w < 600 ? 0 : 76;
  for (const k of Object.keys(NAMES).filter((k) => list.some((i) => kind(i) === k) && (w >= 600 || k !== 'other'))) { out += `<rect class="${k}" x="${at}" y="2" width="13" height="13"/><text class="small" x="${at + 18}" y="13">${NAMES[k]}</text>`; at += w < 600 ? 24 + 6.8 * NAMES[k].length : 32 + 7.6 * NAMES[k].length; }
  if (alone) for (const [t, words] of TIMES) if (t > t0 && t < t1) out += line(l, y(t), w, y(t)) + `<text class="small" x="${l - 8}" y="${y(t) + 5}" text-anchor="end">${words}</text>`;
  for (const i of list) {
    const [a, t, words, , share] = i, label = t === STABLE ? 'stable' : words, wide = label && step >= 8 * label.length + 6, inside = foot - y(t) > 24;
    out += link(a, `${named(a)}, ${label || 'half-life not known'}${share ? `, ${percent(share)}% of natural ${X.symbol}` : ''}`,
      `<rect class="hit" x="${x(a)}" y="${top - 2}" width="${step}" height="${h - top + 2}"/><rect class="${kind(i)}" x="${x(a) + gap / 2}" y="${y(t)}" width="${step - gap}" height="${foot - y(t)}"/>`
      + (wide ? `<text class="on" x="${x(a) + step / 2}" y="${inside ? y(t) + 17 : y(t) - 6}" text-anchor="middle">${text(label)}</text>` : '')
      + (a % every === 0 ? `<text class="${natural.has(a) ? 'natural' : 'small'}" x="${Math.max(12, Math.min(x(a) + step / 2, w - 12))}" y="${foot + 17}" text-anchor="middle">${step >= 46 ? named(a) : a}</text>` : ''));
  }
  return `<svg class="isotopes" viewBox="0 0 ${w} ${h}">${out}</svg>`;
}

/** the natural isotopes' shares of the atoms, and below of the thermal neutrons absorbed, tied to each other */
function shares(w) {
  const l = w < 600 ? 0 : 142, deep = 22, y0 = l ? 0 : 18, y1 = l ? 40 : 60, h = y1 + deep, W = w - l, most = X.natural.reduce((m, i) => (i[2] > m[2] ? i : m));
  let out = l ? `<text class="head" x="0" y="${y0 + 16}">Atoms</text><text class="head" x="0" y="${y1 + 16}">Thermal absorption</text>` : '<text class="head" x="0" y="13">Atoms above, thermal absorption below</text>';
  const all = [0, X.natural.reduce((s, i) => s + i[1], 0), X.natural.reduce((s, i) => s + i[2], 0)], at = [0, l, l];
  X.natural.forEach((i, k) => {
    const [a] = i, [, p, q] = [0, i[1] / all[1], i[2] / all[2]], tone = i === most ? 'most' : k % 2 ? 'odd' : 'even', x = [at[1], at[2]], ww = [p * W, q * W];
    const part = (y, x, w, v) => { const long = `${named(a)} ${percent(100 * v)}%`, words = w >= 8.2 * long.length + 4 ? long : w >= 8.2 * named(a).length + 4 ? named(a) : ''; return `<rect class="${tone}" x="${x}" y="${y}" width="${Math.max(0.6, w - 1)}" height="${deep}"/>` + (words ? `<text class="${tone}" x="${x + w / 2}" y="${y + 16}" text-anchor="middle">${words}</text>` : ''); };
    out += link(a, `${named(a)}, ${percent(100 * p)}% of the atoms and ${percent(100 * q)}% of the absorption of thermal neutrons`,
      `<path class="tie ${tone}" d="M${x[0]} ${y0 + deep}L${x[0] + Math.max(0.6, ww[0] - 1)} ${y0 + deep}L${x[1] + Math.max(0.6, ww[1] - 1)} ${y1}L${x[1]} ${y1}Z"/>` + part(y0, x[0], ww[0], p) + part(y1, x[1], ww[1], q));
    at[1] += ww[0]; at[2] += ww[1];
  });
  return `<svg class="shares" viewBox="0 0 ${w} ${h}" style="block-size: ${h}px">${out}</svg>`;
}

const BEAMS = {
  photon: { at: 1, e: [1e-3, 20], deep: 7, curves: [['all', 'total', 's0'], ['pe', 'photoelectric', 's7'], ['inc', 'Compton', 's3'], ['coh', 'coherent', 's5'], ['pair', 'pairs', 's4']] },
  neutron: { at: 2.53e-8, e: [1e-9, 20], deep: 9, curves: [['el', 'elastic', 's1'], ['n', 'inelastic', 's6'], ['gone', 'absorption', 's8'], ['f', 'fission', 's4']] },
};
const amount = (v) => (v >= 1000 && v < 1e6 ? Math.round(+v.toPrecision(3)).toLocaleString('en-US') : v >= 0.001 && v < 1e6 ? String(+v.toPrecision(3)) : (([m, e]) => `${m} × 10${raise(+e)}`)(v.toExponential(1).split('e')));

function beam(box) {
  const key = box.dataset.beam, B = BEAMS[key], D = X[key], place = box.querySelector('.plot'), words = box.querySelector('.xs-legend');
  if (key === 'photon') { const whole = D.e.map((_, i) => D.pe[i] + D.inc[i] + D.coh[i] + D.pair[i]); D.curves = { all: [D.e, whole] }; for (const k of ['pe', 'inc', 'coh', 'pair']) D.curves[k] = [D.e, D[k]]; } else D.curves = D;
  for (const k in D.curves) if (Array.isArray(D.curves[k]) && D.curves[k].length === 2) { const [e, v] = D.curves[k], has = e.map((_, i) => i).filter((i) => v[i] > 0); D.curves[k] = [has.map((i) => e[i]), has.map((i) => v[i])]; }
  const list = B.curves.filter(([k]) => D.curves[k]), tops = Math.max(...list.flatMap(([k]) => D.curves[k][1].reduce((m, v) => Math.max(m, v), 0)));
  const least = Math.min(...list.flatMap(([k]) => D.curves[k][1].reduce((m, v) => (v > 0 ? Math.min(m, v) : m), Infinity)));
  const v1 = Math.ceil(Math.log10(tops)), v0 = Math.max(v1 - B.deep, Math.floor(Math.log10(least)));
  let here = B.at, X0;
  const tell = () => {
    const found = list.map(([k, name, tone]) => [name, tone, value(D.curves[k], here)]);
    words.innerHTML = `<li><b>${here === 2.53e-8 ? 'thermal' : energy(here)}</b></li>` + found.map(([name, tone, v]) => `<li class="${tone}"><span class="xs-key"></span>${name} <b>${v > 0 ? amount(v) : '–'}</b></li>`).join('');
    const x = X0.x(here), hair = place.querySelector('.xs-hair');
    hair.innerHTML = `<line x1="${x}" x2="${x}" y1="${X0.top}" y2="${X0.foot}"/>` + found.filter(([, , v]) => v >= 10 ** v0).map(([, tone, v]) => `<circle class="${tone}" cx="${x}" cy="${X0.y(v)}" r="4.5"/>`).join('');
  };
  const draw = () => {
    const w = place.clientWidth, h = place.clientHeight, l = 46, r = 8, top = 8, foot = h - 24;
    if (w < 80 || h < 80) return;
    const [e0, e1] = B.e.map(Math.log10), x = (e) => l + (Math.log10(e) - e0) / (e1 - e0) * (w - l - r), y = (v) => foot - (Math.log10(v) - v0) / (v1 - v0) * (foot - top);
    X0 = { x, y, top, foot, energy: (px) => 10 ** Math.min(e1, Math.max(e0, e0 + (px - l) / (w - l - r) * (e1 - e0))) };
    let out = '';
    const each = Math.ceil(62 / ((w - l) / (e1 - e0))), up = Math.ceil((v1 - v0) * 24 / (foot - top));
    for (let e = Math.ceil(e0 - 1e-9); e <= e1; e += 1) { out += line(x(10 ** e), top, x(10 ** e), foot); if ((e + 9) % each === 0) out += `<text class="small" x="${Math.min(x(10 ** e), w - 24)}" y="${foot + 17}" text-anchor="middle">${energy(10 ** e)}</text>`; }
    for (let v = v0; v <= v1; v++) { out += line(l, y(10 ** v), w - r, y(10 ** v)); if ((v1 - v) % up === 0) out += `<text class="small" x="${l - 6}" y="${y(10 ** v) + 5}" text-anchor="end">${v > 3 || v < -3 ? `10${raise(v)}` : +(10 ** v).toPrecision(1)}</text>`; }
    const id = `in-${key}`;
    out += `<clipPath id="${id}"><rect x="${l}" y="${top}" width="${w - l - r}" height="${foot - top}"/></clipPath><g clip-path="url(#${id})">`
      + [...list].reverse().map(([k, name, tone]) => `<path class="xs-curve ${tone}" d="M${D.curves[k][0].map((e, i) => `${x(e).toFixed(1)} ${y(D.curves[k][1][i]).toFixed(1)}`).join('L')}"><title>${name}</title></path>`).join('') + '</g>';
    if (D.edge) { const v = value(D.curves.all, D.edge * 1.0000001); out += `<text class="on" x="${x(D.edge) + 8}" y="${y(v) + 1}">K edge ${+(D.edge * 1000).toPrecision(4)} keV</text>`; }
    place.innerHTML = `<svg class="xs-table distances" viewBox="0 0 ${w} ${h}">${out}<g class="xs-hair"></g></svg>`;
    tell();
  };
  const point = (e) => { here = X0.energy(e.clientX - place.getBoundingClientRect().left); tell(); };
  place.addEventListener('pointermove', point); place.addEventListener('pointerdown', point);
  place.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') { here = B.at; tell(); } });
  place.addEventListener('keydown', (e) => {
    const by = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (!by) return;
    e.preventDefault(); here = X0.energy(X0.x(here) + by * (e.shiftKey ? 40 : 8)); tell();
  });
  new ResizeObserver(draw).observe(place);
}

// ---- distances in a material ----

const CURVES = { photon: ['Photon', 's2'], neutron: ['Neutron', 's7'], electron: ['Electron', 's1'], muon: ['Muon', 's6'], proton: ['Proton', 's5'] };
const legend = figure.querySelector('.xs-legend');
let read = 1, plot = null;                                    // the energy that is read, MeV

/** a curve's value at an energy, along a straight line in log-log, or null beyond its ends */
function value([e, d], at) {
  if (at < e[0] * 0.999 || at > e.at(-1) * 1.001) return null;
  const k = Math.max(1, Math.min(e.length - 1, e.findIndex((v) => v >= at))), f = Math.min(1, Math.max(0, Math.log(at / e[k - 1]) / Math.log(e[k] / e[k - 1])));
  return Math.exp(Math.log(d[k - 1]) + f * Math.log(d[k] / d[k - 1]));
}
function say() {
  const found = Object.entries(X.curves).map(([k, c]) => [k, value(c, read)]);
  legend.innerHTML = `<li><b>${energy(read)}</b></li>` + Object.keys(CURVES).filter((k) => X.curves[k])
    .map((k) => { const v = found.find(([n]) => n === k)[1]; return `<li class="${CURVES[k][1]}"><span class="xs-key"></span>${CURVES[k][0]} <b>${v === null ? '–' : length(v)}</b></li>`; }).join('');
  const hair = drawing.querySelector('.xs-hair'), x = plot.x(read);
  hair.innerHTML = `<line x1="${x}" x2="${x}" y1="${plot.top}" y2="${plot.foot}"/>` + found.filter(([, v]) => v !== null).map(([k, v]) => `<circle class="${CURVES[k][1]}" cx="${x}" cy="${plot.y(v)}" r="5"/>`).join('');
}
function distances(w, h) {
  const all = Object.values(X.curves), l = 62, r = 14, top = 10, foot = h - 28;
  const e0 = Math.floor(Math.log10(Math.min(...all.map((c) => c[0][0]))) + 1e-6), e1 = Math.ceil(Math.log10(Math.max(...all.map((c) => c[0].at(-1)))) - 1e-6);
  const d0 = Math.floor(Math.log10(Math.min(...all.flatMap((c) => c[1])))), d1 = Math.ceil(Math.log10(Math.max(...all.flatMap((c) => c[1]))));
  const x = (e) => l + (Math.log10(e) - e0) / (e1 - e0) * (w - l - r), y = (d) => foot - (Math.log10(d) - d0) / (d1 - d0) * (foot - top);
  plot = { x, y, top, foot, energy: (px) => 10 ** Math.min(e1, Math.max(e0, e0 + (px - l) / (w - l - r) * (e1 - e0))) };
  let out = '';
  for (let e = e0; e <= e1; e++) { out += line(x(10 ** e), top, x(10 ** e), foot); if ((e + 9) % (w < 600 ? 3 : (w - l) / (e1 - e0) < 74 ? 2 : 1) === 0) out += `<text class="small" x="${x(10 ** e)}" y="${foot + 19}" text-anchor="${e === e1 ? 'end' : 'middle'}">${energy(10 ** e)}</text>`; }
  const every = Math.ceil((d1 - d0) * 24 / (foot - top));
  for (let d = d0; d <= d1; d++) { out += line(l, y(10 ** d), w - r, y(10 ** d)); if ((d - d0) % every === 0) out += `<text class="small" x="${l - 8}" y="${y(10 ** d) + 5}" text-anchor="end">${length(10 ** d)}</text>`; }
  out += line(l, y(X.x0), w - r, y(X.x0), 'style="stroke: var(--ink)" stroke-dasharray="7 5"');
  for (const [k, [name, colour]] of Object.entries(CURVES)) if (X.curves[k]) out += `<path class="xs-curve ${colour}" d="M${X.curves[k][0].map((e, i) => `${x(e).toFixed(1)} ${y(X.curves[k][1][i]).toFixed(1)}`).join('L')}"><title>${name}</title></path>`;
  out += `<text class="small" x="${l + 6}" y="${y(X.x0) - 7}">radiation length ${length(X.x0)}</text>`;
  return `<svg class="xs-table distances" viewBox="0 0 ${w} ${h}">${out}<g class="xs-hair"></g></svg>`;
}

// ---- drawn to the room there is ----

const DRAW = { element: (w, h) => isotopes(w, h, drawing.classList.contains('alone')), distances };
function draw() {
  const box = drawing.getBoundingClientRect();
  if (!box.width || !box.height) return;
  drawing.innerHTML = DRAW[X.figure](Math.round(box.width), Math.round(box.height));
  if (X.figure === 'distances') say();
}
if (X.figure === 'distances') {
  legend.classList.add('xs-table');
  const point = (e) => { read = plot.energy(e.clientX - drawing.getBoundingClientRect().left); say(); };
  drawing.addEventListener('pointermove', point); drawing.addEventListener('pointerdown', point);
  drawing.addEventListener('keydown', (e) => {
    const by = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (!by) return;
    e.preventDefault(); read = plot.energy(plot.x(read) + by * (e.shiftKey ? 40 : 8)); say();
  });
}
figure.hidden = false;
if (X.figure === 'element') {
  figure.querySelectorAll('.beam').forEach(beam);
  const made = figure.querySelector('.made');
  if (made) new ResizeObserver(() => { made.innerHTML = shares(Math.round(made.clientWidth)); }).observe(made);
}
new ResizeObserver(draw).observe(drawing);
