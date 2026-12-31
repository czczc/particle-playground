# Capture Skyline

> The first form of Neutron Captures, which is now the app in `apps/neutron-captures/`. That one loads this one's `core.js` and
> `cascade-core.js` and links to the flat level scheme here. The city stands in the home page's gallery.

> In Particle Playground the app has no data file of its own. Both views ask the site for the datasets as they
> start (`/api/capture-skyline/datasets`): the site packs them from its CapGam and NIST tables as `tools/bake.py`
> did in the exhibition (`playground/capture.py`; that script is not kept here). The second view also asks for the
> level schemes (`/api/capture-skyline/levels`, and `/api/capture-skyline/levels/<dataset>` when a nucleus is
> chosen), which `tools/bake_levels.py` writes as tables in the site's `data/apps.sqlite`
> (`uv run python -m playground.build apps capture-skyline`). So this copy needs the site running and does not work
> opened as a file from disk; the exhibition's copy still does. Where the text below speaks of downloading, of
> `tools/raw/` or of `data.js`, it describes that copy.
>
> One thing reads differently here: About gives the day CapGam was read as the day the site's database records
> (1 December 2026). The file `data.js` carried the day it was built instead.

Every thermal-neutron capture gamma ray in CapGam, drawn as a city at night.

- One tower per CapGam dataset (287), in order of Z, then A. Its roof is the neutron separation energy of the
  nucleus that is made, a lit floor is a gamma ray at that energy, and its width follows log10 of the thermal
  capture cross section.
- Look up a nucleus, look up a gamma energy across all datasets, or type a material and see how its captures
  are shared among isotopes and which lines come out.
- A link remembers the state: `#n=Ar40`, `#e=2223.2&tol=1`, `#m=H2O 99.9 + Gd 0.1`.

## The second view: one capture at a time (`cascade.html`)

A 3D model of one nucleus. The ladder is its level scheme, with the capture state as the red shelf on top; a marble
falls from shelf to shelf and each fall is a gamma ray. Every capture leaves a stack of blocks on the wall, one block
per fall, spanning the two levels of that fall, so every stack is exactly as tall as the ladder however it is split.
A link opens it on a nucleus: `cascade.html#n=Ar40`.

CapGam cannot drive this, because it lists gamma rays without the level each one leaves. The ladders come from the
same 287 datasets in ENSDF (the distribution of 7 December 2026), which CapGam is built from. `tools/bake_levels.py`
finds each dataset by its name, checks its gamma rays against CapGam's list, and writes the tables
`capture_skyline_scheme`, `_level` and `_gamma` in the site's `data/apps.sqlite`.

- 268 datasets have exactly CapGam's gamma rays; in 19 ENSDF has a few more (kept, and listed under `extra`).
- 246 datasets have a capture state with gamma rays under it and can be walked. In 261 of the 287, the gamma rays
  under the capture state are exactly the ones CapGam flags as primary.
- A capture is a random walk (`cascade-core.js`, function `capture`): from each level one way down is drawn with odds
  RI x (1 + conversion coefficient). A gamma ray placed under several levels with its intensity not divided
  (ENSDF's `&` and `*`) is shared equally among them.
- Every walk starts with a listed primary. The card shows how many primaries per 100 captures the dataset lists
  (93.3 for 40Ar, 18.2 for 157Gd); the missing ones are not invented.
- The final level of a gamma ray is the level nearest to (level energy - gamma energy - recoil), or the one ENSDF
  names with `FL=`. Four gamma rays fit no level within 6 keV.

### The level scheme, flat, and as a PDF

The "Level scheme" button draws the classic diagram: levels as horizontal lines with spin and parity on the left
and energy on the right, an arrow per gamma ray, and its energy and intensity written upright above its column.
A link opens straight on it: `cascade.html#n=Ar40&scheme=1`. "Export PDF" saves the same drawing as a one-page
vector PDF, sized to the drawing. `scheme2d.js` makes one layout and writes it either as SVG or as PDF (lines,
filled arrowheads and Courier lettering, written by hand, no library). Dense schemes can be cut to the gamma rays
taken in at least 5%, 1% or 0.1% of captures; only the levels those touch are drawn. Levels sit at their
energies, pushed apart where their lettering would touch.

The shelves of the 3D ladder are panes of glass with a solid front and back edge, so the strings stay in view.

## Where the numbers come from

| What | Source |
|---|---|
| Gamma energies, intensities, primary flags, normalization, cross sections, ENSDF links | CapGam's REST API, <https://www.nndc.bnl.gov/capgam/> (NNDC, Brookhaven; built from ENSDF). Cross sections there are from Mughabghab's *Atlas of Neutron Resonances* (NSR key 2006MuZX). |
| Level schemes (which level each gamma ray leaves), conversion coefficients | ENSDF distribution `ensdf_261207.zip`, <https://www.nndc.bnl.gov/ensdfarchivals/> (NNDC, Brookhaven) |
| Atomic masses and natural abundances | NIST, *Atomic Weights and Isotopic Compositions with Relative Atomic Masses* (all isotopes, linearized ASCII output) |
| Roof of a tower | computed: (M(target) + m_n - M(product)) c², with m_n = 1.00866491595 u and 1 u = 931494.10242 keV (CODATA 2018) |

Nothing from CapGam is changed. Energies are shown as the evaluator wrote them, `4745.0 8` as `4745.0(8)`.
"Per 100 captures" is shown only where the dataset has a normalization factor, which is CapGam's own rule;
otherwise intensities are relative to the dataset's strongest line.

## How a material is mixed

`core.js`, function `mix`. For each isotope: (moles of its element) x (natural abundance) x (cross section), divided
by the total. An isotope that is not in CapGam, or has no cross section there, is left out and named on the page.
CapGam lists radiative capture only, so absorption by (n,p), (n,alpha) or fission is not counted; the page says so
when the formula holds He, Li, B, N or U. For a target with several datasets the mix reads one: the one with most
intensities, or a PRIMARY and SECONDARY pair together.

## Things in the data worth knowing

- 27 targets have two datasets (primary and secondary lists, or a coincidence measurement beside the main one).
  Each is its own tower, standing against its twin.
- 92 of the 287 datasets have no normalization. 6 have no cross section.
- Two datasets list a line above the roof: 40Ar (6142.0 keV against 6098.9) and 162Dy (6294.8 against 6271.0).
- For 10 normalized datasets the listed lines add up to more than 110% of the roof (29Si, 90Zr, 144Nd, 144Sm,
  162Dy, 171Yb, 190Os, 193Ir, 196Pt, 238U). The page says so on their cards. `node tools/check.mjs` prints both lists.

## Rebuilding

```sh
python3 tools/fetch.py    # downloads into tools/raw/ (one request per dataset, about two minutes, and the ENSDF archive, 42 MB)
python3 tools/bake.py     # writes data.js
python3 tools/bake_levels.py   # writes the level schemes (in Particle Playground: tables in data/apps.sqlite)
node tools/check.mjs      # checks the numbers (in Particle Playground it asks the site for the level schemes, so the site has to be running; `uv run pytest` starts one for it)
```

`tools/` is not part of the page and is not deployed.
