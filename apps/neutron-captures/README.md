# Neutron Captures

The γ rays of thermal-neutron capture. The owner chose the layout from three mock-ups; the app before it, a city at night, is
Capture Skyline now (`apps/capture-skyline/`).

**Spectrum.** A material, a nuclide or a mix by mass. Its lines per 100 captures, coloured by isotope; who captures; and for the
chosen line the level scheme, with the γ rays that come in the same capture and how likely each is.

**Level scheme.** All levels and placed γ rays of one isotope down to an intensity, the number of γ rays in a capture, and the commonest decay
paths; as a PDF too, by `../capture-skyline/scheme2d.js`. The paths are also beside the spectrum, where a click shows one in the small scheme.

**Find a line.** Several peaks at once, and a strip of lines for each target nuclide that fits, the best first.

A link remembers what is set: `#t=H2O 99.9 Gd 0.1&e=2223&p=182 944&o=157Gd&x=0-3000` with `t` the target (a material's name, `40Ar`, a formula,
or parts by mass), `e` the chosen line in keV, `p` the peaks, `o` the isotope shown alone and `x` the enlarged range, `y=lin` or `y=log` the vertical
scale, `s=own` the lines per 100 captures of the isotope alone, `v=find` with `in=` the search for peaks of whole captures, `v=scheme` the level scheme, and `in=400-5` whole captures in a detector, its width and height in cm and its σ in % at 1 MeV, with the material before them where the
target is not a detector itself, `in=scintillator_LAB-400-5`; or
`#v=find&p=182 944 962&tol=2&el=Fe Cr`. `n=Ar40`, as links to the older app were written, works too.

## Files

- `core.js`: samples, which intensities count, what comes together, which targets fit; no drawing.
- `summed.js`: whole captures in a detector, by the photon transport of `../detector-response/core.js`, which loads when it is asked for.
- `app.js`, `index.html`, `style.css`: the page.
- `tools/continuum.py`: the model of the γ rays that no list has, for gadolinium, as a table of the site's database.
- `tools/check.mjs`: the checks, against a running site; `uv run pytest` runs it.
- From `../capture-skyline/`: `core.js` (the datasets, the shares in a mix) and `cascade-core.js` (the level schemes, random walks).
- The site gives the data at `/api/capture-skyline/` and the materials and cross sections at `/api/neutron-captures/data`.

## The rules

- The share of an isotope is atoms × thermal capture cross section, CapGam's or, where it has none, that of ENDF/B-VIII.1. Without
  the second, lead would be all ²⁰⁴Pb: ²⁰⁷Pb takes most of its captures. Lines in a mix are its lines per 100 captures times the share.
- Whether a dataset is per 100 captures: a capture gives out the neutron separation energy, and one first γ ray leaves the
  capture state. ENSDF's normalization is not believed where the lines carry over 1.2 times that energy (9 datasets, ¹⁶²Dy
  at 21 times), and a dataset without one is taken as it stands where the lines carry 0.9 to 1.12 of it and the first γ rays come to 85 to
  112 in 100 (10 datasets, ⁵³Cr, ⁵⁴Fe and ⁶⁵Cu among them). ¹⁵⁵Gd is relative in ENSDF, and
  the IAEA's cross sections of its 89 and 199 keV lines (1380 and 2020 b per atom of the element) set its scale: 0.0072. What feeds the ground state of ¹⁵⁶Gd then
  comes to 83 in 100, as in ¹⁵⁸Gd to 80, the rest being γ rays that no list has. The others are relative: named beside a mix, drawn alone.
- The chance of a second γ ray: branching at each level by intensity × (1 + conversion coefficient), forward from where the first ends, and
  backward by Bayes's rule from the capture state. Checked against random walks.
- Conversion coefficients missing in a capture dataset come from the nuclide's other datasets in ENSDF (`playground/capture.py`): without
  them the 89 keV of ¹⁵⁶Gd, converted four times in five, would be a photon each time.
- The continuum of ¹⁵⁵Gd and ¹⁵⁷Gd (`tools/continuum.py`, which says how): a statistical cascade with nothing fitted to γ rays of gadolinium. Beside measurements:
  182 keV 18.0 (18.3 measured) and 79.5 keV 11.8 (9.8) per 100 captures on ¹⁵⁷Gd, 199 keV 20.2 (22.8) and 89 keV 17.5 (15.1) on ¹⁵⁵Gd; the mean radiative width of the
  resonances 87 and 89 meV (101 and 107, n_TOF); the ground state fed from the continuum in 3.8 and 4.5% of captures (Choi and others: 4.7 to 6.5 for ¹⁵⁵Gd). With the listed
  lines it came to 1.03 and 1.04 times the energy of a capture before it was scaled. Another spin cut-off, resonance spacing or strength changes it by 10% or less above 1 MeV, by up to 35% below.
- In a detector, a capture is a walk down the scheme (first γ rays listed for 80 in 100 or more), one of 6000 drawn from the model (gadolinium), or lines of the
  list until the energy is used up. Everything a capture leaves counts as one signal. Sums are kept in 10 keV and spread by σ√E at the drawing.
  The materials that are detectors are `MEDIA` in `summed.js`; the target field offers them first. γ rays travel in the target itself if it is one, else in
  one of `HOSTS`, as if the target were too thin to matter there. The liquids that the PDG has not are `LIQUIDS` in `playground/materials.py`.
- In water the signal is Cherenkov light, summed over the electrons (both of a pair) and given as the kinetic energy of one electron with as much. A capture on ¹⁵⁷Gd
  comes to 5.0 MeV total energy on average, where Super-Kamiokande's papers say 4 to 5; one on hydrogen to 1.5 MeV kinetic. The threshold is 0.26 MeV (n = 1.34).
- Where the listed first γ rays cover under 80 captures in 100, as for ¹⁵⁷Gd, the page says so. The shares of decay paths are then multiplied by that part, and the number of γ rays
  comes from the model for gadolinium and is not given for others: the listed lines alone would make it 1.7 for ¹⁵⁷Gd where the model has 3.6.
- Peaks of whole captures: an isotope has one, at the neutron separation energy (CapGam's, else NuDat's). The place of a peak is taken to be known to half of σ (at least 4 keV), and those within 2.5 times that are ordered by ln(captures) − pull² / 2, with captures as
  atoms × cross section, the detector's own atoms as they are and one in 10,000 of any other element, and 2 more for an element that fits another peak. In the page each strip is 2500 captures
  followed through the detector.
- The fit to peaks: (peaks found / peaks)² × √(share of the target's strength between the outermost peaks, 50 keV beyond, that they make up × their mean strength beside the strongest line).
