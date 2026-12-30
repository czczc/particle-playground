// Checks of core.js and of the data it is given.   node tools/check.mjs
// The data comes from the site's API, so the site has to be running (http://127.0.0.1:8000, or name it in PLAYGROUND).
// `uv run pytest` starts one of its own for this.
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
const here = dirname(fileURLToPath(import.meta.url)), SITE = (process.env.PLAYGROUND || 'http://127.0.0.1:8000').replace(/\/$/, '');
let data;
try { const answer = await fetch(SITE + '/api/double-beta/data'); if (!answer.ok) throw new Error(answer.status + ' from ' + answer.url); data = await answer.json(); }
catch (e) { console.log(`FAIL the site at ${SITE} did not give what was asked for (${e.cause?.code || e.message}): start it, or name it in PLAYGROUND`); process.exit(1); }
const B = createRequire(import.meta.url)(join(here, '..', 'core.js'))(data);
let fail = 0; const ok = (c, msg) => { if (!c) { fail++; console.log('FAIL', msg); } };
const close = (a, b, r) => Math.abs(a / b - 1) < r;

// 1. the bands: the bounds against 200,000 random pairs of Majorana phases
{
  let seed = 7; const rand = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  const c13 = 1 - data.mix.s13;
  for (const inverted of [false, true]) for (const light of [1e-4, 3e-3, 0.02, 0.3]) {
    const [m1, m2, m3] = B.masses(light, inverted), [lo, hi] = B.effective(light, inverted), a = (1 - data.mix.s12) * c13 * m1, b = data.mix.s12 * c13 * m2, c = data.mix.s13 * m3;
    let least = 9, most = 0;
    for (let i = 0; i < 200000; i++) { const p = 2 * Math.PI * rand(), q = 2 * Math.PI * rand(), v = Math.hypot(a + b * Math.cos(p) + c * Math.cos(q), b * Math.sin(p) + c * Math.sin(q)); least = Math.min(least, v); most = Math.max(most, v); }
    ok(least >= lo - 1e-12 && most <= hi + 1e-12 && least - lo < 0.01 * hi && hi - most < 0.01 * hi, `band at ${light} eV, ${inverted ? 'inverted' : 'normal'}: ${lo} to ${hi}, found ${least} to ${most}`);
    ok(close(m2 ** 2 - m1 ** 2, data.mix.dm21, 1e-6) && close(m3 ** 2 - m2 ** 2, data.mix.dm32[inverted ? 1 : 0], 1e-6), 'the splittings');
  }
  const [lo, hi] = B.effective(1e-4, true); console.log(`1. inverted ordering, light neutrino massless: ${(lo * 1000).toFixed(1)} to ${(hi * 1000).toFixed(1)} meV`);
}
// 2. the half-lives and the masses go together as the experiments have them
for (const [id, s] of Object.entries(B.scale)) { const m = data.mass.find((x) => x.iso === id && x.ref === s.from.ref), [lo, hi] = B.massAt(id, s.from.t); ok(close(lo, m.lo, 1e-9) && close(hi, m.hi, 1e-9), `${id}: ${lo} to ${hi} eV for ${m.lo} to ${m.hi}`); }
ok(Object.keys(B.scale).length === 7 && B.ranking[0].iso === '136Xe' && B.longest('76Ge').by === 'GERDA', 'the best limits');
// 3. the spectra
for (const id of ['76Ge', '136Xe', '150Nd']) {
  const Q = B.iso[id].q; let n = 0, below = 0, m = 0, top = [0, 0];
  for (let e = 0.5; e < Q; e++) { const v = B.withNeutrinos(e, Q); n += v; m += v * e; if (v > top[1]) top = [e, v]; if (e > 0.95 * Q) below += v; }
  ok(close(n, 1, 1e-6) && top[0] / Q > 0.28 && top[0] / Q < 0.38 && below < 1e-3, `2ν spectrum of ${id}`);
  const b = B.blurred((e) => B.withNeutrinos(e, Q), 30); let k = 0; for (let e = -200; e < Q + 200; e++) k += b(e);
  ok(close(k, 1, 1e-3), `the blurred spectrum of ${id} keeps its events, ${k}`);
}
ok(close(B.decays('76Ge', 100, 1.8e26), 3.05, 0.01), '100 kg of 76Ge at 1.8e26 years give 3 decays a year');
// 4. the lines: the ones known by heart, and nothing strong above thallium's
{
  const at = (id, e) => data.lines.find((l) => l[1] === id && Math.abs(l[2] - e) < 1)?.[3];
  for (const [id, e, v] of [['208Tl', 2614.5, 35.8], ['214Bi', 609.3, 45.4], ['214Bi', 1764.5, 15.3], ['40K', 1460.8, 10.7], ['228Ac', 911.2, 25.8], ['214Pb', 351.9, 35.7], ['234Pa', 1001.0, 0.835]]) ok(close(at(id, e), v, 0.01), `${id} ${e} keV: ${at(id, e)} per 100 decays`);
  ok(data.lines.filter((l) => l[2] > 2615).every((l) => l[3] < 0.05), 'lines above 2614.5 keV are weak');
  const g = B.near(B.iso['136Xe'].q, 0.02); ok(g[1] === '214Bi' && Math.abs(g[2] - 2447.7) < 0.5, 'the line next to 136Xe'); console.log(`4. ${data.lines.length} lines; next to 136Xe ${g[1]} ${g[2]} keV`);
}
console.log(fail ? fail + ' FAILED' : 'checks passed');
process.exit(fail ? 1 : 0);
