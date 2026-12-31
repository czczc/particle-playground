/* Neutrino Cross Sections: the page. What is worked out is core.js (window.NXS); this file asks, draws and writes.
   Two views of the same numbers, each for one nucleon of a material:
     the section   the processes of one neutrino in one material as layers over the energy, charged current upwards
                   and neutral current downwards, with the measured points, and the shares at one energy as a core
     the ratio     two of them, each a neutrino and a material, one over the other and divided
   The first neutrino, its material and the energy are the same in both. */
(() => {
  'use strict';
  const X = window.NXS, C = X.constants, NUS = X.NUS, $ = s => document.querySelector(s), INK = '#1d2a33';
  const ANTI = { nue: 'nuebar', numu: 'numubar', nutau: 'nutaubar', nuebar: 'nue', numubar: 'numu', nutaubar: 'nutau' };
  const MATS = X.data.materials.map(m => m.key);

  // ---- words and numbers ----

  const flavour = nu => ({ e: 'e', mu: 'μ', tau: 'τ' })[X.flavour(nu)], letter = nu => X.anti(nu) ? 'ν̄' : 'ν';
  const htmlNu = nu => `<span class="nu">${letter(nu)}<sub>${flavour(nu)}</sub></span>`;
  const svgNu = nu => `${letter(nu)}<tspan dy="3" font-size=".75em">${flavour(nu)}</tspan><tspan dy="-3">\u200b</tspan>`;
  const spoken = nu => `${{ e: 'electron', mu: 'muon', tau: 'tau' }[X.flavour(nu)]} ${X.anti(nu) ? 'antineutrino' : 'neutrino'}`;
  const matName = key => X.material(key).name.replace('plastic ', '');
  const escape = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const raised = n => String(n).replace(/\d/g, d => '⁰¹²³⁴⁵⁶⁷⁸⁹'[d]).replace('-', '⁻');
  function num(v, digits = 2) {
    if (!(v > 0)) return '0';
    const [m, e] = v.toExponential(digits).split('e');
    return `${m} × 10${raised(+e)}`;
  }
  function energy(E, digits = 2) {
    const [v, unit] = E < 1 ? [E * 1e3, 'MeV'] : E < 1e3 ? [E, 'GeV'] : E < 1e6 ? [E / 1e3, 'TeV'] : E < 1e9 ? [E / 1e6, 'PeV'] : [E / 1e9, 'EeV'];
    return `${v >= 99.5 ? Math.round(v) : +v.toPrecision(digits)} ${unit}`;
  }

  // ---- drawing ----

  const steps = (a, b, n) => Array.from({ length: n + 1 }, (_, i) => Math.min(b, Math.max(a, a * (b / a) ** (i / n))));
  const decades = (a, b) => { const out = []; for (let k = Math.ceil(Math.log10(a) - 1e-9); k <= Math.log10(b) + 1e-9; k++) out.push(10 ** k); return out; };
  // a line through the points given, broken where there is none
  function line(points) {
    let d = '', pen = false;
    for (const p of points) { if (!p) { pen = false; continue; } d += `${pen ? 'L' : 'M'}${p[0].toFixed(1)} ${p[1].toFixed(1)}`; pen = true; }
    return d;
  }
  // round steps for an axis up to `top`: at most five
  const round = top => { const s = 10 ** Math.floor(Math.log10(top)); return [s / 5, s / 2, s, s * 2, s * 5].find(v => top / v <= 5) || s * 5; };
  // one of a few to choose: radio buttons
  function choice(where, name, items, on) {
    $(where).innerHTML = items.map(([v, html, say]) => `<label><input type="radio" name="${name}" id="${name}-${v}" value="${v}"${v === on ? ' checked' : ''}${say ? ` aria-label="${say}"` : ''}><span>${html}</span></label>`).join('');
  }
  // the pointer over a chart, and the arrow keys with the chart in focus
  function drive(svg, move, step) {
    const at = e => { const r = svg.getBoundingClientRect(); move(e.clientX - r.left, e.clientY - r.top); };
    svg.addEventListener('pointermove', at);
    svg.addEventListener('pointerdown', at);
    svg.addEventListener('keydown', e => {
      const k = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
      if (k) { e.preventDefault(); step(k * (e.shiftKey ? 5 : 1)); }
    });
  }
  // what a screen reader hears of a reading, once the energy has rested
  let talk = 0;
  const say = text => { clearTimeout(talk); talk = setTimeout(() => { $('#say').textContent = text; }, 700); };

  // ---- what is chosen ----

  const state = { view: new URLSearchParams(location.hash.slice(1)).get('v') === 'compare' ? 'compare' : 'strata', nu: 'numu', mat: 'argon', range: 'gev', E: 2.5, points: 'cc', whole: false, nu2: 'numubar', mat2: 'argon', process: 'cc' };
  let hot = null;                       // the measured point under the pointer

  // the measured points of a neutrino as σ/E in 10⁻³⁸ cm²/GeV: all charged current, or the quasi-elastic ones, which
  // are for one neutron or proton, as so many for one nucleon of the material
  function measured(nu, kind, mat) {
    const set = X.measured(nu).find(s => s.kind === kind);
    if (!set) return [];
    const m = X.material(mat), k = kind === 'qe' ? X.unit(m, a => X.anti(nu) ? a.z : a.a - a.z) / X.nucleons(m) : 1;
    return set.points.map(p => { const f = 1e38 * k / p.E; return { E: p.E, v: p.s * f, up: p.up * f, dn: p.dn * f, ref: p.ref.split(' · ')[0] }; });
  }
  const dots = (points, x, y, ink) => points.map(p => `<path d="M${x(p.E).toFixed(1)} ${y(p.v + p.up).toFixed(1)}V${y(Math.max(0, p.v - p.dn)).toFixed(1)}" stroke="${ink}" opacity=".6"/><circle cx="${x(p.E).toFixed(1)}" cy="${y(p.v).toFixed(1)}" r="3.3" fill="#fff" stroke="${ink}" stroke-width="1.4"/>`).join('');
  // a measurement averaged over a spectrum: a bar over its energies and a diamond with the error in the middle, `place`
  // giving the height of a cross section at an energy. One of an experiment has its name
  function bars(list, x, place) {
    const named = new Set(), at = [];
    let g = '';
    for (const m of list) {
      const X0 = x(m.mid), y = E => place(m, m.at(E).s, E), Y = y(m.mid), who = m.ref.split(/,/)[0];
      const ends = `M${X0.toFixed(1)} ${place(m, m.at(m.mid).s + m.at(m.mid).up, m.mid).toFixed(1)}V${place(m, Math.max(0, m.at(m.mid).s - m.at(m.mid).dn), m.mid).toFixed(1)}`;
      const along = m.hi > m.lo ? line(steps(m.lo, m.hi, 24).map(E => [x(E), y(E)])) : '';
      g += `<path d="${along}${ends}" fill="none" stroke="#fff" stroke-width="5"/><path d="${along}${ends}" fill="none" stroke="${INK}" stroke-width="2.2"/><path d="M${X0} ${Y - 6}l6 6l-6 6l-6 -6z" fill="#fff" stroke="${INK}" stroke-width="1.8"/>`;
      if (!named.has(who)) g += `<text class="halo strong" x="${X0 + 10}" y="${Y - 8}">${escape(who)}</text>`;
      named.add(who);
      at.push({ E: m.mid, y: Y, m });
    }
    return [g, at];
  }
  const spread = m => `${m.hi > m.lo ? `average, ${energy(m.lo)} to ${energy(m.hi)}` : `average, mean energy ${energy(m.mid, 3)}`}`;
  function nearest(points, x, y, px, py) {
    let best = null, d = 10;
    for (const p of points) { const q = Math.hypot(x(p.E) - px, (p.y ?? y(p.v)) - py); if (q < d) { d = q; best = p; } }
    return best;
  }

  // an average as the paper gives it, with its error
  function value(m) {
    const error = v => m.up === m.dn ? ` ± ${v(m.up)}` : ` + ${v(m.up)} − ${v(m.dn)}`;
    if (m.given === 'times') return `${m.value.toFixed(2)}${error(v => v.toFixed(2))} times the prediction`;
    const e = Math.floor(Math.log10(m.value)), show = v => (v / 10 ** e).toFixed(1);
    return `(${show(m.value)}${error(show)}) × 10${raised(e)} cm²${m.given === 'ratio' ? '/GeV' : ''} for one ${{ C: 'carbon nucleus', Ar: 'argon nucleus' }[m.per] || m.per}`;
  }

  // ---- the section ----

  const NAMES = { qe: 'Quasi-elastic', mec: 'Two nucleons (2p2h)', res: 'Resonance', dis: 'Deep inelastic', coh: 'Coherent π, charm', ncel: 'NC elastic', ncin: 'NC inelastic', e: 'Electron', gl: 'Glashow resonance', nuc: 'Whole nucleus' };
  const layerName = k => k === 'low' ? (X.anti(state.nu) ? 'On hydrogen' : 'On argon (MARLEY)') : NAMES[k];
  // x: energies in GeV; up and down: the layers from the axis outwards; per: divided by the energy
  const RANGES = {
    mev: { name: 'MeV', x: [1e-3, 0.0999], up: ['low', 'e'], down: ['nuc'], scale: 1e42, per: false, axis: 'σ per nucleon, 10⁻⁴² cm²', start: 0.03 },
    gev: { name: 'GeV', x: [0.1, 350], up: ['qe', 'mec', 'res', 'coh', 'dis'], down: ['ncel', 'ncin'], scale: 1e38, per: true, axis: 'σ/E per nucleon, 10⁻³⁸ cm²/GeV', start: 2.5 },
    tev: { name: 'TeV to EeV', x: [100, 1e10], up: ['dis', 'e', 'gl'], down: ['ncin'], scale: 1e38, per: true, axis: 'σ/E per nucleon, 10⁻³⁸ cm²/GeV', start: 1e4 },
  };
  // the engraving of each layer: a tile's width and height, and what is on it
  const TILES = {
    qe: [14, 12, '<circle cx="3" cy="3" r="1" fill="#8a6a10"/><circle cx="10" cy="8" r="1" fill="#8a6a10"/>'],
    mec: [26, 16, '<path d="M0 .5H26M0 8.5H26M6 0V8M19 8V16" stroke="#a65a22" stroke-width=".9"/>'],
    res: [22, 12, '<path d="M2 3H12M13 9H21" stroke="#8e3548" stroke-width="1.1"/>'],
    dis: [60, 14, '<path d="M0 7Q15 2 30 7T60 7" stroke="#3f7596" stroke-width=".9" fill="none"/>'],
    coh: [8, 8, ''], gl: [8, 8, ''],
    e: [9, 9, '<path d="M0 9L9 0" stroke="#256657" stroke-width=".9"/>'],
    ncel: [16, 16, '<path d="M4 2V8M1 5H7" stroke="#66735a" stroke-width=".9"/>'],
    ncin: [22, 22, '<path d="M5 2V8M2 5H8M16 13V19M13 16H19" stroke="#4b5c50" stroke-width=".9"/>'],
    nuc: [16, 16, '<circle cx="8" cy="8" r="3" fill="none" stroke="#867a63" stroke-width=".9"/>'],
  };
  TILES.low = TILES.qe;
  const tiles = id => `<defs>${Object.entries(TILES).map(([k, [w, h, on]]) => `<pattern id="${id}-${k}" width="${w}" height="${h}" patternUnits="userSpaceOnUse"><rect width="${w}" height="${h}" fill="var(--${k})"/>${on}</pattern>`).join('')}</defs>`;
  const reading = { };                  // the scales of what is drawn

  function drawSection() {
    const svg = $('#section'), W = svg.clientWidth, H = svg.clientHeight, r = RANGES[state.range];
    if (!W) return;
    const L = W < 600 ? 40 : 62, T = 34, B = 34, n = state.range === 'tev' ? 500 : 260;
    const Es = steps(...r.x, n), at = Es.map(E => X.layers(state.nu, state.mat, E));
    const x = E => L + (W - L) * Math.log(E / r.x[0]) / Math.log(r.x[1] / r.x[0]);
    const value = (k, i) => at[i][k] * r.scale / (r.per ? Es[i] : 1), sum = (keys, i) => keys.reduce((s, k) => s + value(k, i), 0);
    const down = state.range === 'mev' && !state.whole ? [] : r.down;
    const points = r.per ? measured(state.nu, state.range === 'gev' ? state.points : 'cc', state.mat).filter(p => p.E >= r.x[0] && p.E <= r.x[1]) : [];
    // the averages of the layers drawn, each on top of the layers its own stands on
    const under = (m, E) => { const i = r.up.indexOf(m.layer); return i > 0 ? r.up.slice(0, i).reduce((s, k) => s + X.layers(state.nu, state.mat, E)[k], 0) : 0; };
    const shown = (m, s, E) => (s + under(m, E)) * r.scale / (r.per ? E : 1);
    const means = state.range === 'gev' && state.points === 'qe' ? [] : X.averaged(state.nu, state.mat).filter(m => m.mid >= r.x[0] && m.mid <= r.x[1] && (m.layer !== 'nuc' || down.includes('nuc')));
    // room for the points above the layers, and for the names of thin layers below the axis
    const top = 1.1 * Math.max(...Es.map((_, i) => sum(r.up, i)), ...points.map(p => p.v * 1.05), ...means.filter(m => m.layer !== 'nuc').map(m => 1.05 * Math.max(...[m.lo, m.mid, m.hi].map(E => shown(m, m.at(E).s, E))))) || 1;
    const low = down.length ? Math.max(1.12 * Math.max(...Es.map((_, i) => sum(down, i)), ...means.filter(m => m.layer === 'nuc').map(m => shown(m, m.at(m.mid).s + m.at(m.mid).up, m.mid))), top * 0.16) : 0;
    const k = (H - T - B) / (top + low), zero = T + top * k, y = v => zero - v * k;

    const clear = means.filter(m => shown(m, m.at(m.mid).s, m.mid) * k > 4), [marks, spots] = bars(clear, x, (m, s, E) => y((m.layer === 'nuc' ? -1 : 1) * shown(m, s, E)));
    let g = `${tiles('t')}<clipPath id="t-clip"><rect x="${L}" y="${T - 4}" width="${W - L}" height="${H - B - T + 4}"/></clipPath>`;
    const names = [];
    // what a layer's name keeps clear of: the points, and the averages with their names
    const taken = [...points.map(p => [x(p.E) - 5, x(p.E) + 5, y(p.v)]), ...spots.map(p => [x(p.E) - 8, x(p.E) + 100, p.y])];
    function stack(keys, sign) {
      let base = Es.map(() => 0);
      for (const key of keys) {
        const edge = base.map((b, i) => b + value(key, i));
        if (edge.some((v, i) => (v - base[i]) * k > 0.4)) {
          const outer = Es.map((E, i) => [x(E), y(sign * edge[i])]), inner = Es.map((E, i) => [x(E), y(sign * base[i])]).reverse();
          g += `<path d="${line(outer)}${line(inner).replace('M', 'L')}Z" fill="url(#t-${key})" stroke="${INK}" stroke-width="${sign > 0 ? 1 : 0.8}" stroke-linejoin="round"/>`;
          // its name where the layer is thick over the whole width of the name
          const half = layerName(key).length * 3.8 + 6, reach = Math.ceil(half / (W - L) * n);
          let best = -1, room = 20;
          for (let i = reach; i <= n - reach; i++) {
            if (x(Es[i]) > W - half - 10) break;
            let floor = 0, roof = Infinity;
            for (const j of [i - reach, i - (reach >> 1), i, i + (reach >> 1), i + reach]) { floor = Math.max(floor, base[j]); roof = Math.min(roof, edge[j]); }
            if ((roof - floor) * k <= room) continue;
            const Y = y(sign * (base[i] + edge[i]) / 2);
            if (sign > 0 && taken.some(([a, b, c]) => a < x(Es[i]) + half && b > x(Es[i]) - half && Math.abs(c - Y) < 26)) continue;
            room = (roof - floor) * k; best = i;
          }
          if (best >= 0) names.push([x(Es[best]), y(sign * (base[best] + edge[best]) / 2) + 6, layerName(key)]);
        }
        base = edge;
      }
    }
    const step = round(top + low), ticks = [];
    for (let v = Math.ceil(-low / step) * step; v <= top; v += step) {
      const Y = y(v);
      if (Y < T - 4 || Y > H - B + 4) continue;
      g += `<path d="M${L} ${Y}H${W}" stroke="#fff"/>`;
      ticks.push(`<text class="soft" x="${L - 8}" y="${Y + 4}" text-anchor="end">${+Math.abs(v).toPrecision(3)}</text>`);
    }
    stack(r.up, 1);
    if (down.length) stack(down, -1);
    g += `<path d="M${L} ${zero}H${W}" stroke="${INK}" stroke-width="2"/>${dots(points, x, y, INK)}`;
    g += `<g clip-path="url(#t-clip)">${marks}</g>`;
    g += `<rect y="${H - B}" width="${W}" height="${B}" fill="#fff"/><rect width="${L}" height="${H}" fill="#fff"/>${ticks.join('')}`;
    for (const E of decades(...r.x)) {
      if (state.range === 'tev' && W < 700 && Math.round(Math.log10(E)) % 2) continue;
      const end = x(E) > W - 40;
      g += `<path d="M${x(E)} ${H - B}v6" stroke="${INK}"/><text x="${end ? W - 6 : x(E)}" y="${H - 11}" text-anchor="${end ? 'end' : 'middle'}">${energy(E)}</text>`;
    }
    for (const [a, b, t] of names) g += `<text class="name" x="${a}" y="${b}" text-anchor="middle">${t}</text>`;
    g += `<text x="${L + 10}" y="20">${r.axis}</text>`;
    const count = (n, what) => n ? `${n} ${what}${n > 1 ? 's' : ''}` : '';
    const note = [state.range === 'mev' && !at[n].low ? 'No charged current is calculated here' : '', [count(points.length, 'measured point'), count(clear.length, 'average')].filter(Boolean).join(' and ')
      || 'No measurements'].filter(Boolean).join('. ');
    if (W > 560) g += `<text class="soft" x="${W - 12}" y="20" text-anchor="end">${note}</text>`;
    if (down.length) g += `<text class="halo" x="${L + 10}" y="${H - B - 9}">Neutral current, downwards</text>`;
    svg.innerHTML = `${g}<g id="bore"></g>`;
    Object.assign(reading, { x, y, L, W, H, T, B, r, points: [...points, ...spots] });

    $('#whole').hidden = state.range !== 'mev';
    $('#whole').setAttribute('aria-pressed', state.whole);
    $('#whole').textContent = `${state.whole ? 'Hide' : 'Show'} coherent scattering`;
    $('#points').hidden = state.range !== 'gev' || X.measured(state.nu).filter(s => s.kind !== 'e').length < 2;
    readSection();
  }

  function readSection() {
    const { x, y, W, H, T, B } = reading, E = state.E, at = X.layers(state.nu, state.mat, E), X0 = x(E);
    const pipe = `M${X0 - 7} ${T - 4}V${H - B}M${X0 + 7} ${T - 4}V${H - B}`;
    let g = `<path d="${pipe}" stroke="#fff" stroke-width="3" opacity=".8"/><path d="${pipe}" stroke="#c8321f" stroke-width="1.4"/><path d="M${X0 - 11} ${T - 4}h22l-11 9z" fill="#c8321f"/>`;
    if (hot) {
      const left = X0 > W / 2, Y = hot.y ?? y(hot.v), tx = X0 + (left ? -14 : 14), ty = Math.max(T + 14, Y - (hot.m ? 42 : 26)), a = left ? 'end' : 'start';
      const words = hot.m ? [hot.m.ref.split(' · ')[0], hot.m.reaction, `${spread(hot.m)}. ${value(hot.m)}`] : [hot.ref, `${hot.v.toFixed(2)} at ${energy(hot.E)}`];
      g += `<circle cx="${X0}" cy="${Y}" r="6" fill="#c8321f" stroke="#fff" stroke-width="2"/>${words.map((t, i) => `<text class="halo${i ? '' : ' strong'}" x="${tx}" y="${ty + 16 * i}" text-anchor="${a}">${escape(t)}</text>`).join('')}`;
    }
    $('#bore').innerHTML = g;
    $('#at').textContent = energy(E);
    $('#total').innerHTML = `${htmlNu(state.nu)} in ${matName(state.mat)}. ${num(at.all)} cm² per nucleon. One interaction in a kiloton needs ${at.fluence < 1e4 ? +at.fluence.toPrecision(2) : num(at.fluence, 1)} neutrinos per cm².`;

    // the core: the same layers from top to bottom, each as thick as its share, named beside it
    const svg = $('#core'), w = svg.clientWidth, h = svg.clientHeight, wide = 74, head = 12, tall = h - 26, rows = [];
    let c = tiles('c'), from = head;
    for (const k of ['dis', 'coh', 'res', 'mec', 'qe', 'low', 'gl', 'e', 'nuc', 'ncel', 'ncin']) {
      const share = at[k] / at.all;
      if (share < 5e-4) continue;
      c += `<rect x="1" y="${from}" width="${wide}" height="${share * tall}" fill="url(#c-${k})" stroke="${INK}" stroke-width=".9"/>`;
      rows.push({ k, share, mid: from + share * tall / 2 });
      from += share * tall;
    }
    rows.forEach((r, i) => { r.y = Math.max(r.mid, i ? rows[i - 1].y + 19 : head + 6); });
    for (let i = rows.length - 1, limit = h - 10; i >= 0; i--) { rows[i].y = Math.min(rows[i].y, limit); limit = rows[i].y - 19; }
    c += `<ellipse cx="${wide / 2 + 1}" cy="${head}" rx="${wide / 2}" ry="8" fill="#fff" stroke="${INK}"/><path d="M1 ${from}a${wide / 2} 8 0 0 0 ${wide} 0" fill="#fff" stroke="${INK}"/>`;
    for (const r of rows) c += `<path d="M${wide + 1} ${r.mid}L${wide + 14} ${r.y}h6" fill="none" stroke="${INK}" stroke-width=".8"/><text x="${wide + 24}" y="${r.y + 4.5}">${layerName(r.k)}</text><text class="strong" x="${w - 2}" y="${r.y + 4.5}" text-anchor="end">${percent(r.share)}</text>`;
    svg.innerHTML = c;
    say(`${energy(E)}. ${rows.map(r => `${layerName(r.k)} ${percent(r.share)}`).join(', ')}`);
  }
  const percent = f => f < 0.01 ? '<1%' : `${Math.round(f * 100)}%`;

  // ---- the ratio ----

  const PROCESSES = { cc: ['Charged current', a => a.cc], qe: ['QE and 2p2h', a => a.qe + a.mec], res: ['Resonance', a => a.res], dis: ['Deep inelastic', a => a.dis], nc: ['Neutral current', a => a.nc], e: ['Electron', a => a.e], nuc: ['Whole nucleus', a => a.nuc] };
  const READY = [[['nue', 'argon'], ['numu', 'argon']], [['numubar', 'argon'], ['numu', 'argon']], [['nutau', 'argon'], ['numu', 'argon']], [['numu', 'argon'], ['numu', 'scintillator']], [['nue', 'argon'], ['nue', 'water']], [['numubar', 'water'], ['numu', 'water']]];
  const one = () => [state.nu, state.mat], two = () => [state.nu2, state.mat2];
  const everywhere = k => k === 'e' || k === 'nuc';        // known below GENIE's range too
  const over = (pair, E, k = state.process) => PROCESSES[k][1](X.layers(...pair, E)) / E * 1e38;
  function ratio(E, k = state.process) {                   // none where either is next to nothing
    const a = over(one(), E, k), b = over(two(), E, k), least = everywhere(k) ? 1e-12 : 0.003;
    return a > least && b > least ? a / b : NaN;
  }

  function drawRatio() {
    const above = $('#both'), below = $('#ratio'), W = above.clientWidth, H = above.clientHeight, h = below.clientHeight;
    if (!W) return;
    const L = 44, R = 6, T = 26, range = everywhere(state.process) ? [1e-3, 350] : RANGES.gev.x;
    state.E = Math.min(range[1], Math.max(range[0], state.E));
    const x = E => L + (W - L - R) * Math.log(E / range[0]) / Math.log(range[1] / range[0]);
    const Es = steps(...range, 240), A = Es.map(E => over(one(), E)), B = Es.map(E => over(two(), E)), same = state.nu === state.nu2;
    const inside = nu => state.process === 'cc' ? measured(nu, 'cc', state.mat).filter(p => p.E >= range[0] && p.E <= range[1]) : [];
    const pa = inside(state.nu), pb = same ? [] : inside(state.nu2);
    const means = pair => state.process === 'cc' ? X.averaged(...pair).filter(m => m.layer === 'cc' && m.mid >= range[0] && m.mid <= range[1]) : [], both = [...means(one()), ...(same ? [] : means(two()))];
    const top = 1.12 * Math.max(...A, ...B, ...pa.map(p => p.v), ...pb.map(p => p.v), ...both.map(m => Math.max(m.at(m.mid).s / m.mid, m.at(m.hi).s / m.hi) * 1.05e38), 1e-9), y = v => H - 8 - (H - 8 - T) * v / top;
    let g = '';
    for (let v = 0, s = round(top); v <= top; v += s) g += `<path d="M${L} ${y(v)}H${W - R}" stroke="#dfe5e9"/><text x="${L - 7}" y="${y(v) + 4}" text-anchor="end">${+v.toPrecision(2)}</text>`;
    const area = (V, ink) => `<path d="${line(Es.map((E, i) => [x(E), y(V[i])]))}L${W - R} ${y(0)}L${L} ${y(0)}Z" fill="${ink}" opacity=".88" style="mix-blend-mode:multiply"/>`;
    g += area(A, '#6fb9ff') + area(B, '#ff8fab') + dots(pa, x, y, same ? INK : '#0f5fa3') + dots(pb, x, y, '#b81f4d');
    const [marks, spots] = bars(both, x, (m, s, E) => y(s / E * 1e38));
    g += `<clipPath id="b-clip"><rect x="${L}" y="${T}" width="${W - L}" height="${H - T}"/></clipPath><g clip-path="url(#b-clip)">${marks}</g>`;
    g += `<text x="${L + 6}" y="16">σ/E per nucleon, 10⁻³⁸ cm²/GeV</text><text class="strong" x="${W - 8}" y="16" text-anchor="end">${PROCESSES[state.process][0]}</text>`;
    // each ink's name where it stands alone
    for (const [V, U, pair, ink] of [[A, B, one(), '#0a3f70'], [B, A, two(), '#7d0f31']]) {
      let best = -1, room = 26;
      V.forEach((v, i) => { const d = y(U[i]) - y(v); if (d > room && x(Es[i]) > L + 70 && x(Es[i]) < W - 90) { room = d; best = i; } });
      if (best >= 0) g += `<text class="strong halo" style="fill:${ink}" x="${x(Es[best])}" y="${(y(V[best]) + y(U[best])) / 2 + 5}" text-anchor="middle">${svgNu(pair[0])} ${matName(pair[1])}</text>`;
    }
    above.innerHTML = `${g}<g id="both-at"></g>`;

    // the ratio of the process chosen, bold, and of the others, thin
    const keys = everywhere(state.process) ? [state.process] : ['cc', 'qe', 'res', 'dis', 'nc'], bold = Es.map(E => ratio(E));
    // the scale is for where the first cross section is a tenth of its highest or more
    const most = Math.max(...A) / 10, seen = bold.filter((v, i) => isFinite(v) && A[i] > most), roof = Math.min(8, Math.max(1.25, 1.08 * Math.max(...seen, 0)));
    const foot = h - 24, z = v => foot - (foot - 12) * v / roof, curve = V => line(V.map((v, i) => isFinite(v) && v < roof * 1.5 ? [x(Es[i]), z(v)] : null));
    g = `<defs><clipPath id="r-clip"><rect x="${L}" y="8" width="${W - L - R}" height="${foot - 8}"/></clipPath></defs>`;
    for (let v = 0, s = roof > 4 ? 2 : roof > 2.2 ? 1 : roof > 1.6 ? 0.5 : 0.25; v <= roof; v += s) g += `<path d="M${L} ${z(v)}H${W - R}" stroke="${v === 1 ? INK : '#dfe5e9'}"/><text x="${L - 7}" y="${z(v) + 4}" text-anchor="end">${+v.toFixed(2)}</text>`;
    for (const E of decades(...range)) g += `<path d="M${x(E)} ${foot}v5" stroke="${INK}"/><text x="${x(E)}" y="${h - 6}" text-anchor="middle">${energy(E)}</text>`;
    g += '<g clip-path="url(#r-clip)">';
    const known = bold.map((v, i) => [x(Es[i]), v]).filter(p => isFinite(p[1]));
    if (known.length) for (const [ink, pick] of [['#6fb9ff', v => Math.max(v, 1)], ['#ff8fab', v => Math.min(v, 1)]])
      g += `<path d="${line(known.map(([a, v]) => [a, z(pick(Math.min(v, roof)))]))}L${known.at(-1)[0]} ${z(1)}L${known[0][0]} ${z(1)}Z" fill="${ink}" opacity=".45"/>`;
    for (const k of keys) if (k !== state.process) g += `<path d="${curve(Es.map(E => ratio(E, k)))}" fill="none" stroke="#7f8b94" stroke-width="1.2"/>`;
    g += `<path d="${curve(bold)}" fill="none" stroke="${INK}" stroke-width="3.2"/></g>`;
    below.innerHTML = `${g}<g id="ratio-at"></g>`;
    Object.assign(reading, { x, y, z, L, R, T, W, H, foot, roof, range, points: [...pa, ...pb, ...spots] });
    readRatio();
  }

  function readRatio() {
    const { x, y, z, T, W, H, foot, roof } = reading, E = state.E, X0 = x(E), q = ratio(E), rod = `stroke="${INK}" stroke-width="1.2"`;
    let g = `<path d="M${X0} ${T}V${H}" ${rod}/>`;
    for (const [pair, ink] of [[one(), '#0f5fa3'], [two(), '#b81f4d']]) g += `<circle cx="${X0}" cy="${y(over(pair, E))}" r="5" fill="${ink}" stroke="#fff" stroke-width="1.6"/>`;
    if (hot) {
      const left = X0 > W / 2, Y = hot.y ?? y(hot.v), words = hot.m ? [hot.m.ref.split(' · ')[0], `${spread(hot.m)}. ${value(hot.m)}`] : [`${hot.ref}, ${hot.v.toFixed(2)}`];
      g += `<circle cx="${X0}" cy="${Y}" r="7" fill="none" stroke="${INK}" stroke-width="2.4"/>${words.map((t, i) => `<text class="halo" x="${X0 + (left ? -12 : 12)}" y="${Math.max(T + 14, Y - 10 - 16 * (words.length - 1)) + 16 * i}" text-anchor="${left ? 'end' : 'start'}">${escape(t)}</text>`).join('')}`;
    }
    $('#both-at').innerHTML = g;
    $('#ratio-at').innerHTML = `<path d="M${X0} 0V${foot}" ${rod}/>${isFinite(q) && q <= roof ? `<circle cx="${X0}" cy="${z(q)}" r="6" fill="${INK}" stroke="#fff" stroke-width="2"/>` : ''}`;
    const show = v => !isFinite(v) ? '' : v >= 100 ? Math.round(v) : v.toFixed(v >= 10 ? 1 : 2), small = v => v < 5e-5 ? '0' : v.toFixed(v < 1e-3 ? 4 : v < 0.1 ? 3 : 2);
    $('#q').textContent = show(q) || 'none';
    const named = ([nu, mat]) => `${htmlNu(nu)} in ${matName(mat)}`;
    $('#q-of').innerHTML = `<strong class="first">${named(one())}</strong> over <strong class="second">${named(two())}</strong> at ${energy(E)}, per nucleon`;
    for (const [k] of Object.entries(PROCESSES)) {
      const cells = $(`#row-${k}`).cells;
      $(`#row-${k}`).className = k === state.process ? 'on' : '';
      cells[0].firstChild.setAttribute('aria-pressed', k === state.process);
      cells[1].textContent = small(over(one(), E, k));
      cells[2].textContent = small(over(two(), E, k));
      cells[3].textContent = show(ratio(E, k));
    }
    say(`${energy(E)}. ${PROCESSES[state.process][0]}, ratio ${show(q) || 'none'}`);
  }

  // ---- choosing ----

  const strata = () => state.view === 'strata', draw = () => strata() ? drawSection() : drawRatio(), read = () => strata() ? readSection() : readRatio();
  // everything that shows a choice, set to the choice
  function show() {
    hot = null;
    for (const [name, v] of Object.entries({ view: state.view, nu: state.nu, mat: state.mat, range: state.range, points: state.points, one: state.nu, two: state.nu2 })) $(`#${name}-${v}`).checked = true;
    $('#m1').value = state.mat; $('#m2').value = state.mat2;
    $('#v-strata').hidden = !strata(); $('#v-compare').hidden = strata();
    document.querySelectorAll('#ready button').forEach((b, i) => b.setAttribute('aria-pressed', String(READY[i]) === String([one(), two()])));
    if (!strata() && state.E < 4 && !everywhere(state.process) && [state.nu, state.nu2].some(nu => X.flavour(nu) === 'tau')) state.E = 10;     // above the τ's threshold
    draw();
  }
  function moveTo(E) {
    const x = strata() ? reading.r.x : reading.range;
    state.E = Math.min(x[1], Math.max(x[0], E));
    read();
  }
  const energyAt = px => { const x = strata() ? reading.r.x : reading.range, left = reading.L; return x[0] * (x[1] / x[0]) ** ((px - left) / (reading.W - left - (strata() ? 0 : reading.R))); };
  const follow = withPoints => (px, py) => { hot = withPoints ? nearest(reading.points, reading.x, reading.y, px, py) : null; moveTo(hot ? hot.E : energyAt(px)); };
  const nudge = k => { hot = null; moveTo(state.E * 1.05 ** k); };

  const neutrinos = NUS.map(nu => [nu, htmlNu(nu), spoken(nu)]);
  choice('#views', 'view', [['strata', 'Processes'], ['compare', 'Compare two']], state.view);
  choice('#nus', 'nu', neutrinos, state.nu);
  choice('#mats', 'mat', MATS.map(m => [m, matName(m)]), state.mat);
  choice('#ranges', 'range', Object.entries(RANGES).map(([k, r]) => [k, r.name]), state.range);
  choice('#points', 'points', [['cc', 'Charged current points'], ['qe', 'Quasi-elastic points']], state.points);
  choice('#n1', 'one', neutrinos, state.nu);
  choice('#n2', 'two', neutrinos, state.nu2);
  for (const id of ['#m1', '#m2']) $(id).innerHTML = MATS.map(m => `<option value="${m}">${matName(m)}</option>`).join('');
  $('#ready').innerHTML = READY.map(([[n1, m1], [n2, m2]], i) => `<button type="button" data-i="${i}">${m1 === m2 ? `${htmlNu(n1)} / ${htmlNu(n2)}${m1 === 'argon' ? '' : ` in ${matName(m1)}`}` : `${htmlNu(n1)} ${matName(m1).replace('liquid ', '')} / ${matName(m2)}`}</button>`).join('');
  $('#ledger').innerHTML = `<thead><tr><th scope="col">σ/E, 10⁻³⁸</th><th scope="col" class="first">1st</th><th scope="col" class="second">2nd</th><th scope="col">Ratio</th></tr></thead><tbody>${Object.entries(PROCESSES).map(([k, [name]]) => `<tr id="row-${k}"><th scope="row"><button type="button" data-k="${k}">${name}</button></th><td></td><td></td><td></td></tr>`).join('')}</tbody>`;

  $('#page').addEventListener('change', e => choose(e.target));
  $('#views').addEventListener('change', e => choose(e.target));
  function choose({ name, id, value }) {
    if (name === 'view') { state.view = value; if (value === 'compare') state.E = Math.min(350, Math.max(0.1, state.E)); else { const r = RANGES[state.range]; if (state.E < r.x[0] || state.E > r.x[1]) state.E = r.start; } }
    if (name === 'nu' || name === 'one') state.nu = value;
    if (name === 'mat' || id === 'm1') state.mat = value;
    if (name === 'range') { state.range = value; state.E = RANGES[value].start; }
    if (name === 'points') state.points = value;
    if (name === 'two') state.nu2 = value;
    if (id === 'm2') state.mat2 = value;
    if (X.measured(state.nu).every(s => s.kind !== state.points)) state.points = 'cc';
    if (name === 'nu' && state.nu === state.nu2 && state.mat === state.mat2) state.nu2 = ANTI[state.nu];
    show();
  }
  $('#whole').addEventListener('click', () => { state.whole = !state.whole; draw(); });
  $('#swap').addEventListener('click', () => { [state.nu, state.mat, state.nu2, state.mat2] = [...two(), ...one()]; show(); });
  $('#ready').addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    [[state.nu, state.mat], [state.nu2, state.mat2]] = READY[b.dataset.i];
    show();
  });
  $('#ledger').addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    state.process = b.dataset.k;
    if (!everywhere(state.process)) state.E = Math.max(state.E, 0.1);
    hot = null;
    draw();
  });
  drive($('#section'), follow(true), nudge);
  drive($('#both'), follow(true), nudge);
  drive($('#ratio'), follow(false), nudge);

  // ---- the notes: numbers from what the page was given, and the measured points ----
  {
    const D = X.data, then = { ...C, GF: 1.16637e-5, Vud: 0.9746, gA: -1.270, xi: 3.706 };          // Strumia and Vissani's constants
    const shift = (X.quasi('nuebar', 0.004) / X.quasi('nuebar', 0.004, then) - 1) * 100, top = X.GENIE.to, argon = X.material('argon'), e39 = v => (v * 1e39).toFixed(1);
    const cc = nu => X.genieIn(argon, nu, X.CC, top), pc = v => `${Math.abs(v * 100).toFixed(0)}%`, table = nu => pc(cc(nu) / X.nucleons(argon) / X.deep(nu, 'cc', top).s - 1);
    const words = { resonance: energy(X.resonanceAt()), gLV: C.gLV, gLA: C.gLA, GF: (C.GF * 1e5).toFixed(7), sin2: C.sin2, helm: C.helm, argon: argon.atoms[0].radius,
      MV2: C.MV2, xi: C.xi.toFixed(4), gA: C.gA.toFixed(4), MA: C.MA, Vud: C.Vud, points: D.points, papers: new Set(D.data.map(s => s.ref.split(' · ')[0])).size,
      shift: `${Math.abs(shift).toFixed(1)}% ${shift > 0 ? 'higher' : 'lower'}`, tune: D.genie.tune, release: D.genie.release, genieTo: energy(top), levels: D.marley.levels.length,
      capAt: energy(X.captureThreshold(), 3), seamM: e39(X.capture(X.GENIE.from)), seamG: e39(X.genieIn(argon, 'nue', X.CC, X.GENIE.from)),
      tau: pc(1 - cc('nutau') / cc('numu')), taubar: pc(1 - cc('nutaubar') / cc('numubar')), join: table('numu'), joinbar: table('numubar') };
    for (const span of document.querySelectorAll('[data-say]')) span.textContent = String(words[span.dataset.say]).replace('-', '−');
    $('#numbers').innerHTML = `<caption>The measured points</caption><thead><tr>${['Energy', 'Reaction', 'σ, cm²', 'Error, cm²', 'For one', 'Paper'].map(t => `<th scope="col">${t}</th>`).join('')}</tr></thead><tbody>${NUS.flatMap(nu => X.measured(nu).flatMap(s => s.points)).map(p =>
      `<tr><td>${energy(p.E, 3)}</td><td>${escape(p.reaction)}</td><td>${num(p.s)}</td><td>${p.up === p.dn ? `± ${num(p.up, 1)}` : `+ ${num(p.up, 1)}, − ${num(p.dn, 1)}`}</td><td>${escape(p.per)}</td><td>${escape(p.ref)}</td></tr>`).join('')}</tbody>`;
    $('#averages').innerHTML = `<caption>Averages over a spectrum</caption><thead><tr>${['Energy', 'Reaction', 'Value', 'Paper'].map(t => `<th scope="col">${t}</th>`).join('')}</tr></thead><tbody>${D.averaged.map(m =>
      `<tr><td>${m.E.length > 1 ? `${energy(m.E[0])} to ${energy(m.E[1])}` : `${energy(m.E[0], 3)} mean`}</td><td>${escape(m.reaction)}</td><td>${value(m)}</td><td>${escape(m.ref)}</td></tr>`).join('')}</tbody>`;
  }

  // ---- drawn to the width there is, and again when the type has come ----
  $('#page').hidden = false;
  show();
  const sizes = new ResizeObserver(() => draw());
  sizes.observe($('#section'));
  sizes.observe($('#both'));
  document.fonts.ready.then(draw);
})();
