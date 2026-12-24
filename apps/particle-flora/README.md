# A Flora of the Particle Table

> In Particle Playground this app's data is built from the site's databases:
> `uv run python -m playground.build apps particle-flora`. Where the text below speaks of downloading
> or of `tools/raw/`, it describes the copy in the exhibition, where the app was first made.
>
> The app has no data file of its own here: the page asks the site for the table as it starts
> (`/api/particle-flora/table`; `tools/bake.py` writes it as the tables `particle_flora_*` in the site's `data/apps.sqlite`). So this copy needs the site running and does not work opened as a file from disk; the exhibition's
> copy still does. Where the text below speaks of `data.js`, it describes that copy.

The Particles app's table (296 particles, an event generator's list) grown as a herbarium: every
particle that decays is a plant drawn from its branching ratios. Since 2026-12-22 its numbers are
those of the 2026 *Review of Particle Physics* wherever the Review has them.

`index.html#321` opens the sheet of that code.

## Files

- `core.js`: the table, names, yields, kinematics, free of drawing. `plant.js`: the drawing. `app.js`, `flora.css`.
- `data.js`: built by `tools/bake.py`; do not edit by hand.
- `tools/bake.py`: `python3 -I tools/bake.py <the app's pdg_table.json> <pdgall-2026.0.sqlite> [-v]`.
  `-v` prints every channel before and after, with its source.
- `tools/check.mjs`: `node tools/check.mjs`. Sums, charge of the end products, and every PDG mass,
  width and directly used branching fraction read back from its printed text.

After a rebuild here, rebuild `../particle-pins` too (`tools/bake.py` there reads this table
for the links from pins to plants).

## What is replaced, and how

- 141 of the 297 rows (296 are shown) are in the PDG file. Their mass and width are the Review's 2026 values, in the
  digits it prints. A mean life becomes a width by hbar/tau. A range takes the PDG's own estimate, else its
  middle. A limit on a width gives no width. The sheet shows the printed value and the old one.
- Branching ratios: 460 channels in 78 rows. A channel takes the Review's value if the Review lists
  the same final state, or a wider one that covers it (K pi for K+ pi- and K0 pi0), then shared in
  the old proportions. A mode with a K-short counts twice for K0.
- Channels the Review does not list keep their old proportions and fill what is left. Every row is
  then scaled to add to 1, so a drawn value can differ a little from the printed one beside it.
  In D_s1(2536) it differs a lot: the two listed channels add to 0.66 in the Review.
- For D, D_s, B, Lambda_c and Lambda_b only two-body and semileptonic modes are taken: many-body modes in
  the Review include the resonant ones and would be counted twice.
- Set by hand in `HAND`: tau (hadronic modes by number of pions), Z, phi, f_1, some D0 modes, and
  channels the old table lacked (h0 to WW*, ZZ*; h_c to gamma eta_c; h_b to gamma eta_b; K_1; ...).
- Not used, in `OFF`: W to cs (31 +13 -11 %, too coarse against the hadronic total), D_s to K+ K*0bar as
  printed (12.7 %; its own K- pi+ mode gives 3.9 %), Upsilon(2S) to ggg (with it the row adds to 1.11).
- h0: gg and cc are not measured. What the measured channels leave is shared 8.2 to 2.9, the
  Standard Model's expectation near 125 GeV.
- a_0 (codes 10111, 10211) is the a0(980), as its mass and its place in the f_1 decays show; in the PDG's
  numbering those codes now mean the a0(1450).
- Not in the PDG file, so unchanged: hypothetical particles, generator codes, diquarks, and hadrons not
  yet seen (neutral Sigma_b among them).
- Xi_cc+ takes the Review's 3518.9 MeV although the Xi_cc++ stands at 3621.6 MeV.

Data: F. Takahashi et al. (Particle Data Group), Int. J. Mod. Phys. A 41, 2630011 (2026), CC BY 4.0.
