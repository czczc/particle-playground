/* The table and what can be worked out from it. No drawing here, so tools/check.mjs can run it too.
   Everything comes from window.PDG_TABLE (the PDG's particles in the Particles app's table, with the 2026 numbers, packed by tools/bake.py
   and asked of the site, /api/particle-flora/table). */
(function (root) {
  'use strict';

  const RAW = root.PDG_TABLE;
  const P = new Map();       // code > 0 -> row
  const NAME = new Map();    // any code -> the table's name

  for (const r of RAW.rows) {
    const dec = r[6].map((c, i) => ({ br: c[0], ds: c[1], i, src: c[2] }));
    const live = dec.filter(c => c.br > 0).sort((a, b) => b.br - a.br);
    P.set(r[0], { pdg: r[0], name: r[1], cls: r[2], q: r[3], m: r[4], w: r[5], dec, live, src: r[7] });
    NAME.set(r[0], r[1]);
  }
  for (const a of RAW.anti) NAME.set(a[0], a[1]);

  const conj = c => (NAME.has(-c) ? -c : c);

  /* The channels with a branching ratio above zero, largest first. An antiparticle gets its particle's, conjugated. */
  function channels(code) {
    const p = P.get(Math.abs(code));
    if (!p) return [];
    return code > 0 ? p.live : p.live.map(c => ({ br: c.br, ds: c.ds.map(conj), i: c.i, src: c.src }));
  }

  /* Whether a channel's number is the PDG's. The others fill what the PDG leaves, from the older table. */
  const fromPDG = c => !!(c.src && c.src[0]);

  /* Which kind of thing a code is, from the numbering scheme (the table's own Class column calls 39 rows "Unknown"). */
  function family(code) {
    const a = Math.abs(code);
    if (a <= 8) return 'quark';
    if (a <= 18) return 'lepton';
    if (a <= 37) return 'boson';
    if (a <= 100) return 'gen';                      // the generator's codes at the end of some channels
    const th = Math.floor(a / 1000) % 10, te = Math.floor(a / 10) % 10;
    if (th === 0) return 'meson';
    if (te === 0) return 'diquark';
    return 'baryon';
  }

  /* What a particle that does not decay in this table is drawn as. */
  function organ(code) {
    const a = Math.abs(code);
    if (a === 22) return 'flower';
    if (a === 11) return 'berry';
    if (a === 12 || a === 14 || a === 16) return 'seed';
    if (a === 2212) return 'hip';
    if (a === 2112) return 'nut';
    const f = family(a);
    if (a <= 5 || a === 21 || a === 81 || a === 82 || f === 'diquark') return 'tendril';
    return 'bud';
  }

  /* ---------- names: the table's spelling, set as a physicist writes it ---------- */

  const GREEK = { nu: 'ν', mu: 'μ', tau: 'τ', pi: 'π', gamma: 'γ', rho: 'ρ', eta: 'η', omega: 'ω', phi: 'φ', psi: 'ψ',
    chi: 'χ', Delta: 'Δ', Lambda: 'Λ', Sigma: 'Σ', Xi: 'Ξ', Omega: 'Ω', Upsilon: 'ϒ' };

  function parts(code) {
    let s = NAME.get(code);
    if (s === undefined) return { base: String(code) };
    if (s === 'proton') return { base: 'p' };
    if (s === 'neutron') return { base: 'n' };
    if (s === 'antiproton') return { base: 'p', bar: true };
    if (s === 'antineutron') return { base: 'n', bar: true };
    let bar = false, tilde = false;
    if (s.endsWith('_bar')) { bar = true; s = s.slice(0, -4); }
    if (s[0] === '~') { tilde = true; s = s.slice(1); }
    const m = /^([^_]+?)(?:_(.+?))?(\+\+|--|\+|-|0)?$/.exec(s);
    if (!m) return { base: s, bar, tilde };
    let base = m[1].replace(/^[A-Za-z]+/, w => GREEK[w] || w).replace('/psi', '/ψ').replace(/"/g, '″').replace(/'/g, '′');
    let sub = m[2] ? m[2].replace(/tau/g, 'τ').replace(/mu/g, 'μ') : '';
    const sup = m[3] ? m[3].replace(/-/g, '−') : '';
    if (tilde) base = base.length === 1 ? base + '̃' : '~' + base;
    return { base, sub, sup, bar };
  }

  const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');

  function nameHTML(code) {
    const p = parts(code);
    let h = p.bar ? '<span class="bar">' + esc(p.base) + '</span>' : esc(p.base);
    if (p.sub && p.sup) h += '<span class="ss"><sup>' + esc(p.sup) + '</sup><sub>' + esc(p.sub) + '</sub></span>';
    else if (p.sub) h += '<sub>' + esc(p.sub) + '</sub>';
    else if (p.sup) h += '<sup>' + esc(p.sup) + '</sup>';
    return '<span class="pn">' + h + '</span>';
  }

  /* ---------- the end of every chain: how many of each stable thing one decay gives, on average ---------- */

  const memo = new Map();
  function harvest(code) {
    if (memo.has(code)) return memo.get(code);
    const out = new Map(), ch = channels(code);
    memo.set(code, out);                              // also stops a loop; the table has none
    if (!ch.length) { out.set(code, 1); return out; }
    for (const c of ch)
      for (const d of c.ds)
        for (const [k, v] of harvest(d)) out.set(k, (out.get(k) || 0) + c.br * v);
    return out;
  }

  /* ---------- kinematics, as on the app's details page: one of five fixes the other four ---------- */

  const HBAR = 6.582119569e-25;      // GeV s
  const HBARC = 1.973269804e-16;     // GeV m

  /* y is the rapidity: v = tanh y, gamma = cosh y, p = m sinh y */
  function kin(m, y) {
    const sh = Math.sinh(y), half = Math.sinh(y / 2);
    return { v: Math.tanh(y), gamma: Math.cosh(y), mom: m * sh, E: m * Math.cosh(y), KE: 2000 * m * half * half };
  }
  function rapidity(m, field, val) {
    if (!isFinite(val)) return NaN;
    if (field === 'v') return val >= 0 && val < 1 ? Math.atanh(val) : NaN;
    if (field === 'gamma') return val >= 1 ? Math.acosh(val) : NaN;
    if (!(m > 0)) return NaN;
    if (field === 'mom') return val >= 0 ? Math.asinh(val / m) : NaN;
    if (field === 'E') return val >= m ? Math.acosh(val / m) : NaN;
    if (field === 'KE') return val >= 0 ? Math.acosh(val / 1000 / m + 1) : NaN;
    return NaN;
  }

  root.FLORA = { P, NAME, channels, fromPDG, family, organ, parts, nameHTML, harvest, kin, rapidity, HBAR, HBARC, conj };
})(typeof window !== 'undefined' ? window : globalThis);
