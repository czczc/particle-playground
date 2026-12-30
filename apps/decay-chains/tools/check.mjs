// node tools/check.mjs : checks core.js against results known independently.
// The nuclides and the lines come from the site's API, as they do on the page, so the site has to be running:
//   uv run uvicorn playground.app:app          (in the repository's folder; this script asks http://127.0.0.1:8000)
//   PLAYGROUND=http://127.0.0.1:8765 node tools/check.mjs          for a site somewhere else
// `uv run pytest` starts one of its own for this.
import fs from 'node:fs'; import path from 'node:path'; import vm from 'node:vm'; import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
const SITE = (process.env.PLAYGROUND || 'http://127.0.0.1:8000').replace(/\/$/, '');
const ctx = { Math, Map, Set, Float64Array, String, Number, isNaN, Infinity, console, fetch, AbortSignal, URLSearchParams, EWD_API: SITE + '/api/decay-chains/' }; ctx.globalThis = ctx; ctx.window = ctx;
vm.createContext(ctx);
let E;
try {
  const answer = await fetch(SITE + '/api/decay-chains/nuclides'); if (!answer.ok) throw new Error(answer.status + ' from ' + answer.url);
  ctx.NUDAT = await answer.json();
  vm.runInContext(fs.readFileSync(path.join(here, '..', 'core.js'), 'utf8'), ctx); E = ctx.EWD;
  await E.loadLines([E.find('238U')]);
} catch (e) { console.log(`FAIL the site at ${SITE} did not give what was asked for (${e.cause?.code || e.message}): start it, or name it in PLAYGROUND`); process.exit(1); }
let bad = 0;
const ok = (cond, msg) => { if (!cond) { bad++; console.log('FAIL', msg); } else console.log('ok  ', msg); };
const rel = (a, b) => Math.abs(a - b) / Math.abs(b);
const net = name => E.network(E.find(name));
const node = (nt, name) => nt.nodes.find(nd => nd.st.name === name);
const lost = (nt, ev) => nt.edges.reduce((s, e) => s + (e.to < 0 ? e.share * ev.gone[e.from] : 0), 0);
const total = (nt, ev) => ev.here.reduce((s, x) => s + x, 0) + lost(nt, ev);

// 1. the packed data against NuDat, every mode and percentage: in the site's tests (tests/test_apps.py)

// 2. branches
let worst = 0, rest = 0, notgiven = 0, scaled = 0, limits = 0;
for (const u of E.states.values()) {
  const bs = E.branches(u); if (!bs.length) continue;
  worst = Math.max(worst, Math.abs(bs.reduce((s, b) => s + b.share, 0) - 1));
  rest += bs.some(b => b.kind === 'rest'); notgiven += bs.some(b => b.kind === 'notgiven'); limits += bs.some(b => b.kind === 'limit');
  scaled += u.modes.reduce((s, m) => s + (m[2] === '<' || m[1] == null || /^(B-|EC).+/.test(m[0]) && !/^EC\+B\+$/.test(m[0]) ? 0 : m[1]), 0) > 100.0001;
}
ok(worst < 1e-12, `the shares of every nuclide add up to 1 (worst miss ${worst.toExponential(1)})`);
console.log(`     nuclides with a share filled in as "rest": ${rest}; with a "not given" remainder: ${notgiven}; with an upper limit drawn: ${limits}; percentages over 100 scaled: ${scaled}`);
const li = Object.fromEntries(E.branches(E.find('11Li')).map(b => [b.code, +(b.share * 100).toFixed(2)]));
console.log('     11Li', JSON.stringify(li));
ok(Math.abs(li['B-'] - 7.9) < 0.01, 'plain beta-minus of 11Li is 100 minus the delayed branches (7.9%)');

