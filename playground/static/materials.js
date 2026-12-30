// The page of all materials: those the reader saved, the folded groups, and a box that leaves only the rows with the
// words typed.
import { all, query } from './own.js';

const mine = document.querySelector('#mine'), saved = all();
if (saved.length) {
  mine.querySelector('tbody').append(...saved.map(m => {
    const row = document.createElement('tr'), name = document.createElement('th'), link = document.createElement('a'), made = document.createElement('td'), density = document.createElement('td');
    link.href = `material/own?${query(m)}`; link.textContent = m.name; made.textContent = m.made; density.textContent = m.density; density.className = 'num';
    name.append(link); row.append(name, made, density);
    row.dataset.words = `${m.name} ${m.made} ${m.state}`.toLowerCase();
    return row;
  }));
  mine.hidden = false;
  const line = document.querySelector('#c-yours');
  line.hidden = false; line.querySelector('span').textContent = saved.length;
}

const box = document.querySelector('.find'), input = box.querySelector('input'), said = box.querySelector('span');
const parts = [...document.querySelectorAll('.data > section')].map(section => ({ section, fold: section.querySelector('details'), rows: [...section.querySelectorAll('tbody tr')] }));
let before = null;                             // the groups that were open when the typing began
function filter() {
  const words = input.value.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  if (words.length && !before) before = parts.map(p => p.fold?.open);
  if (!words.length && before) { parts.forEach((p, i) => { if (p.fold) p.fold.open = before[i]; }); before = null; }
  document.querySelector('.data').classList.toggle('found', words.length > 0);
  let left = 0;
  for (const { section, fold, rows } of parts) {
    let here = 0;
    for (const row of rows) {
      const has = row.dataset.words.split(/[^a-z0-9]+/);
      row.hidden = !words.every(w => has.some(h => h.startsWith(w)));
      here += !row.hidden;
    }
    section.hidden = !here;
    if (words.length && fold) fold.open = true;
    left += here;
  }
  said.textContent = words.length ? left ? `${left} material${left > 1 ? 's' : ''}` : 'No such material' : '';
}
input.addEventListener('input', filter);
box.hidden = false;
if (input.value) filter();                     // the browser put back what was typed

// a link to a group opens it
function unfold(hash) { const fold = hash && document.getElementById(hash.slice(1))?.closest('.kind')?.querySelector('details'); if (fold) fold.open = true; }
document.querySelector('.contents').addEventListener('click', e => { const a = e.target.closest('a'); if (a) unfold(a.hash); });
unfold(location.hash);
