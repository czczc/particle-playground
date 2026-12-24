// What an app's page does first when its data is the site's: ask for it, say that it is waiting, and say so, with a
// way to try again, if it does not come. The scripts that read the data as they load are loaded after it.
//   import { ask, scripts } from '../static/app-data.js';
//   window.CHART = await ask('../api/chart-of-nuclides/chart', document.querySelector('#caption'), 'the chart');
//   await scripts('core.js', 'app.js');

// The answer of an address of the API. `where` is an element for the two messages; `what` names the data ("the chart").
// A failure is announced there and thrown again, which stops the page's script: without its data there is no page.
export async function ask(address, where, what) {
  where.textContent = `Loading ${what}…`;                 // not announced: it is gone in a moment
  try {
    const answer = await fetch(address, { signal: AbortSignal.timeout(30000) });
    if (!answer.ok) throw new Error(`${answer.status} from ${answer.url}`);
    return await answer.json();
  } catch (e) {
    const again = document.createElement('button');
    again.type = 'button';
    again.textContent = 'Try again';
    again.addEventListener('click', () => location.reload());
    where.setAttribute('role', 'alert');
    where.replaceChildren(`${what[0].toUpperCase()}${what.slice(1)} could not be loaded: the site did not answer. `, again);
    throw e;
  }
}

// Plain scripts of the page, one after another, each run before the next is fetched.
export async function scripts(...names) {
  for (const src of names) {
    await new Promise((ok, fail) => {
      const s = document.createElement('script');
      s.src = src; s.onload = ok; s.onerror = fail;
      document.body.append(s);
    });
  }
}