// 2b. decay energies from mass excesses against the Q values NuDat lists
{ let n = 0, worst = 0, who = '';
  for (const u of E.nuc) for (const [code, k] of [['B-', 0], ['a', 1], ['EC', 2]]) {
    if (u.q[k] == null) continue; const en = E.energy(u.states[0], code); if (!en) continue;
    n++; const d = Math.abs(en.q - u.q[k]); if (d > worst) { worst = d; who = u.name + ' ' + code; }
  }
  ok(worst < 1.5, `Q from mass excesses agrees with NuDat's own Q(beta-), Q(alpha), Q(EC) in ${n} cases (worst ${worst.toFixed(3)} keV, ${who})`); }
{ const po = E.branches(E.find('210Po')).find(b => b.code === 'a').en;
  ok(Math.abs(po.q - 5407.5) < 0.2 && Math.abs(po.alpha - 5304.3) < 0.5, `210Po: Q = ${E.keV(po.q)} keV, alpha energy ${E.keV(po.alpha)} keV (measured line 5304.33)`);
  const ra = E.branches(E.find('223Ra')).find(b => b.code === '14C').en; ok(Math.abs(ra.q - 31828) < 5, `223Ra 14C emission: Q = ${E.keV(ra.q)} keV`);
  const li = E.branches(E.find('11Li')).find(b => b.code === 'B-n').en; console.log('     11Li beta-n Q =', E.keV(li.q), 'keV'); }
// 2c. looking things up
{ const hl = E.byHalfLife(Math.log10(6.0 * 3600), Math.log10(1.1));
  console.log('     half-life 6.0 h within 10%:', hl.length, 'states, first:', hl.slice(0, 6).map(r => r.u.name + (r.iso ? 'm' : '') + ' ' + r.hl).join(' | '));
  ok(hl.some(r => r.u.name === '99Tc' && r.iso), 'the half-life search finds the 6 h isomer of 99Tc');
  const al = await E.byLine('a', 5304, 5); console.log('     alpha lines at 5304 +- 5 keV:', al.map(r => `${r.st.name} ${r.e} (${r.i})`).join(' | '));
  ok(al[0].st.name === '210Po' && al[0].e === 5304.3 && al[0].i === 100, 'the nearest measured alpha line to 5304 keV is 210Po, 5304.3 keV, 100%');
  const be = E.byDecay('beta', 18.6, 1); ok(be.some(r => r.st.name === '3H'), `beta-minus with Q near 18.6 keV: ${be.map(r => r.st.name + ' ' + E.keV(r.e)).join(', ')}`);
  const pa = E.parents(E.find('208Pb')); console.log('     208Pb is fed by:', pa.map(r => `${r.from.name} ${E.modeText(r.b.code)} ${E.percent(r.b.share)}`).join(' | '));
  ok(pa.some(r => r.from.name === '208Tl') && pa.some(r => r.from.name === '212Po'), '208Pb is fed by 208Tl and 212Po');
  ok(Math.abs(E.specificActivity(E.find('226Ra')) / 3.7e10 - 1) < 0.02, `226Ra: ${E.count(E.specificActivity(E.find('226Ra')))} Bq/g (one curie is 3.7e10)`); }

