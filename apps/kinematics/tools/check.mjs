// node tools/check.mjs : checks core.js against numbers known without it. It asks a running site for the data:
//   PLAYGROUND=http://127.0.0.1:8765 node tools/check.mjs          (without it, port 8000); `uv run pytest` starts one.
import { createRequire } from 'node:module'; import { fileURLToPath } from 'node:url'; import path from 'node:path';
const need = createRequire(import.meta.url), here = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const API = (process.env.PLAYGROUND || 'http://127.0.0.1:8000').replace(/\/$/, '') + '/api/kinematics/data';
let K;
try { const r = await fetch(API); if (!r.ok) throw new Error(r.status); K = need(path.join(here, 'core.js'))(await r.json()); }
catch (e) { console.log(`FAIL ${API} did not answer (${e.cause?.code || e.message})`); process.exit(1); }
let bad = 0; const ok = (c, m) => { if (!c) bad++; console.log(c ? 'ok  ' : 'FAIL', m); };
const near = (x, y, tol, m) => ok(Math.abs(x - y) <= tol, `${m}: ${+x.toPrecision(7)} (${y})`);
const R = s => { const r = K.parse(s); if (r.err) { bad++; console.log('FAIL', s, r.err); } return r; }, thr = (s, t2) => K.threshold(R(s), t2), out = r => r.out.map(p => p.u).join(' ');

