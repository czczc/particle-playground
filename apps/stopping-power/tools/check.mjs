// Checks of the calculation (core.js) against the PDG's muon tables, NIST's tables and BNL's liquid-argon curves.
//   node tools/check.mjs
// The materials and the PDG's tables come from the site's API, as they do on the page, so the site has to be running:
//   uv run uvicorn playground.app:app          (in the repository's folder; this script asks http://127.0.0.1:8000)
//   PLAYGROUND=http://127.0.0.1:8765 node tools/check.mjs          for a site somewhere else
// `uv run pytest` starts one of its own for this.
// NIST's tables (ESTAR, PSTAR, ASTAR) and BNL's curves (lar.bnl.gov, which the PDG's liquid argon links to) are read where `python -m playground.build fetch materials`
// left them, data/raw/materials/, and those checks are left out where they are not there: NIST's tables are its
// Standard Reference Data and are only ever compared with on this machine, never copied anywhere.
import { createRequire } from 'node:module';
import fs from 'node:fs';
const require = createRequire(import.meta.url);
const SITE = (process.env.PLAYGROUND || 'http://127.0.0.1:8000').replace(/\/$/, '');
const RAW = new URL('../../../data/raw/materials/', import.meta.url).pathname;
const get = async path => { const a = await fetch(SITE + path).catch(e => ({ status: e.cause?.code || e.message })); return a.ok ? a.json() : null; };
const D = await get('/api/stopping-power/materials');
if (!D) { console.log(`FAIL the site at ${SITE} did not give the materials: start it, or name it in PLAYGROUND`); process.exit(1); }
const C = require('../core.js')(D);

let bad = 0;
function ok(cond, text) { console.log((cond ? '  ok   ' : '  FAIL ') + text); if (!cond) bad++; }
const pct = x => (x >= 0 ? '+' : '') + (100 * x).toFixed(2) + '%';
const near = (a, b, rel) => Math.abs(a / b - 1) <= rel;
const worst = list => list.reduce((a, b) => Math.abs(b[0]) > Math.abs(a[0]) ? b : a, [0, '']);
const median = list => list.map(x => x[0]).sort((a, b) => a - b)[list.length >> 1];
const [mu, p, alpha, e] = ['mu', 'p', 'alpha', 'e-'].map(C.particle);
const LAr = C.find('argon_liquid'), byId = new Map(C.materials.map(m => [m.id, m]));

console.log('data');
ok(C.materials.length === 359 && C.particles.length === 10 && Object.keys(C.atoms).length === 118, `${C.materials.length} materials, ${C.particles.length} particles, ${Object.keys(C.atoms).length} elements`);
ok(LAr.density === 1.396 && LAr.i_ev === 188 && LAr.z_over_a === 0.45059, `liquid argon: ${LAr.density} g/cm3, I = ${LAr.i_ev} eV, Z/A = ${LAr.z_over_a}`);
ok(near(alpha.mass, 3727.3794, 1e-7) && near(mu.mass, 105.6583755, 1e-9), `masses: alpha ${alpha.mass.toFixed(4)} MeV (CODATA 3727.3794), muon ${mu.mass} MeV`);

console.log('the density effect');
{
  // the header of each muon table says with which parameters the PDG made it: a, k, x0, x1, I, Cbar, delta0
  const off = [];
  for (const M of C.materials) {
    if (!M.used) continue;
    const [a, k, x0, x1, , cbar, d0] = M.used, f = M.fit;
    const d = Math.max(Math.abs(f.a - a), Math.abs(f.k - k), Math.abs(f.x0 - x0), Math.abs(f.x1 - x1), Math.abs(f.cbar - cbar), Math.abs(f.delta0 - d0));
    if (d > 0.00011) off.push(M.name);
  }
  const twice = ['bismuth_silicate_BSO', 'baksan_rock_st', 'MtBlanc_rock_sd', 'KGF_rock_st'], other = ['bohrium_Bh', 'hassium_Hs', 'livermorium_Lv', 'tennessine_Ts'];
  ok(off.length === 8 && [...twice, ...other].every(n => off.includes(n)),
    `parameters as in the PDG's table headers for all but ${off.length}: four made here for the material's density where the PDG's table has them moved once more (${twice.join(', ')}), four whose table has other values than the file (${other.join(', ')})`);
  const by = how => C.materials.filter(m => m.fit.how === how).length;
  ok(by('tabulated') === 286 && by('scaled') === 40 && by('constructed') === 33, `${by('tabulated')} materials with the file's parameters, ${by('scaled')} moved to another density (Eq. A.8), ${by('constructed')} made by Sternheimer and Peierls' recipe`);
  const made = C.construct(188, 1.396, 0.45059, false);
  ok(near(made.cbar, 5.2146, 2e-5) && made.x0 === 0.2 && made.x1 === 3 && near(made.a, 0.19559, 1e-4), `the recipe gives liquid argon's own parameters: Cbar ${made.cbar.toFixed(4)}, x0 ${made.x0}, x1 ${made.x1}, a ${made.a.toFixed(5)} (file: 5.2146, 0.2, 3, 0.19559)`);
  const si = C.find('silicon_Si').fit;
  ok(near(si.cbar, 4.4355, 2e-5) && near(si.x0, 0.2015, 5e-4), `silicon moved from 2.33 to 2.329 g/cm3: Cbar ${si.cbar.toFixed(4)}, x0 ${si.x0.toFixed(4)} (its table's header: 4.4355, 0.2015)`);
}

