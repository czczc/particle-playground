// Decay Chains: the page. Draws the network that core.js builds, as an SVG diagram and a ledger beside it.
(function () {
  'use strict';
  const E = window.EWD, $ = s => document.querySelector(s);
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  // a state (ground or isomer) or a bare nuclide, as ²³⁴ᵐPa
  const nameHTML = x => { const u = x.u || x, m = x.u ? x.m : ''; return u.z === 0 ? esc(u.name) : `<sup>${u.a}${m}</sup>${esc(u.sym)}`; };

  // ---- the diagram's own geometry and colours ----
  const TW = 68, TH = 41, MR = 14, MT = 14, MB = 30, PAPER = '#f4f1e8', INK = '#141414';
  const COL = { alpha: '#f2b600', beta: '#0039a6', ec: '#e3312a', fission: '#00933c', p: '#ff6319', n: '#00a1de', cluster: '#8b5a2b', it: '#a626aa', other: '#808183' };
  const FAMILY = { alpha: 'α', beta: 'β⁻', ec: 'ε, β⁺', n: 'neutron', p: 'proton', fission: 'fission', cluster: 'cluster', it: 'isomer to a lower state', other: 'other' };
  const FONT = 'Raised, "Helvetica Neue", Helvetica, Arimo, Arial, sans-serif';
  // The diagram carries its own stylesheet, so a downloaded copy looks the same as the one on the page.
  const SVG_CSS = `
    text { font-family: ${FONT}; fill: ${INK}; }
    .rowlab { font-size: 17px; font-weight: 700; fill: #b9b09a; text-anchor: end; }
    .collab { font-size: 11.5px; fill: #857d6a; text-anchor: middle; }
    .box { fill: #fff; stroke: ${INK}; stroke-width: 2; }
    .lvl { fill: ${INK}; opacity: .16; }
    .nm { font-size: 18px; font-weight: 700; text-anchor: middle; }
    .nm .a { font-size: 12px; } .stable .nm, .nodecay .nm { font-size: 16px; } .stable .a, .nodecay .a, .stable .hl, .nodecay .hl { font-size: 11px; }
    .hl { font-size: 12px; text-anchor: middle; }
    .yl { font-size: 12px; font-weight: 700; text-anchor: middle; }
    .stable .box { fill: ${INK}; } .stable text { fill: #fff; }
    .nodecay .box { stroke-dasharray: 5 3; }
    .start .box { stroke-width: 5; }
    .sel .box { stroke: ${COL.ec}; stroke-width: 5; }
    .line, .core { fill: none; }
    .pct { font-size: 12px; font-weight: 700; paint-order: stroke; stroke: ${PAPER}; stroke-width: 3.5px; stroke-linejoin: round; }
    .ghost { opacity: .3; }
    .edge.ghost .line { stroke-dasharray: 2 4; }
    .edge.ghost .core { display: none; }
    .badge circle { stroke: ${PAPER}; stroke-width: 2; }
    .badge text { font-size: 9.5px; font-weight: 700; fill: #fff; text-anchor: middle; }
    .more { font-size: 10.5px; font-weight: 700; fill: #8a8372; }
    .hi .line { stroke: ${INK}; } .hi .head { fill: ${INK}; }`;

  let net = null, lay = null, ev = null, sel = null;
  let linesState = 'loading';                                         // the network's lines: 'loading', 'ready' or 'failed'
  let carded = 0, whole = true;                                       // the state on the card (sel, or the starting one), and what the tables are about
  let atomsExp = 25, showQ = false, tLog = Infinity;                  // 25 means "every route"; Infinity means "in the end"
  const N = () => atomsExp >= 25 ? Infinity : Math.pow(10, atomsExp);
  const widthOf = f => f > 0 ? Math.max(1.8, 14 * Math.pow(f, 0.28)) : 1.6;   // 100% is 14 wide, 10% about 7, 1% about 4; below 0.1% a hairline
  const seen = f => N() === Infinity ? f > 0 : N() * f >= 0.5;      // expected number rounds to one or more
  // What the diagram holds: with every route, everything; otherwise what the atoms watched would reach in the end.
  // (Time only fades what has not happened yet, so the picture does not jump while the time slider moves.)
  const nodeIn = k => N() === Infinity || N() * net.nodes[k].reach >= 0.5;
  const edgeIn = e => N() === Infinity || (e.kind !== 'limit' && N() * e.flow >= 0.5);
  const amount = x => N() === Infinity ? E.percent(x) : E.count(N() * x);

  // ---- layout: one row per mass number; a column is one value of N − Z, or one element ----
  // By N − Z an alpha goes straight down and a beta-minus one column right; by Z an alpha goes down and two elements left.
  let byZ = false, ML = 52;
  const column = u => byZ ? u.z : u.z - u.n;
  // It is made for the size of the pane, in its pixels: the tiles and the lettering keep their size and the space
  // between them takes what is left. A network too large for that is laid out at the least spacing and shown smaller.
  function layout(nt) {
    ML = byZ ? 14 : 52;                                               // room at the left for the mass numbers, which by Z would be under the lines
    const inn = nt.nodes.filter(nd => nodeIn(nd.k));
    const rows = [...new Set(inn.map(nd => nd.u.a))].sort((a, b) => b - a);
    const cols = [...new Set(inn.map(nd => column(nd.u)))].sort((a, b) => a - b);
    // two tiles of one row stand a whole step apart; columns that share no row may be half a step from each other
    const inRow = cols.map(v => new Set(inn.filter(nd => column(nd.u) === v).map(nd => nd.u.a))), step = [];
    cols.forEach((v, c) => step.push(c ? Math.max(step[c - 1] + 0.5, ...step.map((x, d) => [...inRow[d]].some(a => inRow[c].has(a)) ? x + 1 : 0)) : 0));
    // an isomer stands above its ground state, so a row is as many tiles high as its tallest stack
    const level = new Map();
    for (const nd of inn) level.set(nd.k, inn.filter(x => x.u === nd.u && x.st.s < nd.st.s).length);
    const tall = rows.map(a => 1 + Math.max(...inn.filter(nd => nd.u.a === a).map(nd => level.get(nd.k))));
    const r = $('#net').getBoundingClientRect(), wide = step.at(-1), high = tall.reduce((s, x) => s + x, 0);
    const py = Math.min(96, Math.max(TH + 14, (r.height - MT - MB) / high)), small = Math.max(1, (MT + MB + high * py) / r.height);
    const px = Math.min(170, Math.max(TW + 14, wide ? (r.width * small - strip - ML - MR - TW - 12) / wide : 0));
    const top = []; let y = MT; rows.forEach((a, r) => { top.push(y); y += tall[r] * py; });
    const colX = step.map(v => ML + TW / 2 + v * px);
    const pos = nt.nodes.map(nd => { if (!nodeIn(nd.k)) return null; const r = rows.indexOf(nd.u.a); return { x: colX[cols.indexOf(column(nd.u))], y: top[r] + (tall[r] - 1 - level.get(nd.k)) * py + py / 2 }; });   // null for a state the diagram leaves out
    return { rows, cols, pos, colX, rowY: rows.map((a, r) => top[r] + (tall[r] - 1) * py + py / 2), w: ML + TW + wide * px + MR + 12, h: y + MB };
  }
  // where a ray from (x0,y0) toward the centre (x1,y1) of a tile meets the tile's edge
  function border(x0, y0, x1, y1, pad) {
    const dx = x1 - x0, dy = y1 - y0, hw = TW / 2 + pad, hh = TH / 2 + pad;
    const k = Math.min(dx ? hw / Math.abs(dx) : Infinity, dy ? hh / Math.abs(dy) : Infinity);
    return [x1 - dx * k, y1 - dy * k];
  }

  function draw(fresh) {
    lay = layout(net);
    const P = lay.pos, parts = [], curves = [];
    parts.push(`<style>${SVG_CSS}</style><rect x="-4000" y="-4000" width="12000" height="12000" fill="${PAPER}"/>`);
    if (!byZ) lay.rows.forEach((a, r) => parts.push(`<text class="rowlab" x="${ML - 10}" y="${lay.rowY[r] + 6}">${a}</text>`));
    let free = -Infinity; lay.cols.forEach((v, c) => { const x = lay.colX[c], half = byZ ? 21 : 32; if (x - half < free) return; free = x + half; parts.push(`<text class="collab" x="${x}" y="${lay.h - 10}">${byZ ? `Z = ${v}` : `N − Z = ${-v}`}</text>`); });
    // edges, heaviest first so the thin ones stay on top
    const order = net.edges.map((e, k) => k).filter(k => net.edges[k].to >= 0 && edgeIn(net.edges[k])).sort((a, b) => net.edges[b].flow - net.edges[a].flow);
    const pairSeen = new Map();
    for (const k of order) {
      const e = net.edges[k], a = P[e.from], b = P[e.to], fam = E.family(e.code);
      const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy), nx = -dy / len, ny = dx / len;
      // a second branch between the same two tiles is bent; so is a line that would run behind another tile, by as
      // much as it takes to miss them, or to miss as many as it can
      const key = e.from + '>' + e.to, twin = pairSeen.get(key) || 0; pairSeen.set(key, twin + 1);
      const through = bow => {
        const cx = (a.x + b.x) / 2 + nx * bow, cy = (a.y + b.y) / 2 + ny * bow, hit = new Set();
        for (let i = 1; i < 40; i++) {
          const t = i / 40, x = (1 - t) * (1 - t) * a.x + 2 * t * (1 - t) * cx + t * t * b.x, y = (1 - t) * (1 - t) * a.y + 2 * t * (1 - t) * cy + t * t * b.y;
          P.forEach((p, j) => { if (p && j !== e.from && j !== e.to && Math.abs(p.x - x) < TW / 2 + 3 && Math.abs(p.y - y) < TH / 2 + 3) hit.add(j); });
          if (x < ML || x > lay.w - 4) hit.add('edge');
        }
        return hit.size;
      };
      let bow = twin * 26;
      if (through(bow)) bow = [...Array(27)].flatMap((_, i) => i ? [i * 10, -i * 10] : [twin * 26]).map(v => [through(v) * 200 + Math.abs(v), v]).sort((x, y) => x[0] - y[0])[0][1];
      const cx = (a.x + b.x) / 2 + nx * bow, cy = (a.y + b.y) / 2 + ny * bow;
      const [ex, ey] = border(bow ? cx : a.x, bow ? cy : a.y, b.x, b.y, 2);       // where the arrowhead's tip touches the tile
      const tdx = ex - (bow ? cx : a.x), tdy = ey - (bow ? cy : a.y), tl = Math.hypot(tdx, tdy), ux = tdx / tl, uy = tdy / tl;
      const pct = e.kind === 'limit' ? `&lt; ${E.fig(e.stated, 3)}%` : e.share > 0.99949 ? '' : E.percent(e.share);
      const pc = showQ && e.en ? (pct ? pct + ' · ' : '') + qText(e.en) : pct;
      parts.push(`<g class="edge" data-e="${k}" data-ax="${a.x}" data-ay="${a.y}" data-cx="${cx}" data-cy="${cy}" data-ex="${ex}" data-ey="${ey}" data-ux="${ux}" data-uy="${uy}" data-bow="${bow ? 1 : 0}" style="--d:${net.nodes[e.from].depth}">` +
        `<title>${esc(net.nodes[e.from].st.name)} → ${esc(net.nodes[e.to].st.name)}, ${esc(E.modeText(e.code))}, ${e.kind === 'limit' ? 'less than ' + E.fig(e.stated, 3) + '%' : E.percent(e.share)}${e.en ? ', Q ' + qText(e.en) + ' keV' : ''}</title>` +
        `<path class="line" stroke="${COL[fam.main]}"/>${fam.after ? `<path class="core" stroke="${COL[fam.after]}"/>` : ''}<path class="head" fill="${COL[fam.main]}"/></g>`);
      const [sx, sy] = border(bow ? cx : b.x, bow ? cy : b.y, a.x, a.y, 0);
      curves.push({ k, w: widthOf(e.flow), pc, at: [...Array(17)].map((_, i) => { const t = i / 16;
        return bow ? [(1 - t) * (1 - t) * sx + 2 * t * (1 - t) * cx + t * t * ex, (1 - t) * (1 - t) * sy + 2 * t * (1 - t) * cy + t * t * ey] : [sx + (ex - sx) * t, sy + (ey - sy) * t]; }) });
    }
    // tiles
    net.nodes.forEach((nd, k) => {
      if (!P[k]) return;
      const u = nd.u, st = nd.st, p = P[k], end = nd.lambda === 0, more = net.edges.filter(e => e.from === k && !edgeIn(e)).length;
      const hl = nd.kind === 'stable' ? 'stable' : nd.kind === 'nodecay' ? 'none listed' : st.lt === null ? 'not given' : E.timeShort(st.lt).replace(/ × /, '\u200a×\u200a');
      const out = net.edges.filter(e => e.from === k && e.to < 0 && edgeIn(e) && e.kind !== 'limit');
      const badge = (type, i) => { const f = type === 'fission'; return `<g class="badge" data-b="${k}:${type}" transform="translate(${TW / 2 - (f ? 5 : 27)},${TH / 2 + 7})"><title>${f ? 'fission' : 'a branch whose product NuDat does not give'}</title><circle r="10.5" fill="${f ? COL.fission : COL.other}"/><text y="3.2">${f ? 'SF' : '?'}</text></g>`; };
      parts.push(`<g class="tile ${nd.kind}${k === 0 ? ' start' : ''}${k === sel ? ' sel' : ''}" data-n="${k}" transform="translate(${p.x},${p.y})" style="--d:${nd.depth}" tabindex="0" role="button" aria-label="${esc(st.name)}, ${nd.kind === 'stable' ? '' : nd.kind === 'nodecay' ? 'decay ' : 'half-life '}${esc(hl)}">` +
        `<rect class="box" x="${-TW / 2}" y="${-TH / 2}" width="${TW}" height="${TH}"/><rect class="lvl" x="${-TW / 2 + 1}" width="${TW - 2}" y="${TH / 2 - 1}" height="0"/>` +
        `<text class="nm" y="${end ? -6 : -1}">${u.z === 0 ? esc(u.name) : `<tspan class="a" dy="-6">${u.a}${st.m}</tspan><tspan dy="6">${esc(u.sym)}</tspan>`}</text>` +
        `<text class="hl" y="${end ? 5 : 15}">${esc(hl)}</text>${end ? `<text class="yl" y="17.5"></text>` : ''}` +
        (out.some(e => e.end === 'fission') ? badge('fission') : '') + (out.some(e => e.end === 'unknown') ? badge('unknown') : '') +
        (more ? `<text class="more" x="${TW / 2 + 4}" y="${-TH / 2 + 9}"><title>${more} rarer branch${more > 1 ? 'es' : ''} not drawn</title>+${more}</text>` : '') + `</g>`);
    });
    lay.lines = curves.flatMap(c => c.at);
    const svg = $('#net'); svg.innerHTML = parts.join('') + percentages(curves);
    svg.classList.toggle('fresh', fresh && !still); if (fresh && !still) setTimeout(() => svg.classList.remove('fresh'), 2600);
  }

  // The key stands in a corner of the pane with no tile and no line behind it. Where there is none, the diagram leaves
  // it a strip at the left.
  let strip = 0;
  function placeKey() {
    const key = $('#legend'), pane = svg.getBoundingClientRect(), w = key.offsetWidth, h = key.offsetHeight, k = vb.w / pane.width;
    const inside = (x, y) => { const c = [vb.x + x * k, vb.y + y * k, vb.x + (x + w) * k, vb.y + (y + h) * k], hit = (x0, y0, x1, y1) => x0 < c[2] && x1 > c[0] && y0 < c[3] && y1 > c[1];
      return !byZ && lay.rowY.some(y => hit(0, y - 10, ML, y + 10)) || lay.pos.some(p => p && hit(p.x - TW / 2 - 8, p.y - TH / 2 - 4, p.x + TW / 2 + 8, p.y + TH / 2 + 12)) || lay.lines.some(q => hit(q[0] - 8, q[1] - 8, q[0] + 8, q[1] + 8)); };
    const right = pane.width - w - 14, low = pane.height - h - 34, spot = [[14, 10], [right, low], [right, 10], [14, low]].find(c => !inside(...c));
    key.style.left = `${(spot || [14, 10])[0]}px`; key.style.top = `${(spot || [14, 10])[1]}px`;
    return !!spot;
  }
  // The percentages, each beside its own line where it covers no tile, no other percentage and as few lines as can be.
  // One with no such place is left out; it is in the line's title and in the ledger.
  const pen = document.createElement('canvas').getContext('2d');
  function percentages(curves) {
    pen.font = `700 12px ${FONT}`;
    const taken = [], out = [], hits = (b, c, pad) => b[0] < c[2] + pad && b[2] > c[0] - pad && b[1] < c[3] + pad && b[3] > c[1] - pad;
    net.nodes.forEach((nd, k) => { const p = lay.pos[k]; if (!p) return; taken.push([p.x - TW / 2, p.y - TH / 2, p.x + TW / 2, p.y + TH / 2]);
      for (const [type, dx] of [['fission', 5], ['unknown', 27]]) if (net.edges.some(e => e.from === k && e.end === type && e.to < 0)) taken.push([p.x + TW / 2 - dx - 10, p.y + TH / 2, p.x + TW / 2 - dx + 10, p.y + TH / 2 + 17]); });
    for (const c of curves) {
      if (!c.pc) continue;
      const w = pen.measureText(c.pc.replace('&lt;', '<')).width, h = 11; let best = null;
      for (let i = 2; i <= 14; i++) {
        const [x, y] = c.at[i], [x0, y0] = c.at[i - 1], [x1, y1] = c.at[i + 1], l = Math.hypot(x1 - x0, y1 - y0) || 1, ux = -(y1 - y0) / l, uy = (x1 - x0) / l;
        for (const side of [1, -1]) for (const gap of Math.abs(uy) > 0.95 ? [3, 9, TH / 2 + 3 - c.w / 2] : [3, 9]) {
          const off = c.w / 2 + gap + Math.abs(ux) * w / 2 + Math.abs(uy) * h / 2, bx = x + side * ux * off, by = y + side * uy * off, box = [bx - w / 2, by - h / 2, bx + w / 2, by + h / 2];
          if (box[0] < ML - 6 || box[2] > lay.w || box[1] < MT || box[3] > lay.h || taken.some(t => hits(box, t, 1.5))) continue;
          let crossed = 0; for (const o of curves) if (o !== c && o.at.some(([px, py], j) => j && [0, 0.33, 0.66].some(t => { const qx = px + (o.at[j - 1][0] - px) * t, qy = py + (o.at[j - 1][1] - py) * t; return qx > box[0] - 2 && qx < box[2] + 2 && qy > box[1] - 2 && qy < box[3] + 2; }))) crossed++;
          const cost = crossed * 40 + Math.abs(i - 8) * 1.5 + gap;
          if (!best || cost < best.cost) best = { cost, box, x: bx, y: by };
        }
      }
      if (!best) continue;
      taken.push(best.box); out.push(`<text class="pct" data-l="${c.k}" x="${best.x.toFixed(1)}" y="${(best.y + 4.2).toFixed(1)}" text-anchor="middle">${c.pc}</text>`);
    }
    return out.join('');
  }

  // ---- what changes with the two sliders ----
  function update() {
    const t = tLog === Infinity ? Infinity : Math.pow(10, tLog);
    ev = E.evolve(net, t);
    const flowNow = e => e.share * ev.gone[e.from];
    for (const g of document.querySelectorAll('#net .edge')) {
      const e = net.edges[+g.dataset.e], f = flowNow(e), on = seen(f) && e.kind !== 'limit', w = on ? widthOf(f) : 1.6;
      const d = g.dataset, head = on ? w * 0.9 + 5 : 6;
      const bx = +d.ex - +d.ux * head, by = +d.ey - +d.uy * head;                  // the arrowhead's base, where the line stops
      const path = +d.bow ? `M${d.ax} ${d.ay}Q${d.cx} ${d.cy} ${bx} ${by}` : `M${d.ax} ${d.ay}L${bx} ${by}`;
      const line = g.querySelector('.line'), core = g.querySelector('.core');
      line.setAttribute('d', path); line.setAttribute('stroke-width', w);
      if (core) { core.setAttribute('d', path); core.setAttribute('stroke-width', Math.max(1.2, w / 3)); }
      const px = -(+d.uy) * head * 0.62, py = +d.ux * head * 0.62;
      g.querySelector('.head').setAttribute('d', `M${d.ex} ${d.ey}L${bx + px} ${by + py}L${bx - px} ${by - py}Z`);
      g.classList.toggle('ghost', !on);
      const lab = document.querySelector(`#net .pct[data-l="${g.dataset.e}"]`); if (lab) lab.classList.toggle('ghost', !on);
    }
    for (const g of document.querySelectorAll('#net .tile')) {
      const k = +g.dataset.n, nd = net.nodes[k], arrived = k === 0 ? 1 : ev.here[k] + ev.gone[k];
      g.classList.toggle('ghost', !seen(arrived));
      const lvl = g.querySelector('.lvl'), hgt = nd.lambda === 0 ? 0 : Math.min(1, ev.here[k]) * (TH - 2);
      lvl.setAttribute('height', hgt); lvl.setAttribute('y', TH / 2 - 1 - hgt);
      const yl = g.querySelector('.yl'); if (yl) yl.textContent = seen(ev.here[k]) ? amount(ev.here[k]) : '';
    }
    for (const g of document.querySelectorAll('#net .badge')) {
      const [k, type] = g.dataset.b.split(':'), f = net.edges.reduce((s, e) => s + (e.from === +k && e.to < 0 && e.end === type ? flowNow(e) : 0), 0);
      g.classList.toggle('ghost', !seen(f));
    }
    readouts(); ledger(); marks();
  }

  // ---- the activity of every nuclide against time ----
  // Shares of the starting nuclide's activity at the start; with a number of atoms chosen, decays per second.
  const SEC = [...Array(25)].map((_, i) => i - 24).map(p => [p, `${Math.pow(10, ((p % 3) + 3) % 3)} ${E.timeShort(p - ((p % 3) + 3) % 3).split(' ')[1]}`, p % 3 === 0]);
  const TICKS = [...SEC, [1, '10 s', false], [Math.log10(60), '1 min', true], [Math.log10(600), '10 min', false], [Math.log10(3600), '1 h', true], [Math.log10(36000), '10 h', false], [Math.log10(86400), '1 d', true], [Math.log10(864e3), '10 d', false], [Math.log10(864e4), '100 d', false],
    ...[...Array(28)].map((_, i) => [Math.log10(E.YEAR_S) + i, i < 3 ? `${Math.pow(10, i)} y` : `10${E.sup(i)} y`, i % 3 === 0])];
  const act = $('#act'); let plot = null, near = null;                // plot: what stands on it; near: the curves under the pointer
  const small = x => x >= 0.001 ? E.fig(x, 3) : E.count(x);
  const unit = () => N() === Infinity ? 1 : N() * net.nodes[0].lambda;
  const valueText = x => N() === Infinity ? small(x) : `${E.count(x * unit())} per s`;
  function activity() {
    const box = $('#activity'); box.hidden = net.nodes[0].kind !== 'unstable'; if (box.hidden) { plot = null; return; }
    const time = $('#time'), h = net.history ||= E.history(net, Math.pow(10, +time.min - 2), Math.pow(10, +time.max), 8), logx = $('#xlog').checked, logy = $('#ylog').checked;
    const r = act.getBoundingClientRect(); if (r.width < 100) return;
    const W = r.width, H = r.height, L = logy || N() !== Infinity ? 48 : 28, R = W - 10, T = 8, B = H - 20, n = h.t.length;
    const ks = net.nodes.filter(nd => nd.kind === 'unstable' && nodeIn(nd.k)).map(nd => nd.k), peak = new Map(ks.map(k => [k, Math.max(...h.a[k])]));
    // the lowest decade is under the weakest nuclide's highest activity, but no more than ten decades down
    const floor = Math.max(-10, Math.floor(Math.log10(Math.min(...[...peak.values()].filter(x => x > 0))) - 0.3)), least = logy ? Math.pow(10, floor) : 0.01;
    // the times shown: from the first daughter's rise until nothing is left to see
    let i0 = h.t.findIndex((t, i) => ks.some(k => k && h.a[k][i] >= 0.05)); if (i0 < 0) i0 = h.t.findIndex(t => t >= Math.pow(10, net.start.lt - 1.5));
    let i1 = n - 1; while (i1 > 0 && !ks.some(k => h.a[k][i1] >= (logx ? least : 0.01))) i1--;
    const x0 = Math.max(Math.log10(h.t[0]), Math.min(Math.log10(h.t[i0]) - (logy ? 1.7 : 1.2), net.start.lt - 1)), x1 = Math.log10(h.t[Math.min(n - 1, i1 + 1)]), t1 = Math.pow(10, x1);
    const X = t => logx ? L + (Math.log10(t) - x0) / (x1 - x0) * (R - L) : L + t / t1 * (R - L), Y = a => logy ? B - (Math.log10(Math.max(a, 1e-300)) - floor) / -floor * (B - T) : B - a * (B - T);
    const out = [];
    // time axis
    if (logx) {
      const used = []; for (const main of [true, false]) for (const [p, text, m] of TICKS) if (m === main && p >= x0 && p <= x1) { const x = X(Math.pow(10, p)); if (used.every(u => Math.abs(u[0] - x) >= 50)) used.push([x, text]); }
      if (used.length < 3) for (let p = Math.ceil(x0); p <= x1; p++) for (const m of [3, 2, 5]) { const t = m * Math.pow(10, p - 1), x = X(t); if (x >= L && x <= R && used.every(u => Math.abs(u[0] - x) >= 50)) used.push([x, E.timeShort(Math.log10(t), 2)]); }
      for (const [x, text] of used) out.push(`<path class="grid" d="M${x} ${T}V${B}"/><text x="${x}" y="${B + 15}" text-anchor="${x > R - 16 ? 'end' : 'middle'}">${text}</text>`);
    } else {
      const u = [E.YEAR_S, 86400, 3600, 60].find(u => t1 / u >= 3) || Math.pow(10, 3 * Math.floor((x1 - 0.3) / 3)), big = u === E.YEAR_S ? Math.pow(10, Math.floor(Math.log10(t1 / u) / 3) * 3) * u : u;
      const s = t1 / big / 5, d = Math.pow(10, Math.floor(Math.log10(s))), gap = [1, 2, 5, 10].map(m => m * d).find(v => v >= s) * big;
      for (let t = 0; t <= t1 * 0.999; t += gap) out.push(`<path class="grid" d="M${X(t)} ${T}V${B}"/><text x="${X(t)}" y="${B + 15}" text-anchor="${X(t) > R - 16 ? 'end' : 'middle'}">${t ? E.timeShort(Math.log10(t)) : '0'}</text>`);
    }
    // activity axis
    if (logy) { const top = Math.log10(unit()), skip = Math.ceil(-floor / 5); for (let d = Math.floor(top); d >= top + floor; d -= skip) { const y = Y(Math.pow(10, d - top)); out.push(`<path class="grid" d="M${L} ${y}H${R}"/><text x="${L - 5}" y="${y + 4}" text-anchor="end">${d === 0 ? '1' : `10${E.sup(d)}`}</text>`); } }
    else { const m = unit(), s = m / 4, d = Math.pow(10, Math.floor(Math.log10(s))), gap = N() === Infinity ? 0.5 : [1, 2, 5, 10].map(v => v * d).find(v => v >= s); for (let v = 0; v <= m * 1.0001; v += gap) out.push(`<path class="grid" d="M${L} ${Y(v / m)}H${R}"/><text x="${L - 5}" y="${Y(v / m) + 4}" text-anchor="end">${N() === Infinity ? E.fig(v) : v ? E.count(+v.toPrecision(3)) : '0'}</text>`); }
    out.push(`<path class="base" d="M${L} ${T}V${B}H${R}"/><clipPath id="act-in"><rect x="${L}" y="${T - 3}" width="${R - L + 2}" height="${B - T + 3}"/></clipPath>`);
    // the curves; those that lie on one another go together
    const groups = [];
    for (const k of ks) {
      if (peak.get(k) < least) continue;
      const pts = []; if (!logx) pts.push([L, Y(k ? 0 : 1)]);
      for (let i = Math.max(0, h.t.findIndex(t => X(t) >= L) - 1); i < n; i++) { pts.push([X(h.t[i]), Math.min(B + 40, Y(h.a[k][i]))]); if (X(h.t[i]) > R) break; }
      const mode = net.edges.filter(e => e.from === k).sort((a, b) => b.share - a.share)[0], g = groups.find(g => k && g.ks[0] && g.pts.every((p, i) => Math.abs(p[1] - pts[i][1]) < 2.5));
      if (g) g.ks.push(k); else groups.push({ ks: [k], pts, colour: COL[E.family(mode.code).main] });
    }
    plot = { L, R, T, B, X, Y, groups, logx, x0, x1, t1, h, peak, least, weak: ks.filter(k => peak.get(k) < least).length };
    const taken = [], names = [];
    for (const g of groups) {                                         // each curve's height at every pixel across, to see what a name would cover
      g.y = new Float64Array(Math.ceil(R) + 2).fill(1e6);
      for (let i = 1; i < g.pts.length; i++) { const [xa, ya] = g.pts[i - 1], [xb, yb] = g.pts[i]; for (let x = Math.max(0, Math.ceil(xa)); x <= xb && x < g.y.length; x++) g.y[x] = ya + (yb - ya) * (x - xa) / (xb - xa || 1); }
    }
    const crosses = (o, b) => { for (let x = Math.floor(b[0] - 2); x < b[2] + 2; x++) { const u = o.y[x], v = o.y[x + 1]; if (Math.min(u, v) < b[3] && Math.max(u, v) > b[1] && Math.max(u, v) < 1e6) return true; } return false; };
    const beside = (o, x, y) => { for (let q = Math.max(0, Math.round(x) - 6); q <= x + 6; q++) if (Math.abs(o.y[q] - y) < 6) return true; return false; };
    for (const g of groups) out.push(`<path class="curve" data-k="${g.ks.join(' ')}" clip-path="url(#act-in)" stroke="${g.colour}" d="M${g.pts.map(p => p.map(v => v.toFixed(1)).join(' ')).join('L')}"/>`);
    // names for the twelve strongest, each where it covers no curve and stands nearer its own than another's
    pen.font = `700 12.5px ${FONT}`;
    for (const g of [...groups].sort((a, b) => peak.get(b.ks[0]) - peak.get(a.ks[0])).slice(0, 12)) {
      const text = E.pretty(net.nodes[g.ks[0]].st) + (g.ks.length > 1 ? ` and ${g.ks.length - 1} more` : ''), w = pen.measureText(text).width, high = Math.min(...g.pts.map(p => p[1])), others = groups.filter(o => o !== g);
      let best = null, last = -9;
      for (const [x, y] of g.pts) {
        if (y > B - 10 || y < T || x < L || x - last < 3 && Math.abs(y - g.y[Math.round(last)]) < 6) continue;
        last = x; const doubt = others.some(o => beside(o, x, y)) ? 25 : 0;
        for (const [a, dy, less] of [[x + 7, 4, 0], [x - 7 - w, 4, 0], [x - w / 2, -7, 2], [x - w / 2, 16, 4], [x + 5, 15, 3], [x - 5 - w, -7, 3]]) {
          const b = [a, y + dy - 11, a + w, y + dy + 2]; if (b[0] < L + 3 || b[2] > R || b[1] < T - 6 || b[3] > B - 2 || taken.some(t => b[0] < t[2] + 4 && b[2] > t[0] - 4 && b[1] < t[3] + 1 && b[3] > t[1] - 1)) continue;
          let cost = Math.abs(y - (high + (B - high) * 0.4)) / 6 + less + doubt; if (best && cost >= best.cost) continue;
          if (crosses(g, b)) cost += 30;
          for (const o of others) cost += crosses(o, b) ? 30 : crosses(o, [b[0] - 4, b[1] - 6, b[2] + 4, b[3] + 6]) ? 12 : 0;
          if (!best || cost < best.cost) best = { cost, b, x: a, y: y + dy };
        }
      }
      if (best) { taken.push(best.b); names.push(`<text class="name" data-k="${g.ks.join(' ')}" x="${best.x.toFixed(1)}" y="${best.y.toFixed(1)}">${text}</text>`); }
    }
    act.innerHTML = out.join('') + names.join('') + '<path class="now"/><path class="cross"/>';
    act.setAttribute('aria-label', `Activity against time below ${net.start.name}, ${groups.length} curves. The numbers at the time waited are in the table.`);
    $('#act-unit').innerHTML = N() === Infinity ? `initial ${nameHTML(net.start)} = 1` : 'decays per second';
    marks();
  }
  // the time waited, the curve that is chosen or pointed at, and the line of text under the plot
  function marks(at) {
    if (!plot) return;
    const p = plot, lit = near || (sel !== null ? p.groups.find(g => g.ks.includes(sel)) : null), t = Math.pow(10, tLog), x = p.X(t);
    act.querySelector('.now').setAttribute('d', tLog !== Infinity && x >= p.L && x <= p.R ? `M${x} ${p.T - 6}V${p.B}` : '');
    act.querySelector('.cross').setAttribute('d', at ? `M${at.x} ${p.T}V${p.B}` : '');
    act.classList.toggle('one', !!lit);
    for (const el of act.querySelectorAll('[data-k]')) el.classList.toggle('on', !!lit && +el.dataset.k.split(' ')[0] === lit.ks[0]);
    for (const g of document.querySelectorAll('#net .tile')) g.classList.toggle('near', !!near && near.ks.includes(+g.dataset.n));
    const names = g => g.ks.slice(0, 4).map(k => nameHTML(net.nodes[k].st)).join(', ') + (g.ks.length > 4 ? ` and ${g.ks.length - 4} more` : '');
    const st = sel !== null && net.nodes[sel].kind === 'unstable' && sel ? net.nodes[sel].st : null;
    $('#act-read').innerHTML = at && near ? `<b>${names(near)}</b> ${valueText(at.a)} after ${E.timeShort(Math.log10(at.t))}`
      : st && p.peak.has(sel) ? (() => { const m = highest(sel); return `<b>${nameHTML(st)}</b> is highest at ${valueText(m.a)} after ${E.timeShort(m.x)}${p.peak.get(sel) < p.least ? ', too low for this scale' : ''}`; })()
      : `Click to set the time.${p.weak && !$('#ylog').checked ? ` Log y adds ${p.weak} nuclide${p.weak > 1 ? 's' : ''}.` : ''}`;
  }
  // the top of a nuclide's activity, from the parabola through the three highest points
  function highest(k) {
    const h = plot.h, a = h.a[k], i = a.indexOf(plot.peak.get(k)); if (!i || i === a.length - 1) return { x: Math.log10(h.t[i]), a: a[i] };
    const x = Math.log10(h.t[i]), s = Math.log10(h.t[i + 1]) - x, d = (a[i - 1] - a[i + 1]) / (2 * (a[i - 1] - 2 * a[i] + a[i + 1]) || Infinity);
    return { x: x + d * s, a: a[i] - (a[i - 1] - a[i + 1]) * d / 4 };
  }
  const timeAt = x => { const f = Math.min(1, Math.max(0, (x - plot.L) / (plot.R - plot.L))); return plot.logx ? Math.pow(10, plot.x0 + f * (plot.x1 - plot.x0)) : Math.max(f, 1e-4) * plot.t1; };
  function setTime(t) { const time = $('#time'); tLog = Math.min(+time.max - 0.05, Math.max(+time.min, Math.log10(t))); time.value = tLog; update(); }
  function point(e) {
    if (!plot) return;
    const r = act.getBoundingClientRect(), x = Math.min(plot.R, Math.max(plot.L, e.clientX - r.left)), y = e.clientY - r.top, t = timeAt(x), h = plot.h, j = Math.max(1, Math.min(h.t.length - 1, h.t.findIndex(v => v >= t))), f = Math.max(0, (t - h.t[j - 1]) / (h.t[j] - h.t[j - 1]));
    const val = k => h.a[k][j - 1] + (h.a[k][j] - h.a[k][j - 1]) * f;
    near = plot.groups.map(g => [Math.abs(plot.Y(val(g.ks[0])) - y), g]).sort((a, b) => a[0] - b[0])[0]?.[1] || null;
    if (e.buttons & 1) setTime(t);
    marks(near && { x, t, a: val(near.ks[0]) });
  }
  act.addEventListener('pointerdown', e => { if (e.button) return; if (e.pointerType === 'mouse') act.setPointerCapture(e.pointerId); point(e); });
  act.addEventListener('pointermove', point);
  act.addEventListener('pointerleave', () => { near = null; marks(); });
  for (const id of ['#xlog', '#ylog']) $(id).addEventListener('change', activity);

  function readouts() {
    const n = N();
    $('#atoms-out').innerHTML = n === Infinity ? 'all branches' : atomsExp ? `10${E.sup(atomsExp)}, about ${E.massText(n, net.start.u.a)}` : '1';
    $('#time-out').textContent = tLog === Infinity ? 'in the end' : `after ${E.timeShort(tLog, 2)}`;
    $('#atoms').setAttribute('aria-valuetext', $('#atoms-out').textContent); $('#time').setAttribute('aria-valuetext', $('#time-out').textContent);
  }

  const qText = en => !en ? '' : (en.approx ? '≈ ' : '') + E.keV(en.q);
  const branchText = e => e.kind === 'limit' ? `&lt; ${E.fig(e.stated, 3)}%` : E.percent(e.share) + (e.kind === 'rest' ? ' (rest)' : e.kind === 'notgiven' ? ' (not given)' : '');
  const modeCell = code => `<b style="color:${COL[E.family(code).main]}">■</b> ${code === '?' ? '' : esc(E.modeText(code))}`;
  const folds = new Set();                                            // the folded lists the reader has opened
  function ledger() {
    for (const b of document.querySelectorAll('#of button')) b.setAttribute('aria-pressed', (b.dataset.of === 'all') === whole);
    if (!whole) return nodeLedger(carded);
    const n = N(), unit = n === Infinity ? 'share of the starting atoms' : 'expected number of atoms';
    const hereRows = net.nodes.map((nd, k) => ({ nd, k, x: ev.here[k] })).filter(r => r.x > 0 && seen(r.x)).sort((a, b) => b.x - a.x);
    const lostBy = type => net.edges.reduce((s, e) => s + (e.to < 0 && e.end === type ? e.share * ev.gone[e.from] : 0), 0);
    const extra = [['fission', 'fission fragments'], ['unknown', 'products NuDat does not give']].map(([t, label]) => ({ label, x: lostBy(t) })).filter(r => r.x > 0 && seen(r.x));
    const rates = tLog !== Infinity && net.nodes[0].kind === 'unstable', rate = r => r.nd.kind !== 'unstable' ? '' : n === Infinity ? small(r.x * r.nd.lambda / net.nodes[0].lambda) : E.count(n * r.x * r.nd.lambda);
    const edges = net.edges.map((e, k) => ({ e, k, f: e.share * ev.gone[e.from] })).sort((a, b) => b.f - a.f || b.e.flow - a.e.flow);
    const shown = edges.filter(r => seen(r.f) && r.e.kind !== 'limit'), hidden = edges.length - shown.length, out = net.edges.filter(e => !edgeIn(e)).length;
    const stepName = e => `${nameHTML(net.nodes[e.from].st)} → ${e.to >= 0 ? nameHTML(net.nodes[e.to].st) : e.end === 'fission' ? 'fragments' : '?'}`;
    // what one starting atom has given off so far: decays by kind, and the sum of their Q
    const tally = { alpha: 0, beta: 0, ec: 0 }; let mev = 0, noQ = 0;
    for (const r of edges) { const f = E.family(r.e.code).main; if (f in tally) tally[f] += r.f; if (r.e.en) mev += r.f * r.e.en.q / 1000; else noQ += r.f; }
    // the gamma rays of everything that has decayed so far, strongest first
    const gl = E.chainLines(net, ev.gone), glShown = gl.filter(l => seen(l.x)).slice(0, 10);
    const gammaTable = linesState !== 'ready' ? (linesState === 'loading' ? '<h2>γ rays</h2><p class="note">Loading γ rays…</p>' : '') : !gl.length ? '' : `<h2>γ rays ${tLog === Infinity ? '' : 'so far'}</h2>
       <table><thead><tr><th class="r">keV</th><th>after</th><th class="r">${n === Infinity ? 'per 100 atoms' : 'photons'}</th></tr></thead><tbody>
       ${glShown.map(l => `<tr data-n="${l.from}"><td class="r">${l.e}</td><td>${nameHTML(net.nodes[l.from].st)} ${modeCell(l.code)}</td><td class="r">${n === Infinity ? E.fig(l.x * 100, 4) : E.count(n * l.x)}</td></tr>`).join('')}
       </tbody></table>
       <p class="note">${gl.length > glShown.length ? `${gl.length - glShown.length} weaker lines are in Copy table. ` : ''}From ENSDF decay datasets. In secular equilibrium this is also the yield per decay of the parent.${gl.relative ? ` ${gl.relative} decay${gl.relative > 1 ? 's have' : ' has'} only relative intensities in ENSDF and ${gl.relative > 1 ? 'are' : 'is'} not counted.` : ''}</p>`;
    const given = [['alpha', 'α'], ['beta', 'β⁻'], ['ec', 'ε or β⁺']].filter(x => tally[x[0]] > 5e-5).map(x => `${E.fig(tally[x[0]], 4)} ${x[1]}`);
    // the rare ones stand folded under the others
    const rareAtoms = r => r.x < 0.001 && !(rates && r.nd.kind === 'unstable' && r.x * r.nd.lambda / net.nodes[0].lambda >= 0.001), rareDecay = r => r.f < 0.001 * edges[0].f;
    const split = (rows, rare, key, what, head, row) => { let few = rows.filter(r => !rare(r)), rest = rows.filter(rare); if (rest.length < 4 || !few.length) [few, rest] = [rows, []];
      const table = rs => `<table>${head}<tbody>${rs.map(row).join('')}`; return [table(few), rest.length ? `<details data-fold="${key}"${folds.has(key) ? ' open' : ''}><summary>${rest.length} ${what}</summary>${table(rest)}</tbody></table></details>` : '']; };
    const [atomsTable, atomsRest] = split(hereRows, rareAtoms, 'atoms', 'rarer nuclides', `<thead><tr><th>nuclide</th><th class="r">${n === Infinity ? 'share' : 'atoms'}</th>${rates ? `<th class="r">${n === Infinity ? 'activity' : 'decays per s'}</th>` : ''}</tr></thead>`,
      r => `<tr data-n="${r.k}"><td>${nameHTML(r.nd.st)}${r.nd.kind === 'stable' ? ' <i>stable</i>' : r.nd.kind === 'nodecay' ? ' <i>no decay listed</i>' : ''}</td><td class="r">${amount(r.x)}</td>${rates ? `<td class="r">${rate(r)}</td>` : ''}</tr>`);
    const [decaysTable, decaysRest] = split(shown, rareDecay, 'decays', 'rarer decays', `<thead><tr><th>step</th><th>mode</th><th class="r">branch</th><th class="r">Q, keV</th><th class="r">${n === Infinity ? 'of all' : 'decays'}</th></tr></thead>`,
      r => `<tr data-e="${r.k}"><td>${stepName(r.e)}</td><td>${modeCell(r.e.code)}</td><td class="r">${branchText(r.e)}</td><td class="r">${qText(r.e.en)}</td><td class="r">${amount(r.f)}</td></tr>`);
    $('#ledger').innerHTML =
      `<div class="a"><h2>Atoms <span>${tLog === Infinity ? 'in the end' : 'after ' + E.timeShort(tLog, 2)}</span></h2>
       ${atomsTable}
       ${extra.map(r => `<tr><td class="wrap"><i>${r.label}</i></td><td class="r">${amount(r.x)}</td>${rates ? '<td></td>' : ''}</tr>`).join('')}
       </tbody></table>${atomsRest}</div>
       <div class="b"><h2>Decays ${tLog === Infinity ? '' : 'so far'}</h2>
       ${decaysTable}</tbody></table>${decaysRest}
       <p class="note"><b>Per starting atom${tLog === Infinity ? '' : ', so far'}:</b> ${given.length ? given.join(', ') + ' decays; ' : ''}${mev < 0.01 ? E.count(mev) : E.fig(mev, 4)} MeV released (the sum of Q${noQ > 1e-12 ? ', excluding fission and unlisted products' : ''}).</p>
       ${hidden - out > 0 ? `<p class="note">${hidden - out} more drawn faint: ${n === Infinity ? 'an upper limit, or nothing yet' : 'not expected yet'}.</p>` : ''}
       ${out ? `<p class="note">${out} rarer branch${out > 1 ? 'es are' : ' is'} marked + because fewer than one decay is expected. Watch more atoms to draw ${out > 1 ? 'them' : 'it'}.</p>` : ''}
       <p class="note">Q is from NuDat's masses (≈ if a mass is from systematics). The last column is the ${unit}. The network has ${net.nodes.length} nuclides and ${net.edges.length} branches.</p></div>
       <div class="c">${gammaTable}</div>`;
  }
  // With a nuclide chosen, the panel is about that nuclide only: its own decays, and what decays into it.
  function nodeLedger(k) {
    const st = net.nodes[k].st, bs = E.branches(st), ps = E.parents(st), anyAlpha = bs.some(b => b.en && b.en.alpha != null);
    const split = bs.some(b => b.part < 0.9995 && b.to);
    // the measured lines of each of its decay modes
    const lineTables = [...new Set(bs.map(b => b.code))].map(code => {
      const ls = E.lines(st, code); if (!ls) return '';
      const tab = (rows, title, unit, max) => { if (!rows.length) return ''; const rel = rows[0][1] < 0, top = [...rows].sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])).slice(0, max);
        return `<h2>${title} <span>${rel ? 'relative to the strongest' : unit}</span></h2><table><thead><tr><th class="r">keV</th><th class="r">${rel ? 'relative' : 'intensity'}</th></tr></thead><tbody>${top.map(l => `<tr><td class="r">${l[0]}</td><td class="r">${E.fig(Math.abs(l[1]), 4)}</td></tr>`).join('')}</tbody></table>${rows.length > top.length ? `<p class="note">and ${rows.length - top.length} weaker.</p>` : ''}`; };
      return tab(ls.a, `α lines of ${nameHTML(st)}`, 'per 100 α decays', 8) + tab(ls.g, `γ rays after ${esc(E.modeText(code))} of ${nameHTML(st)}`, 'photons per 100 such decays', 14);
    }).join('');
    $('#ledger').innerHTML = `<div class="b">` +
      (bs.length ? `<h2>Decays of ${nameHTML(st)}</h2>
       <table><thead><tr><th>to</th><th>mode</th><th class="r">share</th><th class="r">Q, keV</th>${anyAlpha ? '<th class="r">α, keV</th>' : ''}</tr></thead><tbody>
       ${bs.map(b => `<tr><td>${b.to ? nameHTML(b.to) : b.end === 'fission' ? 'fragments' : '?'}</td><td>${modeCell(b.code)}</td><td class="r">${branchText(b)}</td><td class="r">${qText(b.en)}</td>${anyAlpha ? `<td class="r">${b.en && b.en.alpha != null ? E.keV(b.en.alpha) : ''}</td>` : ''}</tr>`).join('')}
       </tbody></table>
       <p class="note">Q is the decay energy between the two states${anyAlpha ? '. The α column is Q less the recoil' : ''}.${split ? ' If a mode is listed twice, one row ends in the isomer.' : ''}</p>` : `<h2>${nameHTML(st)} <span>${st.lt === E.STABLE ? 'is stable' : 'has no decay listed'}</span></h2>`) +
      (st.u.iso.length ? `<h2>States of ${nameHTML(st.u)}</h2><table><thead><tr><th>state</th><th class="r">keV</th><th class="r">spin, parity</th><th class="r">half-life</th></tr></thead><tbody>
      ${[[0, st.u.hl, st.u.jp], ...st.u.iso].map((r, i) => `<tr><td>${i ? 'isomer' + (r[4] ? '' : ' <i>not followed</i>') : 'ground state'}</td><td class="r">${r[0]}</td><td class="r">${esc(r[2] || '')}</td><td class="r">${st.u.lt === E.STABLE && !i ? 'stable' : esc(r[1] || 'not given')}</td></tr>`).join('')}</tbody></table>` : '') +
      `<h2>What decays into ${nameHTML(st)}</h2>` +
      (ps.length ? `<table><thead><tr><th>from</th><th>mode</th><th class="r">share</th><th class="r">Q, keV</th><th class="r">half-life</th></tr></thead><tbody>
      ${ps.map(r => `<tr data-go="${esc(r.from.name)}" tabindex="0"><td>${nameHTML(r.from)}</td><td>${modeCell(r.b.code)}</td><td class="r">${branchText(r.b)}</td><td class="r">${qText(r.b.en)}</td><td class="r">${r.from.lt === null ? '' : E.timeShort(r.from.lt)}</td></tr>`).join('')}
      </tbody></table><p class="note">Choose a row to start from that parent.</p>` : `<p class="note">NuDat lists no decay into it.</p>`) + `</div><div class="a">` +
      (linesState === 'loading' ? '<p class="note">Loading γ rays and α lines…</p>' : '') +
      lineTables + (lineTables ? `<p class="note">Lines are from ENSDF decay datasets. Later γ rays from an isomer of the product are listed under the isomer.</p>` : '') + '</div>';
  }
  function ledgerText() {
    const n = N(), L = [`${net.start.name} decay network, NuDat 3 file of ${E.date}; ${n === Infinity ? 'shares of the starting atoms' : '10^' + atomsExp + ' atoms'}, ${tLog === Infinity ? 'in the end' : 'after ' + E.timeShort(tLog, 2)}`, '', ['from', 'to', 'mode', 'branch %', 'Q keV', n === Infinity ? 'share of all' : 'decays'].join('\t')];
    for (const e of [...net.edges].sort((a, b) => b.flow - a.flow)) L.push([net.nodes[e.from].st.name, e.to >= 0 ? net.nodes[e.to].st.name : e.end, e.code, e.kind === 'limit' ? '<' + e.stated : +(e.share * 100).toPrecision(6), e.en ? E.keV(e.en.q) : '', n === Infinity ? (e.share * ev.gone[e.from]).toExponential(4) : (n * e.share * ev.gone[e.from]).toExponential(4)].join('\t'));
    L.push('', ['nuclide', 'half-life', n === Infinity ? 'share here' : 'atoms here'].join('\t'));
    net.nodes.forEach((nd, k) => L.push([nd.st.name, nd.kind === 'stable' ? 'stable' : nd.st.hl || 'not given', (n === Infinity ? ev.here[k] : n * ev.here[k]).toExponential(4)].join('\t')));
    L.push('', ['gamma keV', 'after', 'mode', n === Infinity ? 'photons per starting atom' : 'photons'].join('\t'));
    if (linesState !== 'ready') L.push('not loaded');
    for (const l of E.chainLines(net, ev.gone)) L.push([l.e, net.nodes[l.from].st.name, l.code, (n === Infinity ? l.x : n * l.x).toExponential(4)].join('\t'));
    return L.join('\n');
  }

  // The card is about the chosen state, or about the starting one while none is chosen.
  function card(k) {
    sel = k; carded = k ?? 0; whole = k === null;
    document.querySelectorAll('#net .tile').forEach(g => g.classList.toggle('sel', +g.dataset.n === k));
    const nd = net.nodes[carded], st = nd.st, u = nd.u, sa = E.specificActivity(st);
    const rows = [['Half-life', nd.kind === 'stable' ? 'stable' : st.hl || 'not in NuDat']];
    if (st.jp) rows.push(['Spin, parity', st.jp]);
    if (u.me != null) rows.push(['Mass excess', `${u.meSyst ? '≈ ' : ''}${E.keV(u.me + st.e)} keV`]);
    if (st.s) rows.push(['Isomer at', `${st.e} keV`]); else if (u.ab != null) rows.push(['Abundance', u.ab + '%']);
    if (sa) rows.push(['Activity', `${E.count(sa)} Bq/g`]);
    const links = [u.z ? `<a class="ours" href="../nuclide/${u.sym}-${u.a}">Nuclide page</a><a class="ours" href="../nuclide-island/#p=${st.name}">Nuclide Island</a>` : '',
      u.z && u.hasLevels ? `<a href="https://www.nndc.bnl.gov/nudat3/getdataset.jsp?nucleus=${u.a}${u.sym}&amp;unc=NDS" target="_blank" rel="noopener">NuDat levels</a>` : '',
      u.z && u.hasDecay ? `<a href="https://www.nndc.bnl.gov/nudat3/decaysearchdirect.jsp?nuc=${u.a}${u.sym}&amp;unc=NDS" target="_blank" rel="noopener">NuDat decay radiation</a>` : ''].join('');
    $('#card').innerHTML = `<div class="top"><h2>${nameHTML(st)}</h2><p class="zn">Z = ${u.z}<br>N = ${u.n}</p></div>
      <dl>${rows.map(r => `<dt>${esc(r[0])}</dt><dd>${esc(r[1])}</dd>`).join('')}</dl>
      <p class="acts">${links}</p>
      <p class="moves">${carded && nd.kind !== 'stable' && nd.kind !== 'nodecay' ? `<button type="button" id="restart">Start from it</button>` : ''}${carded ? `<button type="button" id="back">Back to ${nameHTML(net.start)}</button>` : ''}</p>`;
    $('#back')?.addEventListener('click', () => card(null));
    $('#restart')?.addEventListener('click', () => start(st));
    $('#of [data-of=one]').innerHTML = `${nameHTML(st)} only`;
    if (ev) ledger(); marks(); $('#right').scrollTop = 0;
  }
  $('#of').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { whole = b.dataset.of === 'all'; ledger(); } });

  // ---- view: pan and zoom by moving the SVG's viewBox ----
  const svg = $('#net'); let vb = { x: 0, y: 0, w: 100, h: 100 };
  const setVB = () => svg.setAttribute('viewBox', `${vb.x} ${vb.y} ${vb.w} ${vb.h}`);
  function fit() {
    const r = svg.getBoundingClientRect(), k = Math.max(lay.w / Math.max(50, r.width - strip), lay.h / Math.max(50, r.height), 0.75);
    vb = { w: r.width * k, h: r.height * k, x: (lay.w - (r.width + strip) * k) / 2, y: lay.h / 2 - r.height * k / 2 }; setVB();
  }
  // draw, and fit it to the pane with the key beside it
  function show(fresh) {
    legend(); strip = 0; draw(fresh); fit();
    if (!placeKey() && innerWidth > 760) { strip = $('#legend').offsetWidth + 20; draw(fresh); fit(); placeKey(); }
  }
  function zoomAt(cx, cy, f) {
    const r = svg.getBoundingClientRect(), k = vb.w / r.width, nk = Math.min(6, Math.max(0.25, k * f));
    const wx = vb.x + (cx - r.left) * k, wy = vb.y + (cy - r.top) * k;
    vb = { w: r.width * nk, h: r.height * nk, x: wx - (cx - r.left) * nk, y: wy - (cy - r.top) * nk }; setVB();
  }
  svg.addEventListener('wheel', e => { e.preventDefault(); zoomAt(e.clientX, e.clientY, Math.exp(e.deltaY * (e.ctrlKey ? 0.01 : 0.0016))); }, { passive: false });
  const ptrs = new Map(); let moved = 0, pinch = 0;
  svg.addEventListener('pointerdown', e => { ptrs.set(e.pointerId, [e.clientX, e.clientY]); if (ptrs.size === 1) moved = 0; pinch = 0; });
  svg.addEventListener('pointermove', e => {
    const p = ptrs.get(e.pointerId); if (!p) return;
    const k = vb.w / svg.getBoundingClientRect().width, dx = e.clientX - p[0], dy = e.clientY - p[1];
    if (ptrs.size === 1) { moved += Math.abs(dx) + Math.abs(dy); if (moved > 4) { svg.setPointerCapture(e.pointerId); vb.x -= dx * k; vb.y -= dy * k; setVB(); } }
    ptrs.set(e.pointerId, [e.clientX, e.clientY]);
    if (ptrs.size === 2) { const [a, b] = [...ptrs.values()], dist = Math.hypot(a[0] - b[0], a[1] - b[1]); if (pinch) zoomAt((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, pinch / dist); pinch = dist; moved = 99; }
  });
  const lift = e => { ptrs.delete(e.pointerId); pinch = 0; };
  svg.addEventListener('pointerup', lift); svg.addEventListener('pointercancel', lift);
  svg.addEventListener('click', e => { if (moved > 4) return; const t = e.target.closest('.tile'); card(t ? +t.dataset.n : null); });
  svg.addEventListener('keydown', e => { const t = e.target.closest('.tile'); if (t && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); card(+t.dataset.n); } });
  // the ledger and the diagram point at each other
  const mark = (el, on) => { if (el) el.classList.toggle('hi', on); };
  $('#ledger').addEventListener('pointerover', e => { const r = e.target.closest('tr[data-e]'); document.querySelectorAll('#net .hi').forEach(g => g.classList.remove('hi')); if (r) mark(svg.querySelector(`.edge[data-e="${r.dataset.e}"]`), true); });
  $('#ledger').addEventListener('pointerleave', () => document.querySelectorAll('#net .hi').forEach(g => g.classList.remove('hi')));
  $('#ledger').addEventListener('click', e => { const r = e.target.closest('tr[data-n]'), g = e.target.closest('tr[data-go]'); if (r) card(+r.dataset.n); if (g) go(g.dataset.go); });
  $('#ledger').addEventListener('toggle', e => { const k = e.target.dataset.fold; if (k) folds[e.target.open ? 'add' : 'delete'](k); }, true);
  $('#ledger').addEventListener('keydown', e => { const g = e.target.closest('tr[data-go]'); if (g && e.key === 'Enter') go(g.dataset.go); });

  // ---- controls ----
  // The lines of a network's decays come from the site after the diagram is drawn; the ledger is written again when
  // they arrive. A failure is said in #lines-note, which offers another try.
  function loadLines() {
    const mine = net, note = $('#lines-note');
    linesState = 'loading'; note.replaceChildren();
    E.loadLines(net.nodes.map(nd => nd.st)).then(() => 'ready', () => 'failed').then(state => {
      if (net !== mine) return;
      linesState = state;
      if (state === 'failed') {
        const again = document.createElement('button'); again.type = 'button'; again.textContent = 'Try again';
        again.addEventListener('click', () => { loadLines(); ledger(); });
        note.append('γ rays and α lines could not be loaded. The site did not answer. ', again);
      }
      ledger();
    });
  }
  function start(u, keepHash) {
    net = E.network(u); near = null;
    const ls = net.nodes.filter(nd => nd.kind === 'unstable').map(nd => nd.st.lt);
    const time = $('#time'); time.min = Math.floor(Math.min(...ls)) - 2; time.max = Math.ceil(Math.max(...ls)) + 2.05; time.step = 0.05; time.value = time.max; tLog = Infinity;
    $('#q').value = u.name; $('#q').classList.remove('miss');
    show(true); card(null); loadLines(); update(); activity();
    if (!keepHash) history.replaceState(null, '', '#' + u.name);
    document.title = `${u.name} decay chain`;
  }
  function legend() {
    const fams = new Set(), after = new Set();
    for (const e of net.edges) { const f = E.family(e.code); if (e.to >= 0 && edgeIn(e)) { fams.add(f.main); if (f.after) after.add(f.main + '+' + f.after); } }
    $('#legend').innerHTML = [...Object.keys(COL)].filter(f => fams.has(f)).map(f => `<li><svg viewBox="0 0 34 12" aria-hidden="true"><path d="M0 6H34" stroke="${COL[f]}" stroke-width="7"/></svg>${FAMILY[f]}</li>`).join('') +
      [...after].map(x => { const [m, a] = x.split('+'); return `<li><svg viewBox="0 0 34 12" aria-hidden="true"><path d="M0 6H34" stroke="${COL[m]}" stroke-width="8"/><path d="M0 6H34" stroke="${COL[a]}" stroke-width="2.6"/></svg>${FAMILY[m]}, then ${FAMILY[a] === 'α' ? 'an α' : FAMILY[a] === 'fission' ? 'fission' : 'a ' + FAMILY[a]}</li>`; }).join('');
  }
  function go(text) { const u = E.find(text); const ok = u && u.modes.length > 0; $('#q').classList.toggle('miss', !ok); $('#q-note').textContent = !u ? 'NuDat does not list this nuclide or isomer.' : !ok ? (u.lt === E.STABLE ? `${u.name} is stable.` : `NuDat lists no decay for ${u.name}.`) : ''; if (ok) start(u); return ok; }
  $('#finder').addEventListener('submit', e => { e.preventDefault(); go($('#q').value); });
  // As a name is typed the site suggests nuclides (../static/suggest.js). Kept here: the states a network can start
  // from, a nuclide's isomers that are followed after its ground state, each with its half-life as this page has it.
  $('#finder').suggestions = items => items.flatMap(x => { const st = E.find(x.slug); return st ? st.u.states : []; }).filter(st => st.modes.length > 0).slice(0, 8)
    .map(st => ({ label: E.pretty(st), note: st.lt === null ? '' : E.timeShort(st.lt), pick: () => go(st.name) }));
  for (const name of ['238U', '232Th', '235U', '222Rn']) {
    const b = document.createElement('button'); b.type = 'button'; b.innerHTML = nameHTML(E.find(name)); b.addEventListener('click', () => go(name)); $('#presets').append(b);
  }
  const relay = () => { show(false); if (sel !== null && !nodeIn(sel)) card(null); update(); activity(); };
  $('#atoms').addEventListener('input', e => { atomsExp = +e.target.value; relay(); });
  $('#cols').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; byZ = b.dataset.x === 'z'; for (const o of $('#cols').children) o.setAttribute('aria-pressed', o === b); show(false); update(); });
  $('#showq').addEventListener('change', e => { showQ = e.target.checked; draw(false); update(); });
  $('#time').addEventListener('input', e => { const v = +e.target.value; tLog = v > +e.target.max - 0.03 ? Infinity : v; update(); });
  $('#fit').addEventListener('click', fit);
  // ---- find ----
  const found = (head, rows, count, what) => {
    $('#find-out').innerHTML = count ? `<p class="note">${count > rows.length ? `The nearest ${rows.length} of ${count}` : count} ${count === 1 ? what.slice(0, -1) : what} sorted by distance. Choose a row to open its network.</p><table><thead><tr>${head}</tr></thead><tbody>${rows.join('')}</tbody></table>` : '<p class="note">Nothing in NuDat matches.</p>';
    $('#find-out').scrollTop = 0;
  };
  $('#findbtn').addEventListener('click', () => $('#find').showModal());
  let asked = 0;                                                      // an answer that a later search has overtaken is dropped
  $('#f-hl').addEventListener('submit', e => {
    e.preventDefault(); asked++;
    const secs = +$('#hl-v').value * +$('#hl-u').value; if (!(secs > 0)) return;
    const res = E.byHalfLife(Math.log10(secs), Math.log10(1 + +$('#hl-t').value));
    found('<th>nuclide</th><th>half-life</th><th>decays</th>', res.slice(0, 300).map(r => `<tr data-go="${esc((r.st || r.u).name)}" tabindex="0"><td>${nameHTML(r.st || r.u)}${r.iso ? ` <i>isomer at ${r.iso[0]} keV${r.st ? '' : ', not followed'}</i>` : ''}</td><td>${esc(r.hl)}</td><td>${!r.st ? '' : E.branches(r.st).filter(b => b.kind !== 'limit' && b.code !== '?').map(b => `${esc(E.modeText(b.code))} ${E.percent(b.share)}`).join(', ')}</td></tr>`), res.length, 'states');
  });
  $('#f-dk').addEventListener('submit', e => {
    e.preventDefault();
    const kind = $('#dk-m').value, e0 = +$('#dk-e').value, win = +$('#dk-w').value;
    const mine = ++asked;
    if (kind === 'gamma' || kind === 'alpha') {                       // measured lines: the site searches them
      $('#find-out').innerHTML = '<p class="note">Searching…</p>';
      E.byLine(kind === 'gamma' ? 'g' : 'a', e0, win, +$('#dk-i').value).then(res => {
        if (mine === asked) found(`<th class="r">keV</th><th class="r">per 100 decays</th><th>decay</th><th class="r">half-life</th>`, res.map(r => `<tr data-go="${esc(r.st.name)}" tabindex="0"><td class="r">${r.e}</td><td class="r">${r.i < 0 ? 'rel. ' : ''}${E.fig(Math.abs(r.i), 4)}</td><td>${nameHTML(r.st)} → ${r.to && r.to !== 'fission' ? nameHTML(r.to) : '?'} ${modeCell(r.code)}</td><td class="r">${r.st.lt === null ? '' : E.timeShort(r.st.lt)}</td></tr>`), res.total, 'lines');
      }, () => { if (mine === asked) $('#find-out').innerHTML = '<p class="note" role="alert">The search failed because the site did not answer. Find again to retry.</p>'; });
    } else {
      const res = E.byDecay(kind, e0, win);
      found(`<th>decay</th><th class="r">Q, keV</th><th class="r">share</th><th class="r">half-life</th>`, res.slice(0, 300).map(r => `<tr data-go="${esc(r.st.name)}" tabindex="0"><td>${nameHTML(r.st)} → ${nameHTML(r.b.to)} ${modeCell(r.b.code)}</td><td class="r">${r.b.en.approx ? '≈ ' : ''}${E.keV(r.e)}</td><td class="r">${branchText(r.b)}</td><td class="r">${r.st.lt === null ? '' : E.timeShort(r.st.lt)}</td></tr>`), res.length, 'decays');
    }
  });
  const pick = e => { const g = e.target.closest('tr[data-go]'); if (g && (e.type === 'click' || e.key === 'Enter') && go(g.dataset.go)) $('#find').close(); };
  $('#find-out').addEventListener('click', pick); $('#find-out').addEventListener('keydown', pick);
  $('#aboutbtn').addEventListener('click', () => $('#about').showModal());
  $('#copy').addEventListener('click', async e => {
    const text = ledgerText(), b = e.currentTarget;
    try { await navigator.clipboard.writeText(text); } catch { const ta = document.createElement('textarea'); ta.value = text; document.body.append(ta); ta.select(); document.execCommand('copy'); ta.remove(); }
    b.textContent = 'Copied'; setTimeout(() => { b.textContent = 'Copy table'; }, 1400);
  });
  $('#svgbtn').addEventListener('click', () => {
    const copy = svg.cloneNode(true); copy.removeAttribute('class'); copy.removeAttribute('id');
    copy.setAttribute('xmlns', 'http://www.w3.org/2000/svg'); copy.setAttribute('viewBox', `0 0 ${lay.w} ${lay.h}`); copy.setAttribute('width', lay.w); copy.setAttribute('height', lay.h);
    copy.querySelectorAll('.sel, .hi').forEach(g => g.classList.remove('sel', 'hi')); copy.querySelectorAll('[tabindex]').forEach(g => { g.removeAttribute('tabindex'); g.removeAttribute('role'); });
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(copy)], { type: 'image/svg+xml' }));
    a.download = `${net.start.name}-decay-network.svg`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  });
  addEventListener('resize', () => { if (net) { show(false); update(); activity(); } });
  addEventListener('hashchange', () => { const u = E.find(decodeURIComponent(location.hash.slice(1))); if (u && u !== net.start && u.modes.length) start(u, true); });
  addEventListener('keydown', e => { if (e.key === 'Escape' && sel !== null && !$('#about').open) card(null); });

  $('#about-data').innerHTML = `Data from <a href="https://www.nndc.bnl.gov/nudat3/" target="_blank" rel="noopener">NuDat 3</a> (National Nuclear Data Center, Brookhaven National Laboratory), chart file of ${new Date(E.date + 'T12:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}.`;
  const first = E.find(decodeURIComponent(location.hash.slice(1)));
  start(first && first.modes.length ? first : E.find('238U'), true);
  window.__ewd = { E, get net() { return net; }, get ev() { return ev; }, start, card, setAtoms: v => { atomsExp = v; $('#atoms').value = v; relay(); }, setTime: v => { tLog = v; if (v !== Infinity) $('#time').value = v; update(); }, fit, ledgerText };
})();
