/* One capture at a time: the level scheme of a dataset and the walk down it. No drawing.
   Reads window.CORE (core.js) and asks the site's API for the level schemes, one dataset at a time; exposes
   window.CASCADE. Runs under node for tools/check.mjs. */
(function (root) {
  'use strict';
  const { DS } = root.CORE;
  const U = 931494.10242;

  // The schemes are the site's (its tables capture_skyline_*, which tools/bake_levels.py writes and describes).
  // load(d) fetches what scheme(d) reads, and with the first one the list of all schemes in brief.
  const API = root.CAPTURE_API || '../api/capture-skyline/';
  const LV = {}; let BRIEF = null;               // by CapGam's file name: the schemes fetched so far, and all of them in brief
  const ask = async path => {
    const r = await fetch(API + path, { signal: AbortSignal.timeout(20000) });
    if (!r.ok) throw new Error(`${r.status} from ${r.url}`);
    return r.json();
  };
  async function load(d) {
    const [brief, raw] = await Promise.all([BRIEF || ask('levels'), LV[d.file] || ask('levels/' + encodeURIComponent(d.file))]);
    BRIEF = brief; LV[d.file] = raw;
  }
  // what the list of all schemes says of a dataset's, without fetching it; null until the first load
  const brief = d => { if (!BRIEF) return null; const [levels, cap, gs] = BRIEF[d.file]; return { levels, cap, gs }; };

  // the scheme of one dataset: levels, and for every level the ways out with their odds
  function scheme(d) {
    const raw = LV[d.file];
    const lv = raw.lv.map(([e, txt, j, doubt], k) => ({ k, e, txt, j, doubt: !!doubt, out: [], wsum: 0 }));
    const trans = [];
    for (const [from, to, tok, ri, cc, share] of raw.g) {
      const E = parseFloat(tok), alpha = cc == null ? 0 : cc;
      // odds of taking this way out: photons + conversion electrons, so RI x (1 + alpha)
      const w = ri == null ? 0 : ri * (1 + alpha) * share;
      const t = { id: trans.length, from, to, tok, E, ri, cc, share, w, photon: 1 / (1 + alpha), primary: from === raw.cap };
      trans.push(t); lv[from].out.push(t); lv[from].wsum += w;
    }
    const s = { d, A: raw.A, lv, trans, cap: raw.cap, gs: raw.gs, nr: raw.nr, unplaced: raw.un, extra: raw.extra, sn: d.sn };
    if (s.cap >= 0) flow(s);
    return s;
  }

  // run the scheme "forever": how much of every capture passes each level and each transition
  function flow(s) {
    const order = s.lv.filter(l => l.e != null).sort((a, b) => b.e - a.e);
    for (const l of s.lv) { l.pop = 0; l.stuck = 0; }
    for (const t of s.trans) t.flow = 0;
    s.lv[s.cap].pop = 1;
    let lost = 0, photons = 0, eGamma = 0, eElectron = 0, eRecoil = 0;
    for (const l of order) {
      if (!l.pop) continue;
      if (l.k === s.gs) continue;
      if (!(l.wsum > 0)) { l.stuck = l.pop; continue; }
      for (const t of l.out) {
        if (!t.w) continue;
        t.flow = l.pop * t.w / l.wsum;
        photons += t.flow * t.photon; eGamma += t.flow * t.photon * t.E; eElectron += t.flow * (1 - t.photon) * t.E;
        eRecoil += t.flow * t.E * t.E / (2 * s.A * U);
        if (t.to >= 0) s.lv[t.to].pop += t.flow; else lost += t.flow;
      }
    }
    const stuck = s.lv.filter(l => l.stuck > 0).map(l => ({ level: l, p: l.stuck })).sort((a, b) => b.p - a.p);
    // what the dataset says of its own primaries: photons and electrons per 100 captures leaving the capture state
    let coverage = null;
    if (s.nr != null) { coverage = 0; for (const t of s.lv[s.cap].out) if (t.ri != null) coverage += t.ri * (1 + (t.cc || 0)) * t.share * s.nr; }
    // does the walk give back the listed intensities? compare, for lines listed at 1 per 100 captures or more
    let worst = null, nCmp = 0, within = 0;
    if (s.nr != null && coverage > 0) {
      for (const t of s.trans) {
        if (t.ri == null || t.primary) continue;
        const listed = t.ri * t.share * s.nr; if (listed < 1) continue;
        const walked = t.flow * t.photon * coverage, r = walked / listed;
        nCmp++; if (r > 0.8 && r < 1.25) within++;
        if (!worst || Math.abs(Math.log(r || 1e-9)) > Math.abs(Math.log(worst.r || 1e-9))) worst = { t, r, listed, walked };
      }
    }
    s.stats = { reach: s.gs >= 0 ? s.lv[s.gs].pop : 0, stuck, stuckP: stuck.reduce((a, b) => a + b.p, 0) + lost, lost, photons, eGamma, eElectron, eRecoil, coverage, worst, nCmp, within };
    return s;
  }

  // one capture: walk from the capture state down, choosing each way out by its odds
  function capture(s, rnd) {
    rnd = rnd || Math.random;
    const steps = []; let l = s.lv[s.cap], end = 'ground';
    for (let guard = 0; guard < 200; guard++) {
      if (l.k === s.gs) break;
      if (!(l.wsum > 0)) { end = 'stuck'; break; }
      let u = rnd() * l.wsum, pick = null;
      for (const t of l.out) { if (!t.w) continue; pick = t; u -= t.w; if (u <= 0) break; }
      steps.push({ t: pick, kind: rnd() < pick.photon ? 'gamma' : 'electron' });
      if (pick.to < 0) { end = 'lost'; break; }
      l = s.lv[pick.to];
    }
    const sum = steps.reduce((a, st) => a + st.t.E, 0);
    return { steps, end, at: l, sum, left: end === 'ground' ? 0 : (end === 'lost' ? null : l.e) };
  }

  // the commonest whole routes, by multiplying odds (depth-first, strongest first, with a cut)
  function routes(s, max) {
    const found = [];
    (function go(l, p, path) {
      if (p < 2e-4 || path.length > 12) return;
      if (l.k === s.gs || !(l.wsum > 0)) { found.push({ p, path: path.slice(), end: l.k === s.gs ? 'ground' : 'stuck' }); return; }
      for (const t of l.out) { if (!t.w) continue; path.push(t); if (t.to >= 0) go(s.lv[t.to], p * t.w / l.wsum, path); path.pop(); }
    })(s.lv[s.cap], 1, []);
    return found.sort((a, b) => b.p - a.p).slice(0, max || 8);
  }

  // which datasets can be walked at all, and how well (s: a scheme, or one in brief)
  function grade(s) {
    if (s.cap < 0) return { ok: false, why: 'This dataset does not place its gamma rays from a capture state, so a capture cannot be followed.' };
    if (s.gs < 0) return { ok: false, why: 'This dataset has no ground state among its levels.' };
    return { ok: true };
  }

  const cache = new Map();
  const get = d => { if (!cache.has(d.k)) cache.set(d.k, scheme(d)); return cache.get(d.k); };
  root.CASCADE = { load, brief, scheme: get, capture, routes, grade, flow };
})(typeof window !== 'undefined' ? window : globalThis);
