# Shielding

> In Particle Playground this app's data is built here: `uv run python -m playground.build apps shielding`, after
> `uv run python -m playground.build fetch photoat` has fetched the photo-atomic sublibrary of ENDF/B-VIII.1
> (34 MB, kept in `data/raw/photoat/`). Its neutrons are those of A Neutron in Matter, which has to be built too.
>
> The app has no data files of its own: the page asks the site for the list of elements as it starts
> (`/api/neutron-in-matter/index`), for an element's photon cross sections (`/api/shielding/element/Pb`) and its
> neutron cross sections (`/api/neutron-in-matter/element/Pb`) when a wall needs them, for the γ rays of capture in
> its nuclides (`/api/shielding/capture/Pb`), and for the lines of a source (`/api/endf/decay/Co-60`). So it needs the site running and does not work opened as a file from disk.

Put a wall of up to six layers between a γ-ray or neutron source and a counter, and see what gets through. The
page is a radiation placard: the wall drawn to scale with the first photons or neutrons crossing it, and a dial
that reads what arrives behind it, over six decades.

Two answers are given, and kept apart:

- **A narrow beam**, exactly: e^(−μd) layer by layer, with every interaction in μ. With it the half-value layer of
  each material at each line of the source, and a chart of the half-value layer (or of the attenuation coefficient
  by mass) at every energy.
- **A broad beam**, by following photons or neutrons one at a time through the wall, square on to it: what leaves
  the far side is counted, with the statistical uncertainty beside it. 20,000 photons or 2,000 neutrons to begin
  with; "Send ten times more" adds to them. The same wall and source always give the same numbers.
- **How thick it has to be**: transmission against the thickness of one layer, the narrow beam as a curve and ten
  thicknesses simulated with scattering, 40,000 photons or 4,000 neutrons each; between them the thicknesses for 1/10,
  1/100 and so on are read.

## What can be set

- **Source**: γ rays of eleven ready nuclides, of any nuclide the site has decay data for (its γ rays, X-rays and
  annihilation photons of 10 keV and more, in at least one decay in a thousand), or of one energy from 1 keV to
  20 MeV; neutrons that are thermal, from fission of ²³⁵U, from a D-D or D-T generator, or of one energy up to 20 MeV.
- **Wall**: up to six layers, each one of 21 ready materials or a formula with a density (`Bi4Ge3O12`, or parts by
  mass: `Fe 70 + Cr 19 + Ni 11`), from 1 µm to 10 m thick. A layer is dragged by its
  number to change the order, or moved with the arrow keys.

## Files

- `index.html`, `style.css`, `app.js`: the page (a 2D canvas for the wall, SVG for the dial and the chart).
- `core.js`: the photons: cross-section lookup, Compton scattering, one photon's life in a wall, the tallies, the
  kerma in air. It takes A Neutron in Matter's `core.js` for materials and neutrons. Runs under node too.
- `core.js` also has the γ rays of a neutron's capture and of its other reactions: which lines, how many photons, and
  their tally.
- `tools/bake.py`: reads the library's files, Los Alamos's tables and the nuclear database and writes the tables
  `shielding_photon`, `shielding_capture`, `shielding_fast` and `shielding_info`. After `neutron-in-matter`'s.
- `tools/check.mjs`: the checks; it asks a running site for the cross sections.

## Sources

- **Photons**: the photo-atomic sublibrary of ENDF/B-VIII.1 (the Livermore Evaluated Photon Data Library, D. E.
  Cullen and others), https://www.nndc.bnl.gov/endf-releases/?version=B-VIII.1. Read: File 23, MT 502 (coherent),
  504 (incoherent), 516 (pair production) and 522 (photoelectric), 1 keV to 20 MeV, thinned so that straight lines in
  log-log give every curve back within 0.1%. 100 elements, 40,490 points.
- **Neutrons**: A Neutron in Matter's tables (ENDF/B-VIII.1 at 293.6 K, from Los Alamos's Lib81).
- **Capture γ rays**: CapGam (NNDC), as the site's nuclear database has it: one dataset a target, 254 targets,
  63,088 lines. Where a target has several datasets: among those per 100 captures the one whose lines carry the most
  energy, else the one with the most lines. ¹⁰B(n,α): 93.7% to ⁷Li's first level (Lib81's MT 801 and 800 at
  0.0253 eV: 3602.26 b and 242.14 b), whose energy is ENSDF's 477.612 keV.
- **γ rays of the other reactions of neutrons**: the photon production of ENDF/B-VIII.1 in Los Alamos's tables (Lib81),
  reaction by reaction, without capture and fission. In two sets, as the neutron engine has two channels: with a neutron
  out, and without. At 12 neutron energies a decade: photons per collision, and how they share out over at most 80 lines
  and 66 bins from 10 keV to 20 MeV. Added up, the reactions give the tables' own total production within 1% for the 281
  nuclides that have any (⁴⁰K: 7%).
- **Lines of the sources**: the decay sublibrary of ENDF/B-VIII.1, as the site's nuclear database has it.
- **Fission neutrons**: Cranberg, Frye, Nereson and Rosen's fit to ²³⁵U, Phys. Rev. 103, 662 (1956).
- **Densities** of the six materials added to A Neutron in Matter's fifteen: the PDG's.

## What is followed, and what is not

