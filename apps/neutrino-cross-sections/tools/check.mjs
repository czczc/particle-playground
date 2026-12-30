// Checks of what the page is given and of what it works out (core.js).
//   node tools/check.mjs
// The data come from the site's API, as they do on the page, so the site has to be running:
//   uv run uvicorn playground.app:app          (in the repository's folder; this script asks http://127.0.0.1:8000)
//   PLAYGROUND=http://127.0.0.1:8765 node tools/check.mjs          for a site somewhere else
// `uv run pytest` starts one of its own for this.
// The numbers the points are compared with were read from HEPData's tables and from the papers' own tables. What
// the page calculates is checked against what the papers that give the formulas print themselves, with those
// papers' constants; the ranges the measurements must stay in beside the curves are the ones they were found in.
// GENIE's numbers are checked against two knots read by hand from its file, and held against the measurements, the
// published table and the page's own formulas: those ratios too are the ones found, written down so that a change shows.
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const SITE = (process.env.PLAYGROUND || 'http://127.0.0.1:8000').replace(/\/$/, '');
const get = async path => { const a = await fetch(SITE + path).catch(e => ({ status: e.cause?.code || e.message })); return a.ok ? a.json() : null; };
const D = await get('/api/neutrino-cross-sections/data');
if (!D) { console.log(`FAIL the site at ${SITE} did not give the cross sections: start it, or name it in PLAYGROUND`); process.exit(1); }
const X = require('../core.js')(D), C = D.constants;

let bad = 0;
function ok(cond, text) { console.log((cond ? '  ok   ' : '  FAIL ') + text); if (!cond) bad++; }
const near = (a, b, rel) => Math.abs(a / b - 1) <= rel;

console.log('what there is');
{
  const by = {};
  for (const s of D.data) by[`${s.nu} ${s.kind}`] = (by[`${s.nu} ${s.kind}`] || 0) + s.points.length;
  ok(D.data.length === 55 && D.sets === 55 && D.points === 256 && new Set(D.data.map(s => s.ref.match(/ins\d+/)[0])).size === 38, `${D.data.length} sets, ${D.points} points, of 38 records of HEPData`);
  ok(by['numu cc'] === 145 && by['numubar cc'] === 59 && by['numu qe'] === 47 && by['numubar qe'] === 1 && by['numu e'] === 3 && by['numubar e'] === 1,
    `νμ: ${by['numu cc']} charged-current, ${by['numu qe']} quasi-elastic, ${by['numu e']} off an electron; ν̄μ: ${by['numubar cc']}, ${by['numubar qe']} and ${by['numubar e']}`);
  let wrong = 0;
  for (const s of D.data) for (const p of s.points) if (!(p[3] > 0 && p[1] <= p[0] && p[0] <= p[2] && p[4] >= 0 && p[5] >= 0)) wrong++;
  ok(!wrong && D.data.every(s => ['sigma', 'ratio'].includes(s.given) && s.ref && s.reaction), 'every point has a positive value and an energy inside its bin; every set a reaction and a reference');
  const nomad = D.data.find(s => s.ref.includes('ins767013')), first = nomad.points[0];
  ok(nomad.given === 'ratio' && nomad.points.length === 30 && first[0] === 4.6 && first[1] === 2.5 && first[2] === 6 && near(first[3], 0.786e-38, 1e-8) && near(first[6], 0.011e-38, 1e-8) && near(first[8], 0.035e-38, 1e-8) && near(first[4], Math.hypot(0.011, 0.035) * 1e-38, 1e-8),
    'NOMAD’s first point is HEPData’s: σ/E = 0.786 ± 0.011 ± 0.035 × 10⁻³⁸ cm²/GeV in 2.5 to 6 GeV, given at 4.6 GeV');
  const boone = D.data.find(s => s.target === 'argon'), faser = D.data.filter(s => s.target === 'tungsten');
  ok(boone.points.length === 10 && boone.points[0][0] === 0.3818 && near(boone.points[0][3], 0.3367e-38, 1e-8) && near(boone.points[0][4], 0.04369e-38, 1e-8) && boone.points[0][6] === null,
    'MicroBooNE on argon: ten points, the first 0.3367 ± 0.0437 × 10⁻³⁸ cm² a nucleon at 0.3818 GeV, one error for all');
  ok(faser.length === 2 && faser[0].points.length === 3 && faser[0].points[2][0] === 800 && near(faser[0].points[2][3], 7.7251e-36, 1e-8) && faser[1].points.length === 2, 'FASER on tungsten: three points for νμ, up to 600 to 1000 GeV, and two for ν̄μ');
  const fb = D.data.find(s => s.ref.includes('ins141742') && s.nu === 'numu').points[0];
  ok(near(fb[3], 7.7e-39, 1e-8) && near(fb[6], 0.4e-39, 1e-8) && near(fb[8], 0.07 * 7.7e-39, 1e-8), 'a value in fb/GeV is 10⁻³⁹ cm²/GeV, and a systematic error in percent is taken of it (Mukhin et al.: 7.7 ± 0.4, 7%)');
  const s = X.measured('numu'), cc = s.find(v => v.kind === 'cc');
  ok(s.length === 3 && cc.points.length === 145 && cc.papers === 25 && cc.points.every((q, i) => !i || q.E >= cc.points[i - 1].E), 'the page’s series of a neutrino are one a kind, in the order of energy: 145 charged-current points of 25 papers');
  const q = cc.points.find(q => q.ref.includes('ins767013') && q.E === 4.6);
  ok(near(q.s, 0.786e-38 * 4.6, 1e-8) && near(q.up, Math.hypot(0.011, 0.035) * 1e-38 * 4.6, 1e-8) && q.given === 'ratio', 'a point given as σ/E is multiplied by its energy, errors and all');
  ok(X.measured('nue').length === 0 && X.measured('nuebar').length === 0, 'nothing measured is here for νe or ν̄e');
}

