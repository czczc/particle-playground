# Stopping Power

The mean energy loss and the range of a charged particle (e±, μ, π, K, p, d, t, ³He, α) in any of the 359 materials
of the PDG's *Atomic and Nuclear Properties of Materials*, liquid argon among them, or in a material of one's own:
worked out in the page as it is asked for.

The page is a frame of bubble-chamber film on a scanning table (a liquid-argon chamber is called an electronic bubble
chamber): the particles ticked come in from the left at one kinetic energy, each track is as long as the particle's
range, to the scale of the fiducial grid, and its bubbles are as dense as the mean loss there, so a track thickens
towards its end. With a magnetic field the tracks bend by their momentum at each point and curl in. Under the frame
are the same numbers as a table (the scan sheet) and beside it the curves they are points of (the range–energy chart),
all on one screen from 62rem of width up. The hairline on the film gives each track's energy and loss at that depth. The
curves can be zoomed, set to logarithmic or linear axes, and drawn with or without radiative loss. The picture draws the
mean loss only: no scattering, no spread, no δ rays, decays or interactions.

- `core.js`: the calculation, no drawing. A heavy particle's loss to electrons is the Bethe formula in the form the
  PDG's muon tables are made with (Groom, Mokhov and Striganov, *Atomic Data and Nuclear Data Tables* 78, 183, 2001,
  Eq. 15): Sternheimer's fit of the density effect (Eq. 11), the shell correction of Eq. 9 in an element, and for a
  muon its spin term and bremsstrahlung from the atomic electrons (Eq. 13). Electrons and positrons: the collision
  loss of ICRU Report 37, and bremsstrahlung from Seltzer and Berger's spectra (below). A muon's radiative loss is
  read off the PDG's table of the material. The range is the integral of one over the total loss, started at
  βγ = 0.13 (10 keV for an electron) with the power law the loss has there. A material of
  one's own: Bragg's rule for the mean excitation energy as ICRU Report 37 extends it, Sternheimer and Peierls'
  recipe for the density effect (Appendix A of the paper).
- `app.js`, `index.html`, `style.css`: the page. The film is always dark; the table around it follows the reader's
  light or dark. Type is IBM Plex (Google Fonts).
- A material of one's own can be given a name, and the browser then keeps it (`../static/own.js`) and lists it before the
  PDG's. Its button leads to its page, `/material/own?made=…&density=…` (`playground/own.py`, the same rules in Python;
  `tests/test_materials.py` holds the two together), and that page links here with the recipe after the `#`.
- `tools/bake.py`: the PDG's files as tables in the apps' database (`python -m playground.build apps stopping-power`,
  after `python -m playground.build fetch materials`). It also works out an electron's radiative loss in each
  element from Z = 1 to 100: S. M. Seltzer's file of 1984 of electron-atom bremsstrahlung spectra (the tabulation of
  Seltzer and Berger, *Atomic Data and Nuclear Data Tables* 35, 345, 1986, which ESTAR rests on; here as the OpenMC
  code, release 0.15.2, distributes it under the MIT licence) integrated over the photon's energy. The page adds the
  elements up by their shares of the mass, and for a positron multiplies by the ratio of the PENELOPE-2011 code's
  fit, as OpenMC has it.
- `tools/check.mjs`: the calculation against the PDG's muon tables (all 358), NIST's PSTAR, ASTAR and ESTAR, and the
  two curves of https://lar.bnl.gov/properties/pass.html.

## What is not in it

- **NIST's tables.** ESTAR, PSTAR and ASTAR are NIST Standard Reference Database 124, of which NIST says: "None of
  our SRD may be reproduced, stored in a retrieval system or transmitted, in any form or by any means ... without
  prior permission" (https://www.nist.gov/srd/public-law). So the check reads them where `fetch materials` left
  them on the build machine (`data/raw/materials/nist/`, never in git, never served), and the page gives only how
  far its own numbers are from them.
- An electron above 10 GeV, or in a material with an element beyond fermium: the bremsstrahlung tables end there.
- Radiative losses and nuclear interactions of pions, kaons, protons and nuclei.
- A muon's radiative loss in a material of one's own (it is read off the PDG's table of a material, not worked out).
- Below βγ = 0.13: the Bragg peak. PSTAR and ASTAR use fits to measurements there.

## What the check found (2026-12-24)

- PDG muon tables, 10 MeV to 1 TeV: the ionization loss agrees to the tables' four figures in 350 of 358 materials.
  In four (`bismuth_silicate_BSO`, `baksan_rock_st`, `MtBlanc_rock_sd`, `KGF_rock_st`) the table's header shows
  density-effect parameters made for the material's density and then moved by Eq. A.8 as if they had been made for
  the file's other density; made once, as here, the loss differs by up to 0.84%. In four superheavy elements (Bh,
  Hs, Lv, Ts) the tables have other parameters than the file (up to 0.13%).
- The file's parameters of oganesson have x₁ = -1.9972 below x₀ = 2.0204; the fit is read here in the order that
  gives what the PDG's table has.
- The file's water has I = 79.7 eV with the C̄ = 3.5017 that belongs to 75.0 eV.
- PSTAR, 73 materials: median +0.57% at 10 MeV, +0.06% at 100 MeV, 0.00% at 1 GeV; argon +0.26%, +0.09%, +0.03%.
  Largest: caesium iodide +6.3% at 10 MeV (no shell correction in compounds); lead and uranium about 4% low at
  30 MeV (the simple shell correction is too strong); polypropylene -2.1% and calcium fluoride +2.2% at all energies.
- Range against PSTAR: median -1.9% at 10 MeV, -0.09% at 100 MeV. A 10 MeV muon in argon: 0.9975 g/cm² here,
  0.9983 from PSTAR's proton at the same βγ, 0.9833 in the PDG's muon table.
- ESTAR, collision loss, 10 keV to 1 GeV: 230 of the 250 materials with the same name under the same number are
  within 0.1% once NIST's own density effect replaces the fit; liquid argon entered in ESTAR as 1.396 g/cm³ is
  within 0.19% with the fit.
- ESTAR, radiative loss, 0.1 MeV to 1 GeV, the same 250 materials: 247 within 1.5% (median of the largest
  differences -0.47%; plutonium -3.0%). Total loss: 237 within 1%. Range: 238 within 1%. Among the elements,
  hydrogen's radiative loss is up to 3.3% higher here than ESTAR's (at 200 MeV).
- An electron in liquid argon against ESTAR at 0.1, 1, 10, 30, 100, 1000 MeV: radiative within 1.0%, total within
  0.40%, range within 0.27%. Rossi's critical energy with the PDG's radiation length of 19.55 g/cm²: 32.84 MeV,
  the PDG's value; the radiative loss equals the collision loss at 39.9 MeV.
- The positron's ratio has not been compared with anything.
- The curves of lar.bnl.gov for liquid argon: this page is 0.56% higher for p, K and π at all energies, and 1.2% (up to
  1.7% at 9 GeV) for the muon, whose two extra terms those curves do not have.
