// node tools/check.mjs : checks core.js against numbers known without it, with the data of a running site:
//   PLAYGROUND=http://127.0.0.1:8765 node tools/check.mjs          (without it, port 8000); `uv run pytest` starts one.
import { readFileSync } from 'node:fs'; import { fileURLToPath } from 'node:url'; import path from 'node:path';
const here = path.dirname(fileURLToPath(import.meta.url)), SITE = (process.env.PLAYGROUND || 'http://127.0.0.1:8000').replace(/\/$/, '');
globalThis.window = globalThis; globalThis.CAPTURE_API = SITE + '/api/capture-skyline/';
const get = async p => { const r = await fetch(SITE + p); if (!r.ok) throw new Error(r.status + ' from ' + r.url); return r.json(); };
try { [globalThis.CAPGAM, globalThis.CAPTURE_DATA] = await Promise.all([get('/api/capture-skyline/datasets'), get('/api/neutron-captures/data')]); }
catch (e) { console.log(`FAIL ${SITE} did not answer (${e.cause?.code || e.message})`); process.exit(1); }
for (const f of ['../../capture-skyline/core.js', '../../capture-skyline/cascade-core.js', '../core.js']) (0, eval)(readFileSync(path.join(here, f), 'utf8'));
const { TARGETS, target, sample, lines, way, together, number, fits } = globalThis.CAPTURES, { DS } = globalThis.CORE;
let bad = 0; const ok = (c, m) => { if (!c) bad++; console.log(c ? 'ok  ' : 'FAIL', m); }, near = (x, y, part, m) => ok(Math.abs(x / y - 1) <= part, `${m}: ${+x.toPrecision(5)} (${y})`);
const share = (r, id) => (r.rows.find(x => x.t.id === id)?.share || 0) * 100, line = (r, id, E) => r.lines.find(l => l.t.id === id && Math.abs(l.E - E) < 0.6), of = t => lines(sample(t));

