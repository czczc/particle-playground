// node tools/check.mjs   : checks core.js against numbers that are known independently.
// The cross sections come from the site's API, as they do on the page, so the site has to be running:
//   uv run uvicorn playground.app:app          (in the repository's folder; this script asks http://127.0.0.1:8000)
//   PLAYGROUND=http://127.0.0.1:8765 node tools/check.mjs          for a site somewhere else
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const SITE = (process.env.PLAYGROUND || 'http://127.0.0.1:8000').replace(/\/$/, '');
const ask = async piece => {
  const get = () => fetch(SITE + '/api/neutron-in-matter/' + piece);
  const answer = await get().catch(get).catch(e => ({ status: e.cause?.code || e.message }));     // once more: an idle connection may have been closed
  if (!answer.ok) { console.log(`FAIL the site at ${SITE} did not give ${piece} (${answer.status}): start it, or name it in PLAYGROUND`); process.exit(1); }
  return answer.json();
};
const C = require('../core.js')(await ask('index'), ask);
let bad = 0;
const ok = (name, got, want, tol, unit = '') => {
  const good = Math.abs(got - want) <= tol * Math.abs(want);
  if (!good) bad++;
  console.log((good ? '  ok   ' : '  FAIL ') + name + ': ' + C.sig(got, 5) + unit + ' (expected ' + C.sig(want, 5) + unit + ' within ' + 100 * tol + '%)');
};
const say = (...a) => console.log('       ' + a.join(' '));
const preset = id => C.compile(C.PRESETS.find(p => p.id === id));

console.log('Formulas');
for (const [f, want] of [['H2O', 2], ['[10]B4C', 2], ['Ca(OH)2', 3], ['D2O', 2], ['H2O 99.9 + Gd 0.1', 0]]) {
  const p = C.parse(f);
  if (p.error || (want && p.comps[0].atoms.size !== want)) { bad++; console.log('  FAIL ' + f, p.error); } else console.log('  ok   ' + f);
}
for (const f of ['h2o', 'Xx', 'H2O + Gd', 'H2O)', '[99]Ar', 'Tc']) {
  const p = C.parse(f);
  if (!p.error) { bad++; console.log('  FAIL accepted ' + f); } else console.log('  ok   refused ' + f + ': ' + p.error);
}

console.log('Atom densities and thermal values');
const water = await preset('water'), lar = await preset('lar');
ok('H atoms in water', water.parts.filter(p => p.iso.z === 1).reduce((s, p) => s + p.N, 0), 0.998 / 18.01528 * 0.602214076 * 2, 1e-4, ' /b/cm');
ok('Ar atoms in liquid argon', lar.atoms, 1.396 / 39.948 * 0.602214076, 1e-4, ' /b/cm');
const freeWater = await C.compile({ f: 'H2O', rho: 0.998, T: 293.6 });
{
  const b = new Float64Array(5);
  C.micro([...C.elements.get('H').iso][0], 0.0253, b, 0);
  ok('1H capture at 0.0253 eV', b[1], 0.3326, 0.002, ' b');
  C.micro(C.elements.get('Ar').iso[2], 0.0253, b, 0);
  ok('40Ar capture at 0.0253 eV', b[1], 0.66, 0.01, ' b');
  await C.compile({ f: 'B', rho: 2.3 }); await C.compile({ f: 'Gd', rho: 7.9 });
  C.micro(C.elements.get('B').iso[0], 0.0253, b, 0);
  ok('10B (n,alpha) at 0.0253 eV', b[2], 3843, 0.005, ' b');
  C.micro(C.elements.get('Gd').iso.find(i => i.a === 157), 0.0253, b, 0);
  ok('157Gd capture at 0.0253 eV', b[1], 253000, 0.01, ' b');
}
say('water at 0.0253 eV: free path', C.fmtLen(1 / C.macro(water, 0.0253)), '(bound hydrogen);', C.fmtLen(1 / C.macro(freeWater, 0.0253)), 'with free hydrogen');
{
  const P = C.profile(lar);
  let best = 0, at = 0;
  for (let i = 0; i < P.E.length; i++) if (P.E[i] > 3e4 && P.E[i] < 8e4 && 1 / P.S[i] > best) { best = 1 / P.S[i]; at = P.E[i]; }
  say('liquid argon: longest free path between 30 and 80 keV is', C.fmtLen(best), 'at', C.fmtE(at, 4), '; at 0.0253 eV', C.fmtLen(1 / C.macro(lar, 0.0253)), '; at 2.45 MeV', C.fmtLen(1 / C.macro(lar, 2.45e6)));
  globalThis.window57 = { best, at };
}

