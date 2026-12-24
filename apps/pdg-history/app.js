/* PDG history: the board. Drawing and controls; all numbers come from core.js. */
(function () {
  'use strict';
  var H = window.PDGH, STATS = null, EDS = H.editions, LAST = H.last, THIS = EDS[LAST];
  var $ = function (id) { return document.getElementById(id); };
  var S = { id: null, Q: null, si: 0, asOf: LAST, x0: null, x1: null, log: null, sel: null, tab: 'meas', listMode: 'contents', timer: null, view: 'hist', cardList: 'moves' };
  var HIT = [], GEO = null;
  var FAMILIES = [['G', 'Gauge and Higgs bosons'], ['L', 'Leptons'], ['Q', 'Quarks'], ['M', 'Mesons'], ['B', 'Baryons'], ['S', 'Other searches']];
  var CHIPS = [['S017T', 'n lifetime'], ['S043M', 'W mass'], ['S004.4', 'μ → e γ'], ['S067DM1', 'Δm²₃₂'], ['S018A-', 'Λ decay asymmetry'], ['S047T', 'Ω<sub>c</sub> lifetime'], ['M059M', 'η<sub>c</sub>(2S) mass'], ['S013T', 'K<sub>L</sub> lifetime']];

  /* ---------- data: all of it is asked of the site; the list of identifiers before this script is loaded ---------- */
  function ask(path) {
    return fetch('../api/pdg-history/' + path, { signal: AbortSignal.timeout(30000) }).then(function (r) {
      if (!r.ok) throw new Error(r.status + ' from ' + r.url);
      return r.json();
    });
  }
  // What stands under one particle or section of the Review, asked for when it is first shown and kept.
  var chunks = {}, waiting = {};
  function loadChunk(root) {
    if (chunks[root]) return Promise.resolve(chunks[root]);
    if (!waiting[root]) waiting[root] = ask('entry/' + encodeURIComponent(root)).then(
      function (c) { delete waiting[root]; chunks[root] = c; return c; },
      function (e) { delete waiting[root]; throw e; });
    return waiting[root];
  }
  // The report card's numbers and the lists of moves, scale factors and searches, worked out over every entry when
  // the site's data is built. Asked for as the page starts; if that fails the board still works, and the report
  // card and the searches ask again when they are opened.
  function loadStats() {
    return ask('stats').then(function (s) {
      STATS = s;
      var cal = $('r-cal');
      cal.max = STATS.cal.length - 1;
      cal.value = Math.max(0, STATS.cal.findIndex(function (c) { return c.year === 1990; }));
    });
  }
  function withStats(then) {
    if (STATS) return then();
    loadStats().then(then, function () { $('hindsight').innerHTML = '<span class="warn">The report card and the list of searches did not load: the site did not answer.</span>'; });
  }

  function series() { return S.Q && S.Q.series[S.si] || null; }
  function ptAt(Sr, e) { var p = null; if (Sr) for (var i = 0; i < Sr.pts.length; i++) if (Sr.pts[i].e <= e) p = Sr.pts[i]; return p; }
  function vHTML(p) { return H.valueHTML(p.dv, p.p10, p.pct, p.unit); }
  function changedPts(Sr) { return Sr.pts.filter(function (p) { return p.changed; }); }
  function hasBand(p) { return p.vv != null && p.epp > 0 && p.enn > 0 && (!p.lt || p.lt === 'R'); }
  function sigma(z) { return H.num(Math.abs(z), Math.abs(z) >= 10 ? 3 : 2); }

  function select(id, keep) {
    var n = H.byId[id];
    if (!n) return Promise.resolve();
    stop();
    $('plot').classList.add('loading');
    return loadChunk(H.rootOf(n).id).then(function (chunk) {
      S.id = id; S.Q = H.quantity(id, chunk); S.si = keep && S.Q.series[keep.si] ? keep.si : 0; S.sel = null; S.x0 = S.x1 = null; S.log = null;
      S.asOf = keep && keep.e != null ? keep.e : LAST;
      S.view = keep && keep.ideo && S.asOf === LAST ? 'ideo' : 'hist';
      if (!S.Q.series.length && S.tab === 'eds') S.tab = 'meas';
      $('plot').classList.remove('loading');
      renderAll();
      if (!$('q').value.trim() && !(keep && keep.list)) showContents(H.rootOf(n));
      else markCurrent();
      saveHash();
    }).catch(function () { $('plot').classList.remove('loading'); $('hindsight').innerHTML = '<span class="warn">That part of the data did not load.</span>'; });
  }

  /* ---------- the middle of the board ---------- */
  function renderAll() { if (S.view === 'ideo' && !H.ideogram(S.Q, series())) S.view = 'hist'; renderHead(); renderPlot(); renderSide(); renderTransport(); }

  function renderHead() {
    var n = S.Q.node, Sr = series(), root = H.rootOf(n);
    var crumbs = [], a = n;
    while (a.parent >= 0) { a = H.nodes[a.parent]; crumbs.unshift(a); }
    $('crumb').innerHTML = crumbs.map(function (c) {
      return '<button type="button" data-id="' + c.id + '">' + H.html(c) + '</button> › ';
    }).join('');
    $('name').innerHTML = H.html(n);
    $('name').classList.toggle('long', H.text(n).length > 58);
    $('name').title = n.desc + '  [' + n.id + ']';
    document.title = H.text(n) + (n !== root ? ' (' + H.text(root) + ')' : '') + ': PDG history';
    var p = ptAt(Sr, S.asOf), val = $('value'), html;
    if (!Sr) html = '<span style="font-size:.55em">no summary value: measurements only</span>';
    else if (!p) html = '<span style="font-size:.55em">not in the book yet</span>';
    else html = vHTML(p) || H.esc(p.dv);
    if (val.innerHTML !== html) {
      val.innerHTML = html;
      val.classList.toggle('small', H.plain(html).length > 24);
      val.classList.remove('wipe'); void val.offsetWidth; val.classList.add('wipe');
    }
    // what was wiped off before
    var g = '';
    if (Sr && p) {
      var prev = changedPts(Sr).filter(function (x) { return x.e < p.e && x.row !== p.row; }).slice(-6).reverse();
      prev.forEach(function (x, i) {
        var r = seeded(n.i * 31 + x.e * 7 + i);
        g += '<span style="opacity:' + (0.2 - i * 0.027).toFixed(3) + ';transform:translate(' + Math.round(r() * 26 - 6 + i * 9) + 'px,' + Math.round(r() * 14 - 7) + 'px) rotate(' + (r() * 3 - 1.5).toFixed(2) + 'deg)">' + (vHTML(x) || H.esc(x.dv)) + '</span>';
      });
    }
    $('ghosts').innerHTML = g;
    $('ghosts').style.fontSize = '';
    Array.prototype.forEach.call($('ghosts').children, function (c) { c.style.fontSize = val.classList.contains('small') ? '34px' : ''; });
    // the line under the value
    var tag = '';
    if (Sr && p) {
      var next = Sr.pts.filter(function (x) { return x.e > p.e && x.changed; })[0], first = p;
      for (var i = Sr.pts.indexOf(p); i >= 0 && Sr.pts[i].row === p.row; i--) first = Sr.pts[i];
      var until = next ? Sr.pts[Sr.pts.indexOf(next) - 1].year : Sr.pts[Sr.pts.length - 1].year;
      tag = (first.year === until ? first.year + ' edition' : 'editions ' + first.year + ' to ' + until) + (Sr.s ? ' · Summary Table' : ' · Listings') +
        (H.typeWords[p.vt] ? ' · ' + H.typeWords[p.vt] : '') + (p.sf > 1.005 ? ' · scale factor ' + p.sf : '') + (p.cl ? ' · CL ' + p.cl + '%' : '') + (p.comment ? ' · ' + H.tidy(p.comment) : '');
    }
    $('tagline').innerHTML = tag;
    $('hindsight').innerHTML = hindsight(Sr, p);
    $('a-live').href = 'https://pdglive.lbl.gov/view/' + encodeURIComponent(n.id);
    var root = H.rootOf(n);
    $('a-page').hidden = root.dtype !== 'PART';
    $('a-page').href = '../particle/' + encodeURIComponent(root.id);
  }

  function hindsight(Sr, p) {
    if (!Sr) return 'The Review lists measurements under this entry and prints no value of its own.';
    var P = Sr.pts, last = P[P.length - 1], ch = changedPts(Sr), out = '';
    if (!p) return 'First printed in the ' + P[0].year + ' edition.';
    if (S.view === 'ideo') return ideoWords(Sr);
    if (p.e < last.e && S.asOf < LAST) {
      if (H.isValue(p) && H.isValue(last)) {
        var blocked = P.some(function (x) { return x.brk && x.e > p.e; });
        if (blocked) out = '<span class="warn">Between this edition and ' + last.year + ' the stored entry changes its meaning or scale, so the two are not compared.</span>';
        else {
          var z = H.pull(p, last);
          out = z === 0 ? 'The ' + last.year + ' value is the same.' :
            'The ' + last.year + ' value, ' + vHTML(last) + ', lies <b>' + sigma(z) + ' of this edition’s error bars ' + (z > 0 ? 'higher' : 'lower') + '</b>.';
        }
      } else out = 'The ' + last.year + ' edition prints ' + (vHTML(last) || H.esc(last.dv)) + '.';
    } else {
      out = 'In the book since ' + P[0].year + (last.e < LAST ? ' and last printed in ' + last.year : '') + '; ' + (ch.length === 1 ? 'never changed' : 'printed with ' + ch.length + ' different values') + '.';
      var big = null;
      P.forEach(function (x) { if (x.pull != null && !x.brk && (!big || Math.abs(x.pull) > Math.abs(big.pull))) big = x; });
      if (big && Math.abs(big.pull) >= 1.5) out += ' Largest single move: <b>' + sigma(big.pull) + ' error bars</b> ' + (big.pull > 0 ? 'up' : 'down') + ' in ' + big.year + '.';
    }
    Sr.notes.forEach(function (nt) {
      if (nt.kind === 'scale') out += ' <span class="warn">Editions before ' + nt.before + ' are stored 10' + sup(-nt.k) + ' times ' + (nt.k < 0 ? 'larger' : 'smaller').replace(/^(larger|smaller)$/, nt.k < 0 ? 'larger' : 'smaller') + ' in the file and are drawn rescaled.</span>';
    });
    if (Sr.hasBreak) out += ' <span class="warn">A dashed yellow mark is where the stored entry changes its meaning, not a measured move.</span>';
    var k = H.textOff(p);
    if (k && !Sr.notes.some(function (nt) { return nt.kind === 'scale' && p.year < nt.before; }))
      out += ' <span class="warn">The file stores this as ' + H.num(p.v) + (p.unit ? ' ' + H.unitHTML(p.unit) : '') + ', 10' + sup(Math.abs(k)) + ' times ' + (k < 0 ? 'smaller' : 'larger') + ' than its own text above. The plot draws the stored number.</span>';
    return out;
  }
  function ideoWords(Sr) {
    var I = H.ideogram(S.Q, Sr), b = I.book;
    return '<b>χ² = ' + I.chi2.toFixed(1) + '</b> for the ' + I.rows.length + ' measurements used, about the book’s value: √(χ²/(N−1)) = ' + I.s.toFixed(2) + '; the Review prints ' + (b.sf > 1.005 ? 'S = ' + b.sf : 'no scale factor') + '.' +
      (b.vt !== 'AC' && b.vt !== 'D' && H.typeWords[b.vt] ? ' The book’s value is “' + H.typeWords[b.vt] + '”, not a plain average of these.' : '') +
      (I.sibs ? ' <span class="warn">This entry prints ' + (I.sibs + 1) + ' values in one edition and lists their measurements together' + (I.left ? '; the ' + I.left + ' whose comment names another of them are left out here.' : '.') + '</span>' : '') +
      ' Below, their ideogram: a Gaussian each, its area in proportion to 1/error.';
  }
  function sup(n) { return '<sup>' + String(n).replace('-', '−') + '</sup>'; }
  function seeded(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; var t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

  /* ---------- the plot ---------- */
  function svgText(html) {            // <sup>/<sub> to tspans; other tags dropped
    var out = '', shift = 0;
    html.replace(/<span class="bar">([^<]*)<\/span>/g, '$1\u0305').split(/(<\/?su[bp]>)/).forEach(function (t) {
      if (t === '<sup>') { out += '<tspan dy="-0.45em" font-size="0.72em">'; shift = 0.45; }
      else if (t === '<sub>') { out += '<tspan dy="0.3em" font-size="0.72em">'; shift = -0.3; }
      else if (t === '</sup>' || t === '</sub>') { out += '</tspan><tspan dy="' + shift + 'em">\u200b</tspan>'; }
      else out += t.replace(/<[^>]+>/g, '');
    });
    return out;
  }
  function niceTicks(a, b, n) {
    var span = b - a, step = Math.pow(10, Math.floor(Math.log10(span / n))), err = span / n / step;
    step *= err >= 7.5 ? 10 : err >= 3.5 ? 5 : err >= 1.5 ? 2 : 1;
    var t = [], v = Math.ceil(a / step - 1e-9) * step;
    for (; v <= b + step * 1e-9; v += step) t.push(Math.abs(v) < step * 1e-9 ? 0 : v);
    return { t: t, step: step };
  }

  function plainLook() { return document.documentElement.dataset.theme === 'plain'; }
  function colours(print) {
    return print || plainLook() ? { ink: '#111', dim: '#666', grid: '#ddd', band: 'rgba(0,0,0,0.13)', used: '#b8860b', not: '#5d7f96', sel: '#c2185b', other: ['#2e7d32', '#c75b12', '#6a4c93'], brk: '#b8860b', bg: print ? '#fff' : '#fbfaf7', font: print ? 'Helvetica, Arial, sans-serif' : '"Source Sans 3", system-ui, sans-serif' }
      : { ink: '#f2efe6', dim: '#b9c4bb', grid: 'rgba(242,239,230,0.13)', band: 'rgba(242,239,230,0.17)', used: '#f3d874', not: '#9db9c9', sel: '#f29bb0', other: ['#b7d9a8', '#f0b98a', '#c9b5e8'], brk: '#f3d874', bg: '#2a4239', font: '"Playpen Sans", sans-serif' };
  }
  /* print: the figure for export. Otherwise the board's own look: chalk, or plain type on paper */
  function buildPlot(W, Ht, print) {
    var Q = S.Q, Sr = series(), asYear = EDS[S.asOf], full = S.asOf === LAST, flat = print || plainLook();
    var C = colours(print);
    var L = 66, R = 14, T = print ? 78 : 20, B = 28, hit = [];
    var meas = Q.meas.filter(function (m) { return m.vv != null && m.year; });
    var pts = Sr ? Sr.pts.filter(function (p) { return p.e <= S.asOf; }) : [];
    // x range
    var d0 = Math.min(pts.length ? pts[0].year : 9999, Sr && Sr.pts.length ? Sr.pts[0].year : 9999, meas.length ? Math.min.apply(null, meas.map(function (m) { return m.year; })) : 9999);
    if (d0 === 9999) d0 = 1990;
    var D0 = Math.min(d0, THIS - 12) - 1.5, D1 = THIS + 1.8;
    var x0 = S.x0 == null ? D0 : S.x0, x1 = S.x1 == null ? D1 : S.x1;
    var X = function (y) { return L + (y - x0) / (x1 - x0) * (W - L - R); };
    // y range from what is in view
    var lastBrk = 0;
    pts.forEach(function (p, i) { if (p.brk) lastBrk = i; });
    var ys = [], pos = true;
    pts.forEach(function (p, i) {
      if (p.vv == null || i < lastBrk) return;
      var end = pts[i + 1] ? pts[i + 1].year : p.year + 1;
      if (end < x0 || p.year > x1) return;
      if (hasBand(p)) ys.push(p.vv - p.enn, p.vv + p.epp); else ys.push(p.vv);
      if (p.vv <= 0) pos = false;
    });
    var limSeries = Sr ? !pts.some(hasBand) : true;
    var shown = meas.filter(function (m) { return m.year <= asYear && m.year >= x0 - 0.5 && m.year <= x1 + 0.5; });
    var core = ys.length ? [Math.min.apply(null, ys), Math.max.apply(null, ys)] : null;
    shown.forEach(function (m) {
      if (m.vv <= 0) pos = false;
      if (core && !limSeries) { var w = (core[1] - core[0]) || Math.abs(core[0]) || 1; if (m.vv > core[1] + 6 * w || m.vv < core[0] - 6 * w) return; }
      ys.push(m.vv);
      if (m.used && m.epp && !m.lt) ys.push(m.vv - m.enn, m.vv + m.epp);
    });
    if (!ys.length) ys = [0, 1];
    var lo = Math.min.apply(null, ys), hi = Math.max.apply(null, ys);
    var allLim = Sr ? Sr.limit && pts.some(function (p) { return p.lt === 'U' || p.lt === 'L'; }) : meas.every(function (m) { return m.lt; });
    var canLog = pos && lo > 0;
    var log = canLog && (S.log == null ? (allLim || hi / lo > 50) : S.log);
    var Y, ticks = [], axisNote = '', k = 0;
    if (log) {
      var a = Math.log10(lo), b = Math.log10(hi), pad = Math.max(0.25, (b - a) * 0.08);
      a -= pad; b += pad;
      Y = function (v) { return v > 0 ? T + (b - Math.log10(v)) / (b - a) * (Ht - T - B) : Ht - B; };
      var stepD = Math.max(1, Math.ceil((b - a) / 7));
      for (var d = Math.ceil(a); d <= b; d += stepD) ticks.push({ y: Y(Math.pow(10, d)), label: d === 0 ? '1' : d === 1 ? '10' : '10<sup>' + String(d).replace('-', '−') + '</sup>' });
      if (b - a < 1.6) [2, 5].forEach(function (m) { for (var d2 = Math.floor(a); d2 <= b; d2++) { var v = m * Math.pow(10, d2); if (Math.log10(v) > a && Math.log10(v) < b) ticks.push({ y: Y(v), label: H.num(v, 1) }); } });
    } else {
      var padl = (hi - lo) * 0.09 || Math.abs(hi) * 0.02 || 1;
      lo -= padl; hi += padl;
      Y = function (v) { return T + (hi - v) / (hi - lo) * (Ht - T - B); };
      var nt = niceTicks(lo, hi, Math.max(3, Math.round((Ht - T - B) / 62)));
      var big = Math.max(Math.abs(lo), Math.abs(hi));
      k = big >= 1e5 || big < 1e-2 ? Math.floor(Math.log10(big)) : 0;
      var dec = Math.max(0, Math.min(14, -Math.floor(Math.log10(nt.step / Math.pow(10, k)) + 1e-9)));
      nt.t.forEach(function (v) { ticks.push({ y: Y(v), label: (v / Math.pow(10, k)).toFixed(dec).replace('-', '−') }); });
      if (k) axisNote = '× 10<sup>' + String(k).replace('-', '−') + '</sup> ';
    }
    var unit = Sr ? Sr.unit : (meas[0] ? meas[0].unit : '');
    axisNote += H.unitHTML(unit);

    var wob = seeded(S.Q.node.i * 13 + 5), o = [];
    function j(a) { return flat ? 0 : (wob() - 0.5) * a; }
    function line(xa, ya, xb, yb) {      // a hand-drawn stroke
      if (flat) return 'M' + xa.toFixed(1) + ' ' + ya.toFixed(1) + 'L' + xb.toFixed(1) + ' ' + yb.toFixed(1);
      var len = Math.hypot(xb - xa, yb - ya), n = Math.max(1, Math.round(len / 46)), s = 'M' + (xa + j(1)).toFixed(1) + ' ' + (ya + j(1)).toFixed(1);
      for (var i = 1; i <= n; i++) { var t = i / n; s += 'L' + (xa + (xb - xa) * t + j(1.3)).toFixed(1) + ' ' + (ya + (yb - ya) * t + j(1.3)).toFixed(1); }
      return s;
    }
    var clipId = print ? 'clipP' : 'clipB';
    o.push('<defs><clipPath id="' + clipId + '"><rect x="' + L + '" y="' + (T - 6) + '" width="' + (W - L - R) + '" height="' + (Ht - T - B + 6) + '"/></clipPath></defs>');
    // grid and axes
    ticks.forEach(function (t) {
      if (t.y < T - 1 || t.y > Ht - B + 1) return;
      o.push('<path d="' + line(L, t.y, W - R, t.y) + '" stroke="' + C.grid + '" stroke-width="1" fill="none"/>');
      o.push('<text x="' + (L - 8) + '" y="' + (t.y + 4) + '" text-anchor="end" font-size="11.5" fill="' + C.dim + '">' + svgText(t.label) + '</text>');
    });
    if (axisNote) o.push('<text x="' + (L + 6) + '" y="' + (T - 6) + '" font-size="12" fill="' + C.dim + '">' + svgText(axisNote) + (log ? ' (log scale)' : '') + '</text>');
    var span = x1 - x0, stepX = span > 45 ? 10 : span > 22 ? 5 : span > 9 ? 2 : 1;
    for (var yr = Math.ceil(x0 / stepX) * stepX; yr <= x1; yr += stepX) {
      o.push('<path d="' + line(X(yr), Ht - B, X(yr), Ht - B + 5) + '" stroke="' + C.dim + '" stroke-width="1.2" fill="none"/>');
      o.push('<text x="' + X(yr) + '" y="' + (Ht - B + 19) + '" text-anchor="middle" font-size="11.5" fill="' + C.dim + '">' + yr + '</text>');
    }
    o.push('<path d="' + line(L, Ht - B, W - R, Ht - B) + line(L, T - 4, L, Ht - B) + '" stroke="' + C.ink + '" stroke-width="' + (flat ? 1 : 1.6) + '" fill="none" opacity="0.8"/>');

    var g = ['<g clip-path="url(#' + clipId + ')"' + (flat ? '' : ' filter="url(#chalk)"') + '>'];
    function endOf(P, i) {
      var p = P[i], nx = P[i + 1], e = nx && nx.year - p.year <= 4 ? nx.year : p.year + 1;
      return Math.min(e, asYear + 1);
    }
    function steps(P, colour, width, dash, band) {
      var path = '', i, runStart = 0;
      for (i = 0; i < P.length; i++) {
        var p = P[i];
        if (p.vv == null || (log && p.vv <= 0)) { runStart = i + 1; continue; }
        var xa = X(p.year), xb = X(endOf(P, i)), y = Y(p.vv);
        var joined = i > runStart && P[i - 1].vv != null && !p.brk && p.year - P[i - 1].year <= 4;
        if (band && hasBand(p)) {
          var yt = Y(p.vv + p.epp), yb = Y(log && p.vv - p.enn <= 0 ? p.vv / 1e3 : p.vv - p.enn);
          g.push('<rect x="' + xa.toFixed(1) + '" y="' + yt.toFixed(1) + '" width="' + Math.max(0.5, xb - xa).toFixed(1) + '" height="' + Math.max(0.8, yb - yt).toFixed(1) + '" fill="' + C.band + '"/>');
          if (p.sf > 1.005) {              // what the error was before the Review stretched it by S
            var yt2 = Y(p.vv + p.epp / p.sf), yb2 = Y(log && p.vv - p.enn / p.sf <= 0 ? p.vv / 1e3 : p.vv - p.enn / p.sf);
            g.push('<rect x="' + xa.toFixed(1) + '" y="' + yt2.toFixed(1) + '" width="' + Math.max(0.5, xb - xa).toFixed(1) + '" height="' + Math.max(0.8, yb2 - yt2).toFixed(1) + '" fill="' + C.band + '"/>');
          }
        }
        if (joined) path += line(xa, Y(P[i - 1].vv), xa, y);
        else if (p.brk && band) g.push('<path d="M' + (xa - 4) + ' ' + (T + 2) + 'L' + (xa - 4) + ' ' + (Ht - B) + '" stroke="' + C.brk + '" stroke-width="1.5" stroke-dasharray="3 7" fill="none"/>');
        path += line(xa, y, xb, y);
        if (p.lt === 'U' || p.lt === 'L') {
          var dir = p.lt === 'U' ? 1 : -1, xm = (xa + Math.min(xb, xa + 26)) / 2;
          if (p.changed) g.push('<path d="M' + xm + ' ' + y + 'l0 ' + 13 * dir + 'm-3.5 ' + -5 * dir + 'l3.5 ' + 5 * dir + 'l3.5 ' + -5 * dir + '" stroke="' + colour + '" stroke-width="' + (width * 0.75) + '" fill="none" stroke-linecap="round"/>');
        }
        if (band && p.changed) {
          g.push('<circle cx="' + xa.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="' + (print ? 2.6 : 3.5) + '" fill="' + colour + '"/>');
          hit.push({ x: xa, y: y, kind: 'ed', p: p });
        }
      }
      g.push('<path d="' + path + '" stroke="' + colour + '" stroke-width="' + width + '" fill="none" stroke-linecap="round" stroke-linejoin="round"' + (dash ? ' stroke-dasharray="' + dash + '"' : '') + '/>');
    }
    if (Sr) {
      Q.series.forEach(function (o2, i) { if (i !== S.si) steps(o2.pts.filter(function (p) { return p.e <= S.asOf; }), C.other[(i > S.si ? i - 1 : i) % 3], 1.3, '5 5', false); });
      steps(pts, C.ink, print ? 1.6 : flat ? 2 : 2.6, '', true);
      // values the view cannot hold
      pts.forEach(function (p, i) {
        if (p.vv == null || i >= lastBrk) return;
        var y = Y(p.vv);
        if (y < T || y > Ht - B) { var up = y < T; g.push('<path d="M' + X(p.year) + ' ' + (up ? T + 12 : Ht - B - 12) + 'l0 ' + (up ? -9 : 9) + 'm-3 ' + (up ? 4 : -4) + 'l3 ' + (up ? -4 : 4) + 'l3 ' + (up ? 4 : -4) + '" stroke="' + C.brk + '" stroke-width="1.4" fill="none"/>'); }
      });
    }
    // measurements, spread inside their year
    var byYear = {};
    shown.forEach(function (m) { (byYear[m.year] || (byYear[m.year] = [])).push(m); });
    Object.keys(byYear).forEach(function (yv) {
      var arr = byYear[yv], n = arr.length, w = Math.min(0.17, 0.74 / n);
      arr.forEach(function (m, i) {
        if (log && m.vv <= 0) return;
        var x = X(+yv + 0.5 + (i - (n - 1) / 2) * w), y = Y(m.vv), col = m.used ? C.used : C.not, sel = S.sel === m.k;
        if (m.lt === 'U' || m.lt === 'L') {
          var dir = m.lt === 'U' ? 1 : -1;
          g.push('<path d="M' + (x - 5) + ' ' + y + 'l10 0M' + x + ' ' + y + 'l0 ' + 12 * dir + 'm-3 ' + -4.5 * dir + 'l3 ' + 4.5 * dir + 'l3 ' + -4.5 * dir + '" stroke="' + col + '" stroke-width="' + (m.used ? 1.9 : 1.3) + '" fill="none" stroke-linecap="round"/>');
        } else {
          if (m.epp || m.enn) {
            var ya = Y(m.vv + (m.epp || 0)), yb = log && m.vv - (m.enn || 0) <= 0 ? Ht : Y(m.vv - (m.enn || 0));
            g.push('<path d="' + line(x, ya, x, yb) + '" stroke="' + col + '" stroke-width="' + (m.used ? 1.7 : 1.1) + '" fill="none" opacity="' + (m.used ? 1 : 0.8) + '"/>');
          }
          g.push(m.used ? '<circle cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="3.6" fill="' + col + '"/>'
            : '<circle cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="3" fill="' + C.bg + '" stroke="' + col + '" stroke-width="1.4"/>');
        }
        if (sel) g.push('<circle cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="9" fill="none" stroke="' + C.sel + '" stroke-width="2"/>');
        if (y >= T - 6 && y <= Ht - B + 2) hit.push({ x: x, y: y, kind: 'm', m: m });
      });
    });
    g.push('</g>');
    o.push(g.join(''));
    if (!full) {
      var xe = X(asYear + 1);
      if (xe > L && xe < W - R + 1) {
        o.push('<path d="M' + xe + ' ' + (T - 4) + 'L' + xe + ' ' + (Ht - B) + '" stroke="' + C.sel + '" stroke-width="1.6" stroke-dasharray="6 5" fill="none"/>');
        o.push('<text x="' + (xe - 7) + '" y="' + (T + 12) + '" text-anchor="end" ' + (flat ? 'font-size="12.5" font-weight="600"' : 'font-size="15" font-family="Mynerve, cursive"') + ' fill="' + C.sel + '">' + (flat ? 'as of the ' + asYear + ' edition' : 'the board in ' + asYear) + '</text>');
      }
    }
    if (!Sr && !shown.length) o.push('<text x="' + (W / 2) + '" y="' + (Ht / 2) + '" text-anchor="middle" font-size="15" fill="' + C.dim + '">nothing with a number to draw: see the list on the right</text>');
    if (print) {
      var n = S.Q.node, root = H.rootOf(n);
      o.unshift('<rect width="' + W + '" height="' + Ht + '" fill="#fff"/>');
      o.push('<text x="' + L + '" y="18" font-size="14" font-weight="bold" fill="#111">' + svgText(H.html(n)) + (n !== root ? '  (' + svgText(H.html(root)) + ')' : '') + '</text>');
      o.push('<text x="' + L + '" y="35" font-size="10.5" fill="#555">Line and band: the value and error printed in each edition of the Review of Particle Physics.</text>');
      o.push('<text x="' + L + '" y="49" font-size="10.5" fill="#555">Points: measurements in the ' + THIS + ' Listings, at their year of publication (filled: used for the ' + THIS + ' value). Data: PDG ' + THIS + ', CC BY 4.0.</text>');
    }
    return { svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + W + ' ' + Ht + '" width="' + W + '" height="' + Ht + '" font-family=\'' + C.font + '\'>' + o.join('') + '</svg>', hit: hit, geo: { L: L, R: R, T: T, B: B, W: W, H: Ht, x0: x0, x1: x1, D0: D0, D1: D1, canLog: canLog, log: log } };
  }

  /* the other drawing: the measurements used for the latest value side by side, and the Review's ideogram of them */
  function buildIdeo(W, Ht, print) {
    var Q = S.Q, Sr = series(), I = H.ideogram(Q, Sr), b = I.book, n = I.rows.length, flat = print || plainLook(), C = colours(print);
    var labW = Math.min(190, Math.max(118, Math.round(W * 0.27))), L = 8 + labW, R = 52, T = print ? 78 : 22, B = 30, hit = [], o = [], g = [];
    var lo = b.vv - b.enn, hi = b.vv + b.epp;
    I.rows.forEach(function (r) { lo = Math.min(lo, r.x - r.sm); hi = Math.max(hi, r.x + r.sp); });
    var pad = (hi - lo) * 0.06;
    lo -= pad; hi += pad;
    var X = function (v) { return L + (v - lo) / (hi - lo) * (W - L - R); };
    var y0 = Ht - B, curveH = Math.max(54, Math.round((y0 - T) * 0.3)), rowH = Math.min(24, (y0 - T - curveH - 10) / n), names = rowH >= 10.5;
    // the book's value: its error, the error before the scale factor, the value itself
    g.push('<rect x="' + X(b.vv - b.enn).toFixed(1) + '" y="' + T + '" width="' + (X(b.vv + b.epp) - X(b.vv - b.enn)).toFixed(1) + '" height="' + (y0 - T) + '" fill="' + C.band + '"/>');
    if (b.sf > 1.005) g.push('<rect x="' + X(b.vv - b.enn / b.sf).toFixed(1) + '" y="' + T + '" width="' + (X(b.vv + b.epp / b.sf) - X(b.vv - b.enn / b.sf)).toFixed(1) + '" height="' + (y0 - T) + '" fill="' + C.band + '"/>');
    g.push('<path d="M' + X(b.vv).toFixed(1) + ' ' + T + 'L' + X(b.vv).toFixed(1) + ' ' + y0 + '" stroke="' + C.ink + '" stroke-width="' + (flat ? 1.6 : 2.2) + '" fill="none"/>');
    // one Gaussian per measurement, summed
    var top = 0, pts = [], i, N = 260;
    for (i = 0; i <= N; i++) { var v = lo + (hi - lo) * i / N, f = I.curve(v); pts.push([X(v), f]); if (f > top) top = f; }
    var path = pts.map(function (q, k) { return (k ? 'L' : 'M') + q[0].toFixed(1) + ' ' + (y0 - q[1] / top * (curveH - 6)).toFixed(1); }).join('');
    g.push('<path d="' + path + 'L' + X(hi).toFixed(1) + ' ' + y0 + 'L' + X(lo).toFixed(1) + ' ' + y0 + 'Z" fill="' + C.used + '" opacity="0.16"/><path d="' + path + '" stroke="' + C.used + '" stroke-width="2" fill="none" stroke-linejoin="round"/>');
    // the measurements, in the order of the Listings
    I.rows.forEach(function (r, k) {
      var y = T + 8 + rowH * (k + 0.5), x = X(r.x), m = r.m;
      g.push('<path d="M' + X(r.x - r.sm).toFixed(1) + ' ' + y.toFixed(1) + 'L' + X(r.x + r.sp).toFixed(1) + ' ' + y.toFixed(1) + '" stroke="' + C.used + '" stroke-width="1.7" fill="none"/><circle cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="' + Math.max(1.8, Math.min(3.6, rowH * 0.3)).toFixed(1) + '" fill="' + C.used + '"/>');
      if (S.sel === m.k) g.push('<circle cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="9" fill="none" stroke="' + C.sel + '" stroke-width="2"/>');
      if (names) {
        o.push('<text x="' + (L - 10) + '" y="' + (y + 4).toFixed(1) + '" text-anchor="end" font-size="' + Math.min(labW >= 150 ? 11.5 : 10, rowH * 0.8).toFixed(1) + '" fill="' + C.dim + '">' + H.esc(m.ref) + (m.tecn && labW >= 150 ? '  ' + H.esc(m.tecn) : '') + '</text>');
        o.push('<text x="' + (W - 6) + '" y="' + (y + 4).toFixed(1) + '" text-anchor="end" font-size="' + Math.min(11.5, rowH * 0.8).toFixed(1) + '" fill="' + (r.z * r.z >= 4 ? C.sel : C.dim) + '">' + (r.z * r.z).toFixed(1) + '</text>');
      }
      hit.push({ x: x, y: y, kind: 'm', m: m });
    });
    if (names) o.push('<text x="' + (W - 6) + '" y="' + (T - 6) + '" text-anchor="end" font-size="12" fill="' + C.dim + '">χ²</text>');
    // the axis of values
    var nt = niceTicks(lo, hi, Math.max(3, Math.round((W - L - R) / 120))), big = Math.max(Math.abs(lo), Math.abs(hi));
    var k10 = big >= 1e5 || big < 1e-2 ? Math.floor(Math.log10(big)) : 0, dec = Math.max(0, Math.min(14, -Math.floor(Math.log10(nt.step / Math.pow(10, k10)) + 1e-9)));
    nt.t.forEach(function (v) {
      o.push('<path d="M' + X(v).toFixed(1) + ' ' + y0 + 'l0 5" stroke="' + C.dim + '" stroke-width="1.2" fill="none"/><text x="' + X(v).toFixed(1) + '" y="' + (y0 + 19) + '" text-anchor="middle" font-size="11.5" fill="' + C.dim + '">' + (v / Math.pow(10, k10)).toFixed(dec).replace('-', '−') + '</text>');
    });
    var unit = (k10 ? '× 10<sup>' + String(k10).replace('-', '−') + '</sup> ' : '') + H.unitHTML(Sr.unit);
    if (unit) o.push('<text x="' + (W - 6) + '" y="' + (y0 + 19) + '" text-anchor="end" font-size="12" fill="' + C.dim + '">' + svgText(unit) + '</text>');
    o.push('<path d="M' + L + ' ' + y0 + 'L' + (W - R) + ' ' + y0 + '" stroke="' + C.ink + '" stroke-width="' + (flat ? 1 : 1.6) + '" fill="none" opacity="0.8"/>');
    var rightHalf = X(b.vv) > (L + W - R) / 2;
    o.push('<text x="' + (X(b.vv) + (rightHalf ? -6 : 6)).toFixed(1) + '" y="' + (T - 6) + '"' + (rightHalf ? ' text-anchor="end"' : '') + ' font-size="12" fill="' + C.dim + '">' + svgText(vHTML(b) || H.esc(b.dv)) + '</text>');
    o.push('<g' + (flat ? '' : ' filter="url(#chalk)"') + '>' + g.join('') + '</g>');
    if (print) {
      var nd = Q.node, root = H.rootOf(nd);
      o.unshift('<rect width="' + W + '" height="' + Ht + '" fill="#fff"/>');
      o.push('<text x="8" y="18" font-size="14" font-weight="bold" fill="#111">' + svgText(H.html(nd)) + (nd !== root ? '  (' + svgText(H.html(root)) + ')' : '') + '</text>');
      o.push('<text x="8" y="35" font-size="10.5" fill="#555">The ' + n + ' measurements used for the ' + THIS + ' value and their ideogram (one Gaussian each, area in proportion to 1/error). Line and band: the Review’s value and error.</text>');
      o.push('<text x="8" y="49" font-size="10.5" fill="#555">Right: each measurement’s share of χ² = ' + I.chi2.toFixed(1) + ', counted from the Review’s value' + (b.sf > 1.005 ? ' (printed scale factor ' + b.sf + ')' : '') + '. Data: PDG ' + THIS + ', CC BY 4.0.</text>');
    }
    return { svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + W + ' ' + Ht + '" width="' + W + '" height="' + Ht + '" font-family=\'' + C.font + '\'>' + o.join('') + '</svg>', hit: hit, geo: { ideo: true, canLog: false, log: false } };
  }

  function renderPlot() {
    var el = $('plot'), r = el.getBoundingClientRect();
    if (!S.Q || r.width < 50) return;
    var res = (S.view === 'ideo' ? buildIdeo : buildPlot)(Math.round(r.width), Math.round(r.height), false);
    el.innerHTML = res.svg;
    HIT = res.hit; GEO = res.geo;
    $('b-log').hidden = !GEO.canLog;
    $('b-log').setAttribute('aria-pressed', GEO.log ? 'true' : 'false');
    $('b-whole').hidden = S.x0 == null || S.view === 'ideo';
  }

  /* ---------- the right-hand board ---------- */
  function renderSide() {
    var Q = S.Q, Sr = series(), asYear = EDS[S.asOf], h = '', n = Q.node;
    // measurements
    if (Q.measFrom && Q.measFrom !== n) h += '<h3>Measured in the block ' + H.html(Q.measFrom) + '</h3>';
    var state = -1;
    Q.meas.forEach(function (m) {
      var used = m.used ? 1 : 0;
      if (used !== state) {
        state = used;
        h += '<h3 class="grp">' + (used ? 'Used for the ' + THIS + ' value' : 'Listed, not used for averages, fits or limits') + '</h3>';
      }
      var v = H.valueHTML(m.dv, m.p10, m.pct, m.unit) || '—';
      var href = m.doi ? 'https://doi.org/' + m.doi : m.inspire ? 'https://inspirehep.net/literature/' + m.inspire : '';
      var bits = [m.tecn, m.cl ? 'CL ' + m.cl + '%' : '', m.col, H.tidy(m.comment)].concat(m.extra.map(function (x) { return H.tidy(x[0] + ' ' + x[1]); })).filter(Boolean);
      if (H.textOff(m)) bits.push('<span class="warn">stored as ' + H.num(m.v) + ', which differs from this text</span>');
      h += '<div class="m' + (used ? '' : ' not') + (m.year > asYear ? ' later' : '') + (S.sel === m.k ? ' sel' : '') + '" data-k="' + m.k + '" title="' + H.esc(m.title || '').replace(/"/g, '&quot;') + '">' +
        '<span class="v">' + v + '</span><span class="r">' + (href ? '<a href="' + href + '" target="_blank" rel="noopener">' + H.esc(m.ref) + '</a>' : H.esc(m.ref)) + '</span>' +
        '<span class="c">' + bits.join(' · ') + (m.journal ? (bits.length ? ' · ' : '') + H.esc(m.journal) : '') + '</span></div>';
    });
    if (!Q.meas.length) h += '<p class="notes">No measurements are listed under this entry itself.</p>';
    var others = Q.blocks.filter(function (b) { return b.node !== Q.measFrom; });
    if (others.length || (Q.measFrom && Q.measFrom !== n)) {
      h += '<h3>Blocks of the Listings that measure this mode</h3><div class="blocks">';
      Q.blocks.forEach(function (b) { h += '<button type="button" data-id="' + b.node.id + '">' + H.html(b.node) + ' (' + b.meas.length + ')</button>'; });
      h += '</div>';
    }
    $('meas').innerHTML = h;
    tidyGroups();
    $('t-meas').textContent = 'Measurements' + (Q.meas.length ? ' (' + Q.meas.length + ')' : '');
    // editions
    h = '';
    if (Sr) {
      Sr.notes.forEach(function (nt) {
        h += '<p class="notes">' + (nt.kind === 'unit' ? 'Editions printed in ' + H.unitHTML(nt.from) + ' are drawn in ' + H.unitHTML(nt.to) + '.' : 'Editions before ' + nt.before + ' are stored 10' + sup(-nt.k) + ' times ' + (nt.k < 0 ? 'larger' : 'smaller') + ' in the file; the plot rescales them, the text below is as stored.') + '</p>';
      });
      var ch = changedPts(Sr), cur = ptAt(Sr, S.asOf);
      for (var i = ch.length - 1; i >= 0; i--) {
        var p = ch[i], nx = ch[i + 1], until = nx ? Sr.pts[Sr.pts.indexOf(nx) - 1].year : Sr.pts[Sr.pts.length - 1].year;
        var isNow = cur && cur.row === p.row && cur.e >= p.e && (!nx || cur.e < nx.e);
        var pz = p.brk ? '<span class="p">not a move</span>' : p.pull != null ? '<span class="p' + (Math.abs(p.pull) >= 2 ? ' big' : '') + '">' + (p.pull > 0 ? '↑ ' : '↓ ') + sigma(p.pull) + '</span>' : '<span class="p"></span>';
        h += '<div class="e' + (isNow ? ' now' : p.e > S.asOf ? ' later' : (!nx || nx.e > S.asOf) ? '' : ' old') + (p.brk ? ' brk' : '') + '" data-e="' + p.e + '">' +
          '<span class="y">' + (p.year === until ? p.year : p.year + '–' + until) + '</span><span class="v">' + (vHTML(p) || H.esc(p.dv)) + '</span>' + pz +
          '<span class="c">' + [H.typeWords[p.vt], p.sf > 1.005 ? 'S = ' + p.sf : '', p.cl ? 'CL ' + p.cl + '%' : '', H.tidy(p.comment)].filter(Boolean).join(' · ') + '</span></div>';
      }
      h = '<h3>' + (Sr.s ? 'Summary Table' : 'Listings') + ' value by edition. Arrows: the move, counted in the previous error bar</h3>' + h;
    } else h = '<p class="notes">The Review prints no value for this entry.</p>';
    $('eds').innerHTML = h;
    $('t-eds').textContent = 'Editions' + (Sr ? ' (' + changedPts(Sr).length + ')' : '');
    // PDG's own note
    h = Q.notes.map(function (t) { return '<p>' + H.tidy(t) + '</p>'; }).join('');
    $('note').innerHTML = '<div class="notes">' + (h ? '<h3>The Listings’ own note on this entry, as stored</h3>' + h : '<p>The Listings carry no header note for this entry.</p>') +
      '<h3>As the database names it</h3><p>' + H.esc(n.desc) + ' &nbsp;[' + H.esc(n.id) + ']</p></div>';
    $('t-note').disabled = false;
    showTab(S.tab);
  }
  function tidyGroups() {              // a heading with no row left under it steps aside
    var heads = $('meas').querySelectorAll('h3.grp');
    Array.prototype.forEach.call(heads, function (hd) {
      var any = false, el = hd.nextElementSibling;
      while (el && el.classList.contains('m')) { if (!el.classList.contains('later')) any = true; el = el.nextElementSibling; }
      hd.hidden = !any;
    });
  }
  function showTab(t) {
    S.tab = t;
    ['meas', 'eds', 'note'].forEach(function (k) {
      var on = k === t;
      $('t-' + k).setAttribute('aria-selected', on ? 'true' : 'false');
      $('t-' + k).toggleAttribute('focusgroupstart', on);
      $('p-' + k).hidden = !on;
    });
  }

  function renderTransport() {
    var Sr = series(), r = $('r-ed');
    var first = Sr ? Sr.pts[0].e : LAST;
    r.min = first; r.max = LAST; r.value = Math.max(first, S.asOf);
    r.disabled = $('b-play').disabled = $('b-prev').disabled = $('b-next').disabled = !Sr || first === LAST;
    $('o-ed').textContent = EDS[S.asOf] + ' edition';
    var h = '';
    if (S.Q.series.length > 1) S.Q.series.forEach(function (x, i) {
      var same = S.Q.series.filter(function (y, j) { return j < i && y.key === x.key; }).length;
      var cm = x.pts[x.pts.length - 1].comment, lastY = x.pts[x.pts.length - 1].year;
      h += '<button type="button" data-si="' + i + '" aria-pressed="' + (i === S.si) + '" title="' + H.esc(cm) + '">' + (x.key === 'summary' ? 'Summary Table' : x.key === 'listings' ? 'Listings average' : 'Listings fit') +
        (cm ? ': ' + H.tidy(cm.length > 34 ? cm.slice(0, 32) + '…' : cm) : same ? ' ' + (same + 1) : '') + (lastY < THIS ? ' (to ' + lastY + ')' : '') + '</button>';
    });
    $('series').innerHTML = h;
    $('b-ideo').hidden = !H.ideogram(S.Q, Sr);
    $('b-ideo').setAttribute('aria-pressed', S.view === 'ideo' ? 'true' : 'false');
  }

  function setAsOf(e, quiet) {
    var Sr = series();
    if (!Sr) return;
    S.asOf = Math.max(Sr.pts[0].e, Math.min(LAST, e));
    S.view = 'hist';                   // the ideogram belongs to the latest edition only
    renderHead(); renderPlot(); renderTransport();
    // the lists follow without being rebuilt
    var asYear = EDS[S.asOf];
    Array.prototype.forEach.call($('meas').querySelectorAll('.m'), function (el) { el.classList.toggle('later', S.Q.meas[+el.dataset.k].year > asYear); });
    tidyGroups();
    var rows = $('eds').querySelectorAll('.e'), cur = null;
    Array.prototype.forEach.call(rows, function (el) { if (+el.dataset.e <= S.asOf && (cur == null || +el.dataset.e > +cur.dataset.e)) cur = el; });
    Array.prototype.forEach.call(rows, function (el) {
      el.classList.toggle('now', el === cur); el.classList.toggle('later', +el.dataset.e > S.asOf); el.classList.toggle('old', el !== cur && +el.dataset.e <= S.asOf);
    });
    if (!quiet) saveHash();
  }
  function stop() { if (S.timer) { clearTimeout(S.timer); S.timer = null; } $('b-play').textContent = '▶ play the years'; }
  function play() {
    var Sr = series();
    if (!Sr) return;
    if (S.timer) { stop(); return; }
    $('b-play').textContent = '❚❚ pause';
    var e = S.asOf >= LAST ? Sr.pts[0].e : S.asOf;
    setAsOf(e, true);
    (function tick() {
      if (S.asOf >= LAST) { stop(); saveHash(); return; }
      var nextE = S.asOf + 1, moved = Sr.pts.some(function (p) { return p.e === nextE && p.changed; });
      S.timer = setTimeout(function () { setAsOf(nextE, true); tick(); }, moved ? 620 : 110);
    })();
  }

  /* ---------- the index on the left ---------- */
  function rowHTML(n, depth, withRoot) {
    var yr = n.ne ? 'since ' + n.e0 : n.nm + ' meas.';
    return '<button type="button" data-id="' + n.id + '" class="ind' + Math.min(3, depth) + '"' + (n.id === S.id ? ' aria-current="true"' : '') + '><span class="nm">' + H.html(n) +
      (withRoot && H.rootOf(n) !== n ? ' <span class="of">' + H.html(H.rootOf(n)) + '</span>' : '') + '</span><span class="yr">' + yr + '</span></button>';
  }
  function showContents(root) {
    S.listMode = 'contents'; S.listRoot = root.id;
    var h = '';
    (function walk(n, depth) {
      n.kids.forEach(function (ki) {
        var k = H.nodes[ki];
        if (k.ne || k.nm) h += rowHTML(k, depth, false);
        else if (k.kids.length) h += '<h3 class="ind' + Math.min(3, depth) + '">' + H.html(k) + '</h3>';
        walk(k, depth + (k.ne || k.nm ? 1 : 0));
      });
    })(root, 0);
    if (root.ne || root.nm) h = rowHTML(root, 0, false) + h;
    $('list-head').innerHTML = '<span>Under ' + H.html(root) + '</span><button type="button" id="b-all">all particles</button><button type="button" id="b-hunts">searches</button>';
    $('list').innerHTML = h || '<p class="none">Nothing listed.</p>';
    var cur = $('list').querySelector('[aria-current]');
    if (cur) $('list').scrollTop = Math.max(0, cur.offsetTop - $('list').offsetTop - $('list').clientHeight / 2 + 20);
  }
  function showParticles() {
    S.listMode = 'particles';
    var h = '';
    FAMILIES.forEach(function (f) {
      var roots = H.nodes.filter(function (n) { return n.parent < 0 && n.flags.indexOf(f[0]) >= 0; });
      if (!roots.length) return;
      h += '<h3>' + f[1] + '</h3>';
      roots.forEach(function (n) { h += '<button type="button" data-root="' + n.id + '"><span class="nm">' + H.html(n) + '</span></button>'; });
    });
    $('list-head').innerHTML = '<span>Particles and sections of the Review</span><button type="button" id="b-hunts">searches</button>';
    $('list').innerHTML = h; $('list').scrollTop = 0;
  }
  function showHunts() {               // what was looked for and not found: entries with ten or more published limits
    S.listMode = 'hunts';
    var h = '', root = null;
    STATS.hunts.forEach(function (x) {
      var n = H.byId[x[0]];
      if (!n) return;
      if (H.rootOf(n) !== root) { root = H.rootOf(n); h += '<h3>' + H.html(root) + '</h3>'; }
      h += '<button type="button" data-id="' + n.id + '"' + (n.id === S.id ? ' aria-current="true"' : '') + ' title="limits published from ' + x[2] + ' to ' + x[3] + '"><span class="nm">' + H.html(n) + '</span><span class="yr">' + x[1] + ' limits</span></button>';
    });
    $('list-head').innerHTML = '<span>Searches: ' + STATS.hunts.length + ' entries with ten or more published limits</span><button type="button" id="b-all">all particles</button>';
    $('list').innerHTML = h; $('list').scrollTop = 0;
  }
  function showSearch(q) {
    S.listMode = 'search';
    var res = H.search(q, 80);
    $('list-head').innerHTML = '<span>' + (res.length ? (res.length === 80 ? 'First 80 found' : res.length + ' found') : 'Nothing found') + '</span>';
    $('list').innerHTML = res.map(function (n) { return rowHTML(n, 0, true); }).join('') || '<p class="none">Try a particle and a property, such as "tau mass", or a PDG identifier such as S017T.</p>';
    $('list').scrollTop = 0;
  }
  function markCurrent() {
    Array.prototype.forEach.call($('list').querySelectorAll('button[data-id]'), function (b) { if (b.dataset.id === S.id) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current'); });
  }

  /* ---------- the report card ---------- */
  function renderCard() {
    var c = STATS.cal[+$('r-cal').value], pc = function (x) { return (100 * x / c.n).toFixed(1) + '%'; };
    $('o-cal').textContent = c.year;
    $('card-lede').innerHTML = 'Take every value that carries an error bar in the Summary Tables of one edition, and ask where the ' + THIS + ' value of the same quantity lies, counted in that old error bar.';
    $('tally').innerHTML = [[c.w1, 1, '68.3%'], [c.w2, 2, '95.4%'], [c.w3, 3, '99.7%']].map(function (x) {
      return '<div><b>' + pc(x[0]) + '</b><span>within ' + x[1] + ' error bar' + (x[1] > 1 ? 's' : '') + ' (' + x[2] + ' for a Gaussian error and an exact later value)</span></div>';
    }).join('');
    $('card-note').innerHTML = c.n.toLocaleString('en-US') + ' quantities carry a value with an error in both the ' + c.year + ' and the ' + THIS + ' Summary Tables. ' + c.same.toLocaleString('en-US') + ' of them have not changed at all and count as within; the picture shows the ' + (c.n - c.same).toLocaleString('en-US') + ' that moved, with a unit Gaussian of the same area. ' +
      c.over5 + ' lie more than 5 error bars away' + (c.broken ? '; ' + c.broken + ' more are set aside because the stored entry changed its meaning or scale in between' : '') + '. The later value is not the truth and often shares data with the earlier one, so this flatters the old error bars.';
    var el = $('hist'), r = el.getBoundingClientRect(), W = Math.max(300, Math.round(r.width)), Ht = Math.max(110, Math.round(r.height));
    var L = 34, R = 8, T = 8, B = 26, bins = c.hist.slice(), moved = c.n - c.same;
    bins[25] = Math.max(0, bins[25] - c.same);
    var gauss = function (z) { return moved * 0.2 * Math.exp(-z * z / 2) / Math.sqrt(2 * Math.PI); };
    var top = Math.max(Math.max.apply(null, bins), gauss(0)) * 1.08;
    var X = function (z) { return L + (z + 5) / 10 * (W - L - R); }, Y = function (v) { return T + (1 - v / top) * (Ht - T - B); };
    var pl = plainLook(), K = pl ? { bar: 'rgba(28,27,25,0.5)', curve: '#b8860b', ink: '#1c1b19', dim: '#65625b', grid: 'rgba(28,27,25,0.1)' } : { bar: 'rgba(242,239,230,0.78)', curve: '#f3d874', ink: '#f2efe6', dim: '#b9c4bb', grid: 'rgba(242,239,230,0.12)' };
    var o = pl ? '<g>' : '<g filter="url(#chalk)">';
    bins.forEach(function (v, i) { if (v) o += '<rect x="' + (X(-5 + i * 0.2) + 0.8).toFixed(1) + '" y="' + Y(v).toFixed(1) + '" width="' + ((W - L - R) / 50 - 1.6).toFixed(1) + '" height="' + (Y(0) - Y(v)).toFixed(1) + '" fill="' + K.bar + '"/>'; });
    var path = '';
    for (var z = -5; z <= 5.001; z += 0.1) path += (path ? 'L' : 'M') + X(z).toFixed(1) + ' ' + Y(gauss(z)).toFixed(1);
    o += '<path d="' + path + '" stroke="' + K.curve + '" stroke-width="2.2" fill="none" stroke-dasharray="7 5"/></g>';
    o += '<path d="M' + L + ' ' + Y(0) + 'L' + (W - R) + ' ' + Y(0) + '" stroke="' + K.ink + '" stroke-width="1.4"/>';
    for (var t = -5; t <= 5; t++) o += '<text x="' + X(t) + '" y="' + (Ht - B + 16) + '" text-anchor="middle" font-size="11.5" fill="' + K.dim + '">' + String(t).replace('-', '−') + '</text>';
    var nt = niceTicks(0, top, 3);
    nt.t.forEach(function (v) { if (v) o += '<text x="' + (L - 6) + '" y="' + (Y(v) + 4) + '" text-anchor="end" font-size="11" fill="' + K.dim + '">' + v + '</text><path d="M' + L + ' ' + Y(v) + 'L' + (W - R) + ' ' + Y(v) + '" stroke="' + K.grid + '"/>'; });
    o += '<text x="' + (W - R) + '" y="' + (T + 10) + '" text-anchor="end" font-size="12" fill="' + K.dim + '">where the ' + THIS + ' value lies, in ' + c.year + ' error bars' + (c.out ? '; ' + c.out + ' beyond ±5 not drawn' : '') + '</text>';
    el.innerHTML = '<svg viewBox="0 0 ' + W + ' ' + Ht + '" font-family=\'' + (pl ? '"Source Sans 3", system-ui, sans-serif' : '"Playpen Sans", sans-serif') + '\'>' + o + '</svg>';
  }
  function renderMoves() {
    var tense = S.cardList === 'tense', of = function (n) { return H.html(n) + (H.rootOf(n) !== n ? ' <span class="of">' + H.html(H.rootOf(n)) + '</span>' : ''); };
    Array.prototype.forEach.call($('card-tabs').children, function (b) { b.setAttribute('aria-pressed', b.dataset.list === S.cardList ? 'true' : 'false'); });
    $('moves-h').textContent = tense ? 'Where the measurements disagree most' : 'The largest moves between two editions';
    $('moves-note').innerHTML = tense ? 'When the measurements behind a value scatter more than their own errors allow, the Review stretches the error by a scale factor S = √(χ²/(N−1)). These are the ' + STATS.tense.length + ' Summary Table values of ' + THIS + ' printed with S of 2 or more, out of ' + STATS.withS.toLocaleString('en-US') + ' with any. Opening one shows its measurements as an ideogram where at least two are listed with errors.'
      : 'In units of the earlier edition’s error bar, Summary Table values only. Some are a result overturning an older one; some are a change in what the entry means. Open one and read its measurements to tell.';
    $('moves').innerHTML = tense ? STATS.tense.map(function (t) {
      var n = H.byId[t[0]];
      return n ? '<button type="button" data-id="' + n.id + '" data-si="' + t[2] + '" data-ideo="1"><span class="z">' + t[1] + '</span><span class="yy">' + (t[3] ? 'ideogram' : 'history only') + '</span><span>' + of(n) + '</span></button>' : '';
    }).join('') : STATS.jumps.map(function (jm) {
      var n = H.byId[jm[0]];
      return n ? '<button type="button" data-id="' + n.id + '" data-y="' + jm[2] + '"><span class="z">' + sigma(jm[3]) + (jm[3] > 0 ? ' ↑' : ' ↓') + '</span><span class="yy">' + jm[1] + ' → ' + jm[2] + '</span><span>' + of(n) + '</span></button>' : '';
    }).join('');
    $('moves').scrollTop = 0;
  }
  function openCard(on) {
    var card = $('card');
    card.classList.toggle('down', on); card.inert = !on;
    if (on) {
      if (!$('moves').firstChild) renderMoves();
      requestAnimationFrame(renderCard);
      $('b-card-close').focus({ preventScroll: true });
    } else $('b-card').focus({ preventScroll: true });
    $('b-card').textContent = on ? 'back to the plot' : 'report card';
  }

  /* ---------- out: figure, table, link ---------- */
  function download(name, text, type) {
    var a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: type })); a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000);
  }
  function csv() {
    var Q = S.Q, n = Q.node, rows = [['# ' + H.text(n) + ' [' + n.id + '], ' + H.text(H.rootOf(n))], ['# ' + H.plain(H.info.citation || '') + '; data file ' + H.file + '; CC BY 4.0'],
      ['kind', 'series', 'edition_or_year', 'value', 'error_plus', 'error_minus', 'limit', 'unit', 'as_printed', 'type_or_reference', 'scale_factor_or_technique', 'used_for_' + THIS, 'note']];
    Q.series.forEach(function (Sr, i) {
      Sr.pts.forEach(function (p) { rows.push(['edition', Sr.key + (i ? ' #' + (i + 1) : ''), p.year, p.v, p.ep, p.en, p.lt, p.unit, H.plain(vHTML(p)), p.vt, p.sf || '', '', (p.f !== 1 ? 'drawn times ' + p.f + '; ' : '') + (p.brk ? 'stored meaning changes here; ' : '') + p.comment]); });
    });
    Q.meas.forEach(function (m) { rows.push(['measurement', Q.measFrom ? Q.measFrom.id : '', m.year, m.v, m.ep, m.en, m.lt, m.unit, H.plain(H.valueHTML(m.dv, m.p10, m.pct, m.unit)), m.ref + (m.doi ? ' doi:' + m.doi : ''), m.tecn, m.used ? 'yes' : 'no', m.comment]); });
    return rows.map(function (r) { return r.map(function (c) { c = c == null ? '' : String(c); return /[",\n]/.test(c) ? '"' + c.replace(/"/g, '""') + '"' : c; }).join(','); }).join('\n') + '\n';
  }
  function saveHash() {
    var h = '#q=' + encodeURIComponent(S.id) + (S.asOf < LAST ? '&e=' + EDS[S.asOf] : '') + (S.view === 'ideo' ? '&v=ideogram' : '');
    if (location.hash !== h) history.replaceState(null, '', h);
  }
  function readHash() {
    var o = {};
    location.hash.replace(/^#/, '').split('&').forEach(function (kv) { var p = kv.split('='); if (p[0]) o[p[0]] = decodeURIComponent(p[1] || ''); });
    return o;
  }

  function aboutHTML() {
    var c90 = STATS && STATS.cal.filter(function (c) { return c.year === 1990; })[0];
    return '<p>The Particle Data Group publishes the data behind its <i>Review of Particle Physics</i> as a database. Besides the current values it holds what the Summary Tables printed in every edition back to 1990, and for 128 long-known quantities back to 1958, together with the measurements of the current Listings. pdgLive, the PDG’s own browser, is where the current edition is read; this board shows how each number got there.</p>' +
      '<h3>Reading it</h3><ul><li>The white line and its band are the value and error the Review printed, edition by edition; a dot marks an edition in which it changed.</li><li>Yellow and blue marks are the measurements listed in the ' + THIS + ' edition, at their year of publication. Whether one is “used” is its status in ' + THIS + ', not at the time. Measurements the Listings have since dropped are not in the file.</li><li>Where the Review stretched an error by a scale factor S, the band has two tones: the inner one is the error before stretching.</li><li>“Ideogram” lays the measurements used for the ' + THIS + ' value side by side, with the Review’s ideogram of them underneath and each one’s share of χ² on the right. “Report card” has a list of the values printed with the largest S.</li><li>“Searches”, above the index, lists the ' + STATS.hunts.length + ' entries with ten or more published limits. A limit holds only under the assumption printed with it in the list, so two limits under one entry are often not limits on the same thing.</li><li>Move the edition slider, or press play, to see the board as it stood in an earlier year.</li><li>Scroll over the plot to zoom in time, drag to move, double-click for the whole history.</li><li>“Plain type” on the tray swaps the chalk for ordinary type on paper; the choice is remembered on this computer.</li></ul>' +
      '<h3>What was done to the numbers</h3><ul><li>Nothing is fitted or averaged here. Values, errors and the printed text are the database’s.</li><li>The one sum is in the ideogram view: χ² of the listed measurements about the book’s value, each with its own error on the side facing the book, with no correlations and none of the Review’s own cuts. It need not reproduce the printed S, and for a value that is a fit it is not the fit’s χ².</li><li>Where the file’s printed text and its stored number differ by a power of ten, the board says so and draws the stored number.</li><li>Where an entry was stored in another unit (GeV, then MeV) it is converted (' + STATS.units + ' series). Where the stored number jumps by a clean power of ten together with its error, the earlier editions are rescaled and the board says so (' + STATS.scaled + ' series).</li><li>A step is marked as a change of meaning, not a move, when each value lies more than 20 of the other’s error bars away, or when the value leaves its old error bar by more than 8 while its own error grows more than fivefold (' + STATS.broken + ' series). The rule is mine; the Listings are the authority.</li><li>Names are converted from the database’s plain notation (the Note tab and the tooltip on the name show the original).</li></ul>' +
      '<h3>The report card</h3><p>' + (!c90 ? '' : 'For the ' + c90.year + ' edition: of ' + c90.n + ' Summary Table values that still exist, the ' + THIS + ' value lies within the old error bar for ' + (100 * c90.w1 / c90.n).toFixed(1) + '%, within two for ' + (100 * c90.w2 / c90.n).toFixed(1) + '% and within three for ' + (100 * c90.w3 / c90.n).toFixed(1) + '%. ') + 'Only the old error is used. The later value is not the truth, the two often share data, and quantities that vanished from the tables are not counted, so the numbers describe the book, not a test of any one measurement.</p>' +
      '<h3>Source</h3><p>' + (H.info.citation || '') + '. Data file <code>' + H.esc(H.file) + '</code>, released ' + H.esc(H.info.data_release_timestamp || '') + ', from <a href="https://pdg.lbl.gov/2026/api/index.html" target="_blank" rel="noopener">pdg.lbl.gov/2026/api</a>, licence ' + H.esc(H.info.license || '') + '. The PDG asks that every item taken from its database be checked against the Review before it is used in a publication; the pdgLive link under each list opens the entry there. This page is not a PDG product.</p>';
  }

  /* ---------- wiring ---------- */
  function init() {
    $('chips').innerHTML = CHIPS.filter(function (c) { return H.byId[c[0]]; }).map(function (c) { return '<button type="button" data-id="' + c[0] + '">' + c[1] + '</button>'; }).join('');
    document.addEventListener('click', function (ev) {
      var b = ev.target.closest('button[data-id]');
      if (b) { var y = b.dataset.y, e = y ? EDS.indexOf(+y) : null; if (b.closest('#chips, #crumb, .blocks')) { $('q').value = ''; } if (b.closest('#moves')) openCard(false); select(b.dataset.id, { si: +b.dataset.si || 0, ideo: !!b.dataset.ideo, list: S.listMode === 'hunts' && !!b.closest('#list') }); return; }
      b = ev.target.closest('button[data-root]');
      if (b) { var root = H.byId[b.dataset.root]; showContents(root); var first = root.ne || root.nm ? root : firstWithData(root); if (first) select(first.id); return; }
      if (ev.target.id === 'b-all') { showParticles(); return; }
      if (ev.target.id === 'b-hunts') { withStats(showHunts); return; }
      b = ev.target.closest('#card-tabs button');
      if (b) { S.cardList = b.dataset.list; renderMoves(); return; }
      b = ev.target.closest('button[data-si]');
      if (b) { S.si = +b.dataset.si; S.asOf = LAST; S.x0 = S.x1 = null; S.log = null; renderAll(); return; }
      var m = ev.target.closest('.m');
      if (m && !ev.target.closest('a')) { S.sel = S.sel === +m.dataset.k ? null : +m.dataset.k; renderPlot(); markSel(); return; }
      var e2 = ev.target.closest('.e');
      if (e2) { setAsOf(+e2.dataset.e); return; }
    });
    function firstWithData(root) { var f = null; (function w(n) { n.kids.some(function (ki) { var k = H.nodes[ki]; if (k.ne) { f = k; return true; } w(k); return !!f; }); })(root); return f; }
    var qt = null;
    $('q').addEventListener('input', function () {
      clearTimeout(qt);
      qt = setTimeout(function () { var v = $('q').value.trim(); if (v) showSearch(v); else if (S.Q) showContents(H.rootOf(S.Q.node)); }, 90);
    });
    $('q').addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter') { var f = $('list').querySelector('button[data-id]'); if (f) select(f.dataset.id); }
      if (ev.key === 'ArrowDown') { var f2 = $('list').querySelector('button'); if (f2) { f2.focus(); ev.preventDefault(); } }
    });
    $('list').addEventListener('keydown', function (ev) {
      if (ev.key !== 'ArrowDown' && ev.key !== 'ArrowUp') return;
      var bs = Array.prototype.slice.call($('list').querySelectorAll('button')), i = bs.indexOf(document.activeElement) + (ev.key === 'ArrowDown' ? 1 : -1);
      if (i < 0) $('q').focus(); else if (bs[i]) bs[i].focus();
      ev.preventDefault();
    });
    $('r-ed').addEventListener('input', function () { stop(); setAsOf(+this.value); });
    $('b-prev').addEventListener('click', function () { stop(); setAsOf(S.asOf - 1); });
    $('b-next').addEventListener('click', function () { stop(); setAsOf(S.asOf + 1); });
    $('b-play').addEventListener('click', play);
    $('b-log').addEventListener('click', function () { S.log = !GEO.log; renderPlot(); });
    $('b-whole').addEventListener('click', function () { S.x0 = S.x1 = null; renderPlot(); });
    $('b-ideo').addEventListener('click', function () { stop(); var on = S.view !== 'ideo'; S.asOf = LAST; S.view = on ? 'ideo' : 'hist'; renderAll(); saveHash(); });
    // tabs: arrow keys where focusgroup is not built in
    ['meas', 'eds', 'note'].forEach(function (k) { $('t-' + k).addEventListener('click', function () { showTab(k); }); });
    if (!('focusGroup' in HTMLElement.prototype)) $('tabs').addEventListener('keydown', function (ev) {
      if (ev.key !== 'ArrowRight' && ev.key !== 'ArrowLeft') return;
      var ks = ['meas', 'eds', 'note'], i = (ks.indexOf(S.tab) + (ev.key === 'ArrowRight' ? 1 : 2)) % 3;
      showTab(ks[i]); $('t-' + ks[i]).focus(); ev.preventDefault();
    });
    // the plot: hover, pick, zoom in time, drag
    var plot = $('plot'), tag = $('tag'), drag = null;
    function nearest(ev) {
      var r = plot.getBoundingClientRect(), x = ev.clientX - r.left, y = ev.clientY - r.top, best = null, bd = 15 * 15;
      HIT.forEach(function (h) { var d = (h.x - x) * (h.x - x) + (h.y - y) * (h.y - y); if (d < bd) { bd = d; best = h; } });
      return best;
    }
    plot.addEventListener('pointermove', function (ev) {
      if (drag) {
        var dx = (ev.clientX - drag.x) / (GEO.W - GEO.L - GEO.R) * (drag.x1 - drag.x0);
        if (Math.abs(ev.clientX - drag.x) > 3) drag.moved = true;
        if (drag.moved) { var a = drag.x0 - dx, b = drag.x1 - dx; if (a < GEO.D0) { b += GEO.D0 - a; a = GEO.D0; } if (b > GEO.D1) { a -= b - GEO.D1; b = GEO.D1; } S.x0 = Math.max(GEO.D0, a); S.x1 = b; renderPlot(); }
        return;
      }
      var h = nearest(ev);
      if (!h) { tag.hidden = true; unHot(); return; }
      var html;
      if (h.kind === 'm') {
        var m = h.m;
        html = '<b>' + H.esc(m.ref) + '</b> <span class="dim">' + H.esc(m.journal || '') + '</span><br>' + H.valueHTML(m.dv, m.p10, m.pct, m.unit) + (m.cl ? ' (CL ' + m.cl + '%)' : '') + '<br><span class="dim">' + [m.tecn, H.tidy(m.comment), m.used ? 'used for the ' + THIS + ' value' : 'listed, not used'].filter(Boolean).join(' · ') + '</span>';
        hot(m.k);
      } else {
        var p = h.p, Sr = series(), last = Sr.pts[Sr.pts.length - 1];
        html = '<b>' + p.year + ' edition</b><br>' + (vHTML(p) || H.esc(p.dv)) + '<br><span class="dim">' + [H.typeWords[p.vt], p.sf > 1.005 ? 'scale factor ' + p.sf : '', p.pull != null && !p.brk ? (p.pull > 0 ? 'up ' : 'down ') + sigma(p.pull) + ' of the previous error bar' : '', p.brk ? 'the stored entry changes meaning here' : ''].filter(Boolean).join(' · ') + '</span>';
        unHot();
      }
      tag.innerHTML = html; tag.hidden = false;
      var pr = plot.getBoundingClientRect(), cr = plot.parentNode.getBoundingClientRect(), tx = pr.left - cr.left + h.x + 14, ty = pr.top - cr.top + h.y + 12;
      if (tx + tag.offsetWidth > cr.width) tx = pr.left - cr.left + h.x - tag.offsetWidth - 12;
      if (ty + tag.offsetHeight > cr.height - 30) ty = pr.top - cr.top + h.y - tag.offsetHeight - 10;
      tag.style.left = Math.max(0, tx) + 'px'; tag.style.top = ty + 'px';
    });
    plot.addEventListener('pointerleave', function () { tag.hidden = true; unHot(); });
    plot.addEventListener('pointerdown', function (ev) { if (!GEO || GEO.ideo) return; drag = { x: ev.clientX, x0: GEO.x0, x1: GEO.x1, moved: false }; plot.setPointerCapture(ev.pointerId); });
    plot.addEventListener('pointerup', function (ev) {
      var was = drag; drag = null;
      if (was && was.moved) return;
      var h = nearest(ev);
      if (!h) return;
      if (h.kind === 'm') { S.sel = S.sel === h.m.k ? null : h.m.k; showTab('meas'); renderPlot(); markSel(true); }
      else { stop(); setAsOf(h.p.e); }
    });
    plot.addEventListener('wheel', function (ev) {
      if (!GEO || GEO.ideo) return;
      ev.preventDefault();
      var r = plot.getBoundingClientRect(), fx = Math.min(1, Math.max(0, (ev.clientX - r.left - GEO.L) / (GEO.W - GEO.L - GEO.R)));
      var span = GEO.x1 - GEO.x0, ns = Math.min(GEO.D1 - GEO.D0, Math.max(4, span * Math.exp(ev.deltaY * 0.0016))), c = GEO.x0 + fx * span;
      var a = c - fx * ns, b = a + ns;
      if (a < GEO.D0) { a = GEO.D0; b = a + ns; } if (b > GEO.D1) { b = GEO.D1; a = b - ns; }
      if (ns >= GEO.D1 - GEO.D0 - 0.01) { S.x0 = S.x1 = null; } else { S.x0 = a; S.x1 = b; }
      renderPlot();
    }, { passive: false });
    plot.addEventListener('dblclick', function () { if (S.view === 'ideo') return; S.x0 = S.x1 = null; renderPlot(); });
    function hot(k) { unHot(); var el = $('meas').querySelector('.m[data-k="' + k + '"]'); if (el) el.classList.add('hot'); }
    function unHot() { var el = $('meas').querySelector('.m.hot'); if (el) el.classList.remove('hot'); }
    function markSel(scroll) {
      Array.prototype.forEach.call($('meas').querySelectorAll('.m'), function (el) { var on = +el.dataset.k === S.sel; el.classList.toggle('sel', on); if (on && scroll) el.scrollIntoView({ block: 'nearest' }); });
    }
    // the second board, the dialog, the exports
    function setLook(plain, keep) {
      if (plain) document.documentElement.dataset.theme = 'plain'; else delete document.documentElement.dataset.theme;
      if (keep) try { if (plain) localStorage.setItem('pdg-history-look', 'plain'); else localStorage.removeItem('pdg-history-look'); } catch (e) { /* the look still changes, it is only not remembered */ }
      if (S.Q) renderPlot();
      if ($('card').classList.contains('down')) renderCard();
    }
    $('b-look').addEventListener('click', function () { setLook(!plainLook(), true); });
    window.addEventListener('storage', function (ev) { if (ev.key === 'pdg-history-look') setLook(ev.newValue === 'plain', false); });
    $('b-card').addEventListener('click', function () { if ($('card').classList.contains('down')) openCard(false); else withStats(function () { openCard(true); }); });
    $('b-card-close').addEventListener('click', function () { openCard(false); });
    $('r-cal').addEventListener('input', renderCard);
    var about = $('about');
    $('b-about').addEventListener('click', function () { $('about-body').innerHTML = aboutHTML(); about.showModal(); });
    if (!('closedBy' in HTMLDialogElement.prototype)) about.addEventListener('click', function (event) {
      if (event.target !== about) return;
      var rect = about.getBoundingClientRect();
      if (rect.top <= event.clientY && event.clientY <= rect.top + rect.height && rect.left <= event.clientX && event.clientX <= rect.left + rect.width) return;
      about.close();
    });
    $('b-svg').addEventListener('click', function () { download('pdg-history-' + S.id + (S.view === 'ideo' ? '-ideogram' : '') + '.svg', (S.view === 'ideo' ? buildIdeo : buildPlot)(900, 520, true).svg, 'image/svg+xml'); });
    $('b-csv').addEventListener('click', function () { download('pdg-history-' + S.id + '.csv', csv(), 'text/csv'); });
    $('b-link').addEventListener('click', function () {
      var b = this; saveHash();
      (navigator.clipboard ? navigator.clipboard.writeText(location.href) : Promise.reject()).then(function () { b.textContent = 'copied'; }, function () { b.textContent = 'copy the address bar'; });
      setTimeout(function () { b.textContent = 'copy link'; }, 1600);
    });
    document.addEventListener('keydown', function (ev) {
      if (ev.target.closest('input, dialog, .list, .tabs')) return;
      if (ev.key === 'Escape' && $('card').classList.contains('down')) openCard(false);
      else if (ev.key === 'ArrowLeft') { stop(); setAsOf(S.asOf - 1); }
      else if (ev.key === 'ArrowRight') { stop(); setAsOf(S.asOf + 1); }
      else if (ev.key === '/') { $('q').focus(); ev.preventDefault(); }
    });
    var rt = null;
    window.addEventListener('resize', function () { clearTimeout(rt); rt = setTimeout(function () { renderPlot(); if ($('card').classList.contains('down')) renderCard(); }, 80); });
    window.addEventListener('hashchange', function () { var o = readHash(); if (o.q && o.q !== S.id) select(o.q, { e: o.e ? EDS.indexOf(+o.e) : null }); });

    var o = readHash(), e = o.e ? EDS.indexOf(+o.e) : -1;
    select(H.byId[o.q] ? o.q : 'S017T', { e: e >= 0 ? e : null, ideo: o.v === 'ideogram' });
    (document.fonts && document.fonts.ready ? document.fonts.ready : Promise.resolve()).then(function () { if (S.Q) renderPlot(); });
  }

  window.PDG_APP = { S: S, select: select, setAsOf: setAsOf, buildPlot: buildPlot, buildIdeo: buildIdeo, csv: csv, openCard: openCard };
  loadStats().then(init, init);
})();
