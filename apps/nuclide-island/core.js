// Nuclide Island: everything that is not drawing.
// Stands on two engines of the site, loaded before it: Decay Chains' (window.EWD: the nuclides, their isomers, branches and
// decay energies) and, once a fission is asked for, Reactor Antineutrinos' (window.RNU: the yields and the pairs of
// fragments). Checked by tools/check.mjs.
(function (root) {
  'use strict';
  const E = root.EWD, STABLE = E.STABLE;
  const LONG = Math.log10(1e9 * E.YEAR_S);            // log10 s: where the way of a fission product ends, a billion years

  // ---- the height of the land: the mass above the most bound nuclide of the same mass number, MeV ----
  const low = new Map();
  for (const u of E.nuc) if (u.me !== null && !(low.get(u.a)?.me <= u.me)) low.set(u.a, u);
  const above = (u) => u.me === null ? null : (u.me - low.get(u.a).me) / 1000;
  // One without a mass takes the mean of its neighbours', from those with a mass outwards. Only the drawing uses these.
  const key = (z, n) => z * 1000 + n, height = new Map();
  for (const u of E.nuc) if (u.me !== null) height.set(key(u.z, u.n), above(u));
  for (let left = E.nuc.filter((u) => u.me === null), k = 0; left.length && k < 20; k++) {
    const found = [];
    for (const u of left) {
      const v = [];
      for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) { const h = height.get(key(u.z + a, u.n + b)); if (h !== undefined) v.push(h); }
      if (v.length) found.push([u, v.reduce((s, x) => s + x) / v.length]);
    }
    for (const [u, h] of found) height.set(key(u.z, u.n), h);
    left = left.filter((u) => !height.has(key(u.z, u.n)));
  }

  // ---- the way down from a state: its most frequent decay, again and again ----
  // { states, steps, end }: a step is the branch taken (Decay Chains' form). end: 'stable', 'long' (lives longer than
  // `most`, log10 s), 'fission', 'none' (NuDat lists no decay) or 'unknown' (NuDat does not say what it leaves).
  function way(st, most = Infinity) {
    const states = [st], steps = [], been = new Set([st.id]);
    for (;;) {
      const at = states.at(-1), from = at.lt;
      if (from === STABLE) return { states, steps, end: 'stable' };
      if (from !== null && from > most) return { states, steps, end: 'long' };
      const b = E.branches(at).reduce((best, x) => !best || x.share > best.share ? x : best, null);
      if (!b) return { states, steps, end: 'none' };
      if (!b.to || been.has(b.to.id)) return { states, steps, end: b.end === 'fission' ? 'fission' : 'unknown' };
      states.push(b.to); steps.push(b); been.add(b.to.id);
    }
  }
  const released = (w) => w.steps.reduce((s, b) => s + (b.en ? b.en.q : 0), 0) / 1000;                 // MeV, all steps together
  const betas = (w) => w.steps.reduce((s, b) => s + (/^2B-/.test(b.code) ? 2 : /^B-/.test(b.code) ? 1 : 0), 0);

  // ---- the nuclides of one mass number, by Z ----
  const isobars = (a) => E.nuc.filter((u) => u.a === a && u.z > 0).sort((x, y) => x.z - y.z);
  const LAST = Math.max(...E.nuc.map((u) => u.a));

  // ---- one fission ----
  const FUELS = [['235U', 0], ['238U', 1], ['239Pu', 2], ['241Pu', 3]];                               // the order in RNU's yields
  const samplers = [];
  // The state a fragment of the library is in: its isomer if the network has one of that number, or the ground state.
  const stateOf = (f) => { const u = E.get(f.z, f.a - f.z); return u ? E.stateOf(u, f.m) || u.states[0] : null; };
  // { target, whole (the nucleus that splits), ways: [light, heavy], neutrons, prompt, later, betas }; energies in MeV
  function fission(M, fuel, rand) {
    const R = root.RNU, f = FUELS.find((x) => x[0] === fuel)[1], target = E.find(fuel).u, n = E.get(0, 1), draw = samplers[f] ??= R.sampler(M, f);
    for (;;) {
      const p = draw(rand), a = stateOf(p.light), b = stateOf(p.heavy);
      if (!a || !b || a.u.me === null || b.u.me === null) continue;                                   // a fragment NuDat has no mass of
      const ways = [a, b].map((s) => way(s, LONG));
      return { target, whole: E.get(target.z, target.n + 1), ways, neutrons: p.neutrons, prompt: (target.me + n.me - a.u.me - a.e - b.u.me - b.e - p.neutrons * n.me) / 1000,
        later: released(ways[0]) + released(ways[1]), betas: betas(ways[0]) + betas(ways[1]) };
    }
  }

  root.ISLE = { E, low, above, height, key, way, released, betas, isobars, LAST, LONG, FUELS, fission };
})(typeof window !== 'undefined' ? window : globalThis);