// 2d. isomers and lines from ENSDF
{ const share = (from, to) => (E.branches(E.find(from)).find(b => b.to && b.to.name === to) || { share: 0 }).share;
  for (const [from, to, lo, hi] of [['99Mo', '99mTc', 0.870, 0.890], ['137Cs', '137mBa', 0.940, 0.950], ['234Th', '234mPa', 0.99, 1], ['131I', '131mXe', 0.010, 0.012], ['135I', '135mXe', 0.15, 0.18], ['95Zr', '95mNb', 0.008, 0.013], ['113Sn', '113mIn', 0.999, 1]])
    ok(share(from, to) >= lo && share(from, to) <= hi, `${from} ends in ${to} in ${E.percent(share(from, to))} of its decays`);
  ok(E.find('207Bi') && !E.get(82, 125).states.some(s => s.s > 0), '207mPb (0.8 s, drops to the ground state) is folded into 207Bi decay, not a tile');
  const u8 = E.network(E.find('238U'));
  await E.loadLines([...u8.nodes.map(nd => nd.st), ...['208Tl', '60Co', '40K', '137mBa', '137Cs', '99mTc', '22Na'].map(E.find)]);
  const line = (name, code, e) => (E.lines(E.find(name), code) || { g: [], a: [] });
  const g = (name, code, e) => (line(name, code).g.find(l => Math.abs(l[0] - e) < 0.3) || [0, 0])[1], a = (name, e) => (line(name, 'a').a.find(l => Math.abs(l[0] - e) < 1) || [0, 0])[1];
  for (const [name, code, e, want, tol] of [['214Bi', 'B-', 609.3, 45.5, 0.6], ['214Pb', 'B-', 351.9, 35.6, 0.6], ['208Tl', 'B-', 2614.5, 99.75, 0.1], ['60Co', 'B-', 1332.5, 99.98, 0.02], ['40K', 'EC', 1460.8, 99.5, 0.6], ['137mBa', 'IT', 661.66, 89.9, 0.3], ['99mTc', 'IT', 140.5, 89, 1], ['234mPa', 'B-', 1001.0, 0.84, 0.03], ['226Ra', 'a', 186.2, 3.6, 0.2], ['22Na', 'EC', 1274.5, 99.94, 0.05]])
    ok(Math.abs(g(name, code, e) - want) <= tol, `${name}: ${e} keV, ${g(name, code, e)} photons per 100 ${code} decays`);
  ok(g('137Cs', 'B-', 661.66) === 0, 'the 662 keV line is under 137mBa, not under 137Cs');
  ok(a('210Po', 5304.3) === 100 && Math.abs(a('226Ra', 4784.3) - 93.84) < 0.3 && Math.abs(a('238U', 4198) - 79) < 2, `alpha lines: 210Po 5304.3 keV ${a('210Po', 5304.3)}%, 226Ra 4784.3 keV ${a('226Ra', 4784.3)}%, 238U 4198 keV ${a('238U', 4198)}%`);
  const k40 = (await E.byLine('g', 1460.8, 1, 1)).filter(r => r.i > 50).map(r => r.st.name); ok(k40.includes('40K'), `strong gamma lines within 1 keV of 1460.8: ${k40.join(', ')}`);
  const top = E.chainLines(u8, E.evolve(u8, Infinity).gone).slice(0, 6);
  console.log('     238U network, gamma per 100 atoms:', top.map(l => `${l.e} ${u8.nodes[l.from].st.name} ${(l.x * 100).toFixed(2)}`).join(' | '));
  ok(top[0].e === 609.32 && Math.abs(top[0].x - 0.4545 * 0.9998) < 0.002, 'the strongest line of the 238U network is 609.3 keV of 214Bi, 45.4 per 100 atoms');
  ok(E.lines(E.find('232Th'), 'a') === null && (await E.loadLines([E.find('232Th')]), E.lines(E.find('232Th'), 'a').a.length > 0), 'a state has no lines until they are fetched');
  console.log('     the totals of the table of lines, and what the API answers: in the site\'s tests (tests/test_app.py)'); }

// 3. networks
const th = net('232Th'), u8 = net('238U');
console.log('     232Th:', th.nodes.length, 'nuclides,', th.edges.length, 'branches | 238U:', u8.nodes.length, 'nuclides,', u8.edges.length, 'branches');
ok(Math.abs(node(th, '208Tl').reach - 0.3592) < 1e-4, `208Tl is reached by ${E.percent(node(th, '208Tl').reach)} of 232Th atoms (212Bi alpha branch)`);
ok(Math.abs(node(th, '212Po').reach - 0.6406) < 2e-4, `212Po by ${E.percent(node(th, '212Po').reach)}`);
ok(rel(node(th, '208Pb').reach, 1) < 1e-6, `208Pb collects ${E.percent(node(th, '208Pb').reach)}`);
ok(Math.abs(node(u8, '206Pb').reach - (1 - 5.44e-7)) < 1e-7, `206Pb collects all of 238U but the fission share: ${node(u8, '206Pb').reach}`);
ok(Math.abs(node(u8, '218At').reach - 0.0002) < 5e-5, `218At (beta branch of 218Po) is reached by ${E.percent(node(u8, '218At').reach)}`);
for (const nt of [th, u8]) ok(nt.edges.every(e => e.to < 0 || e.to > e.from), `${nt.start.name}: parents come before daughters`);
let biggest = null, loops = 0;
for (const u of E.states.values()) { if (!u.modes.length) continue; const nt = E.network(u); if (!biggest || nt.nodes.length > biggest.nodes.length) biggest = nt; loops += nt.edges.some(e => e.loop); const ends = nt.nodes.reduce((s, nd) => s + (nd.lambda === 0 ? nd.reach : 0), 0) + nt.edges.reduce((s, e) => s + (e.to < 0 ? e.flow : 0), 0); if (Math.abs(ends - 1) > 1e-9) { bad++; console.log('FAIL ends of', u.name, ends); } }
ok(true, `every network's ends (stable, no decay listed, fission, not given) add up to 1; loops found: ${loops}`);
console.log('     largest network:', biggest.start.name, biggest.nodes.length, 'nuclides,', biggest.edges.length, 'branches, depth', Math.max(...biggest.nodes.map(n => n.depth)));

