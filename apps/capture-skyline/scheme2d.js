/* The level scheme as a flat drawing: one layout, drawn either as SVG on the page or written out as a PDF file.
   Reads a scheme from cascade-core.js; exposes window.SCHEME2D. Runs under node for tools/check.mjs.
   All lettering is in a fixed-width face (0.6 em per character), so the same layout is right in both. */
(function (root) {
  'use strict';
  // a gamma ray's paint, shared with the 3D view: yellow for the small ones through red and violet to blue
  const STOPS = [[0, '#f3c64f'], [900, '#f09a3a'], [2200, '#e2552c'], [3800, '#c2357f'], [5600, '#7850c8'], [7600, '#2f7fd6'], [10500, '#1c9f98']];
  const rgb = h => [1, 3, 5].map(k => parseInt(h.slice(k, k + 2), 16) / 255);
  function paint(E) {
    for (let k = 1; k < STOPS.length; k++) if (E <= STOPS[k][0] || k === STOPS.length - 1) {
      const u = Math.min(1, Math.max(0, (E - STOPS[k - 1][0]) / (STOPS[k][0] - STOPS[k - 1][0]))), a = rgb(STOPS[k - 1][1]), b = rgb(STOPS[k][1]);
      return a.map((v, i) => v + (b[i] - v) * u);
    }
  }
  const INK = [0.13, 0.11, 0.09], GREY = [0.55, 0.52, 0.47], RED = [0.70, 0.17, 0.12];
  const CW = 0.6;                                   // width of a character, in ems
  const num = (v, sig) => { if (v === 0) return '0'; const a = Math.abs(v); if (a >= 100) return v.toFixed(a >= 1000 ? 0 : 1); return v.toFixed(Math.max(0, sig - 1 - Math.floor(Math.log10(a)))); };

  // which transitions to draw: those taken in at least `cut` of captures (or, with no capture state, at least `cut` of the strongest)
  function measure(s) {
    const walk = s.cap >= 0 && s.gs >= 0;
    let top = 0; for (const t of s.trans) if (t.ri != null && t.ri * t.share > top) top = t.ri * t.share;
    return { walk, of: t => walk ? t.flow || 0 : (t.ri != null && top ? t.ri * t.share / top : 0) };
  }
  function count(s, cut) { const m = measure(s); return s.trans.filter(t => cut <= 0 ? true : m.of(t) >= cut).length; }

  /* the layout: a list of things to draw, in points, y downward */
  function layout(s, cut) {
    const d = s.d, m = measure(s);
    const shown = s.trans.filter(t => t.to >= 0 && s.lv[t.from].e != null && (cut <= 0 ? true : m.of(t) >= cut));
    shown.sort((a, b) => (s.lv[b.from].e - s.lv[a.from].e) || (s.lv[b.to].e - s.lv[a.to].e));
    const levelSet = new Set(); for (const t of shown) { levelSet.add(t.from); levelSet.add(t.to); }
    if (s.gs >= 0) levelSet.add(s.gs); if (s.cap >= 0) levelSet.add(s.cap);
    const levels = [...levelSet].map(k => s.lv[k]).filter(l => l.e != null).sort((a, b) => a.e - b.e);

    const FS = 8, PITCH = 11, ML = 74, GAP = 11.5;
    const intensity = t => t.ri == null ? '' : (s.nr != null ? num(t.ri * t.share * s.nr, 3) : num(t.ri * t.share, 3));
    const lab = t => t.tok.split(/\s+/)[0] + (intensity(t) ? '  ' + intensity(t) : '');
    const band = Math.max(40, Math.max(0, ...shown.map(t => lab(t).length)) * CW * FS + 10);
    const titleH = 62, top0 = titleH + band + 6;
    const span = levels.length ? levels[levels.length - 1].e - levels[0].e : 1, bodyH = 380;
    // levels at their energies, then pushed apart from the bottom up so that no two are closer than a line of lettering
    const y = new Map(); let prev = null, grow = 0;
    for (const l of levels) { let yy = (l.e - levels[0].e) / (span || 1) * bodyH + grow; if (prev != null && yy - prev < GAP) { grow += GAP - (yy - prev); yy = prev + GAP; } y.set(l.k, yy); prev = yy; }
    const H0 = prev || 0, Y = k => top0 + H0 - y.get(k);
    const lineW = Math.max(170, shown.length * PITCH + 14), x0 = ML, x1 = ML + lineW;
    const maxE = Math.max(6, ...levels.map(l => (l.txt + (l.k === s.cap ? '  capture state' : '')).length));
    const W = Math.max(470, x1 + 8 + maxE * CW * FS + 24), H = top0 + H0 + 58;
    const P = [];
    const text = (x, yy, str, o) => P.push(Object.assign({ k: 'text', x, y: yy, s: String(str), size: FS, color: INK, anchor: 'start', bold: false, rot: 0 }, o || {}));
    const line = (xa, ya, xb, yb, o) => P.push(Object.assign({ k: 'line', x1: xa, y1: ya, x2: xb, y2: yb, w: 0.6, color: INK, dash: null }, o || {}));

    // the heading: the reaction, the dataset, the sources
    const sym = d.sym, a1 = String(d.a + 1), a0 = String(d.a);
    let tx = 24; const big = 15;
    text(tx, 30 - 5, a1, { size: 9.5, bold: true }); tx += a1.length * CW * 9.5; text(tx, 30, sym, { size: big, bold: true }); tx += sym.length * CW * big + 8;
    text(tx, 30, 'levels fed by', { size: 10.5 }); tx += 13 * CW * 10.5 + 8;
    text(tx, 30 - 4, a0, { size: 8, bold: true }); tx += a0.length * CW * 8; text(tx, 30, sym + '(n,gamma), thermal neutrons', { size: 10.5, bold: true });
    text(24, 44, 'ENSDF dataset ' + d.dsid + '.  Energies in keV.  Intensities: ' + (s.nr != null ? 'photons per 100 captures' : 'relative (the dataset has no normalization)') + '.', { size: 7, color: GREY });
    const total = s.trans.length, what = cut <= 0 ? 'all ' + shown.length + ' placed gamma rays' : shown.length + ' of ' + total + ' placed gamma rays: those ' + (m.walk ? 'taken in at least ' + num(cut * 100, 2) + '% of captures' : 'at least ' + num(cut * 100, 2) + '% as strong as the strongest');
    text(24, 54, 'Shown: ' + what + (s.unplaced ? '; ' + s.unplaced + ' more are not placed in the scheme' : '') + '.', { size: 7, color: GREY });

    // levels
    for (const l of levels) {
      const yy = Y(l.k), cap = l.k === s.cap;
      line(x0, yy, x1, yy, { w: cap ? 1.4 : l.k === s.gs ? 1.2 : 0.6, color: cap ? RED : INK, dash: l.doubt ? [2, 2] : null });
      if (l.j) text(x0 - 6, yy + FS * 0.33, l.j, { anchor: 'end', color: cap ? RED : INK });
      text(x1 + 6, yy + FS * 0.33, (cap && !/^\d/.test(l.txt) ? num(l.e, 6) : l.txt) + (cap ? '  capture state' : ''), { color: cap ? RED : INK, bold: cap });
    }
    // transitions: an arrow from level to level, its energy and intensity written upright at the top of its column
    const peak = Math.max(1e-9, ...shown.map(t => m.of(t)));
    shown.forEach((t, i) => {
      const x = x0 + 9 + i * PITCH, ya = Y(t.from), yb = Y(t.to), c = paint(t.E), w = 0.5 + 2.3 * Math.sqrt(m.of(t) / peak);
      const hl = Math.min(6.5, Math.max(3, (yb - ya) * 0.5)), hw = Math.max(2.2, w * 1.25);
      line(x, ya, x, yb - hl + 0.3, { w, color: c });
      P.push({ k: 'poly', pts: [[x - hw, yb - hl], [x + hw, yb - hl], [x, yb]], color: c });
      if (ya - (top0 - 3) > 1) line(x, top0 - 3, x, ya - 1.5, { w: 0.3, color: GREY, dash: [0.8, 1.8] });
      text(x + FS * 0.33, top0 - 6, lab(t), { rot: 90, color: INK });
    });
    text(x0, top0 - band - 2 + 7, 'energy  intensity', { size: 6.5, color: GREY });
    text(24, H - 20, 'Level energies and spins as written in ENSDF (NNDC archive of 7 December 2026); intensities are the dataset\'s, as in CapGam.', { size: 6.5, color: GREY });
    text(24, H - 11, 'Levels are drawn at their energies, pushed apart where they would touch. Arrow thickness follows ' + (m.walk ? 'the share of captures that take it.' : 'intensity.'), { size: 6.5, color: GREY });
    return { W, H, P, shown: shown.length, levels: levels.length, name: a1 + sym };
  }

  /* drawn on the page */
  const hex = c => '#' + c.map(v => Math.round(v * 255).toString(16).padStart(2, '0')).join('');
  const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  function svg(L, scale) {
    const out = ['<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + L.W + ' ' + L.H + '" width="' + (L.W * scale).toFixed(0) + '" height="' + (L.H * scale).toFixed(0) + '" role="img" aria-label="Level scheme of ' + L.name + '"><rect width="100%" height="100%" fill="#fff"/>'];
    for (const p of L.P) {
      if (p.k === 'line') out.push('<line x1="' + p.x1.toFixed(2) + '" y1="' + p.y1.toFixed(2) + '" x2="' + p.x2.toFixed(2) + '" y2="' + p.y2.toFixed(2) + '" stroke="' + hex(p.color) + '" stroke-width="' + p.w.toFixed(2) + '"' + (p.dash ? ' stroke-dasharray="' + p.dash.join(' ') + '"' : '') + '/>');
      else if (p.k === 'poly') out.push('<polygon points="' + p.pts.map(q => q[0].toFixed(2) + ',' + q[1].toFixed(2)).join(' ') + '" fill="' + hex(p.color) + '"/>');
      else out.push('<text x="' + p.x.toFixed(2) + '" y="' + p.y.toFixed(2) + '" font-size="' + p.size + '" fill="' + hex(p.color) + '" text-anchor="' + p.anchor + '"' + (p.bold ? ' font-weight="700"' : '') + (p.rot ? ' transform="rotate(' + (-p.rot) + ' ' + p.x.toFixed(2) + ' ' + p.y.toFixed(2) + ')"' : '') + ' textLength="' + (p.s.length * CW * p.size).toFixed(2) + '" lengthAdjust="spacingAndGlyphs">' + esc(p.s) + '</text>');
    }
    out.push('</svg>');
    return out.join('');
  }

  /* written out as a one-page PDF: lines, filled arrowheads and Courier lettering, nothing embedded */
  function pdf(L) {
    const f = v => (Math.round(v * 100) / 100).toString(), Hh = L.H;
    const str = s => '(' + s.replace(/[\\()]/g, '\\$&').replace(/[^\x20-\x7e]/g, ch => ch === '±' ? '\\261' : '?') + ')';
    const c = ['1 J'];
    for (const p of L.P) {
      if (p.k === 'line') c.push(p.color.map(f).join(' ') + ' RG ' + f(p.w) + ' w ' + (p.dash ? '[' + p.dash.map(f).join(' ') + '] 0 d ' : '[] 0 d ') + f(p.x1) + ' ' + f(Hh - p.y1) + ' m ' + f(p.x2) + ' ' + f(Hh - p.y2) + ' l S');
      else if (p.k === 'poly') c.push(p.color.map(f).join(' ') + ' rg ' + p.pts.map((q, i) => f(q[0]) + ' ' + f(Hh - q[1]) + (i ? ' l' : ' m')).join(' ') + ' h f');
      else {
        const w = p.s.length * CW * p.size, back = p.anchor === 'end' ? w : p.anchor === 'middle' ? w / 2 : 0, th = p.rot * Math.PI / 180, cs = Math.cos(th), sn = Math.sin(th);
        const x = p.x - back * cs, y = Hh - p.y - back * sn;
        c.push('BT /' + (p.bold ? 'F2' : 'F1') + ' ' + f(p.size) + ' Tf ' + p.color.map(f).join(' ') + ' rg ' + f(cs) + ' ' + f(sn) + ' ' + f(-sn) + ' ' + f(cs) + ' ' + f(x) + ' ' + f(y) + ' Tm ' + str(p.s) + ' Tj ET');
      }
    }
    const stream = c.join('\n');
    const objs = [
      '<< /Type /Catalog /Pages 2 0 R >>',
      '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
      '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + f(L.W) + ' ' + f(L.H) + '] /Contents 4 0 R /Resources << /Font << /F1 5 0 R /F2 6 0 R >> >> >>',
      '<< /Length ' + stream.length + ' >>\nstream\n' + stream + '\nendstream',
      '<< /Type /Font /Subtype /Type1 /BaseFont /Courier /Encoding /WinAnsiEncoding >>',
      '<< /Type /Font /Subtype /Type1 /BaseFont /Courier-Bold /Encoding /WinAnsiEncoding >>',
      '<< /Title ' + str('Level scheme of ' + L.name) + ' /Creator (Capture Skyline) >>',
    ];
    let out = '%PDF-1.4\n'; const at = [];
    objs.forEach((o, i) => { at.push(out.length); out += (i + 1) + ' 0 obj\n' + o + '\nendobj\n'; });
    const xref = out.length;
    out += 'xref\n0 ' + (objs.length + 1) + '\n0000000000 65535 f \n' + at.map(a => String(a).padStart(10, '0') + ' 00000 n \n').join('') + 'trailer\n<< /Size ' + (objs.length + 1) + ' /Root 1 0 R /Info 7 0 R >>\nstartxref\n' + xref + '\n%%EOF\n';
    return out;                                    // plain ASCII, so characters are bytes
  }

  root.SCHEME2D = { STOPS, layout, svg, pdf, count, measure };
})(typeof window !== 'undefined' ? window : globalThis);
