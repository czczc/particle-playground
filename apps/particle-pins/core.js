/* The numbers behind the board, free of drawing: names, lifetimes, places, threads, search. */
(function (root) {
  'use strict';
  var HB = PINS.hbar;                 // MeV s
  var C = 299792458;
  var GREEK = { alpha: 'α', gamma: 'γ', eta: 'η', mu: 'μ', pi: 'π', rho: 'ρ', tau: 'τ', phi: 'φ', chi: 'χ', psi: 'ψ', omega: 'ω', Lambda: 'Λ', Sigma: 'Σ', Xi: 'Ξ', Upsilon: 'ϒ', Omega: 'Ω', Delta: 'Δ' };
  var SIGN = { '+-': '±', '++': '++', '+': '+', '-': '−', '0': '0' };
  var esc = function (s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); };

  /* "D_s1^*(2536)+-" -> {s:'D', sub:'s1', sup:'*±', arg:'2536'} */
  function name(n) {
    var m = /^(.*?)(?:\(([^)]*)\))?(\+\+|\+-|\+|-|0)?$/.exec(n), b = m[1], arg = m[2] || '', q = m[3] ? SIGN[m[3]] : '';
    var o = { s: b, sub: '', sup: '', arg: arg };
    if (arg === 'S' || arg === 'L') { o.sub = arg; o.arg = ''; }
    var t = /^([TP])_(.*)$/.exec(b);
    if (t) {
      o.s = t[1];
      o.sub = t[2].replace(/\^\*/, function () { o.sup = '*'; return ''; }).split(/[_ ]/).map(function (x) { return x.replace(/^([csb])bar$/, '$1\u0305'); }).join('');
    } else {
      b = b.replace(/\^('?\*?)/, function (_, x) { o.sup = x.replace("'", '′'); return ''; });
      b = b.replace(/_([A-Za-z0-9]+)/, function (_, x) { o.sub = x; return ''; });
      o.s = b.replace(/[A-Za-z]+/g, function (x) { return GREEK[x] || x; });
    }
    o.sup += q;
    return o;
  }
  function html(o) { return '<i>' + esc(o.s) + '</i>' + (o.sub ? '<sub>' + esc(o.sub) + '</sub>' : '') + (o.sup ? '<sup>' + esc(o.sup) + '</sup>' : '') + (o.arg ? '(' + esc(o.arg) + ')' : ''); }
  function text(o) { return o.s + o.sub + o.sup + (o.arg ? '(' + o.arg + ')' : ''); }

  function spin(j) { if (!/^\d+(\/2)?$/.test(j || '')) return null; var a = j.split('/'); return a[1] ? a[0] / 2 : +a[0]; }
  function kind(p) {
    if (p.f === 'G') return 'boson';
    if (p.f === 'L' || p.f === 'Q') return 'fermion';
    var n = p.q.length;
    return n === 2 ? 'meson' : n === 3 ? 'baryon' : n === 4 ? 'four' : 'five';
  }

  var P = PINS.p.map(function (p) {
    var o = Object.create(p), w = p.w;
    o.id = p.i; o.raw = p.n; o.nm = name(p.n); o.html = html(o.nm); o.txt = text(o.nm);
    o.M = p.m.v; o.j = spin(p.J); o.kind = kind(p);
    o.has = {}; (p.q || (p.n === 't' ? 't' : '')).split('').forEach(function (c) { o.has[c.toLowerCase()] = 1; });
    /* lifetime: direct, or hbar over the width; a limit on one is a limit on the other */
    o.tau = o.width = null; o.lim = '';
    if (w) {
      if (p.k === 'T') { o.tau = w.v; o.width = HB / w.v; o.lim = w.q === 'L' ? '>' : ''; }
      else { o.width = w.v; o.tau = HB / w.v; o.lim = w.q === 'U' ? '>' : ''; }
    }
    o.stable = o.lim === '>' && p.k === 'T';
    /* rough: the Review prints a range or an "about", not a value with an error */
    o.rough = !!(/[R~]/.test(p.m.q || '') || w && /[R~]/.test(w.q || ''));
    return o;
  });
  var BY = {}; P.forEach(function (p) { BY[p.id] = p; });

  /* ---------- threads: states of one quark content whose spin climbs by one or two units ---------- */
  var T = [
    ['rho', 'ρ and a', 'M009 M012 M015 M017 M033', 1, 1], ['omega', 'ω and f', 'M001 M005 M045 M016 M089', 1, 1], ['phi', 'φ and f′', 'M004 M013 M054', 1, 1],
    ['pi', 'π and b', 'S009 M011 M034', 1, 1], ['kstar', 'K*', 'M018 M022 M060 M035 M098', 1, 1],
    ['nucleon', 'N, even parity', 'S016 B065 B090', 1, 2], ['nodd', 'N, odd parity', 'B062 B071 B120', 1, 2], ['delta', 'Δ', 'B033 B083 B084', 1, 2],
    ['lambda', 'Λ, even parity', 'S018 B039 B042', 1, 2],
    ['dstar', 'D*', 'M061 M254 M203', 0, 1], ['dsstar', 'D<sub>s</sub>*', 'S074 M148 M226', 0, 1], ['psi', 'J/ψ and χ<sub>c2</sub>', 'M070 M057 M241', 0, 1]
  ].map(function (t) { return { key: t[0], name: t[1], ids: t[2].split(' '), light: !!t[3], step: t[4] }; });

  /* least squares of J on M^2 (GeV^2), every state weighted alike */
  function fit(ids) {
    var a = ids.map(function (i) { return BY[i]; }).filter(function (p) { return p && p.j !== null; }), n = a.length;
    if (n < 2) return null;
    var x = a.map(function (p) { return p.M * p.M / 1e6; }), y = a.map(function (p) { return p.j; });
    var mx = x.reduce(add) / n, my = y.reduce(add) / n, sxy = 0, sxx = 0;
    x.forEach(function (v, i) { sxy += (v - mx) * (y[i] - my); sxx += (v - mx) * (v - mx); });
    if (!sxx || !sxy) return null;
    var s = sxy / sxx, c = my - s * mx, off = 0;
    x.forEach(function (v, i) { off = Math.max(off, Math.abs(c + s * v - y[i])); });
    return { slope: s, at0: c, off: off, n: n, mass: function (j) { var m2 = (j - c) / s; return m2 > 0 ? Math.sqrt(m2) * 1000 : null; } };
  }
  function add(a, b) { return a + b; }
  /* may p share a trajectory with a? same quarks and isospin; an even step in spin keeps P, C and G, an odd one turns them all */
  function fits(a, p) {
    if (!a.q || a.q !== p.q || a.j === null || p.j === null || a.j === p.j) return false;
    var known = function (v) { return v && v !== '?'; }, step = Math.abs(a.j - p.j);
    if (known(a.I) && known(p.I) ? a.I !== p.I : a.nm.s !== p.nm.s) return false;      // isospin not printed: go by the letter
    if (step % 1 || !known(a.P) || !known(p.P) || (a.P === p.P) !== (step % 2 === 0)) return false;
    return ['C', 'G'].every(function (k) { return !known(a[k]) || !known(p[k]) || (a[k] === p[k]) === (step % 2 === 0); });
  }
  /* a massless relativistic string turning with its ends at the speed of light: J = M^2 / (2 pi sigma) */
  function string(slope) {
    var s = 1 / (2 * Math.PI * slope);          // GeV^2
    var g = s / 0.1973269804;                   // GeV per fm
    var N = g * 1.602176634e-10 / 1e-15;        // newton
    return { gev2: s, gevfm: g, tonnes: N / 9.80665 / 1000, len: function (M) { return 2 * (M / 1000) / (Math.PI * s) * 0.1973269804; } };
  }
  T.forEach(function (t) { t.fit = fit(t.ids); t.top = Math.max.apply(null, t.ids.map(function (i) { return BY[i].j; })); });

  /* ---------- places ---------- */
  var LX = 11, LY = 1.12, Y0 = -25;                                     // board units a decade
  var life = {
    x: function (M) { return Math.max(Math.log10(M / 100), -0.26) * LX; }, mass: function (x) { return 100 * Math.pow(10, x / LX); },
    y: function (t) { var l = Math.log10(t); return (l > -5 ? -3.6 : l) * LY - Y0 * LY; }, tau: function (y) { return Math.pow(10, y / LY + Y0); },
    shelf: (-2.2 - Y0) * LY, none: -1.55
  };
  /* the spin chart is laid out for one stretch of mass squared at a time: k board units per GeV^2, starting at m0 */
  var SY = 3.7, STRETCH = { light: [4, 0], charm: [1.75, 3.2], beauty: [2.5, 27.2], upsilon: [0.9, 87] };
  var reg = {
    k: 4, m0: 0, x: function (M) { return (M * M / 1e6 - reg.m0) * reg.k; }, y: function (j) { return j * SY; }, none: -2.6, aside: -4.6
  };
  var threaded = {}; T.forEach(function (t) { t.ids.forEach(function (i) { threaded[i] = 1; }); });
  P.forEach(function (p) { p.life = [life.x(p.M), p.stable ? life.shelf : p.tau === null ? life.none : life.y(p.tau)]; p.bound = p.kind !== 'boson' && p.kind !== 'fermion'; });

  /* states of one spin and nearly one mass step aside, up and down, so that all can be seen; states on a thread choose first */
  function arrange(which) {
    reg.k = STRETCH[which][0]; reg.m0 = STRETCH[which][1];
    var aside = 0, rows = {};
    P.slice().sort(function (a, b) { return (threaded[b.id] || 0) - (threaded[a.id] || 0) || a.M - b.M; }).forEach(function (p) {
      if (!p.bound) { p.reg = [1 + 1.6 * aside++, reg.aside]; return; }
      var x = reg.x(p.M), key = p.j === null ? reg.none : reg.y(p.j), r = rows[key] || (rows[key] = []), lim = p.j === null ? 2 : 3, best = 0, gap = -1;
      for (var k = 0; k <= 2 * lim; k++) {
        var o = (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.29, d = 99;
        r.forEach(function (q) { d = Math.min(d, Math.hypot(q[0] - x, q[1] - o)); });
        if (d > gap + 1e-6) { gap = d; best = o; }
        if (d > 0.5) { best = o; break; }
      }
      r.push([x, best]); p.reg = [x, key + best];
    });
  }
  arrange('light');

  /* ---------- search ---------- */
  var WORD = { S003: 'electron', S004: 'muon', S035: 'tau', S043: 'w boson', S044: 'z boson', S126: 'higgs', Q007: 'top quark', S016: 'proton', S017: 'neutron', S008: 'pion charged', S009: 'pion neutral', S010: 'kaon charged', S012: 'kaon short', S013: 'kaon long' };
  function norm(s) { return s.toLowerCase().replace(/[\s_^(){}]/g, ''); }
  P.forEach(function (p) { p.key = [norm(p.raw), norm(p.txt), WORD[p.id] ? norm(WORD[p.id]) : '']; });
  function find(q) {
    q = norm(q); if (!q) return [];
    var num = /^\d{3,6}$/.test(q) ? +q : null;
    return P.map(function (p) {
      var s = 0; p.key.forEach(function (k) { if (!k) return; s = Math.max(s, k === q ? 4 : k.indexOf(q) === 0 ? 3 : k.indexOf(q) > 0 ? 1.5 : 0); });
      if (num && !s) { var d = Math.abs(p.M - num) / num; if (d < 0.01) s = 1 - d * 50; }
      return [s, p];
    }).filter(function (a) { return a[0] > 0; }).sort(function (a, b) { return b[0] - a[0] || a[1].M - b[1].M; }).map(function (a) { return a[1]; });
  }

  /* ---------- numbers to print ---------- */
  function sci(v, d) { var e = Math.floor(Math.log10(v)), m = (v / Math.pow(10, e)).toFixed(d); if (m >= 10) { m = (m / 10).toFixed(d); e++; } return m + ' × 10<sup>' + String(e).replace('-', '−') + '</sup>'; }
  function book(o) {
    var s = esc(o.x).replace(/\s*\+-\s*/g, ' ± ').replace(/--/g, ' to ').replace(/&lt;\s*/, '&lt; ').replace(/&gt;\s*/, '&gt; ').replace(/~/g, '≈ ');
    s = s.replace(/^([\d.]+)\+([\d.]+)-([\d.]+)$/, '$1 <span class="pm"><span>+$2</span><span>−$3</span></span>');
    s = s.replace(/\)?\s*E(-?\d+)/, function (m, e) { return (m[0] === ')' ? ')' : '') + ' × 10<sup>' + e.replace('-', '−') + '</sup>'; });
    if (o.p) s = (/±|pm/.test(s) ? '(' + s + ')' : s) + ' × 10<sup>' + String(o.p).replace('-', '−') + '</sup>';
    return s + ' ' + (o.u === 'years' ? 'yr' : o.u);
  }
  function time(t) {
    var u = [[1, 's'], [1e-3, 'ms'], [1e-6, 'μs'], [1e-9, 'ns'], [1e-12, 'ps'], [1e-15, 'fs'], [1e-18, 'as']];
    for (var i = 0; i < u.length; i++) if (t >= u[i][0]) return (t / u[i][0]).toPrecision(3).replace(/e\+?(\d+)/, ' × 10^$1') + ' ' + u[i][1];
    return sci(t, 1) + ' s';
  }
  function length(m) { var u = [[1e3, 'km'], [1, 'm'], [1e-3, 'mm'], [1e-6, 'μm'], [1e-9, 'nm'], [1e-12, 'pm'], [1e-15, 'fm']]; for (var i = 0; i < u.length; i++) if (m >= u[i][0]) { var v = m / u[i][0]; return (v >= 1000 ? Math.round(v).toLocaleString('en-US') : v.toPrecision(3)) + ' ' + u[i][1]; } return (m / 1e-15).toPrecision(2) + ' fm'; }
  function energy(v) { return v >= 1000 ? (v / 1000).toPrecision(3) + ' GeV' : v >= 1 ? v.toPrecision(3) + ' MeV' : v >= 1e-3 ? (v * 1e3).toPrecision(3) + ' keV' : v >= 1e-6 ? (v * 1e6).toPrecision(3) + ' eV' : sci(v * 1e6, 1) + ' eV'; }

  root.CHART = { P: P, BY: BY, T: T, C: C, HB: HB, fit: fit, fits: fits, string: string, life: life, reg: reg, arrange: arrange, find: find, name: name, html: html, sci: sci, book: book, time: time, length: length, energy: energy, esc: esc, info: PINS };
})(typeof globalThis !== 'undefined' ? globalThis : this);
