// node tools/check.mjs   : checks core.js against numbers known without it.
// The cross sections come from the site's API, as they do on the page, so the site has to be running:
//   uv run uvicorn playground.app:app          (in the repository's folder; this script asks http://127.0.0.1:8000)
//   PLAYGROUND=http://127.0.0.1:8765 node tools/check.mjs          for a site somewhere else
// NIST's tables are compared where `python -m playground.build fetch photoat` has left them in
// data/raw/photoat/nist/ (they are for checking only and are in no database); without them that part is left out.
import { createRequire } from 'module';
import { existsSync, readFileSync } from 'fs';
const require = createRequire(import.meta.url);
const SITE = (process.env.PLAYGROUND || 'http://127.0.0.1:8000').replace(/\/$/, '');
const ask = async path => {
  const get = () => fetch(SITE + '/api/' + path);
  const answer = await get().catch(get).catch(e => ({ status: e.cause?.code || e.message }));
  if (!answer.ok) { console.log(`FAIL the site at ${SITE} did not give ${path} (${answer.status}): start it, or name it in PLAYGROUND`); process.exit(1); }
  return answer.json();
};
const NIM = require('../../neutron-in-matter/core.js')(await ask('neutron-in-matter/index'), piece => ask('neutron-in-matter/' + piece));
const S = require('../core.js')(NIM, piece => ask('shielding/' + piece));
await S.ready();
let bad = 0;
const sig = NIM.sig, pct = v => (v >= 0 ? '+' : '') + (100 * v).toFixed(2) + '%';
const ok = (good, text) => { if (!good) bad++; console.log((good ? '  ok   ' : '  FAIL ') + text); };
const near = (name, got, want, tol, unit = '') => ok(Math.abs(got - want) <= tol * Math.abs(want), `${name}: ${sig(got, 5)}${unit} (expected ${sig(want, 5)}${unit} within ${100 * tol}%)`);
const preset = id => S.compile(S.PRESETS.find(p => p.id === id));
const median = a => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };

console.log('The ready materials');
for (const p of S.PRESETS) ok(p && p.rho > 0, p ? `${p.name}: ${p.f}, ${p.rho} g/cm³` : 'a ready material is missing');
const lead = await preset('lead'), water = await preset('water'), iron = await preset('iron'), air = await preset('air');
near('lead atoms', lead.ph[0].N, 11.35 / 207.2 * 0.602214076, 2e-4, ' /b/cm');
near('air: the shares of its mass add to 1', [['C', 0.000124], ['N', 0.755268], ['O', 0.231781], ['Ar', 0.012827]].reduce((s, a) => s + a[1], 0), 1, 1e-9);

console.log('Compton scattering');
for (const E of [5e4, 6.62e5, 1.25e6, 1e7]) {
  const R = NIM.mulberry(7);
  let lost = 0, cos = 0; const n = 400000;
  for (let i = 0; i < n; i++) { const [eps, c] = S.compton(E, R); lost += 1 - eps; cos += c; if (Math.abs(1 / eps - 1 - E / S.MC2 * (1 - c)) > 1e-9) { bad++; console.log('  FAIL the angle does not go with the energy'); break; } }
  near(`${NIM.fmtE(E)}: mean share of the energy given to the electron, sampled against integrated`, lost / n, S.given(E), 3e-3);
}
// Klein and Nishina's mean share at 1 MeV follows from their total and energy-transfer cross sections; in the low-energy limit it is k
near('the share given at 1 keV (the low-energy limit is E/mc², less 2.1 k²)', S.given(1e3), (1e3 / S.MC2) * (1 - 2.1 * 1e3 / S.MC2), 2e-3);

