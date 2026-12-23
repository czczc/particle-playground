// Checks of data.js against NuDat's raw file, and of core.js against NuDat's own columns and known values.
//   node tools/check.mjs
import { readFileSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
const here = dirname(fileURLToPath(import.meta.url));
const window = {}; new Function('window', readFileSync(join(here, '..', 'data.js'), 'utf8'))(window);
const E = createRequire(import.meta.url)(join(here, '..', 'core.js'))(window.CHART);
let fail = 0; const ok = (c, msg) => { if (!c) { fail++; console.log('FAIL', msg); } };
const at = (s) => E.find(s).i;
const val = (f, s) => { const c = E.compile(f); if (!c.ok) throw new Error(f + ': ' + c.err); return c.f(at(s)); };
const near = (a, b, tol) => Math.abs(a - b) <= tol;

// 1. data.js against the raw file, nuclide by nuclide
{
  const rawPath = join(here, '..', '..', '..', 'data', 'raw', 'nudat', 'output.json');     // the playground's copy of NuDat's file
  if (existsSync(rawPath)) {
    const raw = JSON.parse(readFileSync(rawPath, 'utf8')).nuclides;
    let n = 0, bad = 0;
    const pairs = [['qb', (x) => x.qValues?.betaMinus], ['qec', (x) => x.qValues?.electronCapture], ['qa', (x) => x.qValues?.alpha], ['sn', (x) => x.separationEnergies?.neutronSeparationEnergy],
      ['s2n', (x) => x.separationEnergies?.twoNeutronSeparationEnergy], ['bea', (x) => x.bindingEnergy], ['e2', (x) => x.excitedStateEnergies?.firstTwoPlusEnergy], ['fy235', (x) => x.fissionYields?.FY235U]];
    for (const x of raw) {
      const i = E.index(x.z, x.n); if (i < 0) { bad++; continue; }
      const g = (x.levels || []).find((l) => l.energy.value === 0) || (x.levels || [])[0];
      const t = g?.halflife?.inSeconds?.value;
      if (t !== undefined) { n++; if (!near(E.T[i] / t, 1, 1e-5)) bad++; }
      if (g && String(g.halflife?.value).toUpperCase() === 'STABLE') { n++; if (E.T[i] !== Infinity) bad++; }
      if (g?.massExcess) { n++; if (!near(E.col.me[i], +g.massExcess.value, 1e-3)) bad++; }
      for (const [k, get] of pairs) { const o = get(x); if (o) { n++; if (!near(E.col[k][i], +o.value, Math.abs(+o.value) * 1e-6 + 1e-9)) bad++; } else if (!isNaN(E.col[k][i])) bad++; }
    }
    console.log(`1. data.js against NuDat's file: ${raw.length} nuclides, ${n} numbers compared, ${bad} differ`);
    ok(bad === 0 && raw.length === E.count, 'data.js differs from the raw file');
  } else console.log('1. skipped: tools/raw/output.json is not here (python3 tools/fetch.py)');
}

// 2. reactions worked out from the mass excesses, against the columns NuDat lists itself
{
  const same = (formula, column, sign = 1, shift = [0, 0]) => {
    const c = E.compile(formula); let n = 0, worst = 0;
    for (let i = 0; i < E.count; i++) {
      const j = E.index(E.Z[i] + shift[0], E.N[i] + shift[1]); if (j < 0) continue;
      const a = c.f(i), b = sign * E.col[column][j];
      if (!isFinite(a) || !isFinite(b)) continue;
      n++; worst = Math.max(worst, Math.abs(a - b));
    }
    return { n, worst };
  };
  const rows = [['Q(g,n)', 'sn', -1], ['Q(g,p)', 'sp', -1], ['Q(g,2n)', 's2n', -1], ['Q(g,2p)', 's2p', -1], ['Q(g,a)', 'qa', 1], ['Q(e,nu)', 'qec', 1], ['Q(nu,e-)', 'qb', 1], ['Q(nubar,e+)', 'qbp', 1],
    ['Q(n,g)', 'sn', 1, [0, 1]], ['Q(p,g)', 'sp', 1, [1, 0]]];
  console.log('2. reaction Q from the mass excesses against NuDat\'s own columns (largest difference, keV):');
  for (const [f, k, sgn, shift] of rows) { const r = same(f, k, sgn, shift); console.log(`   ${f.padEnd(12)} = ${sgn < 0 ? '−' : ''}${k}${shift ? ' of the product' : ''}: ${r.n} nuclides, ${r.worst.toFixed(3)}`); ok(r.n > 2500 && r.worst < 2.5, f); }
}

// 3. known values
{
  const rows = [['Q(n,g)', '1H', 2224.57, 0.05, 'deuteron binding'], ['Eth(nubar,e+)', '1H', 1806.07, 0.05, 'inverse beta decay'], ['Eth(nu,e-)', '71Ga', 232.5, 0.3, '71Ga'], ['Eth(nu,e-)', '37Cl', 813.9, 0.3, '37Cl'],
    ['Q(p,n)', '7Li', -1644.2, 0.3, '7Li(p,n)'], ['Q(a,n)', '13C', 2215.6, 0.3, '13C(a,n)'], ['Q(d,p)', '2H', 4032.7, 0.5, 'd(d,p)t'], ['Q(d,n)', '3H', 17589.3, 0.5, 'd-t fusion'], ['q2b', '136Xe', 2457.8, 0.5, '136Xe'],
    ['q2b', '76Ge', 2039.1, 0.3, '76Ge'], ['Q(g,n)', '9Be', -1664.5, 0.3, '9Be(g,n)'], ['Eth(nu,e-)', '40Ar', 1504.4, 0.6, '40Ar to the 40K ground state']];
  console.log('3. known values:');
  for (const [f, s, want, tol, what] of rows) { const v = val(f, s); console.log(`   ${what.padEnd(28)} ${f.padEnd(14)} ${v.toFixed(2)} keV (expected ${want})`); ok(near(v, want, tol), what); }
}

// 4. the formula language
{
  const T = (f, s, want) => { const v = val(f, s); ok(v === want || near(v, want, Math.abs(want) * 1e-9), `${f} at ${s}: ${v}, expected ${want}`); };
  T('z', '137Cs', 55); T('n', '137Cs', 82); T('a', '137Cs', 137); T('nz', '137Cs', 27);
  T('1 d < t < 100 y', '137Cs', 1); T('1 d < t < 10 y', '137Cs', 0); T('t > 1 Gy', '238U', 1); T('stable', '40Ar', 1); T('not stable and abund > 0', '40K', 1);
  T('2 + 3 * 4', '1H', 14); T('(2 + 3) * 4', '1H', 20); T('2 ^ 3 ^ 2', '1H', 512); T('-2 ^ 2', '1H', -4); T('1.5 MeV', '1H', 1500); T('3 min', '1H', 180); T('5%', '1H', 5);
  T('even(z) and odd(n)', '9Be', 1); T('magic(z) and magic(n)', '208Pb', 1); T('magic(n)', '137Cs', 1); T('if(z > 50, 1, 2)', '137Cs', 1);
  T('br(ec)', '40K', 10.72); T('br(b-)', '40K', 89.28); T('br(a)', '238U', 100); T('br(sf) > 0', '238U', 1); T('br(a)', '137Cs', 0);
  T('at(0, 1, z)', '137Cs', 55); T('at(1, -1, n)', '137Cs', 81); T('has(e2)', '208Pb', 1); T('has(e2)', '137Cs', 0); T('gamma(661.7)', '137Cs', 1); T('gamma(661.7, 0.01)', '137Cs', 0);
  T('max(z, n)', '137Cs', 82); T('abs(-3)', '1H', 3); T('log10(1000)', '1H', 3); T('j', '137Cs', 3.5); T('parity', '14N', 1); T('j', '40K', 4); T('parity', '40K', -1);
  T('M(0,0) + m_n - M(0,1)', '136Xe', val('Q(n,g)', '136Xe')); T('sn > 8 MeV or sp > 8 MeV', '137Cs', 1); T('Z == 55 && N != 82', '137Cs', 0); T('!stable', '137Cs', 1);
  ok(isNaN(val('at(0, 200, z)', '137Cs')), 'at() beyond the chart is not a number'); ok(isNaN(val('e2', '137Cs')), 'no 2+ energy for an odd nucleus');
  const kinds = [['t', 'time'], ['qb - sn', 'energy'], ['fy239 / fy235', ''], ['2 * t', 'time'], ['t > 1 y', 'bool'], ['abund', 'pct'], ['Eth(n,2n)', 'energy'], ['sng', 'barn'], ['z', ''], ['be / a', 'energy']];
  for (const [f, k] of kinds) { const c = E.compile(f); ok(c.ok && c.kind === k, `kind of ${f}: ${c.kind}, expected ${k}`); }
  const errors = ['foo', '2 +', 'Q(n,x)', 'Q(n)', 'br(q)', 'at(1,2)', '(1 + 2', '1 2', 'mode + 1', 'sqrt()', 'Q(nu,g)', '#'];
  for (const f of errors) { const c = E.compile(f); ok(!c.ok && c.err, `"${f}" should not compile`); }
  for (const p of E.PRESETS) ok(E.compile(p.f).ok, 'preset ' + p.f);
  for (const [f] of E.WHERE_EXAMPLES) { const c = E.compile(f); ok(c.ok && c.bool, 'example ' + f); }
  for (const p of E.PRESETS) ok(E.presetLabel(p.f.toUpperCase().replace(/ /g, '')) === p.label, 'label of ' + p.f);
  console.log(`4. formula language: ${errors.length} bad formulas refused, ${E.PRESETS.length} menu formulas and ${E.WHERE_EXAMPLES.length} examples compile`);
}

// 5. things the chart can be asked, with answers known from elsewhere
{
  const list = (f) => { const c = E.compile(f), out = []; for (let i = 0; i < E.count; i++) if (c.f(i)) out.push(E.plain(i)); return out; };
  const bb = list('q2b > 0 and qb < 0 and abund > 0');
  console.log(`5. nuclides in nature that can only decay by double beta-minus: ${bb.length} (35 are usually counted, of which 48Ca and 96Zr could also single-beta decay)`);
  ok(bb.length === 33 && ['76Ge', '82Se', '100Mo', '130Te', '136Xe', '150Nd'].every((x) => bb.includes(x)) && !bb.includes('48Ca') && !bb.includes('96Zr'), 'double beta list');
  const st = list('stable'), nat = list('abund > 0');
  console.log(`   stable in NuDat: ${st.length}; with a natural abundance: ${nat.length}; doubly magic and stable: ${list('magic(z) and magic(n) and stable').join(', ')}`);
  ok(nat.length === 287, 'natural nuclides');
  ok(list('magic(z) and magic(n) and stable').join() === '4He,16O,40Ca,208Pb', 'doubly magic stable (48Ca is listed with a half-life)');
}

// 6. decay modes as colours, gamma lines, finding
{
  const parts = (s) => E.parts(at(s)).map((p) => p.c + ' ' + p.share).join(', ');
  ok(parts('40K') === 'bm 89.28, ec 10.72', '40K: ' + parts('40K')); ok(parts('238U').startsWith('a 100, sf'), '238U: ' + parts('238U')); ok(E.cls(at('40Ar')) === 'stable' && E.cls(at('137Cs')) === 'bm', 'classes');
  const g = (s) => E.row(at(s)).g;
  ok(g('137Cs')[0][0] === 661.66 && near(g('137Cs')[0][1], 85.1, 0.2) && g('137Cs')[0][2] === 1, '137Cs line');
  ok(near(g('60Co')[0][1], 99.98, 0.1) && near(g('40K')[0][1], 10.66, 0.1) && g('40K')[0][0] === 1460.82, '60Co and 40K lines');
  const cnt = {}; for (let i = 0; i < E.count; i++) cnt[E.cls(i)] = (cnt[E.cls(i)] || 0) + 1;
  console.log('6. squares by leading decay mode:', Object.entries(cnt).map(([k, v]) => `${E.CLASS_NAME[k]} ${v}`).join(', '));
  ok(E.find('cesium-137').i === at('137Cs') && E.find('Cs 137').i === at('137Cs') && E.find('137cs').i === at('137Cs') && E.find('Tc-99m').i === at('99Tc') && E.find('uranium').i === at('238U') && E.find('Ar').i === at('40Ar') && !E.find('xx') && !E.find('400U'), 'find');
  const u = E.setUser('137Cs 0.3\nK-40\n# a note\nfoo 3\n60Co, 2e-3; U-235 = 7');
  ok(u.n === 4 && u.bad.length === 1 && E.user.get(at('60Co')) === 0.002 && isNaN(E.user.get(at('40K'))) && val('my', '235U') === 7 && val('mine', '40K') === 1 && val('mine', '40Ar') === 0, 'the visitor\'s list');
  E.setUser('');
  ok(E.fmtTime(E.T[at('137Cs')]) === '30.01 y' && E.fmt(1806.07, 'energy') === '1806.1 keV' && E.fmt(Infinity, 'time') === 'stable' && E.sig(1.2345e-7, 3) === '1.23 × 10⁻⁷', 'formatting');
  ok(E.ticks(0, 10, 5).join() === '0,2,4,6,8,10' && E.logTicks(1e-3, 1e3, '').length === 4, 'ticks');
}
console.log(fail ? `${fail} check(s) FAILED` : 'all checks passed');
process.exit(fail ? 1 : 0);
