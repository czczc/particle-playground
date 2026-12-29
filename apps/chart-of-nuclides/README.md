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

The printed wall chart at reading size. The home page has the whole chart as a map; here the numbers are written in the
squares, and a chosen nuclide shows where a reaction or its own decay takes it.
A link remembers the view: `index.html#c=Eth(nu,e-)&w=abund>0&p=71Ga`.

## What is on the page

- **The chart.** Drag to move, scroll or pinch for the size of the squares (9 to 230 px). They fill in as they grow:
  name, then half-life and as many lines as fit. The buttons above choose the lines and the colour: decay, γ lines,
  neutrons, masses, levels, or a formula. By decay mode the colours follow the printed wall charts (grey stable,
  blue β−, red ε/β+, yellow α, green fission); a corner in a second colour is a second mode (small under 5%), a dark
  bar at the top a nuclide found in nature.
- **Where it goes.** Click a square: the reactions of a neutrino, neutron, proton, α particle or photon on it, or its
  decays, with Q value and threshold, as a table and in red in the squares they lead to.
- **The whole chart**, small, with the part in view framed: click or drag there to move.
- **Your formula** opens a row with the formula and a condition for the nuclides shown.
- **Your list** takes a pasted list of nuclides, with a number each if there is one; they are ringed.
- **Export.** The view as SVG (the same drawing, written through a second "pen") or PNG, with its key and a caption;
  CSV of the nuclides shown with the value the colours stand for; and a link.

In a link `p` is the chosen nuclide, `l` what the squares say, `c` a formula, `w` the condition, `x` the kind of
reaction, `v` the middle of the view (N, Z) and the side of a square in px. Links made before December 2026, when the
page was one figure with its caption for controls, still open: of theirs, `s` and `r` (the colour scale) are ignored.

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
- 807 mass excesses are from systematics. `#` marks them in a square, and the reactions and decays that use one; a
  colour computed from one is not marked.
- γ lines are per 100 decays of the nuclide: ENSDF's intensity times NuDat's share of the mode. Lines sent out by a
  shorter-lived isomer of the product are included once per decay that feeds it and marked (¹³⁷Cs: 661.66 keV,
  85.1). Kept: lines of at least 1 per 100 decays, or the three strongest; for datasets without a normalization the
  four strongest, marked relative. 1,760 nuclides have lines, 17,006 lines in all.
  Known gap, inherited from the decay-chains lines: where a level below an isomer is also fed promptly, the prompt
  part of its line can be missing (⁹⁹Mo shows 140.51 keV at 78.1 per 100 decays, all of it through ⁹⁹ᵐTc).
- Colour scales run from the 3rd to the 97th percentile of the nuclides shown; times, cross sections, fission yields
  and first excited states on a logarithmic scale.

## Checked

`node tools/check.mjs` (the data against NuDat is in the site's tests, `tests/test_apps.py`): reaction Q against NuDat's columns; known values (deuteron
binding 2224.57 keV, inverse beta decay threshold 1806.08, ⁷¹Ga 232.47, ³⁷Cl 813.88, d–t 17589.30, ¹³⁶Xe Q(2β)
2457.91); the formula language; 33 nuclides in nature that can decay only by double β−; γ lines of ¹³⁷Cs, ⁶⁰Co, ⁴⁰K.
