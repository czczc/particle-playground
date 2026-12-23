# Particle Playground

Apps for exploring nuclear and particle data, served by one backend.

The data comes from two evaluated collections: the National Nuclear Data
Center (nuclides, levels, gamma rays, decays, cross sections) and the Particle
Data Group (particles, their properties and the measurements behind them).

So far: a FastAPI app with a health check, and the first part of the data layer.
The API and the apps come next.

## Data

Two SQLite files in `data/` (not in git), opened read-only by the app:

- `pdgall-2026.0.sqlite`: the Particle Data Group's own file, as shipped (CC BY 4.0).
  Download it from https://pdg.lbl.gov/2026/api/index.html and put it in `data/`.
- `nuclear.sqlite`: built here from NNDC's files.

```bash
uv run python -m playground.build fetch    # downloads into data/raw/ (55 MB)
uv run python -m playground.build          # writes data/nuclear.sqlite (89 MB, about 8 s)
```

`nuclear.sqlite` so far has two sources. `source` records the address, date and checksum of each.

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
Not loaded: the other reaction datasets, comments, references, and particle records.

| Table | Rows | What |
|---|---|---|
| `ensdf_dataset` | 8,556 | 3,446 adopted, 4,490 decay, 620 capture; for a decay, the parent and the mode |
| `ensdf_level` | 283,243 | energy, spin and parity, half-life, isomer mark |
| `ensdf_gamma` | 518,169 | energy, intensity, multipolarity, mixing ratio, conversion coefficient, the level it leaves |
| `ensdf_feeding` | 29,730 | β⁻, capture and β⁺, and α branches to each level, with log ft |
| `ensdf_parent` | 4,572 | the decaying state: energy, spin and parity, half-life, Q |
| `ensdf_normalization` | 4,616 | the factors that turn relative intensities into per 100 decays |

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
playground/   the FastAPI app; playground/build/ builds the database
tests/        pytest
data/         databases, built or downloaded (not in git)
deploy/       server units and runbook (not in git)
```
