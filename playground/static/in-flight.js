// A particle's momentum and energies, its speed and how far it goes before it decays: one of five fixes the others.
// The particle's page has the mass (MeV) and the mean life (s) on the section; the numbers are worked out here, and
// tests/test_app.py checks them with node. The state is βγ, from which all others follow without loss at either end.
export const C = 299792458, UNITS = { eV: 1e-6, keV: 1e-3, MeV: 1, GeV: 1e3, TeV: 1e6 };
export const from = {                                                          // βγ from each; NaN where there is none
  p: (v, m) => v >= 0 ? v / m : NaN,
  T: (v, m) => v >= 0 ? Math.sqrt(v / m * (v / m + 2)) : NaN,
  E: (v, m) => v >= m ? Math.sqrt((v / m - 1) * (v / m + 1)) : NaN,
  gamma: (v) => v >= 1 ? Math.sqrt((v - 1) * (v + 1)) : NaN,
  beta: (v) => v >= 0 && v < 1 ? v / Math.sqrt((1 - v) * (1 + v)) : NaN,
};
export function at(x, m, life) {
  const gamma = Math.hypot(1, x);
  return { p: m * x, T: m * x * (x / (gamma + 1)), E: m * gamma, gamma, beta: x / gamma, far: life ? x * C * life : null, lab: life ? gamma * life : null, ctau: life ? C * life : null };
}
const fig = (x, n = 5) => String(Number(x.toPrecision(n)));
// 1 − β to three figures where β is that near to 1
const speed = (b) => 1 - b < 1e-3 && b < 1 ? b.toFixed(Math.min(15, Math.ceil(-Math.log10(1 - b)) + 2)).replace(/0+$/, '') : fig(b);
const SUP = (e) => [...String(e)].map((c) => '⁰¹²³⁴⁵⁶⁷⁸⁹'[c] ?? '⁻').join('');
export function inUnits(x, units, n = 5) {                                     // the largest unit it is at least one of; what is far below them all in the plain one
  if (!x) return `0 ${units[0][1]}`;
  const [size, unit] = units.find(([s]) => x >= s * (1 - 1e-9)) ?? units.at(-1), v = x / size;
  if (v >= 1e-3 && v < 1e5) return `${fig(v, n)} ${unit}`;
  const [y, plain] = v < 1 ? [x, units.find(([s]) => s === 1)[1]] : [v, unit], e = Math.floor(Math.log10(y)); return `${fig(y / 10 ** e, n)} × 10${SUP(e)} ${plain}`;
}
export const energy = (x) => inUnits(x, [[1e6, 'TeV'], [1e3, 'GeV'], [1, 'MeV'], [1e-3, 'keV'], [1e-6, 'eV']]);
const LENGTH = [[1e3, 'km'], [1, 'm'], [1e-2, 'cm'], [1e-3, 'mm'], [1e-6, 'µm'], [1e-9, 'nm'], [1e-12, 'pm'], [1e-15, 'fm']], TIME = [[1, 's'], [1e-3, 'ms'], [1e-6, 'µs'], [1e-9, 'ns'], [1e-12, 'ps'], [1e-15, 'fs']];
// "3 GeV", "3e3 MeV" or "3", which is in `unit`; in MeV
export function read(text, unit) {
  const m = /^\s*([\d.]+(?:e[+-]?\d+)?)\s*([kMGT]?eV)?(?:\/c²?)?\s*$/i.exec(text.replace(',', '.').replace('−', '-')); if (!m) return NaN;
  const named = m[2] && Object.keys(UNITS).find((u) => u.toLowerCase() === m[2].toLowerCase());
  return Number(m[1]) * (unit ? UNITS[named ?? unit] : 1);
}

const box = globalThis.document?.querySelector('.in-flight');
if (box) {
  const m = Number(box.dataset.mass), life = Number(box.dataset.life) || null, $ = (s) => box.querySelector(s);
  const fields = [...box.querySelectorAll('input[name]')], lever = $('input[type="range"]'), said = $('[role="status"]');
  const WHY = { p: 'A momentum is a number with a unit, such as 3 GeV.', T: 'An energy is a number with a unit, such as 3 GeV.', E: `The total energy is at least the mass, ${energy(m)}.`, gamma: 'γ is at least 1.', beta: 'v/c is at least 0 and less than 1.' };
  const write = { p: energy, T: energy, E: energy, gamma: (v) => fig(v), beta: speed };
  let x = 1;
  function show(kept) {
    const s = at(x, m, life);
    for (const f of fields) if (f !== kept) { f.value = write[f.name](s[f.name]); f.removeAttribute('aria-invalid'); }
    if (kept !== lever) lever.value = Math.log10(Math.max(1e-3, x));
    said.textContent = '';
    if (life) { $('[data-far]').textContent = inUnits(s.far, LENGTH, 4); $('[data-lab]').textContent = inUnits(s.lab, TIME, 4); }
  }
  function take(f) {
    const unit = ['p', 'T', 'E'].includes(f.name) ? f.dataset.unit : null, v = from[f.name](read(f.value, unit), m);
    if (!Number.isFinite(v)) { f.setAttribute('aria-invalid', 'true'); said.textContent = WHY[f.name]; return; }
    x = v; show(); for (const g of fields) g.dataset.unit = g.value.split(' ').at(-1);
  }
  for (const f of fields) f.addEventListener('change', () => take(f));
  lever.addEventListener('input', () => { x = 10 ** Number(lever.value); show(lever); for (const g of fields) g.dataset.unit = g.value.split(' ').at(-1); });
  if (life) $('[data-ctau]').textContent = inUnits(C * life, LENGTH, 4);
  x = 10 ** Math.ceil(Math.log10(m / 1e3)) * 1e3 / m; if (m < 1e3) x = 1e3 / m;         // to begin with: 1, 10, 100 GeV, the first above the mass
  show(); for (const g of fields) g.dataset.unit = g.value.split(' ').at(-1);
  box.hidden = false; for (const e of document.querySelectorAll('[data-in-flight]')) e.hidden = false;
}
