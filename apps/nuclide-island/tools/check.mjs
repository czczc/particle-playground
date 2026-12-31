// node tools/check.mjs : checks core.js against results known independently.
// The nuclides and the yields come from the site's API, as they do on the page, so the site has to be running (see
// apps/decay-chains/tools/check.mjs). `uv run pytest` starts one of its own for this.
import fs from 'node:fs'; import path from 'node:path'; import vm from 'node:vm'; import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url)), SITE = (process.env.PLAYGROUND || 'http://127.0.0.1:8000').replace(/\/$/, '');
const ctx = { console, fetch, AbortSignal, URLSearchParams, EWD_API: SITE + '/api/decay-chains/' }; ctx.window = ctx; vm.createContext(ctx);
const run = (f) => vm.runInContext(fs.readFileSync(path.join(here, '..', f), 'utf8'), ctx), get = async (p) => { const r = await fetch(SITE + p); if (!r.ok) throw new Error(r.status + ' from ' + r.url); return r.json(); };
let yields;
try { [ctx.NUDAT, yields] = await Promise.all([get('/api/decay-chains/nuclides'), get('/api/reactor-antineutrinos/nuclides')]); }
catch (e) { console.log(`FAIL the site at ${SITE} did not give what was asked for (${e.cause?.code || e.message}): start it, or name it in PLAYGROUND`); process.exit(1); }
run('../decay-chains/core.js'); run('core.js'); run('../reactor-antineutrinos/core.js');
const I = ctx.ISLE, E = ctx.EWD, R = ctx.RNU, M = R.build(yields);
let bad = 0; const ok = (c, m) => { if (!c) bad++; console.log(c ? 'ok  ' : 'FAIL', m); }, near = (a, b, d) => Math.abs(a - b) <= d;
const names = (w) => w.states.map((s) => s.name).join(' '), down = (q) => I.way(E.find(q));

// 1. the heights: every mass number has one nuclide at zero, and none is below it
const floor = new Map(); for (const u of E.nuc) if (u.me !== null) floor.set(u.a, Math.min(floor.get(u.a) ?? Infinity, I.above(u)));
ok([...floor.values()].every((v) => v === 0), `the lowest nuclide of each of ${floor.size} mass numbers is at 0`);
ok(E.nuc.every((u) => I.height.has(I.key(u.z, u.n)) || u.z === 0), `every nuclide has a height to draw; ${E.nuc.filter((u) => u.me === null).length} of them from their neighbours`);
ok(I.low.get(92).name === '92Zr' && I.low.get(132).name === '132Xe' && I.low.get(56).name === '56Fe' && I.low.get(208).name === '208Pb', 'most bound isobars: 92Zr, 132Xe, 56Fe, 208Pb');

// 2. the ways: the textbook chains, through the isomers most decays go through
const tail = '234Th 234mPa 234U 230Th 226Ra 222Rn 218Po 214Pb 214Bi 214Po 210Pb 210Bi 210Po 206Pb';
ok(names(down('238U')) === '238U ' + tail, '238U: ' + names(down('238U')));
ok(names(down('232Th')) === '232Th 228Ra 228Ac 228Th 224Ra 220Rn 216Po 212Pb 212Bi 212Po 208Pb', '232Th: ' + names(down('232Th')));
ok(names(down('92Rb')) === '92Rb 92Sr 92Y 92Zr', '92Rb: ' + names(down('92Rb')));
ok(names(down('137Cs')) === '137Cs 137mBa 137Ba', '137Cs: ' + names(down('137Cs')));
ok(down('252Fm').end === 'stable' || down('252Fm').steps.length > 5, '252Fm goes on by α decays');
ok(down('256Fm').end === 'fission', '256Fm ends in fission, its main decay');
// the energy of the whole way is the difference of the masses at its two ends, less the α particles' own
const me = (z, n) => E.get(z, n).me, U = (me(92, 146) - me(82, 124) - 8 * me(2, 2)) / 1000;
ok(near(I.released(down('238U')), U, 1e-6) && near(U, 51.7, 0.1), `238U to 206Pb releases ${U.toFixed(2)} MeV (51.7 in textbooks)`);

// 3. every β decay taken goes down the slope, unless a level above the ground state explains it
let steps = 0, up = [], ends = {};
for (const u of E.nuc) if (u.z) { const w = I.way(u.states[0]); ends[w.end] = (ends[w.end] || 0) + 1; w.steps.forEach((b, i) => { const p = w.states[i], q = w.states[i + 1]; if (p.u.a !== q.u.a || p.u === q.u || p.u.me === null || q.u.me === null) return; steps++; if (I.above(q.u) >= I.above(p.u)) up.push(`${p.name}>${q.name}`); }); }
ok(!up.length, `${steps} β steps, uphill: ${up.length ? [...new Set(up)].join(' ') : 'none'}`); console.log('     ways end:', JSON.stringify(ends));

// 4. fission: what goes in comes out, and the averages of thermal fission of 235U
let seed = 7; const rand = R.rng(seed), N = 4000;
for (const [fuel, f, whole] of [['235U', 0, 236], ['238U', 1, 239], ['239Pu', 2, 240], ['241Pu', 3, 242]]) {
  const nubar = whole - M.nuc.reduce((s, n) => s + n.yi[f] * n.a, 0), tol = 0.17;                      // what the masses of the library's yields leave
  let nu = 0, prompt = 0, later = 0, beta = 0, off = 0;
  for (let i = 0; i < N; i++) { const f = I.fission(M, fuel, rand), [a, b] = f.ways.map((w) => w.states[0].u); nu += f.neutrons; prompt += f.prompt; later += f.later; beta += f.betas; if (a.z + b.z !== f.target.z || a.a + b.a + f.neutrons !== f.target.a + 1 || f.neutrons < 0) off++; }
  ok(!off, `${fuel}: charge and nucleons add up in ${N} fissions`); ok(near(nu / N, nubar, tol), `${fuel}: ${(nu / N).toFixed(2)} neutrons (${nubar.toFixed(2)} by the masses of the yields)`);
  console.log(`     ${fuel}: ${(prompt / N).toFixed(1)} MeV at once, ${(later / N).toFixed(1)} MeV later, ${(beta / N).toFixed(2)} antineutrinos`);
  if (fuel === '235U') { ok(near(nu / N, 2.43, 0.15), '235U: near the measured 2.43 neutrons'); ok(near(beta / N, 6.1, 0.25), '235U: about 6 antineutrinos per fission'); ok(near((prompt + later) / N, 202.5, 3), `235U: ${((prompt + later) / N).toFixed(1)} MeV in all (202.5 in evaluations, neutrinos counted, captures not)`); }
}

// 5. one mass number: a parabola for odd A, two for even, the odd-odd one above
const curve = (a, z) => I.isobars(a).filter((u) => u.me !== null && u.z % 2 === z).map((u) => [u.z, I.above(u)]), fit = (P, z) => { const i = P.findIndex((p) => p[0] > z), [a, b] = [P[i - 1], P[i]]; return a[1] + (b[1] - a[1]) * (z - a[0]) / (b[0] - a[0]); };
ok(fit(curve(132, 1), 54) > 0 && I.above(E.find('132Cs').u) > I.above(E.find('132Ba').u), 'A = 132: 132Cs (odd, odd) lies above both its neighbours, 132Xe and 132Ba');
ok(I.isobars(137).length > 15 && I.isobars(137).every((u, i, L) => !i || u.z > L[i - 1].z), 'isobars in the order of Z');
console.log(bad ? `${bad} FAILED` : 'all right'); process.exit(bad ? 1 : 0);