A photon: Compton scattering with Klein and Nishina's angles and energies for a free electron and the library's
cross section; photoelectric absorption, which ends it; pair production, which ends it and starts two photons of
511 keV back to back. Not followed: the turning in a coherent scattering (the photon goes straight on), fluorescence
X-rays, electrons, and so bremsstrahlung. The reading is the kerma in air just behind the wall as a share of the
open beam's: each photon leaving counts with its energy, the share of it air's electrons would take, and one over
the cosine of its angle to the wall (a crossing flatter than cosine 0.1 counts as one at 0.05, as in MCNP's
surface tally).

A neutron: as in A Neutron in Matter. The reading is neutrons leaving the far side per neutron sent, in three
ranges of energy. It is not a dose.

The γ rays of a neutron's capture: born where the neutron ended, in CapGam's lines of thermal capture whatever the
neutron's energy, and followed as photons (magenta in the drawing, neutrons black). The lines keep CapGam's
proportions and are scaled so that their energy adds up to the energy the capture releases (S_n from NIST's
masses). That changes little where the listed lines are complete (¹H 0.999 of S_n, ⁵⁶Fe 1.015, ⁴⁰Ar and ⁴⁰Ca 0.913)
and a great deal where they are not (¹¹³Cd 0.323, ¹⁵⁷Gd 0.283: each line three times as often; ²³⁸U 1.259: less
often), and it is what normalizes the 72 datasets that are only relative. The number of photons of a capture is
Poisson's with that mean and each photon's line is drawn by its share: right on average, not capture by capture,
and a cascade is not kept together. The reading is their kerma in air behind the wall in pGy cm² per neutron sent.
No lines: 62 of the 288 natural nuclides, ²⁰⁶Pb and ²⁰⁷Pb among them.

The γ rays of a neutron's other collisions (inelastic, (n,2n), (n,p), (n,α) and the like): born at the collision, isotropic,
a Poisson number with the library's mean at the neutron's energy. They are independent of the energy the neutron has left, so
energy is right on average only. 81 of the 289 nuclides have none for collisions with a neutron out, among them most of
cadmium, tin and xenon, ³⁶Ar and ³⁸Ar; such collisions are counted in the table, but not those of the nuclides up to
beryllium. Not followed: γ rays of fission.

A first version rebuilt these from ENSDF's levels, as Detector Response does. Its lines agreed with the library's level
cross sections under 5 MeV and failed above: at 14.1 MeV ⁵⁶Fe gave its 847 keV line in 14% of the collisions.

## What the check found

`node tools/check.mjs` (three seconds, with the site running):

- The sampled Compton scattering gives the electron the share of the energy that integrating Klein and Nishina's
  cross section does, within 0.1% at 50 keV, 662 keV, 1.25 MeV and 10 MeV.
- Through 3 cm of lead and 2 cm of iron at 1.25 MeV the untouched share is the formula's within the statistics, and
  the energy sent equals the energy through, back and left in the layers to rounding.
- Against NIST's tables of the mass attenuation coefficient (Hubbell and Seltzer), for the 84 elements here up to
  uranium: from 100 keV to 20 MeV, 1,676 of 1,679 values within 1% and 1,535 within 0.3%, the median 0.13% lower
  here; thorium, protactinium and uranium at 100 keV are 3.27%, 2.86% and 2.57% lower. From 1 keV to 100 keV, away
  from the absorption edges (which the library has at other energies than NIST), 1,347 of 1,448 within 1% and
  1,432 within 5%. Air, water and polyethylene from 10 keV: within 0.28%.
- The energy handed to electrons in air against NIST's energy-absorption coefficient: +0.49% to −1.32% from 10 keV
  to 2 MeV (lowest at 80 keV), +3.61% at 10 MeV and +7.72% at 20 MeV, where NIST's is lower by what the electrons
  radiate.
- 2.45 MeV neutrons untouched through 10 cm of water: counted 0.1333, the formula 0.1330.
- Capture γ rays: the sampled photons of ¹¹³Cd carry 9042 keV a capture (released: 9042.9) in 6.06 photons; ¹⁰B gives
  its photon in 93.6% of 200,000 absorptions; the energy of the photons made equals the energy through, back and left
  in the layers. Thermal neutrons on 10 cm of polyethylene: 0.189 photons made per neutron, 98.2% of their energy from
  ¹H, and a kerma behind it of 0.87 ± 0.09 pGy cm² per neutron, which 5 cm of lead behind the polyethylene brings to
  0.027 ± 0.009.
- γ rays of single inelastic collisions: one photon of 847 keV in ⁵⁶Fe at 1.5 and 2.45 MeV, of 2614.5 keV in ²⁰⁸Pb at 3 MeV
  and of 1779 keV in ²⁸Si at 2.45 MeV; at 14.1 MeV 4439 keV in half of ¹²C's collisions (0.21 b). 2.45 MeV neutrons on 10 cm
  of iron: 0.87 photons a neutron by inelastic collisions and 0.007 by capture, and the energy made is the energy through,
  back and left.

NIST's tables are its Standard Reference Database 126. They are fetched into `data/raw/photoat/nist/` for this
comparison only, are in no database and are not served; without them the check leaves that part out.

**Not checked**: the scatter added to a photon beam against published build-up factors (those are for a point
source inside the material). Safari and Firefox.
