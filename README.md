# Particle Playground

Apps for exploring nuclear and particle data, served by one backend.

The data comes from two evaluated collections: the National Nuclear Data
Center (nuclides, levels, gamma rays, decays, cross sections) and the Particle
Data Group (particles, their properties and the measurements behind them).

So far: the data layer for nuclides and particles, a page for every nuclide and every particle, one
search across both, the same data as JSON, and seven of the ten apps. The other three (Reactor
Antineutrinos, A Neutron in Matter, The s-process) still live in the exhibition and are linked there.

## Apps

Each app is a folder under `apps/`, served at `/<folder>/`: its page as it was made, with its own look.
What changed on moving here:

- its data bundle is built from the databases by its own script (`apps/<folder>/tools/`), and is not in git;
- a small link in a free corner leads back to this site (`playground/static/home-link.css`);
- its card for a nuclide or a particle links to that page here.

```bash
uv run python -m playground.build apps            # all bundles, about half a minute; needs node for two of them
uv run python -m playground.build apps decay-chains
```

| App | Built from | Bundle |
|---|---|---|
| `particle-flora` | the PDG file, and the Particles app's table (`data/raw/particles/pdg_table.json`, copied by hand) | `data.js` |
| `particle-pins` | the PDG file; reads `particle-flora`'s bundle for its links | `data.js` |
| `pdg-history` | the PDG file | `data/` (462 files, 17 MB) |
| `pdg-playbill` | `pdg-history`'s bundle | `data.js` |
| `decay-chains` | `nuclear.sqlite`: NuDat and the ENSDF decay datasets | `data.js`, `lines.js` |
| `capture-skyline` | `nuclear.sqlite`: CapGam, NIST and the ENSDF capture datasets | `data.js`, `levels.js` |
| `chart-of-nuclides` | `nuclear.sqlite`: NuDat; reads the two bundles above for its γ lines and links | `data.js` |

The nuclear apps' scripts keep their own rules. `playground/build/export.py` hands them the database in
the shapes they were written for: NuDat's records, and ENSDF datasets as their readers returned them.
An app that has not moved is sent on to the exhibition, so the apps' links to each other keep working.
Each app's own check is `node tools/check.mjs` in its folder (and `tools/check.py` where there is one).

## Pages and API

| Address | What |
|---|---|
| `/` | home: search, and the list of apps |
| `/nuclide/Cs-137` | a nuclide: ground state and isomers, energies and cross sections, decay radiation, adopted levels. `137Cs` and `cs137` lead to the same page. |
| `/particle/S010` | a particle entry of the Review of Particle Physics, by PDG identifier: Summary Table values and decay modes. `K+` and `321` lead to the same page. |
| `/search?q=` | a nuclide, an element, a particle name, or a gamma energy in keV |
| `/api/nuclide/{name}`, `/api/particle/{name}`, `/api/gammas?energy=&tolerance=`, `/api/search?q=` | the same as JSON; `/docs` describes them |

The pages are rendered on the server (`playground/templates/`, one stylesheet, no script). Links are
written with the prefix the site is served under, so it works at `/` and behind a proxy at a sub-path.

## Data

Two SQLite files in `data/` (not in git), opened read-only by the app:

- `pdgall-2026.0.sqlite`: the Particle Data Group's own file, as shipped (CC BY 4.0).
  Download it from https://pdg.lbl.gov/2026/api/index.html and put it in `data/`.
- `nuclear.sqlite`: built here from NNDC's files.

```bash
uv run python -m playground.build fetch    # downloads into data/raw/ (135 MB; CapGam is 288 requests, two minutes)
uv run python -m playground.build          # writes data/nuclear.sqlite (113 MB, about 10 s)
```

`nuclear.sqlite` so far has four sources. `source` records the address, date and checksum of each.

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

NuDat and ENSDF are occasionally an evaluation apart (¹³⁷Cs: 30.007 y in NuDat, 30.08 y in this ENSDF
decay dataset), and 42 nuclides ENSDF has are not on NuDat's chart.

The column comments are in `playground/build/nudat.py` and `playground/build/ensdf.py`.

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
count its ENSDF records against the archive. Without it those tests are skipped.

## Layout

```
playground/   the FastAPI app: app.py (routes), nuclear.py and particles.py (queries), fmt.py (numbers
              as text), templates/ and static/ (pages); build/ builds the database and the apps' bundles
apps/         the apps, one folder each
tests/        pytest
data/         databases, built or downloaded (not in git)
deploy/       server units and runbook (not in git)
```
