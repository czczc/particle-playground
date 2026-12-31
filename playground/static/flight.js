// The flight between the home page's map and Nuclide Island, which are two pages: "Fly over in 3D" there, "Land" here.
// The page left behind fades its names away and puts the land where the other page has it. The browser's own transition
// between pages (static/flight.css asks for it) then keeps its picture on the screen until the next page has drawn the same
// land and says so. Without that transition the pages still follow each other, with a blink.
//   <script src="…/flight.js" data-page="home"></script>          in the head, before the first picture; or "island"
//   FLIGHT.due        the flight that led here, { land }, or null
//   FLIGHT.arrived()  the land is drawn: lets the old picture go, and resolves when it is gone
//   FLIGHT.leave(to, address, wait)  off to the other page, after the names had `wait` ms to fade; to the home page by going back, if
//                     the visitor came from there, so that it is as they left it
//   FLIGHT.land       where the home page has its land on the screen, as last seen: { x, y, w, h, up, W, H }, or null. `up`: how
//                     far that page was scrolled, W and H: the window
(function () {
  'use strict';
  const page = document.currentScript.dataset.page, root = document.documentElement, calm = matchMedia('(prefers-reduced-motion: reduce)');
  const read = (k) => { try { return JSON.parse(sessionStorage.getItem(k)); } catch { return null; } };
  const keep = (k, v) => { try { v === null ? sessionStorage.removeItem(k) : sessionStorage.setItem(k, JSON.stringify(v)); } catch { /* no storage: no flight, only a page */ } };
  const claim = () => { const f = read('flight'); if (f) keep('flight', null); return f && f.to === page && Date.now() - f.at < 20000 && !calm.matches ? f : null; };
  let change = null, late = 0;
  const FLIGHT = window.FLIGHT = {
    due: claim(), calm,
    get land() { return read('flight-land'); }, set land(v) { keep('flight-land', v); },
    arrived() { clearTimeout(late); root.classList.remove('arriving'); return change ? change.finished.catch(() => {}) : Promise.resolve(); },
    leave(to, address, wait = 0) {
      root.classList.add('leaving');
      setTimeout(() => {
        keep('flight', { to, at: Date.now() });
        const nav = window.navigation, before = nav?.entries?.()[nav.currentEntry.index - 1]?.url;
        if (to === 'home' && before && new URL(before).pathname === new URL(address, location.href).pathname) history.back(); else location.assign(address);
      }, wait);
    },
  };
  const wait = () => { root.classList.add('arriving'); clearTimeout(late); late = setTimeout(FLIGHT.arrived, 9000); };
  const skip = (t) => { t.ready.catch(() => {}); t.finished.catch(() => {}); t.skipTransition(); };                // every other way between the two pages
  let kept = false;
  if (FLIGHT.due) wait();
  addEventListener('pageswap', (e) => { if (e.viewTransition && !root.classList.contains('leaving')) skip(e.viewTransition); });
  addEventListener('pagereveal', (e) => {
    change = e.viewTransition; if (change && !FLIGHT.due) { skip(change); change = null; }
    if (kept) { kept = false; FLIGHT.due = null; requestAnimationFrame(FLIGHT.arrived); }
  });
  // A page the browser had kept comes back as it was left, its land drawn and its names faded. This comes before pagereveal.
  addEventListener('pageshow', (e) => {
    if (!e.persisted) return;
    FLIGHT.due = claim(); root.classList.remove('leaving'); dispatchEvent(new Event('backagain'));
    if (FLIGHT.due) { wait(); kept = true; if (!('onpagereveal' in window)) FLIGHT.arrived(); }
  });
})();
