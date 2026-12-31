/* Activity: the page. core.js has the calculations; this draws them. */
(function () {
  'use strict';
  // an alloy the PDG's list does not have, in a common composition
  window.ACT_DATA.mat.push(['steel_304', 'Stainless steel 304', 'Fe 69.5 Cr 19 Ni 9.5 Mn 1.95 Co 0.05', 7.9, [['Fe', 0.695], ['Cr', 0.19], ['Ni', 0.095], ['Mn', 0.0195], ['Co', 0.0005]]]);
  const A = window.ACTIVITY(window.ACT_DATA), $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
  const INK = '#1a2333', HUE = ['#c8372d', '#2867c4', '#14865e', '#9a4fb8', '#c07400', '#0f8a9d', '#a03a63', '#5b7a1a'], DAY = 86400;
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])), clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const { num, bq, tidy, pretty } = A, brief = t => tidy(A.time(t)), slug = k => k.replace(/^(\d+)(?:m\d)?(.*)/, '$2-$1');
  // neutrons to choose: name, the parts of its flux, and a flux to begin with
  const SPECTRA = { reactor: ['Reactor', [1, 0.04, 0.15, 0, 0], 1e13], thermal: ['Thermal', [1, 0, 0, 0, 0], 1e12], fission: ['Fission spectrum', [0, 0, 1, 0, 0], 1e12], dt: ['D-T, 14.1 MeV', [0, 0, 0, 1, 0], 1e9], dd: ['D-D, 2.45 MeV', [0, 0, 0, 0, 1], 1e8], own: ['Your own', null, 0] };
  const FLUXES = ['Thermal', 'Epithermal, per unit of ln E', 'Fission spectrum', '14.1 MeV', '2.45 MeV'];
  const START = 'steel_304';
  const S = { view: 'beam', mix: START, sample: null, g: 10, spec: 'reactor', flux: 1e13, own: [1e13, 4e11, 1.5e12, 0, 0], on: DAY, at: 2 * DAY, k: null, made: [], curve: [], hue: {} };
  const sci = f => { if (!f) return '0'; const e = Math.floor(Math.log10(f) + 1e-9); return e < 4 && e > -3 ? String(+f.toPrecision(4)) : `${+(f / 10 ** e).toPrecision(3)}e${e}`; };
  const percent = s => s >= 10 ? Math.round(s) + '%' : s >= 0.1 ? num(s, 2) + '%' : s > 0 ? '<0.1%' : '0%';

  /* ---------- the irradiation ---------- */
  // the time in the beam takes the left part of the axis, the cooling from a second to a thousand years the rest
  const SPLIT = 0.27, T0 = 1, T1 = 1000 * A.YEAR;
  const place = t => t <= S.on ? t / S.on * SPLIT : SPLIT + Math.log(Math.max(1, (t - S.on) / T0)) / Math.log(T1 / T0) * (1 - SPLIT);
  const timeAt = x => x <= SPLIT ? Math.max(0, x) / SPLIT * S.on : S.on + T0 * (T1 / T0) ** ((x - SPLIT) / (1 - SPLIT));
  const fluxes = () => S.spec === 'own' ? S.own : SPECTRA[S.spec][1].map(x => x * S.flux);
  function irradiate() {
    S.made = A.make(S.sample.parts, S.g, fluxes());
    const N = 130; S.curve = Array.from({ length: N + 1 }, (_, i) => { const t = timeAt(i / N); return [t, A.after(S.made, S.on, t)]; });
    const score = {}; for (const [, a] of S.curve) Object.entries(a).filter(x => x[1] > 0).sort((p, q) => q[1] - p[1]).slice(0, 4).forEach(([k], i) => { score[k] = (score[k] || 0) + 4 - i; });
    S.hue = Object.fromEntries(Object.entries(score).sort((p, q) => q[1] - p[1]).slice(0, 8).map(([k], i) => [k, HUE[i]]));
  }
  const when = () => S.at <= S.on ? `after ${brief(S.at)} in the beam` : `${brief(S.at - S.on)} after the beam`;
  let rows = [];
  function drawBeam() {
    const v = $('#curves'), W = v.clientWidth, H = v.clientHeight, now = A.after(S.made, S.on, S.at); rows = Object.entries(now).filter(x => x[1] > 0).sort((a, b) => b[1] - a[1]);
    const sum = rows.reduce((s, x) => s + x[1], 0); if (!S.k || !(now[S.k] > 0)) S.k = S.held && now[S.held] > 0 ? S.held : rows[0]?.[0] || null;
    if (W && H > 100) {
      v.setAttribute('viewBox', `0 0 ${W} ${H}`); const l = 66, B = H - 42, X = t => l + place(t) * (W - l - 14), total = S.curve.map(([, a]) => Object.values(a).reduce((x, y) => x + y, 0)), top = 10 ** Math.ceil(Math.log10(Math.max(...total) || 1)), low = top / 1e10, Y = a => B - Math.log(Math.max(a, low) / low) / Math.log(top / low) * (B - 12), end = X(S.on);
      const path = f => 'M' + S.curve.map(([t, a], i) => { const y = f(a, i); return `${X(t).toFixed(1)},${(y > low ? Y(y) : B + 9).toFixed(1)}`; }).join('L'), keys = [...new Set(S.curve.flatMap(([, a]) => Object.keys(a)))].filter(k => S.curve.some(([, a]) => a[k] > low)), taken = [], marks = [[60, '1 min'], [3600, '1 h'], [DAY, '1 d'], [A.YEAR / 12, '1 mo'], [A.YEAR, '1 y'], [100 * A.YEAR, '100 y']].filter((_, i) => W > 520 || i % 2);
      const label = k => { for (const f of [0.42, 0.55, 0.66, 0.77, 0.88, 0.33, 0.2]) { const i = Math.round(f * 130), y = Y(S.curve[i][1][k] || 0) - 7, x = X(S.curve[i][0]); if (y < B - 24 && y > 20 && !taken.some(u => Math.abs(u[0] - x) < 54 && Math.abs(u[1] - y) < 17)) { taken.push([x, y]); return `<text x="${x}" y="${y}" text-anchor="middle" style="fill:${S.hue[k]};font-weight:800;paint-order:stroke;stroke:#fff;stroke-width:4px">${pretty(k)}</text>`; } } return ''; };
      v.innerHTML = `<rect x="${l}" y="12" width="${end - l}" height="${B - 12}" fill="#ffe9b8"/>` + Array.from({ length: 6 }, (_, i) => top / 100 ** i).map(a => `<path d="M${l},${Y(a)}H${W - 14}" stroke="${INK}" stroke-opacity=".1"/><text x="${l - 7}" y="${Y(a) + 5}" text-anchor="end">${bq(a, 1)}</text>`).join('')
        + `<defs><clipPath id="in"><rect x="${l}" y="12" width="${W - l - 14}" height="${B - 12}"/></clipPath></defs><g clip-path="url(#in)" fill="none">${keys.filter(k => !S.hue[k]).map(k => `<path d="${path(a => a[k] || 0)}" stroke="#bcc4d1"/>`).join('')}<path d="${path((_, i) => total[i])}" stroke="${INK}" stroke-width="2.5" stroke-dasharray="7 4"/>${Object.keys(S.hue).map(k => `<path d="${path(a => a[k] || 0)}" stroke="${S.hue[k]}" stroke-width="${k === S.k ? 4.5 : 2.4}"/>`).join('')}${S.k && !S.hue[S.k] ? `<path d="${path(a => a[S.k] || 0)}" stroke="${INK}" stroke-width="3.5"/>` : ''}</g>${Object.keys(S.hue).map(label).join('')}`
        + `<text x="${l + 8}" y="${B - 9}" style="font-weight:600">Beam on</text><text x="${end + 8}" y="${B - 9}" style="fill:#5a6577;paint-order:stroke;stroke:#fff;stroke-width:4px">Cooling</text><text x="${W - 18}" y="28" text-anchor="end" style="fill:#5a6577">dashed, all together</text><path d="M${l},12V${B}H${W - 14}" fill="none" stroke="${INK}" stroke-width="1.5"/><text x="${(l + end) / 2}" y="${B + 19}" text-anchor="middle">${brief(S.on)}</text>`
        + marks.map(([t, s]) => `<path d="M${X(S.on + t)},${B}v5" stroke="${INK}"/><text x="${X(S.on + t)}" y="${B + 19}" text-anchor="middle">${s}</text>`).join('') + `<path d="M${X(S.at)},12V${B}" stroke="${INK}" stroke-width="2"/><path d="M${X(S.at)},${B}l-7,11h14z" fill="${INK}"/><text x="${W - 14}" y="${H - 4}" text-anchor="end">Time after the beam</text>`;
      v.go = x => { S.at = timeAt(clamp((x - l) / (W - l - 14), 0.002, 1)); S.at = S.at <= S.on ? S.at : S.on + +(S.at - S.on).toPrecision(3); drawBeam(); address(); };
    }
    $('#total').innerHTML = rows.length ? `${bq(sum)}<small>${when()}</small>` : `Nothing is made<small>that is radioactive</small>`;
    const held = document.activeElement?.closest?.('#list') && document.activeElement.dataset.b;
    $('#list').innerHTML = rows.length ? '<thead><tr><th>Nuclide<th>Half-life<th>Activity<th>Share</thead><tbody>' + rows.filter((r, i) => r[1] > sum * 1e-7 && i < 60 || r[0] === S.k).map(([k, a]) => `<tr data-k="${k}" class="${k === S.k ? 'on' : ''}"><td><button type="button" data-b="${k}" aria-pressed="${k === S.k}"><i style="background:${S.hue[k] || '#bcc4d1'}"></i>${pretty(k)}${A.S[k][7] && S.made.some(m => m.k === k) ? ' <span class="warn" title="an isomer is not separated">†</span>' : ''}</button><td>${tidy(A.time(A.half(k)))}<td>${bq(a)}<td>${percent(a / sum * 100)}`).join('') : '';
    if (held) $(`#list [data-b="${held}"]`)?.focus({ preventScroll: true });
    drawOne(now); limits();
  }
  function drawOne(now) {
    const k = S.k, box = $('#one'); if (!k) { box.innerHTML = ''; return; }
    const m = S.made.find(x => x.k === k), up = !m && S.made.find(x => x.k !== k && A.net([x.k]).includes(k)), rays = A.photons(k), iso = m && A.S[k][7];
    box.innerHTML = `<h2>${pretty(k)}<span>${`<a href="../nuclide/${slug(k)}">Nuclide page</a>`}<a href="../detector-response/#s=${A.plain(k)}">In a detector</a></span></h2><p>${m ? 'Made by ' + m.ways.filter(w => w[2] > 0.005 * m.rate).slice(0, 3).map(w => `${pretty(w[0])}${w[1]} ${num(w[2] / m.rate * 100, 2)}%`).join(', ') : up ? `From the decay of ${pretty(up.k)}` : ''}</p>${iso ? `<p class="warn">† Its isomer ${pretty(iso[0])} lives ${tidy(A.time(iso[1]))} and is not separated.</p>` : ''}`
      + (rays.length ? `<table>${rays.slice(0, 5).map(([E, I]) => `<tr><td>γ ${+E.toFixed(1)} keV<td>${num(I)}%<td>${num(now[k] * I / 100)} /s`).join('')}</table>` : '<p>No γ rays.</p>');
  }
  function limits() {
    const l = A.limits(S.sample.parts, fluxes(), S.on), out = [];
    if (l.used[0] > 0.01) out.push(`${num(l.used[0] * 100, 2)}% of ${pretty(l.used[1])} would be used up, which is left out.`);
    if (l.halves < 2 && fluxes()[0]) out.push(`Thermal neutrons are halved by ${num(l.halves, 2)} g/cm²${S.sample.density ? ` or ${num(10 * l.halves / S.sample.density, 2)} mm` : ''}. Thicker samples get less.`);
    const all = S.made.reduce((a, m) => a + m.rate, 0), lost = S.made.filter(m => A.S[m.k][7] && A.S[m.k][7][1] > A.half(m.k) && m.rate > 0.01 * all).map(m => pretty(A.S[m.k][7][0])); if (lost.length) out.push(`${lost.join(' and ')} may be made as well and ${lost.length > 1 ? 'are' : 'is'} missing here.`);
    if (l.fissile) out.push('Fission is left out.');
    $('#limits').textContent = out.join(' ');
  }

  /* ---------- the parts of a detector ---------- */
  const COLS = [['U', '#4f8a10', 'U'], ['Ra', '#8bb84a', '²²⁶Ra'], ['Th', '#d9640b', 'Th'], ['K', '#7446b0', 'K'], ['X', '#1b74b8', '']];
  const EXAMPLE = [['Copper shield', 2000, 1, '', 1, 1, 0.01], ['Steel vessel', 800, 200, '', 300, 60, 8], ['Teflon', 60, 5, '', 5, 3, 0], ['Glass of light sensors', 12, 40000, '', 60000, 60000, 0], ['Cables', 4, 800, 30, 1200, 9000, 0.5]];
  const P = { rows: EXAMPLE.map(r => r.slice()), unit: 'ppt', other: '60Co', win: [2000, 2700] };
  const plainNum = x => x === '' ? '' : String(+(+x).toPrecision(5));
  // mBq/kg of a part by kind; without its own value radium goes with uranium
  function levels(r) { const f = P.unit === 'ppt' ? A.UNIT : { U: 1, Th: 1, K: 1 }, U = (+r[2] || 0) * f.U; return { U, Ra: r[3] === '' ? U : +r[3], Th: (+r[4] || 0) * f.Th, K: (+r[5] || 0) * f.K, X: +r[6] || 0 }; }
  function drawTable() {
    const u = P.unit === 'ppt' ? ['ppt', 'ppt', 'ppb'] : ['mBq/kg of ²³⁸U', 'mBq/kg of ²³²Th', 'mBq/kg of ⁴⁰K'], th = (c, t, s) => `<th style="color:${c}">${t}<small>${s}</small>`;
    $('#table thead').innerHTML = `<tr><th>Part<small>${P.example === false ? '&nbsp;' : 'example values'}</small><th>Mass<small>kg</small>${th(COLS[0][1], 'U', u[0])}${th('#5d8a1d', '²²⁶Ra', 'mBq/kg, if known')}${th(COLS[2][1], 'Th', u[1])}${th(COLS[3][1], 'K', u[2])}<th><select id="other" aria-label="Another nuclide">${A.DATA.others.map(k => `<option value="${k}" ${k === P.other ? 'selected' : ''}>${pretty(k)}</option>`).join('')}</select><small>mBq/kg</small><th>`;
    $('#table tbody').innerHTML = P.rows.map((r, i) => `<tr>${r.map((x, j) => `<td><input data-i="${i}" data-j="${j}" ${j ? 'type="number" min="0" step="any"' : 'maxlength="40"'} ${j === 3 ? 'placeholder="as U"' : ''} value="${esc(j ? plainNum(x) : x)}" aria-label="${['Part', 'Mass in kg', 'Uranium', 'Radium-226 in mBq per kg', 'Thorium', 'Potassium', 'The other nuclide in mBq per kg'][j]}, row ${i + 1}">`).join('')}<td><button type="button" data-x="${i}" aria-label="Remove ${esc(r[0])}">×</button>`).join('');
    $$('#units button').forEach(b => b.setAttribute('aria-pressed', b.dataset.u === P.unit));
    $('#key').innerHTML = [['#4f8a10', 'U above radium'], ['#8bb84a', 'below'], ['#d9640b', 'Th chain'], ['#7446b0', '⁴⁰K'], ['#1b74b8', pretty(P.other)]].map(([c, t]) => `<span><i style="background:${c}"></i>${t}</span>`).join('');
  }
  let edge = 0;
  function drawParts() {
    const kinds = A.kinds(P.other), day = 86.4, amount = {}, parts = P.rows.map(r => { const a = levels(r), o = {}; for (const [q] of COLS) { o[q] = (+r[1] || 0) * a[q] * day; amount[q] = (amount[q] || 0) + o[q]; } return o; });      // decays of the head a day
    const inside = Object.fromEntries(COLS.map(([q]) => [q, kinds[q].rays.reduce((t, x) => t + (x.E >= P.win[0] && x.E <= P.win[1] ? x.per : 0), 0)])), shares = parts.map(o => COLS.map(([q]) => o[q] * inside[q])), sums = shares.map(s => s.reduce((a, b) => a + b, 0)), all = sums.reduce((a, b) => a + b, 0), most = Math.max(...sums, 1e-300), decays = COLS.reduce((t, [q]) => t + (amount[q] || 0) * kinds[q].decays, 0);
    $('#say').innerHTML = `<b>${num(all)}</b> γ rays a day from ${Math.round(P.win[0])} to ${Math.round(P.win[1])} keV, with ${num(decays)} decays a day in all`;
    $('#bars').innerHTML = P.rows.map((r, i) => { const s = all ? sums[i] / all * 100 : 0; return `<span title="${esc(r[0])}">${esc(r[0]) || '&nbsp;'}</span><i>${shares[i].map((x, j) => `<b style="width:${x / most * 100}%;background:${COLS[j][1]}"></b>`).join('')}</i><strong>${percent(s)}</strong>`; }).join('');
    const v = $('#lines'), W = v.clientWidth, H = v.clientHeight; if (!W || H < 90) return; v.setAttribute('viewBox', `0 0 ${W} ${H}`);
    const lines = COLS.flatMap(([q, c]) => kinds[q].rays.map(x => ({ c, k: x.k, E: x.E, n: x.per * (amount[q] || 0) }))).filter(x => x.n > 0 && x.E <= 3000).sort((a, b) => b.n - a.n), top = lines.length ? lines[0].n * 3 : 1, low = top / 3e4, l = 66, B = H - 40, X = e => l + e / 3000 * (W - l - 12), Y = n => B - Math.log(Math.max(n, low) / low) / Math.log(top / low) * (B - 18), used = [], tens = []; for (let e = Math.ceil(Math.log10(low)); e <= Math.log10(top); e++) tens.push(e);
    const label = x => { const t = `${pretty(x.k)} ${Math.round(x.E)}`, w = t.length * 7.3, a = clamp(X(x.E) - w / 2, l + 2, W - w - 4), y = Y(x.n) - 5; if (used.length > 24 || used.some(u => a < u[0] + u[2] + 5 && u[0] < a + w + 5 && Math.abs(u[1] - y) < 17) || lines.some(o => o !== x && o.n >= x.n * 0.9 && X(o.E) > a - 1 && X(o.E) < a + w + 1 && Y(o.n) < y + 2)) return ''; used.push([a, y, w]); return `<text x="${a}" y="${y}" style="fill:${x.c === '#8bb84a' ? '#5d8a1d' : x.c};font-weight:600">${t}</text>`; };
    v.innerHTML = `<rect x="${X(P.win[0])}" y="8" width="${X(P.win[1]) - X(P.win[0])}" height="${B - 8}" fill="#fff1c4"/>${tens.map(e => `<path d="M${l},${Y(10 ** e)}H${W - 12}" stroke="${INK}" stroke-opacity=".1"/><text x="${l - 7}" y="${Y(10 ** e) + 5}" text-anchor="end">${num(10 ** e, 1)}</text>`).join('')}${lines.filter(x => x.n > low).map(x => `<path d="M${X(x.E).toFixed(1)},${B}V${Y(x.n).toFixed(1)}" stroke="${x.c}" stroke-width="2.2"/>`).join('')}${lines.slice(0, 70).map(label).join('')}`
      + P.win.map(e => `<path d="M${X(e)},8V${B}" stroke="${INK}" stroke-width="2"/><rect x="${X(e) - 5}" y="${B / 2 - 16}" width="10" height="32" rx="4" fill="${INK}"/>`).join('') + `<path d="M${l},8V${B}H${W - 12}" fill="none" stroke="${INK}" stroke-width="1.5"/>${[0, 500, 1000, 1500, 2000, 2500, 3000].map(e => `<path d="M${X(e)},${B}v5" stroke="${INK}"/><text x="${clamp(X(e), 0, W - 26)}" y="${B + 19}" text-anchor="middle">${e}</text>`).join('')}<text x="${W - 12}" y="${H - 3}" text-anchor="end">γ energy, keV</text><text x="${l + 8}" y="20">γ rays a day</text>`;
    v.at = x => clamp(Math.round((x - l) / (W - l - 12) * 3000), 0, 3000);
  }

  /* ---------- the state in the address, and the parts kept in the browser ---------- */
  function draw() { $('#bar').hidden = $('#beam').hidden = S.view !== 'beam'; $('#parts').hidden = S.view !== 'parts'; $('#mu-bar').hidden = $('#muons').hidden = S.view !== 'muons'; for (const b of $$('#views button')) b.setAttribute('aria-pressed', b.dataset.v === S.view); if (S.view === 'beam') drawBeam(); else if (S.view === 'muons') muons.draw(); else { drawTable(); drawParts(); } address(); }
  const again = () => S.view === 'beam' ? drawBeam() : S.view === 'muons' ? muons.draw() : drawParts();
  function address() {
    const q = new URLSearchParams();
    if (S.view === 'parts') { q.set('v', 'parts'); q.set('u', P.unit); q.set('x', P.other); q.set('w', P.win.join('-')); q.set('p', P.rows.map(r => r.map((x, i) => i ? plainNum(x) : x.replace(/[,;]/g, ' ')).join(',')).join(';')); }
    else if (S.view === 'muons') { q.set('v', 'muons'); muons.write(q); }
    else { q.set('m', S.mix); q.set('g', S.g); q.set('f', S.spec === 'own' ? S.own.map(sci).join(',') : S.spec); if (S.spec !== 'own') q.set('n', sci(S.flux)); q.set('on', S.on); q.set('t', +(S.at - S.on).toPrecision(4)); if (S.held) q.set('k', A.plain(S.held)); }
    history.replaceState(null, '', '#' + q);
  }
  const KEEP = 'activity-parts', keep = () => { P.example = false; try { localStorage.setItem(KEEP, JSON.stringify({ rows: P.rows, unit: P.unit, other: P.other })); } catch { /* without a store they last as long as the page */ } };
  const row = r => Array.isArray(r) && r.length === 7 ? [String(r[0]).slice(0, 40), ...r.slice(1).map((x, i) => x === '' || !(+x >= 0) ? (i === 2 ? '' : 0) : +x)] : null;
  function take(rows, unit, other) { const R = (rows || []).map(row).filter(Boolean).slice(0, 40); if (!R.length) return false; P.rows = R; P.unit = unit === 'bq' ? 'bq' : 'ppt'; if (A.DATA.others.includes(other)) P.other = other; return true; }

  /* ---------- the controls ---------- */
  const say = (text, el) => { $('#note').textContent = text; for (const i of ['#mix', '#flux', '#on']) $(i).toggleAttribute('aria-invalid', false); if (text && el) $(el).setAttribute('aria-invalid', 'true'); };
  function fields() { $('#mix').value = S.sample.name; $('#grams').value = S.g; $('#spec').value = S.spec; $('#flux').value = sci(S.flux); $('#on').value = brief(S.on); $('#one-flux').hidden = S.spec === 'own'; $('#own-flux').hidden = S.spec !== 'own'; $$('#own-f input').forEach((e, i) => { e.value = sci(S.own[i]); }); }
  const renew = () => { say(''); irradiate(); fields(); draw(); };
  function choose(text) { const s = A.sample(text); if (!s) { say('Write a material, a formula as Gd2O3, or elements by mass as Fe 70 Cr 30', '#mix'); return false; } S.mix = A.by[text.trim().toLowerCase()]?.[0] || text.trim(); S.sample = s; S.k = null; return true; }
  $('#spec').innerHTML = Object.entries(SPECTRA).map(([k, s]) => `<option value="${k}">${s[0]}</option>`).join(''); $('#own-f').innerHTML = FLUXES.map((t, i) => `<label for="own${i}">${t}</label><input id="own${i}" data-i="${i}" autocomplete="off" spellcheck="false">`).join('');
  $('#grams').addEventListener('change', e => { if (+e.target.value > 0) S.g = +e.target.value; renew(); });
  $('#spec').addEventListener('change', e => { if (e.target.value === 'own' && S.spec !== 'own') S.own = fluxes().slice(); S.spec = e.target.value; if (S.spec !== 'own') S.flux = SPECTRA[S.spec][2]; renew(); if (S.spec === 'own') $('#own').showPopover?.(); });
  $('#flux').addEventListener('change', e => { const v = +e.target.value; if (v > 0 && v < 1e20) { S.flux = v; renew(); } else say('Write a flux as 1e13', '#flux'); });
  $('#own-f').addEventListener('change', e => { const v = +e.target.value; if (v >= 0 && v < 1e20 && e.target.value !== '') S.own = S.own.map((x, i) => i === +e.target.dataset.i ? v : x); renew(); });
  $('#on').addEventListener('change', e => { const t = A.typed(e.target.value); if (!(t > 0) || t > 1000 * A.YEAR) return say('Write a time as 6 h, 3 d or 1 y', '#on'); const cooled = S.at - S.on, part = S.at / S.on; S.on = t; S.at = cooled > 0 ? t + cooled : part * t; renew(); });
  for (const i of ['#grams', '#flux', '#on']) { $(i).addEventListener('focus', e => e.target.select()); $(i).addEventListener('keydown', e => { if (e.key === 'Enter') e.target.blur(); }); }
  // materials by the letters typed, in a list under the field
  { const el = $('#mix'), box = $('#l-mix'); let was = '', on = -1; const LIST = A.DATA.mat.map(m => [m[1], m[2], `${m[1]} ${m[2]} ${m[0].replace(/_/g, ' ')}`.toLowerCase()]);
    const shut = () => { box.hidden = true; on = -1; el.setAttribute('aria-expanded', 'false'); el.removeAttribute('aria-activedescendant'); }, mark = i => { const all = [...box.children]; on = (i + all.length) % all.length; all.forEach((o, j) => o.setAttribute('aria-selected', j === on)); all[on].scrollIntoView({ block: 'nearest' }); el.setAttribute('aria-activedescendant', all[on].id); }, pick = o => { el.value = o.dataset.n; shut(); el.blur(); };
    el.addEventListener('focus', () => { was = el.value; el.select(); });
    el.addEventListener('input', () => { shut(); const t = el.value.trim().toLowerCase(); if (!t || /\d/.test(t)) return; const L = LIST.map(m => [m[0].toLowerCase().startsWith(t) || m[1].toLowerCase() === t ? 0 : m[2].split(' ').some(w => w.startsWith(t)) ? 1 : 9, m]).filter(x => x[0] < 9).sort((x, y) => x[0] - y[0] || x[1][0].length - y[1][0].length).slice(0, 40); if (!L.length) return;
      box.innerHTML = L.map(([, m], i) => `<li id="l-mix-${i}" role="option" aria-selected="false" data-n="${esc(m[0])}"><b>${esc(m[0])}</b><span>${esc(m[1])}</span></li>`).join(''); box.hidden = false; box.scrollTop = 0; el.setAttribute('aria-expanded', 'true'); });
    el.addEventListener('keydown', e => { const open = !box.hidden, step = { ArrowDown: 1, ArrowUp: -1 }[e.key]; if (open && step) { e.preventDefault(); mark(on < 0 && step < 0 ? -1 : on + step); } else if (e.key === 'Enter') { if (open && on >= 0) pick(box.children[on]); else el.blur(); } else if (e.key === 'Escape') { if (open) shut(); else { el.value = was; el.blur(); } } });
    el.addEventListener('blur', () => { shut(); if (el.value !== was) { was = el.value; if (choose(el.value)) { S.held = null; renew(); } } });
    box.addEventListener('mousedown', e => e.preventDefault()); box.addEventListener('click', e => { const o = e.target.closest('[role=option]'); if (o) pick(o); }); }

  const drag = (el, f) => { const go = (e, start) => { const b = el.getBoundingClientRect(); f(e.clientX - b.left, start, e.clientY - b.top); }; el.addEventListener('pointerdown', e => { if (e.button) return; el.setPointerCapture(e.pointerId); go(e, true); }); let next = 0; el.addEventListener('pointermove', e => { if (el.hasPointerCapture(e.pointerId)) { cancelAnimationFrame(next); next = requestAnimationFrame(() => go(e, false)); } }); };
  const muons = window.MUONS(A, { INK, HUE, clamp, esc, slug, drag, address });
  drag($('#curves'), x => $('#curves').go?.(x));
  $('#curves').addEventListener('keydown', e => { const s = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[e.key]; if (s) { e.preventDefault(); S.at = timeAt(clamp(place(S.at) + s * 0.01, 0.002, 1)); drawBeam(); address(); } });
  $('#list').addEventListener('click', e => { const t = e.target.closest('[data-k]'); if (t) { S.k = S.held = t.dataset.k; drawBeam(); address(); } });
  drag($('#lines'), (x, start) => { const v = $('#lines'); if (!v.at) return; const e = v.at(x); if (start) edge = Math.abs(e - P.win[0]) < Math.abs(e - P.win[1]) ? 0 : 1; P.win[edge] = e; if (P.win[0] > P.win[1]) { P.win.reverse(); edge = 1 - edge; } drawParts(); address(); });
  $('#table').addEventListener('change', e => { if (e.target.id === 'other') P.other = e.target.value; else { const { i, j } = e.target.dataset; P.rows[i][j] = +j === 0 ? e.target.value : +j === 3 && e.target.value === '' ? '' : Math.max(0, +e.target.value || 0); } keep(); if (e.target.id === 'other') drawTable(); drawParts(); address(); });
  $('#table').addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.dataset.j) { const next = $(`#table [data-i="${+e.target.dataset.i + 1}"][data-j="${e.target.dataset.j}"]`); e.target.blur(); next?.focus(); next?.select(); } });
  $('#table').addEventListener('click', e => { const b = e.target.closest('[data-x]'); if (b) { P.rows.splice(+b.dataset.x, 1); keep(); draw(); } });
  $('#add').addEventListener('click', () => { P.rows.push(['New part', 1, 0, '', 0, 0, 0]); keep(); draw(); const el = $$('#table [data-j="0"]').at(-1); el.focus(); el.select(); });
  $('#units').addEventListener('click', e => { const u = e.target.closest('button')?.dataset.u; if (!u || u === P.unit) return; const f = u === 'bq' ? 1 : -1; for (const r of P.rows) for (const [j, q] of [[2, 'U'], [4, 'Th'], [5, 'K']]) r[j] = +((+r[j] || 0) * A.UNIT[q] ** f).toPrecision(6); P.unit = u; if (P.example === false) keep(); draw(); });
  $('#views').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { S.view = b.dataset.v; draw(); } });

  function open() {
    const q = new URLSearchParams(location.hash.slice(1)), f = q.get('f') || 'reactor', at = (k, or) => { const v = parseFloat(q.get(k)); return v >= 0 && isFinite(v) ? v : or; };
    S.view = ['parts', 'muons'].includes(q.get('v')) ? q.get('v') : 'beam'; if (S.view === 'muons') muons.read(q); if (!choose(q.get('m') || START)) { choose(START); say(`No sample “${q.get('m')}”`, '#mix'); }
    S.g = at('g', 10) || 10; S.on = clamp(at('on', DAY) || DAY, 1e-3, 1000 * A.YEAR); const cool = parseFloat(q.get('t')); S.at = isFinite(cool) && S.on + cool > 0 ? S.on + cool : S.on + DAY;
    if (f.includes(',')) { S.spec = 'own'; S.own = [0, 1, 2, 3, 4].map(i => { const v = +f.split(',')[i]; return v >= 0 && v < 1e20 ? v : 0; }); } else { S.spec = SPECTRA[f] && f !== 'own' ? f : 'reactor'; S.flux = at('n', SPECTRA[S.spec][2]) || SPECTRA[S.spec][2]; }
    S.held = (k => k && Object.keys(A.S).find(x => A.plain(x) === k))(q.get('k')) || null; S.k = S.held;
    let kept = null; try { kept = JSON.parse(localStorage.getItem(KEEP)); } catch { /* nothing kept */ }
    if (q.get('p')) { if (take(q.get('p').split(';').map(r => r.split(',')), q.get('u'), q.get('x'))) P.example = JSON.stringify(P.rows) === JSON.stringify(EXAMPLE) ? undefined : false; } else if (kept && take(kept.rows, kept.unit, kept.other)) P.example = false;
    const w = (q.get('w') || '').split('-').map(Number); if (w.length === 2 && w[0] >= 0 && w[1] > w[0] && w[1] <= 3000) P.win = w;
    const note = $('#note').textContent; irradiate(); fields(); draw(); if (note) say(note, '#mix');
  }
  let sized = 0; addEventListener('resize', () => { cancelAnimationFrame(sized); sized = requestAnimationFrame(again); });
  addEventListener('hashchange', open);
  window.ACTIVITY_APP = { S, P, A, U: muons.U };
  open(); document.fonts?.ready.then(again);
})();
