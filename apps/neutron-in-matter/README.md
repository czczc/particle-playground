# A Neutron in Matter: the neutron engine

> In Particle Playground this app's data is built here: `uv run python -m playground.build apps neutron-in-matter`,
> after `uv run python -m playground.build fetch lib81` has fetched Los Alamos's tables (22 GB read as they
> arrive, 6 GB kept in `data/raw/lib81/`) and after the Chart of Nuclides is built, whose element names it takes.
>
> It has no data files of its own here: a page that uses it asks the site for the list of elements as it starts
> (`/api/neutron-in-matter/index`), for an element when a medium needs it (`/api/neutron-in-matter/element/Ar`) and
> for bound hydrogen (`/api/neutron-in-matter/bound/h2o`). `tools/bake.py` works them out and stores them as the
> tables `neutron_in_matter_*` in the site's `data/apps.sqlite`. So this copy needs the site running and does
> not work opened as a file from disk; the exhibition's copy still does. Where the text below speaks of `data/`,
> or of `../capture-skyline/data.js`, it describes that copy: here NIST's abundances come from the nuclear database.
>
> Against the exhibition's bundle, built from the same release: 83 of the 84 elements come out the same byte for
> byte. Tantalum differs: the table of ¹⁸⁰ᵐTa is now the one of Los Alamos's erratum of 2026-06-15 (Pt-Ta-Lib81),
> whose energy grid has 13,335 points where the first table had 13,339, and whose cross sections differ from it
> by up to 0.11% (near 0.6 eV). The erratum's platinum tables have the cross sections of the first ones.

This was an app of its own, with the neutrons' paths in a white room, until Detector Response replaced it (2026-12-30; the
page is in the git history before that). What is left is what other apps use: the tables, and `core.js`, one neutron's
life in a material. Shielding sends neutrons through walls with it, Detector Response follows them in a detector, and the
materials' pages take their free paths from the tables. `/neutron-in-matter/` leads to Detector Response.

## Files

- `core.js`: everything that is not drawing: materials, cross-section lookup, the collision,
  one neutron's life, the tallies. Runs under node too.
- `data/index.js`: the elements, their isotopes and abundances.
  `data/<Element>.js`: loaded when a material needs that element. `data/sab-h2o.js`,
  `data/sab-poly.js`: hydrogen bound in water and in polyethylene. 28 MB in all; argon is 0.2 MB,
  uranium, the largest, 1.7 MB.
- `tools/bake.py`: builds the tables from the library, with the site's reader of the library's format
  (`playground/build/ace.py`). `tools/check.mjs`: the checks; it asks a running site for the cross sections.

## Sources

- **ENDF/B-VIII.1** neutron sublibrary, as processed by Los Alamos into ACE tables at 293.6 K:
  Lib81, https://nucleardata.lanl.gov/ace/lib81 (released 2025-09-11; 9.5 GB, of which only the
  `.10c` tables are read). The library itself is distributed by the National Nuclear Data Center.
- Thermal scattering for hydrogen in water and in polyethylene: ENDF81SaB,
  https://nucleardata.lanl.gov/ace/endf81sab (`h-h2o.70t`, `h-poly.70t`).
- Natural abundances: NIST's table of isotopic compositions, as already packed in
  `../capture-skyline/data.js`. NuDat's chart file was not used for this: it gives 8.84% for
  ¹²⁶Te (NIST: 18.84%) and no abundance for ¹⁴⁸Sm.
- Concrete: NIST's "Concrete, Portland" (2.30 g/cm³). The other densities are handbook values
  written in `core.js`; the stainless steel is a nominal 304.

## Rebuilding the data

```sh
# in the repository's folder; the archives are large, and only the 293.6 K tables are kept
uv run python -m playground.build fetch lib81
uv run python -m playground.build apps chart-of-nuclides neutron-in-matter
uv run uvicorn playground.app:app &          # the checks ask the site
node apps/neutron-in-matter/tools/check.mjs
```

`bake.py` says at its top what it keeps and how; in short, the library's own energy grid thinned
to 1% (1.67 million points of 4.66 million), elastic angular distributions in 32 equally likely
bins on a coarse energy grid, and every other neutron-producing reaction of a nuclide lumped into
one channel with 16 equally likely bins of outgoing energy.

## What the checks compare

`node tools/check.mjs` (about a minute) tests the engine against numbers known without it:
capture cross sections at 0.0253 eV; the mean lethargy gain per collision on hydrogen (1) and on
carbon; that a neutron left in graphite settles at a time-averaged 3/2 kT at 293.6 K and at 87 K;
that the time to capture from a thermal start is 1/(Σₐv) in water and in liquid argon; the
diffusion length in water (2.74 cm; measured about 2.75); the age of fission neutrons in water to
1.46 eV (26.3 cm²; measured 26 to 27); and the untouched share through 10 cm of water against
e^(−Σd).

## Limits

- 20 MeV at most. No photons: the apps add the γ rays of a capture or an inelastic collision.
- Atoms are a free gas at the medium's temperature, except hydrogen in water and polyethylene,
  so the slowest neutrons in other liquids and in crystals are not right, and resonances keep
  their 293.6 K width at any temperature.
- Inelastic scattering and (n,2n) are a 16-bin summary of the library; a neutron's energy after
  them is right on average, not event by event. Fission neutrons are not followed.
- Average cross sections in the unresolved resonance range.
- Near 57 keV the library makes argon clearer than ARTIE measured (a free path of 42 m against
  about 14 m). Detector Response can take ARTIE's cross section instead.
