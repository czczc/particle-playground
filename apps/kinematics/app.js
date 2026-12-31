/* Kinematics: the page. core.js has the physics; this draws it. */
(function () {
  'use strict';
  const K = window.KINEMATICS(window.KIN_DATA), $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
  const D = 180 / Math.PI, COLOUR = [null, '#7a2e8e', '#0f7b6c', '#8a5a00', '#40566f'], INK = '#17202b', LIGHT_NS = 0.299792458;      // m per ns
  const FEW = 12;                                            // levels listed before "all levels"
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const over = tag => s => esc(s).replace(/(.)\u0304/g, `<${tag} class="anti">$1</${tag}>`), html = over('span'), svg = over('tspan');       // names, with the bar of an antiparticle
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x)), num = K.num, energy = K.energy, deg = (x, d = 4) => num(x * D, d) + '°';
  const EXAMPLES = [                                         // beam, its energy, target, products
    ['p', '6', '7Li', 'n 7Be'], ['nu_e', '15', '40Ar', 'e- 40K*4.384'], ['pi-', '1200', 'proton', 'K0 Lambda0'], ['d', '0.1', 't', 'n a'], ['n', '14.1', '12C', 'a 9Be'], ['gamma', '400', 'proton', 'pi+ n'],
    ['nu_ebar', '4', 'proton', 'e+ n'], ['nu_mu', '2000', 'n', 'mu- pi+ n'], ['e-', '7 GeV', 'e+ 4 GeV', 'B0 B0bar'], ['K+', '0', '', ''], ['Lambda0', '500', '', ''], ['241Am', '0', '', ''], ['3H', '0', '', '']];
  const S = { view: 'ways', a: null, b: null, T: 0, T2: 0, n: 2, rows: [], r: null, ex: 0, all: false, max: 1, who: 1, c: 0.4, th: 40 / D, spot: null };
  const LEVELS = {};                                         // by nuclide, as the API gives them
  let ask = 0;

  /* ---------- the state ---------- */
  const names = O => O.map(p => p.n).join(' '), key = O => O.map(p => p.nuc ? p.id : p.id).map(String).sort().join();
  const same = (x, y) => x && y && key(x.out) === key(y.out) && x.mode === y.mode;
  const heavy = r => r.out.findLastIndex(p => p.nuc && (LEVELS[p.id]?.length || 1) > 1);         // the product whose levels are shown
  const levels = r => {                                       // with the energy asked for among them, if it is none of theirs
    const i = heavy(r); if (i < 0) return [];
    const L = LEVELS[r.out[i].id].filter(l => S.b || l[0] < r.Q);
    return r === S.r && S.ex > 0 && !L.some(l => l[0] === S.ex) ? [...L, [S.ex, '']].sort((x, y) => x[0] - y[0]) : L;
  };
  // the same channel with its heavier product at an excitation energy
  function raised(r, ex) {
    const i = r.out.findLastIndex(p => p.nuc); if (!ex || i < 0) return r;
    const q = { ...r, ...K.make(r.b ? [r.a, r.b] : [r.a], r.out.map((p, j) => j === i ? K.nucleus(p.id, ex) : p)) }; q.thr = K.threshold(q, S.T2); return q;
  }
  const now = () => raised(S.r, S.ex);
  const nice = x => { const e = 10 ** Math.floor(Math.log10(x)); return [1, 2, 5, 10].find(k => k * e >= x * 0.999) * e; };
  const ticks = (a, b, n) => { const s = nice((b - a) / n), o = []; for (let x = Math.ceil(a / s - 1e-9) * s; x <= b + s * 1e-6; x += s) o.push(+x.toPrecision(10)); return o; };
  const range = () => { const lep = p => p.Le || p.Lm || p.Lt; S.max = !S.b ? nice(Math.max(3 * S.T, 1.5 * S.a.m)) : nice(Math.max(S.T * 1.6, S.a.nuc || S.b.nuc || lep(S.a) ? 20 : 500)); };

  function list() {                                          // the channels of the beam and the target
    S.rows = S.b ? K.ways(S.a, S.b, S.max, S.T2, S.n) : K.decays(S.a);
    fetchLevels(S.rows.map(r => r.out.findLast(p => p.nuc)?.id));
  }
  async function fetchLevels(ids) {
    const want = [...new Set(ids.filter(k => k && !LEVELS[k]))]; if (!want.length) return;
    const mine = ++ask;
    for (let i = 0; i < want.length; i += 40) {
      try { const r = await fetch('../api/kinematics/levels?of=' + want.slice(i, i + 40).join()); if (r.ok) Object.assign(LEVELS, await r.json()); } catch { /* the ground states are drawn without them */ }
    }
    if (S.r && S.ex === true) S.ex = LEVELS[S.r.out.findLast(p => p.nuc)?.id]?.[1]?.[0] || 0;
    settle(); if (mine === ask) { aim(); draw(); }
  }
  function settle() {                                        // an energy within 2 keV of a level is that level
    const L = S.r && S.ex > 0 && S.ex !== true && LEVELS[S.r.out.findLast(p => p.nuc)?.id]; if (!L) return;
    const near = L.reduce((m, l) => Math.abs(l[0] - S.ex) < Math.abs(m[0] - S.ex) ? l : m); if (Math.abs(near[0] - S.ex) < 0.002) S.ex = near[0];
  }
  // choose a beam and a target; `out` are products to open with, `ex` a level of the heavier one
  function choose(a, b, T, T2, out, view) {
    if (b && !b.m && !T2) return say(`Give ${b.u} an energy. It cannot be at rest`, '#against');
    if (!b && !K.decays(a).length && !out) return say(a.nuc ? `${a.u} has no decay that this page works out` : `No decays listed for ${a.u}`, '#target');
    say('');
    Object.assign(S, { a, b, T, T2: b ? T2 : 0, ex: 0, all: false, spot: null });
    if (out) S.n = b ? Math.min(3, out.length) : S.n;
    range(); list();
    let r = null;
    if (out) {
      r = K.make(b ? [a, b] : [a], out.map(p => p.nuc && p.ex ? K.nucleus(p.id) : p)); const p = out.findLast(q => q.nuc);
      r.thr = K.threshold(r, S.T2); S.ex = p?.first ? LEVELS[p.id]?.[1]?.[0] || true : p?.ex || 0;
      const have = S.rows.find(x => same(x, r) || key(x.out) === key(r.out));
      if (have) r = have; else { S.rows.push(r); if (r.thr > S.max) S.max = nice(r.thr * 1.3); fetchLevels([p?.id]); }
    }
    S.r = r || S.rows.find(x => S.b && x.thr > 0 && x.thr < S.T && x.out.every(p => p.id !== 22 && p.w < 0.01)) || S.rows.find(x => S.b && x.thr > 0 && x.thr < S.T) || S.rows.find(x => key(x.out) !== key([a, b].filter(Boolean))) || S.rows[0] || null;
    if (view) S.view = view;
    settle(); S.who = 1; aim(); draw(); return true;
  }
  // body i of the chosen channel at the highest energy: the other product, or the rest of them taken together
  const pair = (r, i = S.who) => r.out.length === 2 ? { k: K.two(r, S.T, S.T2), i } : { k: K.edge(r, i - 1, S.T, S.T2), i: 1 };
  function aim() {                                           // an angle the detected product can have
    if (!S.r || S.ex === true) return;
    const { k, i } = pair(now()); if (!k.open) return;
    const [lo, hi] = k.reach[i]; if (S.th < lo || S.th > hi) S.th = lo + (hi - lo) * 0.7;
    const cs = k.lab(S.th, i); if (cs.length && !cs.some(c => Math.abs(c - S.c) < 1e-6)) S.c = cs[0];
  }
  const energyTo = T => { S.T = T; if (T > S.max || (S.b && T < S.max / 20)) { const r = S.r; range(); list(); const have = S.rows.find(x => same(x, r)); if (have) S.r = have; else if (r) S.rows.push(r); } aim(); draw(); };
  function say(text, field) { $('#note').textContent = text; for (const i of ['#beam', '#energy', '#target', '#against']) $(i).toggleAttribute('aria-invalid', false); if (text && field) $(field).setAttribute('aria-invalid', 'true'); return false; }

  function draw() {
    if (!S.a) return;
    const f = document.activeElement, put = (id, v) => { if (f !== $(id)) $(id).value = v; $(id).classList.toggle('plain', v.includes('\u0304')); };
    put('#beam', S.a.u); put('#target', S.b ? S.b.u : ''); put('#energy', energy(S.T, 5).replace(/(\.\d*?)0+(?= |$)/, '$1').replace(/\.(?= |$)/, '').replace(/^0$/, 'at rest')); put('#against', S.T2 ? energy(S.T2, 5).replace(/(\.\d*?)0+(?= )/, '$1').replace(/\.(?= )/, '') : '');
    $('#against').hidden = !S.b; $('#bodies').hidden = !S.b;
    for (const b of $$('#bodies button')) b.setAttribute('aria-pressed', +b.dataset.n === S.n);
    for (const b of $$('#views button')) b.setAttribute('aria-pressed', b.dataset.v === S.view);
    $('#ways').hidden = S.view !== 'ways'; $('#hall').hidden = S.view !== 'hall';
    if (S.view === 'ways') { drawRows(); drawSide(); } else drawHall();
    pages(); address();
  }
  function pages() {
    const at = new Map(), add = p => { if (!p) return; const to = p.nuc ? `nuclide/${p.id.replace(/^(\d+)(.*)/, '$2-$1')}` : p.page && `particle/${p.page}`; if (to && !at.has(to)) at.set(to, p.u.replace('*', '')); };
    [S.a, S.b, ...(S.r?.out || [])].forEach(add);
    for (const p of $$('.pages')) p.innerHTML = 'Pages' + [...at].map(([to, u]) => ` <a href="../${to}">${html(u)}</a>`).join('');
  }
  function address() {
    const q = new URLSearchParams({ b: S.a.n, e: +S.T.toPrecision(8) }); if (S.b) q.set('t', S.b.n); if (S.T2) q.set('e2', +S.T2.toPrecision(8));
    if (S.r) q.set('c', names(S.r.out)); if (S.ex && S.ex !== true) q.set('x', S.ex); if (S.view !== 'ways') q.set('v', S.view);
    if (S.who > 1) q.set('d', S.who); q.set('a', +(S.th * D).toFixed(2));
    history.replaceState(null, '', '#' + q);
  }

  /* ---------- the channels ---------- */
  const small = () => innerWidth <= 820;
  const cols = () => { const s = getComputedStyle($('.r') || $('#rows')), W = $('#rows').clientWidth, l = parseFloat(s.getPropertyValue('--at')) || 164, e = parseFloat(s.getPropertyValue('--end')) || 92; return { l, w: W - l - e, W }; };
  const fraction = b => b === null ? '' : b >= 0.9999 ? '100%' : b >= 1e-3 ? num(b * 100, 3) + '%' : b.toExponential(1).replace(/e(.*)/, (_, e) => '×10' + K.sup(+e));
  const furthest = r => Math.max(...K.highest(r, 0).map(h => h.p));
  let scale = 1;                                             // what the right end of the bars stands for
  function drawRows() {
    const box = $('#rows'), held = document.activeElement?.closest?.('#rows') && document.activeElement.dataset.k, st = box.scrollTop;
    scale = S.b ? S.max : Math.max(1e-9, ...S.rows.map(furthest)) * 1.02;
    const pc = x => (x / scale * 100).toFixed(3) + '%', W = cols().w || 600;
    const strip = (from, upto) => `<s style="left:${pc(from)}"></s>` + (upto > from ? `<u style="left:${pc(from)};width:${pc(Math.min(upto, scale) - from)}"></u>` : '');
    const levelRows = r => {
      const L = levels(r); if (L.length < 2) return '';
      const open = L.map(l => [l, raised(r, l[0])]).filter(([, q]) => S.b ? q.thr < scale : q.Q > 0), cut = S.all ? open : open.filter(([l], i) => i < FEW || l[0] === S.ex);
      return cut.map(([l, q]) => `<button type="button" class="r lv ${S.b && q.thr >= S.T ? 'shut' : ''}" data-k="x${l[0]}" data-x="${l[0]}" aria-pressed="${l[0] === S.ex}"><b>${l[0] ? energy(l[0]) : 'ground state'}<small>${esc(l[1].replace(/-/g, '−'))}</small></b><i>${S.b ? strip(q.thr, S.T) : `<u style="left:0;width:${pc(furthest(q))}"></u>`}</i><em>${num(q.Q)}${S.b ? '' : ' MeV'}</em></button>`).join('')
        + (open.length > cut.length ? `<button type="button" class="r lv more" data-k="more" data-more>All ${open.length} levels</button>` : '');
    };
    box.innerHTML = S.rows.map((r, n) => {
      const on = r === S.r; let bar;
      if (S.b) {
        let last = -9; const L = levels(r).slice(1).map(l => raised(r, l[0]).thr).filter(t => { const x = t / scale * W; if (t <= r.thr || t >= scale || x - last < 4) return false; last = x; return true; });
        bar = strip(r.thr, S.T) + L.map(t => `<q style="left:${pc(t)}"></q>`).join('');
      } else bar = `<u style="left:0;width:${pc(furthest(r))}"></u>`;
      return `<button type="button" class="r ${S.b && r.thr >= S.T ? 'shut' : ''}" data-k="r${n}" data-r="${n}" aria-pressed="${on}" title="${esc(r.out.map(p => p.u).join(' + '))}"><b>${html(r.out.map(p => p.u).join(' + '))}</b><i>${bar}</i><em>${S.b ? (r.Q > 1e-6 ? '+' : '') + num(Math.abs(r.Q) < 1e-6 ? 0 : r.Q) : fraction(r.br)}</em></button>${on ? levelRows(r) : ''}`;
    }).join('') + (S.b ? '<div class="now"></div>' : '');
    const { l, w } = cols();
    if (S.b) { const all = $$('#rows .r').at(-1), line = $('#rows .now'); line.style.left = l + S.T / scale * w - 1 + 'px'; line.style.height = (all ? all.offsetTop + all.offsetHeight : 0) + 'px'; }
    box.scrollTop = st; if (held) $(`#rows [data-k="${CSS.escape(held)}"]`)?.focus({ preventScroll: true });

    const ax = $('#axis'), A = ax.clientWidth, X = t => l + t / scale * w, u = scale >= 3000 ? 1000 : scale < 0.5 ? 1e-3 : 1, unit = { 1000: 'GeV', 1: 'MeV', 0.001: 'keV' }[u], flag = energy(S.T, 3), fw = flag.length * 8.6 + 14, fx = clamp(X(S.T), fw / 2, A - fw / 2);
    ax.setAttribute('viewBox', `0 0 ${A} 44`); ax.classList.toggle('still', !S.b); ax.setAttribute('aria-label', S.b ? 'Beam energy. Drag to change it.' : 'Highest momentum of a product');
    ax.innerHTML = `<text x="${small() ? 2 : 6}" y="15" style="font-weight:600">${S.b ? 'Beam energy' : 'Momentum'}</text><text x="${small() ? 2 : 6}" y="34">${unit}${S.b ? '' : '/c, highest'}</text>`
      + ticks(0, scale / u, w < 360 ? 3 : 6).map(t => `<path d="M${X(t * u)},38v6" stroke="${INK}"/>${S.b && Math.abs(X(t * u) - fx) < fw / 2 + 16 ? '' : `<text x="${X(t * u)}" y="33" text-anchor="middle">${t}</text>`}`).join('')
      + `<text x="${l + w + (small() ? 72 : 82)}" y="${S.b && fx + fw / 2 > l + w + 20 ? 44 : 33}" text-anchor="end">${S.b ? 'Q, MeV' : 'Fraction'}</text>`
      + (S.b ? `<path class="flag" d="M${X(S.T)},44l-9,-13h18z"/><rect class="flag" x="${fx - fw / 2}" y="5" width="${fw}" height="26" rx="4"/><text class="on" x="${fx}" y="23" text-anchor="middle">${flag}</text>` : '');
    const known = S.rows.reduce((s, r) => s + (r.mode && r.mode.includes('or') && r.out.length === 2 ? 0 : r.br || 0), 0);
    $('#sum').textContent = !S.rows.length ? `Nothing opens below ${energy(S.max, 3)}` : S.b ? '' : S.a.nuc ? (S.rows.some(r => r.mode === 'β⁺ or EC') ? 'The fraction is that of β⁺ and electron capture together' : '') : `These are ${fraction(Math.min(1, known))} of its decays`;
  }

  /* ---------- the chosen channel ---------- */
  let grip = null;                                           // what a drag in the plot does
  const row = (name, ...v) => `<tr><td>${name}${v.map(x => `<td>${x}`).join('')}`;
  function base(r) {
    const { w } = K.total(r, S.T, S.T2);
    return [['Q', energy(r.Q, 5)], ...(S.b ? [['Threshold', r.thr ? energy(r.thr, 5) : 'none'], ['√s', energy(w, 6)], ['Beam momentum', energy(K.mom(S.T, S.a.m)) + '/c']] : [['Fraction', esc(S.r.says || fraction(S.r.br) || 'not known')]])];
  }
  function drawSide() {
    const g = $('#plot'), W = g.clientWidth, H = g.clientHeight, l = 48, b = H - 38, r = S.r && now(), v = $('#values'); grip = null;
    if (!W || !r) { g.innerHTML = v.innerHTML = $('#name').innerHTML = ''; return; }
    g.setAttribute('viewBox', `0 0 ${W} ${H}`); $('#name').innerHTML = html(r.text) + (S.ex ? ` ${energy(S.ex)}` : '');
    const n = r.out.length, head = `<thead><tr><th>${r.out.map((p, i) => `<th style="color:${COLOUR[i + 1]}">${html(p.u)}`).join('')}</thead>`, foot = base(r).map(([k, x]) => `<tr><td>${k}<td colspan="${n}">${x}`).join('') + (r.out.some(p => p.guess) ? `<tr><td colspan="${n + 1}">The mass of ${r.out.filter(p => p.guess).map(p => html(p.u)).join(' and ')} is an estimate` : '');
    if (S.b && r.thr >= S.T) { g.innerHTML = `<text x="${W / 2}" y="${H / 2}" text-anchor="middle">Opens at ${energy(r.thr)}</text>`; v.innerHTML = foot; return; }
    if (n > 2) {
      const top = K.highest(r, S.T, S.T2), rows = row('Highest energy', ...top.map(t => energy(t.T, 3))) + row('Momentum', ...top.map(t => energy(t.p, 3) + '/c'));
      const d = n === 3 && K.dalitz(r, S.T, S.T2); if (!d) { g.innerHTML = ''; v.innerHTML = head + rows + foot; return; }
      const G = 1e6, X = x => l + 8 + (x - d.x0) / (d.x1 - d.x0) * (W - l - 24), Y = y => b - 6 - (y - d.y0) / (d.y1 - d.y0) * (b - 32), u = r.out.map(p => svg(p.u)), sq = d.x1 < 2e4 || d.y1 < 2e4 ? 1 : G, unit = sq === 1 ? 'MeV²' : 'GeV²', tick = t => +t.toPrecision(5);
      S.spot ??= [0.4, 0.5]; const x = d.x0 + clamp(S.spot[0], 1e-4, 1 - 1e-4) * (d.x1 - d.x0), [lo, hi] = d.span(x), y = lo + clamp(S.spot[1], 0, 1) * (hi - lo), e = d.at(x, y);
      g.innerHTML = `<path d="M${d.outline.map(([x, y]) => `${X(x).toFixed(1)},${Y(y).toFixed(1)}`).join('L')}Z" fill="#f1e6f4" stroke="${COLOUR[1]}" stroke-width="2"/><path d="M${l},20V${b}H${W - 8}" fill="none" stroke="${INK}" stroke-width="1.5"/>
        ${ticks(d.x0 / sq, d.x1 / sq, 3).map(t => `<text x="${clamp(X(t * sq), l + 10, W - 24)}" y="${b + 17}" text-anchor="middle">${tick(t)}</text>`).join('')}${ticks(d.y0 / sq, d.y1 / sq, 4).map(t => `<text x="${l - 5}" y="${Y(t * sq) + 5}" text-anchor="end">${tick(t)}</text>`).join('')}
        <text x="${W - 8}" y="${H - 4}" text-anchor="end">m²(${u[0]} ${u[1]}), ${unit}</text><text x="4" y="13">m²(${u[1]} ${u[2]}), ${unit}</text><circle cx="${X(x)}" cy="${Y(y)}" r="7" fill="#fff" stroke="${INK}" stroke-width="3"/>`;
      grip = (px, py) => { const x = d.x0 + clamp((px - l - 8) / (W - l - 24), 1e-4, 1 - 1e-4) * (d.x1 - d.x0), [lo, hi] = d.span(x), y = d.y0 + (b - 6 - py) / (b - 32) * (d.y1 - d.y0); S.spot = [(x - d.x0) / (d.x1 - d.x0), clamp((y - lo) / (hi - lo || 1), 0, 1)]; };
      v.innerHTML = head + row('At the point', ...e.map(t => energy(Math.max(0, t), 3))) + rows + foot; return;
    }
    const k = K.two(r, S.T, S.T2); if (!k.open) { g.innerHTML = ''; v.innerHTML = foot; return; }
    const curve = [1, 2].map(i => { const o = []; for (let j = 0; j <= 300; j++) { const c = Math.cos(Math.PI * j / 300), q = k.at(c)[i]; o.push([q.th, q.T, c]); } return o; }), most = Math.max(...curve.flat().map(p => p[1])) * 1.08;
    const X = t => l + t / Math.PI * (W - l - 12), Y = e => b - e / most * (b - 26), u = most >= 3000 ? 1000 : most < 1e-3 ? 1e-6 : most < 0.5 ? 1e-3 : 1, q = k.at(S.c);
    const twin = [1, 2].map(i => k.lab(q[i].th, i).filter(c => Math.abs(c - S.c) > 1e-3).map(c => k.at(c)[i]));
    g.setAttribute('aria-label', 'Energy of both products against the lab angle. Drag along a curve.');
    g.innerHTML = `${ticks(0, most / u, 4).map(e => `<path d="M${l},${Y(e * u)}H${W - 12}" stroke="#e3e7ed"/><text x="${l - 6}" y="${Y(e * u) + 5}" text-anchor="end">${e}</text>`).join('')}<path d="M${l},${b}H${W - 12}" stroke="${INK}" stroke-width="1.5"/>${[0, 45, 90, 135, 180].map(a => `<text x="${clamp(X(a / D), l + 6, W - 26)}" y="${b + 17}" text-anchor="middle">${a}°</text>`).join('')}<text x="${W - 8}" y="${H - 4}" text-anchor="end">Lab angle</text><text x="4" y="13">Energy, ${{ 1000: 'GeV', 1: 'MeV', 0.001: 'keV', 0.000001: 'eV' }[u]}</text>`
      + curve.map((p, i) => `<path d="M${p.map(([a, e]) => `${X(a).toFixed(1)},${Y(e).toFixed(1)}`).join('L')}" fill="none" stroke="${COLOUR[i + 1]}" stroke-width="3"/>`).join('')
      + [2, 1].map(i => twin[i - 1].map(t => `<circle cx="${X(t.th)}" cy="${Y(t.T)}" r="4" fill="${COLOUR[i]}"/>`).join('') + `<circle cx="${X(q[i].th)}" cy="${Y(q[i].T)}" r="7" fill="#fff" stroke="${COLOUR[i]}" stroke-width="3"/>`).join('');
    grip = (px, py, start) => {
      const near = i => curve[i - 1].reduce((m, p) => { const d = Math.hypot(X(p[0]) - px, (Y(p[1]) - py) * (start ? 1 : 0.35)); return d < m[0] ? [d, p] : m; }, [1e9]);
      if (start) S.who = near(1)[0] <= near(2)[0] ? 1 : 2;
      const p = near(S.who)[1]; S.c = p[2]; S.th = p[0];
    };
    const span = i => { const e = [k.at(-1)[i].T, k.at(1)[i].T].sort((x, y) => x - y), w = e[1] >= 1000 ? 1000 : e[1] >= 1 ? 1 : e[1] >= 1e-3 ? 1e-3 : 1e-6; return e[1] - e[0] < 1e-6 * e[1] ? 'one energy' : `${(e[0] / w).toFixed((num(e[1] / w, 3).split('.')[1] || '').length)} to ${energy(e[1], 3)}`; };
    const most2 = i => { const [lo, hi] = k.reach[i]; return lo ? `${deg(lo, 3)} to 180°` : hi === Math.PI ? 'any' : 'up to ' + deg(hi, 3); };
    v.innerHTML = head + row('Lab angle', ...[1, 2].map(i => deg(q[i].th))) + row('Energy', ...[1, 2].map(i => energy(q[i].T))) + row('Momentum', ...[1, 2].map(i => energy(q[i].p) + '/c')) + row('Energies', span(1), span(2)) + row('Angles', most2(1), most2(2)) + foot;
  }

  /* ---------- the hall ---------- */
  function drawHall() {
    const v = $('#plan'), W = v.clientWidth, H = v.clientHeight; if (!W || H < 120) return; v.setAttribute('viewBox', `0 0 ${W} ${H}`);
    const open = S.rows.filter(r => !S.b || r.thr < S.T || r === S.r);
    $('#channel').innerHTML = open.map(r => `<option value="${S.rows.indexOf(r)}" ${r === S.r ? 'selected' : ''}>${esc(r.out.map(p => p.u).join(' + '))}${S.b && r.thr >= S.T ? ', closed' : ''}</option>`).join('');
    $('#slide-say').innerHTML = S.T ? `Energy of ${html(S.a.u)} ${energy(S.T, 4)}` : `${html(S.a.u)} at rest`; $('#slide').value = 1000 * Math.sqrt(S.T / S.max);
    $('#res-v').textContent = $('#res').value + '%'; $('#len-v').textContent = $('#len').value + ' m';
    if (document.activeElement !== $('#angle')) $('#angle').value = +(S.th * D).toFixed(1);
    if (!S.r) { v.innerHTML = $('#seen').innerHTML = $('#peaks').innerHTML = $('#facts').innerHTML = $('#who').innerHTML = ''; return; }
    const r = now(), n = r.out.length, within = n === 2 ? levels(S.r).filter(l => !S.b || raised(S.r, l[0]).thr < S.T) : [], L = S.all ? within : within.filter((l, j) => j < FEW || l[0] === S.ex), u = i => html(r.out[i - 1].u.replace('*', '')), su = i => svg(r.out[i - 1].u.replace('*', '')), col = COLOUR[S.who];
    $('#channel').classList.toggle('plain', r.text.includes('\u0304')); $('#who').innerHTML = r.out.map((p, i) => `<button type="button" data-i="${i + 1}" aria-pressed="${S.who === i + 1}">${u(i + 1)}</button>`).join(''); $('#set').hidden = n > 2;
    const every = (L.length > 1 ? L.map(l => [l[0], raised(S.r, l[0])]) : [[S.ex || 0, r]]).map(([ex, q]) => ({ ex, q, ...pair(q) })).filter(x => x.k.open), cur = every.find(x => x.ex === (S.ex || 0));
    const shown = every.filter((x, j) => j < FEW || x === cur), body = (x, c) => x.k.at(c)[x.i];
    let most = 0; for (const x of shown) for (const c of [-1, 1]) most = Math.max(most, body(x, c).T);
    const cx = W / 2, cy = H / 2, rim = Math.min(W / 2 - 46, H / 2 - 42), pol = (d, a, up = 1) => [cx + d * Math.cos(a), cy - up * d * Math.sin(a)], scaleT = rim * 0.93 / (most || 1);
    let grid = '';
    for (let a = 0; a < 360; a += 10) { const w = a / D, q = a % 30 === 0; grid += `<path d="M${pol(rim, w)}L${pol(rim + (q ? 9 : 5), w)}" stroke="#7d8985" stroke-width="${q ? 2 : 1}"/>`; if (q && a % 180) { const p = pol(rim + 23, w); grid += `<text x="${p[0]}" y="${p[1] + 5}" text-anchor="middle">${a > 180 ? 360 - a : a}°</text>`; } }
    const eu = most >= 1000 ? 1000 : most >= 1 ? 1 : most >= 1e-3 ? 1e-3 : 1e-6;
    if (most) grid += ticks(0, most / eu, 4).filter(e => e > 0).map(e => `<circle cx="${cx}" cy="${cy}" r="${e * eu * scaleT}" fill="none" stroke="#fff" stroke-width="1.5"/>`).join('');
    const rings = most ? ticks(0, most / eu, 4).filter(e => e > 0).map(e => `<text class="soft halo" x="${cx - e * eu * scaleT * 0.643}" y="${cy + e * eu * scaleT * 0.766 + 5}" text-anchor="middle">${+e.toPrecision(4)} ${{ 1000: 'GeV', 1: 'MeV', 0.001: 'keV', 0.000001: 'eV' }[eu]}</text>`).join('') : '';
    const loop = (x, on) => { const p = []; for (let i = 0; i <= 240; i++) { const q = body(x, Math.cos(Math.PI * i / 240)); p.push(pol(q.T * scaleT, q.th)); } const f = q => q.map(z => z.toFixed(1)).join(); return `<path d="M${[...p.map(f), ...p.map(([a, b]) => f([a, 2 * cy - b])).reverse()].join('L')}Z" fill="${on ? col : 'none'}" fill-opacity=".13" stroke="${col}" stroke-width="${on ? 3 : 1.2}" ${on ? '' : 'stroke-opacity=".6"'}/>`; };
    const curves = shown.filter(x => x !== cur).map(x => loop(x)).join('') + (cur ? loop(cur, true) : '');
    const peaks = every.flatMap(x => x.k.lab(S.th, x.i).map(c => ({ x, c, q: x.k.at(c) }))), mine = peaks.filter(p => p.x === cur);
    const partner = n > 2 ? '' : mine.map(p => { const o = p.q[3 - S.who], e = pol(rim + 6, o.th, -1), m = pol(rim * 0.6, o.th, -1), pc = COLOUR[3 - S.who]; return `<path d="M${cx},${cy}L${e}" stroke="${pc}" stroke-width="3" stroke-dasharray="9 5"/><circle cx="${e[0]}" cy="${e[1]}" r="7" fill="${pc}"/><text class="b halo" x="${clamp(m[0], 60, W - 60)}" y="${m[1] + 20}" text-anchor="middle" style="fill:${pc}">${su(3 - S.who)} ${energy(o.T, 3)}</text>`; }).join('');
    const cone = 4 / D, rot = -S.th * D, pipe = (from, to) => `<path d="M${from},${cy}H${to}" stroke="#f0b400" stroke-width="16"/><path d="M${from},${cy}H${to}" stroke="${INK}" stroke-width="1.5"/>`;
    v.innerHTML = `<circle cx="${cx}" cy="${cy}" r="${rim}" fill="#eceeeb"/>${grid}${S.T || S.b ? pipe(0, cx - 14) : ''}${S.T2 ? pipe(W, cx + 14) : `<path d="M${cx + 14},${cy}H${W}" stroke="${INK}" stroke-width="1.2" stroke-dasharray="4 6"/>`}${curves}${partner}
      <path d="M${cx},${cy}L${pol(rim + 6, S.th + cone)}L${pol(rim + 6, S.th - cone)}Z" fill="${col}" fill-opacity=".25"/><g transform="translate(${cx} ${cy}) rotate(${rot})"><rect x="${rim + 6}" y="-19" width="34" height="38" rx="3" fill="${col}"/><rect x="${rim + 6}" y="-19" width="7" height="38" fill="${INK}" fill-opacity=".45"/></g>${rings}
      ${peaks.filter(p => shown.includes(p.x)).map(p => { const e = pol(p.q[p.x.i].T * scaleT, S.th), on = p.x === cur; return `<circle cx="${e[0]}" cy="${e[1]}" r="${on ? 6 : 3.2}" fill="${on ? '#fff' : col}" stroke="${col}" stroke-width="2.5"/>`; }).join('')}
      ${S.b ? `<rect x="${cx - 4}" y="${cy - 15}" width="8" height="30" rx="2" fill="${INK}"/>` : `<circle cx="${cx}" cy="${cy}" r="7" fill="${INK}"/>`}
      ${S.T || S.b ? `<text class="b" x="10" y="${cy - 15}">${svg(S.a.u)} ${energy(S.T)}</text>` : ''}${S.T2 ? `<text class="b" x="${W - 10}" y="${cy - 15}" text-anchor="end">${svg(S.b.u)} ${energy(S.T2)}</text>` : `<text class="b halo" x="${cx}" y="${cy + 33}" text-anchor="middle">${svg((S.b || S.a).u)}</text>`}`;
    const reach = cur ? cur.k.reach[cur.i] : null;
    $('#facts').innerHTML = [['Q', energy(r.Q, 5)], S.b && ['Threshold', r.thr ? energy(r.thr, 5) : 'none'], reach && [`Angles of ${u(S.who)}`, reach[0] ? `${deg(reach[0], 3)} to 180°` : reach[1] === Math.PI ? 'any' : 'up to ' + deg(reach[1], 3)]].filter(Boolean).map(([a, b]) => `<span>${a} <b>${b}</b></span>`).join('');
    const len = +$('#len').value, o = 3 - S.who;
    $('#peaks').innerHTML = n > 2
      ? `<thead><tr><th>Product<th>Highest at ${num(S.th * D, 3)}°<th>Highest</thead>` + r.out.map((p, i) => { const k = K.edge(r, i, S.T, S.T2), c = k.lab(S.th)[0]; return `<tr class="${S.who === i + 1 ? 'on' : ''}"><td>${u(i + 1)}<td>${c === undefined ? 'none' : energy(k.at(c)[1].T)}<td>${k.open ? energy(Math.max(k.at(1)[1].T, k.at(-1)[1].T)) : 'none'}`; }).join('')
      : `<thead><tr><th>${L.length > 1 ? 'Level of ' + esc(K.nucleus(r.out[heavy(S.r)].id).u) : 'Energies'}<th>${u(S.who)} energy<th>Flight time<th>${u(o)} angle<th>${u(o)} energy</thead>`
        + (peaks.map((p, j) => { const q = p.q[S.who]; return `<tr data-e="${p.x.ex}" data-c="${p.c}" class="${p.x === cur ? 'on' : ''}"><td>${L.length > 1 ? (p.x.ex ? energy(p.x.ex) : 'ground state') : peaks.length > 1 ? ['first', 'second'][j] : 'one'}<td>${energy(q.T)}<td>${flight(len / q.v / LIGHT_NS)}<td>${deg(p.q[o].th, 3)}<td>${energy(p.q[o].T, 3)}`; }).join('') || `<tr><td colspan="5">${every.length ? `No ${u(S.who)} comes at this angle` : 'The channel is closed'}`) + (within.length > L.length ? `<tr data-more><td colspan="5">All ${within.length} levels` : '');
    const mark = $('#peaks .on'), box = $('.scroll'); if (mark && box.dataset.ex !== String(S.ex)) { box.dataset.ex = S.ex; box.scrollTop = mark.offsetTop - 60; }
    drawSeen(r, most, peaks, cur, col);                       // last: the table decides its height
  }
  const flight = t => t >= 1e6 ? num(t / 1e6) + ' ms' : t >= 1e4 ? num(t / 1e3) + ' µs' : num(t) + ' ns';
  function drawSeen(r, most, peaks, cur, col) {
    const w = $('#seen'), W = w.clientWidth, H = w.clientHeight, B = H - 40, top = most * 1.08, N = 700; w.setAttribute('viewBox', `0 0 ${W} ${H}`); if (!top) { w.innerHTML = ''; return; }
    const u = top >= 1000 ? 1000 : top >= 1 ? 1 : top >= 1e-3 ? 1e-3 : 1e-6, X = e => 10 + e / top * (W - 24), three = r.out.length === 3, res = +$('#res').value / 235.5;
    const f = three ? K.spectrum(r, S.who - 1, S.th, S.T, S.T2) : r.out.length > 3 ? () => 0 : e => peaks.reduce((s, p) => { const E = p.q[p.x.i].T, g = Math.max(E * res, top / 1500), z = (e - E) / g; return Math.abs(z) > 6 ? s : s + Math.exp(-z * z / 2) / g; }, 0);
    const at = []; for (let i = 0; i <= N; i++) at.push(top * i / N); if (!three) for (const p of peaks) at.push(p.q[p.x.i].T); at.sort((x, y) => x - y);
    const y = at.map(f), my = Math.max(...y) || 1, Y = q => B - q / my * (B - 34), taken = [];
    const names = three ? '' : peaks.slice().sort((x, y) => (y.x === cur) - (x.x === cur) || f(y.q[y.x.i].T) - f(x.q[x.x.i].T)).map(p => { const E = p.q[p.x.i].T, x = clamp(X(E), 34, W - 36), on = p.x === cur, h = Math.max(15, Y(f(E)) - 8); if (taken.some(t => Math.abs(t - x) < 48)) return ''; taken.push(x); return `<text class="${on ? 'b' : ''}" x="${x}" y="${h}" text-anchor="middle" ${on ? `style="fill:${col}"` : ''}>${peaks.some(z => z.x.ex) ? p.x.ex ? num(p.x.ex, 3) : 'g.s.' : energy(E)}</text>`; }).join('');
    const line = at.map((e, i) => `${X(e).toFixed(1)},${Y(y[i]).toFixed(1)}`).join('L');
    w.innerHTML = `<path d="M${X(0)},${B}L${line}L${X(top)},${B}Z" fill="${col}" fill-opacity=".2"/><path d="M${line}" fill="none" stroke="${col}" stroke-width="2"/><path d="M${X(0)},${B}H${W - 12}" stroke="${INK}" stroke-width="1.5"/>${ticks(0, top / u, 6).map(e => `<path d="M${X(e * u)},${B}v5" stroke="${INK}"/><text x="${X(e * u)}" y="${B + 19}" text-anchor="middle">${e}</text>`).join('')}<text x="${W - 12}" y="${B + 36}" text-anchor="end">Energy of ${svg(r.out[S.who - 1].u.replace('*', ''))}, ${{ 1000: 'GeV', 1: 'MeV', 0.001: 'keV', 0.000001: 'eV' }[u]}</text><text class="soft" x="8" y="${B + 36}">${three ? 'Phase space only' : r.out.length > 3 ? 'No spectrum with four products' : peaks.length > 1 ? 'Peaks have equal areas' : ''}</text>${names}`;
  }

  /* ---------- the controls ---------- */
  const drag = (el, f) => {
    const go = (e, start) => { const b = el.getBoundingClientRect(); f(e.clientX - b.left, e.clientY - b.top, start); };
    el.addEventListener('pointerdown', e => { if (e.button) return; el.setPointerCapture(e.pointerId); go(e, true); });
    let next = 0; el.addEventListener('pointermove', e => { if (el.hasPointerCapture(e.pointerId)) { cancelAnimationFrame(next); next = requestAnimationFrame(() => go(e, false)); } });
  };
  drag($('#axis'), x => { if (!S.b) return; const { l, w } = cols(); S.T = clamp((x - l) / w, 1e-4, 1) * S.max; S.T = +S.T.toPrecision(4); aim(); draw(); });
  drag($('#plot'), (x, y, start) => { if (grip) { grip(x, y, start); draw(); } });
  const turn = th => { S.th = clamp(th, 0, Math.PI); if (S.r) { const { k, i } = pair(now()), c = k.lab(S.th, i); if (c.length) S.c = c[0]; } draw(); };
  drag($('#plan'), (x, y) => { const v = $('#plan'); turn(Math.abs(Math.atan2(v.clientHeight / 2 - y, x - v.clientWidth / 2))); });
  $('#plan').addEventListener('keydown', e => { const s = { ArrowLeft: 1, ArrowUp: 1, ArrowRight: -1, ArrowDown: -1 }[e.key]; if (s) { e.preventDefault(); turn(S.th + s / D); } });
  $('#angle').addEventListener('focus', e => e.target.select());
  $('#angle').addEventListener('input', e => { if (e.target.value !== '' && e.target.checkValidity()) turn(+e.target.value / D); });
  $('#slide').addEventListener('input', e => { S.T = +(S.max * (e.target.value / 1000) ** 2).toPrecision(4); aim(); draw(); });
  for (const i of ['#res', '#len']) $(i).addEventListener('input', draw);
  $('#who').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { S.who = +b.dataset.i; aim(); draw(); $(`#who [data-i="${S.who}"]`).focus(); } });
  $('#channel').addEventListener('change', e => pick(S.rows[e.target.value]));
  $('#peaks').addEventListener('click', e => { if (e.target.closest('[data-more]')) { S.all = true; draw(); } const t = e.target.closest('[data-e]'); if (t) { S.ex = +t.dataset.e; S.c = +t.dataset.c; draw(); } });
  const pick = r => { if (r !== S.r) { S.r = r; S.ex = 0; S.all = false; S.who = 1; S.spot = null; } aim(); draw(); };
  $('#rows').addEventListener('click', e => {
    const b = e.target.closest('.r'); if (!b) return;
    if (b.dataset.more !== undefined) { S.all = true; draw(); } else if (b.dataset.x !== undefined) { S.ex = +b.dataset.x; aim(); draw(); } else pick(S.rows[b.dataset.r]);
  });
  $('#views').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { S.view = b.dataset.v; aim(); draw(); } });
  $('#bodies').addEventListener('click', e => { const b = e.target.closest('button'); if (b && +b.dataset.n !== S.n) { S.n = +b.dataset.n; S.ex = 0; S.who = 1; S.spot = null; range(); list(); S.r = S.rows.find(r => r.thr < S.T && r.thr > 0) || S.rows[0] || null; aim(); draw(); } });

  // the fields: a name on its own, or in the beam's a reaction written out
  function enter(field) {
    const text = $('#beam').value.trim(), to = $('#target').value.trim();
    if (/->|→|=>|\(/.test(text)) {
      const r = K.parse(text); if (r.err) return say(r.err, '#beam');
      const thr = K.threshold(r); $('#beam').blur(); return choose(r.a, r.b, r.b ? (S.T > thr ? S.T : +(thr * 1.5 || 1).toPrecision(2)) : 0, 0, r.out);
    }
    const a = K.one(text), b = to ? K.one(to) : null;
    if (!a) return say(`No particle or nuclide “${text}”`, '#beam');
    if (to && !b) return say(`No particle or nuclide “${to}”`, '#target');
    const e = /^at rest$/i.test($('#energy').value.trim()) ? 0 : K.typed($('#energy').value, a.m), e2 = b && $('#against').value.trim() && !/^at rest$/i.test($('#against').value.trim()) ? K.typed($('#against').value, b.m) : 0;
    if (e === null) return say('Write an energy as 6, 100 keV or 1.2 GeV/c', '#energy');
    if (e2 === null) return say('Write an energy as 6, 100 keV or 1.2 GeV/c', '#against');
    const kept = S.a && a.n === S.a.n && (b?.n || '') === (S.b?.n || ''), T = b && !e && !kept ? (a.nuc || b.nuc || a.Le || a.Lm || a.Lt ? 10 : 1000) : e;
    if (kept && e2 === S.T2) { say(''); return energyTo(T); }
    return choose(a, b, T, e2, kept && S.r ? S.r.out : undefined);
  }
  // what the site has by the letters typed, in a list under the field: [name to enter, as it is written, note, order]. The
  // isotopes of an element begin with those without a decay, then go outward from stability.
  const WORDS = ['proton', 'neutron', 'electron', 'positron', 'photon', 'deuteron', 'triton', 'alpha', 'antiproton', 'muon'].map(w => [w, K.one(w).u, w, 0]);
  const DECAY = { a: 'α', 'B-': 'β⁻', EC: 'EC', 'EC+B+': 'β⁺ or EC', 'B+': 'β⁺', p: 'p', n: 'n' }, valley = A => A / (1.98 + 0.0155 * A ** (2 / 3));        // the Z most bound at a mass number
  const LISTED = [...WORDS, ...Object.values(K.P).filter(p => Math.abs(p.id) < 10000).map(p => [p.n, p.u, p.n.replace(/(.*)bar$/, 'anti-$1'), Math.abs(p.id) / 1e4]),
    ...Object.entries(K.DATA.nuc).filter(([k]) => k !== '1n' && k !== '1H').map(([k, [Z, A, , guess, modes]]) => [k, K.nucleus(k).u, modes.map(m => DECAY[m[0]]).filter((d, i, l) => l.indexOf(d) === i).join(', '), (modes.length || guess ? 1 : 0) + Math.abs(Z - valley(A)) / 100])];
  function offers(text) {
    const typed = text.trim(), t = typed.toLowerCase().replace(/^([a-z]{1,2})-?(\d+)$/, '$2$1'), seen = new Set(); if (!t) return [];
    const rank = ([n, u, note]) => { const m = n.toLowerCase(); return m === t || u === typed ? 0 : m.replace(/^\d+/, '') === t ? 1 : m.startsWith(t) || u.startsWith(typed) || note.startsWith(t) ? 2 : 9; };
    return LISTED.map(x => [rank(x), x]).filter(x => x[0] < 9).sort((x, y) => x[0] - y[0] || x[1][3] - y[1][3]).map(x => x[1]).filter(x => !seen.has(x[1]) && seen.add(x[1])).slice(0, 40);
  }
  for (const id of ['#beam', '#target', '#energy', '#against']) {
    const el = $(id), box = $('#l-' + id.slice(1)); let was = '', on = -1;
    const shut = () => { if (!box) return; box.hidden = true; on = -1; el.setAttribute('aria-expanded', 'false'); el.removeAttribute('aria-activedescendant'); };
    const mark = i => { const all = [...box.children]; on = (i + all.length) % all.length; all.forEach((o, j) => o.setAttribute('aria-selected', j === on)); all[on].scrollIntoView({ block: 'nearest' }); el.setAttribute('aria-activedescendant', all[on].id); };
    const take = o => { el.value = o.dataset.n; shut(); el.blur(); };
    el.addEventListener('focus', () => { was = el.value; el.select(); });
    el.addEventListener('blur', () => { shut(); if (el.value !== was) { was = el.value; if (enter(id) !== false) draw(); } });
    el.addEventListener('keydown', e => {
      const open = box && !box.hidden, step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
      if (open && step) { e.preventDefault(); mark(on < 0 && step < 0 ? -1 : on + step); }
      else if (e.key === 'Enter') { if (open && on >= 0) take(box.children[on]); else el.blur(); }
      else if (e.key === 'Escape') { if (open) shut(); else { el.value = was; el.blur(); } }
    });
    if (!box) continue;
    el.addEventListener('input', () => {
      const L = offers(el.value); shut(); if (!L.length) return;
      box.innerHTML = L.map(([n, u, note], i) => `<li id="${box.id}-${i}" role="option" aria-selected="false" data-n="${esc(n)}"><b>${html(u)}</b><span>${esc(note)}</span></li>`).join('');
      box.hidden = false; box.scrollTop = 0; el.setAttribute('aria-expanded', 'true');
    });
    box.addEventListener('mousedown', e => e.preventDefault());        // a click must not take the focus out first
    box.addEventListener('click', e => { const o = e.target.closest('[role=option]'); if (o) take(o); });
  }

  const said = r => `${K.one(r[0]).u}${r[2] ? ' on ' + K.one(r[2].split(' ')[0]).u + (r[2].includes(' ') ? ' head-on' : '') : ' decay'}`;
  $('#ex').innerHTML = EXAMPLES.map((r, i) => `<button type="button" data-i="${i}">${html(said(r))}</button>`).join('');
  $('#ex').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { show(EXAMPLES[b.dataset.i]); $('#ex').hidePopover(); } });
  function show([a, e, t, out], view) {
    const [target, ...against] = t.split(' '), A = K.one(a), B = target ? K.one(target) : null;
    return choose(A, B, K.typed(e, A.m), against.length ? K.typed(against.join(' '), B.m) : 0, out ? out.split(' ').map(K.one) : undefined, view);
  }
  function open() {
    const q = new URLSearchParams(location.hash.slice(1)), a = q.get('b') && K.one(q.get('b')), t = q.get('t'), b = t ? K.one(t) : null, at = k => { const v = parseFloat(q.get(k)); return v >= 0 && isFinite(v) ? v : null; };
    const view = q.get('v') === 'hall' ? 'hall' : 'ways'; if (at('a') !== null) S.th = clamp(at('a'), 0, 180) / D;
    let out = q.get('c') && q.get('c').split(' ').map(K.one); if (out && (out.length < 2 || !out.every(Boolean) || !a || !balanced([a, b].filter(Boolean), out))) out = undefined;
    if (!a || (t && !b) || !choose(a, b, at('e') ?? (b ? (a.nuc || b.nuc || a.Le || a.Lm || a.Lt || a.id === 2112 ? 10 : 1000) : 0), at('e2') || 0, out || undefined, view)) return show(EXAMPLES[0], view);
    if (at('x') && S.r) { S.ex = at('x'); settle(); } if (at('d') > 1 && S.r && at('d') <= S.r.out.length) S.who = at('d');
    aim(); draw();
  }
  const balanced = (I, O) => ['q', 'B', 'Le', 'Lm', 'Lt'].every(k => I.reduce((s, p) => s + p[k], 0) === O.reduce((s, p) => s + p[k], 0));
  let sized = 0; addEventListener('resize', () => { cancelAnimationFrame(sized); sized = requestAnimationFrame(draw); });
  addEventListener('hashchange', open);
  window.KINEMATICS_APP = { S, K, draw, LEVELS };
  open(); document.fonts?.ready.then(draw);
})();
