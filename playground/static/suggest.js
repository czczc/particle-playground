// Suggestions under a search box as you type. A form opts in with data-suggest="<the address of /api/suggest>".
// They are plain links, after the input in the tab order; the arrow keys walk them too. Without this script
// the form still searches.
// An app's own box does something in the app instead of leading to a page. Its script sets, on the form,
//   form.suggestions = (items) => [{ label, note, pick }, ...]
// which turns what the site suggests into what the app can open: each is then a button, and pick() opens it.
for (const form of document.querySelectorAll('form[data-suggest]')) {
  const input = form.querySelector('input');
  const list = document.createElement('ul');
  const status = document.createElement('p');
  list.className = 'suggest';
  list.hidden = true;
  status.className = 'visually-hidden';
  status.setAttribute('role', 'status');
  form.append(list, status);

  let typing, request, announcing;
  const close = () => { request?.abort(); list.hidden = true; list.replaceChildren(); };

  async function suggest() {
    const q = input.value.trim();
    request?.abort();
    if (!q) return close();
    request = new AbortController();
    let items;
    try {
      const address = new URL(form.dataset.suggest, document.baseURI);
      address.searchParams.set('q', q);
      const answer = await fetch(address, { signal: request.signal });
      if (!answer.ok) return close();
      items = await answer.json();
    } catch {
      return;                        // overtaken by the next keystroke, or offline
    }
    if (form.suggestions) items = form.suggestions(items);
    list.replaceChildren(...items.map((item) => {
      const li = document.createElement('li'), a = document.createElement(item.pick ? 'button' : 'a');
      const label = document.createElement('span'), note = document.createElement('span');
      if (item.pick) { a.type = 'button'; a.addEventListener('click', () => { input.focus(); close(); item.pick(); }); }
      else a.href = item.url;
      label.textContent = item.label;
      note.textContent = item.note;
      a.append(label, note);
      li.append(a);
      return li;
    }));
    list.hidden = !items.length;
    clearTimeout(announcing);        // said once the typing pauses, not at every letter
    announcing = setTimeout(() => {
      status.textContent = items.length ? `${items.length} suggestion${items.length > 1 ? 's' : ''} below` : 'No suggestions';
    }, 700);
  }

  input.addEventListener('input', () => { clearTimeout(typing); typing = setTimeout(suggest, 120); });
  list.addEventListener('mousedown', (e) => e.preventDefault());      // a click must not take the focus out first
  form.addEventListener('focusout', (e) => { if (!form.contains(e.relatedTarget)) close(); });
  form.addEventListener('submit', () => { clearTimeout(typing); close(); });
  form.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !list.hidden) { close(); input.focus(); e.preventDefault(); }
    if (list.hidden || (e.key !== 'ArrowDown' && e.key !== 'ArrowUp')) return;
    const links = [...list.querySelectorAll('a, button')];
    const next = links.indexOf(document.activeElement) + (e.key === 'ArrowDown' ? 1 : -1);
    (links[next] ?? input).focus();
    e.preventDefault();
  });
}
