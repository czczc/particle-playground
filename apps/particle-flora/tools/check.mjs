// Checks on the table and on what the page works out from it.  node tools/check.mjs
// The table comes from the site's API, as it does on the page, so the site has to be running:
//   uv run uvicorn playground.app:app          (in the repository's folder; this script asks http://127.0.0.1:8000)
//   PLAYGROUND=http://127.0.0.1:8765 node tools/check.mjs          for a site somewhere else
// `uv run pytest` starts one of its own for this.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const dir = fileURLToPath(new URL('..', import.meta.url));
globalThis.window = globalThis;
const SITE = (process.env.PLAYGROUND || 'http://127.0.0.1:8000').replace(/\/$/, '');
try { const answer = await fetch(SITE + '/api/particle-flora/table'); if (!answer.ok) throw new Error(answer.status + ' from ' + answer.url); globalThis.PDG_TABLE = await answer.json(); }
catch (e) { console.log(`FAIL the site at ${SITE} did not give what was asked for (${e.cause?.code || e.message}): start it, or name it in PLAYGROUND`); process.exit(1); }
vm.runInThisContext(readFileSync(dir + 'core.js', 'utf8'), { filename: 'core.js' });
const F = globalThis.FLORA;

const rows = [...F.P.values()];
const grown = rows.filter(p => p.live.length);
console.log('rows', rows.length, '| grown', grown.length, '| not grown', rows.length - grown.length);

// every daughter code has a name
let unnamed = 0;
for (const p of rows) for (const c of p.dec) for (const d of c.ds) if (!F.NAME.has(d)) unnamed++;
console.log('daughters without a name:', unnamed);

// branching ratios add to one
const off = grown.filter(p => Math.abs(p.live.reduce((s, c) => s + c.br, 0) - 1) > 1e-3);
console.log('rows whose branching ratios do not add to 1:', off.map(p => p.name + ' ' + p.live.reduce((s, c) => s + c.br, 0).toFixed(4)).join(', ') || 'none');

// charge of the harvest equals the charge of the parent, where no generator code (81, 82) is in the chain
// a diquark is not in the list: its charge is that of the two quarks in its code, in thirds
const thirds = a => [0, -1, 2, -1, 2, -1][Math.floor(a / 1000)] + [0, -1, 2, -1, 2, -1][Math.floor(a / 100) % 10];
const q = c => { const a = Math.abs(c), p = F.P.get(a); return (c < 0 && F.NAME.has(c) ? -1 : 1) * (p ? p.q : thirds(a)); };
let bad = [], skipped = 0;
for (const p of grown) {
  const h = F.harvest(p.pdg);
  if ([...h.keys()].some(k => Math.abs(k) === 81 || Math.abs(k) === 82)) { skipped++; continue; }
  let sum = 0, norm = p.live.reduce((s, c) => s + c.br, 0);
  for (const [k, v] of h) sum += q(k) * v;
  if (Math.abs(sum - p.q * norm) > 2e-3) bad.push(`${p.name} q=${p.q} harvest=${sum.toFixed(3)}`);
}
console.log('charge check: skipped', skipped, 'with generator flavours; mismatches:', bad.length, bad.slice(0, 12).join(' | '));

// a few harvests to read
const show = code => console.log(F.NAME.get(code).padEnd(8), [...F.harvest(code)].sort((a, b) => b[1] - a[1]).map(([k, v]) => F.NAME.get(k) + ' ' + v.toFixed(4)).join(', '));
[13, 211, 321, 130, 310, 111, 15, 3122, 23].forEach(show);

// names
const all = [...F.NAME.keys()];
const html = c => F.nameHTML(c).replace(/<span class="bar">(.*?)<\/span>/g, '$1̅').replace(/<sup>(.*?)<\/sup>/g, '^$1').replace(/<sub>(.*?)<\/sub>/g, '_$1').replace(/<[^>]+>/g, '');
console.log(all.map(c => F.NAME.get(c) + ' → ' + html(c)).join('   '));

// kinematics round trip
const m = F.P.get(211).m, y = F.rapidity(m, 'mom', 1);
console.log('pi+ at p = 1 GeV:', F.kin(m, y), 'ctau (m)', F.HBARC / F.P.get(211).w, 'flight (m)', Math.sinh(y) * F.HBARC / F.P.get(211).w);
for (const f of ['v', 'gamma', 'mom', 'E', 'KE']) console.log(f, Math.abs(F.rapidity(m, f, F.kin(m, y)[f]) - y) < 1e-9);

// the PDG's numbers: read back from the printed text, independently of how bake.py got them
const read = s => { const t = s.replace(/−/g, '-'), k = /× 10([⁻⁰¹²³⁴⁵⁶⁷⁸⁹]+)/.exec(t), e = k ? +[...k[1]].map(c => '⁻⁰¹²³⁴⁵⁶⁷⁸⁹'.indexOf(c)).map(i => i ? i - 1 : '-').join('') : 0; return parseFloat(t.replace(/^[(<>~\s]+/, '')) * 10 ** e * (/%\s*$/.test(t) ? 0.01 : 1); };
const unit = { eV: 1e-9, keV: 1e-6, MeV: 1e-3, GeV: 1 }, HB = 6.582119569e-25, wrong = [], odd = [], heavy = [];
let nm = 0, nw = 0, nb = 0;
for (const p of rows) {
  const s = p.src; if (!s.m) continue;
  const u = x => unit[x.trim().split(' ').pop()];
  if (!/ to /.test(s.m)) { nm++; if (Math.abs(read(s.m) * u(s.m) / p.m - 1) > 1e-9) wrong.push(p.name + ' mass'); }
  if (s.w && !/ to /.test(s.w) && !/[<>]/.test(s.w)) { nw++; const w = s.k === 'T' ? HB / read(s.w) : read(s.w) * u(s.w); if (Math.abs(w / p.w - 1) > 1e-4) wrong.push(p.name + ' width ' + w + ' ' + p.w); }
  for (const c of p.live) {
    if (F.fromPDG(c) && !c.src[2]) { nb++; const r = c.br / read(c.src[1]); if (Math.abs(r - 1) > 0.03) odd.push(`${p.name} ${c.ds.map(d => F.NAME.get(d)).join(' ')} ${c.br} for ${c.src[1]}`); }
    if (c.ds.every(d => F.P.has(Math.abs(d)))) { const m = c.ds.reduce((a, d) => a + F.P.get(Math.abs(d)).m, 0), room = c.ds.reduce((a, d) => a + F.P.get(Math.abs(d)).w, p.w); if (m > p.m + 2 * room) heavy.push(`${p.name} → ${c.ds.map(d => F.NAME.get(d)).join(' ')}`); }
  }
}
console.log('PDG masses', nm, 'widths', nw, 'channels', nb, 'read back; wrong:', wrong.join(', ') || 'none');
console.log('channels drawn more than 3% from the printed value (their row did not add to 1):', odd.join(' | ') || 'none');
console.log('channels heavier than their parent by more than twice the widths:', heavy.join(' | ') || 'none');
