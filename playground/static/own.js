// The materials a reader has saved, kept in their own browser (localStorage) and nowhere else. A material is its recipe:
//   { name, made: "H2O 90 + NaCl 10", density: "1.07", state: "solid" | "liquid" | "gas", i: "" }
// i is a mean excitation energy in eV, or nothing. The page of one is /material/own?made=…&density=… (own.py).
const KEY = 'particle-playground-own-materials', MOST = 100;
const FIELDS = ['made', 'density', 'state', 'i', 'name'];
const plain = m => Object.fromEntries(FIELDS.map(k => [k, String(m[k] ?? '').trim()]));

export function all() {
  try {
    const kept = JSON.parse(localStorage.getItem(KEY));
    return Array.isArray(kept) ? kept.filter(m => m && m.name && m.made && +m.density > 0).map(plain) : [];
  } catch { return []; }
}
function keep(list) {
  try { localStorage.setItem(KEY, JSON.stringify(list.slice(0, MOST))); return true; } catch { return false; }       // private windows, or full
}
// Saves a material under its name, in place of one with that name. False where the browser keeps nothing.
export const save = m => keep([plain(m), ...all().filter(o => o.name !== plain(m).name)]);
export const remove = name => keep(all().filter(o => o.name !== name));
export const query = m => new URLSearchParams(Object.entries(plain(m)).filter(([, v]) => v)).toString();
export const read = text => { const q = new URLSearchParams(text), m = plain(Object.fromEntries(q)); return m.made && +m.density > 0 ? m : null; };
