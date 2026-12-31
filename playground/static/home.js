// The home page's map. The page itself has the places and their links; this draws the land under them from
// /api/home/map (playground/homemap.py), and the particle islands, and says what is under the pointer.
import { ask } from './app-data.js';

const map = document.querySelector('.map'), $ = (s) => document.querySelector(s);
const land = $('.land > canvas'), ways = $('.ways'), isles = $('.islands > svg'), tip = $('.tip');
const { n0: N0, z1: Z1, w: WIDE, h: HIGH } = JSON.parse(map.dataset.frame), root = map.dataset.root;
const colour = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

const D = await ask(map.dataset.map, $('.status'), 'the map');
$('.status').textContent = '';

// ---- the land: heights on a grid of nuclides ----
// A nuclide without a mass takes the mean of its neighbours', and so does a rim around the land, for the slopes to run
// out over. Then two light smoothings, or the pairing of nucleons would rib every slope. The tip has the numbers unsmoothed.

const W = 192, H = 124, OFF = 4, at = new Map(), lowest = new Map();         // row z + 1, column n + OFF
const raw = new Float32Array(W * H).fill(NaN), known = new Uint8Array(W * H);
for (const r of D.nuc) {
  const [z, n, height] = r, i = (z + 1) * W + n + OFF;
  known[i] = 1;
  at.set(z * 1000 + n, r);
  if (height !== null) raw[i] = height;
  if (height === 0) lowest.set(z + n, r);
}
const SIDES = [-1, 1, -W, W], AROUND = [...SIDES, -W - 1, W + 1, W - 1, 1 - W];

function each(from, cells, weight, only) {
  const to = from.slice();
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
    const i = y * W + x, empty = Number.isNaN(from[i]);
    if (empty !== only) continue;
    let sum = empty ? 0 : from[i] * weight, count = empty ? 0 : weight;
    for (const d of cells) if (!Number.isNaN(from[i + d])) { sum += from[i + d]; count++; }
    if (count) to[i] = sum / count;
  }
  return to;
}
let heights = raw;
for (let k = 0; k < 6; k++) heights = each(heights, AROUND, 0, true);
heights = each(each(heights, SIDES, 3, false), SIDES, 2, false).map((v) => Number.isNaN(v) ? 0 : v);

// The colours of the land from the valley floor up, MeV; and what the shaded side turns to.
const RAMP = [[0, [118, 160, 84]], [3, [160, 186, 110]], [8, [214, 205, 146]], [15, [203, 166, 110]], [25, [165, 124, 90]], [40, [246, 243, 236]]];
const SHADE = [74, 47, 28], STEP = 5;                                         // a contour every 5 MeV
function tint(v) {
  let k = 1;
  while (k < RAMP.length - 1 && RAMP[k][0] < v) k++;
  const [a, from] = RAMP[k - 1], [b, to] = RAMP[k], t = Math.max(0, Math.min(1, (v - a) / (b - a)));
  return from.map((c, j) => c + (to[j] - c) * t);
}

