// node tools/check.mjs : checks core.js against numbers known without it. It asks a running site for the data:
//   PLAYGROUND=http://127.0.0.1:8765 node tools/check.mjs          (without it, port 8000); `uv run pytest` starts one.
import { createRequire } from 'node:module'; import { fileURLToPath } from 'node:url'; import path from 'node:path';
const need = createRequire(import.meta.url), here = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const API = (process.env.PLAYGROUND || 'http://127.0.0.1:8000').replace(/\/$/, '') + '/api/activity/data';
let A;
try { const r = await fetch(API); if (!r.ok) throw new Error(r.status); A = need(path.join(here, 'core.js'))(await r.json()); }
catch (e) { console.log(`FAIL ${API} did not answer (${e.cause?.code || e.message})`); process.exit(1); }
let bad = 0; const ok = (c, m) => { if (!c) bad++; console.log(c ? 'ok  ' : 'FAIL', m); };
const near = (x, y, part, m) => ok(Math.abs(x / y - 1) <= part, `${m}: ${+x.toPrecision(5)} (${y})`), D = 86400;
const xs = (i, mt, c) => A.DATA.xs[i].find(r => r[0] === mt)[c];

// 1. cross sections, barns: thermal and resonance (Atlas of Neutron Resonances), fission-spectrum averages in millibarns (IRDFF), 14 MeV.
//    The library's own evaluations of ⁶³Cu and ¹⁸¹Ta are 10% from the Atlas in the resonance integral
for (const [i, th, ri] of [['59Co', 37.18, 74.8], ['197Au', 98.7, 1550], ['55Mn', 13.36, 13.4], ['23Na', 0.525, 0.311], ['63Cu', 4.5, 4.97], ['181Ta', 20.4, 660]]) { near(xs(i, 102, 1), th, 0.025, `${i}(n,γ) thermal`); near(xs(i, 102, 2), ri, 0.12, `${i} resonance integral`); }
for (const [i, mt, mb, part] of [['58Ni', 103, 108, 0.05], ['54Fe', 103, 80, 0.06], ['27Al', 107, 0.706, 0.08], ['56Fe', 103, 1.08, 0.1], ['46Ti', 103, 11.6, 0.12], ['32S', 103, 66, 0.12]]) near(1e3 * xs(i, mt, 3), mb, part, `${i} over the fission spectrum, mb`);
for (const [i, mt, mb, part] of [['27Al', 107, 122, 0.03], ['56Fe', 103, 112, 0.04], ['63Cu', 16, 470, 0.12], ['65Cu', 16, 900, 0.05], ['197Au', 16, 2150, 0.03]]) near(1e3 * xs(i, mt, 4), mb, part, `${i} at 14.1 MeV, mb`);
// 2. nature: becquerels of an element
near(A.UNIT.U * 1e3, 12.35, 0.005, 'µBq/kg of ²³⁸U in a ppt of uranium'); near(A.UNIT.Th * 1e3, 4.06, 0.005, 'µBq/kg of ²³²Th in a ppt'); near(A.natural('K', 40), 31.6, 0.02, 'Bq of ⁴⁰K in a gram of potassium');
{ const c = A.chain('238U'), t = A.chain('232Th'), up = A.chain('238U', '226Ra'), low = A.chain('226Ra'); near(c['214Bi'], 1, 1e-3, '²¹⁴Bi per ²³⁸U'); near(t['208Tl'], 0.3594, 2e-3, '²⁰⁸Tl per ²³²Th');
  const sum = x => Object.values(x).reduce((a, b) => a + b, 0); near(sum(up) + sum(low), sum(c), 1e-4, 'the two halves of the uranium chain make the whole'); ok(up['230Th'] && !up['226Ra'] && !up['214Bi'], 'the upper half ends at ²³⁰Th');
  const rays = A.kinds('60Co').Th.rays, tl = rays.filter(r => Math.abs(r.E - 2614.5) < 0.2).reduce((a, r) => a + r.per, 0); near(tl, 0.3584, 0.01, '2615 keV photons per ²³²Th decay'); }
