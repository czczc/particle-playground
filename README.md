# Particle Playground

Apps for exploring nuclear and particle data, served by one backend.

The data comes from two evaluated collections: the National Nuclear Data
Center (nuclides, levels, gamma rays, decays, cross sections) and the Particle
Data Group (particles, their properties and the measurements behind them).

So far: the data layer for nuclides and particles, a page for every nuclide and every particle, one
search across both, the same data as JSON, and the ten apps.

## Apps

Each app is a folder under `apps/`, served at `/<folder>/`: its page as it was made, with its own look.
What changed on moving here:

- eight of the ten have no data file of their own. Each asks the API for its whole set as it starts
  (`static/app-data.js` is the few lines every such page begins with), and three ask for more as they go: Decay
  Chains its γ and α lines, Capture Skyline its level schemes, PDG History its particles. So they need the site
  running, and do not work opened as files from disk;
- what an app's own script (`apps/<folder>/tools/`) works out from the databases is stored as tables in
  `data/apps.sqlite`; what is the source data repacked (Capture Skyline's datasets, PDG History's entries) the API
  reads from the source database when asked;
- the two apps on neutron cross sections still load data bundles, which are not in git (below);
- a small link in a free corner leads back to this site (`playground/static/home-link.css`);
- its card for a nuclide or a particle links to that page here.

```bash
uv run python -m playground.build apps            # data/apps.sqlite, about half a minute; needs node for three of them
uv run python -m playground.build apps decay-chains
```

| App | Built from | Its data |
|---|---|---|
| `particle-flora` | the PDG file, and the Particles app's table (`data/raw/particles/pdg_table.json`, copied by hand) | its table in `apps.sqlite` |
| `particle-pins` | the PDG file; reads `particle-flora`'s table for its links | its pins in `apps.sqlite` |
| `pdg-history` | the PDG file | its list of identifiers and its statistics in `apps.sqlite`; the API reads a particle's entry from the PDG file |
| `pdg-playbill` | what `pdg-history`'s build leaves in `data/work/` | its counts in `apps.sqlite` |
| `decay-chains` | `nuclear.sqlite`: NuDat and the ENSDF decay datasets | its nuclides and lines in `apps.sqlite` |
| `capture-skyline` | `nuclear.sqlite`: CapGam, NIST and the ENSDF capture datasets | the API packs its datasets from `nuclear.sqlite`; its level schemes in `apps.sqlite` |
| `chart-of-nuclides` | `nuclear.sqlite`: NuDat; reads Decay Chains' tables for its γ lines | its nuclides in `apps.sqlite` |
| `reactor-antineutrinos` | `nuclear.sqlite`: ENDF/B-VIII.1 fission yields and decay data | its nuclides in `apps.sqlite` |
| `neutron-in-matter` | not built here: ENDF/B-VIII.1 neutron cross sections, as Los Alamos processes them (Lib81) | a bundle: `data/` (87 files, 28 MB) |
| `s-process` | not built here: the same Lib81 tables, NuDat, and solar abundances (Lodders 2020) | a bundle: `data.js` (61 kB) |

ENDF's neutron cross sections are not in the databases. The last two apps' bundles are the ones built
where the apps were first made, copied into their folders; each app's README gives its sources and the
steps that built its bundle.