console.log('the constants');
{
  ok(C.GF === 1.1663785e-5 && C.hbarc2 === 0.3893793721 && C.Vud === 0.97367 && C.avogadro === 6.02214076e23 && C.amu === 0.93149410372, 'G_F = 1.1663785 × 10⁻⁵ GeV⁻², (ħc)² = 0.3893793721 GeV² mb, |V_ud| = 0.97367 (the PDG’s 2026 Review)');
  ok(C.gLV === -0.0395 && C.gLA === -0.5063 && C.sin2 === 0.23873, 'g_V = −0.0395, g_A = −0.5063, sin²θ_W = 0.23873 at zero momentum transfer (its 2024 Review)');
  ok(near(C.mass.e, 0.51099895069e-3, 1e-10) && near(C.mass.mu, 0.1056583755, 1e-10) && near(C.mass.p, 0.93827208943, 1e-10) && near(C.mass.n, 0.93956542194, 1e-10) && C.mass.W === 80.3625 && near(C.mass.Z, 91.1879, 1e-5),
    'the masses are the PDG’s: e, μ, p, n, W = 80.3625 GeV, Z = 91.188 GeV');
  ok(near(C.gA, -1.2753, 1e-4) && near(C.xi, 2.79284734463 - 1 + 1.91304276, 1e-8) && near(C.widthW, 2.137, 1e-3) && C.WtoMuNu === 0.1063, `g_A = ${C.gA.toFixed(4)} from the neutron’s decay, κ_p − κ_n = ${C.xi.toFixed(4)}, Γ_W = ${C.widthW.toFixed(3)} GeV, B(W → μν) = ${C.WtoMuNu}`);
  ok(C.MV2 === 0.71 && C.MA === 1 && C.radiativeTo === 0.2 && C.helm === 0.9, 'M_V² = 0.71 GeV², M_A = 1 GeV, the radiative correction up to 200 MeV, Helm’s surface 0.9 fm');
}

console.log('off an electron');
{
  const m = C.mass.e, k = C.GF ** 2 * m / (2 * Math.PI) * C.hbarc2 * 1e-27, L = C.gLV + C.gLA, R = C.gLV - C.gLA;
  // far above the electron's mass and far below the W's: σ/E = (G² m / 2π) [L² + R²/3], and so on
  ok(near(X.electron('numu', 1) / (k * (L * L + R * R / 3)), 1, 1e-3) && near(X.electron('numubar', 1) / (k * (R * R + L * L / 3)), 1, 1e-3)
    && near(X.electron('nue', 1) / (k * ((L + 2) ** 2 + R * R / 3)), 1, 1e-3) && near(X.electron('nuebar', 1) / (k * (R * R + (L + 2) ** 2 / 3)), 1, 1e-3),
    'at 1 GeV the four are (G² mE/2π) times L² + R²/3 and its like (the PDG’s eq. 10.31), to a part in a thousand');
  ok(near(X.electron('nue', 0.01), 9.125e-44, 1e-3) && near(X.electron('nuebar', 0.01), 3.879e-44, 1e-3) && near(X.electron('numu', 0.01), 1.591e-44, 1e-3) && near(X.electron('numubar', 0.01), 1.370e-44, 1e-3),
    `at 10 MeV: νe ${(X.electron('nue', 0.01) / 1e-44).toFixed(3)}, ν̄e ${(X.electron('nuebar', 0.01) / 1e-44).toFixed(3)}, νμ ${(X.electron('numu', 0.01) / 1e-44).toFixed(3)}, ν̄μ ${(X.electron('numubar', 0.01) / 1e-44).toFixed(3)} × 10⁻⁴⁴ cm²`);
  // the integral done another way: the midpoint rule on 200,000 steps
  const slow = (nu, E) => { const top = 1 / (1 + m / (2 * E)), n = 200000; let sum = 0; for (let i = 0; i < n; i++) { const y = (i + 0.5) / n * top; sum += nu === 'numu' ? L * L + R * R * (1 - y) ** 2 - L * R * y * m / E : R * R + (L + 2) ** 2 * (1 - y) ** 2 - (L + 2) * R * y * m / E; } return k * E * sum * top / n; };
  // (for the ν̄e the W's width, as Gandhi et al. write the resonance, takes Γ²/M² = 0.07% off its charged-current part at any energy)
  ok(near(X.electron('numu', 0.0005), slow('numu', 0.0005), 1e-6) && near(X.electron('nuebar', 0.002), slow('nuebar', 0.002), 6e-4) && near(X.electron('nuebar', 0.002, { ...C, widthW: 0 }), slow('nuebar', 0.002), 1e-6),
    'at 0.5 and 2 MeV, where the electron’s mass counts, the same as the integral done step by step');
  // Gandhi, Quigg, Reno and Sarcevic's table 3, at their resonance energy, with their constants
  const s2 = 0.226, G = { ...C, GF: 1.16632e-5, gLV: -0.5 + 2 * s2, gLA: -0.5, widthW: 2.08, mass: { ...C.mass, e: 0.51099908e-3, mu: 0.105658389, W: 80.22, Z: 90.188 } };
  const E = X.resonanceAt(G), theirs = [['numu', 5.86e-36], ['numubar', 5.16e-36], ['nue', 3.10e-35], ['nuebar', 5.38e-32]];
  ok(near(E, 6.3e6, 0.01) && theirs.every(([nu, s]) => near(X.electron(nu, E, G), s, 0.02)) && near(X.muon(E, G), 5.42e-35, 0.002) && near(X.resonanceToMuon(E, G), 5.38e-32, 0.002),
    `with Gandhi et al.’s constants, their table at 6.3 PeV: ${theirs.map(([nu, s]) => `${X.LABEL[nu]} e ${(X.electron(nu, E, G) / s).toFixed(3)}`).join(', ')}, νμ e → μ νe ${(X.muon(E, G) / 5.42e-35).toFixed(4)}, ν̄e e → ν̄μ μ ${(X.resonanceToMuon(E, G) / 5.38e-32).toFixed(4)} of it`);
  ok(near(X.muonThreshold(), 10.923, 1e-4) && X.muon(10.9) === 0 && X.muon(11) > 0, `νμ e → μ νe begins at ${X.muonThreshold().toFixed(3)} GeV`);
  const peak = X.resonanceAt();
  ok(near(peak, 6.319e6, 1e-3) && near(X.resonance(peak), 4.827e-31, 1e-3) && X.resonance(peak) > X.resonance(peak * 0.99) && X.resonance(peak) > X.resonance(peak * 1.01),
    `the W is made at ${(peak / 1e6).toFixed(3)} PeV, where ν̄e e → anything is ${(X.resonance(peak) / 1e-31).toFixed(3)} × 10⁻³¹ cm²`);
  ok(near((X.resonance(peak) - X.resonanceToMuon(peak)) / X.resonance(peak), 1 - C.WtoMuNu, 1e-4), 'less what goes to ν̄μ μ⁻, as much as goes back to ν̄e e⁻, it is 1 − B(W → μν) of that');
  const e734 = D.data.filter(s => s.kind === 'e').flatMap(s => s.points.map(p => p[3] / (X.electron(s.nu, p[0]) / p[0])));
  ok(e734.length === 4 && Math.min(...e734) > 0.85 && Math.max(...e734) < 1.17, `the four measurements of νμ e and ν̄μ e are ${Math.min(...e734).toFixed(2)} to ${Math.max(...e734).toFixed(2)} of the curves`);
}

