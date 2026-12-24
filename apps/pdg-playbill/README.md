# Who measured the book

> In Particle Playground this app's data is built from the site's databases:
> `uv run python -m playground.build apps pdg-playbill`. Where the text below speaks of downloading
> or of `tools/raw/`, it describes the copy in the exhibition, where the app was first made.
>
> The app has no data file of its own here: the page asks the site for its numbers as it starts
> (`/api/pdg-playbill/bill`; `tools/bake.mjs` works them out and `tools/tables.py` stores them as the tables `pdg_playbill_*` in the site's `data/apps.sqlite`). So this copy needs the site running and does not work opened as a file from disk; the exhibition's
> copy still does. Where the text below speaks of `data.js`, it describes that copy.

The experiments behind the Particle Data Group's *Review of Particle Physics*, set as a
letterpress playbill. The size of a name is a count: its measurements in the 2026 Listings
published in one year, or in all years, or the Summary Table values it holds today. Drag
the year and the bill is set again.

It loads its numbers (235 KB) and fonts from Google Fonts.

## Files

- `core.js`: the numbers, free of drawing: the three bills, which names are set large, and
  the rows of blocks whose areas are in proportion to their counts.
- `app.js`, `style.css`, `index.html`: the sheet and the handbill beside it. "Find an act"
  is a list of matches built by the page (a combobox), not the browser's datalist, so that
  it can be styled.
- `data.js`: built by `tools/bake.mjs`; do not edit by hand.
- `tools/bake.mjs`: `node tools/bake.mjs`. Reads the data packed for `../pdg-history`
  (so that piece's `tools/bake.py` has to be run first on a new PDG file; in Particle Playground it leaves
  them in `data/work/pdg-history-entries.json`) and the key
  `tools/technique.txt`.
- `tools/technique.txt`: the PDG's own key to its technique codes, as downloaded from
  https://pdg.lbl.gov/rpp/encoders/technique.txt ("report generated November 17, 2014").
- The site's tests (`tests/test_apps.py`) recount the measurements per code and year straight from
  the SQLite file.
- `tools/check.mjs`: checks the bills and the setting rule. `node tools/check.mjs`

## What is counted, and the rules that are this page's

- A measurement is one row of the 2026 Listings: one number from one paper under one
  quantity. A paper often gives many (BES III's 379 rows of 2025 come from 86 papers).
  43,872 rows in all, 42,918 with a technique code, 422 codes. Only measurements still
  listed in 2026 are in the file.
- Only experiments' own measurements are on the bills (the owner's rule): 35,001 rows
  under 407 codes. Left off are 7,917 rows under 15 codes that are analyses of other
  people's data, reviews, fits, theory, lattice calculations, or bounds drawn from
  astronomy and cosmology: DPWA, IPWA, MPWA, PWA, ARGD, SPED, RVUE, FIT, THEO, LATT, COSM,
  ASTR, CMB, CIB, and L+P (not in the key; its two papers are Laurent-Pietarinen
  analyses). Combinations made by the experiments themselves (COMB, TEVA, LEP) stay.
  The list is `OFF` at the top of `tools/bake.mjs`, and the page prints it.
- Fields of physics: a bill can be set for one of six, each a set of the Review's
  sections (the grouping is this page's, `FIELDS` and `fieldOf` in `tools/bake.mjs`):
  neutrinos (697 rows), heavy flavour (17,535), light hadrons (7,765), gauge bosons, Higgs
  and top (2,313), charged leptons (1,327), searches for new particles (5,364). Mesons and
  baryons are split where the Review's own order turns to charm (at D± and at Λc+).
  Searches hold no value with an error, so their "today's values" bill is empty.
- The key of 2014 names 278 of the 407 codes (34,179 rows). The 129 newer ones are shown
  as they stand; no name is guessed, so none of them could be judged for the rule above.
- The two inks are a sorting made here by reading the key's names: a named detector or
  collaboration, and a kind of apparatus (bubble chamber, counters, spectrometer).
- "Today's values": each of the 6,783 Summary Table values of 2026 that carries an error is
  traced to the measurements marked as used under it. One such measurement: it holds the
  value (3,534 values). Two or more with errors: each holds its share of a plain weighted
  mean, 1/error² (2,112 values; the same rows as the ideogram of `../pdg-history`). The
  Review's fits and correlations are not redone. 1,137 values cannot be traced this way.
  Of the 5,646 traced, 527 are held by rows left off the bills and 87 by rows with no
  code; the bill shows the other 5,032.
- Names set large: every code with at least 1.1% of the bill, 28 at most. Their blocks
  fill the sheet with area in proportion to the count; the type is stretched sideways to
  its block by at most 1.6 times, in whichever of six faces needs the least.

## Source and licence

F. Takahashi et al. (Particle Data Group), Int. J. Mod. Phys. A 41, 2630011 (2026), data
file `pdgall-2026.0.sqlite`, CC BY 4.0. Not a PDG product.