console.log('against the PDG\'s muon tables (10 MeV to 1 TeV)');
const tables = new Map();
{
  const known = new Set(['bismuth_silicate_BSO', 'baksan_rock_st', 'MtBlanc_rock_sd', 'KGF_rock_st', 'bohrium_Bh', 'hassium_Hs', 'livermorium_Lv', 'tennessine_Ts']);
  const ion = [], knownIon = [], del = [], tot = [], min = [], rng100 = [], rng10 = [];
  for (const M of C.materials) {
    if (!M.used) continue;
    const t = await get(`/api/stopping-power/muons/${M.name}`);
    tables.set(M.name, t);
    const R = C.ranger(mu, M, t);
    let a = 0, b = 0, c = 0;
    for (let j = 0; j < t.t.length; j++) {
      const T = t.t[j];
      if (T < 10 || T > 1e6) continue;
      const mine = C.electronic(mu, M, T), d = mine / t.ionization[j] - 1;
      if (Math.abs(d) > Math.abs(a)) a = d;
      b = Math.max(b, Math.abs(C.delta(M, C.betaGamma(mu, T)) - t.delta[j]));
      c = Math.max(c, Math.abs((mine + C.radiative(t, T)) / t.total[j] - 1));
    }
    (known.has(M.name) ? knownIon : ion).push([a, M.name]);
    if (!known.has(M.name)) { del.push([b, M.name]); tot.push([c, M.name]); min.push([C.minimum(mu, M).loss / M.minimum - 1, M.name]); }
    rng10.push([R.range(10) / t.csda[t.t.indexOf(10)] - 1, M.name]);
    rng100.push([R.range(100) / t.csda[t.t.indexOf(100)] - 1, M.name]);
  }
  ok(tables.size === 358, `${tables.size} materials have a muon table (hydrogen gas has none on the PDG's site)`);
  ok(Math.abs(worst(ion)[0]) < 0.0007, `ionization loss of ${ion.length} materials: the same to the tables' four figures (largest difference ${pct(worst(ion)[0])}, ${worst(ion)[1]})`);
  ok(Math.abs(worst(knownIon)[0]) < 0.009, `of the eight with other parameters: up to ${pct(worst(knownIon)[0])} (${worst(knownIon)[1]})`);
  ok(worst(del)[0] < 0.0002, `density effect: largest difference ${worst(del)[0].toFixed(5)} (${worst(del)[1]})`);
  ok(worst(tot)[0] < 0.0008, `total with the table's own radiative loss: largest difference ${pct(worst(tot)[0])} (${worst(tot)[1]})`);
  ok(Math.abs(worst(min)[0]) < 0.0005, `minimum ionization: largest difference ${pct(worst(min)[0])} (${worst(min)[1]})`);
  ok(Math.abs(median(rng100)) < 0.002 && Math.abs(median(rng10)) < 0.02, `range: median ${pct(median(rng100))} at 100 MeV and ${pct(median(rng10))} at 10 MeV, where the PDG calls its tables "not dependable" below`);
  const t = tables.get('argon_liquid'), R = C.ranger(mu, LAr, t), m = C.minimum(mu, LAr);
  const at = T => C.electronic(mu, LAr, T).toFixed(3);
  ok(at(10) === '5.687' && at(100) === '1.669' && at(1000) === '1.644' && at(10000) === '2.003' && at(100000) === '2.258',
    `a muon in liquid argon at 10, 100 MeV, 1, 10, 100 GeV: ${[10, 100, 1000, 10000, 100000].map(at).join(', ')} MeV cm2/g (PDG: 5.687, 1.669, 1.644, 2.003, 2.258)`);
  ok(m.loss.toFixed(3) === '1.508' && near(m.t, 266.4, 0.01) && (m.loss * LAr.density).toFixed(3) === '2.105', `its minimum: ${m.loss.toFixed(3)} MeV cm2/g = ${(m.loss * LAr.density).toFixed(3)} MeV/cm at ${m.t.toFixed(0)} MeV (PDG: 1.508, 2.105 at 266.4 MeV)`);
  ok(near(R.range(100), 42.50, 0.001) && near(R.range(1000), 616.3, 0.0005) && near(R.range(10000), 5354, 0.0005), `its range at 0.1, 1, 10 GeV: ${[100, 1000, 10000].map(T => R.range(T).toPrecision(4)).join(', ')} g/cm2 (PDG: 42.50, 616.3, 5354)`);
  ok(near(R.energy(R.range(250)), 250, 1e-6) && R.energy(R.start / 2) === null, 'the energy with a given range left is the inverse of the range');
}

