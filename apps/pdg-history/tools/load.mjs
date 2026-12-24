// Loads the baked data and the engine into Node, for tools/stats.mjs and tools/check.mjs.
// The page asks the site for the list of identifiers and for one particle or section at a time; these tools need all of
// it at once, and read it from the playground's work folder, where tools/bake.py puts it (data/work/, beside the
// databases; not served).
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const here = path.dirname(fileURLToPath(import.meta.url));
export const work = path.join(process.env.PLAYGROUND_DATA || path.join(here, '..', '..', '..', 'data'), 'work');
export let chunks;
try {
  globalThis.PDG_INDEX = JSON.parse(readFileSync(path.join(work, 'pdg-history-index.json'), 'utf8'));
  chunks = JSON.parse(readFileSync(path.join(work, 'pdg-history-entries.json'), 'utf8'));
}
catch (e) { console.log(`FAIL ${e.message}\n     build it: uv run python -m playground.build apps pdg-history`); process.exit(1); }
const make = createRequire(import.meta.url)('../core.js');
export const H = make(globalThis.PDG_INDEX);
export const chunkOf = (n) => chunks[H.nodes[n.root].id];
export function all(cb) {
  for (const n of H.nodes) { const c = chunkOf(n); if (c && c.q[n.id] && c.q[n.id].d) cb(n, H.quantity(n.id, c)); }
}
