// Checks of the engine against values read off the database by hand and against itself.
//   node tools/check.mjs
import { H, chunkOf, all } from './load.mjs';
let bad = 0;
const ok = (name, cond, got) => { if (!cond) bad++; console.log((cond ? 'ok   ' : 'FAIL ') + name + (got !== undefined ? '  [' + got + ']' : '')); };
const Qof = (id) => H.quantity(id, chunkOf(H.byId[id]));
const at = (S, y) => S.pts.filter((p) => p.year === y)[0];
const txt = (p) => H.plain(H.valueHTML(p.dv, p.p10, p.pct, p.unit));

// data as packed
ok('54 editions, 1958 to 2026', H.editions.length === 54 && H.editions[0] === 1958 && H.editions[53] === 2026);
ok('index has the neutron lifetime since 1958', H.byId.S017T.e0 === 1958 && H.byId.S017T.nm === 30, H.byId.S017T.ne + ' editions');

// one history, read against the SQLite file by hand
const n = Qof('S017T'), N = n.main;
ok('neutron lifetime: one series through all editions', n.series.length === 1 && N.pts.length === 52, N.pts.length);
ok('1958: 1040 ± 130 s', at(N, 1958).v === 1040 && at(N, 1958).ep === 130 && txt(at(N, 1958)) === '1040 ± 130 s', txt(at(N, 1958)));
ok('1990: 888.6 ± 3.5 s, scale factor 1.34', txt(at(N, 1990)) === '888.6 ± 3.5 s' && at(N, 1990).sf === 1.34);
ok('2026: 878.3 ± 0.4 s', txt(at(N, 2026)) === '878.3 ± 0.4 s');
ok('2011 moved by −5.1 old error bars', Math.abs(at(N, 2011).pull - (881.5466 - 885.6949) / 0.81318) < 0.01, at(N, 2011).pull.toFixed(2));
ok('1990 against 2026: −2.94 error bars', Math.abs(H.pull(at(N, 1990), at(N, 2026)) + 2.942) < 0.01, H.pull(at(N, 1990), at(N, 2026)).toFixed(3));
ok('30 measurements, 8 used, the first MUSEDINOVIC 2025', n.meas.length === 30 && n.meas.filter((m) => m.used).length === 8 && n.meas[0].ref === 'MUSEDINOVIC 2025');
ok('asymmetric error kept', n.meas[0].ep > n.meas[0].en && Math.abs(n.meas[0].ep - 0.2973) < 1e-3);

// units and stored powers of ten
const chi = Qof('M081M').main;
ok('χb2(2P) mass: GeV editions converted to MeV, no jump', chi.unit === 'MeV' && Math.abs(at(chi, 2012).vv - 10268.65) < 1e-6 && Math.abs(at(chi, 2013).pull) < 0.01);
const bs = Qof('S086TFS').main;
ok('Bs flavour-specific lifetime: editions before 2008 rescaled by 10^-12', bs.notes.some((x) => x.kind === 'scale' && x.k === -12 && x.before === 2008) && Math.abs(at(bs, 2007).vv - 1.417e-12) < 1e-18);
ok('  and printed as (141.7 ± 4.2) × 10^−14 s in 2008', txt(at(bs, 2008)) === '(141.7 ± 4.2) × 10^−14 s', txt(at(bs, 2008)));
const zr = Qof('S044R20').series.filter((s) => s.key === 'listings fit')[0];
ok('Γ(Z→hadrons)/Γ(Z→ll): the 1994 inversion is a break, not a move', at(zr, 1994).brk === true);
const hw = Qof('S126W').main;
ok('Higgs width: a limit that became a value, GeV to MeV', at(hw, 2017).lt === 'U' && Math.abs(at(hw, 2017).vv - 13) < 1e-9 && H.isValue(at(hw, 2026)));

