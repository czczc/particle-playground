// Checks of core.js against the library's own numbers.  node tools/check.mjs
// The nuclides come from the site's API, as they do on the page, so the site has to be running:
//   uv run uvicorn playground.app:app          (in the repository's folder; this script asks http://127.0.0.1:8000)
//   PLAYGROUND=http://127.0.0.1:8765 node tools/check.mjs          for a site somewhere else
// `uv run pytest` starts one of its own for this.
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
const here = dirname(fileURLToPath(import.meta.url));
const RNU = createRequire(import.meta.url)(join(here, '..', 'core.js'));
const SITE = (process.env.PLAYGROUND || 'http://127.0.0.1:8000').replace(/\/$/, ''), window = {};
try { const answer = await fetch(SITE + '/api/reactor-antineutrinos/nuclides'); if (!answer.ok) throw new Error(answer.status + ' from ' + answer.url); window.RNU_DATA = await answer.json(); }
catch (e) { console.log(`FAIL the site at ${SITE} did not give what was asked for (${e.cause?.code || e.message}): start it, or name it in PLAYGROUND`); process.exit(1); }
const { DE, NE } = RNU;
const t0 = Date.now();
const M = RNU.build(window.RNU_DATA);
console.log('build', Date.now() - t0, 'ms; nuclides', M.N);
const names = M.data.fuels.map((f) => f.name);
const one = (f) => names.map((_, i) => (i === f ? 1 : 0));
let fail = 0; const ok = (c, msg) => { if (!c) { fail++; console.log('FAIL', msg); } };

// 1. mean antineutrino energy per decay against the figure printed in each library file
{
  const r = [];
  for (const n of M.nuc) {
    if (!n.b || n.f || !(n.mnu > 0)) continue;
    let e = 0; for (let i = 0; i < NE; i++) e += M.spec[n.i * NE + i] * (i + 0.5) * DE;
    r.push({ n, ratio: e / n.mnu, w: n.yc[0] });
  }
  r.sort((a, b) => a.ratio - b.ratio);
  const med = r[r.length >> 1].ratio, in2 = r.filter((x) => Math.abs(x.ratio - 1) < 0.02).length;
  let sw = 0, swr = 0; for (const x of r) { sw += x.w * x.n.mnu; swr += x.w * x.n.mnu * x.ratio; }
  console.log(`1. mean antineutrino energy, mine / library: ${r.length} nuclides, median ${med.toFixed(4)}, within 2%: ${in2}, yield-weighted (235U) ${(swr / sw).toFixed(4)}`);
  console.log('   lowest', r.slice(0, 5).map((x) => x.n.plain + ' ' + x.ratio.toFixed(3)).join(', '), '| highest', r.slice(-5).map((x) => x.n.plain + ' ' + x.ratio.toFixed(3)).join(', '));
  ok(Math.abs(med - 1) < 0.01, 'median mean-energy ratio');
}

// 2. decays per fission after an endless run against the library's cumulative yields
for (let f = 0; f < 4; f++) {
  const d = RNU.decaysPerFission(M, f, Infinity, 0);
  let sd = 0, sc = 0, worst = null, big = 0;
  for (const n of M.nuc) {
    if (!n.live || !n.l) continue;
    sd += d[n.i]; sc += n.yc[f];
    const diff = d[n.i] - n.yc[f];
    if (!worst || Math.abs(diff) > Math.abs(worst.diff)) worst = { n, diff, d: d[n.i], c: n.yc[f] };
    if (Math.abs(diff) > 0.002) big++;
  }
  ok(Math.abs(sd / sc - 1) < 0.005, names[f] + ' chains and cumulative yields disagree on the decays per fission');
  console.log(`2. ${names[f]}: decays per fission ${sd.toFixed(4)} (chains followed) vs ${sc.toFixed(4)} (cumulative yields); differing by more than 0.002: ${big}; worst ${worst.n.plain} ${worst.d.toFixed(4)} vs ${worst.c.toFixed(4)}`);
}

// 3. totals
for (let f = 0; f < 4; f++) {
  for (const cum of [true, false]) {
    const w = RNU.weights(M, one(f), Infinity, 0, cum), S = RNU.spectrum(M, w), t = RNU.totals(S);
    let beta = 0; for (const n of M.nuc) beta += w[n.i] * n.brBeta;
    if (!cum) { const want = [[5.9, 6.5], [9.0, 10.2], [4.0, 4.6], [5.8, 6.6]][f]; ok(t.ibd * 1e43 > want[0] && t.ibd * 1e43 < want[1], names[f] + ' IBD yield out of its usual range'); ok(t.n > 5 && t.n < 7.5, names[f] + ' antineutrinos per fission'); }
    console.log(`3. ${names[f]} ${cum ? 'cumulative' : 'chains    '}: beta decays ${beta.toFixed(3)}, antineutrinos listed ${t.n.toFixed(3)}, above 1.806 MeV ${t.above.toFixed(3)}, IBD yield ${(t.ibd * 1e43).toFixed(3)}e-43 cm2/fission, mean ${(t.mean / 1000).toFixed(3)} MeV`);
  }
}
// time dependence, 235U
for (const [on, off, lab] of [[60, 0, '1 min on'], [3600, 0, '1 h on'], [86400, 0, '1 d on'], [86400 * 30, 0, '30 d on'], [86400 * 365, 0, '1 y on'], [86400 * 365, 86400, '1 y on, 1 d off'], [86400 * 365, 86400 * 365, '1 y on, 1 y off']]) {
  const t = RNU.totals(RNU.spectrum(M, RNU.weights(M, one(0), on, off, false)));
  console.log(`   235U ${lab}: ${t.n.toFixed(4)} per fission, above threshold ${t.above.toFixed(4)}, IBD ${(t.ibd * 1e43).toFixed(4)}`);
}