console.log('on a free nucleon');
{
  // Strumia and Vissani's table 1 (10⁻⁴¹ cm²), with their constants
  const SV = { ...C, GF: 1.16637e-5, Vud: 0.9746, gA: -1.270, xi: 3.706 };
  const table = [[2.01, 0.00351], [2.25, 0.00735], [2.51, 0.0127], [2.80, 0.0202], [3.12, 0.0304], [3.48, 0.0440], [3.89, 0.0619], [4.33, 0.0854], [4.84, 0.116], [5.40, 0.155], [6.02, 0.205], [6.72, 0.269], [7.49, 0.349], [8.36, 0.451],
    [8.83, 0.511], [9.85, 0.654], [11.0, 0.832], [12.3, 1.05], [13.7, 1.33], [15.3, 1.67], [17.0, 2.09], [19.0, 2.61], [21.2, 3.24], [23.6, 4.01], [26.4, 4.95], [29.4, 6.08], [32.8, 7.44], [36.6, 9.08], [40.9, 11.0],
    [43.2, 12.1], [48.2, 14.7], [53.7, 17.6], [59.9, 21.0], [66.9, 25.0], [74.6, 29.6], [83.2, 34.8], [92.9, 40.7], [104, 47.3], [116, 54.6], [129, 62.7], [144, 71.5], [160, 81.0], [179, 91.3], [200, 102]];
  const off = table.map(([E, s]) => X.quasi('nuebar', E * 1e-3, SV) / 1e-41 / s - 1), worst = Math.max(...off.slice(1).map(Math.abs));
  ok(worst < 0.0111 && Math.abs(off[0]) < 0.021, `with Strumia and Vissani’s constants, their table of ν̄e p → e⁺ n: 43 values from 2.25 to 200 MeV within ${(worst * 100).toFixed(1)}%, and ${(off[0] * 100).toFixed(1)}% at 2.01 MeV, just above the threshold`);
  // their simple approximation, "within few per-mille" of their full result
  const approx = E => { const e = E - 1.293, l = Math.log(E); return 1e-43 * Math.sqrt(e * e - 0.511 ** 2) * e * E ** (-0.07056 + 0.02018 * l - 0.001953 * l ** 3); };
  const simple = [2.5, 5, 10, 20, 40, 80, 160].map(E => X.quasi('nuebar', E * 1e-3, SV) / approx(E) - 1);
  ok(simple.every(v => Math.abs(v) < 0.012), `and their simple formula at 2.5 to 160 MeV within ${(Math.max(...simple.map(Math.abs)) * 100).toFixed(1)}%`);
  ok(near(X.quasiThreshold('nuebar'), 1.80607e-3, 1e-5) && X.quasi('nuebar', 0.0018) === 0 && X.quasiThreshold('nue') === 0 && near(X.quasiThreshold('numu'), 0.11016, 1e-4) && near(X.quasiThreshold('numubar'), 0.11305, 1e-4),
    `thresholds: ν̄e p at ${(X.quasiThreshold('nuebar') * 1e3).toFixed(3)} MeV, νe n none, νμ n at ${(X.quasiThreshold('numu') * 1e3).toFixed(1)} MeV, ν̄μ p at ${(X.quasiThreshold('numubar') * 1e3).toFixed(1)} MeV`);
  ok(near(X.quasi('nuebar', 0.003), 2.646e-43, 1e-3) && near(X.quasi('nuebar', 0.004), 6.789e-43, 1e-3) && near(X.quasi('nuebar', 0.004) / X.quasi('nuebar', 0.004, SV), 1.005, 1e-3),
    `with today’s constants ν̄e p → e⁺ n is ${(X.quasi('nuebar', 0.003) / 1e-43).toFixed(3)} × 10⁻⁴³ cm² at 3 MeV and ${(X.quasi('nuebar', 0.004) / 1e-43).toFixed(3)} at 4 MeV, ${((X.quasi('nuebar', 0.004) / X.quasi('nuebar', 0.004, SV) - 1) * 100).toFixed(1)}% more than with theirs`);
  const bare = { ...C, radiativeTo: 0 }, rad = E => X.quasi('nuebar', E) / X.quasi('nuebar', E, bare), both = E => X.quasi('nue', E) / X.quasi('nue', E, bare);
  ok(near(rad(0.002), 1.038, 1e-3) && near(rad(0.2), 1.017, 1e-3) && near(both(0.2) / rad(0.2), 1.023, 1e-3) && X.quasi('nuebar', 0.2000001) === X.quasi('nuebar', 0.2000001, bare) && X.quasi('numu', 0.15) === X.quasi('numu', 0.15, bare),
    `the radiative correction raises ν̄e p by ${((rad(0.002) - 1) * 100).toFixed(1)}% at 2 MeV and ${((rad(0.2) - 1) * 100).toFixed(1)}% at 200 MeV, the outgoing pair’s attraction νe n by ${((both(0.2) / rad(0.2) - 1) * 100).toFixed(1)}% more; neither above 200 MeV, nor for νμ`);
  ok(near(X.quasi('numu', 1), 1.0675e-38, 1e-3) && near(X.quasi('numubar', 1), 0.4091e-38, 1e-3) && near(X.quasi('numu', 100), 0.9418e-38, 1e-3) && near(X.quasi('numubar', 100), 0.9299e-38, 1e-3),
    `νμ n → μ⁻ p is ${(X.quasi('numu', 1) / 1e-38).toFixed(3)} × 10⁻³⁸ cm² at 1 GeV and ν̄μ p → μ⁺ n ${(X.quasi('numubar', 1) / 1e-38).toFixed(3)}; at 100 GeV they are ${(X.quasi('numu', 100) / 1e-38).toFixed(3)} and ${(X.quasi('numubar', 100) / 1e-38).toFixed(3)}`);
  ok(near(X.quasi('nue', 1) / X.quasi('numu', 1), 1, 0.02) && X.quasi('nue', 0.3) > X.quasi('numu', 0.3), 'at 1 GeV νe n is within 2% of νμ n; at 0.3 GeV, nearer the muon’s threshold, it is larger');
  const ma = v => X.quasi('numu', 1, { ...C, MA: v }) / X.quasi('numu', 1);
  ok(near(ma(0.9), 0.90, 0.01) && near(ma(1.1), 1.09, 0.01), `with M_A = 0.9 or 1.1 GeV, νμ n at 1 GeV is ${((1 - ma(0.9)) * 100).toFixed(0)}% lower or ${((ma(1.1) - 1) * 100).toFixed(0)}% higher`);
  const by = {};
  for (const q of X.measured('numu').find(s => s.kind === 'qe').points) (by[q.ref] ||= []).push(q.s / X.quasi('numu', q.E));
  const means = Object.values(by).map(v => v.reduce((a, b) => a + b) / v.length);
  ok(means.length === 7 && Math.min(...means) > 0.78 && Math.max(...means) < 1.09, `the 47 measured quasi-elastic points of seven papers are, paper by paper, on average ${Math.min(...means).toFixed(2)} to ${Math.max(...means).toFixed(2)} of the curve`);
}

