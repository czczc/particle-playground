// Stage 2 of the build: raw.json (from bake.py) -> reactor-antineutrinos.json in the playground's work folder
// (data/work/, beside the databases), which tools/tables.py stores in the database, where the page asks for it.
//   node fit.mjs <raw.json>
// For nuclides whose beta spectrum the library gives only as a continuous electron curve
// (a model, not a measurement), find the set of allowed branches that reproduces the curve
// (non-negative least squares on a ladder of endpoints), so that the antineutrino spectrum
// can be worked out the same way as for measured branches.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
const here = dirname(fileURLToPath(import.meta.url));
const RNU = createRequire(import.meta.url)(join(here, '..', 'core.js'));
const { DE, NE } = RNU;

const raw = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const STEP = 200;                       // keV between the endpoints of the ladder

function fit(n) {
  const pts = n.cont.pts;               // [keV, per keV], straight lines between points
  const b = new Float64Array(NE);
  let j = 0, top = 0;
  for (let i = 0; i < NE; i++) {
    const e = (i + 0.5) * DE;
    while (j < pts.length - 2 && pts[j + 1][0] < e) j++;
    const [e0, v0] = pts[j], [e1, v1] = pts[j + 1];
    let v = e < pts[0][0] ? pts[0][1] : e > pts[pts.length - 1][0] ? 0 : v0 + (v1 - v0) * (e - e0) / (e1 - e0);
    b[i] = Math.max(0, v) * DE; if (b[i] > 0) top = (i + 1) * DE;
  }
  let nb = 0; for (let i = 0; i < NE; i++) nb += b[i];
  const E0 = []; for (let e = STEP; e < top + STEP; e += STEP) E0.push(Math.min(e, top));
  const K = E0.length, A = E0.map((e) => RNU.branchElectron(n.z + 1, e, 1));
  const Atb = new Float64Array(K), AtA = Array.from({ length: K }, () => new Float64Array(K));
  for (let k = 0; k < K; k++) {
    for (let i = 0; i < NE; i++) Atb[k] += A[k][i] * b[i];
    for (let l = 0; l <= k; l++) { let s = 0; for (let i = 0; i < NE; i++) s += A[k][i] * A[l][i]; AtA[k][l] = AtA[l][k] = s; }
  }
  const x = new Float64Array(K).fill(nb / K);
  for (let it = 0; it < 6000; it++) for (let k = 0; k < K; k++) {
    let d = 0; for (let l = 0; l < K; l++) d += AtA[k][l] * x[l];
    if (d > 0) x[k] *= Atb[k] / d;
  }
  let res = 0, sx = 0;
  for (let i = 0; i < NE; i++) { let m = 0; for (let k = 0; k < K; k++) m += A[k][i] * x[k]; res += Math.abs(m - b[i]); }
  for (let k = 0; k < K; k++) sx += x[k];
  // scale to the library's normalisation (fc of the continuous spectrum times its own integral)
  const scale = n.cont.fc * nb / sx;
  const out = [];
  for (let k = 0; k < K; k++) if (x[k] * scale > 1e-6) out.push([E0[k], +(x[k] * scale).toPrecision(5), 1]);
  return { branches: out, residual: res / nb, norm: n.cont.fc * nb };
}

const key = (z, a, m) => z * 10000 + a * 10 + m;
const index = new Map(raw.nuc.map((n, i) => [key(n.z, n.a, n.m), i]));
const r5 = (v) => +(+v).toPrecision(6);
let worst = 0, nfit = 0, sumres = 0;
const nuc = raw.nuc.map((n) => {
  const o = { z: n.z, a: n.a, m: n.m, l: n.lib, yi: n.yi.map(r5), yc: n.yc.map(r5) };
  if (!n.lib) {                         // unknown to the decay library: goes on by beta decay, at once
    o.s = 0; o.t = 0; o.md = [['1', 1, index.get(key(n.z + 1, n.a, 0)) ?? -1, 0]];
    return o;
  }
  o.s = n.stable; o.t = n.t12;
  o.md = n.modes.map((m) => [m.c, r5(m.br), m.d == null ? -1 : (index.get(key(Math.floor(m.d / 1000), m.d % 1000, m.fs)) ?? -1), Math.round(m.q * 10) / 10]);
  if (n.beta) o.b = n.beta.map((b) => [r5(b[0]), r5(b[1]), b[2]]).sort((p, q) => q[0] - p[0]);
  else if (n.cont) { const f = fit(n); o.b = f.branches.sort((p, q) => q[0] - p[0]); o.f = 1; nfit++; sumres += f.residual; worst = Math.max(worst, f.residual); }
  if (n.mnu != null) o.mnu = n.mnu;
  if (n.src) { o.src = n.src; if (n.src[1] === 'm' && n.erav) o.mb = [Math.round(n.ebeta), Math.round(n.erav)]; }
  return o;
});
const work = join(process.env.PLAYGROUND_DATA || join(here, '..', '..', '..', 'data'), 'work');
mkdirSync(work, { recursive: true });
writeFileSync(join(work, 'reactor-antineutrinos.json'), JSON.stringify({ fuels: raw.fuels, nuc }) + '\n');
console.log('nuclides', nuc.length, 'fitted', nfit, 'mean residual', (sumres / nfit).toFixed(4), 'worst', worst.toFixed(4));
