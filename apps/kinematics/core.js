// Relativistic kinematics of a + b → products, with b at rest or coming head-on, and of decays. No drawing. Energies in
// MeV, kinetic unless said otherwise. The page and tools/check.mjs give it the answer of /api/kinematics/data.
(root => {
  const U = 931494.10242e-3, ME = 0.51099895069;      // the atomic mass unit and the electron's mass, MeV
  const DIGITS = '0123456789+-', UP = '⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻';
  const sup = s => String(s).replace(/[0-9+-]/g, c => UP[DIGITS.indexOf(c)]);
  const plain = s => s.replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻]/g, c => DIGITS[UP.indexOf(c)]);
  const OWN = { gamma: 'γ', nu_e: 'νₑ', nu_mu: 'νμ', nu_tau: 'ντ', neutron: 'n', proton: 'p', Z0: 'Z', h0: 'H', K_L0: 'K⁰L', K_S0: 'K⁰S', Lambda0: 'Λ' };
  const GREEK = { Upsilon: 'Υ', Lambda: 'Λ', Sigma: 'Σ', Omega: 'Ω', Delta: 'Δ', omega: 'ω', eta: 'η', rho: 'ρ', phi: 'φ', psi: 'ψ', chi: 'χ', tau: 'τ', mu: 'μ', pi: 'π', Xi: 'Ξ' };
  const pretty = n => OWN[n] || sup(n.replace(/_(\d)/, (_, d) => '₀₁₂₃₄₅₆₇₈₉'[d]).replace('_', '').replace(/Upsilon|Lambda|Sigma|Omega|Delta|omega|eta|rho|phi|psi|chi|tau|mu|pi|Xi/g, m => GREEK[m]));
  const KEPT = { q: 'charge', B: 'baryon number', Le: 'electron number', Lm: 'muon number', Lt: 'tau number' }, LEPTON = ['Le', 'Lm', 'Lt'], FLAVOUR = ['S', 'C', 'b'];

  // lepton numbers, baryon number, strangeness, charm and bottom from a Monte Carlo number
  function numbers(code) {
    const x = Math.abs(code), s = Math.sign(code), o = { B: 0, Le: 0, Lm: 0, Lt: 0, S: 0, C: 0, b: 0 };
    if (x === 11 || x === 12) o.Le = s; else if (x === 13 || x === 14) o.Lm = s; else if (x === 15 || x === 16) o.Lt = s;
    else if (x === 130 || x === 310) o.S = null;                                  // both K⁰ and its antiparticle
    else if (x > 100) {
      const d = [1000, 100, 10].map(v => Math.floor(x / v) % 10), add = (quark, by) => { if (quark === 3) o.S -= by; if (quark === 4) o.C += by; if (quark === 5) o.b -= by; };
      if (d[0]) { o.B = s; d.forEach(k => add(k, s)); }
      else if (d[1] !== d[2]) { const up = d[1] % 2 ? -s : s; add(d[1], up); add(d[2], -up); }     // the heavier quark is the quark if it is c, the antiquark if s or b
    }
    return o;
  }

  function core(DATA) {
    const P = {}, AT = {}, NAMES = {};
    for (const [id, n, q, m, w, page] of DATA.par) {
      P[id] = { id, n, u: pretty(n), q, m, w, page, ...numbers(id) };
      const quarks = [Math.floor(id / 100) % 10, Math.floor(id / 10) % 10], self = !q && ([22, 23, 25, 130, 310].includes(id) || (id % 10000 > 100 && !(Math.floor(id / 1000) % 10) && quarks[0] === quarks[1]));
      if (self) continue;
      const swap = q && !(Math.floor(id / 1000) % 10), u = pretty(n);             // π⁻ for a meson or lepton with a charge, a bar for the others
      P[-id] = { id: -id, n: swap ? n.replace(/[+-]$/, k => k === '+' ? '-' : '+') : n + 'bar', q: -q, m, w, page, ...numbers(-id),
        u: swap ? u.replace(/[⁺⁻]$/, k => k === '⁺' ? '⁻' : '⁺') : u[0] + '\u0304' + u.slice(1) };
    }
    for (const k in DATA.nuc) { const [Z, A] = DATA.nuc[k]; (AT[Z] ??= {})[A] = k; }
    const LIGHT = { '1n': 'n', '1H': 'p', '2H': 'd', '3H': 't', '4He': 'α' };
    // a nucleus with its excitation energy; the binding of the electrons (keV in the heaviest) is left out, as in tables of Q values
    const nucleus = (k, ex = 0) => {
      const [Z, A, me, guess] = DATA.nuc[k];
      return { id: k, n: k + (ex ? '*' + ex : ''), u: (LIGHT[k] && !ex ? LIGHT[k] : sup(A) + k.replace(/^\d+/, '')) + (ex ? '*' : ''), Z, A, q: Z, m: A * U + me / 1000 - Z * ME + ex, ex, w: 0, guess: !!guess, nuc: true, ...numbers(0), B: A };
    };
    const at = (Z, A) => { const k = AT[Z]?.[A]; return k === '1H' ? P[2212] : k === '1n' ? P[2112] : k && nucleus(k); };

    for (const c in P) { NAMES[P[c].n] ??= +c; NAMES[plain(P[c].u)] ??= +c; }
    Object.assign(NAMES, { p: 2212, n: 2112, g: 22, e: 11, electron: 11, positron: -11, photon: 22, muon: 13, pion: 211, kaon: 321, antiproton: -2212, antineutron: -2112, pbar: -2212, nbar: -2112, 'γ': 22,
      nu: 12, nue: 12, numu: 14, nutau: 16, nubar: -12, nuebar: -12, numubar: -14, nutaubar: -16, K0: 311, KS: 310, KL: 130, K0S: 310, K0L: 130, Lambda: 3122, H: 25, Z: 23, W: 24, higgs: 25 });
    const NUCLEI = { d: '2H', t: '3H', a: '4He', D: '2H', T: '3H', 'α': '4He', alpha: '4He', deuteron: '2H', triton: '3H' };
    // the particle or nucleus a name stands for: pi-, π⁻, nuebar, 7Li, Li-7, 7Be*0.429, 7Be* (its first level, `first`)
    function one(text) {
      const own = NAMES[text.trim()] ?? NAMES[plain(text.trim())];
      if (own !== undefined) return P[own];
      if (/^-?\d+$/.test(text)) return P[text] || null;                             // a Monte Carlo number
      const t = plain(text.trim().normalize('NFD')).replace(/[\u0304\u0305]/g, 'bar').replace(/^(.)bar(.+)$/, '$1$2bar').replace(/^anti-?(.+)$/, '$1bar')
        .replace(/^(?:ν|nu)_?(ₑ|e|μ|mu|τ|tau)?(bar)?$/, (_, f, bar) => 'nu' + ({ 'ₑ': 'e', 'μ': 'mu', 'τ': 'tau' }[f] || f || 'e') + (bar || '')).replace(/^mu$/, 'mu-').replace(/^(proton|neutron)bar$/, 'anti$1');
      const [, base, star, ex] = t.match(/^([^*]+?)(\*(\d*\.?\d*))?$/) || [];
      if (!base) return null;
      const m = base.match(/^([A-Za-z]{1,2})-?(\d{1,3})$/) || [null, ...(base.match(/^(\d{1,3})-?([A-Za-z]{1,2})$/)?.slice(1).reverse() || [])];
      const sym = m[1] && m[1][0].toUpperCase() + m[1].slice(1).toLowerCase(), k = NUCLEI[base] || (sym && m[2] !== '0' && m[2] + sym);
      if (k && DATA.nuc[k] && !(NAMES[t] !== undefined && !NUCLEI[base])) {
        if (star) return ex ? nucleus(k, +ex) : { ...nucleus(k), first: true };
        return k === '1H' ? P[2212] : k === '1n' ? P[2112] : nucleus(k);
      }
      return NAMES[t] !== undefined ? P[NAMES[t]] : null;
    }

    const sum = (list, k) => list.reduce((s, p) => s + p[k], 0);
    const make = (I, O) => ({ a: I[0], b: I[1] || null, out: O, M: sum(O, 'm'), Q: sum(I, 'm') - sum(O, 'm'), text: I.map(p => p.u).join(' + ') + ' → ' + O.map(p => p.u).join(' + ') });
    // a reaction written out, "p + 7Li -> n + 7Be" or "7Li(p,n)7Be"; the last nucleus may be left out
    function parse(text) {
      const t = text.replace(/^\s*(\S+?)\s*\(\s*(\S+?)\s*,\s*([^)]*?)\s*\)\s*(\S*)\s*$/, (_, b, a, o, r) => `${a} ${b} -> ${o.replace(/,/g, ' ')} ${r}`), side = t.split(/->|→|=>/);
      if (side.length !== 2) return { err: 'Write a reaction as p + 7Li -> n + 7Be or 7Li(p,n)' };
      const [i, o] = side.map(s => s.split(/\s+/).filter(w => w && w !== '+')), bad = [...i, ...o].find(w => !one(w));
      if (bad) return { err: `No particle or nuclide “${bad}”` };
      const I = i.map(one), O = o.map(one), left = k => sum(I, k) - sum(O, k);
      if (!I.length || I.length > 2 || !O.length) return { err: 'It needs one or two particles before the arrow' };
      if (Object.keys(KEPT).some(left)) {
        const rest = !LEPTON.some(left) && at(left('q'), left('B'));
        if (!rest) return { err: 'It does not conserve ' + KEPT[Object.keys(KEPT).find(left)] };
        O.push(rest);
      }
      return O.length < 2 ? { err: 'It needs two products or more' } : make(I, O);
    }

    const mom = (T, m) => Math.sqrt(T * (T + 2 * m)), kin = (p, m) => p * p / (Math.hypot(p, m) + m);
    // the total energy, momentum along the beam and mass of what comes in, the beam with T, the target with T2 against it
    function total(r, T, T2 = 0) {
      const p = mom(T, r.a.m);
      if (!r.b) return { E: T + r.a.m, p, w: r.a.m };
      const p2 = mom(T2, r.b.m), s = (r.a.m + r.b.m) ** 2 + 2 * (T * r.b.m + T2 * r.a.m + T * T2 + p * p2);
      return { E: T + T2 + r.a.m + r.b.m, p: p - p2, w: Math.sqrt(s) };
    }
    // the beam energy from which the products can be made
    function threshold(r, T2 = 0) {
      if (!r.b) return r.Q > 0 ? 0 : Infinity;
      const a = r.a.m, b = r.b.m;
      if (!T2) return r.Q >= 0 ? 0 : b ? -r.Q * (a + b + r.M) / (2 * b) : Infinity;
      if (total(r, 0, T2).w >= r.M && a) return 0;
      const X = (r.M ** 2 - a * a - b * b) / 2, u = (X + Math.sqrt(Math.max(0, X * X - a * a * b * b))) / (T2 + b + mom(T2, b));      // u = E + p of the beam
      return Math.max(0, (u + a * a / u) / 2 - a);
    }
    const breakup = (w, x, y) => { const d = (w * w - (x + y) ** 2) * (w * w - (x - y) ** 2); return w > x + y && d > 0 ? Math.sqrt(d) / (2 * w) : 0; };

    // two bodies of mass m1 and m2. `at(c)`: both for the cosine c of the first's angle in the centre of mass; `lab(angle, which)`:
    // the c, one or two, that send body `which` to an angle in the laboratory; `reach[which]`: the angles it can have there
    function two(r, T, T2 = 0, m1 = r.out[0].m, m2 = r.out[1].m) {
      const { E, p, w } = total(r, T, T2), k = breakup(w, m1, m2), open = k > 0, be = p / E, g = E / w, mass = [0, m1, m2], en = [0, Math.hypot(k, m1), Math.hypot(k, m2)];
      const body = (c, i) => {
        const cc = i === 1 ? c : -c, z = g * (k * cc + be * en[i]), y = k * Math.sqrt(Math.max(0, 1 - c * c)), q = Math.hypot(z, y);
        return { p: q, z, y, T: kin(q, mass[i]), th: Math.atan2(y, z), v: q / Math.hypot(q, mass[i]) };
      };
      const lab = (th, i = 1) => {
        if (!open) return [];
        const m = mass[i], A = (w * w + m * m - mass[3 - i] ** 2) / 2, pc = p * Math.cos(th), D = w * w + (p * Math.sin(th)) ** 2, R = A * A - m * m * D;
        if (R < 0) return [];
        const roots = [1, -1].map(sg => (A * pc + sg * E * Math.sqrt(R)) / D).filter(q => q > 1e-9 * k);
        return roots.map(q => Math.max(-1, Math.min(1, g * (q * Math.cos(th) - be * Math.hypot(q, m)) / k)) * (i === 1 ? 1 : -1));
      };
      const reach = [null, 1, 2].map(i => {
        if (!i) return null;
        const v = k / en[i], most = Math.abs(be) > v ? Math.asin(Math.min(1, k / (mass[i] * Math.abs(be) * g))) : Math.PI;
        return most === Math.PI ? [0, most] : be > 0 ? [0, most] : [Math.PI - most, Math.PI];
      });
      return { E, p, w, k, open, be, g, at: c => [null, body(c, 1), body(c, 2)], lab, reach };
    }

    // any number of bodies: the highest energy of each in the centre of mass
    const highest = (r, T, T2 = 0) => { const { w } = total(r, T, T2); return r.out.map(p => { const k = breakup(w, p.m, r.M - p.m); return { p: k, T: kin(k, p.m) }; }); };
    // body i against the rest taken together: its two-body kinematics at the highest energy
    const edge = (r, i, T, T2 = 0) => two(r, T, T2, r.out[i].m, r.M - r.out[i].m);
    // three bodies: how often body i has kinetic energy e at a lab angle, by phase space alone (no scale)
    function spectrum(r, i, th, T, T2 = 0) {
      const { E, p } = total(r, T, T2), m = r.out[i].m, [x, y] = r.out.filter((_, j) => j !== i).map(o => o.m);
      return e => { const q = mom(e, m), M2 = (E - e - m) ** 2 - (p * p + q * q - 2 * p * q * Math.cos(th)); if (E - e - m <= 0 || M2 <= (x + y) ** 2) return 0; const M = Math.sqrt(M2); return q * breakup(M, x, y) / M; };
    }
    // the Dalitz plot of three bodies: its outline in m²(12) and m²(23), and the energies in the centre of mass at a point
    function dalitz(r, T, T2 = 0, n = 120) {
      const { w } = total(r, T, T2), [a, b, c] = r.out.map(p => p.m), x0 = (a + b) ** 2, x1 = (w - c) ** 2;
      if (w <= a + b + c) return null;
      const span = x => { const q = Math.sqrt(x), e2 = (x - a * a + b * b) / (2 * q), e3 = (w * w - x - c * c) / (2 * q), p2 = Math.sqrt(Math.max(0, e2 * e2 - b * b)), p3 = Math.sqrt(Math.max(0, e3 * e3 - c * c)); return [(e2 + e3) ** 2 - (p2 + p3) ** 2, (e2 + e3) ** 2 - (p2 - p3) ** 2]; };
      const low = [], top = [];
      for (let i = 0; i <= n; i++) { const x = Math.max(x0 * (1 + 1e-12), Math.min(x1, x0 + (x1 - x0) * (1 - Math.cos(Math.PI * i / n)) / 2)) || 1e-12, [u, v] = span(x); low.push([x, u]); top.push([x, v]); }
      const outline = [...low, ...top.reverse()], ys = outline.map(q => q[1]);
      return { w, x0, x1, y0: Math.min(...ys), y1: Math.max(...ys), span, outline, at: (x, y) => { const e3 = (w * w + c * c - x) / (2 * w), e1 = (w * w + a * a - y) / (2 * w); return [e1 - a, w - e1 - e3 - b, e3 - c]; } };
    }

    // ---- what a beam and a target can make, by what is conserved, up to a beam energy ----
    const EJECTILES = () => [P[22], P[2112], P[2212], ...['2H', '3H', '3He', '4He'].map(k => nucleus(k)), P[211], P[111], P[-211]];
    const NEUTRINOS = [12, 14, 16], isNu = p => NEUTRINOS.includes(Math.abs(p.id));
    const FREE = [2212, 2112, 3122, 3222, 3212, 3112, 321, 311, 211, 111];       // what a third body is made with
    function ways(a, b, most, T2 = 0, bodies = 2) {
      const I = [a, b], weak = I.some(isNu), tot = Object.fromEntries([...Object.keys(KEPT), ...FLAVOUR].map(k => [k, sum(I, k)])), out = [], seen = new Set();
      const strange = I.some(p => p.S === null) ? [1, -1] : [tot.S];
      const push = O => { const key = O.map(p => p.id).sort().join(); if (seen.has(key)) return; seen.add(key); const r = make(I, O); r.thr = threshold(r, T2); if (r.thr <= most) out.push(r); };
      if (I.some(p => p.nuc)) {
        const lep = LEPTON.some(k => tot[k]), E = EJECTILES();
        const first = bodies === 2 ? (lep ? [11, -11, 12, -12, 13, -13, 14, -14, 15, -15, 16, -16].map(c => [P[c]]) : E.map(p => [p]))
          : lep ? [11, -11, 12, -12, 13, -13, 14, -14].flatMap(c => E.slice(1, 7).map(x => [P[c], x])) : E.slice(1, 7).flatMap((x, i, l) => l.slice(i).map(y => [x, y]));
        for (const x of first) {
          if (LEPTON.some(k => sum(x, k) !== tot[k]) || FLAVOUR.some(k => tot[k])) continue;
          const rest = at(tot.q - sum(x, 'q'), tot.B - sum(x, 'B')); if (rest) push([...x, rest]);
        }
        if (bodies === 2) push(I);
        return order(out);
      }
      const fits = (O, s) => Object.keys(KEPT).every(k => sum(O, k) === tot[k]) && (weak ? O.every(p => !p.S && !p.C && !p.b) : sum(O, 'S') === s && sum(O, 'C') === tot.C && sum(O, 'b') === tot.b);
      const leptons = I.some(p => LEPTON.some(k => p[k])), fine = O => leptons || !O.some(p => LEPTON.some(k => p[k])) || (!tot.B && O.every(p => p.q));
      const ALL = Object.values(P).filter(p => p.S !== null && p.w < 0.15 && Math.abs(p.id) < 10000 && !([23, 24, 25].includes(Math.abs(p.id))) && (weak || !isNu(p)));
      const L = bodies === 2 ? ALL : ALL.filter(p => FREE.includes(Math.abs(p.id)) || LEPTON.some(k => p[k] && tot[k])), pions = [P[211], P[111], P[-211]];
      const light = q => q.slice().sort((x, y) => x.m - y.m || y.q - x.q);
      for (const s of strange) for (let i = 0; i < L.length; i++) for (let j = i; j < L.length; j++)
        for (const third of bodies === 2 ? [[]] : pions.map(p => [p])) { const O = [L[i], L[j], ...third]; if (fits(O, s) && fine(O)) push(light(O)); }
      if (bodies === 2) push(I);
      return order(out);
    }
    const order = l => l.sort((x, y) => x.thr - y.thr || y.Q - x.Q);

    // the decays of a particle (PDG) or of a nuclide's ground state (NuDat), each with `br` or null, and `says`
    function decays(p) {
      if (!p.nuc) return p.id === 2112 && !DATA.dec[2112] ? [] : (DATA.dec[Math.abs(p.id)] || []).map(([br, d, printed, note]) => ({ br, says: note ? '' : printed, ...make([p], d.map(c => P[p.id < 0 && P[-c] ? -c : c])) })).filter(r => r.Q > 0);
      const out = [], add = (mode, pct, O, from = p) => { if (O.every(Boolean)) { const r = { ...make([from], O), a: from, mode, br: pct === null ? null : pct / 100, says: '' }; if (r.Q > 0) out.push(r); } };
      for (const [mode, pct] of DATA.nuc[p.id][4]) {
        const to = (z, a) => at(p.Z + z, p.A + a);
        if (mode === 'a') add('α', pct, [nucleus('4He'), to(-2, -4)]);
        if (mode === 'p') add('p', pct, [P[2212], to(-1, -1)]);
        if (mode === 'n') add('n', pct, [P[2112], to(0, -1)]);
        if (mode === 'B-') add('β⁻', pct, [P[11], P[-12], to(1, 0)]);
        if (/B\+/.test(mode)) add(mode === 'B+' ? 'β⁺' : 'β⁺ or EC', pct, [P[-11], P[12], to(-1, 0)]);
        if (/EC/.test(mode)) add(mode === 'EC' ? 'EC' : 'β⁺ or EC', pct, [P[12], to(-1, 0)], { ...p, m: p.m + ME, q: p.q - 1 });      // with an electron of the atom
      }
      return out;
    }

    // ---- numbers ----
    const num = (x, d = 4) => { if (!isFinite(x)) return '–'; const a = Math.abs(x); return a < 1e-12 ? '0' : x.toFixed(Math.max(0, Math.min(7, d - 1 - Math.floor(Math.log10(a))))).replace('-', '−'); };
    const UNITS = [[1e6, 'TeV'], [1e3, 'GeV'], [1, 'MeV'], [1e-3, 'keV'], [1e-6, 'eV']];
    const energy = (x, d = 4) => { if (Math.abs(x) < 1e-12) return '0'; const [u, n] = UNITS.find(([u]) => Math.abs(x) >= u * 0.99999999) || UNITS[4]; return `${num(x / u, d)} ${n}`; };
    // what is typed as an energy: "6", "100 keV", "1.2 GeV", or a momentum, "1 GeV/c"; the kinetic energy in MeV or null
    const typed = (text, m) => { const x = text.trim().match(/^(\d*\.?\d+(?:e[+-]?\d+)?|\d+\.)\s*([tgmk]?ev)?(\/c)?$/i); if (!x) return null; const v = +x[1] * (UNITS.find(([, n]) => n.toLowerCase() === (x[2] || 'mev').toLowerCase())[0]); return x[3] ? kin(v, m) : v; };
    return { P, DATA, one, at, nucleus, make, parse, total, threshold, two, edge, highest, spectrum, dalitz, ways, decays, mom, kin, num, energy, typed, sup };
  }
  if (typeof module !== 'undefined') module.exports = core; else root.KINEMATICS = core;
})(typeof window === 'undefined' ? globalThis : window);
