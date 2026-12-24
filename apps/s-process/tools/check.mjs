// Checks of the engine (core.js) against closed formulas and published numbers.  node tools/check.mjs
// The nuclides come from the site's API, as they do on the page, so the site has to be running:
//   uv run uvicorn playground.app:app          (in the repository's folder; this script asks http://127.0.0.1:8000)
//   PLAYGROUND=http://127.0.0.1:8765 node tools/check.mjs          for a site somewhere else
// `uv run pytest` starts one of its own for this.
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const SITE = (process.env.PLAYGROUND || 'http://127.0.0.1:8000').replace(/\/$/, '');
const answer = await fetch(SITE + '/api/s-process/nuclides').catch(e => ({ status: e.cause?.code || e.message }));
if (!answer.ok) { console.log(`FAIL the site at ${SITE} did not give the nuclides (${answer.status}): start it, or name it in PLAYGROUND`); process.exit(1); }
const SP = require('../core.js')(await answer.json());

let bad = 0;
function ok(cond, text) { console.log((cond ? '  ok   ' : '  FAIL ') + text); if (!cond) bad++; }
const near = (a, b, rel) => Math.abs(a / b - 1) <= rel;
const N = k => SP.find(k);
const s30 = k => N(k).macs[SP.KT.indexOf(30)];

console.log('data');
ok(SP.nuc.length === 399 && SP.nodes.length === 363, `${SP.nuc.length} nuclides listed, ${SP.nodes.length} reachable from 56Fe`);
ok(SP.natural.every(u => u.macs), 'every natural nuclide from Fe to Bi has an evaluation');
ok(near(s30('197Au'), 612.7, 0.02), `197Au at 30 keV: ${s30('197Au').toFixed(1)} mb (ENDF/B-VII.1 as published by NNDC: 612.7; activation 592 +- 9)`);
ok(near(s30('138Ba'), 3.739, 0.01) && near(s30('150Sm'), 422.7, 0.01), `138Ba ${s30('138Ba')} mb and 150Sm ${s30('150Sm')} mb (unchanged evaluations; NNDC printed 3.739 and 422.7)`);
ok(near(N('150Sm').solar, 0.0201, 0.01) && near(N('88Sr').solar, 19.2, 0.01), `solar 150Sm ${N('150Sm').solar}, 88Sr ${N('88Sr').solar} (Si = 1e6)`);
ok(near(N('152Gd').solar, 0.0007, 0.05), `solar 152Gd filled in as the remainder: ${N('152Gd').solar}`);
ok(N('85Kr').kad[0] === 55 && N('85Kr').kad[2] === 'T' && N('88Sr').kad[0] === 6.13, 'KADoNiS column read: 85Kr 55 mb (theory), 88Sr 6.13 mb');

console.log('units');
const p = { kT: 30, nn: 1e8, src: 'endf' };
ok(near(SP.vT(30), 2.396e8, 0.001), `thermal velocity at 30 keV: ${SP.vT(30).toExponential(4)} cm/s`);
ok(near(SP.yearsPerTau(p), 1322, 0.002), `1 / mb at 1e8 per cm3 and 30 keV is ${SP.yearsPerTau(p).toFixed(0)} years`);
{
  const R = SP.rates(p), k = N('88Sr').k;
  ok(near(R[k].cap, s30('88Sr') * Math.sqrt(89 / 88), 1e-9), 'capture rate of 88Sr is its cross section with the reduced-mass factor');
  const kr = R[N('85Kr').k];
  const want = Math.LN2 / (10.73 * SP.YEAR) * 1e27 / (1e8 * SP.vT(30));
  ok(near(kr.dec, want, 0.002), `85Kr decay against capture at 1e8: ${kr.dec.toFixed(1)} mb against ${kr.cap.toFixed(1)} mb, so ${(100 * kr.cap / (kr.cap + kr.dec)).toFixed(0)}% catch a neutron first`);
}

