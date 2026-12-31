/* Shielding: the page. core.js has the physics (window.SHIELD), with A Neutron in Matter's engine in it (S.NIM). */
(function () {
  'use strict';
  const S = window.SHIELD, NIM = S.NIM, $ = s => document.querySelector(s);
  const NS = 'http://www.w3.org/2000/svg';
  function make(node, attrs, kids) {
    for (const [k, v] of Object.entries(attrs || {})) if (v !== null && v !== undefined && v !== false) node.setAttribute(k, v === true ? '' : v);
    node.append(...kids.filter(k => k !== null && k !== undefined));
    return node;
  }
  const el = (tag, attrs, ...kids) => make(document.createElement(tag), attrs, kids);
  const svg = (tag, attrs, ...kids) => make(document.createElementNS(NS, tag), attrs, kids);

  const UNIT = { mm: 0.1, cm: 1, m: 100 };
  const EUNIT = { gamma: [['keV', 1e3], ['MeV', 1e6]], neutron: [['meV', 1e-3], ['eV', 1], ['keV', 1e3], ['MeV', 1e6]] };
  const FIRST = { gamma: 20000, neutron: 2000 }, MOST = { gamma: 2e7, neutron: 2e6 }, DRAWN = { gamma: 140, neutron: 70 };
  const WORD = { gamma: 'photons', neutron: 'neutrons' };
  const SEED = 20261224, MAX_LAYERS = 6;
  const GROUPS = [[1e5, 'over 100 keV'], [0.5, '0.5 eV to 100 keV'], [0, 'under 0.5 eV']];
  const SIGN = '#f4c20d', INK = '#15120a', MAGENTA = '#a3107a';

  const state = {
    kind: 'gamma', source: { gamma: 'co60', neutron: 'fission' }, energy: { gamma: '', neutron: '' }, eunit: { gamma: 'keV', neutron: 'MeV' }, nuclide: '',
    layers: [{ preset: 'lead', f: '', rho: '', thick: '5', unit: 'cm' }], view: 'half', cross: null, vary: null,
  };
  let run = null, serial = 0;

  /* ---------- writing numbers ---------- */
  const SUP = { '-': '⁻', 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹' };
  const sup = n => String(n).replace(/[-\d]/g, c => SUP[c]);
  function num(v, n) {
    if (!isFinite(v)) return '–';
    if (v === 0) return '0';
    const a = Math.abs(v);
    if (a >= 1e-3 && a < 1e6) return NIM.sig(v, n);
    const [m, e] = v.toExponential(n - 1).split('e');
    return `${+m}×10${sup(+e)}`;
  }
  // a share found by counting, with its standard error; nothing counted: what it is under (95%)
  function counted(v, err, sent) {
    if (v === 0) return `under ${num(3 / sent, 2)}`;
    if (!(err > 0)) return num(v, 4);
    const digits = Math.min(5, Math.max(1, Math.floor(Math.log10(v)) - Math.floor(Math.log10(err)) + 2));
    return `${num(v, digits)} ± ${num(err, 2)}`;
  }
  const many = n => Math.round(n).toLocaleString('en-US');
  const thick = cm => NIM.fmtLen(cm, 4);
  const nameOf = L => L.preset === 'own' ? L.name || `${L.f.trim()}, ${L.rho} g/cm³` : S.PRESETS.find(p => p.id === L.preset).name;
  const low = (L, name) => L.preset === 'own' ? name : name[0].toLowerCase() + name.slice(1);      // inside a sentence

  const plain = name => name.replace(/ \(.*\)$/, '');                       // concrete (NIST Portland) is concrete in a heading

  /* ---------- the source ---------- */
  const decays = new Map();
  async function decay(name) {
    if (!decays.has(name)) {
      const answer = await fetch('../api/endf/decay/' + encodeURIComponent(name), { signal: AbortSignal.timeout(30000) }).catch(() => null);
      if (!answer) throw new Error('The lines of this source could not be loaded. Choose it again to retry.');
      if (answer.status === 404) throw new Error(`No nuclide called “${name}”. Write it like Eu-152, or Tc-99m for an isomer.`);
      if (!answer.ok) throw new Error('The lines of this source could not be loaded. Choose it again to retry.');
      decays.set(name, await answer.json());
    }
    return decays.get(name);
  }
  // what is asked for: { kind, label, lines: [[eV, per decay, type]] } or { kind, label, e } or { kind, label, spectrum }
  async function source() {
    const kind = state.kind, id = state.source[kind];
    if (id === 'energy') {
      const text = state.energy[kind].trim().replace(',', '.'), f = EUNIT[kind].find(u => u[0] === state.eunit[kind])[1], e = +text * f;
      const lo = kind === 'gamma' ? S.EMIN : NIM.EMIN, hi = kind === 'gamma' ? S.EMAX : NIM.EMAX;
      if (!text || !isFinite(e) || !(e >= lo && e <= hi)) throw new Error(`Give an energy from ${NIM.fmtE(lo)} to ${NIM.fmtE(hi)}.`);
      return kind === 'gamma' ? { kind, label: `γ rays of ${NIM.fmtE(e, 5)}`, lines: [[e, 1, 'γ']], bare: true } : { kind, label: `neutrons of ${NIM.fmtE(e, 5)}`, e };
    }
    if (kind === 'neutron') {
      const n = S.NEUTRONS.find(q => q.id === id);
      return n.spectrum ? { kind, label: 'fission neutrons of ²³⁵U', spectrum: n.spectrum } : { kind, label: `neutrons, ${n.name}`, e: n.e };
    }
    let ask, isomer = 0, label, note = '';
    if (id === 'nuclide') {
      const m = /^\s*([A-Za-z]{1,2}-?\d{1,3}|\d{1,3}-?[A-Za-z]{1,2})(m[12]?)?\s*$/.exec(state.nuclide);
      if (!m) throw new Error('Write a nuclide like Eu-152, or Tc-99m for an isomer.');
      ask = m[1]; isomer = m[2] ? (m[2] === 'm2' ? 2 : 1) : 0; label = state.nuclide.trim();
    } else { const g = S.GAMMAS.find(q => q.id === id); ask = g.ask; isomer = g.isomer || 0; label = g.name; note = g.note || ''; }
    const files = await decay(ask), file = files.find(f => f.state === ['ground state', 'first isomer', 'second isomer'][isomer]);
    const lines = file ? S.linesOf(file) : [];
    if (!lines.length) throw new Error(`No γ or X-ray line of ${NIM.fmtE(S.LINE_EMIN)} or more, above 0.1 per 100 decays, for ${label}.`);
    return { kind, label: `${label} γ rays`, lines, note };
  }

  /* ---------- the wall ---------- */
  function definitions() {
    const said = [];
    const defs = state.layers.map((L, i) => {
      const d = +String(L.thick).trim().replace(',', '.') * UNIT[L.unit];
      if (!String(L.thick).trim() || !(d >= 1e-4 && d <= 1000)) said[i] = 'Give a thickness from 1 µm to 10 m.';
      if (L.preset !== 'own') return { def: S.PRESETS.find(p => p.id === L.preset), d };
      const rho = +String(L.rho).trim().replace(',', '.');
      if (!L.f.trim()) said[i] = 'Write a formula like Bi4Ge3O12, or parts by mass like Fe 70 + Cr 19 + Ni 11.';
      else if (!(rho > 0)) said[i] = 'Give a density in g/cm³.';
      return { def: { name: nameOf(L), f: L.f.trim(), rho, T: 293.6 }, d };
    });
    return { defs, said };
  }

  /* ---------- a run ---------- */
  async function start() {
    const me = ++serial;
    run = null;
    for (const id of ['#source-said', '#wall-said']) { $(id).hidden = true; $(id).textContent = ''; }
    for (const i of ['#energy', '#nuclide']) $(i).removeAttribute('aria-invalid');
    $('#count').textContent = 'Loading cross sections…'; $('#progress').removeAttribute('value'); $('#more').disabled = true;
    let src, mats;
    const { defs, said } = definitions();
    document.querySelectorAll('#layers li').forEach((li, i) => {
      const p = li.querySelector('.said'); p.textContent = said[i] || ''; p.hidden = !said[i];
      li.querySelectorAll('input').forEach(inp => inp.toggleAttribute('aria-invalid', false));
      if (said[i]) (li.querySelector(/thickness/.test(said[i]) ? '.thick' : /density/.test(said[i]) ? '.density' : '.formula')).setAttribute('aria-invalid', 'true');
    });
    try { src = await source(); }
    catch (e) {
      if (me !== serial) return;
      $('#source-said').textContent = e.message; $('#source-said').hidden = false;
      const box = state.source[state.kind] === 'energy' ? $('#energy') : state.source[state.kind] === 'nuclide' ? $('#nuclide') : null;
      if (box) box.setAttribute('aria-invalid', 'true');
      return idle('Choose a source to start.');
    }
    if (said.some(Boolean)) return idle('Complete the wall to start.');
    try { mats = await Promise.all(defs.map(d => S.compile(d.def))); await S.ready(); if (src.kind === 'neutron') await Promise.all(mats.map(S.needFast)); }
    catch (e) {
      if (me !== serial) return;
      $('#wall-said').textContent = e.message; $('#wall-said').hidden = false;
      return idle('Complete the wall to start.');
    }
    if (me !== serial) return;
    const wall = S.wallOf(defs.map((d, i) => ({ mat: mats[i], d: d.d, name: nameOf(state.layers[i]), low: low(state.layers[i], nameOf(state.layers[i])), own: state.layers[i].preset === 'own' })));
    const kinds = [];                             // the different materials, in the order of the wall
    wall.layers.forEach(L => { const key = `${L.mat.def.f}|${L.mat.rho}|${L.mat.def.hb || ''}`; let k = kinds.findIndex(q => q.key === key); if (k < 0) k = kinds.push({ key, mat: L.mat, name: L.name, low: L.low }) - 1; L.kind = k; });
    const r = run = { me, src, wall, kinds, kind: src.kind, R: NIM.mulberry(SEED), target: FIRST[src.kind], sent: 0, shown: 0, kept: [], groups: [0, 0, 0], through: 0 };
    r.grams = wall.layers.reduce((s, L) => s + L.mat.rho * L.d, 0);
    if (r.kind === 'gamma') {
      r.T = S.GammaTally(wall, src.lines); r.narrow = S.narrow(wall, src.lines);
      let c = 0; r.cum = src.lines.map(l => (c += l[1])); r.sum = c;
    } else { r.T = NIM.Tally(); r.G = S.NeutronGammaTally(wall); r.narrow = S.narrowNeutron(wall, src); }
    $('#source-note').textContent = src.note || '';
    $('#page').hidden = false;
    const vary = $('#vary');                      // the layer whose thickness the last view changes
    if (state.vary === null || state.vary >= wall.layers.length) state.vary = wall.layers.length - 1;
    vary.replaceChildren(...wall.layers.map((L, i) => el('option', { value: i, selected: i === state.vary }, `${i + 1}, ${plain(L.low)}`)));
    lines(r); chart(); pump();
  }
  function idle(text) {
    $('#count').textContent = text; $('#progress').value = 0;
    $('#tiles').replaceChildren(); $('#fates tbody').replaceChildren(); $('#lines tbody').replaceChildren();
    $('#read-note').textContent = $('#fate-note').textContent = $('#lines-note').textContent = '';
    $('#plot').replaceChildren(); $('#legend').replaceChildren(); geometry = null;
    $('#dial-read').textContent = ''; $('#castle-cap').textContent = text; picture(null); dial(null);
  }
  function one(r) {
    const keep = r.sent < DRAWN[r.kind];
    if (r.kind === 'gamma') {
      let E0 = r.src.lines[0][0];
      if (r.cum.length > 1) { const u = r.R() * r.sum; E0 = r.src.lines[r.cum.findIndex(c => u < c)][0]; }
      r.T.add(E0, r.R, keep);
    } else {
      const tracks = NIM.life(r.wall, r.src.spectrum ? S.fission(r.R) : r.src.e, r.R, keep);
      r.T.add(tracks); r.G.add(tracks, r.R, keep);
      for (const tr of tracks) if (tr.fate.kind === 'through') { r.through++; r.groups[GROUPS.findIndex(g => tr.Eend >= g[0])]++; }
      if (keep) r.kept.push(tracks);
    }
    r.sent++;
  }
  function pump() {
    const r = run;
    if (!r || r.me !== serial) return;
    const t0 = performance.now(), batch = r.kind === 'gamma' ? 40 : 2;
    while (r.sent < r.target && performance.now() - t0 < 28) for (let i = 0; i < batch && r.sent < r.target; i++) one(r);
    const done = r.sent >= r.target;
    if (done || performance.now() - r.shown > 300) { r.shown = performance.now(); show(r, done); }
    if (!done) setTimeout(pump, 0); else deepen();
  }

  /* ---------- what a run says ---------- */
  function result(r) {
    if (r.kind === 'gamma') { const k = r.T.kerma(); return { share: k.share, error: k.error, narrow: r.narrow.kerma }; }
    return { share: r.through / r.sent, error: Math.sqrt(r.through) / r.sent, narrow: r.narrow };
  }
  function show(r, done) {
    const word = WORD[r.kind], res = result(r);
    $('#progress').value = r.sent / r.target;
    $('#count').textContent = `${many(r.sent)} of ${many(r.target)} ${word} sent${done ? '.' : '…'}`;
    $('#more').disabled = !done || r.target >= MOST[r.kind];
    const tile = (cls, big, name, small) => el('div', { class: 'tile ' + cls }, el('span', {}, name), el('b', {}, big), small ? el('small', {}, small) : null);
    const factor = res.share > 0 && res.narrow > 0 ? num(res.share / res.narrow, 3) : '–';
    const wallText = `${thick(r.wall.d)} · ${num(r.grams, 4)} g/cm²`;
    if (r.kind === 'gamma') {
      $('#tiles').replaceChildren(
        tile('main', counted(res.share, res.error, r.sent), 'Air kerma behind the wall', 'relative to no wall, with scattering'),
        tile('', num(res.narrow, 4), 'A narrow beam', `exact, by air kerma${r.src.lines.length > 1 ? `, ${num(r.narrow.number, 4)} by number` : ''}`),
        tile('', factor, 'Scatter factor', 'reading divided by narrow beam'));
      $('#read-note').textContent = res.share === 0 ? `None of the ${many(r.sent)} photons came through. The share is below ${num(3 / r.sent, 2)} at 95% confidence.` : '';
      $('#dial-read').textContent = `${counted(res.share, res.error, r.sent)} of the kerma with no wall`;
    } else {
      const G = r.G, k = G.kerma();
      $('#tiles').replaceChildren(
        tile('main', counted(res.share, res.error, r.sent), 'Neutrons through the wall', 'per neutron sent, with scattering'),
        tile('main', G.through ? counted(k.value, k.error, r.sent) : G.born ? `under ${num(3 / r.sent, 2)} photons` : 'none made', 'Photon kerma behind the wall',
          G.through ? `pGy per neutron/cm². ${num(G.through / r.sent, 3)} photons a neutron, mean ${NIM.fmtE(G.throughE / G.through, 3)}`
            : G.born ? `per neutron sent. None of the ${many(G.born)} photons came through` : 'no reactions with γ rays'),
        tile('', num(res.narrow, 4), 'A narrow beam', r.src.spectrum ? 'exact, averaged over the spectrum' : 'exact'),
        tile('', factor, 'Scatter factor', 'neutrons through divided by narrow beam'));
      $('#read-note').textContent = (r.through ? '' : `None of the ${many(r.sent)} neutrons came through. The share is below ${num(3 / r.sent, 2)} at 95% confidence. `);
      $('#dial-read').textContent = `${counted(res.share, res.error, r.sent)} neutrons through per neutron sent`;
      res.photons = G.through / r.sent;
    }
    fates(r); picture(r); dial(res);
    if (done && state.view === 'depth') chart();
    const drawn = Math.min(r.sent, DRAWN[r.kind]);
    $('#castle-cap').textContent = `${r.src.label}${r.kind === 'gamma' && !r.src.bare ? ` (${r.src.lines.length === 1 ? NIM.fmtE(r.src.lines[0][0], 4) : r.src.lines.length + ' lines, ' + NIM.fmtE(r.src.lines[0][0], 4) + ' to ' + NIM.fmtE(r.src.lines[r.src.lines.length - 1][0], 4)})` : ''} on ${r.wall.layers.length < 3 ? r.wall.layers.map(L => `${thick(L.d)} of ${L.low}`).join(', then ') : r.wall.layers.length + ' layers'}. ${wallText}. The first ${drawn} ${word} are drawn${r.kind === 'gamma' ? '' : ' in black, the γ rays they make in magenta'}.`;
  }

  function fates(r) {
    const head = $('#fates thead'), body = $('#fates tbody'), T = r.T, n = r.sent;
    const row = (cls, name, ...cells) => el('tr', { class: cls }, el('th', { scope: 'row' }, name), ...cells.map((c, i) => el('td', { class: i && r.kind === 'neutron' ? 'words' : null }, c)));
    const part = (c, of) => c === null ? '–' : c === 0 ? '0' : counted(c / of, Math.sqrt(c * Math.max(0, 1 - c / of)) / of, of);
    if (r.kind === 'gamma') {
      head.replaceChildren(el('tr', {}, el('th', { scope: 'col' }, ''), el('th', { scope: 'col' }, 'Of photons'), el('th', { scope: 'col' }, 'Of energy')));
      const e = v => num(v / T.sentE, 4), left = T.gave.reduce((s, v) => s + v, 0);
      body.replaceChildren(
        row('', 'Through the wall', part(T.through, n), e(T.throughE)),
        row('', '… untouched', part(T.clean, n), e(T.cleanE)),
        row('', 'Back out of the front', part(T.back, n), e(T.backE)),
        row('', 'Ended in the wall', part(T.ended, n), e(left)),
        ...r.wall.layers.map((L, i) => row('', `… energy left in layer ${i + 1}, ${L.low}`, '–', e(T.gave[i]))));
      $('#fate-note').textContent = '';
    } else {
      head.replaceChildren(el('tr', {}, el('th', { scope: 'col' }, ''), el('th', { scope: 'col' }, 'Per neutron sent'), el('th', { scope: 'col', class: 'words' }, 'Mostly')));
      const list = T.list(), count = kind => list.filter(f => f.kind === kind).reduce((s, f) => s + f.count, 0);
      const pois = c => c === 0 ? '0' : counted(c / n, Math.sqrt(c) / n, n);
      const what = f => `${f.iso.name} ${f.rx === 1 ? 'capture' : f.rx === 3 ? 'fission' : f.iso.xl || 'absorption'}`;
      const rows = [
        row('', 'Through the wall', pois(count('through')), ''),
        row('', '… untouched', pois(T.clean), ''),
        ...GROUPS.map((g, i) => row('', `… ${g[1]}`, pois(r.groups[i]), '')),
        row('', 'Back out of the front', pois(count('back')), ''),
        row('', 'Ended in the wall', pois(count('end')), ''),
        ...r.wall.layers.map((L, i) => {
          const here = list.filter(f => f.kind === 'end' && f.layer === i), c = here.reduce((s, f) => s + f.count, 0);
          return row('', `… in layer ${i + 1}, ${L.low}`, pois(c), here.slice(0, 2).map(f => `${what(f)} ${NIM.fmtPct(f.count / c)}`).join(', '));
        }),
      ];
      const G = r.G, mostly = map => G.most(map, 2).map(([name, share]) => `${name} ${NIM.fmtPct(share)}`).join(', ');
      rows.push(row('sum', 'γ photons produced', pois(G.born), G.born ? `${mostly(G.from)} of their energy, ${NIM.fmtE(G.bornE / r.sent, 3)} per neutron sent` : ''),
        row('', '… by neutron capture', pois(G.born - G.fast), ''),
        row('', '… by inelastic and other collisions', pois(G.fast), G.through && G.fast ? `${NIM.fmtPct(G.kFast / G.k)} of the kerma behind the wall` : ''),
        row('', '… photons through the wall', pois(G.through), G.through ? `${mostly(G.reach)} of the kerma, ${NIM.fmtE(G.throughE / r.sent, 3)} per neutron sent` : ''),
        row('', '… photons back out of the front', pois(G.back), G.back ? `${NIM.fmtE(G.backE / r.sent, 3)} per neutron sent` : ''));
      if (G.silent) rows.push(row('', 'Captures without lines in CapGam', pois(G.silent), mostly(G.mute)));
      if (G.dumb) rows.push(row('', 'Inelastic collisions without γ data', pois(G.dumb), mostly(G.still)));
      if (T.extra) rows.push(row('', 'Extra neutrons from (n,2n) and similar', pois(T.extra), ''));
      if (count('cap')) rows.push(row('', `Stopped after ${many(NIM.CAP)} collisions`, pois(count('cap')), ''));
      body.replaceChildren(...rows);
      $('#fate-note').textContent = 'A count and not a dose.';
    }
  }

  function lines(r) {
    const head = $('#lines thead'), body = $('#lines tbody');
    const cols = r.kinds.map(k => el('th', { scope: 'col' }, `Half-value in ${plain(k.low)}`));
    const half = (mat, E) => thick(Math.LN2 / (r.kind === 'gamma' ? S.mu(mat, E).total : NIM.macro(mat, E)));
    if (r.kind === 'gamma') {
      const per = !r.src.bare;
      $('#lines-h').textContent = r.src.lines.length > 1 ? `${r.src.lines.length} lines` : 'source';
      head.replaceChildren(el('tr', {}, el('th', { scope: 'col' }, 'Energy'), per ? el('th', { scope: 'col' }, 'Per 100 decays') : null, ...cols, el('th', { scope: 'col' }, 'Transmitted')));
      const rows = r.src.lines.map(([E, w, type], i) => el('tr', {}, el('th', { scope: 'row' }, `${NIM.fmtE(E, 6)}${type === 'γ' ? '' : ' ' + type}`), per ? el('td', {}, num(100 * w, 4)) : null,
        ...r.kinds.map(k => el('td', {}, half(k.mat, E))), el('td', {}, num(r.narrow.each[i].share, 4))));
      if (r.src.lines.length > 1) {
        const gap = () => r.kinds.map(() => el('td', {}, ''));
        rows.push(el('tr', { class: 'sum' }, el('th', { scope: 'row' }, 'All lines by number of photons'), el('td', {}, num(100 * r.sum, 4)), ...gap(), el('td', {}, num(r.narrow.number, 4))),
          el('tr', {}, el('th', { scope: 'row' }, 'All lines by air kerma'), el('td', {}, ''), ...gap(), el('td', {}, num(r.narrow.kerma, 4))));
      }
      body.replaceChildren(...rows);
      $('#lines-note').textContent = per ? `Lines below ${NIM.fmtE(S.LINE_EMIN)} or 0.1 per 100 decays are left out.` : '';
    } else {
      $('#lines-h').textContent = 'source';
      head.replaceChildren(el('tr', {}, el('th', { scope: 'col' }, 'Energy'), ...cols, el('th', { scope: 'col' }, 'Transmitted')));
      body.replaceChildren(el('tr', {}, el('th', { scope: 'row' }, r.src.spectrum ? 'The fission spectrum' : NIM.fmtE(r.src.e, 5)),
        ...r.kinds.map(k => el('td', {}, r.src.spectrum ? '–' : half(k.mat, r.src.e))), el('td', {}, num(r.narrow, 4))));
      $('#lines-note').textContent = 'Scattered neutrons are not counted here, so many more get through a real wall.';
    }
  }

  /* ---------- the placard: the wall to scale, and the first photons or neutrons ---------- */
  function picture(r) {
    const c = $('#castle'), w = c.clientWidth, h = c.clientHeight, dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (!w || !h) return;
    if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
    const g = c.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.fillStyle = SIGN; g.fillRect(0, 0, w, h);
    const left = Math.max(64, 0.17 * w), right = Math.max(30, 0.09 * w), yc = h / 2;
    // the trefoil
    const tx = left * 0.42, tr = Math.min(left * 0.3, h * 0.16);
    g.fillStyle = MAGENTA;
    g.beginPath(); g.arc(tx, yc, tr * 0.2, 0, 2 * Math.PI); g.fill();
    for (const a of [-150, -30, 90]) { g.beginPath(); g.arc(tx, yc, tr, (a - 30) * Math.PI / 180, (a + 30) * Math.PI / 180); g.arc(tx, yc, tr * 0.3, (a + 30) * Math.PI / 180, (a - 30) * Math.PI / 180, true); g.closePath(); g.fill(); }
    if (!r) return;
    const s = (w - left - right) / r.wall.d, X = x => left + x * s;
    // the layers: darker and closer hatched the denser
    r.wall.layers.forEach((L, i) => {
      const x0 = X(r.wall.edges[i]), x1 = X(r.wall.edges[i + 1]), rho = L.mat.rho, dense = Math.min(1, Math.log10(1 + rho) / Math.log10(20));
      g.fillStyle = `rgb(21 18 10 / ${0.05 + 0.3 * dense})`; g.fillRect(x0, 0, x1 - x0, h);
      g.save(); g.beginPath(); g.rect(x0, 0, x1 - x0, h); g.clip();
      g.strokeStyle = 'rgb(21 18 10 / 0.3)'; g.lineWidth = 1;
      const gap = 5 + 16 * (1 - dense), dir = L.kind % 2 ? -1 : 1;
      g.beginPath();
      for (let o = -h; o < (x1 - x0) + h; o += gap) { g.moveTo(x0 + o, dir > 0 ? h : 0); g.lineTo(x0 + o + h, dir > 0 ? 0 : h); }
      g.stroke(); g.restore();
    });
    // the tracks
    const paths = r.kind === 'gamma' ? r.T.kept.map(g => ({ n: [], g })) : r.kept.map((n, i) => ({ n, g: r.G.kept[i] || [] }));
    const far = Math.hypot(w, h), beam = g.createLinearGradient(tx + tr, 0, X(0), 0);
    beam.addColorStop(0, 'rgb(21 18 10 / 0)'); beam.addColorStop(1, 'rgb(21 18 10 / 0.35)');
    g.lineWidth = 1; g.lineJoin = 'round';
    paths.forEach((both, i) => {
      const y0 = ((i * 0.6180339887) % 1 - 0.5) * 0.7 * h;
      g.strokeStyle = beam;                                       // the beam is wide and parallel
      g.beginPath(); g.moveTo(tx, yc + y0); g.lineTo(X(0), yc + y0); g.stroke();
      for (const [tracks, ink] of [[both.n, 'rgb(21 18 10 / 0.55)'], [both.g, r.kind === 'gamma' ? 'rgb(140 8 104 / 0.6)' : 'rgb(163 16 122 / 0.85)']]) for (const t of tracks) {
        g.strokeStyle = ink;
        const m = t.x.length, px = k => X(t.x[k]), py = k => yc + y0 + t.y[k] * s, fate = t.fate.kind || t.fate;
        g.beginPath(); g.moveTo(px(0), py(0));
        for (let k = 1; k < m; k++) g.lineTo(px(k), py(k));
        if (fate === 'through' || fate === 'back') {                 // on, out of the picture
          const dx = m > 1 ? px(m - 1) - px(m - 2) : fate === 'through' ? 1 : -1, dy = m > 1 ? py(m - 1) - py(m - 2) : 0, q = Math.hypot(dx, dy) || 1;
          g.lineTo(px(m - 1) + far * dx / q, py(m - 1) + far * dy / q);
        }
        g.stroke();
        if (fate !== 'through' && fate !== 'back') { g.fillStyle = INK; g.beginPath(); g.arc(px(m - 1), py(m - 1), 2.2, 0, 2 * Math.PI); g.fill(); }
      }
    });
    // the faces of the layers over the tracks, their names, and a scale
    g.strokeStyle = INK; g.lineWidth = 2;
    for (const e of r.wall.edges) { g.beginPath(); g.moveTo(X(e), 0); g.lineTo(X(e), h); g.stroke(); }
    g.font = '700 12px "Barlow Condensed", "Barlow", sans-serif'; g.textBaseline = 'middle';
    r.wall.layers.forEach((L, i) => {
      const x0 = X(r.wall.edges[i]), x1 = X(r.wall.edges[i + 1]), long = `${L.own ? L.mat.def.f : L.name.toUpperCase()} ${thick(L.d)}`, short = String(i + 1);
      const text = g.measureText(long).width + 12 < x1 - x0 ? long : g.measureText(short).width + 10 < x1 - x0 ? short : '';
      if (!text) return;
      const tw = g.measureText(text).width;
      g.fillStyle = SIGN; g.fillRect((x0 + x1 - tw) / 2 - 5, 7, tw + 10, 18);
      g.strokeStyle = INK; g.lineWidth = 1; g.strokeRect((x0 + x1 - tw) / 2 - 5, 7, tw + 10, 18);
      g.fillStyle = INK; g.fillText(text, (x0 + x1 - tw) / 2, 16.5);
    });
    const nice = [1, 2, 5].flatMap(m => [-4, -3, -2, -1, 0, 1, 2, 3].map(p => m * 10 ** p)).sort((a, b) => a - b), bar = nice.filter(v => v * s <= 0.22 * w).pop() || nice[0];
    g.fillStyle = INK; g.fillRect(12, h - 16, bar * s, 4);
    g.font = '500 11px "JetBrains Mono", ui-monospace, monospace'; g.textBaseline = 'alphabetic';
    g.fillText(thick(bar), 12, h - 22);
  }

  function dial(res) {
    const d = $('#dial'), cx = 110, cy = 122, R = 92;
    const at = (v, rad) => { const t = Math.PI * Math.min(6, Math.max(0, -Math.log10(v))) / 6; return [cx + rad * Math.cos(t), cy - rad * Math.sin(t)]; };
    const kids = [svg('path', { class: 'face', d: `M${cx - R - 10} ${cy + 12} V${cy} A${R + 10} ${R + 10} 0 0 1 ${cx + R + 10} ${cy} V${cy + 12} Z` })];
    for (let k = 0; k <= 6; k++) {
      const v = 10 ** -k, [x1, y1] = at(v, R), [x2, y2] = at(v, R - 9), [lx, ly] = at(v, R - 21);
      kids.push(svg('line', { class: 'tick', x1, y1, x2, y2 }), svg('text', { x: lx, y: ly + 3.5, 'text-anchor': 'middle' }, k === 0 ? '1' : '10', k === 0 ? null : svg('tspan', { dy: -4 }, '−' + k)));
    }
    if (res) {
      if (res.narrow > 0) { const [x, y] = at(res.narrow, R + 1), [bx, by] = at(res.narrow, R + 9), t = Math.atan2(by - y, bx - x) + Math.PI / 2; kids.push(svg('path', { class: 'narrow', d: `M${x} ${y} L${bx + 4 * Math.cos(t)} ${by + 4 * Math.sin(t)} L${bx - 4 * Math.cos(t)} ${by - 4 * Math.sin(t)} Z` })); }
      if (res.photons > 0) { const [x, y] = at(Math.min(1, res.photons), R - 40), [lx, ly] = at(Math.min(1, res.photons), R - 33); kids.push(svg('line', { class: 'needle gamma', x1: cx, y1: cy, x2: x, y2: y }), svg('text', { class: 'tag', x: lx, y: ly + 3, 'text-anchor': 'middle' }, 'γ')); }
      if (res.share > 0) { const [x, y] = at(Math.min(1, res.share), R - 31); kids.push(svg('line', { class: `needle${res.photons !== undefined ? ' neutron' : ''}`, x1: cx, y1: cy, x2: x, y2: y })); }
    }
    kids.push(svg('circle', { class: 'hub', cx, cy, r: 6 }));
    d.replaceChildren(...kids);
  }

  /* ---------- the chart ---------- */
  const curves = new Map();
  function curve(kind, k) {                       // ln E and mu (per cm) of a material, at every point the library has
    const key = kind + '|' + k.key;
    if (!curves.has(key)) {
      let x, y;
      if (kind === 'gamma') {
        const g = S.grid(k.mat).filter(e => e >= S.EMIN && e <= S.EMAX);
        x = Float64Array.from(g, Math.log);
        y = Float64Array.from(g, (e, i) => S.mu(k.mat, i + 1 < g.length && g[i + 1] === e ? e * (1 - 1e-9) : e).total);
      } else {                                    // the engine's grid, with the two ends of the range added
        const p = NIM.profile(k.mat), E = [NIM.EMIN, ...p.E, NIM.EMAX];
        x = Float64Array.from(E, Math.log); y = Float64Array.from([NIM.macro(k.mat, NIM.EMIN), ...p.S, NIM.macro(k.mat, NIM.EMAX)]);
      }
      curves.set(key, { x, y });
    }
    return curves.get(key);
  }
  /* ---------- transmission against the thickness of one layer: exact without scattering, simulated with it ---------- */
  const STEPS = 10, EACH = { gamma: 40000, neutron: 4000 }, LEAST = 1e-6;
  function depths(r) {                            // what this view needs of a run, made once for the layer that is varied
    const i = state.vary;
    if (r.D && r.D.i === i) return r.D;
    const now = r.wall.layers[i], rest = r.wall.layers.filter((L, j) => j !== i), mu = (L, E) => r.kind === 'gamma' ? S.mu(L.mat, E).total : NIM.macro(L.mat, E);
    const from = r.kind === 'gamma' ? r.src.lines.map(([E, w]) => [E, w * E * S.kappa(E)])
      : r.src.spectrum ? Array.from({ length: 1500 }, (_, k) => (k + 0.5) * 0.01).map(mev => [mev * 1e6, S.cranberg(mev)]) : [[r.src.e, 1]];
    const all = from.reduce((t, [, w]) => t + w, 0), terms = from.map(([E, w]) => ({ w: w / all * Math.exp(-rest.reduce((t, L) => t + mu(L, E) * L.d, 0)), mu: mu(now, E) }));
    const narrow = d => terms.reduce((t, q) => t + q.w * Math.exp(-q.mu * d), 0);
    let lo = 0, hi = 1000;
    if (narrow(0) > LEAST) { if (narrow(hi) < LEAST) for (let k = 0; k < 60; k++) { const mid = (lo + hi) / 2; if (narrow(mid) > LEAST) lo = mid; else hi = mid; } } else hi = 0;
    const need = Math.min(1000, Math.max(hi, 1.2 * now.d)), step = [1, 2, 5].flatMap(m => [-5, -4, -3, -2, -1, 0, 1, 2].map(p => m * 10 ** p)).sort((a, b) => a - b).find(v => need / v <= 7), max = Math.ceil(need / step - 1e-9) * step;
    r.D = { i, now: now.d, narrow, step, max, points: rest.length ? [] : [{ d: 0, share: 1, error: 0 }], next: rest.length ? 0 : 1, trial: null, done: false };
    return r.D;
  }
  function trial(r, D, d) {                       // the same source on the same wall with that layer d thick
    const wall = S.wallOf(r.wall.layers.map((L, j) => j === D.i ? { ...L, d } : L).filter(L => L.d > 0)), R = NIM.mulberry(SEED + 1 + D.next);
    const T = r.kind === 'gamma' ? S.GammaTally(wall, r.src.lines) : null;
    const t = { d, sent: 0, through: 0, R, send() {
      if (T) { const u = R() * r.sum; T.add(r.src.lines[r.cum.findIndex(c => u < c)][0], R, false); }
      else for (const tr of NIM.life(wall, r.src.spectrum ? S.fission(R) : r.src.e, R, false)) if (tr.fate.kind === 'through') t.through++;
      t.sent++;
    }, point() { if (!T) return { d, share: t.through / t.sent, error: Math.sqrt(t.through) / t.sent }; const k = T.kerma(); return { d, share: k.share, error: k.error }; } };
    return t;
  }
  let deepening = false;
  function deepen() {                             // the other thicknesses, one after another once the wall itself is done
    if (deepening) return;
    const r = run;
    if (!r || state.view !== 'depth' || r.sent < r.target || depths(r).done) return;
    deepening = true;
    setTimeout(() => {
      deepening = false;
      if (r !== run || state.view !== 'depth' || r.sent < r.target) return;
      const D = depths(r), t0 = performance.now(), t = D.trial ??= trial(r, D, D.max * D.next / STEPS), most = EACH[r.kind];
      while (t.sent < most && performance.now() - t0 < 28) t.send();
      if (t.sent >= most) {
        const p = t.point();
        if (p.share > 0) D.points.push(p);
        D.trial = null; D.next++; D.done = !(p.share > 0) || D.next >= STEPS;      // nothing more to see behind a wall that lets nothing through
        chart();
      } else deepen();
    }, 0);
  }
  const believed = (r, D) => [...D.points, { d: D.now, now: true, ...result(r) }].filter(p => p.share > 0 && p.error < 0.4 * p.share).sort((a, b) => a.d - b.d);
  function reached(points, share) {               // the thickness that leaves this share, between two points along a straight line in the logarithm
    for (let k = 1; k < points.length; k++) { const a = points[k - 1], b = points[k]; if (a.share >= share && b.share < share) return a.d + (b.d - a.d) * Math.log(a.share / share) / Math.log(a.share / b.share); }
    return null;
  }
  function against(r, W, H) {
    const D = depths(r), m = { l: 54, r: 14, t: 6, b: 22 }, pw = W - m.l - m.r, ph = H - m.t - m.b, y0 = Math.log10(LEAST), y1 = 0, kids = [];
    const xs = d => m.l + d / D.max * pw, ys = v => m.t + (y1 - v) / (y1 - y0) * ph, up = Math.ceil(7 / Math.max(3, Math.floor(ph / 22)));
    for (let d = 0; d <= D.max * 1.0001; d += D.step) kids.push(svg('line', { class: 'grid', x1: xs(d), x2: xs(d), y1: m.t, y2: m.t + ph }), svg('text', { x: Math.min(xs(d), W - 20), y: m.t + ph + 16, 'text-anchor': 'middle' }, d === 0 ? '0' : thick(d)));
    for (let k = 0; k <= 6; k++) kids.push(svg('line', { class: 'grid', x1: m.l, x2: m.l + pw, y1: ys(-k), y2: ys(-k) }), k % up ? null : svg('text', { x: m.l - 8, y: ys(-k) + 4, 'text-anchor': 'end' }, k < 4 ? String(+(10 ** -k).toPrecision(1)) : `10${sup(-k)}`));
    kids.push(svg('line', { class: 'line', x1: xs(D.now), x2: xs(D.now), y1: m.t, y2: m.t + ph, 'stroke-opacity': 0.6 }));
    const curve = [];
    for (let k = 0; k <= 200; k++) { const v = Math.log10(D.narrow(D.max * k / 200)); if (v >= y0) curve.push(`${xs(D.max * k / 200).toFixed(1)},${ys(v).toFixed(1)}`); }
    kids.push(svg('polyline', { class: 'curve exact', points: curve.join(' ') }));
    const here = result(r), points = [...D.points, { d: D.now, now: true, ...here }].sort((a, b) => a.d - b.d).filter(p => p.share > LEAST), sure = believed(r, D);
    if (sure.length > 1) kids.push(svg('polyline', { class: 'curve joined', points: sure.map(p => `${xs(p.d).toFixed(1)},${ys(Math.log10(p.share)).toFixed(1)}`).join(' ') }));
    for (const p of points) {
      const lo = Math.max(LEAST, p.share - p.error);
      kids.push(svg('line', { class: 'bar', x1: xs(p.d), x2: xs(p.d), y1: ys(Math.log10(Math.min(1, p.share + p.error))), y2: ys(Math.log10(lo)) }), svg('circle', { class: 'sent', cx: xs(p.d), cy: ys(Math.min(0, Math.log10(p.share))), r: p.now ? 5.5 : 3.5 }));
    }
    kids.push(svg('rect', { class: 'frame', x: m.l, y: m.t, width: pw, height: ph }));
    geometry = { W, H, m, pw, ph, x0: 0, x1: D.max, xs, ys, y0, y1 };
    const plot = $('#plot');
    plot.setAttribute('viewBox', `0 0 ${W} ${H}`); plot.replaceChildren(...kids.filter(Boolean), svg('g', { id: 'cross' }));
    $('#caption').textContent = `Transmission through the wall against the thickness of ${r.wall.layers.length > 1 ? 'layer ' + (D.i + 1) + ', ' : ''}${r.wall.layers[D.i].low}`;
    $('#legend').replaceChildren(el('span', {}, svg('svg', { viewBox: '0 0 18 8', 'aria-hidden': 'true' }, svg('circle', { class: 'sent', cx: 9, cy: 4, r: 3.5 })), 'with scattering'), el('span', {}, svg('svg', { viewBox: '0 0 18 8', 'aria-hidden': 'true' }, svg('line', { class: 'exact', x1: 0, x2: 18, y1: 4, y2: 4, 'stroke-width': 3 })), 'narrow beam'));
    read();
  }
  function readDepth(r, G, cross) {
    const D = depths(r), sure = believed(r, D);
    if (state.cross === null) {
      cross.replaceChildren();
      const found = [1, 2, 3, 4].map(k => [k, reached(sure, 10 ** -k)]).filter(([, d]) => d !== null).map(([k, d]) => `1/${many(10 ** k)} at ${NIM.fmtLen(d, 3)}`);
      $('#at').textContent = `${found.length ? 'With scattering ' + found.join(', ') : D.done ? '' : 'Simulating other thicknesses'}${D.done ? '' : '…'}`;
      return;
    }
    const d = Math.min(G.x1, Math.max(0, state.cross)), x = G.xs(d), v = D.narrow(d);
    let broad = null;
    for (let k = 1; k < sure.length; k++) if (sure[k - 1].d <= d && d <= sure[k].d) { const a = sure[k - 1], b = sure[k], f = b.d > a.d ? (d - a.d) / (b.d - a.d) : 0; broad = Math.exp(Math.log(a.share) * (1 - f) + Math.log(b.share) * f); }
    cross.replaceChildren(svg('line', { class: 'cross', x1: x, x2: x, y1: G.m.t, y2: G.m.t + G.ph }), ...(v >= LEAST ? [svg('circle', { class: 'dot exact', cx: x, cy: G.ys(Math.log10(v)), r: 4.5 })] : []));
    $('#at').textContent = `${NIM.fmtLen(d, 3)}: ${broad === null ? '' : num(broad, 2) + ' with scattering, '}${num(v, 3)} for a narrow beam`;
  }

  const value = (k, mu) => state.view === 'half' ? Math.LN2 / mu : mu / k.mat.rho;
  let geometry = null;
  function chart() {
    const r = run, plot = $('#plot');
    $('#figure').hidden = state.view === 'lines'; $('#by-line').hidden = state.view !== 'lines';
    $('#vary-row').hidden = state.view !== 'depth' || !r || r.wall.layers.length < 2;
    $('#chart-h').textContent = state.view === 'depth' ? 'Thickness needed' : 'Narrow beam';
    if (!r || state.view === 'lines') return;
    deepen();
    const box = plot.getBoundingClientRect(), W = Math.round(box.width), H = Math.round(box.height);        // as large as the page leaves it
    if (W < 120 || H < 80) return;
    if (state.view === 'depth') return against(r, W, H);
    const m = { l: 54, r: 8, t: 6, b: 22 }, pw = W - m.l - m.r, ph = H - m.t - m.b;
    const lo = r.kind === 'gamma' ? S.EMIN : NIM.EMIN, hi = r.kind === 'gamma' ? S.EMAX : NIM.EMAX;
    const x0 = Math.log(lo), x1 = Math.log(hi), xs = lx => m.l + (lx - x0) / (x1 - x0) * pw;
    const data = r.kinds.map(k => { const c = curve(r.kind, k); return { k, x: c.x, v: Float64Array.from(c.y, mu => Math.log10(value(k, mu))) }; });
    let y0 = Infinity, y1 = -Infinity;
    for (const d of data) for (const v of d.v) { if (v < y0) y0 = v; if (v > y1) y1 = v; }
    y0 = Math.floor(y0 + 1e-9); y1 = Math.ceil(y1 - 1e-9);
    const ys = v => m.t + (y1 - v) / (y1 - y0) * ph;
    const kids = [];
    const xd0 = Math.ceil(Math.log10(lo) - 1e-9), xd1 = Math.floor(Math.log10(hi) + 1e-9), xstep = Math.ceil((xd1 - xd0 + 1) / Math.max(3, Math.floor(pw / 78)));
    for (let dcd = xd0; dcd <= xd1; dcd++) {
      const x = xs(dcd * Math.LN10);
      kids.push(svg('line', { class: 'grid', x1: x, x2: x, y1: m.t, y2: m.t + ph }));
      if ((dcd - xd0) % xstep === 0) kids.push(svg('text', { x: Math.min(x, W - 24), y: m.t + ph + 16, 'text-anchor': 'middle' }, NIM.fmtE(10 ** dcd, 1)));
    }
    const ystep = Math.ceil((y1 - y0 + 1) / Math.max(3, Math.floor(ph / 26)));
    for (let dcd = y0; dcd <= y1; dcd++) {
      const y = ys(dcd);
      kids.push(svg('line', { class: 'grid', x1: m.l, x2: m.l + pw, y1: y, y2: y }));
      if ((dcd - y0) % ystep === 0) kids.push(svg('text', { x: m.l - 8, y: y + 4, 'text-anchor': 'end' }, num(10 ** dcd, 1)));
    }
    if (r.kind === 'gamma') for (const l of r.src.lines) kids.push(svg('line', { class: 'line', x1: xs(Math.log(l[0])), x2: xs(Math.log(l[0])), y1: m.t, y2: m.t + ph, 'stroke-opacity': r.src.lines.length > 6 ? 0.45 : 0.9 }));
    else if (!r.src.spectrum) kids.push(svg('line', { class: 'line', x1: xs(Math.log(r.src.e)), x2: xs(Math.log(r.src.e)), y1: m.t, y2: m.t + ph }));
    data.forEach((d, i) => {
      // at most four points a half pixel: the first, the lowest, the highest and the last, in their order
      const bins = 2 * pw, out = [];
      let b = -1, first = 0, low = 0, high = 0, last = 0;
      const flush = () => { if (b >= 0) for (const j of [...new Set([first, low, high, last])].sort((p, q) => p - q)) out.push(`${xs(d.x[j]).toFixed(1)},${ys(d.v[j]).toFixed(1)}`); };
      for (let j = 0; j < d.x.length; j++) {
        if (d.x[j] < x0 || d.x[j] > x1) continue;
        const bin = Math.min(bins - 1, Math.floor((d.x[j] - x0) / (x1 - x0) * bins));
        if (bin !== b) { flush(); b = bin; first = low = high = j; }
        if (d.v[j] < d.v[low]) low = j;
        if (d.v[j] > d.v[high]) high = j;
        last = j;
      }
      flush();
      kids.push(svg('polyline', { class: `curve c${i + 1}`, points: out.join(' ') }));
    });
    kids.push(svg('rect', { class: 'frame', x: m.l, y: m.t, width: pw, height: ph }));
    geometry = { W, H, m, pw, ph, x0, x1, xs, ys, y0, y1 };
    plot.setAttribute('viewBox', `0 0 ${W} ${H}`);
    plot.replaceChildren(...kids, svg('g', { id: 'cross' }));
    $('#caption').textContent = `${state.view === 'half' ? 'Half-value layer, cm,' : 'Mass attenuation coefficient, cm²/g,'} of ${r.kind === 'gamma' ? 'photons' : 'neutrons'} against their energy, in ${r.kinds.length === 1 ? r.kinds[0].low : 'the materials of the wall'}`;
    $('#legend').replaceChildren(...r.kinds.map((k, i) => el('span', {}, svg('svg', { viewBox: '0 0 18 8', 'aria-hidden': 'true' }, svg('line', { class: `c${i + 1}`, x1: 0, x2: 18, y1: 4, y2: 4, 'stroke-width': 3 })), plain(k.name))));
    read();
  }
  function read() {
    const r = run, G = geometry, cross = $('#cross');
    if (!r || !G || !cross) return;
    if (state.view === 'depth') return readDepth(r, G, cross);
    if (state.cross === null) { cross.replaceChildren(); $('#at').textContent = ''; return; }
    const lx = Math.min(G.x1, Math.max(G.x0, state.cross)), E = Math.exp(lx), x = G.xs(lx);
    const vals = r.kinds.map(k => value(k, r.kind === 'gamma' ? S.mu(k.mat, Math.min(S.EMAX, Math.max(S.EMIN, E))).total : NIM.macro(k.mat, E)));
    cross.replaceChildren(svg('line', { class: 'cross', x1: x, x2: x, y1: G.m.t, y2: G.m.t + G.ph }),
      ...vals.map((v, i) => svg('circle', { class: `dot f${i + 1}`, cx: x, cy: Math.min(G.m.t + G.ph, Math.max(G.m.t, G.ys(Math.log10(v)))), r: 4.5 })));
    $('#at').textContent = `${NIM.fmtE(E, 4)}: ` + r.kinds.map((k, i) => `${r.kinds.length > 1 ? k.low + ' ' : ''}${state.view === 'half' ? thick(vals[i]) : num(vals[i], 4) + ' cm²/g'}`).join(' · ');
  }
  {
    const plot = $('#plot');
    const to = e => { const G = geometry; if (!G) return; const b = plot.getBoundingClientRect(), x = (e.clientX - b.left) * G.W / b.width; state.cross = G.x0 + (x - G.m.l) / G.pw * (G.x1 - G.x0); read(); };
    plot.addEventListener('pointermove', to); plot.addEventListener('pointerdown', to);
    plot.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') { state.cross = null; read(); } });
    plot.addEventListener('keydown', e => {
      const G = geometry; if (!G) return;
      const step = (G.x1 - G.x0) / (e.shiftKey ? 20 : 200), now = state.cross === null ? (G.x0 + G.x1) / 2 : state.cross;
      const next = e.key === 'ArrowRight' ? now + step : e.key === 'ArrowLeft' ? now - step : e.key === 'Home' ? G.x0 : e.key === 'End' ? G.x1 : e.key === 'Escape' ? null : undefined;
      if (next === undefined) return;
      e.preventDefault(); state.cross = next === null ? null : Math.min(G.x1, Math.max(G.x0, next)); read();
    });
  }

  /* ---------- the form ---------- */
  function sources() {
    const kind = state.kind, sel = $('#source');
    const list = kind === 'gamma' ? [...S.GAMMAS.map(g => [g.id, g.name]), ['nuclide', 'another nuclide…'], ['energy', 'one energy…']] : [...S.NEUTRONS.map(n => [n.id, n.name]), ['energy', 'one energy…']];
    sel.replaceChildren(...list.map(([id, name]) => el('option', { value: id, selected: id === state.source[kind] }, name)));
    $('#energy-unit').replaceChildren(...EUNIT[kind].map(([u]) => el('option', { value: u, selected: u === state.eunit[kind] }, u)));
    $('#energy').value = state.energy[kind];
    $('#own-energy').hidden = state.source[kind] !== 'energy';
    $('#own-nuclide').hidden = state.source[kind] !== 'nuclide';
  }
  function layers(focus) {
    const list = $('#layers'), saved = window.OWN.all();                    // the reader's own materials, by name
    list.replaceChildren(...state.layers.map((L, i) => {
      const what = el('select', { class: 'what', 'aria-label': `Material of layer ${i + 1}` }, ...S.PRESETS.map(p => el('option', { value: p.id, selected: p.id === L.preset }, p.name)), ...saved.map((r, n) => el('option', { value: `own:${n}`, selected: L.preset === 'own' && L.name === r.name }, `${r.name} (yours)`)), el('option', { value: 'own', selected: L.preset === 'own' && !L.name }, 'a material of your own…'));
      const th = el('input', { class: 'thick', inputmode: 'decimal', autocomplete: 'off', value: L.thick, 'aria-label': `Thickness of layer ${i + 1}`, 'aria-describedby': `said-${i}` });
      const unit = el('select', { 'aria-label': `Unit of the thickness of layer ${i + 1}` }, ...Object.keys(UNIT).map(u => el('option', { value: u, selected: u === L.unit }, u)));
      const gone = el('button', { type: 'button', 'aria-label': `Remove layer ${i + 1}`, disabled: state.layers.length === 1 }, '×');
      const formula = el('input', { class: 'formula', autocomplete: 'off', spellcheck: 'false', value: L.f, placeholder: 'Bi4Ge3O12', 'aria-label': `Formula or parts by mass of layer ${i + 1}`, 'aria-describedby': `said-${i}` });
      const density = el('input', { class: 'density', inputmode: 'decimal', autocomplete: 'off', value: L.rho, placeholder: 'g/cm³', 'aria-label': `Density of layer ${i + 1} in g/cm³`, 'aria-describedby': `said-${i}` });
      const own = el('div', { class: 'own', hidden: L.preset !== 'own' }, formula, density);
      what.addEventListener('change', () => {
        const r = what.value.startsWith('own:') ? saved[+what.value.slice(4)] : null;
        L.name = r ? r.name : '';
        if (r) { L.preset = 'own'; formula.value = L.f = r.made; density.value = L.rho = r.density; own.hidden = false; start(); return; }
        L.preset = what.value; own.hidden = L.preset !== 'own'; if (L.preset === 'own' && !(L.f.trim() && L.rho)) formula.focus(); else start();
      });
      const changed = () => { if (L.name) { L.name = ''; what.value = 'own'; } };             // no longer the saved one
      th.addEventListener('change', () => { L.thick = th.value; start(); });
      unit.addEventListener('change', () => { L.unit = unit.value; start(); });
      formula.addEventListener('change', () => { L.f = formula.value; changed(); if (L.rho) start(); });
      density.addEventListener('change', () => { L.rho = density.value; changed(); start(); });
      gone.addEventListener('click', () => { state.layers.splice(i, 1); if (i < state.vary) state.vary--; layers(Math.min(i, state.layers.length - 1)); start(); });
      const grip = el('button', { type: 'button', class: 'grip', disabled: state.layers.length === 1, 'aria-label': `Layer ${i + 1}, ${low(L, nameOf(L))}. Drag it or use the arrow keys to move it.` }, String(i + 1));
      grip.addEventListener('pointerdown', e => drag(e, grip, i));
      grip.addEventListener('keydown', e => { const to = i + ({ ArrowUp: -1, ArrowDown: 1 }[e.key] || 0); if (to !== i && to >= 0 && to < state.layers.length) { e.preventDefault(); move(i, to); } });
      return el('li', {}, grip, el('div', { class: 'fields' }, what, th, unit, gone, own, el('p', { class: 'said', id: `said-${i}`, hidden: true })));
    }));
    $('#add').disabled = state.layers.length >= MAX_LAYERS;
    if (focus !== undefined) list.children[focus].querySelector('select').focus();
  }
  // a layer to another place in the wall: the rows glide from where they were, and the layer keeps the focus
  function move(from, to) {
    const list = $('#layers'), was = new Map(state.layers.map((L, i) => [L, list.children[i].getBoundingClientRect().top])), varied = state.layers[state.vary];
    const [L] = state.layers.splice(from, 1);
    state.layers.splice(to, 0, L);
    if (varied) state.vary = state.layers.indexOf(varied);
    layers();
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) state.layers.forEach((M, i) => {
      const li = list.children[i], by = was.get(M) - li.getBoundingClientRect().top;
      if (by) li.animate({ translate: [`0 ${by}px`, '0 0'] }, { duration: 180, easing: 'ease-out' });
    });
    list.children[to].querySelector('.grip').focus({ preventScroll: true });
    $('#wall-told').textContent = `${nameOf(L)} is now layer ${to + 1} of ${state.layers.length}.`;
    start();
  }
  function drag(e, grip, from) {                  // the row follows the pointer, a line shows where it would go
    if (e.button || state.layers.length < 2 || document.documentElement.classList.contains('dragging')) return;
    const rows = [...$('#layers').children], li = rows[from], y0 = e.clientY, id = e.pointerId, middle = rows.map(q => { const b = q.getBoundingClientRect(); return b.top + b.height / 2; });
    let to = from;
    grip.setPointerCapture(id); grip.focus({ preventScroll: true });
    li.classList.add('lifted'); document.documentElement.classList.add('dragging');
    const marks = () => rows.forEach((q, k) => { q.classList.toggle('above', k === to && to < from); q.classList.toggle('below', k === to && to > from); });
    const onmove = q => {
      if (q.pointerId !== id) return;
      const top = middle[0] - middle[from] - 14, foot = middle[middle.length - 1] - middle[from] + 14;
      li.style.translate = `0 ${Math.max(top, Math.min(foot, q.clientY - y0))}px`;
      to = middle.filter((m, k) => k !== from && m < q.clientY).length; marks();
    };
    const end = keep => {
      grip.removeEventListener('pointermove', onmove); grip.removeEventListener('pointerup', up); grip.removeEventListener('lostpointercapture', off); document.removeEventListener('keydown', key);
      document.documentElement.classList.remove('dragging');
      const go = keep && to !== from, there = to;
      to = from; marks();
      if (go) move(from, there);
      li.classList.remove('lifted'); li.style.translate = '';
    };
    const up = q => { if (q.pointerId === id) end(true); }, off = () => end(false), key = q => { if (q.key === 'Escape') { q.preventDefault(); end(false); } };
    grip.addEventListener('pointermove', onmove); grip.addEventListener('pointerup', up); grip.addEventListener('lostpointercapture', off); document.addEventListener('keydown', key);
  }
  $('#ask').addEventListener('submit', e => e.preventDefault());
  document.querySelectorAll('[name=kind]').forEach(b => b.addEventListener('change', () => { state.kind = b.value; sources(); start(); }));
  $('#source').addEventListener('change', e => {
    state.source[state.kind] = e.target.value; sources();
    if (e.target.value === 'energy' && !state.energy[state.kind]) $('#energy').focus();
    else if (e.target.value === 'nuclide' && !state.nuclide) $('#nuclide').focus();
    else start();
  });
  $('#energy').addEventListener('change', e => { state.energy[state.kind] = e.target.value; start(); });
  $('#energy-unit').addEventListener('change', e => { state.eunit[state.kind] = e.target.value; if (state.energy[state.kind]) start(); });
  const nuclide = () => { state.nuclide = $('#nuclide').value; start(); };
  $('#nuclide').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); nuclide(); } });
  $('#nuclide-use').addEventListener('click', nuclide);
  $('#add').addEventListener('click', () => { const last = state.layers[state.layers.length - 1]; state.layers.push({ preset: last.preset === 'lead' ? 'concrete' : 'lead', f: '', rho: '', thick: last.preset === 'lead' ? '20' : '5', unit: 'cm' }); layers(state.layers.length - 1); start(); });
  $('#more').addEventListener('click', () => { if (run) { run.target = Math.min(MOST[run.kind], run.target * 10); $('#more').disabled = true; pump(); } });
  document.querySelectorAll('[name=view]').forEach(b => b.addEventListener('change', () => { state.view = b.value; state.cross = null; chart(); }));
  $('#vary').addEventListener('change', e => { state.vary = +e.target.value; state.cross = null; chart(); });
  const sized = new ResizeObserver(() => { picture(run); chart(); });
  sized.observe($('#castle')); sized.observe($('#plot'));

  sources(); layers(); dial(null);
  $('#page').hidden = false;
  (document.fonts && document.fonts.ready ? document.fonts.ready : Promise.resolve()).then(() => { if (run) picture(run); });
  start();
})();
