# Hadron Cross Sections

> In Particle Playground this app's data is built here: `uv run python -m playground.build apps hadron-cross-sections`,
> after `uv run python -m playground.build fetch hadronxs` has fetched the sources (3 MB, kept in
> `data/raw/hadronxs/`) and Stopping Power's tables are built, whose densities it reads.
>
> The app has no data files of its own: the page asks the site for every measurement as it starts
> (`/api/hadron-cross-sections/data`, 0.5 MB, 130 kB compressed). So it needs the site running and does not work
> opened as a file from disk.

How big a target a proton, a neutron, a deuteron or a nucleus is to a pion, a kaon, a proton, an antiproton, a
neutron or a hyperon: every measured cross section there is here, drawn point by point with its errors, and each
one painted as the area it is.

The unit is the barn, so the page is the broad side of one. On a wall of red boards each measurement nearest the
chart's crosshair is a disc of exactly its area in its beam's colour, the discs of one beam lying on one another like a target, beside
a braced square of a round area (100 mb, 1 b) and a scale in femtometres. Below it the chart has every point of
the beams and the target chosen, against beam momentum, kinetic energy or √s, and a table reads the crosshair:
momentum, kinetic energy, √s, the cross section with its errors, its area, the mean free path in the target's
material, and the reference.

Nothing is fitted, averaged or interpolated by this app. The one curve is the PDG's own fit.

## What can be set

- **Target**: proton, neutron, deuteron, or one of 26 nuclei from helium to uranium (⁶Li apart from lithium).
- **Beam**: π⁺, π⁻, K⁺, K⁻, p, p̄, n, Λ, Σ⁻, those the target has measurements for. A colour each; the neutron is
  the ink.
