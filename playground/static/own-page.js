// The pages of a reader's own materials: the button that saves one, and the list of those saved.
import { all, query, remove, save } from './own.js';

const button = document.querySelector('[data-own]');
if (button) {
  const mine = JSON.parse(button.dataset.own), said = document.querySelector('#own-said');
  const kept = () => all().some(m => m.name === mine.name && query(m) === query(mine));
  const show = () => { button.textContent = kept() ? 'Remove from this browser' : 'Save in this browser'; };
  button.addEventListener('click', () => {
    const had = kept(), done = had ? remove(mine.name) : save(mine);
    said.textContent = !done ? 'This browser does not keep data. Bookmark this page instead.' : had ? 'Removed.' : 'Saved. The apps now list it.';
    show();
  });
  show();
  button.hidden = false;
}

const list = document.querySelector('#own-list');
if (list) {
  const draw = () => {
    const saved = all();
    document.querySelector('#own-none').hidden = saved.length > 0;
    list.replaceChildren(...saved.map(m => {
      const li = document.createElement('li'), a = document.createElement('a'), b = document.createElement('b'), what = document.createElement('span'), x = document.createElement('button');
      a.href = `?${query(m)}`; b.textContent = m.name; what.textContent = `${m.made}, ${m.density} g/cm³`;
      a.append(b, what);
      x.type = 'button'; x.textContent = 'Remove'; x.setAttribute('aria-label', `Remove ${m.name}`);
      x.addEventListener('click', () => { remove(m.name); draw(); (list.querySelector('button') || document.querySelector('#own-made')).focus(); });
      li.append(a, x);
      return li;
    }));
  };
  draw();
}
