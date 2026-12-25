/* Neutrino Cross Sections: what the page works out (window.NXS in the page, module.exports under node).
   Energies are in GeV and cross sections in cm². The cross sections calculated here, each from a published formula
   and the constants the API gives:
     electron    ν e → ν e, elastic, with the W and Z propagators (PDG 2024, eq. 10.30; Gandhi, Quigg, Reno and
                 Sarcevic, Astropart. Phys. 5, 81 (1996), eqs. 13 to 17)
     muon        νμ e → μ νe (the same paper's eq. 15), and resonance: ν̄e e → W → anything (its eqs. 18 and 19)
     quasi       ν̄ p → l⁺ n and ν n → l⁻ p on a free nucleon (Strumia and Vissani, Phys. Lett. B 564, 42 (2003))
     coherent    ν A → ν A, the nucleus recoiling whole (Formaggio and Zeller, Rev. Mod. Phys. 84, 1307 (2012),
                 eq. 15, with Helm's form factor)
     capture     νe ⁴⁰Ar → e⁻ ⁴⁰K*, by the formula of the generator MARLEY from its table of strengths (S. Gardiner,
                 Comput. Phys. Commun. 269, 108123 (2021), eqs. 1 and 9 to 17)
   and two that are read and not calculated here: deep, the cross section on an isoscalar nucleon of Cooper-Sarkar,
   Mertsch and Sarkar's table, and genie, the cross sections on a nucleus that the generator GENIE gives for its tune
   AR23_20i_00_000. Nothing here changes a measurement: it groups them and turns a cross section divided by the
   energy into a cross section. `shares` adds up what can happen in a material, for one formula unit of it. */