console.log('exponential distribution of exposures');
{
  const R = SP.rates(p), x = SP.timeExposure(p, 0.3, R);
  const sum = x.reduce((a, b) => a + b);
  ok(Math.abs(sum - 1) < 1e-9, `nuclei are conserved: ${sum}`);
  ok(near(x[SP.seed.k], 1 / (1 + 0.3 * R[SP.seed.k].cap), 1e-12), 'seed left over is 1 / (1 + tau0 sigma)');
  // the classical formula, sigma N(A) = 1/tau0 prod (1 + 1/(sigma tau0))^-1, over a stretch with no branching
  const lo = { kT: 30, nn: 1, src: 'endf' }, Rl = SP.rates(lo), xl = SP.timeExposure(lo, 0.3, Rl);
  const chain = ['137Ba', '138Ba', '139La', '140Ce', '141Pr', '142Nd'];
  const sN = k => Rl[N(k).k].cap * xl[N(k).k];
  let prod = 1; for (const k of chain) prod /= 1 + 1 / (Rl[N(k).k].cap * 0.3);
  ok(near(sN('142Nd') / sN('136Ba'), prod, 5e-4), `sigma N from 136Ba to 142Nd falls by ${prod.toFixed(4)}, as the product formula says (${(sN('142Nd') / sN('136Ba')).toFixed(4)}; 0.016% of 142Pr goes to 142Ce instead)`);
  const te = ['122Te', '123Te', '124Te'].map(k => sN(k));
  ok(near(te[0], te[2], 0.03) && near(te[1], te[2], 0.03), `local equilibrium: sigma N of 122Te, 123Te, 124Te within 3% (${te.map(v => (v / te[2]).toFixed(3)).join(', ')})`);
}

console.log('one exposure');
{
  const R = SP.rates(p), taus = []; for (let i = 0; i <= 400; i++) taus.push(8 * (i / 400) ** 2);
  const F = SP.snapshots(p, taus, R);
  const i1 = 100;                                         // tau = 0.5
  ok(near(F[i1][SP.seed.k], Math.exp(-R[SP.seed.k].cap * taus[i1]), 1e-4), `56Fe left after ${taus[i1]} / mb: ${F[i1][SP.seed.k].toExponential(4)} = exp(-sigma tau)`);
  const sums = [100, 200, 400].map(i => F[i].reduce((a, b) => a + b));
  ok(sums.every(s => Math.abs(s - 1) < 2e-3), `nuclei conserved to 0.2%: ${sums.map(s => s.toFixed(5)).join(', ')}`);
  // the same network integrated twice as finely gives the same picture
  const F2 = SP.snapshots(p, taus.filter((_, i) => i % 100 === 0), R, 0.0005);
  let worst = 0; for (let k = 0; k < SP.nodes.length; k++) if (F2[2][k] > 1e-3) worst = Math.max(worst, Math.abs(F[200][k] / F2[2][k] - 1));
  ok(worst < 0.01, `at tau = 2 / mb the step of 0.002 and of 0.0005 agree to ${(100 * worst).toFixed(2)}% on every nuclide above 0.1%`);
  // weighting the snapshots by exp(-tau/tau0) must give the one-pass answer
  const tau0 = 0.3, x = SP.timeExposure(p, tau0, R), acc = new Float64Array(SP.nodes.length);
  for (let i = 1; i < taus.length; i++) {
    const w0 = Math.exp(-taus[i - 1] / tau0), w1 = Math.exp(-taus[i] / tau0), h = taus[i] - taus[i - 1];
    for (let k = 0; k < acc.length; k++) acc[k] += 0.5 * h * (w0 * F[i - 1][k] + w1 * F[i][k]) / tau0;
  }
  const worst2 = ['88Sr', '124Te', '138Ba', '150Sm', '208Pb'].map(k => acc[N(k).k] / x[N(k).k]);
  ok(worst2.every(r => Math.abs(r - 1) < 0.02), `snapshots weighted by exp(-tau/tau0) give the mixture: ratios ${worst2.map(r => r.toFixed(4)).join(', ')}`);
  const at2 = F[200], top = [...at2].map((v, k) => [v, SP.nodes[k].key]).sort((a, b) => b[0] - a[0]).slice(0, 3);
  ok(top[0][1] === '208Pb' && top[1][1] === '138Ba', `after 2 / mb the largest piles are ${top.map(t => t[1] + ' ' + (100 * t[0]).toFixed(0) + '%').join(', ')}`);
}

console.log('one nucleus at a time');
{
  const R = SP.rates(p), rng = SP.mulberry(7), dwell = new Map(); let walkers = 3000, caps = 0, betas = 0, reached = 0;
  for (let w = 0; w < walkers; w++) {
    SP.walk(p, rng, st => {
      dwell.set(st.u.key, (dwell.get(st.u.key) || 0) + st.dwell);
      if (st.kind === 'n') caps++; if (st.kind === 'b-') betas++;
      if (st.kind === 'a') { reached++; return false; }
    }, 5000, R);
  }
  ok(reached === walkers, 'every nucleus followed reaches 210Po and falls back to 206Pb');
  const sr = dwell.get('88Sr') / walkers, want = 1 / R[N('88Sr').k].cap;
  ok(near(sr, want, 0.06), `mean stay at 88Sr ${sr.toFixed(4)} / mb against 1/sigma = ${want.toFixed(4)}`);
  ok(near(caps / walkers, 154, 0.02), `${(caps / walkers).toFixed(1)} neutrons and ${(betas / walkers).toFixed(1)} beta decays from 56Fe to 210Po (154 and 58 by counting A and Z)`);
}

