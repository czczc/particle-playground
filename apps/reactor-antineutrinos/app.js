/* Reactor Antineutrinos: the page. The numbers come from core.js. Energies here are in MeV, core.js has keV. */
{
  const R = window.RNU, { DE, NE, SIGMA } = R, MIX = window.RNU_DATA.mix;
  const $ = (q) => document.querySelector(q), $$ = (q) => [...document.querySelectorAll(q)];
  const FUEL = ['²³⁵U', '²³⁸U', '²³⁹Pu', '²⁴¹Pu'], FCOL = ['#d9482b', '#eba63c', '#23566b', '#86b3ad'], INK = '#1c2a33', DAY = 86400, YEAR = 365.25 * DAY;
  const NCOL = ['#e4572e', '#f2a541', '#f6d55c', '#8fb339', '#3caea3', '#20639b', '#7d2a4a', '#b56576', '#e8919a', '#6d597a', '#99c1b9'], PALE = ['#20639b', '#7d2a4a', '#6d597a'], REST = '#b9ae94';
  const core = (n, p, km) => ({ n, p, km });
  // JUNO's cores and distances: arXiv:2204.13249, table 2. TAO: its talk at ICHEP 2024
  const SITES = {
    JUNO: { cores: [core('Taishan 1', 4.6, 52.77), core('Taishan 2', 4.6, 52.64), core('Yangjiang 1', 2.9, 52.74), core('Yangjiang 2', 2.9, 52.82), core('Yangjiang 3', 2.9, 52.41), core('Yangjiang 4', 2.9, 52.49), core('Yangjiang 5', 2.9, 52.11), core('Yangjiang 6', 2.9, 52.19), core('Daya Bay', 17.4, 215)], tons: 20000, made: 'lab', res: 3.4 },
    TAO: { cores: [core('Taishan 1', 4.6, 0.044)], tons: 1, made: 'lab', res: 2 },
    'One core at 1 km': { cores: [core('Core 1', 3, 1)], tons: 20, made: 'lab', res: 8 },
  }, OWN = 'Your own';
  // free protons come from the share of hydrogen by mass
  const MADE = { lab: ['LAB scintillator', 30 * 1.008 / 246.43], dodecane: ['Dodecane scintillator', 0.774 * 26 * 1.008 / 170.34 + 0.226 * 12 * 1.008 / 120.19], plastic: ['Plastic scintillator', 10 * 1.008 / 118.18], water: ['Water', 2 * 1.008 / 18.015] };
  const MIXES = { power: ['Power reactor', [57.1, 7.6, 29.9, 5.4]], u5: ['²³⁵U alone', [100, 0, 0, 0]], pu9: ['²³⁹Pu alone', [0, 0, 100, 0]] };
  const ON = [1, 60, 600, 3600, 21600, DAY, 2 * DAY, 5 * DAY, 10 * DAY, 30 * DAY, 60 * DAY, 100 * DAY, 200 * DAY, YEAR, 1.5 * YEAR, 2 * YEAR, 5 * YEAR, Infinity], OFF = [0, 1, 2, 5, 10, 20, 30, 60, 120, 300, 600, 1200, 1800, 3600, 7200, 10800, 21600, 43200, DAY, 2 * DAY, 3 * DAY, 5 * DAY, 10 * DAY, 20 * DAY, 30 * DAY, 60 * DAY, 100 * DAY, 200 * DAY, YEAR, 2 * YEAR, 5 * YEAR, 10 * YEAR, 20 * YEAR, 50 * YEAR, 100 * YEAR];
  const S = { view: 'detector', kind: 'able', scale: 'lin', site: 'JUNO', ...structuredClone(SITES.JUNO), inv: false, raw: MIXES.power[1].slice(), on: YEAR, off: 0, win: [4, 6], pick: -1 };

  /* ---------- numbers ---------- */
  const M = R.build(window.RNU_DATA), memo = new Map();
  const once = (k, f) => { if (!memo.has(k)) { if (memo.size > 80) memo.clear(); memo.set(k, f()); } return memo.get(k); };
  const add = (f) => { const o = new Float64Array(NE); for (let i = 0; i < NE; i++) o[i] = f(i); return o; };
  const shares = () => { const s = S.raw.reduce((a, b) => a + b, 0); return S.raw.map((x) => x / s); };
  // while it runs the spectrum is that after a year: what can be detected is then within 0.5% of itself after a day or for ever
  const ran = () => `${S.off ? S.on : YEAR}|${S.off}`, decays = (f) => once(`w${f}|${ran()}`, () => R.decaysPerFission(M, f, S.off ? S.on : YEAR, S.off)), perFuel = (f) => once(`s${f}|${ran()}`, () => R.spectrum(M, decays(f)));
  const weights = () => once(`m${S.raw}|${ran()}`, () => { const w = new Float64Array(M.N); shares().forEach((x, f) => { const d = decays(f); for (let i = 0; i < M.N; i++) w[i] += x * d[i]; }); return w; });
  const total = () => once(`t${S.raw}|${ran()}`, () => { const fr = shares(); return add((i) => fr[0] * perFuel(0)[i] + fr[1] * perFuel(1)[i] + fr[2] * perFuel(2)[i] + fr[3] * perFuel(3)[i]); });
  const running = () => { const t = S.off; S.off = 0; const o = total(); S.off = t; return o; };                 // the spectrum before the shutdown
  const blur = () => once(`b${S.res}`, () => R.blur(S.res / 100));
  // events a day that one antineutrino per fission and bin gives; inv: the ordering, null without oscillation
  const reach = (inv) => once(`r${JSON.stringify(S.cores)}|${inv}`, () => R.reach(S.cores, inv === null ? null : MIX, inv));
  const gain = (inv) => { const k = R.fissions(shares()) * S.tons * R.protons(MADE[S.made][1]) * DAY, g = reach(inv); return add((i) => k * g[i] * SIGMA[i]); };
  const seen = (sp, g) => R.smear(blur(), add((i) => sp[i] * g[i]));
  const sum = (a, lo = 0, hi = 13) => { let s = 0; for (let i = Math.round(lo * 1000 / DE); i < Math.min(NE, Math.round(hi * 1000 / DE)); i++) s += a[i]; return s; };
  // who sends what is between lo and hi, [{i, v, share}]; in the detector by the energy it reconstructs
  function parents(kind, lo = S.win[0], hi = S.win[1]) {
    const w = weights(); let L;
    if (kind === 'seen') { const g = gain(S.inv), a = R.accepted(blur(), lo * 1000, hi * 1000); L = R.contributors(M, w, 0, NE * DE, true, add((i) => g[i] * a[i])); }
    else L = R.contributors(M, w, lo * 1000, hi * 1000, kind === 'able');
    L = L.filter((c) => w[c.i] > 1e-15);
    const key = kind === 'emit' ? 'n' : 'ibd', all = L.reduce((s, c) => s + c[key], 0);
    return L.map((c) => ({ i: c.i, v: c[key], share: c[key] / all }));
  }
  const kindNow = () => (S.view === 'detector' ? 'seen' : S.kind);

  /* ---------- words ---------- */
  const sup = (n) => String(n).replace('-', '⁻').replace(/\d/g, (c) => '⁰¹²³⁴⁵⁶⁷⁸⁹'[c]), esc = (s) => String(s).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
  const num = (x, d = 3) => { const a = Math.abs(x); if (!(a > 0)) return '0'; if (a >= 1e7 || a < 1e-3) { const [m, e] = x.toExponential(d - 1).split('e'); return `${+m} × 10${sup(+e)}`; } return a >= 10 ** d ? Math.round(+x.toPrecision(Math.max(4, d))).toLocaleString('en-US') : String(+x.toPrecision(d)); };
  const time = (t) => { if (t === Infinity) return 'endless'; for (const [n, u] of [[YEAR, 'y'], [DAY, 'd'], [3600, 'h'], [60, 'min'], [1, 's']]) if (t >= n) return `${num(t / n)} ${u}`; return `${num(t * 1000)} ms`; };
  const after = (t) => (t ? `${time(t)} after shutdown` : 'running'), half = (n) => (!n.l ? 'unknown' : n.s ? 'stable' : time(n.t)), pc = (x) => `${x >= 0.9995 ? '100' : x >= 0.0995 ? (100 * x).toFixed(1) : x >= 0.00995 ? (100 * x).toFixed(2) : num(100 * x, 2)}%`, name = (i) => M.nuc[i].label;

  /* ---------- drawing ---------- */
  const K = 2, mid = (i) => (i + 0.5) * K * DE / 1000;                             // points 20 keV apart
  const bins = (a, per) => { const o = []; for (let i = 0; i < NE; i += K) { let s = 0; for (let j = 0; j < K; j++) s += a[i + j]; o.push(s * per / (K * DE / 1000)); } return o; };
  function frame(v, { x0, x1, top, low = 0, log = false, l = 54, unit, step }) {
    const W = v.clientWidth, H = v.clientHeight, r = 14, t = 21, b = 26, w = W - l - r, h = H - b - t, clamp = (y) => Math.max(t - 2, Math.min(H - b, y));
    const X = (e) => l + (e - x0) / (x1 - x0) * w, Y = log ? (y) => clamp(H - b - Math.log(Math.max(y, 1e-300) / low) / Math.log(top / low) * h) : (y) => H - b - (y - low) / (top - low) * h;
    v.setAttribute('viewBox', `0 0 ${W} ${H}`); v.at = { l, w, x0, x1 };
    const ys = []; if (log) for (let d = Math.ceil(Math.log10(low) - 1e-9); 10 ** d <= top; d++) ys.push([10 ** d, d >= 0 && d < 4 ? String(10 ** d) : `10${sup(d)}`]);
    else { const raw = (top - low) / Math.max(2, Math.min(5, h / 42)), p = 10 ** Math.floor(Math.log10(raw)), s = [1, 2, 2.5, 5, 10].map((q) => q * p).find((q) => q >= raw * 0.999); for (let y = Math.ceil(low / s) * s; y <= top * 1.0001; y += s) ys.push([y, top < 2e-3 && y ? num(y, 2) : (+y.toPrecision(6)).toLocaleString('en-US', { maximumFractionDigits: 6 })]); }
    const st = step || (W < 520 ? 2 : 1), xs = []; for (let e = Math.ceil(x0 / st) * st; e <= x1 + 1e-9; e += st) xs.push(e);
    const last = xs.at(-1), edge = X(last) > W - r - 40;
    return { X, Y, W, H, t, base: H - b, right: W - r,
      back: ys.map(([y, s]) => `<path d="M${l},${Y(y)}H${W - r}" stroke="${INK}" stroke-opacity=".11"/><text x="${l - 7}" y="${Y(y) + 5}" text-anchor="end">${s}</text>`).join(''),
      front: `<path d="M${l},${t}V${H - b}H${W - r}" fill="none" stroke="${INK}" stroke-width="1.5"/>${xs.map((e) => `<path d="M${X(e)},${H - b}v5" stroke="${INK}"/><text x="${X(e) + (e === last && edge ? r - 2 : 0)}" y="${H - b + 19}" text-anchor="${e === last && edge ? 'end' : 'middle'}">${e}${e === last ? ' MeV' : ''}</text>`).join('')}<text x="${l + 6}" y="${t - 6}" class="b">${unit}</text>` };
  }
  const path = (F, o, x0, x1) => { let d = '', on = false; o.forEach((y, i) => { const e = mid(i); if (e < x0 || e > x1 || !(y === y)) { on = false; return; } d += `${on ? 'L' : 'M'}${F.X(e).toFixed(1)},${F.Y(y).toFixed(1)}`; on = true; }); return d; };
  const band = (F, hi, lo, x0, x1) => { const a = [], b = []; hi.forEach((y, i) => { const e = mid(i); if (e >= x0 && e <= x1 && y === y) { a.push(`${F.X(e).toFixed(1)},${F.Y(y).toFixed(1)}`); b.push(`${F.X(e).toFixed(1)},${F.Y(lo[i]).toFixed(1)}`); } }); return a.length ? `M${a.join('L')}L${b.reverse().join('L')}Z` : ''; };
  const shade = (F, [x0, x1]) => { const a = F.X(Math.max(x0, Math.min(x1, S.win[0]))), b = F.X(Math.max(x0, Math.min(x1, S.win[1]))); return b > a ? `<rect x="${a}" width="${b - a}" y="${F.t}" height="${F.base - F.t}" fill="${INK}" fill-opacity=".09"/>` : ''; };
  // after a shutdown the height of the plot follows in steps of about 3, so that the fall between two steps is seen: [height, how much closer]
  const closer = (first, most) => { const L = [1, 3, 10, 30, 100, 300, 1000, 3000, 1e4, 3e4, 1e5, 3e5, 1e6, 3e6, 1e7]; const k = S.off && most > 0 ? L.findLast((x) => first / x >= most) || 1 : 1; return [(S.off && most > 0 ? Math.max(first / k, most) : most) * 1.06 || 1, k]; };
  const plus = (a, b) => a.map((x, i) => x + b[i]);

  const zoom = (F, near) => (near > 1 ? `<text class="s" x="${F.right}" y="${F.t - 6}" text-anchor="end">scale × ${num(near)}</text>` : '');
  let now = {};                                                                    // what is drawn, for the reading under the pointer
  function detector() {
    const D = [1.5, 9], g = gain(S.inv), fr = shares(), by = FUEL.map((_, f) => bins(seen(perFuel(f), g), 0.1 * fr[f])), all = by.reduce(plus), E = seen(total(), g), E0 = seen(total(), gain(null)), free = bins(E0, 0.1), other = bins(seen(total(), gain(!S.inv)), 0.1);
    const most = Math.max(...free), ratio = (a) => a.map((x, i) => (free[i] > most * 0.004 && mid(i) > 1.85 ? x / free[i] : NaN)), one = ratio(all), two = ratio(other), before = S.off ? running() : null, [high, near] = closer(before ? Math.max(...bins(seen(before, gain(null)), 0.1)) : 0, Math.max(most, ...all)); now = { all, free, one, two };
    {
      const v = $('#events'), F = frame(v, { x0: D[0], x1: D[1], top: high, unit: v.clientWidth < 480 ? 'Events a day per 100 keV' : `Events a day per 100 keV by ${S.res ? 'reconstructed ' : ''}antineutrino energy` }), lx = F.W > 520 ? F.W - 116 : F.W - 76;
      let lo = all.map(() => 0), s = ''; by.forEach((b, f) => { const hi = plus(lo, b); s += `<path d="${band(F, hi, lo, ...D)}" fill="${FCOL[f]}"/>`; lo = hi; });
      const far = sum(E) < 0.98 * sum(E0), at = free.findIndex((x, i) => i > free.indexOf(most) && x < most * (F.W < 520 ? 0.55 : 0.75));
      v.innerHTML = F.back + shade(F, D) + s + zoom(F, near) + `<path d="${path(F, all, ...D)}" fill="none" stroke="${INK}" stroke-width="1.6"/><path d="${path(F, free, ...D)}" fill="none" stroke="${INK}" stroke-width="1.6" stroke-dasharray="6 4"/>` + F.front
        + (most > 0 ? (far ? `<text class="b h" x="${F.X(mid(at)) + 8}" y="${F.Y(free[at]) - 4}">without oscillation</text>` : '') : `<text x="${F.X(5)}" y="${(F.t + F.base) / 2}" text-anchor="middle">Nothing above 1.806 MeV is left.</text>`) + FUEL.map((n, f) => `<rect x="${lx}" y="${38 + 22 * f}" width="13" height="13" fill="${FCOL[f]}"/><text x="${lx + 20}" y="${49 + 22 * f}">${n}</text>`).join('');
    }
    {
      const v = $('#ratio'), F = frame(v, { x0: D[0], x1: D[1], top: Math.max(1, ...one.filter((x) => x === x)) * 1.02, unit: 'Ratio to no oscillation' }), L = ['normal', 'inverted'];
      v.innerHTML = F.back + shade(F, D) + `<path d="${path(F, two, ...D)}" fill="none" stroke="#8a949a" stroke-width="1.6"/><path d="${path(F, one, ...D)}" fill="none" stroke="#d9482b" stroke-width="2.2"/>` + F.front + `<text x="${F.right}" y="${F.t - 6}" text-anchor="end"><tspan fill="#c43a1e" class="b" style="font-weight:600">${L[+S.inv]}</tspan><tspan dx="9" fill="#6b767c">${L[+!S.inv]}</tspan></text>`;
    }
    const n = sum(E), slow = n < 1, w = sum(E, ...S.win), k = slow ? 365.25 : 1, u = slow ? 'a year' : 'a day';
    $('#sum').innerHTML = `<b>${num(n * k)} ${u}</b><p class="note">${num(sum(E0) * k)} without oscillation${slow ? '' : `, ${num(n * 365.25)} a year`}. All events, before any selection.${S.off ? ' GW is the power before shutdown.' : ''}</p>`;
    $('#range-1 .note').textContent = `${num(w * k)} ${u}. Drag across a plot to change it.`;
    const P = parents('seen'); $('#from').innerHTML = '<thead><tr><th scope="col">From</th><th scope="col">Half-life</th><th scope="col">Share</th></tr></thead><tbody>' + (P.slice(0, 40).map((p) => `<tr><td>${name(p.i)}</td><td>${half(M.nuc[p.i])}</td><td>${pc(p.share)}</td></tr>`).join('') || '<tr><td colspan="3">Nothing is sent at this energy.</td></tr>') + '</tbody>';
  }

  // a nuclide keeps its colour for as long as it is among the leading ones
  const colour = new Map();
  function paint(ids) { for (const i of [...colour.keys()]) if (!ids.includes(i)) colour.delete(i); for (const i of ids) if (!colour.has(i)) colour.set(i, NCOL.find((c) => ![...colour.values()].includes(c))); }
  function products() {
    // the layers lead the chosen range, and after a shutdown the whole spectrum, which soon has nothing left in most ranges
    const kind = S.kind, D = [kind === 'emit' ? 0 : 1.5, 10], before = S.off ? running() : null, per = kind === 'seen' ? 0.1 : 1, w = weights(), g = kind === 'seen' ? gain(S.inv) : null, P = parents(kind), big = (S.off ? parents(kind, 0, 13) : P).slice(0, NCOL.length).map((p) => p.i);
    const weigh = (sp) => bins(kind === 'emit' ? sp : kind === 'able' ? add((i) => sp[i] * SIGMA[i] * 1e43) : seen(sp, g), per), own = (i) => { const o = i * NE; return weigh(add((e) => M.spec[o + e] * w[i])); };
    paint(big); if (S.pick < 0) S.pick = P[0]?.i ?? M.nuc.findIndex((n) => n.z === 37 && n.a === 92);
    const all = weigh(total()), most = Math.max(...all), start = before ? Math.max(...weigh(before)) : most, [high, near] = closer(start, most), floor = (start || 1) * (before ? 1e-6 : 1e-4), share = S.scale === 'share', log = S.scale === 'log', cut = (a) => (share ? a.map((x, i) => (all[i] > most * 1e-5 ? x / all[i] : NaN)) : a), what = kind === 'emit' ? 'Antineutrinos per fission and MeV' : kind === 'able' ? 'Inverse beta decays, 10⁻⁴³ cm² per fission and MeV' : `Events a day per 100 keV ${S.site === OWN ? 'in your own detector' : S.site === 'JUNO' || S.site === 'TAO' ? `in ${S.site}` : 'from one core at 1 km'}, ${S.inv ? 'inverted' : 'normal'} ordering`;
    const v = $('#layers'), F = frame(v, { x0: D[0], x1: D[1], top: share ? 1 : log ? (start || 1) * 1.6 : high, low: log ? floor : 0, log, unit: share ? 'Share of the spectrum' : v.clientWidth < 480 && kind !== 'emit' ? (kind === 'able' ? '10⁻⁴³ cm² per fission and MeV' : 'Events a day per 100 keV') : what });
    let s = '', names = '';
    const taken = [], above = (a) => (log ? a.map((y) => (y > floor ? y : NaN)) : a);
    const label = (i, x, y) => { if (taken.some(([p, q]) => Math.abs(p - x) < 42 && Math.abs(q - y) < 13)) return; taken.push([x, y]); names += `<text class="b" x="${x}" y="${y}" text-anchor="middle" style="pointer-events:none${PALE.includes(colour.get(i)) ? ';fill:#fff' : ''}">${name(i)}</text>`; };
    if (log) for (const i of [...big].reverse()) {
      const b = own(i), on = i === S.pick; s += `<path data-i="${i}" d="${path(F, above(b), ...D)}" fill="none" stroke="${colour.get(i)}" stroke-width="${on ? 4.5 : 2.4}"/>`;
    } else {
      let lo = all.map(() => 0);
      for (const i of [...big].reverse()) {
        const b = cut(own(i)), hi = plus(lo, b); s += `<path data-i="${i}" d="${band(F, hi, lo, ...D)}" fill="${colour.get(i)}" stroke="${i === S.pick ? INK : '#fdf8ec'}" stroke-width="${i === S.pick ? 2.4 : 0.7}"/>`;
        let at = -1, h = 13; b.forEach((y, q) => { const d = F.Y(0) - F.Y(y), e = mid(q); if (e > D[0] + 0.4 && e < D[1] - 0.4 && d > h) { h = d; at = q; } }); if (at >= 0) label(i, F.X(mid(at)), (F.Y(lo[at]) + F.Y(hi[at])) / 2 + 5); lo = hi;
      }
      const top = cut(all), at = top.findIndex((_, q) => mid(q) > (kind === 'emit' ? 1.4 : 3.2)); s = `<path d="${band(F, top, lo, ...D)}" fill="#dcd3bd"/>${s}`;
      if (F.Y(lo[at]) - F.Y(top[at]) > 18) names += `<text class="s" x="${F.X(mid(at))}" y="${(F.Y(lo[at]) + F.Y(top[at])) / 2 + 5}" text-anchor="middle" style="pointer-events:none">all others</text>`;
    }
    now = { all, kind };
    v.innerHTML = F.back + shade(F, D) + s + (share || log ? '' : zoom(F, near)) + `<path d="${path(F, above(cut(all)), ...D)}" fill="none" stroke="${INK}" stroke-width="1.6"/>` + names + F.front;
    const first = P[0]?.share || 1, inWin = kind === 'emit' ? `${num(P.reduce((a, p) => a + p.v, 0))} antineutrinos per fission` : kind === 'able' ? `${num(P.reduce((a, p) => a + p.v, 0))} cm² per fission` : `${num(P.reduce((a, p) => a + p.v, 0))} events a day`;
    $('#range-2 .note').textContent = inWin;
    $('#who').innerHTML = '<thead><tr><th scope="col">Nuclide</th><th scope="col">Half-life</th><th scope="col" colspan="2">Share</th></tr></thead><tbody>' + (P.slice(0, 60).map((p) => `<tr data-i="${p.i}" class="${p.i === S.pick ? 'on' : ''}"><td><button type="button" aria-pressed="${p.i === S.pick}">${name(p.i)}</button></td><td>${half(M.nuc[p.i])}</td><td><i style="width:${(94 * p.share / first).toFixed(1)}%;background:${colour.get(p.i) || REST}"></i></td><td>${pc(p.share)}</td></tr>`).join('') || '<tr><td colspan="4">Nothing is sent at this energy.</td></tr>') + '</tbody>';
    const T = R.totals(total()); $('#per').textContent = `Per fission ${num(T.n)} antineutrinos, ${num(T.above)} of them above 1.806 MeV. The detectable yield is ${num(T.ibd)} cm².`;
    nuclide();
  }

  const MODES = { 1: 'β⁻', 15: 'β⁻n', 155: 'β⁻2n', 1555: 'β⁻3n', 2: 'electron capture or β⁺', 3: 'isomeric transition', 4: 'α', 11: 'double β⁻', 14: 'β⁻α', 5: 'n' };
  function nuclide() {
    const i = S.pick, n = M.nuc[i], o = i * NE, sp = add((e) => M.spec[o + e]), T = R.totals(sp), all = R.totals(total()), w = weights()[i], has = M.perDecay[i] > 0, sym = R.SYM[n.z];
    $('#name').textContent = n.label;
    $('#says').innerHTML = `Half-life ${half(n)}.${n.md?.length ? ` ${n.md.map((m) => `${MODES[m[0]] || 'mode ' + m[0]} ${pc(m[1])}${m[2] >= 0 && n.md.filter((k) => k[0] === m[0]).length > 1 ? ` to ${name(m[2])}` : ''}`).join(', ')}.` : ''}${n.qBeta ? ` Q(β⁻) ${num(n.qBeta / 1000, 4)} MeV.` : ''} ${num(w)} decays per fission${has ? `, ${pc(w * T.ibd / all.ibd || 0)} of the detectable yield` : ''}. ${!n.l ? 'It has no decay data and its antineutrinos are not counted.' : n.f ? 'Its spectrum is calculated, not measured.' : has || n.s ? '' : 'The library has no β⁻ spectrum for it.'} ${n.l ? `<a href="../nuclide/${sym}-${n.a}">Nuclide page</a> <a href="../nuclide-island/#p=${n.a}${sym}">Nuclide Island</a>` : ''}`;
    const v = $('#own'), q = bins(sp, 1), F = frame(v, { x0: 0, x1: 10, top: Math.max(...q) * 1.08 || 1, step: v.clientWidth < 270 ? 5 : 2, l: 46, unit: v.clientWidth < 270 ? 'Per decay and MeV' : 'Antineutrinos per decay and MeV' });
    v.innerHTML = F.back + (has ? `<path d="${band(F, q, q.map(() => 0), 0, 10)}" fill="${colour.get(i) || REST}"/><path d="${path(F, q, 0, 10)}" fill="none" stroke="${INK}" stroke-width="1.5"/>` : '') + F.front;
    const br = n.f ? [] : (n.b || []).slice().sort((a, b) => b[1] - a[1]).slice(0, 12), row = (h, a, b, c) => `<tr${h ? ' class="h"' : ''}>${[a, b, c].map((x) => (h ? `<th scope="col">${x}</th>` : `<td>${x}</td>`)).join('')}</tr>`;
    $('#facts').innerHTML = row(1, 'Yield, %', 'independent', 'cumulative') + FUEL.map((f, k) => row(0, f, num(100 * n.yi[k]), num(100 * n.yc[k]))).join('') + (br.length ? row(1, 'End point, MeV', '', '%') + br.map((b) => row(0, num(b[0] / 1000, 4), '', num(100 * b[1]))).join('') : '');
  }

  let asked = 0, linking = 0, playing = 0;
  function draw() { cancelAnimationFrame(asked); asked = requestAnimationFrame(() => { (S.view === 'detector' ? detector : products)(); if (!playing) { clearTimeout(linking); linking = setTimeout(link, 100); } }); }

  /* ---------- the link ---------- */
  function link() {
    const h = [], put = (k, v) => h.push(`${k}=${encodeURIComponent(v).replace(/%2C/g, ',').replace(/%3B/g, ';').replace(/%20/g, '+')}`);
    if (S.view === 'products') { put('v', 'products'); if (S.kind !== 'able') put('s', S.kind); if (S.scale !== 'lin') put('y', S.scale); if (S.pick >= 0) put('k', M.nuc[S.pick].plain); }
    if (S.site === OWN) { put('c', S.cores.map((c) => `${c.n.replace(/[,;]/g, ' ')},${c.p},${c.km}`).join(';')); put('t', S.tons); put('h', S.made); put('r', S.res); } else if (S.site !== 'JUNO') put('site', S.site);
    if (S.inv) put('o', 'io'); if (String(S.raw) !== String(MIXES.power[1])) put('f', S.raw.join()); if (S.off) { put('off', S.off); if (S.on !== YEAR) put('on', S.on === Infinity ? 'ever' : S.on); } if (String(S.win) !== '4,6') put('w', S.win.join());
    history.replaceState(null, '', h.length ? `#${h.join('&')}` : location.pathname + location.search);
  }
  function read() {
    const q = new URLSearchParams(location.hash.slice(1)), at = (k, lo, hi) => { const x = parseFloat(q.get(k)); return x >= lo && x <= hi ? x : null; };
    if (q.get('v') === 'products') S.view = 'products'; if (['emit', 'seen'].includes(q.get('s'))) S.kind = q.get('s'); if (['log', 'share'].includes(q.get('y'))) S.scale = q.get('y');
    if (Object.hasOwn(SITES, q.get('site') || '')) { S.site = q.get('site'); Object.assign(S, structuredClone(SITES[S.site])); }
    const cores = (q.get('c') || '').split(';').map((c) => c.split(',')).filter((c) => c.length === 3 && +c[1] > 0 && +c[2] > 0 && +c[1] < 1e4 && +c[2] < 1e5).slice(0, 60).map(([n, p, km]) => core(n.slice(0, 40), +p, +km));
    if (cores.length) { S.site = OWN; S.cores = cores; S.tons = at('t', 1e-6, 1e9) ?? S.tons; S.res = at('r', 0, 30) ?? S.res; if (Object.hasOwn(MADE, q.get('h') || '')) S.made = q.get('h'); }
    S.inv = q.get('o') === 'io'; const f = (q.get('f') || '').split(',').map(Number); if (f.length === 4 && f.every((x) => x >= 0 && x < 1e6) && f.some((x) => x > 0)) S.raw = f;
    const on = q.get('on') === 'ever' ? Infinity : +q.get('on'); if (ON.includes(on)) S.on = on; S.off = at('off', 1, OFF.at(-1)) ?? 0;
    const w = (q.get('w') || '').split(',').map(Number); if (w.length === 2 && w[0] >= 0 && w[1] > w[0] && w[1] <= 13) S.win = w;
    const k = find(q.get('k') || ''); if (k >= 0) S.pick = k;
  }
  function find(text) {
    const m = String(text).trim().match(/^(?:(\d{1,3})\s*-?\s*([A-Za-z]{1,2})|([A-Za-z]{1,2})\s*-?\s*(\d{1,3}))\s*(m\d?)?$/i); if (!m) return -1;
    const a = +(m[1] || m[4]), s = (m[2] || m[3]).toLowerCase(), z = R.SYM.findIndex((x) => x.toLowerCase() === s), iso = m[5] ? +m[5].slice(1) || 1 : 0;
    return M.nuc.findIndex((n) => n.z === z && n.a === a && n.m === iso);
  }

  /* ---------- controls ---------- */
  const press = (sel, key, v) => $$(`${sel} button`).forEach((b) => b.setAttribute('aria-pressed', b.dataset[key] === v)), option = (v, t, on) => `<option value="${esc(v)}"${on ? ' selected' : ''}>${esc(t)}</option>`;
  function show() {                                                                // all controls as the state has them
    const det = S.view === 'detector', mix = Object.keys(MIXES).find((k) => String(MIXES[k][1]) === String(S.raw));
    press('#views', 'v', S.view); press('#kind', 'k', S.kind); press('#scale', 's', S.scale); press('#order', 'o', S.inv ? 'io' : 'no');
    $('#detector').hidden = !det; $('#products').hidden = det; $('#kind').hidden = $('#scale').hidden = det; $$('.det').forEach((e) => { e.hidden = !det; });
    const home = det ? $('.left') : $('.bar'); if ($('#fuel').parentNode !== home) { home.append($('#fuel')); $(det ? '.mid' : '.spec').append($('#stop')); }      // one set of fields for both views
    $('#site').innerHTML = Object.keys(SITES).map((s) => option(s, s, s === S.site)).join('') + (S.site === OWN ? option(OWN, OWN, true) : '');
    $('#made').value = S.made; $('#tons').value = S.tons; $('#res').value = S.res; $('#on').value = S.on; clock();
    $('#mix').innerHTML = Object.entries(MIXES).map(([k, [t]]) => option(k, t, k === mix)).join('') + (mix ? '' : option('', 'Your own', true)); S.raw.forEach((x, f) => { $(`#f${f}`).value = x; });
    { const s = S.raw.reduce((a, b) => a + b, 0); $('#over').hidden = Math.abs(s - 100) < 0.05; $('#over').textContent = `These add up to ${num(s, 4)} and are scaled to 100.`; }
    $$('.win').forEach((e) => { const [a, b] = e.querySelectorAll('input'); a.value = S.win[0]; b.value = S.win[1]; });
  }
  // the time since the shutdown: a slider over the steps of OFF, evenly apart; between two of them the time is interpolated in its logarithm
  const where = (t) => { if (!t) return 0; const i = Math.max(1, OFF.findLastIndex((x) => x <= t)); return i >= OFF.length - 1 ? OFF.length - 1 : i + Math.log(t / OFF[i]) / Math.log(OFF[i + 1] / OFF[i]); };
  const when = (p) => { const i = Math.floor(p); return p < 1 ? (p < 0.5 ? 0 : OFF[1]) : i >= OFF.length - 1 ? OFF.at(-1) : +(OFF[i] * (OFF[i + 1] / OFF[i]) ** (p - i)).toPrecision(3); };
  function clock(p = where(S.off)) { const e = $('#off'), t = S.off ? time(S.off) : 'running'; e.value = p; e.setAttribute('aria-valuetext', after(S.off)); $('#off-t').textContent = t; $('#ran').classList.toggle('idle', !S.off); $('#sum').ariaLive = playing ? 'off' : 'polite'; }
  function halt() { if (!playing) return; cancelAnimationFrame(playing); playing = 0; $('#play').textContent = 'Play'; clock(); draw(); }
  function play() {
    if (playing) return halt();
    const from = where(S.off) >= OFF.length - 1 ? 0 : where(S.off), t0 = performance.now(), pace = 2.4;                 // steps a second
    const go = (t) => { const p = Math.min(OFF.length - 1, from + Math.max(0, t - t0) / 1000 * pace); S.off = when(p); clock(p); draw(); if (p >= OFF.length - 1) halt(); else playing = requestAnimationFrame(go); };
    $('#play').textContent = 'Pause'; playing = requestAnimationFrame(go);
  }
  const table = () => { $('#cores tbody').innerHTML = S.cores.map((c, i) => `<tr data-c="${i}"><td><input type="text" data-f="n" value="${esc(c.n)}" aria-label="Name of core ${i + 1}"></td><td><input type="number" data-f="p" value="${c.p}" min="0" step="any" inputmode="decimal" aria-label="Power in GW"></td><td><input type="number" data-f="km" value="${c.km}" min="0" step="any" inputmode="decimal" aria-label="Distance in km"></td><td><button type="button" aria-label="Remove ${esc(c.n)}"${S.cores.length > 1 ? '' : ' hidden'}>×</button></td></tr>`).join(''); };
  const changed = () => { show(); draw(); }, own = () => { S.site = OWN; changed(); };
  const window_ = (a, b) => { S.win = [Math.max(0, a), Math.min(13, b)]; $$('.win').forEach((e) => { const q = e.querySelectorAll('input'); q[0].value = S.win[0]; q[1].value = S.win[1]; }); draw(); };
  const pick = (i) => { S.pick = i; draw(); };

  function drags(v) {
    let a = null, moved = false; const tip = $('#tip'), r5 = (x) => Math.round(x * 20) / 20, at = (e) => { const p = v.at, x = e.clientX - v.getBoundingClientRect().left; return Math.max(p.x0, Math.min(p.x1, p.x0 + (x - p.l) / p.w * (p.x1 - p.x0))); };
    v.addEventListener('pointerdown', (e) => { if (e.button) return; a = at(e); moved = false; });
    v.addEventListener('pointermove', (e) => {
      const b = at(e);
      if (a !== null && Math.abs(a - b) > 0.08) { if (!moved) { moved = true; v.setPointerCapture(e.pointerId); } if (r5(a) !== r5(b)) window_(r5(Math.min(a, b)), r5(Math.max(a, b))); }
      const i = Math.floor(b * 1000 / DE / K), L = ['normal', 'inverted']; if (!now.all) return;
      const best = v.id === 'ratio' ? [] : parents(kindNow(), Math.max(0, b - 0.05), b + 0.05).slice(0, 3);
      tip.innerHTML = `<b>${b.toFixed(2)} MeV</b> ` + (v.id === 'ratio' ? `${L[+S.inv]} ${now.one[i] === now.one[i] ? num(now.one[i]) : 'none'}, ${L[+!S.inv]} ${now.two[i] === now.two[i] ? num(now.two[i]) : 'none'}` : num(now.all[i]) + (v.id === 'events' ? `, ${num(now.free[i])} without oscillation` : '')) + (best.length ? `<br>${best.map((p) => `${name(p.i)} ${pc(p.share)}`).join(', ')}` : '');
      tip.hidden = false; const w = tip.offsetWidth, h = tip.offsetHeight; tip.style.left = `${Math.max(6, Math.min(innerWidth - w - 6, e.clientX + 14))}px`; tip.style.top = `${e.clientY - h - 12 < 6 ? e.clientY + 18 : e.clientY - h - 12}px`;
    });
    for (const k of ['pointerup', 'pointercancel']) v.addEventListener(k, () => { a = null; });
    v.addEventListener('pointerleave', () => { tip.hidden = true; });
    v.addEventListener('click', (e) => { const i = e.target.dataset?.i; if (!moved && i !== undefined) pick(+i); });
  }

  const state = () => `${S.raw.map((x, f) => `${M.data.fuels[f].name} ${num(100 * shares()[f])}%`).join(', ')}, ${S.off ? `${after(S.off)}, ran for ${time(S.on)}` : 'running'}`, place = () => `${S.cores.map((c) => `${c.n} ${c.p} GW ${c.km} km`).join('; ')}; ${S.tons} t ${MADE[S.made][0]}; ${S.res}% at 1 MeV; ${S.inv ? 'inverted' : 'normal'} ordering`;
  function csv() {
    const e = total(), E = seen(e, gain(S.inv)), E0 = seen(e, gain(null)), a = reach(S.inv), b = reach(null), x = DE / 1000, f = (v) => v.toExponential(5);
    const text = ['# Reactor antineutrinos by summation, ENDF/B-VIII.1', `# ${state()}`, `# ${place()}`, '# events are by reconstructed antineutrino energy, before any selection', 'E_low_MeV,E_high_MeV,antineutrinos_per_fission_per_MeV,ibd_yield_1e-43cm2_per_fission_per_MeV,survival_all_cores,events_per_day_per_MeV,events_per_day_per_MeV_without_oscillation', ...Array.from({ length: NE }, (_, i) => `${(i * x).toFixed(2)},${((i + 1) * x).toFixed(2)},${f(e[i] / x)},${f(e[i] * SIGMA[i] * 1e43 / x)},${(a[i] / b[i]).toFixed(6)},${f(E[i] / x)},${f(E0[i] / x)}`)].join('\n') + '\n';
    const l = document.createElement('a'); l.href = URL.createObjectURL(new Blob([text], { type: 'text/csv' })); l.download = 'reactor-antineutrinos.csv'; l.click(); setTimeout(() => URL.revokeObjectURL(l.href), 2000);
  }
  async function copy(b) {
    const kind = kindNow(), P = parents(kind).slice(0, 60);
    let done = true; await navigator.clipboard.writeText([`# ${S.win.join(' to ')} MeV; ${state()}${kind === 'seen' ? `; ${place()}` : ''}`, `Nuclide\tHalf-life\t${{ emit: 'Antineutrinos per fission', able: 'IBD yield per fission, cm2', seen: 'Events a day' }[kind]}\tShare, %`, ...P.map((p) => `${M.nuc[p.i].plain}\t${half(M.nuc[p.i])}\t${p.v.toExponential(4)}\t${(100 * p.share).toFixed(3)}`)].join('\n')).catch(() => { done = false; });
    b.textContent = done ? 'Copied' : 'Not copied'; setTimeout(() => { b.textContent = 'Copy list'; }, 1400);
  }

  function wire() {
    $('#made').innerHTML = Object.entries(MADE).map(([k, [t]]) => option(k, t)).join(''); $('#on').innerHTML = ON.map((t) => option(t, time(t))).join('');
    $('.shares').insertAdjacentHTML('afterend', '<p id="over" class="note" role="status" hidden></p>');
    for (const [id, more] of [['#range-1', ''], ['#range-2', '']]) $(id).innerHTML = `<span class="win"><input type="number" min="0" max="13" step="any" inputmode="decimal" aria-label="From, MeV"> to <input type="number" min="0" max="13" step="any" inputmode="decimal" aria-label="To, MeV"> MeV</span><p class="note">${more}</p>`;
    const seg = (id, key, set) => $(id).addEventListener('click', (e) => { const v = e.target.closest('button')?.dataset[key]; if (v) { set(v); changed(); } });
    seg('#views', 'v', (v) => { S.view = v; }); seg('#kind', 'k', (v) => { S.kind = v; }); seg('#scale', 's', (v) => { S.scale = v; }); seg('#order', 'o', (v) => { S.inv = v === 'io'; });
    $('#site').onchange = (e) => { if (!SITES[e.target.value]) return; S.site = e.target.value; Object.assign(S, structuredClone(SITES[S.site])); table(); changed(); };
    const field = (id, ok, set) => { $(id).onchange = (e) => { const x = parseFloat(e.target.value); if (ok(x)) set(x); else changed(); }; };
    field('#tons', (x) => x > 0 && x <= 1e9, (x) => { S.tons = x; own(); }); field('#res', (x) => x >= 0 && x <= 30, (x) => { S.res = x; own(); }); $('#made').onchange = (e) => { S.made = e.target.value; own(); };
    $('#mix').onchange = (e) => { if (MIXES[e.target.value]) { S.raw = MIXES[e.target.value][1].slice(); changed(); } };
    for (let f = 0; f < 4; f++) field(`#f${f}`, (x) => x >= 0 && x < 1e6 && S.raw.reduce((s, y, k) => s + (k === f ? x : y), 0) > 0, (x) => { S.raw[f] = x; changed(); });
    $('#on').onchange = (e) => { S.on = Number(e.target.value); draw(); }; 
    $('#off').max = OFF.length - 1; const jump = (i) => { halt(); S.off = OFF[Math.max(0, Math.min(OFF.length - 1, i))]; clock(); draw(); };
    $('#off').addEventListener('input', (e) => jump(Math.round(e.target.value)));
    $('#off').addEventListener('keydown', (e) => { const d = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key]; if (d) { e.preventDefault(); jump(d > 0 ? Math.floor(where(S.off) + 1.001) : Math.ceil(where(S.off) - 1.001)); } });
    $('#play').onclick = play;
    $('#cores').addEventListener('change', (e) => { const c = S.cores[e.target.closest('tr').dataset.c], k = e.target.dataset.f, x = parseFloat(e.target.value); if (k === 'n') c.n = e.target.value.trim().slice(0, 40) || 'Core'; else if (x > 0 && x < 1e5) c[k] = x; e.target.value = c[k]; own(); });
    $('#cores').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { S.cores.splice(+b.closest('tr').dataset.c, 1); table(); own(); $('#add').focus(); } });
    $('#add').onclick = () => { const c = S.cores.at(-1); S.cores.push(core(`Core ${S.cores.length + 1}`, c.p, c.km)); table(); own(); const last = $('#cores tbody tr:last-child [data-f=p]'); last.focus(); last.select(); };
    $$('.win').forEach((e) => e.addEventListener('change', () => { const [a, b] = [...e.querySelectorAll('input')].map((q) => parseFloat(q.value)); if (a >= 0 && b > a && b <= 13) window_(a, b); else changed(); }));
    $('#who').addEventListener('click', (e) => { const r = e.target.closest('[data-i]'); if (r) { const key = e.detail === 0; pick(+r.dataset.i); if (key) requestAnimationFrame(() => $('#who tr.on button')?.focus()); } });
    $$('[data-csv]').forEach((b) => { b.onclick = csv; }); $$('[data-copy]').forEach((b) => { b.onclick = () => copy(b); });
    const form = $('#find'), q = $('#q'), open = (i) => { q.value = ''; q.setCustomValidity(''); pick(i); };
    form.addEventListener('submit', (e) => { e.preventDefault(); const i = find(q.value); if (i >= 0) open(i); else { q.setCustomValidity('Not among the fission products here. Write it as 92Rb or Rb-92.'); q.reportValidity(); } }); q.addEventListener('input', () => q.setCustomValidity(''));
    // the site suggests nuclides as a name is typed (../static/suggest.js); kept are the fission products, isomers after their ground state
    form.suggestions = (items) => items.flatMap((x) => ['', 'm', 'm2'].map((m) => find(x.slug + m)).filter((i) => i >= 0)).slice(0, 8).map((i) => ({ label: name(i), note: half(M.nuc[i]), pick: () => open(i) }));
    for (const id of ['#events', '#ratio', '#layers']) drags($(id));
    $('[commandfor=about].tool').addEventListener('click', about, { once: true });
    addEventListener('hashchange', () => { Object.assign(S, { view: 'detector', kind: 'able', scale: 'lin', site: 'JUNO', ...structuredClone(SITES.JUNO), raw: MIXES.power[1].slice(), on: YEAR, off: 0, win: [4, 6], pick: -1 }); read(); table(); changed(); });
    new ResizeObserver(draw).observe($('main'));
  }

  /* ---------- sources ---------- */
  function about() {
    const one = (f) => [0, 1, 2, 3].map((j) => +(j === f)), text = MIX.text, to = (u, t) => `<a href="${u}" target="_blank" rel="noopener">${t}</a>`, ax = (n) => to(`https://arxiv.org/abs/${n}`, `arXiv:${n}`);
    const y = FUEL.map((_, f) => [false, true].map((all) => (R.totals(R.spectrum(M, R.weights(M, one(f), Infinity, 0, all))).ibd * 1e43).toFixed(2))), lit = [['6.69 ± 0.15', '6.28', '6.17 ± 0.17'], ['10.1', '10.14', ''], ['4.36 ± 0.11', '4.42', '4.27 ± 0.26'], ['6.05', '6.23', '']];
    const t = total(), calc = R.spectrum(M, weights().map((v, i) => (M.nuc[i].f ? v : 0))), part = (e) => (sum(t, e) > 0 ? pc(sum(calc, e) / sum(t, e)) : 'none');
    $('#about-b').innerHTML = `
<p>The spectrum adds up the β⁻ decays of ${M.N.toLocaleString('en-US')} nuclides with the fission yields and decay data of ${to('https://www.nndc.bnl.gov/endf-releases/?version=B-VIII.1', 'ENDF/B-VIII.1')}. Yields are for thermal neutrons on ²³⁵U, ²³⁹Pu and ²⁴¹Pu, and for 0.5 MeV neutrons on ²³⁸U.</p>
<h3>Detector</h3>
<ul>
<li>Events are inverse beta decays on free protons, with the cross section of Strumia and Vissani (Phys. Lett. B 564, 42, eq. 25). There is no selection, efficiency or background.</li>
<li>Fissions follow from the thermal power and the energies per fission of Ma et al. (Phys. Rev. C 88, 014605). All cores have the same fuel and stop together.</li>\n<li>While running, the spectrum is the one after a year. After one day or for ever, the events differ from it by less than 0.5%. The time a reactor ran counts after shutdown, when only long-lived products are left.</li>
<li>Free protons follow from the mass and the hydrogen in C₁₈H₃₀ (LAB), dodecane with 20% pseudocumene, polyvinyltoluene (plastic) or water.</li>
<li>Oscillation is with three flavours in vacuum. The ${to('https://pdg.lbl.gov/', 'PDG 2026')} values are sin²θ₁₂ = ${text.s12}, sin²θ₁₃ = ${text.s13}, Δm²₂₁ = ${text.dm21} and Δm²₃₂ = ${text.dm32[0]} (normal) or ${text.dm32[1]} (inverted). Matter would raise the events at 52.5 km by about 1%. ${to('https://czczc.github.io/nuglass/', 'NuGlass')} has matter effects.</li>
<li>The curve of the other ordering uses the PDG’s splittings for that ordering. An experiment fits them too, so it sees a smaller difference.</li>
<li>The visible energy E of the positron is spread by σ/√E with E in MeV. The energy shown is the reconstructed E plus 0.78 MeV.</li>
<li>JUNO’s cores are from ${ax('2204.13249')}, with Daya Bay’s as one. Its paper has 15.1 events a day from Taishan and 29.0 from Yangjiang after a selection that keeps 82.2%. The resolution of 3.4% is from ${ax('2511.14590')}. TAO is 44 m from its core (${to('https://indico.cern.ch/event/1291157/contributions/5899076/', 'ICHEP 2024')}), with 1 t inside its fiducial cut and about 2% at 1 MeV.</li>
</ul>
<h3>Fission products</h3>
<ul>
<li>Each product starts at its independent yield and decays with the library’s half-lives and branchings, including isomers and delayed neutrons. Neutron capture on fission products is not included.</li>
<li>Branches have the allowed shape with a point-nucleus Fermi function, or the unique forbidden shape where the library says so. Finite-size, radiative and weak-magnetism corrections are not applied.</li>
<li>For 273 nuclides the library has only a calculated spectrum. They supply ${part(0)} of all antineutrinos here, ${part(1.81)} above 1.806 MeV and ${part(8)} above 8 MeV.</li>
<li>Most decay schemes come from germanium detectors, which miss weak feeding of high levels and so overestimate high-energy branches. Total absorption measurements avoid this. The library uses them for only some nuclides, and its 95% ground-state branch of ⁹²Rb is above the 87.5 ± 2.5% (Phys. Rev. Lett. 115, 102503) and 91 ± 3% (Phys. Rev. Lett. 117, 092501) measured with them.</li>
</ul>
<h3>Accuracy</h3>
<p>Yields of inverse beta decay per fission in equilibrium, in 10⁻⁴³ cm².</p>
<table><thead><tr><th>Fuel</th><th>This page</th><th>Library’s cumulative yields</th><th>Huber and Mueller model</th><th>Summation, Estienne et al. 2019</th><th>Daya Bay, measured</th></tr></thead><tbody>${FUEL.map((f, k) => `<tr><td>${f}</td>${[...y[k], ...lit[k]].map((x) => `<td>${x}</td>`).join('')}</tr>`).join('')}</tbody></table>
<p>The model, the measured values and the fuel shares of a power reactor are from Daya Bay (Phys. Rev. Lett. 118, 251801). The other summation is from Phys. Rev. Lett. 123, 022502.</p>
<p><a href="../fission-sands/">Fission Sands</a> pours the same spectrum fission by fission.</p>`;
  }

  read(); $('.bar').hidden = false; $('main').hidden = false; wire(); table(); show(); draw();
  window.REACTOR = { S, M, events: (inv = S.inv) => sum(seen(total(), gain(inv))), parents };
}
