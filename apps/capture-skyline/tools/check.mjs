// node tools/check.mjs : checks the numbers behind the page (no browser needed)
// The datasets and the level schemes come from the site's API, as they do on the page, so the site has to be running:
//   uv run uvicorn playground.app:app          (in the repository's folder; this script asks http://127.0.0.1:8000)
//   PLAYGROUND=http://127.0.0.1:8765 node tools/check.mjs          for a site somewhere else
// `uv run pytest` starts one of its own for this.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
const here = dirname(fileURLToPath(import.meta.url));
globalThis.window = globalThis;
const SITE = (process.env.PLAYGROUND || 'http://127.0.0.1:8000').replace(/\/$/, '');
globalThis.CAPTURE_API = SITE + '/api/capture-skyline/';
try { const answer = await fetch(SITE + '/api/capture-skyline/datasets'); if (!answer.ok) throw new Error(answer.status + ' from ' + answer.url); globalThis.CAPGAM = await answer.json(); }
catch (e) { console.log(`FAIL the site at ${SITE} did not give what was asked for (${e.cause?.code || e.message}): start it, or name it in PLAYGROUND`); process.exit(1); }
for (const f of ['core.js', 'cascade-core.js', 'scheme2d.js']) (0, eval)(readFileSync(join(here, '..', f), 'utf8'));
const { DS, books, findNucleus, findLines, parseMaterial, mix, fmtTok, fmtXs } = globalThis.CORE;
let bad = 0;
const ok = (name, cond, note = '') => { console.log((cond ? 'ok   ' : 'FAIL ') + name + (note ? '  [' + note + ']' : '')); if (!cond) bad++; };
const one = q => findNucleus(q)[0];
const share = (m, name) => (m.rows.find(r => r.name === name) || { share: 0 }).share;
const mat = t => { const p = parseMaterial(t); if (p.error) throw new Error(p.error); return mix(p.comps); };

ok('287 datasets, 79,038 lines', DS.length === 287 && DS.reduce((s, d) => s + d.n, 0) === 79038);
ok('lines sorted by energy in every dataset', DS.every(d => d.E.every((e, j) => j === 0 || e >= d.E[j - 1])));
const H = one('H1'), Ar = one('40Ar'), Gd = one('gd157'), Fe = one('Fe-56'), Cl = one('cl35');
ok('hydrogen: one line, 2223.245(3) keV, 100 per 100 captures', H.n === 1 && fmtTok(H.toks[0]) === '2223.245(3)' && H.I[0] === 100);
ok('hydrogen roof 2224.57 keV (deuteron binding energy)', Math.abs(H.sn - 2224.57) < 0.02, H.sn);
ok('argon-40: 45 lines, cross section 0.66(1) b, roof 6098.9 keV', Ar.n === 45 && fmtXs(Ar) === '0.66(1) b' && Math.abs(Ar.sn - 6098.9) < 0.1, Ar.sn);
const j4745 = Ar.toks.findIndex(t => t.startsWith('4745.0'));
ok('argon-40: 4745.0(8) keV is primary, 51.15 per 100 captures', Ar.P[j4745] === '1' && Math.abs(Ar.I[j4745] - 51.15) < 1e-6);
ok('gadolinium-157: cross section 254,000 b', Gd.xs[0] === 254000, fmtXs(Gd));
ok('iron-56 roof 7646.1 keV, chlorine-35 roof 8579.8 keV', Math.abs(Fe.sn - 7646.1) < 0.1 && Math.abs(Cl.sn - 8579.8) < 0.1, Fe.sn + ' ' + Cl.sn);
const bH = books(H), bFe = books(Fe);
ok('books: hydrogen lines carry 2223.2 of 2224.6 keV', Math.abs(bH.carried - 2223.245) < 1e-6);
ok('books: iron-56 lines carry within 3% of the roof', Math.abs(bFe.carried / Fe.sn - 1) < 0.03, (bFe.carried / Fe.sn).toFixed(3));
const near = findLines(2223.245, 1);
ok('line search 2223.2 +- 1 keV finds hydrogen', near.some(r => r.d === H), near.length + ' lines');
ok('nucleus search: "argon" gives 36Ar and 40Ar', findNucleus('argon').map(d => d.name).join() === '³⁶Ar,⁴⁰Ar');

