# Particle Pins

> In Particle Playground this app's data is built from the site's databases:
> `uv run python -m playground.build apps particle-pins`. Where the text below speaks of downloading
> or of `tools/raw/`, it describes the copy in the exhibition, where the app was first made.
>
> The pins are not a file of the app's any more: the page asks the site for them as it starts
> (`/api/particle-pins/pins`), and `tools/bake.py` writes them as the tables `particle_pins_pin`, `_left` and
> `_info` in the site's `data/apps.sqlite`. So this copy needs the site running and does not work opened as a
> file from disk; the exhibition's copy still does.

A chart of the particles: every entry of the 2026 *Review of Particle Physics* that has a mass
(397 of 438), as an enamel pin on a felt board, coloured by its quarks. Two arrangements of the
same pins: mass against lifetime, and spin against mass squared, where relatives line up on
Regge trajectories.

Open `index.html`. It needs the network for three.js (jsDelivr) and two Google fonts.

## Files

- `index.html`: the page and its script (three.js scene, tapes, cards). `style.css`.
- `core.js`: the numbers, free of drawing: names, lifetimes, places, threads and fits, search.
- `tools/bake.py`: `python3 -I tools/bake.py /path/to/pdgall-2026.0.sqlite /path/to/apps.sqlite` (`-v` lists every pin).
  In the exhibition it writes `data.js`; here, the tables.
- The site's tests (`tests/test_apps.py`) compare every number and spin the API gives with its row in the SQLite file.
- `tools/check.mjs`: `node tools/check.mjs`, the engine against known values. It asks the site for the pins as the
  page does, so the site has to be running (`uv run pytest` starts one for it).

Address: `#v=life|spin`, `r=light|charm|beauty|upsilon` (stretch of the spin view), `p=` a PDG
identifier, `t=` a thread, `own=` identifiers of your own thread, `k=` what is picked out.

## Rules that are this page's

- The value is the one the file flags as the entry's default, Summary Table row first. A range
  uses the PDG's own estimate if printed, else its middle, and gets a pewter rim. Neutral charge
  state first. T_cc(3875) uses the real part of its pole. K_S and K_L have the K0 mass.
- Lifetime = hbar / width. A width limit puts the pin at the shortest lifetime allowed.
- Quark content is read from the names; u and d share a colour, s mixing in eta, f, h is not drawn.
- The twelve threads are the usual sequences, chosen by hand in `core.js`, fitted by unweighted
  least squares of J on M^2. The string numbers are the classical massless-end string,
  J = M^2 / (2 pi sigma), shown only for u, d, s.
- "String your own" dims pins that cannot share a trajectory with the first one pressed (`fits` in
  `core.js`: same quarks and isospin; P, C, G kept for an even step in spin, all turned for an odd
  one). It advises only: dimmed pins can be pressed. Excitation level is not judged.
- The file names entry B205 (4466 MeV) P_ccbar(4312)+ a second time; its decay modes say
  P_ccbar_s(4459)0, which is used here.

Data: F. Takahashi et al. (Particle Data Group), Int. J. Mod. Phys. A 41, 2630011 (2026), CC BY 4.0.
Not a PDG product.