// 1. samples as typed
ok(['Ar', '40Ar', 'Ar-40', 'H2O 99.9 Gd 0.1', 'H2O 99.9 + Gd 0.1', 'Fe 70 Cr 18 Ni 12', 'Gd2(SO4)3', 'argon_liquid', 'Liquid argon'].every(t => sample(t)) && ['', 'hello', 'Xx', 'Fe 70 Cr', '99Ar'].every(t => !sample(t)), 'what is a sample and what is not');
// 2. who captures: abundance by cross section by atoms
{ const w = of('H2O 99.9 Gd 0.1'), n = 0.001 / 157.25, h = 2 * 0.999 / 18.015; near(share(w, '157Gd') + share(w, '155Gd'), 100 * n * 48800 / (n * 48800 + h * 0.3326), 0.01, '% on gadolinium at 0.1% in water'); near(share(of('Ar'), '40Ar'), 100 * 0.996 * 0.66 / (0.996 * 0.66 + 0.00334 * 5.2), 0.002, '% on ⁴⁰Ar in argon'); ok(share(of('deuterium_dioxide_liquid'), '1H') === 0 && share(of('deuterium_dioxide_liquid'), '2H') > 50, 'heavy water captures on ²H'); }
{ const pb = of('Pb'), s = { '204Pb': 0.014 * 0.70, '206Pb': 0.241 * 0.0297, '207Pb': 0.221 * 0.649, '208Pb': 0.524 * 0.00023 }, all = Object.values(s).reduce((a, b) => a + b); near(share(pb, '207Pb'), 100 * s['207Pb'] / all, 0.05, '% on ²⁰⁷Pb in lead, by cross sections of the Atlas and ENDF'); }
for (const t of ['Fe', 'Cu', 'NaCl', 'H2O 99.9 Gd 0.1']) { const mine = of(t), m = globalThis.CORE.mix(globalThis.CORE.parseMaterial(t.replace(' Gd', ' + Gd')).comps); ok(m.rows.every(r => Math.abs(100 * r.share - share(mine, r.a + (globalThis.CAPGAM.sym[r.z]))) < 0.6), `${t}: the shares are those of Capture Skyline`); }
// 3. lines per 100 captures
near(line(of('CH2'), '1H', 2223.245).I, 99.5, 0.002, '2223 keV in polyethylene'); near(line(of('40Ar'), '40Ar', 4745).I, 51.15, 1e-3, '4745 keV of ⁴⁰Ar'); near(line(of('157Gd'), '157Gd', 181.94).I, 18.3, 0.03, '182 keV of ¹⁵⁷Gd (EGAF: 7200 b of the element)');
{ const fe = of('Fe'), l = line(fe, '56Fe', 7631.18); near(l.I, l.own * share(fe, '56Fe') / 100, 1e-9, '7631 keV of iron goes with the share of ⁵⁶Fe'); }
// 4. which datasets count per capture
ok(['53Cr', '54Fe', '65Cu', '51V'].every(k => target[k].counts && target[k].use[0].scale === 'found') && ['52Cr', '162Dy', '190Os'].every(k => !target[k].counts) && ['1H', '40Ar', '157Gd', '35Cl'].every(k => target[k].use[0].scale === 'listed'), 'by the energy a capture has');
{ const n = { listed: 0, found: 0, none: 0, measured: 0 }; DS.forEach(d => n[d.scale]++); n.found += n.measured || 0; ok(n.listed + n.found + n.none === 287, `${n.listed} as listed, ${n.found} found to be, ${n.none} not`); const w = of('Cr'); ok(w.left.map(r => r.t.id).join() === '52Cr' && !w.lines.some(l => l.t.id === '52Cr'), '⁵²Cr is named and its lines are left out'); ok(of('52Cr').relative && Math.max(...of('52Cr').lines.map(l => l.I)) === 100, 'alone it is relative'); }
// gadolinium, against the IAEA's cross sections in barns per atom of the element, of which its σ is 48800
{ const gd = of('Gd'); for (const [id, E, b, part] of [['157Gd', 181.93, 7200, 0.05], ['157Gd', 79.51, 4010, 0.05], ['157Gd', 944.17, 3090, 0.12], ['155Gd', 88.97, 1380, 0.05], ['155Gd', 199.21, 2020, 0.05]]) near(line(gd, id, E).I, 100 * b / 48800, part, `${E} keV per 100 captures in gadolinium`); }
// 5. one capture, against walks drawn at random
const { load, capture } = globalThis.CASCADE, { scheme } = globalThis.CAPTURES;
for (const [id, E] of [['40Ar', 4745], ['40Ar', 167.3], ['35Cl', 1164.86], ['58Ni', 465]]) {
  const d = target[id].use[0]; await load(d); const s = scheme(d), t = way(s, { E }), with_ = together(s, t); let seen = 0; const got = new Map(), N = 60000; let x = 7; const rnd = () => { x = x + 0x6D2B79F5 | 0; let r = Math.imul(x ^ x >>> 15, 1 | x); r = r + Math.imul(r ^ r >>> 7, 61 | r) ^ r; return ((r ^ r >>> 14) >>> 0) / 4294967296; };          // mulberry32
  const many = new Float64Array(16); for (let i = 0; i < N; i++) { const st = capture(s, rnd).steps.filter(q => q.kind === 'gamma'); many[Math.min(15, st.length)]++; if (!st.some(q => q.t === t)) continue; seen++; for (const q of st) if (q.t !== t) got.set(q.t, (got.get(q.t) || 0) + 1); }
  const worst = Math.max(...with_.slice(0, 6).map(w => Math.abs(w.chance - (got.get(w.t) || 0) / seen) / Math.sqrt(w.chance * (1 - w.chance) / seen + 1e-9)));
  ok(worst < 4.5, `${id} ${E} keV: the six likeliest beside it agree with ${seen} walks to ${worst.toFixed(1)} σ (first ${with_[0].t.E} keV, ${(100 * with_[0].chance).toFixed(1)}%)`);
  const m = number(s); ok(Math.abs([...m].reduce((a, b) => a + b, 0) - 1) < 1e-6 && Math.max(...m.map((p, i) => Math.abs(p - many[i] / N))) < 0.01, `and the number of γ rays, ${m.reduce((a, p, i) => a + p * i, 0).toFixed(2)} on average`);
}
{ const d = target['40Ar'].use[0], s = scheme(d); near(together(s, way(s, { E: 4745 })).find(w => Math.abs(w.t.E - 1186.8) < 0.1).chance, 0.814, 0.01, '1187 keV beside 4745 keV in ⁴⁰Ar'); }
{ const d = target['155Gd'].use[0]; await load(d); const s = scheme(d), c = together(s, way(s, { E: 199.219 })).find(w => Math.abs(w.t.E - 88.97) < 0.01).chance; near(c, 1 / 4.88, 0.01, '89 keV beside 199 keV in ¹⁵⁶Gd, whose conversion coefficient is 3.88'); const feed = s.trans.filter(t => t.to === s.gs && t.ri).reduce((a, t) => a + t.ri * (1 + (t.cc || 0)) * t.share, 0) * d.measured; ok(feed > 75 && feed < 100, `${feed.toFixed(0)} in 100 captures reach its ground state by listed γ rays`); }
// 6. the continuum of gadolinium: the energy of a capture, and what the model was not told
for (const id of ['155Gd', '157Gd']) {
  const { bins, step, facts } = globalThis.CAPTURES.CONTINUUM[id], d = target[id].use[0], [strong] = facts.lines, energy = bins.reduce((a, n, i) => a + n / 100 * (i + 0.5) * step, 0);
  ok(facts.factor > 0.92 && facts.factor < 1.08, `${id}: lines, continuum and electrons came to ${(1 / facts.factor).toFixed(2)} of the continuum's room before the scaling`); near(energy + d.carries * d.sn / 1000 + facts.electrons, d.sn / 1000, 0.03, 'MeV in a capture (a part of the listed lines is in both)');
  near(strong[2], strong[1], 0.15, `${strong[0]} keV per 100 captures, model beside measurement`); near(facts.width[0], facts.width[1], 0.2, 'mean radiative width of the resonances, meV'); ok(facts.ground > 3 && facts.ground < 7, `${facts.ground}% go to the ground state from the continuum (4.7 to 6.5 by Choi and others)`);
}
{ const w = of('H2O 99.9 Gd 0.1'), all = globalThis.CAPTURES.unlisted(w), one = globalThis.CAPTURES.unlisted(w, '157Gd'), sum = c => c.bins.reduce((a, b) => a + b, 0); ok(sum(one) < sum(all) && globalThis.CAPTURES.unlisted(of('Ar')) === null, `${sum(all).toFixed(0)} unlisted γ rays per 100 captures in water with gadolinium, none known of in argon`); }
// the paths down a scheme, and how many γ rays there are
{ const d = target['40Ar'].use[0], s = scheme(d), R = globalThis.CASCADE.routes(s, 1e5), sum = R.reduce((a, r) => a + r.p, 0), mean = number(s).reduce((a, p, i) => a + p * i, 0); near(sum, 1, 0.01, 'the shares of all paths of ⁴⁰Ar'); near(R.reduce((a, r) => a + r.p * r.path.reduce((b, t) => b + t.photon, 0), 0) / sum, mean, 0.01, 'their mean number of γ rays, beside the other way to count'); ok(R[0].path.map(t => Math.round(t.E)).join() === '4745,1187,167' && R.every(r => Math.abs(r.path.reduce((a, t) => a + t.E, 0) + (r.end === 'ground' ? 0 : s.lv[r.path.at(-1).to].e) - d.sn) < 6), 'the commonest is 4745, 1187 and 167 keV, and each has the energy of a capture'); }
{ const d = target['36Ar'].use[0]; await load(d); const own = lines({ one: target['36Ar'] }), all = of('Ar'); near(line(own, '36Ar', 8790.4).I, 10.9, 0.01, '8790 keV per 100 captures in ³⁶Ar'); near(line(all, '36Ar', 8790.4).I, 10.9 * share(all, '36Ar') / 100, 0.01, 'and in argon'); }
// 7. whole captures in a detector
{ const { createRequire } = await import('node:module'), need = createRequire(import.meta.url), up = p => path.join(here, '../..', p), api = p => get('/api/' + p);
  const NIM = need(up('neutron-in-matter/core.js'))(await api('neutron-in-matter/index'), p => api('neutron-in-matter/' + p)), SHIELD = need(up('shielding/core.js'))(NIM, p => api('shielding/' + p));
  const X = need(up('detector-response/core.js'))(NIM, SHIELD, p => { const [what, name] = p.split(/\/(.*)/); return api((what === 'capture' ? 'capture-skyline/levels/' : `detector-response/${what}/`) + encodeURIComponent(name)); });
  (0, eval)(readFileSync(path.join(here, '../summed.js'), 'utf8')); const { setup, suits, spec, random, light, alike, MEDIA, HOSTS } = globalThis.SUMMED, events = id => api('neutron-captures/events/' + id);
  const mean = h => h.reduce((a, n, b) => a + n * (b + 0.5) * 0.01, 0) / h.reduce((a, b) => a + b, 0), one = async (t, spec, n) => { const r = await setup(X, of(t).rows, spec, events); r.run(n); return r; };
  for (const [t, sn] of [['157Gd', 7.937], ['155Gd', 8.536], ['40Ar', 6.099], ['1H', 2.2246], ['113Cd', 9.043], ['35Cl', 8.580]]) { const r = await one(t, spec('scintillator_LAB', 10000), 3000); near(mean(r.hist[0]), sn, 0.012, `${t} in a tank of 100 m, where nothing gets out (${r.rows[0].source.how}), MeV`); }
  // argon in argon, against Detector Response's own captures at the same places
  { const r = await one('40Ar', spec('argon_liquid'), 20000), g = await X.detector(X.DETECTORS.find(d => d.id === 'lar')), R = random(3), iso = g.mat.parts.find(p => p.iso.a === 40).iso; let whole = 0; const n = 20000;
    for (let i = 0; i < n; i++) { let x, y; do { x = 2 * R() - 1; y = 2 * R() - 1; } while (x * x + y * y >= 1); const p = [x * g.r, y * g.r, (2 * R() - 1) * g.h], out = []; X.capture(iso, R, E => X.photon(g, E, p, X.isotropic(R), 0, R, out), e => out.push({ e })); if (out.reduce((a, d) => a + d.e, 0) > 0.98 * 6.099) whole++; }
    near(100 * r.whole[0] / r.n, 100 * whole / n, 0.03, 'captures in 100 seen whole in 2 m of argon, beside Detector Response'); }
  const w = await one('scintillator_LAB_Gd', spec('scintillator_LAB_Gd'), 30000), at = Array.from({ length: 1000 }, (_, i) => i / 100), f = w.rows.map((_, i) => w.seen(i, at, 0.01)), all = f.flat().reduce((a, b) => a + b, 0); near(all, 100 * (1 - w.hist.reduce((a, h) => a + h[0] + h[1], 0) / w.n), 0.01, 'the curves hold all captures that are seen');
  const top = i => at[f[i].indexOf(Math.max(...f[i].slice(200)))]; near(top(w.rows.findIndex(r => r.t.id === '157Gd')), 7.93, 0.01, 'the peak of ¹⁵⁷Gd, MeV'); near(top(w.rows.findIndex(r => r.t.id === '1H')), 2.22, 0.01, 'and of hydrogen');
  const home = t => { const h = suits(sample(t)); return (h.own ? '' : 'in ') + h.id; };
  ok([...Object.keys(MEDIA), ...HOSTS].every(id => sample(id)?.key === id && home(id) === id), 'the detectors are materials of the site');
  ok(['Ar', '40Ar', '136Xe', 'Ge'].map(home).join() === 'argon_liquid,argon_liquid,xenon_liquid_Xe,germanium_Ge' && ['Gd', '157Gd', 'NaCl', 'copper_Cu', 'C18H30 99.9 Gd 0.1'].every(t => home(t) === 'in scintillator_LAB') && ['H2O 99.9 Gd 0.1', 'D2O 99.8 NaCl 0.2', 'H2O'].every(t => home(t) === 'in water_liquid'), 'which targets are detectors themselves, and what the others are spread through');
  // water: an electron is itself, two share the light of less than their sum, and a capture on gadolinium is like an electron of 4 to 5 MeV in total energy (arXiv:2511.03921)
  ok([0.5, 1, 4, 8].every(T => Math.abs(alike(light(T)) - T) < 1e-6) && light(0.25) === 0 && light(0.28) > 0 && alike(2 * light(2)) < 3.9, 'the light of electrons in water');
  { const r = await one('157Gd', spec('water_liquid', 4000), 20000), h = r.hist[0], total = mean(h.map((n, b) => b < 30 ? 0 : n)) + 0.511; ok(total > 4 && total < 5, `a capture on ¹⁵⁷Gd in water looks like an electron of ${total.toFixed(2)} MeV total energy on average`); const p = await one('1H', spec('water_liquid', 4000), 20000); ok(mean(p.hist[0]) < 1.8, `and one on hydrogen, 2.22 MeV, like one of ${mean(p.hist[0]).toFixed(2)} MeV kinetic energy`); }
  near(share(of('water_Gd_003'), '157Gd') + share(of('water_Gd_003'), '155Gd'), 75, 0.07, '% on gadolinium in water with 0.03% (Super-Kamiokande)'); }