console.log('the classical fit, from the library alone');
{
  const R = SP.rates(p), c = SP.comparison(SP.timeExposure(p, 0.3, R), R);
  const main = c.std.filter(u => u.a > 90);
  const f = SP.fit(p, main, 0.05, 2);
  const share = 100 * f.G / N('56Fe').solar, nc = SP.captures(SP.timeExposure(p, f.tau0, R));
  ok(c.std.map(u => u.key).join(' ') === '70Ge 76Se 82Kr 96Mo 100Ru 110Cd 116Sn 122Te 123Te 124Te 128Xe 130Xe 136Ba 142Nd 148Sm 150Sm 198Hg', 'comparison nuclides free of branchings: ' + c.std.map(u => u.key).join(' '));
  ok(['80Kr', '86Sr', '87Sr', '134Ba', '154Gd', '176Lu', '204Pb'].every(k => c.branch.includes(N(k))), 'those that hang on a branching or an isomer include 80Kr, 86Sr, 87Sr, 134Ba, 154Gd, 176Lu, 204Pb');
  ok(f.tau0 > 0.25 && f.tau0 < 0.35, `mean exposure ${f.tau0.toFixed(3)} / mb (Kaeppeler, Beer and Wisshak 1989: 0.30 +- 0.01)`);
  ok(share > 0.03 && share < 0.1, `seeds: ${share.toFixed(3)}% of the solar 56Fe (the review: 0.04%)`);
  ok(nc > 8 && nc < 16, `${nc.toFixed(1)} neutrons caught per seed (the review: about 15)`);
  ok(f.rms < 0.15, `rms deviation of ln(calculated / solar) over ${main.length} nuclides: ${f.rms.toFixed(3)}`);
  const light = ['70Ge', '76Se', '82Kr'].map(k => f.G * f.y[N(k).i] / N(k).solar);
  ok(light.every(r => r < 0.7), `the main component leaves 70Ge, 76Se, 82Kr short (${light.map(r => r.toFixed(2)).join(', ')} of solar): the weak component`);
  const weak = SP.fit(p, c.std.filter(u => u.a <= 90), 0.01, 0.3, f.y.map(v => v * f.G));
  console.log(`         a second component fitted to them: tau0 ${weak.tau0.toFixed(3)} / mb, seeds ${(100 * weak.G / N('56Fe').solar).toFixed(2)}% of solar 56Fe, rms ${weak.rms.toFixed(3)}`);
  const kd = { kT: 30, nn: 1e8, src: 'kad' }, Rk = SP.rates(kd), ck = SP.comparison(SP.timeExposure(kd, 0.3, Rk), Rk);
  const fk = SP.fit(kd, ck.std.filter(u => u.a > 90), 0.05, 2);
  ok(fk.tau0 > 0.25 && fk.tau0 < 0.35, `with KADoNiS at 30 keV: mean exposure ${fk.tau0.toFixed(3)} / mb, rms ${fk.rms.toFixed(3)}`);
}

console.log('the route');
{
  const v = SP.visits(SP.rates(p));
  ok(near(v[N('88Sr').k], 1, 1e-3) && near(v[N('208Pb').k], 1, 1e-3), 'every nucleus passes 88Sr and 208Pb');
  ok(v[N('86Kr').k] > 0.5 && v[N('86Kr').k] < 0.65, `at 1e8 per cm3 ${(100 * v[N('86Kr').k]).toFixed(0)}% go by 86Kr`);
  const v6 = SP.visits(SP.rates({ kT: 30, nn: 1e6, src: 'endf' }));
  ok(v6[N('86Kr').k] < 0.02, `at 1e6 per cm3 ${(100 * v6[N('86Kr').k]).toFixed(1)}% do`);
}

console.log('afterwards');
{
  const one = k => { const x = new Float64Array(SP.nodes.length); x[N(k).k] = 1; const y = SP.settled(x); return SP.nuc.filter(u => y[u.i] > 1e-9).map(u => u.key + (y[u.i] < 0.999 ? ' ' + y[u.i].toFixed(3) : '')).join(' + '); };
  ok(one('99Tc') === '99Ru' && one('107Pd') === '107Ag' && one('205Pb') === '205Tl' && one('210Po') === '206Pb', `99Tc -> ${one('99Tc')}, 107Pd -> ${one('107Pd')}, 205Pb -> ${one('205Pb')}, 210Po -> ${one('210Po')}`);
  ok(one('87Rb') === '87Rb' && one('176Lu') === '176Lu', '87Rb and 176Lu outlive the wait and stay');
}

console.log(bad ? `\n${bad} check(s) failed` : '\nall checks passed');
process.exit(bad ? 1 : 0);
