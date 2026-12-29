// Checks of core.js: what NuDat's columns are made of, which values are marked as extrapolated, and known trends.
//   node tools/check.mjs
// The data comes from the site's API, so the site has to be running (http://127.0.0.1:8000, or name it in PLAYGROUND).
// `uv run pytest` starts one of its own for this.
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
const here = dirname(fileURLToPath(import.meta.url)), require = createRequire(import.meta.url);
const SITE = (process.env.PLAYGROUND || 'http://127.0.0.1:8000').replace(/\/$/, '');
let data;
try { const answer = await fetch(SITE + '/api/chart-of-nuclides/chart'); if (!answer.ok) throw new Error(answer.status + ' from ' + answer.url); data = await answer.json(); }
catch (e) { console.log(`FAIL the site at ${SITE} did not give what was asked for (${e.cause?.code || e.message}): start it, or name it in PLAYGROUND`); process.exit(1); }
const make = require(join(here, '..', '..', 'chart-of-nuclides', 'core.js')), E = make(data), T = require(join(here, '..', 'core.js'))(E, make);
let fail = 0; const ok = (c, msg) => { if (!c) { fail++; console.log('FAIL', msg); } };
const at = (s) => E.find(s).i, C = E.col;

// 1. the columns are made of the masses core.js says they are
{
  const n = C.me[E.index(0, 1)], h = C.me[E.index(1, 0)], a = C.me[E.index(2, 2)], me = (i, dz, dn) => C.me[E.index(E.Z[i] + dz, E.N[i] + dn)] ?? NaN;
  const by = {
    sn: (i) => me(i, 0, -1) + n - C.me[i], sp: (i) => me(i, -1, 0) + h - C.me[i], s2n: (i) => me(i, 0, -2) + 2 * n - C.me[i], s2p: (i) => me(i, -2, 0) + 2 * h - C.me[i],
    qb: (i) => C.me[i] - me(i, 1, -1), qec: (i) => C.me[i] - me(i, -1, 1), qa: (i) => C.me[i] - me(i, -2, -2) - a, q2b: (i) => C.me[i] - me(i, 2, -2), q2ec: (i) => C.me[i] - me(i, -2, 2),
    qbn: (i) => C.me[i] - me(i, 1, -2) - n, qb2n: (i) => C.me[i] - me(i, 1, -3) - 2 * n, qecp: (i) => C.me[i] - me(i, -2, 1) - h, bea: (i) => (E.Z[i] * h + E.N[i] * n - C.me[i]) / T.A(i),
  };
  for (const [k, f] of Object.entries(by)) {
    let both = 0, worst = 0;
    for (let i = 0; i < E.count; i++) { const d = Math.abs(C[k][i] - f(i)); if (isFinite(d)) { both++; worst = Math.max(worst, d); } }
    ok(both > 2700 && worst < 30, `${k}: ${both} compared, off by up to ${worst} keV`);
  }
}

// 2. which values rest on extrapolated masses
{
  const open = (along, key, s) => T.curves(along, key).points.find((p) => p.i === at(s))?.open;
  for (const s of ['132Sn', '48Ca', '208Pb', '56Ni']) ok(open('z', 's2n', s) === false, `S2n of ${s} is measured`);
  const s2n = T.curves('z', 's2n').points, wrong = s2n.filter((p) => { const j = E.index(E.Z[p.i], E.N[p.i] - 2); return p.open !== !(T.sure(p.i) && T.sure(j)); });
  ok(!wrong.length, `S2n is open where one of its two masses is not measured (${wrong.length} are not)`);
  ok(s2n.some((p) => p.open) && s2n.filter((p) => !p.open).length > 2000, 'S2n has open and full points');
  const mine = T.curves('z', '', 'at(0,-2,me) - me + 2*m_n').points.filter((p) => p.open).length, theirs = s2n.filter((p) => p.open && isFinite(C.me[p.i]) && isFinite(C.me[E.index(E.Z[p.i], E.N[p.i] - 2)])).length;
  ok(mine === theirs, `a formula of one's own is marked alike (${mine} and ${theirs})`);
  for (const key of ['t', 'e2', 'r42', 'sng']) ok(!T.curves('z', key).points.some((p) => p.open), `${key} uses no mass`);
}

// 3. known trends
{
  const top = (along, key, k) => T.curves(along, key).curves.get(k).reduce((a, b) => (b.v > a.v ? b : a));
  ok(top('z', 'ngap', 82).x === 126, 'lead has its largest neutron shell gap at N = 126');
  ok(top('n', 'pgap', 82).x === 50, 'N = 82 has its largest proton shell gap at Z = 50');
  ok(E.plain(top('z', 'sng', 54).i) === '135Xe' && Math.max(...T.curves('z', 'sng').points.map((p) => p.v)) === C.sng[at('135Xe')], '135Xe has the largest thermal capture');
  const mass = T.curves('a', 'mass'), low = mass.curves.get(137).find((p) => p.v === 0);
  ok(E.plain(low.i) === '137Ba' && mass.points.every((p) => p.v >= 0), '137Ba is the most bound isobar of A = 137');
  ok(Math.abs(mass.curves.get(137).find((p) => p.i === at('137Cs')).v - 1175.63) < 0.5, '137Cs lies 1175.63 keV above it');
  const two = T.lines(mass.curves.get(136), 'a', mass.step);
  ok(two.length === 2 && two.every((l) => new Set(l.map((p) => p.x % 2)).size === 1), 'A = 136 has two parabolas');
  ok(T.curves('z', 'e2').step === 2 && T.curves('z', 'sn').step === 1, 'even-even quantities join every second nuclide');
}

// 4. the decay written on the card is the one its colour stands for
{
  let n = 0, wrong = 0;
  for (let i = 0; i < E.count; i++) { const d = T.decays(i), p = E.parts(i); if (!d.length) { if (p.length) wrong++; continue; } n++; if ((d[0][1] ?? 0) !== p[0].share && d[0][2] !== '<') wrong++; }
  ok(n > 3000 && !wrong, `the main decay of ${n} nuclides (${wrong} differ)`);
  ok(E.modeText(T.decays(at('132Sn'))[0]) === 'β− 100%' && T.decays(at('212Bi')).length === 2 && !T.decays(at('208Pb')).length, 'decays of 132Sn, 212Bi and 208Pb');
}

// 5. naming a curve, and formulas that give no curve
ok(T.named('tin', 'z').k === 50 && T.named('132Sn', 'n').k === 82 && T.named('Sn-132', 'a').k === 132 && T.named('82', 'n').k === 82, 'names of curves');
ok(T.named('tin', 'n') === null && T.named('xyz', 'z') === null, 'what names no curve');
ok(!T.curves('z', '', 'mode').ok && !T.curves('z', '', 'sn > 5').ok && !T.curves('z', '', 'sn +').ok, 'what is no number');
for (const [along, a] of Object.entries(T.ALONG)) for (const key of a.offer) ok(T.curves(along, key).points.length > 100, `${key} along ${along}`);
console.log(fail ? `${fail} failed` : 'all passed'); process.exit(fail ? 1 : 0);