// 4. time
const sr = net('90Sr'), lS = node(sr, '90Sr').lambda, lY = node(sr, '90Y').lambda;
for (const t of [3600, 86400 * 3, E.YEAR_S * 10, E.YEAR_S * 300]) {
  const ev = E.evolve(sr, t), want = lS / (lY - lS) * (Math.exp(-lS * t) - Math.exp(-lY * t));
  ok(rel(ev.here[node(sr, '90Y').k], want) < 1e-9 && rel(ev.here[0], Math.exp(-lS * t)) < 1e-12, `90Sr > 90Y > 90Zr after ${E.timeShort(Math.log10(t))}: 90Y share ${ev.here[1].toExponential(6)} matches the closed formula`);
}
{ // tiny numbers: one second of 238U
  const ev = E.evolve(u8, 1), lU = node(u8, '238U').lambda, lT = node(u8, '234Th').lambda, lM = node(u8, '234mPa').lambda;
  ok(rel(ev.here[node(u8, '234Th').k], lU) < 1e-6, `238U for 1 s: 234Th share ${ev.here[node(u8, '234Th').k].toExponential(4)} (lambda t = ${lU.toExponential(4)})`);
  ok(rel(ev.here[node(u8, '234mPa').k], 0.993302 * lU * lT / 2) < 5e-3, `238U for 1 s: 234mPa share ${ev.here[node(u8, '234mPa').k].toExponential(4)} (leading term ${(0.993302 * lU * lT / 2).toExponential(4)})`);
  ok(rel(ev.here[node(u8, '234U').k], 0.993302 * 0.9984 * lU * lT * lM / 6) < 1e-2, `238U for 1 s: 234U share ${ev.here[node(u8, '234U').k].toExponential(4)} (leading term ${(0.993302 * 0.9984 * lU * lT * lM / 6).toExponential(4)})`);
  ok(rel(ev.gone[0], lU) < 1e-9, `238U for 1 s: decays so far ${ev.gone[0].toExponential(6)}`);
}
for (const [nt, t] of [[u8, 1e3], [u8, E.YEAR_S * 1e6], [u8, E.YEAR_S * 4.5e9], [th, E.YEAR_S * 30], [biggest, 10], [net('252Cf'), E.YEAR_S * 20]]) {
  const t0 = Date.now(), ev = E.evolve(nt, t), ms = Date.now() - t0;
  ok(Math.abs(total(nt, ev) - 1) < 1e-9 && ev.here.every(x => x >= 0), `${nt.start.name} after ${E.timeShort(Math.log10(t))}: shares add up to 1 (miss ${(total(nt, ev) - 1).toExponential(1)}), ${ms} ms`);
}
{ const far = E.evolve(th, 1e30), end = E.evolve(th, Infinity);
  ok(th.nodes.every((nd, k) => Math.abs(far.here[k] - end.here[k]) < 1e-9 && Math.abs(far.gone[k] - end.gone[k]) < 1e-9), '232Th after 10^30 s agrees with the end state'); }
{ // secular equilibrium: after 1000 years of 226Ra, 222Rn activity equals 226Ra activity
  const ra = net('226Ra'), ev = E.evolve(ra, E.YEAR_S * 100), a = k => ra.nodes[k].lambda * ev.here[k];
  ok(rel(a(node(ra, '222Rn').k), a(0)) < 1e-4 && rel(a(node(ra, '214Bi').k), a(0)) < 1e-3, `226Ra after 100 y: 222Rn and 214Bi decay at the rate of 226Ra (ratios ${(a(node(ra, '222Rn').k) / a(0)).toFixed(6)}, ${(a(node(ra, '214Bi').k) / a(0)).toFixed(6)})`);
  ok(a(node(ra, '210Po').k) / a(0) < 0.97 && a(node(ra, '210Po').k) / a(0) > 0.9, `...and 210Po, held back by 210Pb (22 y), is at ${(a(node(ra, '210Po').k) / a(0)).toFixed(4)} of it`); }

