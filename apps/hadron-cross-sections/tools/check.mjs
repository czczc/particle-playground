// Checks of what the page is given and of what it works out (core.js).
//   node tools/check.mjs
// The measurements come from the site's API, as they do on the page, so the site has to be running:
//   uv run uvicorn playground.app:app          (in the repository's folder; this script asks http://127.0.0.1:8000)
//   PLAYGROUND=http://127.0.0.1:8765 node tools/check.mjs          for a site somewhere else
// `uv run pytest` starts one of its own for this.
// The numbers the points are compared with were read from the sources themselves: the PDG's files, HEPData's
// tables and the tables of the two papers. A number the build works out is kept to nine figures, so those are
// compared to a part in 10^8. What the page calculates on a nucleus is checked against the same integrals done
// another way, and then compared with the measured sets: the ranges it must stay in are the ones it was found in.
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const SITE = (process.env.PLAYGROUND || 'http://127.0.0.1:8000').replace(/\/$/, '');
const get = async path => { const a = await fetch(SITE + path).catch(e => ({ status: e.cause?.code || e.message })); return a.ok ? a.json() : null; };
const D = await get('/api/hadron-cross-sections/data');
if (!D) { console.log(`FAIL the site at ${SITE} did not give the measurements: start it, or name it in PLAYGROUND`); process.exit(1); }
const X = require('../core.js')(D);

let bad = 0;
function ok(cond, text) { console.log((cond ? '  ok   ' : '  FAIL ') + text); if (!cond) bad++; }
const near = (a, b, rel) => Math.abs(a / b - 1) <= rel;
const one = (sym, beam, word) => X.series(sym).find(s => s.beam === beam && s.word === word);
const mp = D.nucleons.p, mpi = D.beams['pi+'].mass, mk = D.beams['K+'].mass;

console.log('what there is');
{
  const by = {};
  for (const s of D.data) by[s.source] = (by[s.source] || 0) + s.points.length;
  ok(D.data.length === 229 && D.points === 6204 && D.targets.length === 29, `${D.data.length} sets, ${D.points} points, ${D.targets.length} targets`);
  ok(X.targetsOf().flatMap(t => X.series(t.sym)).every(s => !s.calc && s.points.every(q => q.source !== 'calculated')), 'no calculated value is among the measured series');
  ok(by.pdg === 5403 && by.hepdata === 779 && by.paper === 22, `${by.pdg} points of the PDG's files, ${by.hepdata} of HEPData, ${by.paper} of the two papers`);
  let wrong = 0, unsorted = 0, n = 0;
  for (const t of D.targets) for (const s of X.series(t.sym)) {
    n += s.points.length;
    for (const q of s.points) if (!(q.s > 0 && q.lo <= q.p && q.p <= q.hi && q.up >= 0 && q.dn >= 0 && q.ref)) wrong++;
    if (s.points.some((q, i) => i && q.p < s.points[i - 1].p)) unsorted++;
  }
  ok(n === D.points && !wrong && !unsorted, `every point is in a series, has a positive value, a momentum inside its bin and a reference; every series runs up in momentum`);
  const targets = X.targetsOf();
  ok(targets.every(t => t.beams.length) && targets.find(t => t.sym === 'p').beams.length === 9 && targets.find(t => t.sym === 'Ar').beams.join() === 'pi+,pi-,K+',
    `every target has a beam; the proton has all nine, argon has ${targets.find(t => t.sym === 'Ar').beams.join(', ')}`);
}

