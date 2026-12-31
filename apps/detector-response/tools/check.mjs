// node tools/check.mjs : checks core.js against numbers known without it. It asks a running site for the data:
//   PLAYGROUND=http://127.0.0.1:8765 node tools/check.mjs          (without it, port 8000); `uv run pytest` starts one.
import { createRequire } from 'node:module'; import { fileURLToPath } from 'node:url'; import path from 'node:path';
const need = createRequire(import.meta.url), apps = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const API = (process.env.PLAYGROUND || 'http://127.0.0.1:8000').replace(/\/$/, '') + '/api/';
const get = async p => { const r = await fetch(API + p); if (!r.ok) throw new Error(`${r.status} from ${r.url}`); return r.json(); };
let X;
try {
  const NIM = need(path.join(apps, 'neutron-in-matter/core.js'))(await get('neutron-in-matter/index'), p => get('neutron-in-matter/' + p));
  const SHIELD = need(path.join(apps, 'shielding/core.js'))(NIM, p => get('shielding/' + p));
  X = need(path.join(apps, 'detector-response/core.js'))(NIM, SHIELD, p => { const [what, name] = p.split(/\/(.*)/); return get((what === 'capture' ? 'capture-skyline/levels/' : `detector-response/${what}/`) + encodeURIComponent(name)); });
} catch (e) { console.log(`FAIL the site at ${API} did not give what was asked for (${e.cause?.code || e.message})`); process.exit(1); }
let bad = 0; const ok = (c, m) => { if (!c) bad++; console.log(c ? 'ok  ' : 'FAIL', m); };
const R = X.mulberry(11), det = (id, more) => X.detector({ ...X.DETECTORS.find(d => d.id === id), ...more }), mean = a => a.reduce((s, v) => s + v, 0) / a.length;

// 1. decays: the mean energies per decay of ENDF/B-VIII.1's decay library (keV: electrons, photons), which the engine does not use
for (const [name, light, em] of [['60Co', 96.8, 2503.9], ['208Tl', 596, 3381], ['214Bi', 660, 1476], ['39Ar', 218.8, 0], ['131I', 192, 382], ['24Na', 555, 4121], ['22Na', 195, 2193], ['42K', 1431, 279], ['90Y', 933, 0]]) {
  const s = await X.source(name); s.nodes[0].modes.forEach(m => { m.to = {}; });
  let l = 0, g = 0; const n = 20000;
  for (let i = 0; i < n; i++) X.decay(s, R, (kind, E) => { if (kind === 'gamma') g += E; else if (kind === 'pair') g += 2 * E; else l += E; });
  l *= 1e3 / n; g *= 1e3 / n;
  ok(Math.abs(l - light) < Math.max(12, 0.03 * light) && Math.abs(g - em) < Math.max(8, 0.02 * em), `${name}: ${l.toFixed(0)} keV of electrons and ${g.toFixed(0)} keV of photons a decay (ENDF ${light}, ${em})`);
}
// 2. what is seen together: all of a decay in a tank nothing leaves
{ const g = await det('ls', { d: 2000, h: 2000 });
  const one = (src, n) => { const out = []; for (let i = 0; i < n; i++) out.push(X.signals(X.history(g, src, true, R), 1e-6)); return out.filter(q => q.length); };      // one at the very wall may not be seen
  const co = one(await X.source('60Co'), 3000).map(s => s[0].e), full = co.filter(e => e > 2.505).length / co.length;
  ok(full > 0.9 && full < 0.97 && Math.max(...co) < 2.823, `60Co in a 20 m tank: ${(100 * full).toFixed(1)}% above 2.505 MeV, the two γ rays with the β; the others lose a γ ray through the wall`);
  const cs = one(await X.source('137Cs'), 4000), two = cs.filter(s => s.length > 1), late = two.map(s => s[1].t - s[0].t);
  ok(cs.every(s => s[0].e < 1.18) && Math.abs(two.length / cs.length - 0.947 * 0.9) < 0.1 && Math.abs(mean(two.map(s => s[1].e)) - 0.66) < 0.02, `137Cs: a second signal of ${mean(two.map(s => s[1].e)).toFixed(3)} MeV in ${(100 * two.length / cs.length).toFixed(0)}%`);
  ok(Math.abs(mean(late) / 220.9 - 1) < 0.06, `...after ${mean(late).toFixed(0)} s on average (2.552 min / ln 2 = 221 s)`);
  const bi = one(await X.source('214Bi'), 4000).filter(s => s.length === 2);
  ok(Math.abs(mean(bi.map(s => s[1].t - s[0].t)) * 1e6 / 236 - 1) < 0.06 && Math.abs(mean(bi.map(s => s[1].e)) - 0.92) < 0.01, `214Bi, then the α of 214Po after ${(mean(bi.map(s => s[1].t - s[0].t)) * 1e6).toFixed(0)} µs, seen as ${mean(bi.map(s => s[1].e)).toFixed(3)} MeV`); }
