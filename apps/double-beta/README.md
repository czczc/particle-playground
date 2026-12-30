# Double Beta Decay

Two views of the same data, on chart paper.

**Backgrounds.** The isotopes that can decay by two β⁻ at once stand at their decay energies, above the γ lines of
natural uranium, thorium and potassium. The one chosen is shown close up: the peak of the decay without neutrinos at the
longest half-life limit, the end of the spectrum with neutrinos, and the γ lines there, all in a detector of the
resolution set.

**Neutrino mass.** The effective Majorana mass against the lightest neutrino's, with the bands of both orderings and what
the best limit excludes. A half-life can be asked for each isotope that has a mass limit.

A link remembers the view: `index.html#i=136Xe&r=60&w=100`, or `#v=mass&i=76Ge&t=28` (`t` is the power of ten of the
half-life in years).

## Data

The page asks for `/api/double-beta/data`, which `playground/doublebeta.py` works out from the databases on request:

- half-lives and mass limits: the PDG's Listings (`S076H0N`, `S076H2N`, `S076MW`), as they stand;
- decay energies and abundances: NuDat 3, as the Chart of Nuclides has them;
- γ lines: ENSDF, as Decay Chains has them, times the decays of each nuclide per decay of ²³⁸U, ²³²Th or ⁴⁰K in
  equilibrium, isomers included (²³⁴ᵐPa is fed in 99.3% of ²³⁴Th decays). Lines under 300 keV or 0.003 photons per 100
  decays are left out;
- neutrino mixing: the PDG's, as on the neutrino pages.

## Choices made here

- There is no history of the limits. The Listings drop a limit once a better one replaces it, so the dates of those left
  would give a wrong picture of what was known when.
- The half-life with neutrinos is the most precise one of those with a systematic uncertainty.
- No nuclear matrix element is taken from elsewhere. Half-life times mass squared is a constant of the isotope, and its
  range is that of the experiment with the longest half-life limit that also gives a range of the mass.
- Limits on the mass are ranked by the geometric middle of their range.
- The spectrum with neutrinos is that of Primakoff and Rosen. The bands use central values.

## Files

- `core.js`: the numbers, no drawing. `app.js`: the drawing, the controls and the address.
- `tools/check.mjs`: checks of `core.js` and the data against the running site; `uv run pytest` runs it.