const water = mat('H2O');
ok('water: 99.9% of captures on hydrogen-1', share(water, '¹H') > 0.999, share(water, '¹H').toFixed(5));
const gd01 = mat('H2O 99.9 + Gd 0.1'), gd001 = mat('H2O 99.99 + Gd 0.01');
const gdShare = m => m.rows.filter(r => r.z === 64).reduce((s, r) => s + r.share, 0);
ok('water + 0.1% Gd by mass: about 90% of captures on Gd', Math.abs(gdShare(gd01) - 0.89) < 0.02, gdShare(gd01).toFixed(4));
ok('water + 0.01% Gd by mass: about half of captures on Gd', Math.abs(gdShare(gd001) - 0.46) < 0.03, gdShare(gd001).toFixed(4));
ok('  of the Gd captures, 157Gd takes about 81%', Math.abs(share(gd01, '¹⁵⁷Gd') / gdShare(gd01) - 0.815) < 0.01, (share(gd01, '¹⁵⁷Gd') / gdShare(gd01)).toFixed(4));
const lar = mat('Ar');
ok('liquid argon: shares add to 1; 36Ar takes a few percent', Math.abs(lar.rows.reduce((s, r) => s + r.share, 0) - 1) < 1e-12 && share(lar, '³⁶Ar') > 0.02 && share(lar, '³⁶Ar') < 0.04, share(lar, '³⁶Ar').toFixed(4));
ok('liquid argon: 38Ar is reported as missing from CapGam', lar.missing.some(m => m.name === '³⁸Ar'));
const salt = mat('D2O 99.8 + NaCl 0.2');
ok('heavy water + 0.2% salt: chlorine-35 takes most captures', share(salt, '³⁵Cl') > 0.5, share(salt, '³⁵Cl').toFixed(4));
ok('a formula with brackets parses: Gd2(SO4)3', !parseMaterial('Gd2(SO4)3').error && parseMaterial('Gd2(SO4)3').comps[0].atoms.get('O') === 12);
ok('nonsense is refused', !!parseMaterial('Xx2').error && !!parseMaterial('H2O + Gd').error);
// what the caption in the sky says
{ const seen = new Set(), T = []; for (const d of DS) { const k = d.z * 1000 + d.a; if (!seen.has(k)) { seen.add(k); T.push(d); } }
  let pairs = 0, taller = 0;
  for (const d of T) if ((d.a - d.z) % 2 === 1) for (const e of T) if (e.z === d.z && Math.abs(e.a - d.a) === 1) { pairs++; if (d.sn > e.sn) taller++; }
  ok('caption: 260 targets; in all 118 neighbouring isotope pairs the odd-neutron target has the higher roof', T.length === 260 && pairs === 118 && taller === 118, taller + ' of ' + pairs);
  const low = T.filter(d => d.a > 40).sort((x, y) => x.sn - y.sn).slice(0, 2);
  ok('caption: the two lowest roofs past calcium are 208Pb (N = 126) and 136Xe (N = 82)', low.map(d => d.name + ' N=' + (d.a - d.z)).join() === '²⁰⁸Pb N=126,¹³⁶Xe N=82', low.map(d => d.sn).join());
}
// ---- one capture at a time (levels.js, cascade-core.js) ----
{ const { load, brief, scheme, capture, routes, grade } = globalThis.CASCADE, U = 931494.10242;
  ok('no scheme in brief before the first is fetched', brief(H) === null);
  try { for (let k = 0; k < DS.length; k += 24) await Promise.all(DS.slice(k, k + 24).map(load)); }
  catch (e) { console.log(`FAIL the site at ${SITE} did not give what was asked for (${e.cause?.code || e.message}): start it, or name it in PLAYGROUND`); process.exit(1); }
  const walkable = DS.filter(d => grade(scheme(d)).ok);
  ok('level schemes for all 287 datasets; 246 can be walked from a capture state', DS.length === 287 && walkable.length === 246, walkable.length);
  ok('the list of schemes in brief says the same of every one: its levels, and whether it can be walked', DS.every(d => brief(d).levels === scheme(d).lv.length && grade(brief(d)).ok === grade(scheme(d)).ok));
  const sH = scheme(H), eH = capture(sH), rH = eH.steps[0].t.E ** 2 / (2 * 2 * U);
  ok('hydrogen: one gamma ray of 2223.245 keV plus 1.327 keV of recoil is the 2224.57 keV released', eH.steps.length === 1 && Math.abs(eH.steps[0].t.E + rH - H.sn) < 0.02, (eH.steps[0].t.E + rH).toFixed(3));
  const sAr = scheme(Ar), top = routes(sAr, 1)[0];
  ok('argon-40: the commonest route is 4745.0 > 1186.8 > 167.3, in 44.7% of captures', top.path.map(t => t.tok.split(' ')[0]).join('>') === '4745.0>1186.8>167.3' && Math.abs(top.p - 0.447) < 0.002, (top.p * 100).toFixed(2) + '%');
  ok('argon-40: listed primaries cover 93.3 of 100 captures; 3.04 gamma rays per capture', Math.abs(sAr.stats.coverage - 93.27) < 0.05 && Math.abs(sAr.stats.photons - 3.04) < 0.01, sAr.stats.coverage.toFixed(2) + ' ' + sAr.stats.photons.toFixed(3));
  let seed = 12345; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const N = 40000, cnt = new Map(); let worst = 0, ground = 0, n4745 = 0;
  for (let k = 0; k < N; k++) {
    const ev = capture(sAr, rnd); if (ev.end !== 'ground') continue; ground++;
    // level by level the falls add up to the capture state exactly; the gamma energies plus recoil do so within their uncertainties
    const drop = ev.steps.reduce((a, s) => a + sAr.lv[s.t.from].e - sAr.lv[s.t.to].e, 0), sum = ev.steps.reduce((a, s) => a + s.t.E + s.t.E ** 2 / (2 * 41 * U), 0);
    if (Math.abs(drop - sAr.lv[sAr.cap].e) > 1e-6) worst = 1e9; worst = Math.max(worst, Math.abs(sum - sAr.lv[sAr.cap].e));
    if (ev.steps[0].t.tok.startsWith('4745.0')) n4745++;
  }
  ok('argon-40, 40,000 captures: every one that reaches the ground falls exactly 6098.9 keV; gamma rays + recoil agree within 3 keV', worst < 3, 'worst ' + worst.toFixed(2) + ' keV, ' + (ground / N * 100).toFixed(1) + '% reach the ground');
  ok('argon-40, 40,000 captures: the 4745.0 keV primary starts 54.8% of them', Math.abs(n4745 / N - 51.15 / 93.2744) < 0.01, (n4745 / N * 100).toFixed(2) + '%');
  const sFe = scheme(Fe);
  ok('iron-56: 59% of walks stop on the 14.4 keV level, for which the dataset lists no gamma ray', Math.abs(sFe.stats.stuck[0].level.e - 14.41) < 0.05 && Math.abs(sFe.stats.stuck[0].p - 0.594) < 0.01, sFe.stats.stuck[0].level.e + ' ' + sFe.stats.stuck[0].p.toFixed(3));
  ok('gadolinium-157: listed primaries cover only 18 of 100 captures', Math.abs(scheme(Gd).stats.coverage - 18.2) < 0.2, scheme(Gd).stats.coverage.toFixed(1));
}
// ---- the flat level scheme and its PDF (scheme2d.js) ----
{ const { layout, pdf, count } = globalThis.SCHEME2D, sAr = globalThis.CASCADE.scheme(Ar);
  const L = layout(sAr, 0), texts = L.P.filter(p => p.k === 'text').map(p => p.s);
  ok('argon-40 drawing: all 38 placed gamma rays and 21 levels; 4745.0 labelled with 51.2 per 100 captures', L.shown === 38 && L.levels === 21 && texts.includes('4745.0  51.2') && texts.includes('6098.9  capture state'));
  ok('argon-40 drawing: the cuts keep 11, 23, 31 and 38 gamma rays', [0.05, 0.01, 0.001, 0].map(c => count(sAr, c)).join() === '11,23,31,38');
  const doc = pdf(L), offs = [...doc.matchAll(/(\d{10}) 00000 n /g)].map(m => +m[1]), xr = +doc.match(/startxref\n(\d+)/)[1];
  ok('PDF: plain ASCII, every object where the table says, table where the trailer says', /^[\x00-\x7f]*$/.test(doc) && doc.startsWith('%PDF-1.4') && offs.length === 7 && offs.every((o, i) => doc.startsWith((i + 1) + ' 0 obj', o)) && doc.startsWith('xref', xr) && doc.trimEnd().endsWith('%%EOF'));
  const len = +doc.match(/\/Length (\d+)/)[1], st = doc.indexOf('stream\n') + 7;
  ok('PDF: the stream is as long as it says', doc.startsWith('\nendstream', st + len));
}
const over = DS.filter(d => d.E[d.n - 1] > d.sn + 5).map(d => d.dsid + ' ' + d.E[d.n - 1] + ' > ' + d.sn);
console.log('\nnote: datasets with a line more than 5 keV above the roof:', over);
const big = DS.filter(d => d.abs && books(d).carried > 1.1 * d.sn).map(d => d.name + ' ' + (books(d).carried / d.sn).toFixed(2));
console.log('note: normalized datasets whose lines carry more than 110% of the roof:', big.join(', '));
console.log(bad ? '\n' + bad + ' FAILED' : '\nall ok');
process.exit(bad ? 1 : 0);