console.log('The collision');
{
  // hydrogen at rest: the mean of ln(E/E') is 1
  const h = await C.compile({ f: 'H', rho: 0.1 });
  const R = C.mulberry(1);
  let s = 0, n = 0;
  for (let i = 0; i < 40000; i++) { const tr = C.life({ kind: 'bulk', mat: h }, 1e5, R, true)[0]; if (tr.who[1] === 0) { s += Math.log(1e5 / tr.e[1]); n++; } }
  ok('mean lethargy gain on hydrogen at 100 keV', s / n, 1, 0.02);
  // carbon: xi = 1 + a ln a / (1 - a)
  const c = await preset('graphite'), A = c.parts[0].iso.awr, a = ((A - 1) / (A + 1)) ** 2;
  s = 0; n = 0;
  for (let i = 0; i < 40000; i++) { const tr = C.life({ kind: 'bulk', mat: c }, 1e3, R, true)[0]; if (tr.who[1] % 8 === 0) { s += Math.log(1e3 / tr.e[1]); n++; } }
  ok('mean lethargy gain on carbon at 1 keV', s / n, 1 + a * Math.log(a) / (1 - a), 0.02);
}

console.log('Thermal equilibrium (time-weighted mean energy must be 3/2 kT)');
for (const T of [293.6, 87]) {
  const c = await C.compile({ f: 'C', rho: 1.7, T });
  const R = C.mulberry(2);
  let se = 0, st = 0;
  for (let i = 0; i < 60; i++) {
    const tr = C.life({ kind: 'bulk', mat: c }, 1, R, true)[0];
    for (let k = 200; k + 1 < tr.e.length; k++) { const dt = tr.t[k + 1] - tr.t[k]; se += tr.e[k] * dt; st += dt; }
  }
  ok('graphite at ' + T + ' K', se / st, 1.5 * C.KB * T, 0.03, ' eV');
}

console.log('Time to capture from a thermal start (must be 1 / (Sigma_a v), whatever the scattering)');
for (const [name, mat] of [['water', water], ['liquid argon', lar]]) {
  const R = C.mulberry(3), T = C.Tally();
  for (let i = 0; i < 6000; i++) T.add(C.life({ kind: 'bulk', mat }, 0.0253, R, false));
  C.macro(mat, 0.0253);
  let Sa = 0;
  mat.parts.forEach((p, k) => { Sa += p.N * (mat.buf[k * 5 + 1] + mat.buf[k * 5 + 2]); });
  ok(name, C.mean(T.t), 1 / (Sa * C.V1 * Math.sqrt(0.0253)), 0.04, ' s');
  say(name + ': root mean square distance from birth to capture', C.fmtLen(Math.sqrt(C.mean(T.r.map(r => r * r)))), '; diffusion length', C.fmtLen(Math.sqrt(C.mean(T.r.map(r => r * r)) / 6)));
  if (name === 'water') {
    let se = 0, st = 0;
    for (let i = 0; i < 400; i++) { const tr = C.life({ kind: 'bulk', mat }, 0.0253, R, true)[0]; for (let k = 20; k + 1 < tr.e.length; k++) { const dt = tr.t[k + 1] - tr.t[k]; se += tr.e[k] * dt; st += dt; } }
    ok('time-weighted mean energy in water', se / st, 1.5 * C.KT0, 0.05, ' eV');
  }
  if (name === 'water') ok('diffusion length in water (measured: about 2.75 cm)', Math.sqrt(C.mean(T.r.map(r => r * r)) / 6), 2.75, 0.06, ' cm');
}

