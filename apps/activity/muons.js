/* Activity's third view: what cosmic-ray muons make inside an underground detector, and what a veto after each muon leaves. */
window.MUONS = function (A, tools) {
  'use strict';
  const { INK, HUE, clamp, esc, slug, drag, address } = tools;
  const $ = s => document.querySelector(s), { num, tidy, pretty } = A, brief = t => tidy(A.time(t)), M = A.MEDIA, SITES = A.DATA.sites;
  const COLOR = { n: '#c8372d', 'β⁻': '#2867c4', 'β⁺': '#14865e', EC: '#9a4fb8' }, kind = r => r.neutron > 0.1 ? 'n' : r.kind;
  const SOURCE = { kamland: ['KamLAND', '0907.0066'], joint: ['Daya Bay', '2402.05383'], dayabay: ['Daya Bay', '2402.05383'], zen: ['KamLAND-Zen', '2301.09307'], cern: ['KamLAND', '0907.0066'], superk: ['Super-Kamiokande', '1509.08168'], li: ['Li and Beacom', '1402.4687'], zhu: ['Zhu, Li and Beacom', '1811.07912'], exo: ['EXO-200', '1512.06835'], gerda: ['GERDA', '1802.05040'] };
  const FIRST = { ls: '9Li', water: '16N', argon: '40Cl', xenon: '137Xe', germanium: '77m1Ge' };
  const U = { medium: 'ls', tonnes: 2e4, site: 'juno', depth: 2, veto: 1, near: true, area: null, q: 0, k: '9Li', show: 'life', win: [0.7, 12], alone: false };
  const mass = t => t >= 1000 ? `${+(t / 1000).toPrecision(4)} kt` : t >= 1 ? `${+t.toPrecision(4)} t` : `${+(t * 1000).toPrecision(4)} kg`;
  const weighed = s => { const m = s.trim().match(/^(\d*\.?\d+)\s*(kt|kton|t|ton|tonnes?|kg)?$/i); return m && +m[1] > 0 ? +m[1] * ({ kt: 1000, kton: 1000, kg: 0.001 }[(m[2] || 't').toLowerCase()] || 1) : null; };
  const place = () => U.site === 'depth' ? { name: '', ...A.flat(U.depth) } : (s => ({ name: s[1], flux: s[2], energy: s[3] }))(SITES.find(s => s[0] === U.site));
  const area = () => U.area ?? A.crossing(U.medium, U.tonnes);

  // the spectra: what each isotope leaves after the veto, by energy, with the window that is counted
  let edge = 0;
  function spectrum(rows, per, each, hue) {
    const v = $('#cloud'), W = v.clientWidth, H = v.clientHeight; if (!W || H < 100) return;
    v.setAttribute('viewBox', `0 0 ${W} ${H}`); const l = 70, R = 16, T = 16, B = H - 44, N = 1050, add = f => { const s = new Float64Array(N); for (const r of rows) { const b = r.e.bins, w = f(r) * per / A.BIN; for (let i = 0; i < N; i++) s[i] += b[i] * w; } return s; };
    const made = add(r => r.made), left = add(r => r.left), most = Math.max(...made); if (!(most > 0)) { v.innerHTML = ''; return; }
    let end = N; while (end > 1 && made[end - 1] < most / 3e7) end--; const max = Math.min(21, Math.max(end * A.BIN * 1.02, 1)), top = 10 ** Math.ceil(Math.log10(most)), least = Math.min(...made.slice(0, Math.floor(end * 0.93)).filter(x => x > 0)), low = 10 ** Math.max(Math.floor(Math.log10(least)) - 1, Math.log10(top) - 8);
    const X = e => l + clamp(e, 0, max) / max * (W - l - R), Y = n => B - Math.log(clamp(n, low, top) / low) / Math.log(top / low) * (B - T), g = Math.max(1, Math.ceil(2 / (A.BIN / max * (W - l - R)))), mean = (s, i) => { let t = 0; for (let j = i; j < i + g; j++) t += s[j] || 0; return t / g; };
    const path = s => { let d = '', on = false; for (let i = 0; i < Math.min(N, max / A.BIN); i += g) { const n = mean(s, i), x = X((i + g / 2) * A.BIN).toFixed(1); if (n > low) { d += on ? `L${x},${Y(n).toFixed(1)}` : `M${x},${B}L${x},${Y(n).toFixed(1)}`; on = true; } else if (on) { d += `L${x},${B}`; on = false; } } return d; };
    const own = r => { const w = r.left * per / A.BIN; return r.e.bins.map(b => b * w); }, taken = [], ticks = [], hop = Math.ceil(Math.log10(top / low) / 8 - 1e-9), step = [0.5, 1, 2, 5].find(s => max / s <= 11); for (let e = Math.round(Math.log10(low)); e <= Math.log10(top) + 1e-9; e += hop) ticks.push(10 ** e);
    const label = r => { const s = own(r), last = s.findLastIndex(n => n > low); if (last < 0) return ''; for (const f of [0.5, 0.62, 0.38, 0.74, 0.26, 0.84, 0.14, 0.92]) { const i = Math.floor(last * f), n = mean(s, i), x = X(i * A.BIN), y = Y(n) - 7; if (n > low * 1.5 && x > l + 20 && x < W - 30 && y > T + 30 && !taken.some(u => Math.abs(u[0] - x) < 46 && Math.abs(u[1] - y) < 17)) { taken.push([x, y]); return `<text x="${x}" y="${y}" text-anchor="middle" style="fill:${hue[r.k] || INK};font-weight:800;paint-order:stroke;stroke:#fff;stroke-width:4px">${pretty(r.k)}</text>`; } } return ''; };
    const [a, b] = U.win, named = rows.filter(r => hue[r.k]).sort((p, q) => (q.k === U.k) - (p.k === U.k));
    v.innerHTML = `<rect x="${X(a)}" y="${T}" width="${X(b) - X(a)}" height="${B - T}" fill="#fff1c4"/>${ticks.map(n => `<path d="M${l},${Y(n)}H${W - R}" stroke="${INK}" stroke-opacity=".1"/><text x="${l - 8}" y="${Y(n) + 5}" text-anchor="end">${num(n, 1).replace('1 × ', '')}</text>`).join('')}<g fill="none" stroke-linejoin="round">${rows.filter(r => !hue[r.k]).map(r => `<path d="${path(own(r))}" stroke="#bcc4d1"/>`).join('')}<path d="${path(made)}" stroke="${INK}" stroke-width="1.8" stroke-dasharray="6 4"/>${named.map(r => `<path d="${path(own(r))}" stroke="${hue[r.k]}" stroke-width="${r.k === U.k ? 4 : 2}"/>`).join('')}<path d="${path(left)}" stroke="${INK}" stroke-width="2.6"/></g>${named.map(label).join('')}`
      + U.win.map(e => `<path d="M${X(e)},${T}V${B}" stroke="${INK}" stroke-width="2"/><rect x="${X(e) - 5}" y="${B - 60}" width="10" height="32" rx="4" fill="${INK}"/>`).join('') + `<path d="M${l},${T}V${B}H${W - R}" fill="none" stroke="${INK}" stroke-width="1.5"/>${Array.from({ length: Math.floor(max / step) + 1 }, (_, i) => i * step).map(e => `<path d="M${X(e)},${B}v5" stroke="${INK}"/><text x="${X(e)}" y="${B + 20}" text-anchor="middle">${e}</text>`).join('')}<text x="${W - R}" y="${H - 4}" text-anchor="end">Energy of ${U.alone ? 'the β' : 'β and γ rays'}, MeV</text><text x="${l + 6}" y="${T - 4}">Decays ${each} and MeV</text>`;
    v.go = (x, y, start) => { const e = +clamp((x - l) / (W - l - R) * max, 0, 21).toFixed(max > 8 ? 1 : 2); if (start) edge = Math.abs(e - U.win[0]) < Math.abs(e - U.win[1]) ? 0 : 1; const w = U.win.slice(); w[edge] = e; if (w[0] > w[1]) { w.reverse(); edge = 1 - edge; } if (w[1] > w[0]) { U.win = w; $('#from').value = w[0]; $('#to').value = w[1]; draw(); address(); } };
  }

  // the axis of time holds the half-lives and the veto, from a millisecond on
  const LOW = 1e-3, few = x => x > 0 && x < 0.001 ? '<0.001' : x >= 1e5 || x < 0.1 ? num(x, 2).replace(/ /g, '') : num(x), percent = s => s >= 99.95 ? 'All' : s >= 0.1 ? num(s, 2) + '%' : s > 0 ? 'Under 0.1%' : 'None'; let shown = null;
  const draw = () => U.show === 'energy' ? drawEnergy() : drawLife();
  function drawEnergy() {
    const all = A.spallation({ ...U, ...place(), area: area() }), rows = all.rows.map(r => ({ ...r, e: A.energies(r.k, U.alone), in: A.within(r.k, ...U.win, U.alone) })), yearly = !rows.some(r => r.made * r.in >= 0.05), per = yearly ? 365.25 : 1;
    // colours go to those with the largest parts of what is left, over all energies
    const score = {}, sums = Array.from({ length: 105 }, (_, i) => rows.reduce((s, r) => s + r.left * r.e.bins[10 * i], 0)), least = Math.max(...sums) / 1e7; sums.forEach((all, i) => { if (all > least) for (const r of rows) score[r.k] = (score[r.k] || 0) + r.left * r.e.bins[10 * i] / all; });
    const hue = Object.fromEntries(Object.entries(score).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k], i) => [k, HUE[i]]));
    if (!rows.some(r => r.k === U.k)) U.k = FIRST[U.medium]; hue[U.k] ??= '#e0007f';
    spectrum(rows, per, yearly ? 'a year' : 'a day', hue);
    const inside = rows.map(r => ({ ...r, made: r.made * r.in, left: r.left * r.in, color: hue[r.k] || '#bcc4d1' })), most = Math.max(...inside.map(r => r.made)); panel(all, inside.filter(r => r.made > most * 1e-7 || r.k === U.k).sort((a, b) => b.left - a.left), yearly);
  }
  function drawLife() {
    const all = A.spallation({ ...U, ...place(), area: area() }), rows = all.rows.filter(r => r.q >= U.q).map(r => ({ ...r, color: COLOR[kind(r)] })), v = $('#cloud'), W = v.clientWidth, H = v.clientHeight;
    const yearly = !rows.some(r => r.made >= 0.5), per = yearly ? 365.25 : 1, each = yearly ? 'a year' : 'a day';
    if (!rows.some(r => r.k === U.k)) U.k = rows.find(r => r.k === FIRST[U.medium])?.k || rows[0]?.k || null;
    if (W && H > 100) {
      v.setAttribute('viewBox', `0 0 ${W} ${H}`); const l = 70, R = 16, T = 16, B = H - 44, high = Math.max(86400, ...rows.map(r => r.half * 6)), X = t => l + Math.log(clamp(t, LOW, high) / LOW) / Math.log(high / LOW) * (W - l - R), most = Math.max(...rows.map(r => r.made), 1e-9) * per, top = 10 ** Math.ceil(Math.log10(most * 1.6)), low = 10 ** Math.floor(Math.log10(Math.min(...rows.map(r => r.made), most) * per) - 1), Y = n => B - Math.log(clamp(n, low, top) / low) / Math.log(top / low) * (B - T);
      const e0 = Math.round(Math.log10(low)), e1 = Math.round(Math.log10(top)), hop = Math.ceil((e1 - e0) / 8), ticks = []; for (let e = e0; e <= e1; e += hop) ticks.push(10 ** e);
      const marks = [[1e-3, '1 ms'], [1e-2, '10 ms'], [0.1, '0.1 s'], [1, '1 s'], [60, '1 min'], [3600, '1 h'], [86400, '1 d'], [A.YEAR, '1 y'], [1e3 * A.YEAR, '1000 y'], [1e6 * A.YEAR, '10⁶ y']].filter(m => m[0] <= high), gone = X(U.veto || LOW), spots = rows.map(r => ({ r, x: X(r.half), y: Y(r.made * per), z: Y(r.left * per), c: COLOR[kind(r)] })), taken = spots.flatMap(s => [[s.x - 7, s.y - 7, 14, 14], [s.x - 5, s.z - 5, 10, 10]]);
      const hits = (a, b) => a[0] < b[0] + b[2] && b[0] < a[0] + a[2] && a[1] < b[1] + b[3] && b[1] < a[1] + a[3];
      const label = s => { const name = s.r.k === '8Li' && U.medium === 'water' ? '⁸Li, ⁸B' : pretty(s.r.k), w = name.length * 8.2, on = s.r.k === U.k; for (const [dx, dy] of [[-w / 2, -26], [10, -9], [-w - 10, -9], [-w / 2, 9], [8, -24], [-w - 6, -24], [8, 5], [-w - 6, 5]]) { const b = [s.x + dx, s.y + dy, w, 17]; if (b[0] > l + 2 && b[0] + w < W - 4 && b[1] > 2 && b[1] + 17 < B && !taken.some(t => hits(b, t))) { taken.push(b); return `<text x="${b[0]}" y="${b[1] + 13.5}" style="fill:${s.c};font-weight:${on ? 800 : 600};paint-order:stroke;stroke:#fff;stroke-width:3px">${name}</text>`; } } return ''; };
      const order = [...spots].sort((a, b) => (b.r.k === U.k) - (a.r.k === U.k) || b.r.made - a.r.made);
      v.innerHTML = `<rect x="${l}" y="${T}" width="${Math.max(0, gone - l)}" height="${B - T}" fill="#ffe9b8" fill-opacity=".7"/>${ticks.map(n => `<path d="M${l},${Y(n)}H${W - R}" stroke="${INK}" stroke-opacity=".1"/><text x="${l - 8}" y="${Y(n) + 5}" text-anchor="end">${num(n, 1)}</text>`).join('')}`
        + spots.map(s => `<path d="M${s.x},${s.y}V${s.z}" stroke="${s.c}" stroke-opacity=".45" stroke-width="${s.r.k === U.k ? 3.5 : 2}"/>`).join('') + spots.map(s => `<g data-k="${s.r.k}">${s.r.k === U.k ? `<circle cx="${s.x}" cy="${s.y}" r="11" fill="#e8eefb"/>` : ''}<circle cx="${s.x}" cy="${s.y}" r="6" fill="#fff" stroke="${s.c}" stroke-width="2.2" ${s.r.measured ? '' : 'stroke-dasharray="2.6 2.1"'}/>${s.r.left * per > low ? `<circle cx="${s.x}" cy="${s.z}" r="4" fill="${s.c}"/>` : `<path d="M${s.x - 5},${B - 9}l5,8l5,-8z" fill="${s.c}"/>`}</g>`).join('') + order.map(label).join('')
        + `<path d="M${l},${T}V${B}H${W - R}" fill="none" stroke="${INK}" stroke-width="1.5"/>${marks.filter((_, i) => W > 560 || i % 2).map(([t, s]) => `<path d="M${X(t)},${B}v5" stroke="${INK}"/><text x="${clamp(X(t), l, W - 26)}" y="${B + 20}" text-anchor="middle">${s}</text>`).join('')}<path d="M${gone},${T}V${B}" stroke="${INK}" stroke-width="2"/><path d="M${gone},${B}l-7,11h14z" fill="${INK}"/><text x="${gone + (gone > W - 110 ? -8 : 8)}" y="${T + 13}" text-anchor="${gone > W - 110 ? 'end' : 'start'}" style="font-weight:600;paint-order:stroke;stroke:#fff;stroke-width:4px">${U.veto ? `Veto ${brief(U.veto)}` : 'No veto'}</text><text x="${W - R}" y="${H - 4}" text-anchor="end">Half-life, and time after the muon</text><text x="${l + 6}" y="${T - 4}">Atoms ${each}</text>`;
      v.go = (x, y, start) => {
        if (start) { const near = spots.map(s => [Math.min(Math.hypot(s.x - x, s.y - y), Math.hypot(s.x - x, s.z - y)), s.r.k]).sort((a, b) => a[0] - b[0])[0]; if (near && near[0] < 13 && Math.abs(gone - x) > 6) { v.moves = false; U.k = near[1]; draw(); address(); return; } v.moves = true; }
        if (!v.moves) return; const t = LOW * (high / LOW) ** clamp((x - l) / (W - l - R), 0, 1); U.veto = x <= l + 2 ? 0 : +t.toPrecision(2); $('#veto').value = U.veto ? brief(U.veto) : '0 s'; draw(); address(); };
    }
    panel(all, rows, yearly);
    for (const e of document.querySelectorAll('#mu-key [data-c]')) e.hidden = !rows.some(r => kind(r) === e.dataset.c || String(r.measured) === e.dataset.c);
  }
  // the numbers beside the drawing: of all decays, or of those in the window
  function panel(all, rows, yearly) {
    const at = place(), window_ = U.show === 'energy', per = yearly ? 365.25 : 1, each = yearly ? 'a year' : 'a day', sum = f => rows.reduce((s, r) => s + f(r), 0) * per;
    const crossing = all.hits >= 0.1 ? `${num(all.hits)} a second` : all.hits * 3600 >= 1 ? `${num(all.hits * 3600)} an hour` : `${num(all.hits * 86400)} a day`, fake = rows.filter(r => r.neutron > 0.1), live = all.live >= 0.9995 && all.live < 1 ? '>99.9' : all.live < 1e-4 ? '<0.01' : num(all.live * 100);
    $('#mu-say').innerHTML = `<tr><td>Muon flux<td>${num(at.flux)} /cm² s<tr><td>Mean energy<td>${Math.round(at.energy)} GeV<tr><td>Muons in the ${U.near && all.tube ? 'detector' : 'veto'}<td>${crossing}<tr><td>Live time<td>${live}%` + (fake.length ? `<tr><td>With a neutron<td>${few(sum(r => r.made * r.neutron))} → ${few(sum(r => r.left * r.neutron))} ${each}` : '');
    const held = document.activeElement?.closest?.('#mu-list') && document.activeElement.dataset.b;
    $('#mu-list').innerHTML = `${window_ ? `<caption>Decays from ${U.win[0]} to ${U.win[1]} MeV</caption>` : ''}<thead><tr><th>Nuclide<th>Half-life<th>Q, MeV<th>Made<small>${each}</small><th>Left<small>${each}</small></thead><tbody>${rows.map(r => `<tr data-k="${r.k}" class="${r.k === U.k ? 'on' : ''}"><td><button type="button" data-b="${r.k}" aria-pressed="${r.k === U.k}"><i style="background:${r.color}"></i>${pretty(r.k)}</button><td>${brief(r.half).replace(' × ', '×')}<td>${r.q.toFixed(r.q < 1 ? 2 : 1)}<td>${few(r.made * per)}<td>${few(r.left * per)}`).join('')}`;
    if (held) $(`#mu-list [data-b="${held}"]`)?.focus({ preventScroll: true });
    const r = rows.find(x => x.k === U.k), box = $('#mu-one'), [who, paper] = r ? SOURCE[r.source] : [];
    box.innerHTML = r ? `<h2>${pretty(r.k)}<span><a href="../nuclide/${slug(r.k)}">Nuclide page</a><a href="../detector-response/#s=${A.plain(r.k)}">In a detector</a></span></h2><p>${r.kind === 'EC' ? 'Electron capture' : r.kind + ' decay'}${r.neutron > 0.001 ? `, with a neutron in ${num(r.neutron * 100, 2)}%` : ''}. ${window_ ? `${percent(r.in * 100)} of its decays are in the window. ` : ''}${num(r.made / (window_ ? r.in || 1 : 1) * per)}${r.spread ? ' ± ' + num(r.spread * per, 2) : ''} made ${each}${r.k === '8Li' && U.medium === 'water' ? ' together with ⁸B' : ''}, ${{ cern: 'measured at CERN and scaled by', joint: 'from the fit by' }[r.source] || (r.measured ? 'measured by' : 'calculated by')} <a href="https://arxiv.org/abs/${paper}" title="${esc(r.published + (r.other ? '. ' + r.other : ''))}">${who}</a>.</p>` : '';
    const say = [];
    if (U.medium === 'argon') say.push('Argon has only calculations so far. They differ by a factor of 2, and of 10 for ³⁹Ar and ⁴¹Ar.');
    if (U.medium === 'xenon' || U.medium === 'germanium') say.push(`Neutrons make most of these, so the shield around the ${U.medium} matters. The rates are as in ${U.medium === 'xenon' ? 'EXO-200' : 'GERDA'}.`);
    if (window_ && U.medium === 'water') say.push('Water shows less than this for γ rays and positrons.'); if (window_ && M[U.medium].area) say.push('Some γ rays escape a small detector, which is left out.');
    const old = window_ ? rows.filter(r => r.half > 100 * A.YEAR && r.in > 0.001).map(r => pretty(r.k)) : []; if (old.length) say.push(`${old.join(' and ')} would need centuries to decay at this rate.`);
    if (at.flux > 3e-6) say.push('Stopped muons add more at this depth and are left out.');
    $('#mu-limits').textContent = say.join(' ');
    if (U.k !== shown) { shown = U.k; const t = $('#mu-list tr.on'), s = t?.closest('.scroll'); if (t) s.scrollTop = t.offsetTop - s.clientHeight / 2; }
  }
  function fields() {
    $('#medium').value = U.medium; $('#tonnes').value = mass(U.tonnes); $('#site').value = U.site; $('#depth').value = U.depth; $('#own-depth').hidden = U.site !== 'depth'; $('#veto').value = U.veto ? brief(U.veto) : '0 s';
    $('#near').value = U.near ? 'near' : 'all'; $('#own-area').hidden = U.near; $('#area').value = +area().toPrecision(3); $('#least').value = U.q;
    const energy = U.show === 'energy'; $('#own-q').hidden = $('#mu-key').hidden = energy; $('#mu-win').hidden = !energy; $('#from').value = U.win[0]; $('#to').value = U.win[1]; $('#alone').value = U.alone ? 'beta' : 'all'; for (const b of document.querySelectorAll('#mu-show button')) b.setAttribute('aria-pressed', b.dataset.s === U.show);
    $('#cloud').setAttribute('aria-label', energy ? 'Decays by energy, as made and after the veto. Drag an edge of the window to move it, or use the fields above.' : 'Atoms made by muons against half-life, and what the veto leaves. Drag, or use the arrow keys, to change the time of the veto.');
  }
  const say = (text, el) => { $('#mu-note').textContent = text; for (const i of ['#tonnes', '#depth', '#veto', '#from', '#to']) $(i).toggleAttribute('aria-invalid', false); if (text) $(el).setAttribute('aria-invalid', 'true'); }, renew = () => { say(''); fields(); draw(); address(); };
  $('#medium').innerHTML = Object.entries(M).map(([k, m]) => `<option value="${k}">${m.name}</option>`).join('');
  $('#site').innerHTML = SITES.map(s => `<option value="${s[0]}">${esc(s[1])}</option>`).join('') + '<option value="depth">Another depth</option>';
  const on = (q, f) => $(q).addEventListener('change', e => { const wrong = f(e.target.value); if (wrong) say(wrong, q); else renew(); });
  const start = k => { U.medium = k; U.tonnes = M[k].tonnes; U.area = null; U.near = !M[k].area; U.k = FIRST[k]; U.win = M[k].window.slice(); };
  on('#medium', start); on('#site', x => { U.site = x; }); on('#near', x => { U.near = x === 'near'; }); on('#least', x => { U.q = Math.max(0, +x || 0); }); on('#area', x => { U.area = +x > 0 ? +x : null; });
  on('#tonnes', x => { const t = weighed(x); if (!t) return 'Write a mass as 20 kt, 5 t or 200 kg'; U.tonnes = t; U.area = null; });
  for (const [q, i] of [['#from', 0], ['#to', 1]]) on(q, x => { const w = U.win.slice(); w[i] = +x; if (x === '' || !(w[0] >= 0 && w[1] <= 21 && w[1] > w[0])) return 'A window lies between 0 and 21 MeV'; U.win = w; });
  on('#alone', x => { U.alone = x === 'beta'; });
  $('#mu-show').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { U.show = b.dataset.s; shown = null; renew(); } });
  on('#depth', x => { if (!(+x >= 0.8 && +x <= 8)) return 'Depths from 0.8 to 8 km of water'; U.depth = +x; });
  on('#veto', x => { const t = /^\s*[\d.]+\s*$/.test(x) ? +x : A.typed(x); if (t === null || !(t >= 0) || t > A.YEAR) return 'Write a time as 250 ms, 1 s or 2 min'; U.veto = t; });
  for (const i of ['#tonnes', '#depth', '#veto', '#area', '#least', '#from', '#to']) { $(i).addEventListener('focus', e => e.target.select()); $(i).addEventListener('keydown', e => { if (e.key === 'Enter') e.target.blur(); }); }
  drag($('#cloud'), (x, first, y) => $('#cloud').go?.(x, y, first));
  $('#cloud').addEventListener('keydown', e => { const s = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[e.key]; if (s) { e.preventDefault(); const t = +(Math.max(U.veto, LOW) * 1.2 ** s).toPrecision(2); U.veto = t < LOW ? 0 : Math.min(t, A.YEAR); renew(); } });
  $('#mu-list').addEventListener('click', e => { const t = e.target.closest('[data-k]'); if (t) { U.k = t.dataset.k; draw(); address(); } });
  fields();
  return {
    U, draw,
    write(q) { q.set('d', U.medium); q.set('w', mass(U.tonnes).replace(' ', '')); q.set('at', U.site === 'depth' ? U.depth : U.site); q.set('t', U.veto); q.set('by', U.near ? 'near' : +area().toPrecision(3)); if (U.q) q.set('q', U.q); if (U.show === 'energy') { q.set('e', U.win.join('-')); if (U.alone) q.set('beta', 1); } if (U.k) q.set('k', A.plain(U.k)); },
    read(q) {
      start(M[q.get('d')] ? q.get('d') : U.medium); U.tonnes = weighed(q.get('w') || '') || (q.get('d') ? U.tonnes : 2e4);
      const at = q.get('at'); if (SITES.some(s => s[0] === at)) U.site = at; else if (+at >= 0.8 && +at <= 8) { U.site = 'depth'; U.depth = +at; }
      if (+q.get('t') >= 0 && q.get('t')) U.veto = Math.min(+q.get('t'), A.YEAR); const by = q.get('by'); if (by === 'near') U.near = true; else if (+by > 0) { U.near = false; U.area = +by; }
      const e = (q.get('e') || '').split('-').map(Number); U.show = q.has('e') ? 'energy' : 'life'; U.alone = q.has('beta'); if (e.length === 2 && e[0] >= 0 && e[1] > e[0] && e[1] <= 21) U.win = e;
      U.q = Math.max(0, +q.get('q') || 0); U.k = Object.keys(A.DATA.muons[U.medium]).find(k => A.plain(k) === q.get('k')) || FIRST[U.medium]; fields();
    },
  };
};
