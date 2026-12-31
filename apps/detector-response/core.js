/* Detector Response: everything that is not drawing. A decay with its cascade, a photon or a neutron leaves energy in a
   cylinder of one material; what each deposit is seen as; and which deposits are seen together.
   Neutrons and materials are A Neutron in Matter's engine (window.NIM), photon cross sections and Compton scattering
   Shielding's (window.SHIELD). Reads the site's /api/detector-response/decay, /levels and /api/capture-skyline/levels. */
(function (root) {
  'use strict';
  function make(NIM, SHIELD, load) {
    const ME = 0.51099895, LN2 = Math.LN2;                   // MeV
    const LEAST = 0.02;                                      // MeV: a signal under this is not seen
    const LATER = 0.05;                                      // MeV: and a second one from here, without the recoils of a slowing neutron
    const EMIN = 0.002;                                      // MeV: a photon ends below this

    /* ---------- the detectors ---------- */
    // f, rho, T, hb as the neutron engine's; size in cm, diameter by height; sigma: the resolution at 1 MeV, percent.
    const DETECTORS = [
      { id: 'lar', name: 'Liquid argon', f: 'Ar', rho: 1.396, T: 87, d: 200, h: 200, sigma: 5 },
      { id: 'ls', name: 'Scintillator (LAB)', f: 'C18H30', rho: 0.86, T: 293.6, d: 200, h: 200, sigma: 5 },
      { id: 'gdls', name: 'LAB with 0.1% Gd', f: 'C18H30 99.9 + Gd 0.1', rho: 0.86, T: 293.6, d: 200, h: 200, sigma: 5 },
      { id: 'lxe', name: 'Liquid xenon', f: 'Xe', rho: 2.94, T: 165, d: 100, h: 100, sigma: 2 },
      { id: 'nai', name: 'NaI', f: 'NaI', rho: 3.67, T: 293.6, d: 7.62, h: 7.62, sigma: 2.4 },
      { id: 'ge', name: 'Germanium', f: 'Ge', rho: 5.323, T: 77, d: 6, h: 6, sigma: 0.08 },
    ];
    /* What a deposit is seen as, in MeV of an electron giving the same light (or charge, in germanium).
       α particles. Scintillator: LAB with 2 g/l PPO, 147Sm and the radon chain (von Krosigk et al., Eur. Phys. J. C 76,
       109 (2016), arXiv:1510.00458), straight lines between the points. Argon: 0.710 of an electron's light at 5.3 MeV
       (Doke et al., as DEAP-3600 use it, arXiv:2406.18597, where it is 0.716 at 7.69 MeV). Xenon: 21.6 eV a photon for
       electrons over 17.9 eV for α (Doke et al., Jpn. J. Appl. Phys. 41, 1538 (2002)). NaI: 0.467 + 0.0257 E (DAMA/LIBRA,
       arXiv:0804.2738). Argon and xenon without an electric field. */
    const LAB_ALPHA = [[0, 0], [2.248, 0.157], [5.49, 0.56], [6.0, 0.64], [7.69, 0.92]];
    function along(table, x) { let k = 1; while (k < table.length - 1 && table[k][0] < x) k++; const [a, b] = [table[k - 1], table[k]]; return b[1] + (x - b[0]) * (b[1] - a[1]) / (b[0] - a[0]); }
    const ALPHA = { lar: e => 0.71 * e, ls: e => along(LAB_ALPHA, e), gdls: e => along(LAB_ALPHA, e), lxe: e => 21.6 / 17.9 * e, nai: e => e * (0.467 + 0.0257 * e), ge: e => e };
    // Protons in an organic scintillator: Cecil, Anderson and Madey's formula for NE-213 (Nucl. Instr. Meth. 161, 439 (1979))
    const proton = e => Math.max(0, 0.83 * e - 2.82 * (1 - Math.exp(-0.25 * Math.pow(e, 0.93))));
    // Lindhard's share of a recoil's energy that goes to electrons, for a nucleus among its own kind; e in keV
    function lindhard(z, a, e) { const x = 11.5 * e * Math.pow(z, -7 / 3), g = 3 * Math.pow(x, 0.15) + 0.7 * Math.pow(x, 0.6) + x, k = 0.133 * Math.pow(z, 2 / 3) / Math.sqrt(a); return k * g / (1 + k * g); }
    // A recoil of a MeV: argon a quarter (Gastler et al., Phys. Rev. C 85, 065811 (2012)), carbon in scintillator none, the rest Lindhard's
    function recoil(det, iso, e) {
      const organic = det === 'ls' || det === 'gdls';
      if (iso.z === 1) return organic ? proton(e) : e;
      if (organic) return 0;
      return iso.z === 18 ? 0.25 * e : e * lindhard(iso.z, iso.a, 1e3 * e);
    }

    /* ---------- the cylinder: its axis is z, its middle the origin ---------- */
    function reach(g, p, d) {                                // from inside, along d, to the surface
      let t = d[2] > 0 ? (g.h - p[2]) / d[2] : d[2] < 0 ? (-g.h - p[2]) / d[2] : Infinity;
      const a = d[0] * d[0] + d[1] * d[1];
      if (a > 1e-14) { const b = p[0] * d[0] + p[1] * d[1], c = p[0] * p[0] + p[1] * p[1] - g.r * g.r; t = Math.min(t, (-b + Math.sqrt(Math.max(0, b * b - a * c))) / a); }
      return Math.max(0, t);
    }
    function enter(g, p, d) {                                // from outside, along d, to where it goes in; Infinity if it misses
      const a = d[0] * d[0] + d[1] * d[1], b = p[0] * d[0] + p[1] * d[1], c = p[0] * p[0] + p[1] * p[1] - g.r * g.r, q = b * b - a * c, E = 1 + 1e-9;
      let best = Infinity;
      const test = t => { if (t > 0 && t < best) { const x = p[0] + t * d[0], y = p[1] + t * d[1], z = p[2] + t * d[2]; if (x * x + y * y <= g.r * g.r * E && Math.abs(z) <= g.h * E) best = t; } };
      if (a > 0 && q > 0) test((-b - Math.sqrt(q)) / a);
      if (d[2]) { test((g.h - p[2]) / d[2]); test((-g.h - p[2]) / d[2]); }
      return best;
    }
    const isotropic = R => { const c = 2 * R() - 1, s = Math.sqrt(1 - c * c), f = 2 * Math.PI * R(); return [s * Math.cos(f), s * Math.sin(f), c]; };
    function somewhere(g, R) { for (;;) { const x = 2 * R() - 1, y = 2 * R() - 1; if (x * x + y * y < 1) return [x * g.r, y * g.r, (2 * R() - 1) * g.h]; } }
    const apart = g => Math.min(5, Math.max(1, 0.3 * g.r));   // cm from the side wall to a source outside
    const beside = g => [g.r + apart(g), 0, 0];
    function turned(d, c, f) {
      const s = Math.sqrt(Math.max(0, 1 - c * c)), cp = Math.cos(f), sp = Math.sin(f), [x, y, z] = d;
      if (Math.abs(z) > 0.99999) return [s * cp, s * sp, z > 0 ? c : -c];
      const q = Math.sqrt(1 - z * z);
      return [x * c + s * (x * z * cp - y * sp) / q, y * c + s * (y * z * cp + x * sp) / q, z * c - s * q * cp];
    }

    /* ---------- electrons ---------- */
    /* An electron goes straight, for half its extrapolated range (Katz and Penfold, Rev. Mod. Phys. 24, 28 (1952)), and
       leaves the rest of its energy outside where that takes it through the wall. Bremsstrahlung is not followed. */
    const range = e => e < 2.5 ? 0.412 * Math.pow(e, 1.265 - 0.0954 * Math.log(e)) : 0.530 * e - 0.106;      // g/cm2, MeV
    function electron(g, p, d, e) {
      const need = 0.5 * range(e) / g.mat.rho;
      if (need < 0.01 || Math.hypot(p[0], p[1]) + need < g.r && Math.abs(p[2]) + need < g.h) return e;
      const w = reach(g, p, d);
      if (w >= need) return e;
      let lo = 0, hi = e;                                    // what it still has at the wall
      for (let i = 0; i < 18; i++) { const m = (lo + hi) / 2; if (0.5 * range(Math.max(m, 1e-3)) / g.mat.rho < need - w) lo = m; else hi = m; }
      return e - lo;
    }

    /* ---------- a photon ---------- */
    // Compton scattering, photoelectric absorption and pair production, as in Shielding. out: { p, e, w, t }
    const mu = new Float64Array(4);
    function photon(g, E0, p0, d0, t, R, out, lines) {
      const stack = [[E0, p0, d0]];
      while (stack.length) {
        let [E, p, d] = stack.pop();
        const line = lines && [p];
        for (;;) {
          SHIELD.cross(g.mat, 1e6 * E, mu);
          const S = mu[1] + mu[2] + mu[3], fl = -Math.log(1 - R()) / S, w = reach(g, p, d), hit = fl < w, s = hit ? fl : w;
          p = [p[0] + s * d[0], p[1] + s * d[1], p[2] + s * d[2]];
          if (line) line.push(p);
          if (!hit) break;
          let u = R() * S;
          if ((u -= mu[2]) < 0) { out.push({ p, e: electron(g, p, d, E), w: 'gamma', t }); break; }
          if ((u -= mu[3]) < 0) {
            const T = E - 2 * ME, x = R(), v = isotropic(R);
            const two = [electron(g, p, d, x * T), electron(g, p, d, (1 - x) * T)];
            out.push({ p, e: two[0] + two[1], two, w: 'gamma', t });
            stack.push([ME, p, v], [ME, p, v.map(c => -c)]);
            break;
          }
          const [k, c] = SHIELD.compton(1e6 * E, R), n = turned(d, c, 2 * Math.PI * R()), T = E * (1 - k);
          const v = [d[0] - k * n[0], d[1] - k * n[1], d[2] - k * n[2]], l = Math.hypot(...v) || 1;
          out.push({ p, e: electron(g, p, v.map(q => q / l), T), w: 'gamma', t });
          E *= k; d = n;
          if (E < EMIN) { out.push({ p, e: E, w: 'gamma', t }); break; }
        }
        if (line) lines.push({ p: line, w: 'gamma' });
      }
    }

    /* ---------- a decay ---------- */
    // ln|Γ(x + iy)| (Lanczos)
    function lnGamma(x, y) {
      const C = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5];
      let re = 1.000000000190015, im = 0;
      for (let j = 0; j < 6; j++) { const a = x + 1 + j, m = a * a + y * y; re += C[j] * a / m; im -= C[j] * y / m; }
      return (x + 0.5) * Math.log(Math.hypot(x + 5.5, y)) - y * Math.atan2(y, x + 5.5) - (x + 5.5) + 0.5 * Math.log(re * re + im * im) + 0.5 * Math.log(2 * Math.PI) - Math.log(Math.hypot(x, y));
    }
    /* The β spectrum: phase space, Fermi's function of a point nucleus (its constant left out), and for a unique forbidden
       decay the shape in the momenta of the electron and the neutrino. Other forbidden decays have the allowed shape. */
    const SHAPE = [() => 1, (p, q) => p * p + q * q, (p, q) => p ** 4 + 10 / 3 * p * p * q * q + q ** 4, (p, q) => p ** 6 + 7 * p ** 4 * q * q + 7 * p * p * q ** 4 + q ** 6];
    function betaShape(z, Q, u) {                            // z of the daughter, negative for β⁺
      const g = Math.sqrt(1 - (z / 137.036) ** 2), shape = SHAPE[Math.min(u, 3)];
      return T => { const W = T + ME, p = Math.sqrt(W * W - ME * ME), y = z / 137.036 * W / p; return p * W * (Q - T) ** 2 * shape(p, Q - T) * Math.pow(p, 2 * g - 2) * Math.exp(Math.PI * y + 2 * lnGamma(g, y)); };
    }
    const tables = new Map();                                // the spectra met so far, as 400 equally likely energies
    function beta(z, Q, u, R) {
      const key = `${z} ${Q.toFixed(5)} ${u}`;
      let t = tables.get(key);
      if (!t) {
        const f = betaShape(z, Q, u), n = 1200, cum = new Float64Array(n + 1);
        for (let i = 0; i < n; i++) cum[i + 1] = cum[i] + f((i + 0.5) / n * Q);
        t = new Float64Array(401); t[400] = Q;
        for (let i = 1, k = 0; i < 400; i++) { const c = i / 400 * cum[n]; while (cum[k + 1] < c) k++; t[i] = (k + (c - cum[k]) / (cum[k + 1] - cum[k])) / n * Q; }
        tables.set(key, t);
      }
      const x = 400 * R(), i = Math.floor(x);
      return t[i] + (x - i) * (t[i + 1] - t[i]);
    }
    const pick = (list, w, all, R) => { let u = R() * all; for (const x of list) if ((u -= w(x)) < 0) return x; return list[list.length - 1]; };
    // one source: sums worked out once
    function prepare(answer) {
      for (const n of answer.nodes) {
        n.all = n.modes.reduce((s, m) => s + m.share, 0);
        for (const m of n.modes) {
          m.sum = m.feed.reduce((s, f) => s + f[1], 0);
          m.lv = m.levels.map(([e, hl, g]) => ({ e: e / 1e3, hl, g, sum: g.reduce((s, x) => s + x[2] * (1 + x[3]), 0) }));
        }
      }
      return answer;
    }
    // Down from a level: calls ray(E, t) for a photon and here(E, t) for a conversion electron, whose X-rays and Auger
    // electrons are taken with it. Returns [the level it stays at, the time]. A level with a half-life is left in its time.
    function fall(lv, k, t, R, ray, here) {
      while (lv[k].g.length && lv[k].sum > 0) {
        if (lv[k].hl) t -= lv[k].hl / LN2 * Math.log(1 - R());
        const g = pick(lv[k].g, x => x[2] * (1 + x[3]), lv[k].sum, R);
        (R() * (1 + g[3]) < 1 ? ray : here)(g[1] / 1e3, t);
        k = g[0];
      }
      return [k, t];
    }
    /* One decay of the source and of the daughters that follow. what(kind, E, t): 'beta', 'plus', 'alpha', 'electron'
       (kept by the source's capsule if it is outside), 'gamma', 'pair' (two of 511 keV). */
    function decay(source, R, what) {
      let k = 0, t = 0;
      for (let n = 0; n < 12; n++) {
        const node = source.nodes[k];
        if (!node.modes.length) return;
        if (n) t -= node.hl / LN2 * Math.log(1 - R());
        let u = R() * (node.all + Math.max(0, node.left)), m = null;
        for (const x of node.modes) if ((u -= x.share) < 0) { m = x; break; }
        if (!m) return;
        const f = pick(m.feed, x => x[1], m.sum, R), Q = m.q / 1e3 - m.lv[f[0]].e, z = node.z + (m.mode === 'B-' ? 1 : -1);
        if (m.mode === 'B-') { if (Q > 0) what('beta', beta(z, Q, f[3], R), t); }
        else if (m.mode === 'a') what('alpha', Q * (node.a - 4) / node.a, t);
        else if (m.mode === 'EC' && R() < f[2] && Q > 2 * ME) { what('plus', beta(-z, Q - 2 * ME, f[3], R), t); what('pair', ME, t); }
        const [level, after] = fall(m.lv, f[0], t, R, (E, s) => what('gamma', E, s), (E, s) => what('electron', E, s));
        t = after;
        if (m.to[level] === undefined) return;
        k = m.to[level];
      }
    }

    /* ---------- a neutron ---------- */
    /* The level schemes of thermal capture, used at every energy. Where ENSDF's primaries carry less than nine tenths of the
       captures (gadolinium), lines of CapGam's list are drawn as often as they are seen until the energy is used up; the last
       photon has what is left. */
    const schemes = new Map();
    async function needScheme(iso) {
      const c = SHIELD.linesOfCapture(iso), key = iso.sym + iso.a;
      if (!c || schemes.has(key)) return;
      const s = await load('capture/' + c.file).catch(() => null);
      let walk = null;
      if (s && s.cap >= 0 && s.nr) {
        const lv = s.lv.map(l => ({ e: (l[0] || 0) / 1e3, hl: null, g: [], sum: 0 }));
        for (const [from, to, text, ri, cc, share] of s.g) if (ri && to >= 0) { const w = ri * share; lv[from].g.push([to, parseFloat(text), w, cc || 0]); lv[from].sum += w * (1 + (cc || 0)); }
        if (lv[s.cap].sum * s.nr > 90) walk = { lv, cap: s.cap };
      }
      schemes.set(key, { walk, lines: c, sn: c.sn / 1e3 });
    }
    function capture(iso, R, ray, here, brought = 0) {       // brought: MeV the neutron still had, given to the first photon
      const s = schemes.get(iso.sym + iso.a), send = ray;
      if (!s) return false;
      ray = E => { send(E + brought); brought = 0; };
      if (s.walk) { fall(s.walk.lv, s.walk.cap, 0, R, ray, here); return true; }
      const L = s.lines;
      let left = s.sn;
      for (let n = 0; n < 40 && left > 0.05; n++) {
        const u = R() * L.mean;
        let lo = 0, hi = L.cum.length - 1;
        while (lo < hi) { const mid = (lo + hi) >> 1; if (L.cum[mid] > u) hi = mid; else lo = mid + 1; }
        const E = L.E[lo] / 1e6;
        if (E <= left) { ray(E); left -= E; }
      }
      if (left > 0.001) ray(left);
      return true;
    }
    /* A collision that knocks a neutron out. Which one it is follows the library's cross sections: a level (MT 51 to 90), the
       levels it does not separate (MT 91), a neutron with charged particles, or two and more neutrons. For a level the
       energies of the neutron and the nucleus follow from the angle; the others take theirs from the library's averages in the
       neutron engine, drawn again until the energy is enough. The nucleus falls by ENSDF's γ rays. */
    const levels = new Map(), ways = new Map();              // "40Ar" -> its levels; how its collisions share out
    const nameOf = iso => `${iso.a}${iso.sym}`;
    async function needLevels(iso) {
      const key = nameOf(iso);
      if (levels.has(key)) return;
      const [lv, d] = await Promise.all([load('levels/' + key), iso.nn ? load('reactions/' + key).catch(() => null) : null]);
      const list = lv.map(([e, hl, g]) => ({ e: e / 1e3, hl, g: g || [], open: !g, sum: (g || []).reduce((s, x) => s + x[2] * (1 + x[3]), 0) }));
      if (d) {
        const near = e => list.reduce((b, l, k) => k && l.e > 0 && Math.abs(l.e - e) < Math.abs(list[b].e - e) ? k : b, 1);
        ways.set(key, { le: d.e.map(Math.log), kinds: [...d.levels.map(([e, s]) => ({ k: near(e / 1e3), s })), { rest: d.start / 1e3, s: d.rest }, { one: true, s: d.one }, { many: true, s: d.many }].filter(w => w.k === undefined || list.length > 1) });
      }
      levels.set(key, list);
    }
    /* A neutron of E that gives the nucleus the level e: its energy and cosine, MeV. In the centre of mass its direction leans
       forward (or back) as far as the library's averages near its energy do, by an exponential in the cosine. */
    function leave(g, E, e, A, R) {
      const B = A + 1, cm = x => Math.max(1e-9, (x * A / B - e) * A / B), r = NIM.row(g.e, 1e6 * E, R), X = Math.max(g.e[r] / 1e6, e * B / A + 1e-6);
      const mid = cm(X) + X / (B * B), wide = 2 * Math.sqrt(cm(X) * X) / B;
      let n = 0, mean = 0;
      for (let b = 0; b < 16; b++) if (g.r[r * 17 + b + 1] / 5e4 * X >= mid - wide && g.r[r * 17 + b] / 5e4 * X <= mid + wide) { mean += g.mu[r * 16 + b] / 127; n++; }
      const lean = n && cm(X) * B * B > 4 * X ? Math.min(0.95, Math.max(-0.95, mean / n - 2 / 3 * Math.sqrt(X / cm(X)) / B)) : 0, q = lean * (3 - lean * lean) / (1 - lean * lean);
      const u = R(), m = Math.abs(q) < 1e-3 ? 2 * u - 1 : Math.max(-1, 1 + Math.log(u + (1 - u) * Math.exp(-2 * q)) / q);
      const Fc = cm(E), F = Fc + E / (B * B) + 2 * m * Math.sqrt(Fc * E) / B;
      return [F, Math.min(1, Math.max(-1, (m * Math.sqrt(Fc) + Math.sqrt(E) / B) / Math.sqrt(F)))];
    }
    const kick = (E, F, c, A) => (E + F - 2 * Math.sqrt(E * F) * c) / A;      // what the nucleus takes
    /* For the neutron engine: fills outs with the neutrons and q with the rest: q.recoil, MeV, and q.level or q.left (MeV above
       the ground state). Returns how many neutrons come out. */
    function collide(q, R, outs) {
      const { iso } = q, A = iso.awr, E = q.E / 1e6, w = ways.get(nameOf(iso)), lv = levels.get(nameOf(iso)), g = iso.nn, loose = lv && lv.length > 1 ? lv[lv.length - 1].e : Infinity;
      const one = (F, c) => { outs[0] = [Math.max(NIM.EMIN, 1e6 * F), c]; return 1; };
      if (!w) return NIM.knock(iso, q.E, R, outs);
      const x = Math.log(E), n = w.le.length;
      let j = 0;
      while (j < n - 2 && w.le[j + 1] <= x) j++;
      const t = Math.min(1, Math.max(0, (x - w.le[j]) / (w.le[j + 1] - w.le[j]))), top = E * A / (A + 1);
      const part = w.kinds.map(k => (k.k !== undefined ? lv[k.k].e : k.rest !== undefined ? k.rest : 0) < top ? k.s[j] + t * (k.s[j + 1] - k.s[j]) : 0), all = part.reduce((s, v) => s + v, 0);
      if (!all) return NIM.knock(iso, q.E, R, outs);
      let u = R() * all, i = 0;
      while (i < part.length - 1 && (u -= part[i]) >= 0) i++;
      const k = w.kinds[i], from = () => { const [F, c] = NIM.draw(g, NIM.row(g.e, q.E, R), q.E, R); return [F / 1e6, c]; };
      if (k.many) {
        const m = 2 + (E > 25 ? 1 : 0);
        let left = Math.max(0.01, top - loose);
        for (let a = 0; a < m; a++) { let F, c; for (let tries = 0; tries < 30; tries++) { [F, c] = from(); if (F < left) break; } F = Math.min(F, 0.5 * left); outs[a] = [Math.max(NIM.EMIN, 1e6 * F), c]; left -= F; }
        return m;
      }
      if (k.one) { const [F, c] = from(); return one(F, c); }
      if (k.k !== undefined) {
        const [F, c] = leave(g, E, lv[k.k].e, A, R);
        q.level = k.k; q.recoil = kick(E, F, c, A);
        return one(F, c);
      }
      const most = Math.min(top, loose) - 1e-3;
      for (let tries = 0; ; tries++) {
        const [F, c] = from(), r = kick(E, F, c, A), e = E - F - r;
        if (e >= k.rest && e <= most) { q.left = e; q.recoil = r; return one(F, c); }
        if (tries > 40) { q.left = Math.max(Math.min(k.rest, most), Math.min(most, e)); const [G, d] = leave(g, E, q.left, A, R); q.recoil = kick(E, G, d, A); return one(G, d); }
      }
    }
    // Down from e MeV, or from level k. From an energy between the known levels, or a level without known γ rays, one photon
    // goes to a lower level, drawn by the cube of its energy, but not to the 0+ ground state of an even nucleus: what a neutron
    // leaves has more spin than one photon would take.
    function calm(iso, k, e, t, R, ray, here) {
      const lv = levels.get(nameOf(iso)), low = lv.length > 2 && iso.z % 2 === 0 && iso.a % 2 === 0 ? 1 : 0;
      if (k === undefined) {                                 // among levels that break up it does too
        const near = lv.reduce((b, l) => Math.abs(l.e - e) < Math.abs(b.e - e) ? l : b);
        if (near !== lv[lv.length - 1] && !near.open && !near.g.length) return;
      }
      for (;;) {
        if (k === undefined || lv[k].open) {
          if (k !== undefined) e = lv[k].e;
          const from = lv[1].e < e - 1e-6 ? low : 0;
          let all = 0;
          for (let i = from; i < lv.length && lv[i].e < e; i++) all += (e - lv[i].e) ** 3;
          let u = R() * all, j = from;
          while (j < lv.length - 1 && lv[j + 1].e < e && (u -= (e - lv[j].e) ** 3) >= 0) j++;
          ray(e - lv[j].e, t); k = j;
        } else { [k, t] = fall(lv, k, t, R, ray, here); if (!lv[k].open) return; }
      }
    }
    function neutron(g, E, p, d, t0, R, out, lines) {
      const tracks = NIM.life({ kind: 'tank', mat: g.mat, at: { p, d }, reach: (q, v) => reach(g, q, v), knock: collide }, 1e6 * E, R, true);
      tracks.forEach(tr => {
        const hit = (iso, q, t, r) => { if (r > 1e-4) out.push({ p: q, e: recoil(g.id, iso, r), w: 'recoil', t, raw: r, iso }); };
        for (let k = 1; k < tr.x.length; k++) {
          if (tr.who[k] >= 0 && tr.who[k] % 8 === 0) hit(g.mat.parts[tr.who[k] >> 3].iso, [tr.x[k], tr.y[k], tr.z[k]], t0 + tr.t[k], (tr.e[k - 1] - tr.e[k]) / 1e6);
        }
        for (const q of tr.knocks) if (q.recoil !== undefined) {
          hit(q.iso, q.p, t0 + q.t, q.recoil);
          calm(q.iso, q.level, q.left, t0 + q.t, R, (e, s) => photon(g, e, q.p, isotropic(R), s, R, out, lines), (e, s) => out.push({ p: q.p, e, w: 'electron', t: s }));
        }
        if (lines) lines.push({ p: tr.x.map((x, k) => [x, tr.y[k], tr.z[k]]), w: 'neutron' });
        const m = tr.x.length - 1, at = [tr.x[m], tr.y[m], tr.z[m]], t = t0 + tr.tEnd;
        if (tr.fate.kind !== 'end') return;
        const iso = tr.fate.iso;
        if (tr.fate.rx === 1) {
          capture(iso, R, e => photon(g, e, at, isotropic(R), t, R, out, lines), e => out.push({ p: at, e, w: 'electron', t }), tr.Eend / 1e6 * iso.awr / (iso.awr + 1));
          out.caught = { iso, t, p: at, n: tr.n, far: Math.hypot(at[0] - p[0], at[1] - p[1], at[2] - p[2]) };      // cm from where it began, n collisions
        }
      });
    }

    /* ---------- argon as ARTIE measured it ---------- */
    /* The total cross section of natural argon in barns by the neutron's energy in keV: the points of figure 4 of Andringa
       et al., Phys. Rev. C 108, L011601 (2023), arXiv:2212.05448, read from the drawing (the text has the lowest, 0.0339 b
       at 54.9 keV). They are as measured, with the experiment's energy resolution. Under 22 keV the library stays, for the
       resonance of 36Ar at 20 keV. */
    const ARTIE = [
      [22.017, 0.3411], [22.303, 0.3462], [22.595, 0.3300], [22.892, 0.3312], [23.195, 0.3151], [23.504, 0.3123], [23.82, 0.3273], [24.142, 0.3177],
      [24.47, 0.3343], [24.806, 0.3317], [25.148, 0.3199], [25.497, 0.3175], [25.854, 0.3054], [26.218, 0.3049], [26.589, 0.2975], [26.969, 0.2845],
      [27.358, 0.2942], [27.754, 0.2792], [28.159, 0.2925], [28.573, 0.2942], [28.996, 0.2676], [29.429, 0.2686], [29.872, 0.2646], [30.324, 0.2722],
      [30.788, 0.2703], [31.261, 0.2440], [31.746, 0.2529], [32.242, 0.2496], [32.749, 0.2382], [33.269, 0.2341], [33.802, 0.2416], [34.347, 0.2175],
      [34.905, 0.2425], [35.477, 0.2255], [36.064, 0.1855], [36.665, 0.2135], [37.281, 0.2088], [37.913, 0.1907], [38.561, 0.1603], [39.225, 0.1830],
      [39.908, 0.1713], [40.608, 0.1735], [41.327, 0.1807], [42.064, 0.1520], [42.822, 0.1397], [43.601, 0.1504], [44.401, 0.1376], [45.223, 0.1214],
      [46.069, 0.1079], [46.938, 0.0918], [47.832, 0.1037], [48.752, 0.0791], [49.699, 0.0685], [50.673, 0.0701], [51.676, 0.0537], [52.71, 0.0557],
      [53.774, 0.0408], [54.873, 0.0339], [56.004, 0.0366], [57.17, 0.0389], [58.374, 0.0493], [59.616, 0.0632], [60.898, 0.0959], [62.222, 0.1245],
      [63.59, 0.1959], [65.003, 0.3135], [66.463, 0.5064], [67.974, 0.8366], [69.537, 1.4802],
    ];
    // 40Ar scatters by what the measurement leaves after 36Ar, 38Ar and its own capture
    function measured(mat) {
      const k = mat.parts.findIndex(p => p.iso.z === 18 && p.iso.a === 40), { iso, N } = mat.parts[k];
      const pts = ARTIE.map(([e, s]) => [Math.log(1e3 * e), Math.log(s)]), from = pts[0][0], to = pts[pts.length - 1][0];
      const x = Float64Array.from([...new Set([...iso.lnE, ...pts.map(p => p[0])])].sort((a, b) => a - b));
      let j = 0;
      const place = Array.from(x, v => { while (j < iso.lnE.length - 2 && iso.lnE[j + 1] <= v) j++; return [j, (v - iso.lnE[j]) / (iso.lnE[j + 1] - iso.lnE[j])]; });
      const ch = iso.ch.map(ls => ls && Float64Array.from(place, ([i, t]) => ls[i] + t * (ls[i + 1] - ls[i])));
      x.forEach((v, i) => {
        if (v < from || v > to) return;
        const rest = NIM.macro(mat, Math.exp(v)) - N * mat.buf[5 * k];
        ch[0][i] = Math.log(Math.max(1e-4, (Math.exp(along(pts, v)) * mat.atoms - rest) / N));
      });
      mat.parts[k] = { iso: { ...iso, lnE: x, E: x.map(Math.exp), np: x.length, ch }, N };
    }

    /* ---------- one history ---------- */
    // src: { kind: 'decay', nodes } or { kind: 'gamma' | 'neutron', E }. Returns the deposits, each with what it is seen as.
    function history(g, src, inside, R, lines) {
      const out = [], p = inside ? somewhere(g, R) : beside(g);
      out.from = p;
      const ray = (E, d, t) => {
        if (inside) return photon(g, E, p, d, t, R, out, lines);
        const s = enter(g, p, d);
        if (s === Infinity) return;
        const q = [p[0] + s * d[0], p[1] + s * d[1], p[2] + s * d[2]];
        if (lines) lines.push({ p: [p, q], w: 'gamma', air: true });
        photon(g, E, q, d, t, R, out, lines);
      };
      if (src.kind === 'gamma') ray(src.E, isotropic(R), 0);
      else if (src.kind === 'neutron') {
        const d = isotropic(R), s = inside ? 0 : enter(g, p, d);
        if (s === Infinity) return out;
        const q = inside ? p : [p[0] + s * d[0], p[1] + s * d[1], p[2] + s * d[2]];
        if (lines && !inside) lines.push({ p: [p, q], w: 'neutron', air: true });
        neutron(g, src.E, q, d, 0, R, out, lines);
      } else decay(src, R, (kind, E, t) => {
        if (kind === 'gamma') ray(E, isotropic(R), t);
        else if (kind === 'pair') { const d = isotropic(R); ray(E, d, t); ray(E, d.map(c => -c), t); }
        else if (!inside) return;
        else if (kind === 'alpha') out.push({ p, e: ALPHA[g.id](E), w: 'alpha', t, raw: E });
        else out.push({ p, e: electron(g, p, isotropic(R), E), w: kind === 'electron' ? 'electron' : 'beta', t });
      });
      return out;
    }
    // The first signal and the largest of those after it, or null
    function pair(deposits, gate) {
      const s = signals(deposits, gate), rest = s.slice(1).filter(x => x.e - (x.w.recoil || 0) >= LATER);
      return rest.length ? [s[0], rest.reduce((a, b) => b.e > a.e ? b : a)] : null;
    }
    // The deposits seen as one: all within `gate` seconds of the first that gives light. [{ t, e, w: {beta: MeV, ...},
    // raw: {recoil: MeV, alpha: MeV} before quenching, n }], first to last
    function signals(deposits, gate) {
      const sorted = deposits.length > 1 ? deposits.slice().sort((a, b) => a.t - b.t) : deposits, out = [];
      let s = null, dark = [];                               // dark: carbon's recoils give no light, but count in raw
      for (const d of sorted) {
        if (!d.e) { if (s && d.t - s.t <= gate) s.raw[d.w] = (s.raw[d.w] || 0) + d.raw; else dark.push(d); continue; }
        if (!s || d.t - s.t > gate) { if (s && s.e >= LEAST) out.push(s); s = { t: d.t, e: 0, w: {}, raw: {}, n: 0 }; for (const q of dark) if (d.t - q.t <= gate) s.raw[q.w] = (s.raw[q.w] || 0) + q.raw; dark = []; }
        s.e += d.e; s.w[d.w] = (s.w[d.w] || 0) + d.e; s.n++;
        if (d.raw) s.raw[d.w] = (s.raw[d.w] || 0) + d.raw;
      }
      if (s && s.e >= LEAST) out.push(s);
      return out;
    }
    const spread = (g, e) => g.sigma / 100 * Math.sqrt(e);   // one standard deviation, MeV
    const normal = R => Math.sqrt(-2 * Math.log(1 - R())) * Math.cos(2 * Math.PI * R());
    const blurred = (g, e, R) => Math.max(0, e + spread(g, e) * normal(R));
    // the most energy one signal of the source can have, MeV, for the axis
    function most(g, src) {
      if (src.kind === 'gamma') return src.E;
      if (src.kind === 'neutron') return Math.max(src.E, ...g.mat.parts.map(p => (schemes.get(p.iso.sym + p.iso.a) || { sn: 0 }).sn * (p.N * 0.0253 > 0 ? 1 : 0)).filter(x => x < 12));
      return Math.max(...src.nodes.flatMap(n => n.modes.filter(m => m.share > 0.001).map(m => m.mode === 'a' ? ALPHA[g.id](m.q / 1e3) : m.q / 1e3)), 0.1);
    }

    async function detector(spec) {                          // a DETECTORS entry with the reader's size and resolution; artie: argon as measured
      const mat = await SHIELD.compile(spec);
      if (spec.artie) measured(mat);
      await Promise.all(mat.parts.flatMap(p => [needScheme(p.iso), needLevels(p.iso)]));
      return { id: spec.id, mat, r: spec.d / 2, h: spec.h / 2, sigma: spec.sigma };
    }
    async function source(text) {                            // "208Tl", "gamma 1.46", "neutron 2.45"; energies in MeV
      const m = /^\s*(γ|g|gamma|n|neutron)\s*([\d.]+(?:e[+-]?\d+)?)\s*(mev|kev)?\s*$/i.exec(text);
      if (m) {
        const E = parseFloat(m[2]) * (/kev/i.test(m[3] || '') ? 1e-3 : 1), kind = /^(γ|g)/i.test(m[1]) ? 'gamma' : 'neutron';
        if (!(E >= (kind === 'gamma' ? 0.01 : 1e-8) && E <= 20)) throw new Error(`An energy from ${kind === 'gamma' ? '10 keV' : '0.01 eV'} to 20 MeV`);
        return { kind, E, name: `${kind === 'gamma' ? 'γ' : 'n'} ${+E.toPrecision(5)}` };
      }
      const answer = prepare(await load('decay/' + encodeURIComponent(text.trim())));
      if (!answer.nodes[0].modes.length) throw new Error(`${answer.nodes[0].name} has no decay to follow`);
      return { kind: 'decay', name: answer.nodes[0].name, nodes: answer.nodes };
    }

    return { DETECTORS, ALPHA, LEAST, apart, ME, NIM, SHIELD, reach, enter, beside, isotropic, range, electron, photon, beta, betaShape, decay, fall, capture, neutron, history, signals, pair, spread, blurred, most, detector, source, schemes, recoil, proton, lindhard, needLevels, collide, calm, levels, ways, mulberry: NIM.mulberry };
  }

  if (typeof module !== 'undefined' && module.exports) module.exports = make;
  else {
    root.RESPONSE = make(root.NIM, root.SHIELD, async piece => {
      const [what, name] = piece.split(/\/(.*)/), at = what === 'capture' ? '../api/capture-skyline/levels/' + encodeURIComponent(name) : `../api/detector-response/${what}/${name}`;
      const answer = await fetch(at, { signal: AbortSignal.timeout(30000) }).catch(() => null);
      if (answer && answer.status === 404) throw new Error('No such nuclide in NuDat');
      if (!answer || !answer.ok) throw new Error('The site did not answer. Try again.');
      return answer.json();
    });
  }
})(typeof window !== 'undefined' ? window : globalThis);
