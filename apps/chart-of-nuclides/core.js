// Chart of Nuclides: the data, the formula language, reactions, finding and formatting. No drawing in this file.
// In the page: window.CN = make(window.CHART).  In node: require('./core.js')(data).
(function (root) {
'use strict';

const YEAR = 31557600;                 // s; the year NuDat uses (365.25 d)
const M_E = 510.99895;                 // keV
const U = 931494.10242;                // keV
const MAGIC = [2, 8, 20, 28, 50, 82, 126];
const UNITS = {
  s: [1, 'time'], ms: [1e-3, 'time'], us: [1e-6, 'time'], 'µs': [1e-6, 'time'], ns: [1e-9, 'time'], ps: [1e-12, 'time'],
  min: [60, 'time'], h: [3600, 'time'], d: [86400, 'time'], y: [YEAR, 'time'], ky: [1e3 * YEAR, 'time'], My: [1e6 * YEAR, 'time'], Gy: [1e9 * YEAR, 'time'],
  eV: [1e-3, 'energy'], keV: [1, 'energy'], MeV: [1e3, 'energy'], GeV: [1e6, 'energy'],
  b: [1, 'barn'], mb: [1e-3, 'barn'], '%': [1, 'pct'],
};

// what a decay mode in NuDat's file is called on the page, and which colour class it belongs to
const MODE_NAME = { 'B-': 'β−', 'EC+B+': 'ε/β+', EC: 'ε', a: 'α', f: 'SF', IT: 'IT', 'B-n': 'β−n', 'B-2n': 'β−2n', 'B-3n': 'β−3n', 'B-4n': 'β−4n',
  ECp: 'εp', EC2p: 'ε2p', EC3p: 'ε3p', ECa: 'εα', ECf: 'εSF', 'B-a': 'β−α', 'B-p': 'β−p', 'B-f': 'β−SF', '2B-': '2β−', p: 'p', '2p': '2p', '3p': '3p', n: 'n', '2n': '2n', '3n': '3n' };
const MODE_CLASS = { 'B-': 'bm', 'B-n': 'bm', 'B-2n': 'bm', 'B-3n': 'bm', 'B-4n': 'bm', 'B-a': 'bm', 'B-p': 'bm', 'B-f': 'bm', '2B-': 'bm',
  'EC+B+': 'ec', EC: 'ec', ECp: 'ec', EC2p: 'ec', EC3p: 'ec', ECa: 'ec', ECf: 'ec', a: 'a', f: 'sf', p: 'p', '2p': 'p', '3p': 'p', n: 'n', '2n': 'n', '3n': 'n', IT: 'it' };
const CLASS_NAME = { stable: 'stable', bm: 'β−', ec: 'ε or β+', a: 'α', sf: 'fission', p: 'proton', n: 'neutron', cl: 'cluster', it: 'IT', none: 'no decay data' };
// which of NuDat's Q columns belongs to a mode
const MODE_Q = { 'B-': 'qb', 'EC+B+': 'qec', EC: 'qec', a: 'qa', 'B-n': 'qbn', 'B-2n': 'qb2n', ECp: 'qecp', '2B-': 'q2b' };

// names a formula can use: [column or getter, kind, what it is]
const VARS = {
  z: ['z', '', 'proton number Z'], n: ['n', '', 'neutron number N'], a: [null, '', 'mass number A'], nz: [null, '', 'N − Z'],
  t: [null, 'time', 'half-life'], stable: [null, 'bool', 'stable'], abund: [null, 'pct', 'natural abundance'],
  me: ['me', 'energy', 'mass excess'], bea: ['bea', 'energy', 'binding energy per nucleon'], be: [null, 'energy', 'binding energy'],
  sn: ['sn', 'energy', 'Sn'], sp: ['sp', 'energy', 'Sp'], s2n: ['s2n', 'energy', 'S2n'], s2p: ['s2p', 'energy', 'S2p'],
  qb: ['qb', 'energy', 'Q(β−)'], qec: ['qec', 'energy', 'Q(ε)'], qbp: ['qbp', 'energy', 'Q(β+)'], qa: ['qa', 'energy', 'Q(α)'], dqa: ['dqa', 'energy', 'ΔQ(α)'],
  q2b: ['q2b', 'energy', 'Q(2β−)'], q2ec: ['q2ec', 'energy', 'Q(2ε)'], qbn: ['qbn', 'energy', 'Q(β−n)'], qb2n: ['qb2n', 'energy', 'Q(β−2n)'], qecp: ['qecp', 'energy', 'Q(εp)'],
  gap: ['gap', 'energy', 'pairing gap'], ldm: ['ldm', 'energy', '(binding − liquid drop fit)/A'],
  ex1: ['ex1', 'energy', 'first excited state'], e0: ['e0', 'energy', 'first excited 0+'], e2: ['e2', 'energy', 'E(2+)'], e22: ['e22', 'energy', 'second 2+'],
  e3: ['e3', 'energy', 'E(3−)'], e4: ['e4', 'energy', 'E(4+)'], r42: ['r42', '', 'E(4+)/E(2+)'],
  beta2: ['beta2', '', 'quadrupole deformation β2'], be42: ['be42', '', 'B(E2; 4→2)/B(E2; 2→0)'],
  sng: ['sng', 'barn', 'thermal σ(n,γ)'], snf: ['snf', 'barn', 'thermal σ(n,f)'],
  fy235: ['fy235', 'yield', 'independent fission yield of 235U'], fy238: ['fy238', 'yield', 'independent fission yield of 238U'],
  fy239: ['fy239', 'yield', 'independent fission yield of 239Pu'], fy241: ['fy241', 'yield', 'independent fission yield of 241Pu'],
  fy252: ['fy252', 'yield', 'independent fission yield of 252Cf'],
  cfy235: ['cfy235', 'yield', 'cumulative fission yield of 235U'], cfy238: ['cfy238', 'yield', 'cumulative fission yield of 238U'],
  cfy239: ['cfy239', 'yield', 'cumulative fission yield of 239Pu'], cfy241: ['cfy241', 'yield', 'cumulative fission yield of 241Pu'],
  cfy252: ['cfy252', 'yield', 'cumulative fission yield of 252Cf'],
  year: ['yr', 'year', 'year of discovery'], j: [null, '', 'spin J'], parity: [null, '', 'parity'],
  eg: [null, 'energy', 'strongest γ line'], ig: [null, 'pct', 'intensity of the strongest γ line'],
  my: [null, '', 'your value'], mine: [null, 'bool', 'in your list'],
};

// what the menus offer; a formula typed by hand that equals one of these takes its name
const PRESETS = [
  ['Decay', 'mode', 'decay mode'], ['Decay', 't', 'half-life'], ['Decay', 'qb', 'Q(β−)'], ['Decay', 'qec', 'Q(ε)'], ['Decay', 'qa', 'Q(α)'], ['Decay', 'q2b', 'Q(2β−)'],
  ['Decay', 'br(bn)', 'β-delayed neutron share'], ['Decay', 'eg', 'strongest γ line'],
  ['Binding', 'bea', 'binding energy per nucleon'], ['Binding', 'me', 'mass excess'], ['Binding', 'sn', 'Sn'], ['Binding', 'sp', 'Sp'], ['Binding', 's2n', 'S2n'], ['Binding', 's2p', 'S2p'],
  ['Binding', 's2n - at(0,2,s2n)', 'two-neutron shell gap'], ['Binding', 'gap', 'pairing gap'], ['Binding', 'ldm', 'binding minus liquid drop, per nucleon'],
  ['Reactions', 'Q(n,g)', 'Q of (n,γ)'], ['Reactions', 'Q(p,n)', 'Q of (p,n)'], ['Reactions', 'Q(a,n)', 'Q of (α,n)'], ['Reactions', 'Eth(n,2n)', '(n,2n) threshold'], ['Reactions', 'Eth(g,n)', '(γ,n) threshold'],
  ['Reactions', 'Eth(nu,e-)', 'νe capture threshold'], ['Reactions', 'Eth(nubar,e+)', 'ν̄e capture threshold'], ['Reactions', 'sng', 'thermal σ(n,γ)'],
  ['Structure', 'e2', 'E(2+)'], ['Structure', 'r42', 'E(4+)/E(2+)'], ['Structure', 'beta2', 'deformation β2'], ['Structure', 'ex1', 'first excited state'], ['Structure', 'j', 'ground-state spin'],
  ['Fission', 'fy235', '235U independent yield'], ['Fission', 'cfy235', '235U cumulative yield'], ['Fission', 'fy239 / fy235', '239Pu over 235U yield'],
  ['History', 'year', 'year of discovery'],
].map(([group, f, label]) => ({ group, f, label }));
const WHERE_EXAMPLES = [
  ['1 d < t < 100 y', 'half-life between a day and a century'],
  ['abund > 0', 'found in nature'],
  ['q2b > 0 and qb < 0 and abund > 0', 'can only decay by double β−'],
  ['br(bn) > 0', 'β-delayed neutron emitters'],
  ['gamma(661.7, 1)', 'a γ line within 1 keV of 661.7 keV'],
  ['Eth(nu,e-) < 1 MeV and abund > 5', 'abundant targets for low-energy νe'],
  ['even(z) and even(n) and r42 > 3.2', 'good rotors'],
  ['year < 1940', 'known before 1940'],
];

function make(DATA) {
  const C = DATA.cols, R = DATA.rows, count = C.z.length;
  const col = {};
  for (const k of Object.keys(C)) {
    const a = new Float64Array(count).fill(NaN), src = C[k];
    if (Array.isArray(src)) { for (let i = 0; i < count; i++) if (src[i] !== null) a[i] = src[i]; } else { for (const i of Object.keys(src)) a[+i] = src[i]; }
    col[k] = a;
  }
  const Z = col.z, N = col.n;
  let ZMAX = 0, NMAX = 0;
  for (let i = 0; i < count; i++) { ZMAX = Math.max(ZMAX, Z[i]); NMAX = Math.max(NMAX, N[i]); }
  const grid = new Int32Array((ZMAX + 1) * (NMAX + 1)).fill(-1);
  for (let i = 0; i < count; i++) grid[Z[i] * (NMAX + 1) + N[i]] = i;
  const index = (z, n) => (z >= 0 && n >= 0 && z <= ZMAX && n <= NMAX && Number.isInteger(z) && Number.isInteger(n) ? grid[z * (NMAX + 1) + n] : -1);
  const T = new Float64Array(count);
  for (let i = 0; i < count; i++) T[i] = isNaN(col.lt[i]) ? NaN : col.lt[i] === 99 ? Infinity : Math.pow(10, col.lt[i]);
  const row = (i) => { const r = R[i]; return { hl: r[0], hs: r[1], jp: r[2], md: r[3], sys: r[4], iso: r[5], lab: r[6], lnk: r[7], g: r[8] }; };
  const sym = (z) => DATA.sym[z];
  const plain = (i) => (Z[i] + N[i]) + sym(Z[i]);
  const spin = new Float64Array(count).fill(NaN), parity = new Float64Array(count).fill(NaN);
  for (let i = 0; i < count; i++) {
    const m = /(\d+)(\/2)?\)?([+-])?/.exec(R[i][2] || '');
    if (!m) continue;
    spin[i] = m[2] ? m[1] / 2 : +m[1];
    if (m[3]) parity[i] = m[3] === '+' ? 1 : -1;
  }
  const user = new Map();              // index -> value (NaN when the list gave only the nuclide)

  // ---- decay modes ----
  /** the ground state's modes as colour classes with their shares, largest first; [] when NuDat lists none */
  const partsCache = new Array(count);
  function parts(i) {
    if (partsCache[i]) return partsCache[i];
    const by = {};
    for (const [mode, pct, q] of R[i][3]) {
      if (q === '<') continue;
      const c = MODE_CLASS[mode] || 'cl';
      by[c] = Math.max(by[c] || 0, pct === null ? 0 : pct);
    }
    let out = Object.keys(by).map((c) => ({ c, share: by[c] })).sort((a, b) => b.share - a.share);
    if (!out.length && R[i][3].length) out = [{ c: MODE_CLASS[R[i][3][0][0]] || 'cl', share: 0 }];      // only upper limits are listed
    return (partsCache[i] = out);
  }
  const cls = (i) => (col.lt[i] === 99 ? 'stable' : parts(i).length ? parts(i)[0].c : 'none');
  const BR_NAME = { 'b-': ['B-'], bm: ['B-'], beta: ['B-'], ec: ['EC+B+', 'EC'], 'b+': ['EC+B+', 'EC'], a: ['a'], alpha: ['a'], sf: ['f'], f: ['f'], p: ['p'], '2p': ['2p'], n: ['n'], '2n': ['2n'],
    bn: ['B-n'], 'b-n': ['B-n'], b2n: ['B-2n'], 'b-2n': ['B-2n'], ecp: ['ECp'], it: ['IT'], '2b': ['2B-'], '2b-': ['2B-'] };
  function branch(i, names) {
    for (const [mode, pct, q] of R[i][3]) if (names.includes(mode)) return q === '<' || pct === null ? 0 : pct;
    return 0;
  }

  // ---- reactions ----
  const PART = { n: [0, 1], p: [1, 0], d: [1, 1], t: [1, 2], h: [2, 1], a: [2, 2], g: [0, 0] };
  /** "2n", "np", "e-", "nubar" ... -> {dz, da, lep: charge of the leptons, mass: fn of mass excesses, ...}; throws on anything else */
  function side(text) {
    const s = text.replace(/\s+/g, '').toLowerCase().replace(/alpha/g, 'a').replace(/gamma/g, 'g').replace(/3he/g, 'h');
    const out = { dz: 0, da: 0, hadrons: [], e: 0, pos: 0, nu: 0, text: s };
    let pos = 0;
    const re = /(\d*)(nubar|nu|e\+|e-|e|n|p|d|t|h|a|g)/y;
    while (pos < s.length) {
      re.lastIndex = pos;
      const m = re.exec(s);
      if (!m) throw new Error(`"${text}" is not a particle I know (n, p, d, t, h, a, g, nu, nubar, e-, e+)`);
      const k = m[1] ? +m[1] : 1, name = m[2];
      if (name === 'nu' || name === 'nubar') out.nu += k;
      else if (name === 'e+') out.pos += k;
      else if (name === 'e' || name === 'e-') out.e += k;
      else { for (let j = 0; j < k; j++) out.hadrons.push(name); out.dz += k * PART[name][0]; out.da += k * (PART[name][0] + PART[name][1]); }
      pos = re.lastIndex;
    }
    return out;
  }
  /** a reaction on every nuclide: target(in, out)residual. Returns {q(i), eth(i), dz, dn, label} with energies in keV. */
  function reaction(inText, outText) {
    const a = side(inText), b = side(outText);
    if (a.pos) throw new Error('a positron going in is not supported');
    // charge: an electron going out (or a positron going in) raises Z of the residual by one, and the reverse
    const dz = a.dz - b.dz + b.e - b.pos - a.e;
    const da = a.da - b.da;
    const dn = da - dz;
    const lepIn = a.nu + a.e, lepOut = b.nu + b.e + b.pos;
    if (lepIn !== lepOut) throw new Error(`leptons do not balance in (${inText},${outText})`);
    const mexOf = (name) => (name === 'g' ? 0 : col.me[index(PART[name][0], PART[name][1])]);
    let mexIn = 0, mexOut = 0, massIn = 0;
    for (const h of a.hadrons) { mexIn += mexOf(h); massIn += (PART[h][0] + PART[h][1]) * U + mexOf(h) - PART[h][0] * M_E; }      // bare nuclei for the kinematics
    for (const h of b.hadrons) mexOut += mexOf(h);
    // with atomic masses an electron leaving with the nucleus one charge higher costs nothing; a positron costs two electron masses
    const extra = 2 * M_E * b.pos;
    const q = (i) => { const j = index(Z[i] + dz, N[i] + dn); return j < 0 ? NaN : col.me[i] + mexIn - col.me[j] - mexOut - extra; };
    const eth = (i) => {
      const Q = q(i);
      if (isNaN(Q)) return NaN;
      if (Q >= 0) return 0;
      const mt = (Z[i] + N[i]) * U + col.me[i] - Z[i] * M_E;
      return -Q * (2 * (massIn + mt) - Q) / (2 * mt);
    };
    return { q, eth, dz, dn };
  }

  // ---- the formula language ----
  function tokenize(src) {
    const out = []; let m;
    const re = /\s*(?:(\d+\.?\d*(?:[eE][+-]?\d+)?|\.\d+(?:[eE][+-]?\d+)?)|([A-Za-zµ_][A-Za-z0-9_µ]*)|(<=|>=|==|!=|&&|\|\||[-+*/^()<>=,!%]))/y;
    let pos = 0;
    while (pos < src.length) {
      if (/^\s*$/.test(src.slice(pos))) break;
      re.lastIndex = pos; m = re.exec(src);
      if (!m) throw new Error(`cannot read "${src.slice(pos).trim().slice(0, 12)}"`);
      if (m[1] !== undefined) out.push({ t: 'num', v: parseFloat(m[1]) });
      else if (m[2] !== undefined) out.push({ t: 'id', v: m[2] });
      else out.push({ t: 'op', v: m[3] });
      pos = re.lastIndex;
    }
    return out;
  }
  const num = (v, kind = '') => ({ f: () => v, kind, bool: false });
  const getter = {
    a: (i) => Z[i] + N[i], nz: (i) => N[i] - Z[i], t: (i) => T[i], stable: (i) => (col.lt[i] === 99 ? 1 : 0), abund: (i) => (isNaN(col.ab[i]) ? 0 : col.ab[i]),
    be: (i) => col.bea[i] * (Z[i] + N[i]), j: (i) => spin[i], parity: (i) => parity[i],
    eg: (i) => (R[i][8].length ? R[i][8][0][0] : NaN), ig: (i) => (R[i][8].length && R[i][8][0][2] !== 2 ? R[i][8][0][1] : NaN),
    my: (i) => (user.has(i) ? user.get(i) : NaN), mine: (i) => (user.has(i) ? 1 : 0),
  };
  function compile(source) {
    const src = String(source || '').trim();
    if (!src) return { ok: false, err: 'empty', src };
    if (src.toLowerCase() === 'mode') return { ok: true, src, mode: true, kind: 'mode', bool: false, f: () => NaN };
    let tk, p = 0;
    const peek = () => tk[p], isOp = (v) => tk[p] && tk[p].t === 'op' && tk[p].v === v, isId = (v) => tk[p] && tk[p].t === 'id' && tk[p].v.toLowerCase() === v;
    const need = (v) => { if (!isOp(v)) throw new Error(`expected "${v}"${tk[p] ? ` before "${tk[p].v}"` : ' at the end'}`); p++; };
    /** the raw text of a call's arguments, for names that are not formulas: Q(n,g), br(b-) */
    function rawArgs() {
      need('(');
      let depth = 1, q = p;
      while (q < tk.length && depth) { if (tk[q].t === 'op' && tk[q].v === '(') depth++; if (tk[q].t === 'op' && tk[q].v === ')') depth--; q++; }
      if (depth) throw new Error('a bracket is not closed');
      // rebuild the text between the brackets from the tokens (spaces do not matter here)
      const text = tk.slice(p, q - 1).map((t) => t.v).join('');
      p = q;
      return text.split(',');
    }
    const both = (a, b, fn, kind, bool) => ({ f: (i) => fn(a.f(i), b.f(i)), kind, bool: !!bool });
    const sameKind = (a, b) => (a.kind === b.kind ? a.kind : !a.kind ? b.kind : !b.kind ? a.kind : '');
    function primary() {
      const t = peek();
      if (!t) throw new Error('the formula stops too early');
      if (t.t === 'num') {
        p++;
        const u = tk[p];
        if (u && ((u.t === 'id' && UNITS[u.v]) || (u.t === 'op' && u.v === '%'))) { p++; return num(t.v * UNITS[u.v][0], UNITS[u.v][1]); }
        return num(t.v);
      }
      if (t.t === 'op' && t.v === '(') { p++; const e = or(); need(')'); return e; }
      if (t.t !== 'id') throw new Error(`unexpected "${t.v}"`);
      p++;
      const name = t.v.toLowerCase();
      if (isOp('(')) return call(name, t.v);
      if (name === 'true') return { f: () => 1, kind: 'bool', bool: true };
      if (name === 'false') return { f: () => 0, kind: 'bool', bool: true };
      if (name === 'm_e') return num(M_E, 'energy');
      if (name === 'u') return num(U, 'energy');
      if (name === 'm_n') return num(col.me[index(0, 1)], 'energy');
      if (name === 'm_h') return num(col.me[index(1, 0)], 'energy');
      if (name === 'mode') throw new Error('"mode" stands alone; for a share use br(a), br(b-), br(ec), br(sf) ...');
      const v = VARS[name];
      if (!v) throw new Error(`"${t.v}" is not a name I know`);
      const f = v[0] ? ((c) => (i) => c[i])(col[v[0]]) : getter[name];
      return { f, kind: v[1] === 'bool' ? 'bool' : v[1], bool: v[1] === 'bool' };
    }
    function call(name, shown) {
      if (name === 'q' || name === 'eth') {
        const a = rawArgs();
        if (a.length !== 2) throw new Error(`${shown} takes what goes in and what comes out: ${shown}(n,g)`);
        const r = reaction(a[0], a[1]);
        return { f: name === 'q' ? r.q : r.eth, kind: 'energy', bool: false };
      }
      if (name === 'br') {
        const a = rawArgs();
        const names = BR_NAME[a.join(',').toLowerCase()];
        if (!names) throw new Error('br() takes a mode: b-, ec, a, sf, p, n, bn, b2n, ecp, 2b, it');
        return { f: (i) => branch(i, names), kind: 'pct', bool: false };
      }
      need('(');
      const args = [];
      if (!isOp(')')) { args.push(or()); while (isOp(',')) { p++; args.push(or()); } }
      need(')');
      const n = args.length, A = args;
      const want = (k, how) => { if (n !== k) throw new Error(`${shown} is written ${how}`); };
      const one = (fn, kind) => { want(1, `${shown}(x)`); return { f: (i) => fn(A[0].f(i)), kind: kind === undefined ? A[0].kind : kind, bool: kind === 'bool' }; };
      switch (name) {
        case 'abs': return one(Math.abs);
        case 'sqrt': return one(Math.sqrt, '');
        case 'log': case 'log10': return one(Math.log10, '');
        case 'ln': return one(Math.log, '');
        case 'exp': return one(Math.exp, '');
        case 'round': return one(Math.round);
        case 'floor': return one(Math.floor);
        case 'even': return one((x) => (isNaN(x) ? 0 : x % 2 === 0 ? 1 : 0), 'bool');
        case 'odd': return one((x) => (isNaN(x) ? 0 : Math.abs(x % 2) === 1 ? 1 : 0), 'bool');
        case 'magic': return one((x) => (MAGIC.includes(x) ? 1 : 0), 'bool');
        case 'has': return one((x) => (isNaN(x) ? 0 : 1), 'bool');
        case 'min': want(2, 'min(x, y)'); return both(A[0], A[1], Math.min, sameKind(A[0], A[1]));
        case 'max': want(2, 'max(x, y)'); return both(A[0], A[1], Math.max, sameKind(A[0], A[1]));
        case 'if': want(3, 'if(condition, x, y)'); return { f: (i) => (A[0].f(i) ? A[1].f(i) : A[2].f(i)), kind: sameKind(A[1], A[2]), bool: A[1].bool && A[2].bool };
        case 'at': {
          want(3, 'at(dz, dn, x): x at the nuclide dz protons and dn neutrons away');
          return { f: (i) => { const j = index(Z[i] + A[0].f(i), N[i] + A[1].f(i)); return j < 0 ? NaN : A[2].f(j); }, kind: A[2].kind, bool: A[2].bool };
        }
        case 'm': {
          if (n === 0) return { f: (i) => col.me[i], kind: 'energy', bool: false };
          want(2, 'M(dz, dn): the mass excess dz protons and dn neutrons away');
          return { f: (i) => { const j = index(Z[i] + A[0].f(i), N[i] + A[1].f(i)); return j < 0 ? NaN : col.me[j]; }, kind: 'energy', bool: false };
        }
        case 'gamma': {
          if (n !== 1 && n !== 2) throw new Error('gamma(E, dE): a γ line within dE of E (keV)');
          const dE = n === 2 ? A[1] : num(1);
          return { f: (i) => { const e = A[0].f(i), d = dE.f(i); for (const g of R[i][8]) if (Math.abs(g[0] - e) <= d) return 1; return 0; }, kind: 'bool', bool: true };
        }
        default: throw new Error(`"${shown}" is not a function I know`);
      }
    }
    function power() { const a = primary(); if (isOp('^')) { p++; const b = unary(); return both(a, b, Math.pow, ''); } return a; }
    function unary() {
      if (isOp('-')) { p++; const a = unary(); return { f: (i) => -a.f(i), kind: a.kind, bool: false }; }
      if (isOp('+')) { p++; return unary(); }
      return power();
    }
    function mul() {
      let a = unary();
      for (;;) {
        if (isOp('*')) { p++; const b = unary(); a = both(a, b, (x, y) => x * y, !a.kind ? b.kind : !b.kind ? a.kind : ''); }
        else if (isOp('/')) { p++; const b = unary(); a = both(a, b, (x, y) => x / y, !b.kind ? a.kind : ''); }
        else return a;
      }
    }
    function add() {
      let a = mul();
      for (;;) {
        if (isOp('+')) { p++; const b = mul(); a = both(a, b, (x, y) => x + y, sameKind(a, b)); }
        else if (isOp('-')) { p++; const b = mul(); a = both(a, b, (x, y) => x - y, sameKind(a, b)); }
        else return a;
      }
    }
    const CMP = { '<': (x, y) => x < y, '<=': (x, y) => x <= y, '>': (x, y) => x > y, '>=': (x, y) => x >= y, '=': (x, y) => x === y, '==': (x, y) => x === y, '!=': (x, y) => x !== y && !isNaN(x) && !isNaN(y) };
    function compare() {
      let left = add(), res = null;
      while (tk[p] && tk[p].t === 'op' && CMP[tk[p].v]) {
        const fn = CMP[tk[p].v]; p++;
        const right = add(), l = left;
        const term = { f: (i) => (fn(l.f(i), right.f(i)) ? 1 : 0), kind: 'bool', bool: true };
        res = res ? ((r) => ({ f: (i) => (r.f(i) && term.f(i) ? 1 : 0), kind: 'bool', bool: true }))(res) : term;
        left = right;
      }
      return res || left;
    }
    function not() {
      if (isId('not') || isOp('!')) { p++; const a = not(); return { f: (i) => (a.f(i) ? 0 : 1), kind: 'bool', bool: true }; }
      return compare();
    }
    function and() {
      let a = not();
      while (isId('and') || isOp('&&')) { p++; const b = not(); a = ((x) => ({ f: (i) => (x.f(i) && b.f(i) ? 1 : 0), kind: 'bool', bool: true }))(a); }
      return a;
    }
    function or() {
      let a = and();
      while (isId('or') || isOp('||')) { p++; const b = and(); a = ((x) => ({ f: (i) => (x.f(i) || b.f(i) ? 1 : 0), kind: 'bool', bool: true }))(a); }
      return a;
    }
    try {
      tk = tokenize(src);
      const e = or();
      if (p < tk.length) throw new Error(`unexpected "${tk[p].v}"`);
      return { ok: true, src, f: e.f, kind: e.kind, bool: e.bool, mode: false };
    } catch (err) {
      return { ok: false, src, err: err.message };
    }
  }
  /** the menu's name for a formula, or null */
  function presetLabel(src) {
    const k = String(src).replace(/\s+/g, '').toLowerCase();
    const hit = PRESETS.find((x) => x.f.replace(/\s+/g, '').toLowerCase() === k);
    if (hit) return hit.label;
    return VARS[k] ? VARS[k][2] : null;
  }

  // ---- finding ----
  const SYM_Z = {}; DATA.sym.forEach((s, z) => { SYM_Z[s.toLowerCase()] = z; });
  const NAME_Z = {}; DATA.names.forEach((s, z) => { NAME_Z[s] = z; });
  Object.assign(NAME_Z, { cesium: 55, aluminum: 13, sulphur: 16 });
  function element(word) {
    const w = word.toLowerCase();
    if (w in SYM_Z) return SYM_Z[w];
    if (w in NAME_Z) return NAME_Z[w];
    return -1;
  }
  /** "137Cs", "Cs-137", "caesium 137", "U", "99mTc" -> {i} or {z, i: its most abundant or longest-lived isotope} or null */
  function find(text) {
    const s = String(text || '').trim();
    let m = /^(\d{1,3})\s*m?\d?\s*-?\s*([A-Za-z]+)$/.exec(s) || /^([A-Za-z]+)\s*-?\s*(\d{1,3})\s*m?\d?$/.exec(s);
    if (m) {
      const a = /^\d/.test(m[1]) ? +m[1] : +m[2], z = element(/^\d/.test(m[1]) ? m[2] : m[1]);
      if (z < 0) return null;
      const i = index(z, a - z);
      return i < 0 ? null : { i };
    }
    m = /^[A-Za-z]+$/.exec(s);
    if (m) {
      const z = element(s);
      if (z < 0) return null;
      let best = -1, score = -Infinity;
      for (let i = 0; i < count; i++) {
        if (Z[i] !== z) continue;
        const sc = (isNaN(col.ab[i]) ? 0 : 1000 + col.ab[i]) + (isNaN(col.lt[i]) ? -100 : Math.min(col.lt[i], 40));
        if (sc > score) { score = sc; best = i; }
      }
      return best < 0 ? null : { i: best, z };
    }
    return null;
  }
  /** the visitor's own list: one nuclide per line, with an optional number after it. Returns {n, bad: [lines not understood]} */
  function setUser(text) {
    user.clear();
    const bad = [];
    for (const line of String(text || '').split(/[\n;]+/)) {
      const s = line.trim();
      if (!s || s[0] === '#') continue;
      const m = /^([A-Za-z]+\s*-?\s*\d{1,3}m?\d?|\d{1,3}m?\d?\s*-?\s*[A-Za-z]+)\s*(?:[,:=\t ]\s*([-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?))?\s*$/.exec(s);
      const hit = m && find(m[1]);
      if (!hit) { bad.push(s); continue; }
      user.set(hit.i, m[2] === undefined ? NaN : parseFloat(m[2]));
    }
    return { n: user.size, bad };
  }

  // ---- formatting ----
  const SUPS = '⁰¹²³⁴⁵⁶⁷⁸⁹';
  const sup = (n) => String(n).replace(/-/g, '⁻').replace(/\d/g, (d) => SUPS[d]);
  function sig(v, n = 4) {
    if (v === 0) return '0';
    const a = Math.abs(v), e = Math.floor(Math.log10(a));
    if (e >= 6 || e < -4) { const m = (v / Math.pow(10, e)).toPrecision(Math.min(n, 3)).replace(/\.?0+$/, ''); return (m === '1' ? '' : m === '-1' ? '−' : m.replace('-', '−') + ' × ') + '10' + sup(e); }
    let s = v.toPrecision(n);
    if (s.includes('.')) s = s.replace(/\.?0+$/, '');
    if (/e/.test(s)) s = String(+s);
    return s.replace('-', '−');
  }
  const TIME_STEPS = [[1e9 * YEAR, 'Gy'], [1e6 * YEAR, 'My'], [1e3 * YEAR, 'ky'], [YEAR, 'y'], [86400, 'd'], [3600, 'h'], [60, 'min'], [1, 's'], [1e-3, 'ms'], [1e-6, 'µs'], [1e-9, 'ns'], [1e-12, 'ps']];
  function fmtTime(s) {
    if (s === Infinity) return 'stable';
    if (isNaN(s)) return '';
    if (s === 0) return '0 s';
    const a = Math.abs(s);
    if (a >= 1e12 * YEAR) return sig(s / YEAR, 3) + ' y';
    if (a < 1e-12) return sig(s, 3) + ' s';
    for (const [k, u] of TIME_STEPS) if (a >= k) return sig(s / k, 4) + ' ' + u;
    return sig(s, 3) + ' s';
  }
  function fmtEnergy(k) {
    if (isNaN(k)) return '';
    const a = Math.abs(k);
    if (a >= 1e4) return sig(k / 1000, 5) + ' MeV';
    return (a >= 100 ? (Math.round(k * 10) / 10).toString().replace('-', '−') : sig(k, 4)) + ' keV';
  }
  /** a value of a formula as text, by the kind of the formula */
  function fmt(v, kind) {
    if (typeof v !== 'number' || isNaN(v)) return '';
    if (kind === 'bool') return v ? 'yes' : 'no';
    if (kind === 'time') return fmtTime(v);
    if (kind === 'energy') return fmtEnergy(v);
    if (kind === 'pct') return sig(v, 4) + '%';
    if (kind === 'barn') return sig(v, 4) + ' b';
    if (kind === 'year') return String(Math.round(v));
    if (!isFinite(v)) return v > 0 ? '∞' : '−∞';
    return sig(v, 4);
  }
  const modeName = (m) => MODE_NAME[m] || m;
  /** "β− 89.28%" */
  function modeText(m) {
    const [mode, pct, q] = m;
    return modeName(mode) + (pct === null ? '' : ' ' + (q ? q + ' ' : '') + sig(pct, 5) + '%');
  }

  // ---- axis ticks ----
  function ticks(lo, hi, n = 5) {
    if (!(hi > lo)) return [lo];
    const raw = (hi - lo) / n, p10 = Math.pow(10, Math.floor(Math.log10(raw))), r = raw / p10;
    const step = (r < 1.5 ? 1 : r < 3.5 ? 2 : r < 7.5 ? 5 : 10) * p10;
    const out = [];
    for (let v = Math.ceil(lo / step - 1e-9) * step; v <= hi + step * 1e-9; v += step) out.push(Math.abs(v) < step * 1e-9 ? 0 : +v.toPrecision(12));
    return out;
  }
  const TIME_MARKS = [1e-21, 1e-18, 1e-15, 1e-12, 1e-9, 1e-6, 1e-3, 1, 60, 3600, 86400, YEAR, 1e3 * YEAR, 1e6 * YEAR, 1e9 * YEAR, 1e12 * YEAR, 1e15 * YEAR, 1e18 * YEAR, 1e21 * YEAR, 1e24 * YEAR, 1e27 * YEAR, 1e30 * YEAR];
  /** ticks on a log axis: decades, or for times the units people use */
  function logTicks(lo, hi, kind, n = 6) {
    let marks;
    if (kind === 'time') marks = TIME_MARKS.filter((v) => v >= lo * 0.999 && v <= hi * 1.001);
    else { marks = []; for (let e = Math.ceil(Math.log10(lo) - 1e-9); e <= Math.floor(Math.log10(hi) + 1e-9); e++) marks.push(Math.pow(10, e)); }
    if (marks.length < 2 && hi / lo < 100) {            // less than two decades: 1, 2, 5 steps
      marks = [];
      for (let e = Math.floor(Math.log10(lo)); e <= Math.ceil(Math.log10(hi)); e++) for (const k of [1, 2, 5]) { const v = k * Math.pow(10, e); if (v >= lo * 0.999 && v <= hi * 1.001) marks.push(v); }
    }
    while (marks.length > n) marks = marks.filter((_, k) => k % 2 === 0);
    return marks;
  }

  return { DATA, count, Z, N, T, col, index, row, sym, plain, parts, cls, branch, reaction, compile, presetLabel, find, setUser, user,
    fmt, fmtTime, fmtEnergy, sig, sup, modeName, modeText, ticks, logTicks, ZMAX, NMAX,
    MAGIC, VARS, PRESETS, WHERE_EXAMPLES, CLASS_NAME, MODE_Q, YEAR, M_E, U };
}

if (typeof module !== 'undefined' && module.exports) module.exports = make; else { root.CN = make(root.CHART); root.CN.make = make; }       // make: Nuclide Trends runs a second one, on the measured masses alone
})(typeof window !== 'undefined' ? window : globalThis);
