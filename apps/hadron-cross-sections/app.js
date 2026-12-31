/* Hadron Cross Sections: the page. What is worked out is core.js (window.HXS); this file asks, draws and writes.
   Two views:
     nucleons   a beam and its partner on a proton, neutron or deuteron, one upwards and one downwards from a common
                axis: the elastic part before the total, as ridges through the measured points
     nuclei     a beam on the nuclei from helium to uranium: how opaque each is, its cross section against the mass
                number and the momentum, and for argon how likely a slow pion is to interact */
(() => {
  'use strict';
  const X = window.HXS, $ = s => document.querySelector(s), INK = '#2a2140';

  // ---- words and numbers ----

  const label = beam => X.beams[beam].label;
  const escape = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const barns = v => v >= 1000 ? `${(v / 1000).toPrecision(3)} b` : `${v >= 100 ? Math.round(v) : +v.toPrecision(3)} mb`;
  const energy = (E, digits = 3) => { const [v, unit] = E < 1 ? [E * 1e3, 'MeV'] : E < 1e3 ? [E, 'GeV'] : E < 1e6 ? [E / 1e3, 'TeV'] : [E / 1e6, 'PeV']; return `${+v.toPrecision(digits)} ${unit}`; };
  const errors = p => p.up === p.dn ? `± ${+p.up.toPrecision(2)}` : `+ ${+p.up.toPrecision(2)} − ${+p.dn.toPrecision(2)}`;
  // a reference short enough for a chart: before its address in HEPData or on arXiv
  const paper = p => p.ref.split(' · ')[0];

  // ---- drawing ----

  const evenly = (a, b, n) => Array.from({ length: n + 1 }, (_, i) => a + (b - a) * i / n);
  const steps = (a, b, n) => evenly(Math.log(a), Math.log(b), n).map(Math.exp).map(v => Math.min(b, Math.max(a, v)));
  const round = (top, most = 5) => { const s = 10 ** Math.floor(Math.log10(top)); return [s / 5, s / 2, s, s * 2, s * 5].find(v => top / v <= most) || s * 5; };
  function line(points) {                // broken where a point is null
    let d = '', pen = false;
    for (const p of points) { if (!p) { pen = false; continue; } d += `${pen ? 'L' : 'M'}${p[0].toFixed(1)} ${p[1].toFixed(1)}`; pen = true; }
    return d;
  }
  function choice(where, name, items, on) {
    $(where).innerHTML = items.map(([v, html]) => `<label><input type="radio" name="${name}" id="${name}-${v}" value="${v}"${v === on ? ' checked' : ''}><span>${html}</span></label>`).join('');
  }
  function drive(svg, move, step) {
    const at = e => { const r = svg.getBoundingClientRect(); move(e.clientX - r.left, e.clientY - r.top); };
    svg.addEventListener('pointermove', at);
    svg.addEventListener('pointerdown', at);
    if (step) svg.addEventListener('keydown', e => {
      const k = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
      if (k) { e.preventDefault(); step(k * (e.shiftKey ? 5 : 1)); }
    });
  }
  // the drawn point under the pointer: spots are {x, y, p}
  function nearest(spots, x, y) {
    let best = null, d = 9;
    for (const s of spots) { const q = Math.hypot(s.x - x, s.y - y); if (q < d) { d = q; best = s; } }
    return best;
  }
  // a measured point's card on a chart, inside its width and height
  function card(s, W, H, lines) {
    const wide = Math.max(...lines.map(t => t.length)) * 6.9 + 18, high = 17 * lines.length + 9;
    const x = Math.max(2, Math.min(W - wide - 2, s.x + (s.x > W / 2 ? -wide - 10 : 10))), y = Math.max(2, Math.min(H - high - 2, s.y - high - 8));
    return `<circle cx="${s.x}" cy="${s.y}" r="6" fill="none" stroke="#b8322f" stroke-width="2.4"/><rect x="${x}" y="${y}" width="${wide}" height="${high}" rx="3" fill="#fff" stroke="${INK}"/>`
      + lines.map((t, i) => `<text class="${i ? '' : 'strong'}" x="${x + 9}" y="${y + 18 + 17 * i}">${escape(t)}</text>`).join('');
  }
  let talk = 0;                          // what a screen reader hears, once a reading has rested
  const say = text => { clearTimeout(talk); talk = setTimeout(() => { $('#say').textContent = text; }, 700); };

  // ---- what is chosen ----

  const state = { view: new URLSearchParams(location.hash.slice(1)).get('v') === 'nuclei' ? 'nuclei' : 'nucleons', pair: 'pi', on: 'p', range: 'low', w: 1.51, beam: 'pi-', p: 20, nucleus: 'Ar', T: 200 };

  // ---- on nucleons ----

  const PAIRS = { pi: ['pi+', 'pi-'], K: ['K+', 'K-'], p: ['p', 'pbar'], N: ['p', 'n'], Y: ['Lambda', 'Sigma-'] };
  const ON = { p: 'proton', n: 'neutron', d: 'deuteron' };
  // where the resonances stand on the ridges: a name, and √s in GeV
  const PEAKS = {
    'pi+': [['Δ(1232)', 1.215], ['Δ(1950)', 1.92], ['Δ(2420)', 2.42]], 'pi-': [['Δ(1232)', 1.215], ['N(1520)', 1.51], ['N(1680)', 1.68], ['N(2190)', 2.19]],
    'K-': [['Λ(1520)', 1.5195], ['Λ(1820)', 1.82], ['Λ(2100)', 2.1]],
  };
  const TALES = {
    pi: 'π⁺p can only form a Δ. π⁻p also forms N resonances, and its Δ(1232) is about a third as high. Below 1.22 GeV π⁺p can only scatter elastically. The elastic ridge has a gap there because nothing was measured.',
    K: 'K⁻p forms Λ and Σ resonances. K⁺p has none, because no three-quark baryon has strangeness +1.',
    p: 'p̄p can annihilate at any energy. pp has almost no inelastic part below the pion threshold at 2.02 GeV.',
    N: 'At low energy np is larger than pp. Above a few GeV they are nearly equal.',
    Y: 'There are few measurements with hyperon beams.',
  };
  const measuredOn = beam => X.series(state.on).filter(s => s.beam === beam);
  const available = pair => PAIRS[pair].some(b => measuredOn(b).length);
  const threshold = () => Math.max(...PAIRS[state.pair].map(b => X.beams[b].mass)) + X.nucleons[state.on];
  function span() {                      // the range of √s, GeV
    const m = threshold();
    return { low: { x: [m + (state.pair === 'pi' ? 0.02 : 0.01), m + (state.on === 'd' ? 2 : 1.75)], even: true }, mid: { x: [m + 1.5, 30] }, high: { x: [10, 1e5] } }[state.range];
  }
  const RANGES = [['low', 'Resonances'], ['mid', 'To 30 GeV'], ['high', 'Colliders']];
  let land = null;                       // what is drawn: scales, ridges, spots
  let hot = null;                        // the spot under the pointer

  // one beam: its points and ridges at the energies `ws`
  function side(beam, r, ws) {
    const to = X.across('w', beam, state.on), u = r.even ? w => w : Math.log, near = threshold() + 0.7;
    const get = kind => measuredOn(beam).filter(s => s.kind === kind).flatMap(s => s.points).map(p => ({ ...p, beam, kind, w: to.to(p.p) })).filter(p => p.w >= r.x[0] * 0.98 && p.w <= r.x[1] * 1.02).map(p => ({ ...p, x: u(p.w) }));
    const total = get('total'), elastic = get('elastic'), fit = X.fit(beam, state.on);
    // wider gaps are bridged where the cross sections are smooth
    const mean = points => X.ridge(points, ws.map(u), r.even ? 0.003 : 0.03, x => r.even ? (x < near ? 0.075 : 0.35) : 1.3);
    const T = mean(total);
    if (!r.even && fit) ws.forEach((w, i) => { const p = to.from(w); if (p > fit.from) T[i] = fit.at(p); });
    return { beam, to, total, elastic, T, E: mean(elastic) };
  }

  function drawLand() {
    const svg = $('#land'), W = svg.clientWidth, H = svg.clientHeight;
    if (!W) return;
    const r = span(), L = 50, B = 34, foot = H - B, ws = r.even ? evenly(...r.x, 420) : steps(...r.x, 300), sides = PAIRS[state.pair].map(b => side(b, r, ws));
    const x = w => L + (W - L) * (r.even ? (w - r.x[0]) / (r.x[1] - r.x[0]) : Math.log(w / r.x[0]) / Math.log(r.x[1] / r.x[0]));
    // room for each: its highest but for the steep rise at the threshold, where a few points may leave the picture
    const steep = r.even ? r.x[0] + ({ pi: -1, K: 0.03 }[state.pair] ?? 0.06) : 0;
    const need = s => { const v = s.total.filter(p => p.w > steep).map(p => p.s).sort((a, b) => a - b); return Math.max(v[Math.floor(v.length * 0.985)] || 0, ...s.T.filter((t, i) => isFinite(t) && ws[i] > steep)); };
    const least = Math.max(...sides.map(need), 1) * 0.12, up = Math.max(need(sides[0]), least) * 1.18, down = Math.max(need(sides[1]), least) * 1.12;
    const k = (foot - 10) / (up + down), zero = 10 + up * k, y = v => zero - v * k;
    let g = `<defs><pattern id="ripple" width="90" height="15" patternUnits="userSpaceOnUse"><path d="M6 4H40M58 11H84" stroke="#fff" stroke-width="1.6" opacity=".45" stroke-linecap="round"/></pattern><clipPath id="view"><rect x="${L}" width="${W - L}" height="${foot}"/></clipPath></defs>
      <rect x="${L}" width="${W - L}" height="${zero}" fill="var(--sky)"/><rect x="${L}" y="${zero}" width="${W - L}" height="${foot - zero}" fill="var(--water)"/><g clip-path="url(#view)">`;
    const step = round(Math.max(up, down), 4), ticks = [];
    for (let v = -Math.floor(down / step) * step; v <= up; v += step) {
      g += `<path d="M${L} ${y(v)}H${W}" stroke="#fff" opacity=".6"/>`;
      if (y(v) > 14) ticks.push(`<text x="${L - 7}" y="${y(v) + 4}" text-anchor="end">${+Math.abs(v).toPrecision(3)}</text>`);
    }
    const area = (V, sign, fill) => {
      let out = '', run = [];
      const end = () => { if (run.length > 1) out += `<path d="${line(run)}L${run.at(-1)[0]} ${zero}L${run[0][0]} ${zero}Z" fill="${fill}"/>`; run = []; };
      V.forEach((v, i) => isFinite(v) ? run.push([x(ws[i]), y(sign * v)]) : end());
      end();
      return out;
    };
    const signs = [1, -1], spots = [];
    sides.forEach((s, i) => { g += area(s.T, signs[i], i ? 'var(--wfar)' : 'var(--far)') + area(s.E, signs[i], i ? 'var(--wnear)' : 'var(--near)'); });
    g += `<rect x="${L}" y="${zero}" width="${W - L}" height="${foot - zero}" fill="url(#ripple)"/>`;
    sides.forEach((s, i) => { for (const p of [...s.total, ...s.elastic]) {
      const X0 = x(p.w), Y0 = y(signs[i] * p.s);
      if (Y0 < 0 || Y0 > foot || X0 < L) continue;
      spots.push({ x: X0, y: Y0, p });
      g += `<circle cx="${X0.toFixed(1)}" cy="${Y0.toFixed(1)}" r="2.3" fill="${p.kind === 'total' ? '#fff' : i ? '#9fd0e6' : '#f0b7c8'}" stroke="${INK}" stroke-width=".7"/>`;
    } });
    g += `<path d="M${L} ${zero}H${W}" stroke="#fff" stroke-width="3"/></g>${ticks.join('')}`;
    // the beams' names, and the signs at the resonances where there is room
    const corner = [46, foot - 18];
    sides.forEach((s, i) => { g += `<text class="big" x="${W - 18}" y="${corner[i]}" text-anchor="end">${label(s.beam)}</text>`; });
    if (state.range === 'low' && state.on === 'p') sides.forEach((s, i) => {
      const put = [[W - 80, W, corner[i] - 20]];
      for (const [name, w] of PEAKS[s.beam] || []) {
        const j = ws.findIndex(v => v >= w), v = Math.max(...s.T.slice(Math.max(0, j - 5), j + 6).filter(isFinite));
        if (!(v > 0)) continue;
        const text = `${name} ${Math.round(v)} mb`, wide = text.length * 7.1 + 14, X0 = x(w), left = Math.min(Math.max(X0 - 12, L + 4), W - wide - 4), tip = Math.min(foot, Math.max(0, y(signs[i] * v)));
        const top = i ? Math.min(foot - 26, tip + 22) : Math.max(4, tip - 46);
        if (put.some(([a, b, c]) => left < b && left + wide > a && Math.abs(c - top) < 24)) continue;
        put.push([left, left + wide, top]);
        g += `<path d="M${X0} ${tip}V${top + 12}" stroke="${INK}" stroke-width="2"/><rect x="${left}" y="${top}" width="${wide}" height="22" rx="3" fill="var(--sign)" stroke="${INK}" stroke-width="1.3"/><text class="sign" x="${left + wide / 2}" y="${top + 15.5}" text-anchor="middle">${text}</text>`;
      }
    });
    g += `<text x="${L + 10}" y="21">mb, on a ${ON[state.on]}</text>`;
    const marks = r.even ? evenly(0, 6, 24).filter(v => v > r.x[0] + 0.03 && v < r.x[1] - 0.03 && (W > 600 || v % 0.5 === 0)) : [3, 5, 10, 30, 100, 300, 1e3, 3e3, 1e4, 3e4].filter(v => v > r.x[0] * 1.02 && v < r.x[1] * 0.97 && (W > 600 || Number.isInteger(Math.log10(v))));
    for (const v of marks) g += `<path d="M${x(v)} ${foot}v5" stroke="${INK}"/><text x="${x(v)}" y="${H - 11}" text-anchor="middle">${energy(v)}</text>`;
    svg.innerHTML = `${g}<g id="land-at"></g>`;
    land = { x, y, W, H, L, foot, r, ws, sides, signs, spots };
    $('#tale').textContent = state.range === 'high' ? 'Particle and antiparticle come together at high energy, and both rise slowly. The total follows the PDG’s fit.' : state.range === 'low' && state.on === 'p' ? TALES[state.pair] : '';
    readLand();
  }

  function readLand() {
    const { x, y, W, H, foot, r, ws, sides, signs } = land;
    state.w = Math.min(r.x[1], Math.max(r.x[0], state.w));
    const j = Math.max(0, ws.findIndex(w => w >= state.w - 1e-9)), X0 = x(state.w), rows = sides.map(s => { const t = s.T[j], e = s.E[j]; return { total: t, elastic: e, inelastic: Math.max(0, t - e) }; });
    let g = `<path d="M${X0} 0V${foot}" stroke="${INK}" stroke-width="1.3"/>`;
    rows.forEach((v, i) => { for (const s of [v.total, v.elastic]) if (isFinite(s) && y(signs[i] * s) > 0 && y(signs[i] * s) < foot) g += `<circle cx="${X0}" cy="${y(signs[i] * s)}" r="5" fill="${INK}" stroke="#fff" stroke-width="1.8"/>`; });
    if (hot) { const p = hot.p; g += card(hot, W, foot, [paper(p), `${label(p.beam)} ${p.kind} ${+p.s.toPrecision(4)} ${errors(p)} mb`, `at ${energy(p.p, 4)}/c, √s ${energy(p.w, 4)}`]); }
    $('#land-at').innerHTML = g;
    $('#at').textContent = `√s ${energy(state.w)}`;
    $('#lab').textContent = `Beam momentum ${energy(sides[0].to.from(state.w))}/c${X.beams[sides[0].beam].mass === X.beams[sides[1].beam].mass ? '' : ` for ${label(sides[0].beam)}`}`;
    const show = v => isFinite(v) ? barns(v) : 'none', share = (a, b) => isFinite(a) && b > 0 ? (a / b).toFixed(2) : '';
    $('#compare').innerHTML = `<thead><tr><td></td>${sides.map(s => `<th scope="col">${label(s.beam)}</th>`).join('')}<th scope="col">Ratio</th></tr></thead><tbody>${['total', 'elastic', 'inelastic'].map(key =>
      `<tr><th scope="row">${key[0].toUpperCase()}${key.slice(1)}</th><td>${show(rows[0][key])}</td><td>${show(rows[1][key])}</td><td>${share(rows[0][key], rows[1][key])}</td></tr>`).join('')}</tbody>`;
    say(`Centre-of-mass energy ${energy(state.w)}. ${sides.map((s, i) => `${label(s.beam)} total ${show(rows[i].total)}`).join(', ')}`);
  }

  // ---- on nuclei ----

  const BEAMS = X.BEAMS.filter(b => X.glauber(b, 'Ar')), NUCLEI = X.data.targets.filter(t => t.radius).sort((a, b) => a.weight - b.weight), PLATE = ['He', 'C', 'O', 'Al', 'Ar', 'Fe', 'Cu', 'Sn', 'W', 'Pb', 'U'];
  const LO = X.data.glauber.from, HI = X.data.glauber.to;
  const worked = (sym, p = state.p) => X.glauber(state.beam, sym).at(p);
  const pointsOf = sym => X.series(sym).filter(s => s.beam === state.beam).flatMap(s => s.points.map(p => ({ ...p, kind: s.kind, word: s.word, sym })));
  const drawn = {};                      // the spots and size of each small chart

  function drawPlate() {
    const svg = $('#plate'), W = svg.clientWidth, H = svg.clientHeight, narrow = W < 700, REACH = 10.4;          // fm: how far out a nucleus is drawn
    const row = NUCLEI.filter(t => PLATE.includes(t.sym) || t.sym === state.nucleus), half = row.map(t => Math.max(3.4, 1.29 * t.radius + 2.2)), all = 2 * half.reduce((a, b) => a + b, 0), columns = 4, high = H / Math.ceil(row.length / columns);
    const k = narrow ? Math.min(W / columns / 17.6, (high - 46) / 17) : Math.min((W - 40) / all, (H - 60) / 18.6);
    let defs = '', g = '', at = (W - k * all) / 2;
    row.forEach((t, i) => {
      const s = worked(t.sym), veil = X.veil(t.sym, s.nucleon), white = r => veil[Math.min(veil.length - 1, Math.floor(r / 0.1))][1], on = t.sym === state.nucleus;
      const x = narrow ? (i % columns + 0.5) * W / columns : at + k * half[i], top = narrow ? Math.floor(i / columns) * high : 0, tall = narrow ? high : H, y = top + (tall - 44) / 2, wide = narrow ? W / columns / 2 : k * half[i];
      at += 2 * k * half[i];
      defs += `<radialGradient id="v-${t.sym}">${evenly(0, 1, 26).map(f => `<stop offset="${f.toFixed(3)}" stop-color="#fff" stop-opacity="${(f === 1 ? 0 : white(f * REACH)).toFixed(3)}"/>`).join('')}</radialGradient>`;
      g += `<g role="button" tabindex="0" aria-pressed="${on}" aria-label="${t.name}, inelastic ${barns(s.inelastic)}" data-sym="${t.sym}"><rect class="pane" x="${x - wide + 1}" y="${top + 1}" width="${2 * wide - 2}" height="${tall - 2}" fill="${on ? 'var(--deep)' : 'transparent'}"/><circle cx="${x}" cy="${y}" r="${REACH * k}" fill="url(#v-${t.sym})" pointer-events="none"/>
        <circle cx="${x}" cy="${y}" r="${Math.sqrt(s.inelastic / 10 / Math.PI) * k}" fill="none" stroke="#ffd27a" stroke-width="1.6" stroke-dasharray="4 4" pointer-events="none"/><text class="name" x="${x}" y="${top + tall - 27}" text-anchor="middle">${t.sym}</text><text x="${x}" y="${top + tall - 10}" text-anchor="middle">${barns(s.inelastic)}</text></g>`;
    });
    const bar = 5 * k;
    svg.innerHTML = `<defs>${defs}</defs>${g}<path d="M14 14h${bar}M14 10v8M${14 + bar} 10v8" stroke="#fff" stroke-width="1.6"/><text x="${20 + bar}" y="19">5 fm</text>`;
  }

  function writeFacts() {
    const t = X.target(state.nucleus), s = worked(t.sym), length = t.weight / (6.02214076e23 * s.inelastic * 1e-27), through = X.veil(t.sym, s.nucleon)[0][1];
    $('#beam-on').textContent = `${label(state.beam)} on`;
    const rows = [['Inelastic', barns(s.inelastic)], ['Total', barns(s.total)], ['Total on one nucleon', barns(s.nucleon)], ['Chance through the centre', through > 0.9995 ? 'over 99.9%' : `${(100 * through).toFixed(through > 0.99 ? 1 : 0)}%`], ['Interaction length', `${length.toFixed(1)} g/cm²`]];
    if (t.density) rows.push([`At ${t.density} g/cm³`, `${(length / t.density).toPrecision(3)} cm`]);
    $('#facts').innerHTML = `<tbody>${rows.map(([a, b]) => `<tr><th scope="row">${a}</th><td>${b}</td></tr>`).join('')}</tbody>`;
    say(`${label(state.beam)} on ${t.name} at ${energy(state.p)}/c. Inelastic ${barns(s.inelastic)}`);
  }

  const dot = (x, y, p, up, dn) => `<path d="M${x.toFixed(1)} ${up.toFixed(1)}V${dn.toFixed(1)}" stroke="${INK}"/><circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="3.6" fill="${{ total: '#a9cfdc', inelastic: '#fff', part: '#d9d3de' }[p.kind]}" stroke="${INK}" stroke-width="1.4"/>`;
  const plain = v => v < 1000 ? String(+v.toPrecision(3)) : `${v / 1000} b`;

  // inelastic cross section of all nuclei at the momentum chosen, with what was measured near it
  function drawMass() {
    const svg = $('#mass'), W = svg.clientWidth, H = svg.clientHeight, L = 46, B = 24, R = 12;
    if (!W) return;
    const all = NUCLEI.map(t => [t, worked(t.sym).inelastic]), lo = all[0][1] * 0.7, hi = all.at(-1)[1] * 1.35, spots = [];
    const x = A => L + (W - L - R) * Math.log(A / 3.5) / Math.log(260 / 3.5), y = v => H - B - (H - B - 8) * Math.log(v / lo) / Math.log(hi / lo);
    let g = '';
    for (const v of [50, 100, 200, 500, 1000, 2000]) if (v > lo && v < hi) g += `<path d="M${L} ${y(v)}H${W}" stroke="var(--grid)"/><text x="${L - 6}" y="${y(v) + 4}" text-anchor="end">${plain(v)}</text>`;
    for (const A of [4, 10, 20, 50, 100, 200]) g += `<text x="${x(A)}" y="${H - 6}" text-anchor="middle">${A}</text>`;
    g += `<path d="${line(all.map(([t, v]) => [x(t.weight), y(v)]))}" fill="none" stroke="var(--plate)" stroke-width="2.4"/>`;
    for (const [t] of all) for (const p of pointsOf(t.sym)) if (p.kind === 'inelastic' && p.p > state.p / 1.35 && p.p < state.p * 1.35) {
      spots.push({ x: x(t.weight), y: y(p.s), p });
      g += dot(x(t.weight), y(p.s), p, y(p.s + p.up), y(Math.max(lo, p.s - p.dn)));
    }
    const t = X.target(state.nucleus), v = worked(t.sym).inelastic, right = x(t.weight) > W - 90;
    g += `<circle cx="${x(t.weight)}" cy="${y(v)}" r="5.5" fill="var(--mark)" stroke="#fff" stroke-width="1.5"/><text class="strong halo" x="${x(t.weight) + (right ? -10 : 9)}" y="${y(v) + (right ? 24 : 20)}" text-anchor="${right ? 'end' : 'start'}">${t.name}</text>`;
    svg.innerHTML = `${g}<g class="hot"></g>`;
    drawn.mass = { W, H, spots };
    $('#mass-cap').innerHTML = `Inelastic against mass number<small>${spots.length ? 'Points within 35% in momentum' : 'Nothing measured within 35% in momentum'}</small>`;
  }

  // the cross sections of the nucleus chosen against momentum: calculated above 5 GeV/c, measured wherever it was
  function drawMomentum() {
    const svg = $('#mom'), W = svg.clientWidth, H = svg.clientHeight, L = 46, B = 24, R = 12;
    if (!W) return;
    const t = X.target(state.nucleus), points = pointsOf(t.sym), lo = 0.9 * Math.min(LO, ...points.map(p => p.p)), ps = steps(LO, HI, 60), curve = ps.map(p => worked(t.sym, p)), spots = [];
    const hi = 1.08 * Math.max(...curve.map(c => c.total), ...points.map(p => p.s + p.up)), step = round(hi, 4), x = p => L + (W - L - R) * Math.log(p / lo) / Math.log(HI / lo), y = v => H - B - (H - B - 8) * v / hi;
    let g = '';
    for (let v = 0; v <= hi; v += step) g += `<path d="M${L} ${y(v)}H${W}" stroke="var(--grid)"/><text x="${L - 6}" y="${y(v) + 4}" text-anchor="end">${plain(v)}</text>`;
    for (const p of [0.3, 1, 3, 10, 30, 100, 1000]) if (p > lo * 1.1 && ((lo > 1 && W > 300) || Number.isInteger(Math.log10(p)))) g += `<text x="${p === HI ? W : x(p)}" y="${H - 6}" text-anchor="${p === HI ? 'end' : 'middle'}">${energy(p)}</text>`;
    for (const [kind, name] of [['total', 'Total'], ['inelastic', 'Inelastic']]) g += `<path d="${line(ps.map((p, i) => [x(p), y(curve[i][kind])]))}" fill="none" stroke="var(--plate)" stroke-width="2.4"${kind === 'total' ? ' stroke-dasharray="7 4"' : ''}/><text class="strong halo" x="${W - R}" y="${y(worked(t.sym, 200)[kind]) - 9}" text-anchor="end">${name}</text>`;
    for (const p of points) { spots.push({ x: x(p.p), y: y(p.s), p }); g += dot(x(p.p), y(p.s), p, y(p.s + p.up), y(p.s - p.dn)); }
    g += `<path d="M${x(state.p)} 6V${H - B}" stroke="var(--mark)" stroke-width="1.6"/>`;
    svg.innerHTML = `${g}<g class="hot"></g>`;
    drawn.mom = { W, H, spots };
    $('#mom-cap').innerHTML = `Against momentum<small>${points.length ? `Calculated above 5 GeV/c, ${points.length} point${points.length > 1 ? 's' : ''} measured` : 'Calculated, with nothing measured here to test it'}</small>`;
  }
  function pointAt(which) {
    const svg = $(`#${which}`);
    svg.addEventListener('pointermove', e => {
      const r = svg.getBoundingClientRect(), d = drawn[which], s = nearest(d.spots, e.clientX - r.left, e.clientY - r.top);
      svg.lastElementChild.innerHTML = s ? card(s, d.W, d.H, [paper(s.p).split(' (')[0], `${X.target(s.p.sym).name}, ${s.p.word}`, `${+s.p.s.toPrecision(4)} ${errors(s.p)} mb at ${energy(s.p.p)}/c`]) : '';
    });
    svg.addEventListener('pointerleave', () => { svg.lastElementChild.innerHTML = ''; });
  }

  // a slow pion in argon: the energy loss is Stopping Power's, asked for the first time argon is shown
  let slow = null;
  async function slowPion() {
    if (slow) return slow;
    const root = new URL('../', location.href), answer = await fetch(new URL('api/stopping-power/materials', root));
    if (!answer.ok) throw new Error(`${answer.status} from ${answer.url}`);
    window.STOP_DATA = await answer.json();
    await new Promise((ok, fail) => { const s = document.createElement('script'); s.src = new URL('stopping-power/core.js', root); s.onload = ok; s.onerror = fail; document.body.append(s); });
    const S = window.STOP, loss = S.losses(S.particle('pi'), S.find('argon_liquid'));
    slow = X.slowing(T => loss(T).total);
    return slow;
  }
  function drawPion() {
    const svg = $('#pion'), W = svg.clientWidth, H = svg.clientHeight, L = 44, B = 24, R = 18;
    if (!W || !slow) return;
    const from = slow[0].T, to = slow.at(-1).T, x = T => L + (W - L - R) * (T - from) / (to - from), y = f => H - B - (H - B - 14) * f;
    let g = '';
    for (const f of [0, 0.25, 0.5, 0.75, 1]) g += `<path d="M${L} ${y(f)}H${W - R}" stroke="var(--grid)"/><text x="${L - 6}" y="${y(f) + 4}" text-anchor="end">${f * 100}%</text>`;
    for (const T of [100, 300, 500, 700]) g += `<text x="${x(T) + (T === to ? R : 0)}" y="${H - 6}" text-anchor="${T === to ? 'end' : 'middle'}">${T}${T === to ? ' MeV' : ''}</text>`;
    g += `<path d="${line(slow.map(d => [x(d.T), y(Math.min(1, d.chance + d.error))]))}${line(slow.map(d => [x(d.T), y(d.chance - d.error)]).reverse()).replace('M', 'L')}Z" fill="var(--sky)"/><path d="${line(slow.map(d => [x(d.T), y(d.chance)]))}" fill="none" stroke="var(--far)" stroke-width="3"/>`;
    const i = Math.max(1, slow.findIndex(d => d.T >= state.T)), a = slow[i - 1], b = slow[i], f = (state.T - a.T) / (b.T - a.T), mid = key => a[key] + f * (b[key] - a[key]), chance = mid('chance'), X0 = x(state.T), left = X0 > W * 0.6, text = `x="${X0 + (left ? -11 : 11)}" text-anchor="${left ? 'end' : 'start'}"`;
    const words = [`${(100 * chance).toFixed(0)} ± ${Math.max(1, Math.round(100 * mid('error')))}%`, `from ${Math.round(state.T)} MeV`, `over ${Math.round(mid('cm'))} cm`], low = Math.min(H - B - 46, y(chance) + 28);
    g += `<path d="M${X0} 8V${H - B}" stroke="${INK}" stroke-width="1.4"/><circle cx="${X0}" cy="${y(chance)}" r="5.5" fill="var(--far)" stroke="#fff" stroke-width="2"/>${words.map((t, n) => `<text class="halo${n ? '' : ' strong'}" ${text} y="${low + 17 * n}">${t}</text>`).join('')}`;
    svg.innerHTML = g;
  }
  function drawNuclei() {
    const argon = state.nucleus === 'Ar';
    $('#p-out').textContent = `${energy(state.p)}/c`;
    $('#slow').hidden = !(argon && slow);
    $('#under').classList.toggle('slow', argon && Boolean(slow));
    drawPlate(); writeFacts(); drawMass(); drawMomentum();
    if (argon && slow) drawPion();
    else if (argon && !slowPion.asked) { slowPion.asked = true; slowPion().then(draw, () => { slowPion.asked = false; }); }          // without it the rest stands
  }

  // ---- the measured points as a table, for what is shown ----

  function writePoints() {
    if (!$('#points').open) return;
    const here = state.view === 'nucleons', sym = here ? state.on : state.nucleus, beams = here ? PAIRS[state.pair] : [state.beam], list = X.series(sym).filter(s => beams.includes(s.beam));
    $('#numbers').innerHTML = `<caption>${beams.map(label).join(' and ')} on ${X.target(sym).name}</caption><thead><tr>${['Beam', 'Counted', 'Momentum', 'Cross section, mb', 'Paper'].map(t => `<th scope="col">${t}</th>`).join('')}</tr></thead><tbody>${list.flatMap(s => s.points.map(p =>
      `<tr><td>${label(s.beam)}</td><td>${escape(s.word)}</td><td>${energy(p.p, 4)}/c</td><td>${+p.s.toPrecision(5)} ${errors(p)}</td><td>${escape(p.ref)}</td></tr>`)).join('') || '<tr><td colspan="5">None</td></tr>'}</tbody>`;
  }

  // ---- choosing ----

  const nucleons = () => state.view === 'nucleons', draw = () => nucleons() ? drawLand() : drawNuclei();
  const START = { pi: 1.51, K: 1.9, p: 2.2, N: 2.2, Y: 2.3 };
  function show() {
    hot = null;
    $('#v-nucleons').hidden = !nucleons();
    $('#v-nuclei').hidden = nucleons();
    if (nucleons()) {
      if (!available(state.pair)) { state.on = 'p'; $('#on-p').checked = true; }
      const kept = state.on;
      for (const sym of Object.keys(ON)) { state.on = sym; $(`#on-${sym}`).disabled = !available(state.pair); }
      state.on = kept;
    }
    draw();
    writePoints();
  }
  choice('#views', 'view', [['nucleons', 'Nucleons'], ['nuclei', 'Nuclei']], state.view);
  choice('#pairs', 'pair', Object.entries(PAIRS).map(([k, [a, b]]) => [k, `${label(a)} and ${label(b)}`]), state.pair);
  choice('#targets', 'on', Object.entries(ON), state.on);
  choice('#ranges', 'range', RANGES, state.range);
  choice('#beams', 'beam', BEAMS.map(b => [b, label(b)]), state.beam);
  $('#nucleus').innerHTML = NUCLEI.map(t => `<option value="${t.sym}">${t.name}</option>`).join('');
  $('#nucleus').value = state.nucleus;
  $('#p').value = 100 * Math.log(state.p / LO) / Math.log(HI / LO);

  document.addEventListener('change', e => {
    const { name, id, value } = e.target;
    if (id === 'nucleus') state.nucleus = value;
    else if (name && name in state) state[name] = value;
    else return;
    if (['pair', 'on', 'range'].includes(name)) {
      if (!available(state.pair)) state.on = 'p';
      const r = span();
      state.w = r.even ? state.on === 'd' ? (r.x[0] + r.x[1]) / 2 : START[state.pair] : Math.sqrt(r.x[0] * r.x[1]);
    }
    show();
  });
  $('#p').addEventListener('input', e => { state.p = LO * (HI / LO) ** (e.target.value / 100); drawNuclei(); });
  const pick = e => {
    const g = e.target.closest('[data-sym]');
    if (!g) return;
    state.nucleus = g.dataset.sym;
    $('#nucleus').value = state.nucleus;
    show();
    $(`#plate [data-sym="${state.nucleus}"]`).focus({ preventScroll: true });
  };
  $('#plate').addEventListener('click', pick);
  $('#plate').addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(e); } });
  drive($('#land'), (px, py) => {
    const { L, W, r, spots } = land, f = (px - L) / (W - L);
    hot = nearest(spots, px, py);
    state.w = hot ? hot.p.w : r.even ? r.x[0] + f * (r.x[1] - r.x[0]) : r.x[0] * (r.x[1] / r.x[0]) ** f;
    readLand();
  }, k => { hot = null; state.w = land.r.even ? state.w + 0.01 * k : state.w * 1.03 ** k; readLand(); });
  pointAt('mass');
  pointAt('mom');
  const start = T => { state.T = Math.min(slow.at(-1).T, Math.max(slow[0].T, T)); drawPion(); };
  drive($('#pion'), px => start(slow[0].T + (slow.at(-1).T - slow[0].T) * (px - 44) / ($('#pion').clientWidth - 62)), k => start(state.T + 10 * k));
  $('#points').addEventListener('toggle', writePoints);

  const F = X.data.fit;
  $('#fit-numbers').textContent = `M = ${F.M} GeV, H = ${F.H.toFixed(4)} mb (${F.lambda} times that on a deuteron), η₁ = ${F.eta1} and η₂ = ${F.eta2}. For a pion on a proton P = ${F.rows['pi/p'][0]}, R₁ = ${F.rows['pi/p'][1]} and R₂ = ${F.rows['pi/p'][2]} mb.`;

  // ---- drawn to the width there is, and again when the type has come ----
  $('#page').hidden = false;
  show();
  const sizes = new ResizeObserver(() => draw());
  for (const id of ['#land', '#plate', '#mass']) sizes.observe($(id));
  document.fonts.ready.then(draw);
})();
