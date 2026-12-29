/* A particle's decay table, grown and drawn as a plant.

   grow()   follows the table: a particle, its channels, their daughters, down to what does not decay.
   layout() gives every piece a length, a thickness and a direction as seen by the particle at rest.
   place()  folds those directions forward for a particle in flight and returns the points.
   paint()  draws: tapered stems in a wash with an ink edge, then what hangs on them.               */
(function (root) {
  'use strict';
  const F = root.FLORA;
  const DEG = Math.PI / 180;

  const TMAX = 11;                 // thickness of a stem that every decay passes through
  const thick = w => TMAX * Math.sqrt(w);   // so cross-sections add: a fork's branches sum to its stem

  function rng(seed) {             // mulberry32: the same plant every time
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /* ---------- grow ---------- */

  function grow(code, pMin, cap) {
    let n = 0;
    function particle(code, w, gen) {
      n++;
      const ch = F.channels(code);
      const node = { code, w, gen, organ: null, ch: [], tips: 1 };
      if (!ch.length) { node.organ = F.organ(code); return node; }
      if (w < pMin || gen > 10 || n > cap) { node.organ = 'cut'; node.tips = 0.4; return node; }
      let tips = 0, hairs = 0;
      for (const c of ch) {
        const wc = w * c.br, o = { br: c.br, w: wc, i: c.i, ds: c.ds, old: !F.fromPDG(c), kids: null, tips: 0.3 };
        if ((wc >= pMin || gen === 0) && n <= cap) {          // the particle's own channels are always shown with their daughters
          o.kids = c.ds.map(d => particle(d, wc, gen + 1));
          o.tips = o.kids.reduce((s, k) => s + k.tips, 0);
        } else if (++hairs > 14) continue;            // a fringe of rare channels, the rest left off
        node.ch.push(o);
        tips += o.tips;
      }
      node.tips = tips;
      return node;
    }
    const tree = particle(code, 1, 0);
    tree.count = n;
    return tree;
  }

  /* ---------- layout (directions as in the rest frame of the particle at the root) ---------- */

  function layout(tree) {
    const S = [], rnd = rng(Math.abs(tree.code) * 2654435761);
    const jit = a => (rnd() - 0.5) * 2 * a;

    function add(o) {
      const p = o.parent >= 0 ? S[o.parent] : null;
      o.d0 = p ? p.d1 : 0;
      o.d1 = o.d0 + o.len;
      o.bend = jit(o.kind === 'pet' ? 0.2 : 0.07 + 0.12 * (1 - Math.min(1, o.t0 / 5)));      // thin shoots wander more than thick stems
      o.tone = rnd();
      S.push(o);
      return S.length - 1;
    }

    function particle(node, parent, a, rootCh) {
      const fam = F.family(node.code), isRoot = parent < 0, t = thick(node.w);
      if (node.organ) {
        add({ parent, a, len: node.organ === 'cut' ? 12 : 13 + rnd() * 5, t0: Math.min(t, 1.6), t1: Math.min(t, 1.0) * 0.7,
          kind: 'pet', fam, code: node.code, w: node.w, rootCh, organ: node.organ, flip: rnd() < 0.5 });
        return;
      }
      const stem = add({ parent, a, len: isRoot ? 128 : 56 * Math.pow(0.84, node.gen - 1) * (0.7 + 0.3 * Math.sqrt(node.w)),
        root: isRoot, t0: t, t1: t * 0.93, kind: 'stem', fam, code: node.code, w: node.w, rootCh });

      // the fork: one branch per channel, the commonest in the middle, the rest alternating outward
      const ch = node.ch, n = ch.length;
      const span = (isRoot ? 320 : Math.min(170, 40 + 24 * (n - 1))) * DEG;
      const wt = ch.map(c => (c.kids ? Math.pow(c.tips, 0.55) : 0.28));
      const tot = wt.reduce((s, x) => s + x, 0);
      const off = new Array(n).fill(0);
      if (n > 1) {
        let R = wt[0] / tot * span / 2, L = -R;
        for (let i = 1; i < n; i++) {
          const s = wt[i] / tot * span;
          if (i % 2) { off[i] = R + s / 2; R += s; } else { off[i] = L - s / 2; L -= s; }
        }
        // balance: the directions, weighted by branching ratio, point straight on
        let m = 0, b = 0;
        for (let i = 0; i < n; i++) { m += ch[i].br * off[i]; b += ch[i].br; }
        m /= b;
        for (let i = 0; i < n; i++) off[i] -= m;
      }
      for (let i = 0; i < n; i++) {
        const c = ch[i], dir = a + off[i] + (n > 1 ? jit(3 * DEG) : 0), tc = thick(c.w);
        const br = add({ parent: stem, a: dir,
          len: c.kids ? 72 * Math.pow(0.84, node.gen) * (0.5 + 0.5 * Math.sqrt(c.br)) : 18 * Math.pow(0.9, node.gen) * (0.7 + rnd() * 0.6),
          t0: tc, t1: tc * 0.9, kind: c.kids ? 'branch' : 'hair', fam, code: node.code, w: c.w,
          rootCh: isRoot ? c.i : rootCh, ch: c, old: c.old, knot: !!c.kids });
        if (!c.kids) continue;
        // the knot: the daughters of this channel leave together, the bushiest in the middle
        const kids = c.kids.slice().sort((p, q) => q.tips - p.tips), m = kids.length;
        const fan = m === 1 ? 0 : Math.min(150, 20 + 34 * (m - 1)) * DEG;
        const slots = kids.map((_, j) => (m === 1 ? 0 : -fan / 2 + fan * j / (m - 1))).sort((p, q) => Math.abs(p) - Math.abs(q));
        const side = rnd() < 0.5 ? 1 : -1;
        kids.forEach((k, j) => particle(k, br, dir + side * slots[j] + jit(4 * DEG), isRoot ? c.i : rootCh));
      }
    }
    particle(tree, -1, 0, -1);
    let reach = 0;
    for (const s of S) reach = Math.max(reach, s.d1);
    S.reach = reach;
    return S;
  }

  /* ---------- place: fold the directions forward for rapidity y ----------
     A direction at angle a from the line of flight is seen at f, with tan(f/2) = exp(-y) tan(a/2):
     the aberration of light. The first stem, the particle's own flight, grows with beta*gamma. */

  function place(S, y) {
    const k = Math.exp(-y), g = 1 - Math.exp(-Math.sinh(y) / 1.1);
    const n = S.length, X = new Float32Array(n * 4), A = new Float32Array(n);
    let x0 = 0, x1 = 0, y0 = 0, y1 = 0;
    for (let i = 0; i < n; i++) {
      const s = S[i];
      let a = s.a % (2 * Math.PI);
      if (a > Math.PI) a -= 2 * Math.PI; else if (a < -Math.PI) a += 2 * Math.PI;
      const f = 2 * Math.atan(k * Math.tan(a / 2));
      const len = s.root ? s.len * g : s.len;
      const px = s.parent >= 0 ? X[s.parent * 4 + 2] : 0, py = s.parent >= 0 ? X[s.parent * 4 + 3] : 0;
      const ex = px + len * Math.sin(f), ey = py - len * Math.cos(f);
      X[i * 4] = px; X[i * 4 + 1] = py; X[i * 4 + 2] = ex; X[i * 4 + 3] = ey; A[i] = f;
      if (ex < x0) x0 = ex; if (ex > x1) x1 = ex; if (ey < y0) y0 = ey; if (ey > y1) y1 = ey;
    }
    const pad = 20;
    return { X, A, x0: x0 - pad, x1: x1 + pad, y0: y0 - pad, y1: y1 + pad + 8 };
  }

  /* ---------- paint ---------- */

  const INK = '59,42,26';
  const WASH = {             // one wash per kind of particle, three tones each
    lepton: ['#5f7d3c', '#6c8a45', '#557235'],
    meson: ['#94803c', '#a08a45', '#877436'],
    baryon: ['#8a5234', '#96603f', '#7c482d'],
    boson: ['#4f6f7d', '#5b7b88', '#466471'],
    quark: ['#77765f', '#83826a', '#6b6a55'],
    gen: ['#77765f', '#83826a', '#6b6a55'],
    diquark: ['#77765f', '#83826a', '#6b6a55'],
  };
  const FLAVOUR = { 12: '#3c5c93', 14: '#4f8a4a', 16: '#b5452f' };
  const PAPER = '#f4ecd6';

  function organs(ctx, type, code, x, y, ang, s, flip) {
    const anti = code < 0, a = Math.abs(code);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(ang);                 // local "up" (-y) points along the stalk
    ctx.scale(s, s);
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    const ink = al => 'rgba(' + INK + ',' + al + ')';
    if (type === 'flower') {                                   // photon
      for (let i = 0; i < 5; i++) {
        ctx.save(); ctx.translate(0, -4.5); ctx.rotate(i * 72 * DEG + 0.3);
        ctx.beginPath(); ctx.ellipse(0, -4.2, 2.5, 4.2, 0, 0, 7);
        ctx.fillStyle = 'rgba(232,186,44,.9)'; ctx.fill();
        ctx.strokeStyle = ink(.55); ctx.lineWidth = .55; ctx.stroke();
        ctx.restore();
      }
      ctx.beginPath(); ctx.arc(0, -4.5, 1.9, 0, 7); ctx.fillStyle = '#a4691a'; ctx.fill();
    } else if (type === 'berry') {                             // electron
      ctx.beginPath(); ctx.arc(0, -4.6, 4.4, 0, 7);
      if (anti) { ctx.fillStyle = PAPER; ctx.fill(); ctx.strokeStyle = '#3c5c93'; ctx.lineWidth = 1.5; ctx.stroke(); }
      else { ctx.fillStyle = '#3c5c93'; ctx.fill(); ctx.strokeStyle = ink(.7); ctx.lineWidth = .6; ctx.stroke();
        ctx.beginPath(); ctx.arc(-1.4, -6, 1.1, 0, 7); ctx.fillStyle = 'rgba(255,255,255,.55)'; ctx.fill(); }
    } else if (type === 'seed') {                              // neutrino: a winged seed, already let go
      const col = FLAVOUR[a];
      ctx.translate(0, -5); ctx.rotate((flip ? 1 : -1) * 0.5);
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.bezierCurveTo(5.5, -3, 6, -12, 1.5, -17); ctx.bezierCurveTo(-1.5, -12, -2, -5, 0, 0);
      if (anti) { ctx.fillStyle = PAPER; ctx.fill(); ctx.strokeStyle = col; ctx.lineWidth = 1.2; ctx.stroke(); }
      else { ctx.globalAlpha = .62; ctx.fillStyle = col; ctx.fill(); ctx.globalAlpha = 1; ctx.strokeStyle = ink(.6); ctx.lineWidth = .55; ctx.stroke(); }
      ctx.beginPath(); ctx.moveTo(0.3, -1.5); ctx.quadraticCurveTo(1.6, -8, 1.4, -15); ctx.strokeStyle = anti ? col : ink(.45); ctx.lineWidth = .45; ctx.stroke();
      ctx.beginPath(); ctx.ellipse(0, 0, 2, 2.6, 0, 0, 7); ctx.fillStyle = anti ? PAPER : col; ctx.fill(); ctx.strokeStyle = anti ? col : ink(.7); ctx.lineWidth = anti ? 1.1 : .6; ctx.stroke();
    } else if (type === 'hip') {                               // proton
      ctx.beginPath(); ctx.ellipse(0, -5.6, 5, 5.6, 0, 0, 7);
      if (anti) { ctx.fillStyle = PAPER; ctx.fill(); ctx.strokeStyle = '#b3382b'; ctx.lineWidth = 1.5; ctx.stroke(); }
      else { ctx.fillStyle = '#b3382b'; ctx.fill(); ctx.strokeStyle = ink(.7); ctx.lineWidth = .6; ctx.stroke();
        ctx.beginPath(); ctx.arc(-1.7, -7.4, 1.3, 0, 7); ctx.fillStyle = 'rgba(255,255,255,.45)'; ctx.fill(); }
      ctx.strokeStyle = anti ? '#b3382b' : ink(.8); ctx.lineWidth = .8;
      for (const dx of [-2, 0, 2]) { ctx.beginPath(); ctx.moveTo(0, -11); ctx.lineTo(dx, -13.6); ctx.stroke(); }
    } else if (type === 'nut') {                               // neutron
      ctx.beginPath(); ctx.ellipse(0, -6.4, 4.2, 5.6, 0, 0, 7);
      if (anti) { ctx.fillStyle = PAPER; ctx.fill(); ctx.strokeStyle = '#8a5f33'; ctx.lineWidth = 1.5; ctx.stroke(); }
      else { ctx.fillStyle = '#a87a45'; ctx.fill(); ctx.strokeStyle = ink(.7); ctx.lineWidth = .6; ctx.stroke(); }
      ctx.beginPath(); ctx.moveTo(-4.4, -4.2); ctx.quadraticCurveTo(0, -1.2, 4.4, -4.2); ctx.quadraticCurveTo(4.6, 0.6, 0, 0.6); ctx.quadraticCurveTo(-4.6, 0.6, -4.4, -4.2);
      ctx.fillStyle = anti ? PAPER : '#6d4a26'; ctx.fill(); ctx.strokeStyle = anti ? '#8a5f33' : ink(.7); ctx.lineWidth = anti ? 1.2 : .6; ctx.stroke();
    } else if (type === 'tendril') {                           // quarks and gluons: the table stops here
      const d = flip ? 1 : -1;
      ctx.beginPath(); ctx.moveTo(0, 0);
      let px = 0, py = -5; ctx.lineTo(px, py);
      for (let t = 0; t <= 1; t += 0.04) {
        const r = 5.2 * (1 - t) + 0.6, th = t * 3.6 * Math.PI;
        ctx.lineTo(d * (5.2 - r * Math.cos(th)) * 1, -5 - r * Math.sin(th) - t * 1.5);
      }
      ctx.strokeStyle = anti ? 'rgba(86,104,80,.75)' : 'rgba(70,88,64,.95)'; ctx.lineWidth = anti ? .7 : 1.05; ctx.stroke();
    } else if (type === 'bud') {
      ctx.beginPath(); ctx.ellipse(0, -3, 2, 3.2, 0, 0, 7); ctx.fillStyle = ink(.55); ctx.fill();
    }
    ctx.restore();
  }

  /* o: scale, ox, oy (where the root sits, CSS px), dpr, grow (0..1 or undefined), only (root channel to keep in full ink),
        trail (segment index: redraw the way to it in red) */
  function paint(ctx, S, pl, o) {
    const sc = o.scale, X = pl.X, A = pl.A, n = S.length;
    const lim = o.grow === undefined || o.grow >= 1 ? Infinity : o.grow * (S.reach + 30);
    ctx.setTransform(o.dpr * sc, 0, 0, o.dpr * sc, o.dpr * o.ox, o.dpr * o.oy);
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    const px = 1 / sc;                                  // one CSS pixel, in plant units

    // roots: a pressed specimen keeps a tuft of them
    if (!o.noRoot) {
      const r = rng(S[0].code * 7 + 3);
      ctx.strokeStyle = 'rgba(96,68,40,.8)';
      for (let i = 0; i < 5; i++) {
        const a = (i - 2) * 0.34 + (r() - 0.5) * 0.2, L = 9 + r() * 12;
        ctx.lineWidth = Math.max(0.5 * px, 1.3 - i * 0.12);
        ctx.beginPath(); ctx.moveTo(0, 0);
        ctx.quadraticCurveTo(Math.sin(a) * L * 0.5 + (r() - 0.5) * 6, L * 0.55, Math.sin(a) * L, Math.cos(a) * L);
        ctx.stroke();
      }
    }

    const dimmed = s => o.only !== undefined && o.only !== null && s.rootCh !== o.only && s.rootCh !== -1;

    for (let i = 0; i < n; i++) {
      const s = S[i];
      if (s.d0 >= lim) continue;
      let ax = X[i * 4], ay = X[i * 4 + 1], bx = X[i * 4 + 2], by = X[i * 4 + 3];
      const dx = bx - ax, dy = by - ay, len = Math.hypot(dx, dy);
      if (len < 0.01) continue;
      const nx = -dy / len, ny = dx / len;
      let cx = (ax + bx) / 2 + nx * s.bend * len, cy = (ay + by) / 2 + ny * s.bend * len;
      let t1 = s.t1;
      if (s.d1 > lim) {                                 // still growing: draw the first part of the curve
        const f = (lim - s.d0) / (s.d1 - s.d0), u = 1 - f;
        const qx = u * u * ax + 2 * u * f * cx + f * f * bx, qy = u * u * ay + 2 * u * f * cy + f * f * by;
        cx = ax + (cx - ax) * f; cy = ay + (cy - ay) * f; bx = qx; by = qy;
        t1 = s.t0 + (s.t1 - s.t0) * f;
      }
      ctx.globalAlpha = dimmed(s) ? 0.16 : 1;
      const wash = WASH[s.fam][s.tone < 0.33 ? 1 : s.tone < 0.66 ? 0 : 2];
      if (s.t0 * sc >= 1.7 && s.kind !== 'pet') {       // a ribbon: wash inside, ink on the edges, heavier on the shaded side
        const h0 = s.t0 / 2, h1 = t1 / 2, hm = (h0 + h1) / 2;
        ctx.beginPath();
        ctx.moveTo(ax + nx * h0, ay + ny * h0);
        ctx.quadraticCurveTo(cx + nx * hm, cy + ny * hm, bx + nx * h1, by + ny * h1);
        ctx.lineTo(bx - nx * h1, by - ny * h1);
        ctx.quadraticCurveTo(cx - nx * hm, cy - ny * hm, ax - nx * h0, ay - ny * h0);
        ctx.closePath();
        const al = ctx.globalAlpha;
        if (s.old) ctx.globalAlpha = al * 0.3;          // not from the PDG: a pale wash and a dashed edge
        ctx.fillStyle = wash; ctx.fill();
        ctx.globalAlpha = al;
        if (s.old) ctx.setLineDash([4 * px, 3.5 * px]);
        const lit = nx < 0 ? 1 : -1;                    // light from the upper left
        ctx.beginPath(); ctx.moveTo(ax + nx * h0 * lit, ay + ny * h0 * lit);
        ctx.quadraticCurveTo(cx + nx * hm * lit, cy + ny * hm * lit, bx + nx * h1 * lit, by + ny * h1 * lit);
        ctx.strokeStyle = 'rgba(' + INK + ',.38)'; ctx.lineWidth = 0.55 * px; ctx.stroke();
        ctx.beginPath(); ctx.moveTo(ax - nx * h0 * lit, ay - ny * h0 * lit);
        ctx.quadraticCurveTo(cx - nx * hm * lit, cy - ny * hm * lit, bx - nx * h1 * lit, by - ny * h1 * lit);
        ctx.strokeStyle = 'rgba(' + INK + ',.78)'; ctx.lineWidth = 0.95 * px; ctx.stroke();
        ctx.setLineDash([]);
        if (s.t0 * sc > 5 && !s.old) {                            // a pale streak down a thick stem
          ctx.beginPath(); ctx.moveTo(ax + nx * h0 * lit * 0.35, ay + ny * h0 * lit * 0.35);
          ctx.quadraticCurveTo(cx + nx * hm * lit * 0.35, cy + ny * hm * lit * 0.35, bx + nx * h1 * lit * 0.35, by + ny * h1 * lit * 0.35);
          ctx.strokeStyle = 'rgba(255,250,225,.3)'; ctx.lineWidth = s.t0 * 0.2; ctx.stroke();
        }
      } else {
        if (s.old) ctx.setLineDash([3 * px, 3.5 * px]);
        ctx.beginPath(); ctx.moveTo(ax, ay); ctx.quadraticCurveTo(cx, cy, bx, by);
        const w = Math.max(s.kind === 'pet' ? Math.min(s.t0, 1.3) : s.t0, 0.55 * px);
        ctx.strokeStyle = wash; ctx.lineWidth = w + 0.5 * px; ctx.stroke();
        ctx.strokeStyle = 'rgba(' + INK + ',' + (s.kind === 'hair' ? .5 : .62) + ')'; ctx.lineWidth = Math.max(0.5 * px, w * 0.45); ctx.stroke();
        ctx.setLineDash([]);
      }
      if (s.knot && s.d1 <= lim) {
        ctx.beginPath(); ctx.arc(bx, by, Math.max(1.25 * px, s.t1 * 0.62), 0, 7);
        ctx.fillStyle = 'rgba(' + INK + ',.82)'; ctx.fill();
      }
    }

    // what hangs at the ends
    const os = Math.max(1, Math.min(1.5, 1.05 / Math.sqrt(sc)));    // kept readable on small plants
    for (let i = 0; i < n; i++) {
      const s = S[i];
      if (!s.organ || s.organ === 'cut' || s.d1 > lim) continue;
      const pop = Math.min(1, (lim - s.d1) / 26);
      ctx.globalAlpha = dimmed(s) ? 0.16 : 1;
      organs(ctx, s.organ, s.code, X[i * 4 + 2], X[i * 4 + 3], A[i], os * pop * (0.82 + 0.18 * Math.min(1, Math.sqrt(s.w) * 3)), s.flip);
    }
    ctx.globalAlpha = 1;

    if (o.trail !== undefined && o.trail !== null && o.trail >= 0) {       // the way from the root to one piece, in red
      ctx.strokeStyle = 'rgba(178,44,30,.9)'; ctx.lineWidth = 2 * px;
      for (let i = o.trail; i >= 0; i = S[i].parent) {
        const ax = X[i * 4], ay = X[i * 4 + 1], bx = X[i * 4 + 2], by = X[i * 4 + 3];
        const dx = bx - ax, dy = by - ay, len = Math.hypot(dx, dy) || 1, s = S[i];
        ctx.beginPath(); ctx.moveTo(ax, ay);
        ctx.quadraticCurveTo((ax + bx) / 2 - dy / len * s.bend * len, (ay + by) / 2 + dx / len * s.bend * len, bx, by);
        ctx.stroke();
      }
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  }

  /* the piece nearest a point (plant units), or -1 */
  function pick(S, pl, x, y, tol) {
    let best = -1, bd = tol * tol;
    const X = pl.X;
    for (let i = 0; i < S.length; i++) {
      const ax = X[i * 4], ay = X[i * 4 + 1], bx = X[i * 4 + 2], by = X[i * 4 + 3];
      const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
      let t = l2 ? ((x - ax) * dx + (y - ay) * dy) / l2 : 0;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const ex = S[i].organ && S[i].organ !== 'cut' ? 9 : 0;          // an organ reaches past the end of its stalk
      const qx = ax + dx * t, qy = ay + dy * t, d = (x - qx) * (x - qx) + (y - qy) * (y - qy) - (t === 1 ? ex * ex : 0);
      if (d < bd) { bd = d; best = i; }
    }
    return best;
  }

  /* a piece of branch as paint() draws it, for the key: with a PDG value, and without */
  function twig(canvas, old) {
    const S = [{ parent: -1, d0: 0, d1: 30, bend: 0.06, tone: 0.5, t0: 8, t1: 7.2, kind: 'branch', fam: 'meson', old }];
    canvas.style.width = '40px'; canvas.style.height = '18px';
    const dpr = Math.min(root.devicePixelRatio || 1, 2);
    canvas.width = 40 * dpr; canvas.height = 18 * dpr;
    paint(canvas.getContext('2d'), S, { X: [3, 11, 37, 7], A: [0] }, { scale: 1, ox: 0, oy: 0, dpr, noRoot: true });
  }

  /* one organ on a small canvas, for the key and the lists */
  function icon(canvas, type, code, size) {
    const dpr = Math.min(root.devicePixelRatio || 1, 2), s = size || 30;
    canvas.width = s * dpr; canvas.height = s * dpr; canvas.style.width = s + 'px'; canvas.style.height = s + 'px';
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const k = s / 30;
    ctx.strokeStyle = 'rgba(' + INK + ',.6)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(s / 2, s - 2 * k); ctx.lineTo(s / 2, s - 9 * k); ctx.stroke();
    organs(ctx, type, code, s / 2, s - 9 * k, 0, 1.25 * k, true);
  }

  Object.assign(F, { grow, layout, place, paint, pick, icon, twig, thick });
})(typeof window !== 'undefined' ? window : globalThis);
