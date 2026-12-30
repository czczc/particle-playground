/* Stopping Power: the page. The calculation is core.js (window.STOP); this file asks, draws and writes.
   The picture is a frame from a bubble chamber: each particle's track as long as its range, to scale, with bubbles as
   dense as its mean energy loss. Under it are the same numbers as a table, and beside it the curves they are points of. */
(function () {
  'use strict';
  const S = window.STOP, $ = s => document.querySelector(s), NS = 'http://www.w3.org/2000/svg';
  // a colour for each particle, in a fixed order; the second particle of a colour is dashed on the chart, rings on the film
  const LOOK = { mu: ['1', 0], pi: ['2', 0], K: ['3', 0], p: ['4', 0], d: ['5', 0], t: ['5', 1], alpha: ['6', 0], 'He-3': ['6', 1], 'e-': ['7', 0], 'e+': ['7', 1] };
  const FILM = ['', '#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#0aac23', '#9887ef'];      // the dark set of style.css
  const L = 62, R = 14, T = 10, B = 42, POINTS = 240;
  let W = 640, H = 420;      // the chart's size, that of the room it has
  const state = {
    material: S.find('argon_liquid'), table: null, shown: new Set(['mu', 'pi', 'K', 'p', 'e-']), beam: 100, field: 0, depth: null,
    view: 'loss', per: 'length', radiative: true, xlog: true, ylog: true, zoom: null, cross: null,
  };
  // a material of the reader's own, made from its recipe (static/own.js); it keeps the recipe for its page and its place in the list
  const compose = r => Object.assign(S.custom({ name: r.name, lines: r.made, density: +r.density, state: r.state === 'gas' ? 'gas' : 'solid', i: +r.i || 0 }), { recipe: r });
  // a material's page links here with #m=argon_liquid, that of one's own with its recipe
  const asked = S.find(new URLSearchParams(location.hash.slice(1)).get('m')), sent = window.OWN.read(location.hash.slice(1));
  if (asked) state.material = asked;
  else if (sent) try { state.material = compose(sent); } catch { /* a recipe that cannot be read: liquid argon */ }
  let drawn = null;         // what the chart shows now: {list, x, y, full, sx, sy, px}
  let shot = null;          // what the picture shows now: {lanes, tracks, left, scale, longest}

  // ---- words and numbers ----

  const el = (tag, attrs = {}, ...kids) => {
    const node = attrs.svg ? document.createElementNS(NS, tag) : document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) if (k !== 'svg' && v !== null && v !== false) node.setAttribute(k, v);
    node.append(...kids);
    return node;
  };
  const g = (tag, attrs, ...kids) => el(tag, { ...attrs, svg: true }, ...kids);
  const sup = n => String(n).replace(/[-0-9]/g, c => '⁻⁰¹²³⁴⁵⁶⁷⁸⁹'['-0123456789'.indexOf(c)]);
  function fig(x, n = 4) {
    if (x === null || !Number.isFinite(x)) return '–';
    if (x === 0) return '0';
    const a = Math.abs(x);
    if (a >= 1e5 || a < 1e-3) { const [m, e] = x.toExponential(n - 1).split('e'); return `${m}×10${sup(+e)}`; }
    return String(+x.toPrecision(n));
  }
  function energy(t, n = 4) {
    const [div, unit] = t >= 1e6 ? [1e6, 'TeV'] : t >= 1e3 ? [1e3, 'GeV'] : t >= 1 ? [1, 'MeV'] : [1e-3, 'keV'];
    return `${+(t / div).toPrecision(n)} ${unit}`;
  }
  const units = () => state.per === 'length' ? { loss: 'MeV/cm', range: 'cm' } : { loss: 'MeV cm²/g', range: 'g/cm²' };
  const density = () => state.per === 'length' ? state.material.density : 1;
  const tableOf = P => P.name === 'mu' ? state.table : null;
  const lossOf = P => S.losses(P, state.material, tableOf(P), !state.radiative);
  const rangeOf = P => S.ranger(P, state.material, tableOf(P), !state.radiative);
  const mark = P => { const [colour, twin] = LOOK[P.name]; return el('i', { class: twin ? 'ring' : null, style: `--c: var(--s${colour})` }); };

  // ---- the frame: tracks in the chamber ----

  const chamber = $('#chamber'), pen = chamber.getContext('2d');
  const hair = el('div', { class: 'hair', 'aria-hidden': 'true', hidden: '' });
  chamber.parentElement.append(hair);

  // a stream of numbers between 0 and 1 that is the same every time for the same word: the bubbles stay where they are
  function seeded(word) {
    let a = 2166136261;
    for (const c of word) a = Math.imul(a ^ c.charCodeAt(0), 16777619);
    return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  }

  // Each particle ticked at the beam's energy: {P, total: its range in cm, pts: [{s: path so far in cm, t, loss: MeV/cm}]},
  // or {P, why} where the formulas do not reach the beam's energy.
  function tracks() {
    const rho = state.material.density, out = [];
    for (const P of S.particles) {
      if (!state.shown.has(P.name)) continue;
      const lo = S.lowest(P), hi = S.highest(P), t0 = state.beam;
      if (t0 < lo || t0 > hi) { out.push({ P, why: t0 < lo ? `formulas start at ${energy(lo, 3)}` : `formulas end at ${energy(hi, 3)}` }); continue; }
      const range = rangeOf(P), loss = lossOf(P), total = range.range(t0) / rho, n = 240, pts = [];
      for (let j = 0; j <= n; j++) { const t = t0 * (lo / t0) ** (j / n); pts.push({ s: Math.max(0, total - range.range(t) / rho), t, loss: loss(t).total * rho }); }
      pts[0].s = 0;
      pts.push({ s: total, t: 0, loss: pts[n].loss });          // the last stretch, below where the formulas start
      out.push({ P, total, pts });
    }
    return out;
  }

  // where a track goes, in cm: straight on without a field; with one, bent at each step by its momentum there
  function path(track) {
    const field = state.field, xy = [[0, 0]];
    if (!field) return track.pts.map(q => [q.s, 0]);
    const bend = t => 2.9979 * track.P.charge * field / S.momentum(track.P, Math.max(t, S.lowest(track.P)));      // radians per cm
    let x = 0, y = 0, heading = 0;
    for (let j = 1; j < track.pts.length; j++) {
      const a = track.pts[j - 1], b = track.pts[j], ds = b.s - a.s, k = (bend(a.t) + bend(b.t)) / 2, n = Math.max(1, Math.ceil(Math.abs(k * ds) / 0.05));
      for (let m = 0; m < n; m++) { heading += k * ds / n / 2; x += Math.cos(heading) * ds / n; y += Math.sin(heading) * ds / n; heading += k * ds / n / 2; }
      xy.push([x, y]);
    }
    return xy;
  }

  const step125 = v => { const d = 10 ** Math.floor(Math.log10(v)), m = v / d; return (m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10) * d; };

  function picture() {
    const M = state.material, box = chamber.getBoundingClientRect(), dpr = window.devicePixelRatio || 1, w = box.width, h = box.height;
    if (!w) return;
    chamber.width = Math.round(w * dpr); chamber.height = Math.round(h * dpr);
    pen.setTransform(dpr, 0, 0, dpr, 0, 0);
    pen.fillStyle = '#0c0f11'; pen.fillRect(0, 0, w, h);
    const all = tracks(), list = all.filter(t => !t.why), lanes = !state.field, small = w < 520;
    const ml = small ? 34 : 46, mr = small ? 58 : 70, mt = 18, mb = 30, font = `500 ${small ? 11 : 12}px "IBM Plex Mono", ui-monospace, monospace`;
    pen.font = font; pen.textBaseline = 'middle';
    shot = null; hair.hidden = true;
    databox(null);
    if (!list.length) {
      pen.fillStyle = '#a8a396'; pen.textAlign = 'center';
      pen.fillText(all.length ? 'No track at this energy. See the track data below.' : 'Tick a particle to send it in.', w / 2, h / 2);
      reading();
      return;
    }
    for (const t of list) t.xy = path(t);
    // the part of the chamber in the frame, and its scale in pixels per cm
    let scale, place, grid;
    const longest = Math.max(...list.map(t => t.total));
    if (lanes) {
      scale = (w - ml - mr) / longest;
      list.forEach((t, i) => { t.lane = mt + (h - mt - mb) * (i + 0.5) / list.length; });
      place = (t, q) => [ml + q[0] * scale, t.lane];
      grid = step125(longest / (small ? 4 : 8));
    } else {
      const xs = list.flatMap(t => t.xy.map(q => q[0])), ys = list.flatMap(t => t.xy.map(q => q[1]));
      const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), bw = Math.max(x1 - x0, longest * 0.02), bh = Math.max(y1 - y0, longest * 0.02);
      scale = Math.min((w - ml - mr) / bw, (h - mt - mb) / bh);
      const ox = ml - x0 * scale, oy = mt + ((h - mt - mb) - bh * scale) / 2 + y1 * scale;
      place = (t, q) => [ox + q[0] * scale, oy - q[1] * scale];            // a positive particle bends upwards
      grid = step125((w - ml - mr) / scale / (small ? 4 : 8));
    }

    // the fiducial crosses, a grid's width apart, and the scale
    pen.strokeStyle = 'rgba(217, 213, 201, 0.32)'; pen.lineWidth = 1; pen.fillStyle = '#8d887c'; pen.textAlign = 'center';
    const cross = (x, y) => { pen.beginPath(); pen.moveTo(x - 4, y); pen.lineTo(x + 4, y); pen.moveTo(x, y - 4); pen.lineTo(x, y + 4); pen.stroke(); };
    if (lanes) {
      const rows = Math.min(list.length + 1, 6);
      for (let k = 0; k * grid <= longest * 1.0001; k++) {
        const x = ml + k * grid * scale;
        for (let r = 0; r < rows; r++) cross(x, mt + (h - mt - mb) * r / (rows - 1 || 1));
        pen.fillText(fig(k * grid, 3) + (k === 0 ? ' cm' : ''), x, h - mb / 2 + 2);
      }
    } else {
      const step = grid * scale, [bx, by] = place(null, [0, 0]);
      for (let x = bx - Math.floor(bx / step) * step; x < w; x += step) for (let y = by - Math.floor(by / step) * step; y < h - mb + 4; y += step) cross(x, y);
      pen.strokeStyle = '#d9d5c9'; pen.beginPath(); pen.moveTo(ml, h - 14); pen.lineTo(ml + step, h - 14); pen.moveTo(ml, h - 18); pen.lineTo(ml, h - 10); pen.moveTo(ml + step, h - 18); pen.lineTo(ml + step, h - 10); pen.stroke();
      pen.textAlign = 'left'; pen.fillText(`${fig(grid, 3)} cm`, ml + step + 8, h - 14);
    }

    // the bubbles: as many to a centimetre as the loss there, against the least a muon has in this liquid
    const least = S.minimum(S.particle('mu'), M).loss * M.density;
    for (const t of list) {
      const [colour, twin] = LOOK[t.P.name], random = seeded(`${t.P.name} ${M.name} ${state.beam}`), at = t.xy.map(q => place(t, q));
      pen.fillStyle = pen.strokeStyle = pen.shadowColor = FILM[colour]; pen.shadowBlur = 4; pen.globalAlpha = 0.92; pen.lineWidth = 1;
      let next = -Math.log(1 - random()) / 0.2;
      for (let j = 1; j < at.length; j++) {
        const [ax, ay] = at[j - 1], [bx, by] = at[j], length = Math.hypot(bx - ax, by - ay), loss = (t.pts[j - 1].loss + t.pts[j].loss) / 2;
        const more = loss / least, thick = Math.min(2, Math.max(0.06, 0.2 * more));        // bubbles to a pixel of track
        while (next < length) {
          const f = next / length, radius = 1 + 0.9 * random() + Math.min(1.6, 0.25 * (more - 1)), off = (random() - 0.5) * (1.6 + Math.min(3, 0.3 * (more - 1)));
          const x = ax + (bx - ax) * f - (by - ay) / (length || 1) * off, y = ay + (by - ay) * f + (bx - ax) / (length || 1) * off;
          pen.beginPath(); pen.arc(x, y, radius, 0, 6.2832);
          twin ? pen.stroke() : pen.fill();
          next += -Math.log(1 - random()) / thick;
        }
        next -= length;
      }
      pen.globalAlpha = 1; pen.shadowBlur = 0;
      const [, sy] = at[0], [ex, ey] = at[at.length - 1];
      if (lanes) { pen.textAlign = 'right'; pen.fillText(t.P.label, ml - 9, sy); }
      pen.fillStyle = '#d9d5c9'; pen.textAlign = 'left';
      if (lanes) pen.fillText(`${fig(t.total, 3)} cm`, Math.min(ex + 8, w - mr + 4), ey);
      else { pen.textAlign = ex > w - 90 ? 'right' : 'left'; pen.fillText(`${t.P.label} ${fig(t.total, 3)} cm`, ex + (ex > w - 90 ? -8 : 8), ey + (ey < 24 ? 12 : -10)); }
    }
    shot = { lanes, tracks: list, left: ml, scale, longest };
    databox(grid);
    reading();
  }

  // the frame's data box
  function databox(grid) {
    const M = state.material;
    $('#databox').replaceChildren(...[M.title, `${fig(M.density)} g/cm³`, energy(state.beam), state.field ? `${fig(state.field)} T` : '', grid ? `grid ${fig(grid, 3)} cm` : ''].filter(Boolean).map(t => el('span', {}, t)));
    $('#frame-cap').textContent = `Tracks of ${energy(state.beam)} particles in ${M.title} entering from the left`
      + (state.field ? `, in a magnetic field of ${fig(state.field)} T. Positive particles bend upwards.` : '.')
      + (state.radiative ? '' : ' Radiative loss is left out.');
  }

  // a track at a depth: its energy and loss there, or null past its end
  function along(track, s) {
    if (s > track.total) return null;
    const p = track.pts;
    let lo = 0, hi = p.length - 1;
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (p[mid].s <= s) lo = mid; else hi = mid; }
    const f = p[hi].s > p[lo].s ? (s - p[lo].s) / (p[hi].s - p[lo].s) : 0;
    return { t: p[lo].t + f * (p[hi].t - p[lo].t), loss: p[lo].loss + f * (p[hi].loss - p[lo].loss) };
  }

  // every track at the hairline: its energy and loss there beside it, or that it has stopped
  function reading() {
    const s = state.depth, on = Boolean(shot && shot.lanes && s !== null), said = $('#read');
    hair.hidden = !on;
    if (!on) { said.textContent = shot && shot.lanes ? 'Point along a track to read the particle there.' : ''; return; }
    const x = shot.left + s * shot.scale, words = shot.tracks.map(t => { const here = along(t, s); return here ? `${here.t > 0 ? energy(here.t, 3) : 'almost none'}, ${fig(here.loss, 3)} MeV/cm` : 'stopped'; });
    hair.style.insetInlineStart = `${x}px`;
    hair.classList.toggle('back', x > chamber.clientWidth * 0.6);
    hair.replaceChildren(...words.map((w, i) => { const tag = el('span', {}, w); tag.style.insetBlockStart = `${shot.tracks[i].lane}px`; return tag; }));
    said.replaceChildren(`${fig(s, 3)} cm in`, el('span', { class: 'visually-hidden' }, `. ${shot.tracks.map((t, i) => `${t.P.label} ${words[i]}`).join('. ')}`));
  }

  function depthAt(e) {
    if (!shot || !shot.lanes) return;
    const box = chamber.getBoundingClientRect();
    state.depth = Math.min(shot.longest, Math.max(0, (e.clientX - box.left - shot.left) / shot.scale));
    reading();
  }
  chamber.addEventListener('pointermove', depthAt);
  chamber.addEventListener('pointerdown', depthAt);
  chamber.addEventListener('keydown', e => {
    if (!shot || !shot.lanes) return;
    const now = state.depth === null ? 0 : state.depth, step = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (step) state.depth = Math.min(shot.longest, Math.max(0, now + step * shot.longest * (e.shiftKey ? 0.1 : 0.01)));
    else if (e.key === 'Home') state.depth = 0;
    else if (e.key === 'End') state.depth = shot.longest;
    else if (e.key === 'Escape') state.depth = null;
    else return;
    e.preventDefault();
    reading();
  });
  new ResizeObserver(() => picture()).observe(chamber);
  document.fonts?.ready.then(() => picture());

  // ---- the scan sheet: the frame as numbers ----

  function sheet() {
    const M = state.material, u = units(), rho = density(), table = $('#sheet');
    $('#sheet-cap').textContent = `At ${energy(state.beam)}, with energy loss in ${u.loss} and range in ${u.range}${state.radiative ? '' : ', without radiative loss'}`;
    table.tHead.replaceChildren(el('tr', {}, ...['Particle', 'Momentum', 'βγ', 'To electrons', 'Radiative', 'Total', 'Range'].map(t => el('th', { scope: 'col' }, t))));
    table.tBodies[0].replaceChildren(...S.particles.filter(P => state.shown.has(P.name)).map(P => {
      const t = state.beam, lo = S.lowest(P), hi = S.highest(P), name = el('th', { scope: 'row' }, mark(P), P.label);
      if (t < lo || t > hi) return el('tr', {}, name, el('td', { colspan: 6, class: 'words' }, t < lo ? `formulas start at ${energy(lo, 3)}` : `formulas end at ${energy(hi, 3)}`));
      const loss = lossOf(P)(t), range = rangeOf(P).range(t) / rho;
      return el('tr', {}, name, ...[`${energy(S.momentum(P, t))}/c`, fig(S.betaGamma(P, t)), fig(loss.electronic * rho), loss.radiative === null ? '–' : fig(loss.radiative * rho),
        fig(loss.total * rho), fig(range)].map(v => el('td', {}, v)));
    }));
    table.parentElement.hidden = !state.shown.size;
  }

  // ---- scales and ticks of the chart ----

  const scale = (log, lo, hi) => log
    ? { f: v => Math.log(v / lo) / Math.log(hi / lo), inv: f => lo * (hi / lo) ** f }
    : { f: v => (v - lo) / (hi - lo), inv: f => lo + f * (hi - lo) };
  function linearTicks(lo, hi, about = 6) {
    const step = step125((hi - lo) / about), out = [];
    for (let v = Math.ceil(lo / step - 1e-9) * step; v <= hi + step * 1e-9; v += step) out.push(Math.abs(v) < step * 1e-9 ? 0 : +v.toPrecision(12));
    return out;
  }
  function ticks(lo, hi, log) {
    if (!log) return linearTicks(lo, hi);
    const out = [], few = Math.log10(hi / lo) <= 3.01;
    for (let d = 10 ** Math.floor(Math.log10(lo) - 1e-9); d <= hi * 1.0001; d *= 10)
      for (const m of few ? [1, 2, 5] : [1]) { const v = +(d * m).toPrecision(12); if (v >= lo * 0.9999 && v <= hi * 1.0001) out.push(v); }
    return out.length >= 3 ? out : linearTicks(lo, hi);
  }
  // a tick's number, shorter than a reading: 10⁵ for 1.00×10⁵, 1.5×10⁵ for 1.50×10⁵
  const tick = v => fig(v, 3).replace(/\.?0+×/, '×').replace(/^1×/, '');
  function bounds(lo, hi, log) {
    if (!(hi > lo)) { hi = lo * 1.1 || 1; lo = lo * 0.9; }
    if (log && hi / lo > 20) return [10 ** Math.floor(Math.log10(lo) + 1e-9), 10 ** Math.ceil(Math.log10(hi) - 1e-9)];
    if (log) { const pad = (hi / lo) ** 0.06; return [lo / pad, hi * pad]; }
    const step = step125((hi - lo) / 6);
    return [Math.floor(lo / step + 1e-9) * step, Math.ceil(hi / step - 1e-9) * step];
  }

  // ---- the chart's curves ----

  function curves() {
    const rho = density(), out = [];
    for (const P of S.particles) {
      if (!state.shown.has(P.name)) continue;
      const loss = lossOf(P), a = S.lowest(P), b = S.highest(P);
      if (state.view === 'loss') out.push({ P, lo: a, hi: b, at: t => t >= a && t <= b ? loss(t).total * rho : null });
      else {
        const range = rangeOf(P);
        if (state.view === 'range') out.push({ P, lo: a, hi: b, at: t => t >= a && t <= b ? range.range(t) / rho : null });
        else {
          const first = range.range(a) / rho, last = range.range(b * 0.999) / rho;
          out.push({ P, lo: first, hi: last, at: r => { const t = r >= first && r <= last ? range.energy(r * rho) : null; return t ? loss(t).total * rho : null; } });
        }
      }
    }
    return out;
  }

  // the rows of the PDG's muon table, as dots
  function dots() {
    const t = state.table, rho = density();
    if (!t || !state.shown.has('mu') || state.view === 'left' || (state.view === 'range' && !state.radiative)) return [];
    const out = [], col = state.radiative ? t.total : t.ionization;
    for (let i = 0; i < t.t.length; i++) if (t.t[i] >= 10 && t.t[i] <= S.T_MAX) out.push([t.t[i], state.view === 'loss' ? col[i] * rho : t.csda[i] / rho]);
    return out;
  }

  function draw() {
    const M = state.material, u = units(), list = curves(), svg = $('#plot');
    const what = { loss: 'Mean energy loss', range: 'Range', left: 'Mean energy loss against remaining range' }[state.view];
    $('#caption').textContent = `${what} in ${M.title}, ${fig(M.density)} g/cm³${state.radiative ? '' : ', without radiative loss'}`;
    svg.replaceChildren();
    W = Math.max(280, svg.clientWidth); H = Math.max(220, svg.clientHeight);
    $('#legend').replaceChildren();
    drawn = null;
    notes(list);
    $('#whole').hidden = !state.zoom;
    if (!list.length) { $('#at').textContent = 'Tick a particle to draw its curve.'; numbers(null); return; }

    const full = [Math.min(...list.map(c => c.lo)), Math.max(...list.map(c => c.hi))];
    const x = state.zoom ? [Math.max(full[0], state.zoom[0]), Math.min(full[1], state.zoom[1])] : full;
    const sx = scale(state.xlog, x[0], x[1]);
    for (const c of list) {
      const a = Math.max(c.lo, x[0]), b = Math.min(c.hi, x[1]);
      c.points = [];
      if (b <= a) continue;
      const fa = sx.f(a), fb = sx.f(b);
      for (let i = 0; i <= POINTS; i++) { const v = i === 0 ? a : i === POINTS ? b : sx.inv(fa + (fb - fa) * i / POINTS), y = c.at(v); if (y > 0) c.points.push([v, y]); }
    }
    const marks = dots().filter(q => q[0] >= x[0] && q[0] <= x[1]);
    const ys = list.flatMap(c => c.points.map(q => q[1])).concat(marks.map(q => q[1]));
    if (!ys.length) { $('#at').textContent = 'No curve in this range.'; numbers(null); return; }
    const y = bounds(Math.min(...ys), Math.max(...ys), state.ylog), sy = scale(state.ylog, y[0], y[1]);
    const px = v => L + (W - L - R) * sx.f(v), py = v => H - B - (H - T - B) * sy.f(v);
    drawn = { list, x, y, full, sx, sy, px };

    const grid = g('g', {}), text = g('g', { 'aria-hidden': 'true' });
    for (const v of ticks(y[0], y[1], state.ylog)) {
      grid.append(g('line', { class: 'grid', x1: L, x2: W - R, y1: py(v), y2: py(v) }));
      text.append(g('text', { x: L - 8, y: py(v) + 4, 'text-anchor': 'end' }, tick(v)));
    }
    let free = 0;                 // where the last label under the chart ends
    for (const v of ticks(x[0], x[1], state.xlog)) {
      grid.append(g('line', { class: 'grid', x1: px(v), x2: px(v), y1: T, y2: H - B }));
      const word = state.view === 'left' ? tick(v) : energy(v, 3), wide = word.length * 7.3, from = Math.min(W - R - wide, Math.max(L - 4, px(v) - wide / 2));
      if (from < free) continue;
      free = from + wide + 8;
      text.append(g('text', { x: from, y: H - B + 17 }, word));
    }
    text.append(g('text', { x: (L + W - R) / 2, y: H - 6, 'text-anchor': 'middle' }, state.view === 'left' ? `range left, ${u.range}` : 'kinetic energy'));
    text.append(g('text', { x: 14, y: (T + H - B) / 2, 'text-anchor': 'middle', transform: `rotate(-90 14 ${(T + H - B) / 2})` }, state.view === 'range' ? `range, ${u.range}` : `energy loss, ${u.loss}`));
    svg.append(grid, g('rect', { class: 'frame', x: L, y: T, width: W - L - R, height: H - T - B }), text);
    if (state.view !== 'left' && state.beam >= x[0] && state.beam <= x[1]) svg.append(g('line', { class: 'beamline', x1: px(state.beam), x2: px(state.beam), y1: T, y2: H - B }));

    for (const c of list) {
      const [colour, dashed] = LOOK[c.P.name], look = `curve c${colour}${dashed ? ' dashed' : ''}`;
      if (c.points.length) svg.append(g('path', { class: look, d: c.points.map((q, i) => `${i ? 'L' : 'M'}${px(q[0]).toFixed(1)} ${py(q[1]).toFixed(1)}`).join('') }));
      c.out = el('output');
      $('#legend').append(el('li', {}, g('svg', { viewBox: '0 0 36 16', 'aria-hidden': 'true' }, g('line', { class: look, x1: 1, x2: 35, y1: 8, y2: 8, 'stroke-width': 3 })), c.P.label, c.out));
    }
    if (marks.length) {
      const [colour] = LOOK.mu;
      for (const q of marks) svg.append(g('circle', { class: `dot f${colour}`, cx: px(q[0]).toFixed(1), cy: py(q[1]).toFixed(1), r: 2.6 }));
      $('#legend').append(el('li', {}, g('svg', { viewBox: '0 0 36 16', 'aria-hidden': 'true' }, g('circle', { class: `dot f${colour}`, cx: 18, cy: 8, r: 4.5 })), 'PDG muon'));
    }
    svg.append(g('rect', { class: 'band', id: 'band', y: T, height: H - T - B, visibility: 'hidden' }), g('line', { class: 'cross', id: 'cross', y1: T, y2: H - B, visibility: 'hidden' }));
    if (state.cross !== null && (state.cross < x[0] || state.cross > x[1])) state.cross = null;
    read();
    numbers(drawn);
  }

  // the values under the chart's crosshair, beside the names
  function read() {
    if (!drawn) return;
    const v = state.cross, u = units(), line = $('#cross');
    for (const c of drawn.list) c.out.textContent = v === null ? '' : fig(c.at(v));
    if (v === null) { $('#at').textContent = 'Point at the chart to read the curves, or drag to zoom in.'; line?.setAttribute('visibility', 'hidden'); return; }
    $('#at').textContent = state.view === 'left' ? `With ${fig(v)} ${u.range} left in ${u.loss}` : `At ${energy(v)}, in ${state.view === 'range' ? u.range : u.loss}`;
    line.setAttribute('x1', drawn.px(v)); line.setAttribute('x2', drawn.px(v)); line.setAttribute('visibility', 'visible');
  }

  function notes(list) {
    const M = state.material, said = [], has = name => list.some(c => c.P.name === name), light = list.filter(c => S.light(c.P));
    if (!state.radiative) said.push('Radiative loss is off.');
    else {
      if (has('mu')) said.push(state.table ? 'The muon curve includes the PDG’s radiative loss.'
        : M.used ? '' : 'The muon curve has no radiative loss because the PDG has no table for this material.');
      if (light.length) said.push(S.bremsstrahlung(light[0].P, M, 1) !== null ? `The curve of ${light.map(c => c.P.label).join(' and ')} includes bremsstrahlung and ends at 10 GeV.`
        : `The curve of ${light.map(c => c.P.label).join(' and ')} has no radiative loss because this material contains an element without bremsstrahlung tables.`);
      if (light.length && state.view !== 'loss') said.push('Above the critical energy the shower goes further than the electron’s range.');
      if (list.some(c => !S.light(c.P) && c.P.name !== 'mu')) said.push('Other particles have no radiative loss here.');
    }
    said.push(`Curves of heavy particles start at βγ = ${S.BG_MIN} and electron curves at 10 keV.`);
    $('#notes').textContent = said.filter(Boolean).join(' ');
  }

  // the chart as a table
  function numbers(d) {
    const table = $('#numbers'), head = table.tHead, body = table.tBodies[0], u = units();
    head.replaceChildren(); body.replaceChildren();
    table.closest('.scroll').hidden = !d;
    if (!d) return;
    $('#numbers-h').textContent = state.view === 'loss' ? `Mean energy loss, ${u.loss}` : state.view === 'range' ? `Range, ${u.range}` : `Mean energy loss, ${u.loss}, against remaining range`;
    head.append(el('tr', {}, el('th', { scope: 'col' }, state.view === 'left' ? `Range left, ${u.range}` : 'Kinetic energy'), ...d.list.map(c => el('th', { scope: 'col' }, c.P.label))));
    let rows = [];
    if (state.xlog) for (let dec = 10 ** Math.floor(Math.log10(d.x[0]) - 1e-9); dec <= d.x[1] * 1.0001; dec *= 10) for (const m of [1, 2, 5]) rows.push(+(dec * m).toPrecision(12));
    if (!state.xlog || rows.filter(v => v >= d.x[0] * 0.9999 && v <= d.x[1] * 1.0001).length < 4) rows = linearTicks(d.x[0], d.x[1], 12);
    for (const v of rows) {
      if (v < d.x[0] * 0.9999 || v > d.x[1] * 1.0001) continue;
      const cells = d.list.map(c => c.at(v));
      if (cells.every(c => c === null)) continue;
      body.append(el('tr', {}, el('th', { scope: 'row' }, state.view === 'left' ? fig(v) : energy(v)), ...cells.map(c => el('td', {}, fig(c)))));
    }
  }

  // ---- the material, on file ----

  function facts() {
    const M = state.material, f = M.fit, mu = S.particle('mu'), min = S.minimum(mu, M), sym = z => S.atoms[z][0];
    const made = M.parts.map(([z, n, w]) => `${sym(z)}${M.parts.length > 1 ? ` ${fig(n, 5)} (${fig(100 * w)}% of the mass)` : ''}`).join(', ');
    const how = { tabulated: 'PDG', scaled: `PDG, adjusted from ${fig(M.density_fit)} g/cm³ to this density`,
      constructed: M.name === 'own' ? 'Sternheimer and Peierls' : 'Sternheimer and Peierls (not given by the PDG)' }[f.how];
    const rows = [
      ['Material', `${M.title}: ${M.kind}, ${M.state}`],
      ['Made of', made],
      ['⟨Z/A⟩', fig(M.z_over_a, 5)],
      ['Density', `${fig(M.density)} g/cm³`],
      ['Mean excitation energy', `${fig(M.i_ev)} eV${M.name === 'own' ? (M.i_ev === M.i_rule ? ', from Bragg’s rule' : `, as given (Bragg’s rule gives ${fig(M.i_rule)} eV)`) : ''}`],
      ['Plasma energy', `${fig(M.plasma)} eV`],
      ['Density effect', `C̄ = ${fig(f.cbar, 5)}, x₀ = ${fig(f.x0)}, x₁ = ${fig(f.x1)}, a = ${fig(f.a, 5)}, k = ${fig(f.k, 5)}, δ₀ = ${fig(f.delta0)}: ${how}`],
      ['Minimum ionization of a muon', `${fig(min.loss)} MeV cm²/g = ${fig(min.loss * M.density)} MeV/cm at ${energy(min.t, 3)}`
        + (M.minimum ? ` (PDG table ${fig(M.minimum)} MeV cm²/g at ${energy(M.minimum_t)})` : '')],
    ];
    if (M.critical) rows.push(['Muon critical energy (PDG table)', energy(M.critical)]);
    const page = $('#more');
    page.href = M.recipe ? `../material/own?${window.OWN.query(M.recipe)}` : `../material/${encodeURIComponent(M.name)}`;
    $('#mat').replaceChildren(...rows.flatMap(([k, v]) => [el('dt', {}, k), el('dd', {}, v)]));
  }

  // ---- the PDG's muon table of the material ----

  let asking = null;
  async function load() {
    const M = state.material, said = $('#muon-said');
    asking?.abort();
    state.table = null;
    said.hidden = true; said.removeAttribute('role');
    if (!M.used) return;
    const mine = asking = new AbortController(), late = setTimeout(() => mine.abort(), 30000);
    try {
      const answer = await fetch('../api/stopping-power/muons/' + M.name, { signal: mine.signal });
      if (!answer.ok) throw new Error(answer.status);
      const table = await answer.json();
      if (state.material !== M) return;
      state.table = table;
      update();
    } catch (e) {
      if (state.material !== M || asking !== mine) return;                // another material was chosen meanwhile
      const again = el('button', { type: 'button' }, 'Try again');
      again.addEventListener('click', load);
      said.replaceChildren('The PDG’s muon table could not be loaded. The muon is drawn without radiative loss. ', again);
      said.setAttribute('role', 'alert'); said.hidden = false;
    } finally { clearTimeout(late); }
  }

  function update() { picture(); sheet(); draw(); facts(); }
  // the table is the old material's; lengths depend on the material, so a closer look or a hairline does not carry over
  function choose(M) { state.material = M; state.table = null; state.cross = state.depth = null; if (state.view === 'left') state.zoom = null; update(); load(); }

  // ---- choosing a material: suggestions under the box as you type ----

  const CHECKS = ['bubble_chamber_H_liquid', 'water_as_calc_from_steam_to_check_code', 'nonsense'];      // the PDG's checks of its own code: not offered
  const titles = new Map();
  for (const M of S.materials) if (!CHECKS.includes(M.name)) titles.set(titles.has(M.title) ? `${M.title} [${M.name}]` : M.title, M);
  const filed = [...titles].map(([title, M]) => ({ title, M, text: `${title} ${M.name.replace(/_/g, ' ')}`.toLowerCase() }));
  // before them the reader's own saved ones, under their names; one named as a material on file is marked
  let names = filed;
  function saved() {
    const mine = window.OWN.all().flatMap(r => { try { return [{ title: titles.has(r.name) ? `${r.name} (yours)` : r.name, M: compose(r), text: `${r.name} ${r.made} yours`.toLowerCase(), mine: true }]; } catch { return []; } });
    names = [...mine, ...filed];
    $('#own-kept').replaceChildren(...mine.map(n => {
      const use = el('button', { type: 'button' }, n.title), gone = el('button', { type: 'button', 'aria-label': `Remove ${n.title}` }, '×');
      use.addEventListener('click', () => { take(n); $('#own').open = false; });
      gone.addEventListener('click', () => { window.OWN.remove(n.M.recipe.name); saved(); $('#own-lines').focus(); });
      return el('li', {}, use, gone);
    }));
  }
  const field = $('#material'), fieldSaid = $('#material-said'), list = $('#suggest'), status = $('#suggest-status'), MOST = 12;
  let announcing;
  let chosen = state.material.title;          // what the box has when nothing is being typed
  field.value = chosen;
  const close = () => { list.hidden = true; list.replaceChildren(); };
  function matches(text) {
    const words = text.toLowerCase().split(/\s+/).filter(Boolean);
    const found = names.filter(n => words.every(w => n.text.includes(w)));
    const first = n => (n.title.toLowerCase().startsWith(words[0] || '') ? 0 : 1);
    return found.sort((a, b) => first(a) - first(b) || Boolean(b.mine) - Boolean(a.mine) || a.M.id - b.M.id);
  }
  function take(n) {
    field.value = chosen = n.title;
    fieldSaid.hidden = true; field.removeAttribute('aria-invalid');
    close();
    if (n.M !== state.material) choose(n.M);
  }
  function suggest(all) {
    const found = all ? names : matches(field.value);
    list.replaceChildren(...found.slice(0, all ? names.length : MOST).map(n => {
      const b = el('button', { type: 'button', 'aria-current': n.title === chosen ? 'true' : null }, el('span', {}, n.title), el('span', {}, `${n.mine ? 'yours' : n.M.state}, ${fig(n.M.density)} g/cm³`));
      b.addEventListener('click', () => { field.focus(); take(n); });
      return el('li', {}, b);
    }));
    if (!all && found.length > MOST) list.append(el('li', { class: 'more' }, `and ${found.length - MOST} more`));
    list.hidden = !found.length;
    if (all) list.scrollTop = Math.max(0, (list.querySelector('[aria-current]')?.offsetTop || 0) - 60);
    clearTimeout(announcing);                 // said once the typing pauses, not at every letter
    announcing = setTimeout(() => { status.textContent = found.length ? `${found.length} material${found.length > 1 ? 's' : ''} below` : 'No such material'; }, 700);
  }
  function pick() {             // what is in the box, taken as it stands
    const found = names.some(n => n.title === field.value) ? [names.find(n => n.title === field.value)] : matches(field.value);
    const exact = found.find(n => n.title.toLowerCase() === field.value.trim().toLowerCase()) || (found.length === 1 ? found[0] : null);
    if (exact) return take(exact);
    close();
    fieldSaid.hidden = false;
    fieldSaid.textContent = found.length ? `${found.length} materials have “${field.value}” in their names. Choose one from the list.` : `No material is called “${field.value}”.`;
    field.setAttribute('aria-invalid', 'true');
  }
  const picker = field.closest('.pick');
  field.addEventListener('input', () => { fieldSaid.hidden = true; field.removeAttribute('aria-invalid'); field.value.trim() ? suggest(false) : close(); });
  // a click in the box opens the whole list, with the name marked so that typing starts a new one
  field.addEventListener('click', () => { if (list.hidden && field.value === chosen) { field.select(); suggest(true); } });
  list.addEventListener('mousedown', e => e.preventDefault());              // a click must not take the focus out first
  picker.addEventListener('focusout', e => {
    if (picker.contains(e.relatedTarget)) return;
    close();
    const typed = names.find(n => n.title.toLowerCase() === field.value.trim().toLowerCase());      // a whole name typed out is taken
    if (typed) return take(typed);
    field.value = chosen; fieldSaid.hidden = true; field.removeAttribute('aria-invalid');              // left without a choice
  });
  picker.addEventListener('keydown', e => {
    if (e.key === 'Escape' && !list.hidden) { close(); field.focus(); e.preventDefault(); return; }
    if (e.key === 'Enter' && e.target === field) { e.preventDefault(); pick(); return; }      // the form has no button to send it
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    if (list.hidden) { if (e.key === 'ArrowDown' && e.target === field) { suggest(!field.value.trim() || names.some(n => n.title === field.value)); e.preventDefault(); } return; }
    const buttons = [...list.querySelectorAll('button')];
    (buttons[buttons.indexOf(document.activeElement) + (e.key === 'ArrowDown' ? 1 : -1)] ?? field).focus();
    e.preventDefault();
  });
  for (const form of [$('#ask'), $('#chart-ask')]) form.addEventListener('submit', e => e.preventDefault());

  // ---- a material of one's own ----

  $('#own-use').addEventListener('click', () => {
    const said = $('#own-said'), lines = $('#own-lines'), dens = $('#own-density'), given = $('#own-i');
    for (const f of [lines, dens, given]) f.removeAttribute('aria-invalid');
    try {
      const i = given.value.trim() ? +given.value.replace(',', '.') : 0;
      if (given.value.trim() && !(i > 0)) { given.setAttribute('aria-invalid', 'true'); given.focus(); throw new Error('Give the mean excitation energy in eV, or leave it empty.'); }
      if (!(+dens.value.replace(',', '.') > 0)) { dens.setAttribute('aria-invalid', 'true'); dens.focus(); throw new Error('Give the density in g/cm³.'); }
      const recipe = { made: lines.value.trim(), density: dens.value.trim().replace(',', '.'), state: document.querySelector('[name=own-state]:checked').value, i: i ? String(i) : '', name: $('#own-name').value.trim() };
      let M;
      try { M = compose(recipe); }
      catch (e) { lines.setAttribute('aria-invalid', 'true'); lines.focus(); throw e; }
      said.hidden = true; said.removeAttribute('role');
      if (recipe.name) { window.OWN.save(recipe); saved(); }
      field.value = chosen = M.title; fieldSaid.hidden = true; field.removeAttribute('aria-invalid');
      choose(M);
      $('#own').open = false;
    } catch (e) { said.textContent = e.message; said.setAttribute('role', 'alert'); said.hidden = false; }
  });
  $('#own').addEventListener('toggle', () => { if ($('#own').open) saved(); });          // another page may have saved one
  saved();
  $('#own').addEventListener('keydown', e => { if (e.key === 'Escape') { $('#own').open = false; $('#own summary').focus(); } });
  for (const id of ['#own-lines', '#own-density', '#own-i']) $(id).addEventListener('input', e => e.target.removeAttribute('aria-invalid'));

  // ---- the beam, the field, and what to show ----

  $('#particles').append(...S.particles.map(P => {
    const box = el('input', { type: 'checkbox', value: P.name, checked: state.shown.has(P.name) ? '' : null });
    box.addEventListener('change', () => { box.checked ? state.shown.add(P.name) : state.shown.delete(P.name); state.depth = null; picture(); sheet(); draw(); });
    return el('label', {}, box, mark(P), P.label);
  }));

  // the energy: a number with its unit, and a slide from 1 MeV to 100 GeV, a hundred steps to each factor of ten
  const beam = $('#beam'), beamUnit = $('#beam-unit'), slide = $('#beam-slide'), beamSaid = $('#beam-said');
  function setBeam(t, from) {
    state.beam = t; state.depth = null;
    if (from !== 'number') { const unit = t >= 1000 ? 1000 : 1; beamUnit.value = String(unit); beam.value = String(+(t / unit).toPrecision(4)); }
    if (from !== 'slide') slide.value = String(Math.round(100 * Math.log10(Math.min(1e5, Math.max(1, t)))));
    slide.setAttribute('aria-valuetext', energy(t));
    beamSaid.hidden = true; beam.removeAttribute('aria-invalid');
    picture(); sheet(); draw();
  }
  function typedBeam() {
    const t = +beam.value.replace(',', '.') * +beamUnit.value;
    if (t >= S.E_MIN && t <= S.T_MAX) return setBeam(t, 'number');
    beamSaid.textContent = `Give a kinetic energy from ${energy(S.E_MIN)} to ${energy(S.T_MAX)}, such as 250.`;
    beamSaid.hidden = false; beam.setAttribute('aria-invalid', 'true');
  }
  beam.addEventListener('change', typedBeam);
  beam.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); typedBeam(); } });
  beamUnit.addEventListener('change', typedBeam);
  slide.addEventListener('input', () => setBeam(+(10 ** (slide.value / 100)).toPrecision(3), 'slide'));

  // the field: a number up to 20 tesla, and a slide up to 5
  const fieldBox = $('#field'), fieldBoxSaid = $('#field-said'), fieldSlide = $('#field-slide');
  function typedField() {
    const b = fieldBox.value.trim() === '' ? 0 : +fieldBox.value.replace(',', '.');
    const wrong = !(b >= 0 && b <= 20);
    fieldBoxSaid.hidden = !wrong; fieldBoxSaid.textContent = wrong ? 'Give the field in tesla, from 0 to 20.' : '';
    wrong ? fieldBox.setAttribute('aria-invalid', 'true') : fieldBox.removeAttribute('aria-invalid');
    if (!wrong) { state.field = b; state.depth = null; fieldSlide.value = String(Math.min(5, b)); fieldSlide.setAttribute('aria-valuetext', `${fig(b)} tesla`); picture(); }
  }
  fieldSlide.addEventListener('input', () => { fieldBox.value = fieldSlide.value; typedField(); });
  fieldBox.addEventListener('change', typedField);
  fieldBox.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); typedField(); } });

  for (const radio of document.querySelectorAll('[name=view]')) radio.addEventListener('change', () => { state.view = radio.value; state.cross = state.zoom = null; draw(); });
  for (const radio of document.querySelectorAll('[name=per]')) radio.addEventListener('change', () => { state.per = radio.value; state.cross = null; if (state.view === 'left') state.zoom = null; sheet(); draw(); });
  for (const key of ['radiative', 'xlog', 'ylog']) $(`#${key}`).addEventListener('change', e => {
    state[key] = e.target.checked;
    if (key === 'radiative') { state.depth = null; if (state.view === 'left') state.zoom = null; update(); } else draw();
  });

  // ---- reading the chart, and looking closer ----

  const svg = $('#plot');
  const fraction = e => { const box = svg.getBoundingClientRect(); return Math.min(1, Math.max(0, ((e.clientX - box.left) / box.width * W - L) / (W - L - R))); };
  function zoom(to) {             // to: [lo, hi] in the chart's x, or null for the whole range
    if (!drawn) return;
    const [a, b] = drawn.full;
    state.zoom = to && to[1] > to[0] && (to[0] > a * 1.0000001 || to[1] < b * 0.9999999) ? [Math.max(a, to[0]), Math.min(b, to[1])] : null;
    draw();
  }
  function around(factor) {       // closer (factor below 1) or wider, about the crosshair or the middle
    const s = drawn.sx, c = state.cross === null ? 0.5 : s.f(state.cross), lo = s.inv(-c * (factor - 1)), hi = s.inv(1 + (1 - c) * (factor - 1));
    zoom([Math.max(drawn.full[0], lo > 0 ? lo : drawn.full[0]), Math.min(drawn.full[1], hi)]);
  }
  let drag = null;
  svg.addEventListener('pointerdown', e => {
    if (!drawn || e.button) return;
    svg.setPointerCapture(e.pointerId);
    drag = fraction(e);
    state.cross = drawn.sx.inv(drag); read();
  });
  svg.addEventListener('pointermove', e => {
    if (!drawn) return;
    const f = fraction(e);
    state.cross = drawn.sx.inv(f); read();
    if (drag === null) return;
    const band = $('#band'), a = Math.min(drag, f), b = Math.max(drag, f);
    band.setAttribute('x', L + (W - L - R) * a); band.setAttribute('width', (W - L - R) * (b - a)); band.setAttribute('visibility', b - a > 0.015 ? 'visible' : 'hidden');
  });
  const release = e => {
    if (drag === null || !drawn) { drag = null; return; }
    const f = e.type === 'pointerup' ? fraction(e) : drag, a = Math.min(drag, f), b = Math.max(drag, f);
    drag = null;
    $('#band')?.setAttribute('visibility', 'hidden');
    if (b - a > 0.015) zoom([drawn.sx.inv(a), drawn.sx.inv(b)]);
  };
  svg.addEventListener('pointerup', release);
  svg.addEventListener('pointercancel', release);
  svg.addEventListener('dblclick', () => zoom(null));
  new ResizeObserver(() => draw()).observe(svg);
  $('#whole').addEventListener('click', () => { zoom(null); svg.focus(); });
  svg.addEventListener('keydown', e => {
    if (!drawn) return;
    const s = drawn.sx, now = state.cross === null ? 0.5 : s.f(state.cross), step = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (step) state.cross = s.inv(Math.min(1, Math.max(0, now + step * (e.shiftKey ? 0.1 : 0.01))));
    else if (e.key === 'Home') state.cross = drawn.x[0];
    else if (e.key === 'End') state.cross = drawn.x[1];
    else if (e.key === 'Escape') state.cross = null;
    else if (e.key === '+' || e.key === '=') { e.preventDefault(); return around(0.5); }
    else if (e.key === '-' || e.key === '_') { e.preventDefault(); return around(2); }
    else if (e.key === '0') { e.preventDefault(); return zoom(null); }
    else return;
    e.preventDefault();
    read();
  });

  $('#masses').textContent = 'In MeV: ' + S.particles.filter(P => P.name !== 'e+').map(P => `${P.label === 'e⁻' ? 'e' : P.label} ${P.mass_text.replace(' MeV', '')}`).join('; ') + '.';
  $('#result').hidden = false;
  setBeam(state.beam);
  facts();
  load();
})();