console.log('a material of one\'s own');
{
  const own = C.custom({ lines: 'Ar', density: 1.396, state: 'liquid' });
  ok(near(own.fit.cbar, LAr.fit.cbar, 1e-4) && near(own.i_ev, 188, 1e-12) && near(C.electronic(mu, own, 300), C.electronic(mu, LAr, 300), 1e-4), `argon at 1.396 g/cm3 entered by hand is the file's liquid argon: ${C.electronic(mu, own, 300).toFixed(4)} and ${C.electronic(mu, LAr, 300).toFixed(4)} MeV cm2/g at 300 MeV`);
  const water = C.custom({ lines: 'H2O', density: 1, state: 'liquid' }), file = C.find('water_liquid');
  ok(near(water.z_over_a, 0.55509, 1e-4) && near(water.i_ev, 75.3, 0.002), `water by the rule: Z/A ${water.z_over_a.toFixed(5)} (file 0.55509), I = ${water.i_ev.toFixed(1)} eV (the file has 79.7 eV, a measured value; ICRU Report 37 had 75.0)`);
  const old = C.custom({ lines: 'H2O', density: 1, state: 'liquid', i: 75 }).fit.cbar;
  ok(near(old, file.cbar, 1e-4), `the file's Cbar for water, ${file.cbar}, is the one that goes with I = 75.0 eV (${old.toFixed(4)} by Eq. 12), not with its 79.7 eV (${C.custom({ lines: 'H2O', density: 1, state: 'liquid', i: 79.7 }).fit.cbar.toFixed(4)})`);
  const chalk = C.custom({ lines: 'CaCO3', density: 2.8, state: 'solid' });
  ok(near(chalk.i_ev, 136.4, 0.001), `calcium carbonate by the rule: I = ${chalk.i_ev.toFixed(1)} eV (file 136.4)`);
  const f = C.formula('Ca(OH)2');
  ok(f.get(20) === 1 && f.get(8) === 2 && f.get(1) === 2 && C.formula('C2H5OH').get(1) === 6, 'formulas with brackets and repeats are read');
  let said = ''; try { C.formula('Xx2'); } catch (err) { said = err.message; }
  ok(/not the symbol/.test(said), `an unknown symbol is refused: ${said}`);
  const salt = C.custom({ lines: 'H2O 0.9\nNaCl 0.1', density: 1.07, state: 'liquid' });
  ok(near(salt.parts.reduce((s, x) => s + x[2], 0), 1, 1e-12) && salt.parts.length === 4, 'a mixture by shares of the mass adds up to one');
}

