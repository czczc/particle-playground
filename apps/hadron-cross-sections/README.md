# Hadron Cross Sections

> In Particle Playground this app's data is built here: `uv run python -m playground.build apps hadron-cross-sections`,
> after `uv run python -m playground.build fetch hadronxs` has fetched the sources (3 MB, kept in
> `data/raw/hadronxs/`) and Stopping Power's tables are built, whose densities it reads.
>
> The app has no data files of its own: the page asks the site for every measurement as it starts
> (`/api/hadron-cross-sections/data`, 0.5 MB, 130 kB compressed). So it needs the site running and does not work
> opened as a file from disk.

How big a target a proton, a neutron, a deuteron or a nucleus is to a pion, a kaon, a proton, an antiproton, a
neutron or a hyperon, in two views.

**Nucleons** is a mountain range and its reflection in a lake: a beam above the axis and its partner (π⁺ and π⁻, K⁺ and
K⁻, p and p̄, p and n, Λ and Σ⁻) below it, on one scale, against √s. Every measured point is there, total and
elastic, and through them ridges, the elastic one before the total one, so what shows between them is inelastic. Signs
on the summits name the resonances with the height of the ridge. A table reads the two ridges and their ratio at the
energy pointed at, and a point pointed at says whose it is.

**Nuclei** is a row of photograms on one scale: each nucleus as white as the chance that the beam interacts at that
distance from its centre, calculated from 5 GeV/c to 1 TeV/c. For the nucleus chosen there are the cross sections,
the interaction length, the inelastic cross section against the mass number and everything measured against momentum.
Argon has one chart more: how likely a slow π⁻ is to scatter or interact before it has slowed to 100 MeV.

Nothing measured is changed, and what is not measured is drawn as a line, a ridge or a shade and never as a point:

- **The ridges** (`ridge` in `core.js`) are running means: at each energy the straight line through the points around
  it, weighted by their errors (3% of the value added in quadrature) and by a Gaussian about half as wide as the
  distance to the sixth nearest point. Where two neighbouring points are too far apart there is no ridge: 75 MeV in √s
  within 0.7 GeV of the threshold, 350 MeV above, a factor 3.7 on a logarithmic axis. So π⁺p has no elastic ridge
  across the Δ(1232), where the PDG's files have no elastic point between √s = 1.1 and 1.28 GeV. Above √s = 5 GeV
  the total is the PDG's fit.
- **The nuclei** are calculated by Glauber's optical limit (below).
- **The slow pion** (`slowing`): P(T) = 1 − exp(−∫ n σ(T′) dT′ / (dE/dx)), from 100 MeV up to T, with σ LArIAT's total
  hadronic cross section of π⁻ on argon (its two beam tunes averaged where both have a bin) and dE/dx the mean loss of
  Stopping Power, whose `core.js` and materials the page loads for it when argon is first shown. LArIAT does not count
  elastic scattering by less than 5°. 74.0 ± 1.7% from 200 MeV, over 43.7 cm.

## What can be set

- **Nucleons**: the pair of beams, the target (proton, neutron, deuteron, where the pair has points) and the range of
  √s: from the threshold over the resonances, to 30 GeV, and 10 GeV to 100 TeV.
- **Nuclei**: one of the seven beams the calculation covers, its momentum, and one of 26 nuclei from helium to uranium
  (⁶Li apart from lithium). The row shows eleven of them and the one chosen.
- The points of what is shown, with the papers' own words for what they counted, are the table that "Measured points" in the header opens. The total
  cross section of Σ⁻ on beryllium, carbon and copper (SELEX) is served by the API but not shown.

## Files

- `index.html`, `style.css`, `app.js`: the page.
- `core.js`: grouping the points into series, kinematics, the PDG's fit, the calculation on a nucleus, the
  running means, the slow pion and the interaction length. Runs under node too.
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
- **Nuclear charge radii**: I. Angeli and K. P. Marinova, At. Data Nucl. Data Tables 99, 69 (2013), the table the
  IAEA's Nuclear Data Services serve as `charge_radii.csv` (https://www-nds.iaea.org/radii/): one radius a nucleus,
  that of the element's most abundant isotope (⁴⁰Ar 3.4274 fm, ²⁰⁸Pb 5.5012 fm). The page of that address answers a
  script with a browser check and was not read here; the file itself downloads, and the reference is given from
  the literature.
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

## What is calculated on a nucleus

Glauber's optical limit (`core.js`), for π⁺, π⁻, K⁺, K⁻, p, p̄ and n on the 26 nuclei, from 5 GeV/c to 1 TeV/c:

    inelastic = ∫ d²b [1 − exp(−σN T(b))]         total = 2 ∫ d²b [1 − exp(−σN T(b)/2)]

