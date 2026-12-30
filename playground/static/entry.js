// The figure at the head of a nuclide's or a particle's page, from the JSON the page carries (#drawn), and the order of
// a particle's decay modes. What is drawn is chosen on the server (playground/scheme.py); this gives it its places.
const text = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const RAISED = { 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹', '+': '⁺', '-': '⁻', '−': '⁻', '±': '±' };
const raise = (s) => [...s].map((c) => RAISED[c] ?? c).join('');
const isotope = (name) => name.replace(/^\d+/, raise);                          // 137Cs is ¹³⁷Cs, for text in a drawing
const parity = (s) => text(s).replace(/([\d)])([+-])/g, (m, a, b) => a + raise(b));
const html = (name) => name.replace(/^(\d+)/, '<sup>$1</sup>');
const brief = (s) => s.replace('from systematics', 'syst.').replace('calculated', 'calc.').replace(/^0\.0+$/, '0');
const short = (energy) => text(brief(energy));
const wide = (...words) => 7.7 * Math.max(0, ...words.map((s) => s.length));     // about how wide the longest of these is
const room = (levels) => 14 + wide(...levels.map((l) => l.spin_parity));

const figure = document.querySelector('.figure'), drawing = figure?.querySelector('.drawing'), caption = figure?.querySelector('figcaption');
const X = figure && JSON.parse(document.querySelector('#drawn').textContent);

// Heights moved apart until no two are nearer than the gap, each as near to its own as that allows.
function apart(ys, gap, low, high) {
  const order = ys.map((_, k) => k).sort((a, b) => ys[a] - ys[b]), out = [...ys];
  gap = Math.min(gap, (high - low) / Math.max(1, ys.length - 1));
  for (let round = 0; round < 80; round++) {
    for (let k = 1; k < order.length; k++) {
      const push = gap - (out[order[k]] - out[order[k - 1]]);
      if (push > 0) { out[order[k]] += push / 2; out[order[k - 1]] -= push / 2; }
    }
    for (const k of order) out[k] = Math.max(low, Math.min(high, out[k]));
  }
  for (let k = order.length - 2; k >= 0; k--) out[order[k]] = Math.min(out[order[k]], out[order[k + 1]] - gap);
  return out;
}
const width = (often) => often ? Math.max(1.2, Math.min(7, 1.5 + 1.6 * Math.max(0, Math.log10(often) + 1.5))) : 1.2;
const head = (id, name) => `<marker id="${id}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="14" markerHeight="14" markerUnits="userSpaceOnUse" orient="auto"><path d="M0 0L10 5L0 10z" fill="var(${name})"/></marker>`;
const rule = (x1, x2, y, thick) => `<path d="M${x1} ${y}H${x2}" stroke="var(--ink)" stroke-width="${thick}"/>`;
const count = (n, one, many) => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;

// Gamma rays from level to level, those from low levels first; their energies stand upright where they would touch.
function rays(gammas, y, from, to, mirror, unit) {
  const list = [...gammas].sort((p, q) => p.from - q.from || q.to - p.to), step = Math.min(150, (to - from) / list.length), upright = step < 140;
  return list.map((g, i) => {
    const x = mirror(from + step * (i + 0.5)), w = width(g.often), at = x + 4 + w / 2;
    const often = g.intensity ? `${text(g.intensity)}${unit}` : '', lost = g.electrons ? `e⁻ ${text(g.electrons)}${unit}` : '';
    const long = 8 * (g.energy.length + (often ? often.length + 1 : 0) + (lost ? lost.length + 1 : 0));
    const kind = g.kind && wide(`${often} ${g.kind}`) < step - 20 ? ` ${text(g.kind)}` : '', low = y[g.from] + 53 < y[g.to] - 6;     // room for a third line
    const top = Math.max(4, Math.min(y[g.from] + 9, Math.max(...y) - long - 4));                 // not down past the lowest level
    const label = upright ? `<text class="ray" transform="translate(${at} ${top}) rotate(90)" dy="-3">${short(g.energy)}${often ? `<tspan class="small" dx="7">${often}</tspan>` : ''}${lost ? `<tspan class="lost" dx="7">${lost}</tspan>` : ''}</text>`
      : `<text class="ray" x="${at}" y="${y[g.from] + 21}">${short(g.energy)}</text>${often ? `<text class="small" x="${at}" y="${y[g.from] + 37}">${lost ? 'γ ' : ''}${often}${kind}${lost && !low ? `<tspan class="lost" dx="7">${lost}</tspan>` : ''}</text>` : ''}${lost && (low || !often) ? `<text class="lost" x="${at}" y="${y[g.from] + (often ? 53 : 37)}">${lost}</text>` : ''}`;
    return `<path d="M${x} ${y[g.from]}V${y[g.to] - 2}" stroke="var(--gamma)" stroke-width="${w}" marker-end="url(#ray)"/>${label}`;
  }).join('');
}

