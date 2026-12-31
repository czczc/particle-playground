/* Reactor antineutrinos by summation: the numbers, with no drawing in this file.
   Works in the page (window.RNU) and in Node (tools/fit.mjs, tools/check.mjs).

   Energies are in keV, times in seconds. A spectrum is an array of NE bins of
   DE keV, holding antineutrinos per bin (so divide by DE/1000 for "per MeV"). */
(function (root) {
  'use strict';

  const ME = 510.99895;            // electron mass, keV
  const ALPHA = 1 / 137.035999;
  const DE = 10, NE = 1300;        // 10 keV bins, 0 to 13 MeV
  const LN2 = Math.LN2;
  const IBD_THR = 1806.07;         // threshold of inverse beta decay on a free proton, keV
  const DELTA = 1293.332;          // m_n - m_p, keV
  const LADDER = [-80, -40, 0, 40, 80];     // keV; tools/fit.mjs sets the rungs 200 keV apart
  const INSTANT = 1e-3;            // half-life (s) given to nuclides the decay library does not hold

  /* ---------- beta spectrum shapes ---------- */

  const LG = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313,
    -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
  // real part of ln Gamma(re + i im), re > 0.5 (Lanczos)
  function lnGammaRe(re, im) {
    re -= 1;
    let xr = LG[0], xi = 0;
    for (let i = 1; i < 9; i++) { const dr = re + i, d = dr * dr + im * im; xr += LG[i] * dr / d; xi -= LG[i] * im / d; }
    const tr = re + 7.5;
    return 0.9189385332046727 + (re + 0.5) * 0.5 * Math.log(tr * tr + im * im) - im * Math.atan2(im, tr) - tr + 0.5 * Math.log(xr * xr + xi * xi);
  }
  // p * F(Z, W): momentum times the Fermi function of a point nucleus of charge Z (the daughter),
  // without the constant factor in the nuclear radius, which drops out when a branch is normalised.
  function pFermi(Z, T) {
    const W = 1 + Math.max(T, 1e-3) / ME, p = Math.sqrt(W * W - 1);
    const g = Math.sqrt(1 - ALPHA * ALPHA * Z * Z), y = ALPHA * Z * W / p;
    return p * Math.exp(2 * (g - 1) * Math.log(2 * p) + Math.PI * y + 2 * lnGammaRe(g, y));
  }
  const fermiTables = new Map();
  function fermiTable(Z) {
    let t = fermiTables.get(Z);
    if (!t) { t = new Float64Array(NE + 2); for (let j = 0; j < NE + 2; j++) t[j] = pFermi(Z, j * DE); fermiTables.set(Z, t); }
    return t;
  }
  // un-normalised dN/dT of one branch at electron kinetic energy T (keV):
  // p W q^2 F(Z,W) C, with C = 1 (allowed and non-unique), p^2+q^2 (first unique forbidden),
  // p^4 + 10/3 p^2 q^2 + q^4 (second unique forbidden)
  function shapeAt(tab, E0, type, T) {
    const x = T / DE, j = Math.min(NE, Math.floor(x)), G = tab[j] + (tab[j + 1] - tab[j]) * (x - j);
    const W = 1 + T / ME, q = (E0 - T) / ME;
    let C = 1;
    if (type === 2) C = W * W - 1 + q * q;
    else if (type === 3) { const p2 = W * W - 1; C = p2 * p2 + (10 / 3) * p2 * q * q + q * q * q * q; }
    return G * W * q * q * C;
  }
  // add `weight` antineutrinos of one branch (endpoint E0, daughter charge Zd) to `out`
  function addBranchNu(out, Zd, E0, type, weight) {
    const tab = fermiTable(Zd), n = Math.min(NE, Math.ceil(E0 / DE));
    if (n < 1) return;
    const v = new Float64Array(n);
    let s = 0;
    for (let i = 0; i < n; i++) {
      const lo = i * DE, hi = Math.min(E0, lo + DE), e = 0.5 * (lo + hi);     // the last bin is cut at the endpoint
      v[i] = shapeAt(tab, E0, type, E0 - e) * (hi - lo); s += v[i];
    }
    if (!(s > 0)) return;
    const k = weight / s;
    for (let i = 0; i < n; i++) out[i] += v[i] * k;
  }
  // the electron spectrum of one branch on the same grid, normalised to 1
  function branchElectron(Zd, E0, type) {
    const tab = fermiTable(Zd), n = Math.min(NE, Math.ceil(E0 / DE)), v = new Float64Array(NE);
    let s = 0;
    for (let i = 0; i < n; i++) { const lo = i * DE, hi = Math.min(E0, lo + DE); v[i] = shapeAt(tab, E0, type, 0.5 * (lo + hi)) * (hi - lo); s += v[i]; }
    for (let i = 0; i < n; i++) v[i] /= s;
    return v;
  }

  /* ---------- inverse beta decay ---------- */

  // cross section in cm^2 at antineutrino energy E (keV): Strumia and Vissani's
  // approximation (Phys. Lett. B 564 (2003) 42, eq. 25)
  function ibd(E) {
    if (E <= IBD_THR) return 0;
    const en = E / 1000, ee = (E - DELTA) / 1000, pe = Math.sqrt(ee * ee - (ME / 1000) * (ME / 1000)), l = Math.log(en);
    return 1e-43 * pe * ee * Math.pow(en, -0.07056 + 0.02018 * l - 0.001953 * l * l * l);
  }
  const SIGMA = new Float64Array(NE);
  for (let i = 0; i < NE; i++) SIGMA[i] = ibd((i + 0.5) * DE);

  /* ---------- oscillation ---------- */

  const PHASE = 1 / (4 * 0.1973269804);          // dm2 L / 4E, with dm2 in eV^2, L in km and E in GeV
  // the chance that an electron antineutrino is still one after L metres in vacuum, three flavours, averaged over
  // each bin (sin^2 of the phase is (1 - cos)/2, and the cosine's mean over the bin has a sinc). `mix` holds
  // sin^2(theta12), sin^2(theta13), dm2(21) and dm2(32) for normal and inverted ordering.
  function survival(mix, L, inverted) {
    const c12 = 1 - mix.s12, c13 = 1 - mix.s13, d32 = mix.dm32[inverted ? 1 : 0], out = new Float64Array(NE).fill(1);
    const waves = [[4 * c13 * c13 * mix.s12 * c12, mix.dm21], [4 * mix.s13 * c13 * c12, d32 + mix.dm21], [4 * mix.s13 * c13 * mix.s12, d32]];
    if (L > 0) for (let i = 0; i < NE; i++) for (const [size, dm2] of waves) {
      const twice = 2 * PHASE * Math.abs(dm2) * (L / 1000) / ((i + 0.5) * DE * 1e-6), spread = twice / (2 * i + 1);
      out[i] -= size * (1 - Math.cos(twice) * Math.sin(spread) / spread) / 2;
    }
    return out;
  }

  /* ---------- cores and a detector ---------- */

  const EFIS = [202.36, 205.99, 211.12, 214.26];   // MeV per fission of the four fuels, Ma et al., Phys. Rev. C 88, 014605 (2013)
  // fissions a second in a core of 1 GW thermal, for four fission fractions that add up to 1
  const fissions = (fr) => 1e9 / (fr.reduce((s, x, f) => s + x * EFIS[f], 0) * 1.602176634e-13);
  // free protons in a ton of a material that has this share of hydrogen by mass
  const protons = (h) => h * 6.02214076e29 / 1.008;
  // cores as {p: GW, km}: the sum of power over 4 pi L^2 (GW per cm^2) times the survival, by bin. Without `mix` nothing oscillates
  function reach(cores, mix, inverted) {
    const out = new Float64Array(NE);
    for (const { p, km } of cores) {
      const k = p / (4 * Math.PI * (km * 1e5) ** 2), s = mix ? survival(mix, km * 1000, inverted) : null;
      for (let i = 0; i < NE; i++) out[i] += k * (s ? s[i] : 1);
    }
    return out;
  }

  /* ---------- energy resolution ---------- */

  const PROMPT = DELTA - ME;                     // the antineutrino's energy less what the positron leaves in the detector, keV
  // the share of a normal distribution below x standard deviations (Abramowitz and Stegun 26.2.17, to 1e-7)
  function below(x) {
    const t = 1 / (1 + 0.2316419 * Math.abs(x)), tail = Math.exp(-x * x / 2) * 0.3989422804014327 * t * (0.319381530 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
    return x < 0 ? tail : 1 - tail;
  }
  // where an antineutrino of each bin is reconstructed: per bin the first bin reached and the share in each from there.
  // The visible energy of the positron is measured to r / sqrt(E in MeV); null at r = 0
  function blur(r) {
    if (!(r > 0)) return null;
    const first = new Int32Array(NE), shares = new Array(NE).fill(null);
    for (let i = Math.floor(IBD_THR / DE); i < NE; i++) {
      const E = (i + 0.5) * DE, wide = r * Math.sqrt(1000 * (E - PROMPT)), n = Math.ceil(5 * wide / DE), a = Math.max(0, i - n), b = Math.min(NE - 1, i + n), k = new Float64Array(b - a + 1);
      let sum = 0; for (let j = a; j <= b; j++) sum += k[j - a] = below(((j + 1) * DE - E) / wide) - below((j * DE - E) / wide);
      for (let j = 0; j < k.length; j++) k[j] /= sum;
      first[i] = a; shares[i] = k;
    }
    return { first, shares };
  }
  // a detectable spectrum as the detector sees it
  function smear(B, spec) {
    if (!B) return spec;
    const out = new Float64Array(NE);
    for (let i = 0; i < NE; i++) { const k = B.shares[i], v = spec[i]; if (k && v > 0) for (let j = 0, a = B.first[i]; j < k.length; j++) out[a + j] += v * k[j]; }
    return out;
  }
  // the share of each bin that is reconstructed between e0 and e1 (keV)
  function accepted(B, e0, e1) {
    const a = Math.max(0, Math.round(e0 / DE)), b = Math.min(NE, Math.round(e1 / DE)), out = new Float64Array(NE);
    for (let i = 0; i < NE; i++) {
      if (!B) out[i] = i >= a && i < b ? 1 : 0;
      else if (B.shares[i]) for (let j = Math.max(a, B.first[i]), end = Math.min(b, B.first[i] + B.shares[i].length); j < end; j++) out[i] += B.shares[i][j - B.first[i]];
    }
    return out;
  }

  /* ---------- the model ---------- */

  const SYM = ('n H He Li Be B C N O F Ne Na Mg Al Si P S Cl Ar K Ca Sc Ti V Cr Mn Fe Co Ni Cu Zn Ga Ge As Se Br Kr Rb Sr Y Zr Nb Mo Tc Ru Rh Pd Ag Cd In Sn Sb Te I Xe Cs Ba La Ce Pr Nd Pm Sm Eu Gd Tb Dy Ho Er Tm Yb Lu Hf Ta W Re Os Ir Pt Au Hg Tl Pb Bi Po At Rn Fr Ra Ac Th Pa U Np Pu').split(' ');
  const SUP = { 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹' };
  const sup = (n) => String(n).split('').map((c) => SUP[c]).join('');
  const label = (n) => sup(n.a) + (n.m ? 'ᵐ' : '') + SYM[n.z] + (n.m > 1 ? '(m' + n.m + ')' : '');
  const plain = (n) => n.a + SYM[n.z] + (n.m ? 'm' + (n.m > 1 ? n.m : '') : '');

  const isBeta = (c) => c[0] === '1' && c !== '11';

  function build(data) {
    const nuc = data.nuc, N = nuc.length, F = data.fuels.length;
    const spec = new Float32Array(N * NE);       // antineutrinos per decay, per bin
    const perDecay = new Float64Array(N);        // antineutrinos per decay that the library lists
    const lam = new Float64Array(N);
    const top = new Int32Array(N);               // bins that the nuclide's spectrum reaches
    const tmp = new Float64Array(NE);
    for (let i = 0; i < N; i++) {
      const n = nuc[i];
      n.i = i; n.label = label(n); n.plain = plain(n);
      n.brBeta = 0; n.qBeta = 0;
      for (const m of n.md || []) if (isBeta(m[0])) { n.brBeta += m[1]; if (m[0] === '1') n.qBeta = Math.max(n.qBeta, m[3]); }
      n.live = !n.s && (n.md || []).some((m) => m[2] >= 0);     // double beta decay alone is not followed: such a nuclide ends its chain
      const t = n.l ? n.t : INSTANT;
      lam[i] = n.live ? LN2 / (t > 0 ? t : INSTANT) : 0;
      if (n.b && n.b.length) {
        tmp.fill(0);
        let s = 0;
        for (const b of n.b) {
          // a fitted ladder stands for a smooth spread of endpoints: spread each rung over its step,
          // so that the ladder leaves no edges of its own in the spectrum
          if (n.f) for (const d of LADDER) addBranchNu(tmp, n.z + 1, b[0] + d, 1, b[1] / LADDER.length);
          else addBranchNu(tmp, n.z + 1, b[0], b[2] || 1, b[1]);
          s += b[1];
        }
        perDecay[i] = s;
        spec.set(tmp, i * NE);
        let e = NE; while (e > 0 && !(tmp[e - 1] > 0)) e--;
        top[i] = e;
      }
    }
    // every decay constant distinct, so that the closed solution below never divides by zero
    const seen = new Map();
    for (let i = 0; i < N; i++) if (lam[i] > 0) {
      let k = seen.get(lam[i]) || 0; seen.set(lam[i], k + 1);
      if (k) lam[i] *= 1 + 1e-7 * k;
    }
    // parents before daughters
    const order = [], mark = new Uint8Array(N);
    const visit = (i) => {
      if (mark[i]) return; mark[i] = 1;
      for (const m of nuc[i].md || []) if (m[2] >= 0 && nuc[i].live) visit(m[2]);
      order.push(i);
    };
    for (let i = 0; i < N; i++) visit(i);
    order.reverse();

    // After one fission at t = 0: N_i(t) = sum_k c[k] exp(-lam_k t). Stored per fuel.
    const chains = [];
    for (let f = 0; f < F; f++) {
      const terms = new Array(N);
      for (let i = 0; i < N; i++) terms[i] = new Map();
      const src = new Array(N);                  // source into i: sum_k s[k] exp(-lam_k t)
      for (let i = 0; i < N; i++) src[i] = new Map();
      for (const i of order) {
        const n = nuc[i];
        if (!n.live) continue;
        const T = terms[i];
        let own = n.yi[f];
        for (const [k, s] of src[i]) { const c = s / (lam[i] - lam[k]); T.set(k, (T.get(k) || 0) + c); own -= c; }
        T.set(i, (T.get(i) || 0) + own);
        for (const m of n.md) {
          const d = m[2];
          if (d < 0 || !nuc[d].live) continue;
          const S = src[d], w = m[1] * lam[i];
          for (const [k, c] of T) S.set(k, (S.get(k) || 0) + w * c);
        }
      }
      // flatten
      const start = new Int32Array(N + 1); let tot = 0;
      for (let i = 0; i < N; i++) { start[i] = tot; tot += terms[i].size; } start[N] = tot;
      const ki = new Int32Array(tot), kc = new Float64Array(tot);
      for (let i = 0; i < N; i++) { let p = start[i]; for (const [k, c] of terms[i]) { ki[p] = k; kc[p] = c; p++; } }
      chains.push({ start, ki, kc });
    }
    return { data, nuc, N, F, spec, perDecay, lam, top, chains, order };
  }

  // decays of every nuclide per fission, for a reactor that has run `on` seconds at steady power
  // and has then been off for `off` seconds (on = Infinity: for ever). One fuel.
  function decaysPerFission(M, f, on, off) {
    const { start, ki, kc } = M.chains[f], lam = M.lam, out = new Float64Array(M.N);
    for (let i = 0; i < M.N; i++) {
      let s = 0;
      for (let p = start[i]; p < start[i + 1]; p++) {
        const l = lam[ki[p]];
        // integral of exp(-l t) from off to off+on
        const a = off > 0 ? Math.exp(-l * off) : 1;
        const b = on === Infinity ? 0 : Math.exp(-l * (off + on));
        s += kc[p] * (a - b) / l;
      }
      out[i] = Math.max(0, s * lam[i]);
    }
    return out;
  }

  // weights (decays per fission) for a fuel mix: fr = four fission fractions
  function weights(M, fr, on, off, useCumulative) {
    const w = new Float64Array(M.N);
    for (let f = 0; f < M.F; f++) {
      if (!(fr[f] > 0)) continue;
      if (useCumulative) { for (let i = 0; i < M.N; i++) if (M.nuc[i].live) w[i] += fr[f] * M.nuc[i].yc[f]; }
      else { const d = decaysPerFission(M, f, on, off); for (let i = 0; i < M.N; i++) w[i] += fr[f] * d[i]; }
    }
    return w;
  }

  function spectrum(M, w) {
    const out = new Float64Array(NE), sp = M.spec;
    for (let i = 0; i < M.N; i++) {
      const k = w[i];
      if (!(k > 0) || !(M.perDecay[i] > 0)) continue;
      const o = i * NE, n = M.top[i];
      for (let e = 0; e < n; e++) out[e] += k * sp[o + e];
    }
    return out;
  }

  // totals of a spectrum: antineutrinos per fission, those above the IBD threshold,
  // the IBD yield (cm^2 per fission) and the mean energy (keV)
  function totals(S) {
    let n = 0, above = 0, y = 0, e = 0;
    for (let i = 0; i < NE; i++) {
      const c = (i + 0.5) * DE; n += S[i]; e += S[i] * c; y += S[i] * SIGMA[i];
      above += S[i] * Math.min(1, Math.max(0, ((i + 1) * DE - IBD_THR) / DE));
    }
    return { n, above, ibd: y, mean: n > 0 ? e / n : 0 };
  }

  // who emits between e0 and e1 (keV): [{i, n (antineutrinos per fission in the window), ibd}], largest first;
  // `sigma` is the cross section by bin, or that times the survival
  function contributors(M, w, e0, e1, byIbd, sigma = SIGMA) {
    const a = Math.max(0, Math.round(e0 / DE)), b = Math.min(NE, Math.round(e1 / DE)), out = [];
    for (let i = 0; i < M.N; i++) {
      if (!(w[i] > 0) || !(M.perDecay[i] > 0)) continue;
      let s = 0, y = 0; const o = i * NE;
      for (let e = a; e < b; e++) { s += M.spec[o + e]; y += M.spec[o + e] * sigma[e]; }
      if ((byIbd ? y : s) > 0) out.push({ i, n: s * w[i], ibd: y * w[i] });
    }
    out.sort(byIbd ? (p, q) => q.ibd - p.ibd : (p, q) => q.n - p.n);
    return out;
  }

  /* ---------- one fission at a time ---------- */

  function rng(seed) {                             // mulberry32
    let a = seed >>> 0;
    return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  }
  const FISSILE = [{ z: 92, a: 236 }, { z: 92, a: 239 }, { z: 94, a: 240 }, { z: 94, a: 242 }];   // the nucleus that splits

  // A sampler of fragment pairs for one fuel. The library lists how often each nuclide is made,
  // not which two are made together. Pairs are built here so that (1) the two charges add up to
  // the charge of the nucleus that split, (2) every nuclide is drawn as often as the library lists
  // it, and (3) the neutrons left over scatter about their mean by NU_SPREAD (an assumption).
  // (2) is reached by iterative proportional fitting of the heavy side; the light side is exact.
  const NU_SPREAD = 1.1;
  function sampler(M, f) {
    const cn = FISSILE[f], half = cn.a / 2, light = [], byZ = new Map();
    let sumA = 0, sumY = 0;
    for (const n of M.nuc) {
      const y = n.yi[f]; if (!(y > 0)) continue;
      sumA += y * n.a; sumY += y;
      if (n.a < half) light.push(n);
      else { if (!byZ.has(n.z)) byZ.set(n.z, []); byZ.get(n.z).push(n); }
    }
    const nubar = cn.a - sumA * 2 / sumY;                         // mean neutrons, from the library's own mass balance
    const g = (nu) => (nu < 0 ? 0 : Math.exp(-0.5 * (nu - nubar) * (nu - nubar) / (NU_SPREAD * NU_SPREAD)));
    const lightZ = new Map(); for (const n of light) lightZ.set(n.z, (lightZ.get(n.z) || 0) + n.yi[f]);
    // classes of light fragments that share Z and A meet the same heavy partners
    const classes = new Map();
    for (const n of light) {
      const hv = byZ.get(cn.z - n.z); if (!hv) continue;
      const k = n.z * 1000 + n.a; let c = classes.get(k);
      if (!c) { c = { a: n.a, hv, y: 0, list: [], cy: [] }; classes.set(k, c); }
      c.y += n.yi[f]; c.list.push(n); c.cy.push(c.y);
    }
    const u = new Map();                                          // one factor per heavy nuclide
    for (const hv of byZ.values()) for (const n of hv) u.set(n, 1);
    const target = new Map();
    for (const [z, hv] of byZ) { const sh = hv.reduce((t, n) => t + n.yi[f], 0), sl = lightZ.get(cn.z - z) || 0; for (const n of hv) target.set(n, n.yi[f] * sl / sh); }
    for (let it = 0; it < 60; it++) {
      const got = new Map();
      for (const c of classes.values()) {
        let norm = 0; const w = c.hv.map((n) => { const v = u.get(n) * n.yi[f] * g(cn.a - c.a - n.a); norm += v; return v; });
        if (!(norm > 0)) continue;
        c.hv.forEach((n, j) => got.set(n, (got.get(n) || 0) + c.y * w[j] / norm));
      }
      for (const [n, t] of target) { const v = got.get(n); if (v > 0 && t > 0) u.set(n, Math.min(4, Math.max(0.25, u.get(n) * t / v))); }
    }
    const cls = [], ccdf = []; let tot = 0;
    for (const c of classes.values()) {
      let s = 0; c.cdf = c.hv.map((n) => (s += u.get(n) * n.yi[f] * g(cn.a - c.a - n.a)));
      if (!(s > 0)) continue;
      tot += c.y; cls.push(c); ccdf.push(tot);
    }
    const find = (arr, x) => { let lo = 0, hi = arr.length - 1; while (lo < hi) { const m = lo + hi >> 1; if (arr[m] < x) lo = m + 1; else hi = m; } return lo; };
    const draw = (rand) => {
      const c = cls[find(ccdf, rand() * tot)];
      const a = c.list[find(c.cy, rand() * c.y)], b = c.hv[find(c.cdf, rand() * c.cdf[c.cdf.length - 1])];
      return { light: a, heavy: b, neutrons: cn.a - a.a - b.a };
    };
    draw.nubar = nubar;
    return draw;
  }

  const branchCdf = new Map();
  // draw the antineutrino energy (keV) of one branch
  function drawEnergy(Zd, E0, type, rand) {
    const key = Zd + '|' + E0 + '|' + type;
    let c = branchCdf.get(key);
    if (!c) {
      const K = 64, tab = fermiTable(Zd); c = new Float64Array(K + 1);
      for (let i = 0; i < K; i++) c[i + 1] = c[i] + shapeAt(tab, E0, type, E0 * (1 - (i + 0.5) / K));
      for (let i = 1; i <= K; i++) c[i] /= c[K];
      branchCdf.set(key, c);
    }
    const u = rand(); let lo = 0, hi = c.length - 1;
    while (hi - lo > 1) { const m = lo + hi >> 1; if (c[m] <= u) lo = m; else hi = m; }
    const K = c.length - 1;
    return E0 * (lo + (u - c[lo]) / (c[hi] - c[lo])) / K;
  }

  // follow one fragment to a stable nuclide. Returns the steps:
  // {from, to, t (s after the fission), mode, e (antineutrino energy, keV; 0 if the decay sent none
  // or the library lists no branch for it)}
  function follow(M, n, rand, maxSteps) {
    const steps = []; let t = 0;
    for (let s = 0; s < (maxSteps || 40) && n.live; s++) {
      t += -Math.log(1 - rand()) / M.lam[n.i];
      let u = rand(), mode = null;
      for (const m of n.md) { if (u < m[1]) { mode = m; break; } u -= m[1]; }
      if (!mode) mode = n.md[n.md.length - 1];
      let e = 0, listed = false;
      if (isBeta(mode[0]) && n.b && n.b.length) {
        let x = rand() * Math.max(n.brBeta, M.perDecay[n.i]);
        for (const b of n.b) { if (x < b[1]) { e = drawEnergy(n.z + 1, n.f ? b[0] + LADDER[Math.floor(rand() * LADDER.length)] : b[0], b[2] || 1, rand); listed = true; break; } x -= b[1]; }
      }
      const to = mode[2] >= 0 ? M.nuc[mode[2]] : null;
      steps.push({ from: n, to, t, mode: mode[0], e, listed });
      if (!to) break;
      n = to;
    }
    return steps;
  }

  const api = {
    ME, DE, NE, IBD_THR, SIGMA, SYM, FISSILE, ibd, label, plain, isBeta,
    pFermi, addBranchNu, branchElectron, build, decaysPerFission, weights, spectrum, totals, contributors, survival, fissions, protons, reach, blur, smear, accepted, PROMPT,
    rng, sampler, follow, drawEnergy,
  };
  root.RNU = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
