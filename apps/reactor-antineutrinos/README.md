# Reactor antineutrinos: every one has a parent

> In Particle Playground this app's data is built from the site's databases:
> `uv run python -m playground.build apps reactor-antineutrinos`. Where the text below speaks of downloading
> or of `tools/endf.py`, it describes the copy in the exhibition, where the app was first made.
>
> The app has no data file of its own here: the page asks the site for the nuclides as it starts
> (`/api/reactor-antineutrinos/nuclides`; `tools/bake.py` and `tools/fit.mjs` work them out and `tools/tables.py` stores them as the tables `reactor_antineutrinos_*` in the site's `data/apps.sqlite`). So this copy needs the site running and does not work opened as a file from disk; the exhibition's
> copy still does. Where the text below speaks of `data.js`, it describes that copy.
>
> Find a nuclide suggests nuclides as you type. The names come from the site (`/api/suggest?kind=nuclide`, shown by the
> site's `static/suggest.js`); the page keeps those it can open (the fission products followed, isomers after their ground state) and writes each with its own half-life.

The two typefaces come from Google Fonts.

The reactor antineutrino spectrum by the summation method, taken apart: which fission
products send which antineutrinos, for any mix of the four fuels, any running time and
any time since shutdown. Sand falls one fission at a time (a simulation) and grows into
the exact hill; layers are the wait since the fission, or the sixteen leading parents.

At a detector the spectrum is weighted by the inverse beta decay cross section and by the survival of ν̄e over the
distance chosen: three flavours in vacuum, averaged over each 10 keV bin, with the mixing values of the 2026 *Review of
Particle Physics* (`mix` in the page's data, read from the PDG's file) for either mass ordering. Moving the distance
turns the picture to the full detectable spectrum, with a dashed line for no oscillation. NuGlass
(https://czczc.github.io/nuglass/) gives the same survival within 4 × 10⁻⁵ without matter. With matter of 2.6 g/cm³
the yield would be 1.2% higher at 52.5 km and 0.3% higher at 180 km.

An energy resolution r at 1 MeV spreads the positron's visible energy E (the antineutrino's less 0.78 MeV) by r/√E,
and the picture is then by reconstructed energy: the layers, the sand, the contributors in a window and the CSV's last
column. The buttons take measured values: JUNO 3.4% (⁶⁸Ge at the centre, arXiv:2511.14590), KamLAND 6.4%
(arXiv:1303.4667), Daya Bay 8.7% (a = 0.016, b = 0.081, c = 0.026 of arXiv:1610.04802 at 1 MeV). The line for the other
ordering uses the PDG's splittings for that ordering, without the fit an experiment makes.

## Files

- `index.html`, `style.css`, `app.js`: the page (drawing and controls).
- `core.js`: the numbers, no drawing. Beta shapes, the chains (closed solution per
  nuclide as a sum of exponentials), the spectrum, the inverse beta decay cross section,
  the fission-by-fission sampler. Used by the page and by the tools.
- `data.js`: 1,324 nuclides: yields for four fuels, half-lives, decay modes, beta
  branches, and what each file says its beta data rest on (`src`: total absorption
  intensities, total absorption mean energies only, or electron spectra). Built by the
  tools below; 0.56 MB.
- `tools/endf.py`: a small reader of ENDF-6 files (MF8: MT454, MT457, MT459).
- `tools/bake.py`: stage 1, ENDF files to `raw.json`.
- `tools/fit.mjs`: stage 2, `raw.json` to `data.js`. For the 273 nuclides that the
  library gives only a calculated continuous electron spectrum, it finds allowed
  branches on a ladder of endpoints 200 keV apart that reproduce the curve
  (non-negative least squares; mean residual 0.5%, worst 12%).
- `tools/check.mjs`: checks of `core.js` against the library's own numbers.

## Rebuilding the data

The data are ENDF/B-VIII.1 (since 2026-12-21; the first build used VIII.0). Download the
two archives listed at https://www.nndc.bnl.gov/endf-releases/?version=B-VIII.1,
`nfy/nfy-version.VIII.1.tar.gz` and `decay/decay-version.VIII.1.tar.gz`, unpack them, then:

    python3 tools/bake.py <.../nfy-version.VIII.1> <.../decay-version.VIII.1> /tmp/raw.json
    node tools/fit.mjs /tmp/raw.json
    node tools/check.mjs

## What the checks show (2026-12-21)

- Mean antineutrino energy per decay against the figure printed in each library file:
  median ratio 0.997 over 461 nuclides; about 0.5% low for the strongest emitters
  (no finite-size correction here). A few files disagree by much more (¹⁴²Cs, ⁹⁵Rb);
  for those the electron side agrees, so the printed figure is counted differently.
- Decays per fission from following the chains against the library's cumulative
  yields: within 0.2% in total for each fuel; 18 nuclides differ by more than 0.002
  per fission (isomer assignments such as ¹⁰²ᵐTc), because the yield and decay files
  were evaluated at different times.
- Inverse beta decay yield, 10⁻⁴³ cm² per fission, reactor run for ever, chains:
  ²³⁵U 6.23, ²³⁸U 9.54, ²³⁹Pu 4.20, ²⁴¹Pu 6.06. With ENDF/B-VIII.0 they were 6.14,
  9.59, 4.36, 6.30. The whole difference comes from ten decay files (⁹¹Rb, ⁹²Rb, ⁹⁷Y,
  ¹⁰¹Nb, ¹⁰⁵Mo, ¹⁰⁴⁻¹⁰⁷Tc, ¹³⁵Sb): ⁹²Rb's ground-state branch went from 51% to 95%,
  and ¹⁰¹Nb, ¹⁰⁵Mo and the four Tc isotopes now carry β intensities from Algora's
  total absorption measurement. The VIII.1 yield files differ from VIII.0 only in the
  ¹⁰⁹Ru and ¹⁰⁹Rh isomers and in the last digits for ²⁴¹Pu; that moves no yield above by
  more than 0.001.
- The sand agrees with the summation to better than 1.5% on count and yield over
  200,000 fissions per fuel.

## Assumptions made here, not in the library

- Fragment pairs for the sand: charges add up, each nuclide as often as listed (by
  iterative fitting of the heavy side, factors kept between 0.25 and 4), neutrons left
  over spread by 1.1 around the mean and never negative.
- Nuclides with yields but no decay file (168, far from stability, tiny yields) decay
  at once by β⁻ and send no counted antineutrino.
- Double beta decay is not followed: such a nuclide ends its chain.
- Where the listed branch intensities of a nuclide add up to more than its β⁻ share,
  the summation uses them as listed and the sand cannot send more than one per decay.
