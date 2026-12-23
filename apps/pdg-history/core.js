/* PDG history: the engine. No drawing, no DOM.
   Builds, for any PDG identifier, the series of values the Review printed edition by
   edition, the measurements behind it, and how far each old value lies from a later one.
   Browser: window.PDGH = make(window.PDG_INDEX).  Node: module.exports = make. */
(function () {
  'use strict';

  var FAMILY = { AC: 'average', D: 'average', FC: 'fit', DR: 'fit', E: 'estimate', V: 'evaluation', DV: 'evaluation', O: 'evaluation', L: 'limit', OL: 'limit', OM: 'note', ON: 'note' };
  var TYPE_WORDS = { AC: 'our average', D: 'our average', FC: 'our fit', DR: 'our fit', E: 'our estimate', V: 'our evaluation', DV: 'our evaluation', O: 'our evaluation', L: 'best limit', OL: 'our limit', OM: '', ON: '' };
  // units that can be converted into one another: [dimension, size]
  var UNITS = {
    eV: ['E', 1e-6], keV: ['E', 1e-3], MeV: ['E', 1], Mev: ['E', 1], GeV: ['E', 1e3], TeV: ['E', 1e6],
    s: ['T', 1], ms: ['T', 1e-3], ns: ['T', 1e-9], ps: ['T', 1e-12], fs: ['T', 1e-15],
    years: ['Y', 1], yr: ['Y', 1], year: ['Y', 1],
    barn: ['X', 1], mb: ['X', 1e-3], microbarn: ['X', 1e-6], nanobarns: ['X', 1e-9], nb: ['X', 1e-9], pb: ['X', 1e-12], fb: ['X', 1e-15]
  };
  function unitFactor(from, to) {
    if (from === to || !from || !to) return 1;
    var a = UNITS[from], b = UNITS[to];
    return a && b && a[0] === b[0] ? a[1] / b[1] : 1;
  }

  /* ---------- names: the database's plain notation to HTML ---------- */
  var GREEK = { Upsilon: 'Υ', Lambda: 'Λ', Sigma: 'Σ', Delta: 'Δ', Omega: 'Ω', Gamma: 'Γ', Theta: 'Θ', Xi: 'Ξ', Pi: 'Π', Psi: 'Ψ', Phi: 'Φ',
    alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', epsilon: 'ε', zeta: 'ζ', eta: 'η', theta: 'θ', kappa: 'κ', lambda: 'λ', mu: 'μ', nu: 'ν', xi: 'ξ', pi: 'π', rho: 'ρ', sigma: 'σ', tau: 'τ', phi: 'φ', chi: 'χ', psi: 'ψ', omega: 'ω' };
  var GREEK_RE = new RegExp('(?<![A-Za-z])(' + Object.keys(GREEK).sort(function (a, b) { return b.length - a.length; }).join('|') + ')(?=bar(?![a-z])|(?![a-z]))', 'g');
  var KEEP_UPPER = { HFLAV: 1, CODATA: 1, ATLAS: 1, LHCB: 1, CKM: 1, PMNS: 1, CPT: 1, QCD: 1, QED: 1, LEP: 1, SLC: 1, SUSY: 1 };
  var HEAVY = /^(B|D|Ξ|Σ|Λ|Ω|T)$/;

  function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }

  function pretty(desc) {
    var s = esc(desc || '');
    s = s.replace(/hboxbgroup/g, '').replace(/egroup/g, '').replace(/``|''/g, '"');
    s = s.replace(/\s*--&gt;\s*/g, ' → ');
    s = s.replace(/\b[A-Z]{4,}\b/g, function (w) { return KEEP_UPPER[w] ? w : w.toLowerCase(); });
    s = s.replace(/\b(OF|ON|IN|THE|AND|FOR|TO|WITH|FROM|BY|AT|PER|NOT)\b/g, function (w) { return w.toLowerCase(); });
    s = s.replace(/\bG\(/g, 'Γ(').replace(/\bDeltam(ass)?\b/g, 'Δm').replace(/\bDeltam(?=bar)/g, 'Δm').replace(/\bDelta\(m\)/g, 'Δm');
    s = s.replace(GREEK_RE, function (w) { return GREEK[w]; });
    s = s.replace(/\bK\(([LS])\)0/g, 'K<sup>0</sup><sub>$1</sub>').replace(/\bK0([LS])\b/g, 'K<sup>0</sup><sub>$1</sub>').replace(/\bK([LS])0\b/g, 'K<sup>0</sup><sub>$1</sub>');
    s = s.replace(/ν\((e|μ|τ)\)/g, 'ν<sub>$1</sub>').replace(/θ\((\d\d)\)/g, 'θ<sub>$1</sub>').replace(/Δm\((\d\d)\)/g, 'Δm<sub>$1</sub>');
    // a bar over the name that precedes "bar"
    s = s.replace(/([A-Za-zΑ-ω])bar(?![a-z])/g, '<span class="bar">$1</span>');
    s = s.replace(/\*\*\(?(-?[\d\/]+|[A-Za-zΑ-ω]+)\)?/g, function (m, p) { return '<sup>' + p.replace('-', '−') + '</sup>'; });
    s = s.replace(/([A-Za-zΑ-ω])\*(?=[\(\s+\-0,\)\/]|$)/g, '$1<sup>*</sup>');
    s = s.replace(/\^\{([^}]*)\}/g, '<sup>$1</sup>').replace(/\^(\*+|'+|[A-Za-z0-9]+)/g, function (m, p) { return '<sup>' + p.replace(/'/g, '′') + '</sup>'; });
    s = s.replace(/(<\/span>|[A-Za-zΑ-ω])_\{([^}]*)\}/g, '$1<sub>$2</sub>');
    s = s.replace(/(<\/span>|<\/sup>|[A-Za-zΑ-ω])_([A-Za-z0-9Α-ω]+)/g, function (m, head, sub) {
      var z = /^([a-z]+)0$/.exec(sub);
      if (z && HEAVY.test(head)) return head + '<sub>' + z[1] + '</sub><sup>0</sup>';
      return head + '<sub>' + sub + '</sub>';
    });
    s = s.replace(/\(\)/g, '').replace(/'/g, '′');
    // charges: signs or a zero glued to the end of a name
    s = s.replace(/([A-Za-zΑ-ω\)]|<\/su[bp]>|<\/span>)(\+-|-\+|\+\+|--|\+|-|0)(?=$|[\s,\)\/\]]|<)/g, function (m, head, c, off, str) {
      if (c === '-' && /[a-z\)]$/.test(head) && /^[a-z(]/.test(str.slice(off + m.length))) return m; // a minus sign in a formula
      return head + '<sup>' + c.replace(/\+-/, '±').replace(/-\+/, '∓').replace(/-/g, '−') + '</sup>';
    });
    s = s.replace(/<\/sup><sup>/g, '').replace(/<sub>([^<]*)<\/sub><sup>([^<]*)<\/sup>/g, '<span class="ss"><sup>$2</sup><sub>$1</sub></span>');
    return s.replace(/\s+/g, ' ').trim();
  }
  /* comments and notes: only what is safe to tidy, capitals left alone */
  function tidy(t) {
    var s = esc(t || '').replace(/``|''/g, '"').replace(/\s*--&gt;\s*/g, ' → ').replace(/\+-/g, '±');
    s = s.replace(GREEK_RE, function (w) { return GREEK[w]; });
    s = s.replace(/_\{+([^{}]*)\}+/g, '<sub>$1</sub>').replace(/\^\{+([^{}]*)\}+/g, '<sup>$1</sup>').replace(/\*\*(-?\d+)/g, '<sup>$1</sup>');
    return s.replace(/([A-Za-zΑ-ω])bar(?![a-z])/g, '<span class="bar">$1</span>');
  }
  function plain(html) { return html.replace(/<span class="bar">([^<]*)<\/span>/g, '$1\u0305').replace(/<sup>(−?\d+)<\/sup>/g, '^$1').replace(/<sub>/g, '_').replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&'); }

  /* ---------- numbers as the Review prints them ---------- */
  function sup(n) { return '<sup>' + String(n).replace('-', '−') + '</sup>'; }
  function valueHTML(dv, p10, pct, unit) {
    var s = esc(String(dv == null ? '' : dv).trim());
    if (!s) return '';
    s = s.replace(/\s*\+-\s*/g, ' ± ');
    s = s.replace(/\s*\+\s*([\d.]+)\s*-\s*([\d.]+)/g, '<span class="pm"><sup>+$1</sup><sub>−$2</sub></span>');
    var own = /^([^E]*?)\s*E\s*([+-]?\d+)\s*$/.exec(s);
    if (own && p10 && !pct) { s = own[1]; p10 += parseInt(own[2], 10); }
    s = s.replace(/\s*E\s*([+-]?\d+)/g, function (m, e) { return ' × 10' + sup(parseInt(e, 10)); });
    s = s.replace(/&lt;/g, '&lt; ').replace(/&gt;/g, '&gt; ').replace(/(^|[\s(])-(?=[\d.])/g, '$1−').replace(/~/g, '≈ ');
    var compound = /[±]|class="pm"| to /.test(s) && !/^\(.*\)( × 10<sup>[^<]*<\/sup>)?$/.test(s);
    if (pct) s = (compound ? '(' + s + ')' : s) + '%';
    else if (p10) s = (compound ? '(' + s + ')' : s) + ' × 10' + sup(p10);
    if (unit) s += ' ' + unitHTML(unit);
    return s.replace(/\s+/g, ' ');
  }
  function unitHTML(u) {
    if (!u) return '';
    return esc(u).replace(/\*\*\(?(-?[\d\/]+)\)?/g, function (m, p) { return sup(p); }).replace(/\bmu\b/g, 'μ').replace(/^Mev$/, 'MeV').replace(/^years$/, 'yr').replace(/^degree$/, '°');
  }
  /* the number a printed text stands for: its first number, its own exponent, the stored power of ten */
  function said(dv, p10, pct) {
    var s = String(dv == null ? '' : dv).replace(/^[\s<>~=]+/, ''), own = 0, t = /\)?\s*E\s*([+-]?\d+)\s*$/i.exec(s);
    if (t) { own = parseInt(t[1], 10); s = s.slice(0, t.index); }
    var m = /-?\d*\.?\d+/.exec(s.replace(/^\(/, ''));
    return m ? parseFloat(m[0]) * Math.pow(10, own + (pct ? -2 : (p10 || 0))) : null;
  }
  /* how many powers of ten lie between a stored number and its own printed text; 0 when they agree */
  function textOff(o) {
    if (o.v == null || o.v === 0 || !o.dv || o.lt === 'R') return 0;
    var x = said(o.dv, o.p10, o.pct);
    if (!x) return 0;
    var d = Math.log10(Math.abs(o.v / x)), k = Math.round(d);
    return k !== 0 && Math.abs(d - k) < 0.05 ? k : 0;
  }
  function num(x, sig) {
    if (x == null || !isFinite(x)) return '';
    if (x === 0) return '0';
    var a = Math.abs(x), s;
    if (a >= 1e5 || a < 1e-3) {
      var e = Math.floor(Math.log10(a)), m = x / Math.pow(10, e);
      s = parseFloat(m.toPrecision(sig || 3));
      if (Math.abs(s) >= 10) { s /= 10; e += 1; }
      return String(s).replace('-', '−') + ' × 10' + sup(e);
    }
    return String(parseFloat(x.toPrecision(sig || 3))).replace('-', '−');
  }

  /* ---------- the engine ---------- */
  function make(index) {
    var EDS = index.editions, LAST = EDS.length - 1;
    var nodes = index.nodes.map(function (r, i) {
      return { i: i, id: r[0], parent: r[1], desc: r[2], dtype: r[3], flags: r[4], ne: r[5], e0: r[6], nm: r[7], kids: [] };
    });
    var byId = {};
    nodes.forEach(function (n) { byId[n.id] = n; if (n.parent >= 0) nodes[n.parent].kids.push(n.i); });
    nodes.forEach(function (n) {
      var r = n; while (r.parent >= 0) r = nodes[r.parent];
      n.root = r.i;
    });
    function html(n) { return n._h || (n._h = pretty(n.desc)); }
    function text(n) { return n._t || (n._t = plain(html(n))); }
    function rootOf(n) { return nodes[n.root]; }
    /* a name that says whose property it is */
    function fullName(n) {
      var r = rootOf(n), h = html(n);
      if (n === r) return h;
      if (/^CHARGED ONLY|^NEUTRAL ONLY|^MIXED|MODES?$/i.test(n.desc) || n.desc.length < 4) {
        var p = nodes[n.parent];
        return (p !== r ? html(p) + ': ' : html(r) + ': ') + h;
      }
      return h;
    }

    /* ---- one identifier's rows, edition by edition ---- */
    function rowsByEdition(q) {
      var per = [];
      (q.d || []).forEach(function (r, k) {
        var o = { vt: r[1], s: r[2], lt: r[3], v: r[4], ep: r[5], en: r[6], sf: r[7] || 0, unit: r[8], dv: r[9], p10: r[10], pct: r[11], cl: r[12], comment: r[13], k: k };
        r[0].forEach(function (sp) {
          for (var e = sp[0]; e <= sp[1]; e++) (per[e] || (per[e] = [])).push({ place: sp[2], row: o });
        });
      });
      per.forEach(function (a) { a.sort(function (x, y) { return x.place - y.place; }); });
      return per;
    }
    function isValue(p) { return p.v != null && !p.lt && p.ep > 0 && p.en > 0; }

    function buildSeries(q) {
      var per = rowsByEdition(q), list = [];
      function alike(a, b) {           // shared words of two comments, 0 to 1
        if (a === b) return 1;
        if (!a || !b) return 0.5;
        var A = a.toLowerCase().split(/\W+/), B = b.toLowerCase().split(/\W+/), n = 0;
        A.forEach(function (w) { if (B.indexOf(w) >= 0) n++; });
        return n / (A.length + B.length - n);
      }
      function dist(r, S) {
        var last = S.pts[S.pts.length - 1];
        if (last.row === r) return -1;
        var d = last.v != null && r.v != null ? Math.abs(r.v - last.v) / (Math.abs(last.v) + Math.abs(r.v) + 1e-300) : 0.5;
        return d + 0.05 * (1 - alike(r.comment, last.comment)) + (FAMILY[r.vt] === FAMILY[last.vt] ? 0 : 0.0002);
      }
      per.forEach(function (rows, e) {
        // rows of one edition go to the series they continue best, the closest pair first
        var pairs = [], taken = {}, placed = {};
        rows.forEach(function (x, ri) {
          var r = x.row; x.key = r.s ? 'summary' : FAMILY[r.vt] === 'fit' ? 'listings fit' : 'listings';
          list.forEach(function (S, si) { if (S.key === x.key) pairs.push([dist(r, S), ri, si]); });
        });
        pairs.sort(function (a, b) { return a[0] - b[0] || a[1] - b[1]; });
        pairs.forEach(function (p) { if (placed[p[1]] == null && !taken[p[2]]) { placed[p[1]] = p[2]; taken[p[2]] = 1; } });
        rows.forEach(function (x, ri) {
          var r = x.row, best = placed[ri];
          if (best == null) { best = list.length; list.push({ key: x.key, s: r.s, pts: [] }); }
          list[best].pts.push({ e: e, year: EDS[e], row: r, v: r.v, ep: r.ep, en: r.en, lt: r.lt, vt: r.vt, sf: r.sf, unit: r.unit, dv: r.dv, p10: r.p10, pct: r.pct, cl: r.cl, comment: r.comment, f: 1 });
        });
      });
      list.forEach(finish);
      list.sort(function (a, b) { return rank(b) - rank(a); });
      return list;
    }
    function rank(S) {
      var last = S.pts[S.pts.length - 1];
      return (last.e === LAST ? 1000 : 0) + (S.s ? 400 : 0) + (S.pts.some(isValue) ? 200 : S.pts.some(function (p) { return p.v != null; }) ? 100 : 0) + S.pts.length;
    }
    /* units into the latest one; stored powers of ten undone; breaks marked */
    function finish(S) {
      var P = S.pts, n = P.length, i;
      S.unit = P[n - 1].unit; S.notes = [];
      var f = 1;
      for (i = n - 1; i >= 0; i--) {
        var p = P[i];
        var uf = unitFactor(p.unit, S.unit);
        if (i < n - 1) {
          var q = P[i + 1];
          if (isValue(p) && isValue(q) && p.row !== q.row) {
            var a = p.v * uf * f, r = q.vv / a, k = Math.round(Math.log10(Math.abs(r)));
            if (r > 0 && k !== 0 && Math.abs(Math.log10(r) - k) < 0.03) {
              var er = (q.epp / (p.ep * uf * f)) / Math.pow(10, k);
              if (er > 1 / 3 && er < 3) { f *= Math.pow(10, k); S.notes.push({ kind: 'scale', before: q.year, k: k }); }
            }
          }
        }
        p.f = uf * f;
        p.vv = p.v == null ? null : p.v * p.f;
        p.epp = p.ep == null ? null : p.ep * p.f;
        p.enn = p.en == null ? null : p.en * p.f;
        if (uf !== 1 && !S.notes.some(function (x) { return x.kind === 'unit' && x.from === p.unit; })) S.notes.push({ kind: 'unit', from: p.unit, to: S.unit });
      }
      for (i = 1; i < n; i++) {
        var o = P[i - 1], c = P[i];
        c.changed = o.row !== c.row && !(o.vv === c.vv && o.epp === c.epp && o.enn === c.enn && o.lt === c.lt && o.dv === c.dv);
        if (isValue(o) && isValue(c) && c.changed) {
          c.pull = pull(o, c);
          var back = (o.vv - c.vv) / (o.vv > c.vv ? c.epp : c.enn);
          // not a new result: both error bars exclude the other value by far, or the value left
          // its old error bar far behind while its own error grew several times
          var grew = Math.min(c.epp, c.enn) / Math.max(o.epp, o.enn);
          if ((Math.abs(c.pull) > 20 && Math.abs(back) > 20) || (Math.abs(c.pull) > 8 && grew > 5)) c.brk = true;
        }
      }
      if (n) P[0].changed = true;
      S.hasBreak = P.some(function (p) { return p.brk; });
      S.limit = !P.some(isValue);
    }
    /* how many of the old error bars the new value lies away */
    function pull(o, c) {
      var d = c.vv - o.vv;
      return d / (d > 0 ? o.epp : o.enn);
    }

    function measurements(q, chunk, S) {
      var unit = S ? S.unit : '';
      return (q.m || []).map(function (r, k) {
        var ref = chunk.refs[r[0]], f = unitFactor(r[6], unit);
        return { k: k, ref: String(ref[0]).trim(), year: ref[1], journal: ref[2], doi: ref[3], inspire: ref[4], title: ref[5],
          tecn: r[1], comment: r[2], dv: r[3], p10: r[4], pct: r[5], unit: r[6], lt: r[7], used: r[8] || 0,
          v: r[9], ep: r[10], en: r[11], cl: r[12] || 0, charge: r[13] || '', evts: r[14] || '', col: r[15] || '', extra: r[16] || [],
          vv: r[9] == null ? null : r[9] * f, epp: r[10] == null ? null : r[10] * f, enn: r[11] == null ? null : r[11] * f };
      });
    }

    /* the measurements behind the latest value, as the Review draws them in an ideogram: one Gaussian
       each, its area in proportion to 1/error, and each one's distance from the book's value */
    function ideogram(Q, S) {
      var book = S && S.pts[S.pts.length - 1];
      if (!book || book.e !== LAST || !isValue(book)) return null;
      // an entry that prints several values in one edition ("normal ordering", "inverted ordering") lists their
      // measurements together: one whose comment names another value's word and none of this one's is left out
      var words = function (c) { return (c || '').toLowerCase().split(/[^a-z]+/).filter(function (w) { return w.length > 3; }); };
      var sibs = Q.series.filter(function (x) { return x !== S && x.key === S.key && x.pts[x.pts.length - 1].e === LAST; });
      var mine = words(book.comment), theirs = [], left = 0;
      sibs.forEach(function (x) { words(x.pts[x.pts.length - 1].comment).forEach(function (w) { if (mine.indexOf(w) < 0) theirs.push(w); }); });
      var own = mine.filter(function (w) { return !sibs.some(function (x) { return words(x.pts[x.pts.length - 1].comment).indexOf(w) >= 0; }); });
      var rows = Q.meas.filter(function (m) {
        if (!(m.used && !m.lt && m.vv != null && m.epp > 0 && m.enn > 0)) return false;
        var cw = words(m.comment);
        if (cw.some(function (w) { return theirs.indexOf(w) >= 0; }) && !cw.some(function (w) { return own.indexOf(w) >= 0; })) { left++; return false; }
        return true;
      }).map(function (m) {
        return { m: m, x: m.vv, sp: m.epp, sm: m.enn, z: (m.vv - book.vv) / (m.vv > book.vv ? m.enn : m.epp) };
      });
      if (rows.length < 2) return null;
      var chi2 = 0;
      rows.forEach(function (r) { chi2 += r.z * r.z; });
      return { book: book, rows: rows, chi2: chi2, s: Math.sqrt(chi2 / (rows.length - 1)), sibs: sibs.length, left: left,
        curve: function (x) {
          var y = 0;
          rows.forEach(function (r) { var a = (r.sp + r.sm) / 2, t = (x - r.x) / (x > r.x ? r.sp : r.sm); y += Math.exp(-t * t / 2) / (a * a); });
          return y;
        } };
    }

    /* everything the page shows for one identifier */
    function quantity(id, chunk) {
      var n = byId[id], q = chunk.q[id] || {};
      var series = buildSeries(q), main = series[0] || null, own = measurements(q, chunk, main), blocks = [];
      // a decay mode's measurements live in the blocks it maps to
      (q.map || []).forEach(function (t) {
        var tq = chunk.q[t], tn = byId[t];
        if (!tq || !tn) return;
        blocks.push({ node: tn, meas: measurements(tq, chunk, main), total: /\/Γ\(total\)\s*$/.test(text(tn)) });
      });
      var direct = blocks.filter(function (b) { return b.total; })[0];
      return { node: n, series: series, main: main, meas: own.length ? own : (direct ? direct.meas : []), measFrom: own.length ? n : (direct ? direct.node : null),
        blocks: blocks, notes: q.t || [] };
    }

    /* ---- find ---- */
    var hay = null;
    function search(query, limit) {
      if (!hay) hay = nodes.map(function (n) {
        var r = rootOf(n);
        return (text(n) + ' ' + (n !== r ? text(r) + ' ' : '') + n.desc + ' ' + aliases(n)).toLowerCase().replace(/[_^]/g, '');
      });
      var words = query.toLowerCase().replace(/->|-->|→/g, ' ').split(/\s+/).filter(Boolean);
      if (!words.length) return [];
      var exact = byId[query.trim()] || byId[query.trim().toUpperCase()];
      if (exact) return [exact];
      var out = [];
      for (var i = 0; i < nodes.length; i++) {
        var n = nodes[i];
        if (!n.ne && !n.nm) continue;
        var h = hay[i], ok = true, score = 0;
        for (var w = 0; w < words.length && ok; w++) {
          var at = h.indexOf(words[w]);
          if (at < 0) ok = false; else score += at === 0 || /[\s(]/.test(h[at - 1]) ? 3 : 1;
        }
        if (!ok) continue;
        score += Math.min(n.ne, 54) / 8 + Math.log(1 + n.nm) / 2 + (n.dtype === 'M' || n.dtype === 'T' || n.dtype === 'G' ? 2 : /^BF/.test(n.dtype) ? 1.5 : 0) - h.length / 60;
        out.push([score, n]);
      }
      out.sort(function (a, b) { return b[0] - a[0]; });
      return out.slice(0, limit || 40).map(function (x) { return x[1]; });
    }
    var ALIAS = [[/MEAN LIFE/, 'lifetime'], [/^n /, 'neutron'], [/^p /, 'proton'], [/\bnu\b|nubar/, 'neutrino'], [/\bmu\b/, 'muon'], [/\bpi[+0-]/, 'pion'], [/\bK[+0-]|K\(/, 'kaon'],
      [/\btau\b/, 'tau'], [/^e /, 'electron'], [/^t /, 'top'], [/^H /, 'higgs'], [/WIDTH/, 'width'], [/theta/, 'mixing angle'], [/Deltam/, 'mass splitting dm2'], [/gamma/, 'photon']];
    function aliases(n) { var s = ''; ALIAS.forEach(function (a) { if (a[0].test(n.desc)) s += ' ' + a[1]; }); return s; }

    /* ---- the report card: old error bars against the latest edition ---- */
    function reportCard(all /* function(cb(node, quantity)) */, years) {
      var cal = {}, jumps = [], counted = 0;
      years.forEach(function (y) { cal[y] = { year: y, n: 0, same: 0, w1: 0, w2: 0, w3: 0, over5: 0, broken: 0, hist: new Array(50).fill(0), out: 0 }; });
      all(function (n, Q) {
        var S = Q.main;
        if (!S || !S.s || S.limit) return;
        var P = S.pts, last = P[P.length - 1];
        if (P.some(isValue)) counted++;
        for (var i = 1; i < P.length; i++) {
          var c = P[i];
          if (c.pull != null && !c.brk && Math.abs(c.pull) >= 3) jumps.push({ id: n.id, from: P[i - 1].year, to: c.year, pull: c.pull });
        }
        if (last.e !== LAST || !isValue(last)) return;
        var blocked = false;
        for (i = P.length - 1; i >= 0; i--) {
          var p = P[i], c2 = cal[p.year];
          if (c2 && i < P.length - 1 && isValue(p)) {
            if (blocked) c2.broken++;
            else {
              var z = pull(p, last), a = Math.abs(z);
              c2.n++; if (z === 0) c2.same++;
              if (a <= 1) c2.w1++; if (a <= 2) c2.w2++; if (a <= 3) c2.w3++; if (a > 5) c2.over5++;
              var b = Math.floor((z + 5) / 0.2);
              if (b < 0 || b >= 50) c2.out++; else c2.hist[b]++;
            }
          }
          if (p.brk) blocked = true;
        }
      });
      jumps.sort(function (a, b) { return Math.abs(b.pull) - Math.abs(a.pull); });
      return { cal: cal, jumps: jumps, counted: counted };
    }

    return { editions: EDS, last: LAST, info: index.info, file: index.file, nodes: nodes, byId: byId, html: html, text: text, fullName: fullName, rootOf: rootOf,
      buildSeries: buildSeries, quantity: quantity, isValue: isValue, pull: pull, search: search, reportCard: reportCard, ideogram: ideogram, textOff: textOff,
      valueHTML: valueHTML, unitHTML: unitHTML, num: num, pretty: pretty, tidy: tidy, plain: plain, typeWords: TYPE_WORDS, unitFactor: unitFactor, esc: esc };
  }

  if (typeof module !== 'undefined' && module.exports) module.exports = make;
  else window.PDGH = make(window.PDG_INDEX);
})();