- **What is counted**: total, elastic, inelastic (under the papers' own words: absorption, reaction, inelastic),
  or one channel of the inelastic. A mark each.
- **Axes**: momentum, kinetic energy or (for a nucleon or deuteron) √s; logarithmic or linear each way. Drag to look
  closer; the arrow keys go from point to point.

## Files

- `index.html`, `style.css`, `app.js`: the page (SVG for the wall and the chart).
- `core.js`: grouping the points into series, kinematics, the PDG's fit, area and mean free path, the nearest
  point. Runs under node too.
- `tools/bake.py`: reads the sources and writes the tables `hadron_xs_set`, `hadron_xs_target` and
  `hadron_xs_info`.
- `tools/check.mjs`: the checks; it asks a running site for the measurements.

## Sources

- **Protons, neutrons, deuterons**: the PDG's data files of total and elastic cross sections,
  https://pdg.lbl.gov/2026/hadronic-xsections/ (the *Review of Particle Physics* is CC BY 4.0). Thirty files,
  5,403 points. They are the COMPAS group's compilation (IHEP, Protvino) as of the 2022 Review, named `rpp2022-…`,
  which the 2026 Review still serves. Each row: momentum and its bin, cross section, statistical error, systematic
  error in percent, reference. The files for photon beams (γp, γd, γγ) and for R in e⁺e⁻ are left out.
- **Nuclei**: HEPData (https://www.hepdata.net, CC0), eleven records, 779 points:

  | Record | What | Kept as |
  |---|---|---|
  | ins84864 (Gorin et al., Yad. Fiz. 18, 336, 1973) | π±, K±, p, p̄ on Li to U, 6.65 to 60 GeV/c | absorption |
  | ins63289 (Allaby et al., Yad. Fiz. 12, 538, 1970), table 2 | π⁻, K⁻, p̄ on He to U, 20 to 60 GeV/c | absorption |
  | ins2076 (Ramana Murthy et al., Nucl. Phys. B 92, 269, 1975) | n on Be to U, 34 to 273 GeV/c | total |
  | ins80943 (Babaev et al., Phys. Lett. B 51, 501, 1974) | n on C to Pb, 27 to 54 GeV | total |
  | ins928257 (Engler et al., Phys. Lett. B 28, 64, 1968) | n on He to Pb at 10 GeV/c | total |
  | ins263460 (Franz et al., Nucl. Phys. A 490, 667, 1988) | n on Be to U, 160 to 575 MeV | total |
  | ins530755 (Gelderloos et al., Phys. Rev. C 62, 024612, 2000) | π⁻ on ⁶Li to Pb at 410, 464, 492 MeV | reaction, total |
  | ins1392556 (Afonasiev et al., Sov. J. Nucl. Phys. 47, 1049, 1988) | K±, p, p̄ on C, Al, Ti, Cd, 1.45 to 1.8 GeV/c | inelastic, total |
  | ins509036 (SELEX, Nucl. Phys. B 579, 277, 2000) | p, π⁻, Σ⁻ on Be, C, Cu, 457 to 638 GeV/c | total |
  | ins1377940 (DUET, Phys. Rev. C 92, 035205, 2015) | π⁺ on C, 200 to 300 MeV/c | absorption + charge exchange |
  | ins3084014 (DUNE, Phys. Rev. D 113, 112002, 2026) | π⁺ on Ar, 500 to 800 MeV | total inelastic and three channels |

- **Argon, from the papers**: two measurements HEPData does not have, read from the result tables in the papers'
  sources on arXiv (the archives are never unpacked; the build reads the TeX inside), 22 points: LArIAT's π⁻, total
  hadronic cross section, 100 to 700 MeV, two beam tunes (Phys. Rev. D 106, 052009; arXiv:2108.00040v2), and
  ProtoDUNE-SP's K⁺, total inelastic, two beam settings (Phys. Rev. D 110, 092011; arXiv:2408.00582v1).
- **The fit**: the 2016 *Review of Particle Physics*, section 51, "Plots of cross sections and related quantities"
  (updated June 2016 by the COMPAS group), the last edition to print the parameters; the formula and the numbers
  are in `tools/bake.py`. A neutron beam on a proton takes the row of a proton on a neutron.
- **Densities and atomic weights**: the PDG's *Atomic and Nuclear Properties of Materials*, as Stopping Power's
  tables have them: liquid hydrogen, deuterium, helium, oxygen and argon, graphite for carbon, the solid element
  for the others.

## What is left out, and what was put right

- HEPData was searched by reaction for seven beams on eight targets. Records found and **not** used: ins944999
  (a table's keyword and its column disagree about the target), ins83895 (gives sums and differences of π⁺ and π⁻,
  not the cross sections), ins214120 (the momentum column holds ranges two GeV wide that do not look like the
  paper's, and the title says inelastic where the columns say total), ins362848 (ratios to deuterium), ins215359
  (replaced by the corrected tables of ins1392556), ins411141, ins215612, ins209026, ins363976 and ins1389662
  (not looked into further), ins147258 (a thesis of differential cross sections). In ins509036 the polyethylene
  target is left out; in ins530755 and ins63289 the tables on deuterium and nucleons, which the PDG's files cover.
- Much that was measured on nuclei is not in HEPData at all and so not here.
- ProtoDUNE-SP's π⁺ and proton total inelastic cross sections on argon below 1 GeV (arXiv:2511.11925) are given in
  the paper as figures only.
- Five rows of the PDG's files have a momentum outside their own bin. In four (K⁺d, Weiss 94: rows 6, 10, 26, 35)
  the bin's two ends are the wrong way round and are swapped back; in one (π⁻p, row 65, Carter 71, 0.3193 GeV/c)
  the upper end is below the momentum, and the point is kept without a bin.
- The header of the π⁺p file says 412 points; the file has 428, all kept.
- The tables of HEPData were read as HEPData gives them and not compared with the journals.

## Conventions

- The momentum kept is the one the source gives, or sqrt(T² + 2Tm) where it gives kinetic energy, with the beam
  masses of the PDG's files (π 0.13957, K 0.49368, p 0.93827, n 0.93957, Λ 1.1157, Σ⁻ 1.1974 GeV). For a bin of
  kinetic energy the point is at the momentum of the bin's middle.
- The error bar is the quadrature sum of the statistical and systematic errors, or the one error given; where a
  record gives a total error beside a statistical one, the total. A systematic error in percent is of the value.
  Numbers worked out by the build are kept to nine figures.
- A millibarn is 0.1 fm²; the mean free path is A / (N_A ρ σ).
- Beside the point picked, the wall and the table show the nearest measurement of every other series drawn. One
  further than 10% from the crosshair's momentum (or kinetic energy, or √s) is shown faint and said to be so, with
  where it was measured.

## Checks

`node tools/check.mjs` (with the site running), which `uv run pytest` runs too. Among them: the counts; the first
row of the π⁺p file; the rows put right; σ(π⁺p)/σ(π⁻p) at the Δ(1232) is 2.84 against the 3 of pure isospin 3/2;
the LHC's 13 TeV is 9.006×10⁷ GeV/c on a proton at rest, where the last pp elastic point is; the fit against the
files above √s = 5 GeV has a χ² per point from 0.25 (pn) to 2.22 (np) over 18 reactions; LArIAT's and
ProtoDUNE-SP's numbers as their tables print them; ProtoDUNE-SP's three channels add up to its inelastic cross
section in every bin; a 20 GeV/c proton's absorption cross section on lead (1739 mb) against a disc of radius
1.2 A^⅓ fm (1584 mb).

Tried in Chrome at 1440 and 390 wide, light and dark. Not tried in Safari or Firefox.