console.log('off a whole nucleus');
{
  const heavy = key => X.material(key).atoms.reduce((a, b) => b.z > a.z ? b : a), ar = heavy('argon'), pb = heavy('lead'), o = heavy('water'), c = heavy('scintillator');
  ok(ar.sym === 'Ar' && ar.a === 40 && ar.radius === 3.4274 && pb.a === 208 && pb.radius === 5.5012 && o.sym === 'O' && o.radius === 2.6991 && c.sym === 'C' && c.radius === 2.4702,
    'the heaviest nucleus of each material, with the measured rms charge radius of its most abundant isotope: 3.4274 fm for ⁴⁰Ar, 5.5012 fm for ²⁰⁸Pb');
  // with no form factor the integral is closed: (G²/4π) Q² M [T − M T²/4E²] up to T = 2E²/(M + 2E)
  const point = (E, a) => { const M = a.a * C.amu, T = 2 * E * E / (M + 2 * E); return C.GF ** 2 / (4 * Math.PI) * (a.a - a.z - (1 - 4 * C.sin2) * a.z) ** 2 * M * (T - M * T * T / (4 * E * E)) * C.hbarc2 * 1e-27; };
  ok(near(X.coherent(1e-4, pb), point(1e-4, pb), 1e-4) && near(X.coherent(1e-4, ar), point(1e-4, ar), 1e-4), 'at 100 keV, where the nucleus is a point, the closed form to a part in 10⁴');
  ok(near(X.helm(0, 5.5), 1, 1e-12) && near(X.helm(1e-4, 5.5), 1, 1e-6) && Math.abs(X.helm(0.5, 5.5012)) < 1, 'the form factor is 1 at no momentum transfer');
  // its rms radius back: F = 1 − q² r²/6 for small q
  ok(near(6 * (1 - X.helm(0.01, 3.4274)) / 1e-4, 3.4274 ** 2, 1e-3), 'and falls at first as 1 − q²r²/6 with the radius it was given');
  const share = (E, a) => X.coherent(E, a) / point(E, a);
  ok(near(share(0.01, pb), 0.966, 2e-3) && near(share(0.05, pb), 0.478, 2e-3) && near(share(0.03, ar), 0.889, 2e-3),
    `the form factor leaves ${(share(0.01, pb) * 100).toFixed(1)}% of the point nucleus’s cross section for lead at 10 MeV and ${(share(0.05, pb) * 100).toFixed(1)}% at 50 MeV; ${(share(0.03, ar) * 100).toFixed(1)}% for argon at 30 MeV`);
  ok(near(X.coherent(0.03, ar), 1.514e-39, 1e-3) && near(X.coherent(0.001, pb), 6.303e-41, 1e-3), `argon at 30 MeV: ${(X.coherent(0.03, ar) / 1e-39).toFixed(3)} × 10⁻³⁹ cm²; lead at 1 MeV: ${(X.coherent(0.001, pb) / 1e-41).toFixed(3)} × 10⁻⁴¹ cm²`);
}

console.log('a nucleon broken up: the published table');
{
  const nu = D.deep.nu, bar = D.deep.nubar;
  ok(nu.length === 31 && bar.length === 31 && nu[0].join() === [50, 0.32e-36, 4.1, 2.3, 0.10e-36, 3.8, 1.9].join() && bar[0].join() === [50, 0.15e-36, 15.0, 9.0, 0.05e-36, 12.0, 6.4].join(),
    'the first rows are the paper’s: at 50 GeV ν 0.32 pb +4.1% −2.3% and 0.10 pb neutral current; ν̄ 0.15 pb +15% −9% and 0.05 pb');
  ok(nu.at(-1).join() === [5e11, 75000e-36, 4.2, 2.0, 31000e-36, 4.2, 2.0].join() && nu[5].join() === [2000, 12e-36, 2.7, 1.6, 3.8e-36, 2.4, 1.3].join() && bar[13].join() === [1e6, 660e-36, 1.8, 1.0, 240e-36, 1.5, 0.8].join(),
    'and the last: 75,000 pb at 5 × 10¹¹ GeV; 12 pb at 2 TeV; ν̄ 660 pb at 1 PeV');
  ok(X.deep('numu', 'cc', 49) === null && X.deep('numu', 'cc', 6e11) === null && near(X.deep('nue', 'cc', 100).s, 0.65e-36, 1e-12) && near(X.deep('nuebar', 'nc', 100).s, 0.12e-36, 1e-12), 'nothing outside the table; at its energies its own values, for νe as for νμ');
  const mid = X.deep('numu', 'cc', Math.sqrt(100 * 200));
  ok(near(mid.s, Math.sqrt(0.65e-36 * 1.3e-36), 1e-9) && near(mid.up, 3.65, 1e-9), 'between two of its energies, a straight line in the logarithms');
  ok(near(nu[0][1] / 50 / 0.677e-38, 0.945, 1e-3) && near(bar[0][1] / 50 / 0.334e-38, 0.898, 1e-3), `at 50 GeV the table is ${(nu[0][1] / 50 / 0.677e-38).toFixed(3)} of the PDG’s world average of σ/E for ν and ${(bar[0][1] / 50 / 0.334e-38).toFixed(3)} for ν̄`);
  const mean = name => { const pts = X.measured(name).find(s => s.kind === 'cc').points.filter(q => q.E >= 50 && q.E < 400 && q.target !== 'tungsten'); let sw = 0, sx = 0; for (const q of pts) { const w = 1 / ((q.up + q.dn) / 2 / q.s) ** 2; sw += w; sx += w * q.s / X.deep(name, 'cc', q.E).s; } return [pts.length, sx / sw]; };
  const a = mean('numu'), b = mean('numubar');
  ok(a[0] === 56 && near(a[1], 1.058, 5e-3) && b[0] === 32 && near(b[1], 1.042, 5e-3), `the points between 50 and 400 GeV, FASER’s apart: ${a[0]} of νμ on average ${a[1].toFixed(3)} of the table, ${b[0]} of ν̄μ ${b[1].toFixed(3)}`);
}