console.log('against NIST\'s tables (on this machine only)');
const table = file => {
  const text = fs.readFileSync(file, 'latin1').replace(/<[^>]+>/g, ' ');
  return { name: (/compositional data for\s+([^\n]+?)\s*\n/.exec(text) || [])[1], rows: [...text.matchAll(/^\s*(\d\.\d{3}E[+-]\d\d(?:\s+[\d.E+-]+){5,6})\s*$/gm)].map(m => m[1].trim().split(/\s+/).map(Number)) };
};
const nist = (form, id) => { const f = `${RAW}nist/${form}_${String(id).padStart(3, '0')}.html`; return fs.existsSync(f) ? table(f) : null; };
if (!nist('pstar', 18)) console.log('  (left out: no NIST tables in data/raw/materials/nist)');
else {
  const ids = fs.readdirSync(RAW + 'nist').filter(f => /^pstar_\d+\.html$/.test(f)).map(f => +f.match(/\d+/)[0]).filter(id => byId.has(id));
  ok(ids.length === 73, `${ids.length} of PSTAR's 74 materials are in the PDG's file under the same number (not its graphite of 1.7 g/cm3)`);
  for (const [form, P, energies] of [['pstar', p, [10, 100, 1000]], ['astar', alpha, [40, 400, 1000]]]) {
    const d = Object.fromEntries(energies.map(E => [E, []])), r = Object.fromEntries(energies.map(E => [E, []]));
    for (const id of ids) {
      const M = byId.get(id), t = nist(form, id), R = C.ranger(P, M, null);
      for (const E of energies) { const row = t.rows.find(x => x[0] === E); d[E].push([C.electronic(P, M, E) / row[1] - 1, M.name]); r[E].push([R.range(E) / row[4] - 1, M.name]); }
    }
    const [lo, mid, hi] = energies;
    ok(Math.abs(median(d[lo])) < 0.008 && Math.abs(median(d[mid])) < 0.002 && Math.abs(median(d[hi])) < 0.001,
      `${form.toUpperCase()}, electronic loss, median over the materials: ${energies.map(E => `${pct(median(d[E]))} at ${E} MeV`).join(', ')}`);
    ok(Math.abs(worst(d[lo])[0]) < 0.07 && Math.abs(worst(d[hi])[0]) < 0.025, `  the largest: ${pct(worst(d[lo])[0])} at ${lo} MeV (${worst(d[lo])[1]}), ${pct(worst(d[hi])[0])} at ${hi} MeV (${worst(d[hi])[1]})`);
    ok(Math.abs(median(r[lo])) < 0.025 && Math.abs(median(r[hi])) < 0.001, `  range, median: ${energies.map(E => `${pct(median(r[E]))} at ${E} MeV`).join(', ')}`);
  }
  const ar = nist('pstar', 18), gas = byId.get(18), R = C.ranger(p, gas, null);
  const at = E => { const row = ar.rows.find(x => x[0] === E); return [C.electronic(p, gas, E) / row[1] - 1, R.range(E) / row[4] - 1]; };
  ok([10, 30, 100, 1000].every(E => Math.abs(at(E)[0]) < 0.003), `a proton in argon against PSTAR: ${[10, 30, 100, 1000].map(E => `${pct(at(E)[0])} at ${E} MeV`).join(', ')}`);
  ok(Math.abs(at(30)[1]) < 0.005 && Math.abs(at(100)[1]) < 0.0015 && Math.abs(at(10)[1]) < 0.02, `  its range: ${[10, 30, 100, 1000].map(E => `${pct(at(E)[1])} at ${E} MeV`).join(', ')}`);
  // a muon has the range of a proton of the same beta gamma, times the ratio of the masses
  const t = tables.get('argon_liquid'), Rm = C.ranger(mu, LAr, t), E = 10 * p.mass / mu.mass, lx = ar.rows.map(x => Math.log(x[0])), i = lx.findIndex(x => x > Math.log(E));
  const scaled = Math.exp(Math.log(ar.rows[i - 1][4]) + (Math.log(E) - lx[i - 1]) / (lx[i] - lx[i - 1]) * Math.log(ar.rows[i][4] / ar.rows[i - 1][4])) * mu.mass / p.mass;
  ok(near(Rm.range(10), scaled, 0.002), `a 10 MeV muon's range in argon: ${Rm.range(10).toFixed(4)} g/cm2 here, ${scaled.toFixed(4)} from PSTAR's proton of ${E.toFixed(1)} MeV, ${t.csda[t.t.indexOf(10)]} in the PDG's table`);

  // electrons: the same material under the same number only where the names agree
  const same = (a, b) => a.toLowerCase().replace(/[^a-z]/g, '').slice(0, 5) === b.toLowerCase().replace(/[^a-z]/g, '').slice(0, 5);
  const own = [], whole = [];
  let asked = 0;
  for (const f of fs.readdirSync(RAW + 'nist').filter(f => /^estar_\d+\.html$/.test(f))) {
    const id = +f.match(/\d+/)[0], M = byId.get(id), t = table(RAW + 'nist/' + f);
    asked++;
    if (!M || !same(t.name, M.title)) continue;
    let a = 0, b = 0;
    for (const T of [0.01, 0.1, 1, 10, 100, 1000]) {
      const row = t.rows.find(x => x[0] === T), bg = C.betaGamma(e, T), b2 = bg * bg / (1 + bg * bg), mine = C.electronic(e, M, T);
      // with NIST's own density effect in place of the fit: what is left is the formula and the mean excitation energy
      const d = (mine + C.K / 2 * M.z_over_a / b2 * (C.delta(M, bg) - row[6])) / row[1] - 1;
      if (Math.abs(d) > Math.abs(a)) a = d;
      if (Math.abs(mine / row[1] - 1) > Math.abs(b)) b = mine / row[1] - 1;
    }
    own.push([a, M.name]); whole.push([b, M.name]);
  }
  const within = own.filter(x => Math.abs(x[0]) < 0.001).length;
  ok(own.length > 0.85 * asked && within > 0.85 * own.length, `ESTAR, collision loss of an electron, 10 keV to 1 GeV, ${own.length} of ${asked} materials with the same name under the same number: ${within} within 0.1% once NIST's own density effect is put in; the largest ${pct(worst(own)[0])} (${worst(own)[1]})`);
  ok(Math.abs(median(whole)) < 0.004, `  with the fitted density effect: median of the largest differences ${pct(median(whole))}, the largest ${pct(worst(whole)[0])} (${worst(whole)[1]})`);
  // an electron's radiative loss, total and range, in the materials Seltzer and Berger's tables reach
  {
    const rad = [], tot = [], rng = [], E = [0.1, 1, 10, 100, 1000];
    for (const f of fs.readdirSync(RAW + 'nist').filter(f => /^estar_\d+\.html$/.test(f))) {
      const id = +f.match(/\d+/)[0], M = byId.get(id), t = table(RAW + 'nist/' + f);
      if (!M || !same(t.name, M.title) || C.bremsstrahlung(e, M, 1) === null) continue;
      const loss = C.losses(e, M, null), R = C.ranger(e, M, null);
      const d = fn => worst(E.map(T => [fn(T, t.rows.find(x => x[0] === T)), T]));
      rad.push([d((T, row) => C.bremsstrahlung(e, M, T) / row[2] - 1)[0], M.name]);
      tot.push([d((T, row) => loss(T).total / row[3] - 1)[0], M.name]);
      rng.push([d((T, row) => R.range(T) / row[4] - 1)[0], M.name]);
    }
    const share = (list, within) => list.filter(x => Math.abs(x[0]) < within).length;
    ok(rad.length > 230 && share(rad, 0.015) > 0.9 * rad.length, `ESTAR, radiative loss of an electron, 0.1 MeV to 1 GeV, ${rad.length} materials: ${share(rad, 0.015)} within 1.5%; median of the largest differences ${pct(median(rad))}, the largest ${pct(worst(rad)[0])} (${worst(rad)[1]})`);
    ok(share(tot, 0.01) > 0.85 * tot.length, `  total loss: ${share(tot, 0.01)} within 1%; median ${pct(median(tot))}, the largest ${pct(worst(tot)[0])} (${worst(tot)[1]})`);
    ok(share(rng, 0.01) > 0.85 * rng.length, `  range: ${share(rng, 0.01)} within 1%; median ${pct(median(rng))}, the largest ${pct(worst(rng)[0])} (${worst(rng)[1]})`);
    const pos = C.particle('e+'), lead = C.find('lead_Pb'), ratio = T => C.bremsstrahlung(pos, lead, T) / C.bremsstrahlung(e, lead, T);
    ok(ratio(0.01) > 0.05 && ratio(0.01) < 0.2 && ratio(1) > 0.4 && ratio(1) < 0.6 && ratio(1000) > 0.99, `a positron radiates less than an electron at low energy: in lead ${ratio(0.01).toFixed(3)} of it at 10 keV, ${ratio(1).toFixed(3)} at 1 MeV, ${ratio(1000).toFixed(4)} at 1 GeV (the PENELOPE fit; nothing here to compare it with)`);
  }
  if (fs.existsSync(RAW + 'nist/estar_liquid_argon.html')) {
    {
      const t = table(RAW + 'nist/estar_liquid_argon.html'), loss = C.losses(e, LAr, null), R = C.ranger(e, LAr, null), E = [0.1, 1, 10, 30, 100, 1000];
      const d = E.map(T => { const row = t.rows.find(x => x[0] === T); return [T, C.bremsstrahlung(e, LAr, T) / row[2] - 1, loss(T).total / row[3] - 1, R.range(T) / row[4] - 1]; });
      ok(d.every(x => Math.abs(x[1]) < 0.011 && Math.abs(x[2]) < 0.006 && Math.abs(x[3]) < 0.006), `an electron in liquid argon against ESTAR (radiative, total, range): ${d.map(x => `${x[0]} MeV ${pct(x[1])} ${pct(x[2])} ${pct(x[3])}`).join('; ')}`);
      // Rossi's critical energy, the PDG's choice: where the collision loss over one radiation length is the electron's energy
      const X0 = 19.55, solve = fn => { let lo = Math.log(1), hi = Math.log(1000); for (let k = 0; k < 60; k++) { const m = (lo + hi) / 2; if (fn(Math.exp(m))) lo = m; else hi = m; } return Math.exp(lo); };
      const rossi = solve(T => loss(T).electronic * X0 > T), equal = solve(T => loss(T).radiative < loss(T).electronic);
      ok(near(rossi, 32.84, 0.005), `the critical energy of an electron in liquid argon by Rossi's definition, with the PDG's radiation length of ${X0} g/cm2: ${rossi.toFixed(2)} MeV (PDG: 32.84 MeV); the radiative loss equals the collision loss at ${equal.toFixed(1)} MeV`);
    }
    const t = table(RAW + 'nist/estar_liquid_argon.html'), d = [0.01, 0.1, 1, 10, 100, 1000].map(T => [C.electronic(e, LAr, T) / t.rows.find(x => x[0] === T)[1] - 1, T]);
    ok(Math.abs(worst(d)[0]) < 0.01, `ESTAR for liquid argon entered as 1.396 g/cm3: collision loss within ${pct(worst(d)[0])} (at ${worst(d)[1]} MeV), 10 keV to 1 GeV`);
  }
}

