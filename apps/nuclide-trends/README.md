# Nuclide Trends

One quantity of the nuclides, drawn as a curve per element (isotopes), per neutron number (isotones) or per mass number
(isobars): separation energies and shell gaps, Q values, half-lives, the first 2+ and 4+ states, thermal neutron capture,
or a formula. One curve is in colour, with its points listed beside the plot; a click on another takes its place. More
are added on asking for it, up to six, and read side by side at the nuclide under the pointer. Under the curves lies the
chart of nuclides on the same axis, each column shifted so that the longest-lived nuclides are level.

A link remembers the view, `index.html#by=n&q=pgap&k=50,82&p=132Sn&x=30,70`: what a curve runs along (`z` if left out,
`n`, `a`), the quantity (`q`) or a formula (`c`), the curves in colour, the nuclide chosen (its curve is
the one listed) and the range of the axis if set by hand.
`#p=132Sn` or `#k=Sn` alone is enough.

## Data

The data and the formulas are the Chart of Nuclides': the page asks for `/api/chart-of-nuclides/chart` and loads
`../chart-of-nuclides/core.js`. There is nothing to build here.

## Extrapolated masses

NuDat marks the mass excesses and binding energies that it extrapolates. It does not mark the separation energies and Q
values made of them. `core.js` works those out: it runs the chart's engine a second time on the measured masses alone,
and a value the second run cannot give is drawn as an open point. This holds for any formula. The masses each column is
made of are in `MADE_OF`, and `tools/check.mjs` compares the columns with values worked out from those masses (within
30 keV for all of them). Two choices are ours:

- Where NuDat has a separation energy or a Q value but no mass excess, the mass counts as extrapolated. The exceptions are
  11O and 15Ne, whose binding energies NuDat gives as measured.
- How NuDat forms its ΔQ(α) is not clear from the values. Its marks here use only the nuclide's own mass and its daughter's.

## Files

- `core.js`: the quantities, the curves and the marks. No drawing.
- `app.js`: the drawing, the controls, the exports (SVG, PNG, CSV) and the address.
- `tools/check.mjs`: checks of `core.js` against the running site; `uv run pytest` runs it.
