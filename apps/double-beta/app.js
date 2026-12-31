// Double Beta Decay: the drawing, the controls and the address. The numbers are core.js's.
(() => {
'use strict';
const B = window.BETA, $ = (s) => document.querySelector(s);
const S = { v: 'lines', id: '76Ge' };

// ---- how things are written ----
const sup = (s) => String(s).replace(/[-0-9]/g, (c) => (c === '-' ? '⁻' : '⁰¹²³⁴⁵⁶⁷⁸⁹'[c]));
const nice = (id) => id.replace(/^\d+/, sup);
const pow = (v, digits = 2) => { const e = Math.floor(Math.log10(v) + 1e-9), m = +(v / 10 ** e).toPrecision(digits); return m === 1 ? '10' + sup(e) : `${m} × 10${sup(e)}`; };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const text = (s) => String(s).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const NAMES = { 'KamLAND-Z': 'KamLAND-Zen', 'MAJORANA-Dem': 'MAJORANA', CUORICINO: 'Cuoricino', 'PANDAX-II': 'PandaX-II', AURORA: 'Aurora', 'CaF_2 scint.': 'CaF₂ scintillator', '116 CdWO_4 scint.': 'CdWO₄ scintillator', 'CdWO_4 sc.': 'CdWO₄ scintillator', 'Cryog. det.': 'cryogenic detector' };
const by = (e) => text(NAMES[e.by] ?? e.by);
const source = (e) => `<small><a href="https://doi.org/${text(e.doi)}">${by(e)} ${e.y}</a></small>`;
const range = (lo, hi) => (hi >= 1 ? `${+lo.toPrecision(3)} to ${+hi.toPrecision(3)} eV` : `${+(lo * 1000).toPrecision(3)} to ${+(hi * 1000).toPrecision(3)} meV`);

// ---- drawing ----
const el = (tag, at, inner = '') => `<${tag} ${Object.entries(at).filter(([, v]) => v !== undefined).map(([k, v]) => `${k}="${typeof v === 'number' ? +v.toFixed(2) : v}"`).join(' ')}>${inner}</${tag}>`;
const path = (pts) => 'M' + pts.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join('L');
const line = (x1, y1, x2, y2, at = {}) => el('line', { x1, y1, x2, y2, stroke: 'var(--ink)', ...at });
function paper(w, h) {                                                  // the green grid, every fifth line stronger
  const rule = (d) => { let p = ''; for (let x = 0; x <= w; x += d) p += `M${x} 0V${h}`; for (let y = h; y >= 0; y -= d) p += `M0 ${y}H${w}`; return p; };
  return el('path', { d: rule(11), stroke: 'var(--grid)', 'stroke-width': 0.6, fill: 'none' }) + el('path', { d: rule(55), stroke: 'var(--grid2)', 'stroke-width': 0.8, fill: 'none' });
}
const PEN = { U: 'var(--u)', Th: 'var(--th)', K: 'var(--ink)' };
const MEASURED = B.list.filter((i) => B.twoNeutrino(i.id) || B.longest(i.id)).map((i) => i.id);           // these have a flag, the others a ring

let scale = null;
function drawStrip() {
  const svg = $('#s-strip'), w = svg.clientWidth, h = svg.clientHeight;
  if (w < 100) return;
  const small = w < 700, E0 = 300, E1 = 4450, L = small ? 14 : 24, R = w - L, base = h - 30, X = (e) => L + (e - E0) / (E1 - E0) * (R - L);
  const top = Math.min(150, h * 0.42), Y = (v) => Math.min(base - 1, base - (Math.log10(v) + 2.6) / 4.5 * (base - top - 18));
  scale = { X, base };
  let o = paper(w, base) + el('rect', { x: X(2614.5), y: 0, width: w - X(2614.5), height: base, fill: 'var(--mark)', opacity: 0.28 });
  for (const [chain, , e, v] of B.lines) o += line(X(e), base, X(e), Y(v), { stroke: PEN[chain], 'stroke-width': v > 1 ? 2 : 1, opacity: v > 0.1 ? 1 : 0.55 });
  o += line(0, base, w, base, { 'stroke-width': 2 });
  const step = small ? 1000 : 500;
  for (let e = 500; e <= 4000; e += step) o += line(X(e), base, X(e), base + 6, { 'stroke-width': 2 }) + el('text', { x: X(e), y: base + 21, 'text-anchor': 'middle' }, e + (e + step > 4000 ? ' keV' : ''));
  for (const [id, e] of small ? [['208Tl', 2614.5]] : [['214Bi', 609.3], ['40K', 1460.8], ['214Bi', 1764.5], ['214Bi', 2204.1], ['208Tl', 2614.5]]) {
    const l = B.lines.find((x) => x[1] === id && Math.abs(x[2] - e) < 1);
    if (l) o += el('text', { x: X(l[2]) + 6, y: Y(l[3]) + 6, class: 's' }, `${nice(id)} ${l[2].toFixed(1)}`);
  }
  if (w > 1000) o += el('text', { x: X(3420), y: base - 46, class: 's' }, 'above 2614.5 keV natural γ lines are weak') + el('text', { x: X(1980), y: 22, 'text-anchor': 'end', class: 's' }, 'γ lines per 100 decays, logarithmic');
  // the isotopes: a mast at the decay energy, and a flag with a bar as long as the natural abundance
  const rows = [], fw = small ? 58 : 74, rh = small ? 25 : 27;
  for (const i of [...B.list].filter((x) => x.q > 500).sort((a, b) => a.q - b.q)) {
    const x = X(i.q), on = i.id === S.id, at = { class: 'pin', 'data-id': i.id, tabindex: 0, role: 'button', 'aria-pressed': on, 'aria-label': `${i.id}, ${i.q.toFixed(1)} keV` };
    if (!MEASURED.includes(i.id)) {
      o += el('g', at, line(x, base - 1, x, base - 14, { 'stroke-dasharray': '2 2' }) + el('circle', { cx: x, cy: base - 17, r: on ? 5 : 3.5, fill: on ? 'var(--ink)' : 'var(--paper)', stroke: 'var(--ink)', 'stroke-width': 1.5, class: 'flag' }) + el('rect', { x: x - 7, y: base - 26, width: 14, height: 26, fill: 'transparent' }));
      continue;
    }
    const a = x + fw < R ? x : x - fw;
    let r = 0; while (rows[r] !== undefined && rows[r] > a - 4) r++;
    rows[r] = a + fw;
    const y = 12 + r * rh;
    o += el('g', at, line(x, y, x, base, { 'stroke-width': on ? 3 : 1.5 }) + el('rect', { x: a, y, width: fw, height: rh - 4, fill: on ? 'var(--ink)' : '#fff', stroke: 'var(--ink)', 'stroke-width': 1.5, class: 'flag' })
      + el('rect', { x: a, y: y + rh - 8, width: fw * i.ab / 100, height: 4, fill: on ? 'var(--mark)' : 'var(--ink)' }) + el('text', { x: a + 6, y: y + 16.5, class: 'c', style: `fill:${on ? '#fff' : 'var(--ink)'}` }, nice(i.id)));
  }
  svg.innerHTML = o;
}

const width = () => 0.1 * 100 ** ($('#res').value / 100);                // full width at half maximum in percent, 0.1 to 10
function drawZoom() {
  const svg = $('#s-zoom'), w = svg.clientWidth, h = svg.clientHeight, i = B.iso[S.id], half = +$('#wide').value, f = width(), s = f / 100 * i.q / 2.35482;
  $('#o-res').textContent = `${f < 1 ? f.toFixed(2) : f.toFixed(1)}%, ${(f / 100 * i.q).toPrecision(2)} keV FWHM`; $('#o-wide').textContent = `± ${half} keV`;
  if (w < 100) return;
  const L = 62, R = w - 16, X = (e) => L + (e - i.q + half) / (2 * half) * (R - L), mid = h * 0.56, base = h - 34, top = 30, es = Array.from({ length: 321 }, (_, k) => i.q - half + k * half / 160);
  const fill = (y, floor, at) => el('path', { d: path([[X(es[0]), floor], ...es.map((e, k) => [X(e), y[k]]), [X(es[320]), floor]]) + 'Z', ...at });
  let o = paper(w, base);
  // above: the decays, per keV in a year in 100 kg of the isotope
  const limit = B.longest(S.id), two = B.twoNeutrino(S.id);
  const seen = B.blurred((E) => B.withNeutrinos(E, i.q), s), v2 = es.map((e) => (two ? B.decays(S.id, 100, two.t) * seen(e) : 0)), v0 = es.map((e) => (limit ? B.decays(S.id, 100, limit.t) * B.bell(e - i.q, s) : 0));
  const most = Math.max(...v0) || Math.max(...v2);
  if (most > 0) {
    const hi = Math.log10(Math.max(most, Math.min(Math.max(...v2), most * 1e4)) * 2), lo = Math.log10(most) - 2.2, Y = (v) => clamp(mid - (Math.log10(Math.max(v, 1e-30)) - lo) / (hi - lo) * (mid - top), top, mid);
    if (two) o += fill(v2.map(Y), mid, { fill: 'var(--two)', opacity: 0.75 }) + el('text', { x: L + 8, y: mid - 8 }, '2ν');
    if (limit) o += fill(v0.map(Y), mid, { fill: 'var(--mark)', stroke: 'var(--ink)', 'stroke-width': 1.5 }) + el('text', { x: X(i.q), y: Y(most) - 8, 'text-anchor': 'middle', class: 'b' }, `0ν at the limit, ${pow(limit.t)} y`);
    for (let d = Math.ceil(lo); d <= hi; d++) o += el('text', { x: L - 8, y: Y(10 ** d) + 5, 'text-anchor': 'end', class: 's' }, '10' + sup(d)) + line(L - 4, Y(10 ** d), L, Y(10 ** d));
    o += el('text', { x: L, y: 18, class: 's' }, 'events per keV from 100 kg of the isotope in a year');
  } else o += el('text', { x: L, y: 18, class: 's' }, 'The Review lists no half-life for this isotope.');
  // below: the natural lines in the same detector
  const close = B.lines.filter((l) => Math.abs(l[2] - i.q) < half + 4 * s), YG = (v) => clamp(base - (Math.log10(Math.max(v, 1e-9)) + 2.6) / 4.4 * (base - mid - 24), mid + 20, base);
  for (const chain of ['U', 'Th', 'K']) {
    const mine = close.filter((l) => l[0] === chain);
    if (mine.length) o += fill(es.map((e) => YG(mine.reduce((t, l) => t + l[3] * Math.exp(-0.5 * ((e - l[2]) / s) ** 2), 0))), base, { fill: PEN[chain], opacity: 0.5, stroke: PEN[chain], 'stroke-width': 1.5 });
  }
  const said = [];
  for (const l of close.filter((x) => Math.abs(x[2] - i.q) < half).sort((a, b) => b[3] - a[3]).slice(0, w < 600 ? 3 : 6)) {
    const x = clamp(X(l[2]), L + 46, R - 46);
    if (said.some((q) => Math.abs(q - x) < 100)) continue;
    said.push(x); o += el('text', { x, y: YG(l[3]) - 6, 'text-anchor': 'middle', style: 'font-size:13px' }, `${nice(l[1])} ${l[2].toFixed(1)}`);
  }
  o += el('text', { x: L, y: mid + 17, class: 's' }, close.length ? 'γ lines, height per 100 decays of the chain' : 'no natural γ line here') + line(0, mid, w, mid, { 'stroke-width': 1.5 }) + line(0, base, w, base, { 'stroke-width': 2 }) + line(X(i.q), mid, X(i.q), base, { 'stroke-dasharray': '4 4' });
  const st = half > 150 ? 100 : half > 60 ? 50 : half > 30 ? 20 : 10;
  for (let e = Math.ceil((i.q - half) / st) * st; e < i.q + half; e += st) o += el('text', { x: X(e), y: base + 20, 'text-anchor': 'middle' }, e);
  svg.innerHTML = o;
}
function facts() {
  const i = B.iso[S.id], limit = B.longest(S.id), two = B.twoNeutrino(S.id), m = B.lightest(S.id), g = B.near(i.q, 0.02);
  $('#name').textContent = `${nice(i.id)} to ${nice(i.a + i.to)}`;
  $('#facts').innerHTML = [
    ['Decay energy', `${i.q.toFixed(1)} keV`], ['Natural abundance', `${i.ab}%`],
    ['Half-life, 2ν', two ? `${pow(two.t, 4)} y ${source(two)}` : 'not in the Review'], ['Half-life, 0ν', limit ? `> ${pow(limit.t)} y ${source(limit)}` : 'no limit in the Review'],
    ['Majorana mass', m ? `< ${range(m.lo, m.hi)} ${source(m)}` : 'no limit in the Review'], ['Nearest γ line', `${g[2].toFixed(1)} keV <small>${nice(g[1])}, ${g[3]} per 100 decays</small>`],
  ].map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('');
  $('#more').innerHTML = `<a class="ours" href="../nuclide/${i.s}-${i.a}">Nuclide page</a>`;
}

// ---- the mass ----
const LEAST = 5e-4, MOST = 3;
function drawMass() {
  const ranks = B.ranking, first = ranks[0], svg = $('#s-plot'), w = svg.clientWidth, h = svg.clientHeight, t = 10 ** +$('#half').value, [lo, hi] = B.massAt(S.id in B.scale ? S.id : '76Ge', t), id = S.id in B.scale ? S.id : '76Ge';
  if (w > 100) {
    const small = w < 600, L = innerWidth <= 860 ? 50 : 76, R = w - (small ? 12 : 250), base = h - 50, X = (m) => L + (Math.log10(m) + 4) / 4 * (R - L), Y = (m) => base - Math.log10(m / LEAST) / Math.log10(MOST / LEAST) * base;
    const ls = Array.from({ length: 121 }, (_, i) => 10 ** (-4 + i / 30)), band = (inverted) => { const v = ls.map((l) => B.effective(l, inverted)); return path([...ls.map((l, i) => [X(l), Y(v[i][1])]), ...ls.map((l, i) => [X(l), Math.min(base, Y(Math.max(v[i][0], LEAST)))]).reverse()]) + 'Z'; };
    let o = paper(w, base) + el('path', { d: band(false), fill: 'var(--u)', opacity: 0.72 }) + el('path', { d: band(true), fill: 'var(--mark)', opacity: 0.85, stroke: 'var(--ink)', 'stroke-width': 1 });
    o += el('rect', { x: L, y: 0, width: w - L, height: Y(first.hi), fill: 'var(--th)' }) + el('rect', { x: L, y: Y(first.hi), width: w - L, height: Y(first.lo) - Y(first.hi), fill: 'var(--th)', opacity: 0.3 })
      + el('text', { x: L + 14, y: Y(first.hi) - 10, class: 'c', style: 'fill:#fff' }, small ? 'Excluded' : 'Excluded for all matrix elements used') + el('text', { x: L + 14, y: Y(first.hi) + 20, class: 'b' }, small ? 'depends on the matrix element' : 'Excluded or not, depending on the nuclear matrix element');
    o += el('text', { x: X(1.6e-4), y: Y(0.029), class: 'c' }, 'Inverted ordering') + el('text', { x: X(1.6e-4), y: Y(0.0022), class: 'c', style: 'fill:#fff' }, 'Normal ordering');
    o += el('rect', { x: L, y: Y(hi), width: w - L - 1, height: Math.max(1, Math.min(base, Y(lo)) - Y(hi)), fill: 'none', stroke: 'var(--ink)', 'stroke-width': 2, 'stroke-dasharray': '7 5' });
    if (!small) o += el('text', { x: R - 8, y: Y(hi) + 18, 'text-anchor': 'end', class: 'b' }, `${nice(id)} at ${pow(t)} y`);
    if (!small) ranks.filter((e) => e.lo < MOST * 0.7).forEach((e, i) => { const x = R + 16 + i * 32, y1 = Y(e.lo), y0 = Y(Math.min(e.hi, MOST)); o += el('g', {}, el('title', {}, `${e.iso}, ${by(e)} ${e.y}, ${range(e.lo, e.hi)}`) + el('rect', { x, y: y0, width: 11, height: y1 - y0, fill: 'var(--ink)', stroke: '#fff', 'stroke-width': 1.5 }) + el('text', { x: x + 5.5, y: y1 + 16, 'text-anchor': 'middle', class: 'c', style: 'font-size:14px' }, nice(e.iso))); });
    [1e-3, 1e-2, 0.1, 1].forEach((m, i) => { o += el('text', { x: L - 9, y: Y(m) + 5, 'text-anchor': 'end' }, ['1 meV', '10', '100', '1 eV'][i]) + line(L - 5, Y(m), L, Y(m)); });
    [1e-4, 1e-3, 1e-2, 0.1, 1].forEach((m, i) => { o += el('text', { x: X(m), y: base + 21, 'text-anchor': i ? 'middle' : 'start' }, ['0.1 meV', '1', '10', '100', '1 eV'][i]) + line(X(m), base, X(m), base + 6, { 'stroke-width': 2 }); });
    svg.innerHTML = o + line(L, base, w, base, { 'stroke-width': 2 }) + line(L, 0, L, base, { 'stroke-width': 2 }) + el('text', { x: (L + R) / 2, y: base + 41, 'text-anchor': 'middle', class: 's' }, 'mass of the lightest neutrino') + el('text', { x: 15, y: base * 0.6, transform: `rotate(-90 15 ${(base * 0.6).toFixed(0)})`, 'text-anchor': 'middle', class: 's' }, 'effective Majorana mass');
  }
  $('#best').innerHTML = ranks.map((e, i) => { const l = B.longest(e.iso); return `<li><button type="button" data-id="${e.iso}"${i ? '' : ' class="first"'}><b>${nice(e.iso)}</b><span>${range(e.lo, e.hi)}<br><small>${by(e)} ${e.y}${l && l.ref === e.ref ? `, > ${pow(l.t)} y` : ''}</small></span></button></li>`; }).join('');
  $('#chips').innerHTML = B.list.filter((i) => B.scale[i.id]).map((i) => `<button type="button" data-id="${i.id}" aria-pressed="${i.id === id}">${nice(i.id)}</button>`).join('');
  const [least, most] = B.effective(1e-4, true);
  $('#o-half').textContent = `${pow(t)} years`; $('#half').setAttribute('aria-valuetext', `${pow(t)} years`);
  $('#reach').innerHTML = `<b>${range(+lo.toPrecision(2), +hi.toPrecision(2))}</b>${hi <= least ? 'This covers the inverted band.' : lo <= least ? 'This covers the inverted band for the largest matrix elements only.' : lo < most ? 'This enters the inverted band for the largest matrix elements.' : 'This stays above the inverted band.'}`;
}

// ---- the state ----
const LEDE = {
  lines: 'Isotopes at their decay energies, above the γ lines of natural <b style="color:var(--u)">uranium</b>, <b style="color:var(--th)">thorium</b> and potassium. Flag bars show the natural abundance.',
  mass: 'Decay without neutrinos would measure this mass if neutrinos are their own antiparticles. The red field is what the best limit excludes.',
};
function draw() { if (S.v === 'lines') { drawStrip(); drawZoom(); facts(); } else drawMass(); }
function write() {
  const q = [`i=${S.id}`]; if (S.v === 'mass') q.push('v=mass', `t=${$('#half').value}`); else q.push(`r=${$('#res').value}`, `w=${$('#wide').value}`);
  history.replaceState(null, '', '#' + q.join('&'));
}
function view(v) {
  S.v = v;
  for (const b of document.querySelectorAll('#views button')) b.setAttribute('aria-pressed', b.dataset.v === v);
  $('#lines').hidden = v !== 'lines'; $('#mass').hidden = v !== 'mass'; $('#lede').innerHTML = LEDE[v];
  draw();
}
function read() {
  const q = new URLSearchParams(location.hash.slice(1)), set = (id, v) => { if (v !== null && v !== '' && isFinite(v)) $(id).value = v; };
  if (B.iso[q.get('i')]) S.id = q.get('i');
  set('#res', q.get('r')); set('#wide', q.get('w')); set('#half', q.get('t'));
  view(q.get('v') === 'mass' ? 'mass' : 'lines');
}
const choose = (id) => { S.id = id; draw(); write(); };

function about() {
  $('#about').innerHTML = `<p>In double beta decay two neutrons of a nucleus become protons at once. With two neutrinos (2ν) the two electrons share the decay energy. Without neutrinos (0ν) they carry all of it, which gives a peak. It has not been observed.</p>
  <h3>Data</h3><ul>
  <li>Half-lives and mass limits are from the Listings of the <a href="https://pdg.lbl.gov/">Review of Particle Physics</a>, 2026 edition. It keeps only the best limits for each isotope.</li>
  <li>Decay energies and abundances are from <a href="https://www.nndc.bnl.gov/nudat3/">NuDat 3</a>. Isotopes that decay by two β⁺ or electron captures are not included.</li>
  <li>γ lines are from <a href="https://www.nndc.bnl.gov/ensdf/">ENSDF</a>, per 100 decays of ²³⁸U, ²³²Th or ⁴⁰K with each chain in equilibrium. Lines below 0.003 are left out, and the nearest line named has at least 0.02.</li>
  <li>The 2ν half-life shown is the most precise one with a systematic uncertainty.</li></ul>
  <h3>Backgrounds</h3><ul>
  <li>The 2ν spectrum uses the approximation of Primakoff and Rosen. The 0ν peak is drawn at the longest half-life limit.</li>
  <li>γ rays are drawn at full energy. Compton scattering, summed γ rays, β decays inside the detector and muons are not included.</li></ul>
  <h3>Neutrino mass</h3><ul>
  <li>The bands cover all Majorana phases, with the Review's central values of the mixing parameters. Their uncertainties are not included.</li>
  <li>Each limit is a range because experiments use several nuclear matrix elements. Isotopes are ranked by the middle of that range.</li>
  <li>A longer half-life is turned into a mass with the range of matrix elements of ${Object.entries(B.scale).map(([id, s]) => `${by(s.from)} (${nice(id)})`).join(', ')}. The mass falls with the square root of the half-life.</li></ul>`;
  $('#about-d').showModal();
}

$('#s-strip').addEventListener('click', (e) => { const p = e.target.closest('.pin'); if (p) choose(p.dataset.id); });
$('#s-strip').addEventListener('keydown', (e) => { const p = e.target.closest('.pin'); if (p && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); choose(p.dataset.id); $(`.pin[data-id="${S.id}"]`).focus(); } });
$('#strip').addEventListener('pointermove', (e) => {
  const r = $('#strip').getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, p = e.target.closest('.pin'), tip = $('#tip');
  let s = '';
  if (p) { const i = B.iso[p.dataset.id]; s = `${nice(i.id)}, ${i.q.toFixed(1)} keV, ${i.ab}% of natural ${i.s}`; } else if (scale && y > r.height * 0.4) { const l = B.lines.filter((q) => Math.abs(scale.X(q[2]) - x) < 5).sort((a, b) => b[3] - a[3])[0]; if (l) s = `${nice(l[1])} ${l[2].toFixed(1)} keV, ${l[3]} per 100 decays`; }
  tip.hidden = !s; tip.textContent = s; tip.style.left = clamp(x, 130, r.width - 130) + 'px'; tip.style.top = Math.max(44, y) + 'px';
});
$('#strip').addEventListener('pointerleave', () => { $('#tip').hidden = true; });
for (const id of ['#res', '#wide']) { $(id).addEventListener('input', drawZoom); $(id).addEventListener('change', write); }
$('#half').addEventListener('input', drawMass); $('#half').addEventListener('change', write);
for (const id of ['#chips', '#best']) $(id).addEventListener('click', (e) => { const b = e.target.closest('button'); if (b && B.scale[b.dataset.id]) choose(b.dataset.id); });
$('#views').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { view(b.dataset.v); write(); } });
$('#b-about').addEventListener('click', about);
$('#about-x').addEventListener('click', () => $('#about-d').close());
addEventListener('hashchange', read);
read();
new ResizeObserver(draw).observe(document.body);
window.BETA_APP = { S, choose, view };
})();