console.log('Photons through a wall');
{
  const wall = S.wallOf([{ mat: lead, d: 3 }, { mat: iron, d: 2 }]), E = 1.25e6, R = NIM.mulberry(11);
  const T = S.GammaTally(wall, [[E, 1]]);
  for (let i = 0; i < 200000; i++) T.add(E, R, false);
  const ml = S.mu(lead, E), mi = S.mu(iron, E);
  const straight = Math.exp(-(ml.total - ml.coherent) * 3 - (mi.total - mi.coherent) * 2);
  near('untouched through 3 cm of lead and 2 cm of iron at 1.25 MeV (coherent scattering passed over)', T.clean / T.sent, straight, 0.02);
  near('the energy sent is the energy through, back and left in the layers', T.throughE + T.backE + T.gave[0] + T.gave[1], T.sentE, 1e-9);
  const N = S.narrow(wall, [[E, 1]]);
  near('narrow beam', N.number, Math.exp(-ml.total * 3 - mi.total * 2), 1e-12);
  const K = T.kerma();
  ok(K.share > N.kerma && K.share < 4 * N.kerma, `kerma behind the wall, scatter included: ${sig(K.share, 4)} ± ${sig(K.error, 2)} of the open beam, ${sig(K.share / N.kerma, 3)} times the narrow beam's ${sig(N.kerma, 4)}`);
}
{
  // pair production: at 10 MeV in lead most photons end in a pair, and two photons of 511 keV leave each
  const wall = S.wallOf([{ mat: lead, d: 0.2 }]), R = NIM.mulberry(3);
  let pairs = 0, born = 0, off = 0;
  for (let i = 0; i < 50000; i++) { const ps = S.shine(wall, 1e7, R, false, null); if (ps.some(q => q.first && q.fate === 'pair')) pairs++; for (const q of ps) if (!q.first) { born++; if (q.n === 0 && q.fate !== 'photo' && q.fate !== 'pair' && Math.abs(q.E - S.MC2) > 1e-6) off++; } }
  const m = S.mu(lead, 1e7), want = m.pair / (m.total - m.coherent) * (1 - Math.exp(-(m.total - m.coherent) * 0.2));
  near('share of 10 MeV photons making a pair in 2 mm of lead (a few make theirs after a scattering)', pairs / 50000, want, 0.05);
  ok(born >= 2 * pairs && off === 0, `${born} photons of 511 keV from ${pairs} first pairs and those that followed`);
}

console.log('Sources');
{
  const co = S.linesOf((await ask('endf/decay/Co-60'))[0]);
  ok(co.length === 2 && co[0][0] === 1173228 && co[1][0] === 1332492, `⁶⁰Co: ${co.map(l => `${l[0] / 1e3} keV ${sig(100 * l[1], 5)}%`).join(', ')}`);
  const ba = S.linesOf((await ask('endf/decay/Ba-137')).find(f => f.state === 'first isomer'));
  ok(ba.some(l => l[0] === 661657 && l[2] === 'γ'), `¹³⁷ᵐBa: ${ba.map(l => `${l[0] / 1e3} keV ${sig(100 * l[1], 4)}% ${l[2]}`).join(', ')}`);
  const na = S.linesOf((await ask('endf/decay/Na-22'))[0]);
  ok(na.some(l => l[2] === 'e⁺e⁻' && Math.abs(l[1] - 1.7989) < 1e-4), `²²Na: ${na.map(l => `${l[0] / 1e3} keV ${sig(100 * l[1], 5)}% ${l[2]}`).join(', ')}`);
  for (const g of S.GAMMAS) {
    const files = await ask('endf/decay/' + g.ask), file = files.find(f => g.isomer ? f.state === 'first isomer' : f.state === 'ground state');
    const lines = file ? S.linesOf(file) : [];
    ok(lines.length > 0, `${g.name}: ${lines.length} lines, the strongest ${lines.length ? NIM.fmtE([...lines].sort((a, b) => b[1] - a[1])[0][0], 5) : '-'}`);
  }
  const R = NIM.mulberry(5); let m = 0;
  for (let i = 0; i < 200000; i++) m += S.fission(R);
  near('mean energy of the sampled fission spectrum (3/2 × 0.965 + 0.965² × 2.29/4 MeV)', m / 2e11, 1.5 * 0.965 + 0.965 * 0.965 * 2.29 / 4, 0.01, ' MeV');
}

