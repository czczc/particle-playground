// Runs the engine over every identifier and works out how old error bars fared against the latest
// edition, and the largest moves between editions. Writes pdg-history-stats.json in the playground's
// work folder; tools/tables.py stores it in the database, where the page asks for it.
//   node tools/stats.mjs
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { H, all, chunkOf, work } from './load.mjs';
const years = H.editions.filter((y) => y >= 1964 && y < H.editions[H.last]);
const R = H.reportCard(all, years);
const cal = years.map((y) => R.cal[y]).filter((c) => c.n >= 50);
const jumps = R.jumps.slice(0, 120).map((j) => [j.id, j.from, j.to, Math.round(j.pull * 10) / 10]);
let scaled = 0, units = 0, broken = 0, series = 0;
all((n, Q) => { for (const S of Q.series) { series++; if (S.notes.some((x) => x.kind === 'scale')) scaled++; if (S.notes.some((x) => x.kind === 'unit')) units++; if (S.hasBreak) broken++; } });
// where the measurements disagree: Summary Table values of the latest edition printed with a scale factor of 2 or more
const tense = [];
let withS = 0, ideograms = 0;
all((n, Q) => Q.series.forEach((S, si) => {
  const p = S.pts[S.pts.length - 1];
  if (!S.s || p.e !== H.last) return;
  if (H.ideogram(Q, S)) ideograms++;
  if (p.sf > 1.005) withS++;
  if (p.sf >= 2) tense.push([n.id, p.sf, si, H.ideogram(Q, S) ? 1 : 0]);
}));
tense.sort((a, b) => b[1] - a[1]);
// searches: entries with ten or more published limits. A decay mode stands for the block that measures it.
const found = [], through = new Set();
for (const n of H.nodes) {
  const c = chunkOf(n);
  if (!c || !c.q[n.id]) continue;
  const Q = H.quantity(n.id, c), lim = Q.meas.filter((m) => m.lt === 'U' || m.lt === 'L');
  if (Q.measFrom && Q.measFrom !== n) through.add(Q.measFrom.id);
  if (lim.length >= 10) found.push([n.id, lim.length, Math.min(...lim.map((m) => m.year)), Math.max(...lim.map((m) => m.year))]);
}
const hunts = found.filter((h) => !through.has(h[0]));
const out = { cal, jumps, counted: R.counted, moves3: R.jumps.length, moves5: R.jumps.filter((j) => Math.abs(j.pull) >= 5).length, series, scaled, units, broken, tense, withS, ideograms, hunts };
writeFileSync(path.join(work, 'pdg-history-stats.json'), JSON.stringify(out) + '\n');
console.log('summary-table series with a value and an error:', R.counted, '| series', series, 'rescaled by a power of ten', scaled, 'unit converted', units, 'with a break', broken);
for (const c of cal) if ([1970, 1980, 1990, 1994, 1998, 2002, 2006, 2010, 2014, 2018, 2022, 2025].includes(c.year))
  console.log(c.year, 'n', c.n, 'same', c.same, 'within 1,2,3:', (100 * c.w1 / c.n).toFixed(1), (100 * c.w2 / c.n).toFixed(1), (100 * c.w3 / c.n).toFixed(1), 'beyond 5:', c.over5, 'set aside (break):', c.broken);
console.log('moves of 3 old error bars or more:', out.moves3, 'of 5 or more:', out.moves5);
for (const j of jumps.slice(0, 45)) console.log(' ', String(j[3]).padStart(7), j[0].padEnd(9), j[1] + '→' + j[2], H.text(H.byId[j[0]]).slice(0, 70), '|', H.text(H.rootOf(H.byId[j[0]])).slice(0, 20));
console.log('summary values of the latest edition with a scale factor above 1:', withS, '| of 2 or more:', tense.length, '(with an ideogram:', tense.filter((t) => t[3]).length + ')', '| summary series with an ideogram:', ideograms);
console.log('entries with ten or more limits:', hunts.length, '(', found.length - hunts.length, 'blocks stand behind a decay mode that is listed )');