// 1. thresholds and Q values, MeV
near(thr('7Li(p,n)7Be'), 1.8804, 5e-4, '7Li(p,n) threshold');
near(R('d + t -> n + a').Q, 17.589, 2e-3, 'd + t');
near(thr('nuebar + p -> e+ + n'), 1.806, 1e-3, 'inverse beta decay');
near(thr('nue + 40Ar -> e- + 40K'), 1.5049, 1e-3, 'neutrinos on 40Ar');
near(thr('nue + 37Cl -> e- + 37Ar'), 0.814, 1e-3, 'neutrinos on 37Cl');
near(thr('nue + 71Ga -> e- + 71Ge'), 0.2332, 1e-3, 'neutrinos on 71Ga');
near(K.threshold(K.make(['p', 'p'].map(K.one), ['p', 'p', 'p', 'pbar'].map(K.one))), 6 * 938.27209, 0.01, 'an antiproton in p + p, six proton masses');
near(thr('gamma + p -> pi+ + n'), 151.44, 0.03, 'photoproduction of π⁺');
near(thr('nutau + n -> tau- + p'), 3454, 4, 'ντ on a neutron');
near(K.mom(thr('pi- + p -> K0 + Lambda'), 139.5704), 896.7, 1, 'momentum of π⁻ p → K⁰ Λ');
near(thr('n + 238U -> n + n + 237U'), 6.18, 0.02, '238U(n,2n)');
// 2. decays: momenta and energies
near(K.two(R('pi+ -> mu+ + numu'), 0).at(0)[1].T, 4.120, 2e-3, 'μ of a π at rest');
near(K.two(R('K+ -> mu+ + numu'), 0).k, 235.53, 0.05, 'K⁺ → μ⁺ ν, MeV/c');
near(K.highest(R('mu- -> e- + numu + nuebar'), 0)[0].T, 52.32, 0.01, 'highest energy of a Michel electron');
near(K.two(K.decays(K.one('210Po'))[0], 0).at(0)[1].T, 5.3043, 2e-3, 'α of 210Po');
near(K.two(K.decays(K.one('7Be')).find(r => r.mode === 'EC'), 0).at(0)[1].T, 0.8618, 1e-3, 'neutrino of 7Be');
near(K.highest(K.decays(K.one('3H'))[0], 0)[0].T, 0.01859, 1e-4, 'end point of tritium');
// 3. scattering
const cs = R('gamma + e- -> gamma + e-'), back = K.two(cs, 0.661657);
near(back.at(back.lab(Math.PI)[0])[1].T, 0.18432, 1e-4, '662 keV backscattered'); near(back.at(back.lab(Math.PI / 2)[0])[1].T, 0.2884, 1e-4, '662 keV at 90°');
{ const k = K.two(R('n + p -> n + p'), 2); near(k.at(k.lab(Math.PI / 4)[0])[1].T, 1, 3e-3, 'n p at 45° has half'); near(k.reach[1][1] * 180 / Math.PI, 86.99, 0.02, 'n p: the neutron, 0.14% heavier, turns at most'); }
{ const k = K.two(R('d + t -> n + a'), 0.1); near(k.at(k.lab(0)[0])[1].T, 14.76, 0.05, 'd t neutron forward'); }
{ const r = R('7Li(p,n)'), k = K.two(r, 1.89); ok(k.lab(0.3).length === 2 && k.reach[1][1] < 0.6 && K.two(r, 2.5).lab(0.3).length === 1, '7Li(p,n) has two energies at an angle just above threshold, one at 2.5 MeV'); }
// 4. two beams
near(K.total(R('e- + e+ -> gamma + gamma'), 8000, 3500).w, 10584, 3, '8 on 3.5 GeV e⁺e⁻ makes 10.58 GeV'); near(K.total(R('p + p -> p + p'), 6.8e6, 6.8e6).w, 13.6e6, 3e3, 'LHC');
for (const [s, t2] of [['p + p -> d + pi+', 100], ['p + 7Li -> n + 7Be', 0.5], ['gamma + gamma -> e- + e+', 0.3], ['p + gamma -> p + pi0', 1e-3], ['e- + e+ -> pi+ + pi-', 100]]) { const r = R(s), t = K.threshold(r, t2); near(K.total(r, t, t2).w / r.M, 1, 1e-7, `${s} with ${t2} MeV against it opens at ${t.toFixed(3)}`); }
// 5. energy and momentum balance, the angle found again, on 3 beams and at angles either way
let worst = 0, lost = 0, limit = 0;
for (const [s, T, t2] of [['7Li(p,n)', 3, 0], ['pi- + p -> K0 + Lambda', 1200, 0], ['pi+ -> mu+ + numu', 300, 0], ['p + p -> p + p', 50, 400], ['nue + 40Ar -> e- + 40K', 20, 0]]) {
  const r = R(s), k = K.two(r, T, t2);
  for (let i = 1; i < 40; i++) { const c = -1 + i / 20, [, x, y] = k.at(c); worst = Math.max(worst, Math.abs(x.T + y.T - (T + t2 + r.Q)) / k.E, Math.abs(x.z + y.z - k.p) / k.E);
    for (const w of [1, 2]) { const q = [, x, y][w]; if (Math.min(...k.lab(q.th, w).map(z => Math.abs(z - c)), 9) > 1e-3) lost++; if (q.th < k.reach[w][0] - 1e-6 || q.th > k.reach[w][1] + 1e-6) limit++; } } }
ok(worst < 1e-9 && !lost && !limit, `energy and momentum balance to ${worst.toExponential(0)}, ${lost} angles lost, ${limit} beyond the largest`);
// 6. three bodies: the spectrum ends where the edge says, the Dalitz plot holds the energies
{ const r = R('K+ -> pi+ + pi+ + pi-'), top = K.highest(r, 0)[2].T, f = K.spectrum(r, 2, 0.5, 0), d = K.dalitz(r, 0); near(top, 48.08, 0.03, 'π⁻ of K⁺ → 3π'); ok(f(top * 0.999) > 0 && f(top * 1.001) === 0, 'its spectrum ends there');
  const mid = d.at((d.x0 + d.x1) / 2, (d.y0 + d.y1) / 2); near(mid.reduce((a, b) => a + b), r.Q, 1e-6, 'energies on the Dalitz plot add up to Q');
  const fly = K.edge(r, 2, 200), th = 0.3, e = fly.at(fly.lab(th)[0])[1].T, g = K.spectrum(r, 2, th, 200); ok(g(e * 0.999) > 0 && g(e * 1.001) === 0, `in flight at 0.3 rad it ends at ${e.toFixed(1)} MeV`); }