console.log('Neutrons through a wall (the engine of A Neutron in Matter)');
{
  const wall = S.wallOf([{ mat: water, d: 10 }]), R = NIM.mulberry(9), T = NIM.Tally();
  for (let i = 0; i < 20000; i++) T.add(NIM.life(wall, 2.45e6, R, false));
  near('2.45 MeV neutrons untouched through 10 cm of water', T.clean / T.released, S.narrowNeutron(wall, { e: 2.45e6 }), 0.03);
  const f = S.narrowNeutron(wall, { spectrum: 'fission' });
  ok(f > 0.01 && f < 0.5, `fission neutrons untouched through 10 cm of water: ${sig(f, 4)}`);
}

console.log('The γ rays of neutron capture');
{
  const poly = await preset('poly'), bpoly = await preset('bpoly'), cd = await preset('cadmium');
  const h = S.linesOfCapture(poly.parts.find(p => p.iso.z === 1 && p.iso.a === 1).iso);
  ok(h.E.length === 1 && h.E[0] === 2223245 && Math.abs(h.mean - 2224.57 / 2223.245) < 1e-9, `¹H: one line of ${h.E[0] / 1e3} keV, ${sig(h.mean, 6)} photons a capture so that the energy is the ${h.sn} keV released`);
  const c113 = S.linesOfCapture(cd.parts.find(p => p.iso.a === 113).iso);
  near('¹¹³Cd: the listed lines carry 2922.82 keV of 9042.9 keV, so each is given more often by', c113.scale, 9042.9 / 2922.82, 1e-5);
  ok(S.linesOfCapture(lead.parts.find(p => p.iso.a === 207).iso) === null && S.linesOfCapture(lead.parts.find(p => p.iso.a === 208).iso).scale === null, 'CapGam has nothing for ²⁰⁷Pb, and relative intensities for ²⁰⁸Pb');
  // sampled: the energy of the photons of many captures is the energy released, line by line in CapGam's proportions
  const R = NIM.mulberry(21), iso113 = cd.parts.find(p => p.iso.a === 113).iso;
  let e = 0, n = 0; const N = 200000;
  for (let i = 0; i < N; i++) for (const at of S.born([{ fate: { kind: 'end', rx: 1, iso: iso113, layer: 0 }, x: [0], y: [0], z: [0] }], R)) for (const E of at.E) { e += E; n++; }
  near('¹¹³Cd: mean energy of the photons of a capture, sampled', e / N / 1e3, 9042.9, 0.005, ' keV');
  near('¹¹³Cd: mean number of photons of a capture, sampled', n / N, c113.mean, 0.005);
  const b10 = bpoly.parts.find(p => p.iso.z === 5 && p.iso.a === 10).iso;
  let got = 0;
  for (let i = 0; i < N; i++) for (const at of S.born([{ fate: { kind: 'end', rx: 2, iso: b10, layer: 0 }, x: [0], y: [0], z: [0] }], R)) got += at.E.filter(E => E === 477612).length;
  near('¹⁰B(n,α): the share of absorptions that give the 477.612 keV photon', got / N, 3602.26 / 3844.3961, 0.005);
  // thermal neutrons on 10 cm of polyethylene, then with 5 cm of lead behind it
  const run = layers => { const wall = S.wallOf(layers), Rr = NIM.mulberry(33), G = S.NeutronGammaTally(wall); for (let i = 0; i < 4000; i++) G.add(NIM.life(wall, 0.0253, Rr, false), Rr, false); return G; };
  await Promise.all([poly, lead].map(S.needFast));
  const bare = run([{ mat: poly, d: 10 }]), clad = run([{ mat: poly, d: 10 }, { mat: lead, d: 5 }]);
  near('the energy of the photons made is the energy through, back and left in the layers', bare.throughE + bare.backE + bare.gave[0], bare.bornE, 1e-9);
  ok(bare.most(bare.from, 1)[0][0] === '¹H' && bare.silent === 0, `thermal neutrons on 10 cm of polyethylene: ${sig(bare.born / bare.sent, 3)} photons made per neutron, by ${bare.most(bare.from, 2).map(m => m[0] + ' ' + NIM.fmtPct(m[1])).join(', ')}`);
  const kb = bare.kerma(), kc = clad.kerma();
  ok(kc.value < 0.2 * kb.value && kb.value > 0, `their kerma in air behind it: ${sig(kb.value, 3)} ± ${sig(kb.error, 2)} pGy cm² per neutron; with 5 cm of lead behind the polyethylene ${sig(kc.value, 3)} ± ${sig(kc.error, 2)}`);
}