// two rows in one edition: the orderings of Δm²32
const dm = Qof('S067DM1');
const nor = dm.series.filter((s) => /normal/i.test(s.pts[s.pts.length - 1].comment))[0], inv = dm.series.filter((s) => /inverted/i.test(s.pts[s.pts.length - 1].comment))[0];
ok('Δm²32: normal and inverted are two series', !!nor && !!inv && nor !== inv);
ok('  normal stays positive and unbroken', nor.pts.every((p) => p.v == null || p.v > 0) && !nor.hasBreak, nor.pts.length + ' editions');
ok('  inverted changes sign in 2018, marked as a break', at(inv, 2017).v > 0 && at(inv, 2018).v < 0 && at(inv, 2018).brk === true);
ok('  the long history is the main series', dm.main === nor);

// limits and decay modes
const meg = Qof('S004.4');
ok('μ → e γ: upper limits, 1990 < 4.9e-11, 2026 < 1.5e-13', meg.main.limit && at(meg.main, 1990).lt === 'U' && Math.abs(at(meg.main, 1990).v - 4.9e-11) < 1e-15 && at(meg.main, 2026).v === 1.5e-13);
ok('  its measurements come from the block Γ(μ → e γ)/Γ(total)', meg.measFrom && meg.measFrom.id === 'S004R3' && meg.meas.length === 12 && meg.meas[0].ref === 'AFANACIEV 2025A');

// names
const names = { 'S013.4': 'K^0_L → π± e∓ ν_e', 'S067P13': 'sin^2(θ_13)', 'S067DM1': 'Δm^2_32', 'S004.4': 'μ− → e− γ', 'S017T': 'n mean life', 'M081M': 'χ_b2(2P) mass' };
for (const [id, want] of Object.entries(names)) { const got = H.text(H.byId[id]).replace(/_\^/g, '^'); ok('name ' + id, got.replace(/\s+/g, ' ') === want || H.text(H.byId[id]) === want, H.text(H.byId[id])); }
ok('value text: asymmetric errors and powers', H.plain(H.valueHTML('2.32+0.12-0.08', -3, 0, 'eV**2')) === '(2.32+0.12_−0.08) × 10^−3 eV^2', H.plain(H.valueHTML('2.32+0.12-0.08', -3, 0, 'eV**2')));
ok('value text: percent', H.plain(H.valueHTML('12+-4', -2, 1, '')) === '(12 ± 4)%');
ok('value text: limit', H.plain(H.valueHTML('<4.9E-11', 0, 0, '')) === '< 4.9 × 10^−11');

// search
const first = (q) => H.search(q, 3)[0].id;
ok('find: neutron lifetime', first('neutron lifetime') === 'S017T');
ok('find: W mass', first('W mass') === 'S043M');
ok('find: theta 13', first('theta 13') === 'S067P13');
ok('find: an identifier', first('s017t') === 'S017T');

// the report card, recounted without the engine's own loop
const R = H.reportCard(all, [1990]);
let nn = 0, w1 = 0, w2 = 0, w3 = 0;
all((node, Q) => {
  const S = Q.main; if (!S || !S.s || S.limit) return;
  const a = at(S, 1990), b = S.pts[S.pts.length - 1];
  if (!a || b.year !== 2026 || !H.isValue(a) || !H.isValue(b) || a === b) return;
  if (S.pts.some((p) => p.brk && p.year > 1990)) return;
  const z = Math.abs((b.vv - a.vv) / (b.vv > a.vv ? a.epp : a.enn));
  nn++; if (z <= 1) w1++; if (z <= 2) w2++; if (z <= 3) w3++;
});
const c = R.cal[1990];
ok('report card 1990: counted twice, the same', c.n === nn && c.w1 === w1 && c.w2 === w2 && c.w3 === w3, `${nn}: ${(100 * w1 / nn).toFixed(1)}% ${(100 * w2 / nn).toFixed(1)}% ${(100 * w3 / nn).toFixed(1)}%`);
ok('  the neutron lifetime is one of them, outside 2 and inside 3', Math.abs(H.pull(at(N, 1990), at(N, 2026))) > 2 && Math.abs(H.pull(at(N, 1990), at(N, 2026))) < 3);

