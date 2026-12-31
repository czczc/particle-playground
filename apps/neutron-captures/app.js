/* Neutron Captures: the page. core.js and the two cores of Capture Skyline have the calculations; this draws them. */
(function () {
  'use strict';
  // the same alloy as in Activity, in a common composition
  const steel = ['steel_304', 'Stainless steel 304', 'Fe 69.5 Cr 19 Ni 9.5 Mn 1.95 Co 0.05', 7.9, [['Fe', 0.695], ['Cr', 0.19], ['Ni', 0.095], ['Mn', 0.0195], ['Co', 0.0005]]];
  const K = window.CAPTURES, { C, sup, fmtTok } = window.CORE, { load } = window.CASCADE, { num, scheme } = K, $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
  const INK = '#1a2333', MARK = '#c4006a', GREY = '#8b95a5', HUE = ['#1f6fb8', '#d1541f', '#1d8a5b', '#8a45b0', '#b98600', '#0f8f9f', '#b03060', '#667a1a'];
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])), clamp = (x, a, b) => Math.max(a, Math.min(b, x)), element = t => C.el[t.z][1];
  K.MATERIALS.push(steel); K.add(steel); const { MEDIA, HOSTS, suits, spec } = window.SUMMED, titled = id => K.MATERIALS.find(m => m[0] === id)[1];
  const START = 'argon_liquid', S = { v: 'bench', sample: null, r: null, sel: null, only: null, tol: 2, host: null, elements: null, zoom: null, home: null, as: 'lines', lin: { lines: false, sum: true }, det: null, own: false, tab: 'list', path: null, cut: null };
  const marks = { lines: null, sum: null }; Object.defineProperty(S, 'peaks', { get: () => marks[S.as] || [], set: p => { marks[S.as] = p; } });
  let hue = {};
  const color = t => hue[t.id] || GREY, same = (a, b) => a && b && a.d === b.d && a.j === b.j;

  // what is drawn: the lines of the sample, or those of an isotope by itself, asked for or where they do not count per capture
  const alone = {}, seen = () => { const t = S.only && K.target[S.only]; return t && (S.own || !t.counts) && !S.r.relative ? alone[t.id] ??= K.lines({ one: t }) : S.r; };

  /* ---------- the spectrum ---------- */
  const reachOf = () => Math.min(12000, Math.ceil(Math.max(...seen().lines.filter(l => l.I > seen().lines[0].I * 5e-4).map(l => l.E), 500) * 1.03 / 250) * 250);
  // a scale from the axis up: linear to a round number, or four decades
  function upright(most, T, B) {
    if (!S.lin[S.as]) { const top = 10 ** Math.ceil(Math.log10(most * 1.25)), low = top / 1e4; return { low, Y: n => B - Math.log(Math.max(n, low) / low) / Math.log(top / low) * (B - T), ticks: [0, 1, 2, 3, 4].map(i => low * 10 ** i) }; }
    const raw = most * 1.15 / 5, p = 10 ** Math.floor(Math.log10(raw)), step = [1, 2, 2.5, 5, 10].find(s => s * p >= raw) * p, top = Math.ceil(most * 1.1 / step) * step; return { low: 0, Y: n => B - Math.min(1.02, n / top) * (B - T), ticks: Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step) };
  }
  const written = n => n === 0 ? '0' : n >= 1 ? (+n.toPrecision(3)).toLocaleString('en') : String(+n.toPrecision(2));
  const stepOf = (x0, x1, W) => [10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000, 5000].find(s => (x1 - x0) / s <= Math.min(12, (W - 72) / 54));
  const below_ = (x0, x1, X, B, W, H, l, R, T, words, left) => { const step = stepOf(x0, x1, W); return `<path d="M${l},${T}V${B}H${W - R}" fill="none" stroke="${INK}" stroke-width="1.5"/>${Array.from({ length: Math.floor(x1 / step) - Math.ceil(x0 / step) + 1 }, (_, i) => (Math.ceil(x0 / step) + i) * step).map(e => `<path d="M${X(e)},${B}v5" stroke="${INK}"/><text x="${Math.min(X(e), W - 22)}" y="${B + 19}" text-anchor="middle">${e}</text>`).join('')}<text x="${W - R}" y="${H - 3}" text-anchor="end">${words}</text><text x="${l + 6}" y="${T - 4}">${left}</text><rect class="band" y="${T}" height="${B - T}" fill="${HUE[0]}" fill-opacity=".14" hidden/>`; };
  let shown = [];
  const spectrum = () => S.as === 'sum' ? summed() : lines();
  function lines() {
    const v = $('#lines'), W = v.clientWidth, H = v.clientHeight, now = seen(), L = now.lines; if (!W || H < 80) return;
    v.setAttribute('viewBox', `0 0 ${W} ${H}`); if (!L.length) { shown = []; v.innerHTML = `<text x="60" y="40">No γ rays are listed for ${S.only ? K.target[S.only].name : 'this target'}.</text>`; return; }
    const l = 58, R = 14, T = 17, B = H - 40, [x0, x1] = S.zoom || [0, reachOf()], there = L.filter(q => q.E >= x0 && q.E <= x1), more = K.unlisted(now, S.only), most = Math.max(...(there.length ? there : L).map(q => q.I), ...(more ? more.bins.filter((_, i) => (i + 1) * more.step > x0 && i * more.step < x1) : [])), X = e => l + (e - x0) / (x1 - x0) * (W - l - R), { low, Y, ticks } = upright(most, T, B);
    shown = there.filter(q => q.I > low).map(q => ({ q, x: X(q.E), y: Y(q.I) }));
    const by = new Map(); for (const s of shown) { const t = s.q.t.id; by.set(t, (by.get(t) || '') + `M${s.x.toFixed(1)},${B}V${s.y.toFixed(1)}`); }
    const used = [], dim = t => S.only && S.only !== t, pick = shown.find(s => same(s.q, S.sel));
    const label = s => { const t = `${s.q.t.name} ${Math.round(s.q.E)}`, w = t.length * 7.3, a = clamp(s.x - w / 2, l + 2, W - w - 4), on = same(s.q, S.sel), y = on ? Math.max(s.y - 5, T + 12) : s.y - 5; if (y < T + 8 || !on && (used.length > 34 || shown.some(o => o !== s && o.q.I > s.q.I && o.x > a - 1 && o.x < a + w + 1 && o.y < y + 2)) || used.some(u => a < u[0] + u[2] + 4 && u[0] < a + w + 4 && Math.abs(u[1] - y) < 16)) return ''; used.push([a, y, w]); return `<text x="${a}" y="${y}" style="fill:${color(s.q.t)};font-weight:${on ? 800 : 600};paint-order:stroke;stroke:#fff;stroke-width:3px">${t}</text>`; };
    const named = shown.slice(0, 160).filter(s => !dim(s.q.t.id) && !same(s.q, S.sel) && s.y < B - 5);
    let area = '', tag = '';
    if (more) {
      const steps = more.bins.map((n, i) => [i * more.step, (i + 1) * more.step, n]).filter(([a, b]) => b > x0 && a < x1), d = steps.map(([a, b, n]) => `${X(Math.max(a, x0)).toFixed(1)},${Y(n).toFixed(1)}H${X(Math.min(b, x1)).toFixed(1)}`);
      if (d.length) { area = `<path d="M${d.join('V').replace(/V[\d.-]+,/g, 'V')}V${B}H${X(Math.max(steps[0][0], x0)).toFixed(1)}Z" fill="#5a6577" fill-opacity=".17"/><path d="M${d.join('V').replace(/V[\d.-]+,/g, 'V')}" fill="none" stroke="#5a6577" stroke-width="1.5" stroke-dasharray="6 3"/>`;
        const words = 'Not listed, by a model, per 100 keV', w = words.length * 6.9, at = steps.find(q => q[0] >= x0 + (x1 - x0) * 0.32) || steps.at(-1), tx = clamp(X(at[0]), l + 6, W - w - 6), high = Math.max(...steps.filter(q => X(q[1]) > tx && X(q[0]) < tx + w).map(q => q[2])), y = Math.max(T + 12, Y(high) - 9); used.push([tx, y, w]); tag = `<text x="${tx}" y="${y}" style="fill:#445064;font-weight:600;paint-order:stroke;stroke:#fff;stroke-width:3px">${words}</text>`; }
    }
    v.innerHTML = area + ticks.map(n => `<path d="M${l},${Y(n)}H${W - R}" stroke="${INK}" stroke-opacity=".1"/><text x="${l - 7}" y="${Y(n) + 5}" text-anchor="end">${written(n)}</text>`).join('') + S.peaks.filter(e => e >= x0 && e <= x1).map(e => `<path d="M${X(e)},${T}V${B}" stroke="${MARK}" stroke-dasharray="4 3" stroke-width="1.5"/>`).join('')
      + [...by].reverse().map(([t, d]) => `<path d="${d}" stroke="${color(K.target[t])}" stroke-width="1.7" ${dim(t) ? 'stroke-opacity=".15"' : ''}/>`).join('') + (pick ? `<path d="M${pick.x},${B}V${pick.y}" stroke="${color(pick.q.t)}" stroke-width="5.5"/>` : '') + tag + (pick ? label(pick) : '') + named.map(label).join('')
      + below_(x0, x1, X, B, W, H, l, R, T, 'γ energy, keV', now.relative ? `Relative to the strongest${S.only ? ` of ${K.target[S.only].name}` : ''}, %` : `γ rays per 100 captures${now !== S.r ? ` in ${K.target[S.only].name}` : ''}`);
    v.E = x => clamp(x0 + (x - l) / (W - l - R) * (x1 - x0), x0, x1); v.box = [l, W - R];
  }

  /* ---------- whole captures in a detector ---------- */
  let X_ = null, run = null, token = 0;                      // Detector Response's transport, loaded when it is first asked for
  async function transport() {
    if (window.RESPONSE) return window.RESPONSE;
    const { ask, scripts } = await import('../static/app-data.js'); window.NIM_INDEX ??= await ask('../api/neutron-in-matter/index', $('#wait'), 'the photon cross sections'); $('#wait').textContent = '';
    await scripts('../neutron-in-matter/core.js', '../shielding/core.js', '../detector-response/core.js'); return window.RESPONSE;
  }
  const loading = () => X_ ??= transport().catch(e => { X_ = null; throw e; }), events = async id => { const a = await fetch('../api/neutron-captures/events/' + id, { signal: AbortSignal.timeout(30000) }); if (!a.ok) throw new Error(a.status); return a.json(); };
  const rowsSeen = () => S.r.rows.filter(r => !S.only || r.t.id === S.only).map(r => S.only ? { ...r, share: 1 } : r);
  const FEW = 3000, MANY = 40000;
  function summed() {
    shown = []; const v = $('#lines'), W = v.clientWidth, H = v.clientHeight; if (!W || H < 80) return; const key = [S.sample.key, S.only, S.det.id, S.det.size, S.det.sigma].join('|');
    if (run?.key !== key) { const me = ++token; run = { key }; v.setAttribute('viewBox', `0 0 ${W} ${H}`); v.innerHTML = '<text x="60" y="40">Following captures through the detector…</text>'; v.E = null;
      loading().then(X => window.SUMMED.setup(X, rowsSeen(), S.det, events)).then(r => { if (me !== token) return; run = Object.assign(r, { key }); who(); go(me); }).catch(() => { if (me !== token) return; run = null; if (S.as === 'sum') v.innerHTML = '<text x="60" y="40">The detector could not be loaded. Try again.</text>'; });
      return; }
    if (run.hist) peaks(v, W, H);
  }
  function go(me) {                                          // some thousand captures at once, the rest while the page stays quick
    let last = 0; const on = now => { if (me !== token || S.as !== 'sum' || S.v !== 'bench') { if (me === token) run = null; return; } const stop = performance.now() + 22; do run.run(60); while (performance.now() < stop && run.n < MANY); if (run.n >= FEW && now - last > 350 || run.n >= MANY || !run.rows.length) { last = now; peaks(); } if (run.n < MANY && run.rows.length) requestAnimationFrame(on); };
    requestAnimationFrame(on);
  }
  function peaks(v = $('#lines'), W = v.clientWidth, H = v.clientHeight) {
    v.setAttribute('viewBox', `0 0 ${W} ${H}`); if (!run.rows.length) { v.innerHTML = '<text x="60" y="40">No γ rays are listed for this target.</text>'; return; }
    const water = run.water, l = 58, R = 14, T = W > 560 ? 17 : 36, B = H - 40, full = Math.max(...run.rows.filter(r => r.share > 0.004).map(r => r.t.use[0].sn)) , [x0, x1] = S.zoom || [0, Math.ceil(full * (1 + (water ? 0 : 4) * S.det.sigma / 100 / Math.sqrt(full / 1000)) * 1.03 / 100) * 100], N = Math.max(120, Math.min(900, Math.round((W - l - R) / 1.5))), at = Array.from({ length: N + 1 }, (_, i) => (x0 + (x1 - x0) * i / N) / 1000);
    const curves = run.rows.map((r, i) => ({ r, f: run.seen(i, at, 0.1) })), all = at.map((_, j) => curves.reduce((a, c) => a + c.f[j], 0)), most = Math.max(...all, 1e-6), X = e => l + (e - x0) / (x1 - x0) * (W - l - R), { low, Y, ticks } = upright(most, T, B), path = f => 'M' + f.map((n, j) => `${X(1000 * at[j]).toFixed(1)},${Math.max(T - 4, Math.min(B, Y(Math.max(n, low)))).toFixed(1)}`).join('L');
    const used = [], named = curves.filter(c => c.r.share > 0.004).slice(0, 8).map(c => { const j = c.f.indexOf(Math.max(...c.f.map((n, k) => 1000 * at[k] > (water ? 0.2 : 0.9) * c.r.t.use[0].sn ? n : 0))), x = clamp(X(1000 * at[Math.max(0, j)]), l + 30, W - 40); let y = Math.max(T + 12, Y(Math.max(c.f[Math.max(0, j)], low)) - 8); if (c.f[Math.max(0, j)] <= low || !c.f[Math.max(0, j)]) return ''; while (used.some(u => Math.abs(u[0] - x) < 58 && Math.abs(u[1] - y) < 16)) y -= 16; if (y < T + 8) return ''; used.push([x, y]); return `<text x="${x}" y="${y}" text-anchor="middle" style="fill:${color(c.r.t)};font-weight:700;paint-order:stroke;stroke:#fff;stroke-width:3px">${c.r.t.name}</text>`; }).join('');
    v.innerHTML = `<path d="${path(all)}L${X(x1)},${B}L${X(x0)},${B}Z" fill="#5a6577" fill-opacity=".13"/>` + ticks.map(n => `<path d="M${l},${Y(n)}H${W - R}" stroke="${INK}" stroke-opacity=".1"/><text x="${l - 7}" y="${Y(n) + 5}" text-anchor="end">${written(n)}</text>`).join('') + `<g fill="none">${curves.length > 1 ? `<path d="${path(all)}" stroke="${INK}" stroke-width="2"/>` : ''}${curves.filter(c => c.r.share > 0.002).map(c => `<path d="${path(c.f)}" stroke="${color(c.r.t)}" stroke-width="2.2"/>`).join('')}</g>${S.peaks.filter(e => e >= x0 && e <= x1).map(e => `<path d="M${X(e)},${T}V${B}" stroke="${MARK}" stroke-dasharray="4 3" stroke-width="1.5"/>`).join('')}${named}<text x="${W > 560 ? W - R : l + 8}" y="${W > 560 ? T - 4 : T - 21}" text-anchor="${W > 560 ? 'end' : 'start'}" style="font-weight:600;paint-order:stroke;stroke:#fff;stroke-width:3px">${num(100 * run.whole.reduce((a, b) => a + b, 0) / run.n, 2)} in 100 ${water ? 'leave all their energy' : 'are seen whole'}</text>` + below_(x0, x1, X, B, W, H, l, R, T, water ? W > 560 ? 'Kinetic energy of an electron with the same Cherenkov light, keV' : 'Electron with the same light, keV' : 'Energy seen of a capture, keV', 'Captures in 100, per 100 keV');
    v.E = x => clamp(x0 + (x - l) / (W - l - R) * (x1 - x0), x0, x1); v.box = [l, W - R]; v.dataset.n = run.n;
  }
  const pickAt = (x, y) => shown.filter(s => Math.abs(s.x - x) < 7 && !(S.only && S.only !== s.q.t.id)).map(s => [Math.abs(s.x - x) + (y < s.y - 18 ? 30 : 0), s]).sort((a, b) => Math.round(a[0] / 3) - Math.round(b[0] / 3) || b[1].q.I - a[1].q.I)[0]?.[1].q;

  /* ---------- under it: who captures, the scheme, and what comes along ---------- */
  function who() {
    const { rows, left, bare, others, relative } = S.r, held = document.activeElement?.closest?.('#who') && document.activeElement.dataset.b;
    $('#who').innerHTML = rows.filter((r, i) => r.share > 5e-4 && i < 30).map(({ t, share }) => `<tr data-i="${t.id}" class="${S.only === t.id ? 'on' : ''}"><td><button type="button" data-b="${t.id}" aria-pressed="${S.only === t.id}"><i class="dot" style="background:${color(t)}"></i>${t.name}</button><td>${t.xs === null ? '' : `${num(t.xs)} b`}<td>${num(100 * share)}%`).join('');
    if (held) $(`#who [data-b="${held}"]`)?.focus({ preventScroll: true });
    const list = a => a.length > 1 ? `${a.slice(0, -1).join(', ')} and ${a.at(-1)}` : a[0], say = [];
    if (S.as === 'sum' && !S.home.own) say.push('The target is taken as spread thinly through the detector, not as a piece beside it.');
    const guessed = S.as === 'sum' && run?.rows ? run.rows.filter(r => r.source.how === 'list' && r.share > 0.02) : [];
    if (guessed.length) say.push(`How ${list(guessed.map(r => `${r.t.name}${S.only ? '' : ` (${num(100 * r.share, 2)}%)`}`))} ${guessed.length > 1 ? 'share' : 'shares'} the energy among γ rays is a guess.`);
    if (left.length && S.as === 'lines') say.push(`${list(left.map(r => `${r.t.name} (${num(100 * r.share, 2)}%)`))} ${left.length > 1 ? 'have' : 'has'} only relative intensities. ${left.length > 1 ? 'Their' : 'Its'} lines are left out. Click ${left.length > 1 ? 'one' : 'it'} to see them alone.`);
    if (relative && S.as === 'lines') say.push('The intensities per capture are not known.');
    if (bare.length) say.push(`No γ rays are listed for ${list(bare.map(r => `${r.t.name} (${num(100 * r.share, 2)}%)`))}.`);
    if (others.length) say.push(`Neutrons taken by ${list(others)} without a capture are left out.`);
    $('#left').textContent = say.join(' ');
  }
  let asked = 0;
  const wholly = t => `<a href="#${new URLSearchParams({ v: 'scheme', t: S.sample.key, ...(S.r.rows.length > 1 ? { o: t.id } : {}) })}">Whole scheme</a>`, main = () => S.only ? K.target[S.only] : (S.r.rows.find(r => r.t.use.length && (r.t.counts || S.r.relative)) || S.r.rows[0])?.t;
  const tab = () => { const on = S.tab === 'paths'; for (const b of $$('#tab button')) b.setAttribute('aria-pressed', (b.dataset.tab === 'paths') === on); $('#tab button').textContent = S.sel ? 'Same capture' : 'γ rays'; $('#list').hidden = $('#cover').hidden = on; $('#ways').hidden = !on; if (on) ways($('#ways')); };
  // without a chosen line: the strongest γ rays of an isotope in its scheme, and all of them in the list
  async function whole(me) {
    const t = main(), d = t?.use[0], now = seen(), rel = now.relative; $('#back').hidden = true; $('#tab').hidden = !d; $('#ways').innerHTML = ''; $('#cover').className = ''; drawn = null; $('#scheme').innerHTML = $('#with').innerHTML = $('#cover').textContent = $('#sub').textContent = $('#title').textContent = '';
    if (!t) return; const made = C.sym[t.z] || C.el[t.z][0], next = `<a href="../nuclide/${t.z === 1 ? 'H' : made}-${t.a + 1}">${sup(t.a + 1)}${t.z === 1 ? 'H' : made}</a>`;
    $('#title').innerHTML = `<i class="dot" style="background:${color(t)}"></i>${t.name} + n`;
    if (!d) { $('#sub').innerHTML = `The capture makes ${next.replace('<a ', '<a class="in" ')}, but CapGam has no list of its γ rays.`; return; }
    const L = now.lines.filter(l => l.d === d); $('#sub').innerHTML = `The strongest of ${L.length} γ rays${next}${wholly(t)}`;
    $('#cover').textContent = rel ? 'Percent of the strongest' : `Per 100 captures${S.r.rows.length > 1 ? ` in ${t.name}` : ''}`;
    $('#with').innerHTML = L.slice(0, 80).map(l => `<tr data-l="${l.j}"><td><button type="button" data-b="l${l.j}">${esc(fmtTok(d.toks[l.j]))} keV</button><td>${num(l.own)}`).join(''); $('#with').closest('.scroll').scrollTop = 0;
    tab(); try { await load(d); } catch { if (me === asked) $('#cover').textContent = 'The level scheme could not be loaded.'; return; }
    if (me !== asked) return; const s = scheme(d), mate = new Map(); for (const l of L) { const w = K.way(s, l); if (w && !mate.has(w)) mate.set(w, l.own / 100); }
    drawn = { s, t: null, c: color(t), of: t, mate, unit: rel ? '% of the strongest' : ' per 100 captures' }; ladder(); tab();
  }
  async function below() {
    const q = S.sel, me = ++asked; if (!q) return whole(me); $('#back').hidden = $('#tab').hidden = false; $('#ways').innerHTML = ''; drawn = null; tab();
    const slug = `${q.d.sym}-${q.d.a + 1}`;
    $('#title').innerHTML = `<i class="dot" style="background:${color(q.t)}"></i>${q.t.name} + n, ${esc(fmtTok(q.d.toks[q.j]))} keV`;
    $('#sub').innerHTML = `${seen().relative ? `${num(q.I)}% of the strongest` : `${num(q.own * (S.r.rows.find(r => r.t === q.t)?.share ?? 1))} per 100 captures${S.r.rows.length > 1 && S.r.rows[0].share < 0.9995 ? ` here, ${num(q.own)} in ${q.t.name}` : ''}`}<a href="../nuclide/${slug}">${sup(q.d.a + 1)}${q.d.sym}</a>${wholly(q.t)}`;
    try { await load(q.d); } catch { if (me === asked) { $('#scheme').innerHTML = ''; $('#cover').textContent = 'The level scheme could not be loaded.'; $('#with').innerHTML = ''; } return; }
    if (me !== asked) return;
    const s = scheme(q.d), t = K.way(s, q); drawn = { s, t, c: color(q.t), of: q.t, mate: t && new Map(K.together(s, t).map(w => [w.t, w.chance])), unit: '' }; ladder(); tab();
    const first = q.d.scale === 'none' ? null : q.d.first, poor = first === null || first < 80, cover = $('#cover'); cover.className = poor ? 'warn' : '';
    if (!t) { cover.className = ''; cover.textContent = `ENSDF lists this γ ray without a place in the level scheme.${q.E > q.d.sn + 5 ? ` It has more energy than a capture on ${q.t.name} gives, ${Math.round(q.d.sn)} keV, so it may not belong to it.` : ''}`; $('#with').innerHTML = ''; return; }
    const m = poor ? null : K.number(s), all = K.together(s, t);
    cover.textContent = first === null ? 'How much of a capture is listed is not known.' : poor ? `${K.CONTINUUM[q.t.id] ? `About ${num(K.CONTINUUM[q.t.id].facts.photons, 2)} γ rays a capture, by the model. ` : ''}The listed first γ rays cover ${Math.round(first)} of 100 captures. The chances hold for these.` : m ? `${num(m.reduce((a, p, i) => a + p * i, 0), 2)} γ rays a capture on average` : '';
    $('#with').innerHTML = all.slice(0, 80).map(w => `<tr data-i="${w.t.id}"><td><button type="button" data-b="${w.t.id}">${esc(fmtTok(w.t.tok))} keV</button><td>${num(100 * w.chance)}%`).join('') || '<tr><td>Nothing else is listed'; $('#with').closest('.scroll').scrollTop = 0;
  }
  /* ---------- how many γ rays a capture gives, and its commonest ways down ---------- */
  const drawnEvents = {};
  // the chances of 0, 1, 2 ... γ rays: from the scheme if it covers most captures, for gadolinium from whole captures of the model
  async function tally(t, d, s) {
    if (K.CONTINUUM[t.id]) { const all = await (drawnEvents[t.id] ??= events(t.id).catch(e => { delete drawnEvents[t.id]; throw e; })), p = Array(16).fill(0); for (const e of all) p[Math.min(15, e.filter(x => x > 0).length)] += 1 / all.length; return { p, model: true }; }
    return d.scale === 'none' || d.first < 80 || s.cap < 0 || s.gs < 0 ? null : { p: [...K.number(s)] };
  }
  async function ways(box) {
    const D = drawn; if (!D) { box.innerHTML = ''; return; } const { s, t: sel, of } = D, d = s.d, held = document.activeElement?.closest?.('.ways') === box && document.activeElement.dataset.b;
    if (S.sel && !sel) { box.innerHTML = '<p>This γ ray has no place in the level scheme.</p>'; return; }
    const poor = d.scale === 'none' || d.first < 80, part = d.scale !== 'none' && poor ? d.first / 100 : 1, W = Math.max(200, box.clientWidth - 2); let top = '';
    if (!sel) {
      const n = await tally(of, d, s).catch(() => null); if (drawn !== D) return;
      if (n) {
        let hi = n.p.length - 1; while (hi > 3 && n.p[hi] < 0.002) hi--; const lo = n.p[0] < 0.002 ? 1 : 0, w = Math.min(54, W / (hi - lo + 1)), most = Math.max(...n.p), mean = n.p.reduce((a, p, i) => a + p * i, 0);
        top = `<h3>γ rays in a capture</h3><svg class="count" viewBox="0 0 ${W} 104" role="img" aria-label="${n.p.slice(lo, hi + 1).map((p, i) => `${i + lo}: ${num(100 * p, 2)}%`).join(', ')}"><path d="M0,82.5H${w * (hi - lo + 1)}" stroke="${INK}"/>${n.p.slice(lo, hi + 1).map((p, i) => { const h = 62 * p / most; return `<rect x="${i * w + 4}" y="${82 - h}" width="${w - 8}" height="${h}" fill="${D.c}"/><text x="${(i + 0.5) * w}" y="${77 - h}" text-anchor="middle">${p < 0.0005 ? '' : num(100 * p, 2)}%</text><text x="${(i + 0.5) * w}" y="99" text-anchor="middle">${i + lo}</text>`.replace('>%<', '><'); }).join('')}</svg><p>${num(mean)} on average${n.model ? ', by the model' : ''}</p>`;
      } else top = '<h3>γ rays in a capture</h3><p>Not known. Too few of the captures are listed.</p>';
    }
    const R = s.cap >= 0 && s.gs >= 0 ? window.CASCADE.routes(s, 1e5).filter(r => !sel || r.path.includes(sel)).slice(0, 60) : [], stuck = s.stats?.stuck?.[0], say = [];
    if (poor) say.push(d.scale === 'none' ? 'Shares of the listed captures.' : d.first < 0.5 ? 'Hardly any first γ rays are listed.' : `Only ${Math.round(d.first)} in 100 captures have a listed first γ ray.`); else if (sel) { if (R.some(r => r.end !== 'ground')) say.push('Dots stand for a way down that is not listed.'); } else if (s.stats?.stuckP > 0.02 && stuck) say.push(`${num(100 * s.stats.stuckP, 2)}% end at a level without a listed way down, mostly at ${Math.round(stuck.level.e)} keV.`);
    box.innerHTML = `${top}<h3>${sel ? `Paths with ${esc(fmtTok(sel.tok).split('(')[0])} keV` : 'Commonest paths'}</h3>${say.length ? `<p>${say.join(' ')}</p>` : ''}<table>${R.map(r => { const k = r.path.map(t => t.id).join('-'); return `<tr data-p="${k}" class="${S.path === k ? 'on' : ''}"><td><button type="button" data-b="${k}" aria-pressed="${S.path === k}">${r.path.map(t => Math.round(t.E)).join(' + ')}${r.end === 'ground' ? '' : ' …'}</button><td>${num(100 * r.p * part, 3)}%`; }).join('') || '<tr><td>None can be followed'}</table>`;
    if (held) box.querySelector(`[data-b="${held}"]`)?.focus({ preventScroll: true });
  }

  /* ---------- the whole level scheme of one isotope ---------- */
  const CUTS = [10, 1, 0.1, 0];
  async function levels() {
    const me = ++asked, t = main(), d = t?.use[0], box = $('#sheet'); drawn = null; const rows = S.r.rows.filter(r => r.t.use.length); $('#f-iso').hidden = rows.length < 2; $('#iso').innerHTML = rows.slice(0, 40).map(r => `<option value="${r.t.id}" ${r.t === t ? 'selected' : ''}>${r.t.name}, ${num(100 * r.share)}%</option>`).join('');
    $('#l-back').hidden = !S.sel; $('#f-cut').hidden = $('#pdf').hidden = !d; $('#l-title').innerHTML = t ? `<i class="dot" style="background:${color(t)}"></i>${t.name} + n` : ''; $('#l-sub').textContent = ''; $('#l-ways').innerHTML = '';
    if (!d) { box.innerHTML = '<p>CapGam has no list of γ rays for this capture.</p>'; return; }
    try { await load(d); } catch { if (me === asked) box.innerHTML = '<p>The level scheme could not be loaded.</p>'; return; }
    if (me !== asked) return; const s = scheme(d), L = K.lines({ one: t }), placed = s.trans.filter(q => q.to >= 0 && s.lv[q.from].e != null && s.lv[q.to].e != null);
    let k = 0; for (const l of L.lines) { const w = l.d === d && K.way(s, l); if (w?.ri) { k = l.own / w.ri; break; } }       // from the dataset's intensities to γ rays per 100 captures
    const per = q => (q.ri || 0) * q.share * k, n = c => c ? placed.filter(q => per(q) >= c).length : placed.length;
    if (S.cut === null) S.cut = [...CUTS].reverse().find(c => n(c) <= 45) ?? 10;
    $('#cut').innerHTML = CUTS.map(c => `<button type="button" data-c="${c}" aria-pressed="${S.cut === c}">${c || 'All'} <small>${n(c)}</small></button>`).join(''); $('#cut-u').textContent = L.relative ? '% of the strongest' : 'per 100 captures';
    $('#l-sub').innerHTML = `<a href="../nuclide/${d.sym}-${d.a + 1}">${sup(d.a + 1)}${d.sym}</a>${s.lv.length} levels, ${placed.length} γ rays${s.unplaced ? `, ${s.unplaced} more without a place` : ''}`;
    drawn = { s, t: S.sel && S.sel.d === d ? K.way(s, S.sel) : null, c: color(t), of: t, per, placed, relative: L.relative }; sheet(); ways($('#l-ways'));
  }
  const onPath = () => new Set(S.path ? S.path.split('-').map(Number) : []);
  const inSheet = () => { const p = onPath(); return drawn.placed.filter(t => !S.cut || drawn.per(t) >= S.cut || t === drawn.t || p.has(t.id)); };
  function sheet() {
    const box = $('#sheet'); if (!drawn?.per || !box.clientWidth) return; const { s, t: sel, c, per } = drawn, path = onPath(), some = path.size || sel, T = inSheet().sort((a, b) => s.lv[b.from].e - s.lv[a.from].e || s.lv[b.to].e - s.lv[a.to].e || b.E - a.E);
    const lv = [...new Set([s.cap, s.gs, ...T.flatMap(t => [t.from, t.to])])].filter(i => i >= 0 && s.lv[i].e != null).sort((a, b) => s.lv[a].e - s.lv[b].e), l = 74, r = 66, head = 26 + Math.max(60, ...T.map(t => 7.9 * t.tok.split(/\s+/)[0].length + (per(t) ? 7.6 * num(per(t)).length : 0))), gap = 15.5, step = clamp((box.clientWidth - l - r - 4) / Math.max(1, T.length), 18, 44), W = Math.max(box.clientWidth - 2, l + r + step * T.length), H = Math.max(box.clientHeight - 4, head + gap * lv.length + 14), pos = heights(s, lv, head + 4, H - 12, gap), R = l + step * T.length, most = Math.max(...T.map(per), 1e-9);
    box.innerHTML = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${lv.map(i => `<path d="M${l},${pos[i]}H${R}" stroke="${i === s.cap ? '#c8372d' : INK}" stroke-width="${i === s.cap || i === s.gs ? 2.4 : 1}" ${s.lv[i].doubt ? 'stroke-dasharray="4 3"' : ''}/><text x="${l - 6}" y="${pos[i] + 4.5}" text-anchor="end">${esc((s.lv[i].j || '').slice(0, 9))}</text><text x="${R + 6}" y="${pos[i] + 4.5}">${i === s.gs ? 0 : s.lv[i].e.toFixed(1)}</text>`).join('')}${T.map((t, n) => { const x = l + step * (n + 0.5), y1 = pos[t.from], y2 = pos[t.to], on = path.has(t.id) || !path.size && t === sel, w = 1.3 + 5 * Math.sqrt(per(t) / most), k = on ? MARK : c, e = t.tok.split(/\s+/)[0], i = per(t); return `<g data-i="${t.id}" ${some && !on ? 'opacity=".32"' : ''}><title>${esc(fmtTok(t.tok))} keV${i ? `, ${num(i)}${drawn.relative ? '% of the strongest' : ' per 100 captures'}` : ''}</title><path d="M${x},${head - 4}V${y1}" stroke="${INK}" stroke-opacity=".3" stroke-dasharray="1 3"/><path d="M${x},${y1}V${Math.max(y1, y2 - 8)}" stroke="${k}" stroke-width="${w}"/><path d="M${x - w / 2 - 3},${y2 - 9}h${w + 6}l${-w / 2 - 3},9z" fill="${k}"/><text transform="translate(${x + 4.5},${head - 8}) rotate(-90)" style="${on ? `fill:${MARK};` : ''}font-weight:600">${esc(e)}<tspan dx="7" style="font-weight:400;fill:var(--soft)">${i ? num(i) : ''}</tspan></text><path d="M${x},0V${y2}" stroke="transparent" stroke-width="${step}"/></g>`; }).join('')}</svg>`;
  }
  // levels at their energies between two heights, pushed apart where their names would touch
  function heights(s, lv, T0, B, gap) {
    const high = s.lv[lv.at(-1)].e || 1, pos = {}; let last = Infinity; for (const i of lv) { pos[i] = Math.min(B - s.lv[i].e / high * (B - T0), last - gap); last = pos[i]; }
    let up = -Infinity; for (const i of [...lv].reverse()) { pos[i] = Math.max(pos[i], up + gap, T0); up = pos[i]; } return pos;
  }

  // the scheme beside the spectrum: the chosen γ ray and the likeliest beside it, the strongest of all, or one path
  let drawn = null;
  function ladder() {
    const v = $('#scheme'), W = v.clientWidth, H = v.clientHeight; if (!drawn || !W || H < 60) return; const { s, t: sel, c, mate, unit } = drawn;
    v.setAttribute('viewBox', `0 0 ${W} ${H}`); if (!mate) { v.innerHTML = ''; return; }
    const path = onPath(), T = path.size ? s.trans.filter(t => path.has(t.id)).sort((a, b) => s.lv[b.from].e - s.lv[a.from].e) : [...(sel ? [sel] : []), ...[...mate.keys()].filter(t => (!sel || mate.get(t) > 0.01) && t.to >= 0)].slice(0, Math.max(5, Math.floor((W - 150) / 27))).sort((a, b) => s.lv[b.from].e - s.lv[a.from].e || b.E - a.E);
    const lv = [...new Set([s.cap, s.gs, ...T.flatMap(t => [t.from, t.to])])].filter(i => i >= 0 && s.lv[i].e != null).sort((a, b) => s.lv[a].e - s.lv[b].e), T0 = 14, B = H - 10, pos = heights(s, lv, T0, B, Math.min(15.5, (B - T0) / Math.max(1, lv.length - 1)));
    const l = 62, R = W - 58, st = (R - l - 14) / T.length;
    v.innerHTML = lv.map(i => `<path d="M${l},${pos[i]}H${R}" stroke="${i === s.cap ? '#c8372d' : INK}" stroke-width="${i === s.cap || i === s.gs ? 2.4 : 1}"/><text x="${l - 6}" y="${pos[i] + 4.5}" text-anchor="end">${esc((s.lv[i].j || '').slice(0, 8))}</text><text x="${R + 6}" y="${pos[i] + 4.5}">${Math.round(s.lv[i].e)}</text>`).join('')
      + T.map((t, n) => { const x = l + 14 + st * (n + 0.5), y1 = pos[t.from], y2 = pos[t.to] ?? B, on = path.size ? true : t === sel, k = on ? MARK : c, w = on ? 7 : clamp(1 + 7 * Math.sqrt(mate.get(t)), 1.4, 8); return `<g data-i="${t.id}"><title>${t.E} keV${on ? '' : `, ${num(100 * mate.get(t))}${unit || '%'}`}</title><path d="M${x},${y1}V${Math.max(y1, y2 - 8)}" stroke="${k}" stroke-width="${w}"/><path d="M${x - w / 2 - 3.5},${y2 - 9}h${w + 7}l${-w / 2 - 3.5},9z" fill="${k}"/><path d="M${x},${y1}V${y2}" stroke="transparent" stroke-width="${Math.max(st, 10)}"/></g>${y2 - y1 > 56 && st > 18 ? `<text transform="translate(${x - w / 2 - 3},${(y1 + y2) / 2 + 16}) rotate(-90)" style="fill:${k};font-weight:${on ? 800 : 600};paint-order:stroke;stroke:#fff;stroke-width:4px;pointer-events:none">${Math.round(t.E)}</text>` : ''}`; }).join('');
  }
  function bench() {
    S.det ??= spec(S.home.id); $('#f-det').hidden = S.as !== 'sum'; detector(S.det, HOSTS, 'Spread through', S.home.own); $('#itself').hidden = !S.home.own || S.sample.key === S.home.id; $('#itself').textContent = `${titled(S.home.id)},`; for (const b of $$('#as button')) b.setAttribute('aria-pressed', b.dataset.as === S.as); for (const b of $$('#scale button')) b.setAttribute('aria-pressed', (b.dataset.y === 'lin') === S.lin[S.as]);
    $('#lines').setAttribute('aria-label', S.as === 'sum' ? 'Energy that a detector sees of each capture. Drag across a range to enlarge it.' : 'γ rays per 100 captures against energy. Click a line to choose it, drag across a range to enlarge it, or step through the lines with the arrow keys.');
    spectrum(); who(); below(); $('#whole').hidden = !S.zoom; $('#all').hidden = !S.only || S.r.rows.length < 2;
    $('#f-own').hidden = S.as === 'sum' || !S.only || S.r.rows.length < 2 || !K.target[S.only].counts; $('#own').setAttribute('aria-pressed', S.own); $('#own').textContent = S.only ? `Per 100 in ${K.target[S.only].name}` : '';
  }

  function detector(d, ids, words, own) { $('#into').hidden = own; $('#into label').textContent = words; $('#det').innerHTML = ids.map(id => `<option value="${id}">${titled(id).toLowerCase().replace('(lab)', '(LAB)').replace(' gd', ' Gd').replace(' te', ' Te').replace('(bgo)', '(BGO)')}</option>`).join(''); $('#det').value = d.id; $('#size').value = d.size; $('#sigma').value = d.sigma; }

  /* ---------- whole captures that fit the peaks of a detector: for each peak its isotopes, with the spectrum each would give ---------- */
  const DRY = Object.keys(MEDIA).filter(id => !/^(water|deuterium)/.test(id)), strip = new Map(); let hunt = 0;      // in water a peak is not at the energy of the capture
  // the place of a peak is taken to be known to half of σ
  async function sumStrips() {
    const box = $('#rows'), me = ++hunt, D = S.host; if (!S.peaks.length) { box.innerHTML = '<p>Write the energies of your peaks, such as 2223 7937.</p>'; $('#axis svg').innerHTML = ''; return; }
    const spread = e => Math.max(4, 5 * D.sigma * Math.sqrt(e / 1000)), G = K.sums(S.peaks, spread, S.elements, K.MATERIALS.find(m => m[0] === D.id)), most = S.peaks.length > 2 ? 4 : S.peaks.length > 1 ? 6 : 12, max = Math.ceil(Math.max(...S.peaks) * 1.22 / 250) * 250, all = [];
    box.innerHTML = G.map(({ E, fits }) => `<div class="peak"><b>${E} keV</b> ${fits.length ? `${fits.length} ${fits.length > 1 ? 'isotopes are' : 'isotope is'} within ${Math.round(2.5 * spread(E))} keV` : 'No capture gives this energy'}</div>${fits.slice(0, most).map(c => { all.push(c); return `<button type="button" class="row" data-s="${c.t.id}"><span><b>${c.t.name}</b>${c.own ? ' <em>in the detector</em>' : ''}<small>${c.ab ? `${num(100 * c.ab, 2)}% of ${element(c.t).toLowerCase()}` : 'not in nature'}${c.t.xs === null ? '' : `, ${num(c.t.xs, 2)} b`}</small></span><svg aria-hidden="true"></svg><span><b>${Math.round(c.sn)} keV</b><small>${Math.abs(c.off) < 0.5 ? 'at the peak' : `${Math.round(Math.abs(c.off)) || 1} keV ${c.off > 0 ? 'above' : 'below'}`}</small></span></button>`; }).join('')}`).join('');
    const V = $$('#rows svg'), frame = (v, c, i, body) => { const W = v.clientWidth, H = v.clientHeight, X = e => 14 + e / max * (W - 28); v.setAttribute('viewBox', `0 0 ${W} ${H}`); v.innerHTML = body(X, W, H) + S.peaks.map(e => `<path d="M${X(e)},0V${H}" stroke="${MARK}" stroke-dasharray="4 3" stroke-width="1.3"/>`).join('') + `<path d="M14,${H - 3}H${W - 14}" stroke="${INK}" stroke-opacity=".35"/>`; };
    axis(max, 'Energy seen of a capture, keV');
    all.forEach((c, i) => frame(V[i], c, i, (X, W, H) => c.t.use.length ? '' : `<path d="M${X(c.sn)},${H - 3}V12" stroke="#4d6178" stroke-width="2"/><text x="18" y="${H / 2 + 5}" style="fill:var(--soft)">No γ rays are listed</text>`));
    let X_; try { X_ = await loading(); } catch { return; }
    for (const [i, c] of all.entries()) {
      if (!c.t.use.length) continue; const key = [c.t.id, D.id, D.size, D.sigma].join('|');
      if (!strip.has(key)) { try { const r = await window.SUMMED.setup(X_, [{ t: c.t, share: 1 }], D, events); for (let from = performance.now(); r.n < 2500;) { r.run(50); if (performance.now() - from > 20) { await new Promise(requestAnimationFrame); from = performance.now(); if (me !== hunt) return; } } strip.set(key, r); } catch { continue; } }
      if (me !== hunt || S.v !== 'find') return; const r = strip.get(key), N = 420, at = Array.from({ length: N + 1 }, (_, j) => max * j / N / 1000), f = r.seen(0, at, 0.1), top = Math.max(...f.slice(8));
      frame(V[i], c, i, (X, W, H) => { const d = f.map((n, j) => `${X(1000 * at[j]).toFixed(1)},${(H - 3 - Math.min(1, n / top) * (H - 12)).toFixed(1)}`).join('L'); return `<path d="M${d}L${X(max)},${H - 3}H14Z" fill="#4d6178" fill-opacity=".16"/><path d="M${d}" fill="none" stroke="#4d6178" stroke-width="1.6"/>`; });
    }
  }
  /* ---------- a strip for each target that fits the peaks ---------- */
  function strips() {
    if (S.as === 'sum') return sumStrips();
    const box = $('#rows'); if (!S.peaks.length) { box.innerHTML = '<p>Write the energies of your peaks, such as 167 1187 4745.</p>'; $('#axis svg').innerHTML = ''; return; }
    const F = K.fits(S.peaks, S.tol, S.elements).slice(0, 40), max = Math.max(1000, Math.ceil(Math.max(...S.peaks) * 1.2 / 250) * 250);
    box.innerHTML = F.map(({ t, n, part }) => `<button type="button" class="row" data-i="${t.id}"><span><b>${t.name}</b><small>${t.use[0].ab ? `${num(100 * t.use[0].ab, 2)}% of ${element(t).toLowerCase()}` : 'not in nature'}${t.xs === null ? '' : `, ${num(t.xs, 2)} b`}</small></span><svg aria-hidden="true"></svg><span><b>${n} of ${S.peaks.length}</b><small>${Math.round(100 * part)}% of its strength</small></span></button>`).join('') || `<p>No target has a line within ${S.tol} keV of these.</p>`;
    $$('#rows svg').forEach((v, i) => {
      const { t, hit } = F[i], W = v.clientWidth, H = v.clientHeight, X = e => 14 + e / max * (W - 28), h = r => Math.max(1.5, (H - 19) * (1 + Math.log10(r) / 2.7)), L = t.use.flatMap(d => [...d.E].map((E, j) => ({ E, r: (d.I[j] || 0) / d.imax }))).filter(q => q.r > 2e-3 && q.E <= max), used = [];
      v.setAttribute('viewBox', `0 0 ${W} ${H}`); const got = hit.filter(Boolean);
      v.innerHTML = S.peaks.map(e => `<path d="M${X(e)},0V${H}" stroke="${MARK}" stroke-dasharray="4 3" stroke-width="1.3"/>`).join('') + `<path d="${L.map(q => `M${X(q.E).toFixed(1)},${H - 3}v${-h(q.r).toFixed(1)}`).join('')}" stroke="#4d6178" stroke-width="1.5"/><path d="${got.map(q => `M${X(q.E)},${H - 3}v${-h(Math.max(q.r, 2e-3))}`).join('')}" stroke="${MARK}" stroke-width="3.5"/>`
        + [...got.map(q => ({ ...q, on: 1 })), ...L.filter(q => q.r > 0.1).sort((a, b) => b.r - a.r).slice(0, 14)].map(q => { const x = clamp(X(q.E), 18, W - 18); if (used.some(u => Math.abs(u - x) < 40)) return ''; used.push(x); return `<text x="${x}" y="12" text-anchor="middle" style="font-size:12.5px;paint-order:stroke;stroke:#fff;stroke-width:4px;${q.on ? `fill:${MARK};font-weight:600` : ''}">${Math.round(q.E)}</text>`; }).join('');
    });
    axis(max, 'γ energy, keV');
  }
  function axis(max, words) {
    const box = $('#rows'), a = $('#axis svg'), bar = box.offsetWidth - box.clientWidth, W = a.clientWidth - bar; a.setAttribute('viewBox', `0 0 ${a.clientWidth} ${a.clientHeight}`); const X = e => 14 + e / max * (W - 28), step = [50, 100, 250, 500, 1000, 2000, 5000].find(s => max / s <= Math.min(12, W / 54));
    a.innerHTML = Array.from({ length: Math.floor(max / step) + 1 }, (_, i) => i * step).map(e => `<path d="M${X(e)},0v6" stroke="${INK}"/><text x="${clamp(X(e), 14, W - 16)}" y="20" text-anchor="middle">${e}</text>`).join('') + `<text x="${W - 14}" y="38" text-anchor="end">${words}</text>`;
  }

  /* ---------- the state ---------- */
  function draw() { $('#bar').hidden = false; for (const [v, id] of [['bench', 'bench'], ['scheme', 'levels'], ['find', 'find']]) $('#' + id).hidden = S.v !== v; $('#f-mix').hidden = S.v === 'find'; $('#f-as').hidden = S.v === 'scheme'; $('#scale').hidden = S.v !== 'bench'; hunt++; if (S.v === 'find') { marks[S.as] ??= S.as === 'sum' ? [2223, 7937] : [167, 1187, 4745]; $('#f-own').hidden = true; S.host ??= spec('scintillator_LAB'); if (S.as === 'sum') { detector(S.host, DRY, 'Detector', false); $('#itself').hidden = true; } for (const b of $$('#as button')) b.setAttribute('aria-pressed', b.dataset.as === S.as); } $('#peaks').value = S.peaks.join(' '); $('#peaks').placeholder = S.as === 'sum' ? '2223 7937' : '167 1187 4745'; $('#f-peaks').hidden = S.v === 'scheme'; if (S.v !== 'scheme') $('#f-iso').hidden = $('#f-cut').hidden = $('#pdf').hidden = true; $('#f-only').hidden = S.v !== 'find'; $('#f-tol').hidden = S.v !== 'find' || S.as === 'sum'; $('#f-det').hidden = S.v !== 'find' || S.as !== 'sum'; for (const b of $$('#views button')) b.setAttribute('aria-pressed', b.dataset.v === S.v); if (S.v === 'bench') bench(); else { $('#whole').hidden = true; if (S.v === 'scheme') levels(); else strips(); } address(); }
  function address() {
    const q = new URLSearchParams(); if (S.v === 'find') { q.set('v', 'find'); if (S.as === 'sum') q.set('in', [S.host.id, S.host.size, S.host.sigma].join('-')); else if (S.tol !== 2) q.set('tol', S.tol); if (S.elements) q.set('el', S.elements.join(' ')); } else if (S.v === 'scheme') { q.set('v', 'scheme'); q.set('t', S.sample.key); if (S.sel) q.set('e', S.sel.E); if (S.only) q.set('o', S.only); } else { q.set('t', S.sample.key); if (S.sel) q.set('e', S.sel.E); if (S.only) q.set('o', S.only); if (S.only && S.own) q.set('s', 'own'); if (S.zoom) q.set('x', S.zoom.map(Math.round).join('-')); if (S.as === 'sum') q.set('in', [...(S.home.own ? [] : [S.det.id]), S.det.size, S.det.sigma].join('-')); if (S.lin[S.as] !== (S.as === 'sum')) q.set('y', S.lin[S.as] ? 'lin' : 'log'); }
    if (S.peaks.length) q.set('p', S.peaks.join(' ')); history.replaceState(null, '', '#' + q);
  }
  const say = (text, el) => { $('#note').textContent = text; for (const i of ['#mix', '#peaks', '#only']) $(i).toggleAttribute('aria-invalid', false); if (text && el) $(el).setAttribute('aria-invalid', 'true'); };
  const numbers = x => (x.match(/\d+(\.\d+)?/g) || []).map(Number).filter(e => e > 0 && e < 20000).slice(0, 12);
  function choose(text, energy) {
    const s = K.sample(text); if (!s) { say('Write a material, a nuclide as 40Ar, or parts by mass as H2O 99.9 Gd 0.1', '#mix'); return false; }
    S.sample = s; S.r = K.lines(s); S.home = suits(s); S.det = S.path = S.cut = null; S.only = S.zoom = null; hue = Object.fromEntries(S.r.rows.slice(0, 8).map((r, i) => [r.t.id, HUE[i]]));
    S.sel = energy && S.r.lines.filter(l => Math.abs(l.E - energy) < 1.5)[0] || null; $('#mix').value = s.name; return true;
  }
  // a chosen line outside the enlarged range is let go
  const inside = () => { if (S.zoom && S.sel && (S.sel.E < S.zoom[0] || S.sel.E > S.zoom[1])) S.sel = null; };
  // one isotope by itself, or all again: the chosen line stays if it is still there
  function only(id, energy) {
    S.only = id; S.zoom = S.path = S.cut = null; const L = seen().lines.filter(l => !id || l.t.id === id);
    S.sel = energy && L.find(l => Math.abs(l.E - energy) < 1.5) || S.sel && L.find(l => same(l, S.sel)) || null;
  }
  // a line by itself; the same again, or none, is all of them
  const take = q => { S.sel = q && !same(q, S.sel) ? q : null; S.path = null; if (S.v === 'scheme') { levels(); address(); return; } if (S.as === 'sum') { below(); address(); return; } if (S.zoom && S.sel && (q.E < S.zoom[0] || q.E > S.zoom[1])) S.zoom = null; spectrum(); below(); $('#whole').hidden = !S.zoom; address(); };
  // a γ ray of the scheme, as a line of the same dataset
  const jump = id => { const t = drawn.s.trans[id]; take(seen().lines.filter(l => l.t === drawn.of && Math.abs(l.E - t.E) < 1).sort((a, b) => Math.abs(a.E - t.E) - Math.abs(b.E - t.E) || b.I - a.I)[0]); };

  /* ---------- the controls ---------- */
  { const el = $('#mix'), box = $('#l-mix'); let was = '', on = -1;
    const LIST = [...K.MATERIALS.map(m => [m[1], m[2], `${m[1]} ${m[2]} ${m[0].replace(/_/g, ' ')}`.toLowerCase(), 0]), ...K.TARGETS.map(t => [t.id, element(t), `${t.id} ${element(t)} ${t.id.replace(/^(\d+)(.*)/, '$2$1 $2-$1 $2')}`.toLowerCase(), 1])];
    const shut = () => { box.hidden = true; on = -1; el.setAttribute('aria-expanded', 'false'); el.removeAttribute('aria-activedescendant'); }, mark = i => { const all = [...box.children]; on = (i + all.length) % all.length; all.forEach((o, j) => o.setAttribute('aria-selected', j === on)); all[on].scrollIntoView({ block: 'nearest' }); el.setAttribute('aria-activedescendant', all[on].id); }, pick = o => { el.value = o.dataset.n; shut(); el.blur(); };
    const USUAL = Object.keys(MEDIA).map(id => [0, LIST.find(m => m[0] === titled(id))]);
    el.addEventListener('focus', () => { was = el.value; el.select(); offer(USUAL); }); el.addEventListener('click', () => { if (box.hidden && el.value === was) offer(USUAL); });
    el.addEventListener('input', () => { shut(); const t = el.value.trim().toLowerCase(); if (!t) return offer(USUAL); if (/\s\d/.test(t)) return; offer(LIST.map(m => [m[1].toLowerCase() === t && !m[3] ? 0 : m[0].toLowerCase().startsWith(t) ? 1 : m[2].split(' ').some(w => w.startsWith(t)) ? 2 : 9, m]).filter(x => x[0] < 9).sort((x, y) => x[0] - y[0] || x[1][3] - y[1][3] || (x[1][3] ? 0 : x[1][0].length - y[1][0].length)).slice(0, 40)); });
    function offer(L) { if (!L.length) return;
      box.innerHTML = L.map(([, m], i) => `<li id="l-mix-${i}" role="option" aria-selected="false" data-n="${esc(m[0])}"><b>${m[3] ? K.target[m[0]].name : esc(m[0])}</b><span>${esc(m[1])}</span></li>`).join(''); box.hidden = false; box.scrollTop = 0; el.setAttribute('aria-expanded', 'true'); }
    el.addEventListener('keydown', e => { const open = !box.hidden, step = { ArrowDown: 1, ArrowUp: -1 }[e.key]; if (open && step) { e.preventDefault(); mark(on < 0 && step < 0 ? -1 : on + step); } else if (e.key === 'Enter') { if (open && on >= 0) pick(box.children[on]); else el.blur(); } else if (e.key === 'Escape') { if (open) shut(); else { el.value = was; el.blur(); } } });
    el.addEventListener('blur', () => { shut(); if (el.value !== was) { was = el.value; say(''); if (choose(el.value)) draw(); } });
    box.addEventListener('mousedown', e => e.preventDefault()); box.addEventListener('click', e => { const o = e.target.closest('[role=option]'); if (o) pick(o); }); }
  for (const i of ['#peaks', '#tol', '#only', '#size', '#sigma']) { $(i).addEventListener('focus', e => e.target.select()); $(i).addEventListener('keydown', e => { if (e.key === 'Enter') e.target.blur(); }); }
  $('#peaks').addEventListener('change', e => { const p = numbers(e.target.value); if (!p.length && e.target.value.trim()) return say(`Write energies in keV as ${S.as === 'sum' ? '2223 7937' : '167 1187 4745'}`, '#peaks'); say(''); S.peaks = p; e.target.value = p.join(' '); draw(); });
  $('#tol').addEventListener('change', e => { const x = +e.target.value; if (x > 0) S.tol = Math.min(50, x); e.target.value = S.tol; draw(); });
  $('#only').addEventListener('change', e => { const w = e.target.value.split(/[\s,;]+/).filter(Boolean), known = new Set(K.TARGETS.map(t => t.id.replace(/^\d+/, ''))); if (w.some(x => !known.has(x))) return say('Write elements as Fe Cr Ni', '#only'); say(''); S.elements = w.length ? w : null; draw(); });
  $('#views').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { say(''); S.v = b.dataset.v; draw(); } });
  $('#as').addEventListener('click', e => { const a = e.target.dataset?.as; if (a && a !== S.as) { S.as = a; S.zoom = null; draw(); } });
  $('#scale').addEventListener('click', e => { const y = e.target.dataset?.y; if (y) { S.lin[S.as] = y === 'lin'; draw(); } });
  $('#det').addEventListener('change', e => { S[S.v === 'find' ? 'host' : 'det'] = spec(e.target.value); if (S.v !== 'find') S.zoom = null; draw(); });
  for (const [q, k, a, b] of [['#size', 'size', 1, 10000], ['#sigma', 'sigma', 0.02, 100]]) $(q).addEventListener('change', e => { const x = +e.target.value; const of = S.v === 'find' ? 'host' : 'det'; if (x > 0) S[of] = { ...S[of], [k]: clamp(x, a, b) }; draw(); });
  $('#whole').addEventListener('click', () => { S.zoom = null; draw(); });
  $('#who').addEventListener('click', e => { const i = e.target.closest('[data-i]')?.dataset.i; if (!i) return; only(S.only === i ? null : i); bench(); address(); });
  $('#with').addEventListener('click', e => { const r = e.target.closest('tr'); if (r?.dataset.i) jump(+r.dataset.i); else if (r?.dataset.l) take(seen().lines.find(l => l.t === drawn?.of && l.d === l.t.use[0] && l.j === +r.dataset.l)); });
  for (const q of ['#back', '#l-back']) $(q).addEventListener('click', () => take(null));
  $('#tab').addEventListener('click', e => { const v = e.target.dataset?.tab; if (v && v !== S.tab) { S.tab = v; if (v === 'list' && S.path) { S.path = null; ladder(); } tab(); } });
  for (const q of ['#ways', '#l-ways']) $(q).addEventListener('click', e => { const p = e.target.closest('[data-p]')?.dataset.p; if (!p) return; S.path = S.path === p ? null : p; if (S.v === 'scheme') sheet(); else ladder(); ways($(q)); });
  $('#sheet').addEventListener('click', e => { const g = e.target.closest('[data-i]'); if (g) jump(+g.dataset.i); }); $('#sheet').addEventListener('keydown', e => { if (e.key === 'Escape' && (S.sel || S.path)) take(null); });
  $('#iso').addEventListener('change', e => { only(e.target.value); draw(); }); $('#cut').addEventListener('click', e => { const b = e.target.closest('[data-c]'); if (b) { S.cut = +b.dataset.c; levels(); } });
  $('#own').addEventListener('click', () => { S.own = !S.own; S.zoom = null; bench(); address(); });
  $('#pdf').addEventListener('click', async () => { const D = drawn; if (!D?.placed) return; if (!window.SCHEME2D) await (await import('../static/app-data.js')).scripts('../capture-skyline/scheme2d.js'); const T = new Set(inSheet()), l = window.SCHEME2D.layout(D.s, 0, T, `${T.size} of ${D.placed.length} placed gamma rays${S.cut ? `, those of at least ${S.cut} ${D.relative ? '% of the strongest' : 'per 100 captures'}` : ''}`), a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([window.SCHEME2D.pdf(l)], { type: 'application/pdf' })); a.download = `${l.name}_level_scheme.pdf`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); });
   $('#all').addEventListener('click', () => { only(null); bench(); address(); });
  $('#scheme').addEventListener('click', e => { const g = e.target.closest('[data-i]'); if (g) jump(+g.dataset.i); });
  // an isotope that fits a peak, alone in the detector: in the detector's own material, or its element spread through it
  function openSum(id) {
    const t = K.target[id], el = id.replace(/^\d+/, ''), D = S.host, own = K.lines(K.sample(D.id)).rows.some(r => r.t === t); S.v = 'bench'; if (own) choose(D.id); else if (!C.nat[t.z]?.some(i => i[0] === t.a) || !choose(el)) choose(id);
    if (S.r.rows.length > 1 && S.r.rows.some(r => r.t === t)) only(id); S.det = spec(!S.home.own && HOSTS.includes(D.id) ? D.id : S.home.id, D.size, D.sigma); draw();
  }
  $('#rows').addEventListener('click', e => { const s = e.target.closest('[data-s]'); if (s) return openSum(s.dataset.s); const r = e.target.closest('[data-i]'); if (r) { const near = K.fits(S.peaks, S.tol, null).find(f => f.t.id === r.dataset.i)?.hit.find(Boolean); S.v = 'bench'; choose(r.dataset.i, near?.E); draw(); } });
  { const v = $('#lines'); let from = null; const at = e => { const b = v.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top]; };       // a click picks a line, a drag enlarges a range
    v.addEventListener('pointerdown', e => { if (!e.button && v.E) { from = at(e)[0]; v.setPointerCapture(e.pointerId); } });
    v.addEventListener('pointermove', e => { const band = v.querySelector('.band'), x = at(e)[0]; if (from === null || !band) return; if (Math.abs(x - from) > 6) { const [a, b] = [Math.min(x, from), Math.max(x, from)].map(q => clamp(q, ...v.box)); band.removeAttribute('hidden'); band.setAttribute('x', a); band.setAttribute('width', b - a); } });
    v.addEventListener('pointerup', e => { if (from === null) return; const [x, y] = at(e), a = v.E(Math.min(x, from)), b = v.E(Math.max(x, from)), far = Math.abs(x - from) > 6; from = null; if (!far) return S.as === 'sum' ? undefined : take(pickAt(x, y)); if (b - a > 5) { S.zoom = [Math.floor(a), Math.ceil(b)]; if (S.as === 'lines') inside(); } bench(); address(); });
    v.addEventListener('pointercancel', () => { from = null; spectrum(); });
    v.addEventListener('keydown', e => { if (e.key === 'Escape' && S.sel) return take(null); const s = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (!s || !shown.length || S.as === 'sum') return; e.preventDefault(); const L = shown.slice(0, 80).map(q => q.q).filter(q => !S.only || q.t.id === S.only).sort((a, b) => a.E - b.E), i = L.findIndex(q => same(q, S.sel)); take(L[i < 0 ? 0 : clamp(i + s, 0, L.length - 1)]); }); }

  function open() {
    const q = new URLSearchParams(location.hash.slice(1)), old = q.get('n'); say('');       // `n=Ar40`: how links to the app were written before
    S.tol = +q.get('tol') > 0 ? Math.min(50, +q.get('tol')) : 2; const known = new Set(K.TARGETS.map(t => t.id.replace(/^\d+/, ''))); S.elements = (q.get('el') || '').split(/[\s,]+/).filter(x => known.has(x)); if (!S.elements.length) S.elements = null;
    const asked = q.get('t') || old?.replace(/^([A-Z][a-z]?)(\d+).*/, '$2$1') || START; let wrong = false; if (!choose(asked, +q.get('e'))) { wrong = true; choose(START); }
    const [, id, size, sigma] = (q.get('in') || '').match(/^(?:(\w+)-)?([\d.]+)-([\d.]+)$/) || []; S.as = +size > 0 && +sigma > 0 ? 'sum' : 'lines'; marks.lines = marks.sum = null; if (q.has('p')) S.peaks = numbers(q.get('p')); S.host = S.as === 'sum' && q.get('v') === 'find' && DRY.includes(id) ? spec(id, clamp(+size, 1, 1e4), clamp(+sigma, 0.02, 100)) : null; S.lin = { lines: false, sum: true }; if (q.has('y')) S.lin[S.as] = q.get('y') === 'lin'; if (S.as === 'sum') S.det = spec(!S.home.own && HOSTS.includes(id) ? id : S.home.id, clamp(+size, 1, 1e4), clamp(+sigma, 0.02, 100));
    if (S.r.rows.some(r => r.t.id === q.get('o'))) only(q.get('o'), +q.get('e')); const x = (q.get('x') || '').split('-').map(Number); if (x.length === 2 && x[0] >= 0 && x[1] > x[0] + 5) { S.zoom = x; if (S.as === 'lines') inside(); }
    S.own = q.get('s') === 'own'; S.v = { find: 'find', scheme: 'scheme' }[q.get('v')] || 'bench';
    $('#tol').value = S.tol; $('#only').value = S.elements?.join(' ') || ''; draw(); say(wrong ? `No target “${asked}”` : '', '#mix');
  }
  let sized = 0; const again = () => { if (S.v === 'bench') { spectrum(); ladder(); } else if (S.v === 'scheme') sheet(); else strips(); }; addEventListener('resize', () => { cancelAnimationFrame(sized); sized = requestAnimationFrame(again); });
  addEventListener('hashchange', open); window.CAPTURES_APP = { S, K };
  open(); document.fonts?.ready.then(again);
})();
