// Loads the baked data and the engine into Node, for tools/stats.mjs and tools/check.mjs.
import { readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const here = path.dirname(fileURLToPath(import.meta.url));
const data = path.join(here, '..', 'data');
vm.runInThisContext(readFileSync(path.join(data, 'index.js'), 'utf8'));
export const chunks = {};
globalThis.PDG_CHUNK = (root, c) => { chunks[root] = c; };
for (const f of readdirSync(path.join(data, 'p'))) vm.runInThisContext(readFileSync(path.join(data, 'p', f), 'utf8'));
const make = createRequire(import.meta.url)('../core.js');
export const H = make(globalThis.PDG_INDEX);
export const chunkOf = (n) => chunks[H.nodes[n.root].id];
export function all(cb) {
  for (const n of H.nodes) { const c = chunkOf(n); if (c && c.q[n.id] && c.q[n.id].d) cb(n, H.quantity(n.id, c)); }
}