function relief() {
  const box = land.getBoundingClientRect();
  if (!box.width || !box.height) return;
  const w = land.width = Math.min(1900, Math.round(box.width * Math.min(2, devicePixelRatio || 1)));
  const h = land.height = Math.round(w * box.height / box.width);
  const u = w / WIDE, v = h / HIGH, g = land.getContext('2d');
  for (const [name, reach] of [['--shoal', 2.7], ['--shallows', 1.5]]) {
    g.fillStyle = colour(name);
    for (const [z, n] of D.nuc) { g.beginPath(); g.ellipse((n - N0 + 0.5) * u, (Z1 - z - 0.5) * v, reach * u, reach * v, 0, 0, 7); g.fill(); }
  }

  const image = g.getImageData(0, 0, w, h), px = image.data, e = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const zf = Z1 - (y + 0.5) / v - 0.5, z = Math.floor(zf), b = zf - z;
    if (z < -1 || z > H - 3) continue;
    for (let x = 0; x < w; x++) {
      const nf = (x + 0.5) / u + N0 - 0.5, n = Math.floor(nf), a = nf - n, i = (z + 1) * W + n + OFF;
      if (n < -OFF || n > W - OFF - 2) continue;
      e[y * w + x] = (heights[i] * (1 - a) + heights[i + 1] * a) * (1 - b) + (heights[i + W] * (1 - a) + heights[i + W + 1] * a) * b;
    }
  }
  const lift = (q) => (Math.max(0, q) + 0.3) ** 0.62;                         // the high slopes are steep: shade them less
  for (let y = 1; y < h - 1; y++) {
    const z = Math.ceil(Z1 - (y + 0.5) / v) - 1;
    if (z < 0 || z > H - 2) continue;
    for (let x = 1; x < w - 1; x++) {
      const n = Math.floor((x + 0.5) / u + N0);
      if (n < 0 || n > W - OFF - 1 || !known[(z + 1) * W + n + OFF]) continue;
      const i = y * w + x, dx = (lift(e[i + 1]) - lift(e[i - 1])) * u / 2, dy = (lift(e[i + w]) - lift(e[i - w])) * v / 2;
      let light = 0.72 + 0.36 * Math.max(-0.35, Math.min(1.05, (dx * 0.7 + dy * 0.32 + 0.8) / Math.hypot(dx * 0.9, dy * 0.9, 1)));
      const level = Math.floor(e[i] / STEP);
      if (level !== Math.floor(e[i + 1] / STEP) || level !== Math.floor(e[i + w] / STEP)) light *= 0.84;
      const c = tint(e[i]);
      for (let j = 0; j < 3; j++) px[i * 4 + j] = light < 1 ? SHADE[j] + (c[j] - SHADE[j]) * light : c[j] * light;
      px[i * 4 + 3] = 255;
    }
  }
  g.putImageData(image, 0, 0);

  g.strokeStyle = colour('--coast');
  g.lineWidth = Math.max(1, u * 0.13);
  g.beginPath();
  for (const [z, n] of D.nuc) {
    const x = (n - N0) * u, y = (Z1 - z - 1) * v;
    if (!at.has(z * 1000 + n - 1)) { g.moveTo(x, y); g.lineTo(x, y + v); }
    if (!at.has(z * 1000 + n + 1)) { g.moveTo(x + u, y); g.lineTo(x + u, y + v); }
    if (!at.has((z + 1) * 1000 + n)) { g.moveTo(x, y); g.lineTo(x + u, y); }
    if (!at.has((z - 1) * 1000 + n)) { g.moveTo(x, y + v); g.lineTo(x + u, y + v); }
  }
  g.stroke();
  g.fillStyle = colour('--stable');
  for (const [z, n, , half] of D.nuc) if (half === 'stable') g.fillRect((n - N0 + 0.06) * u, (Z1 - z - 0.94) * v, 0.88 * u, 0.88 * v);
}

function scale() {
  const c = $('.legend canvas'), g = c.getContext('2d');
  for (let x = 0; x < c.width; x++) { g.fillStyle = `rgb(${tint(x / c.width * 40).map(Math.round)})`; g.fillRect(x, 0, 1, c.height); }
}

// ---- over the land: the humps of fission, the s-process, the chain, the closed shells ----

const line = (way, stroke, more = '') => `<polyline points="${way.map(([z, n]) => `${n - N0 + 0.5},${Z1 - z - 0.5}`).join(' ')}" fill="none" stroke="var(${stroke})" stroke-linejoin="round" ${more}/>`;
const SHELLS = [50, 82, 126].map((n) => [n, D.nuc.filter((r) => r[1] === n).map((r) => r[0])]);
const below = (n) => n === 50 ? 8 : 3;                                        // clear of the line to argon
ways.innerHTML = D.humps.map(([z, n]) => `<rect x="${n - N0 + 0.08}" y="${Z1 - z - 0.92}" width="0.84" height="0.84" fill="none" stroke="var(--humps)" stroke-width="0.26"/>`).join('')
  + line(D.slow, '--casing', 'stroke-width="0.62" stroke-opacity="0.8"') + line(D.slow, '--slow', 'stroke-width="0.36" stroke-dasharray="1.1 0.5"')
  + line(D.chain, '--casing', 'stroke-width="1" stroke-opacity="0.8"') + line(D.chain, '--chain', 'stroke-width="0.55"')
  + SHELLS.map(([n, zs]) => `<path d="M${n - N0 + 0.5} ${Z1 - Math.max(...zs) - 2}V${Z1 - Math.min(...zs) + below(n) - 0.5}" stroke="var(--ink)" stroke-width="0.14" stroke-dasharray="0.6 0.5" opacity="0.75"/>`).join('');
for (const [n, zs] of SHELLS) {
  const mark = document.createElement('span');
  mark.className = 'degree';
  mark.textContent = `N = ${n}`;
  mark.style.left = `${(n - N0 + 0.5) / WIDE * 100}%`;
  mark.style.top = `${(Z1 - Math.min(...zs) + below(n)) / HIGH * 100}%`;
  $('.land').append(mark);
}

// ---- the islands: mass across, lifetime up, both in powers of ten, with the stable particles in a band on top ----
// The three neutrinos are mixtures of masses, so each is at its effective mass with the lightest one massless. They
// would touch in one row, so they are set one above the other.

