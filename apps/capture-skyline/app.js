/* Capture Skyline: the drawing and the controls. The numbers come from core.js. */
(function () {
  'use strict';
  const { C, DS, fmtTok, fmtNum, fmtXs, ratio, books, findNucleus, findLines, nearestLine, parseMaterial, mix } = window.CORE;
  const $ = s => document.querySelector(s);
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const nuc = (a, sym) => { const s = el('span', 'nuc'); s.append(el('sup', '', a), sym); return s; };

  /* ---------- the street plan: one lot per dataset, in order of Z, then A ---------- */
  const GAP_ISO = 0.18, GAP_EL = 0.55, GAP_SIB = 0.04, EMAX = 11900;
  let WORLD = 0;
  const BLOCKS = [];
  {
    let x = 0, prev = null;
    for (const d of DS) {
      const lg = d.xs ? Math.log10(d.xs[0]) : -4;
      d.w = 0.45 + 1.25 * Math.min(1, Math.max(0, (lg + 4) / 9.5));
      if (prev) x += prev.z !== d.z ? GAP_EL : (prev.a === d.a ? GAP_SIB : GAP_ISO);
      d.x0 = x; x += d.w;
      if (!prev || prev.z !== d.z) BLOCKS.push({ z: d.z, sym: d.sym, name: d.element, x0: d.x0, x1: x });
      else BLOCKS[BLOCKS.length - 1].x1 = x;
      prev = d;
    }
    WORLD = x;
  }

  /* ---------- canvases ---------- */
  const cv = { stars: $('#c-stars'), city: $('#c-city'), glow: $('#c-glow'), water: $('#c-water'), text: $('#c-text'), over: $('#c-over') };
  const cx = {}; for (const k in cv) cx[k] = cv[k].getContext('2d');
  const tool = $('#tool'), detail = $('#detail'), tip = $('#tip');
  let W = 0, H = 0, DPR = 1, G0 = 0, sx0 = 1, sy0 = 1;
  const inset = { l: 10, r: 10, t: 40 };
  const QUAY = 24, GUTTER = 96, K = 16, SMAX = K * 400;
  const view = { s: 1, ox: 0, gy: 0 };
  let dirty = true, overDirty = true, fly = null;

  const scales = s => ({ sx: sx0 * (s <= K ? s : K * Math.pow(s / K, 0.35)), sy: sy0 * (s <= K ? 1 : s / K) });
  const wide = () => W > 820;

  function measure() {
    W = innerWidth; H = innerHeight; DPR = Math.min(devicePixelRatio || 1, 2);
    for (const k in cv) { cv[k].width = Math.round(W * DPR); cv[k].height = Math.round(H * DPR); }
    const tr = tool.getBoundingClientRect(), dr = detail.hidden ? null : detail.getBoundingClientRect();
    if (wide()) { inset.l = tr.right + 6; inset.t = 40; inset.r = dr ? W - dr.left + 6 : 10; G0 = Math.round(H - Math.max(H * 0.17, 110)); }
    else { inset.l = 6; inset.r = 6; inset.t = tr.bottom + 6; G0 = Math.round(H - 120); }
    if (H < 520) { inset.t = 30; G0 = Math.round(H - 80); }
    sy0 = Math.max(60, G0 - inset.t - 30) / EMAX;
    sx0 = Math.max(120, W - inset.l - 10 - GUTTER - 14) / WORLD;
  }
  function clampView() {
    view.s = Math.min(SMAX, Math.max(1, view.s));
    const { sx, sy } = scales(view.s), wpx = WORLD * sx;
    const hi = inset.l + GUTTER, lo = W - inset.r - 14 - wpx;
    view.ox = lo > hi ? hi : Math.min(hi, Math.max(lo, view.ox));
    const span = EMAX * sy - (G0 - inset.t - 30);
    view.gy = span <= 0.5 ? G0 : Math.min(G0 + span, Math.max(G0, view.gy));
  }
  function home(animated) {
    const s = wide() ? 1 : Math.max(1, 2.6 / (sx0 * 0.9));
    if (animated && !reduce) flyTo({ s, ox: inset.l + GUTTER, gy: G0 });
    else { view.s = s; view.ox = inset.l + GUTTER; view.gy = G0; clampView(); dirty = true; }
  }
  function zoomAt(px, py, f) {
    fly = null;
    const a = scales(view.s), wx = (px - view.ox) / a.sx, we = (view.gy - py) / a.sy;
    view.s = Math.min(SMAX, Math.max(1, view.s * f));
    const b = scales(view.s);
    view.ox = px - wx * b.sx; view.gy = py + we * b.sy;
    clampView(); dirty = true;
  }
  // glide to a view; any touch of the scene stops it
  function flyTo(to) {
    if (reduce) { Object.assign(view, to); clampView(); dirty = true; return; }
    fly = { t0: performance.now(), from: { s: view.s, ox: view.ox, gy: view.gy }, to, ms: 650 };
  }
  function stepFly(now) {
    if (!fly) return;
    let u = Math.min(1, (now - fly.t0) / fly.ms); u = u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;
    const A = fly.from, B = fly.to, ax = fly.to.ax != null ? fly.to.ax : (inset.l + W - inset.r) / 2, ay = fly.to.ay != null ? fly.to.ay : (inset.t + G0) / 2;
    const sa = scales(A.s), sb = scales(B.s);
    // interpolate what is under the anchor point, in world units
    const wxA = (ax - A.ox) / sa.sx, wxB = (ax - B.ox) / sb.sx, weA = (A.gy - ay) / sa.sy, weB = (B.gy - ay) / sb.sy;
    view.s = Math.exp(Math.log(A.s) + (Math.log(B.s) - Math.log(A.s)) * u);
    const sc = scales(view.s);
    view.ox = ax - (wxA + (wxB - wxA) * u) * sc.sx; view.gy = ay + (weA + (weB - weA) * u) * sc.sy;
    clampView(); dirty = true;
    if (u >= 1) fly = null;
  }
  function viewFor(d, energy) {
    const ax = (inset.l + W - inset.r) / 2, ay = (inset.t + G0) / 2;
    let s = view.s;
    if (energy == null) { if (s < K || s > K * 6) s = K; }
    else s = Math.max(s, Math.min(SMAX, K * 1.6 / sy0));
    const sc = scales(s);
    return { s, ox: ax - (d.x0 + d.w / 2) * sc.sx, gy: energy == null ? (s <= K ? G0 : view.gy) : ay + energy * sc.sy, ax, ay };
  }

  /* ---------- what is lit ---------- */
  const state = { tab: 'nuc', sel: null, hot: -1, hover: null, hoverJ: -1, beam: null, mat: null, sort: 'r' };
  const litOf = d => {
    if (state.tab !== 'mat' || !state.mat) return 1;
    const sh = state.mat.shareOf.get(d.z * 1000 + d.a);
    return sh ? 0.4 + 0.6 * Math.pow(sh, 0.3) : 0.1;
  };

  /* ---------- what the roofline says, counted from the data ---------- */
  const CAPTION = (() => {
    const seen = new Set(), T = [];
    for (const d of DS) { const k = d.z * 1000 + d.a; if (!seen.has(k)) { seen.add(k); T.push(d); } }
    let pairs = 0, taller = 0;
    for (const d of T) if ((d.a - d.z) % 2 === 1) for (const e of T) if (e.z === d.z && Math.abs(e.a - d.a) === 1) { pairs++; if (d.sn > e.sn) taller++; }
    const low = T.filter(d => d.a > 40).sort((a, b) => a.sn - b.sn).slice(0, 2), shell = low.every(d => [50, 82, 126].includes(d.a - d.z));
    const lines = ['The roofline is nuclear binding.'];
    if (taller === pairs) lines.push('In all ' + pairs + ' pairs of neighbouring isotopes, the target with an odd number of neutrons has the taller tower: the neutron it catches finds a partner.');
    if (shell) lines.push('The two lowest roofs past calcium, ' + low.map(d => d.name).sort().join(' and ') + ', already hold a full shell of neutrons.');
    return lines.join(' ');
  })();

  /* ---------- sky ---------- */
  let skyAt = -1;
  function drawSky(ground) {
    const G0 = ground; skyAt = G0;
    const g = cx.stars; g.setTransform(DPR, 0, 0, DPR, 0, 0); g.clearRect(0, 0, W, H);
    const sky = g.createLinearGradient(0, Math.max(0, G0 - H), 0, G0);
    sky.addColorStop(0, '#03050c'); sky.addColorStop(0.45, '#080d24'); sky.addColorStop(0.78, '#141b40'); sky.addColorStop(0.93, '#2c2549'); sky.addColorStop(1, '#5a3550');
    g.fillStyle = sky; g.fillRect(0, 0, W, G0);
    if (G0 < H) { g.fillStyle = '#04060e'; g.fillRect(0, G0, W, H - G0); }
    let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let k = 0; k < Math.round(W * H / 5200); k++) {
      const y = Math.pow(rnd(), 1.7) * H * 0.7, x = rnd() * W, r = rnd() < 0.08 ? 1.3 : 0.7;
      g.globalAlpha = (0.25 + 0.6 * rnd()) * Math.max(0.15, Math.min(1, (G0 - y) / (H * 0.5)));
      g.fillStyle = rnd() < 0.2 ? '#ffe2c0' : '#dfe8ff';
      g.beginPath(); g.arc(x, y, r, 0, 6.3); g.fill();
    }
    g.globalAlpha = 1;
  }

  /* ---------- the city ---------- */
  const AMBER = '#ffc46b', ICE = '#96e8ff', GHOST = '#8c96c0';
  const STEPS = [5000, 2000, 1000, 500, 200, 100, 50, 20, 10, 5, 2, 1, 0.5, 0.2, 0.1, 0.05];
  function firstVisible(sx) {
    const wx = (-view.ox) / sx; let lo = 0, hi = DS.length - 1;
    while (lo < hi) { const m = (lo + hi) >> 1; if (DS[m].x0 + DS[m].w < wx) lo = m + 1; else hi = m; }
    return lo;
  }
  function drawCity() {
    const g = cx.city; g.setTransform(DPR, 0, 0, DPR, 0, 0); g.clearRect(0, 0, W, H);
    const { sx, sy } = scales(view.s), gy = view.gy, qy = Math.min(gy, H - QUAY);
    const Y = e => gy - e * sy;
    if (Math.abs(gy - skyAt) > 0.5) drawSky(gy);

    // heights in the sky
    let step = STEPS[0]; for (const s of STEPS) if (s * sy >= 62) step = s;
    const eTop = Math.min(EMAX, (gy - inset.t + 30) / sy), eBot = Math.max(0, (gy - qy) / sy);
    g.fillStyle = 'rgb(255 255 255 / .07)';
    for (let e = Math.ceil(eBot / step) * step; e <= eTop; e += step) if (e > 0) g.fillRect(0, Math.round(Y(e)), W, 1);

    const body = g.createLinearGradient(0, inset.t, 0, G0);
    body.addColorStop(0, '#2a3358'); body.addColorStop(1, '#10152b');
    const lh = sy < 0.4 ? 1 : sy < 2.5 ? 1.5 : 2;
    const labels = [];
    for (let k = firstVisible(sx); k < DS.length; k++) {
      const d = DS[k], x = view.ox + d.x0 * sx; if (x > W) break;
      const w = Math.max(1, d.w * sx), top = Y(d.sn), lit = litOf(d);
      g.globalAlpha = 0.35 + 0.65 * lit; g.fillStyle = body; g.fillRect(x, top, w, qy - top);
      g.globalAlpha = lit; g.fillStyle = 'rgb(175 200 255 / .7)'; g.fillRect(x, top, w, 1);
      // floors, weak ones first so the strong ones stay on top
      const yLo = Math.max(-3, 0), yHi = qy;
      let last = '';
      for (let q = 0; q < d.n; q++) {
        const j = d.ord[q], y = Y(d.E[j]); if (y < yLo || y > yHi) continue;
        const r = d.I[j] == null ? null : 100 * d.I[j] / d.imax;
        const col = r == null ? GHOST : d.P[j] === '1' ? ICE : AMBER;
        if (col !== last) { g.fillStyle = col; last = col; }
        g.globalAlpha = lit * (r == null ? 0.2 : 0.1 + 0.9 * Math.pow(r / 100, 0.4));
        const t = r != null && r > 30 && sy >= 0.4 ? lh + 1 : lh;
        g.fillRect(x, y - t / 2, w, t);
      }
      g.globalAlpha = 1;
      if (w >= 18) labels.push({ d, x, w, top, lit });
    }

    const gg = cx.glow; gg.setTransform(1, 0, 0, 1, 0, 0); gg.clearRect(0, 0, cv.glow.width, cv.glow.height); gg.drawImage(cv.city, 0, 0);
    drawText(labels, step, eBot, eTop);
  }
  function drawText(labels, step, eBot, eTop) {
    const g = cx.text; g.setTransform(DPR, 0, 0, DPR, 0, 0); g.clearRect(0, 0, W, H);
    const { sx, sy } = scales(view.s), gy = view.gy, qy = Math.min(gy, H - QUAY);
    const Y = e => gy - e * sy;
    g.textBaseline = 'alphabetic';
    // the caption, only while the whole skyline is in view
    if (view.s < 1.5 && W >= 1100 && state.tab !== 'mat') {
      g.globalAlpha = Math.min(1, (1.5 - view.s) / 0.3) * 0.92; g.font = '400 15px Figtree, sans-serif'; g.textAlign = 'left'; g.fillStyle = '#cdd5f2';
      const x0 = view.ox + WORLD * sx * 0.37, maxW = Math.min(WORLD * sx * 0.6, 640);
      let line = '', yy = inset.t - 12;
      for (const word of CAPTION.split(' ')) { if (g.measureText(line + word).width > maxW) { g.fillText(line, x0, yy); yy += 21; line = ''; } line += word + ' '; }
      g.fillText(line, x0, yy); g.globalAlpha = 1;
    }
    for (const { d, x, w, top, lit } of labels) {
      g.globalAlpha = Math.max(0.35, lit);
      const big = w >= 56, ny = Math.max(top - 7, inset.t + 16);
      const px = big ? 16 : 12.5, nw = nucWidth(g, d, px);
      if (nw[0] + nw[1] <= w + 10) {
        g.fillStyle = 'rgb(4 6 14 / .7)'; if (ny > top - 7) g.fillRect(x, ny - 17, w, 22);
        drawNuc(g, d, x + w / 2, ny, px, '#f2f5ff');
        if (d.tag && w >= 120) { g.font = '400 11.5px "JetBrains Mono", monospace'; g.textAlign = 'center'; g.fillStyle = '#aab2cf'; g.fillText(d.tag.toLowerCase(), x + w / 2, ny - 20); }
      }
      // numbers on the floors, once a floor is tall enough to carry one
      if (w >= 84 && sy >= 0.55) {
        g.font = '500 12.5px "JetBrains Mono", monospace'; g.textAlign = 'left';
        const taken = [];
        for (let q = d.n - 1, shown = 0; q >= 0 && shown < 70; q--) {
          const j = d.ord[q], y = Y(d.E[j]); if (y < inset.t + 26 || y > qy - 2) continue;
          if (taken.some(t => Math.abs(t - y) < 15)) continue;
          taken.push(y); shown++;
          let txt = fmtTok(d.toks[j]) + (d.I[j] == null ? '' : '   ' + iShort(d, j)), tw = g.measureText(txt).width;
          if (tw > w - 14) { txt = fmtTok(d.toks[j]); tw = g.measureText(txt).width; if (tw > w - 14) continue; }
          g.fillStyle = 'rgb(8 11 26 / .78)'; g.fillRect(x + 4, y - 15, tw + 8, 13);
          g.fillStyle = d.I[j] == null ? '#c3c9e4' : d.P[j] === '1' ? ICE : AMBER; g.fillText(txt, x + 8, y - 4.5);
        }
      }
    }
    g.globalAlpha = 1;

    // height marks, on a plate so they stay readable over the towers
    g.font = '400 12px "JetBrains Mono", monospace'; g.textAlign = 'right';
    for (let e = Math.ceil(eBot / step) * step; e <= eTop; e += step) {
      if (e <= 0) continue;
      const y = Math.round(Y(e)), txt = (step < 1 ? e.toFixed(step < 0.1 ? 2 : 1) : Math.round(e).toLocaleString('en-US')) + ' keV';
      const tw = g.measureText(txt).width;
      g.fillStyle = 'rgb(5 7 16 / .72)'; g.fillRect(inset.l + GUTTER - 14 - tw - 5, y - 8, tw + 10, 16);
      g.fillStyle = '#b4bcda'; g.fillText(txt, inset.l + GUTTER - 14, y + 4);
    }

    // the quay: element names
    g.fillStyle = '#080b18'; g.fillRect(0, qy, W, QUAY);
    g.fillStyle = 'rgb(255 190 130 / .35)'; g.fillRect(0, qy, W, 1);
    g.textAlign = 'center';
    let free = -1e9;
    for (const b of BLOCKS) {
      const x0 = view.ox + b.x0 * sx, x1 = view.ox + b.x1 * sx; if (x1 < 0) continue; if (x0 > W) break;
      const bw = x1 - x0, named = bw >= 96;
      g.font = (named ? '500 13px' : '600 12px') + ' Figtree, sans-serif';
      const txt = named ? b.name + '  ' + b.z : b.sym, tw = g.measureText(txt).width, c = Math.min(Math.max((x0 + x1) / 2, x0 + tw / 2), Math.max(x1 - tw / 2, x0 + tw / 2));
      const cc = named ? Math.min(Math.max(c, Math.max(x0, inset.l) + tw / 2 + 4), x1 - tw / 2) : c;
      if (cc - tw / 2 < free + 5) continue;
      free = cc + tw / 2;
      g.fillStyle = 'rgb(255 255 255 / .16)'; g.fillRect(x0, qy + 3, Math.max(1, bw), 1.5);
      g.fillStyle = '#d5dbf3'; g.fillText(txt, cc, qy + 18);
    }
  }
  function nucWidth(g, d, px) { g.font = '600 ' + (px * 0.68).toFixed(1) + 'px "JetBrains Mono", monospace'; const a = g.measureText(String(d.a)).width; g.font = '600 ' + px + 'px "JetBrains Mono", monospace'; return [a, g.measureText(d.sym).width]; }
  function drawNuc(g, d, xc, y, px, col) {
    const [wa, ws] = nucWidth(g, d, px), x = xc - (wa + ws) / 2;
    g.textAlign = 'left'; g.fillStyle = col;
    g.font = '600 ' + (px * 0.68).toFixed(1) + 'px "JetBrains Mono", monospace'; g.fillText(String(d.a), x, y - px * 0.36);
    g.font = '600 ' + px + 'px "JetBrains Mono", monospace'; g.fillText(d.sym, x + wa, y);
  }
  const iShort = (d, j) => d.abs ? fmtNum(d.I[j], 3) + '/100' : fmtNum(ratio(d, j), 3) + '%';

  /* ---------- the water ---------- */
  function drawWater(t) {
    const g = cx.water; g.setTransform(DPR, 0, 0, DPR, 0, 0); g.clearRect(0, 0, W, H);
    const top = Math.min(view.gy, H - QUAY) + QUAY, h = H - top; if (h < 3 || view.gy > H - QUAY) return;
    const squash = 0.5;
    for (let k = 0; k < h; k += 2) {
      const src = view.gy - (k + 2) / squash; if (src < 0) break;
      const dx = reduce ? 0 : Math.sin(k * 0.23 + t * 0.0013) * (0.5 + k * 0.04);
      g.globalAlpha = 0.8 * Math.pow(1 - k / h, 1.3) + 0.03;
      g.drawImage(cv.city, 0, src * DPR, W * DPR, 2 / squash * DPR, dx, top + k, W, 2);
    }
    g.globalAlpha = 1;
  }

  /* ---------- what lies on top: the pointer, the choice, the search beam, the neutrons ---------- */
  const rain = [], flash = new Map();
  function drawOver(now) {
    const g = cx.over; g.setTransform(DPR, 0, 0, DPR, 0, 0); g.clearRect(0, 0, W, H);
    const { sx, sy } = scales(view.s), gy = view.gy, qy = Math.min(gy, H - QUAY), Y = e => gy - e * sy;
    const box = d => ({ x: view.ox + d.x0 * sx, w: Math.max(1, d.w * sx), top: Y(d.sn) });

    if (state.tab === 'line' && state.beam) {
      const { e, tol, hits } = state.beam, y = Y(e), band = Math.max(1, 2 * tol * sy);
      if (y > -20 && y < qy) {
        g.fillStyle = 'rgb(255 79 163 / .16)'; g.fillRect(0, y - band / 2, W, band);
        g.fillStyle = 'rgb(255 79 163 / .9)'; g.fillRect(0, y - 0.5, W, 1);
        g.font = '600 13px "JetBrains Mono", monospace'; g.textAlign = 'left';
        const txt = String(e) + ' ± ' + tol + ' keV'; g.fillStyle = 'rgb(5 7 16 / .8)'; g.fillRect(inset.l + GUTTER + 2, y - 21, g.measureText(txt).width + 10, 17);
        g.fillStyle = '#ff8cc4'; g.fillText(txt, inset.l + GUTTER + 7, y - 8);
      }
      const seen = new Set();
      for (const h of hits) {
        if (seen.has(h.d.k)) continue; seen.add(h.d.k);
        const b = box(h.d), c = b.x + b.w / 2; if (c < 0 || c > W) continue;
        g.fillStyle = '#ff4fa3'; g.beginPath(); g.moveTo(c, qy - 1); g.lineTo(c - 5, qy + 8); g.lineTo(c + 5, qy + 8); g.fill();
        if (y > 0 && y < qy) { g.beginPath(); g.arc(c, y, Math.max(3, Math.min(6, b.w / 2 + 2)), 0, 6.3); g.strokeStyle = '#ffd0e6'; g.lineWidth = 1.5; g.stroke(); }
      }
    }

    if (state.tab === 'mat' && state.mat) {
      // neutrons fall on the towers in proportion to their share of the captures
      const m = state.mat;
      if (!reduce && m.cum.length) {
        m.debt = Math.min(6, (m.debt || 0) + (m.last ? (now - m.last) : 16) * 0.035); m.last = now;
        while (m.debt >= 1) {
          m.debt--;
          const u = Math.random(); let lo = 0, hi = m.cum.length - 1;
          while (lo < hi) { const mid = (lo + hi) >> 1; if (m.cum[mid].c < u) lo = mid + 1; else hi = mid; }
          const d = m.cum[lo].d;
          rain.push({ d, f: Math.random(), y: -10 - Math.random() * 60, v: 0.45 + Math.random() * 0.25 });
        }
      }
      g.fillStyle = '#eaffff';
      for (let k = rain.length - 1; k >= 0; k--) {
        const p = rain[k], b = box(p.d), x = b.x + b.w * p.f, stop = Math.max(b.top, -5);
        p.y += p.v * 16;
        if (p.y >= stop) { flash.set(p.d.k, now); rain.splice(k, 1); continue; }
        g.globalAlpha = 0.75; g.fillRect(x - 0.75, p.y - 5, 1.5, 5);
      }
      g.globalAlpha = 1;
      for (const [k, t0] of flash) {
        const a = 1 - (now - t0) / 420; if (a <= 0) { flash.delete(k); continue; }
        const b = box(DS[k]); g.fillStyle = 'rgb(190 240 255 / ' + (0.32 * a).toFixed(3) + ')'; g.fillRect(b.x - 1, b.top - 2, b.w + 2, qy - b.top + 2);
      }
      // shares, lettered over the roofs
      g.font = '600 13px "JetBrains Mono", monospace'; g.textAlign = 'center';
      const placed = [];
      for (const r of m.res.rows) {
        if (r.share < 0.002 || placed.length >= 8) break;
        const d = r.sp.all[0], b = box(d), c = b.x + b.w / 2; if (c < inset.l || c > W - inset.r) continue;
        const txt = pct(r.share), tw = g.measureText(txt).width, ty = Math.max(inset.t + 34, b.top - (b.w >= 18 ? 26 : 8));
        if (placed.some(p => Math.abs(p.c - c) < (p.tw + tw) / 2 + 6 && Math.abs(p.ty - ty) < 16)) continue;
        placed.push({ c, tw, ty });
        g.fillStyle = 'rgb(5 7 16 / .8)'; g.fillRect(c - tw / 2 - 4, ty - 13, tw + 8, 17);
        g.fillStyle = '#ffe2b0'; g.fillText(txt, c, ty);
      }
    } else if (rain.length) { rain.length = 0; flash.clear(); }

    const outline = (d, col, lw) => { const b = box(d); g.strokeStyle = col; g.lineWidth = lw; g.strokeRect(b.x - 1, b.top - 1, b.w + 2, qy - b.top + 1); return b; };
    if (state.sel) {
      const d = state.sel, b = outline(d, '#ff4fa3', 1.5), c = b.x + b.w / 2;
      g.fillStyle = '#ff4fa3'; g.beginPath(); g.moveTo(c, qy + QUAY - 1); g.lineTo(c - 6, qy + QUAY + 9); g.lineTo(c + 6, qy + QUAY + 9); g.fill();
      if (state.hot >= 0) { const y = Y(d.E[state.hot]); g.fillStyle = '#ff4fa3'; g.fillRect(b.x - 8, y - 1, 6, 2); g.fillRect(b.x + b.w + 2, y - 1, 6, 2); g.fillStyle = '#fff'; g.fillRect(b.x, y - 1, b.w, 2); }
    }
    if (state.hover && state.hover !== state.sel) outline(state.hover, 'rgb(255 255 255 / .75)', 1);
    if (state.hover && state.hoverJ >= 0) { const b = box(state.hover), y = Y(state.hover.E[state.hoverJ]); g.fillStyle = '#fff'; g.fillRect(b.x, y - 1, b.w, 2); }
  }
  const keV1 = v => v.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + ' keV';
  const pct = s => (s >= 0.0995 ? (s * 100).toFixed(1) : s >= 0.00995 ? (s * 100).toFixed(2) : (s * 100).toPrecision(2)) + '%';

  /* ---------- the loop ---------- */
  let lastWater = 0, hidden = false;
  document.addEventListener('visibilitychange', () => { hidden = document.hidden; });
  function frame(now) {
    requestAnimationFrame(frame);
    if (hidden) return;
    stepFly(now);
    const raining = state.tab === 'mat' && state.mat && !reduce;
    if (dirty) { drawCity(); dirty = false; overDirty = true; lastWater = 0; writeHash(); }
    if (now - lastWater > (reduce ? 1e9 : 70) || lastWater === 0) { drawWater(now); lastWater = now; }
    if (overDirty || raining || flash.size) { drawOver(now); overDirty = false; }
  }

  /* ---------- pointing ---------- */
  function towerAt(px, py) {
    const { sx, sy } = scales(view.s), wx = (px - view.ox) / sx, slop = 3 / sx;
    let best = null, bd = 1e9;
    for (let k = firstVisible(sx); k < DS.length; k++) {
      const d = DS[k]; if (d.x0 > wx + slop) break;
      const dist = wx < d.x0 ? d.x0 - wx : wx > d.x0 + d.w ? wx - d.x0 - d.w : 0;
      if (dist <= slop && dist < bd) { bd = dist; best = d; }
    }
    if (!best) return null;
    const e = (view.gy - py) / sy;
    if (e > best.sn + 14 / sy + (best.E[best.n - 1] > best.sn ? best.E[best.n - 1] - best.sn : 0) || py > Math.min(view.gy, H - QUAY) + QUAY) return null;
    return { d: best, j: nearestLine(best, e, 5 / sy) };
  }
  function lineSentence(d, j) {
    const parts = [];
    if (d.P[j] === '1') parts.push('primary');
    if (d.I[j] == null) parts.push('no intensity listed');
    else if (d.abs) parts.push(fmtNum(d.I[j], 3) + ' per 100 captures');
    else parts.push(fmtNum(ratio(d, j), 3) + '% of the strongest line');
    return parts.join(' · ');
  }
  function showTip(hit, px, py) {
    if (!hit) { tip.hidden = true; return; }
    const { d, j } = hit; tip.replaceChildren();
    const head = el('div'), hb = el('b'); hb.append(nuc(d.a, d.sym)); head.append(hb, ' + n → ', nuc(d.a + 1, d.sym));
    tip.append(head);
    if (j >= 0) { const l = el('div'); l.append(el('span', 'e' + (d.P[j] === '1' ? ' pri' : ''), fmtTok(d.toks[j]) + ' keV')); tip.append(l, el('div', 's', lineSentence(d, j))); }
    else tip.append(el('div', 's', 'roof ' + keV1(d.sn) + ' · ' + d.n.toLocaleString('en-US') + (d.n === 1 ? ' line' : ' lines') + ' · σ ' + fmtXs(d)));
    tip.hidden = false;
    const r = tip.getBoundingClientRect();
    tip.style.left = Math.max(6, Math.min(W - r.width - 6, px + 16)) + 'px';
    tip.style.top = Math.max(6, Math.min(H - r.height - 6, py + 18)) + 'px';
  }

  const ptrs = new Map(); let drag = null, pinch = 0;
  cv.over.addEventListener('pointerdown', e => {
    cv.over.setPointerCapture(e.pointerId); ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    fly = null;
    if (ptrs.size === 1) drag = { x: e.clientX, y: e.clientY, moved: 0, t: performance.now() };
    else if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; pinch = Math.hypot(a.x - b.x, a.y - b.y); drag = null; }
    cv.over.classList.add('drag'); tip.hidden = true;
  });
  cv.over.addEventListener('pointermove', e => {
    if (ptrs.has(e.pointerId)) {
      const p = ptrs.get(e.pointerId), dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY;
      if (ptrs.size === 2) {
        const [a, b] = [...ptrs.values()], dist = Math.hypot(a.x - b.x, a.y - b.y);
        if (pinch > 0) zoomAt((a.x + b.x) / 2, (a.y + b.y) / 2, dist / pinch);
        pinch = dist; view.ox += dx / 2; view.gy += dy / 2; clampView(); dirty = true;
      } else if (drag) { drag.moved += Math.abs(dx) + Math.abs(dy); view.ox += dx; view.gy += dy; clampView(); dirty = true; }
      return;
    }
    if (e.pointerType === 'touch') return;
    const hit = towerAt(e.clientX, e.clientY), d = hit ? hit.d : null, j = hit ? hit.j : -1;
    if (d !== state.hover || j !== state.hoverJ) { state.hover = d; state.hoverJ = j; overDirty = true; }
    showTip(hit, e.clientX, e.clientY);
  });
  const up = e => {
    if (!ptrs.has(e.pointerId)) return;
    ptrs.delete(e.pointerId); pinch = 0;
    if (!ptrs.size) {
      cv.over.classList.remove('drag');
      if (drag && drag.moved < 6 && performance.now() - drag.t < 600) {
        const hit = towerAt(e.clientX, e.clientY);
        if (hit) choose(hit.d, hit.j, false); else if (state.sel) choose(null);
      }
      drag = null;
    } else { const p = [...ptrs.values()][0]; drag = { x: p.x, y: p.y, moved: 99, t: 0 }; }
  };
  cv.over.addEventListener('pointerup', up); cv.over.addEventListener('pointercancel', up);
  cv.over.addEventListener('pointerleave', () => { if (state.hover) { state.hover = null; state.hoverJ = -1; overDirty = true; } tip.hidden = true; });
  cv.over.addEventListener('wheel', e => { e.preventDefault(); zoomAt(e.clientX, e.clientY, Math.exp(-e.deltaY * (e.ctrlKey ? 0.012 : 0.0017))); tip.hidden = true; }, { passive: false });
  addEventListener('keydown', e => {
    if (e.target.closest && e.target.closest('input, dialog')) return;
    const mid = [(inset.l + W - inset.r) / 2, (inset.t + G0) / 2];
    if (e.key === '+' || e.key === '=') zoomAt(mid[0], mid[1], 1.5);
    else if (e.key === '-' || e.key === '_') zoomAt(mid[0], mid[1], 1 / 1.5);
    else if (e.key === 'ArrowLeft') { fly = null; view.ox += 90; }
    else if (e.key === 'ArrowRight') { fly = null; view.ox -= 90; }
    else if (e.key === 'ArrowUp') { fly = null; view.gy += 90; }
    else if (e.key === 'ArrowDown') { fly = null; view.gy -= 90; }
    else if (e.key === 'Home' || e.key === '0') { home(true); return; }
    else if (e.key === 'Escape' && state.sel) { choose(null); return; }
    else return;
    if (e.target === document.body || e.target.tagName !== 'BUTTON') e.preventDefault();
    clampView(); dirty = true;
  });

  /* ---------- the chosen nucleus ---------- */
  let tableSort = 'i', tableAll = false;
  function choose(d, j, go) {
    state.sel = d || null; state.hot = d && j != null && j >= 0 ? j : -1; tableAll = false;
    const was = detail.hidden; detail.hidden = !d;
    if (d) renderDetail();
    if (was !== detail.hidden) { const r = detail.hidden ? null : detail.getBoundingClientRect(); inset.r = wide() && r ? W - r.left + 6 : (wide() ? 10 : 6); clampView(); }
    if (d && go !== false) flyTo(viewFor(d, state.hot >= 0 ? d.E[state.hot] : null));
    if (d && !wide() && !tool.classList.contains('folded')) fold(tool, true);
    $('#b-fall').href = 'cascade.html' + (d ? '#n=' + d.sym + d.a + (d.sib > 1 ? '.' + (d.sibIndex + 1) : '') : '');
    overDirty = true; dirty = true;
  }
  function renderDetail() {
    const d = state.sel, b = books(d), body = $('#d-body');
    $('#d-name').replaceChildren(nuc(d.a, d.sym), ' + n → ', nuc(d.a + 1, d.sym));
    body.replaceChildren();
    body.append(el('p', 'ds', d.element + ' · CapGam dataset ' + d.dsid));
    const dl = el('dl');
    const row = (k, v, title) => { const dd = el('dd', '', v); if (title) dd.title = title; dl.append(el('dt', '', k), dd); };
    row('Roof', keV1(d.sn), 'the neutron separation energy of ' + d.product);
    row('Capture cross section', fmtXs(d), d.xs ? 'as written in the dataset: ' + d.xs[1] : '');
    row('Natural abundance', d.ab ? +(d.ab * 100).toPrecision(4) + ' %' : 'none (radioactive)');
    row('Gamma rays listed', d.n.toLocaleString('en-US') + ', ' + b.primaries + ' primary');
    if (d.E[d.n - 1] > d.sn + 5) row('Highest line', keV1(d.E[d.n - 1]) + ' (over the roof)');
    body.append(dl);
    const p = el('p', 'books');
    if (d.abs) {
      const share = b.carried / d.sn;
      p.append('Per capture, the listed lines carry ', el('b', '', fmtNum(b.carried, 4) + ' keV'), ' in ' + fmtNum(b.perCapture, 3) + ' gamma rays. That is ' + (share * 100).toFixed(0) + '% of the roof.');
      if (share > 1.1) p.append(' That is more than a capture releases, so these intensities cannot all be per capture.');
    } else p.append('CapGam has no normalization for this dataset: intensities are relative to its strongest line.');
    body.append(p);

    const idx = Array.from({ length: d.n }, (_, k) => k);
    if (tableSort === 'i') idx.sort((x, y) => (d.I[y] == null ? -1 : d.I[y]) - (d.I[x] == null ? -1 : d.I[x]));
    const LIMIT = 60, show = tableAll ? idx : idx.slice(0, LIMIT);
    if (state.hot >= 0 && !show.includes(state.hot)) show.push(state.hot);
    const tb = el('table'), hr = el('tr');
    const th = (label, key) => { const h = el('th'); if (key) { const bt = el('button', '', label); bt.type = 'button'; bt.setAttribute('aria-pressed', String(tableSort === key)); bt.onclick = () => { tableSort = key; renderDetail(); }; h.append(bt); } else h.textContent = label; return h; };
    hr.append(th('Energy, keV', 'e'), th(d.abs ? 'per 100 captures' : 'relative', 'i'), th('% of strongest'));
    tb.append(hr);
    for (const j of show) {
      const tr = el('tr', (d.P[j] === '1' ? 'pri' : '') + (j === state.hot ? ' hot' : '')), c0 = el('td'), bt = el('button', '', fmtTok(d.toks[j]));
      bt.type = 'button'; bt.title = (d.P[j] === '1' ? 'Primary gamma. ' : '') + 'Go to this floor'; bt.onclick = () => { state.hot = j; flyTo(viewFor(d, d.E[j])); renderDetail(); overDirty = true; };
      c0.append(bt);
      tr.append(c0, el('td', '', d.I[j] == null ? '' : fmtNum(d.I[j], 4)), el('td', '', d.I[j] == null ? '' : fmtNum(ratio(d, j), 3)));
      tb.append(tr);
    }
    body.append(tb);
    if (!tableAll && d.n > LIMIT) { const m = el('button', 'more', 'Show all ' + d.n.toLocaleString('en-US') + ' lines'); m.type = 'button'; m.onclick = () => { tableAll = true; renderDetail(); }; body.append(m); }
    if (state.hot >= 0) {
      const w = el('button', 'more', 'Who else has a line near ' + fmtTok(d.toks[state.hot]) + ' keV?'); w.type = 'button';
      w.onclick = () => { setTab('line'); $('#q-e').value = d.toks[state.hot].split(/\s+/)[0]; runLine(); if (!wide()) fold(tool, false); };
      body.append(w);
    }
    const links = el('p', 'links'), a1 = el('a', '', 'This dataset in CapGam'), a2 = el('a', '', 'ENSDF dataset (PDF)');
    a1.href = 'https://www.nndc.bnl.gov/capgam/by-target.html?dsid=' + encodeURIComponent(d.dsid); a2.href = d.pdf;
    for (const a of [a1, a2]) { a.target = '_blank'; a.rel = 'noopener'; }
    const a0 = el('a', '', 'Follow one capture, in 3D'); a0.href = 'cascade.html#n=' + d.sym + d.a + (d.sib > 1 ? '.' + (d.sibIndex + 1) : '');
    const a3 = el('a', '', 'Level scheme'); a3.href = a0.getAttribute('href') + '&scheme=1';
    const a4 = el('a', '', 'The target\u2019s page, with every value'); a4.href = '../nuclide/' + d.sym + '-' + d.a;
    links.prepend(a0, a3); links.append(a4, a1, a2); body.append(links);
    const hot = body.querySelector('tr.hot'); if (hot) hot.scrollIntoView({ block: 'nearest' });
  }
  $('#d-close').onclick = () => choose(null);

  /* ---------- cards that fold ---------- */
  function fold(card, yes) {
    card.classList.toggle('folded', yes);
    if (!yes && !wide()) { const other = card === tool ? detail : tool; if (!other.hidden && !other.classList.contains('folded')) { other.classList.add('folded'); const ob = other.querySelector('.fold'); ob.textContent = '+'; ob.setAttribute('aria-expanded', 'false'); } }
    const b = card.querySelector('.fold'); b.textContent = yes ? '+' : '–'; b.setAttribute('aria-expanded', String(!yes)); b.title = yes ? 'Open this card' : 'Fold this card';
    relayout(false);
  }
  for (const card of [tool, detail]) card.querySelector('.fold').onclick = () => fold(card, !card.classList.contains('folded'));
  function relayout(reset) {
    const before = { s: view.s, wx: null };
    const sc = scales(view.s); before.wx = ((inset.l + W - inset.r) / 2 - view.ox) / sc.sx; const we = (view.gy - (inset.t + G0) / 2) / sc.sy, atHome = view.s <= 1.001;
    measure(); skyAt = -1;
    if (reset || atHome) home(false);
    else { const s2 = scales(view.s); view.ox = (inset.l + W - inset.r) / 2 - before.wx * s2.sx; view.gy = (inset.t + G0) / 2 + we * s2.sy; clampView(); }
    dirty = true;
  }
  addEventListener('resize', () => relayout(false));

  /* ---------- tabs ---------- */
  function setTab(t) {
    state.tab = t;
    for (const b of document.querySelectorAll('.tabs button')) b.setAttribute('aria-pressed', String(b.dataset.tab === t));
    for (const k of ['nuc', 'line', 'mat']) $('#tab-' + k).hidden = k !== t;
    dirty = true; overDirty = true; relayout(false);
  }
  for (const b of document.querySelectorAll('.tabs button')) b.onclick = () => { setTab(b.dataset.tab); if (b.dataset.tab === 'mat' && !state.mat) preset(0); };

  /* ---------- find a nucleus ---------- */
  const STARTERS = ['H1', 'Ar40', 'Fe56', 'Cl35', 'Cd113', 'Gd157', 'Pb208'];
  function hitButton(n, w, v, cls, onclick) {
    const li = el('li'), b = el('button'); b.type = 'button';
    const nn = el('span', 'n'); nn.append(nuc(n.a, n.sym)); b.append(nn, el('span', 'w', w), el('span', 'v' + (cls ? ' ' + cls : ''), v)); b.onclick = onclick; li.append(b); return li;
  }
  function runNuc() {
    const q = $('#q-nuc').value, list = $('#nuc-list'); list.replaceChildren();
    const found = q.trim() ? findNucleus(q).slice(0, 40) : STARTERS.map(s => findNucleus(s)[0]);
    for (const d of found) list.append(hitButton(d, d.element + (d.tag ? ' · ' + d.tag.toLowerCase() : ''), d.n.toLocaleString('en-US') + (d.n === 1 ? ' line' : ' lines'), '', () => choose(d)));
    if (q.trim() && !found.length) list.append(el('li', 'count', 'CapGam has no target like that.'));
    return found;
  }
  $('#q-nuc').addEventListener('input', runNuc);
  $('#q-nuc').addEventListener('keydown', e => { if (e.key === 'Enter') { const f = runNuc(); if (f.length) choose(f[0]); } });

  /* ---------- find a line ---------- */
  function runLine() {
    const e0 = parseFloat($('#q-e').value), tol = Math.abs(parseFloat($('#q-tol').value)), list = $('#line-list'), cnt = $('#line-count');
    list.replaceChildren(); cnt.classList.remove('err');
    if (!isFinite(e0)) { state.beam = null; cnt.textContent = 'Type an energy to sweep the city at that height.'; overDirty = true; return; }
    if (!isFinite(tol)) { state.beam = null; cnt.textContent = 'Give a window, like 1 keV.'; cnt.classList.add('err'); overDirty = true; return; }
    const hits = findLines(e0, tol);
    hits.sort(state.sort === 'r' ? (a, b) => (b.r == null ? -1 : b.r) - (a.r == null ? -1 : a.r) : (a, b) => Math.abs(a.dE) - Math.abs(b.dE));
    state.beam = { e: e0, tol, hits };
    const nds = new Set(hits.map(h => h.d.k)).size;
    cnt.textContent = hits.length ? hits.length.toLocaleString('en-US') + (hits.length === 1 ? ' line' : ' lines') + ' in ' + nds + (nds === 1 ? ' dataset' : ' datasets') + ' within ±' + tol + ' keV' + (hits.length > 150 ? '. The first 150:' : '.') : 'No listed line within ±' + tol + ' keV.';
    for (const h of hits.slice(0, 150)) {
      const d = h.d, j = h.j;
      list.append(hitButton(d, fmtTok(d.toks[j]) + ' keV', d.I[j] == null ? 'no intensity' : d.abs ? fmtNum(d.I[j], 3) + ' /100' : fmtNum(h.r, 3) + '% rel.', d.P[j] === '1' ? 'pri' : '', () => choose(d, j)));
    }
    overDirty = true; writeHash();
  }
  $('#q-e').addEventListener('input', runLine); $('#q-tol').addEventListener('input', runLine);
  for (const b of document.querySelectorAll('.sort button')) b.onclick = () => { state.sort = b.dataset.sort; for (const o of document.querySelectorAll('.sort button')) o.setAttribute('aria-pressed', String(o === b)); runLine(); };

  /* ---------- mix a material ---------- */
  const PRESETS = [
    ['Water', 'H2O'], ['Water + 0.1% Gd', 'H2O 99.9 + Gd 0.1'], ['Liquid argon', 'Ar'], ['Heavy water + 0.2% salt', 'D2O 99.8 + NaCl 0.2'],
    ['Polyethylene', 'CH2'], ['Steel: 72 Fe, 18 Cr, 10 Ni', 'Fe 72 + Cr 18 + Ni 10'], ['Copper', 'Cu'], ['Lead', 'Pb'], ['Germanium', 'Ge'],
  ];
  function preset(k) { $('#q-mat').value = PRESETS[k][1]; runMat(); }
  PRESETS.forEach(([name], k) => { const b = el('button', '', name); b.type = 'button'; b.onclick = () => preset(k); $('#presets').append(b); });
  function runMat() {
    const text = $('#q-mat').value, msg = $('#mat-msg'), out = $('#mat-out'); out.replaceChildren(); msg.classList.remove('err'); msg.textContent = '';
    [...$('#presets').children].forEach((b, k) => b.setAttribute('aria-pressed', String(PRESETS[k][1] === text.trim())));
    if (!text.trim()) { state.mat = null; dirty = true; return; }
    const p = parseMaterial(text);
    if (p.error) { state.mat = null; msg.textContent = p.error; msg.classList.add('err'); dirty = true; return; }
    const res = mix(p.comps), shareOf = new Map(), cum = [];
    let c = 0; for (const r of res.rows) { shareOf.set(r.z * 1000 + r.a, r.share); c += r.share; cum.push({ c, d: r.sp.all[0] }); }
    state.mat = { res, shareOf, cum, text: text.trim() };
    rain.length = 0; flash.clear();
    out.append(el('h3', '', 'Where 100 captured neutrons go'));
    const rows = res.rows.filter(r => r.share >= 0.0005), rest = res.rows.length - rows.length;
    for (const r of rows.slice(0, 14)) {
      const b = el('button', 'share'); b.type = 'button'; const bar = el('span', 'bar'), fill = el('i'); fill.style.width = Math.max(1, r.share * 100) + '%'; bar.append(fill);
      const rn = el('span', 'n'); rn.append(nuc(r.a, C.sym[r.z])); b.append(rn, bar, el('span', 'p', pct(r.share))); b.title = 'σ ' + fmtXs(r.sp.all[0]) + ', abundance ' + +(r.ab * 100).toPrecision(4) + ' %'; b.onclick = () => choose(r.sp.all[0]);
      out.append(b);
    }
    if (rest > 0 || rows.length > 14) out.append(el('p', 'note', 'and ' + (res.rows.length - Math.min(14, rows.length)) + ' more, each under ' + (rows.length > 14 ? pct(rows[13].share) : '0.05%') + '.'));
    if (res.warn.length) out.append(el('p', 'note warn', 'CapGam lists radiative capture only. In ' + res.warn.join(', ') + ' most slow neutrons are absorbed another way, so these are shares of the captures that give gamma rays.'));
    const miss = res.missing.filter(m => m.ab >= 1e-5);
    if (miss.length) out.append(el('p', 'note', 'Left out: ' + miss.map(m => m.name + ' (' + +(m.ab * 100).toPrecision(2) + '% of its element, ' + m.why + ')').join('; ') + '.'));
    if (res.lines.length) {
      out.append(el('h3', '', 'Brightest lines, per 100 captures in this material'));
      const ul = el('ul', 'hits');
      for (const l of res.lines.slice(0, 12)) ul.append(hitButton(l.d, fmtTok(l.d.toks[l.j]) + ' keV', fmtNum(l.I, 3), l.d.P[l.j] === '1' ? 'pri' : '', () => choose(l.d, l.j)));
      out.append(ul);
    }
    if (res.covered < 0.995) out.append(el('p', 'note', 'These lines stand for ' + (res.covered * 100).toFixed(1) + '% of the captures. The rest fall on targets whose intensities CapGam gives only in relative units.'));
    dirty = true; overDirty = true; writeHash();
  }
  $('#q-mat').addEventListener('input', runMat);

  /* ---------- the bar ---------- */
  const midpoint = () => [(inset.l + W - inset.r) / 2, (inset.t + G0) / 2];
  $('#b-home').onclick = () => home(true);
  $('#b-in').onclick = () => zoomAt(...midpoint(), 1.7);
  $('#b-out').onclick = () => zoomAt(...midpoint(), 1 / 1.7);
  const about = $('#about');
  $('#b-about').onclick = () => about.showModal();
  if (!('closedBy' in HTMLDialogElement.prototype)) {   // click outside to close, where closedby="any" is not supported: test the pointer position, press and release
    const outside = e => { const r = about.getBoundingClientRect(); return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom; };
    let pressedOutside = false;
    about.addEventListener('pointerdown', e => { pressedOutside = outside(e); });
    about.addEventListener('pointerup', e => { if (pressedOutside && outside(e)) about.close(); });
  }
  $('#a-date').textContent = new Date(C.baked + 'T12:00:00').toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });

  /* ---------- a link that remembers ---------- */
  let hashReady = false, hashTimer = 0;
  function writeHash() {
    if (!hashReady) return;
    clearTimeout(hashTimer);
    hashTimer = setTimeout(() => {
      const p = new URLSearchParams();
      if (state.sel) p.set('n', state.sel.sym + state.sel.a + (state.sel.sib > 1 ? '.' + (state.sel.sibIndex + 1) : ''));
      if (state.tab === 'line' && state.beam) { p.set('e', String(state.beam.e)); p.set('tol', String(state.beam.tol)); }
      if (state.tab === 'mat' && state.mat) p.set('m', state.mat.text);
      const s = p.toString();
      try { history.replaceState(null, '', s ? '#' + s : location.pathname + location.search); } catch { /* a file opened from disk may refuse */ }
    }, 250);
  }
  function readHash() {
    const p = new URLSearchParams(location.hash.slice(1));
    if (p.get('m')) { setTab('mat'); $('#q-mat').value = p.get('m'); runMat(); }
    if (p.get('e')) { setTab('line'); $('#q-e').value = p.get('e'); if (p.get('tol')) $('#q-tol').value = p.get('tol'); runLine(); }
    if (p.get('n')) { const [name, k] = p.get('n').split('.'); const f = findNucleus(name).filter(d => (d.sym + d.a).toLowerCase() === name.toLowerCase()); const d = f[(+k || 1) - 1] || f[0]; if (d) choose(d); }
  }

  /* ---------- go ---------- */
  measure(); home(false); runNuc(); runLine();
  readHash(); hashReady = true;
  drawCity(); dirty = false; drawWater(0); drawOver(0);   // a first picture that does not wait for an animation frame
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { relayout(false); });
  requestAnimationFrame(frame);
  window.SKY = { view, state, scales, choose, setTab, DS, home, bench: () => { const t = performance.now(); drawCity(); return performance.now() - t; } };
})();