console.log('against the curves of lar.bnl.gov/properties/pass.html for liquid argon');
if (!fs.existsSync(RAW + 'lar/dedx-ke.json')) console.log('  (left out: no curves in data/raw/materials/lar)');
else {
  const name = { proton: 'p', kaon: 'K', pion: 'pi', muon: 'mu' };
  for (const s of JSON.parse(fs.readFileSync(RAW + 'lar/dedx-ke.json'))) {          // [kinetic energy in GeV, MeV/cm]
    const P = C.particle(name[s.name]), d = s.data.filter(([g]) => g * 1000 >= C.lowest(P)).map(([g, v]) => [C.electronic(P, LAr, g * 1000) * LAr.density / v - 1, g]);
    ok(Math.abs(worst(d)[0]) < (s.name === 'muon' ? 0.018 : 0.009), `dE/dx against kinetic energy, ${s.name}: median ${pct(median(d))}, largest ${pct(worst(d)[0])} at ${worst(d)[1]} GeV (${d.length} points)`);
  }
  for (const s of JSON.parse(fs.readFileSync(RAW + 'lar/dedx-residual-range.json'))) {       // [range left in cm, MeV/cm]
    const P = C.particle(name[s.name]), t = P.name === 'mu' ? tables.get('argon_liquid') : null, R = C.ranger(P, LAr, t), loss = C.losses(P, LAr, t);
    const d = s.data.filter(([cm]) => cm >= 1).map(([cm, v]) => [loss(R.energy(cm * LAr.density)).total * LAr.density / v - 1, cm]);
    ok(Math.abs(worst(d)[0]) < 0.012, `dE/dx against the range left, ${s.name}: median ${pct(median(d))}, largest ${pct(worst(d)[0])} at ${worst(d)[1]} cm (${d.length} points from 1 cm)`);
  }
}

console.log(bad ? `\n${bad} FAILED` : '\nall checks passed');
process.exit(bad ? 1 : 0);