console.log('the PDG’s files');
{
  const pip = one('p', 'pi+', 'total'), first = pip.points[0];
  ok(first.p === 0.10149 && first.lo === 0.09364 && first.hi === 0.10897 && first.s === 6.4 && first.stat[0] === 2.1 && first.syst === null && first.ref === 'LEONARD 54 PR 93, 568',
    `the first π⁺p point: ${first.s} ± ${first.stat[0]} mb at ${first.p} GeV/c, ${first.ref}`);
  ok(pip.points.length === 428, `π⁺p total: ${pip.points.length} points (the file's header says 412, and has 428)`);
  const c = pip.points.find(q => q.p === 200 && q.ref.startsWith('CARROLL 79'));
  ok(c.s === 23.78 && c.stat[0] === 0.04 && near(c.syst[0], 0.004 * 23.78, 1e-8) && near(c.up, Math.hypot(0.04, 0.09512), 1e-8),
    `a systematic error in percent is taken of the value: ${c.s} ± ${c.stat[0]} ± ${c.syst[0].toFixed(4)} mb (0.4%), together ± ${c.up.toFixed(4)}`);
  // the five rows whose momentum is outside its own bin
  const kd = one('d', 'K+', 'total').points.find(q => q.p === 0.488), odd = one('p', 'pi-', 'total').points.find(q => q.p === 0.3193);
  ok(kd.lo === 0.4856 && kd.hi === 0.4904, `K⁺d at 0.488 GeV/c: the bin's ends put right, ${kd.lo} to ${kd.hi}`);
  ok(odd.lo === odd.p && odd.hi === odd.p && odd.s === 59.43 && odd.ref === 'CARTER 71 NP B26, 445', `π⁻p at 0.3193 GeV/c (${odd.ref}): kept without its bin`);
  // isospin: at the Δ(1232) a π⁺ meets a proton three times as readily as a π⁻ does
  const peak = s => s.points.filter(q => q.p > 0.25 && q.p < 0.35 && q.up < 2).reduce((a, b) => b.s > a.s ? b : a);
  const up = peak(pip), down = peak(one('p', 'pi-', 'total'));
  ok(near(up.s / down.s, 3, 0.1), `at the Δ(1232): π⁺p ${up.s} mb at ${up.p} GeV/c, π⁻p ${down.s} mb at ${down.p} GeV/c, ratio ${(up.s / down.s).toFixed(2)} (isospin 3/2 alone gives 3)`);
}

console.log('kinematics');
{
  ok(near(X.momentum(X.kinetic(0.2774, mpi), mpi), 0.2774, 1e-12) && near(X.kinetic(0.2774, mpi), 0.17096, 2e-4), `a π of 277.4 MeV/c has ${(1e3 * X.kinetic(0.2774, mpi)).toFixed(2)} MeV of kinetic energy`);
  ok(near(X.rootS(0.2774, mpi, mp), 1.2178, 5e-4), `on a proton that is √s = ${X.rootS(0.2774, mpi, mp).toFixed(4)} GeV, the Δ's mass`);
  const lhc = X.momentumAt(13000, mp, mp), top = one('p', 'p', 'elastic').points.at(-1);
  ok(near(X.rootS(lhc, mp, mp), 13000, 1e-12) && near(top.p, lhc, 1e-3), `the LHC's 13 TeV is a beam of ${lhc.toExponential(4)} GeV/c on a proton at rest; the last pp elastic point is at ${top.p.toExponential(4)}`);
  const a = X.across('w', 'K+', 'p'), b = X.across('T', 'K+', 'Ar');
  ok(near(a.from(a.to(5)), 5, 1e-12) && near(b.from(b.to(5)), 5, 1e-12) && near(b.to(5), Math.hypot(5, mk) - mk, 1e-12), 'each axis goes there and back');
}

