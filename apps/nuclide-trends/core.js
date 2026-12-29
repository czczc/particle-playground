// Nuclide Trends: the quantities, the curves through them, and which values rest on extrapolated masses. No drawing in
// this file. The data and the formulas are the Chart of Nuclides' (../chart-of-nuclides/core.js).
// In the page: window.TRENDS = trends(window.CN).  In node: require('./core.js')(E, make), with the chart's engine and maker.
(function (root) {
'use strict';

// Per quantity: its formula, its button, its name, a line about it, and whether its axis is logarithmic.
const Q = {
  s2n: ['s2n', 'S<sub>2n</sub>', 'Two-neutron separation energy', 'Drops after a closed neutron shell.'],
  ngap: ['s2n - at(0,2,s2n)', 'Shell gap', 'Two-neutron shell gap', 'S<sub>2n</sub> minus its value two neutrons further. Peaks at closed neutron shells.'],
  sn: ['sn', 'S<sub>n</sub>', 'Neutron separation energy', 'The zigzag is neutron pairing.'],
  s2p: ['s2p', 'S<sub>2p</sub>', 'Two-proton separation energy', 'Drops after a closed proton shell.'],
  pgap: ['s2p - at(2,0,s2p)', 'Shell gap', 'Two-proton shell gap', 'S<sub>2p</sub> minus its value two protons further. Peaks at closed proton shells.'],
  sp: ['sp', 'S<sub>p</sub>', 'Proton separation energy', 'The zigzag is proton pairing.'],
  mass: ['me', 'Mass', 'Mass above the most bound isobar', 'β decay runs downhill. Even mass numbers have two parabolas.'],
  qb: ['qb', 'Q(β<sup>−</sup>)', 'Q value of β⁻ decay', 'Above zero β⁻ decay is allowed.'],
  qec: ['qec', 'Q(ε)', 'Q value of electron capture', 'Above zero electron capture is allowed.'],
  qa: ['qa', 'Q(α)', 'Q value of α decay', 'Rises sharply just above N = 126.'],
  t: ['t', 'Half-life', 'Half-life', 'Stable nuclides have no point.', true],
  e2: ['e2', 'E(2<sup>+</sup>)', 'Energy of the first 2⁺ state', 'High at closed shells and low in deformed nuclei.', true],
  r42: ['r42', 'E(4<sup>+</sup>)/E(2<sup>+</sup>)', 'Ratio of the first 4⁺ and 2⁺ energies', 'About 2 for a vibrator and 3.33 for a rigid rotor.'],
  sng: ['sng', 'σ(n,γ)', 'Thermal neutron capture cross section', 'Low at closed neutron shells. The highest is <sup>135</sup>Xe.', true],
  nu: ['Q(nu,e-)', 'Q(ν<sub>e</sub>,e<sup>−</sup>)', 'Q value of νₑ capture', 'Between ground states. Below zero there is a threshold.'],
};
// What a curve can run along: its name, the axis, the quantities offered, and the nuclide whose curve is the example. `twin` is what a quantity becomes in the
// other direction, where neutrons and protons change places.
const ALONG = {
  z: { name: 'Isotopes', axis: 'N', words: 'Neutron number N', offer: ['s2n', 'ngap', 'sn', 'qb', 'qa', 't', 'e2', 'r42', 'sng', 'nu'], start: '132Sn' },
  n: { name: 'Isotones', axis: 'Z', words: 'Proton number Z', offer: ['s2p', 'pgap', 'sp', 'qb', 'qa', 't', 'e2', 'r42', 'sng', 'nu'], start: '132Sn' },
  a: { name: 'Isobars', axis: 'Z', words: 'Proton number Z', offer: ['mass', 'qb', 'qec', 'qa', 't', 'nu'], start: '136Xe' },
};
const TWIN = { s2n: 's2p', s2p: 's2n', ngap: 'pgap', pgap: 'ngap', sn: 'sp', sp: 'sn' };

// The nuclides whose masses a column of NuDat's is made of, as steps in Z and N from its own. (That these are the masses
// is checked in tools/check.mjs.) Of ΔQ(α) only the nuclide's own and its daughter's are taken.
const MADE_OF = {
  me: [], bea: [], ldm: [], sn: [[0, -1]], sp: [[-1, 0]], s2n: [[0, -2]], s2p: [[-2, 0]], gap: [[0, -1], [0, 1]], qb: [[1, -1]], qec: [[-1, 1]], qbp: [[-1, 1]],
  qa: [[-2, -2]], dqa: [[-2, -2]], q2b: [[2, -2]], q2ec: [[-2, 2]], qbn: [[1, -2]], qb2n: [[1, -3]], qecp: [[-2, 1]],
};

function trends(E, make = E.make) {
  const A = (i) => E.Z[i] + E.N[i];
  const group = { z: (i) => E.Z[i], n: (i) => E.N[i], a: A }, across = { z: (i) => E.N[i], n: (i) => E.Z[i], a: (i) => E.Z[i] };

  // The same engine on the measured masses alone: a value it cannot give rests on an extrapolated one. NuDat marks those
  // of its mass excesses; where it has a separation energy or a Q value but no mass excess, the mass is extrapolated too.
  const known = ['11O', '15Ne'].map((s) => E.find(s)?.i);                       // but these two, whose binding energies NuDat gives as measured
  const sure = (i) => i >= 0 && (isFinite(E.col.me[i]) ? !E.row(i).sys : known.includes(i));
  const cols = {};
  for (const [k, col] of Object.entries(E.col)) {
    const from = MADE_OF[k];
    cols[k] = Array.from(col, (v, i) => (isNaN(v) || (from && !(sure(i) && from.every(([dz, dn]) => sure(E.index(E.Z[i] + dz, E.N[i] + dn))))) ? null : v));
  }
  const M = make({ ...E.DATA, cols });

  /** the curves of a quantity (a key of Q) or a formula: {ok, err, kind, log, points: [{i, k, x, v, y, open}], curves: Map k -> points by x, step} */
  function curves(along, key, formula) {
    const src = key ? Q[key][0] : formula, f = E.compile(src), m = M.compile(src);
    if (!f.ok) return { ok: false, err: f.err };
    if (f.mode || f.bool) return { ok: false, err: 'a number is needed here, such as sn - sp' };
    const log = key ? !!Q[key][4] : ['time', 'barn', 'yield'].includes(f.kind), points = [], lowest = new Map();
    if (key === 'mass') for (let i = 0; i < E.count; i++) if (isFinite(E.col.me[i]) && !(E.col.me[lowest.get(A(i))] <= E.col.me[i])) lowest.set(A(i), i);
    let step = 2;
    for (let i = 0; i < E.count; i++) {
      const base = lowest.get(A(i)), v = f.f(i) - (key === 'mass' ? E.col.me[base] ?? NaN : 0), y = log ? Math.log10(v) : v;
      if (!isFinite(y)) continue;
      if (E.Z[i] % 2 || E.N[i] % 2) step = 1;
      points.push({ i, k: group[along](i), x: across[along](i), v, y, open: !isFinite(m.f(i)) || (key === 'mass' && !sure(base)) });
    }
    const by = new Map();
    for (const p of points) { if (!by.has(p.k)) by.set(p.k, []); by.get(p.k).push(p); }
    for (const c of by.values()) c.sort((a, b) => a.x - b.x);
    return { ok: true, src: f.src, kind: f.kind, log, points, curves: by, step };
  }
  /** the lines to draw through a curve: broken where a nuclide is missing, and for an even mass number one through the
      even-even nuclides and one through the odd-odd */
  function lines(c, along, step) {
    const two = along === 'a' && c.length && c[0].k % 2 === 0, out = [];
    for (const part of two ? [c.filter((p) => p.x % 2 === 0), c.filter((p) => p.x % 2)] : [c]) {
      let run = [];
      for (const p of part) { if (run.length && p.x - run.at(-1).x > (two ? 2 : step)) { out.push(run); run = []; } run.push(p); }
      if (run.length) out.push(run);
    }
    return out;
  }
  /** what is typed to pick a curve out ("Sn", "tin", "132Sn", "82") -> {k, i: the nuclide if one was named} or null */
  function named(text, along) {
    const s = text.trim(), hit = E.find(s);
    if (/^\d+$/.test(s)) return { k: +s, i: -1 };
    if (!hit) return null;
    return hit.z !== undefined ? (along === 'z' ? { k: hit.z, i: -1 } : null) : { k: group[along](hit.i), i: hit.i };
  }
  const title = (k, along) => (along === 'z' ? E.DATA.names[k] ?? `Z = ${k}` : along === 'n' ? `N = ${k}` : `A = ${k}`);
  /** a value as the page writes it */
  const text = (v, set) => (set.kind !== 'energy' ? E.fmt(v, set.kind) : set.log && Math.abs(v) < 1000 ? `${E.sig(v, 4)} keV` : `${(v / 1000).toFixed(3).replace('-', '−')} MeV`);
  /** the main decays of a ground state, at most two: the first gives the colour (E.cls), a second is there from 1% */
  function decays(i) {
    const all = E.row(i).md, sure = all.filter((m) => m[2] !== '<');
    return (sure.length ? sure : all).slice().sort((a, b) => (b[1] ?? 0) - (a[1] ?? 0)).filter((m, k) => !k || m[1] >= 1).slice(0, 2);
  }
  return { E, M, Q, ALONG, TWIN, A, group, across, decays, sure, curves, lines, named, title, text };
}

if (typeof module !== 'undefined' && module.exports) module.exports = trends; else root.TRENDS = trends(root.CN);
})(typeof window !== 'undefined' ? window : globalThis);