// 4. who is there, 235U at equilibrium
{
  const w = RNU.weights(M, one(0), Infinity, 0, true);
  for (const [a, b] of [[2000, 3000], [5000, 6000], [6000, 7000], [8000, 9000], [10000, 13000]]) {
    const c = RNU.contributors(M, w, a, b), tot = c.reduce((s, x) => s + x.n, 0);
    console.log(`4. ${a / 1000}-${b / 1000} MeV: ${c.length} nuclides, ${tot.toExponential(3)} per fission; top: ` + c.slice(0, 8).map((x) => `${M.nuc[x.i].plain}${M.nuc[x.i].f ? '*' : ''} ${(100 * x.n / tot).toFixed(1)}%`).join(', '));
  }
  // share of model (fitted) nuclides and of nuclides without branches
  const S = RNU.spectrum(M, w);
  const wf = w.map((v, i) => (M.nuc[i].f ? v : 0)), Sf = RNU.spectrum(M, wf);
  for (const [a, b] of [[0, 13000], [1806, 13000], [5000, 13000], [8000, 13000]]) {
    let s = 0, sf = 0; for (let i = a / DE | 0; i < b / DE; i++) { s += S[i]; sf += Sf[i]; }
    console.log(`   model spectra share ${a / 1000}-${b / 1000} MeV: ${(100 * sf / s).toFixed(1)}%`);
  }
  let nob = 0, tot = 0, list = [];
  for (const n of M.nuc) { const v = w[n.i] * n.brBeta; tot += v; if (!n.b || !n.b.length) { nob += v; if (v > 1e-3) list.push(n.plain + ' ' + v.toFixed(4)); } }
  console.log(`   beta decays with no spectrum in the library: ${nob.toFixed(4)} of ${tot.toFixed(3)} per fission (${list.join(', ')})`);
}

// 5. one fission at a time
for (let f = 0; f < 4; f++) {
  const draw = RNU.sampler(M, f), rand = RNU.rng(7 + f), NF = 200000;
  const hist = new Map(); let nn = 0, nnu = 0, nlisted = 0, above = 0, y = 0, nbeta = 0;
  const got = new Float64Array(M.N);
  for (let k = 0; k < NF; k++) {
    const p = draw(rand); nn += p.neutrons; hist.set(p.neutrons, (hist.get(p.neutrons) || 0) + 1);
    got[p.light.i]++; got[p.heavy.i]++;
    for (const frag of [p.light, p.heavy]) for (const s of RNU.follow(M, frag, rand)) {
      if (RNU.isBeta(s.mode)) nbeta++;
      if (s.listed) { nlisted++; if (s.e > RNU.IBD_THR) above++; y += RNU.ibd(s.e); }
    }
  }
  { const t = RNU.totals(RNU.spectrum(M, RNU.weights(M, one(f), Infinity, 0, false)));
    ok(Math.abs(y / NF / t.ibd - 1) < 0.015, names[f] + ' sand and summation disagree on the IBD yield'); ok(Math.abs(nlisted / NF / t.n - 1) < 0.015, names[f] + ' sand and summation disagree on the count');
    ok(![...hist.keys()].some((k) => k < 0), names[f] + ' a fission with fewer than no neutrons'); }
  let worst = 0, wn = null; for (const n of M.nuc) { const d = Math.abs(got[n.i] / NF - n.yi[f]); if (d > worst) { worst = d; wn = n; } }
  console.log(`5. ${names[f]}: ${NF} fissions: prompt neutrons mean ${(nn / NF).toFixed(3)}, distribution ${[...hist].sort((a, b) => a[0] - b[0]).map(([k, v]) => k + ':' + (100 * v / NF).toFixed(1) + '%').join(' ')}`);
  console.log(`   beta decays ${(nbeta / NF).toFixed(3)}, antineutrinos ${(nlisted / NF).toFixed(3)}, above threshold ${(above / NF).toFixed(3)}, IBD ${(y / NF * 1e43).toFixed(3)}; worst yield mismatch ${wn.plain} ${(got[wn.i] / NF).toFixed(4)} vs ${wn.yi[f].toFixed(4)}`);
}