console.log('the PDG’s fit of 2016');
{
  const pp = X.fit('p', 'p'), s = 100, sm = (2 * mp + 2.1206) ** 2;
  const byHand = 0.2720 * Math.log(s / sm) ** 2 + 34.41 + 13.07 * (s / sm) ** -0.4473 - 7.394 * (s / sm) ** -0.5486;
  ok(near(pp.at(X.momentumAt(10, mp, mp)), byHand, 1e-12) && near(byHand, 38.37, 2e-3), `pp at √s = 10 GeV: ${byHand.toFixed(2)} mb`);
  ok(near(X.rootS(pp.from, mp, mp), 5, 1e-12) && X.fit('Lambda', 'p') === null && X.fit('pi+', 'Ar') === null, `it starts at √s = 5 GeV (${pp.from.toFixed(2)} GeV/c for pp), and there is none for Λp or for a nucleus`);
  ok(near(X.momentumAt(5, mpi, mp), 12.84, 1e-3) && near(X.momentumAt(5, mk, mp), 12.71, 1e-3), `√s = 5 GeV is a pion of ${X.momentumAt(5, mpi, mp).toFixed(2)} GeV/c and a kaon of ${X.momentumAt(5, mk, mp).toFixed(2)} GeV/c`);
  const said = [];
  let lo = Infinity, hi = 0;
  for (const sym of ['p', 'n', 'd']) for (const set of X.series(sym)) {
    const F = set.kind === 'total' && X.fit(set.beam, sym);
    if (!F) continue;
    let chi = 0, n = 0;
    for (const q of set.points) { if (q.p < F.from || !(q.up > 0)) continue; chi += ((q.s - F.at(q.p)) / ((q.up + q.dn) / 2)) ** 2; n++; }
    const per = chi / n;
    lo = Math.min(lo, per); hi = Math.max(hi, per);
    said.push(`${D.beams[set.beam].label}${sym} ${per.toFixed(2)} (${n})`);
  }
  ok(said.length === 18 && lo > 0.2 && hi < 2.3, `against these files, χ² a point above √s = 5 GeV: ${said.join(', ')}`);
  const top = one('p', 'p', 'total').points.find(q => near(X.rootS(q.p, mp, mp), 13000, 1e-3));
  ok(top && Math.abs(top.s - pp.at(top.p)) < 3 * top.up, `pp at 13 TeV: measured ${top.s} ± ${top.up.toFixed(1)} mb (${top.ref}), the fit ${pp.at(top.p).toFixed(1)} mb`);
}

console.log('a cross section as a size');
{
  ok(near(2 * X.radius(205), 5.109, 1e-3) && X.area(1000) === 100, `205 mb is a disc ${(2 * X.radius(205)).toFixed(2)} fm across; a barn is ${X.area(1000)} fm²`);
  ok(near(Math.PI * 0.8407 ** 2 * 10, 22.2, 2e-3), `a disc with the radius of the proton's charge, 0.8407 fm, is ${(Math.PI * 0.8407 ** 2 * 10).toFixed(1)} mb`);
  const h = X.target('p'), ar = X.target('Ar');
  ok(h.material === 'hydrogen_liquid' && h.density === 0.0708 && near(X.free('p', 205), 1.008 / (6.02214076e23 * 0.0708 * 205e-27), 1e-12) && near(X.free('p', 205), 115.3, 1e-3),
    `205 mb in liquid hydrogen (${h.density} g/cm³): a collision every ${X.free('p', 205).toFixed(1)} cm`);
  ok(ar.material === 'argon_liquid' && ar.density === 1.396 && ar.weight === 39.948 && near(X.free('Ar', 590.08), 80.5, 2e-3), `590 mb in liquid argon (${ar.density} g/cm³): every ${X.free('Ar', 590.08).toFixed(1)} cm`);
  ok(X.free('n', 40) === null && X.free('6Li', 40) === null, 'no mean free path for a neutron target or for lithium-6');
}