const text = (s) => String(s).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const mass = (m) => m >= 1000 ? `${+(m / 1000).toPrecision(5)} GeV` : m >= 1 ? `${+m.toPrecision(5)} MeV` : m >= 1e-3 ? `${+(m * 1000).toPrecision(5)} keV` : `effective mass ${(m * 1e9).toPrecision(2)} meV if ν₁ is massless`;
const HEIGHT = { S001: 0.5, S002: 0.27, S036: 0.73 };                          // of a neutrino in the band
// The names on the map, and the side of the spot each is on. The tau's is set lower, clear of the charmed hadrons.
const NAMED = { S004: ['μ', -1], S009: ['π⁰', -1], S017: ['n', 1], S126: ['H', -1], S003: ['e', 1], S016: ['p', 1], S035: ['τ', -1, 3],
  S001: ['ν<tspan dy="3" font-size="9">e</tspan>', -1], S002: ['ν<tspan dy="3" font-size="9">μ</tspan>', 1], S036: ['ν<tspan dy="3" font-size="9">τ</tspan>', 1] };
function islands() {
  const w = isles.clientWidth, h = isles.clientHeight, left = 52, band = 40;
  if (!w || !h) return;
  isles.setAttribute('viewBox', `0 0 ${w} ${h}`);
  const x = (ev) => +(left + 6 + (Math.log10(ev) + 3) / 15 * (w - left - 26)).toFixed(1), y = (t) => +(band + 8 + (4 - Math.log10(t)) / 30 * (h - band - 30)).toFixed(1);
  const spots = [...D.isles.map(([id, name, m, t]) => ({ id, name, m, x: x(m * 1e6), y: y(t) })), ...D.still.map(([id, name, m]) => ({ id, name, m, x: x(m * 1e6), y: band / 2 })),
    ...Object.entries(D.nu.flavours).map(([id, ev]) => ({ id, name: { S001: 'νe', S002: 'νμ', S036: 'ντ' }[id], m: ev / 1e6, x: x(ev), y: band * HEIGHT[id] }))];
  const discs = (r, fill, of = spots) => of.map((p) => `<circle cx="${p.x}" cy="${p.y}" r="${r}" fill="var(${fill})"/>`).join('');
  const named = spots.filter((p) => NAMED[p.id]);                               // on top of the others, to see and to press
  isles.innerHTML = `<rect class="stable" x="${left}" y="0" width="${w - left}" height="${band}"/><text x="${left - 6}" y="${band / 2 + 4.5}" text-anchor="end">stable</text>`
    + [[1, '1 s'], [1e-10, '10⁻¹⁰ s'], [1e-20, '10⁻²⁰ s']].map(([t, s]) => `<path d="M${left} ${y(t)}H${w}" stroke="var(--ink)" stroke-width="0.5" opacity="0.35"/><text x="${left - 6}" y="${y(t) + 4.5}" text-anchor="end">${s}</text>`).join('')
    + [[1e-3, '1 meV'], [1, '1 eV'], [1e3, '1 keV'], [1e6, '1 MeV'], [1e9, '1 GeV'], [1e12, '1 TeV']].map(([ev, s]) => `<path d="M${x(ev)} ${h - 20}v4" stroke="var(--ink)"/><text x="${x(ev)}" y="${h - 3}" text-anchor="middle">${s}</text>`).join('')
    + `<path d="M${x(D.nu.limit)} 0V${band + 14}" stroke="var(--ink)" stroke-dasharray="3 2"/><text x="${x(D.nu.limit) + 9}" y="${band + 14}">m &lt; ${D.nu.limit} eV</text>`
    + discs(7, '--sea') + discs(4, '--coast') + discs(3, '--slope') + discs(4, '--coast', named) + discs(3, '--slope', named)
    + [...spots.filter((p) => !NAMED[p.id]), ...named].map((p) => `<a href="${root}/particle/${p.id}" tabindex="-1"><circle cx="${p.x}" cy="${p.y}" r="5" fill="transparent"><title>${text(p.name)}, ${mass(p.m)}</title></circle></a>`).join('')
    + named.map(({ id, x, y }) => {
      const [name, side, down = 0] = w > 520 || id !== 'S126' ? NAMED[id] : ['H', 1];
      return `<text class="known" x="${x + (HEIGHT[id] ? 6 : 8) * side}" y="${y + 4.5 + down}" text-anchor="${side < 0 ? 'end' : 'start'}">${name}</text>`;
    }).join('')
    + (w > 520 ? `<text class="known" x="${x(172.6e9) + 8}" y="${y(4e-25) + 4.5}">W Z t</text>` : '');
}

