// Decay Chains: the page. Draws the network that core.js builds, as an SVG diagram and a ledger beside it.
(function () {
  'use strict';
  const E = window.EWD, $ = s => document.querySelector(s);
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  // a state (ground or isomer) or a bare nuclide, as ²³⁴ᵐPa
  const nameHTML = x => { const u = x.u || x, m = x.u ? x.m : ''; return u.z === 0 ? esc(u.name) : `<sup>${u.a}${m}</sup>${esc(u.sym)}`; };

  // ---- the diagram's own geometry and colours ----
  const PX = 118, PY = 86, TW = 72, TH = 54, ML = 92, MT = 26, PAPER = '#f4f1e8', INK = '#141414';
  const COL = { alpha: '#f2b600', beta: '#0039a6', ec: '#e3312a', fission: '#00933c', p: '#ff6319', n: '#00a1de', cluster: '#8b5a2b', it: '#a626aa', other: '#808183' };
  const FAMILY = { alpha: 'α', beta: 'β⁻', ec: 'ε, β⁺', n: 'neutron', p: 'proton', fission: 'fission', cluster: 'cluster', it: 'isomer to a lower state', other: 'other' };
  const FONT = '"Helvetica Neue", Helvetica, Arimo, Arial, sans-serif';
  // The diagram carries its own stylesheet, so a downloaded copy looks the same as the one on the page.
  const SVG_CSS = `
    text { font-family: ${FONT}; fill: ${INK}; }
    .rowlab { font-size: 27px; font-weight: 700; fill: #cfc8b6; text-anchor: end; }
    .collab { font-size: 11px; fill: #9a927f; text-anchor: middle; }
    .box { fill: #fff; stroke: ${INK}; stroke-width: 2; }
    .lvl { fill: ${INK}; opacity: .16; }
    .nm { font-size: 20px; font-weight: 700; text-anchor: middle; }
    .nm .a { font-size: 11.5px; }
    .hl { font-size: 11px; text-anchor: middle; }
    .yl { font-size: 11px; font-weight: 700; text-anchor: middle; }
    .stable .box { fill: ${INK}; } .stable text { fill: #fff; }
    .nodecay .box { stroke-dasharray: 5 3; }
    .start .box { stroke-width: 5; }
    .sel .box { stroke: ${COL.ec}; stroke-width: 5; }
    .line, .core { fill: none; }
    .pct { font-size: 11.5px; font-weight: 700; paint-order: stroke; stroke: ${PAPER}; stroke-width: 3.5px; stroke-linejoin: round; }
    .ghost { opacity: .3; }
    .edge.ghost .line { stroke-dasharray: 2 4; }
    .edge.ghost .core { display: none; }
    .badge circle { stroke: ${PAPER}; stroke-width: 2; }
    .badge text { font-size: 9px; font-weight: 700; fill: #fff; text-anchor: middle; }
    .more { font-size: 10.5px; font-weight: 700; fill: #8a8372; }
    .hi .line { stroke: ${INK}; } .hi .head { fill: ${INK}; }`;

  let net = null, lay = null, ev = null, sel = null;
  let linesState = 'loading';                                         // the network's lines: 'loading', 'ready' or 'failed'
  let atomsExp = 25, showQ = false, tLog = Infinity;                  // 25 means "every route"; Infinity means "in the end"
  const N = () => atomsExp >= 25 ? Infinity : Math.pow(10, atomsExp);
  const widthOf = f => f > 0 ? Math.max(1.8, 14 * Math.pow(f, 0.28)) : 1.6;   // 100% is 14 wide, 10% about 7, 1% about 4; below 0.1% a hairline
  const seen = f => N() === Infinity ? f > 0 : N() * f >= 0.5;      // expected number rounds to one or more
  // What the diagram holds: with every route, everything; otherwise what the atoms watched would reach in the end.
  // (Time only fades what has not happened yet, so the picture does not jump while the time slider moves.)
  const nodeIn = k => N() === Infinity || N() * net.nodes[k].reach >= 0.5;
  const edgeIn = e => N() === Infinity || (e.kind !== 'limit' && N() * e.flow >= 0.5);
  const amount = x => N() === Infinity ? E.percent(x) : E.count(N() * x);

  // ---- layout: one row per mass number, one column per proton excess; alpha goes down, beta-minus goes right ----
  function layout(nt) {
    const inn = nt.nodes.filter(nd => nodeIn(nd.k));
    const rows = [...new Set(inn.map(nd => nd.u.a))].sort((a, b) => b - a);
    const cols = [...new Set(inn.map(nd => nd.u.z - nd.u.n))].sort((a, b) => a - b);
    // an isomer stands above its ground state, so a row is as many tiles high as its tallest stack
    const level = new Map();
    for (const nd of inn) level.set(nd.k, inn.filter(x => x.u === nd.u && x.st.s < nd.st.s).length);
    const tall = rows.map(a => 1 + Math.max(...inn.filter(nd => nd.u.a === a).map(nd => level.get(nd.k))));
    const top = []; let y = MT; rows.forEach((a, r) => { top.push(y); y += tall[r] * PY; });
    const pos = nt.nodes.map(nd => { if (!nodeIn(nd.k)) return null; const r = rows.indexOf(nd.u.a); return { x: ML + cols.indexOf(nd.u.z - nd.u.n) * PX + PX / 2, y: top[r] + (tall[r] - 1 - level.get(nd.k)) * PY + PY / 2 }; });   // null for a state the diagram leaves out
    return { rows, cols, pos, rowY: rows.map((a, r) => top[r] + (tall[r] - 1) * PY + PY / 2), w: ML + cols.length * PX + 18, h: y + 14 };
  }
  // where a ray from (x0,y0) toward the centre (x1,y1) of a tile meets the tile's edge
  function border(x0, y0, x1, y1, pad) {
    const dx = x1 - x0, dy = y1 - y0, hw = TW / 2 + pad, hh = TH / 2 + pad;
    const k = Math.min(dx ? hw / Math.abs(dx) : Infinity, dy ? hh / Math.abs(dy) : Infinity);
    return [x1 - dx * k, y1 - dy * k];
  }

  function draw(fresh) {
    lay = layout(net);
    const P = lay.pos, parts = [], labels = [];
    parts.push(`<style>${SVG_CSS}</style><rect x="-4000" y="-4000" width="12000" height="12000" fill="${PAPER}"/>`);
    lay.rows.forEach((a, r) => parts.push(`<text class="rowlab" x="${ML - 14}" y="${lay.rowY[r] + 10}">${a}</text>`));
    lay.cols.forEach((v, c) => parts.push(`<text class="collab" x="${ML + c * PX + PX / 2}" y="${MT - 8}">N − Z = ${-v}</text>`));
    // edges, heaviest first so the thin ones stay on top
    const order = net.edges.map((e, k) => k).filter(k => net.edges[k].to >= 0 && edgeIn(net.edges[k])).sort((a, b) => net.edges[b].flow - net.edges[a].flow);
    const pairSeen = new Map();
    for (const k of order) {
      const e = net.edges[k], a = P[e.from], b = P[e.to], fam = E.family(e.code);
      const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy), nx = -dy / len, ny = dx / len;
      // bow the line when another tile sits on the straight path, or when a second branch joins the same two tiles
      const key = e.from + '>' + e.to, twin = pairSeen.get(key) || 0; pairSeen.set(key, twin + 1);
      const blocked = P.some((p, j) => { if (!p || j === e.from || j === e.to) return false; const t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / (len * len); return t > 0.08 && t < 0.92 && Math.abs((p.x - a.x) * nx + (p.y - a.y) * ny) < TH / 2 + 4; });
      const bow = (blocked ? 0.34 * Math.min(len, 2 * PY) + 20 : 0) + twin * 26;
      const cx = (a.x + b.x) / 2 + nx * bow, cy = (a.y + b.y) / 2 + ny * bow;
      const [ex, ey] = border(bow ? cx : a.x, bow ? cy : a.y, b.x, b.y, 2);       // where the arrowhead's tip touches the tile
      const tdx = ex - (bow ? cx : a.x), tdy = ey - (bow ? cy : a.y), tl = Math.hypot(tdx, tdy), ux = tdx / tl, uy = tdy / tl;
      const mx = bow ? (a.x + 2 * cx + ex) / 4 : (border(b.x, b.y, a.x, a.y, 0)[0] + ex) / 2, my = bow ? (a.y + 2 * cy + ey) / 4 : (border(b.x, b.y, a.x, a.y, 0)[1] + ey) / 2;
      const flat = Math.abs(dy) < 1 && !bow, up = Math.abs(dx) < 1 && !bow;
      const lab = bow ? `x="${mx + nx * 13}" y="${my + ny * 13 + 4}" text-anchor="${nx < -0.3 ? 'end' : nx > 0.3 ? 'start' : 'middle'}"`   // outside the bend, clear of the tile it goes round
        : flat ? `x="${mx}" y="${my - 11}" text-anchor="middle"` : up ? `x="${mx + 11}" y="${my + 4}"` : `x="${mx + 9}" y="${my - 6}"`;
      const pct = e.kind === 'limit' ? `&lt; ${E.fig(e.stated, 3)}%` : e.share > 0.99949 ? '' : E.percent(e.share);
      const pc = showQ && e.en ? (pct ? pct + ' · ' : '') + qText(e.en) : pct;
      parts.push(`<g class="edge" data-e="${k}" data-ax="${a.x}" data-ay="${a.y}" data-cx="${cx}" data-cy="${cy}" data-ex="${ex}" data-ey="${ey}" data-ux="${ux}" data-uy="${uy}" data-bow="${bow ? 1 : 0}" style="--d:${net.nodes[e.from].depth}">` +
        `<title>${esc(net.nodes[e.from].st.name)} → ${esc(net.nodes[e.to].st.name)}, ${esc(E.modeText(e.code))}, ${e.kind === 'limit' ? 'less than ' + E.fig(e.stated, 3) + '%' : E.percent(e.share)}${e.en ? ', Q ' + qText(e.en) + ' keV' : ''}</title>` +
        `<path class="line" stroke="${COL[fam.main]}"/>${fam.after ? `<path class="core" stroke="${COL[fam.after]}"/>` : ''}<path class="head" fill="${COL[fam.main]}"/></g>`);
      if (pc) labels.push(`<text class="pct" data-l="${k}" ${lab}>${pc}</text>`);
    }
    // tiles
    net.nodes.forEach((nd, k) => {
      if (!P[k]) return;
      const u = nd.u, st = nd.st, p = P[k], end = nd.lambda === 0, more = net.edges.filter(e => e.from === k && !edgeIn(e)).length;
      const hl = nd.kind === 'stable' ? 'stable' : nd.kind === 'nodecay' ? 'no decay listed' : st.lt === null ? 'half-life not given' : E.timeShort(st.lt);
      const out = net.edges.filter(e => e.from === k && e.to < 0 && edgeIn(e) && e.kind !== 'limit');
      const badge = (type, i) => { const f = type === 'fission'; return `<g class="badge" data-b="${k}:${type}" transform="translate(${f ? TW / 2 + 1 : -TW / 2 - 1},${TH / 2 + 1})"><title>${f ? 'fission' : 'a branch whose product NuDat does not give'}</title><circle r="10.5" fill="${f ? COL.fission : COL.other}"/><text y="3.2">${f ? 'SF' : '?'}</text></g>`; };
      parts.push(`<g class="tile ${nd.kind}${k === 0 ? ' start' : ''}" data-n="${k}" transform="translate(${p.x},${p.y})" style="--d:${nd.depth}" tabindex="0" role="button" aria-label="${esc(st.name)}, ${esc(hl)}">` +
        `<rect class="box" x="${-TW / 2}" y="${-TH / 2}" width="${TW}" height="${TH}"/><rect class="lvl" x="${-TW / 2 + 1}" width="${TW - 2}" y="${TH / 2 - 1}" height="0"/>` +
        `<text class="nm" y="${end ? -6 : -1}">${u.z === 0 ? esc(u.name) : `<tspan class="a" dy="-7">${u.a}${st.m}</tspan><tspan dy="7">${esc(u.sym)}</tspan>`}</text>` +
        `<text class="hl" y="${end ? 8 : 16}">${esc(hl)}</text>${end ? `<text class="yl" y="21"></text>` : ''}` +
        (out.some(e => e.end === 'fission') ? badge('fission') : '') + (out.some(e => e.end === 'unknown') ? badge('unknown') : '') +
        (more ? `<text class="more" x="${TW / 2 + 4}" y="${-TH / 2 + 9}"><title>${more} rarer branch${more > 1 ? 'es' : ''} not drawn: watch more atoms</title>+${more}</text>` : '') + `</g>`);
    });
    const svg = $('#net'); svg.innerHTML = parts.join('') + labels.join('');   // percentages last, so no tile covers one
    svg.classList.toggle('fresh', fresh && !still); if (fresh && !still) setTimeout(() => svg.classList.remove('fresh'), 2600);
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
    readouts(); ledger();
  }

  function readouts() {
    const n = N();
    $('#atoms-out').innerHTML = n === Infinity ? 'every route, as shares' : `10${E.sup(atomsExp)} atoms${atomsExp ? `, about ${E.massText(n, net.start.u.a)}` : ''}`.replace(/^10⁰ atoms/, '1 atom');
    $('#time-out').textContent = tLog === Infinity ? 'in the end' : `after ${E.timeShort(tLog, 2)}`;
    $('#atoms').setAttribute('aria-valuetext', $('#atoms-out').textContent); $('#time').setAttribute('aria-valuetext', $('#time-out').textContent);
  }

  const qText = en => !en ? '' : (en.approx ? '≈ ' : '') + E.keV(en.q);
  const branchText = e => e.kind === 'limit' ? `&lt; ${E.fig(e.stated, 3)}%` : E.percent(e.share) + (e.kind === 'rest' ? ' (rest)' : e.kind === 'notgiven' ? ' (not given)' : '');
  const modeCell = code => `<b style="color:${COL[E.family(code).main]}">■</b> ${code === '?' ? '' : esc(E.modeText(code))}`;
  function ledger() {
    if (sel !== null) return nodeLedger(sel);
    const n = N(), unit = n === Infinity ? 'share of the starting atoms' : 'expected number of atoms';
    const hereRows = net.nodes.map((nd, k) => ({ nd, k, x: ev.here[k] })).filter(r => r.x > 0 && seen(r.x)).sort((a, b) => b.x - a.x);
    const lostBy = type => net.edges.reduce((s, e) => s + (e.to < 0 && e.end === type ? e.share * ev.gone[e.from] : 0), 0);
    const extra = [['fission', 'fission fragments'], ['unknown', 'products NuDat does not give']].map(([t, label]) => ({ label, x: lostBy(t) })).filter(r => r.x > 0 && seen(r.x));
    const rates = n !== Infinity && tLog !== Infinity, rate = r => r.nd.lambda === 0 ? '' : E.count(n * r.x * r.nd.lambda);
    const edges = net.edges.map((e, k) => ({ e, k, f: e.share * ev.gone[e.from] })).sort((a, b) => b.f - a.f || b.e.flow - a.e.flow);
    const shown = edges.filter(r => seen(r.f) && r.e.kind !== 'limit'), hidden = edges.length - shown.length, out = net.edges.filter(e => !edgeIn(e)).length;
    const stepName = e => `${nameHTML(net.nodes[e.from].st)} → ${e.to >= 0 ? nameHTML(net.nodes[e.to].st) : e.end === 'fission' ? 'fragments' : '?'}`;
    // what one starting atom has given off so far: decays by kind, and the sum of their Q
    const tally = { alpha: 0, beta: 0, ec: 0 }; let mev = 0, noQ = 0;
    for (const r of edges) { const f = E.family(r.e.code).main; if (f in tally) tally[f] += r.f; if (r.e.en) mev += r.f * r.e.en.q / 1000; else noQ += r.f; }
    // the gamma rays of everything that has decayed so far, strongest first
    const gl = E.chainLines(net, ev.gone), glShown = gl.filter(l => seen(l.x)).slice(0, 14);
    const gammaTable = linesState !== 'ready' ? (linesState === 'loading' ? '<h2>γ rays</h2><p class="note">Loading the γ rays…</p>' : '') : !gl.length ? '' : `<h2>γ rays ${tLog === Infinity ? '' : 'so far'} <span>strongest first</span></h2>
       <table><thead><tr><th class="r">keV</th><th>after</th><th class="r">${n === Infinity ? 'per 100 atoms' : 'photons'}</th></tr></thead><tbody>
       ${glShown.map(l => `<tr data-n="${l.from}"><td class="r">${l.e}</td><td>${nameHTML(net.nodes[l.from].st)} ${modeCell(l.code)}</td><td class="r">${n === Infinity ? E.fig(l.x * 100, 4) : E.count(n * l.x)}</td></tr>`).join('')}
       </tbody></table>
       <p class="note">${gl.length > glShown.length ? `${gl.length - glShown.length} weaker lines are in Copy table. ` : ''}From the ENSDF decay datasets; once the chain is in step with its parent this is also the yield per decay of the parent.${gl.relative ? ` ${gl.relative} decay${gl.relative > 1 ? 's have' : ' has'} only relative intensities in ENSDF and ${gl.relative > 1 ? 'are' : 'is'} not counted.` : ''}</p>`;
    const given = [['alpha', 'α'], ['beta', 'β⁻'], ['ec', 'ε or β⁺']].filter(x => tally[x[0]] > 5e-5).map(x => `${E.fig(tally[x[0]], 4)} ${x[1]}`);
    $('#ledger').innerHTML =
      `<h2>Where the atoms are <span>${tLog === Infinity ? 'in the end' : 'after ' + E.timeShort(tLog, 2)}</span></h2>
       <table><thead><tr><th>nuclide</th><th class="r">${n === Infinity ? 'share' : 'atoms'}</th>${rates ? '<th class="r">decays per s</th>' : ''}</tr></thead><tbody>
       ${hereRows.map(r => `<tr data-n="${r.k}"><td>${nameHTML(r.nd.st)}${r.nd.kind === 'stable' ? ' <i>stable</i>' : r.nd.kind === 'nodecay' ? ' <i>no decay listed</i>' : ''}</td><td class="r">${amount(r.x)}</td>${rates ? `<td class="r">${rate(r)}</td>` : ''}</tr>`).join('')}
       ${extra.map(r => `<tr><td><i>${r.label}</i></td><td class="r">${amount(r.x)}</td>${rates ? '<td></td>' : ''}</tr>`).join('')}
       </tbody></table>
       <h2>Decays ${tLog === Infinity ? '' : 'so far'} <span>most frequent first</span></h2>
       <table><thead><tr><th>step</th><th>mode</th><th class="r">branch</th><th class="r">Q, keV</th><th class="r">${n === Infinity ? 'of all' : 'decays'}</th></tr></thead><tbody>
       ${shown.map(r => `<tr data-e="${r.k}"><td>${stepName(r.e)}</td><td>${modeCell(r.e.code)}</td><td class="r">${branchText(r.e)}</td><td class="r">${qText(r.e.en)}</td><td class="r">${amount(r.f)}</td></tr>`).join('')}
       </tbody></table>
       ${gammaTable}
       <p class="note"><b>Per starting atom${tLog === Infinity ? '' : ', so far'}:</b> ${given.length ? given.join(', ') + ' decays; ' : ''}${mev < 0.01 ? E.count(mev) : E.fig(mev, 4)} MeV released (the sum of Q${noQ > 1e-12 ? ', fission and unlisted products not counted' : ''}).</p>
       ${hidden - out > 0 ? `<p class="note">${hidden - out} more drawn faint: ${n === Infinity ? 'only an upper limit is given, or nothing has gone that way yet' : 'not expected yet in this time'}.</p>` : ''}
       ${out ? `<p class="note">${out} rarer branch${out > 1 ? 'es are' : ' is'} left out (marked +): fewer than one decay expected. Watch more atoms to draw ${out > 1 ? 'them' : 'it'}.</p>` : ''}
       <p class="note">Q is the decay energy between the two states, from NuDat's masses (≈ where a mass is from systematics). Unit of the last column: ${unit}. The whole network has ${net.nodes.length} nuclides and ${net.edges.length} branches.</p>`;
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
    $('#ledger').innerHTML =
      (bs.length ? `<h2>Decays of ${nameHTML(st)}</h2>
       <table><thead><tr><th>to</th><th>mode</th><th class="r">share</th><th class="r">Q, keV</th>${anyAlpha ? '<th class="r">α, keV</th>' : ''}</tr></thead><tbody>
       ${bs.map(b => `<tr><td>${b.to ? nameHTML(b.to) : b.end === 'fission' ? 'fragments' : '?'}</td><td>${modeCell(b.code)}</td><td class="r">${branchText(b)}</td><td class="r">${qText(b.en)}</td>${anyAlpha ? `<td class="r">${b.en && b.en.alpha != null ? E.keV(b.en.alpha) : ''}</td>` : ''}</tr>`).join('')}
       </tbody></table>
       <p class="note">Q is the decay energy between the two states as they stand${anyAlpha ? '; the α column is what the α carries on that transition (Q less the recoil)' : ''}.${split ? ' Where one mode is listed twice, ENSDF says how many of those decays end in the isomer.' : ''}</p>` : `<h2>${nameHTML(st)} <span>${st.lt === E.STABLE ? 'is stable' : 'has no decay listed'}</span></h2>`) +
      (linesState === 'loading' ? '<p class="note">Loading its γ rays and α lines…</p>' : '') +
      lineTables + (lineTables ? `<p class="note">Lines are from the ENSDF decay datasets. A decay's γ rays are the prompt ones; what an isomer of the product emits later is listed under the isomer.</p>` : '') +
      `<h2>What decays into ${nameHTML(st)} <span>in all of NuDat</span></h2>` +
      (ps.length ? `<table><thead><tr><th>from</th><th>mode</th><th class="r">share</th><th class="r">Q, keV</th><th class="r">half-life</th></tr></thead><tbody>
       ${ps.map(r => `<tr data-go="${esc(r.from.name)}" tabindex="0"><td>${nameHTML(r.from)}</td><td>${modeCell(r.b.code)}</td><td class="r">${branchText(r.b)}</td><td class="r">${qText(r.b.en)}</td><td class="r">${r.from.lt === null ? '' : E.timeShort(r.from.lt)}</td></tr>`).join('')}
       </tbody></table><p class="note">Choose a row to start from that parent.</p>` : `<p class="note">Nothing in NuDat is listed as decaying into it.</p>`) +
      `<p class="note">Close the card for the whole network's numbers.</p>`;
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

  function card(k) {
    sel = k;
    document.querySelectorAll('#net .tile').forEach(g => g.classList.toggle('sel', +g.dataset.n === k));
    const box = $('#card'); if (k === null) { box.hidden = true; if (ev) ledger(); return; }
    const nd = net.nodes[k], st = nd.st, u = nd.u, sa = E.specificActivity(st);
    const rows = [['Half-life', nd.kind === 'stable' ? 'stable' : st.hl || 'not given in NuDat' + (nd.kind === 'instant' ? ' (treated as immediate)' : '')]];
    if (st.s) rows.push(['Isomer at', `${st.e} keV above the ground state`]);
    if (st.jp) rows.push(['Spin, parity', st.jp]);
    if (u.ab != null && !st.s) rows.push(['Abundance', u.ab + '%']);
    if (st.s) rows.push(['Ground state', u.lt === E.STABLE ? 'stable' : u.hl || 'half-life not given']);
    u.iso.forEach((s, i) => { if (i + 1 !== st.s) rows.push([`Isomer, ${s[0]} keV`, `${s[1]}${s[2] ? ', ' + s[2] : ''}${s[4] ? '' : ' (not followed)'}`]); });
    if (u.me != null) rows.push(['Mass excess', `${u.meSyst ? '≈ ' : ''}${E.keV(u.me + st.e)} keV`]);
    if (sa) rows.push(['Specific activity', `${E.count(sa)} Bq/g`]);
    const links = [u.z ? `<a href="../nuclide/${u.sym}-${u.a}">Its page, with every value</a>` : '',
      u.z && u.hasLevels ? `<a href="https://www.nndc.bnl.gov/nudat3/getdataset.jsp?nucleus=${u.a}${u.sym}&amp;unc=NDS" target="_blank" rel="noopener">NuDat levels and gammas</a>` : '',
      u.z && u.hasDecay ? `<a href="https://www.nndc.bnl.gov/nudat3/decaysearchdirect.jsp?nuc=${u.a}${u.sym}&amp;unc=NDS" target="_blank" rel="noopener">NuDat decay radiation</a>` : ''].join('');
    box.innerHTML = `<button type="button" class="x" aria-label="Close">×</button><h2>${nameHTML(st)}</h2><p class="zn">Z = ${u.z}, N = ${u.n}</p>
      <dl>${rows.map(r => `<dt>${esc(r[0])}</dt><dd>${esc(r[1])}</dd>`).join('')}</dl>
      <p class="acts">${k !== 0 && nd.kind !== 'stable' && nd.kind !== 'nodecay' ? `<button type="button" id="restart">Start from ${nameHTML(st)}</button>` : ''}${links}</p>
      ${u.z && !u.hasDecay && st.modes.length ? '<p class="none">NuDat has no decay-radiation dataset for this nuclide.</p>' : ''}`;
    box.hidden = false;
    box.querySelector('.x').addEventListener('click', () => card(null));
    const rs = box.querySelector('#restart'); if (rs) rs.addEventListener('click', () => start(st));
    ledger();
  }

  // ---- view: pan and zoom by moving the SVG's viewBox ----
  const svg = $('#net'); let vb = { x: 0, y: 0, w: 100, h: 100 };
  const setVB = () => svg.setAttribute('viewBox', `${vb.x} ${vb.y} ${vb.w} ${vb.h}`);
  function fit() {
    const r = svg.getBoundingClientRect(), pad = 16, k = Math.max(lay.w / Math.max(50, r.width - 2 * pad), lay.h / Math.max(50, r.height - 2 * pad), 0.62);
    vb = { w: r.width * k, h: r.height * k, x: lay.w / 2 - r.width * k / 2, y: Math.min(-pad * k, lay.h / 2 - r.height * k / 2) }; setVB();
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
        note.append('The γ rays and α lines could not be loaded: the site did not answer. ', again);
      }
      ledger();
    });
  }
  function start(u, keepHash) {
    net = E.network(u); sel = null; $('#card').hidden = true;
    const ls = net.nodes.filter(nd => nd.kind === 'unstable').map(nd => nd.st.lt);
    const time = $('#time'); time.min = Math.floor(Math.min(...ls)) - 2; time.max = Math.ceil(Math.max(...ls)) + 2.05; time.step = 0.05; time.value = time.max; tLog = Infinity;
    $('#q').value = u.name; $('#q').classList.remove('miss');
    draw(true); fit(); loadLines(); update(); legend();
    if (!keepHash) history.replaceState(null, '', '#' + u.name);
    document.title = `${u.name} decay chain`;
  }
  function legend() {
    const fams = new Set(), after = new Set();
    for (const e of net.edges) { const f = E.family(e.code); if (e.to >= 0 && edgeIn(e)) { fams.add(f.main); if (f.after) after.add(f.main + '+' + f.after); } }
    $('#legend').innerHTML = [...Object.keys(COL)].filter(f => fams.has(f)).map(f => `<li><svg viewBox="0 0 34 12" aria-hidden="true"><path d="M0 6H34" stroke="${COL[f]}" stroke-width="7"/></svg>${FAMILY[f]}</li>`).join('') +
      [...after].map(x => { const [m, a] = x.split('+'); return `<li><svg viewBox="0 0 34 12" aria-hidden="true"><path d="M0 6H34" stroke="${COL[m]}" stroke-width="8"/><path d="M0 6H34" stroke="${COL[a]}" stroke-width="2.6"/></svg>${FAMILY[m]}, then ${FAMILY[a] === 'α' ? 'an α' : FAMILY[a] === 'fission' ? 'fission' : 'a ' + FAMILY[a]}</li>`; }).join('');
  }
  function go(text) { const u = E.find(text); const ok = u && u.modes.length > 0; $('#q').classList.toggle('miss', !ok); $('#q-note').textContent = !u ? 'Not a nuclide, or an isomer that is followed, in NuDat.' : !ok ? (u.lt === E.STABLE ? `${u.name} is stable.` : `NuDat lists no decay for ${u.name}.`) : ''; if (ok) start(u); return ok; }
  $('#finder').addEventListener('submit', e => { e.preventDefault(); go($('#q').value); });
  // As a name is typed the site suggests nuclides (../static/suggest.js). Kept here: the states a network can start
  // from, a nuclide's isomers that are followed after its ground state, each with its half-life as this page has it.
  $('#finder').suggestions = items => items.flatMap(x => { const st = E.find(x.slug); return st ? st.u.states : []; }).filter(st => st.modes.length > 0).slice(0, 8)
    .map(st => ({ label: E.pretty(st), note: st.lt === null ? '' : E.timeShort(st.lt), pick: () => go(st.name) }));
  for (const name of ['238U', '232Th', '235U', '222Rn', '252Cf', '99Mo', '137Cs', '11Li', '177Tl']) {
    const b = document.createElement('button'); b.type = 'button'; b.innerHTML = nameHTML(E.find(name)); b.addEventListener('click', () => go(name)); $('#presets').append(b);
  }
  const relay = () => { draw(false); fit(); if (sel !== null && !nodeIn(sel)) sel = null, $('#card').hidden = true; update(); legend(); };
  $('#atoms').addEventListener('input', e => { atomsExp = +e.target.value; relay(); });
  $('#showq').addEventListener('change', e => { showQ = e.target.checked; draw(false); update(); });
  $('#time').addEventListener('input', e => { const v = +e.target.value; tLog = v > +e.target.max - 0.03 ? Infinity : v; update(); });
  $('#fit').addEventListener('click', fit);
  // ---- find ----
  const found = (head, rows, count, what) => {
    $('#find-out').innerHTML = count ? `<p class="note">${count > rows.length ? `The nearest ${rows.length} of ${count}` : count} ${count === 1 ? what.slice(0, -1) : what}, nearest first. Choose a row to open its network.</p><table><thead><tr>${head}</tr></thead><tbody>${rows.join('')}</tbody></table>` : '<p class="note">Nothing in NuDat matches.</p>';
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
      }, () => { if (mine === asked) $('#find-out').innerHTML = '<p class="note" role="alert">The lines could not be searched: the site did not answer. Find again to retry.</p>'; });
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
  addEventListener('resize', () => { if (net) fit(); });
  addEventListener('hashchange', () => { const u = E.find(decodeURIComponent(location.hash.slice(1))); if (u && u !== net.start && u.modes.length) start(u, true); });
  addEventListener('keydown', e => { if (e.key === 'Escape' && sel !== null && !$('#about').open) card(null); });

  $('#about-data').innerHTML = `Every number is from <a href="https://www.nndc.bnl.gov/nudat3/" target="_blank" rel="noopener">NuDat 3</a> (National Nuclear Data Center, Brookhaven National Laboratory): the file its chart of nuclides is drawn from, dated ${new Date(E.date + 'T12:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}.`;
  const first = E.find(decodeURIComponent(location.hash.slice(1)));
  start(first && first.modes.length ? first : E.find('238U'), true);
  window.__ewd = { E, get net() { return net; }, get ev() { return ev; }, start, card, setAtoms: v => { atomsExp = v; $('#atoms').value = v; relay(); }, setTime: v => { tLog = v; if (v !== Infinity) $('#time').value = v; update(); }, fit, ledgerText };
})();