console.log('argon');
{
  const T = (q, beam) => 1e3 * X.kinetic(q.p, D.beams[beam].mass);
  const lariat = one('Ar', 'pi-', 'total hadronic').points, low = lariat.filter(q => q.note.startsWith('Low')), high = lariat.filter(q => q.note.startsWith('High'));
  const first = low[0], last = high.at(-1);
  ok(low.length === 6 && high.length === 10, `LArIAT's π⁻: ${low.length} points of the low-energy tune and ${high.length} of the high-energy one`);
  ok(first.s === 1460 && first.up === 100 && first.dn === 100 && near(T(first, 'pi-'), 125, 1e-6) && near(1e3 * X.kinetic(first.lo, mpi), 100, 1e-6) && near(1e3 * X.kinetic(first.hi, mpi), 150, 1e-6),
    `its first bin, 100 to 150 MeV: ${first.s} +${first.up} −${first.dn} mb (the paper: 1.46 +0.10 −0.10 b)`);
  ok(last.s === 850 && last.up === 140 && last.dn === 160 && near(T(last, 'pi-'), 675, 1e-6), `its last, 650 to 700 MeV: ${last.s} +${last.up} −${last.dn} mb (0.85 +0.14 −0.16 b)`);
  const kaon = one('Ar', 'K+', 'total inelastic').points, k6 = kaon.find(q => near(1e3 * X.kinetic(q.lo, mk), 4480, 1e-6)), k7 = kaon.find(q => near(1e3 * X.kinetic(q.hi, mk), 7120, 1e-6));
  ok(kaon.length === 6 && k6.s === 369 && k6.up === 47 && k6.syst[0] === 44 && near(k6.stat[0], Math.hypot(13, 10), 1e-8) && near(1e3 * X.kinetic(k6.hi, mk), 5080, 1e-6),
    `ProtoDUNE-SP's K⁺, 4480 to 5080 MeV: ${k6.s} ± ${k6.up} mb, of which ± ${k6.syst[0]} systematic (the paper: 369, 47, 44, and 13 and 10 statistical)`);
  ok(k7.s === 367 && k7.up === 61 && k7.syst[0] === 59, `and 6320 to 7120 MeV: ${k7.s} ± ${k7.up} mb (367, 61)`);
  const word = w => one('Ar', 'pi+', w).points, whole = word('total inelastic'), parts = ['absorption', 'charge exchange', 'other inelastic'].map(word);
  ok(whole.length === 3 && near(whole[0].s, 584.0744469, 1e-9) && near(whole[0].up, 127.472290, 1e-8) && near(T(whole[0], 'pi+'), 550, 1e-6),
    `ProtoDUNE-SP's π⁺, 500 to 600 MeV: ${whole[0].s.toFixed(1)} ± ${whole[0].up.toFixed(1)} mb inelastic`);
  ok(whole.every((q, i) => near(parts[0][i].s + parts[1][i].s + parts[2][i].s, q.s, 1e-8)), 'in each of its bins the three channels add up to the inelastic cross section');
}

console.log('nuclei');
{
  const n = one('Pb', 'n', 'total').points, murthy = n.find(q => q.p === 34 && q.ref.includes('ins2076'));
  ok(murthy.s === 2973 && murthy.up === 85, `a neutron of 34 GeV/c on lead: ${murthy.s} ± ${murthy.up} mb in all (${murthy.ref})`);
  const engler = one('He', 'n', 'total').points.find(q => q.p === 10);
  ok(engler.s === 141 && engler.up === 6 && near(engler.stat[0], 1.41, 1e-9), `where a record gives a total error and a statistical one, the total is drawn: neutrons on helium at 10 GeV/c, ${engler.s} ± ${engler.up} mb`);
  const ca = one('Ca', 'pi-', 'reaction').points[0];
  ok(ca.s === 618 && ca.stat[0] === 26 && ca.syst[0] === 85 && near(ca.up, Math.hypot(26, 85), 1e-8) && near(1e3 * X.kinetic(ca.p, mpi), 410, 1e-6) && ca.given === 'T',
    `π⁻ on calcium at 410 MeV: reaction cross section ${ca.s} ± ${ca.stat[0]} ± ${ca.syst[0]} mb`);
  const c = one('C', 'pi+', 'absorption + charge exchange').points;
  ok(c.length === 5 && c[0].p === 0.2016 && c[0].s === 197.9 && c[0].up === 10.9 && c[0].dn === 15.3, `DUET's π⁺ on carbon at 201.6 MeV/c: ${c[0].s} +${c[0].up} −${c[0].dn} mb`);
  const selex = one('Cu', 'Sigma-', 'total').points[0];
  ok(selex.p === 609 && selex.s === 1232 && selex.stat[0] === 133 && selex.syst[0] === 192, `SELEX's Σ⁻ on copper at ${selex.p} GeV/c: ${selex.s} ± ${selex.stat[0]} ± ${selex.syst[0]} mb`);
  ok(!D.data.some(s => /CH2/.test(s.target)) && X.series('C').some(s => s.word === 'absorption') && X.series('C').some(s => s.word === 'reaction') && X.series('C').some(s => s.word === 'inelastic'),
    'on carbon the papers’ three words for the inelastic cross section are kept apart: absorption, reaction, inelastic');
  // a nucleus is nearly black to a hadron: at tens of GeV the absorption cross section of lead is near the area of a disc of radius 1.2 A^(1/3) fm
  const pb = one('Pb', 'p', 'absorption').points.find(q => q.p === 20), disc = 10 * Math.PI * (1.2 * 207.2 ** (1 / 3)) ** 2;
  ok(pb && near(pb.s, disc, 0.15), `a proton of 20 GeV/c on lead is absorbed with ${pb.s} mb; a disc of radius 1.2 A^⅓ fm is ${disc.toFixed(0)} mb`);
}