console.log('νe on argon, as MARLEY has it');
{
  const M = D.marley;
  ok(M.file === 've40ArCC_Bhattacharya1998.react' && M.levels.length === 98 && M.levels[0].join() === '2.289868,0.9,1' && M.levels.filter(l => l[2] === 0).join() === '4.3837,4,0' && M.levels.at(-1)[0] > 40,
    'MARLEY’s table: 98 levels of ⁴⁰K, the first at 2.290 MeV with B(GT) = 0.90, one Fermi transition, of strength 4 to the level at 4.384 MeV');
  ok(near(M.mass, 39.9623831 * C.amu, 1e-8) && near((M.daughter - M.mass) * 1e3, 1.5044, 1e-4), `the atoms’ masses from the nuclear database: ⁴⁰Ar ${(M.mass / C.amu).toFixed(6)} u, ⁴⁰K ${((M.daughter - M.mass) * 1e3).toFixed(4)} MeV heavier`);
  ok(near(X.captureThreshold(), 3.7945e-3, 1e-4) && X.capture(0.00379) === 0 && X.capture(0.0038) > 0, `the first level is reached at ${(X.captureThreshold() * 1e3).toFixed(3)} MeV`);
  // the flux-averaged cross sections of S. Gardiner, Phys. Rev. C 103, 044604 (2021), table III, 10⁻⁴² cm², with
  // MARLEY's constants (its marley_utils.hh). The supernova spectra are (E/⟨E⟩)^α exp[−(α + 1) E/⟨E⟩]; the paper does
  // not say where it ends them, and its numbers are met with an end at 60 MeV
  const theirs = { ...C, GF: 1.16637e-5, Vud: 0.97427, alpha: 7.2973525698e-3, hbarc: 0.1973269718, mass: { ...C.mass, e: 0.510998928e-3 } };
  const average = (phi, top, P) => { let a = 0, b = 0; const n = 6000; for (let i = 0; i < n; i++) { const E = (i + 0.5) * top / n; a += phi(E) * X.capture(E, P); b += phi(E); } return a / b; };
  const sn = (mean, al) => E => (E / mean) ** al * Math.exp(-(al + 1) * E / mean), mu = 0.1056583745;
  const paper = [['the whole supernova', 44.85471, sn(0.0141, 2.67), 0.06], ['muons at rest', 356.1866, E => E * E * (mu - 2 * E), mu / 2], ['supernova, 0 s', 7.722795, sn(0.009, 5), 0.06],
    ['0.5 s', 22.48090, sn(0.012, 4), 0.06], ['3 s', 50.15778, sn(0.015, 3.25), 0.06], ['6.25 s', 76.55412, sn(0.017, 2.9), 0.06]];
  const got = paper.map(([, v, phi, top]) => average(phi, top, theirs) * 1e42 / v);
  ok(got.every(r => near(r, 1, 1e-4)), `with MARLEY’s constants, its author’s six flux-averaged cross sections (${paper.map(p => p[1].toFixed(1)).join(', ')} × 10⁻⁴² cm²): ${got.map(r => r.toFixed(5)).join(', ')} of them`);
  const far = average(paper[0][2], 0.2, theirs) * 1e42 / paper[0][1];
  ok(near(far, 1.0029, 2e-4), `not cut at 60 MeV, the first would be ${far.toFixed(4)} of the paper’s`);
  ok(near(average(paper[1][2], paper[1][3], C) / average(paper[1][2], paper[1][3], theirs), 0.99878, 1e-5), 'with today’s constants 0.12% lower');
  ok(near(X.capture(0.01), 6.380e-42, 1e-3) && near(X.capture(0.03), 2.376e-40, 1e-3) && near(X.capture(0.1), 4.329e-39, 1e-3),
    `at 10, 30 and 100 MeV: ${(X.capture(0.01) / 1e-42).toFixed(3)} × 10⁻⁴², ${(X.capture(0.03) / 1e-40).toFixed(3)} × 10⁻⁴⁰ and ${(X.capture(0.1) / 1e-39).toFixed(3)} × 10⁻³⁹ cm²`);
}

