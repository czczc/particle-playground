# Chart of Nuclides

> In Particle Playground this app's data is built from the site's databases:
> `uv run python -m playground.build apps chart-of-nuclides`. Where the text below speaks of downloading
> or of `tools/raw/`, it describes the copy in the exhibition, where the app was first made.
>
> The chart's data is not a file of the app's any more: the page asks the site for it as it starts
> (`/api/chart-of-nuclides/chart`), and `tools/bake.py` writes it as the tables `chart_of_nuclides_nuclide`,
> `_element` and `_info` in the site's `data/apps.sqlite`. So this copy needs the site running and does not work
> opened as a file from disk; the exhibition's copy still does.
>
> Find suggests nuclides as you type. The names come from the site (`/api/suggest?kind=nuclide`, shown by the
> site's `static/suggest.js`); the page keeps those it can open and writes each with its own half-life.

The chart of nuclides as one journal figure whose caption is the controls.
A link remembers the figure: `index.html#c=Eth(nu,e-)&w=abund>0&p=71Ga`.

## What is on the page

- **(a) the chart.** Scroll or pinch to zoom, drag to move. The squares fill in as they grow: name, then half-life and
  leading mode, then every decay branch with its Q value, isomers, γ lines, mass excess, separation energies.
  Coloured by decay mode it follows the printed wall charts (black stable, blue β−, red ε/β+, yellow α, green fission);
  a corner in a second colour is a second mode (small under 5%), a black bar a radioactive nuclide found in nature.
- **(b), (c) the cuts.** The quantity the chart is coloured by (or the half-life, when the colour is not a number),
  along the row and the column through the nuclide under the pointer or the pinned one. The points sit under and
  beside their squares and follow the zoom.
- **Table I and (d).** Click a square: its numbers, links to its decay chain (`../decay-chains/`), to its neutron
  capture γ rays (`../capture-skyline/`, for the 260 nuclides CapGam has as a target) and to NuDat's pages, and the
  mass excess of its isobars.
- **The caption.** "coloured by …" opens a formula field with a menu; "Shown: …" opens a condition; the scale words
  switch linear and logarithmic, whole chart and this view; "Add your own nuclides" takes a pasted list.
- **Export.** SVG and PNG of the figure with its caption (the SVG is the same drawing, written through a second
  "pen"), CSV of the nuclides shown with the value of the formula, and a link.

## Formulas

Names (`t`, `qb`, `sn`, `s2n`, `me`, `bea`, `e2`, `fy235`, `year`, … the About box lists all), arithmetic,
comparisons, `and or not`, numbers with units (`3 d`, `1.5 MeV`, `10 My`, `5%`), and:

- `Q(in,out)`, `Eth(in,out)`: the Q value and the laboratory threshold of a reaction on every nuclide, from the
  mass excesses. Particles `n p d t h a g`, with counts (`2n`, `np`); and `(nu,e-)`, `(nubar,e+)`, `(e,nu)`.
- `at(dz,dn,x)`: x at a neighbour, so `s2n - at(0,2,s2n)` is the two-neutron shell gap. `M(dz,dn)` is its mass excess.
- `br(a)`, `br(b-)`, `br(bn)` …: the share of a decay mode. `gamma(E,dE)`: has a γ line near E.
- `my`, `mine`: the visitor's own numbers and list.

## Files

- `index.html`, `style.css`, `app.js` (drawing and controls).
- `core.js`: the data columns, the formula language, reactions, finding, formatting. No drawing.
- The data (1.5 MB as the page receives it): NuDat's chart data packed by `tools/bake.py`; in the exhibition the file
  `data.js`, here the tables above.
- `tools/fetch.py` downloads NuDat's `data/output.json` (12 MB) into `tools/raw/` (not in git).
  `tools/bake.py [date]` packs it; it also reads `../decay-chains/data.js` and that app's lines for the γ lines
  (in Particle Playground the table `decay_chains_line` in `data/apps.sqlite`; in the exhibition `lines.js`), and
  `../capture-skyline/data.js` for which nuclides have a capture dataset.
  `node tools/check.mjs` checks the result; here it asks the site for the data as the page does, so the site has to
  be running (`uv run pytest` starts one for it).

## Sources and what is worked out here

NuDat 3 (National Nuclear Data Center, Brookhaven), https://www.nndc.bnl.gov/nudat3/ , file dated 23 November 2026:
3,614 nuclides, 253 stable, 2,892 more with a half-life, 3,355 with a mass excess. γ lines: ENSDF decay datasets,
distribution of 7 December 2026, as read for `decay-chains/`.

- Everything in `data.js` except the γ lines is NuDat's number, unchanged (the site's tests compare 28,431 of them with
  NuDat in the database).
- Reaction Q values use NuDat's atomic mass excesses, ground state to ground state. `check.mjs` compares them with
  the columns NuDat lists itself (Sn, Sp, S2n, S2p, Qα, Qε, Qβ−, Qβ+): they agree within 1.4 keV over about 3,000
  nuclides each. The threshold is the exact kinematic one for a target at rest; no Coulomb barrier, no selection
  rules. Neutrino capture is to the product's ground state.
- 807 mass excesses are from systematics. Table I marks them, and `#` marks them in a square; a colour computed
  from one is not marked.
- γ lines are per 100 decays of the nuclide: ENSDF's intensity times NuDat's share of the mode. Lines sent out by a
  shorter-lived isomer of the product are included once per decay that feeds it and marked (¹³⁷Cs: 661.66 keV,
  85.1). Kept: lines of at least 1 per 100 decays, or the three strongest; for datasets without a normalization the
  four strongest, marked relative. 1,760 nuclides have lines, 17,006 lines in all.
  Known gap, inherited from the decay-chains lines: where a level below an isomer is also fed promptly, the prompt
  part of its line can be missing (⁹⁹Mo shows 140.51 keV at 78.1 per 100 decays, all of it through ⁹⁹ᵐTc).
- Colour scales run from the 2nd to the 98th percentile of the nuclides shown. Ramps: matplotlib's viridis and
  ColorBrewer's red–blue.

## Checked

`node tools/check.mjs` (the data against NuDat is in the site's tests, `tests/test_apps.py`): reaction Q against NuDat's columns; known values (deuteron
binding 2224.57 keV, inverse beta decay threshold 1806.08, ⁷¹Ga 232.47, ³⁷Cl 813.88, d–t 17589.30, ¹³⁶Xe Q(2β)
2457.91); the formula language; 33 nuclides in nature that can decay only by double β−; γ lines of ¹³⁷Cs, ⁶⁰Co, ⁴⁰K.
