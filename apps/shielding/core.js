/* Shielding: everything that is not drawing.
   Photons are worked out here, from the cross sections the site serves an element at a time
   (/api/shielding/element/Pb). Neutrons are A Neutron in Matter's engine (../neutron-in-matter/core.js), which
   also reads the materials: a material compiled here is that engine's, with the photon data of its elements added,
   the gamma rays their nuclides give when they capture a neutron (/api/shielding/capture/Pb), and those of the other
   reactions of fast neutrons (/api/shielding/fast/Pb, asked for by needFast).
   Also runs under node for tools/check.mjs:  const S = require('./core.js')(NIM, load), load('element/Pb'). */
(function (root) {
  'use strict';

  function make(NIM, load) {
    const MC2 = 510998.95069;                  // electron mass, eV (PDG 2026)
    const EMIN = 1e3, EMAX = 2e7;              // photons, eV: the range of the tables served
    const FLOOR = Math.log(1e-12);
    const GRAZE = 0.1, GRAZED = 0.05;          // a crossing flatter than cosine 0.1 counts as one at 0.05 (as MCNP's surface tally does)
    const symbolOf = new Map(Object.entries(NIM.IDX.el).map(([sym, e]) => [e.z, sym]));

    // ready materials: the neutron engine's, and these, with the PDG's densities
    const MORE = [
      { id: 'tungsten', name: 'Tungsten', f: 'W', rho: 19.3, T: 293.6 },
      { id: 'copper', name: 'Copper', f: 'Cu', rho: 8.96, T: 293.6 },
      { id: 'aluminium', name: 'Aluminium', f: 'Al', rho: 2.6989, T: 293.6 },
      { id: 'bismuth', name: 'Bismuth', f: 'Bi', rho: 9.747, T: 293.6 },
      { id: 'uranium', name: 'Uranium (natural)', f: 'U', rho: 18.95, T: 293.6 },
      { id: 'air', name: 'Air (dry, 20 °C)', f: 'C 0.0124 + N 75.5268 + O 23.1781 + Ar 1.2827', rho: 0.0012048, T: 293.6 },
    ];
    const ORDER = ['lead', 'iron', 'steel', 'tungsten', 'copper', 'aluminium', 'bismuth', 'uranium', 'concrete', 'water', 'poly', 'bpoly',
      'b4c', 'cadmium', 'graphite', 'd2o', 'gdwater', 'lab', 'lar', 'lxe', 'air'];
    const PRESETS = ORDER.map(id => NIM.PRESETS.find(p => p.id === id) || MORE.find(p => p.id === id));
    const AIR = [['C', 0.000124], ['N', 0.755268], ['O', 0.231781], ['Ar', 0.012827]];      // shares of the mass

    /* Sources. A photon source is a nuclide whose lines the site has (ENDF/B-VIII.1 decay data): `ask` is the nuclide
       to ask for, `isomer` which of its files. A neutron source is one energy in eV, or the fission spectrum. */
    const GAMMAS = [
      { id: 'cs137', name: '¹³⁷Cs', ask: 'Ba-137', isomer: 1, note: 'These are the lines of the daughter ¹³⁷ᵐBa (2.6 min), per decay of it.' },
      { id: 'co60', name: '⁶⁰Co', ask: 'Co-60' },
      { id: 'am241', name: '²⁴¹Am', ask: 'Am-241' },
      { id: 'tc99m', name: '⁹⁹ᵐTc', ask: 'Tc-99', isomer: 1 },
      { id: 'f18', name: '¹⁸F', ask: 'F-18' },
      { id: 'na22', name: '²²Na', ask: 'Na-22' },
      { id: 'i131', name: '¹³¹I', ask: 'I-131' },
      { id: 'ir192', name: '¹⁹²Ir', ask: 'Ir-192' },
      { id: 'k40', name: '⁴⁰K', ask: 'K-40' },
      { id: 'tl208', name: '²⁰⁸Tl', ask: 'Tl-208' },
      { id: 'n16', name: '¹⁶N', ask: 'N-16' },
    ];
    const NEUTRONS = [
      { id: 'thermal', name: 'thermal, 0.0253 eV', e: 0.0253 },
      { id: 'fission', name: 'fission neutrons of ²³⁵U', spectrum: 'fission' },
      { id: 'dd', name: 'D-D generator, 2.45 MeV', e: 2.45e6 },
      { id: 'dt', name: 'D-T generator, 14.1 MeV', e: 14.1e6 },
    ];
    const LINE_FLOOR = 1e-3, LINE_EMIN = 1e4;  // lines weaker than 1 in 1000 decays, or under 10 keV, are left out
    // the lines of one file of /api/endf/decay/<nuclide>: [[energy eV, per decay, 'γ' | 'X']] by energy
    function linesOf(file) {
      const out = [];
      for (const s of file.spectra) if (s.styp === 0 || s.styp === 9) for (const l of s.lines) {
        const per = l.intensity * s.fd;
        if (l.energy >= LINE_EMIN && l.energy <= EMAX && per >= LINE_FLOOR) out.push([l.energy, per, s.styp === 0 ? 'γ' : Math.abs(l.energy - MC2) < 1 ? 'e⁺e⁻' : 'X']);
      }
      return out.sort((a, b) => a[0] - b[0]);
    }
    // Cranberg's fit to the fission spectrum of 235U: exp(-E/0.965) sinh(sqrt(2.29 E)), E in MeV (Phys. Rev. 103, 662 (1956))
    const cranberg = mev => Math.exp(-mev / 0.965) * Math.sinh(Math.sqrt(2.29 * mev));
    function fission(R) { for (;;) { const x = 15 * R(); if (R() * 0.8 < cranberg(x)) return x * 1e6; } }

    /* ---------- photon cross sections ---------- */
    const elements = new Map();
    function put(d) {
      const ln = a => Float64Array.from(a, v => v > 0 ? Math.log(v) : FLOOR);
      elements.set(d.sym, { sym: d.sym, z: d.z, e: Float64Array.from(d.e), le: Float64Array.from(d.e, Math.log), c: [ln(d.coh), ln(d.inc), ln(d.pe), ln(d.pair)] });
    }
    async function need(sym) { if (!elements.has(sym)) put(await load('element/' + sym)); return elements.get(sym); }
    // barns per atom at E into out[o..o+3]: coherent, incoherent, photoelectric, pair. At an edge, the side above.
    function micro(el, E, out, o) {
      const e = el.e;
      let lo = 0, hi = e.length - 1;
      while (hi - lo > 1) { const m = (lo + hi) >> 1; if (e[m] <= E) lo = m; else hi = m; }
      const t = (Math.log(E) - el.le[lo]) / (el.le[hi] - el.le[lo]);
      for (let k = 0; k < 4; k++) {
        const c = el.c[k], v = c[lo] + t * (c[hi] - c[lo]);
        out[o + k] = v < FLOOR + 2.4 ? 0 : Math.exp(v);        // under 1e-11 b: none
      }
    }
    const one = new Float64Array(4);
    // per cm at E into out[0..3]; returns their sum
    function cross(mat, E, out) {
      out[0] = out[1] = out[2] = out[3] = 0;
      for (const p of mat.ph) { micro(p.el, E, one, 0); for (let k = 0; k < 4; k++) out[k] += p.N * one[k]; }
      return out[0] + out[1] + out[2] + out[3];
    }
    const mu4 = new Float64Array(4);
    function mu(mat, E) { const total = cross(mat, E, mu4); return { coherent: mu4[0], incoherent: mu4[1], photoelectric: mu4[2], pair: mu4[3], total }; }
    // the energies at which any element of the material has a point, for drawing a curve
    function grid(mat) {
      const all = [];
      for (const p of mat.ph) for (const v of p.el.e) all.push(v);
      all.sort((a, b) => a - b);
      return all;
    }

    // def as the neutron engine's: { name, f, rho, T, hb }
    async function compile(def) {
      const mat = await NIM.compile(def);
      const byZ = new Map();
      for (const p of mat.parts) byZ.set(p.iso.z, (byZ.get(p.iso.z) || 0) + p.N);
      mat.ph = await Promise.all([...byZ].map(async ([z, N]) => ({ el: await need(symbolOf.get(z)), N })));
      await Promise.all([...byZ.keys()].map(async z => { const sym = symbolOf.get(z); if (!captured.has(sym)) putCapture(await load('capture/' + sym)); }));
      return mat;
    }

    /* ---------- the gamma rays of a neutron's capture ---------- */
    /* CapGam's lines of thermal capture, used at every energy of the neutron. A capture gives each line as often as
       CapGam says in proportion, with all of them scaled so that the energy adds up to what the capture releases
       (sn): where the listed lines carry less than that (the heavy nuclides, whose weak lines are not resolved) they
       are given more often, and where a dataset is only relative this is what normalizes it. The number of photons of
       one capture is drawn from Poisson's law with that mean, each photon's line by its share: the energy is right on
       average, not capture by capture, and what belongs together in a cascade is not kept together. */
    const captured = new Map();                // symbol -> Map(A -> { E (eV), cum, mean (photons per capture), sn, listed, scale })
    function putCapture(d) {
      const m = new Map();
      for (const s of d.iso) {
        let energy = 0;
        for (let k = 0; k < s.e.length; k++) energy += s.e[k] * s.i[k];
        const f = s.sn / energy, cum = new Float64Array(s.e.length);
        let c = 0;
        for (let k = 0; k < s.e.length; k++) cum[k] = (c += f * s.i[k]);
        m.set(s.a, { E: Float64Array.from(s.e, v => 1e3 * v), cum, mean: c, sn: s.sn, listed: s.listed, scale: s.normalized ? 100 * f : null, file: s.file });
      }
      captured.set(d.sym, m);
    }
    const linesOfCapture = iso => (captured.get(iso.sym) || new Map()).get(iso.a) || null;
    // 10B(n,alpha): the share that leaves 7Li in its first level, which gives one photon. The share: the library's two
    // cross sections at 0.0253 eV (3602.26 b of 3844.40 b, MT 801 and 800); the level's energy: ENSDF, eV.
    const B10 = { share: 3602.26 / (3602.26 + 242.1361), e: 477612 };
    /* The gamma rays of a fast neutron's other reactions: the library's own photon production, in two sets a nuclide as the
       neutron engine has two channels for them, n (a neutron comes out: inelastic, (n,2n)) and x (none does). At each of the
       set's neutron energies: photons per collision, and their shares over lines and bins. Between two energies one of them
       is drawn, by the distance in log energy. The number of photons is Poisson's, so energy is right on average. */
    const fasts = new Map();                   // symbol -> Map(A -> { n, x })
    function putFast(d) {
      const m = new Map(), lb = d.bins.map(Math.log);
      for (const s of d.iso) {
        const o = {};
        for (const c of ['n', 'x']) if (s[c]) {
          const { e, y, lines } = s[c], raw = Uint8Array.from(atob(s[c].w), q => q.charCodeAt(0)), w = new Uint16Array(raw.buffer), many = lines.length + d.bins.length - 1;
          const cum = Float64Array.from(w);
          for (let i = 0; i < cum.length; i++) if (i % many) cum[i] += cum[i - 1];
          o[c] = { le: e.map(Math.log), y, lines, lb, many, cum };
        }
        m.set(s.a, o);
      }
      fasts.set(d.sym, m);
    }
    const needFast = mat => Promise.all([...new Set(mat.parts.map(p => p.iso.sym))].map(async sym => { if (!fasts.has(sym)) putFast(await load('fast/' + sym)); }));
    // the photons of one collision at E; null where the library has none for the nuclide
    function fast(iso, channel, E, R) {
      const known = (fasts.get(iso.sym) || new Map()).get(iso.a), s = known && known[channel], x = Math.log(E), out = [];
      if (!s) return channel === 'n' && !(known && known.n) && iso.z > 4 ? null : out;      // the lightest have no levels to give any
      let j = s.le.length - 1;
      while (j >= 0 && s.le[j] > x) j--;
      if (j < 0) return out;
      const t = j < s.le.length - 1 ? (x - s.le[j]) / (s.le[j + 1] - s.le[j]) : 0, k = R() < t ? j + 1 : j;
      for (let n = poisson(t ? s.y[j] + t * (s.y[j + 1] - s.y[j]) : s.y[j], R); n > 0; n--) {
        const from = k * s.many, u = R() * s.cum[from + s.many - 1];
        let lo = 0, hi = s.many - 1;
        while (lo < hi) { const mid = (lo + hi) >> 1; if (s.cum[from + mid] > u) hi = mid; else lo = mid + 1; }
        const b = lo - s.lines.length;
        out.push(b < 0 ? s.lines[lo] : Math.exp(s.lb[b] + R() * (s.lb[b + 1] - s.lb[b])));
      }
      return out;
    }
    function poisson(mean, R) { const L = Math.exp(-mean); let k = 0, p = R(); while (p > L) { k++; p *= R(); } return k; }
    // the photons these neutron tracks give, by their collisions and their ends: [{ E: [eV], iso, p, L, fast, silent }]
    function born(tracks, R) {
      const out = [];
      for (const tr of tracks) {
        for (const q of tr.knocks || []) { const E = fast(q.iso, 'n', q.E, R); out.push({ p: q.p, L: q.L, iso: q.iso, E: E || [], silent: !E, fast: true }); }
        const f = tr.fate;
        if (f.kind !== 'end' || f.knocked) continue;
        const m = tr.x.length - 1, at = { p: [tr.x[m], tr.y[m], tr.z[m]], L: f.layer, iso: f.iso, E: [], silent: false, fast: false };
        if (f.rx === 1) {
          const s = linesOfCapture(f.iso);
          if (!s) at.silent = true;
          else for (let n = poisson(s.mean, R); n > 0; n--) {
            const u = R() * s.mean;
            let lo = 0, hi = s.cum.length - 1;
            while (lo < hi) { const mid = (lo + hi) >> 1; if (s.cum[mid] > u) hi = mid; else lo = mid + 1; }
            at.E.push(s.E[lo]);
          }
        } else if (f.rx === 2 && f.iso.z === 5 && f.iso.a === 10) { if (R() < B10.share) at.E.push(B10.e); }
        else if (f.rx === 2) { at.E = fast(f.iso, 'x', tr.Eend, R); at.fast = true; }
        else continue;
        out.push(at);
      }
      return out;
    }

    /* ---------- Compton scattering on a free electron (Klein and Nishina) ---------- */
    // the share of its energy a photon of E keeps, sampled; returns [share, cosine]
    const kn = [0, 0];
    function compton(E, R) {
      const k = E / MC2, e0 = 1 / (1 + 2 * k), a1 = -Math.log(e0), a2 = (1 - e0 * e0) / 2;
      for (;;) {
        const eps = R() * (a1 + a2) < a1 ? Math.exp(-R() * a1) : Math.sqrt(e0 * e0 + (1 - e0 * e0) * R());
        const t = (1 - eps) / (k * eps);
        if (1 - eps * t * (2 - t) / (1 + eps * eps) >= R()) { kn[0] = eps; kn[1] = 1 - t; return kn; }
      }
    }
    // the mean share of a photon's energy that a Compton scattering gives the electron
    function given(E) {
      const k = E / MC2, e0 = 1 / (1 + 2 * k), n = 400, h = (1 - e0) / n;
      let all = 0, lost = 0;
      for (let i = 0; i <= n; i++) {
        const eps = e0 + i * h, t = (1 - eps) / (k * eps), f = (1 / eps + eps) * (1 - eps * t * (2 - t) / (1 + eps * eps));
        const w = i === 0 || i === n ? 1 : i % 2 ? 4 : 2;
        all += w * f; lost += w * f * (1 - eps);
      }
      return lost / all;
    }

    /* ---------- kerma in air ---------- */
    // The energy a photon of E hands to electrons per g/cm2 of air, as a share of E (the mass energy-transfer
    // coefficient, cm2/g): all of it in a photoelectric absorption, the electron's share in a Compton scattering,
    // all but the two electron masses in a pair production. Tabulated once on 40 points a decade.
    let air = null;
    async function ready() {
      if (air) return;
      const parts = await Promise.all(AIR.map(async ([sym, w]) => ({ el: await need(sym), n: w * 0.602214076 / NIM.IDX.el[sym].w })));
      const n = Math.round(40 * Math.log10(EMAX / EMIN)), le = new Float64Array(n + 1), lk = new Float64Array(n + 1);
      for (let i = 0; i <= n; i++) {
        const E = Math.min(EMAX, EMIN * Math.pow(EMAX / EMIN, i / n)), g = given(E);
        let k = 0;
        for (const p of parts) { micro(p.el, E, one, 0); k += p.n * (one[2] + one[1] * g + one[3] * Math.max(0, 1 - 2 * MC2 / E)); }
        le[i] = Math.log(E); lk[i] = Math.log(k);
      }
      air = { le, lk, step: (le[n] - le[0]) / n };
    }
    function kappa(E) {
      const x = Math.min(Math.max((Math.log(E) - air.le[0]) / air.step, 0), air.le.length - 1.000001), i = Math.floor(x);
      return Math.exp(air.lk[i] + (x - i) * (air.lk[i + 1] - air.lk[i]));
    }

    /* ---------- one photon through a wall ---------- */
    function turn(d, c, phi) {                 // d becomes a direction at cosine c to itself
      const s = Math.sqrt(Math.max(0, 1 - c * c)), cp = Math.cos(phi), sp = Math.sin(phi), x = d[0], y = d[1], z = d[2];
      if (Math.abs(z) < 0.99999) {
        const q = Math.sqrt(1 - z * z);
        d[0] = x * c + s * (x * z * cp - y * sp) / q; d[1] = y * c + s * (y * z * cp + x * sp) / q; d[2] = z * c - s * q * cp;
      } else { d[0] = s * cp; d[1] = s * sp; d[2] = z > 0 ? c : -c; }
    }
    const wallOf = layers => { const edges = [0]; for (const L of layers) edges.push(edges[edges.length - 1] + L.d); return { kind: 'wall', layers, edges, d: edges[edges.length - 1] }; };
    /* A photon of E0 arrives at x = 0 heading +x. Followed: Compton scattering (the electron free and at rest),
       photoelectric absorption (the photon ends; no fluorescence), pair production (the photon ends and two photons of
       511 keV leave the spot back to back). A coherent scattering is passed over: the photon goes straight on.
       Not followed: electrons, and so no bremsstrahlung.
       Returns the photons: { fate: 'through' | 'back' | 'photo' | 'pair' | 'low', E (as it ended), cos (of its direction to
       +x), n (scatterings), layer, first, clean, x, y (vertices, if keep) }; `gave` fills with the energy left in each layer.
       With `from` ({ p, d, L }) the photon starts there, inside the wall, as one born of a neutron's capture does. */
    const c4 = new Float64Array(4);
    function shine(wall, E0, R, keep, gave, from) {
      const { layers, edges } = wall, out = [];
      const stack = [from ? { p: from.p.slice(), d: from.d, E: E0, L: from.L, first: true } : { p: [0, 0, 0], d: [1, 0, 0], E: E0, L: 0, first: true }];
      while (stack.length) {
        const b = stack.pop(), p = b.p, d = b.d;
        let E = b.E, L = b.L, n = 0, fate = null;
        const tr = { first: b.first, x: keep ? [p[0]] : null, y: keep ? [p[1]] : null };
        for (;;) {
          cross(layers[L].mat, E, c4);
          const S = c4[1] + c4[2] + c4[3];
          let fl = -Math.log(1 - R()) / S, hit = true;
          const db = d[0] > 0 ? (edges[L + 1] - p[0]) / d[0] : d[0] < 0 ? (edges[L] - p[0]) / d[0] : Infinity;
          if (fl >= db) { fl = db; hit = false; }
          p[0] += fl * d[0]; p[1] += fl * d[1]; p[2] += fl * d[2];
          if (!hit) {
            L += d[0] > 0 ? 1 : -1;
            if (L < 0) fate = 'back'; else if (L >= layers.length) fate = 'through';
            else continue;
          } else {
            const u = R() * S;
            if (u < c4[2]) { fate = 'photo'; if (gave) gave[L] += E; }
            else if (u < c4[2] + c4[3]) {
              fate = 'pair';
              if (gave) gave[L] += E - 2 * MC2;
              const c = 2 * R() - 1, s = Math.sqrt(1 - c * c), ph = 2 * Math.PI * R(), v = [c, s * Math.cos(ph), s * Math.sin(ph)];
              stack.push({ p: p.slice(), d: v, E: MC2, L, first: false }, { p: p.slice(), d: [-v[0], -v[1], -v[2]], E: MC2, L, first: false });
            } else {
              compton(E, R);
              if (gave) gave[L] += E * (1 - kn[0]);
              E *= kn[0]; n++;
              turn(d, kn[1], 2 * Math.PI * R());
              if (E < EMIN) { fate = 'low'; if (gave) gave[L] += E; }
              else if (keep) { tr.x.push(p[0]); tr.y.push(p[1]); }
            }
          }
          if (fate) break;
        }
        if (keep) { tr.x.push(p[0]); tr.y.push(p[1]); }
        tr.fate = fate; tr.E = E; tr.cos = d[0]; tr.n = n; tr.layer = Math.min(Math.max(L, 0), layers.length - 1);
        tr.clean = b.first && n === 0 && fate === 'through';
        out.push(tr);
      }
      return out;
    }

    /* ---------- counting ---------- */
    // lines: [[E, weight]]; a history is one photon of one line
    function GammaTally(wall, lines) {
      const sum = lines.reduce((s, l) => s + l[1], 0);
      const open = lines.reduce((s, l) => s + l[1] * l[0] * kappa(l[0]), 0) / sum;      // kerma per photon with no wall, eV cm2/g
      return {
        sent: 0, sentE: 0, through: 0, clean: 0, cleanE: 0, back: 0, ended: 0, throughE: 0, backE: 0, gave: new Float64Array(wall.layers.length),
        k: 0, k2: 0, open, kept: [],
        add(E0, R, keep) {
          const ps = shine(wall, E0, R, keep, this.gave);
          let score = 0, got = false;
          for (const q of ps) {
            if (q.fate === 'through') { this.throughE += q.E; score += q.E * kappa(q.E) / (q.cos < GRAZE ? GRAZED : q.cos); got = true; if (q.clean) { this.clean++; this.cleanE += q.E; } }
            else if (q.fate === 'back') this.backE += q.E;
          }
          this.sent++; this.sentE += E0; this.k += score; this.k2 += score * score;
          if (got) this.through++; else if (ps[0].fate === 'back') this.back++; else this.ended++;
          if (keep) this.kept.push(ps);
        },
        // kerma in air just behind the wall as a share of what it is with no wall, and its standard error
        kerma() {
          const n = this.sent, m = this.k / n, v = Math.max(0, this.k2 / n - m * m);
          return { share: m / this.open, error: Math.sqrt(v / n) / this.open };
        },
      };
    }
    /* The gamma rays of the neutrons sent, of their captures and their other reactions: each neutron's tracks (the engine's) are handed over as they end.
       The kerma in air just behind the wall is per neutron sent on each cm2 of the wall, in pGy cm2. */
    const PGY = 1.602176634e-4;                // pGy per eV/g
    function NeutronGammaTally(wall) {
      const more = (map, key, v) => map.set(key, (map.get(key) || 0) + v);
      return {
        sent: 0, captures: 0, silent: 0, dumb: 0, fast: 0, kFast: 0, born: 0,      // silent, dumb: captures and collisions without data
        bornE: 0, through: 0, throughE: 0, back: 0, backE: 0, k: 0, k2: 0,
        gave: new Float64Array(wall.layers.length), from: new Map(), reach: new Map(), mute: new Map(), still: new Map(), kept: [],
        add(tracks, R, keep) {
          let score = 0;
          const drawn = [];
          for (const at of born(tracks, R)) {
            if (!at.fast) this.captures++;
            if (at.silent) { if (at.fast) { this.dumb++; more(this.still, at.iso.name, 1); } else { this.silent++; more(this.mute, at.iso.name, 1); } continue; }
            if (at.fast) this.fast += at.E.length;
            for (const E of at.E) {
              const c = 2 * R() - 1, s = Math.sqrt(1 - c * c), ph = 2 * Math.PI * R();
              this.born++; this.bornE += E; more(this.from, at.iso.name, E);
              for (const q of shine(wall, E, R, keep, this.gave, { p: at.p, d: [c, s * Math.cos(ph), s * Math.sin(ph)], L: at.L })) {
                if (q.fate === 'through') { const v = q.E * kappa(q.E) / (q.cos < GRAZE ? GRAZED : q.cos); this.through++; this.throughE += q.E; score += v; if (at.fast) this.kFast += v; more(this.reach, at.iso.name, v); }
                else if (q.fate === 'back') { this.back++; this.backE += q.E; }
                if (keep) drawn.push(q);
              }
            }
          }
          this.sent++; this.k += score; this.k2 += score * score;
          if (keep) this.kept.push(drawn);
        },
        kerma() { const n = this.sent, m = this.k / n, v = Math.max(0, this.k2 / n - m * m); return { value: PGY * m, error: PGY * Math.sqrt(v / n) }; },
        most(map, n) { const all = [...map.values()].reduce((s, v) => s + v, 0); return [...map].sort((a, b) => b[1] - a[1]).slice(0, n).map(([name, v]) => [name, v / all]); },
      };
    }
    // what crosses untouched, exactly: e^(-sum of mu d) with every process in mu, by number and by kerma in air
    function narrow(wall, lines) {
      let n = 0, nd = 0, k = 0, kd = 0;
      const each = lines.map(([E, w]) => {
        let tau = 0;
        for (const L of wall.layers) tau += cross(L.mat, E, c4) * L.d;
        const t = Math.exp(-tau), kw = w * E * kappa(E);
        n += w * t; nd += w; k += kw * t; kd += kw;
        return { E, tau, share: t };
      });
      return { number: n / nd, kerma: k / kd, each };
    }
    // the same for neutrons: one energy, or the fission spectrum (midpoints of 3000 steps to 15 MeV)
    function narrowNeutron(wall, source) {
      if (!source.spectrum) return NIM.clean(wall, source.e);
      let s = 0, w = 0;
      for (let i = 0; i < 3000; i++) { const mev = (i + 0.5) * 0.005, f = cranberg(mev); s += f * NIM.clean(wall, mev * 1e6); w += f; }
      return s / w;
    }
    const share = (count, of) => ({ share: count / of, error: Math.sqrt(count * (1 - count / of)) / of });

    return {
      NIM, MC2, EMIN, EMAX, PRESETS, GAMMAS, NEUTRONS, LINE_FLOOR, LINE_EMIN, GRAZE, GRAZED,
      compile, ready, mu, cross, grid, kappa, given, compton, linesOf, fission, cranberg, wallOf, shine, GammaTally, narrow, narrowNeutron, share, elements,
      linesOfCapture, needFast, fast, born, NeutronGammaTally, B10, PGY,
    };
  }

  if (typeof module !== 'undefined' && module.exports) module.exports = make;
  else {
    root.SHIELD = make(root.NIM, async piece => {
      const answer = await fetch('../api/shielding/' + piece, { signal: AbortSignal.timeout(30000) }).catch(() => null);
      if (!answer || !answer.ok) throw new Error('The photon cross sections could not be loaded.');
      return answer.json();
    });
  }
})(typeof window !== 'undefined' ? window : globalThis);