// A decay: the parent on one side (left for β⁻, right for what lowers Z), the product's levels, what feeds them, their γ rays.
function decay(d, w, h) {
  const s = d.scheme, L = s.levels, right = d.mode !== 'β⁻', top = 54, bottom = h - 46, highest = Math.max(...L.map((l) => l.e));
  const own = !s.q || highest > s.q || highest < s.q * 0.2;                     // too low to tell apart on the scale of Q, or none
  const y = apart(L.map((l) => own ? bottom - l.e / (highest || 1) * (bottom - top - 150) : bottom - l.e / s.q * (bottom - top - 24)), 42, top + 64, bottom);
  const into = new Map();                                                       // one arrow a level: the strongest branch to it
  for (const b of s.branches) if (!into.has(b.to) || (b.often ?? 0) > (into.get(b.to).often ?? 0)) into.set(b.to, b);
  const fed = (b) => `${b.what}${b.energy ? ` ${b.energy}` : ''}${b.intensity ? `  ${b.intensity} %` : ''}`;
  const M = (x) => right ? w - x : x, start = right ? 'end' : 'start', end = right ? 'start' : 'end';
  const parent = Math.max(150, w * 0.2), bus = parent + 20, x0 = bus + Math.max(100, w * 0.12, 24 + wide(...[...into.values()].map(fed))), x1 = w - 14 - Math.max(100, wide(...L.flatMap((l) => [brief(l.energy), l.half_life])));
  let out = `${rule(M(6), M(parent), top, 5)}<text class="name" x="${M(8)}" y="${top - 14}" text-anchor="${start}">${isotope(X.nuclide)}</text>
    <text x="${M(parent)}" y="${top - 14}" text-anchor="${end}">${parity(d.spin_parity)}</text>
    <text x="${M(8)}" y="${top + 24}" text-anchor="${start}">${text(d.half_life)}</text>`;
  const more = [parseFloat(d.parent_energy) ? `from ${short(d.parent_energy)} keV` : '', d.q ? `Q = ${short(d.q)} keV` : ''].filter(Boolean);
  out += more.map((t, i) => `<text class="small" x="${M(8)}" y="${top + 44 + 18 * i}" text-anchor="${start}">${t}</text>`).join('');
  if (into.size) out += `<path d="M${M(parent)} ${top}H${M(bus)}V${Math.max(...[...into.keys()].map((k) => y[k])) - 24}" fill="none" stroke="var(--feed)" stroke-width="2"/>`;
  L.forEach((l, i) => {
    out += `${rule(M(x0), M(x1), y[i], i ? 2.5 : 5)}<text x="${M(x0 + 4)}" y="${y[i] - 7}" text-anchor="${start}">${parity(l.spin_parity)}</text><text x="${M(x1 + 8)}" y="${y[i] + 5}" text-anchor="${start}">${short(l.energy)}</text>`;
    if (l.half_life && l.half_life !== 'stable') out += `<text class="small" x="${M(x1 + 8)}" y="${y[i] + 21}" text-anchor="${start}">${text(l.half_life)}</text>`;
  });
  for (const [k, b] of into) {
    out += `<path d="M${M(bus)} ${y[k] - 24}L${M(x0 - 6)} ${y[k]}" stroke="var(--feed)" stroke-width="${width(b.limit ? 0 : b.often)}" ${b.doubtful ? 'stroke-dasharray="4 3"' : ''} marker-end="url(#feed)"/>
      <text class="feed" x="${M(bus + 13)}" y="${y[k] - 30}" text-anchor="${start}">${text(b.what)}${b.energy ? ` ${short(b.energy)}` : ''}${b.intensity ? `<tspan class="small" dx="7">${text(b.intensity)} %</tspan>` : ''}</text>`;
  }
  if (s.gammas.length) out += rays(s.gammas, y, x0 + Math.max(64, room(L)), x1 - 16, M, s.relative ? '' : ' %');
  if (d.product) out += `<a href="${X.root}/nuclide/${d.product.slug}"><text class="name" x="${M((x0 + x1) / 2)}" y="${bottom + 34}" text-anchor="middle">${isotope(d.product.name)}</text></a>`;
  const shown = [...into.values()].filter((b) => b.energy), plus = shown.some((b) => b.what.includes('β⁺'));
  const energies = !shown.length ? '' : shown[0].what === 'α' ? ' α energies are kinetic.' : shown[0].what === 'β⁻' ? ' β⁻ energies are endpoints, Q less the level.' : ` ε energies are Q less the level${plus ? ', and β⁺ endpoints are 1022 keV lower' : ''}.`;
  const lost = s.gammas.some((g) => g.electrons) ? ' e⁻ marks conversion electrons, emitted instead of γ rays.' : '';
  const left = [s.n_levels > L.length ? `${L.length} of ${s.n_levels} levels` : '', s.n_gammas > s.gammas.length ? `${s.gammas.length ? s.gammas.length : 'none'} of ${count(s.n_gammas, 'γ ray', 'γ rays')}` : ''].filter(Boolean).join(' and ');
  return [out, `The ${d.mode} decay of ${html(X.nuclide)} from the ENSDF dataset “${text(d.dsid)}”. Intensities are per 100 decays by this mode and energies are in keV.${energies}${lost}${s.relative && s.gammas.length ? ' γ-ray intensities are relative to the strongest (100).' : ''}
    ${left ? `Showing ${left}. ` : ''}${L.length > 1 ? `Levels are ${own ? 'on their own scale' : 'to scale with Q'}. Close levels are moved apart. Wider arrows are more frequent.` : ''}`];
}

