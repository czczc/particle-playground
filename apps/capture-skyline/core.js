/* Capture Skyline, and Neutron Captures with it: everything that is not drawing. Reads window.CAPGAM (the site's /api/capture-skyline/datasets), exposes window.CORE.
   Also runs under node for tools/check.mjs. */
(function (root) {
  'use strict';
  const C = root.CAPGAM;
  const SUP = '⁰¹²³⁴⁵⁶⁷⁸⁹';
  const sup = n => String(n).replace(/\d/g, c => SUP[+c]);

  /* ---- datasets, unpacked ---- */
  const DS = C.ds.map((d, k) => {
    const toks = d.e.split('|'), n = toks.length;
    const E = new Float64Array(n);
    for (let j = 0; j < n; j++) E[j] = parseFloat(toks[j]);
    let imax = 0;
    for (const v of d.i) if (v != null && v > imax) imax = v;
    // painter's order: no intensity first, then weak to strong
    const ord = Array.from({ length: n }, (_, j) => j).sort((a, b) => (d.i[a] == null ? -1 : d.i[a]) - (d.i[b] == null ? -1 : d.i[b]));
    return {
      k, z: d.z, a: d.a, sym: d.sym, dsid: d.dsid, file: d.file, mod: d.mod, pdf: d.pdf, xs: d.xs, nr: d.nr, sn: d.sn, ab: d.ab,
      n, toks, E, I: d.i, P: d.p, imax, ord, abs: d.nr != null,
      name: sup(d.a) + d.sym, product: sup(d.a + 1) + d.sym, element: C.el[d.z][1],
    };
  });
  // datasets of one target, in order
  const byTarget = new Map();
  for (const d of DS) { const key = d.z * 1000 + d.a; if (!byTarget.has(key)) byTarget.set(key, []); byTarget.get(key).push(d); }
  for (const d of DS) {
    const sib = byTarget.get(d.z * 1000 + d.a);
    d.sib = sib.length; d.sibIndex = sib.indexOf(d);
    // what CapGam's dataset name adds after the reaction, e.g. "PRIMARY", "GG COIN"
    const m = d.dsid.match(/E\s*=\s*TH(?:ERMAL)?\s*[:,]?\s*(.*)$/i);
    d.tag = m && m[1] ? m[1].replace(/^[:,\s]+/, '').trim() : '';
  }

  /* ---- formatting, as the evaluator wrote it ---- */
  // "4745.0 8" -> "4745.0(8)", "5624 AP" -> "≈5624", "2223.245 3" -> "2223.245(3)"
  function fmtTok(tok) {
    const p = tok.trim().split(/\s+/);
    if (p.length === 1) return p[0];
    if (/^\d+$/.test(p[1])) return p[0] + '(' + p[1] + ')';
    if (p[1] === 'AP') return '≈' + p[0];
    return p[0] + ' ' + p.slice(1).join(' ');
  }
  function fmtNum(v, sig) {
    if (v == null) return '';
    if (v === 0) return '0';
    const a = Math.abs(v);
    if (a >= 1000) return Math.round(v).toLocaleString('en-US');
    const digits = Math.max(0, (sig || 3) - 1 - Math.floor(Math.log10(a)));
    return v.toFixed(Math.min(digits, 8));
  }
  function fmtXs(d) {
    if (!d.xs) return 'not listed';
    const [v, w] = d.xs, p = w.split(/\s+/);
    if (/^[\d.]+$/.test(p[0]) && /^\d+$/.test(p[1] || '')) return p[0] + '(' + p[1] + ') b';
    return fmtNum(v, 4) + ' b';
  }
  const ratio = (d, j) => (d.I[j] == null || !d.imax ? null : 100 * d.I[j] / d.imax);

  /* ---- the energy books of one dataset ---- */
  // sum of E*I/100 over the listed lines: what the listed gamma rays carry per capture, to compare with the roof
  function books(d) {
    let e = 0, m = 0, nI = 0, top = 0, nP = 0;
    for (let j = 0; j < d.n; j++) {
      if (d.P[j] === '1') nP++;
      if (d.E[j] > top) top = d.E[j];
      if (d.I[j] == null) continue;
      nI++;
      if (d.abs) { e += d.E[j] * d.I[j] / 100; m += d.I[j] / 100; }
    }
    return { carried: d.abs ? e : null, perCapture: d.abs ? m : null, withIntensity: nI, primaries: nP, top };
  }

  /* ---- finding a nucleus ---- */
  const elByName = new Map(), elBySym = new Map();
  for (const z of Object.keys(C.el)) { elBySym.set(C.el[z][0].toLowerCase(), +z); elByName.set(C.el[z][1].toLowerCase(), +z); }
  function findNucleus(q) {
    q = String(q || '').trim().toLowerCase().replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹]/g, c => SUP.indexOf(c));
    if (!q) return [];
    const a = (q.match(/\d+/) || [])[0], word = q.replace(/[\d\s\-_()]/g, '');
    let zs = [];
    if (word) {
      if (elBySym.has(word)) zs.push(elBySym.get(word));
      for (const [name, z] of elByName) if (name.startsWith(word) && !zs.includes(z)) zs.push(z);
      if (!zs.length) for (const [s, z] of elBySym) if (s.startsWith(word) && !zs.includes(z)) zs.push(z);
      if (!zs.length) return [];
    }
    return DS.filter(d => (!word || zs.includes(d.z)) && (!a || String(d.a).startsWith(a)))
      .sort((x, y) => (zs.indexOf(x.z) - zs.indexOf(y.z)) || (a ? (String(x.a) === a ? -1 : 0) - (String(y.a) === a ? -1 : 0) : 0) || x.k - y.k);
  }

  /* ---- finding a line ---- */
  function lowerBound(E, v) { let lo = 0, hi = E.length; while (lo < hi) { const m = (lo + hi) >> 1; if (E[m] < v) lo = m + 1; else hi = m; } return lo; }
  // every listed line with |E - e0| <= tol, strongest first within a dataset's own scale
  function findLines(e0, tol) {
    const out = [];
    for (const d of DS) {
      for (let j = lowerBound(d.E, e0 - tol); j < d.n && d.E[j] <= e0 + tol; j++) out.push({ d, j, dE: d.E[j] - e0, r: ratio(d, j) });
    }
    return out;
  }
  function nearestLine(d, e, within) {
    let j = lowerBound(d.E, e), best = -1, bd = within;
    for (const c of [j - 1, j]) if (c >= 0 && c < d.n && Math.abs(d.E[c] - e) <= bd) { bd = Math.abs(d.E[c] - e); best = c; }
    return best;
  }

  /* ---- a material ---- */
  // element masses from the NIST isotope table: sum of abundance x relative atomic mass
  const NAT = C.nat, SYMZ = new Map();
  for (const z of Object.keys(C.sym)) SYMZ.set(C.sym[z], +z);
  const elMass = z => NAT[z].reduce((s, [, ab, m]) => s + ab * m, 0);
  const DEUTERIUM = { z: 1, iso: [[2, 1, NAT[1].find(r => r[0] === 2)[2]]] };

  // "H2O 99.9 + Gd 0.1"  ->  [{ formula, atoms: Map(symbol -> count), parts }]   (parts by mass)
  function parseMaterial(text) {
    const comps = [];
    for (const raw of String(text || '').split(/[+,;]/)) {
      const s = raw.trim(); if (!s) continue;
      const m = s.match(/^([A-Za-z0-9().]+?)\s*(?:[:\s]\s*([\d.]+)\s*%?)?$/);
      if (!m) return { error: 'Could not read “' + s + '”. Write a formula and its parts by mass, like H2O 99.9 + Gd 0.1.' };
      const atoms = new Map();
      const err = readFormula(m[1], atoms);
      if (err) return { error: err };
      comps.push({ formula: m[1], atoms, parts: m[2] == null ? null : parseFloat(m[2]) });
    }
    if (!comps.length) return { error: 'Type a formula, like H2O or Ar.' };
    if (comps.length === 1 && comps[0].parts == null) comps[0].parts = 100;
    if (comps.some(c => c.parts == null || !(c.parts > 0))) return { error: 'Give each ingredient its parts by mass, like H2O 99.9 + Gd 0.1.' };
    return { comps };
  }
  function readFormula(f, atoms, mult) {
    mult = mult || 1;
    let i = 0;
    while (i < f.length) {
      if (f[i] === '(') {
        let depth = 1, j = i + 1;
        while (j < f.length && depth) { if (f[j] === '(') depth++; else if (f[j] === ')') depth--; j++; }
        if (depth) return 'Unbalanced brackets in “' + f + '”.';
        const num = f.slice(j).match(/^[\d.]+/);
        const err = readFormula(f.slice(i + 1, j - 1), atoms, mult * (num ? parseFloat(num[0]) : 1));
        if (err) return err;
        i = j + (num ? num[0].length : 0);
        continue;
      }
      const m = f.slice(i).match(/^([A-Z][a-z]?)([\d.]*)/);
      if (!m) return 'Could not read “' + f + '” as a formula. Element symbols start with a capital: H2O, NaCl.';
      if (m[1] !== 'D' && !SYMZ.has(m[1])) return '“' + m[1] + '” is not an element with natural isotopes.';
      atoms.set(m[1], (atoms.get(m[1]) || 0) + mult * (m[2] ? parseFloat(m[2]) : 1));
      i += m[0].length;
    }
    return null;
  }

  // which dataset(s) speak for a target in a mix: a PRIMARY and SECONDARY pair together, otherwise the one with most intensities
  function speakers(z, a) {
    const all = byTarget.get(z * 1000 + a) || [];
    if (!all.length) return { all, use: [], scale: 'none' };
    const withNr = all.filter(d => d.abs);
    const pool = withNr.length ? withNr : all;
    const pri = pool.filter(d => /PRIMARY/i.test(d.dsid)), sec = pool.filter(d => /SECONDARY/i.test(d.dsid));
    let use;
    if (pri.length === 1 && sec.length === 1 && pool.length === 2) use = [pri[0], sec[0]];
    else use = [pool.slice().sort((x, y) => books(y).withIntensity - books(x).withIntensity)[0]];
    return { all, use, scale: withNr.length ? 'abs' : 'rel' };
  }

  const OTHER_ABSORBERS = { He: 'helium-3', Li: 'lithium-6', B: 'boron-10', N: 'nitrogen-14', U: 'uranium-235' };

  function mix(comps) {
    // moles of each element (per unit mass of the whole)
    const moles = new Map();
    for (const c of comps) {
      let M = 0;
      for (const [s, n] of c.atoms) M += n * (s === 'D' ? DEUTERIUM.iso[0][2] : elMass(SYMZ.get(s)));
      for (const [s, n] of c.atoms) moles.set(s, (moles.get(s) || 0) + c.parts / M * n);
    }
    const rows = [], missing = [], warn = [];
    let total = 0;
    for (const [s, mol] of moles) {
      const z = s === 'D' ? 1 : SYMZ.get(s), iso = s === 'D' ? DEUTERIUM.iso : NAT[z];
      if (OTHER_ABSORBERS[s]) warn.push(OTHER_ABSORBERS[s]);
      for (const [a, ab] of iso) {
        const sp = speakers(z, a), xs = sp.all.length && sp.all[0].xs ? sp.all[0].xs[0] : null;
        if (xs == null) { missing.push({ z, a, name: sup(a) + C.sym[z], ab, why: sp.all.length ? 'no cross section listed' : 'not in CapGam' }); continue; }
        const rate = mol * ab * xs;
        total += rate;
        rows.push({ z, a, name: sup(a) + C.sym[z], ab, xs, rate, sp });
      }
    }
    for (const r of rows) r.share = total ? r.rate / total : 0;
    rows.sort((x, y) => y.share - x.share);
    // lines per 100 captures in the material, from targets whose datasets are on the per-capture scale
    const lines = [];
    let covered = 0;
    for (const r of rows) {
      if (r.sp.scale !== 'abs') continue;
      covered += r.share;
      for (const d of r.sp.use) for (let j = 0; j < d.n; j++) if (d.I[j] != null) lines.push({ d, j, E: d.E[j], I: r.share * d.I[j] });
    }
    lines.sort((x, y) => y.I - x.I);
    return { rows, missing, warn, lines, covered, moles };
  }

  root.CORE = { C, DS, byTarget, sup, fmtTok, fmtNum, fmtXs, ratio, books, findNucleus, findLines, nearestLine, lowerBound, parseMaterial, mix, speakers, elMass };
})(typeof window !== 'undefined' ? window : globalThis);
