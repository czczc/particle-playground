/* Stopping power and range of a charged particle in a material: no drawing in this file.
 *
 * Reads window.STOP_DATA (the site's /api/stopping-power/materials): the particles, and the materials of the PDG's
 * "Atomic and Nuclear Properties of Materials" with their mean excitation energies and density-effect parameters.
 *
 * The formula is the one the PDG's muon tables are made with: D. E. Groom, N. V. Mokhov and S. I. Striganov, Atomic
 * Data and Nuclear Data Tables 78, 183 (2001), "GMS" below, whose equation numbers the comments give.
 *
 *   electronic   the mean loss to the material's electrons, MeV cm2/g. A heavy particle: GMS Eq. 15, with the shell
 *                correction of Eq. 9 in an element. An electron or a positron: the Moller and Bhabha forms of ICRU
 *                Report 37, as in the PDG's review. No Barkas and no Bloch term.
 *   delta        the density effect, Sternheimer's fit (Eq. 11) with the file's parameters; moved to another density
 *                by Eq. A.8; made by Sternheimer and Peierls' recipe (Eqs. A.4 to A.6) where the file has none.
 *   radiative    of a muon: read off the PDG's own table of the material. Of an electron: Seltzer and Berger's
 *                bremsstrahlung spectra, integrated over the photon's energy for each element when the site's
 *                tables were built, and added up here by each element's share of the mass; of a positron: the same
 *                times the ratio of the PENELOPE code's fit. Of no other particle.
 *   range        in the continuous-slowing-down approximation: the integral of 1 / (the total loss).
 *   material     a material of one's own from formulas, a density and a state (GMS Appendix A).
 *
 * The formula is used from beta gamma = 0.13 up (BG_MIN), the lowest for which GMS call their shell correction
 * "reasonably good": below, the atomic electrons are no slower than the particle and Bethe's theory needs more.
 */
