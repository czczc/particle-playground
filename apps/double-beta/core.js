// Double Beta Decay: the numbers, with no drawing in this file.
// In the page: window.BETA = the engine for window.BETA_DATA.  In node: require('./core.js')(data).
(function (root) {
'use strict';

const ME = 510.99895;                                // electron mass, keV
const NA = 6.02214076e23;

function make(D) {
  const iso = Object.fromEntries(D.iso.map((i) => [i.id, i]));

  // ---- the measurements ----
  const ground = D.h0.filter((e) => !e.tr);          // from ground state to ground state
  const middle = (e) => e.lo * e.hi;                 // limits on the mass are ordered by the middle of their range, on a logarithmic scale
  const longest = (id) => ground.filter((e) => e.iso === id).sort((a, b) => b.t - a.t)[0];
  const lightest = (id) => D.mass.filter((e) => e.iso === id).sort((a, b) => middle(a) - middle(b))[0];
  // of the half-lives with neutrinos the most precise one, among those with a systematic uncertainty where there are any
  function twoNeutrino(id) {
    const all = D.h2.filter((e) => e.iso === id && !e.tr && !e.lim && e.up), full = all.filter((e) => e.both);
    return (full.length ? full : all).sort((a, b) => (a.up + a.dn) / a.t - (b.up + b.dn) / b.t)[0];
  }
  const ranking = [...new Set(D.mass.map((e) => e.iso))].map(lightest).sort((a, b) => middle(a) - middle(b));

  // Half-life times mass squared is a constant of the isotope, for one matrix element. Its range is taken from the
  // experiment with the longest half-life that also gives its range of the mass.
  const scale = {};
  for (const { id } of D.iso) {
    const pair = ground.filter((e) => e.iso === id).sort((a, b) => b.t - a.t).map((e) => [e, D.mass.find((m) => m.iso === id && m.ref === e.ref)]).find((p) => p[1]);
    if (pair) scale[id] = { lo: pair[0].t * pair[1].lo ** 2, hi: pair[0].t * pair[1].hi ** 2, from: pair[0] };
  }
  const massAt = (id, t) => [Math.sqrt(scale[id].lo / t), Math.sqrt(scale[id].hi / t)];

  // ---- the mass that decays without neutrinos measure ----
  // Three masses in eV from the lightest one.
  function masses(light, inverted) {
    const d21 = D.mix.dm21, d32 = D.mix.dm32[inverted ? 1 : 0];
    if (inverted) { const m1 = Math.sqrt(light ** 2 - d32 - d21); return [m1, Math.sqrt(m1 ** 2 + d21), light]; }
    const m2 = Math.sqrt(light ** 2 + d21); return [light, m2, Math.sqrt(m2 ** 2 + d32)];
  }
  // The least and the most that |ΣU²m| can be, over the Majorana phases: three arrows that add up to nothing if none is
  // longer than the other two together.
  function effective(light, inverted) {
    const [m1, m2, m3] = masses(light, inverted), c13 = 1 - D.mix.s13, parts = [(1 - D.mix.s12) * c13 * m1, D.mix.s12 * c13 * m2, D.mix.s13 * m3], all = parts[0] + parts[1] + parts[2];
    return [Math.max(0, 2 * Math.max(...parts) - all), all];
  }

  // ---- the spectra ----
  // The two electrons' energies together in a decay with neutrinos, per keV and decay, in the approximation of
  // Primakoff and Rosen (the Fermi function as 1/v).
  const areas = new Map();
  const shape = (E, Q) => { const k = E / ME, q = Q / ME; return E <= 0 || E >= Q ? 0 : k * (q - k) ** 5 * (1 + 2 * k + 4 * k * k / 3 + k ** 3 / 3 + k ** 4 / 30); };
  function withNeutrinos(E, Q) {
    if (!areas.has(Q)) { let s = 0; for (let e = 0.5; e < Q; e++) s += shape(e, Q); areas.set(Q, s); }
    return shape(E, Q) / areas.get(Q);
  }
  const bell = (x, s) => Math.exp(-0.5 * (x / s) ** 2) / (s * Math.sqrt(2 * Math.PI));
  function blurred(f, s) {                             // f as a detector with a resolution of s (standard deviation) sees it
    return (E) => { let t = 0, n = 0; for (let j = -5; j <= 5; j += 0.2) { const w = Math.exp(-j * j / 2); t += w * f(E + j * s); n += w; } return t / n; };
  }
  // decays in a year in so many kg of the isotope
  const decays = (id, kg, t) => Math.LN2 * NA * kg * 1000 / iso[id].a / t;
  const near = (E, least = 0) => D.lines.filter((l) => l[3] >= least).reduce((a, b) => (!a || Math.abs(b[2] - E) < Math.abs(a[2] - E) ? b : a), null);

  return { iso, longest, lightest, twoNeutrino, ranking, scale, massAt, masses, effective, withNeutrinos, bell, blurred, decays, near, lines: D.lines, list: D.iso };
}

if (typeof module !== 'undefined' && module.exports) module.exports = make;
else root.BETA = make(root.BETA_DATA);
})(typeof window !== 'undefined' ? window : globalThis);