// 7. what opens
const list = (a, b, most, t2, n) => K.ways(K.one(a), K.one(b), most, t2, n).map(out);
{ const l = list('p', '7Li', 10); ok(['α α', 'γ ⁸Be', 'n ⁷Be', 'p ⁷Li', 'd ⁶Li'].every(x => l.includes(x)) && l.length < 12, 'p on 7Li: ' + l.join(', ')); }
{ const l = list('pi-', 'p', 1500); ok(['K⁰ Λ', 'π⁰ n', 'K⁺ Σ⁻', 'η n'].every(x => l.includes(x)) && !l.includes('K⁺ Λ') && !l.some(x => /K.*n$/.test(x)) && !l.some(x => /e|ν/.test(x)), `π⁻ on p: ${l.length} channels, strangeness kept`); }
{ const l = list('p', 'p', 700, 0, 3); ok(['π⁺ p n', 'π⁺ n p', 'π⁰ p p'].filter(x => l.includes(x)).length === 2, 'p on p with a pion: ' + l.join(', ')); }
{ const l = list('numu', 'n', 1000, 0, 3); ok(l.some(x => /μ⁻/.test(x) && /π⁺/.test(x) && /n/.test(x)) && !l.some(x => /μ⁺/.test(x)), 'νμ on n with a pion: ' + l.join(', ')); }
{ const l = list('n', '12C', 30, 0, 3); ok(l.includes('n n ¹¹C') && l.includes('n α ⁸Be'), 'n on 12C to three: ' + l.slice(0, 6).join(', ')); }
{ const l = list('e-', 'e+', 6000, 6000); ok(['μ⁻ μ⁺', 'τ⁻ τ⁺', 'γ γ', 'π⁺ π⁻'].every(x => l.includes(x) || l.includes(x.split(' ').reverse().join(' '))) && !l.some(x => /ν/.test(x)), `e⁻ on e⁺: ${l.length} channels`); }
ok(list('K-', 'p', 500).some(x => /Λ/.test(x)) && list('K+', 'p', 300).every(x => !/Λ|Σ/.test(x)), 'K⁻ makes Λ, K⁺ does not');
// 8. names
for (const [t, u] of [['pi-', 'π⁻'], ['π⁻', 'π⁻'], ['ν̄ₑ', 'ν̄ₑ'], ['nuebar', 'ν̄ₑ'], ['anti-nu_e', 'ν̄ₑ'], ['nu_ebar', 'ν̄ₑ'], ['Li-7', '⁷Li'], ['7li', '⁷Li'], ['⁷Li', '⁷Li'], ['p̄', 'p̄'], ['antiproton', 'p̄'], ['1H', 'p'], ['alpha', 'α'], ['K0', 'K⁰'], ['K0bar', 'K̄⁰'], ['Lambda', 'Λ'], ['7Be*0.429', '⁷Be*'], ['J/psi', 'J/ψ'], ['nu_mu', 'νμ'], ['mu-', 'μ⁻'], ['Pb-208', '²⁰⁸Pb']]) ok(K.one(t)?.u === u, `${t} is ${K.one(t)?.u}`);
{ const lost = Object.values(K.P).filter(p => K.one(p.n)?.id !== p.id || K.one(p.u)?.id !== p.id).map(p => p.n); ok(lost.length === 0, `particles not found again by their own names: ${lost.join(' ') || 'none'}`); }
ok(K.one('foo') === null && /charge/.test(K.parse('p + 7Li -> p + 7Be').err) && K.typed('1 GeV/c', 938.272) > 430 && K.typed('1 GeV/c', 938.272) < 435 && K.typed('100 keV') === 0.1 && K.typed('x') === null, 'errors and typed energies');
console.log(bad ? `${bad} failed` : 'all passed'); process.exit(bad ? 1 : 0);