// Levels of one nuclide: what an isomer goes down through, or the lowest adopted levels.
function ladder(s, name, w, h, isomer, words) {
  const L = s.levels, top = 40, bottom = h - 46, highest = Math.max(...L.map((l) => l.e)) || 1, x0 = Math.max(64, room(L) + 8), x1 = w - 24 - wide(...L.map((l) => `${brief(l.energy)}  ${l.half_life}`));
  const y = apart(L.map((l) => bottom - l.e / highest * (bottom - top)), 34, top, bottom);
  let out = L.map((l, i) => `${rule(x0, x1, y[i], i && i !== isomer ? 2.5 : 5)}<text x="${x0 - 10}" y="${y[i] + 5}" text-anchor="end">${parity(l.spin_parity)}</text>
    <text x="${x1 + 10}" y="${y[i] + 5}">${short(l.energy)}<tspan class="small" dx="8">${text(l.half_life)}</tspan></text>`).join('');
  if (s.gammas.length) out += rays(s.gammas.map((g) => isomer == null ? { ...g, often: 1, intensity: '', electrons: '' } : g), y, x0 + 6, x1 - 8, (x) => x, s.relative ? '' : ' %');
  return [`${out}<text class="name" x="${(x0 + x1) / 2}" y="${bottom + 34}" text-anchor="middle">${isotope(name)}</text>`, words];
}