// 4b. activity against time, as shares of the starting nuclide's activity at the start
{ const mo = net('99Mo'), h = E.history(mo, 60, 86400 * 400, 8), k = node(mo, '99mTc').k, lM = mo.nodes[0].lambda, lT = mo.nodes[k].lambda, f = mo.edges.find(e => e.from === 0 && e.to === k).share;
  const want = t => f * lT / (lT - lM) * (Math.exp(-lM * t) - Math.exp(-lT * t));
  ok(h.t.every((t, i) => want(t) < 1e-30 || rel(h.a[k][i], want(t)) < 1e-9 && rel(h.a[0][i], Math.exp(-lM * t)) < 1e-9), `99Mo > 99mTc: the activity matches the closed formula at ${h.t.length} times`);
  const top = h.t[h.a[k].indexOf(Math.max(...h.a[k]))] / 3600, exact = Math.log(lT / lM) / (lT - lM) / 3600;
  ok(Math.abs(Math.log(top / exact)) < 0.09, `99mTc is highest after ${exact.toFixed(1)} h, between the times next to it (${top.toFixed(1)} h)`); }
for (const nt of [u8, th, biggest]) {
  const lt = nt.nodes.filter(nd => nd.kind === 'unstable').map(nd => nd.st.lt), t0 = Date.now(), h = E.history(nt, Math.pow(10, Math.min(...lt) - 4), Math.pow(10, Math.max(...lt) + 2), 8), ms = Date.now() - t0; let worst = 0;
  for (let i = 0; i < h.t.length; i += 61) { const ev = E.evolve(nt, h.t[i]); nt.nodes.forEach((nd, k) => { const a = nd.lambda * ev.here[k] / nt.nodes[0].lambda; if (a > 1e-100) worst = Math.max(worst, rel(h.a[k][i], a)); }); }
  ok(worst < 1e-9 && h.t.every((t, i) => !i || t > h.t[i - 1]) && h.a.every(a => a.every(x => x >= 0 && x < 1 + 1e-9)), `${nt.start.name}: activities at ${h.t.length} times agree with where the atoms are (worst ${worst.toExponential(1)}), ${ms} ms`);
}

// 5. text
for (const [got, want] of [[E.timeShort(Math.log10(3633)), '1.01 h'], [E.timeShort(E.find('238U').lt), '4.46 × 10⁹ y'], [E.percent(0.3592), '35.92%'], [E.percent(2.2e-12), '2.2 × 10⁻¹⁰%'], [E.count(359.2), '359'], [E.count(2.5e21), '2.5 × 10²¹'], [E.massText(6.02214076e23, 238), '240 g'], [E.count(9.999994e20), '1 × 10²¹'], [E.percent(9.99e-8), '1 × 10⁻⁵%'], [E.timeShort(Math.log10(9.9996e9 * 31557600)), '1 × 10¹⁰ y'], [E.count(999999.4), '999,999'], [E.modeText('2B-'), '2β⁻'], [E.family('2B-').main, 'beta'], [E.family('14C').main, 'cluster'], [E.family('IT').main, 'it'], [E.modeText('B-2n'), 'β⁻2n'], [E.modeText('14C'), '¹⁴C'], [E.modeText('EC+B+'), 'ε+β⁺']])
  ok(got === want, `"${got}"`);
ok(E.find('u-238') === E.find('238U') && E.find('Rn222').name === '222Rn', 'the finder reads u-238 and Rn222');
ok(E.find('99mTc') === E.find('Tc-99m') && E.find('99mTc').s === 1 && E.find('178m2Hf').name === '178m2Hf' && E.find('180mTa') === null, 'the finder reads 99mTc, Tc-99m and 178m2Hf; 180mTa (no decay modes in NuDat) is not followed');
console.log(bad ? `${bad} FAILED` : 'all checks passed');
process.exit(bad ? 1 : 0);
