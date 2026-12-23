/* The long sheet, the speed rule, the finder and the single specimen's sheet. */
(function () {
  'use strict';
  const F = window.FLORA;
  const APP = 'https://www.phy.bnl.gov/twister/bee/particles/';
  const $ = s => document.querySelector(s);
  const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html !== undefined) e.innerHTML = html; return e; };
  const still = matchMedia('(prefers-reduced-motion: reduce)');

  const PMIN_BED = 1 / 250;        // paths rarer than this are bare hairs on the long sheet
  const PMIN_SHEET = 1 / 1500;     // and on a specimen's own sheet
  const Y_MAX = 3;

  const scroll = $('#scroll'), bed = $('#bed');
  let Y = Math.atanh(0.8);         // the one speed, as rapidity

  /* ---------- numbers ---------- */
  const num = (x, n) => String(Number(x.toPrecision(n || 6)));
  function sci(x, n) {             // 2.603 × 10⁻⁸
    if (x === 0) return '0';
    const e = Math.floor(Math.log10(Math.abs(x)));
    if (e >= -3 && e < 5) return num(x, n || 4);
    return num(x / Math.pow(10, e), n || 4) + '&thinsp;&times;&thinsp;10<sup>' + String(e).replace('-', '&minus;') + '</sup>';
  }
  function metres(x) {
    const u = [[1e3, 'km'], [1, 'm'], [1e-2, 'cm'], [1e-3, 'mm'], [1e-6, '&micro;m'], [1e-9, 'nm'], [1e-12, 'pm'], [1e-15, 'fm']];
    for (const [s, name] of u) if (x >= s) return num(x / s, 4) + '&thinsp;' + name;
    return sci(x / 1e-15, 3) + '&thinsp;fm';
  }
  const share = w => (w > 0.99 && w < 1 ? num(w * 100, 6) : num(w * 100, 3)) + '&thinsp;%';
  const vText = v => (1 - v < 1e-4 && v < 1 ? v.toFixed(Math.min(14, Math.ceil(-Math.log10(1 - v)) + 2)) : num(v, 6));

  /* ---------- the rows ---------- */
  const rows = [...F.P.values()];
  const grown = rows.filter(p => p.live.length).sort((a, b) => a.m - b.m || a.pdg - b.pdg);
  const seeds = rows.filter(p => !p.live.length);
  const formula = (code, ds) => F.nameHTML(code) + ' &rarr; ' + ds.map(F.nameHTML).join(' + ');

  /* ---------- the title and the notes that are counted, not typed ---------- */
  $('#lede').innerHTML = `The ${rows.length} particles of the Particles app, with the 2026 numbers of the Particle Data Group for the ${rows.filter(p => p.src).length} it lists. The ${grown.length} that decay are grown from their branching ratios and set out in order of mass, from ${F.nameHTML(grown[0].pdg)} at ${num(grown[0].m)}&nbsp;GeV to ${F.nameHTML(grown[grown.length - 1].pdg)} at ${num(grown[grown.length - 1].m)}&nbsp;GeV.`;
  $('#key-pmin').textContent = Math.round(1 / PMIN_BED);
  {
    const key = [['flower', 22, 'a photon'], ['berry', 11, 'an electron'], ['hip', 2212, 'a proton'], ['nut', 2112, 'a neutron']];
    const ul = $('#organ-key');
    for (const [type, code, text] of key) {
      const li = el('li'), c = el('canvas'); F.icon(c, type, code, 34); li.append(c, el('span', '', text)); ul.append(li);
    }
    const li = el('li', 'wide'), trio = el('span', 'trio');
    for (const code of [12, 14, 16]) { const c = el('canvas'); F.icon(c, 'seed', code, 28); trio.append(c); }
    li.append(trio, el('span', '', `a neutrino, a winged seed already let go: ${F.nameHTML(12)} blue, ${F.nameHTML(14)} green, ${F.nameHTML(16)} red`));
    ul.append(li);
    const lt = el('li', 'wide'), c = el('canvas'); F.icon(c, 'tendril', 1, 34);
    lt.append(c, el('span', '', 'a quark, gluon or diquark: the table stops there and leaves the rest to the generator'));
    ul.append(lt);
  }
  {
    const noWidth = grown.filter(p => p.w === 0), h = F.P.get(25), n = F.P.get(2112), a0 = F.P.get(10111);
    const offSum = grown.filter(p => Math.abs(p.live.reduce((s, c) => s + c.br, 0) - 1) > 1e-3);
    const partonic = grown.filter(p => [...F.harvest(p.pdg).keys()].some(k => F.organ(k) === 'tendril'));
    const items = [
      `${partonic.length} of the ${grown.length} plants end somewhere in quarks, gluons or diquarks, which the generator would dress into hadrons. The table stops there, and so do the tendrils.`,
      `${noWidth.length} of the ${grown.length} have no width, because the PDG gives none or only a limit or because the particle is hypothetical, so no mean life or flight length can be given for those.`,
      `${F.nameHTML(n.pdg)} is listed with no decay channels, so here it is a nut that keeps, though its sheet gives the PDG&rsquo;s mean life.`,
      `The old table had ${F.nameHTML(h.pdg)} at ${num(h.src.om)}&nbsp;GeV. It now stands at ${num(h.m)}&nbsp;GeV and has the WW* and ZZ* channels it lacked. What the PDG leaves unmeasured is shared between gg and cc&#773; as the Standard Model expects.`,
      `${F.nameHTML(a0.pdg)} is the a<sub>0</sub>(980). Its code in the table, ${a0.pdg}, now belongs to the a<sub>0</sub>(1450) in the PDG&rsquo;s numbering.`,
      `None of the ${rows.filter(p => p.cls === 'Sparticle').length} sparticles has a branching ratio above 0 (${rows.filter(p => p.cls === 'Sparticle' && p.dec.length).length} have channels listed, every one at 0). They are in the seed drawer.`,
    ];
    for (const p of offSum) items.push(`The branching ratios of ${F.nameHTML(p.pdg)} add to ${num(p.live.reduce((s, c) => s + c.br, 0), 5)}; they are drawn as listed.`);
    $('#oddities').innerHTML = items.map(t => '<li>' + t + '</li>').join('');
  }

  /* ---------- the bed: one slot per plant ---------- */
  const specs = new Map();                       // code -> its slot in the bed: { p, S, btn, canvas, w, seen }
  const drawn = [], bySlot = new WeakMap();      // every slot, the frontispiece included
  let availH = 500, floorY = 520, U = 1;

  function measure() {
    const H = scroll.clientHeight;
    floorY = H - 78;
    availH = Math.max(160, floorY - 30);
    U = Math.max(0.42, Math.min(1.12, availH / 600));
  }

  function build() {
    measure();
    let decade = Math.floor(Math.log10(grown[0].m));
    for (const p of grown) {
      const d = Math.floor(Math.log10(p.m));
      if (d > decade) {
        decade = d;
        const v = Math.pow(10, d);
        bed.append(el('div', 'mark', `<span>heavier than<br>${v >= 1000 ? v / 1000 + '&nbsp;TeV' : v + '&nbsp;GeV'}</span>`));
      }
      specs.set(p.pdg, slot(p, bed));
    }
    slot(F.P.get(15), $('#front'));                        // the frontispiece: the tau, which also stands in its place in the bed
  }

  function slot(p, parent) {
    const S = F.layout(F.grow(p.pdg, PMIN_BED, 2600));
    const pl = F.place(S, Math.atanh(0.8));
    const sc = Math.min(U, availH / (pl.y1 - pl.y0));
    const w = Math.round(Math.max(124, Math.min(620, (pl.x1 - pl.x0) * sc * 0.9 + 30)));
    const btn = el('button', 'spec');
    btn.type = 'button';
    btn.style.setProperty('--w', w + 'px');
    btn.dataset.code = p.pdg;
    btn.setAttribute('aria-label', `${p.name}, ${num(p.m)} GeV, ${p.live.length} decay channels. Open its sheet.`);
    const canvas = el('canvas');
    btn.append(canvas, el('span', 'cap', `<span class="nm">${F.nameHTML(p.pdg)}</span><span class="ms">${num(p.m)}&nbsp;GeV</span>`));
    parent.append(btn);
    const sp = { p, S, btn, canvas, w, seen: false };
    drawn.push(sp);
    bySlot.set(btn, sp);
    return sp;
  }

  function drawSpec(sp) {
    const pl = F.place(sp.S, Y);
    const bw = pl.x1 - pl.x0, bh = pl.y1 - pl.y0;
    const sc = Math.min(U, availH / bh, 1100 / bw);
    const cw = Math.ceil(bw * sc), ch = Math.ceil(bh * sc);
    let dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (cw * ch * dpr * dpr > 2.6e6) dpr = Math.sqrt(2.6e6 / (cw * ch));
    const c = sp.canvas;
    c.width = Math.round(cw * dpr); c.height = Math.round(ch * dpr);
    c.style.width = cw + 'px'; c.style.height = ch + 'px';
    c.style.left = Math.round(sp.w / 2 + pl.x0 * sc) + 'px';
    c.style.top = Math.round(floorY - ch) + 'px';
    F.paint(c.getContext('2d'), sp.S, pl, { scale: sc, ox: -pl.x0 * sc, oy: -pl.y0 * sc, dpr });
  }

  const io = new IntersectionObserver(list => {
    for (const e of list) {
      const sp = bySlot.get(e.target);
      sp.seen = e.isIntersecting;
      if (sp.seen) drawSpec(sp); else { sp.canvas.width = sp.canvas.height = 0; }
    }
  }, { root: scroll, rootMargin: '0px 500px' });

  let queued = false;
  function redraw() {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      for (const sp of drawn) if (sp.seen) drawSpec(sp);
      if (sheet.open) drawSheet();
    });
  }

  /* ---------- the speed ---------- */
  const speed = $('#speed'), speedOut = $('#speed-out'), kinY = $('#kin-y');
  function setY(y, from) {
    Y = Math.max(0, Math.min(y, 12));
    if (from !== speed) speed.value = Math.min(Y, Y_MAX);
    if (from !== kinY) kinY.value = Math.min(Y, Y_MAX);
    const k = F.kin(1, Y);
    speedOut.innerHTML = `v = ${vText(k.v)}&thinsp;c &nbsp; &gamma; = ${num(k.gamma, 4)}`;
    fillKin(from);
    redraw();
  }
  speed.addEventListener('input', () => setY(+speed.value, speed));
  kinY.addEventListener('input', () => setY(+kinY.value, kinY));
  for (const b of document.querySelectorAll('.presets button')) b.addEventListener('click', () => glide(Math.atanh(+b.dataset.v)));
  let gliding = 0;
  function glide(to) {                             // a preset moves the lever there, over half a second
    cancelAnimationFrame(gliding);
    if (still.matches) return setY(to);
    const from = Y, t0 = performance.now();
    const step = t => {
      const u = Math.min(1, (t - t0) / 650), e = u < .5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;
      setY(from + (to - from) * e);
      if (u < 1) gliding = requestAnimationFrame(step);
    };
    gliding = requestAnimationFrame(step);
  }

  /* ---------- moving along the sheet ---------- */
  scroll.addEventListener('wheel', e => {
    if (e.ctrlKey || Math.abs(e.deltaX) >= Math.abs(e.deltaY)) return;
    e.preventDefault();
    scroll.scrollLeft += e.deltaY * (e.deltaMode === 1 ? 32 : 1);
  }, { passive: false });

  let pull = null, pulled = false;
  scroll.addEventListener('pointerdown', e => {
    if (e.pointerType !== 'mouse' || e.button !== 0) return;
    pull = { x: e.clientX, left: scroll.scrollLeft, moved: false };
  });
  addEventListener('pointermove', e => {
    if (!pull) return;
    const dx = e.clientX - pull.x;
    if (!pull.moved && Math.abs(dx) < 5) return;
    pull.moved = true; scroll.classList.add('pulling');
    scroll.scrollLeft = pull.left - dx;
  });
  addEventListener('pointerup', () => {
    if (!pull) return;
    pulled = pull.moved; pull = null; scroll.classList.remove('pulling');
    if (pulled) setTimeout(() => { pulled = false; }, 60);
  });
  scroll.addEventListener('dragstart', e => e.preventDefault());

  function bring(node) {
    const r = node.getBoundingClientRect(), s = scroll.getBoundingClientRect();
    scroll.scrollTo({ left: scroll.scrollLeft + r.left - s.left - (s.width - r.width) / 2, behavior: still.matches ? 'auto' : 'smooth' });
  }
  for (const a of document.querySelectorAll('#desk a')) a.addEventListener('click', e => {
    e.preventDefault();
    const t = $(a.getAttribute('href'));
    scroll.scrollTo({ left: t.id === 'top' ? 0 : t.offsetLeft - 20, behavior: still.matches ? 'auto' : 'smooth' });
  });

  scroll.addEventListener('click', e => {
    const b = e.target.closest('.spec');
    if (b && !pulled) openSheet(+b.dataset.code);
  });

  /* ---------- the seed drawer ---------- */
  {
    const ends = [11, 12, 14, 16, 22, 2212, 2112];
    const hypoCodes = new Set([7, 8, 17, 18, 33, 64, 65, 66]);
    const genCodes = new Set([28, 29, 110, 210, 220, 330, 440, 2110, 2210]);
    const groups = [
      ['The seven that every plant here ends in', p => ends.includes(p.pdg)],
      ['Quarks, the gluon and diquarks', p => !hypoCodes.has(p.pdg) && (p.pdg <= 5 || p.pdg === 21 || F.family(p.pdg) === 'diquark')],
      ['Generator codes and diffractive states', p => F.family(p.pdg) === 'gen' || genCodes.has(p.pdg)],
      ['Hypothetical particles with no branching ratio above zero', () => true],
    ];
    const left = new Set(seeds), box = $('#drawer');
    for (const [title, test] of groups) {
      const mine = [...left].filter(test).sort((a, b) => a.pdg - b.pdg);
      mine.forEach(p => left.delete(p));
      const g = el('div'), row = el('div', 'row');
      g.append(el('h3', '', `${title} (${mine.length})`), row);
      for (const p of mine) {
        const b = el('button', 'seedbtn', F.nameHTML(p.pdg));
        b.type = 'button'; b.dataset.code = p.pdg; b.setAttribute('aria-label', p.name + '. Open its sheet.');
        if (ends.includes(p.pdg)) { const c = el('canvas'); F.icon(c, F.organ(p.pdg), p.pdg, 26); b.prepend(c); }
        row.append(b);
      }
      box.append(g);
    }
    $('#drawer-lede').innerHTML = `The other ${seeds.length} rows: nothing grows from them, because the table gives them no decay channel with a branching ratio above zero. Each still has its sheet.`;
    box.addEventListener('click', e => { const b = e.target.closest('.seedbtn'); if (b) openSheet(+b.dataset.code); });
  }

  /* ---------- the finder ---------- */
  const find = $('#find'), list = $('#find-list');
  let hits = [], active = -1;
  function search() {
    const q = find.value.trim().toLowerCase();
    hits = [];
    if (q) {
      const a = [], b = [];
      for (const p of rows) {
        const n = p.name.toLowerCase();
        if (n.startsWith(q) || String(p.pdg) === q) a.push(p); else if (n.includes(q) || String(p.pdg).startsWith(q)) b.push(p);
      }
      a.sort((x, y) => x.name.length - y.name.length);
      hits = a.concat(b).slice(0, 40);
    }
    active = hits.length ? 0 : -1;
    list.innerHTML = hits.map((p, i) => `<li role="option" id="hit-${i}" data-i="${i}" aria-selected="${i === active}"><span>${F.nameHTML(p.pdg)}</span><small>${p.name} &nbsp; ${p.pdg}</small></li>`).join('');
    list.hidden = !hits.length;
    find.setAttribute('aria-expanded', String(!!hits.length));
    mark();
  }
  function mark() {
    [...list.children].forEach((li, i) => li.setAttribute('aria-selected', String(i === active)));
    if (active >= 0) { find.setAttribute('aria-activedescendant', 'hit-' + active); list.children[active].scrollIntoView({ block: 'nearest' }); }
    else find.removeAttribute('aria-activedescendant');
  }
  function closeList() { list.hidden = true; find.setAttribute('aria-expanded', 'false'); find.removeAttribute('aria-activedescendant'); }
  function go(p) {
    closeList();
    find.value = p.name;
    document.querySelectorAll('.found').forEach(n => n.classList.remove('found'));
    const node = specs.has(p.pdg) ? specs.get(p.pdg).btn : document.querySelector(`.seedbtn[data-code="${p.pdg}"]`);
    node.classList.add('found');
    bring(node);
    node.focus({ preventScroll: true });
  }
  find.addEventListener('input', search);
  find.addEventListener('focus', () => { if (find.value) search(); });
  find.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      if (list.hidden) search();
      if (hits.length) { active = (active + (e.key === 'ArrowDown' ? 1 : hits.length - 1)) % hits.length; mark(); }
      e.preventDefault();
    } else if (e.key === 'Enter') { e.preventDefault(); if (active >= 0 && !list.hidden) go(hits[active]); }
    else if (e.key === 'Escape') closeList();
  });
  list.addEventListener('pointerdown', e => { const li = e.target.closest('li'); if (li) { e.preventDefault(); go(hits[+li.dataset.i]); } });
  find.addEventListener('blur', () => setTimeout(closeList, 120));
  $('#desk').addEventListener('submit', e => e.preventDefault());

  /* ---------- one specimen's sheet ---------- */
  const sheet = $('#sheet'), sc = $('#sheet-canvas'), tip = $('#tip');
  let cur = null;          // { p, S, pl, scale, ox, oy, grow, only, trail }

  /* what the PDG prints, and what stood here before */
  function was(p, k) {
    const s = p.src; if (!s || (k === 'w' && !s.w)) return '';
    const old = k === 'm' ? s.om : s.ow;
    return `<small>PDG 2026: ${s[k].replace(/</g, '&lt; ').replace(/>/g, '&gt; ')}${k === 'w' && s.k === 'T' ? ', as a mean life' : ''}. Before: ${old || 'none'}</small>`;
  }

  function openSheet(code) {
    const p = F.P.get(code);
    if (!p) return;
    const isPlant = p.live.length > 0;
    cur = { p, S: F.layout(F.grow(code, PMIN_SHEET, 9000)), grow: still.matches ? 1 : 0, only: null, trail: -1, isPlant };

    $('#sheet-name').innerHTML = F.nameHTML(code);
    $('#sheet-raw').innerHTML = `in the table: <span class="tt">${p.name}</span>`;
    $('#sheet-row').innerHTML = [['PDG code', p.pdg], ['Mass (GeV)', p.m + was(p, 'm')], ['Width (GeV)', (p.w || (p.src && p.src.w ? 'none' : 0)) + was(p, 'w')], ['Class', p.cls],
      ['Decay channels', p.dec.length + (p.dec.length !== p.live.length ? ` listed, ${p.live.length} with a branching ratio above 0` : '')]]
      .map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('');
    $('#sheet-life').innerHTML = p.w > 0
      ? `From the width: mean life &#8463;/&Gamma; = <b>${sci(F.HBAR / p.w)}&thinsp;s</b>, c&tau; = <b>${metres(F.HBARC / p.w)}</b>.`
      : (isPlant ? 'No width is given, so no mean life.' : '');
    $('#kin').hidden = !(p.m > 0);
    $('#kin').previousElementSibling.hidden = !(p.m > 0);

    // the end of every chain
    const hv = [...F.harvest(code)].filter(([, v]) => v >= 0.0005);
    const hbox = $('#sheet-harvest-box'), ul = $('#sheet-harvest');
    hbox.hidden = !isPlant;
    ul.textContent = '';
    if (isPlant) {
      const order = [22, 11, -11, 12, -12, 14, -14, 16, -16, 2212, -2212, 2112, -2112];
      let loose = 0;
      const rest = [];
      for (const [k, v] of hv) { if (F.organ(k) === 'tendril') loose += v; else if (!order.includes(k)) rest.push([k, v]); }
      for (const k of order) {
        const hit = hv.find(h => h[0] === k);
        if (!hit) continue;
        const li = el('li'), c = el('canvas'); F.icon(c, F.organ(k), k, 26);
        li.append(c, el('span', '', F.nameHTML(k)), el('span', '', hit[1].toFixed(3)));
        ul.append(li);
      }
      for (const [k, v] of rest) { const li = el('li'), c = el('canvas'); F.icon(c, 'bud', k, 26); li.append(c, el('span', '', F.nameHTML(k)), el('span', '', v.toFixed(3))); ul.append(li); }
      if (loose >= 0.0005) {
        const li = el('li', 'all'), c = el('canvas'); F.icon(c, 'tendril', 1, 26);
        li.append(c, el('span', '', 'quarks, gluons, diquarks left undressed'), el('span', '', loose.toFixed(3)));
        ul.append(li);
      }
    }

    // the channels, as on the app's decay page
    $('#sheet-ch-box').hidden = !p.dec.length;
    $('#sheet-ch-h').textContent = `Decay channels (${p.live.length})`;
    $('#sheet-ch').innerHTML = p.live.map(c => `<tr data-i="${c.i}" tabindex="0"><td>${c.br}</td><td>${formula(code, c.ds)}${c.src ? `<small>${c.src[1] ? 'PDG: ' + c.src[1] : ''}${c.src[1] && c.src[2] ? '; ' : ''}${c.src[2]}</small>` : p.src ? '<small>old table</small>' : ''}</td></tr>`).join('');
    const zero = p.dec.length - p.live.length;
    $('#sheet-ch-note').textContent = zero ? `${zero} more ${zero === 1 ? 'is' : 'are'} listed with branching ratio 0 and ${zero === 1 ? 'is' : 'are'} not drawn.` : '';
    if (p.live.some(c => c.src)) $('#sheet-ch-note').textContent += ' The PDG\u2019s values are used where it has the channel; the others keep their old proportions and fill what is left, so that all add to 1.';
    const pin = p.src && !/^Q00[1-5]$|^S011$/.test(p.src.id);
    $('#sheet-links').innerHTML = (p.src ? `<a href="../particle/${p.src.id}">Its page, with every value</a>` : '') +
      (pin ? `<a href="../particle-pins/index.html#p=${p.src.id}">Its pin on the chart of particles</a>` : '') +
      `<a href="${APP}${p.pdg}/" target="_blank" rel="noopener">The old row in the Particles app</a>` +
      (p.dec.length ? `<a href="${APP}${p.pdg}/decays/" target="_blank" rel="noopener">Its decay list there</a>` : '');
    $('#mount-note').innerHTML = isPlant
      ? `Point at any part to read it. Paths rarer than 1 in ${Math.round(1 / PMIN_SHEET)} are bare hairs.`
      : 'Nothing grows from this row: the table gives it no decay channel with a branching ratio above zero.';

    fillKin();
    if (!sheet.open) sheet.showModal();
    sheet.querySelector('aside').scrollTop = 0;
    history.replaceState(null, '', '#' + code);
    sizeSheet();
    if (cur.grow < 1) {
      const t0 = performance.now(), dur = 900 + Math.min(1300, cur.S.length * 0.5), me = cur;
      const step = t => {
        if (cur !== me || !sheet.open) return;
        me.grow = Math.min(1, (t - t0) / dur);
        drawSheet();
        if (me.grow < 1) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    }
  }

  function sizeSheet() {
    if (!cur) return;
    const r = sc.parentElement.getBoundingClientRect(), dpr = Math.min(window.devicePixelRatio || 1, 2);
    sc.width = Math.round(r.width * dpr); sc.height = Math.round(r.height * dpr);
    cur.cw = r.width; cur.ch = r.height; cur.dpr = dpr;
    drawSheet();
  }
  function drawSheet() {
    if (!cur) return;
    const pl = F.place(cur.S, cur.isPlant ? Y : 0), bw = pl.x1 - pl.x0, bh = pl.y1 - pl.y0;
    const s = Math.min(cur.isPlant ? 2.6 : 6, (cur.cw - 36) / bw, (cur.ch - 70) / bh);
    cur.pl = pl; cur.scale = s;
    cur.ox = (cur.cw - bw * s) / 2 - pl.x0 * s;
    cur.oy = (cur.ch - 34 - bh * s) / 2 - pl.y0 * s;
    const ctx = sc.getContext('2d');
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, sc.width, sc.height);
    F.paint(ctx, cur.S, pl, { scale: s, ox: cur.ox, oy: cur.oy, dpr: cur.dpr, grow: cur.grow, only: cur.only, trail: cur.trail, noRoot: !cur.isPlant });
  }

  // the five boxes of the app's details page: fill in one, the others follow
  const boxes = [...document.querySelectorAll('#kin input[data-f]')];
  function fillKin(from) {
    if (!cur) return;
    const p = cur.p, k = F.kin(p.m, Y);
    for (const b of boxes) {
      if (b === from) continue;
      const f = b.dataset.f;
      b.value = f === 'v' ? vText(k.v) : num(k[f], 7);
      b.classList.remove('bad');
    }
    $('#sheet-flight').innerHTML = p.w > 0 && p.m > 0
      ? `At this speed it flies &gamma;&beta;c&tau; = <b>${metres(Math.sinh(Y) * F.HBARC / p.w)}</b> before decaying, on average.`
      : '';
  }
  for (const b of boxes) {
    b.addEventListener('change', () => {
      const y = F.rapidity(cur.p.m, b.dataset.f, parseFloat(b.value));
      if (isNaN(y)) { b.classList.add('bad'); return; }
      b.classList.remove('bad');
      setY(y, b);
      fillKin();                                  // and tidy the one just typed
    });
    b.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); b.blur(); b.focus(); } });
  }

  // read a part of the plant
  function describe(i) {
    const S = cur.S, s = S[i], way = [];
    for (let j = i; j >= 0; j = S[j].parent) if (S[j].kind === 'stem' || S[j].kind === 'pet') way.unshift(S[j].code);
    let h = '<div class="way">' + way.map(F.nameHTML).join('<i>&rsaquo;</i>') + '</div>';
    const rootName = F.nameHTML(cur.p.pdg);
    if (s.kind === 'branch' || s.kind === 'hair') {
      h += `${formula(s.code, s.ch.ds)}<br>branching ratio ${s.ch.br}`;
      if (S[s.parent].parent >= 0) h += `; on this path in ${share(s.w)} of ${rootName} decays`;
      if (s.kind === 'hair') h += '<br><em>too rare to follow further here</em>';
    } else if (s.parent < 0) {
      h += `the ${rootName} itself, in flight`;
    } else {
      h += `on this path in ${share(s.w)} of ${rootName} decays`;
      if (s.organ === 'cut') h += '<br><em>it decays further; too rare to follow here</em>';
      else if (s.organ === 'tendril') h += '<br><em>the table stops at quarks</em>';
      else if (s.organ) h += '<br><em>does not decay in this table</em>';
    }
    return h;
  }
  function hover(e) {
    if (!cur || !cur.pl || !cur.isPlant) return;
    const r = sc.getBoundingClientRect();
    const x = (e.clientX - r.left - cur.ox) / cur.scale, y = (e.clientY - r.top - cur.oy) / cur.scale;
    const i = F.pick(cur.S, cur.pl, x, y, 9 / cur.scale);
    if (i !== cur.trail) { cur.trail = i; drawSheet(); }
    if (i < 0) { tip.hidden = true; return; }
    tip.innerHTML = describe(i);
    tip.hidden = false;
    const tw = tip.offsetWidth, th = tip.offsetHeight;
    tip.style.left = Math.max(6, Math.min(r.width - tw - 6, e.clientX - r.left + 16)) + 'px';
    tip.style.top = Math.max(6, Math.min(r.height - th - 6, e.clientY - r.top + 18)) + 'px';
  }
  sc.parentElement.addEventListener('pointermove', hover);
  sc.parentElement.addEventListener('pointerdown', hover);
  sc.parentElement.addEventListener('pointerleave', () => { tip.hidden = true; if (cur && cur.trail !== -1) { cur.trail = -1; drawSheet(); } });

  // a row of the channel table shows its branch
  const chBody = $('#sheet-ch');
  function only(tr) {
    const v = tr ? +tr.dataset.i : null;
    if (!cur || cur.only === v) return;
    cur.only = v;
    [...chBody.children].forEach(r => r.classList.toggle('on', r === tr));
    drawSheet();
  }
  chBody.addEventListener('pointerover', e => only(e.target.closest('tr')));
  chBody.addEventListener('pointerleave', () => only(null));
  chBody.addEventListener('focusin', e => only(e.target.closest('tr')));
  chBody.addEventListener('focusout', () => only(null));

  sheet.addEventListener('close', () => { cur = null; tip.hidden = true; history.replaceState(null, '', location.pathname + location.search); });
  if (!('closedBy' in HTMLDialogElement.prototype)) {       // where closedby is missing: a press outside the sheet puts it back
    sheet.addEventListener('pointerdown', e => {
      const r = sheet.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) sheet.close();
    });
  }

  /* ---------- start ---------- */
  build();
  for (const sp of drawn) io.observe(sp.btn);
  setY(Y);
  let rt = 0;
  addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => { measure(); redraw(); if (sheet.open) sizeSheet(); }, 120); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) redraw(); });
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(redraw);
  const first = parseInt(location.hash.slice(1), 10);
  if (F.P.has(first)) openSheet(first);
  window.FLORA_APP = { openSheet, setY, specs };
})();