// 3. growth and decay
{ const p = A.make([['Co', 1]], 1, [1e13]), n = NA => 1e13 * 37.17e-24 * 6.02214e23 / 58.9332 * NA; near(A.after(p, A.YEAR, A.YEAR)['60Co'], n(1 - 2 ** (-1 / 5.2711)), 2e-3, '⁶⁰Co after a year at 10¹³'); near(A.after(p, A.YEAR, 11 * A.YEAR)['60Co'], n(1 - 2 ** (-1 / 5.2711)) * 2 ** (-10 / 5.2711), 2e-3, 'and ten years later'); }
{ const p = A.make([['Mo', 1]], 1, [1e14]), a = A.after(p, 6 * D, 9 * D); near(a['99m1Tc'] / a['99Mo'], 0.8778 * 65.94 / (65.94 - 6.0067), 0.01, '⁹⁹ᵐTc over ⁹⁹Mo in equilibrium'); }
{ const o = A.net(['226Ra']), start = o.map(k => k === '226Ra' ? 1 / A.lam(k) : 0), at = (t, k) => A.step(o, start, [], t)[o.indexOf(k)] * A.lam(k); near(at(3.8235 * D, '222Rn'), 0.5, 2e-3, '²²²Rn after a half-life'); near(at(22.2 * A.YEAR, '210Pb') / at(22.2 * A.YEAR, '226Ra'), 0.5, 0.01, '²¹⁰Pb after 22.2 years'); near(at(1, '218Po'), Math.log(2) / (3.8235 * D) * 0.5 * Math.log(2) / 185.88, 0.01, '²¹⁸Po after a second, where a difference of exponentials would cancel'); }
{ const p = A.make(A.sample('gold').parts, 1, [1e12, 4e10]); near(p[0].rate, 6.02214e23 / 196.96657 * (98.68e-24 * 1e12 + 1544.5e-24 * 4e10), 2e-3, '¹⁹⁸Au made in a gram of gold'); }
// 4. positrons
near(A.photons('22Na').find(g => g[0] === 511)[1], 179.8, 0.01, '511 keV photons per 100 decays of ²²Na'); near(A.photons('64Cu').find(g => g[0] === 511)[1], 35.2, 0.02, 'and of ⁶⁴Cu'); ok(!A.photons('60Co').some(g => g[0] === 511), 'none from ⁶⁰Co');
// 5. samples
const parts = t => Object.fromEntries((A.sample(t)?.parts || []).map(x => [x[0], x[1]]));
near(parts('H2O').O, 0.8881, 1e-3, 'oxygen in H2O'); near(parts('Gd2(SO4)3').Gd, 0.5218, 2e-3, 'gadolinium in Gd2(SO4)3'); near(parts('Fe 70 Cr 20 Ni 10').Cr, 0.2, 1e-9, 'chromium of Fe 70 Cr 20 Ni 10'); near(parts('Fe70 Cr20 Ni10').Ni, 0.1, 1e-9, 'nickel of Fe70 Cr20 Ni10'); near(parts('NaI').I, 0.8466, 1e-3, 'iodine in NaI'); near(parts('Sodium iodide').I, 0.8466, 1e-3, 'and in the material');
ok(A.sample('Xx 3 Fe 2') === null && A.sample('hello') === null && A.sample('') === null && A.sample('Fe 70 Cr') === null, 'what is no sample is refused');
{ const heavy = A.DATA.mat.find(m => m[0] === 'deuterium_dioxide_liquid'), p = A.make(heavy[4], 1, [1e13]); ok(p.some(x => x.k === '3H') && p.find(x => x.k === '3H').ways[0][0] === '2H', 'tritium from heavy water comes from ²H'); near(p.find(x => x.k === '3H').rate, 2 * 6.022e23 / 20.0276 * 5.06e-28 * 1e13, 0.03, 'at its rate'); }
// 6. limits, times
{ const l = A.limits(A.sample('Gd').parts, [1e13], D); ok(l.used[1] === '157Gd' && l.used[0] > 0.15 && l.halves < 0.005, `gadolinium: ${(100 * l.used[0]).toFixed(0)}% of ¹⁵⁷Gd used up in a day, ${l.halves.toFixed(4)} g/cm² halve thermal neutrons`); near(A.limits(A.sample('Al').parts, [1e13], D).halves, Math.log(2) / (6.022e23 / 26.98 * 0.2335e-24), 0.03, 'aluminium, g/cm²'); }
ok(A.typed('6 h') === 21600 && A.typed('3') === 3 * D && A.typed('1.5y') === 1.5 * A.YEAR && A.typed('2 min') === 120 && A.typed('1 mo') === A.YEAR / 12 && A.typed('x') === null, 'times as typed');
{ let worst = 0; for (const k in A.S) { if (!A.half(k)) continue; const s = A.S[k][4].reduce((a, w) => a + w[1], 0); if (s > 1.0005) worst = Math.max(worst, s); } ok(!worst, `no state decays more than once (${worst || 'none'})`); }
console.log(bad ? `${bad} failed` : 'all passed'); process.exit(bad ? 1 : 0);