(function (root) {
  'use strict';
  function make(D) {
  const C = D.constants;
  const NUS = ['nue', 'nuebar', 'numu', 'numubar'];
  const LABEL = { nue: 'νe', nuebar: 'ν̄e', numu: 'νμ', numubar: 'ν̄μ' };
  const anti = nu => nu.endsWith('bar'), flavour = nu => nu.startsWith('nue') ? 'e' : 'mu';
  const cm2 = P => P.hbarc2 * 1e-27;       // 1 GeV⁻² in cm²

  // ---- integration: Gauss and Legendre's rule of 32 points, on each of the pieces given ----
  const RULE = (() => {
    const n = 32, x = [], w = [];
    for (let i = 0; i < n; i++) {
      let z = Math.cos(Math.PI * (i + 0.75) / (n + 0.5)), dp = 1;
      for (let it = 0; it < 100; it++) {
        let p0 = 1, p1 = z;
        for (let k = 2; k <= n; k++) [p0, p1] = [p1, ((2 * k - 1) * z * p1 - (k - 1) * p0) / k];
        dp = n * (z * p1 - p0) / (z * z - 1);
        const dz = p1 / dp;
        z -= dz;
        if (Math.abs(dz) < 1e-15) break;
      }
      x.push(z); w.push(2 / ((1 - z * z) * dp * dp));
    }
    return { x, w };
  })();
  function integral(f, ends) {
    let sum = 0;
    for (let k = 1; k < ends.length; k++) {
      const a = ends[k - 1], h = (ends[k] - a) / 2;
      if (!(h > 0)) continue;
      for (let i = 0; i < RULE.x.length; i++) sum += RULE.w[i] * h * f(a + h * (1 + RULE.x[i]));
    }
    return sum;
  }
  // pieces of [0, top] that grow by a factor of ten from each end: for what peaks at an end
  const ENDS = (() => { const near = []; for (let e = -14; e <= -1; e++) near.push(10 ** e); return [0, ...near, 0.5, ...near.map(v => 1 - v).reverse(), 1]; })();

  const TOP = 5e11, BOTTOM = 1e-4;          // GeV: what the page covers

  // ---- on an electron ----

  const muonThreshold = (P = C) => (P.mass.mu ** 2 - P.mass.e ** 2) / (2 * P.mass.e);
  const resonanceAt = (P = C) => P.mass.W ** 2 / (2 * P.mass.e);
  // ν e → ν e. With y the share of the neutrino's energy the electron takes, L = gV + gA and R = gV − gA of the νμ:
  //   dσ/dy = (G² m E / 2π) [L² + R² (1 − y)² − L R y m/E]    for νμ, L and R exchanged for ν̄μ,
  // each neutral-current term with the Z's propagator 1/(1 + 2 m E y/M_Z²). A νe has also the charged current: L + 2
  // in place of L, the 2 with the W's propagator 1/(1 + 2 m E (1 − y)/M_W²); for a ν̄e that W is made at rest in the
  // middle, 2/(1 − 2 m E/M_W² + i Γ_W/M_W). y runs from 0 to 1/(1 + m/2E).
  function electron(nu, E, P = C) {
    const m = P.mass.e, L = P.gLV + P.gLA, R = P.gLV - P.gLA, kz = 2 * m * E / P.mass.Z ** 2, kw = 2 * m * E / P.mass.W ** 2, g = P.widthW / P.mass.W;
    const top = 1 / (1 + m / (2 * E)), small = m / E;
    const bw = (1 - kw) ** 2 + g * g, re = 2 * (1 - kw) / bw, im = -2 * g / bw;
    const f = {
      numu: y => { const z = 1 / (1 + kz * y); return (L * L + R * R * (1 - y) ** 2 - L * R * small * y) * z * z; },
      numubar: y => { const z = 1 / (1 + kz * y); return (R * R + L * L * (1 - y) ** 2 - L * R * small * y) * z * z; },
      nue: y => { const z = 1 / (1 + kz * y), a = L * z + 2 / (1 + kw * (1 - y)); return a * a + R * R * (1 - y) ** 2 * z * z - a * R * z * small * y; },
      nuebar: y => { const z = 1 / (1 + kz * y), a = L * z + re; return R * R * z * z + (a * a + im * im) * (1 - y) ** 2 - a * R * z * small * y; },
    }[nu];
    return P.GF ** 2 * m * E / (2 * Math.PI) * integral(f, ENDS.map(v => v * top)) * cm2(P);
  }
  // νμ e → μ νe: (G² m E / 2π) 4 [1 − (m_μ² − m²)/2mE]² ∫ dy / (1 + 2 m E (1 − y)/M_W²)², the integral being 1/(1 + 2mE/M_W²)
  function muon(E, P = C) {
    const m = P.mass.e, at = muonThreshold(P);
    return E > at ? P.GF ** 2 * m * E / (2 * Math.PI) * 4 * (1 - at / E) ** 2 / (1 + 2 * m * E / P.mass.W ** 2) * cm2(P) : 0;
  }
  // ν̄e e → W → ν̄μ μ: (G² m E / 2π) (4/3) [1 − (m_μ² − m²)/2mE]² / [(1 − 2mE/M_W²)² + Γ_W²/M_W²]; and into anything,
  // that over the W's branching fraction to μ ν
  function resonanceToMuon(E, P = C) {
    const m = P.mass.e, kw = 2 * m * E / P.mass.W ** 2, at = muonThreshold(P);
    return E > at ? P.GF ** 2 * m * E / (2 * Math.PI) * (4 / 3) * (1 - at / E) ** 2 / ((1 - kw) ** 2 + (P.widthW / P.mass.W) ** 2) * cm2(P) : 0;
  }
  const resonance = (E, P = C) => resonanceToMuon(E, P) / P.WtoMuNu;

  // ---- on a free nucleon: ν̄ p → l⁺ n and ν n → l⁻ p ----

  // Strumia and Vissani's eqs. 3 to 7: dσ/dt = G² V_ud² |M|² / [2π (s − m_target²)²], |M|² = A ∓ (s − u) B + (s − u)² C,
  // the minus sign for the antineutrino. For νe and ν̄e up to `radiativeTo` their eq. 14 for the radiative correction,
  // which depends on the energy E_l of the charged lepton, and for νe n → e⁻ p their eq. 15 besides, Sommerfeld's
  // factor for the attraction of the electron and the proton that come out.
  function quasi(nu, E, P = C) {
    const ml = P.mass[flavour(nu)], bar = anti(nu), mp = P.mass.p, mn = P.mass.n;
    const mt = bar ? mp : mn, mf = bar ? mn : mp, s = mt * mt + 2 * mt * E;
    if (s <= (mf + ml) ** 2) return 0;
    const rs = Math.sqrt(s), en = (s - mt * mt) / (2 * rs), el = (s - mf * mf + ml * ml) / (2 * rs);
    const pl = Math.sqrt((s - (mf - ml) ** 2) * (s - (mf + ml) ** 2)) / (2 * rs);
    const t1 = ml * ml - 2 * en * (el + pl), t2 = ml * ml - 2 * en * (el - pl);
    const M = (mp + mn) / 2, M2 = M * M, d = mn - mp, l2 = ml * ml, all = mt * mt + mf * mf + l2, sign = bar ? -1 : 1;
    const corrected = flavour(nu) === 'e' && E <= P.radiativeTo;
    const f = t => {
      const dipole = 1 / ((1 - t / (4 * M2)) * (1 - t / P.MV2) ** 2);
      const f1 = (1 - (1 + P.xi) * t / (4 * M2)) * dipole, f2 = P.xi * dipole, g1 = P.gA / (1 - t / P.MA ** 2) ** 2, g2 = 2 * M2 * g1 / (P.mass.pi ** 2 - t);
      const A = ((t - l2) * (4 * f1 * f1 * (4 * M2 + t + l2) + 4 * g1 * g1 * (-4 * M2 + t + l2) + f2 * f2 * (t * t / M2 + 4 * t + 4 * l2)
          + 4 * l2 * t * g2 * g2 / M2 + 8 * f1 * f2 * (2 * t + l2) + 16 * l2 * g1 * g2)
        - d * d * ((4 * f1 * f1 + t * f2 * f2 / M2) * (4 * M2 + t - l2) + 4 * g1 * g1 * (4 * M2 - t + l2) + 4 * l2 * g2 * g2 * (t - l2) / M2
          + 8 * f1 * f2 * (2 * t - l2) + 16 * l2 * g1 * g2)
        - 32 * l2 * M * d * g1 * (f1 + f2)) / 16;
      const B = (16 * t * g1 * (f1 + f2) + 4 * l2 * d * (f2 * f2 + f1 * f2 + 2 * g1 * g2) / M) / 16;
      const Cc = (4 * (f1 * f1 + g1 * g1) - t * f2 * f2 / M2) / 16;
      const su = 2 * s + t - all;
      let m2 = A + sign * su * B + su * su * Cc;
      if (corrected) {
        const e = E - (mf * mf - mt * mt - t) / (2 * mt);
        m2 *= 1 + P.alpha / Math.PI * (6 + 1.5 * Math.log(mp / (2 * e)) + 1.2 * (ml / e) ** 1.5);
        if (!bar) { const eta = 2 * Math.PI * P.alpha / Math.sqrt(1 - (ml / e) ** 2); m2 *= eta / (1 - Math.exp(-eta)); }      // the electron and the proton attract
      }
      return m2;
    };
    const cut = [0, 0.25, 0.5, 0.75, 1].map(v => t1 + (t2 - t1) * v);
    return P.GF ** 2 * P.Vud ** 2 / (2 * Math.PI * (s - mt * mt) ** 2) * integral(f, cut) * cm2(P);
  }
  function quasiThreshold(nu, P = C) {
    const ml = P.mass[flavour(nu)], mt = anti(nu) ? P.mass.p : P.mass.n, mf = anti(nu) ? P.mass.n : P.mass.p;
    return Math.max(0, ((mf + ml) ** 2 - mt * mt) / (2 * mt));
  }

  // ---- on a whole nucleus ----

  // Helm's form factor, of a uniform sphere of radius R0 folded with a Gaussian of thickness s, which has the rms
  // radius r where R0² = (5/3)(r² − 3 s²): F(q) = 3 j1(q R0)/(q R0) exp(−q² s²/2). q in fm⁻¹
  function helm(q, r, P = C) {
    const s = P.helm, x = q * Math.sqrt(5 / 3 * (r * r - 3 * s * s));
    const ball = x < 1e-3 ? 1 - x * x / 10 : 3 * (Math.sin(x) - x * Math.cos(x)) / (x * x * x);
    return ball * Math.exp(-q * q * s * s / 2);
  }
  // ν A → ν A: dσ/dT = (G²/4π) Q_W² M (1 − M T/2E²) F(q)², with T the kinetic energy the nucleus takes, up to
  // 2E²/(M + 2E), q² = 2 M T, and the weak charge Q_W = N − (1 − 4 sin²θ_W) Z. An atom: {z, a, radius}. Integrated
  // over q, where it is (G²/4π) Q_W² ∫ (1 − q²/4E²) F(q)² q dq: up to the largest q the energy allows or to 4 fm⁻¹,
  // past which the form factor leaves nothing, in sixteen pieces. So at high energy it no longer grows
  const Q_TOP = 4;
  function coherent(E, atom, P = C) {
    const mass = atom.a * P.amu, q = atom.a - atom.z - (1 - 4 * P.sin2) * atom.z;
    const top = Math.min(Q_TOP * P.hbarc, 2 * E * Math.sqrt(mass / (mass + 2 * E)));          // GeV
    const f = k => (1 - k * k / (4 * E * E)) * helm(k / P.hbarc, atom.radius, P) ** 2 * k;
    return P.GF ** 2 / (4 * Math.PI) * q * q * integral(f, Array.from({ length: 17 }, (_, i) => i * top / 16)) * cm2(P);
  }

  // ---- a neutron of ⁴⁰Ar turned into a proton: νe ⁴⁰Ar → e⁻ ⁴⁰K*, as MARLEY 1.2 calculates it ----

  // the real part of ln Γ(z) for a complex z with a positive real part: Lanczos's approximation (g = 7, nine terms)
  const LANCZOS = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
  function lnGamma(re, im) {
    re -= 1;
    let xr = LANCZOS[0], xi = 0;
    for (let k = 1; k < 9; k++) { const d = (re + k) ** 2 + im * im; xr += LANCZOS[k] * (re + k) / d; xi -= LANCZOS[k] * im / d; }
    const tr = re + 7.5;
    return 0.5 * Math.log(2 * Math.PI) + (re + 0.5) * Math.log(Math.hypot(tr, im)) - im * Math.atan2(im, tr) - tr + Math.log(Math.hypot(xr, xi));
  }
  // In the allowed approximation each level of ⁴⁰K gives, in the frame where neutrino and nucleus have no net
  // momentum (the paper's eqs. 1 and 17),
  //   σ = (G² |V_ud|² / π) F_C (E_i E_f / s) E_e p_e [B(F) + B(GT)],
  // E_i and E_f the energies of the nucleus before and after, E_e and p_e the electron's. F_C is for the pull of
  // the nucleus on the electron as it leaves: Fermi's function (eq. 11) or the modified effective-momentum
  // approximation (eq. 15), whichever is nearer 1, with the nucleus a sphere of 1.2 A^(1/3) fm. The atom's mass is
  // used for ⁴⁰Ar and the atom's less an electron for ⁴⁰K, as MARLEY does. Summed over the table's levels in reach
  function capture(E, P = C) {
    const M = D.marley, ma = M.mass, ml = P.mass.e, s = ma * ma + 2 * ma * E, rs = Math.sqrt(s), zf = M.z + 1;
    const S = Math.sqrt(1 - (P.alpha * zf) ** 2), R = M.radius * Math.cbrt(M.a) / P.hbarc, front = 2 * (1 + S) / Math.exp(2 * lnGamma(1 + 2 * S, 0));
    let sum = 0;
    for (const [ex, strength] of M.levels) {
      const mf = M.daughter - ml + ex / 1000;
      if (rs <= mf + ml) break;                 // the levels are in the order of their energy
      const ei = (s + ma * ma) / (2 * rs), ef = (s + mf * mf - ml * ml) / (2 * rs), el = (s + ml * ml - mf * mf) / (2 * rs), pl = Math.sqrt(el * el - ml * ml);
      // the electron as the nucleus it leaves sees it: speed, energy and momentum
      const dot = (s - ml * ml - mf * mf) / 2, beta = Math.sqrt(dot * dot - ml * ml * mf * mf) / dot, e = ml / Math.sqrt(1 - beta * beta), k = beta * e;
      const eta = P.alpha * zf / beta;
      const fermi = front * (2 * k * R) ** (2 * S - 2) * Math.exp(Math.PI * eta + 2 * lnGamma(S, eta));
      const deeper = e + 3 * zf * P.alpha / (2 * R), mema = Math.sqrt(deeper * deeper - ml * ml) * deeper / (k * e);
      sum += (Math.abs(fermi - 1) < Math.abs(mema - 1) ? fermi : mema) * (ei * ef / s) * el * pl * strength;
    }
    return P.GF ** 2 * P.Vud ** 2 / Math.PI * sum * cm2(P);
  }
  const captureThreshold = () => ((D.marley.daughter + D.marley.levels[0][0] / 1000) ** 2 - D.marley.mass ** 2) / (2 * D.marley.mass);

  // ---- on a nucleus, as GENIE has it: read, not calculated ----

  // GENIE's cross section for one atom ('Ar40'), cm²: the sum of the kinds named, each joined by straight lines in
  // the logarithms between the energies kept (in the values where one end is zero, below a threshold). null outside
  // GENIE's range here
  const G = D.genie, GENIE = { from: G.E[0], to: G.E.at(-1) };
  const CC = ['cc:qe', 'cc:mec', 'cc:res', 'cc:dis', 'cc:coh', 'cc:other'], NC = ['nc:qe', 'nc:mec', 'nc:res', 'nc:dis', 'nc:coh'];
  function genie(atom, nu, kinds, E) {
    if (!(E >= GENIE.from && E <= GENIE.to)) return null;
    let i = Math.min(G.E.length - 2, Math.max(0, Math.floor(Math.log10(E / GENIE.from) * 50)));
    while (i > 0 && G.E[i] > E) i--;
    while (i < G.E.length - 2 && G.E[i + 1] < E) i++;
    const f = Math.log(E / G.E[i]) / Math.log(G.E[i + 1] / G.E[i]), flat = (E - G.E[i]) / (G.E[i + 1] - G.E[i]);
    let sum = 0;
    for (const kind of kinds) {
      const v = G.atoms[atom][nu][kind];
      if (!v) continue;
      const a = v[i], b = v[i + 1];
      sum += a > 0 && b > 0 ? Math.exp(Math.log(a) + f * Math.log(b / a)) : a + flat * (b - a);
    }
    return sum * cm2(C);
  }

  // ---- on a nucleon, deep inside: the published table, joined by straight lines in the logarithms ----

  function deep(nu, current, E) {
    const rows = D.deep[anti(nu) ? 'nubar' : 'nu'], col = current === 'nc' ? 4 : 1;
    if (E < rows[0][0] || E > rows.at(-1)[0]) return null;
    let k = 1;
    while (k < rows.length - 1 && rows[k][0] < E) k++;
    const a = rows[k - 1], b = rows[k], f = Math.log(E / a[0]) / Math.log(b[0] / a[0]);
    return { s: Math.exp(Math.log(a[col]) + f * Math.log(b[col] / a[col])), up: a[col + 1] + f * (b[col + 1] - a[col + 1]), dn: a[col + 2] + f * (b[col + 2] - a[col + 2]) };
  }

  // ---- materials ----

  const material = key => D.materials.find(m => m.key === key);
  const heavy = mat => mat.atoms.reduce((a, b) => b.z > a.z ? b : a);         // the nucleus the chart draws coherent scattering on
  // in a cubic centimetre: formula units, electrons, protons, the protons of hydrogen, neutrons. An atom's neutrons
  // are its atomic weight less Z (none in hydrogen)
  function inside(mat) {
    const units = mat.density * C.avogadro / mat.atoms.reduce((sum, a) => sum + a.count * a.weight, 0);
    const count = f => units * mat.atoms.reduce((sum, a) => sum + a.count * f(a), 0);
    const protons = count(a => a.z), neutrons = count(a => a.z > 1 ? a.weight - a.z : 0);
    return { units, electrons: protons, protons, free: count(a => a.z === 1 ? 1 : 0), neutrons, nucleons: protons + neutrons };
  }
  // one formula unit of a material (an atom of lead, a molecule of water, a CH of scintillator): a sum over its
  // atoms, each counted as the isotope the page takes for its element
  const unit = (mat, f) => mat.atoms.reduce((sum, a) => sum + a.count * f(a), 0);
  const nucleons = mat => unit(mat, a => a.a);
  const genieIn = (mat, nu, kinds, E) => unit(mat, a => genie(a.sym + a.a, nu, kinds, E));

  // ---- everything that can happen in a material, added up ----

  // What a neutrino of energy E can do in a material, each as a cross section in cm² for one formula unit of it,
  // with where the number is from: 'here' (calculated), 'marley', 'genie' or 'table'.
  //   off an electron: at every energy, for each of the unit's electrons. For a ν̄e near the resonance the W that
  //     goes back to ν̄e e⁻ is already in the elastic cross section, so the resonance counts the rest: all of it less
  //     as much as goes to ν̄μ μ⁻.
  //   off a whole nucleus: at every energy, for each nucleus but hydrogen's.
  //   below GENIE's range: on the protons of hydrogen ν̄ p → l⁺ n by the free-nucleon formula, and νe on ⁴⁰Ar by
  //     MARLEY's. Nothing else that a neutrino does to a bound nucleon there is counted.
  //   in GENIE's range: every kind GENIE has, on every nucleus of the unit.
  //   above it: the table's charged and neutral current, for each nucleon as an isoscalar one.
  const PARTS = [['ccqe', ['cc:qe']], ['ccmec', ['cc:mec']], ['ccres', ['cc:res']], ['ccdis', ['cc:dis']], ['ccother', ['cc:coh', 'cc:other']],
    ['ncel', ['nc:qe']], ['ncother', ['nc:mec', 'nc:res', 'nc:dis', 'nc:coh']]];
  const windowW = (() => { const w = Math.sqrt(2 * C.mass.e); return [(40 / w) ** 2, (160 / w) ** 2]; })();
  function shares(nu, mat, E) {
    const rows = [], add = (key, s, from) => { if (s > 0) rows.push({ key, s, from }); };
    const z = unit(mat, a => a.z);
    add('electron', z * electron(nu, E), 'here');
    if (nu === 'numu') add('muon', z * muon(E), 'here');
    if (nu === 'nuebar' && E >= windowW[0] && E <= windowW[1]) add('resonance', z * (resonance(E) - resonanceToMuon(E)), 'here');
    add('coherent', unit(mat, a => a.z > 1 ? coherent(E, a) : 0), 'here');
    if (E < GENIE.from) {
      if (anti(nu)) add('free', unit(mat, a => a.z === 1 ? quasi(nu, E) : 0), 'here');
      if (nu === 'nue') add('capture', unit(mat, a => a.z === D.marley.z ? capture(E) : 0), 'marley');
    } else if (E <= GENIE.to) {
      for (const [key, kinds] of PARTS) add(key, genieIn(mat, nu, kinds, E), 'genie');
    } else if (E <= TOP) {
      add('ccdis', nucleons(mat) * deep(nu, 'cc', E).s, 'table');
      add('ncother', nucleons(mat) * deep(nu, 'nc', E).s, 'table');
    }
    const total = rows.reduce((sum, r) => sum + r.s, 0);
    for (const r of rows) r.share = r.s / total;
    return { rows, total, nucleons: nucleons(mat) };
  }
  // the neutrinos that must cross each square centimetre of a kiloton (10⁹ g) of the material for one of them to
  // interact in it, given the cross section for one formula unit
  const forOne = (mat, total) => unit(mat, a => a.weight) / (C.avogadro * 1e9 * total);

  // ---- what there is to draw for a neutrino in a material ----

  const reaction = { nue: 'νe n → e⁻ p', nuebar: 'ν̄e p → e⁺ n', numu: 'νμ n → μ⁻ p', numubar: 'ν̄μ p → μ⁺ n' };
  // each: {key, group, calc, word, per, from, to (GeV), at(E) → {E, s, up, dn (percent, where the source gives them)}
  // or null outside its range, ref}
  function calculated(nu, mat) {
    const l = LABEL[nu], out = [], nucleus = heavy(mat);
    const curve = (key, group, word, per, from, to, f, ref, extra = {}) => out.push({
      key, group, calc: true, source: 'here', word, per, from, to, ref, ...extra,
      at: E => { if (!(E >= from && E <= to)) return null; const s = f(E); return s && (typeof s === 'object' ? { E, ...s } : { E, s }); },
    });
    curve('electron', 'electron', `${l} e⁻ → ${l} e⁻`, 'electron', BOTTOM, TOP, E => electron(nu, E), 'Calculated here: elastic scattering off an electron');
    if (nu === 'numu') curve('muon', 'electron', 'νμ e⁻ → μ⁻ νe', 'electron', muonThreshold(), TOP, E => muon(E), 'Calculated here: the electron turned into a muon');
    if (nu === 'nuebar') curve('resonance', 'electron', 'ν̄e e⁻ → W⁻ → anything', 'electron', windowW[0], windowW[1], E => resonance(E),
      'Calculated here: the W made at rest, the Glashow resonance, between √s = 40 and 160 GeV', { peak: resonanceAt() });
    curve('coherent', 'nucleus', `${l} ${nucleus.sym} → ${l} ${nucleus.sym}`, 'nucleus', BOTTOM, TOP, E => coherent(E, nucleus),
      `Calculated here: coherent scattering off a whole nucleus of ${nucleus.sym}-${nucleus.a}`, { atom: nucleus });
    const argon = mat.atoms.find(a => a.z === D.marley.z);
    if (nu === 'nue' && argon) curve('capture', 'quasi', 'νe ⁴⁰Ar → e⁻ ⁴⁰K*', 'nucleus', captureThreshold(), GENIE.from, E => capture(E),
      'Calculated here by MARLEY’s formula from its table of strengths (MARLEY 1.2, S. Gardiner, Comput. Phys. Commun. 269, 108123 (2021))', { atom: argon, source: 'marley' });
    curve('quasi', 'quasi', reaction[nu], anti(nu) ? 'proton' : 'neutron', Math.max(BOTTOM, quasiThreshold(nu)), 100, E => quasi(nu, E),
      `Calculated here: ${nu === 'nuebar' ? 'inverse beta decay, and above it quasi-elastic scattering,' : 'quasi-elastic scattering'} on a free ${anti(nu) ? 'proton' : 'neutron'}`);
    const who = 'Cooper-Sarkar, Mertsch and Sarkar, JHEP 08 (2011) 042 · arXiv:1106.3723, table ' + (anti(nu) ? '2' : '1');
    const lepton = { nue: 'e⁻', nuebar: 'e⁺', numu: 'μ⁻', numubar: 'μ⁺' }[nu];
    curve('deep', 'deep', `${l} N → ${lepton} X`, 'nucleon', D.deep.nu[0][0], TOP, E => deep(nu, 'cc', E), `Not calculated here: ${who}`, { table: true, source: 'table' });
    curve('neutral', 'neutral', `${l} N → ${l} X`, 'nucleon', D.deep.nu[0][0], TOP, E => deep(nu, 'nc', E), `Not calculated here: ${who}`, { table: true, source: 'table' });
    // GENIE on the nuclei of the material: for one nucleon of it, the quasi-elastic part for one neutron (ν) or proton (ν̄)
    const gen = `Not calculated here: GENIE ${G.release}, tune ${G.tune}`, all = nucleons(mat), struck = unit(mat, a => anti(nu) ? a.z : a.a - a.z), hit = anti(nu) ? 'proton' : 'neutron';
    const from = (key, group, word, per, n, kinds, what) => curve(key, group, word, per, GENIE.from, GENIE.to, E => genieIn(mat, nu, kinds, E) / n, `${gen}: ${what}`, { source: 'genie', of: mat.name });
    from('g-qe', 'quasi', `${reaction[nu]}, bound`, hit, struck, ['cc:qe'], 'quasi-elastic');
    from('g-mec', 'quasi', `${l} N N → ${lepton} N N`, 'nucleon', all, ['cc:mec'], 'off two nucleons at once (2p2h)');
    from('g-res', 'res', `${l} N → ${lepton} N π`, 'nucleon', all, ['cc:res'], 'through a resonance');
    from('g-dis', 'deep', `${l} N → ${lepton} X, in pieces`, 'nucleon', all, ['cc:dis'], 'deep inelastic');
    from('g-cc', 'all', `${l} → ${lepton}, all told`, 'nucleon', all, CC, 'every charged-current process on a nucleon or nucleus');
    from('g-nc', 'neutral', `${l} → ${l}, all told`, 'nucleon', all, NC, 'every neutral-current process on a nucleon or nucleus but the nucleus recoiling whole');
    return out;
  }
  // the measurements of a neutrino, one series a kind: its points in the order of their energy. A point given as a
  // cross section divided by the energy is multiplied by its energy, errors and all
  const KINDS = { cc: ['deep', 'charged current, everything', 'nucleon'], qe: ['quasi', 'quasi-elastic', null], e: ['electron', 'elastic, off an electron', 'electron'] };
  function measured(nu) {
    const out = [];
    for (const [kind, [group, word, per]] of Object.entries(KINDS)) {
      const points = [];
      for (const set of D.data) if (set.nu === nu && set.kind === kind) for (const r of set.points) {
        const k = set.given === 'ratio' ? r[0] : 1, times = v => v === null ? null : v * k;
        points.push({ E: r[0], lo: r[1], hi: r[2], s: r[3] * k, up: r[4] * k, dn: r[5] * k, stat: r[6] === null ? null : [times(r[6]), times(r[7])], syst: r[8] === null ? null : [times(r[8]), times(r[9])],
          given: set.given, per: set.per, target: set.target, reaction: set.reaction, ref: set.ref, note: set.note, set: set.id });
      }
      points.sort((a, b) => a.E - b.E);
      if (points.length) out.push({ key: `measured-${kind}`, group, calc: false, kind, word: `measured: ${word}`, per: per || points[0].per, points, papers: new Set(points.map(q => q.ref.split(' · ')[0])).size });
    }
    return out;
  }
  const series = (nu, key) => [...calculated(nu, material(key)), ...measured(nu)];

  return { data: D, constants: C, NUS, LABEL, anti, flavour, integral, electron, muon, muonThreshold, resonance, resonanceToMuon, resonanceAt,
    quasi, quasiThreshold, helm, coherent, capture, captureThreshold, genie, genieIn, GENIE, CC, NC, deep, material, heavy, inside, unit, nucleons,
    shares, forOne, calculated, measured, series, TOP, BOTTOM };
  }

  if (typeof module !== 'undefined' && module.exports) module.exports = make;
  else root.NXS = make(root.NXS_DATA);
})(typeof window !== 'undefined' ? window : globalThis);
