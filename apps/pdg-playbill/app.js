/* Who measured the book: setting the bill. All numbers come from core.js. */
(function () {
  'use strict';
  var P = window.PLAY, B = P.B, K = B.book, THIS = B.info.edition;
  var $ = function (id) { return document.getElementById(id); };
  var S = { mode: 'year', year: 1968, act: null, field: null, timer: null };
  var FACES = ['Six Caps', 'Anton', 'Bevan', 'Rye', 'Holtwood One SC', 'Ultra'], MET = {};
  var INK = ['#1d1a16', '#c2351f', '#1d1a16'];
  var HISTORY = '../pdg-history/index.html#q=';
  var cx = document.createElement('canvas').getContext('2d');

  function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function int(n) { return Math.round(n).toLocaleString('en-US'); }
  function amount(w) { return S.mode === 'today' ? (w >= 100 ? int(w) : (Math.round(w * 10) / 10).toLocaleString('en-US')) : int(w); }
  function unit(w) { return S.mode === 'today' ? (w === 1 ? ' value' : ' values') : (w === 1 ? ' measurement' : ' measurements'); }

  /* ---- wood type: each face's cap height and each word's width, in ems ---- */
  function face(f) {
    if (!MET[f]) { cx.font = '200px "' + f + '"'; MET[f] = { cap: cx.measureText('H').actualBoundingBoxAscent / 200, w: {} }; }
    return MET[f];
  }
  function widthOf(f, s) {
    var m = face(f);
    if (m.w[s] == null) { cx.font = '200px "' + f + '"'; m.w[s] = cx.measureText(s).width / 200; }
    return m.w[s];
  }
  /* the face that fills a box with the least stretching, and how it is set there */
  function setIn(word, bw, bh) {
    var best = null;
    FACES.forEach(function (f) {
      var fs = bh / face(f).cap, natural = widthOf(f, word) * fs, k = bw / natural, d = Math.abs(Math.log(k));
      if (!best || d < best.d) best = { f: f, fs: fs, natural: natural, k: k, d: d };
    });
    var fs = best.fs, len = bw;
    if (best.k > 1.6) len = best.natural * 1.6;                       // a wide box: the word is not pulled further than this
    else if (best.k < 0.62) fs = best.fs * best.k / 0.62;             // a narrow box: smaller type, not thinner letters
    return { f: best.f, fs: fs, len: len, cap: face(best.f).cap * fs };
  }

  /* ---- the bill ---- */
  function renderBill() {
    var list = P.bill(S.mode, S.year, S.field), k = P.headliners(list), big = list.slice(0, k), rest = list.slice(k);
    var el = $('bill'), r = el.getBoundingClientRect(), W = Math.round(r.width), Ht = Math.round(r.height), py = P.yearly(S.field)[S.year];
    var inF = S.field == null ? '' : ' in ' + B.fields[S.field][1], sum = list.reduce(function (t, x) { return t + x.w; }, 0);
    $('field').hidden = S.field == null;
    $('field').textContent = S.field == null ? '' : B.fields[S.field][1] + ' only';
    $('date').innerHTML = '<span class="star">★</span>' + (S.mode === 'year' ? S.year : S.mode === 'all' ? P.y0 + ' – ' + P.y1 : 'Now showing') + '<span class="star">★</span>';
    $('count').innerHTML = S.mode === 'year' ? (py ? int(py.n) + (py.n === 1 ? ' measurement' : ' measurements') + inF + ' published in ' + S.year + (py.n === 1 ? ' is' : ' are') + ' still in the ' + THIS + ' Listings, under ' + py.acts + (py.acts === 1 ? ' code. ' : ' codes. ') + int(py.used) + ' of them ' + (py.used === 1 ? 'feeds' : 'feed') + ' a ' + THIS + ' average or fit.' : 'Nothing' + inF + ' published in ' + S.year + ' is still in the ' + THIS + ' Listings.')
      : S.mode === 'all' ? 'All ' + int(sum) + ' measurements by experiments' + inF + ' in the ' + THIS + ' Listings, under ' + list.length + ' codes.'
      : list.length ? int(sum) + ' values of the ' + THIS + ' Summary Tables' + inF + ', by the experiment that holds them. A value that rests on several measurements is shared among them by weight.'
      : 'No value with an error' + inF + ' in the ' + THIS + ' Summary Tables can be traced to an experiment’s measurement; what that field prints there are limits.';
    $('rule-of-size').textContent = 'The area of a name set in wood type is its share of the ' + (S.mode === 'today' ? 'values' : 'measurements') + ' among the names set large. Data: PDG ' + THIS + ', CC BY 4.0. Codes named from the PDG’s key of 2014. Not a PDG product.';
    if (!list.length || W < 40) { el.innerHTML = list.length ? '' : '<p class="dark">No performance</p>'; $('also').innerHTML = ''; return; }
    var cells = P.layout(big, W, Ht), gap = W < 420 ? 5 : 8, texts = '', caps = '', hits = '';
    cells.forEach(function (c) {
      var a = c.item.act, x = c.x + gap / 2, y = c.y + gap / 2, w = c.w - gap, h = c.h - gap;
      if (w < 6 || h < 6) return;
      var capFs = h >= 50 && w >= 96 ? Math.max(10.5, Math.min(15, h * 0.085)) : 0, bh = h - (capFs ? capFs + 7 : 0);
      var t = setIn(a.c, w, bh), tx = x + (w - t.len) / 2, ty = y + (bh + t.cap) / 2, on = S.act === a.c;
      texts += '<text x="' + tx.toFixed(1) + '" y="' + ty.toFixed(1) + '" font-family="\'' + t.f + '\'" font-size="' + t.fs.toFixed(1) + '" textLength="' + t.len.toFixed(1) + '" lengthAdjust="spacingAndGlyphs" fill="' + INK[a.kind] + '">' + esc(a.c) + '</text>';
      if (capFs) {
        var num = amount(c.item.w), room = Math.floor(w / (capFs * 0.5)) - num.length - 3, nm = a.name || 'not in the key';
        if (nm.length > room) nm = room > 8 ? nm.slice(0, room - 1).replace(/[\s,(–-]+$/, '') + '…' : '';
        caps += '<text x="' + (x + w / 2).toFixed(1) + '" y="' + (y + h - 2).toFixed(1) + '" text-anchor="middle" font-family="\'Zilla Slab\', Georgia, serif" font-size="' + capFs.toFixed(1) + '" fill="' + INK[0] + '">' + esc(nm) + (nm ? ' · ' : '') + num + '</text>';
      }
      hits += '<g class="act" role="button" tabindex="0" data-c="' + esc(a.c) + '" aria-pressed="' + on + '" aria-label="' + esc(a.c + (a.name ? ', ' + a.name : '') + ', ' + amount(c.item.w) + unit(c.item.w)) + '">' +
        '<title>' + esc(a.c + (a.name ? ': ' + a.name : '') + ' · ' + amount(c.item.w) + unit(c.item.w)) + '</title>' +
        '<rect class="hit" x="' + (x - 2).toFixed(1) + '" y="' + (y - 2).toFixed(1) + '" width="' + (w + 4).toFixed(1) + '" height="' + (h + 4).toFixed(1) + '" fill="transparent"' + (on ? ' stroke="#c2351f" stroke-width="3"' : '') + '/></g>';
    });
    el.innerHTML = '<svg viewBox="0 0 ' + W + ' ' + Ht + '" role="group" aria-label="The names set large"><g filter="url(#ink)" style="mix-blend-mode:multiply">' + texts + '</g>' + caps + hits + '</svg>';
    el.classList.remove('press'); void el.offsetWidth; el.classList.add('press');
    var shown = rest.slice(0, Math.max(4, Math.floor(2 * W / 80) - 2));   // two lines of them
    $('also').innerHTML = shown.length ? 'Also on the bill ' + shown.map(function (x) {
      return '<span class="star">★</span> <button type="button" data-c="' + esc(x.act.c) + '" aria-pressed="' + (S.act === x.act.c) + '" title="' + esc(x.act.name || 'not in the key') + '">' + esc(x.act.c) + ' <b>' + amount(x.w) + '</b></button> ';
    }).join('') + (rest.length > shown.length ? '<span class="star">★</span> and ' + (rest.length - shown.length) + ' more' : '') : '';
  }

  /* ---- the dial: what each year left in the Listings ---- */
  function renderBars() {
    var el = $('bars'), W = Math.round(el.getBoundingClientRect().width), Ht = 62, ys = P.years(), bw = W / ys.length, top = 0, o = '';
    var PY = P.yearly(S.field);
    ys.forEach(function (y) { if (PY[y] && PY[y].n > top) top = PY[y].n; });
    ys.forEach(function (y, i) {
      var p = PY[y], x = i * bw, base = Ht;
      if (y === S.year && S.mode === 'year') o += '<rect x="' + x.toFixed(1) + '" y="0" width="' + bw.toFixed(1) + '" height="' + Ht + '" fill="rgba(29,26,22,0.18)"/>';
      if (!p) return;
      [[p.kinds[0] + p.kinds[2], INK[0]], [p.kinds[1], INK[1]]].forEach(function (s) {
        var h = s[0] / top * (Ht - 16);
        if (h > 0) { base -= h; o += '<rect x="' + (x + 0.6).toFixed(1) + '" y="' + base.toFixed(1) + '" width="' + Math.max(1, bw - 1.2).toFixed(1) + '" height="' + h.toFixed(1) + '" fill="' + s[1] + '"/>'; }
      });
    });
    for (var d = Math.ceil(P.y0 / 10) * 10; d <= P.y1; d += 10) o += '<text x="' + ((d - P.y0 + 0.5) * bw).toFixed(1) + '" y="10" text-anchor="middle" font-family="Anton, sans-serif" font-size="10.5" fill="#5a4a1c">' + d + '</text>';
    el.innerHTML = '<svg viewBox="0 0 ' + W + ' ' + Ht + '" aria-hidden="true">' + o + '</svg>';
    var r = $('r-year');
    r.value = S.year;
    r.setAttribute('aria-valuetext', S.year + (PY[S.year] ? ', ' + PY[S.year].n + ' measurements' : ', nothing listed'));
    $('o-year').textContent = S.mode === 'year' ? S.year : S.mode === 'all' ? 'all years' : THIS + ' values';
  }

  /* ---- the handbill ---- */
  function qLink(qi, extra) {
    var q = B.q[qi];
    return '<a href="' + HISTORY + encodeURIComponent(q[0]) + (extra || '') + '">' + q[1] + '</a> <span class="of">' + B.roots[q[2]] + '</span>';
  }
  function spark(a) {                  // an act's measurements by year, over its own years only
    var W = 360, Ht = 58, a0 = a.y0, a1 = a.y1;
    while (a1 - a0 < 9) { if (a1 < P.y1) a1++; if (a1 - a0 < 9 && a0 > P.y0) a0--; }   // never fewer than ten years across
    var n = a1 - a0 + 1, bw = W / n, top = 0, o = '', step = n > 40 ? 10 : n > 16 ? 5 : 2;
    a.by.forEach(function (r) { if (r[1] > top) top = r[1]; });
    a.by.forEach(function (r) {
      var x = (r[0] - a0) * bw, h = r[1] / top * (Ht - 12), hu = r[2] / top * (Ht - 12), w = Math.max(1.5, bw - 1.5);
      o += '<rect x="' + (x + 0.75).toFixed(1) + '" y="' + (Ht - 10 - h).toFixed(1) + '" width="' + w.toFixed(1) + '" height="' + h.toFixed(1) + '" fill="rgba(29,26,22,0.3)"/>' +
        '<rect x="' + (x + 0.75).toFixed(1) + '" y="' + (Ht - 10 - hu).toFixed(1) + '" width="' + w.toFixed(1) + '" height="' + hu.toFixed(1) + '" fill="' + INK[a.kind] + '"/>';
    });
    o += '<path d="M0 ' + (Ht - 10) + 'H' + W + '" stroke="#1d1a16" stroke-width="1"/>';
    for (var d = Math.ceil(a0 / step) * step; d <= a1; d += step) o += '<text x="' + ((d - a0 + 0.5) * bw).toFixed(1) + '" y="' + Ht + '" text-anchor="middle" font-family="Anton, sans-serif" font-size="9.5" fill="#5a4a1c">' + d + '</text>';
    return '<svg class="spark" viewBox="0 0 ' + W + ' ' + Ht + '" role="img" aria-label="Measurements by year of publication, ' + a.y0 + ' to ' + a.y1 + '">' + o + '</svg>';
  }
  function renderStub() {
    var a = S.act && P.byCode[S.act], h;
    if (!a) {
      h = '<h2 class="plain">The small print</h2>' +
        '<p>The size of a name is a count. Drag the year and the bill is set again from what that year published; “today’s values” sets it by who holds the numbers the book prints now. Press a name for its stub.</p>' +
        '<h3>What is counted</h3>' +
        '<p>A measurement here is one row of the Listings: one number from one paper under one quantity. A paper often gives many, so a count is of numbers, not of papers.</p>' +
        '<p>The ' + THIS + ' Listings hold ' + int(B.total) + ' such rows. ' + int(B.coded) + ' carry a technique code, ' + B.codes + ' codes in all. <b>Only experiments’ own measurements are on the bills:</b> ' + int(B.shown) + ' rows under ' + P.acts.length + ' codes. The PDG’s own key (' + B.info.keyDate.replace(/^.*?(\d{4})$/, '$1') + ') names ' + B.keyed + ' of those codes, which cover ' + int(B.keyedMeas) + ' rows; the ' + (P.acts.length - B.keyed) + ' newer codes are printed as they stand, with no name guessed.</p>' +
        '<h3>Left off every bill</h3>' +
        '<p>' + int(B.offMeas) + ' rows under ' + B.off.length + ' codes that are not an experiment’s own measurement: analyses of other people’s data, reviews, fits, theory, lattice calculations, and bounds drawn from astronomy and cosmology.</p><p class="fine">' +
        B.off.map(function (o) { return '<b>' + esc(o[0]) + '</b> ' + int(o[2]) + (o[1] ? ' (' + esc(o[1].charAt(0).toLowerCase() + o[1].slice(1)) + ')' : ' (not in the key; its two papers are Laurent-Pietarinen analyses)'); }).join(' · ') + '</p>' +
        '<h3>The fields of physics</h3>' +
        '<p>A bill can be set for one field. A field is a set of the Review’s sections, grouped by this page:</p><p class="fine">' +
        B.fields.map(function (f, i) { var t = P.bill('all', 0, i); return '<b>' + esc(f[0]) + '</b> ' + int(t.reduce(function (z, x) { return z + x.w; }, 0)) + ' rows (' + esc(f[2]) + ')'; }).join(' · ') + '</p>' +
        '<p>Only measurements still listed in ' + THIS + ' are in the file. What an earlier edition dropped is on no bill, so an early year shows what survives of it.</p>' +
        '<h3>Who holds today’s values</h3>' +
        '<p>' + int(K.values) + ' values in the ' + THIS + ' Summary Tables carry an error. <b>' + int(K.single) + ' rest on one listed measurement alone.</b> ' + int(K.several) + ' rest on several and are shared here by the weight 1/error² of a plain average; the Review’s fits and correlations are not redone. ' + int(K.untraced) + ' cannot be traced to listed measurements this way and are on no bill.</p>' +
        '<p>Of the ' + int(K.traced) + ' traced values, ' + int(K.off) + ' are held by rows left off the bills (partial-wave analyses hold most of them) and ' + int(K.uncoded) + ' by rows with no code. The bill shows the other <b>' + int(K.onBill) + '</b>.</p>' +
        '<p>The median year of that weight is ' + K.median + '. ' + int(K.before[1980]) + ' values’ worth was published before 1980, ' + int(K.before[2000]) + ' before 2000.</p>' +
        '<h3>The oldest papers still holding more than half of a value</h3><ol>' +
        B.oldest.map(function (o) { return '<li><span class="pc">' + Math.round(o[4] * 100) + '%</span><span>' + qLink(o[1], '&v=ideogram') + '<small>' + esc(o[3]) + ' · <button type="button" data-c="' + esc(o[2]) + '"><u>' + esc(o[2]) + '</u></button></small></span></li>'; }).join('') + '</ol>' +
        '<h3>Source</h3><p class="fine">' + B.info.citation + '. Data file ' + esc(B.info.file) + ', released ' + esc(B.info.release) + ', licence ' + esc(B.info.license) + '. Technique codes are named from the PDG’s own list at pdg.lbl.gov/rpp/encoders/technique.txt, report of ' + esc(B.info.keyDate) + '. Which codes count as experiments, and the two inks, are this page’s reading of that list. Each quantity links to its history in <a href="../pdg-history/index.html">the companion piece</a>. This page is not a PDG product.</p>';
    } else {
      var rankN = a.i + 1, rankH = P.acts.filter(function (x) { return x.hold > a.hold; }).length + 1, peak = a.by.reduce(function (m, r) { return r[1] > m[1] ? r : m; }, a.by[0]);
      var inField = S.field == null ? null : a.f[S.field] || { n: 0, hold: 0, at: {} }, at = (inField || a).at[S.year];
      h = '<h2 class="k' + a.kind + '">' + esc(a.c) + '</h2>' +
        '<p class="nm">' + (a.name ? esc(a.name) : 'Not in the PDG’s key of 2014') + '</p><p class="kd">' + P.kinds[a.kind] + (a.kind === 2 ? '; the page does not guess its name' : '') + '</p>' +
        spark(a) + '<p class="legend">Measurements by year of publication, ' + (a.y0 === a.y1 ? a.y0 : a.y0 + ' to ' + a.y1) + '. Solid: used for a ' + THIS + ' average or fit.</p>' +
        '<dl><dt>' + int(a.n) + '</dt><dd>' + (a.n === 1 ? 'measurement' : 'measurements') + ' in the ' + THIS + ' Listings, from ' + int(a.papers) + (a.papers === 1 ? ' paper' : ' papers') + ' (no. ' + rankN + ' of ' + P.acts.length + ')</dd>' +
        '<dt>' + int(a.used) + '</dt><dd>of them used for a ' + THIS + ' average or fit</dd>' +
        '<dt>' + (a.hold >= 100 ? int(a.hold) : Math.round(a.hold * 10) / 10) + '</dt><dd>Summary Table values held today' + (a.hold > 0 ? ' (no. ' + rankH + '), ' + int(a.solo) + ' of them alone' : '') + '</dd>' +
        (inField ? '<dt>' + int(inField.n) + '</dt><dd>of its measurements are in ' + esc(B.fields[S.field][1]) + ', holding ' + (Math.round(inField.hold * 10) / 10) + ' values there</dd>' : '') +
        (S.mode === 'year' ? '<dt>' + (at ? at[1] : 0) + '</dt><dd>published in ' + S.year + (inField ? ' in that field' : '') + '</dd>' : '') + '</dl>' +
        '<div class="row"><button type="button" class="go" data-year="' + peak[0] + '">its biggest year, ' + peak[0] + '</button><button type="button" class="go" data-c="">the small print</button></div>' +
        '<h3>What it measured most</h3><p>' + a.roots.map(function (r) { return B.roots[r[0]] + ' <span class="of">' + r[1] + '</span>'; }).join(' · ') + '</p>' +
        (a.top.length ? '<h3>Its largest holdings today</h3><ol>' + a.top.map(function (t) { return '<li><span class="pc">' + Math.round(t[1] * 100) + '%</span><span>' + qLink(t[0], '&v=ideogram') + '<small>' + esc(t[3]) + '</small></span></li>'; }).join('') + '</ol>' : '<p class="fine">It holds no Summary Table value that could be traced.</p>');
    }
    $('stub').innerHTML = h;
  }

  /* ---- state ---- */
  function render() { renderBill(); renderBars(); renderStub(); save(); }
  function setMode(m) { S.mode = m; var r = document.querySelector('input[name="bill"][value="' + m + '"]'); if (r) r.checked = true; }
  function setYear(y, quiet) { S.year = Math.max(P.y0, Math.min(P.y1, y)); setMode('year'); if (!quiet) render(); }
  function setAct(c) { S.act = c && P.byCode[c] ? c : null; renderBill(); renderStub(); save(); }
  function stop() { if (S.timer) { clearTimeout(S.timer); S.timer = null; } $('b-play').textContent = '▶ run the years'; }
  function play() {
    if (S.timer) { stop(); return; }
    $('b-play').textContent = '❚❚ hold';
    if (S.mode !== 'year' || S.year >= P.y1) setYear(P.y0);
    (function tick() {
      S.timer = setTimeout(function () {
        var y = S.year + 1;
        while (y < P.y1 && !P.perYear[y]) y++;
        setYear(y);
        if (y >= P.y1) stop(); else tick();
      }, 700);
    })();
  }
  function save() {
    var h = '#b=' + S.mode + (S.mode === 'year' ? '&y=' + S.year : '') + (S.field != null ? '&f=' + S.field : '') + (S.act ? '&a=' + encodeURIComponent(S.act) : '');
    if (location.hash !== h) history.replaceState(null, '', h);
  }
  function load() {
    var o = {};
    location.hash.replace(/^#/, '').split('&').forEach(function (kv) { var p = kv.split('='); if (p[0]) o[p[0]] = decodeURIComponent(p[1] || ''); });
    if (o.b === 'all' || o.b === 'today' || o.b === 'year') setMode(o.b);
    if (+o.y >= P.y0 && +o.y <= P.y1) S.year = +o.y;
    S.act = o.a && P.byCode[o.a] ? o.a : null;
    S.field = o.f != null && B.fields[+o.f] ? +o.f : null;
  }

  function init() {
    var r = $('r-year');
    r.min = P.y0; r.max = P.y1;
    load();
    $('fields').insertAdjacentHTML('beforeend', [['all physics']].concat(B.fields).map(function (f, i) {
      return '<label><input type="radio" name="field" value="' + (i ? i - 1 : '') + '"' + ((i ? i - 1 : null) === S.field ? ' checked' : '') + '><span>' + esc(f[0]) + '</span></label>';
    }).join(''));
    Array.prototype.forEach.call(document.querySelectorAll('#fields input'), function (el) { el.addEventListener('change', function () { stop(); S.field = el.value === '' ? null : +el.value; render(); }); });
    r.addEventListener('input', function () { stop(); setYear(+r.value); });
    $('b-play').addEventListener('click', play);
    Array.prototype.forEach.call(document.querySelectorAll('input[name="bill"]'), function (el) { el.addEventListener('change', function () { stop(); S.mode = el.value; render(); }); });
    $('bars').addEventListener('click', function (ev) {
      var b = $('bars').getBoundingClientRect(), ys = P.years();
      stop(); setYear(ys[Math.max(0, Math.min(ys.length - 1, Math.floor((ev.clientX - b.left) / b.width * ys.length)))]);
    });
    document.addEventListener('click', function (ev) {
      var g = ev.target.closest('[data-c]');
      if (g) { setAct(g.dataset.c === S.act && g.closest('#bill, #also') ? null : g.dataset.c); return; }
      g = ev.target.closest('[data-year]');
      if (g) { stop(); setYear(+g.dataset.year); }
    });
    $('bill').addEventListener('keydown', function (ev) {
      var g = ev.target.closest('.act');
      if (g && (ev.key === 'Enter' || ev.key === ' ')) { ev.preventDefault(); setAct(g.dataset.c === S.act ? null : g.dataset.c); var again = $('bill').querySelector('.act[data-c="' + g.dataset.c + '"]'); if (again) again.focus(); }
    });
    // find an act: a list of matches under the box, worked with the arrow keys
    var q = $('q'), hits = $('hits'), found = [], active = -1;
    function showHits() {
      found = q.value.trim() ? P.find(q.value).slice(0, 9) : [];
      active = found.length ? 0 : -1;
      hits.innerHTML = found.map(function (a, i) {
        return '<li role="option" id="hit-' + i + '" data-i="' + i + '" aria-selected="' + (i === active) + '"><span class="cd k' + a.kind + '">' + esc(a.c) + '</span><span class="nm">' + esc(a.name || 'not in the PDG’s key') + '</span><span class="ct">' + int(a.n) + '</span></li>';
      }).join('') || (q.value.trim() ? '<li class="none" role="option" aria-disabled="true">No act by that code or name</li>' : '');
      hits.hidden = !q.value.trim();
      q.setAttribute('aria-expanded', hits.hidden ? 'false' : 'true');
      if (active >= 0) q.setAttribute('aria-activedescendant', 'hit-0'); else q.removeAttribute('aria-activedescendant');
    }
    function moveHit(d) {
      if (!found.length) return;
      active = (active + d + found.length) % found.length;
      Array.prototype.forEach.call(hits.children, function (li, i) { li.setAttribute('aria-selected', i === active ? 'true' : 'false'); if (i === active) li.scrollIntoView({ block: 'nearest' }); });
      q.setAttribute('aria-activedescendant', 'hit-' + active);
    }
    function closeHits() { hits.hidden = true; q.setAttribute('aria-expanded', 'false'); q.removeAttribute('aria-activedescendant'); }
    function pick(i) { var a = found[i]; if (!a) return; q.value = a.c; closeHits(); setAct(a.c); }
    q.addEventListener('input', showHits);
    q.addEventListener('focus', function () { if (q.value.trim()) showHits(); });
    q.addEventListener('blur', closeHits);
    q.addEventListener('keydown', function (ev) {
      if (ev.key === 'ArrowDown') { if (hits.hidden) showHits(); else moveHit(1); ev.preventDefault(); }
      else if (ev.key === 'ArrowUp') { moveHit(-1); ev.preventDefault(); }
      else if (ev.key === 'Enter') { if (hits.hidden) showHits(); pick(Math.max(0, active)); }
      else if (ev.key === 'Escape') closeHits();
    });
    hits.addEventListener('pointerdown', function (ev) { ev.preventDefault(); var li = ev.target.closest('li[data-i]'); if (li) pick(+li.dataset.i); });
    document.addEventListener('keydown', function (ev) {
      if (ev.target.closest('input, button, .act')) return;
      if (ev.key === 'ArrowLeft') { stop(); setYear(S.year - 1); } else if (ev.key === 'ArrowRight') { stop(); setYear(S.year + 1); }
    });
    var rt = null;
    new ResizeObserver(function () { clearTimeout(rt); rt = setTimeout(function () { renderBill(); renderBars(); }, 60); }).observe($('bill'));
    // the title lockup, where the browser does not fit text by itself
    if (!(window.CSS && CSS.supports('text-fit', 'grow per-line-all'))) {
      var lockup = $('lockup'), fit = function () {
        var lines = Array.prototype.slice.call(lockup.children);
        lines.forEach(function (l) { l.style.removeProperty('--text-fit-scale'); });
        var scales = lines.map(function (l) { return lockup.clientWidth / l.offsetWidth; });
        lines.forEach(function (l, i) { l.style.setProperty('--text-fit-scale', scales[i]); });
      };
      new ResizeObserver(fit).observe(lockup);
      if (document.fonts) document.fonts.ready.then(fit);
    }
    // wood type has to be measured in its own faces: set the bill once they are in
    var faces = document.fonts ? Promise.all(FACES.map(function (f) { return document.fonts.load('40px "' + f + '"', 'HBC019'); })) : Promise.resolve();
    faces.then(function () { MET = {}; render(); }, function () { MET = {}; render(); });
  }

  window.PLAYBILL = { S: S, setYear: setYear, setAct: setAct, setMode: function (m) { setMode(m); render(); } };
  init();
})();