console.log('The γ rays of inelastic and other collisions');
{
  const only = async (f, E, n = 40000) => {        // of single collisions with a neutron out, at one energy
    const mat = await S.compile({ f, rho: 1, T: 293.6 }), iso = mat.parts[0].iso, R = NIM.mulberry(17), all = [];
    await S.needFast(mat);
    for (let i = 0; i < n; i++) all.push(...S.fast(iso, 'n', E, R));
    return { per: all.length / n, energy: all.reduce((s, e) => s + e, 0) / n / 1e6, line: keV => all.filter(e => Math.abs(e / 1e3 - keV) < 1).length / n };
  };
  const fe = await only('[56]Fe', 1.5e6), fe2 = await only('[56]Fe', 2.45e6), pb = await only('[208]Pb', 3e6), si = await only('[28]Si', 2.45e6), c = await only('[12]C', 14.1e6), fe14 = await only('[56]Fe', 14.1e6);
  near('⁵⁶Fe under its second level: photons of 847 keV a collision', fe.line(846.8), 1, 0.02);
  near('⁵⁶Fe at 2.45 MeV: the same, every level falls through the first', fe2.line(846.8), 1, 0.02);
  near('²⁰⁸Pb at 3 MeV: photons of 2614.5 keV a collision', pb.line(2614.5), 1, 0.02);
  near('²⁸Si at 2.45 MeV: photons of 1779 keV a collision', si.line(1779), 1, 0.02);
  near('¹²C at 14.1 MeV: photons of 4439 keV a collision (0.21 b of 0.424 b)', c.line(4439), 0.21 / 0.424, 0.04);
  ok(fe14.energy > 4.5 && fe14.energy < 7 && fe2.energy < 2.45, `⁵⁶Fe: ${sig(fe2.energy, 3)} MeV of γ rays a collision at 2.45 MeV and ${sig(fe14.energy, 3)} at 14.1`);
  const wall = S.wallOf([{ mat: iron, d: 10 }]), R = NIM.mulberry(33), G = S.NeutronGammaTally(wall); await S.needFast(iron);
  for (let i = 0; i < 6000; i++) G.add(NIM.life(wall, 2.45e6, R, false), R, false);
  near('2.45 MeV neutrons on 10 cm of iron: the energy made is the energy through, back and left', G.throughE + G.backE + G.gave[0], G.bornE, 1e-9);
  ok(G.fast > 5 * (G.born - G.fast) && G.kFast > 0.5 * G.k, `...${sig(G.fast / G.sent, 3)} photons a neutron by inelastic collisions and ${sig((G.born - G.fast) / G.sent, 3)} by capture; behind the wall inelastic ones give ${NIM.fmtPct(G.kFast / G.k)} of the kerma`);
}