// No scheme in ENSDF: the decays NuDat names, each to its product.
function ways(state, w, h) {
  const list = state.decay_modes.slice(0, 6), top = 70, x0 = w * 0.3, x1 = w * 0.62, room = Math.min(100, (h - top - 70) / list.length);
  let out = `${rule(w * 0.05, x0, top, 5)}<text class="name" x="${w * 0.05}" y="${top - 14}">${isotope(X.nuclide)}</text><text x="${x0}" y="${top - 14}" text-anchor="end">${parity(state.spin_parity ?? '')}</text><text x="${w * 0.05}" y="${top + 24}">${text(state.half_life)}</text>
    <path d="M${x0} ${top}H${x0 + 20}V${top + room * list.length - 24}" fill="none" stroke="var(--feed)" stroke-width="2"/>`;
  list.forEach((m, i) => {
    const y = top + room * (i + 1);
    out += `<path d="M${x0 + 20} ${y - 24}L${x1 - 6} ${y}" stroke="var(--feed)" stroke-width="2.5" ${m.observed ? '' : 'stroke-dasharray="4 3"'} marker-end="url(#feed)"/><text class="feed" x="${x0 + 32}" y="${y - 30}">${text(m.label)}${m.share ? ` ${text(m.share)}` : ''}${m.observed ? '' : ' (predicted)'}</text>`;
    if (m.product && m.mode !== 'IT') out += `${rule(x1, w * 0.92, y, 5)}<a href="${X.root}/nuclide/${m.product.slug}"><text class="name" x="${x1 + 8}" y="${y - 10}">${isotope(m.product.name)}</text></a>`;
    else out += `<text x="${x1 + 4}" y="${y + 5}">${m.mode === 'IT' ? 'a lower state' : m.label.endsWith('SF') ? 'fission fragments' : 'a product not in NuDat'}</text>`;
  });
  return [out, `Decay modes of ${html(X.nuclide)} from NuDat 3. ENSDF has no decay scheme or levels for it.${state.decay_modes.length > list.length ? ` Showing ${list.length} of ${state.decay_modes.length} modes.` : ''}`];
}

// ---- a particle ----

const COLOURS = ['#0f7ea6', '#d1470c', '#5b8c2a', '#8a4fb0', '#c08a00', '#c23a6a', '#2b9c8c', '#6b7a86'];
const final = (i) => X.html[i].split('→').slice(1).join('→') || X.html[i];
const row = (i, x, y, w) => `<foreignObject x="${x}" y="${y - 14}" width="${Math.max(10, w - x)}" height="30"><div class="into"><b>${final(i)}</b> ${text(X.drawn.modes[i].value.replace('--', '–')).replace(/\+([\d.]+)-([\d.]+)/g, '<span class="ss"><sup>+$1</sup><sub>−$2</sub></span>')}</div></foreignObject>`;
const plain = (s) => { const e = document.createElement('span'); e.innerHTML = s.replace(/<sup>(.*?)<\/sup>/g, (m, t) => raise(t)); return e.textContent; };
const rest = () => X.n_modes > X.drawn.modes.length ? ` The page lists ${count(X.n_modes, 'mode', 'modes')} below.` : '';