console.log('on a nucleus, as GENIE has it');
{
  const G = D.genie, A = { H1: 1, C12: 12, O16: 16, Ar40: 40, Fe56: 56, Pb208: 208 }, mean = v => v.reduce((a, b) => a + b) / v.length;
  ok(G.tune === 'AR23_20i_00_000' && G.release === '3.6.0' && Object.keys(G.atoms).sort().join() === Object.keys(A).sort().join() && Object.values(G.atoms).every(a => X.NUS.every(nu => a[nu])),
    'GENIE 3.6.0, tune AR23_20i_00_000: ¹H, ¹²C, ¹⁶O, ⁴⁰Ar, ⁵⁶Fe and ²⁰⁸Pb, each for the four neutrinos');
  ok(G.E.length === 199 && G.E[0] === 0.1 && near(G.E.at(-1), 912.011, 1e-6) && G.E[50] === 1 && X.GENIE.from === 0.1 && X.genie('Ar40', 'numu', X.CC, 0.0999) === null && X.genie('Ar40', 'numu', X.CC, 913) === null,
    '199 energies, 50 a decade, from 100 MeV to 912 GeV; nothing outside');
  ok(G.models['cc:qe'].join() === 'NievesQELCCPXSec/ZExp' && G.models['cc:mec'].join() === 'SuSAv2MECPXSec/Default' && G.models['cc:res'].join() === 'BergerSehgalRESPXSec2014/NoPauliBlock'
    && G.models['cc:dis'].join() === 'AivazisCharmPXSecLO/CC-Default,KNOTunedQPMDISPXSec/Default', 'its models, as the file names them: Nieves for quasi-elastic, SuSAv2 for 2p2h, Berger and Sehgal for resonances, the KNO-tuned quark-parton model and Aivazis’s charm for the rest');
  // two knots of the file's spline "NievesQELCCPXSec/ZExp/nu:14;tgt:1000180400;N:2112;proc:Weak[CC],QES;", read by hand:
  // 4.7616513255e-10 GeV⁻² at 0.99788 GeV and 4.8090922597e-10 at 1.03586 GeV
  const line = 4.7616513255e-10 * (4.8090922597 / 4.7616513255) ** (Math.log(1 / 0.99788) / Math.log(1.03586 / 0.99788));
  ok(near(G.atoms.Ar40.numu['cc:qe'][50], line, 1e-4) && near(X.genie('Ar40', 'numu', ['cc:qe'], 1), line * C.hbarc2 * 1e-27, 1e-4) && G.atoms.Ar40.numu['cc:qe'][0] === 0,
    `νμ on ⁴⁰Ar, quasi-elastic, at 1 GeV: on the line between the file’s two knots, ${(X.genie('Ar40', 'numu', ['cc:qe'], 1) / 1e-37).toFixed(4)} × 10⁻³⁷ cm² for the nucleus; nothing yet at 100 MeV`);
  const part = k => X.genie('Ar40', 'numu', [k], 2.5) / X.genie('Ar40', 'numu', X.CC, 2.5) * 100;
  ok(near(part('cc:qe'), 22.6, 0.01) && near(part('cc:mec'), 8.4, 0.01) && near(part('cc:res'), 40.3, 0.01) && near(part('cc:dis'), 28.4, 0.01),
    `of the charged current of a νμ of 2.5 GeV on argon: ${part('cc:qe').toFixed(1)}% quasi-elastic, ${part('cc:mec').toFixed(1)}% 2p2h, ${part('cc:res').toFixed(1)}% resonances, ${part('cc:dis').toFixed(1)}% deep inelastic`);
  const over = (atom, nu, E) => X.genie(atom, nu, X.CC, E) / A[atom] / E / 1e-38;
  ok(near(over('C12', 'numu', 50), 0.683, 2e-3) && near(over('C12', 'numubar', 50), 0.325, 2e-3) && near(over('Ar40', 'numu', 50), 0.705, 2e-3),
    `σ/E for a nucleon at 50 GeV: ${over('C12', 'numu', 50).toFixed(3)} for ν and ${over('C12', 'numubar', 50).toFixed(3)} for ν̄ on carbon (the PDG’s averages: 0.677 and 0.334), ${over('Ar40', 'numu', 50).toFixed(3)} for ν on argon`);
  // the measured charged-current points, each against GENIE on its own target (carbon where the record names none)
  const own = { argon: 'Ar40', iron: 'Fe56', carbon: 'C12' }, bands = {};
  for (const s of D.data) if (s.kind === 'cc') for (const p of s.points) {
    if (p[0] < 1 || p[0] > X.GENIE.to || s.target === 'tungsten' || s.target === 'argon') continue;
    const atom = own[s.target] || 'C12';
    (bands[`${s.nu} ${p[0] < 10 ? 0 : p[0] < 50 ? 1 : 2}`] ||= []).push((s.given === 'ratio' ? p[3] * p[0] : p[3]) / (X.genie(atom, s.nu, X.CC, p[0]) / A[atom]));
  }
  const m = k => mean(bands[k]);
  ok(near(m('numu 0'), 1.012, 3e-3) && near(m('numu 1'), 0.995, 3e-3) && near(m('numu 2'), 0.994, 3e-3) && near(m('numubar 0'), 0.943, 3e-3) && near(m('numubar 1'), 0.963, 3e-3) && near(m('numubar 2'), 0.998, 3e-3),
    `the measured points over GENIE’s charged current, on average, from 1 to 10 GeV, 10 to 50 GeV and above: νμ ${m('numu 0').toFixed(3)}, ${m('numu 1').toFixed(3)}, ${m('numu 2').toFixed(3)} (${bands['numu 0'].length}, ${bands['numu 1'].length} and ${bands['numu 2'].length} points); ν̄μ ${m('numubar 0').toFixed(3)}, ${m('numubar 1').toFixed(3)}, ${m('numubar 2').toFixed(3)}`);
  const boone = D.data.find(s => s.target === 'argon').points.map(p => p[3] / (X.genie('Ar40', 'numu', X.CC, p[0]) / 40));
  ok(boone.length === 10 && near(mean(boone), 1.259, 3e-3) && near(Math.min(...boone), 0.92, 0.01) && near(Math.max(...boone), 1.76, 0.01), `MicroBooNE’s ten points on argon: on average ${mean(boone).toFixed(3)} of it, between ${Math.min(...boone).toFixed(2)} and ${Math.max(...boone).toFixed(2)}`);
  const qe = X.measured('numu').find(s => s.kind === 'qe').points.filter(q => q.E >= 0.2), bound = E => X.genie('C12', 'numu', ['cc:qe'], E) / 6;
  ok(qe.length === 47 && near(mean(qe.map(q => q.s / bound(q.E))), 1.199, 3e-3) && near(mean(qe.map(q => q.s / X.quasi('numu', q.E))), 0.900, 3e-3) && near(bound(1) / X.quasi('numu', 1), 0.782, 2e-3) && near(bound(0.6) / X.quasi('numu', 0.6), 0.680, 2e-3),
    `the 47 quasi-elastic points: on average ${mean(qe.map(q => q.s / bound(q.E))).toFixed(3)} of GENIE’s for a neutron in carbon and ${mean(qe.map(q => q.s / X.quasi('numu', q.E))).toFixed(3)} of the free neutron’s curve; GENIE’s is ${(bound(1) / X.quasi('numu', 1)).toFixed(3)} of the free one at 1 GeV and ${(bound(0.6) / X.quasi('numu', 0.6)).toFixed(3)} at 0.6 GeV`);
  const table = (nu, E) => X.genie('C12', nu, X.CC, E) / 12 / X.deep(nu, 'cc', E).s;
  ok(near(table('numu', 50), 1.068, 2e-3) && near(table('numu', 900), 1.013, 2e-3) && near(table('numubar', 50), 1.084, 2e-3) && near(table('numubar', 900), 0.929, 2e-3),
    `GENIE’s charged current on carbon over the published table: ${table('numu', 50).toFixed(3)} at 50 GeV and ${table('numu', 900).toFixed(3)} at 900 GeV for ν, ${table('numubar', 50).toFixed(3)} and ${table('numubar', 900).toFixed(3)} for ν̄`);
  const free = [0.1, 0.5, 2.5].map(E => X.genie('H1', 'nuebar', ['cc:qe'], E) / X.quasi('nuebar', E));
  ok(near(free[0], 0.966, 2e-3) && near(free[1], 0.927, 2e-3) && near(free[2], 0.925, 3e-3), `on hydrogen, where nothing is bound, GENIE’s ν̄e p → e⁺ n is ${free.map(v => v.toFixed(3)).join(', ')} of the page’s formula at 0.1, 0.5 and 2.5 GeV: its axial form factor is not a dipole`);
  const el = X.NUS.map(nu => X.genie('Ar40', nu, ['e:NuEEL'], 100) / 18 / X.electron(nu, 100)), imd = X.genie('Ar40', 'numu', ['e:IMD'], 100) / 18 / X.muon(100);
  ok(Math.min(...el) > 0.97 && Math.max(...el) < 1.012 && near(imd, 1.022, 2e-3), `GENIE’s own scattering off an electron at 100 GeV, which the page does not draw: ${el.map(v => v.toFixed(3)).join(', ')} of the page’s for νe, ν̄e, νμ, ν̄μ, and ${imd.toFixed(3)} for νμ e → μ νe`);
  ok(near(X.capture(0.1) / X.genie('Ar40', 'nue', X.CC, 0.1), 2.33, 5e-3), `at 100 MeV, where the page goes from MARLEY to GENIE for νe on argon: ${(X.capture(0.1) / 1e-39).toFixed(2)} against ${(X.genie('Ar40', 'nue', X.CC, 0.1) / 1e-39).toFixed(2)} × 10⁻³⁹ cm²`);
}

