/* A Neutron in Matter: everything that is not drawing.
   Reads window.NIM_INDEX (the site's /api/neutron-in-matter/index) and asks the API for an element, or for bound
   hydrogen, when a material needs it: load('element/Ar'), load('bound/h2o').
   Also runs under node for tools/check.mjs:  const C = require('./core.js')(index, load). */
(function (root) {
  'use strict';

  function make(IDX, load) {
    const NA = 0.602214076;                    // atoms per barn-cm, for 1 mol/cm3
    const KB = 8.617333262e-5;                 // eV per kelvin
    const V1 = 2.99792458e10 * Math.sqrt(2 / 939565420.52);   // speed of a 1 eV neutron, cm/s
    const T0 = IDX.T, KT0 = KB * IDX.T;
    const EMIN = 1e-5, EMAX = IDX.emax;
    const LN_FLOOR = Math.log(1e-12);
    const CAP = 200000;                        // collisions after which a history is given up
    const SUP = '⁰¹²³⁴⁵⁶⁷⁸⁹';
    const sup = n => String(n).replace(/\d/g, c => SUP[+c]);

    /* ---------- unpacking ---------- */
    function bytes(b64) {
      const s = atob(b64), u = new Uint8Array(s.length);
      for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i);
      return u;
    }
    const f32 = b => new Float32Array(bytes(b).buffer);
    const u16 = b => new Uint16Array(bytes(b).buffer);
    const i8 = b => new Int8Array(bytes(b).buffer);
    function lnSigma(b) {                      // 16-bit log -> natural log of barns
      const q = u16(b), out = new Float64Array(q.length);
      for (let i = 0; i < q.length; i++) out[i] = q[i] ? (q[i] / 3200 - 12) * Math.LN10 : LN_FLOOR;
      return out;
    }

    const elements = new Map();                // symbol -> { sym, z, iso: [...] }
    const sabs = new Map();
    function put(d) {
      const el = { sym: d.sym, z: d.z, iso: [] };
      for (const s of d.iso) {
        const E = f32(s.E), lnE = new Float64Array(E.length);
        for (let i = 0; i < E.length; i++) lnE[i] = Math.log(E[i]);
        const o = {
          sym: d.sym, z: d.z, a: s.a, name: sup(s.a) + d.sym, awr: s.awr, m: s.m, ab: s.ab, np: s.np, E, lnE,
          ch: [lnSigma(s.el), lnSigma(s.g), s.x ? lnSigma(s.x) : null, s.f ? lnSigma(s.f) : null, s.n ? lnSigma(s.n) : null],
          xl: s.xl || '', ang: s.ang ? i8(s.ang) : null, a0: !!s.a0, nn: null,
        };
        if (s.nn) o.nn = { e: s.nn.e, y: s.nn.y, r: u16(s.nn.r), rm: u16(s.nn.rm), mu: i8(s.nn.mu) };
        el.iso.push(o);
      }
      elements.set(d.sym, el);
    }
    function putSab(d) {
      const E = f32(d.E);
      const o = { id: d.id, title: d.title, emax: d.emax, E, lnE: Float64Array.from(E, Math.log), s: lnSigma(d.s), eo: f32(d.eo), em: f32(d.em), mu: i8(d.mu), el: null };
      if (d.Ee) { const Ee = f32(d.Ee); o.el = { lnE: Float64Array.from(Ee, Math.log), s: lnSigma(d.se), nc: d.nc, mu: i8(d.emu) }; }
      sabs.set(d.id, o);
    }
    const pending = new Map();
    function need(piece, have, take) {
      if (have()) return Promise.resolve();
      if (!pending.has(piece)) pending.set(piece, load(piece).then(take, e => { pending.delete(piece); throw e; }));   // asked again next time
      return pending.get(piece);
    }

    /* ---------- looking a cross section up ---------- */
    function seg(lnE, x) {                     // index i with lnE[i] <= x < lnE[i+1]
      let lo = 0, hi = lnE.length - 1;
      if (x <= lnE[0]) return 0;
      if (x >= lnE[hi]) return hi - 1;
      while (hi - lo > 1) { const m = (lo + hi) >> 1; if (lnE[m] <= x) lo = m; else hi = m; }
      return lo;
    }
    function at(lnE, ls, x) {
      const i = seg(lnE, x);
      const t = Math.min(1, Math.max(0, (x - lnE[i]) / (lnE[i + 1] - lnE[i])));
      const v = Math.exp(ls[i] + t * (ls[i + 1] - ls[i]));
      return v < 2e-12 ? 0 : v;
    }
    function erf(x) {                          // Abramowitz and Stegun 7.1.26, good to 1.5e-7
      const t = 1 / (1 + 0.3275911 * x);
      return 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
    }
    // what thermal motion of a free gas does to a constant scattering cross section; b2 = A E / kT
    function gasFactor(b2) {
      if (b2 > 150) return 1 + 0.5 / b2;
      const b = Math.sqrt(b2);
      return (1 + 0.5 / b2) * erf(b) + Math.exp(-b2) / (b * Math.sqrt(Math.PI));
    }
    // the five partial cross sections of one nuclide (barns): elastic, capture, other absorption, fission, other neutron-out
    function micro(iso, E, out, o, mat) {
      const x = Math.log(E), i = seg(iso.lnE, x);
      const t = Math.min(1, Math.max(0, (x - iso.lnE[i]) / (iso.lnE[i + 1] - iso.lnE[i])));
      for (let c = 0; c < 5; c++) {
        const ls = iso.ch[c];
        let v = 0;
        if (ls) { v = Math.exp(ls[i] + t * (ls[i + 1] - ls[i])); if (v < 2e-12) v = 0; }
        out[o + c] = v;
      }
      if (mat) {
        const sab = mat.sab && iso.z === 1 && iso.a === 1 && E < mat.sab.emax ? mat.sab : null;
        if (sab) out[o] = at(sab.lnE, sab.s, x) + (sab.el ? at(sab.el.lnE, sab.el.s, x) : 0);
        else if (mat.T !== T0) { const b0 = iso.awr * E / KT0; if (b0 < 400) out[o] *= gasFactor(iso.awr * E / mat.kT) / gasFactor(b0); }
      }
    }

    /* ---------- materials ---------- */
    const PRESETS = [
      { id: 'lar', name: 'Liquid argon', f: 'Ar', rho: 1.396, T: 87 },
      { id: 'water', name: 'Water', f: 'H2O', rho: 0.998, T: 293.6, hb: 'h2o' },
      { id: 'gdwater', name: 'Water with 0.1% gadolinium', f: 'H2O 99.9 + Gd 0.1', rho: 0.998, T: 293.6, hb: 'h2o' },
      { id: 'poly', name: 'Polyethylene', f: 'CH2', rho: 0.94, T: 293.6, hb: 'poly' },
      { id: 'bpoly', name: 'Borated polyethylene, 5% boron', f: 'CH2 95 + B 5', rho: 0.95, T: 293.6, hb: 'poly' },
      { id: 'lab', name: 'Scintillator (LAB)', f: 'C18H30', rho: 0.86, T: 293.6 },
      { id: 'd2o', name: 'Heavy water', f: 'D2O', rho: 1.105, T: 293.6 },
      { id: 'graphite', name: 'Graphite', f: 'C', rho: 1.70, T: 293.6 },
      { id: 'concrete', name: 'Concrete (NIST Portland)', f: 'H 1 + C 0.1 + O 52.9107 + Na 1.6 + Mg 0.2 + Al 3.3872 + Si 33.7021 + K 1.3 + Ca 4.4 + Fe 1.4', rho: 2.30, T: 293.6 },
      { id: 'iron', name: 'Iron', f: 'Fe', rho: 7.874, T: 293.6 },
      { id: 'steel', name: 'Stainless steel 304 (nominal)', f: 'Fe 70 + Cr 19 + Ni 9 + Mn 2', rho: 8.0, T: 293.6 },
      { id: 'lead', name: 'Lead', f: 'Pb', rho: 11.35, T: 293.6 },
      { id: 'cadmium', name: 'Cadmium', f: 'Cd', rho: 8.65, T: 293.6 },
      { id: 'b4c', name: 'Boron carbide', f: 'B4C', rho: 2.52, T: 293.6 },
      { id: 'lxe', name: 'Liquid xenon', f: 'Xe', rho: 2.94, T: 165 },
    ];
    const SOURCES = [
      { e: 0.0253, name: 'thermal' }, { e: 57e3, name: 'the argon window' },
      { e: 2.45e6, name: 'D-D generator' }, { e: 14.1e6, name: 'D-T generator' },
    ];

    // "H2O 99.9 + Gd 0.1" -> [{ atoms: Map(key -> count), parts }], key "Fe" or "B-10"
    function parseFormula(f) {
      const atoms = new Map();
      let i = 0;
      const add = (k, n) => atoms.set(k, (atoms.get(k) || 0) + n);
      function num() { const m = /^\d+(\.\d+)?|^\.\d+/.exec(f.slice(i)); if (!m) return 1; i += m[0].length; return parseFloat(m[0]); }
      function group(depth) {
        const local = new Map();
        while (i < f.length) {
          const c = f[i];
          if (c === '(') { i++; const g = group(depth + 1); if (typeof g === 'string') return g; const n = num(); for (const [k, v] of g) local.set(k, (local.get(k) || 0) + v * n); continue; }
          if (c === ')') { if (!depth) return 'An unmatched “)” in “' + f + '”.'; i++; return local; }
          let A = null;
          if (c === '[') { const m = /^\[(\d+)\]/.exec(f.slice(i)); if (!m) return 'Write an isotope as [10]B.'; A = +m[1]; i += m[0].length; }
          const m = /^[A-Z][a-z]?/.exec(f.slice(i));
          if (!m) return 'Could not read “' + f + '” as a formula. Element symbols start with a capital: H2O, CH2, [10]B4C.';
          let sym = m[0]; i += sym.length;
          if (sym === 'D' && A == null) { sym = 'H'; A = 2; } else if (sym === 'T' && A == null) { sym = 'H'; A = 3; }
          const el = IDX.el[sym];
          if (!el) return (sym.length === 2 && IDX.el[sym[0]] ? '“' + sym + '” is not an element here. For ' + sym[0] + ' , write a number or a bracket before the next element.' : 'There are no cross sections here for “' + sym + '”.');
          if (A != null && !el.iso.some(s => s[0] === A)) return 'There is no ' + sup(A) + sym + ' here (only ' + el.iso.map(s => sup(s[0]) + sym).join(', ') + ').';
          if (A == null && !(el.sum > 0)) return sym + ' has no natural isotopes. Name one, like [' + el.iso[0][0] + ']' + sym + '.';
          const n = num(), k = A == null ? sym : sym + '-' + A;
          local.set(k, (local.get(k) || 0) + n);
        }
        return depth ? 'A “(” is not closed in “' + f + '”.' : local;
      }
      const g = group(0);
      if (typeof g === 'string') return g;
      if (!g.size) return 'Type a formula, like H2O or Ar.';
      for (const [k, v] of g) add(k, v);
      return atoms;
    }
    function parse(text) {
      const comps = [];
      for (const raw of String(text || '').split('+')) {
        const s = raw.trim();
        if (!s) continue;
        const m = /^(\S+)(?:\s+([\d.]+)\s*%?)?$/.exec(s);
        if (!m) return { error: 'Could not read “' + s + '”. Write a formula, or parts by mass like H2O 99.9 + Gd 0.1.' };
        const atoms = parseFormula(m[1]);
        if (typeof atoms === 'string') return { error: atoms };
        comps.push({ formula: m[1], atoms, parts: m[2] == null ? null : parseFloat(m[2]) });
      }
      if (!comps.length) return { error: 'Type a formula, like H2O or Ar.' };
      if (comps.length > 1 && comps.some(c => !(c.parts > 0))) return { error: 'Give each part its share by mass, like H2O 99.9 + Gd 0.1.' };
      return { comps };
    }
    const massOf = key => { const [sym, A] = key.split('-'); const el = IDX.el[sym]; return A ? el.iso.find(s => s[0] === +A)[2] : el.w; };

    // def: { name, f, rho (g/cm3), T (K), hb: 'h2o' | 'poly' | undefined }
    async function compile(def) {
      const p = parse(def.f);
      if (p.error) throw new Error(p.error);
      if (!(def.rho > 0)) throw new Error('Give a density in g/cm³.');
      const sum = p.comps.reduce((s, c) => s + (c.parts || 1), 0);
      const dens = new Map();                  // key -> atoms per barn-cm
      for (const c of p.comps) {
        let M = 0;
        for (const [k, n] of c.atoms) M += n * massOf(k);
        for (const [k, n] of c.atoms) dens.set(k, (dens.get(k) || 0) + def.rho * ((c.parts || 1) / sum) * n / M * NA);
      }
      const syms = [...new Set([...dens.keys()].map(k => k.split('-')[0]))];
      const hasH1 = [...dens.keys()].some(k => k === 'H' || k === 'H-1');
      const hb = hasH1 && def.hb && def.hb !== 'free' ? def.hb : null;
      await Promise.all(syms.map(s => need('element/' + s, () => elements.has(s), put)).concat(hb ? [need('bound/' + hb, () => sabs.has(hb), putSab)] : []));
      const T = hb ? T0 : (def.T > 0 ? def.T : T0);
      const mat = { def, name: def.name || def.f, rho: def.rho, T, kT: KB * T, sab: hb ? sabs.get(hb) : null, parts: [], cache: null };
      const merged = new Map();
      for (const [k, N] of dens) {
        const [sym, A] = k.split('-');
        for (const iso of elements.get(sym).iso) {
          const n = A ? (iso.a === +A ? N : 0) : N * iso.ab / IDX.el[sym].sum;
          if (n > 0) merged.set(iso, (merged.get(iso) || 0) + n);
        }
      }
      for (const [iso, N] of merged) mat.parts.push({ iso, N });
      mat.parts.sort((a, b) => a.iso.z - b.iso.z || a.iso.a - b.iso.a);
      mat.buf = new Float64Array(mat.parts.length * 5);
      mat.atoms = mat.parts.reduce((s, q) => s + q.N, 0);
      return mat;
    }

    // macroscopic total (1/cm); the partials stay in mat.buf as barns per nuclide
    function macro(mat, E) {
      let S = 0;
      const b = mat.buf, P = mat.parts;
      for (let k = 0; k < P.length; k++) {
        micro(P[k].iso, E, b, k * 5, mat);
        S += P[k].N * (b[k * 5] + b[k * 5 + 1] + b[k * 5 + 2] + b[k * 5 + 3] + b[k * 5 + 4]);
      }
      return S;
    }
    const RX = ['scattered', 'captured', 'absorbed', 'fission', 'knocked'];
    // who a collision at E is with: [{ iso, rx, share }] by share, and the totals
    function shares(mat, E) {
      const S = macro(mat, E), out = [];
      let sc = 0, ab = 0;
      mat.parts.forEach((p, k) => {
        for (let c = 0; c < 5; c++) {
          const v = p.N * mat.buf[k * 5 + c];
          if (v > 0) out.push({ iso: p.iso, rx: c, share: v / S });
          if (c === 0 || c === 4) sc += v; else ab += v;
        }
      });
      out.sort((a, b) => b.share - a.share);
      return { S, free: 1 / S, scatter: sc, absorb: ab, who: out };
    }
    // the whole curve on the merged grid of the material's nuclides
    function profile(mat) {
      if (mat.cache) return mat.cache;
      let n = 0;
      for (const p of mat.parts) n += p.iso.np;
      const all = new Float64Array(n + (mat.sab ? mat.sab.E.length : 0));
      let o = 0;
      for (const p of mat.parts) { all.set(p.iso.E, o); o += p.iso.np; }
      if (mat.sab) all.set(mat.sab.E, o);
      all.sort();
      let m = 0;
      for (let i = 0; i < all.length; i++) if (all[i] >= EMIN && all[i] <= EMAX && (!m || all[i] > all[m - 1])) all[m++] = all[i];
      const E = all.slice(0, m), S = new Float64Array(m), A = new Float64Array(m);
      for (let i = 0; i < m; i++) {
        S[i] = macro(mat, E[i]);
        let a = 0;
        for (let k = 0; k < mat.parts.length; k++) a += mat.parts[k].N * (mat.buf[k * 5 + 1] + mat.buf[k * 5 + 2] + mat.buf[k * 5 + 3]);
        A[i] = a;
      }
      return (mat.cache = { E, S, A });
    }

    /* ---------- one collision ---------- */
    function mulberry(seed) {
      let a = seed >>> 0;
      return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
    }
    function turn(d, mu, phi) {                // d becomes a direction at cosine mu to itself
      const st = Math.sqrt(Math.max(0, 1 - mu * mu)), c = Math.cos(phi), s = Math.sin(phi);
      const [x, y, z] = d;
      if (Math.abs(z) < 0.99999) {
        const a = Math.sqrt(1 - z * z);
        d[0] = mu * x + st * (x * z * c - y * s) / a;
        d[1] = mu * y + st * (y * z * c + x * s) / a;
        d[2] = mu * z - st * a * c;
      } else { d[0] = st * c; d[1] = st * s; d[2] = mu * Math.sign(z); }
    }
    function elasticCosine(iso, E, R) {        // centre of mass
      if (!iso.ang) return 2 * R() - 1;
      let p = (Math.log10(E) - 3) / 0.1;
      if (p < 0) { if (!iso.a0) return 2 * R() - 1; p = 0; }
      let i = Math.floor(p);
      if (R() < p - i) i++;
      if (i > 43) i = 43;
      const u = R() * 32, k = Math.min(31, Math.floor(u)), o = i * 33 + k;
      return (iso.ang[o] + (u - k) * (iso.ang[o + 1] - iso.ang[o])) / 127;
    }
    // a value in the bin a..b whose average over many draws is m
    const inBin = (a, b, m, R) => (b <= a ? a : R() * (b - a) < b - m ? a + R() * (m - a) : m + R() * (b - m));
    const tmp = [0, 0, 0];
    // s = { E, d: [x, y, z] } is changed in place
    function elastic(iso, s, mat, R) {
      const A = iso.awr, E = s.E, d = s.d;
      const sab = mat.sab && iso.z === 1 && iso.a === 1 && E < mat.sab.emax ? mat.sab : null;
      if (sab) {
        const x = Math.log(E);
        if (sab.el) {
          const se = at(sab.el.lnE, sab.el.s, x), si = at(sab.lnE, sab.s, x);
          if (R() * (se + si) < se) {
            let i = seg(sab.el.lnE, x);
            if (R() < (x - sab.el.lnE[i]) / (sab.el.lnE[i + 1] - sab.el.lnE[i])) i++;
            turn(d, sab.el.mu[i * sab.el.nc + Math.floor(R() * sab.el.nc)] / 127, 2 * Math.PI * R());
            return;
          }
        }
        let i = seg(sab.lnE, x);
        if (R() < (x - sab.lnE[i]) / (sab.lnE[i + 1] - sab.lnE[i])) i++;
        const k = Math.min(15, Math.floor(R() * 16)), o = i * 17 + k;
        let eo = inBin(sab.eo[o], sab.eo[o + 1], sab.em[i * 16 + k], R);
        if (sab.E[i] > 10 * KT0) eo *= E / sab.E[i];      // above thermal the table scales with the energy
        s.E = Math.max(eo, EMIN);
        turn(d, sab.mu[i * 16 + k] / 127, 2 * Math.PI * R());
        return;
      }
      const mu = elasticCosine(iso, E, R);
      if (E > 400 * mat.kT) {                  // target at rest
        const q = A * A + 2 * A * mu + 1;
        s.E = E * q / ((A + 1) * (A + 1));
        turn(d, (1 + A * mu) / Math.sqrt(q), 2 * Math.PI * R());
        return;
      }
      // free gas: pick the target's velocity, weighted by the relative speed
      const bn = Math.sqrt(A * E / mat.kT);
      let bt, mt;
      for (;;) {
        let b2;
        if (R() < 2 / (Math.sqrt(Math.PI) * bn + 2)) b2 = -Math.log(R() * R());
        else { const c = Math.cos(0.5 * Math.PI * R()); b2 = -Math.log(R()) - Math.log(R()) * c * c; }
        bt = Math.sqrt(b2); mt = 2 * R() - 1;
        if (R() < Math.sqrt(bn * bn + b2 - 2 * bn * bt * mt) / (bn + bt)) break;
      }
      const v = Math.sqrt(E), vt = bt * Math.sqrt(mat.kT / A);
      tmp[0] = d[0]; tmp[1] = d[1]; tmp[2] = d[2];
      turn(tmp, mt, 2 * Math.PI * R());        // the target's direction
      const cx = (v * d[0] + A * vt * tmp[0]) / (A + 1), cy = (v * d[1] + A * vt * tmp[1]) / (A + 1), cz = (v * d[2] + A * vt * tmp[2]) / (A + 1);
      let ux = v * d[0] - cx, uy = v * d[1] - cy, uz = v * d[2] - cz;
      const u = Math.hypot(ux, uy, uz);
      tmp[0] = ux / u; tmp[1] = uy / u; tmp[2] = uz / u;
      turn(tmp, mu, 2 * Math.PI * R());
      ux = cx + u * tmp[0]; uy = cy + u * tmp[1]; uz = cz + u * tmp[2];
      const w = Math.hypot(ux, uy, uz);
      s.E = Math.max(w * w, EMIN);
      d[0] = ux / w; d[1] = uy / w; d[2] = uz / w;
    }
    // the lumped "other neutron-out" channel: returns how many neutrons leave; fills outs with [E, cosine]
    const draw = (g, i, E, R) => {             // one neutron of row i
      const k = Math.min(15, Math.floor(R() * 16)), o = i * 17 + k;
      return [Math.max(EMIN, E * inBin(g.r[o], g.r[o + 1], g.rm[i * 16 + k], R) / 50000), g.mu[i * 16 + k] / 127];
    };
    function row(e, E, R) {
      let i = 0;
      if (E > e[0]) {
        let lo = 0, hi = e.length - 1;
        while (hi - lo > 1) { const m = (lo + hi) >> 1; if (e[m] <= E) lo = m; else hi = m; }
        i = lo;
        if (E >= e[hi]) i = hi; else if (R() < Math.log(E / e[lo]) / Math.log(e[hi] / e[lo])) i = hi;
      }
      return i;
    }
    function knock(iso, E, R, outs) {
      const g = iso.nn, e = g.e, i = row(e, E, R);
      const j = Math.min(i + 1, e.length - 1);
      const y = j === i || E <= e[i] ? g.y[i] : g.y[i] + (g.y[j] - g.y[i]) * Math.min(1, (E - e[i]) / (e[j] - e[i]));
      const n = Math.floor(y) + (R() < y - Math.floor(y) ? 1 : 0);
      for (let q = 0; q < n; q++) outs[q] = draw(g, i, E, R);
      return n;
    }

    /* ---------- one neutron, from birth to its end ---------- */
    // world: { kind: 'bulk', mat, box: [hx, hy, hz] | null }   (cm; the neutron is born at the centre, in a random direction)
    //        { kind: 'wall', layers: [{ mat, d }] }            (cm; the neutron arrives at x = 0 heading +x)
    // Returns the tracks: the neutron itself, then any neutrons it knocked out.
    //   track: { x, y, z, e, t (arrays, one entry per vertex; e is the energy on leaving it), who: [part index * 8 + rx],
    //            knocks: [{ iso, E (eV), p, t, L (layer) }], its collisions in the channel "other neutron-out", kept always,
    //            layer: [layer at each vertex], fate: { kind, iso, rx, layer }, n (collisions), path (cm), parent }
    function life(world, E0, R, keep) {
      const wall = world.kind === 'wall';
      let edges = null;
      if (wall) { edges = [0]; for (const L of world.layers) edges.push(edges[edges.length - 1] + L.d); }
      const stack = [{ p: world.at ? world.at.p.slice() : [0, 0, 0], d: world.at && world.at.d ? world.at.d.slice() : null, E: E0, t: 0, L: 0, parent: -1 }];
      const tracks = [], outs = [];
      while (stack.length) {
        const b = stack.shift();
        const s = { E: b.E, d: b.d };
        if (!s.d) {
          if (wall) s.d = [1, 0, 0];
          else { const mu = 2 * R() - 1, ph = 2 * Math.PI * R(), st = Math.sqrt(1 - mu * mu); s.d = [st * Math.cos(ph), st * Math.sin(ph), mu]; }
        }
        const p = b.p.slice();
        let t = b.t, L = b.L, n = 0, path = 0, fate = null, longest = 0, longestAt = 0;
        const tr = { x: [p[0]], y: [p[1]], z: [p[2]], e: [s.E], t: [t], who: [-1], layer: [L], parent: b.parent, E0: s.E, knocks: [] };
        for (;;) {
          const mat = wall ? world.layers[L].mat : world.mat;
          const S = macro(mat, s.E);
          let fl = -Math.log(1 - R()) / S, hit = true;
          if (wall) {
            const db = s.d[0] > 0 ? (edges[L + 1] - p[0]) / s.d[0] : s.d[0] < 0 ? (edges[L] - p[0]) / s.d[0] : Infinity;
            if (fl >= db) { fl = db; hit = false; }
          } else if (world.reach) {                      // a tank of another shape: how far it is to its wall
            const db = world.reach(p, s.d);
            if (fl >= db) { fl = db; hit = false; }
          } else if (world.box) {
            let db = Infinity;
            for (let a = 0; a < 3; a++) if (s.d[a] !== 0) db = Math.min(db, ((s.d[a] > 0 ? world.box[a] : -world.box[a]) - p[a]) / s.d[a]);
            if (fl >= db) { fl = db; hit = false; }
          }
          p[0] += fl * s.d[0]; p[1] += fl * s.d[1]; p[2] += fl * s.d[2];
          t += fl / (V1 * Math.sqrt(s.E)); path += fl;
          if (hit && fl > longest) { longest = fl; longestAt = tr.x.length - 1; }
          if (!hit) {
            if (!wall) { fate = { kind: 'out' }; }
            else {
              L += s.d[0] > 0 ? 1 : -1;
              if (L < 0) fate = { kind: 'back' }; else if (L >= world.layers.length) fate = { kind: 'through', clean: n === 0 && b.parent < 0 };
              else { if (keep) { tr.x.push(p[0]); tr.y.push(p[1]); tr.z.push(p[2]); tr.e.push(s.E); tr.t.push(t); tr.who.push(-2); tr.layer.push(L); } continue; }
            }
          } else {
            // which nuclide, and what happens
            n++;
            let u = R() * S, k = 0, c = 0;
            const P = mat.parts, bf = mat.buf;
            pick: for (k = 0; k < P.length; k++) for (c = 0; c < 5; c++) { u -= P[k].N * bf[k * 5 + c]; if (u < 0) break pick; }
            if (k >= P.length) { k = P.length - 1; c = 0; }
            const iso = P[k].iso;
            if (c === 0) elastic(iso, s, mat, R);
            else if (c === 4) {
              const q = { iso, E: s.E, p: p.slice(), t, L };      // for the γ rays it gives
              tr.knocks.push(q);
              const m = world.knock ? world.knock(q, R, outs) : knock(iso, s.E, R, outs);
              if (!m) fate = { kind: 'end', iso, rx: 2, layer: L, knocked: true };
              else {
                for (let q = 1; q < m; q++) { const d2 = s.d.slice(); turn(d2, outs[q][1], 2 * Math.PI * R()); stack.push({ p: p.slice(), d: d2, E: outs[q][0], t, L, parent: tracks.length }); }
                s.E = outs[0][0]; turn(s.d, outs[0][1], 2 * Math.PI * R());
              }
            } else fate = { kind: 'end', iso, rx: c, layer: L };
            if (keep || fate) { tr.x.push(p[0]); tr.y.push(p[1]); tr.z.push(p[2]); tr.e.push(fate ? 0 : s.E); tr.t.push(t); tr.who.push(k * 8 + c); tr.layer.push(L); }
            if (!fate && n >= CAP) fate = { kind: 'cap' };
          }
          if (fate) {
            if (fate.kind !== 'end') { tr.x.push(p[0]); tr.y.push(p[1]); tr.z.push(p[2]); tr.e.push(s.E); tr.t.push(t); tr.who.push(-3); tr.layer.push(L); }
            break;
          }
        }
        tr.fate = fate; tr.n = n; tr.path = path; tr.tEnd = t; tr.Eend = s.E; tr.longest = longest; tr.longestAt = longestAt;
        tr.r = Math.hypot(p[0], p[1], p[2]);
        tracks.push(tr);
      }
      return tracks;
    }

    /* ---------- counting what became of them ---------- */
    function Tally() {
      return {
        released: 0, ended: 0, extra: 0, fates: new Map(), r: [], t: [], n: [], path: [], throughE: [], clean: 0,
        add(tracks) {
          this.released++;
          tracks.forEach((tr, i) => {
            if (i) this.extra++;
            this.ended++;
            const f = tr.fate;
            const key = f.kind === 'end' ? f.kind + '|' + f.iso.name + '|' + f.rx + '|' + f.layer : f.kind;
            let o = this.fates.get(key);
            if (!o) this.fates.set(key, o = { kind: f.kind, iso: f.iso || null, rx: f.rx, layer: f.layer, count: 0 });
            o.count++;
            if (f.kind === 'through') { this.throughE.push(tr.Eend); if (f.clean) this.clean++; }
            if (f.kind === 'end') { this.r.push(tr.r); this.t.push(tr.tEnd); }
            if (!i) { this.n.push(tracks.reduce((s, q) => s + q.n, 0)); this.path.push(tr.path); }
          });
        },
        list() { return [...this.fates.values()].sort((a, b) => b.count - a.count); },
      };
    }
    function quantile(a, q) {
      if (!a.length) return NaN;
      const s = Float64Array.from(a).sort(), p = (s.length - 1) * q, i = Math.floor(p);
      return s[i] + (p - i) * ((s[Math.min(i + 1, s.length - 1)]) - s[i]);
    }
    const mean = a => a.length ? a.reduce((s, v) => s + v, 0) / a.length : NaN;
    // the chance of crossing a wall without touching anything, exact
    function clean(world, E) { let s = 0; for (const L of world.layers) s += macro(L.mat, E) * L.d; return Math.exp(-s); }

    /* ---------- writing numbers ---------- */
    function sig(v, n) {
      if (!isFinite(v)) return '–';
      if (v === 0) return '0';
      const d = Math.max(0, n - 1 - Math.floor(Math.log10(Math.abs(v)) + 1e-9));
      return String(+v.toFixed(Math.min(d, 12)));
    }
    function unit(v, steps, n) {
      for (const [f, u] of steps) if (Math.abs(v) >= f * 0.9995) return sig(v / f, n) + ' ' + u;
      const [f, u] = steps[steps.length - 1];
      return sig(v / f, n) + ' ' + u;
    }
    const fmtE = (e, n) => unit(e, [[1e6, 'MeV'], [1e3, 'keV'], [1, 'eV'], [1e-3, 'meV']], n || 3);
    const fmtLen = (cm, n) => unit(cm, [[1e5, 'km'], [100, 'm'], [1, 'cm'], [0.1, 'mm'], [1e-4, 'µm']], n || 3);
    const fmtTime = (s, n) => unit(s, [[1, 's'], [1e-3, 'ms'], [1e-6, 'µs'], [1e-9, 'ns'], [1e-12, 'ps']], n || 3);
    const fmtPct = f => (f >= 0.9995 ? '100' : f >= 0.1 ? (100 * f).toFixed(1) : f >= 0.001 ? (100 * f).toFixed(2) : sig(100 * f, 2)) + '%';
    function parseEnergy(text) {
      const m = /^\s*([\d.]+(?:e[+-]?\d+)?)\s*(meV|eV|keV|MeV)?\s*$/i.exec(String(text));
      if (!m) return NaN;
      const u = m[2] || 'eV', l = u.toLowerCase();
      const f = u === 'meV' ? 1e-3 : l === 'mev' ? 1e6 : l === 'kev' ? 1e3 : 1;
      return parseFloat(m[1]) * f;
    }

    return {
      IDX, PRESETS, SOURCES, RX, EMIN, EMAX, KB, KT0, T0, V1, CAP,
      parse, compile, macro, micro, shares, profile, life, knock, row, draw, Tally, clean, mulberry, quantile, mean,
      elements, sup, fmtE, fmtLen, fmtTime, fmtPct, sig, parseEnergy, gasFactor,
    };
  }

  if (typeof module !== 'undefined' && module.exports) module.exports = make;
  else {
    root.NIM = make(root.NIM_INDEX, async piece => {
      const answer = await fetch('../api/neutron-in-matter/' + piece, { signal: AbortSignal.timeout(30000) }).catch(() => null);
      if (!answer || !answer.ok) throw new Error('The cross sections could not be loaded. Choose the medium again to retry.');
      return answer.json();
    });
  }
})(typeof window !== 'undefined' ? window : globalThis);
