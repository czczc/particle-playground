// The figure at the head of an element's or a material's page, from the JSON the page carries (#drawn): the isotopes of
// an element by half-life, or how far particles go in a material against their energy.
const figure = document.querySelector('.figure'), drawing = figure.querySelector('.drawing'), X = JSON.parse(document.querySelector('#drawn').textContent);
const RAISED = '⁰¹²³⁴⁵⁶⁷⁸⁹', raise = (n) => String(n).replace('-', '⁻').replace(/\d/g, (d) => RAISED[d]);
const text = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const three = (v) => (v >= 1000 ? Math.round(v).toLocaleString('en-US') : String(+v.toPrecision(3)));
const unit = (v, units) => { const [size, name] = units.find(([size]) => v >= size * 0.9995) ?? units.at(-1); return `${three(v / size)} ${name}`; };
const energy = (mev) => unit(mev * 1e6, [[1e12, 'TeV'], [1e9, 'GeV'], [1e6, 'MeV'], [1e3, 'keV'], [1, 'eV'], [1e-3, 'meV']]);
const length = (cm) => unit(cm, [[1e5, 'km'], [100, 'm'], [1, 'cm'], [0.1, 'mm'], [1e-4, 'µm'], [1e-7, 'nm']]);
const line = (x1, y1, x2, y2, more = '') => `<path d="M${x1.toFixed(1)} ${y1.toFixed(1)}L${x2.toFixed(1)} ${y2.toFixed(1)}" stroke="var(--rule)" ${more}/>`;

// ---- an element's isotopes ----

const YEAR = 31557600, STABLE = 99, SHORT = -9;                // the decimal logarithm of a half-life in seconds: shorter ones share a row
const TIMES = [[-9, '1 ns'], [-6, '1 µs'], [-3, '1 ms'], [0, '1 s'], [Math.log10(3600), '1 h'], [Math.log10(86400), '1 d'], ...[[0, '1 y'], [3, '1 ky'], [6, '1 My'], [9, '1 Gy'], [15, '10¹⁵ y'], [21, '10²¹ y']].map(([e, s]) => [Math.log10(YEAR) + e, s])];
const KIND = { a: 'alpha', f: 'fission', p: 'proton', '2p': 'proton', '3p': 'proton', n: 'neutron', '2n': 'neutron', '3n': 'neutron' };
const NAMES = { stable: 'stable', minus: 'β⁻', plus: 'ε or β⁺', alpha: 'α', fission: 'fission', proton: 'proton', neutron: 'neutron', other: 'other' };
const kind = ([, lt, , mode]) => (lt === STABLE ? 'stable' : KIND[mode] ?? (/^2?B-/.test(mode) ? 'minus' : /^2?EC/.test(mode) ? 'plus' : 'other'));

function isotopes(w, h) {
  const list = X.isotopes, l = 76, r = 12, low = list[0][0], count = list.at(-1)[0] - low + 1, step = Math.min(64, (w - l - r) / count), x = (a) => l + (a - low + 0.5) * step;
  const used = [...new Set(list.map(kind))], keys = Object.keys(NAMES).filter((k) => used.includes(k));
  const top = 118, foot = h - 30, row = 30, unknown = list.some((i) => i[1] === null), brief = list.some((i) => i[1] !== null && i[1] < SHORT);
  const rows = { unknown: foot - 16, brief: foot - 16 - (unknown ? row : 0) }, base = rows.brief - (brief ? row : unknown ? 0 : -8), longest = Math.max(1, ...list.map((i) => i[1]).filter((t) => t !== null && t !== STABLE)), high = longest + 1;
  const low10 = brief ? SHORT : Math.floor(Math.min(...list.map((i) => i[1] ?? 0)) - 0.5);
  const y = (lt) => (lt === null ? rows.unknown : lt < SHORT ? rows.brief : base - (lt - low10) / (high - low10) * (base - top)), side = Math.max(5, Math.min(24, step - 2));
  let out = '', at = l;
  for (const k of keys) { out += `<rect class="${k}" x="${at}" y="2" width="14" height="14"/><text class="small" x="${at + 19}" y="14">${NAMES[k]}</text>`; at += 34 + 7.6 * NAMES[k].length; }
  for (const [t, words] of TIMES) if (t < high && t >= low10) out += line(l, y(t), w - r, y(t)) + `<text class="small" x="${l - 8}" y="${y(t) + 5}" text-anchor="end">${words}</text>`;
  for (const [has, at, words] of [[unknown, rows.unknown, 'not known'], [brief, rows.brief, 'under 1 ns']]) if (has) out += `<text class="small" x="${l - 8}" y="${at + 5}" text-anchor="end">${words}</text>`;
  if (used.includes('stable')) out += `<text class="small" x="${l - 8}" y="96" text-anchor="end">stable</text>`;
  const every = [1, 2, 5, 10, 20].find((n) => n * step >= 30);
  for (const i of list) {
    const [a, lt, words, , share] = i, stable = lt === STABLE, name = `${raise(a)}${X.symbol}`, bar = share ? Math.max(2, share / 100 * 48) : 0;
    const mark = stable ? 78 : y(lt) - side / 2, said = `${name}, ${words || 'half-life not known'}${share ? `, ${three(share)}% of natural ${X.symbol}` : ''}`;
    out += `<a href="${X.root}/nuclide/${X.symbol}-${a}" aria-label="${text(said)}"><title>${text(said)}</title>`
      + (bar ? `<rect class="share" x="${x(a) - side / 2}" y="${mark - 2 - bar}" width="${side}" height="${bar}"/>` : '')
      + `<rect class="hit" x="${x(a) - step / 2}" y="20" width="${step}" height="${foot - 20}"/><rect class="${kind(i)}" x="${x(a) - side / 2}" y="${mark}" width="${side}" height="${stable ? 24 : side}"/>`
      + (share && step >= 30 ? `<text class="small" x="${x(a)}" y="${mark - 7 - bar}" text-anchor="middle">${three(share)}</text>` : '') + '</a>';
    if (a % every === 0) out += `<text class="small" x="${x(a)}" y="${foot + 18}" text-anchor="middle">${a}</text>`;
  }
  return `<svg class="isotopes" viewBox="0 0 ${w} ${h}">${out}<text class="small" x="${l - 8}" y="${foot + 18}" text-anchor="end">A</text></svg>`;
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

const DRAW = { isotopes, distances };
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
new ResizeObserver(draw).observe(drawing);
