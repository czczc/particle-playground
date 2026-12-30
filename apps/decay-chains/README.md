# Decay Chains

> In Particle Playground this app's data is built from the site's databases:
> `uv run python -m playground.build apps decay-chains`. Where the text below speaks of downloading
> or of `tools/raw/`, it describes the copy in the exhibition, where the app was first made.
>
> The app has no data file of its own any more. The page asks the site for the nuclides as it starts
> (`/api/decay-chains/nuclides`) and for the γ and α lines a network at a time (`/api/decay-chains/lines`,
> `/api/decay-chains/lines/near`); `tools/bake.py` writes both as tables in the site's `data/apps.sqlite`
> (`decay_chains_nuclide`, `decay_chains_line`). So this copy needs the site running and does not work opened as
> a file from disk; the exhibition's copy still does.
>
> Start from suggests nuclides as you type. The names come from the site (`/api/suggest?kind=nuclide`, shown by
> the site's `static/suggest.js`); the page keeps the states a network can start from, a nuclide's followed
> isomers after its ground state, and writes each with its own half-life.

A tool: a nuclide's whole decay network from NuDat 3, every branch down to what no longer decays, drawn
like a transit diagram, with a ledger of numbers beside it. Isomers are followed, and each decay carries its
measured γ and α lines from ENSDF.
A link such as `index.html#222Rn` or `index.html#99mTc` opens on that nuclide or isomer.

## Reading the diagram

- One row per mass number. The columns are values of N − Z, which the page opens with: an α decay goes straight down,
  β⁻ right, electron capture and β⁺ left. The switch under the diagram makes each column an element: β⁻ goes one
  column right, an α decay down and two elements left, and the network is wider. Rows and columns nothing lands on
  are left out. Neighbouring columns with no row in common stand half a step apart.
- The layout is made for the size of the pane: tiles and lettering keep their size (12 px) and the space between
  them takes what is left. Only a network too large for that is shown smaller.
- A line that would run behind a tile is bent round it. A percentage is put beside its line where it covers no tile
  and no other percentage; one with no such place is left out and stands in the line's title and the table.
- Line colour is the decay mode; a stripe down the middle is the particle that follows a β decay.
  Line width is 14 × share^0.28 (minimum 1.8), where the share is the fraction of the starting atoms on that branch.
- An isomer that is followed stands above its ground state in the same column; its drop to a lower state is a purple line.
- Black tile: stable. Dashed tile: NuDat lists no decay. Green SF badge: fission (fragments not followed).
  Grey ? badge: a branch whose product NuDat does not give.
- The key of the line colours stands in a corner of the pane that the network leaves empty. Where no corner is empty
  the diagram leaves it a strip at the left. The controls are in a row under the diagram.

## The panel

- The card is always first, with the activities and the time waited beside it and the tables below in two columns. The
  panel scrolls as one. The card is about the chosen nuclide, or about the starting one while none is chosen; "Back
  to" or Escape returns to the starting one.
- Decays under a thousandth of the most frequent one, and nuclides with less than a thousandth of the atoms and of the
  activity, are folded under the others when there are four or more.
- The tables are about the whole network or about the nuclide on the card alone (its decays, its lines, its isomers
  and what decays into it). Choosing a tile turns to the second.

## The two sliders

- **Atoms** (1 to 10²⁴, or "every route", which is how the page opens): a branch is drawn when the expected number of decays on it,
  in the end, is 0.5 or more. A `+n` beside a tile counts its branches that are left out. With one atom this is
  the single likeliest route; with every route it is the whole network, with shares in place of counts.
- **Time waited**: the sample starts as the pure nuclide. Branches not yet expected are drawn faint,
  each tile fills with the share of atoms sitting there, and the ledger lists where the atoms are, their
  decay rates, and the decays so far on each branch.

## Activity against time

- The plot at the top right has the activity of every nuclide, as a share of what the starting nuclide has at the
  start, or in decays per second once a number of atoms is chosen. The colour is the main decay mode, as in the
  diagram. Curves within 2.5 px of each other share a name, and at most twelve are named.
- "log x" and "log y" switch the axes. With a linear y axis, nuclides that stay below 0.01 are not drawn and the
  line under the plot counts them.
- A point on the plot reads the nearest curve and marks its tiles; a click or a drag sets the time waited. A chosen
  nuclide is drawn out from the rest, with the time and height of its highest activity (⁹⁹ᵐTc from ⁹⁹Mo: 0.69 after
  22.8 h).
- `history` in `core.js` gives the curves, from the same doubling steps as `evolve`, at eight times per doubling of
  the time. A starting nuclide without a half-life in NuDat has no plot.

## A chosen nuclide, energies, and finding things

- Click a tile: its card (half-life, spin and parity, abundance, mass excess, activity per gram), and in the tables
  only that nuclide's decays (product, mode, branch, Q, and for α the α's own
  energy) and every decay in NuDat that produces it. A parent's row starts the network from that parent.
- **Q** is the decay energy between the two states as they stand, computed from NuDat's mass excesses and level
  energies (parent minus product minus what is emitted). For ground states it agrees with the Q(β⁻), Q(α) and
  Q(EC) NuDat lists in all 9,261 cases to 1.1 keV. A mass from systematics is marked ≈. The α column beside it is
  Q × (A − 4)/A; the measured α lines are listed separately. Q is a column of the ledger, is in each line's tooltip, and can be
  lettered on the lines with a checkbox.
- The ledger ends with what one starting atom gives off: the number of α, β⁻ and capture decays and the sum of Q
  (²³⁸U: 8 α, 6 β⁻, 51.69 MeV).