The nuclear apps' scripts keep their own rules. `playground/build/export.py` hands them the database in
the shapes they were written for: NuDat's records, and ENSDF datasets and ENDF files as their readers
returned them.
`uv run pytest` checks the apps too (`tests/test_apps.py`): what four of them are given against the
databases, and every app's calculations. Those are JavaScript that runs in the browser, so their checks
are JavaScript (`apps/<folder>/tools/check.mjs`), run by pytest with node. Seven of them ask the site for data as
their pages do (PDG History's reads `data/work/`, since it goes over every entry): pytest starts a site for them; run by hand they ask
`http://127.0.0.1:8000`, or the address in `PLAYGROUND`.

## Pages and API

| Address | What |
|---|---|
| `/` | home: search, and the list of apps |
| `/nuclide/Cs-137` | a nuclide: ground state and isomers, energies and cross sections, decay radiation, ENDF decay data, what its fission makes, how much of it fission makes, adopted levels. `137Cs` and `cs137` lead to the same page. |
| `/particle/S010` | a particle entry of the Review of Particle Physics, by PDG identifier: Summary Table values and decay modes. `K+` and `321` lead to the same page. |
| `/search?q=` | a nuclide, an element, a particle name, or the energy in keV of a gamma ray or a β⁻ endpoint |
| `/api/nuclide/{name}`, `/api/particle/{name}`, `/api/gammas?energy=&tolerance=`, `/api/betas?endpoint=&tolerance=`, `/api/search?q=` | the same as JSON; `/docs` describes them |
| `/api/suggest?q=` | what a few typed characters could become (`cs`, `137`, `cs13`, `K`, `1460.8`), each with a note and the page it leads to; the search box shows them as you type. With `kind=nuclide`, nuclides only, for an app's own box |
| `/api/endf/decay/{name}`, `/api/endf/fission/{name}` | the full lists, in the files' own numbers: every spectrum and line of a nuclide's ENDF decay files; every yield of its fission |
| `/api/decay-chains/nuclides`, `/api/decay-chains/lines?states=`, `/api/decay-chains/lines/near?energy=&window=&kind=&least=` | for Decay Chains: every nuclide with its half-life, modes, isomers and isomer feeding; the γ and α lines of the decays of the states asked for; the lines near an energy |
| `/api/capture-skyline/datasets`, `/api/capture-skyline/levels`, `/api/capture-skyline/levels/{dataset}` | for Capture Skyline: every CapGam dataset with its lines, cross section and the product's neutron separation energy, packed from the CapGam and NIST tables; the level schemes there are, in brief; one of them whole |
| `/api/pdg-history/index`, `/api/pdg-history/entry/{root}`, `/api/pdg-history/stats` | for PDG History: the tree of identifiers; every value, measurement and reference under one particle or section, read from the PDG file; the report card's statistics |
| `/api/pdg-playbill/bill` | for Who Measured the Book: the Listings' measurements counted by technique code, year and field, and who holds the Summary Table's values |
| `/api/particle-flora/table` | for A Flora of the Particle Table: the Particles app's table with the PDG's masses, widths and branching fractions where it has them |
| `/api/reactor-antineutrinos/nuclides` | for Reactor Antineutrinos: the fission products of four fuels with their yields, half-lives, decay modes and β⁻ branches |
| `/api/particle-pins/pins` | for Particle Pins: every particle entry with a mass, with its mass, its width or lifetime, quantum numbers and quark content, by the app's rules |
| `/api/chart-of-nuclides/chart` | for the Chart of Nuclides: 45 numbers per nuclide of NuDat as columns, and per nuclide its half-life, decay modes, isomers and selected γ lines |

Every answer under `/api/` carries a validator (`ETag`) made of the three databases' and the backend code's sizes
and times of writing, and `Cache-Control: no-cache`: a browser keeps the answer, asks before using it again, and is
told `304` with no body, and no query run, unless a database was rebuilt or the code updated.

The pages are rendered on the server (`playground/templates/`, one stylesheet). The one script,
`static/suggest.js`, adds the suggestions to any search form marked `data-suggest`; without it the form still searches.
Three apps load it too, for the box that takes a nuclide (Decay Chains' Start from, the Chart of Nuclides' Find,
Reactor Antineutrinos' Find a nuclide): the app keeps the suggestions it can open, writes each with its own
half-life, and choosing one does what the box's button does. The other apps' boxes already list matches from
their own data as you type. Links are
written with the prefix the site is served under, so it works at `/` and behind a proxy at a sub-path.

## Data

Three SQLite files in `data/` (not in git), opened read-only by the app:

- `pdgall-2026.0.sqlite`: the Particle Data Group's own file, as shipped (CC BY 4.0).
  Download it from https://pdg.lbl.gov/2026/api/index.html and put it in `data/`.
- `nuclear.sqlite`: built here from NNDC's files.
- `apps.sqlite` (16 MB): what the apps' build scripts work out from the other two, and the apps ask the API for. `python -m playground.build apps` writes it; the tables are listed at the end of this section.

```bash
uv run python -m playground.build fetch    # downloads into data/raw/ (106 MB; CapGam is 288 requests, two minutes)
uv run python -m playground.build fetch endf   # or one source: nudat, ensdf, capgam, endf
uv run python -m playground.build          # writes data/nuclear.sqlite (152 MB, about 13 s)
```

`nuclear.sqlite` so far has five sources. `source` records the address, date and checksum of each.

**NuDat 3**, the file its chart is drawn from (https://www.nndc.bnl.gov/nudat3/, `data/output.json`).
The numbers are NuDat's, unchanged.

| Table | Rows | What |
|---|---|---|
| `nuclide` | 3,614 | name, Z, N, A, discovery record, which pages NuDat has |
| `level` | 4,106 | the ground state and the isomers on the chart: energy, mass excess, spin and parity, half-life, abundance |
| `decay_mode` | 6,345 | the decay modes of each level with their shares |
| `nuclide_value` | 71,829 | every other quantity with an uncertainty: binding and separation energies, Q values, first excited states, fission yields, deformation, thermal cross sections |

**ENSDF**, the distribution of 7 December 2026 (https://www.nndc.bnl.gov/ensdfarchivals/): the adopted
levels and gammas of every nuclide, every decay dataset and every (n,γ) dataset, 8,556 of the archive's
20,138 datasets. Each field is kept as the evaluator wrote it, with a numeric copy for searching.
Not loaded: the other reaction datasets, comments, and particle and Q-value records.

| Table | Rows | What |
|---|---|---|
| `ensdf_dataset` | 8,556 | 3,446 adopted, 4,490 decay, 620 capture; for a decay, the parent and the mode |
| `ensdf_level` | 283,243 | energy, spin and parity, half-life, isomer mark |
| `ensdf_gamma` | 518,169 | energy, intensity, multipolarity, mixing ratio, conversion coefficient, the level it leaves |
| `ensdf_feeding` | 29,730 | β⁻, capture and β⁺, and α branches to each level, with log ft |
| `ensdf_parent` | 4,572 | the decaying state: energy, spin and parity, half-life, Q |
| `ensdf_normalization` | 4,616 | the factors that turn relative intensities into per 100 decays |
| `ensdf_xref` | 15,856 | for each nuclide, its other datasets by letter; a level's `XREF=` names those it was seen in |
| `ensdf_reference` | 32,698 | what a reference key such as `1983BE18` stands for |

`ensdf_dataset.history` holds each dataset's history records (evaluators, publication, literature cutoff).

**CapGam** (https://www.nndc.bnl.gov/capgam/), thermal-neutron capture gamma rays, from its REST API; and
**NIST**'s isotope table (relative atomic masses and isotopic compositions), which Capture Skyline needs.

| Table | Rows | What |
|---|---|---|
| `capgam_dataset` | 287 | one per target (27 targets have two): cross section, normalization, the ENSDF dataset it is made from |
| `capgam_gamma` | 79,038 | energy, primary or not, intensity as in ENSDF and per 100 captures |
| `nist_isotope` | 3,352 | symbol, relative atomic mass, isotopic composition |

**ENDF/B-VIII.1** (https://www.nndc.bnl.gov/endf-releases/?version=B-VIII.1), two of its sublibraries:
the neutron-induced fission yields of 31 nuclides, and the decay data of 3,821 nuclides and isomers.
The numbers are the files', unchanged: energies in eV, half-lives in seconds, yields and branchings as
fractions. Not loaded: the neutron cross sections (another sublibrary), and the spontaneous-fission
neutron data that 27 decay files carry.

| Table | Rows | What |
|---|---|---|
| `endf_material` | 3,852 | one per file: the nuclide, its isomer number, the evaluators' description |
| `endf_yield` | 64,636 | per fissioning nuclide, neutron energy and product: the independent and the cumulative yield |
| `endf_decay` | 3,821 | half-life, mean energies per decay, spin and parity; 245 are stable |
| `endf_decay_mode` | 5,212 | what is emitted, Q, branching, the daughter's isomer number |
| `endf_spectrum` | 7,115 | per kind of radiation: normalization, mean energy, and for 839 a continuous spectrum |
| `endf_line` | 224,118 | the lines of a spectrum; for β⁻ and capture they are the branches, with their endpoints |

NuDat and ENSDF are occasionally an evaluation apart (¹³⁷Cs: 30.007 y in NuDat, 30.08 y in this ENSDF
decay dataset), and 42 nuclides ENSDF has are not on NuDat's chart.

The column comments are in `playground/build/nudat.py`, `ensdf.py`, `capgam.py` and `endf.py`.

**`apps.sqlite`**: worked out by the apps' own rules, which their READMEs give; not source data.

| Table | Rows | What | Written by |
|---|---|---|---|
| `decay_chains_nuclide`, `_info` | 3,614, 2 | per nuclide of NuDat: half-life, decay modes, isomers, three Q values, mass excess, and from ENSDF how much of each decay ends in an isomer of the product; the file's date and the elements' symbols | `apps/decay-chains/tools/bake.py` |
| `decay_chains_line` | 101,035 | the γ and α lines of 2,987 decays, from the ENSDF decay datasets: prompt γ rays per 100 decays by that mode, α lines per 100 α decays | `apps/decay-chains/tools/bake.py` |
| `capture_skyline_scheme` | 287 | per CapGam dataset: the capture state, the ground state, the normalization | `apps/capture-skyline/tools/bake_levels.py` |
| `capture_skyline_level` | 17,228 | the levels of those datasets in ENSDF | the same |
| `capture_skyline_gamma` | 51,186 | their γ rays, each with the level it leaves and the level it reaches | the same |
| `pdg_history_calibration`, `_jump`, `_tense`, `_hunt`, `_count` | 47, 120, 174, 158, 9 | the report card per earlier edition, the largest moves between editions, the widest scale factors, the searches, single counts | `apps/pdg-history/tools/tables.py`, from the app's engine run by `tools/stats.mjs` |
| `chart_of_nuclides_nuclide`, `_element`, `_info` | 3,614, 119, 2 | per nuclide of NuDat: 45 numbers (half-life, masses, separation and Q energies, first excited states, cross sections, fission yields), half-life as stated, decay modes, isomers, selected γ lines; the elements' symbols and names; the dates of the sources | `apps/chart-of-nuclides/tools/bake.py` |
| `pdg_history_node`, `_info` | 21,572, 7 | the PDG's tree of identifiers, those with a value or a measurement and their ancestors, each with its number of editions and of measurements | `apps/pdg-history/tools/bake.py` |
| `pdg_playbill_act`, `_off`, `_quantity`, `_root`, `_oldest`, `_field`, `_info` | 407, 15, 841, 390, 14, 6, 10 | per technique code: measurements, papers, Summary Table values held, by year and by field; the codes left off; the quantities and particles named | `apps/pdg-playbill/tools/tables.py`, from `tools/bake.mjs` |
| `particle_flora_particle`, `_channel`, `_antiparticle`, `_info` | 297, 2,589, 226, 4 | the Particles app's table: per particle its mass and width, per decay channel its branching fraction, with the PDG's entry and printed value where the number is the PDG's | `apps/particle-flora/tools/bake.py` |
| `reactor_antineutrinos_nuclide`, `_fuel` | 1,324, 4 | per fission product: yields for four fuels, half-life, decay modes, β⁻ branches (for 273, fitted to the library's continuous spectrum) | `apps/reactor-antineutrinos/tools/tables.py`, from `tools/bake.py` and `tools/fit.mjs` |
| `particle_pins_pin`, `_left`, `_info` | 397, 41, 5 | per particle entry with a mass: the mass and the width or lifetime taken (MeV, seconds, and the Review's text), quantum numbers, charges, quark content; the entries left out and why; the PDG's citation | `apps/particle-pins/tools/bake.py` |

The column comments are in those scripts. `data/work/` holds what one stage of an app's build hands to the next
as JSON (PDG History's list, entries and statistics; the playbill's and the reactor app's sets before they are
stored); it is not served.

## Run

```bash
uv sync
uv run uvicorn playground.app:app --reload
```

Then open http://127.0.0.1:8000/health or http://127.0.0.1:8000/docs.

## Test

```bash
uv run pytest
```

With `data/` built, the tests also compare every number in `nuclear.sqlite` with NuDat's file and
count its ENSDF records against the archive. Without it those tests are skipped. With the apps' bundles
built and node installed, they run each app's checks as well, except A Neutron in Matter's, which takes
most of a minute: `node tools/check.mjs` in its folder runs it.

## Layout

```
playground/   the FastAPI app: app.py (routes), nuclear.py and particles.py (queries), appdata.py, capture.py
              and history.py (what the apps ask for), fmt.py (numbers as text), templates/ and static/ (pages);
              build/ builds the database and the apps' bundles
apps/         the apps, one folder each
tests/        pytest
data/         databases, built or downloaded (not in git)
deploy/       server units and runbook (not in git)
```
