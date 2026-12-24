// Checks of the playbill's own rules: the bills and the setting of blocks.
//   node tools/check.mjs
// The numbers come from the site's API, as they do on the page, so the site has to be running:
//   uv run uvicorn playground.app:app          (in the repository's folder; this script asks http://127.0.0.1:8000)
//   PLAYGROUND=http://127.0.0.1:8765 node tools/check.mjs          for a site somewhere else
// `uv run pytest` starts one of its own for this.
import { createRequire } from 'node:module';
const SITE = (process.env.PLAYGROUND || 'http://127.0.0.1:8000').replace(/\/$/, '');
try { const answer = await fetch(SITE + '/api/pdg-playbill/bill'); if (!answer.ok) throw new Error(answer.status + ' from ' + answer.url); globalThis.BILL = await answer.json(); }
catch (e) { console.log(`FAIL the site at ${SITE} did not give what was asked for (${e.cause?.code || e.message}): start it, or name it in PLAYGROUND`); process.exit(1); }
const P = createRequire(import.meta.url)('../core.js')(globalThis.BILL), B = P.B;
let bad = 0;
const ok = (name, cond, got) => { if (!cond) bad++; console.log((cond ? 'ok   ' : 'FAIL ') + name + (got !== undefined ? '  [' + got + ']' : '')); };
ok('years 1951 to 2026', P.y0 === 1951 && P.y1 === 2026);
const b68 = P.bill('year', 1968);
ok('1968: bubble chambers top the bill with 56 of 139', b68[0].act.c === 'HBC' && b68[0].w === 56 && P.perYear[1968].n === 139 && b68.reduce((s, x) => s + x.w, 0) === 139, b68.slice(0, 3).map((x) => x.act.c + ' ' + x.w).join(', '));
const all = P.bill('all');
ok('all years: 407 codes, 35,001 measurements, BaBar first', all.length === 407 && all.reduce((s, x) => s + x.w, 0) === 35001 && B.shown === 35001 && all[0].act.c === 'BABR' && all[0].w === 3359);
const offCodes = B.off.map((o) => o[0]);
ok('left off: 15 codes, 7,917 rows, none of them on a bill; 35,001 + 7,917 = the 42,918 coded', B.off.length === 15 && B.offMeas === 7917 && B.shown + B.offMeas === B.coded && B.coded === 42918 && B.codes === 422 && offCodes.every((c) => !P.byCode[c]) && ['DPWA', 'IPWA', 'RVUE', 'FIT', 'THEO', 'LATT', 'COSM', 'ASTR', 'L+P'].every((c) => offCodes.includes(c)), offCodes.join(' '));
ok('combinations by the experiments stay: LEP, TEVA, COMB', ['LEP', 'TEVA', 'COMB'].every((c) => P.byCode[c] && P.byCode[c].kind === 0));
ok('without the analyses: HBC tops 1974 with 76, LHCb tops 2015', P.bill('year', 1974)[0].act.c === 'HBC' && P.bill('year', 1974)[0].w === 76 && P.bill('year', 2015)[0].act.c === 'LHCB', P.bill('year', 2015).slice(0, 3).map((x) => x.act.c + ' ' + x.w).join(', '));
const now = P.bill('today');
ok('today: LHCb holds most, then BES III, BaBar, Belle', now.slice(0, 4).map((x) => x.act.c).join() === 'LHCB,BES3,BABR,BELL', now.slice(0, 4).map((x) => x.act.c + ' ' + x.w).join(', '));
ok('kinds: HBC apparatus, BABR named, BEL2 newer than the key', [P.byCode.HBC.kind, P.byCode.BABR.kind, P.byCode.BEL2.kind].join() === '1,0,2' && P.byCode.BEL2.name === '');
const K = B.book, heldNow = now.reduce((s, x) => s + x.w, 0);
ok('today: the bill holds 5,032 values; with 527 left off and 87 uncoded that is the 5,646 traced', Math.abs(heldNow - K.onBill) < 0.6 && Math.abs(K.onBill + K.off + K.uncoded - K.traced) < 0.2 && K.traced === 5646, heldNow.toFixed(1));
ok('macros of the key spelled out', P.byCode.ALEP.name === 'ALEPH – CERN LEP detector' && !P.acts.some((a) => /[#{}]/.test(a.name)), P.byCode.ALEP.name);
// every bill, every year: blocks tile the sheet and area is in proportion to weight
let worst = 0, n = 0;
for (const [mode, y] of [['all'], ['today'], ...P.years().map((yy) => ['year', yy])]) {
  const list = P.bill(mode, y), k = P.headliners(list), big = list.slice(0, k);
  if (!big.length) continue;
  const W = 640, H = 470, cells = P.layout(big, W, H), tot = big.reduce((s, x) => s + x.w, 0);
  let area = 0;
  for (const c of cells) { area += c.w * c.h; worst = Math.max(worst, Math.abs(c.w * c.h / (W * H) - c.item.w / tot)); if (c.x < -1e-6 || c.y < -1e-6 || c.x + c.w > W + 1e-6 || c.y + c.h > H + 1e-6) worst = 1; }
  if (Math.abs(area - W * H) > 1e-6 * W * H || cells.length !== big.length) worst = 1;
  if (k < Math.min(3, list.length) || k > 28) worst = 1;
  n++;
}
ok('blocks fill the sheet with area in proportion to weight, on all ' + n + ' bills', worst < 1e-9, worst.toExponential(1));
ok('find: by code, by start of code, by name', P.find('hbc')[0].c === 'HBC' && P.find('bubble').some((a) => a.c === 'HLBC') && P.find('belle')[0].c === 'BELL');
ok('quantities named for the links; the oldest holders are all experiments', B.q.every((q) => q[0] && q[1] && B.roots[q[2]]) && B.oldest.length === 14 && B.oldest[0][0] === 1965 && B.oldest[0][3] === 'PJERROU 1965B' && B.oldest.every((o) => P.byCode[o[2]]));

// fields of physics: every row lies in exactly one
ok('six fields; each act’s rows and holdings split among them exactly', B.fields.length === 6 && P.acts.every((a) => a.f.reduce((s, f) => s + (f ? f.n : 0), 0) === a.n && Math.abs(a.f.reduce((s, f) => s + (f ? f.hold : 0), 0) - a.hold) < 0.06));
const fieldRows = B.fields.map((f, i) => P.bill('all', 0, i).reduce((s, x) => s + x.w, 0));
ok('rows by field add up to the 35,001: neutrinos 697, heavy flavour 17,535, light hadrons 7,765', fieldRows.reduce((s, x) => s + x, 0) === 35001 && fieldRows[0] === 697 && fieldRows[1] === 17535 && fieldRows[2] === 7765, fieldRows.join(' '));
const nu = P.bill('all', 0, 0), nu98 = P.bill('year', 1998, 0);
ok('neutrino bill: Super-Kamiokande first over all years', nu[0].act.c === 'SKAM', nu.slice(0, 5).map((x) => x.act.c + ' ' + x.w).join(', '));
ok('  a year’s neutrino bill is what the year’s counts say', nu98.reduce((s, x) => s + x.w, 0) === P.yearly(0)[1998].n && nu98.length === P.yearly(0)[1998].acts, nu98.map((x) => x.act.c + ' ' + x.w).join(', '));
ok('  searches hold no value with an error', P.bill('today', 0, 5).length === 0 && P.bill('all', 0, 5).length > 200);
console.log(bad ? bad + ' checks FAILED' : 'all checks passed');
process.exit(bad ? 1 : 0);
