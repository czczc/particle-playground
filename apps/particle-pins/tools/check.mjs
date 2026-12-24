// node tools/check.mjs : checks the engine against values read off the 2026 file and known physics
// The pins come from the site's API, as they do on the page, so the site has to be running:
//   uv run uvicorn playground.app:app          (in the repository's folder; this script asks http://127.0.0.1:8000)
//   PLAYGROUND=http://127.0.0.1:8765 node tools/check.mjs          for a site somewhere else
// `uv run pytest` starts one of its own for this.
const SITE = (process.env.PLAYGROUND || 'http://127.0.0.1:8000').replace(/\/$/, '');
try { const answer = await fetch(SITE + '/api/particle-pins/pins'); if (!answer.ok) throw new Error(answer.status + ' from ' + answer.url); globalThis.PINS = await answer.json(); }
catch (e) { console.log(`FAIL the site at ${SITE} did not give what was asked for (${e.cause?.code || e.message}): start it, or name it in PLAYGROUND`); process.exit(1); }
await import('../core.js');
const { P, BY, T, fit, string, arrange, reg, find, time, book } = CHART;
let bad = 0; const ok = (n, c, x = '') => { console.log((c ? 'ok   ' : 'FAIL ') + n + ' ' + x); if (!c) bad++; };
const near = (a, b, r) => Math.abs(a / b - 1) < r;
ok('397 pins, no id twice', P.length === 397 && new Set(P.map(p => p.id)).size === 397);
ok('proton mass', near(BY.S016.M, 938.27208943, 1e-9)); ok('Z width to lifetime', near(BY.S044.tau, 6.582119569e-22 / 2495.5, 1e-6), BY.S044.tau);
ok('muon', near(BY.S004.tau, 2.1969811e-6, 1e-6)); ok('muon c tau 658.6 m', near(BY.S004.tau * CHART.C, 658.64, 1e-3)); ok('neutron 878 s', near(BY.S017.tau, 878.35, 1e-3));
ok('rho neutral', near(BY.M009.M, 775.26, 1e-5) && near(BY.M009.width, 147.39, 1e-4)); ok('KS and KL share the K0 mass', BY.S012.M === BY.S013.M && near(BY.S012.M, 497.611, 1e-5));
ok('estimate used for ranges', BY.B062.M === 1515 && BY.B062.width === 110); ok('width limit gives lifetime limit', BY.M061.lim === '>' && near(BY.M061.tau, 6.582119569e-22 / 2.1, 1e-6));
ok('stable: e and p only', P.filter(p => p.stable).map(p => p.txt).join() === 'e,p');
const t = P.filter(p => p.tau && !p.stable).sort((a, b) => a.tau - b.tau); let g = [];
for (let i = 1; i < t.length; i++) if (t[i].tau < 1e-6) g.push([t[i].tau / t[i - 1].tau, t[i - 1].txt, t[i].txt]); g.sort((a, b) => b[0] - a[0]);
ok('widest gap below 1 us is pi0 to Xi_c0', g[0][1] === 'π0' && g[0][2] === 'Ξc0', g[0][0].toFixed(0));
for (const x of T) { ok('thread ' + x.key, x.ids.every(i => BY[i] && BY[i].j !== null) && x.ids.every((i, n) => !n || BY[i].j > BY[x.ids[n - 1]].j && BY[i].M > BY[x.ids[n - 1]].M), x.fit.slope.toFixed(3) + ' ' + x.fit.at0.toFixed(2)); }
ok('fit of an exact line', near(fit(['M009', 'M012']).slope, 1 / ((BY.M012.M ** 2 - BY.M009.M ** 2) / 1e6), 1e-9));
const { fits } = CHART;
for (const x of T) ok('members of ' + x.key + ' fit its first', x.ids.slice(1).every(i => fits(BY[x.ids[0]], BY[i])));
for (const [a, b, w] of [['S018', 'B038', true], ['S016', 'B033', false], ['M009', 'M001', false], ['M009', 'M011', false], ['M009', 'M105', false], ['M009', 'M070', false], ['S014', 'M030', true], ['S018', 'S019', false], ['M009', 'M010', false]]) ok('fits ' + BY[a].txt + ' ' + BY[b].txt + ' ' + w, fits(BY[a], BY[b]) === w);
const s = string(0.88); ok('string: 0.88 per GeV2 is 0.18 GeV2, 0.92 GeV/fm', near(s.gev2, 0.18086, 1e-3) && near(s.gevfm, 0.9166, 1e-3), s.tonnes.toFixed(2) + ' t');
{ const M = 2000, s2 = s.gev2, L = s.len(M) / 0.1973269804; ok('string: energy pi sigma L / 2 gives M', near(Math.PI * s2 * L / 2, 2, 1e-9)); ok('string: J = pi sigma L^2 / 8', near(Math.PI * s2 * L * L / 8, 0.88 * 4, 1e-6)); }
for (const w of ['light', 'charm', 'beauty', 'upsilon']) { arrange(w); ok('stretch ' + w + ': every bound pin inside its band', P.every(p => !p.bound || Math.abs(p.reg[1] - (p.j === null ? reg.none : reg.y(p.j))) < 0.9)); } arrange('light');
for (const [q, id] of [['rho', 'M009'], ['J/psi', 'M070'], ['3872', 'M176'], ['proton', 'S016'], ['Omega-', 'S024'], ['higgs', 'S126'], ['p', 'S016'], ['pi0', 'S009']]) ok('find ' + q, find(q)[0]?.id === id, find(q)[0]?.txt);
console.log(bad ? bad + ' failed' : 'all passed'); process.exit(bad ? 1 : 0);