with T(b) the nucleons per fm² along the beam's line at the distance b from the centre, and σN the beam's total
cross section on a nucleon.

- **σN** is the PDG's fit, on a proton and a neutron in the proportion Z to A − Z, the atomic weight standing for
  A. A pion on a neutron is taken as the other pion on a proton and a neutron on a neutron as a proton on a proton,
  for which the fit has no rows; for Λ and Σ⁻ it does not have both nucleons and nothing is calculated.
- **The density** has the measured rms charge radius. For aluminium and heavier it is a Fermi shape
  1/(1 + exp((r − c)/d)) with the surface 2.4 fm thick from 90% to 10% (Hahn, Ravenhall and Hofstadter,
  Phys. Rev. 101, 1131, 1956), so d = 2.4/(4 ln 3) = 0.5461 fm, and c found from the radius (6.601 fm for lead).
  Up to oxygen it is the oscillator shell model's (1 + α r²/a²) exp(−r²/a²), α = (Z − 2)/3. Neutrons get the
  protons' density, and the charge density is used as it is, not unfolded from the proton's own size.
- **Inelastic** is everything but elastic scattering off the whole nucleus: a collision that only knocks a nucleon
  out counts. That is what it is compared with in the papers' absorption cross sections.
- **Left out**: inelastic screening, the real part of the amplitude, a neutron skin. Each is a matter of a few
  percent. A surface of 2.2 or 2.6 fm instead of 2.4 moves the result by about 1% at most.
- **Below √s = 5 GeV** (12 to 13 GeV/c) the fit is used outside the range it was fitted in. Between 5 GeV/c and
  there the measured totals on nucleons average within 3% of it, but for p̄p (5% above it).
- **Against the measurements here** between 5 GeV/c and 1 TeV/c (70 sets, 369 points; for each set the mean of
  measured / calculated, weighted by the errors):

  | What | Sets, points | Measured / calculated |
  |---|---|---|
  | inelastic, π⁺, π⁻, K⁻, p on Li to U | 32, 201 | 0.953 to 1.036 |
  | inelastic, p̄ on Li to U | 8, 50 | 0.972 to 1.103 |
  | inelastic, K⁺ on Li to U and Ar | 9, 15 | 0.827 to 1.021 (argon, ProtoDUNE-SP: 0.928) |
  | total, n, π⁻, p on Be to U | 16, 93 | 0.978 to 1.037 |
  | total, n on Li | 1, 1 | 1.095 |
  | helium (inelastic π⁻, K⁻, p̄; total n) | 4, 9 | 1.093 to 1.191 |

  It is not good for helium, and no better than 10% for antiprotons and K⁺. Where nothing was measured (protons on
  argon, for one) nothing here tests it.
- A calculated value is never among the measured points: the API serves none.

## Conventions

- The momentum kept is the one the source gives, or sqrt(T² + 2Tm) where it gives kinetic energy, with the beam
  masses of the PDG's files (π 0.13957, K 0.49368, p 0.93827, n 0.93957, Λ 1.1157, Σ⁻ 1.1974 GeV). For a bin of
  kinetic energy the point is at the momentum of the bin's middle.
- The error bar is the quadrature sum of the statistical and systematic errors, or the one error given; where a
  record gives a total error beside a statistical one, the total. A systematic error in percent is of the value.
  Numbers worked out by the build are kept to nine figures.
- A millibarn is 0.1 fm²; the mean free path is A / (N_A ρ σ).

## Checks

`node tools/check.mjs` (with the site running), which `uv run pytest` runs too. Among them: the counts; the first
row of the π⁺p file; the rows put right; σ(π⁺p)/σ(π⁻p) at the Δ(1232) is 2.84 against the 3 of pure isospin 3/2;
the LHC's 13 TeV is 9.006×10⁷ GeV/c on a proton at rest, where the last pp elastic point is; the fit against the
files above √s = 5 GeV has a χ² per point from 0.25 (pn) to 2.22 (np) over 18 reactions; LArIAT's and
ProtoDUNE-SP's numbers as their tables print them; ProtoDUNE-SP's three channels add up to its inelastic cross
section in every bin; a 20 GeV/c proton's absorption cross section on lead (1739 mb) against a disc of radius
1.2 A^⅓ fm (1584 mb). For the calculation: a nucleus that hardly stops the beam counts each of its nucleons in
full; carbon agrees to a part in 10⁴ with the closed form of the oscillator density, and lead with a grid five
times as fine; a 20 GeV/c proton on argon has 39.06 mb on a nucleon, 861.6 mb in all and 585.0 mb inelastic, a
collision every 81.2 cm of liquid argon; and the comparison with the measured sets in the table above.

The page is light only. Tried in Chrome at 1440, 1280 and 390 wide.