(function (root) {
  'use strict';

  const K = 0.307075;                     // MeV mol^-1 cm^2: 4 pi N_A r_e^2 m_e c^2 (PDG)
  const ALPHA = 1 / 137.035999084;        // fine-structure constant (PDG)
  const PLASMA = 28.816;                  // eV: the plasma energy is 28.816 sqrt(density <Z/A>), density in g/cm3 (GMS Table 1)
  const BG_MIN = 0.13;                    // the lowest beta gamma of a heavy particle
  const E_MIN = 0.01;                     // MeV: the lowest kinetic energy of an electron or positron
  const T_MAX = 1e6;                      // MeV: the highest kinetic energy
  const E_MAX = 1e4;                      // MeV: of an electron or positron, where Seltzer and Berger's tables end
  const STEPS = 48;                       // per factor of ten in energy, for the range

  // Mean excitation energies of atoms bound in a compound, eV (ICRU Report 37, Table 5.1, as GMS Appendix A cites it:
  // "alternate mean excitation energies" for a few elements, and 1.13 times the element's own for the others). With
  // them 104 of the 180 compounds among the file's first 278 materials come out within 0.2% of the file's value.
  const IN_GAS = { 1: 19.2, 6: 70.0, 7: 82.0, 8: 97.0 };
  const CONDENSED = { 1: 19.2, 6: 81.0, 7: 82.0, 8: 106.0, 9: 112.0, 17: 180.0 };

  function make(D) {
    const ME = D.electron;                // MeV
    const atoms = D.atoms;
    const number = Object.fromEntries(Object.entries(atoms).map(([z, a]) => [a[0], +z]));

    // ---- the density effect ----

    // Sternheimer and Peierls' recipe for a material without tabulated parameters (GMS Eqs. A.4 to A.6, k = 3)
    function construct(i, density, zOverA, gas) {
      const c = 2 * Math.log(i / (PLASMA * Math.sqrt(density * zOverA))) + 1;      // Eq. 12
      let x0, x1;
      if (!gas) {
        x1 = i < 100 ? 2 : 3;
        x0 = i < 100 ? (c < 3.681 ? 0.2 : 0.326 * c - 1) : (c < 5.215 ? 0.2 : 0.326 * c - 1.5);
      } else {
        x1 = c < 12.25 ? 4 : 5;
        // the last case is printed "0.326 C - 1.5" in GMS; - 2.5 is what joins the case before it at C = 13.804
        x0 = c < 10 ? 1.6 : c < 10.5 ? 1.7 : c < 11 ? 1.8 : c < 11.5 ? 1.9 : c < 13.804 ? 2 : 0.326 * c - 2.5;
      }
      return { cbar: c, x0, x1, a: (c - 2 * Math.LN10 * x0) / (x1 - x0) ** 3, k: 3, delta0: 0 };
    }

    // The parameters of a material at its density, and how they were come by
    function parameters(m) {
      if (!m.cbar) return { ...construct(m.i_ev, m.density, m.z_over_a, m.state === 'gas'), how: 'constructed' };
      const fit = { cbar: m.cbar, x0: m.x0, x1: m.x1, a: m.a, k: m.k, delta0: m.delta0 };
      const r = m.density_fit > 0 ? m.density / m.density_fit : 1;
      if (Math.abs(r - 1) < 1e-9) return { ...fit, how: 'tabulated' };
      const shift = Math.log10(r) / 2;                                              // Eq. A.8
      return { ...fit, cbar: m.cbar - Math.log(r), x0: m.x0 - shift, x1: m.x1 - shift, how: 'scaled' };
    }

    function delta(M, bg) {                                                         // Eq. 11
      const f = M.fit, x = Math.log10(bg);
      if (x < f.x0) return f.delta0 * 10 ** (2 * (x - f.x0));
      if (x < f.x1) return 2 * Math.LN10 * x - f.cbar + f.a * (f.x1 - x) ** f.k;
      return 2 * Math.LN10 * x - f.cbar;
    }

    // ---- materials ----

    function prepare(m) {
      const M = { ...m, z: m.parts.length === 1 ? m.parts[0][0] : null };
      M.fit = parameters(m);
      M.plasma = PLASMA * Math.sqrt(m.density * m.z_over_a);
      return M;
    }
    const materials = D.materials.map(prepare);
    const byName = new Map(materials.map(m => [m.name, m]));

    // "Ca(OH)2" as Map {20: 1, 8: 2, 1: 2}; throws a message for the reader where it cannot be read
    function formula(text) {
      let i = 0;
      const count = () => { const m = /^\d+(\.\d+)?/.exec(text.slice(i)); if (!m) return 1; i += m[0].length; return +m[0]; };
      function group(closing) {
        const got = new Map();
        const add = (z, n) => got.set(z, (got.get(z) || 0) + n);
        while (i < text.length) {
          if (text[i] === '(') { i++; const inner = group(true), n = count(); inner.forEach((v, z) => add(z, v * n)); continue; }
          if (text[i] === ')') { if (!closing) throw new Error(`“${text}” has a “)” with no “(” before it.`); i++; return got; }
          const m = /^[A-Z][a-z]?/.exec(text.slice(i));
          if (!m || !number[m[0]]) throw new Error(`“${text.slice(i, i + 2)}” in “${text}” is not the symbol of an element.`);
          i += m[0].length;
          add(number[m[0]], count());
        }
        if (closing) throw new Error(`“${text}” has a “(” that is not closed.`);
        return got;
      }
      const got = group(false);
      if (!got.size) throw new Error('Give a formula such as H2O.');
      return got;
    }

    // A material of one's own. lines: "H2O 90 + NaCl 10" (formulas and their shares of the mass, a plus or a line's end
    // between them; one alone needs no share). i: the mean excitation energy in eV, or nothing for the rule of GMS Appendix A.
    function custom({ name, lines, density, state, i }) {
      const rows = lines.split(/[\n+]/).map(s => s.trim().replace(/\s*%$/, '')).filter(Boolean).map(s => s.split(/\s+/));
      if (!rows.length) throw new Error('Give a formula such as H2O.');
      if (!(density > 0)) throw new Error('Give the density in g/cm³.');
      const mass = new Map();
      let shares = 0;
      const only = new Map();
      for (const [text, share = '1'] of rows) {
        if (!(+share > 0)) throw new Error(`“${share}” is not a share of the mass.`);
        const made = formula(text);
        let weight = 0;
        made.forEach((n, z) => { weight += n * atoms[z][1]; });
        made.forEach((n, z) => { mass.set(z, (mass.get(z) || 0) + +share * n * atoms[z][1] / weight); only.set(z, n); });
        shares += +share;
      }
      const parts = [...mass].map(([z, w]) => [z, rows.length === 1 ? only.get(z) : w / shares / atoms[z][1], w / shares]);
      const zOverA = parts.reduce((s, [z, , w]) => s + w * z / atoms[z][1], 0);
      const element = parts.length === 1;
      const bound = state === 'gas' ? IN_GAS : CONDENSED;
      const rule = Math.exp(parts.reduce((s, [z, , w]) => s + w * z / atoms[z][1] * Math.log(element ? atoms[z][2] : bound[z] || 1.13 * atoms[z][2]), 0) / zOverA);
      return prepare({
        id: 0, name: 'own', title: name || rows.map(r => r[0]).join(' + '), kind: 'your own', state, parts, z_over_a: zOverA, density,
        density_fit: density, i_ev: i > 0 ? i : rule, i_rule: rule, cbar: 0, x0: 0, x1: 0, a: 0, k: 0, delta0: 0,
        minimum: null, minimum_t: null, critical: null, used: null,
      });
    }

    // ---- kinematics: kinetic energy t in MeV, momentum in MeV/c ----

    const gammaOf = (P, t) => 1 + t / P.mass;
    const fromMomentum = (P, p) => Math.hypot(p, P.mass) - P.mass;
    const fromBetaGamma = (P, bg) => P.mass * (Math.sqrt(1 + bg * bg) - 1);
    const momentum = (P, t) => Math.sqrt(t * (t + 2 * P.mass));
    const betaGamma = (P, t) => momentum(P, t) / P.mass;
    const light = P => P.name === 'e-' || P.name === 'e+';
    const lowest = P => light(P) ? E_MIN : fromBetaGamma(P, BG_MIN);
    const highest = P => light(P) ? E_MAX : T_MAX;

    // The largest energy one collision can give a free electron (Eq. 8)
    function largest(P, t) {
      if (P.name === 'e-') return t / 2;
      if (P.name === 'e+') return t;
      const g = gammaOf(P, t), r = ME / P.mass;
      return 2 * ME * (g * g - 1) / (1 + 2 * g * r + r * r);
    }

    // ---- the mean loss to the material's electrons, MeV cm2/g ----

    // The shell correction C (Eq. 9; "reasonably good only for" beta gamma above 0.13); i in eV
    function shell(i, bg) {
      const e2 = 1 / (bg * bg), e4 = e2 * e2, e6 = e4 * e2;
      return (0.422377 * e2 + 0.0304043 * e4 - 0.00038106 * e6) * 1e-6 * i * i
           + (3.858019 * e2 - 0.1667989 * e4 + 0.00157955 * e6) * 1e-9 * i * i * i;
    }

    function electronic(P, M, t) {
      const g = gammaOf(P, t), bg2 = g * g - 1, b2 = bg2 / (g * g), bg = Math.sqrt(bg2);
      const i = M.i_ev * 1e-6, d = delta(M, bg);
      if (P.name === 'e-')          // Moller
        return K / 2 * M.z_over_a / b2 * (Math.log(ME * bg2 * ME * (g - 1) / 2 / (i * i)) + (1 - b2) - (2 * g - 1) / (g * g) * Math.LN2 + ((g - 1) / g) ** 2 / 8 - d);
      if (P.name === 'e+')          // Bhabha
        return K / 2 * M.z_over_a / b2 * (Math.log(ME * bg2 * ME * (g - 1) / (2 * i * i)) + 2 * Math.LN2
          - b2 / 12 * (23 + 14 / (g + 1) + 10 / (g + 1) ** 2 + 4 / (g + 1) ** 3) - d);
      const q = largest(P, t), e = g * P.mass;
      let bracket = Math.log(2 * ME * bg2 * q / (i * i)) / 2 - b2 - d / 2;           // Eq. 15
      if (P.name === 'mu') bracket += (q / e) ** 2 / 8;                              // a point particle of spin 1/2
      if (M.z) bracket -= shell(M.i_ev, bg) / M.z;                                   // "only for elements"
      let loss = K * P.charge ** 2 * M.z_over_a / b2 * bracket;
      if (P.name === 'mu' && 2 * q > ME) {                                           // bremsstrahlung from the atomic electrons, Eq. 13
        const l = Math.log(2 * q / ME);
        loss += K / (4 * Math.PI) * M.z_over_a * ALPHA * (Math.log(2 * e / P.mass) - l / 3) * l * l;
      }
      return loss;
    }

    // ---- radiative loss, MeV cm2/g ----

    // An electron's or positron's in a material, or null where an element of it is beyond the tables (Z above 100).
    // Between the tables' energies the loss over the total energy, which changes slowly, is taken along a straight
    // line in the logarithm of the kinetic energy.
    const RT = D.radiative.t, RZ = D.radiative.z;
    function bremsstrahlung(P, M, t) {
      if (M.parts.some(([z]) => !RZ[z])) return null;
      let lo = 0, hi = RT.length - 1;
      while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (RT[mid] <= t) lo = mid; else hi = mid; }
      const f = Math.min(1, Math.max(0, Math.log(t / RT[lo]) / Math.log(RT[hi] / RT[lo])));
      let sum = 0, weight = 0;
      for (const [z, , w] of M.parts) {
        const a = RZ[z][lo] / (RT[lo] + ME), b = RZ[z][hi] / (RT[hi] + ME);
        let loss = (a + f * (b - a)) * (t + ME);
        if (P.name === 'e+') {              // F. Salvat et al., PENELOPE-2011 (OECD-NEA), as the OpenMC code has it
          const x = Math.log(1 + 1e6 * t / (z * z * ME));
          loss *= 1 - Math.exp(-1.2359e-1 * x + 6.1274e-2 * x ** 2 - 3.1516e-2 * x ** 3 + 7.7446e-3 * x ** 4 - 1.0595e-3 * x ** 5 + 7.0568e-5 * x ** 6 - 1.808e-6 * x ** 7);
        }
        sum += w * loss; weight += w;
      }
      return sum / weight;
    }

    // A muon's, off the PDG's table of the material.

    // table: the answer of /api/stopping-power/muons/<name>. Straight lines in the logarithm of the energy between rows.
    function radiative(table, t) {
      const T = table.t, v = table.radiative;
      if (t <= T[0]) return v[0];
      if (t >= T[T.length - 1]) return v[v.length - 1];
      let lo = 0, hi = T.length - 1;
      while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (T[mid] <= t) lo = mid; else hi = mid; }
      const f = Math.log(t / T[lo]) / Math.log(T[hi] / T[lo]);
      return v[lo] > 0 && v[hi] > 0 ? Math.exp(Math.log(v[lo]) + f * Math.log(v[hi] / v[lo])) : v[lo] + f * (v[hi] - v[lo]);
    }

    // The loss of a particle in a material as a function of kinetic energy: {electronic, radiative, total}.
    // radiative is null where there is none to give: a muon without the PDG's table, an electron in an element beyond
    // Seltzer and Berger's, any other particle. With `without` true the total is the loss to electrons alone.
    function losses(P, M, table, without) {
      const rad = P.name === 'mu' ? (table ? t => radiative(table, t) : null) : light(P) && bremsstrahlung(P, M, 1) !== null ? t => bremsstrahlung(P, M, t) : null;
      return t => { const el = electronic(P, M, t), r = rad ? rad(t) : null; return { electronic: el, radiative: r, total: el + (without ? 0 : r || 0) }; };
    }

    // ---- range, g/cm2 ----

    // The range of a particle as a function of kinetic energy, and the energy as a function of the range left.
    // Below its lowest energy the loss is taken to keep the power law in energy that it has there.
    function ranger(P, M, table, without) {
      const loss = losses(P, M, table, without), f = u => Math.exp(u) / loss(Math.exp(u)).total;
      const t0 = lowest(P), u0 = Math.log(t0), n = Math.round(STEPS * Math.log10(highest(P) / t0)), h = (Math.log(highest(P)) - u0) / n;
      const slope = -Math.log(loss(t0 * 1.02).total / loss(t0).total) / Math.log(1.02);
      const start = t0 / ((1 + slope) * loss(t0).total);
      const sum = new Float64Array(n + 1);
      sum[0] = start;
      for (let j = 0; j < n; j++) sum[j + 1] = sum[j] + h / 6 * (f(u0 + j * h) + 4 * f(u0 + (j + 0.5) * h) + f(u0 + (j + 1) * h));     // Simpson
      function range(t) {
        const u = Math.log(t), j = Math.min(n - 1, Math.max(0, Math.floor((u - u0) / h))), a = u0 + j * h;
        return sum[j] + (u - a) / 6 * (f(a) + 4 * f((a + u) / 2) + f(u));
      }
      function energy(r) {                 // the kinetic energy that has this range left
        if (r <= start) return null;
        let lo = u0, hi = u0 + n * h;
        if (r >= sum[n]) return null;
        for (let k = 0; k < 60; k++) { const mid = (lo + hi) / 2; if (range(Math.exp(mid)) < r) lo = mid; else hi = mid; }
        return Math.exp((lo + hi) / 2);
      }
      return { range, energy, start, lowest: t0, highest: Math.exp(u0 + n * h) };
    }

    // Where the electronic loss is least: {t, loss}
    function minimum(P, M) {
      let lo = Math.log(lowest(P)), hi = Math.log(highest(P));
      const f = u => electronic(P, M, Math.exp(u)), phi = (Math.sqrt(5) - 1) / 2;
      for (let k = 0; k < 80; k++) {
        const a = hi - phi * (hi - lo), b = lo + phi * (hi - lo);
        if (f(a) < f(b)) hi = b; else lo = a;
      }
      const t = Math.exp((lo + hi) / 2);
      return { t, loss: electronic(P, M, t) };
    }

    return {
      D, ME, K, BG_MIN, E_MIN, E_MAX, T_MAX, particles: D.particles, materials, atoms,
      find: name => byName.get(name), particle: name => D.particles.find(p => p.name === name),
      formula, custom, construct, parameters, delta, shell, largest, electronic, bremsstrahlung, radiative, losses, ranger, minimum,
      gammaOf, fromMomentum, fromBetaGamma, momentum, betaGamma, light, lowest, highest,
    };
  }

  if (typeof module !== 'undefined' && module.exports) module.exports = make;
  else root.STOP = make(root.STOP_DATA);
})(typeof window !== 'undefined' ? window : globalThis);