console.log('a hundred interactions');
{
  const lead = X.material('lead'), water = X.material('water'), argon = X.material('argon'), ch = X.material('scintillator');
  ok(X.nucleons(lead) === 208 && X.nucleons(water) === 18 && X.nucleons(ch) === 13 && X.unit(water, a => a.z) === 10 && near(X.genieIn(water, 'numu', X.CC, 2), 2 * X.genie('H1', 'numu', X.CC, 2) + X.genie('O16', 'numu', X.CC, 2), 1e-12),
    'a formula unit: 208 nucleons of lead, 18 of water, 13 of CH; a compound is the sum of its atoms');
  const pc = (nu, mat, E) => Object.fromEntries(X.shares(nu, mat, E).rows.map(r => [r.key, r.share * 100]));
  const all = [['numu', argon, 2.5], ['nuebar', lead, 1e-3], ['nue', argon, 0.015], ['nuebar', water, 6.3e6], ['numubar', ch, 1e9]].map(a => X.shares(...a));
  ok(all.every(s => near(s.rows.reduce((sum, r) => sum + r.share, 0), 1, 1e-12) && s.rows.every(r => r.s > 0 && ['here', 'marley', 'genie', 'table'].includes(r.from))), 'the shares add up to the whole, and each says where its number is from');
  const dune = pc('numu', argon, 2.5);
  ok(near(dune.ccqe, 16.56, 2e-3) && near(dune.ccmec, 6.15, 2e-3) && near(dune.ccres, 29.49, 2e-3) && near(dune.ccdis, 20.78, 2e-3) && near(dune.ncel, 5.49, 2e-3) && near(dune.ncother, 20.51, 2e-3) && near(dune.coherent, 0.76, 0.01) && dune.electron < 0.02,
    `a νμ of 2.5 GeV in liquid argon: ${dune.ccqe.toFixed(1)}% quasi-elastic, ${dune.ccmec.toFixed(1)}% 2p2h, ${dune.ccres.toFixed(1)}% a resonance, ${dune.ccdis.toFixed(1)}% a nucleon broken up, ${(dune.ncel + dune.ncother).toFixed(1)}% neutral current, ${dune.coherent.toFixed(2)}% off the whole nucleus`);
  const reactor = pc('nuebar', lead, 1e-3), kam = pc('nuebar', ch, 0.003), sn = pc('nue', argon, 0.015);
  ok(near(reactor.coherent, 99.57, 1e-3) && near(kam.coherent, 78.44, 2e-3) && near(kam.free, 16.68, 2e-3) && near(kam.electron, 4.88, 2e-3) && near(sn.capture, 5.75, 3e-3) && near(sn.coherent, 93.68, 2e-3),
    `a ν̄e of 1 MeV in lead: ${reactor.coherent.toFixed(2)}% off a whole nucleus; of 3 MeV in scintillator: ${kam.coherent.toFixed(1)}% that, ${kam.free.toFixed(1)}% ν̄e p → e⁺ n, ${kam.electron.toFixed(1)}% off an electron; a νe of 15 MeV in argon: ${sn.capture.toFixed(2)}% νe ⁴⁰Ar → e⁻ ⁴⁰K*`);
  const w = pc('nuebar', water, X.resonanceAt());
  ok(near(w.resonance, 88.7, 2e-3) && near(w.electron, 10.5, 5e-3) && pc('nuebar', water, 1e6).resonance === undefined, `a ν̄e at the W’s peak in water: ${w.resonance.toFixed(1)}% make a W that goes to something else, ${w.electron.toFixed(1)}% come out as ν̄e e⁻; no resonance counted below √s = 40 GeV`);
  // across the joins
  const each = (nu, mat, E) => { const s = X.shares(nu, mat, E); return s.total / s.nucleons; };
  ok(near(each('numu', argon, 912) / each('numu', argon, 913), 1.03, 0.01) && near(X.genieIn(argon, 'numu', X.CC, X.GENIE.to) / 40 / X.deep('numu', 'cc', X.GENIE.to).s, 1.042, 3e-3),
    `at 912 GeV, where the nucleons go over from GENIE to the table, everything in argon is ${each('numu', argon, 912).toExponential(3)} and then ${each('numu', argon, 913).toExponential(3)} cm² a nucleon; GENIE’s charged current is ${(X.genieIn(argon, 'numu', X.CC, X.GENIE.to) / 40 / X.deep('numu', 'cc', X.GENIE.to).s).toFixed(3)} of the table’s`);
  ok(X.shares('numu', lead, 0.05).rows.map(r => r.key).join() === 'electron,coherent' && X.shares('nuebar', water, 0.05).rows.map(r => r.key).join() === 'electron,coherent,free' && X.shares('nue', argon, 0.05).rows.map(r => r.key).join() === 'electron,coherent,capture'
    && X.shares('nue', water, 0.05).rows.map(r => r.key).join() === 'electron,coherent', 'below 100 MeV: electrons and whole nuclei, hydrogen’s protons for an antineutrino, argon for a νe, and nothing else');
  ok(near(X.forOne(argon, X.shares('numu', argon, 2.5).total), 5.889e4, 1e-3) && near(X.forOne(ch, X.shares('nuebar', ch, 0.003).total), 1.362e10, 1e-3)
    && near(X.forOne(argon, 4e-37), argon.atoms[0].weight / (C.avogadro * 1e9 * 4e-37), 1e-12),
    `for one interaction in a kiloton: ${X.forOne(argon, X.shares('numu', argon, 2.5).total).toPrecision(3)} νμ of 2.5 GeV through each cm² of liquid argon, ${X.forOne(ch, X.shares('nuebar', ch, 0.003).total).toPrecision(3)} ν̄e of 3 MeV through scintillator`);
  const pb = lead.atoms[0];
  ok(near(X.coherent(1, pb), 1.087e-37, 1e-3) && near(X.coherent(1e6, pb) / X.coherent(1, pb), 1, 2e-3) && near(X.coherent(0.05, pb), 7.529e-38, 1e-3), `off a whole nucleus of lead: ${(X.coherent(0.05, pb) / 1e-38).toFixed(2)} × 10⁻³⁸ cm² at 50 MeV, ${(X.coherent(1, pb) / 1e-38).toFixed(2)} at 1 GeV, and no more at a PeV`);
  // as the page draws it: for one nucleon, by layer
  const l = X.layers('numu', 'argon', 2.5), r = X.layers('nuebar', 'water', X.resonanceAt()), low = X.layers('nue', 'argon', 0.015);
  ok(near(l.cc + l.nc + l.e + l.gl + l.nuc + l.low, l.all, 1e-12) && near(l.cc, X.genieIn(argon, 'numu', X.CC, 2.5) / 40, 1e-12) && near(l.nc, X.genieIn(argon, 'numu', X.NC, 2.5) / 40, 1e-12) && near(l.fluence, 5.889e4, 1e-3) && l.low === 0,
    'the layers add up to all of it, and GENIE’s to its charged and neutral current');
  ok(r.gl > 0 && near(r.gl / r.all, w.resonance / 100, 1e-9) && near(low.low, X.capture(0.015) / 40, 1e-12) && near(X.layers('nuebar', 'water', 0.004).low, 2 * X.quasi('nuebar', 0.004) / 18, 1e-12), 'the resonance, MARLEY’s νe on argon and ν̄e on hydrogen each have their layer');
}

