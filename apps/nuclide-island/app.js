// Nuclide Island: the camera, the hand, the balls and the card. The numbers are core.js's, the picture is land.js's.
(function () {
'use strict';
const I = window.ISLE, { E } = I, $ = (s) => document.querySelector(s), esc = (s) => String(s).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const S = { v: 'decay', p: null, a: null, f: '235U' };                       // the view, the state chosen, the mass number, the fuel

// ---- the ground: N to the right, Z away. A cell of the arrays is one nuclide; world numbers are the arrays' ----
const X0 = -14, Y0 = -14, GW = 206, GH = 148, STEP = 0.14, nuc = E.nuc.filter((u) => u.z > 0 || u.n === 1);
const RAMP = [[0, [118, 160, 84]], [3, [160, 186, 110]], [8, [214, 205, 146]], [15, [203, 166, 110]], [25, [165, 124, 90]], [40, [240, 236, 228]]];
function tint(v) { let k = 1; while (k < RAMP.length - 1 && RAMP[k][0] < v) k++; const [a, f] = RAMP[k - 1], [b, g] = RAMP[k], t = Math.max(0, Math.min(1, (v - a) / (b - a))); return f.map((c, j) => c + (g[j] - c) * t); }
const cell = (u) => (u.z - Y0) * GW + u.n - X0, full = new Float32Array(GW * GH).fill(-5), cols = new Float32Array(GW * GH * 3), at = new Array(GW * GH).fill(null);
for (const u of nuc) { const i = cell(u), v = I.height.get(I.key(u.z, u.n)) ?? 0; at[i] = u; full[i] = 0.9 + v * STEP; cols.set((u.lt === E.STABLE ? [24, 104, 152] : tint(v)).map((c) => (c / 255) ** 2.2), i * 3); }
let high = full;
const roof = (u) => [u.n - X0 + 0.5, u.z - Y0 + 0.5, full[cell(u)]];
const view = $('#view'), over = $('#over'), pen = over.getContext('2d'), land = window.LAND(view, { W: GW, H: GH, high: full, cols });
$('#wait').textContent = land ? '' : 'This page needs WebGL 2, which this browser does not have or has switched off.';
if (!land) { $('#hint').hidden = $('#back').hidden = $('#zoom').hidden = true; return; }

// ---- the camera: around a point of the ground; yaw 0 looks along Z, the tilt is from the horizon ----
let W = 1, H = 1, cam = { x: 102, y: 67, d: 230, yaw: 0, tilt: 0.95, s: 1, g: 1 };              // s, g: see the flight
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
function lens(c = cam) {
  const cy = Math.cos(c.yaw), sy = Math.sin(c.yaw), ct = Math.cos(c.tilt), st = Math.sin(c.tilt), f = [sy * ct, cy * ct, -st];
  return { eye: [c.x - f[0] * c.d, c.y - f[1] * c.d, -f[2] * c.d], f, r: [cy, -sy, 0], u: [sy * st, cy * st, ct], k: 2 * Math.min(W, H * 1.15), s: c.s, g: c.g };
}
const seen = (L, p) => { const d = sub(p, L.eye), q = dot(d, L.f); return [W / 2 + L.k * dot(d, L.r) / q, H / 2 - L.k * L.s * dot(d, L.u) / q, q]; };
const ray = (L, x, y) => { const a = (x - W / 2) / L.k, b = (H / 2 - y) / (L.k * L.s); return [0, 1, 2].map((i) => L.f[i] + L.r[i] * a + L.u[i] * b); };
const ground = (L, x, y) => { const d = ray(L, x, y), t = -L.eye[2] / Math.min(-1e-3, d[2]); return [L.eye[0] + d[0] * t, L.eye[1] + d[1] * t]; };
function pick(L, x, y) {                                                      // the block under a point of the picture
  const d = ray(L, x, y), e = L.eye; if (d[2] >= 0) return null;
  let t = Math.max(0, (land.top - e[2]) / d[2]); const end = -e[2] / d[2], sx = Math.sign(d[0]) || 1, sz = Math.sign(d[1]) || 1;
  let n = Math.floor(e[0] + d[0] * t), z = Math.floor(e[1] + d[1] * t), tx = (n + (sx > 0) - e[0]) / (d[0] || 1e-9), tz = (z + (sz > 0) - e[1]) / (d[1] || 1e-9);
  for (let i = 0; i < 900 && t < end; i++) {
    const next = Math.min(tx, tz);
    if (n >= 0 && z >= 0 && n < GW && z < GH) { const h = high[z * GW + n]; if (h > 0 && e[2] + d[2] * Math.min(next, end) <= h) return at[z * GW + n]; }
    t = next; if (tx < tz) { n += sx; tx += 1 / Math.abs(d[0]); } else { z += sz; tz += 1 / Math.abs(d[1]); }
  }
  return null;
}
function frame(points, c, near) {                                             // the camera that has the points in the free part of the picture, turned as it is
  const mid = (k) => points.reduce((s, p) => s + p[k], 0) / points.length, q = { ...c, x: mid(0), y: mid(1), s: 1, g: 1 }, [l, t, r, b] = room();
  for (let i = 0; i < 14; i++) {
    const L = lens(q), P = points.map((p) => seen(L, p)), xs = P.map((p) => p[0]), ys = P.map((p) => p[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    const s = Math.max((x1 - x0) / (r - l), (y1 - y0) / (b - t)), a = ground(L, (x0 + x1) / 2, (y0 + y1) / 2), g = ground(L, (l + r) / 2, (t + b) / 2);
    q.x += a[0] - g[0]; q.y += a[1] - g[1]; q.d = Math.max(near, Math.min(700, q.d * Math.max(0.5, Math.min(2, s))));
  }
  return q;
}
function room() {
  const m = 34, top = 62; if ($('#card').hidden) return [m, top, W - m, H - (W > 720 ? m : 84)];
  const c = $('#card').getBoundingClientRect(), v = view.getBoundingClientRect(); return W > 720 ? [m, top, c.left - v.left - m, H - m - 30] : [m, top, W - m, c.top - v.top - 20];
}
const around = (u, d = 1.5) => { const [x, y, h] = roof(u); return [[x - d, y - d, h], [x + d, y + d, h]]; };
const COAST = nuc.filter((u, i) => i % 9 === 0).map(roof), home = () => frame(COAST, W > H ? { ...cam, yaw: 0, tilt: 1.02 } : { ...cam, yaw: 0.86, tilt: 0.92 }, 30);

// ---- drawing, only when something has changed ----
let dirty = true, asked = 0, moving = null, run = null, last = 0;
const wake = () => { dirty = true; asked ||= requestAnimationFrame(tick); };
const both = (p) => p < 0.5 ? 4 * p ** 3 : 1 - (2 - 2 * p) ** 3 / 2, off = (p) => 1 - (1 - p) ** 4 * (1 + 4 * p);        // soft at both ends; soon off, and long and soft to the end
function glide(to, ms = 850, then = null, ease = both) {
  if (!then) aloft(false);                                                    // something else asked for in the flight ends it
  if (calm.matches) { cam = to; moving = null; return wake(); }
  const turn = ((to.yaw - cam.yaw + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI;
  moving = { from: { ...cam }, to: { ...to, yaw: cam.yaw + turn }, t0: performance.now(), ms, then, ease }; wake();
}
const aloft = (on) => document.documentElement.classList.toggle('aloft', on), flying = () => document.documentElement.classList.contains('aloft');
function tick(now) {
  asked = 0;
  if ((moving || run?.on) && now - last < 14) { asked = requestAnimationFrame(tick); return; }        // 60 a second at most
  last = now;
  if (moving) {
    const p = Math.max(0, Math.min(1, (now - moving.t0) / moving.ms)), e = moving.ease(p), { from, to } = moving;
    cam = Object.fromEntries(Object.keys(from).map((k) => [k, k === 'd' ? from.d * (to.d / from.d) ** e : from[k] + (to[k] - from[k]) * e])); dirty = true;
    if (p === 1) { const { then } = moving; moving = null; then?.(); }
  }
  if (run?.on) { roll(now); dirty = true; }
  if (dirty) { dirty = false; const L = lens(); land.paint(L, W, H, cam.d); label(L); }
  if (moving || run?.on) asked ||= requestAnimationFrame(tick);
}
view.addEventListener('again', wake);

// ---- over the land: names where there is room, the curves of a cut, the ways and the balls ----
const TYPE = 'Raised, "Libre Franklin", sans-serif', INK = '#0b3547', width = {}, css = (v) => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
const KIND = { alpha: 'alpha', beta: 'beta', ec: 'ec', it: 'it' }, kind = (code) => KIND[E.family(code).main] || 'other', LINE = Object.fromEntries(['alpha', 'beta', 'ec', 'it', 'other'].map((k) => [k, css(`--${k}`)]));
const MARK = css('--mark');
let hover = null;
function line(points, colour, w) {
  for (const [c, t] of [['#fff', w + 2.6], [colour, w]]) { pen.beginPath(); points.forEach((p, i) => pen[i ? 'lineTo' : 'moveTo'](p[0], p[1])); pen.lineWidth = t; pen.strokeStyle = c; pen.stroke(); }
}
function ring(L, u, colour, w) {
  const [x, y, z] = roof(u), P = [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]].map(([a, b]) => seen(L, [x + a, y + b, z]));
  pen.beginPath(); P.forEach((p, i) => pen[i ? 'lineTo' : 'moveTo'](p[0], p[1])); pen.closePath(); pen.lineWidth = w; pen.strokeStyle = colour; pen.stroke();
}
function names(L) {
  const tile = L.k / cam.d * (0.35 + 0.65 * Math.sin(cam.tilt)); if (tile < 24) return;               // one size for all: setting the type is slow
  const big = Math.round(Math.min(26, tile * 0.36)), small = Math.round(big * 0.62), font = (z) => { pen.font = `600 ${z}px ${TYPE}`; }, shown = [];
  for (const u of nuc) { if (high[cell(u)] < 0) continue; const p = seen(L, roof(u)); if (p[0] > 0 && p[1] > 0 && p[0] < W && p[1] < H && p[2] < cam.d * 1.45 && pick(L, p[0], p[1]) === u) shown.push([u, p]); }
  pen.textAlign = 'left'; font(small); const w = (width[small] ??= {}); for (const q of shown) q[2] = (w[q[0].a] ??= pen.measureText(q[0].a).width);
  font(big); const v = (width[big + 100] ??= {});
  for (const q of shown) { const s = q[0].sym; q[3] = q[1][0] - (q[2] + (v[s] ??= pen.measureText(s).width)) / 2; pen.fillStyle = q[0].lt === E.STABLE ? '#fff' : INK; pen.fillText(s, q[3] + q[2], q[1][1]); }
  font(small); for (const [u, p, , x] of shown) { pen.fillStyle = u.lt === E.STABLE ? '#fff' : INK; pen.fillText(u.a, x, p[1] - big * 0.3); }
}
// The bow of a ball from one block to the next: over the higher of the two. An isomer's own decay is a hop on the spot.
function bow(a, b, p) { const up = Math.hypot(b[0] - a[0], b[1] - a[1]) * 0.42 + Math.max(0, b[2] - a[2]) * 0.3 || 0.8; return [a[0] + (b[0] - a[0]) * p, a[1] + (b[1] - a[1]) * p, a[2] + (b[2] - a[2]) * p + 4 * up * p * (1 - p)]; }
function ball(L, p) {
  const s = Math.max(7, L.k / cam.d * 0.3), q = seen(L, p), y = q[1] - s * 0.8, g = pen.createRadialGradient(q[0] - s * 0.35, y - s * 0.4, s * 0.1, q[0], y, s);
  g.addColorStop(0, '#ffb27a'); g.addColorStop(0.5, '#e05a1c'); g.addColorStop(1, '#9a3008'); pen.beginPath(); pen.arc(q[0], y, s, 0, 7); pen.fillStyle = g; pen.fill(); pen.lineWidth = 1.6; pen.strokeStyle = '#fff'; pen.stroke();
}
function label(L) {
  const r = over.width / W; pen.setTransform(r, 0, 0, r, 0, 0); pen.clearRect(0, 0, W, H); pen.lineJoin = pen.lineCap = 'round'; pen.textBaseline = 'middle';
  if (cam.g < 1) return;
  if (S.v === 'slice') {                                                      // the mass parabola: one curve for odd A, two for even
    const all = I.isobars(S.a).filter((u) => u.me !== null), sets = S.a % 2 ? [all] : [all.filter((u) => u.z % 2 === 0), all.filter((u) => u.z % 2)];
    for (const s of sets) if (s.length > 1) line(s.map((u) => seen(L, roof(u))), INK, 2);
    const foot = I.isobars(S.a).map((u) => { const r = roof(u); return [u, seen(L, [r[0] - 0.5, r[1] - 0.5, 0])]; }), gap = foot.length > 1 ? Math.abs(foot[1][1][0] - foot[0][1][0]) : 40;
    pen.textAlign = 'center'; pen.font = `600 ${Math.round(Math.max(12, Math.min(18, gap * 0.55)))}px ${TYPE}`; pen.fillStyle = INK;          // the elements along the water, as an axis
    foot.forEach(([u, q], i) => { if (gap > 21 || i % 2 === 0) pen.fillText(u.sym, q[0], q[1] + 13); });
  }
  names(L);
  if (hover) ring(L, hover, '#fff', 2.5);
  if (!run) return;
  if (run.whole) ring(L, run.whole, MARK, 2.2);
  for (const b of run.balls) {
    const S = b.way.states, steps = b.way.steps;
    if (run.whole && run.fly < 1) { ball(L, bow(roof(run.whole), roof(S[0].u), run.fly)); continue; }
    for (let i = 0; i <= b.step && i < steps.length; i++) { const end = i < b.step ? 1 : b.part, f = roof(S[i].u), t = roof(S[i + 1].u); if (end) line(Array.from({ length: 15 }, (_, k) => seen(L, bow(f, t, end * k / 14))), LINE[kind(steps[i].code)], 3.4); }
    for (const s of S.slice(0, b.step + 1)) ring(L, s.u, MARK, 2.2);
    ball(L, b.step < steps.length ? bow(roof(S[b.step].u), roof(S[b.step + 1].u), b.part) : roof(S.at(-1).u));
  }
}

// ---- the balls: { balls: [{ way, step, part }], whole: the nucleus that splits, fly: how far its fragments are } ----
function start(ways, whole = null) { run = { balls: ways.map((way) => ({ way, step: 0, part: 0 })), whole, fly: 0, on: false }; go(); }
function go() {
  const most = Math.max(...run.balls.map((b) => b.way.steps.length));
  if (calm.matches || (!most && !run.whole)) { run.fly = 1; for (const b of run.balls) { b.step = b.way.steps.length; b.part = 0; } run.on = false; if (run.whole && run.near) glide(run.near()); now(); return wake(); }
  Object.assign(run, { on: true, fly: 0, t0: performance.now() + (moving ? 750 : 150), lead: run.whole ? 1300 : 0, each: most > 8 ? 520 : 700 }); for (const b of run.balls) b.step = b.part = 0; now(); wake();
}
const ease = (p) => p < 0.5 ? 2 * p * p : 1 - 2 * (1 - p) ** 2;
function roll(t) {
  const x = t - run.t0 - run.lead; run.fly = run.lead ? ease(Math.max(0, Math.min(1, 1 + x / run.lead))) : 1; let left = x < 0, new_ = x >= 0 && !document.querySelector('.steps li.now');
  if (x >= 0 && run.whole && run.near) { const n = run.near; run.near = null; glide(n()); run.lead = 0; run.t0 = t + 700; return; }                    // then closer, before they go on
  for (const b of run.balls) { const n = b.way.steps.length, k = Math.max(0, x) / run.each, s = Math.min(n, Math.floor(k)); new_ ||= s !== b.step; b.step = s; b.part = s === n || x < 0 ? 0 : ease(Math.min(1, (k - s) / 0.78)); left ||= s < n; }
  run.on = left; if (new_) now();
}
function now() {                                                              // the lines of the lists where the balls are
  document.querySelectorAll('.steps li.now').forEach((e) => e.classList.remove('now'));
  if (!run || (run.whole && run.fly < 1)) return;
  run.balls.forEach((b, k) => { const e = document.querySelector(`#card li[data-b="${k}"][data-i="${Math.min(b.step, b.way.steps.length - 1)}"]`); if (!e || e.closest('[hidden]')) return; e.classList.add('now'); const box = e.closest('#f-steps') || e.parentElement, d = e.getBoundingClientRect(), c = box.getBoundingClientRect(); if (k === 0 || run.balls[0].step >= run.balls[0].way.steps.length) { if (d.top < c.top || d.bottom > c.bottom) box.scrollTop += d.top - c.top - c.height / 2; } });
}

// ---- the card ----
const name = (s) => `<sup>${s.u.a}${s.m}</sup>${s.u.sym}`, named = (u) => name(u.states[0]);
const life = (s) => s.lt === E.STABLE ? 'stable' : s.lt === null ? 'half-life not known' : E.timeShort(s.lt), short = (s) => s.lt === null ? 'not known' : life(s);
const mev = (x) => x === 0 ? '0' : x.toFixed(x < 0.1 ? 3 : 2), slug = (u) => `${u.sym}-${u.a}`;
const heightOf = (u) => u.me === null ? 'NuDat has no mass for it, so its height is its neighbours\' mean.' : I.low.get(u.a) === u ? `The most bound nuclide of A = ${u.a}.` : `${u.meSyst ? '≈ ' : ''}${mev(I.above(u))} MeV above ${named(I.low.get(u.a))}.`;
const list = (w, k) => w.steps.map((b, i) => `<li data-b="${k}" data-i="${i}"><i class="${kind(b.code)}" style="--c: var(--${kind(b.code)})">${esc(E.modeText(b.code))}</i><span>${b.en ? `${b.en.approx ? '≈ ' : ''}${mev(b.en.q / 1000)} MeV` : ''}</span><b>${name(b.to)}</b><span>${short(b.to)}</span></li>`).join('');
const ends = (w) => { const s = w.states.at(-1), n = name(s); return { stable: '', long: `${n} lives longer than a billion years.`, fission: `${n} mostly splits, so its way ends here.`, none: `NuDat lists no decay of ${n}.`, unknown: `NuDat does not say what ${n} decays to.` }[w.end]; };
const shown = (id) => { $('#card').hidden = !id; for (const c of ['c-decay', 'c-fission', 'c-slice']) $(`#${c}`).hidden = c !== id; };

function tell() {                                                             // the state chosen
  const s = S.p, u = s.u, w = run.balls[0].way;
  $('#d-name').innerHTML = name(s); $('#d-life').textContent = s.lt === E.STABLE ? 'Stable' : s.lt === null ? 'Half-life not known' : `Half-life ${life(s)}`; $('#d-high').innerHTML = heightOf(u);
  $('#d-steps').innerHTML = list(w, 0); $('#d-steps').scrollTop = 0; $('#d-end').innerHTML = ends(w);
  $('#d-links').innerHTML = `${w.steps.length ? '<button type="button" class="act">Again</button>' : ''}${u.z ? `<a class="ours" href="../nuclide/${slug(u)}">Nuclide page</a>` : ''}${s.modes.length ? `<a class="ours" href="../decay-chains/#${s.name}">Decay Chains</a>` : ''}${u.z ? `<a class="ours" href="../chart-of-nuclides/#p=${u.a}${u.sym}">Chart of Nuclides</a>` : ''}`;
  $('#d-links button')?.addEventListener('click', go);
}
function choose(s, still) {
  S.p = s; const w = I.way(s), leaves = w.states.some((x) => x.u.a !== S.a);
  if (S.v === 'slice' && !leaves) { start([w]); slice(true); return save(); }                          // along the cut
  set('decay'); shown('c-decay'); start([w]); tell(); marks();
  if (!still) glide(frame(w.states.flatMap((x) => around(x.u)), { ...cam, tilt: Math.max(0.8, cam.tilt) }, 48)); go(); save();
}

let yields = null;
const rand = () => crypto.getRandomValues(new Uint32Array(1))[0] / 4294967296;
async function split() {
  set('fission'); shown('c-fission'); marks(); save();
  if (!yields) {
    $('#f-says').textContent = 'Loading the yields…'; $('#again').disabled = true;
    try { const { scripts } = await import('../static/app-data.js'), r = await fetch('../api/reactor-antineutrinos/nuclides', { signal: AbortSignal.timeout(30000) }); if (!r.ok) throw Error(r.status); const d = await r.json(); if (!window.RNU) await scripts('../reactor-antineutrinos/core.js'); yields = window.RNU.build(d); }
    catch { $('#f-says').textContent = 'The yields could not be loaded.'; $('#again').disabled = false; return; }
    $('#again').disabled = false; if (S.v !== 'fission') return;
  }
  const f = I.fission(yields, S.f, rand), [a, b] = f.ways;
  $('#f-name').innerHTML = `${named(f.target)} + n → ${name(a.states[0])} + ${name(b.states[0])}${f.neutrons ? ` + ${f.neutrons > 1 ? f.neutrons : ''}n` : ''}`;
  $('#f-says').innerHTML = `${f.prompt.toFixed(0)} MeV at once. ${f.later.toFixed(1)} MeV later in the decays, with ${f.betas} antineutrino${f.betas === 1 ? '' : 's'}.`;
  $('#f-steps').innerHTML = f.ways.map((w, k) => `<h3>${name(w.states[0])} <span>${short(w.states[0])}</span></h3><ol class="steps">${list(w, k)}</ol>${ends(w) ? `<p class="soft">${ends(w)}</p>` : ''}`).join(''); $('#f-steps').scrollTop = 0;
  const all = f.ways.flatMap((w) => w.states.flatMap((s) => around(s.u, 3))), from = { ...cam, tilt: Math.max(0.8, Math.min(1.15, cam.tilt)) };
  run = null; glide(frame([...all, ...around(f.whole, 3)], from, 60)); start(f.ways, f.whole); run.near = () => frame(all, cam, 60); if (calm.matches) go();
}

function slice(keep) {                                                        // the island cut at S.a
  $('#a').value = S.a; $('#a-out').textContent = S.a; const all = I.isobars(S.a), most = Math.max(1, ...all.map((u) => I.above(u) ?? 0));
  $('#s-says').innerHTML = `${all.length} nuclides.${S.a % 2 || all.length < 5 ? '' : ' Two curves, since odd numbers of both protons and neutrons cost energy.'}`;
  $('#s-list').innerHTML = all.map((u, i) => `<li${run?.balls[0].way.states.at(-1).u === u && S.p ? ' class="now"' : ''}><button type="button" data-i="${i}"><b>${named(u)}</b><span class="bar" style="--w: ${((I.above(u) ?? 0) / most * 100).toFixed(1)}"><span>${u.me === null ? 'no mass' : `${u.meSyst ? '≈ ' : ''}${mev(I.above(u))} MeV`}</span></span><span>${short(u.states[0])}</span></button></li>`).join('');
  $('#s-trends').href = `../nuclide-trends/#by=a&p=${(I.low.get(S.a) || all[0]).name}`;
  if (keep) return;
  high = full.map((h, i) => (at[i] && at[i].a < S.a ? -5 : h)); land.cut(S.a - X0 - Y0, high); wake();
}
const face = () => { const p = I.isobars(S.a).flatMap((u) => { const r = roof(u); return [r, [r[0], r[1], 0]]; }); return frame(p, { ...cam, yaw: Math.PI / 4, tilt: 0.5 }, 26); };
function open(a, still) { S.a = Math.max(1, Math.min(I.LAST, a)); S.p = null; run = null; set('slice'); shown('c-slice'); marks(); slice(); if (!still) glide(face()); save(); }
let settle = 0;
$('#a').max = I.LAST; $('#a').addEventListener('input', () => { S.a = +$('#a').value; S.p = null; run = null; slice(); clearTimeout(settle); settle = setTimeout(() => { glide(face()); save(); }, 160); });
$('#s-list').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) choose(I.isobars(S.a)[+b.dataset.i].states[0]); });

// ---- what is shown, in the buttons and in the address ----
function set(v) { if (S.v === 'slice' && v !== 'slice') { high = full; land.cut(0, full); } S.v = v; point(null); }
function marks() {
  for (const b of $('#views').children) b.setAttribute('aria-pressed', String(b.dataset.v === S.v)); for (const b of $('#fuels').children) b.setAttribute('aria-pressed', String(b.dataset.f === S.f));
  for (const b of $('#starts').children) b.setAttribute('aria-pressed', String(S.v === 'decay' && b.dataset.p === S.p?.name)); $('#hint').hidden = S.v !== 'decay'; $('#hint p').hidden = Boolean(S.p);
}
let mine = '';
const save = () => { mine = S.v === 'fission' ? `#f=${S.f}` : S.v === 'slice' ? `#a=${S.a}${S.p ? `&p=${S.p.name}` : ''}` : S.p ? `#p=${S.p.name}` : ''; history.replaceState(null, '', location.pathname + location.search + mine); };
function load() {
  const q = new URLSearchParams(location.hash.slice(1)), p = q.get('p') && E.find(q.get('p')), a = Math.round(+q.get('a')), f = q.get('f');
  if (a >= 1 && a <= I.LAST) { open(a); if (p && p.u.a === a) choose(p); } else if (I.FUELS.some((x) => x[0] === f)) { S.f = f; split(); } else if (p) choose(p); else whole();
}
function whole() { S.p = null; run = null; set('decay'); shown(null); marks(); glide(home()); save(); }
addEventListener('hashchange', () => { if (location.hash !== mine) load(); });
$('#views').addEventListener('click', (e) => { const v = e.target.closest('button')?.dataset.v; if (!v || v === S.v) return; if (v === 'fission') split(); else if (v === 'slice') open(S.v === 'decay' && S.p ? S.p.u.a : S.a || 132); else if (S.p) choose(S.p); else whole(); });
for (const [f] of I.FUELS) { const b = document.createElement('button'); b.type = 'button'; b.dataset.f = f; b.innerHTML = named(E.find(f).u); b.onclick = () => { S.f = f; split(); }; $('#fuels').append(b); }
for (const p of ['238U', '232Th', '92Rb', '100Sn']) { const s = E.find(p), b = document.createElement('button'); b.type = 'button'; b.dataset.p = p; b.innerHTML = name(s); b.onclick = () => choose(s); $('#starts').append(b); }
$('#again').onclick = split;
$('#n-none').textContent = nuc.filter((u) => u.me === null).length;
$('#about-b').onclick = () => $('#about').showModal();
const finder = $('#finder'), say = (t) => { $('#q-note').textContent = t; };
finder.suggestions = (items) => items.map((x) => ({ s: E.find(x.label) || E.find(x.url.split('/').pop()), x })).filter((x) => x.s).map(({ s }) => ({ label: E.pretty(s), note: life(s), pick: () => { $('#q').value = ''; say(''); choose(s); } }));
finder.addEventListener('submit', (e) => { e.preventDefault(); const s = E.find($('#q').value); if (!s) return say('No such nuclide'); say(''); $('#q').value = ''; $('#q').blur(); choose(s); });
$('#q').addEventListener('input', () => say(''));

// ---- the hand: one finger or the mouse turns, two fingers or the right button move, the wheel zooms where it points ----
const down = new Map(); let far = 0, pair = null;
const place = (e) => { const b = view.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top]; }, tilted = (t) => Math.max(0.36, Math.min(1.52, t));
function zoomAt(x, y, f) { moving = null; const a = ground(lens(), x, y); cam.d = Math.max(22, Math.min(600, cam.d * f)); const b = ground(lens(), x, y); cam.x += a[0] - b[0]; cam.y += a[1] - b[1]; wake(); }
function shift(x0, y0, x1, y1) { const L = lens(), a = ground(L, x0, y0), b = ground(L, x1, y1); cam.x = Math.max(-26, Math.min(234, cam.x + a[0] - b[0])); cam.y = Math.max(-26, Math.min(174, cam.y + a[1] - b[1])); }
view.addEventListener('contextmenu', (e) => e.preventDefault());
view.addEventListener('pointerdown', (e) => { view.setPointerCapture(e.pointerId); if (!down.size) far = 0; down.set(e.pointerId, place(e)); pair = null; moving = null; point(null); });
view.addEventListener('pointermove', (e) => {
  const p = place(e), was = down.get(e.pointerId);
  if (!was) { if (e.pointerType === 'mouse' && !moving && !run?.on) point(pick(lens(), ...p), p); return; }
  far += Math.hypot(p[0] - was[0], p[1] - was[1]); down.set(e.pointerId, p); if (far < 5) return; view.classList.add('turning');
  if (down.size === 2) {
    const [a, b] = [...down.values()], n = { x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2, s: Math.hypot(a[0] - b[0], a[1] - b[1]), t: Math.atan2(b[1] - a[1], b[0] - a[0]) };
    if (pair) { shift(pair.x, pair.y, n.x, n.y); let t = n.t - pair.t; if (t > Math.PI) t -= 2 * Math.PI; if (t < -Math.PI) t += 2 * Math.PI; cam.yaw -= t; zoomAt(n.x, n.y, pair.s / n.s); } pair = n;
  } else if (e.buttons === 2 || e.shiftKey) shift(...was, ...p); else { cam.yaw += (p[0] - was[0]) * 0.006; cam.tilt = tilted(cam.tilt + (p[1] - was[1]) * 0.005); }
  wake();
});
function lift(e) { const p = down.get(e.pointerId); down.delete(e.pointerId); pair = null; view.classList.remove('turning'); if (e.type === 'pointerup' && p && far < 5 && !down.size && e.button === 0) { const u = pick(lens(), ...p); if (u) choose(u.states[0]); } }
view.addEventListener('pointerup', lift); view.addEventListener('pointercancel', lift); view.addEventListener('pointerleave', () => point(null));
view.addEventListener('wheel', (e) => { e.preventDefault(); point(null); zoomAt(...place(e), Math.exp(Math.max(-60, Math.min(60, e.deltaY * (e.deltaMode ? 16 : 1))) * (e.ctrlKey ? 0.012 : 0.0022))); }, { passive: false });
view.addEventListener('keydown', (e) => {
  if (flying()) return;
  const t = { ArrowLeft: [-0.12, 0], ArrowRight: [0.12, 0], ArrowUp: [0, 0.08], ArrowDown: [0, -0.08] }[e.key];
  if (t) { moving = null; cam.yaw += t[0]; cam.tilt = tilted(cam.tilt + t[1]); wake(); } else if (e.key === '+' || e.key === '=') zoomAt(W / 2, H / 2, 0.85); else if (e.key === '-') zoomAt(W / 2, H / 2, 1.18); else return;
  e.preventDefault();
});
function point(u, p) {                                                        // the block under the mouse
  const t = $('#tip'); if (u !== hover) { hover = u; wake(); } view.classList.toggle('on', Boolean(u)); t.hidden = !u; if (!u) return;
  t.innerHTML = `<b>${named(u)}</b> ${u.lt === E.STABLE || u.lt === null ? life(u.states[0]) : `half-life ${life(u.states[0])}`}<br>${heightOf(u)}`;
  t.style.translate = `${Math.min(W - t.offsetWidth - 6, p[0] + 16)}px ${p[1] - t.offsetHeight - 12 > 0 ? p[1] - t.offsetHeight - 12 : p[1] + 22}px`;
}
$('#in').onclick = () => zoomAt(W / 2, H / 2, 0.7); $('#out').onclick = () => zoomAt(W / 2, H / 2, 1.42); $('#all').onclick = whole;

// ---- the flight from the home page's map and back (static/flight.js) ----
// There the land lies flat, seen from straight above. The camera that sees this land the same way: over the middle of the
// picture, as high as makes a nuclide as wide as there; the picture stretched upwards as that map is; the blocks sunk (g).
const { FLIGHT } = window, FRAME = { n0: -6, z1: 120.5, w: 188, h: 125 }, FLAT = 0.02;                // the frame of the home page's map (playground/homemap.py)
function flat(m) {
  const v = view.getBoundingClientRect(), a = m.w / FRAME.w, b = m.h / FRAME.h;
  return { x: (W / 2 - (m.x - v.left)) / a + FRAME.n0 - X0, y: (m.y - v.top - H / 2) / b + FRAME.z1 - Y0, d: lens().k / a, yaw: 0, tilt: Math.PI / 2, s: b / a, g: FLAT };
}
function lying() {                                                            // where that page has its land: as last seen in this window, or by its style sheet
  const m = FLIGHT.land, w = innerWidth, h = innerHeight; if (m && m.W === w && m.H === h) return m;
  return w >= 1080 ? { x: 0, y: 64, w, h: Math.min(h - 64, 0.665 * w + 40) - 37 } : { x: 0, y: 198, w, h: Math.max(200, Math.min(0.665 * w, h - 460, 600)) };
}
function rise() {
  aloft(true); cam = flat(lying()); marks(); save(); const to = home(), begin = { ...cam };
  // Two pictures behind the other page's, waited for: the first ones take a while, and would be a jerk at the start.
  for (const c of [{ ...to, g: 0.5 }, begin]) { land.paint(lens(c), W, H, c.d); land.gl.readPixels(0, 0, 1, 1, land.gl.RGBA, land.gl.UNSIGNED_BYTE, new Uint8Array(4)); }
  requestAnimationFrame(() => { FLIGHT.arrived(); glide(to, 2600, () => aloft(false), off); });              // up while the old picture still fades
}
$('#landing').onclick = () => {
  if (calm.matches) return location.assign('../');
  aloft(true); set('decay'); S.p = null; run = null; glide(flat(lying()), 2100, () => FLIGHT.leave('home', '../'));
};
addEventListener('backagain', () => { aloft(false); cam = home(); whole(); });

let first = true;
function size() {
  const b = view.parentElement.getBoundingClientRect(); if (!b.width || !b.height) return; W = b.width; H = b.height;
  const r = Math.min(devicePixelRatio || 1, 2, Math.sqrt(3.5e6 / (W * H))); for (const c of [view, over]) { c.width = Math.round(W * r); c.height = Math.round(H * r); }
  if (first) { first = false; if (FLIGHT.due && location.hash === '#fly') rise(); else { cam = home(); load(); } } wake();
}
new ResizeObserver(size).observe(view.parentElement); size();
document.fonts?.ready.then(() => { for (const k in width) delete width[k]; wake(); });
window.ISLAND = { S, flat: () => flat(lying()), get run() { return run; }, get cam() { return cam; }, lens, seen, roof, pick, land, label, ground };          // for the checks
})();