const nist = new URL('../../../data/raw/photoat/nist/', import.meta.url);
if (!existsSync(nist)) console.log('NIST\'s tables are not here (python -m playground.build fetch photoat): that comparison is left out');
else {
  console.log('Against NIST\'s tables of the mass attenuation coefficient (compared on this machine; not part of the site)');
  const table = name => {
    const rows = [...readFileSync(new URL(name + '.html', nist), 'latin1').matchAll(/^\s*([A-Z]\d?\s+)?(\d\.\d+E[+-]\d\d)\s+(\d\.\d+E[+-]\d\d)\s+(\d\.\d+E[+-]\d\d)\s*$/gm)].map(m => [1e6 * +m[2], +m[3], +m[4]]);
    const twice = new Set(rows.filter((r, i) => rows.some((q, j) => j !== i && q[0] === r[0])).map(r => r[0]));
    return { rows: rows.filter(r => !twice.has(r[0])), edges: [...twice] };
  };
  const symbols = Object.entries(NIM.IDX.el).filter(([, e]) => e.z <= 92).sort((a, b) => a[1].z - b[1].z);
  const high = [], low = [], worst = [];
  for (const [sym, e] of symbols) {
    const t = table('z' + String(e.z).padStart(2, '0')), mat = await S.compile({ f: sym, rho: 1, T: 293.6 });
    let most = 0, at = 0;
    for (const [E, mu] of t.rows) {
      if (t.edges.some(x => Math.abs(E / x - 1) < 0.02)) continue;          // the library's edges are not at NIST's energies
      const d = S.mu(mat, E).total / mu - 1;
      (E >= 1e5 ? high : low).push(d);
      if (E >= 1e5 && Math.abs(d) > Math.abs(most)) { most = d; at = E; }
    }
    worst.push([sym, most, at]);
  }
  worst.sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]));
  const within = (a, tol) => a.filter(d => Math.abs(d) <= tol).length;
  ok(within(high, 0.01) >= 0.99 * high.length, `${symbols.length} elements, 100 keV to 20 MeV: ${within(high, 0.01)} of ${high.length} values within 1%, ${within(high, 0.003)} within 0.3%; median ${pct(median(high))}; furthest ${worst.slice(0, 4).map(w => `${w[0]} ${pct(w[1])} at ${NIM.fmtE(w[2])}`).join(', ')}`);
  ok(within(low, 0.05) >= 0.95 * low.length, `1 keV to 100 keV, away from the edges: ${within(low, 0.01)} of ${low.length} within 1%, ${within(low, 0.05)} within 5%; median ${pct(median(low))}`);
  for (const [name, mat] of [['air', air], ['water', water], ['polyethylene', await preset('poly')]]) {      // NIST's ordinary concrete is another mixture than the ready one here
    const t = table(name), d = t.rows.filter(r => r[0] >= 1e4 && !t.edges.some(x => Math.abs(r[0] / x - 1) < 0.02)).map(([E, mu]) => S.mu(mat, E).total / mat.rho / mu - 1);
    ok(Math.max(...d.map(Math.abs)) < 0.012, `${name}, 10 keV to 20 MeV: within ${pct(Math.max(...d.map(Math.abs))).slice(1)} (median ${pct(median(d))})`);
  }
  // kerma in air: the energy-transfer coefficient here against NIST's energy-absorption coefficient, which is smaller
  // by the share the electrons radiate away again (little under a few MeV)
  const t = table('air'), d = t.rows.filter(r => r[0] >= 1e4 && !t.edges.some(x => Math.abs(r[0] / x - 1) < 0.02)).map(([E, , en]) => [E, S.kappa(E) / en - 1]);
  const upto = (lo, hi) => d.filter(r => r[0] >= lo && r[0] <= hi).map(r => r[1]);
  ok(Math.max(...upto(1e4, 2e6).map(Math.abs)) < 0.015, `air, energy handed to electrons against NIST's energy absorbed: 10 keV to 2 MeV ${pct(Math.min(...upto(1e4, 2e6)))} (near 80 keV, where the electrons' binding matters) to ${pct(Math.max(...upto(1e4, 2e6)))}; at 10 MeV ${pct(d.find(r => r[0] === 1e7)[1])}, at 20 MeV ${pct(d.find(r => r[0] === 2e7)[1])}`);
}

console.log(bad ? `${bad} FAILED` : 'all checks passed');
process.exit(bad ? 1 : 0);