// 8. peaks
for (const [P, id] of [[[2223], '1H'], [[167, 1187, 4745], '40Ar'], [[7631, 7645, 6018], '56Fe'], [[1165, 6111, 517], '35Cl'], [[182, 944, 962, 1186], '157Gd'], [[558, 651], '113Cd'], [[7916, 278, 7638], '63Cu']]) ok(fits(P, 2)[0].t.id === id, `${P.join(', ')} keV fit ${id} best: ${fits(P, 2).slice(0, 3).map(f => f.t.id + ' ' + f.score.toFixed(2)).join(', ')}`);
// 9. peaks of whole captures: the energy of a capture, and which isotope is likeliest there
{ const { sums } = globalThis.CAPTURES, SN = globalThis.CAPTURE_DATA.sn, best = (p, id, s = 5, el) => sums(p, E => Math.max(4, 5 * s * Math.sqrt(E / 1000)), el, globalThis.CAPTURES.MATERIALS.find(m => m[0] === id)).map(g => g.fits[0]?.t.id).join();
  ok(TARGETS.filter(t => SN[t.id] && t.use.length && Math.abs(SN[t.id] - t.use[0].sn) > 12).length === 0, 'the energies of captures of CapGam and of NuDat agree'); near(SN['207Pb'], 7367.87, 1e-5, 'keV of a capture on ²⁰⁷Pb, which CapGam does not have');
  for (const [p, id, s, want] of [[[2223, 7937], 'scintillator_LAB', 5, '1H,157Gd'], [[7937, 8536], 'scintillator_LAB', 5, '157Gd,155Gd'], [[6099, 8787], 'argon_liquid', 5, '40Ar,36Ar'], [[9043], 'scintillator_LAB', 5, '113Cd'], [[6826], 'sodium_iodide_NaI', 2.4, '127I'], [[7368], 'germanium_Ge', 0.08, '207Pb'], [[500], 'argon_liquid', 5, '']]) ok(best(p, id, s) === want, `${p.join(' and ')} keV in ${id}: ${best(p, id, s) || 'nothing'}`);
  ok(best([7937], 'scintillator_LAB', 5, ['Sm', 'Cu']) === '149Sm', 'only samarium and copper'); }
ok(fits([2223], 2, ['Gd', 'Ru']).every(f => /Gd|Ru/.test(f.t.id)), 'only the elements asked for');
console.log(bad ? `${bad} failed` : 'all passed'); process.exit(bad ? 1 : 0);
