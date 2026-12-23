/* A Neutron in Matter: the room, the chart, the label. The physics is in core.js. */
(function () {
  'use strict';
  const { THREE, OrbitControls, LineSegments2, LineSegmentsGeometry, LineMaterial } = window.T3;
  const C = window.NIM;
  const $ = s => document.querySelector(s);
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const N0 = 40, MAX_DRAWN = 240, MAX_VERTS = 4000;
  const INK = 0x171717;

  /* ---------- energy as colour ---------- */
  const STOPS = [[-2.3, 0x33287e], [-1, 0x2a7fd9], [0.5, 0x17978a], [2, 0x5f9a3f], [3.6, 0xd49a00], [5, 0xf2622e], [6.4, 0xd7263d], [7.3, 0x7a0c2e]];
  function colour(E) {
    const x = Math.log10(Math.max(E, 1e-9));
    let i = 0;
    while (i < STOPS.length - 2 && x > STOPS[i + 1][0]) i++;
    const [x0, c0] = STOPS[i], [x1, c1] = STOPS[i + 1], t = Math.min(1, Math.max(0, (x - x0) / (x1 - x0)));
    const ch = s => ((c0 >> s & 255) + t * ((c1 >> s & 255) - (c0 >> s & 255))) / 255;
    return [ch(16), ch(8), ch(0)];
  }
  const lin = v => (v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));     // three.js wants vertex colours linear
  const colourLin = E => colour(E).map(lin);
  const css = E => { const c = colour(E); return 'rgb(' + c.map(v => Math.round(v * 255)).join(',') + ')'; };

  /* ---------- state ---------- */
  const S = {
    med: Object.assign({}, C.PRESETS[0]),
    E: 2.45e6,
    space: { kind: 'bulk', box: [62, 15.1, 14], layers: [{ id: 'm', d: 30 }] },
  };
  let world = null, mat = null, chartMat = null, tally = null, gen = 0, busy = 0;
  let threads = [], sel = -1, ghost = null, flights = [], dirty = true;
  let R = C.mulberry((Date.now() ^ (Math.random() * 1e9)) >>> 0);
  const ext = { r: 0, down: 0, lat: 0 };

  /* ---------- the room ---------- */
  const canvas = $('#room');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(34, 1, 1, 1e5);
  const HOME = new THREE.Vector3(0.62, 0.36, 0.7).normalize();
  camera.position.copy(HOME).multiplyScalar(100);
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true; controls.dampingFactor = 0.12; controls.maxPolarAngle = Math.PI * 0.497;
  const V = { centre: new THREE.Vector3(), d: 100, auto: true, floor: -30, pane: 60, empty: 3 };
  controls.addEventListener('change', () => { dirty = true; });
  canvas.addEventListener('wheel', () => { V.auto = false; }, { passive: true });
  const touches = new Set();
  canvas.addEventListener('pointerdown', e => { touches.add(e.pointerId); if (e.button === 2 || touches.size > 1) V.auto = false; });
  addEventListener('pointerup', e => touches.delete(e.pointerId));
  addEventListener('pointercancel', e => touches.delete(e.pointerId));
  canvas.addEventListener('contextmenu', e => e.preventDefault());

  const res = new THREE.Vector2(1, 1);
  const matLine = new LineMaterial({ vertexColors: true, linewidth: 2.3, transparent: true, opacity: 1 });
  const matSel = new LineMaterial({ vertexColors: true, linewidth: 4.6, transparent: true, depthTest: false });
  const matShadow = new THREE.LineBasicMaterial({ color: 0x3a362c, transparent: true, opacity: 0.12, depthWrite: false });
  const matGhost = new THREE.LineBasicMaterial({ color: 0x9a968b, transparent: true, opacity: 0.6 });
  const P = (x, y, z) => [x, z, -y];           // physics (z up) to the scene (y up)

  function disc(hollow) {
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const g = c.getContext('2d');
    g.beginPath(); g.arc(32, 32, 24, 0, 7); g.fillStyle = '#fff'; g.fill();
    if (hollow) { g.lineWidth = 9; g.strokeStyle = '#fff'; g.stroke(); g.beginPath(); g.arc(32, 32, 20, 0, 7); g.globalCompositeOperation = 'destination-out'; g.fill(); g.globalCompositeOperation = 'source-over'; g.beginPath(); g.arc(32, 32, 22, 0, 7); g.lineWidth = 8; g.stroke(); }
    return new THREE.CanvasTexture(c);
  }
  function points(size, tex, col) {
    const m = new THREE.PointsMaterial({ size, sizeAttenuation: false, map: tex, transparent: true, alphaTest: 0.35, vertexColors: !col, color: col || 0xffffff, depthTest: false });
    const p = new THREE.Points(new THREE.BufferGeometry(), m);
    p.frustumCulled = false; p.renderOrder = 6;
    scene.add(p);
    return p;
  }
  const endsFull = points(10, disc(false)), endsOpen = points(11, disc(true)), knots = points(4, disc(false), INK);
  const source = points(9, disc(false), INK);
  source.geometry.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0], 3));

  // the floor: only its grid is drawn, at two decades, finer lines fading as the view widens
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { uStep: { value: 10 }, uFrac: { value: 0 }, uC: { value: new THREE.Vector3() }, uR: { value: 100 } },
    vertexShader: 'varying vec3 w; void main(){ vec4 p = modelMatrix * vec4(position,1.); w = p.xyz; gl_Position = projectionMatrix * viewMatrix * p; }',
    fragmentShader: `varying vec3 w; uniform float uStep, uFrac, uR; uniform vec3 uC;
      float grid(float s){ vec2 q = w.xz / s; vec2 g = abs(fract(q - .5) - .5) / fwidth(q); return 1. - min(min(g.x, g.y), 1.); }
      void main(){
        float a = grid(uStep) * (1. - uFrac) * .10 + grid(uStep * 10.) * (.10 + .12 * uFrac) + grid(uStep * 100.) * .22 * uFrac;
        float f = exp(-pow(distance(w.xz, uC.xz) / uR, 2.));
        gl_FragColor = vec4(.14, .13, .11, a * f);
      }`,
  }));
  floor.rotation.x = -Math.PI / 2; floor.renderOrder = -2;
  scene.add(floor);

  function textPlane(text, weight) {
    const c = document.createElement('canvas'), g = c.getContext('2d'), f = (weight || 500) + ' 72px "Instrument Sans", Arial, sans-serif';
    g.font = f;
    c.width = Math.ceil(g.measureText(text).width) + 24; c.height = 100;
    g.font = f; g.fillStyle = '#2b2925'; g.textBaseline = 'middle'; g.fillText(text, 12, 54);
    const t = new THREE.CanvasTexture(c); t.anisotropy = 8;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false }));
    m.userData.aspect = c.width / c.height; m.userData.text = text; m.renderOrder = -1;
    return m;
  }
  function flat(m, x, z, h, anchor) {          // lay a text plane on the floor, h tall, its left edge (or centre) at x
    const w = h * m.userData.aspect;
    m.rotation.set(-Math.PI / 2, 0, 0);
    m.scale.set(w, h, 1);
    m.position.set(anchor === 'c' ? x : x + w / 2, V.floor + 0.002 * h, z);
  }
  // things that say how big it is
  const furniture = new THREE.Group(); scene.add(furniture);
  const bar = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: INK }));
  bar.rotation.x = -Math.PI / 2; furniture.add(bar);
  let barText = null, barLen = 0;
  const drop = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(0, -1, 0)]), new THREE.LineBasicMaterial({ color: INK, transparent: true, opacity: 0.35 }));
  furniture.add(drop);
  const person = (() => {
    const c = document.createElement('canvas'); c.width = 128; c.height = 384;
    const g = c.getContext('2d'); g.fillStyle = '#8d897e';
    g.beginPath(); g.arc(64, 30, 26, 0, 7); g.fill();
    g.beginPath(); g.roundRect(22, 64, 84, 150, 26); g.fill();
    g.beginPath(); g.roundRect(30, 190, 30, 190, 12); g.fill();
    g.beginPath(); g.roundRect(68, 190, 30, 190, 12); g.fill();
    const m = new THREE.Mesh(new THREE.PlaneGeometry(175 / 3, 175), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, side: THREE.DoubleSide }));
    furniture.add(m);
    return m;
  })();
  const personText = textPlane('a person, 1.75 m'); furniture.add(personText);
  const pencil = (() => {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 16.4, 6), new THREE.MeshBasicMaterial({ color: 0xe9b824 }));
    body.rotation.z = Math.PI / 2;
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.36, 1.6, 6), new THREE.MeshBasicMaterial({ color: 0xd8c3a0 }));
    tip.rotation.z = -Math.PI / 2; tip.position.x = 9;
    const lead = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.5, 6), new THREE.MeshBasicMaterial({ color: 0x2b2925 }));
    lead.rotation.z = -Math.PI / 2; lead.position.x = 9.55;
    const rub = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 1, 12), new THREE.MeshBasicMaterial({ color: 0xd9788a }));
    rub.rotation.z = Math.PI / 2; rub.position.x = -8.7;
    g.add(body, tip, lead, rub);
    furniture.add(g);
    return g;
  })();
  const pencilText = textPlane('a pencil, 19 cm'); furniture.add(pencilText);
  const space = new THREE.Group(); scene.add(space);     // the tank or the wall
  const threadsGroup = new THREE.Group(); scene.add(threadsGroup);
  const ghostGroup = new THREE.Group(); scene.add(ghostGroup);

  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    if (innerWidth > 900) camera.setViewOffset(w, h, 0, h * 0.07, w, h); else camera.clearViewOffset();
    camera.updateProjectionMatrix();
    res.set(w, h);
    matLine.resolution.copy(res); matSel.resolution.copy(res);
    dirty = true;
    drawChart();
  }
  new ResizeObserver(resize).observe(canvas);

  /* ---------- threads ---------- */
  function clearThreads() {
    for (const r of threads) { threadsGroup.remove(r.line, r.shadow); r.line.geometry.dispose(); r.shadow.geometry.dispose(); }
    threads = []; sel = -1; flights = [];
    ext.r = 0; ext.down = 0; ext.lat = 0;
    markEnds(); showThread();
  }
  function addThread(tr, delay, slow) {
    const n = tr.x.length, step = Math.max(1, Math.ceil((n - 1) / MAX_VERTS));
    const idx = [];
    for (let k = 0; k < n - 1; k += step) idx.push(k);
    idx.push(n - 1);
    const m = idx.length - 1, pos = new Float32Array(m * 6), col = new Float32Array(m * 6), sh = new Float32Array((m + 1) * 3);
    for (let j = 0; j <= m; j++) {
      const k = idx[j], p = P(tr.x[k], tr.y[k], tr.z[k]);
      sh[j * 3] = p[0]; sh[j * 3 + 2] = p[2];
      if (j < m) { pos.set(p, j * 6); const c = colourLin(tr.e[k]); col.set(c, j * 6); col.set(c, j * 6 + 3); }
      if (j > 0) pos.set(p, (j - 1) * 6 + 3);
    }
    const geo = new LineSegmentsGeometry();
    geo.setPositions(pos); geo.setColors(col);
    const line = new LineSegments2(geo, matLine);
    line.frustumCulled = false; line.renderOrder = 2;
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.BufferAttribute(sh, 3));
    const shadow = new THREE.Line(sg, matShadow);
    shadow.frustumCulled = false; shadow.renderOrder = -1;
    const grow = !reduce && delay >= 0;
    const rec = { tr, line, shadow, idx, m, shown: grow ? 0 : m, seen: 0, r: 0, t0: performance.now() + Math.max(0, delay), dur: slow ? Math.min(4200, 1600 + m * 9) : Math.min(1800, 500 + m * 4), done: !grow };
    geo.instanceCount = rec.shown; sg.setDrawRange(0, rec.shown + 1);
    threadsGroup.add(line, shadow);
    threads.push(rec);
    if (!grow) reach(rec);
    while (threads.length > MAX_DRAWN) {
      const old = threads.shift();
      threadsGroup.remove(old.line, old.shadow); old.line.geometry.dispose(); old.shadow.geometry.dispose();
      if (sel >= 0) sel--;
    }
    dirty = true;
  }
  function reach(rec) {                         // widen what the camera must hold, by what is newly drawn
    const tr = rec.tr;
    for (let j = rec.seen; j <= rec.shown; j++) {
      const k = rec.idx[j], x = tr.x[k], y = tr.y[k], z = tr.z[k];
      const r = Math.hypot(x, y, z); if (r > ext.r) ext.r = r; if (r > rec.r) rec.r = r;
      if (-z > ext.down) ext.down = -z;
      const l = Math.max(Math.abs(y), Math.abs(z)); if (l > ext.lat) ext.lat = l;
    }
    rec.seen = rec.shown;
  }
  function markEnds() {
    const full = [], fc = [], open = [];
    for (const r of threads) {
      if (!r.done) continue;
      const tr = r.tr, k = tr.x.length - 1, p = P(tr.x[k], tr.y[k], tr.z[k]), f = tr.fate;
      if (f.kind === 'end') { full.push(...p); fc.push(...(f.rx === 1 ? [0.09, 0.09, 0.09] : f.rx === 3 ? [0.84, 0.15, 0.24] : [0.42, 0.13, 0.5])); }
      else open.push(...p);
    }
    endsFull.geometry.dispose(); endsFull.geometry = new THREE.BufferGeometry();
    endsFull.geometry.setAttribute('position', new THREE.Float32BufferAttribute(full, 3));
    endsFull.geometry.setAttribute('color', new THREE.Float32BufferAttribute(fc, 3));
    endsOpen.geometry.dispose(); endsOpen.geometry = new THREE.BufferGeometry();
    endsOpen.geometry.setAttribute('position', new THREE.Float32BufferAttribute(open, 3));
    endsOpen.geometry.setAttribute('color', new THREE.Float32BufferAttribute(open.map(() => 0.09), 3));
    dirty = true;
  }
  function collect(tr) {                        // free flights for the chart: energy and length, in the chart's material
    const layer = world.kind === 'wall' ? +$('#c-layer').value || 0 : 0;
    for (let k = 1; k < tr.x.length && flights.length < 16000; k++) {
      if (tr.who[k] < 0 || tr.who[k - 1] === -2 || tr.layer[k] !== layer) continue;
      flights.push(tr.e[k - 1], Math.hypot(tr.x[k] - tr.x[k - 1], tr.y[k] - tr.y[k - 1], tr.z[k] - tr.z[k - 1]));
    }
  }
  async function release(n) {
    if (!world) return;
    const g = gen;
    busy++;
    let i = 0;
    while (i < n && g === gen) {
      const t = performance.now();
      while (i < n && performance.now() - t < 22) {
        const tracks = C.life(world, S.E, R, true);
        tally.add(tracks);
        for (const tr of tracks) { addThread(tr, n === 1 ? 0 : i * 16, n === 1); collect(tr); }
        i++;
      }
      writeLabel(); drawOverlay();
      if (i < n) await new Promise(requestAnimationFrame);
    }
    busy--;
    if (g === gen) { writeLabel(); if (n === 1) select(threads.length - 1); }
  }

  /* ---------- the space: nothing, a tank, or a wall ---------- */
  const TINTS = [0x2a7fd9, 0xd49a00, 0x5f9a3f, 0xd7263d, 0x6b4fa3, 0x17978a];
  function buildSpace() {
    for (const c of [...space.children]) { space.remove(c); c.geometry && c.geometry.dispose(); }
    if (world.kind === 'bulk' && world.box) {
      const [a, b, c] = world.box;
      const box = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(2 * a, 2 * c, 2 * b)), new THREE.LineBasicMaterial({ color: INK, transparent: true, opacity: 0.55 }));
      space.add(box);
      const t = textPlane('tank ' + S.space.box.join(' × ') + ' m');
      t.userData.tank = true; space.add(t);
    }
    if (world.kind === 'wall') {
      let x = 0;
      world.layers.forEach((L, i) => {
        const m = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: TINTS[i % TINTS.length], transparent: true, opacity: 0.07, depthWrite: false, side: THREE.DoubleSide }));
        const e = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1)), new THREE.LineBasicMaterial({ color: TINTS[i % TINTS.length], transparent: true, opacity: 0.7 }));
        m.userData.pane = e.userData.pane = { x: x + L.d / 2, d: L.d };
        const t = textPlane(L.mat.name + ', ' + C.fmtLen(L.d));
        t.userData.layer = { x: x + L.d / 2, i };
        space.add(m, e, t);
        x += L.d;
      });
      const beam = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 0, 0)]), new THREE.LineBasicMaterial({ color: INK, transparent: true, opacity: 0.5 }));
      beam.userData.beam = true; space.add(beam);
    }
  }
  const thick = () => world.layers.reduce((s, L) => s + L.d, 0);

  /* ---------- the picture kept in grey ---------- */
  function setGhost(tracks, text) {
    for (const c of [...ghostGroup.children]) { ghostGroup.remove(c); c.geometry && c.geometry.dispose(); }
    ghost = null;
    if (!tracks || !tracks.length) return;
    const pos = [];
    let r = 0;
    for (const tr of tracks) {
      const n = tr.x.length, step = Math.max(1, Math.ceil((n - 1) / MAX_VERTS));
      let a = P(tr.x[0], tr.y[0], tr.z[0]);
      for (let k = step; ; k += step) {
        if (k > n - 1) k = n - 1;
        const b = P(tr.x[k], tr.y[k], tr.z[k]);
        pos.push(...a, ...b); a = b;
        r = Math.max(r, Math.hypot(...b));
        if (k === n - 1) break;
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    const lines = new THREE.LineSegments(g, matGhost); lines.frustumCulled = false;
    const c = document.createElement('canvas'), q = c.getContext('2d'), f = '500 30px "Instrument Sans", Arial, sans-serif';
    q.font = f; c.width = Math.ceil(q.measureText(text).width) + 84; c.height = 64;
    q.font = f; q.textBaseline = 'middle';
    q.fillStyle = 'rgba(253,252,249,.92)'; q.strokeStyle = '#8a867b'; q.lineWidth = 1.5;
    q.beginPath(); q.roundRect(50, 3, c.width - 52, 40, 4); q.fill(); q.stroke();
    q.strokeStyle = '#55534e'; q.lineWidth = 2; q.beginPath(); q.arc(12, 52, 7, 0, 7); q.stroke(); q.beginPath(); q.moveTo(18, 47); q.lineTo(50, 30); q.stroke();
    q.fillStyle = '#2b2925'; q.fillText(text, 62, 24);
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), sizeAttenuation: false, depthTest: false, transparent: true }));
    sp.center.set(12 / c.width, 1 - 52 / c.height);
    sp.userData.px = [c.width / 2, c.height / 2];
    sp.renderOrder = 7;
    ghostGroup.add(lines, sp);
    ghost = { r, text, sprite: sp };
    dirty = true;
  }

  /* ---------- frame ---------- */
  const tmpV = new THREE.Vector3();
  function frame(now) {
    requestAnimationFrame(frame);
    if (document.hidden) return;
    // growing threads
    let grew = false, finished = false;
    for (const r of threads) {
      if (r.done) continue;
      const p = Math.min(1, Math.max(0, (now - r.t0) / r.dur));
      const k = Math.round(p * r.m);
      if (k !== r.shown) { r.shown = k; r.line.geometry.instanceCount = k; r.shadow.geometry.setDrawRange(0, k + 1); reach(r); grew = true; }
      if (p >= 1) { r.done = true; finished = true; }
    }
    if (finished) markEnds();
    if (grew) dirty = true;
    // where the camera wants to be
    if (world) {
      let want, wd, wf;
      if (world.kind === 'wall') {
        const w = thick();
        V.pane = Math.max(2.4 * w, 2.3 * ext.lat, 20);
        want = tmpV.set(w / 2, 0, 0); wd = V.pane * 3.1; wf = -V.pane / 2;
      } else if (world.box) {
        want = tmpV.set(0, 0, 0); wd = Math.hypot(...world.box) * 2.5; wf = -world.box[2];
      } else {
        // hold most of the threads, not the one that went furthest
        const rs = threads.map(r => r.r).sort((a, b) => a - b), q85 = rs.length ? rs[Math.floor(0.85 * (rs.length - 1))] : 0;
        const rr = Math.max(q85 * 1.3, ext.r * 0.45, ghost && !ext.r ? ghost.r : 0, ext.r ? 3 : V.empty);
        want = tmpV.set(0, 0, 0); wd = rr * 3.3; wf = -Math.max(ext.down * 1.05, rr * 0.42);
      }
      const k = reduce ? 1 : 0.05;
      if (Math.abs(V.floor - wf) > 1e-4 * Math.abs(wf)) { V.floor += (wf - V.floor) * k; dirty = true; }
      if (V.auto) {
        const off = camera.position.clone().sub(controls.target), d = off.length();
        if (Math.abs(d - wd) > 1e-3 * wd || controls.target.distanceTo(want) > 1e-3 * wd) {
          controls.target.lerp(want, k);
          camera.position.copy(controls.target).add(off.setLength(d + (wd - d) * k));
          dirty = true;
        }
      }
    }
    controls.update();
    if (!dirty) return;
    dirty = false;
    const d = camera.position.distanceTo(controls.target);
    camera.near = d / 400; camera.far = d * 120; camera.updateProjectionMatrix();
    // floor grid
    const L = Math.log10(d / 7), kk = Math.floor(L);
    floor.material.uniforms.uStep.value = Math.pow(10, kk);
    floor.material.uniforms.uFrac.value = L - kk;
    floor.material.uniforms.uC.value.copy(controls.target);
    floor.material.uniforms.uR.value = d * 2.2;
    floor.scale.setScalar(d * 14);
    floor.position.set(controls.target.x, V.floor, controls.target.z);
    // scale bar: a round length near a fifth of the view
    const len = Math.pow(10, Math.round(Math.log10(d / 5)));
    const fx = world && world.kind === 'wall' ? -0.75 * V.pane : 0, fz = world && world.kind === 'wall' ? V.pane * 0.3 : 0;
    if (len !== barLen) {
      barLen = len;
      if (barText) { furniture.remove(barText); barText.material.map.dispose(); }
      barText = textPlane(C.fmtLen(len, 1), 600); furniture.add(barText);
    }
    bar.scale.set(len, len * 0.02, 1); bar.position.set(fx + len / 2, V.floor + len * 1e-3, fz + len * 0.12);
    flat(barText, fx, fz + len * 0.26, len * 0.16);
    const inWall = !!world && world.kind === 'wall';
    drop.visible = source.visible = bar.visible = barText.visible = !inWall;
    drop.scale.set(1, -V.floor, 1);
    // the person and the pencil, each while it is a sensible size on screen
    const showP = !inWall && d > 260 && d < 60000, showC = !inWall && d < 420;
    person.visible = personText.visible = showP; pencil.visible = pencilText.visible = showC;
    if (showP) {
      person.position.set(fx - 75, V.floor + 87.5, fz);
      person.rotation.y = Math.atan2(camera.position.x - person.position.x, camera.position.z - person.position.z);
      flat(personText, fx - 75, fz + 26, Math.max(9, d * 0.012), 'c');
      personText.visible = d < 9000;
    }
    if (showC) {
      pencil.position.set(fx - 14, V.floor + 0.36, fz + 4); pencil.rotation.y = 0.5;
      flat(pencilText, fx - 14, fz + 9.5, Math.max(0.9, d * 0.012), 'c');
    }
    for (const c of space.children) {
      if (c.userData.pane) { c.scale.set(c.userData.pane.d, V.pane, V.pane); c.position.set(c.userData.pane.x, 0, 0); }
      if (c.userData.layer) flat(c, c.userData.layer.x, V.pane * (0.57 + 0.07 * c.userData.layer.i), V.pane * 0.055, 'c');
      if (c.userData.beam) c.scale.set(V.pane * 0.6, 1, 1);
      if (c.userData.tank) flat(c, -world.box[0], world.box[1] + d * 0.035, d * 0.022);
    }
    for (const r of threads) r.shadow.position.y = V.floor;
    if (ghost) {
      const h = canvas.clientHeight, f = 2 * Math.tan(camera.fov * Math.PI / 360) / h;
      ghost.sprite.scale.set(ghost.sprite.userData.px[0] * f, ghost.sprite.userData.px[1] * f, 1);
    }
    renderer.render(scene, camera);
  }

  /* ---------- picking a thread ---------- */
  let down = null;
  canvas.addEventListener('pointerdown', e => { down = [e.clientX, e.clientY]; });
  canvas.addEventListener('pointerup', e => {
    if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 5) return;
    const rect = canvas.getBoundingClientRect(), mx = e.clientX - rect.left, my = e.clientY - rect.top;
    let best = 14 * 14, hit = -1;
    const v = new THREE.Vector3();
    threads.forEach((r, i) => {
      const tr = r.tr;
      for (let j = 0; j <= r.shown; j++) {
        const k = r.idx[j], p = P(tr.x[k], tr.y[k], tr.z[k]);
        v.set(p[0], p[1], p[2]).project(camera);
        if (v.z > 1) continue;
        const dx = (v.x + 1) / 2 * rect.width - mx, dy = (1 - v.y) / 2 * rect.height - my, q = dx * dx + dy * dy;
        if (q < best) { best = q; hit = i; }
      }
    });
    select(hit);
  });
  function select(i) {
    if (sel >= 0 && threads[sel]) { threads[sel].line.material = matLine; threads[sel].line.renderOrder = 2; }
    sel = i >= 0 && i < threads.length ? i : -1;
    matLine.opacity = sel >= 0 ? 0.22 : 1;
    const kp = [];
    if (sel >= 0) {
      const r = threads[sel], tr = r.tr;
      r.line.material = matSel; r.line.renderOrder = 5;
      for (const k of r.idx) if (tr.who[k] >= 0) kp.push(...P(tr.x[k], tr.y[k], tr.z[k]));
    }
    knots.geometry.dispose(); knots.geometry = new THREE.BufferGeometry();
    knots.geometry.setAttribute('position', new THREE.Float32BufferAttribute(kp, 3));
    showThread(); drawOverlay();
    dirty = true;
  }
  addEventListener('keydown', e => {
    if (e.target.closest('input, select, textarea, [popover], dialog')) return;
    if (e.key === 'Escape') select(-1);
    if (sel >= 0 && e.key === 'ArrowRight') select((sel + 1) % threads.length);
    if (sel >= 0 && e.key === 'ArrowLeft') select((sel + threads.length - 1) % threads.length);
  });
  $('#t-next').onclick = () => select((sel + 1) % threads.length);
  $('#t-prev').onclick = () => select((sel + threads.length - 1) % threads.length);
  $('#t-close').onclick = () => select(-1);

  /* ---------- one thread, told ---------- */
  const matAt = tr => k => (world.kind === 'wall' ? world.layers[tr.layer[k]].mat : world.mat);
  function capLink(iso) {
    return C.IDX.cap.includes(iso.sym + iso.a) ? ' <a href="../capture-skyline/index.html#n=' + iso.sym + iso.a + '">Its γ rays</a>' : '';
  }
  function pageLink(iso) {
    return '<a href="../nuclide/' + iso.sym + '-' + iso.a + '">' + iso.name + '</a>';
  }
  function showThread() {
    const box = $('#thread');
    if (sel < 0 || !threads[sel]) { box.hidden = true; return; }
    box.hidden = false;
    const tr = threads[sel].tr, n = tr.x.length, m = matAt(tr), log = $('#t-log');
    $('#t-title').textContent = 'Thread ' + (sel + 1) + ' of ' + threads.length;
    const want = new Set();
    const hits = [];
    for (let k = 1; k < n; k++) if (tr.who[k] >= 0 || tr.who[k] === -3) hits.push(k);
    hits.slice(0, 3).forEach(k => want.add(k));
    for (const lim of [1e6, 1e3, 1, 3 * m(0).kT]) { const k = hits.find(k => tr.e[k] > 0 && tr.e[k] < lim && tr.e[k - 1] >= lim); if (k) want.add(k); }
    if (tr.longest > 0 && hits.length > 4) want.add(tr.longestAt + 1);
    want.add(n - 1);
    const list = [...want].sort((a, b) => a - b);
    log.textContent = '';
    const li0 = el('li'); li0.append(el('span', 't', '0'), el('span', '', tr.parent >= 0 ? 'knocked out of a nucleus by another neutron, with ' + C.fmtE(tr.E0) : 'born with ' + C.fmtE(tr.E0)));
    log.append(li0);
    let last = 0;
    for (const k of list) {
      const between = hits.filter(h => h > last && h < k).length;
      if (between) log.append(el('li', 'gap', '… ' + between.toLocaleString('en-US') + ' more collision' + (between > 1 ? 's' : '') + ', down to ' + C.fmtE(tr.e[k - 1])));
      const li = el('li'), w = tr.who[k], Ein = tr.e[k - 1];
      const fl = Math.hypot(tr.x[k] - tr.x[k - 1], tr.y[k] - tr.y[k - 1], tr.z[k] - tr.z[k - 1]);
      let s;
      if (w >= 0) {
        const iso = m(k).parts[w >> 3].iso, c = w & 7;
        s = (k === tr.longestAt + 1 && hits.length > 4 ? '<b>its longest flight, ' + C.fmtLen(fl) + ' at ' + C.fmtE(Ein) + '</b>, then ' : 'after ' + C.fmtLen(fl) + ', ') +
          (c === 0 ? 'scattered by ' + iso.name + ', left with ' + C.fmtE(tr.e[k])
            : c === 4 ? 'struck ' + iso.name + ' and left it excited or broken, left with ' + C.fmtE(tr.e[k])
              : c === 1 ? '<b>captured by ' + pageLink(iso) + '</b> at ' + C.fmtE(Ein) + '.' + capLink(iso)
                : c === 2 ? '<b>absorbed by ' + pageLink(iso) + '</b>, ' + (iso.xl || 'no neutron out') + ', at ' + C.fmtE(Ein) + '.'
                  : '<b>split ' + pageLink(iso) + '</b> at ' + C.fmtE(Ein) + '.');
      } else {
        const f = tr.fate.kind;
        s = f === 'out' ? '<b>left the tank</b> with ' + C.fmtE(Ein) : f === 'through' ? '<b>came out of the far side</b> with ' + C.fmtE(Ein) + (tr.fate.clean ? ', untouched' : '')
          : f === 'back' ? '<b>came back out of the front</b> with ' + C.fmtE(Ein) : 'still wandering after ' + C.CAP.toLocaleString('en-US') + ' collisions; given up';
      }
      const dot = '<i style="background:' + css(Ein) + '"></i>';
      li.innerHTML = '<span class="t">' + C.fmtTime(tr.t[k]) + '</span><span>' + dot + s + '</span>';
      log.append(li);
      last = k;
    }
    $('#t-sum').textContent = tr.n.toLocaleString('en-US') + ' collision' + (tr.n === 1 ? '' : 's') + ', ' + C.fmtLen(tr.path) + ' of path, ending ' + C.fmtLen(tr.r) + ' from the start after ' + C.fmtTime(tr.tEnd) + '.' +
      (threads[sel].idx.length - 1 < n - 1 ? ' Drawn through every ' + Math.ceil((n - 1) / MAX_VERTS) + 'th point.' : '');
  }

  /* ---------- the wall label ---------- */
  function row(dl, k, html) { const dt = el('dt', '', k), dd = el('dd'); dd.innerHTML = html; dl.append(dt, dd); }
  function describe(def, m) {
    return def.name + ', ' + C.sig(def.rho, 4) + ' g/cm³' + (m && m.sab ? ', hydrogen bound as in ' + (m.sab.id === 'h2o' ? 'water' : 'polyethylene') : m && m.T !== C.T0 ? ', ' + C.sig(m.T, 3) + ' K' : '');
  }
  function writeLabel(err) {
    const dl = $('#l-rows');
    dl.textContent = '';
    if (err) { $('#l-what').textContent = ''; row(dl, 'Medium', '<span class="busy">' + err + '</span>'); return; }
    if (!world || !tally) { $('#l-what').textContent = ''; row(dl, 'Medium', '<span class="busy">loading the cross sections…</span>'); return; }
    const n = tally.released;
    $('#l-what').textContent = (n ? n.toLocaleString('en-US') + ' neutron' + (n > 1 ? 's' : '') : 'Neutrons') + (world.kind === 'wall' ? ' arriving with ' : ' born with ') + C.fmtE(S.E) + (tally.extra ? ', and ' + tally.extra + ' more knocked out of nuclei' : '');
    if (world.kind === 'wall') row(dl, 'Medium', world.layers.map(L => C.fmtLen(L.d) + ' of ' + lower(L.mat)).join(', then '));
    else row(dl, 'Medium', describe(S.med, mat) + (world.box ? ', in a tank ' + S.space.box.join(' × ') + ' m' : ''));
    if (!n) { row(dl, 'Ends', '<span class="busy">none released yet</span>'); return; }
    const q = (a, p) => C.quantile(a, p);
    if (world.kind !== 'wall' && tally.r.length) {
      row(dl, 'Dimensions', 'Half end within <b>' + C.fmtLen(q(tally.r, 0.5), 2) + '</b> of the start, nine in ten within <b>' + C.fmtLen(q(tally.r, 0.9), 2) + '</b>');
    }
    if (tally.t.length) row(dl, 'Duration', 'Half are over in <b>' + C.fmtTime(q(tally.t, 0.5), 2) + '</b>, nine in ten in <b>' + C.fmtTime(q(tally.t, 0.9), 2) + '</b>' + (world.kind === 'wall' ? ' (those that stay)' : ''));
    row(dl, 'Collisions', 'Half have <b>' + Math.round(q(tally.n, 0.5)).toLocaleString('en-US') + '</b> or fewer; the most, ' + Math.max(...tally.n).toLocaleString('en-US'));
    const ul = el('ul');
    const add = (text, count, extra) => { const li = el('li'); li.innerHTML = '<span>' + text + (extra || '') + '</span><span>' + C.fmtPct(count / tally.ended) + '</span>'; ul.append(li); };
    const fates = tally.list();
    let shown = 0, rest = 0;
    for (const f of fates) {
      if (shown >= 6) { rest += f.count; continue; }
      shown++;
      if (f.kind === 'end') {
        const where = world.kind === 'wall' ? ' in layer ' + (f.layer + 1) : '';
        add((f.rx === 1 ? 'Captured by ' + pageLink(f.iso) : f.rx === 3 ? 'Split ' + pageLink(f.iso) : 'Absorbed by ' + pageLink(f.iso) + (f.iso.xl ? ' ' + f.iso.xl : '')) + where, f.count, f.rx === 1 ? capLink(f.iso) : '');
      } else if (f.kind === 'through') add('Through the wall', f.count);
      else if (f.kind === 'back') add('Back out of the front', f.count);
      else if (f.kind === 'out') add('Left the tank', f.count);
      else add('Still wandering after ' + C.CAP.toLocaleString('en-US') + ' collisions', f.count);
    }
    if (rest) add('Other ends', rest);
    const dt = el('dt', '', 'Ends'), dd = el('dd'); dd.append(ul); dl.append(dt, dd);
    if ((world.kind === 'wall' ? world.layers.map(L => L.mat) : [mat]).some(q => q.parts.some(p => p.iso.z === 18 && p.N > 0.3 * q.atoms)))
      row(dl, 'Note', 'Near 57 keV argon is clearer in the library (a free path of 42 m) than the ARTIE experiment found (about 14 m). These threads follow the library; see About.');
    if (world.kind === 'wall') {
      const ex = C.clean(world, S.E);
      row(dl, 'Untouched', '<b>' + C.fmtPct(tally.clean / n) + '</b> crossed without a collision; exactly, e<sup>−Σd</sup> = <b>' + C.fmtPct(ex) + '</b>' +
        (tally.throughE.length ? '. Those that came through carry ' + C.fmtE(C.mean(tally.throughE), 2) + ' on average' : ''));
    }
  }

  /* ---------- the chart ---------- */
  const plot = $('#plot'), X0 = -5, X1 = Math.log10(C.EMAX);
  let G = null, base = null, curve = null, hoverE = null;
  function drawChart() {
    if (!chartMat) return;
    const w = plot.clientWidth, h = plot.clientHeight, dpr = Math.min(devicePixelRatio || 1, 2);
    if (!w || !h) return;
    plot.width = w * dpr; plot.height = h * dpr;
    const m = { l: 52, r: 12, t: 10, b: 40 }, pw = w - m.l - m.r, ph = h - m.t - m.b;
    const prof = C.profile(chartMat);
    const cols = Math.max(2, Math.round(pw)), lo = new Float64Array(cols).fill(Infinity), hi = new Float64Array(cols).fill(-Infinity);
    for (let i = 0; i < prof.E.length; i++) {
      const c = Math.min(cols - 1, Math.max(0, Math.floor((Math.log10(prof.E[i]) - X0) / (X1 - X0) * cols)));
      const v = Math.log10(1 / prof.S[i]);
      if (v < lo[c]) lo[c] = v; if (v > hi[c]) hi[c] = v;
    }
    const ab = new Float64Array(cols);
    for (let c = 0; c < cols; c++) {
      const E = Math.pow(10, X0 + (c + 0.5) / cols * (X1 - X0)), sh = C.shares(chartMat, E), v = Math.log10(sh.free);
      if (v < lo[c]) lo[c] = v; if (v > hi[c]) hi[c] = v;
      ab[c] = sh.absorb > 0 ? Math.log10(1 / sh.absorb) : Infinity;
    }
    let y0 = Infinity, y1 = -Infinity;
    for (let c = 0; c < cols; c++) { y0 = Math.min(y0, lo[c]); y1 = Math.max(y1, hi[c]); }
    y0 = Math.floor(y0 - 0.15); y1 = Math.ceil(y1 + 0.15);
    G = { w, h, m, pw, ph, y0, y1, dpr, x: e => m.l + (Math.log10(e) - X0) / (X1 - X0) * pw, y: v => m.t + (y1 - v) / (y1 - y0) * ph };
    const off = document.createElement('canvas'); off.width = plot.width; off.height = plot.height;
    let g = off.getContext('2d'); g.scale(dpr, dpr);
    g.font = '12.5px "Instrument Sans", Arial, sans-serif';
    // grid and axes
    g.strokeStyle = '#e6e2d8'; g.lineWidth = 1; g.fillStyle = '#55534e';
    g.textAlign = 'right'; g.textBaseline = 'middle';
    const stepY = y1 - y0 > 7 ? 2 : 1;
    for (let v = y0; v <= y1; v++) {
      const y = Math.round(G.y(v)) + 0.5;
      g.beginPath(); g.moveTo(m.l, y); g.lineTo(m.l + pw, y); g.stroke();
      if ((v - y0) % stepY === 0) g.fillText(C.fmtLen(Math.pow(10, v), 1), m.l - 6, y);
    }
    g.textAlign = 'center'; g.textBaseline = 'top';
    for (let d = X0; d <= 7; d++) {
      const x = Math.round(G.x(Math.pow(10, d))) + 0.5;
      g.beginPath(); g.moveTo(x, m.t); g.lineTo(x, m.t + ph); g.stroke();
      if ((d + 6) % 3 === 0) g.fillText(C.fmtE(Math.pow(10, d), 1), x, m.t + ph + 15);
    }
    // the colour key runs along the energy axis
    for (let c = 0; c < cols; c++) { g.fillStyle = css(Math.pow(10, X0 + (c + 0.5) / cols * (X1 - X0))); g.fillRect(m.l + c * pw / cols, m.t + ph + 3, pw / cols + 0.5, 8); }
    base = off;
    // the curves go on a sheet of their own, so that the flights can be drawn under them
    curve = document.createElement('canvas'); curve.width = plot.width; curve.height = plot.height;
    g = curve.getContext('2d'); g.scale(dpr, dpr);
    g.font = '12.5px "Instrument Sans", Arial, sans-serif';
    g.save(); g.beginPath(); g.rect(m.l, m.t, pw, ph); g.clip();
    g.strokeStyle = '#a29d90'; g.setLineDash([4, 3]); g.lineWidth = 1.2; g.beginPath();
    for (let c = 0; c < cols; c++) { const x = m.l + (c + 0.5) * pw / cols, y = G.y(ab[c]); c ? g.lineTo(x, y) : g.moveTo(x, y); }
    g.stroke(); g.setLineDash([]);
    // free path to any collision: the span within each column
    g.fillStyle = '#171717'; g.beginPath();
    for (let c = 0; c < cols; c++) g.lineTo(m.l + (c + 0.5) * pw / cols, G.y(hi[c]) - 0.8);
    for (let c = cols - 1; c >= 0; c--) g.lineTo(m.l + (c + 0.5) * pw / cols, G.y(lo[c]) + 0.8);
    g.closePath(); g.fill();
    g.restore();
    g.fillStyle = '#7b776c'; g.textAlign = 'right'; g.textBaseline = 'bottom';
    let ca = -1;
    for (let c = 0; c < cols * 0.6; c++) { const y = G.y(ab[c]); if (y > m.t + 20 && y < m.t + ph - 4) ca = c; }
    if (ca > 110) g.fillText('to an absorption', m.l + (ca + 0.5) * pw / cols - 8, G.y(ab[ca]) - 5);
    drawOverlay();
  }
  function drawOverlay() {
    if (!G || !base) return;
    const g = plot.getContext('2d'), { m, pw, ph, dpr } = G;
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, plot.width, plot.height); g.drawImage(base, 0, 0); g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.save(); g.beginPath(); g.rect(m.l, m.t, pw, ph); g.clip();
    // every free flight flown so far
    g.fillStyle = 'rgba(215, 38, 61, .28)';
    for (let i = 0; i < flights.length; i += 2) g.fillRect(G.x(flights[i]) - 1, G.y(Math.log10(flights[i + 1])) - 1, 2, 2);
    g.restore();
    g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(curve, 0, 0); g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.save(); g.beginPath(); g.rect(m.l, m.t, pw, ph); g.clip();
    if (sel >= 0 && threads[sel]) {
      const tr = threads[sel].tr;
      g.lineWidth = 1; g.strokeStyle = 'rgba(23,23,23,.35)'; g.beginPath();
      const pts = [];
      for (let k = 1; k < tr.x.length; k++) {
        if (tr.who[k] < 0 || tr.who[k - 1] === -2) continue;
        const fl = Math.hypot(tr.x[k] - tr.x[k - 1], tr.y[k] - tr.y[k - 1], tr.z[k] - tr.z[k - 1]);
        pts.push([G.x(tr.e[k - 1]), G.y(Math.log10(fl)), tr.e[k - 1]]);
      }
      pts.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])));
      g.stroke();
      for (const p of pts) { g.fillStyle = css(p[2]); g.beginPath(); g.arc(p[0], p[1], 2.6, 0, 7); g.fill(); g.strokeStyle = '#fff'; g.lineWidth = 0.6; g.stroke(); }
    }
    g.restore();
    // where they are born
    const xb = Math.round(G.x(S.E)) + 0.5;
    g.strokeStyle = '#d7263d'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(xb, m.t); g.lineTo(xb, m.t + ph + 12); g.stroke();
    g.fillStyle = '#d7263d'; g.font = '600 12.5px "Instrument Sans", Arial, sans-serif'; g.textBaseline = 'top';
    g.textAlign = xb > m.l + pw - 60 ? 'right' : 'left';
    g.fillText('born', xb + (g.textAlign === 'right' ? -5 : 5), m.t + 2);
    if (hoverE) { const x = Math.round(G.x(hoverE)) + 0.5; g.strokeStyle = '#171717'; g.lineWidth = 1; g.setLineDash([2, 2]); g.beginPath(); g.moveTo(x, m.t); g.lineTo(x, m.t + ph); g.stroke(); g.setLineDash([]); }
    readout(hoverE || S.E);
  }
  function readout(E) {
    if (!chartMat) return;
    const sh = C.shares(chartMat, E);
    const who = sh.who.slice(0, 3).map(w => w.iso.name + ' ' + (w.rx === 0 ? 'scattering' : w.rx === 1 ? 'capture' : w.rx === 2 ? (w.iso.xl || 'absorption') : w.rx === 3 ? 'fission' : 'inelastic') + ' ' + C.fmtPct(w.share));
    $('#readout').innerHTML = 'At <b>' + C.fmtE(E) + '</b> the free path is <b>' + C.fmtLen(sh.free) + '</b>' + (sh.absorb > 0 ? ', and ' + C.fmtLen(1 / sh.absorb) + ' to an absorption' : '') + '. A collision there: ' + who.join(', ') + (sh.who.length > 3 ? ', …' : '') + '.';
  }
  const chartE = e => { const r = plot.getBoundingClientRect(), x = e.clientX - r.left; return G && x >= G.m.l && x <= G.m.l + G.pw ? Math.pow(10, X0 + (x - G.m.l) / G.pw * (X1 - X0)) : null; };
  plot.addEventListener('pointermove', e => { hoverE = chartE(e); drawOverlay(); });
  plot.addEventListener('pointerleave', () => { hoverE = null; drawOverlay(); });
  plot.addEventListener('click', e => { const E = chartE(e); if (E) setEnergy(+E.toPrecision(3)); });
  $('#c-big').onclick = e => { const on = $('#chart').classList.toggle('big'); e.target.setAttribute('aria-pressed', on); e.target.textContent = on ? 'Shrink' : 'Enlarge'; drawChart(); };
  $('#c-layer').onchange = () => { chartMat = world.layers[+$('#c-layer').value].mat; flights = []; for (const r of threads) collect(r.tr); $('#c-in').textContent = 'in ' + lower(chartMat); drawChart(); };
  $('#c-csv').onclick = () => {
    const p = C.profile(chartMat), rows = ['energy_eV,total_per_cm,free_path_cm,absorption_per_cm'];
    for (let i = 0; i < p.E.length; i++) rows.push([p.E[i].toPrecision(7), p.S[i].toPrecision(5), (1 / p.S[i]).toPrecision(5), p.A[i].toPrecision(5)].join(','));
    const a = el('a'); a.href = URL.createObjectURL(new Blob(['# ' + describe(chartMat.def, chartMat) + '; ENDF/B-VIII.1 (LANL Lib81, 293.6 K), thinned to 1%\n' + rows.join('\n') + '\n'], { type: 'text/csv' }));
    a.download = 'free-path-' + chartMat.name.toLowerCase().replace(/[^a-z0-9]+/g, '-') + '.csv'; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };

  /* ---------- putting a state to work ---------- */
  const lower = m => (m.def.id ? m.name.toLowerCase() : m.name);      // a formula keeps its capitals
  const defOf = id => (id === 'm' ? S.med : C.PRESETS.find(p => p.id === id));
  async function setup(opt) {
    const g = ++gen;
    world = null; tally = null;
    clearThreads(); writeLabel();
    $('#v-medium').textContent = S.med.name;
    $('#v-born').textContent = C.fmtE(S.E);
    $('#v-space').textContent = S.space.kind === 'bulk' ? 'no walls' : S.space.kind === 'tank' ? 'a tank ' + S.space.box.join(' × ') + ' m' : 'a wall of ' + S.space.layers.length + (S.space.layers.length > 1 ? ' layers' : ' layer');
    saveHash();
    let m, layers = null;
    try {
      m = await C.compile(S.med);
      if (S.space.kind === 'wall') layers = await Promise.all(S.space.layers.map(async L => ({ mat: L.id === 'm' ? m : await C.compile(defOf(L.id)), d: L.d })));
    } catch (e) { if (g === gen) writeLabel(e.message); return; }
    if (g !== gen) return;
    mat = m;
    world = layers ? { kind: 'wall', layers } : { kind: 'bulk', mat, box: S.space.kind === 'tank' ? S.space.box.map(v => v * 50) : null };
    tally = C.Tally();
    V.empty = Math.max(3, 2 / C.macro(mat, S.E));      // an empty room is shown two free paths wide
    const ls = $('#c-layer');
    ls.hidden = !layers; ls.textContent = '';
    if (layers) layers.forEach((L, i) => ls.append(new Option((i + 1) + ': ' + L.mat.name, i)));
    chartMat = layers ? layers[0].mat : mat;
    $('#c-in').textContent = 'in ' + lower(chartMat);
    if (world.kind !== 'bulk' || world.box) setGhost(null);
    buildSpace();
    V.auto = true;
    drawChart(); writeLabel();
    dirty = true;
    if (!opt || opt.release !== false) release(N0);
  }
  function setEnergy(E) {
    if (!(E >= C.EMIN && E <= C.EMAX)) return false;
    S.E = E; setup();
    return true;
  }

  /* ---------- controls ---------- */
  const tip = t => { $('#tip').textContent = t; clearTimeout(tip.t); tip.t = setTimeout(() => { $('#tip').textContent = ''; }, 2600); };
  $('#b-one').onclick = () => release(1);
  $('#b-many').onclick = () => release(100);
  $('#b-clear').onclick = () => { gen++; tally = C.Tally(); clearThreads(); writeLabel(); drawOverlay(); dirty = true; };
  $('#b-centre').onclick = () => { V.auto = true; const d = camera.position.distanceTo(controls.target); camera.position.copy(controls.target).add(HOME.clone().multiplyScalar(d)); dirty = true; };
  $('#b-ghost').onclick = () => {
    if (!world || world.kind !== 'bulk' || world.box) { tip('Only where there are no walls.'); return; }
    if (!threads.length) { tip('Nothing to keep yet.'); return; }
    setGhost(threads.map(r => r.tr), lower(mat) + ', ' + C.fmtE(S.E));
    tip('Kept. Now change the medium or the energy.');
  };
  $('#b-link').onclick = async () => { saveHash(); try { await navigator.clipboard.writeText(location.href); tip('Link copied'); } catch (e) { tip('The link is in the address bar'); } };

  // medium
  const mp = $('#m-presets');
  for (const p of C.PRESETS) {
    const b = el('button'); b.type = 'button'; b.dataset.id = p.id;
    b.innerHTML = p.name + ' <small>' + p.rho + '</small>';
    b.onclick = () => { S.med = Object.assign({}, p); $('#pop-medium').hidePopover(); setup(); };
    mp.append(b);
  }
  const hbShow = () => { $('#m-hb-l').hidden = !/H(?![a-z])|\[1\]H/.test($('#m-f').value); };
  $('#m-f').addEventListener('input', hbShow);
  $('#pop-medium').addEventListener('toggle', e => {
    if (e.newState !== 'open') return;
    $('#m-f').value = S.med.f; $('#m-rho').value = S.med.rho; $('#m-T').value = S.med.T || C.T0; $('#m-hb').value = S.med.hb || 'free'; $('#m-err').textContent = '';
    hbShow();
    for (const b of mp.children) b.setAttribute('aria-pressed', b.dataset.id === S.med.id);
  });
  $('#m-form').onsubmit = e => {
    e.preventDefault();
    const f = $('#m-f').value.trim(), rho = parseFloat($('#m-rho').value), T = parseFloat($('#m-T').value), p = C.parse(f);
    const err = p.error || (!(rho > 0) ? 'Give a density in g/cm³.' : !(T > 0) ? 'Give a temperature in kelvin.' : '');
    $('#m-err').textContent = err;
    if (err) return;
    const same = C.PRESETS.find(q => q.f === f && q.rho === rho);
    S.med = same ? Object.assign({}, same, { T, hb: $('#m-hb').value }) : { name: f, f, rho, T, hb: $('#m-hb').value };
    if (S.med.hb === 'free' || $('#m-hb-l').hidden) delete S.med.hb;
    $('#pop-medium').hidePopover(); setup();
  };
  // energy
  for (const s of C.SOURCES) {
    const b = el('button'); b.type = 'button';
    b.innerHTML = C.fmtE(s.e) + ' <small>' + s.name + '</small>';
    b.onclick = () => { $('#pop-born').hidePopover(); setEnergy(s.e); };
    $('#e-presets').append(b);
  }
  $('#pop-born').addEventListener('toggle', e => { if (e.newState === 'open') { $('#e-in').value = C.fmtE(S.E, 4); $('#e-err').textContent = ''; } });
  $('#e-form').onsubmit = e => {
    e.preventDefault();
    const E = C.parseEnergy($('#e-in').value);
    if (!(E >= C.EMIN && E <= C.EMAX)) { $('#e-err').textContent = 'Write an energy between 0.01 meV and 20 MeV, like 57 keV or 0.0253 eV.'; return; }
    $('#pop-born').hidePopover(); setEnergy(E);
  };
  // space
  function layerRow(L) {
    const li = el('li'), s = el('select'), d = el('input'), x = el('button', '', '×');
    s.setAttribute('aria-label', 'Material of the layer'); d.setAttribute('aria-label', 'Thickness in cm'); x.type = 'button'; x.setAttribute('aria-label', 'Remove this layer');
    s.append(new Option('the medium above', 'm'));
    for (const p of C.PRESETS) s.append(new Option(p.name, p.id));
    s.value = L.id; d.value = L.d; d.inputMode = 'decimal'; d.title = 'Thickness in cm';
    x.onclick = () => { if ($('#s-layers').children.length > 1) li.remove(); };
    li.append(s, d, x);
    return li;
  }
  const spaceShow = () => { const k = $('#s-form').elements.space.value; $('#s-tank').hidden = k !== 'tank'; $('#s-wall').hidden = k !== 'wall'; };
  $('#s-form').addEventListener('change', spaceShow);
  $('#s-add').onclick = () => { if ($('#s-layers').children.length < 6) $('#s-layers').append(layerRow({ id: 'lead', d: 5 })); };
  $('#pop-space').addEventListener('toggle', e => {
    if (e.newState !== 'open') return;
    $('#s-form').elements.space.value = S.space.kind;
    [$('#s-l').value, $('#s-w').value, $('#s-h').value] = S.space.box;
    $('#s-layers').textContent = ''; S.space.layers.forEach(L => $('#s-layers').append(layerRow(L)));
    $('#s-err').textContent = ''; spaceShow();
  });
  $('#s-form').onsubmit = e => {
    e.preventDefault();
    const kind = $('#s-form').elements.space.value;
    if (kind === 'tank') {
      const box = [$('#s-l'), $('#s-w'), $('#s-h')].map(i => parseFloat(i.value));
      if (box.some(v => !(v > 0))) { $('#s-err').textContent = 'Give the three sizes in metres.'; return; }
      S.space.box = box;
    }
    if (kind === 'wall') {
      const layers = [...$('#s-layers').children].map(li => ({ id: li.children[0].value, d: parseFloat(li.children[1].value) }));
      if (layers.some(L => !(L.d > 0))) { $('#s-err').textContent = 'Give every layer a thickness in cm.'; return; }
      S.space.layers = layers;
    }
    S.space.kind = kind;
    $('#pop-space').hidePopover(); setup();
  };

  /* ---------- the link ---------- */
  function saveHash() {
    const q = new URLSearchParams();
    q.set('m', S.med.id && C.PRESETS.some(p => p.id === S.med.id && p.f === S.med.f && p.rho === S.med.rho && (p.T === S.med.T) && (p.hb || '') === (S.med.hb || '')) ? S.med.id : [S.med.f, S.med.rho, S.med.T, S.med.hb || ''].join('|'));
    q.set('e', String(S.E));
    q.set('s', S.space.kind === 'bulk' ? 'bulk' : S.space.kind === 'tank' ? 'tank:' + S.space.box.join(',') : 'wall:' + S.space.layers.map(L => L.id + '*' + L.d).join(','));
    history.replaceState(null, '', '#' + q.toString().replace(/%7C/g, '|').replace(/%2C/g, ',').replace(/%3A/g, ':').replace(/%2A/g, '*').replace(/\+/g, '%20'));
  }
  function loadHash() {
    if (location.hash.length < 2) return false;
    const q = new URLSearchParams(location.hash.slice(1));
    const m = q.get('m');
    if (m) {
      const p = C.PRESETS.find(p => p.id === m);
      if (p) S.med = Object.assign({}, p);
      else { const [f, rho, T, hb] = m.split('|'); if (!C.parse(f).error && +rho > 0) { S.med = { name: f, f, rho: +rho, T: +T > 0 ? +T : C.T0 }; if (hb === 'h2o' || hb === 'poly') S.med.hb = hb; } }
    }
    const E = parseFloat(q.get('e'));
    if (E >= C.EMIN && E <= C.EMAX) S.E = E;
    const s = q.get('s') || '';
    if (s.startsWith('tank:')) { const b = s.slice(5).split(',').map(Number); if (b.length === 3 && b.every(v => v > 0)) { S.space.kind = 'tank'; S.space.box = b; } }
    if (s.startsWith('wall:')) {
      const ls = s.slice(5).split(',').map(t => { const [id, d] = t.split('*'); return { id, d: +d }; }).filter(L => (L.id === 'm' || C.PRESETS.some(p => p.id === L.id)) && L.d > 0).slice(0, 6);
      if (ls.length) { S.space.kind = 'wall'; S.space.layers = ls; }
    }
    return true;
  }

  /* ---------- about ---------- */
  const about = $('#about');
  $('#b-about').onclick = () => about.showModal();
  if (!('closedBy' in HTMLDialogElement.prototype)) {
    about.addEventListener('click', e => {
      if (e.target !== about) return;
      const r = about.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) about.close();
    });
  }
  const nIso = Object.values(C.IDX.el).reduce((s, e) => s + e.iso.length, 0);
  $('#about-body').innerHTML = `
    <p>Every thread is one random history. A neutron flies a distance drawn from the free path at its energy, meets a nucleus chosen by cross section, and scatters, is captured, or knocks something out; then again, until it ends. Nothing is tuned: the free path, the 0.3 ms a neutron lasts in liquid argon and the 2.7 cm it diffuses in water all come out of the tables.</p>
    <h3>Where the numbers come from</h3>
    <ul>
      <li>Cross sections: <b>ENDF/B-VIII.1</b>, the evaluated library distributed by the National Nuclear Data Center at Brookhaven, in the form Los Alamos processes for transport codes (<a href="https://nucleardata.lanl.gov/ace/lib81">Lib81</a>, at 293.6 K). ${nIso} nuclides: every isotope found in nature, and tritium.</li>
      <li>Hydrogen bound in water and in polyethylene: the library's thermal scattering tables (<a href="https://nucleardata.lanl.gov/ace/endf81sab">ENDF81SaB</a>).</li>
      <li>Natural abundances: NIST. Concrete: NIST's Portland concrete. The other densities are handbook values and can be changed.</li>
    </ul>
    <h3>What is simplified</h3>
    <ul>
      <li>The curves are thinned so that a straight line between kept points is within 1% of the library, in the total, elastic and capture cross sections.</li>
      <li>Elastic scattering uses the library's angular distributions, averaged in bins of a tenth of a decade from 1 keV. Inelastic scattering, (n,2n) and the like are one lumped channel per nuclide: the library's outgoing energies summarised in 16 equally likely bins at 12 energies per decade. Neutrons from (n,2n) are followed; neutrons from fission are not.</li>
      <li>Atoms move as a free gas at the medium's temperature, except hydrogen in water and polyethylene. So crystals and liquids are not right for the slowest neutrons (graphite, heavy water, liquid argon below a few meV), and the resonances keep their 293.6 K width at any temperature.</li>
      <li>In the unresolved resonance range of heavy nuclei the average cross section is used. Nothing above 20 MeV. Capture γ rays and charged particles are not followed.</li>
      <li>For design work use a transport code. This page is for seeing what a neutron does, and for a first number.</li>
    </ul>
    <h3>The window in argon</h3>
    <p>In the library the total cross section of ⁴⁰Ar falls to 0.0004 b at 57.2 keV, where two ways of scattering cancel. Natural argon is then nearly transparent: the free path in the liquid is 42 m, and nine collisions in ten there are with the 0.33% of ³⁶Ar. The ARTIE experiment at Los Alamos measured the dip directly (Phys. Rev. C 108, L011601): its lowest point is 0.034 ± 0.009 (stat) +0.018 −0.011 (sys) b at 54.9 keV, a free path of about 14 m. So real neutrons in liquid argon travel far, but less far than these threads, which follow the library.</p>
    <h3>Checks</h3>
    <p><code>tools/check.mjs</code> compares the engine with numbers known independently: capture cross sections at 0.0253 eV, the mean energy loss per collision on hydrogen and carbon, thermal equilibrium at 3/2 kT, the time to capture against 1/(Σ<sub>a</sub>v), the diffusion length in water (2.74 cm here, about 2.75 measured), the age of fission neutrons in water (26.3 cm² here, 26 to 27 measured) and the untouched share through a wall against e<sup>−Σd</sup>.</p>
    <h3>The set</h3>
    <p>More from the same data centre: <a href="../capture-skyline/index.html">the γ rays a capture releases</a>, <a href="../chart-of-nuclides/index.html">the chart of nuclides</a>, <a href="../decay-chains/index.html">decay chains</a>, <a href="../reactor-antineutrinos/index.html">reactor antineutrinos</a>.</p>`;

  /* ---------- start ---------- */
  (async function start() {
    loadHash();
    try { await Promise.all([document.fonts.load('500 72px "Instrument Sans"'), document.fonts.load('600 72px "Instrument Sans"')]); } catch (e) { /* the fallback face will do */ }
    resize();
    requestAnimationFrame(frame);
    await setup({ release: false });       // the room opens empty; the visitor releases the first neutron
  })();
  window.NIM_APP = { S, V, threads: () => threads, tally: () => tally, world: () => world, setup, release, select, camera, controls };
})();
