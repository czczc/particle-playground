/* Who measured the book: the numbers behind the playbill. No drawing, no DOM.
   Browser: window.PLAY = make(window.BILL).  Node: module.exports = make. */
(function () {
  'use strict';
  var KINDS = ['a named detector or collaboration', 'a kind of apparatus', 'a code newer than the PDG’s key'];

  function make(B) {
    var acts = B.acts.map(function (a, i) {
      return { i: i, c: a[0], name: a[1], kind: a[2], n: a[3], used: a[4], papers: a[5], hold: a[6], solo: a[7], by: a[8], roots: a[9], top: a[10], byf: a[11] || [], y0: a[8][0][0], y1: a[8][a[8].length - 1][0] };
    });
    var byCode = {}, perYear = {}, perYearF = [], y0 = 9999, y1 = 0;
    acts.forEach(function (a) {
      byCode[a.c] = a;
      a.at = {};
      a.f = [];                        // the same counts inside one field of physics
      a.byf.forEach(function (r) {
        var o = a.f[r[0]] || (a.f[r[0]] = { n: 0, used: 0, hold: 0, at: {} });
        o.n += r[2]; o.used += r[3]; o.hold += r[4]; o.at[r[1]] = [r[1], r[2], r[3], r[4]];
        var py = perYearF[r[0]] || (perYearF[r[0]] = {}), p = py[r[1]] || (py[r[1]] = { n: 0, used: 0, acts: 0, kinds: [0, 0, 0] });
        p.n += r[2]; p.used += r[3]; p.kinds[a.kind] += r[2];
        if (r[2]) p.acts++;
      });
      a.by.forEach(function (r) {
        a.at[r[0]] = r;
        var p = perYear[r[0]] || (perYear[r[0]] = { n: 0, used: 0, acts: 0, kinds: [0, 0, 0] });
        p.n += r[1]; p.used += r[2]; p.acts++; p.kinds[a.kind] += r[1];
        if (r[0] < y0) y0 = r[0];
        if (r[0] > y1) y1 = r[0];
      });
    });

    /* the counts of each year, for all of physics (field null) or one field */
    function yearly(field) { return field == null ? perYear : perYearF[field] || {}; }
    /* one bill: who is on it and with how much, largest first.
       'year': measurements published that year; 'all': every measurement; 'today': Summary Table values held.
       With a field, only what lies in that field's sections of the Review. */
    function bill(mode, year, field) {
      var out = [];
      acts.forEach(function (a) {
        var s = field == null ? a : a.f[field] || { n: 0, hold: 0, at: {} };
        var w = mode === 'today' ? s.hold : mode === 'all' ? s.n : (s.at[year] ? s.at[year][1] : 0);
        if (w > 0) out.push({ act: a, w: w });
      });
      out.sort(function (p, q) { return q.w - p.w || (p.act.c < q.act.c ? -1 : 1); });
      return out;
    }
    /* which names are set large: at least 1.1% of the bill each, 28 at most, never fewer than three if there are three */
    function headliners(list) {
      var total = list.reduce(function (s, x) { return s + x.w; }, 0), k = 0;
      while (k < list.length && k < 28 && (k < 3 || list[k].w / total >= 0.011)) k++;
      return k;
    }
    /* rows of blocks filling W x H with every block's area in proportion to its weight.
       A row takes the number of names (1 to 6) that leaves its blocks closest to the shape of their lettering. */
    function layout(items, W, H) {
      var total = items.reduce(function (s, x) { return s + x.w; }, 0), out = [], i = 0, y = 0;
      while (i < items.length) {
        var best = null;
        for (var k = 1; k <= 6 && i + k <= items.length; k++) {
          var rw = 0, j, cost = 0;
          for (j = 0; j < k; j++) rw += items[i + j].w;
          var h = rw / total * H;
          for (j = 0; j < k; j++) cost += Math.abs(Math.log((items[i + j].w / rw * W / h) / (0.62 * Math.max(3, items[i + j].act.c.length))));
          cost /= k;
          if (!best || cost < best.cost - 1e-9) best = { k: k, h: h, rw: rw, cost: cost };
        }
        var x = 0;
        for (var m = 0; m < best.k; m++) {
          var w = items[i + m].w / best.rw * W;
          out.push({ item: items[i + m], x: x, y: y, w: w, h: best.h });
          x += w;
        }
        y += best.h; i += best.k;
      }
      return out;
    }
    function years() { var a = []; for (var y = y0; y <= y1; y++) a.push(y); return a; }
    function find(q) {
      q = q.trim().toLowerCase();
      if (!q) return [];
      var exact = acts.filter(function (a) { return a.c.toLowerCase() === q; });
      if (exact.length) return exact;
      return acts.filter(function (a) { return a.c.toLowerCase().indexOf(q) === 0 || a.name.toLowerCase().indexOf(q) >= 0; });
    }
    return { B: B, acts: acts, byCode: byCode, perYear: perYear, yearly: yearly, y0: y0, y1: y1, years: years, bill: bill, headliners: headliners, layout: layout, find: find, kinds: KINDS };
  }

  if (typeof module !== 'undefined' && module.exports) module.exports = make;
  else window.PLAY = make(window.BILL);
})();