// 6. survival after oscillation, against the sum of the three amplitudes at 40 energies in each bin
{
  const mix = window.RNU_DATA.mix, u2 = [(1 - mix.s12) * (1 - mix.s13), mix.s12 * (1 - mix.s13), mix.s13];
  for (const inverted of [false, true]) for (const L of [1660, 52500, 180000]) {
    const mine = RNU.survival(mix, L, inverted), m2 = [0, mix.dm21, mix.dm32[inverted ? 1 : 0] + mix.dm21];
    let worst = 0;
    for (let i = 181; i < 1000; i++) {
      let p = 0;
      for (let k = 0; k < 40; k++) {
        const E = (i + (k + 0.5) / 40) * DE; let re = 0, im = 0;                  // keV; the phase is m2 L / 2E
        m2.forEach((m, j) => { const phase = m * L / (2 * E * 1e3 * 1.973269804e-7); re += u2[j] * Math.cos(phase); im += u2[j] * Math.sin(phase); });
        p += (re * re + im * im) / 40;
      }
      worst = Math.max(worst, Math.abs(p - mine[i]));
    }
    ok(worst < 1e-4, `survival at ${L} m`);
    console.log(`6. ${inverted ? 'inverted' : 'normal'} ordering, ${L / 1000} km: worst difference from the amplitudes ${worst.toExponential(1)}`);
  }
  ok(RNU.survival(mix, 0, false).every((p) => p === 1), 'no oscillation at no distance');
}

// 7. energy resolution: one energy spreads by r sqrt(E) around itself, and nothing is lost
{
  for (const r of [0.034, 0.087]) for (const E of [2505, 4005, 8005]) {
    const one = new Float64Array(NE); one[Math.floor(E / DE)] = 1;
    const s = RNU.smear(RNU.blur(r), one); let n = 0, m = 0, v = 0;
    for (let i = 0; i < NE; i++) { n += s[i]; m += s[i] * (i + 0.5) * DE; }
    for (let i = 0; i < NE; i++) v += s[i] * ((i + 0.5) * DE - m) ** 2;
    const want = r * Math.sqrt((E - 782.333) / 1000) * 1000, got = Math.sqrt(v - DE * DE / 12);
    ok(Math.abs(n - 1) < 1e-9 && Math.abs(m - E) < 0.5 && Math.abs(got / want - 1) < 0.005, `resolution ${r} at ${E} keV`);
    console.log(`7. ${100 * r}% at 1 MeV, antineutrino of ${E} keV: spread ${got.toFixed(1)} keV for ${want.toFixed(1)}`);
  }
  // the share seen in a window, and the spectrum summed over that window
  const w = RNU.weights(M, one(0), Infinity, 0, true), S = RNU.spectrum(M, w).map((v, i) => v * RNU.SIGMA[i]), B = RNU.blur(0.064), s = RNU.smear(B, S), a = RNU.accepted(B, 5000, 7000);
  let x = 0, y = 0; for (let i = 0; i < NE; i++) { if (i >= 500 && i < 700) x += s[i]; y += S[i] * a[i]; }
  ok(Math.abs(x / y - 1) < 1e-9, 'the window and the smeared spectrum disagree');
  ok(RNU.blur(0) === null && RNU.smear(null, S) === S, 'a perfect detector changes nothing');
}
// 8. events a day at JUNO from its nine cores (arXiv:2204.13249, table 2: 15.1 from Taishan and 29.0 from Yangjiang a day after a
// selection that keeps 82.2%), with its fuel shares and 1.44e33 free protons
{
  const fr = [0.58, 0.07, 0.30, 0.05], S = RNU.spectrum(M, RNU.weights(M, fr, 3.156e7, 0, false)), mix = window.RNU_DATA.mix;
  const day = (cores) => { const g = RNU.reach(cores, mix, false); let s = 0; for (let i = 0; i < NE; i++) s += S[i] * RNU.SIGMA[i] * g[i]; return s * RNU.fissions(fr) * 1.44e33 * 86400; };
  for (const [name, cores, want] of [['Taishan', [[4.6, 52.77], [4.6, 52.64]], 15.1], ['Yangjiang', [[2.9, 52.74], [2.9, 52.82], [2.9, 52.41], [2.9, 52.49], [2.9, 52.11], [2.9, 52.19]], 29.0]]) {
    const got = day(cores.map(([p, km]) => ({ p, km })));
    console.log(`8. JUNO from ${name}: ${got.toFixed(1)} a day before selection, published ${(want / 0.822).toFixed(1)}`);
    ok(Math.abs(got * 0.822 / want - 1) < 0.05, `events at JUNO from ${name}`);
  }
  ok(Math.abs(RNU.protons(30 * 1.008 / 246.43) * 2e4 / 1.44e33 - 1) < 0.03, 'free protons in 20 kt of scintillator');
}
console.log(fail ? fail + ' FAILED' : 'checks passed');
process.exit(fail ? 1 : 0);
