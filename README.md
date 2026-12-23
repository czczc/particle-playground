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
uv run python -m playground.build fetch    # downloads into data/raw/ (12 MB)
uv run python -m playground.build          # writes data/nuclear.sqlite
```

What `nuclear.sqlite` holds so far, all of it from the file NuDat 3 draws its chart from
(https://www.nndc.bnl.gov/nudat3/, `data/output.json`); the numbers are NuDat's, unchanged:

| Table | Rows | What |
|---|---|---|
| `nuclide` | 3,614 | name, Z, N, A, discovery record, which pages NuDat has |
| `level` | 4,106 | the ground state and the isomers on the chart: energy, mass excess, spin and parity, half-life, abundance |
| `decay_mode` | 6,345 | the decay modes of each level with their shares |
| `nuclide_value` | 71,829 | every other quantity with an uncertainty: binding and separation energies, Q values, first excited states, fission yields, deformation, thermal cross sections |
| `source` | 1 | where each source file came from, its date and checksum |

The column comments are in `playground/build/nudat.py`.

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

With `data/` built, the tests also compare every number in `nuclear.sqlite` with NuDat's file.
Without it those tests are skipped.

## Layout

```
playground/   the FastAPI app; playground/build/ builds the database
tests/        pytest
data/         databases, built or downloaded (not in git)
deploy/       server units and runbook (not in git)
```