// the ideogram: the measurements used for the latest value, and their chi-squared about it
const I = H.ideogram(n, N);
let sw = 0, swx = 0;
for (const r of I.rows) { const w = 1 / ((r.sp + r.sm) / 2) ** 2; sw += w; swx += w * r.x; }
ok('ideogram, neutron lifetime: 8 measurements, their weighted mean is the book’s 878.3 s', I.rows.length === 8 && Math.abs(swx / sw - 878.3) < 0.05, (swx / sw).toFixed(3));
ok('  χ² = 23.8 about the book’s value, √(χ²/7) = 1.84 against the printed S = 1.81', Math.abs(I.chi2 - 23.77) < 0.02 && Math.abs(I.s - 1.843) < 0.002 && I.book.sf === 1.81, I.chi2.toFixed(2) + ' ' + I.s.toFixed(3));
ok('  the curve peaks between the two groups of results, nearer the precise ones', I.curve(877.8) > I.curve(878.3) && I.curve(878.3) > I.curve(881.5));
const In = H.ideogram(dm, nor), Ii = H.ideogram(dm, inv);
ok('ideogram, Δm²32: normal keeps 9 and leaves out the 6 of the inverted ordering', In.rows.length === 9 && In.left === 6 && In.rows.every((r) => r.x > 0) && /normal/i.test(In.rows[0].m.comment), In.rows.length + ' kept, ' + In.left + ' left out');
ok('  inverted keeps the 6 with negative values', Ii.rows.length === 6 && Ii.rows.every((r) => r.x < 0), Ii.rows.length);
ok('no ideogram for a limit or for one measurement', H.ideogram(meg, meg.main) === null);

// a printed text that disagrees with its own stored number
const mgm = Qof('S066MGM').main, mg = at(mgm, 2026);
ok('ν magnetic moment 2026: stored 6.4e-12, text reads 6.4 × 10^−10, flagged as 10² apart', mg.v === 6.4e-12 && txt(mg) === '< 6.4 × 10^−10 μ(B)' && H.textOff(mg) === -2, txt(mg));
ok('  the neutron lifetime text agrees with its number', H.textOff(at(N, 2026)) === 0 && n.meas.every((m) => H.textOff(m) === 0));
let offNow = 0;
all((node, Q) => { for (const S of Q.series) { const p = S.pts[S.pts.length - 1]; if (S.s && p.e === H.last && H.textOff(p)) offNow++; } });
ok('  four Summary Table values of 2026 are flagged (e, p and n electric dipole moments, ν magnetic moment)', offNow === 4 && ['S003EDM', 'S016EDM', 'S017EDM'].every((id) => { const S = Qof(id).main; return H.textOff(S.pts[S.pts.length - 1]) !== 0; }), offNow);

// the two lists tools/stats.mjs made (the site's tests compare them with what the API gives the page)
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { work } from './load.mjs';
const ST = JSON.parse(readFileSync(path.join(work, 'pdg-history-stats.json'), 'utf8')), huntIds = ST.hunts.map((h) => h[0]);
ok('174 values printed with S of 2 or more, the largest 7.22 for the Ξc(2970)0 mass', ST.tense.length === 174 && ST.tense[0][0] === 'B130M0' && ST.tense[0][1] === 7.22 && ST.tense.every((t) => H.byId[t[0]] && t[1] >= 2));
ok('158 entries with ten or more limits; μ → e γ stands for its block', ST.hunts.length === 158 && huntIds.includes('S004.4') && !huntIds.includes('S004R3') && huntIds.includes('S066MGM') && huntIds.includes('S076H0N'));
const hg = ST.hunts.find((h) => h[0] === 'S066MGM'), mq = Qof('S066MGM');
ok('  ν magnetic moment: its count and years recounted from the measurements', hg[1] === mq.meas.filter((m) => m.lt === 'U' || m.lt === 'L').length && hg[2] === 1957 && hg[3] === 2025, hg.slice(1).join(' '));
console.log(bad ? bad + ' checks FAILED' : 'all checks passed');
process.exit(bad ? 1 : 0);