console.log('ντ');
{
  const argon = X.material('argon'), over = (nu, E) => X.genieIn(argon, nu, X.CC, E) / X.genieIn(argon, nu.replace('tau', 'mu'), X.CC, E);
  ok(near(X.quasiThreshold('nutau'), 3.4535, 1e-4) && near(over('nutau', 2.5), 2.2e-5, 0.03) && near(over('nutau', 4), 0.033, 0.02), `ντ n → τ⁻ p from ${X.quasiThreshold('nutau').toFixed(3)} GeV; GENIE’s charged current on argon, whose nucleons move, is ${over('nutau', 2.5).toExponential(1)} of the νμ’s at 2.5 GeV and ${over('nutau', 4).toFixed(3)} at 4`);
  ok(near(over('nutau', 10), 0.247, 5e-3) && near(over('nutau', 100), 0.779, 3e-3) && near(over('nutau', X.GENIE.to), 0.95, 3e-3) && near(over('nutaubar', X.GENIE.to), 0.933, 3e-3),
    `its charged current over the νμ’s: ${[10, 100, X.GENIE.to].map(E => over('nutau', E).toFixed(3)).join(', ')} at 10, 100 and 912 GeV; ${over('nutaubar', X.GENIE.to).toFixed(3)} for ν̄τ at 912`);
  ok([0.1, 2.5, 100].every(E => near(X.genieIn(argon, 'nutau', X.NC, E), X.genieIn(argon, 'numu', X.NC, E), 1e-3) && X.electron('nutau', E) === X.electron('numu', E)), 'the neutral current and the scattering off an electron are the νμ’s');
}

console.log('averages over a spectrum');
{
  const of = (nu, key, who) => X.averaged(nu, key).filter(m => m.ref.startsWith(who));
  ok(D.averaged.length === 15 && D.averaged.every(m => m.value > 0 && m.up > 0 && m.dn > 0 && m.ref.includes(' · ') && m.nus.every(nu => X.NUS.includes(nu)) && ['sigma', 'ratio', 'times'].includes(m.given)), '15 averages, each with an error both ways, a paper and the neutrinos it is for');
  const [ice] = of('numu', 'water', 'IceCube, Nature'), [sk] = of('nutau', 'water', 'Super-K');
  ok(near(ice.at(1e5).s, 1.3 * X.deep('numu', 'cc', 1e5).s, 1e-9) && near(ice.at(1e5).up / ice.at(1e5).s, Math.hypot(0.21, 0.39) / 1.3, 1e-4) && near(sk.at(20).s / X.layers('nutau', 'water', 20).cc, 0.94 / 0.64, 1e-5), 'IceCube’s is 1.30 of the published calculation, Super-Kamiokande’s 0.94/0.64 of GENIE’s');
  // the page's own numbers over the spectrum of neutrinos from pions and muons decaying at rest
  const Q = 0.05283, mean = (f, w) => { let a = 0, b = 0; for (let i = 0; i < 2000; i++) { const x = (i + 0.5) / 2000, k = w(x); a += k * f(x * Q); b += k; } return a / b; }, e = x => x * x * (1 - x), m = x => x * x * (3 - 2 * x), ar = X.material('argon').atoms[0];
  const all = (X.coherent(0.02979, ar) + mean(E => X.coherent(E, ar), e) + mean(E => X.coherent(E, ar), m)) / 3, [coh] = of('numu', 'argon', 'COHERENT');
  ok(near(all, 1.8e-39, 0.03) && near(coh.at(0.03).s, 2.2 / 1.8 * X.layers('numu', 'argon', 0.03).nuc, 1e-5) && !of('numu', 'water', 'COHERENT').length, `coherent scattering on argon over that spectrum: ${(all / 1e-39).toFixed(2)} × 10⁻³⁹ cm², which COHERENT expected to be 1.8 and measured as 2.2 ± 0.7`);
  const el = mean(E => X.electron('nue', E) / E, e) * 1e42, ls = D.averaged.find(v => v.ref.startsWith('LSND') && v.per === 'electron');
  ok(Math.abs(ls.value * 1e42 - el) < ls.up * 1e42, `νe off an electron: LSND’s ${(ls.value * 1e42).toFixed(1)} ± ${(ls.up * 1e42).toFixed(1)} × 10⁻⁴² cm²/GeV against ${el.toFixed(1)} here`);
  const c = of('nue', 'scintillator', 'LSND').filter(v => v.per === 'C');
  ok(c.length === 2 && near(c[0].at(0.03).s, 8.9e-42 / 13, 1e-9) && !of('nue', 'argon', 'LSND').some(v => v.per === 'C'), 'LSND’s two on carbon are drawn in scintillator only, for one of its 13 nucleons');
}

console.log(bad ? `\n${bad} check${bad > 1 ? 's' : ''} FAILED` : '\nall checks passed');
process.exit(bad ? 1 : 0);