// ---- what is under the pointer ----

let kept = false;                                                             // a nuclide pressed keeps its tip, with the link
const hide = () => { tip.hidden = true; kept = false; };
const name = ([z, n]) => `<sup>${z + n}</sup>${D.sym[z]}`;
function show(html, x, y) {
  tip.className = kept ? 'tip kept' : 'tip';
  tip.innerHTML = html;
  tip.hidden = false;
  tip.style.left = `${Math.max(4, Math.min(map.clientWidth - tip.offsetWidth - 4, x))}px`;
  tip.style.top = `${y - tip.offsetHeight > 0 ? y - tip.offsetHeight : y + 40}px`;
}
function read(e, press) {
  if (kept && !press) return;
  const b = land.getBoundingClientRect(), m = map.getBoundingClientRect();
  const n = Math.floor((e.clientX - b.left) / b.width * WIDE + N0), z = Math.ceil(Z1 - (e.clientY - b.top) / b.height * HIGH) - 1;
  let r = at.get(z * 1000 + n);
  if (press) for (const [i, j] of [[0, 1], [1, 0], [0, -1], [-1, 0]]) r ??= at.get((z + i) * 1000 + n + j);        // a finger is wider than a nuclide
  if (!r) return hide();
  kept = Boolean(press);
  const [, , height, half] = r, low = lowest.get(r[0] + r[1]);
  show(`<b>${name(r)}</b> ${half === 'stable' ? 'stable' : half ? `half-life ${text(half)}` : 'half-life not known'}<br>`
    + (height === null ? 'no mass in NuDat' : height === 0 ? `most bound isobar of A = ${r[0] + r[1]}` : `${height} MeV above ${name(low)}`)
    + (press ? `<br><a href="${root}/nuclide/${D.sym[r[0]]}-${r[0] + r[1]}">Nuclide page</a>` : ''), e.clientX - m.left + 16, e.clientY - m.top - 12);
}
land.addEventListener('pointermove', (e) => { if (e.pointerType !== 'touch') read(e); });
land.addEventListener('pointerleave', () => { if (!kept) hide(); });
land.addEventListener('click', (e) => read(e, true));
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') hide(); });

// An app's own line, on pointing at its name.
for (const a of map.querySelectorAll('.go')) {
  const say = () => { const b = a.getBoundingClientRect(), m = map.getBoundingClientRect(); kept = false; show(text(a.dataset.line), b.left - m.left, b.top - m.top - 6); };
  a.addEventListener('pointerenter', (e) => { if (e.pointerType !== 'touch') say(); });
  a.addEventListener('focus', () => { if (a.matches(':focus-visible')) say(); });
  a.addEventListener('pointerleave', hide);
  a.addEventListener('blur', hide);
}

let waiting;
new ResizeObserver(() => { clearTimeout(waiting); waiting = setTimeout(() => { hide(); relief(); islands(); }, 60); }).observe(map);
scale();
relief();
islands();

// ---- the video about the site: upright in an upright window ----

const tour = $('a.tour'), theatre = $('#tour');
if (tour) {
  const film = theatre.querySelector('video');
  tour.addEventListener('click', (e) => {
    if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    hide();
    const tall = innerHeight > innerWidth;
    theatre.classList.toggle('tall', tall);
    film.src = tall ? tour.dataset.tall : tour.href;
    theatre.showModal();
    film.play().catch(() => {});                                              // then the reader presses play
  });
  theatre.addEventListener('close', () => { film.pause(); film.removeAttribute('src'); film.load(); });
  if (!('closedBy' in HTMLDialogElement.prototype)) theatre.addEventListener('click', (e) => { if (e.target === theatre) theatre.close(); });        // the dialog has no padding, so this is its backdrop
}

// ---- up to Nuclide Island, which opens over this land as it lies here ----

const fly = $('.fly'), { FLIGHT } = window;
fly.addEventListener('click', (e) => {
  if (FLIGHT.calm.matches || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;        // then it is a link like any other
  e.preventDefault();
  hide();
  const b = land.getBoundingClientRect();
  FLIGHT.land = { x: b.x, y: b.y, w: b.width, h: b.height, up: scrollY, W: innerWidth, H: innerHeight };
  FLIGHT.leave('island', fly.href, 150);
});
fly.addEventListener('pointerenter', () => { for (const a of ['api/decay-chains/nuclides', 'decay-chains/core.js', 'nuclide-island/core.js', 'nuclide-island/land.js', 'nuclide-island/app.js']) fetch(`${root}/${a}`).catch(() => {}); }, { once: true });
FLIGHT.arrived();