console.log('what is calculated on a nucleus');
{
  const G = D.glauber, C = X.target('C'), Pb = X.target('Pb'), Ar = X.target('Ar');
  ok(Ar.isotope === 40 && Ar.radius === 3.4274 && Pb.isotope === 208 && Pb.radius === 5.5012 && C.radius === 2.4702 && X.target('p').radius === null && X.target('d').radius === null,
    `the size of a nucleus is its measured rms charge radius: ⁴⁰Ar ${Ar.radius} fm, ²⁰⁸Pb ${Pb.radius} fm, ¹²C ${C.radius} fm; none for a nucleon or the deuteron`);
  // a nucleus that hardly stops the beam: each of its A nucleons counts in full
  const thin = X.optical('Pb', 1e-6);
  ok(near(thin.total, Pb.weight * 1e-6, 1e-5) && near(thin.inelastic, Pb.weight * 1e-6, 1e-5), `a cross section of 10⁻⁶ mb on a nucleon gives ${(thin.total / 1e-6).toFixed(2)} times that on lead, its atomic weight ${Pb.weight}`);
  // carbon again, another way: for the oscillator density the integral along the beam's line is known in closed form
  {
    const al = (C.z - 2) / 3, a = C.radius / Math.sqrt(1.5 * (2 + 5 * al) / (2 + 3 * al)), k = C.weight / (Math.PI ** 1.5 * a ** 3 * (1 + 1.5 * al));
    const T = b => k * Math.sqrt(Math.PI) * a * Math.exp(-((b / a) ** 2)) * (1 + al * (b / a) ** 2 + al / 2);
    let tot = 0, inel = 0;
    for (let i = 0; i < 20000; i++) { const b = (i + 0.5) * 0.001, ring = 2 * Math.PI * b * 0.001; tot += ring * 2 * (1 - Math.exp(-3.9 * T(b) / 2)); inel += ring * (1 - Math.exp(-3.9 * T(b))); }
    const got = X.optical('C', 39);
    ok(near(got.total, 10 * tot, 1e-4) && near(got.inelastic, 10 * inel, 1e-4), `39 mb a nucleon on carbon: ${got.total.toFixed(2)} mb in all and ${got.inelastic.toFixed(2)} mb inelastic, the same to a part in 10⁴ from the closed form of the oscillator density`);
  }
  // lead again, on a grid five times as fine, with the half-density radius found anew
  {
    const d = G.surface / (4 * Math.log(3)), h = 0.02, n = 1000, f = c => r => 1 / (1 + Math.exp((r - c) / d));
    const rms = c => { let m0 = 0, m2 = 0; for (let i = 0; i < n; i++) { const r = (i + 0.5) * h, w = r * r * f(c)(r); m0 += w; m2 += w * r * r; } return Math.sqrt(m2 / m0); };
    let lo = 1, hi = 9; for (let i = 0; i < 60; i++) { const c = (lo + hi) / 2; rms(c) < Pb.radius ? lo = c : hi = c; }
    const c = (lo + hi) / 2, rho = f(c);
    let all = 0; for (let i = 0; i < n; i++) { const r = (i + 0.5) * h; all += 4 * Math.PI * r * r * rho(r) * h; }
    let tot = 0, inel = 0;
    for (let i = 0; i < n; i++) {
      const b = (i + 0.5) * h; let T = 0;
      for (let j = 0; j < n; j++) T += 2 * rho(Math.hypot(b, (j + 0.5) * h)) * h;
      T *= Pb.weight / all;
      tot += 2 * Math.PI * b * h * 2 * (1 - Math.exp(-3.9 * T / 2)); inel += 2 * Math.PI * b * h * (1 - Math.exp(-3.9 * T));
    }
    const got = X.optical('Pb', 39);
    ok(near(got.total, 10 * tot, 1e-4) && near(got.inelastic, 10 * inel, 1e-4) && near(d, 0.5461, 1e-4) && near(rms(c), Pb.radius, 1e-9),
      `on lead, a Fermi shape ${G.surface} fm thick at the surface (d = ${d.toFixed(4)} fm) with half its central density at ${c.toFixed(3)} fm has the rms radius ${Pb.radius} fm; 39 mb a nucleon gives ${got.total.toFixed(1)} mb and ${got.inelastic.toFixed(1)} mb, the same on a grid five times as fine`);
  }
  const g = X.glauber('p', 'Ar').at(20), byHand = (18 * X.fit('p', 'p').at(20) + (Ar.weight - 18) * X.fit('p', 'n').at(20)) / Ar.weight;
  ok(near(g.nucleon, byHand, 1e-12) && near(g.nucleon, 39.06, 5e-4) && near(g.total, 861.6, 5e-4) && near(g.inelastic, 585.0, 5e-4) && near(X.free('Ar', g.inelastic), 81.2, 2e-3),
    `a proton of 20 GeV/c on argon: ${g.nucleon.toFixed(2)} mb on a nucleon, ${g.total.toFixed(1)} mb in all, ${g.inelastic.toFixed(1)} mb inelastic, a collision every ${X.free('Ar', g.inelastic).toFixed(1)} cm of liquid argon`);
  const pim = X.glauber('pi-', 'Ar').at(20), mean = (18 * X.fit('pi-', 'p').at(20) + (Ar.weight - 18) * X.fit('pi+', 'p').at(20)) / Ar.weight;
  ok(near(pim.nucleon, mean, 1e-12) && near(X.glauber('n', 'Pb').at(100).nucleon, (82 * X.fit('n', 'p').at(100) + (Pb.weight - 82) * X.fit('p', 'p').at(100)) / Pb.weight, 1e-12),
    'a π⁻ on a neutron is taken as a π⁺ on a proton, and a neutron on a neutron as a proton on a proton');
  const calc = X.calculated('Ar');
  ok(G.from === 5 && G.to === 1000 && calc.length === 14 && calc.every(s => s.calc && s.points.length === 27 && s.points[0].p === 5 && s.points.at(-1).p === 1000 && s.points.every(q => q.source === 'calculated' && q.up === 0))
    && calc[8].key === 'p|total|calculated' && near(calc[9].at(20).s, g.inelastic, 1e-12) && calc[9].at(4.9) === null && calc[9].at(1001) === null,
    `from ${G.from} to ${G.to} GeV/c, for seven beams: ${calc.length} curves on argon of ${calc[0].points.length} points each, marked as calculated`);
  ok(X.glauber('Lambda', 'C') === null && X.glauber('Sigma-', 'C') === null && X.glauber('p', 'p') === null && X.glauber('p', 'd') === null && X.calculated('p').length === 0 && X.calculated('d').length === 0,
    'none for Λ or Σ⁻, which the fit does not have on both nucleons, and none on a nucleon or the deuteron');

  // against what was measured between 5 GeV/c and 1 TeV/c: for each measured set the mean of measured / calculated, weighted by the errors
  const sets = [];
  for (const t of D.targets) for (const s of X.series(t.sym)) {
    const c = (s.kind === 'total' || s.kind === 'inelastic') && X.glauber(s.beam, t.sym);
    const pts = c ? s.points.filter(q => q.p >= c.from && q.p <= c.to && q.up > 0) : [];
    if (!pts.length) continue;
    let w = 0, r = 0;
    for (const q of pts) { const v = c.at(q.p)[s.kind], e = (q.up + q.dn) / 2 / v; w += 1 / e / e; r += q.s / v / e / e; }
    sets.push({ sym: t.sym, beam: s.beam, kind: s.kind, n: pts.length, ratio: r / w });
  }
  const span = (test, lo, hi, what) => {
    const got = sets.filter(test), a = Math.min(...got.map(s => s.ratio)), b = Math.max(...got.map(s => s.ratio));
    ok(got.length && a >= lo && b <= hi, `${what}: measured / calculated from ${a.toFixed(3)} to ${b.toFixed(3)} (${got.length} sets, ${got.reduce((n, s) => n + s.n, 0)} points)`);
  };
  ok(sets.length === 70 && sets.reduce((n, s) => n + s.n, 0) === 369, `${sets.length} measured sets have points there, ${sets.reduce((n, s) => n + s.n, 0)} points`);
  const heavy = s => s.sym !== 'He';
  span(s => heavy(s) && s.kind === 'inelastic' && ['pi+', 'pi-', 'K-', 'p'].includes(s.beam), 0.95, 1.04, 'inelastic, π⁺, π⁻, K⁻ and p on lithium to uranium');
  span(s => heavy(s) && s.kind === 'inelastic' && s.beam === 'pbar', 0.97, 1.11, 'inelastic, p̄');
  span(s => heavy(s) && s.kind === 'inelastic' && s.beam === 'K+', 0.82, 1.03, 'inelastic, K⁺');
  span(s => heavy(s) && s.kind === 'total' && s.sym !== 'Li', 0.97, 1.04, 'total, n, π⁻ and p on beryllium to uranium');
  span(s => s.kind === 'total' && s.sym === 'Li', 1.09, 1.10, 'total, n on lithium (one point)');
  span(s => s.sym === 'He', 1.09, 1.20, 'helium, where four nucleons are too few for it');
  const kaon = sets.find(s => s.sym === 'Ar');
  ok(kaon.beam === 'K+' && kaon.n === 6 && near(kaon.ratio, 0.928, 2e-3), `ProtoDUNE-SP's K⁺ on argon, the one measurement on argon in this range: measured / calculated ${kaon.ratio.toFixed(3)}`);
  // below √s = 5 GeV the fit is outside the range it was fitted in: how far it is there from the totals measured on nucleons
  const off = [];
  for (const sym of ['p', 'n']) for (const s of X.series(sym)) {
    const F = s.kind === 'total' && X.fit(s.beam, sym), pts = F ? s.points.filter(q => q.p >= G.from && q.p < F.from && q.up > 0 && q.up < 0.05 * q.s) : [];
    if (!pts.length) continue;
    let w = 0, r = 0;
    for (const q of pts) { const e = (q.up + q.dn) / 2 / F.at(q.p); w += 1 / e / e; r += q.s / F.at(q.p) / e / e; }
    off.push([`${D.beams[s.beam].label}${sym}`, r / w, pts.length]);
  }
  ok(off.length === 11 && off.every(([who, r]) => Math.abs(r - 1) < (who === 'p̄p' ? 0.06 : 0.03)),
    `between ${G.from} GeV/c and √s = 5 GeV, measured / fit on a nucleon (points good to 5%): ${off.map(([who, r, n]) => `${who} ${r.toFixed(3)} (${n})`).join(', ')}`);
}

console.log('the nearest point');
{
  const s = one('p', 'pi+', 'total'), q = X.near(s.points, p => p, 0.2774, 1.1);
  ok(q && near(q.p, 0.2774, 2e-3) && X.near(s.points, p => p, 5e4, 1.1) === null, `near 277.4 MeV/c: ${q.s} mb at ${q.p} GeV/c; within 10% of 50 TeV/c there is none`);
}

console.log(bad ? `${bad} check${bad > 1 ? 's' : ''} FAILED` : 'all checks passed');
process.exit(bad ? 1 : 0);