- **Find**: a nuclide by half-life (a value, a unit and a tolerance; ground states and isomers), a measured γ ray
  or α line by energy, or a decay of a given kind by its Q.
- NuDat's links: its chart file flags which nuclides have a levels page and a decay-radiation page (1,711 have the
  latter). A link is offered only where NuDat has the page; for the others its server answers "No datasets were found".

## Files

- `index.html`, `style.css`, `app.js` (the page), `core.js` (states, branches, network, time evolution, lines,
  searches, text; no drawing).
- NuDat's chart data, packed, with the isomer feeding worked out from ENSDF (445 KB as the page receives it): in the
  exhibition the file `data.js`, here the table `decay_chains_nuclide`.
- The γ and α lines from ENSDF, 101,035 lines for 2,987 decays, are the table `decay_chains_line` in the site's
  `data/apps.sqlite`, written by `tools/bake.py`. `core.js` fetches the lines of a network's states when the network
  is drawn and keeps them; Find's search by γ or α energy is run by the site.
- `tools/fetch.py` downloads NuDat's `data/output.json` (12 MB) and the ENSDF distribution (42 MB) into `tools/raw/`
  (not in git); `tools/bake.py [date]` packs both, with `tools/ensdf_decay.py` reading ENSDF;
  `node tools/check.mjs` checks the logic, and needs the site running because it asks for the lines as the page does
  (`uv run pytest` starts one for it); the site's tests check the nuclides against NuDat, and the lines' table and
  the addresses that serve them.

## What the data can and cannot say

NuDat 3 (National Nuclear Data Center, Brookhaven), https://www.nndc.bnl.gov/nudat3/ , file dated 23 November 2026.

- **Isomers.** NuDat's file lists isomers with their half-lives and decay modes. One stands in the network as a
  state of its own when it has decay modes and either lasts a second or does more than drop to the ground state
  (666 isomers; the others are only listed on the card). NuDat does not say which state of the product a decay
  feeds; that comes from ENSDF (below). Where ENSDF has no dataset the decay is drawn to the ground state.
- **Shares** (rules in `core.js`, `branches`):
  NuDat's β⁻ (or capture) percentage includes the decays followed by a neutron, proton or α, which are also listed
  on their own, so the plain branch is the difference. An upper limit is drawn faint and carries nothing (151 nuclides
  have one). A mode with no percentage gets what the others leave, marked "rest" (17 nuclides). If the listed
  percentages fall short of 100 and no mode is open, the remainder is a branch with no product (29 nuclides).
  Percentages over 100 are scaled down (18 nuclides).
- 187 nuclides have decay modes but no half-life; in the time view they decay at once.
- The largest network is ¹⁷⁷Tl's: 110 states, 131 branches. Uranium-238's has 30 states and 46 branches.

## ENSDF: isomer feeding and lines

ENSDF distribution of 7 December 2026: 4,469 decay datasets, of which 3,847 are matched to a NuDat state and mode
(385 have a parent NuDat's chart file does not list, mostly isomers of nanoseconds to microseconds; 237 are fission).

- **Which state a decay ends in.** `ensdf_decay.cascade` follows a dataset's own intensities down the level scheme:
  what reaches a followed isomer promptly (direct feeding plus γ transitions into it) is that isomer's share, the
  rest is the ground state's. A level counts as the isomer only if ENSDF marks it as one or gives it the isomer's
  half-life. Results: ⁹⁹Mo to ⁹⁹ᵐTc 87.78%, ¹³⁷Cs to ¹³⁷ᵐBa 94.7%, ²³⁴Th to ²³⁴ᵐPa 99.33%, ¹³¹I to ¹³¹ᵐXe 1.086%,
  ¹³⁵I to ¹³⁵ᵐXe 16.57%, ⁹⁵Zr to ⁹⁵ᵐNb 1.08%. 235 decays feed an isomer.
- **γ rays** are photons per 100 decays by that mode (RI × NR). A decay's list is its prompt γ rays: transitions that
  leave a followed isomer, and the part of lower transitions fed through it, are taken out, because they are listed
  under the isomer's own decay (the 662 keV line is under ¹³⁷ᵐBa, 89.9 per 100, not under ¹³⁷Cs).
  341 decays have no normalisation in ENSDF; their lines are kept with intensities relative to the strongest,
  marked "rel.", and are left out of a network's γ list. Upper limits are left out.
- **α lines** are per 100 α decays.
- Capture and β⁺ given as two datasets are merged, weighted by their branching.
- A network's γ list is the sum over its decays, each mode's lines times the share of starting atoms that decay
  that way (²³⁸U: 609.3 keV of ²¹⁴Bi at 45.44 per 100 atoms, then 351.9, 295.2, 1764.5 ...).
- Find searches these lines: a γ ray or an α line by energy, window and minimum intensity.
- The half-lives and branchings are NuDat's and the lines are ENSDF's; the two are occasionally an evaluation apart.

## Time evolution

`evolve` computes exp(At) for the decay equations from positive terms only (a positive series for a short step,
then repeated squaring, with each nuclide's own survival written in exactly at every stage). The usual closed
formula subtracts nearly equal numbers and cannot give a share of 10⁻³⁰; this can. Checked against the closed
formula for ⁹⁰Sr, against the leading terms for one second of ²³⁸U, for conservation, and for secular equilibrium
below ²²⁶Ra. The activities of `history` are checked against the closed formula for ⁹⁹Mo and ⁹⁹ᵐTc and against
`evolve` for three large networks.