// 3. photons in a crystal: 3 x 3 inch NaI, 10 cm from its face
{ const g = await det('nai'), z = g.h + 10, cm = 10 / Math.hypot(10, g.r); const share = {};
  for (const E of [0.6617, 2.6145]) { let all = 0, peak = 0, single = 0;
    for (let i = 0; i < 150000; i++) { const c = 1 - R() * (1 - cm), s = Math.sqrt(1 - c * c), f = 2 * Math.PI * R(), v = [s * Math.cos(f), s * Math.sin(f), -c], t = X.enter(g, [0, 0, z], v), o = []; X.photon(g, E, [t * v[0], t * v[1], g.h - 1e-9], v, 0, R, o); const e = o.reduce((x, d) => x + d.e, 0); if (e > 0.005) { all++; if (e > E - 0.002) peak++; if (Math.abs(e - E + X.ME) < 0.002) single++; } }
    share[E] = [peak / all, single / peak]; }
  ok(share[0.6617][0] > 0.52 && share[0.6617][0] < 0.6 && share[2.6145][0] < 0.3 && share[2.6145][1] > 0.1, `NaI: ${(100 * share[0.6617][0]).toFixed(0)}% of 662 keV and ${(100 * share[2.6145][0]).toFixed(0)}% of 2615 keV in the peak, its single escape ${(100 * share[2.6145][1]).toFixed(0)}% of it`); }
// 4. neutrons: how long to capture, and what comes out
for (const [id, lo, hi, sn] of [['ls', 195, 220, 4.946], ['gdls', 27, 35, 8.536]]          /* the most: 13C and 156Gd */) {
  const g = await det(id, { d: 1000, h: 1000 }), s = await X.source('neutron 2.45'), t = [], e = [];
  for (let i = 0; i < 2500; i++) { const h = X.history(g, s, true, R); if (!h.caught) continue; t.push(1e6 * h.caught.t); const q = X.signals(h, 1e-6)[1]; if (q) e.push(q.e); }
  ok(mean(t) > lo && mean(t) < hi && Math.max(...e) < sn + 0.02 && e.filter(x => x > 2.2).length > 0.8 * e.length && (id !== 'ls' || e.filter(x => x > 2.23).length < 0.03 * e.length), `${id}: captured after ${mean(t).toFixed(0)} µs on average, up to ${Math.max(...e).toFixed(2)} MeV seen`);
}
{ const c = await det('gdls'), iso = c.mat.parts.find(p => p.iso.sym === 'Gd' && p.iso.a === 157).iso; const s = []; for (let i = 0; i < 2000; i++) { let e = 0; X.capture(iso, R, E => { e += E; }, E => { e += E; }); s.push(e); }
  ok(Math.abs(Math.min(...s) - 7.937) < 0.05 && Math.abs(Math.max(...s) - 7.937) < 0.05, `a capture by 157Gd gives ${mean(s).toFixed(3)} MeV every time`); }