// Ribbons as wide as the fractions, where the modes share out the decays.
function ribbons(w, h) {
  const { modes, total } = X.drawn, narrow = w < 600, x0 = narrow ? 70 : Math.max(120, w * 0.15), x1 = narrow ? w * 0.44 : w * 0.52, space = h - 40;
  const drawn = modes.reduce((s, m) => s + m.fraction, 0), all = Math.max(1, drawn), S = space * 0.86 / all;
  let a = 20 + (space - S * all) / 2, b = 20;
  const top = a, thick = modes.map((m) => Math.max(1.5, m.fraction * S)), need = thick.map((t) => Math.max(t, 24)), sum = need.reduce((s, v) => s + v, 0);
  const pack = Math.min(1, space / sum), gap = Math.min(40, Math.max(0, (space - sum) / Math.max(1, modes.length - 1)));
  const name = plain(X.name), size = Math.min(narrow ? 26 : 40, (x0 - 40) / Math.max(1, name.length) * 1.6), beside = size >= 15, middle = top + S * all / 2;
  let out = `<rect x="${x0 - 26}" y="${top}" width="26" height="${S * drawn}" fill="var(--ink)"/><text class="name" ${beside ? `x="${x0 - 36}" y="${middle + 8}" text-anchor="end" style="font-size: ${size}px"` : `transform="translate(${x0 - 36} ${middle}) rotate(-90)" text-anchor="middle"`}>${text(name)}</text>`;
  if (drawn < 0.985) out += `<rect x="${x0 - 26}" y="${top + S * drawn}" width="26" height="${S * (1 - drawn)}" fill="var(--rule)"/><text class="small" x="${x0 - 26}" y="${Math.min(h - 4, top + S + 17)}">${Math.round((1 - drawn) * 100)} % small or not measured</text>`;
  modes.forEach((m, i) => {
    const t = thick[i], c = b + need[i] * pack / 2, to = c - t / 2, mid = (x0 + x1) / 2;
    out += `<path d="M${x0} ${a}C${mid} ${a} ${mid} ${to} ${x1} ${to}V${to + t}C${mid} ${to + t} ${mid} ${a + t} ${x0} ${a + t}Z" fill="${COLOURS[i % 8]}" opacity="${t < 3 ? 1 : 0.86}"/>${row(i, x1 + 10, c, w)}`;
    a += m.fraction * S;
    b += need[i] * pack + gap;
  });
  return [out, `Decay modes of ${X.name} with a measured fraction of 0.05 % or more${modes.length === X.drawn.n ? '' : ` (the ${modes.length} largest)`}. Ribbon width shows the fraction.${rest()}`];
}

// Bars, where a fraction is a range or the modes overlap.
function bars(w, h) {
  const { modes, total, ranges } = X.drawn, narrow = w < 600, x0 = 8, x1 = narrow ? w * 0.4 : w * 0.5, room = Math.min(56, (h - 34) / modes.length);
  const at = (v) => x0 + Math.min(1, v) * (x1 - x0);
  let out = [0, 0.25, 0.5, 0.75, 1].map((v) => `<path d="M${at(v)} 24V${28 + room * modes.length}" stroke="var(--rule)"/>${narrow && v % 0.5 ? '' : `<text class="small" x="${at(v)}" y="16" text-anchor="${v ? 'middle' : 'start'}">${v * 100} %</text>`}`).join('');
  modes.forEach((m, i) => {
    const y = 30 + room * i, [a, b] = m.range ?? [m.fraction, m.fraction], t = Math.min(26, room * 0.62), c = COLOURS[0];
    out += `<rect x="${x0}" y="${y + (room - t) / 2}" width="${Math.max(1.5, at(a) - x0)}" height="${t}" fill="${c}"/>${m.range ? `<rect x="${at(a)}" y="${y + (room - t) / 2}" width="${at(b) - at(a)}" height="${t}" fill="${c}" opacity="0.4"/>` : ''}${row(i, x1 + 16, y + room / 2, w)}`;
  });
  return [out, `Decay modes of ${X.name} with a fraction${ranges ? ' or range' : ''} of 0.05 % or more${modes.length === X.drawn.n ? '' : ` (the ${modes.length} largest)`}.${ranges ? ' The pale part of a bar is the PDG’s range.' : ` They overlap, so they add up to ${Math.round(total * 100)} %.`}${rest()}`];
}

// ---- which figure, and when to draw it ----

