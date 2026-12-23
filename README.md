# Particle Playground

Apps for exploring nuclear and particle data, served by one backend.

The data comes from two evaluated collections: the National Nuclear Data
Center (nuclides, levels, gamma rays, decays, cross sections) and the Particle
Data Group (particles, their properties and the measurements behind them).

This is the starting skeleton: a FastAPI app with a health check. The
databases, the API and the apps come next.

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

## Layout

```
playground/   the FastAPI app
tests/        pytest
data/         databases, built or downloaded (not in git)
deploy/       server units and runbook (not in git)
```