// 5. light and signals
ok(Math.abs(X.ALPHA.ls(7.69) - 0.92) < 1e-9 && Math.abs(X.ALPHA.lar(5.305) - 3.767) < 0.01 && X.proton(2.45) > 0.6 && X.proton(2.45) < 0.8, `light: 7.69 MeV of α is ${X.ALPHA.ls(7.69)} in LAB and ${X.ALPHA.lar(7.69).toFixed(2)} in argon, 2.45 MeV of a proton ${X.proton(2.45).toFixed(2)}`);
{ const g = await det('lar', { d: 2000, h: 2000 }), s = await X.source('neutron 2.45'), e = []; let n = 0;      // 6.099 MeV and what the neutron had left
  for (let i = 0; i < 4000; i++) { const h = X.history(g, s, true, R), p = X.pair(h, 1e-6); if (h.caught) n++; if (p) e.push(p[1].e); }
  e.sort((a, b) => a - b);
  ok(n / 4000 > 0.02 && n / 4000 < 0.09 && e.length > 40 && Math.abs(e[e.length >> 1] - 6.12) < 0.08, `argon, 20 m: ${(n / 40).toFixed(1)}% of 2.45 MeV neutrons are captured, the second signal is ${e[e.length >> 1].toFixed(2)} MeV`); }
{ const src = { kind: 'neutron', E: 2.45 }, sums = async (id, E) => { const g = await det(id, { d: 1000, h: 1000 }), out = []; let raw = 0, seen = 0;
    for (let i = 0; i < 1500; i++) { const h = X.history(g, { ...src, E }, true, R); let e = 0; for (const d of h) if (d.w === 'recoil') { raw += d.raw; seen += d.e; } else e += d.e; if (!h.caught && e > 0.03) out.push(e); }
    return { out, q: seen / raw, raw: raw / 1500, near: E => out.filter(e => Math.abs(e - E) < 0.006).length / out.length }; };
  const ar = await sums('lar', 2.45);                    // 40Ar: 1.4608 and 2.1209 MeV; its recoil is not in them
  ok(ar.near(1.4608) > 0.75 && ar.near(2.1209) > 0.02 && ar.near(1.4608) + ar.near(2.1209) > 0.85, `argon, inelastic: ${(100 * ar.near(1.4608)).toFixed(0)}% at 1.461 MeV and ${(100 * ar.near(2.1209)).toFixed(0)}% at 2.121`);
  ok(Math.abs(ar.q - 0.25) < 1e-9 && ar.raw < 0.99, `...its recoils of ${ar.raw.toFixed(2)} MeV a neutron are seen as a quarter`);
  // single collisions against the library (its photon production of MT 51 to 91; not used by the engine), and their balance
  const calls = async (f, name, E) => { const iso = (await X.SHIELD.compile({ f, rho: 1, T: 293.6 })).parts[0].iso, outs = [], e = []; await X.needLevels(iso);
    let n = 0, energy = 0, off = 0, cos = 0; const lv = X.levels.get(name);
    for (let i = 0; i < 20000; i++) { const q = { iso, E: 1e6 * E }; X.collide(q, R, outs); if (q.recoil === undefined) continue; n++; cos += outs[0][1];
      off = Math.max(off, Math.abs(E - outs[0][0] / 1e6 - q.recoil - (q.level === undefined ? q.left : lv[q.level].e))); const add = x => { e.push(x); energy += x; }; X.calm(iso, q.level, q.left, 0, R, add, add); }
    return { energy: energy / n, off, cos: cos / n, line: x => e.filter(v => Math.abs(v - x) < 0.003).length / n }; };
  for (const [f, name, E, at, want, energy] of [['[40]Ar', '40Ar', 5, 1.4608, 0.83, 3.17], ['[40]Ar', '40Ar', 14.1, 1.4608, 0.84, 6.61], ['[12]C', '12C', 14.1, 4.4389, 0.50, 2.21], ['[28]Si', '28Si', 8, 1.779, 0.91, 3.64], ['[56]Fe', '56Fe', 5, 0.8468, 0.88, 3.30]]) {
    const c = await calls(f, name, E);
    ok(Math.abs(c.line(at) - want) < 0.06 && Math.abs(c.energy / energy - 1) < 0.06 && c.off < 1e-9 && Math.abs(c.cos) < 0.35, `${name} at ${E} MeV: its line of ${Math.round(1e3 * at)} keV in ${(100 * c.line(at)).toFixed(0)}% of the inelastic collisions (library ${(100 * want).toFixed(0)}%), ${c.energy.toFixed(2)} MeV of γ rays (${energy}); the energies add up`); }
  const s = X.signals([{ t: 0, e: 0, w: 'recoil', raw: 0.3 }, { t: 1e-9, e: 0.2, w: 'recoil', raw: 1 }, { t: 2e-9, e: 0, w: 'recoil', raw: 0.1 }, { t: 1, e: 0, w: 'recoil', raw: 5 }], 1e-6);
  ok(s.length === 1 && s[0].e === 0.2 && Math.abs(s[0].raw.recoil - 1.4) < 1e-12 && s[0].t === 1e-9, 'recoils without light count in the true energy and start no signal'); }
{ const at = async artie => { const g = await det('lar', { d: 6000, h: 6000, artie }), path = E => 0.01 / X.NIM.macro(g.mat, E); let n = 0;
    for (let i = 0; i < 2000; i++) { const [a] = X.NIM.life({ kind: 'tank', mat: g.mat, at: { p: [0, 0, 0] }, reach: (p, d) => X.reach(g, p, d), knock: X.collide }, 2.45e6, R, false); if (a.fate.kind === 'end' && a.fate.rx === 1) n++; }
    return { low: path(54873), window: path(57170), below: path(18e3), above: path(75e3), n: n / 20 }; };
  const a = await at(false), b = await at(true);          // ARTIE: 0.0339 b at 54.9 keV, 14 m; 0.0389 b at 57.2 keV
  ok(Math.abs(b.low - 14.0) < 0.15 && Math.abs(b.window - 12.2) < 0.2 && a.window > 35 && a.below === b.below && a.above === b.above, `argon at 57 keV: ${a.window.toFixed(0)} m in the library, ${b.window.toFixed(1)} m as ARTIE measured, the same outside 22 to 70 keV`);
  ok(a.n > 23 && a.n < 31 && b.n > 47 && b.n < 57, `...and in 60 m from the middle ${a.n.toFixed(0)}% and ${b.n.toFixed(0)}% are captured`); }
{ const d = [{ t: 3e-6, e: 1, w: 'gamma' }, { t: 0, e: 0.5, w: 'beta' }, { t: 0.5e-6, e: 0.25, w: 'gamma' }], n = g => X.signals(d, g).map(s => s.e).join();
  ok(n(1e-6) === '0.75,1' && n(1e-5) === '1.75' && n(1e-7) === '0.5,0.25,1', 'the gate decides what is seen as one'); }
console.log(bad ? `${bad} FAILED` : 'all checks passed'); process.exit(bad ? 1 : 0);