let which = 0;
function draw() {
  const d = X.decays?.[which], s = d?.scheme ?? X.ladder, h = Math.max(300, drawing.clientHeight);
  // a scheme needs room for every γ ray: on a narrow screen it is wider than the screen, and scrolls
  const need = X.drawn ? 0 : !s ? 560 : (d && s.isomer == null ? 490 : 290) + room(s.levels) + 24 * s.gammas.length, w = Math.max(drawing.clientWidth, need);
  const [marks, words] = X.drawn ? (X.drawn.apart ? ribbons : bars)(w, h)
    : d ? d.scheme.isomer == null ? decay(d, w, h) : ladder(d.scheme, X.nuclide, w, h, d.scheme.isomer,
        `The internal transition of the ${short(d.parent_energy)} keV state of ${html(X.nuclide)}${d.half_life ? `, half-life ${text(d.half_life)}` : ''}, from the ENSDF dataset “${text(d.dsid)}”. Energies are in keV and γ-ray intensities are ${d.scheme.relative ? 'relative to the strongest (100)' : 'per 100 decays by this mode'}.${d.scheme.gammas.some((g) => g.electrons) ? ' e⁻ marks conversion electrons, emitted instead of γ rays.' : ''}${d.scheme.n_levels > d.scheme.levels.length ? ` Showing ${d.scheme.levels.length} of ${d.scheme.n_levels} levels.` : ''}`)
    : X.ladder ? ladder(X.ladder, X.nuclide, w, h, null,
        `${X.state?.stable ? '' : `ENSDF has no decay scheme for ${html(X.nuclide)}. `}${X.ladder.levels.length < X.ladder.n_levels ? `The lowest ${X.ladder.levels.length} of ${X.ladder.n_levels}` : `The ${X.ladder.levels.length}`} adopted levels${X.state?.stable ? ` of ${html(X.nuclide)}` : ''} in ENSDF and the γ rays between them. Energies are in keV. Close levels are moved apart.`)
    : ways(X.state, w, h);
  drawing.innerHTML = `<svg viewBox="0 0 ${w} ${h}" style="min-inline-size: ${need}px" role="img" aria-label="${X.drawn ? 'Decay modes' : 'Decay scheme'}"><defs>${head('feed', '--feed')}${head('ray', '--gamma')}</defs>${marks}</svg>`;
  caption.innerHTML = words;
}

if (figure) {
  figure.hidden = false;
  if (X.decays?.length > 1) {
    // first the decay of the ground state that is most frequent
    const score = (d) => (parseFloat(d.parent_energy) ? 0 : 1000) + (d.branching ?? 0) - (d.scheme.isomer == null ? 0 : 500);
    which = X.decays.reduce((best, d, i) => score(d) > score(X.decays[best]) ? i : best, 0);
    const choice = figure.querySelector('.which');
    choice.hidden = false;
    X.decays.forEach((d, i) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.innerHTML = `${text(d.mode)}${d.product && d.scheme.isomer == null ? ` to ${html(d.product.name)}` : ''}${parseFloat(d.parent_energy) ? ` from ${short(d.parent_energy)} keV` : ''}${d.branching && d.branching < 100 ? `, ${+d.branching.toPrecision(3)} %` : ''}`;
      b.setAttribute('aria-pressed', i === which);
      b.addEventListener('click', () => { which = i; [...choice.children].forEach((c, k) => c.setAttribute('aria-pressed', k === i)); draw(); });
      choice.append(b);
    });
  }
  let waiting;
  new ResizeObserver(() => { clearTimeout(waiting); waiting = setTimeout(draw, 60); }).observe(drawing);
  draw();
}

// ---- the list of a particle's modes: largest first, or in the Review's order ----

const order = document.querySelector('.order'), list = document.querySelector('.modes');
if (order && list) {
  const rows = [...list.querySelectorAll('[data-order]')], [bySize, listed] = order.children;
  order.hidden = rows.length < 2;
  const set = (review) => {
    list.append(...(review ? [...rows].sort((a, b) => a.dataset.order - b.dataset.order) : rows));
    list.classList.toggle('as-listed', review);
    bySize.setAttribute('aria-pressed', !review);
    listed.setAttribute('aria-pressed', review);
  };
  bySize.addEventListener('click', () => set(false));
  listed.addEventListener('click', () => set(true));
}