console.log('Slowing down in water (age of fission neutrons to 1.46 eV: about 26 to 27 cm2 measured)');
{
  const R = C.mulberry(4);
  // Cranberg's fit to the 235U fission spectrum: exp(-E/0.965) sinh(sqrt(2.29 E)), E in MeV
  const watt = () => { for (;;) { const x = 15 * R(); if (R() * 0.8 < Math.exp(-x / 0.965) * Math.sinh(Math.sqrt(2.29 * x))) return x * 1e6; } };
  { let m = 0; for (let i = 0; i < 100000; i++) m += watt(); ok('mean energy of the sampled fission spectrum', m / 1e11, 1.98, 0.02, ' MeV'); }
  let s = 0, n = 0;
  for (let i = 0; i < 4000; i++) {
    const tr = C.life({ kind: 'bulk', mat: water }, watt(), R, true)[0];
    const k = tr.e.findIndex(e => e < 1.46);
    if (k > 0) { s += tr.x[k] ** 2 + tr.y[k] ** 2 + tr.z[k] ** 2; n++; }
  }
  ok('age', s / n / 6, 26.5, 0.08, ' cm2');
}

console.log('Walls');
{
  const world = { kind: 'wall', layers: [{ mat: water, d: 10 }] };
  const R = C.mulberry(5), T = C.Tally();
  for (let i = 0; i < 20000; i++) T.add(C.life(world, 2.45e6, R, false));
  ok('10 cm of water, 2.45 MeV, untouched', T.clean / T.released, C.clean(world, 2.45e6), 0.04);
  say('fates:', T.list().map(f => f.kind + (f.iso ? ' ' + f.iso.name + ' ' + C.RX[f.rx] : '') + ' ' + C.fmtPct(f.count / T.ended)).join(', '));
}

console.log('Other neutron-out reactions');
{
  const R = C.mulberry(6);
  const be = await C.compile({ f: 'Be', rho: 1.85 }), fe = await preset('iron'), pb = await preset('lead');
  let extra = 0, n = 0, up = 0;
  for (let i = 0; i < 20000; i++) { const tr = C.life({ kind: 'wall', layers: [{ mat: be, d: 1 }] }, 14.1e6, R, true); extra += tr.length - 1; n++; }
  C.macro(be, 14.1e6);
  const want = (1 - Math.exp(-C.macro(be, 14.1e6))) * be.parts[0].N * be.buf[4] / C.macro(be, 14.1e6);
  say('beryllium, 1 cm, 14.1 MeV: extra neutrons per neutron', C.sig(extra / n, 3), '; first-collision estimate', C.sig(want, 3));
  for (const [name, mat] of [['iron', fe], ['lead', pb]]) {
    let s = 0, m = 0;
    for (let i = 0; i < 20000; i++) { const tr = C.life({ kind: 'bulk', mat }, 5e6, R, true)[0]; if (tr.who[1] % 8 === 4) { s += tr.e[1]; m++; if (tr.e[1] > 5e6) up++; } }
    say(name + ' at 5 MeV: mean energy after an inelastic collision', C.fmtE(s / m), 'over', m, 'collisions');
  }
  if (up) { bad++; console.log('  FAIL a neutron gained energy in an inelastic collision'); } else console.log('  ok   no neutron gains energy in an inelastic collision');
}

console.log('For the page');
for (const [name, mat, E] of [['liquid argon', lar, 2.45e6], ['liquid argon', lar, 57e3], ['water', water, 2.45e6]]) {
  const R = C.mulberry(7), T = C.Tally();
  const t0 = Date.now();
  for (let i = 0; i < 1500; i++) T.add(C.life({ kind: 'bulk', mat }, E, R, false));
  say(name, 'from', C.fmtE(E) + ':', 'median distance to the end', C.fmtLen(C.quantile(T.r, 0.5)), ', 90%', C.fmtLen(C.quantile(T.r, 0.9)), ', median time', C.fmtTime(C.quantile(T.t, 0.5)),
    ', median collisions', C.quantile(T.n, 0.5), ', longest', Math.max(...T.n), '|', T.list().slice(0, 3).map(f => (f.iso ? f.iso.name + ' ' + C.RX[f.rx] : f.kind) + ' ' + C.fmtPct(f.count / T.ended)).join(', '), '|', ((Date.now() - t0) / 1500).toFixed(2), 'ms each');
}
console.log(bad ? bad + ' FAILED' : 'all checks passed');
process.exit(bad ? 1 : 0);
