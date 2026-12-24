// Builds the playbill's numbers from the data already packed for ../pdg-history
// (the PDG's SQLite file, see that piece's tools/bake.py) and from the PDG's own key to its
// technique codes, tools/technique.txt (https://pdg.lbl.gov/rpp/encoders/technique.txt,
// "report generated November 17, 2014").
// Writes pdg-playbill.json in the playground's work folder; tools/tables.py stores it in the database,
// where the page asks for it.
//   node tools/bake.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { H, chunkOf, work } from '../../pdg-history/tools/load.mjs';
const here = path.dirname(fileURLToPath(import.meta.url));

// ---- the PDG's key, with its typesetting macros spelled out
const key = {};
let keyDate = '';
for (const line of readFileSync(path.join(here, 'technique.txt'), 'utf8').split('\n')) {
  const d = /REPORT GENERATED (.*\d{4})/.exec(line);
  if (d) keyDate = d[1].trim();
  const m = /^ (\S+)\s{2,}(\S.*)$/.exec(line);
  if (m && m[1] !== 'CODE') key[m[1]] = m[2].trim()
    .replace(/\s*#def\{endash\}\s*/g, ' – ').replace(/#def\{Dzero\}/g, 'D0').replace(/#d\{B Bbar\}/g, 'B B̄').replace(/#[dp]\{gamma gamma\}/g, 'γγ')
    .replace(/#[dp]\{gamma\}/g, 'γ').replace(/#greek\{pi\}/g, 'π').replace(/#d\{e\+ e-\}/g, 'e⁺e⁻').replace(/#chemical\{(\w+)\}/g, '$1').replace(/\s+/g, ' ').replace(/\.$/, '');
}
// ---- left off every bill: codes that are not an experiment's own measurement but an analysis of
// other people's data, a review, a fit, theory, a lattice calculation, or a bound drawn from astronomy
// or cosmology. The list is this page's, made by reading the key's names; L+P is not in the key and is
// here because its two papers are Laurent-Pietarinen analyses (SVARC 2014, ANISOVICH 2017A).
// Combinations made by the experiments themselves (COMB, TEVA, LEP) stay on.
const OFF = new Set(['DPWA', 'IPWA', 'BPWA', 'MPWA', 'PWA', 'ARGD', 'SPED', 'RVUE', 'FIT', 'THEO', 'LATT', 'COSM', 'ASTR', 'CMB', 'CIB', 'L+P']);
// ---- the kinds of act that stay: 0 a named detector or collaboration, 1 a kind of apparatus, 2 a code the key does not have
const GENERIC = new Set(['BC', 'HBC', 'DBC', 'HLBC', 'HEBC', 'HDBC', 'FBC', 'PBC', 'XEBC', 'HYBR', 'CNTR', 'SPEC', 'ASPK', 'OSPK', 'SPRK', 'STRC', 'WIRE', 'MWPC', 'EMUL', 'CC', 'CCD', 'CALO', 'CHER', 'BOLO', 'BDMP',
  'LASR', 'INDU', 'HFS', 'HPGE', 'HEPT', 'IACT', 'LSW', 'GEN', 'MBR', 'MDRP', 'MICA', 'MLEV', 'MMS', 'MRS', 'NMR', 'PLAS', 'REDE', 'SILI', 'SQID', 'TOF', 'TRAP', 'VLBI', 'ELEC']);
const kindOf = (c) => !key[c] ? 2 : GENERIC.has(c) ? 1 : 0;

// ---- fields of physics: each is a set of the Review's sections. The grouping is this page's.
// Mesons and baryons are split where the Review's own order turns from light to heavy flavour.
const FIELDS = [
  ['neutrinos', 'neutrino physics', 'Neutrino Properties, Number of Neutrino Types, Double-β Decay, Neutrino Mixing, Heavy Neutral Leptons'],
  ['heavy flavour', 'heavy flavour', 'the c and b quarks, charm and bottom mesons and baryons, c c̄ and b b̄ states, tetraquarks and pentaquarks'],
  ['light hadrons', 'light hadrons', 'the light quarks, light unflavoured and strange mesons, and the N, Δ, Λ, Σ, Ξ and Ω baryons, p and n among them'],
  ['bosons, Higgs, top', 'gauge bosons, the Higgs and the top quark', 'γ, g, graviton, W, Z, H and t'],
  ['charged leptons', 'the charged leptons', 'e, μ and τ'],
  ['searches', 'searches for new particles', 'every other section: axions, new heavy bosons, further Higgs bosons, supersymmetry, dark matter, monopoles, free quarks, a fourth generation, compositeness, extra dimensions, technicolor']
];
const ID = { nu: ['S066', 'S007', 'S076', 'S067', 'S077'], heavyQ: ['Q004', 'Q005'], lightQ: ['Q001', 'Q002', 'Q003', 'Q123'], boson: ['S000', 'G021', 'G033', 'S043', 'S044', 'S126', 'Q007'], lepton: ['S003', 'S004', 'S035'] };
const rootList = H.nodes.filter((n) => n.parent < 0), place = {};
rootList.forEach((r, i) => { place[r.id] = i; });
const fieldOf = (r) => ID.nu.includes(r.id) ? 0
  : r.flags === 'M' ? (place[r.id] >= place.S031 ? 1 : 2)        // from D± on: charm, bottom, quarkonia, tetraquarks
  : r.flags === 'B' ? (place[r.id] >= place.S033 ? 1 : 2)        // from Λc+ on: charm and bottom baryons, pentaquarks
  : ID.heavyQ.includes(r.id) ? 1 : ID.lightQ.includes(r.id) ? 2 : ID.boson.includes(r.id) ? 3 : ID.lepton.includes(r.id) ? 4 : 5;

// ---- every measurement of the 2026 Listings, by its code
const acts = {}, roots = [], rootIx = {}, qs = [], qIx = {};
const rootOf = (n) => { const r = H.rootOf(n); if (rootIx[r.id] == null) { rootIx[r.id] = roots.length; roots.push(H.html(r)); } return rootIx[r.id]; };
const qOf = (n) => { if (qIx[n.id] == null) { qIx[n.id] = qs.length; qs.push([n.id, H.html(n), rootOf(n)]); } return qIx[n.id]; };
const act = (c) => acts[c] || (acts[c] = { c, n: 0, used: 0, refs: new Set(), by: {}, byf: {}, roots: {}, hold: 0, solo: 0, top: [] });
const fyr = (a, f, y) => a.byf[f + ':' + y] || (a.byf[f + ':' + y] = [f, y, 0, 0, 0]);
const yr = (a, y) => a.by[y] || (a.by[y] = [0, 0, 0]);
const off = {};
let total = 0, blank = 0;
for (const n of H.nodes) {
  const c = chunkOf(n);
  if (!c || !c.q[n.id] || !c.q[n.id].m) continue;
  for (const r of c.q[n.id].m) {
    total++;
    if (!r[1]) { blank++; continue; }
    if (OFF.has(r[1])) { (off[r[1]] || (off[r[1]] = [r[1], key[r[1]] || '', 0, 0]))[2]++; continue; }
    const ref = c.refs[r[0]], a = act(r[1]), y = yr(a, ref[1]);
    a.n++; y[0]++; a.refs.add(String(ref[0]).trim());
    const fy = fyr(a, fieldOf(H.rootOf(n)), ref[1]);
    fy[2]++;
    if (r[8]) { a.used++; y[1]++; fy[3]++; }
    const ri = rootOf(n); a.roots[ri] = (a.roots[ri] || 0) + 1;
  }
}
// ---- who holds each Summary Table value of the latest edition.
// Two or more used measurements with errors: each one's share of a plain weighted mean, 1/error².
// Exactly one used measurement with a value: it holds the whole value.  Anything else: not traced.
const book = { values: 0, several: 0, single: 0, untraced: 0, limits: 0, uncoded: 0, off: 0, onBill: 0, byYear: {} };
const lone = [];
for (const n of H.nodes) {
  const c = chunkOf(n);
  if (!c || !c.q[n.id] || !c.q[n.id].d) continue;
  const Q = H.quantity(n.id, c);
  Q.series.forEach((S) => {
    const p = S.pts[S.pts.length - 1];
    if (!S.s || p.e !== H.last) return;
    if (!H.isValue(p)) { if (p.lt === 'U' || p.lt === 'L') book.limits++; return; }
    book.values++;
    const I = H.ideogram(Q, S);
    let rows;
    if (I) { let sw = 0; rows = I.rows.map((r) => { const w = 1 / ((r.sp + r.sm) / 2) ** 2; sw += w; return [r.m, w]; }); rows.forEach((r) => { r[1] /= sw; }); book.several++; }
    else { const u = Q.meas.filter((m) => m.used && !m.lt && m.vv != null); if (u.length !== 1) { book.untraced++; return; } rows = [[u[0], 1]]; book.single++; }
    for (const [m, w] of rows) {
      if (!m.tecn) { book.uncoded += w; continue; }
      if (OFF.has(m.tecn)) { book.off += w; off[m.tecn][3] += w; continue; }
      book.onBill += w; book.byYear[m.year] = (book.byYear[m.year] || 0) + w;
      const a = act(m.tecn);
      a.hold += w; yr(a, m.year)[2] += w; fyr(a, fieldOf(H.rootOf(n)), m.year)[4] += w;
      if (rows.length === 1) a.solo++;
      a.top.push([n, w, m.year, m.ref, n.ne]);
      if (w > 0.5) lone.push([m.year, n, m.tecn, m.ref, w]);
    }
  });
}
book.traced = book.several + book.single;
const ys = Object.keys(book.byYear).map(Number).sort((a, b) => a - b);
let acc = 0;
for (const y of ys) { acc += book.byYear[y]; if (book.median == null && acc >= book.onBill / 2) book.median = y; }
book.before = {};
for (const Y of [1980, 1990, 2000, 2010]) book.before[Y] = Math.round(10 * ys.filter((y) => y < Y).reduce((s, y) => s + book.byYear[y], 0)) / 10;
book.byYear = ys.map((y) => [y, Math.round(100 * book.byYear[y]) / 100]);
for (const k of ['uncoded', 'off', 'onBill']) book[k] = Math.round(100 * book[k]) / 100;
lone.sort((a, b) => a[0] - b[0] || b[4] - a[4]);

const r2 = (x) => Math.round(100 * x) / 100;
const list = Object.values(acts).sort((a, b) => b.n - a.n || (a.c < b.c ? -1 : 1)).map((a) => [
  a.c, key[a.c] || '', kindOf(a.c), a.n, a.used, a.refs.size, r2(a.hold), a.solo,
  Object.keys(a.by).map(Number).sort((x, y) => x - y).map((y) => [y, a.by[y][0], a.by[y][1], r2(a.by[y][2])]),
  Object.entries(a.roots).sort((x, y) => y[1] - x[1]).slice(0, 6).map(([i, k]) => [+i, k]),
  a.top.sort((x, y) => y[1] - x[1] || y[4] - x[4] || x[2] - y[2]).slice(0, 12).map((t) => [qOf(t[0]), r2(t[1]), t[2], t[3]]),
  Object.values(a.byf).sort((x, y) => x[0] - y[0] || x[1] - y[1]).map((f) => [f[0], f[1], f[2], f[3], r2(f[4])])
]);
const keyed = list.filter((a) => a[2] !== 2);
const offList = Object.values(off).sort((a, b) => b[2] - a[2]).map((o) => [o[0], o[1], o[2], Math.round(10 * o[3]) / 10]);
const offMeas = offList.reduce((s2, o) => s2 + o[2], 0);
const out = {
  info: { citation: H.info.citation, file: H.file, release: H.info.data_release_timestamp, license: H.info.license, edition: H.editions[H.last], keyDate, keyUrl: 'https://pdg.lbl.gov/rpp/encoders/technique.txt' },
  total, blank, coded: total - blank, codes: list.length + offList.length, off: offList, offMeas, shown: total - blank - offMeas, keyed: keyed.length, keyedMeas: keyed.reduce((s, a) => s + a[3], 0),
  fields: FIELDS, book, oldest: lone.slice(0, 14).map((o) => [o[0], qOf(o[1]), o[2], o[3], r2(o[4])]), acts: list, roots, q: qs
};
const s = JSON.stringify(out);
writeFileSync(path.join(work, 'pdg-playbill.json'), s + '\n');
console.log('measurements', total, '| with a code', total - blank, '| left off', offMeas, 'under', offList.length, 'codes | on the bills', out.shown, 'under', list.length, 'codes | of those in the key', keyed.length, 'covering', out.keyedMeas);
console.log('left off:', offList.map((o) => o[0] + ' ' + o[2] + ' (' + o[3] + ')').join(', '));
console.log('kinds (codes, measurements):', [0, 1, 2].map((k) => list.filter((a) => a[2] === k).length + ' / ' + list.filter((a) => a[2] === k).reduce((s2, a) => s2 + a[3], 0)).join(' ; '));
console.log('fields (rows, codes, values held):', FIELDS.map((f, i) => f[0] + ' ' + list.reduce((s2, a) => s2 + a[11].filter((x) => x[0] === i).reduce((t, x) => t + x[2], 0), 0) + ' / ' + list.filter((a) => a[11].some((x) => x[0] === i)).length + ' / ' + list.reduce((s2, a) => s2 + a[11].filter((x) => x[0] === i).reduce((t, x) => t + x[4], 0), 0).toFixed(0)).join(' ; '));
console.log('searches are:', rootList.filter((r) => fieldOf(r) === 5).map((r) => H.text(r).slice(0, 24)).join(' | '));
console.log('book:', JSON.stringify({ ...book, byYear: undefined }));
console.log('sum of holdings', (list.reduce((s2, a) => s2 + a[6], 0) + book.uncoded + book.off).toFixed(1), '|', s.length, 'bytes | quantities named', qs.length);
