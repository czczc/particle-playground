# The s-process: iron to lead, one neutron at a time

> In Particle Playground this app's data is built here: `uv run python -m playground.build apps s-process`, after
> `uv run python -m playground.build fetch lib81 arxiv` has fetched Los Alamos's tables and the two papers, and
> after the Chart of Nuclides is built, whose half-lives and decay modes (NuDat's) it takes.
>
> The app has no data file of its own here: the page asks the site for the nuclides as it starts
> (`/api/s-process/nuclides`; `tools/bake.py` works them out and stores them as the tables `s_process_*` in the
> site's `data/apps.sqlite`). So this copy needs the site running and does not work opened as a file from disk;
> the exhibition's copy still does. Where the text below speaks of `data.js`, it describes that copy.
>
> Against the exhibition's `data.js`: every one of the 399 nuclides comes out the same, and so does the
> comparison with the published 30 keV values.

It needs the network for its three typefaces.

The slow neutron-capture process, run in the page from a nuclear data library and laid beside the solar system. The picture is a photographic plate (a negative) of the chart of nuclides from iron to polonium: the more nuclei at a nuclide, the larger and blacker its image. Three exposures:

- **One nucleus**: a random walk from iron-56 with the true odds, on an even clock, so the waits are to scale.
- **One exposure**: every nucleus gets the same neutron exposure τ; the abundances move up the chart as a wave.
- **A star's mixture**: exposures distributed as exp(−τ/τ₀), the classical model, compared with the solar system's s-only nuclides.

The page opens on the unexposed plate: nothing is released until asked.

## Files

| File | What it is |
|---|---|
| `index.html`, `style.css`, `app.js` | the page: the plate, the paper jacket with the controls, the rules card, the trace |
| `core.js` | the engine, free of drawing: network, rates, the one-pass solution for a mixture, time stepping for one exposure, the walker, the fit |
| `tools/bake.py` | builds the tables: 399 nuclides from Fe to Po with Maxwellian-averaged (n,γ) cross sections at 14 thermal energies, half-lives, decay modes, solar abundances |
| `tools/check.mjs` | checks of the engine: `node tools/check.mjs` |

`tools/` and this file are not deployed.

## Sources

- Cross sections: ENDF/B-VIII.1 as LANL processes it for transport codes (Lib81, the `.10c` tables at 293.6 K, the same download `../neutron-in-matter` uses), averaged over a Maxwellian by `bake.py`.
- Half-lives and decay modes: NuDat 3, read from `../chart-of-nuclides/data.js`.
- Solar abundances: K. Lodders, "Solar Elemental Abundances" (2020), arXiv:1912.00844, Tables 8 and 9. Its Table 9 lacks the rows for ¹⁵²Gd and ¹⁵⁶Dy; they are filled in as the remainder to 100%.
- KADoNiS at 30 keV, and NNDC's own 30 keV averages for ENDF/B-VII.1 (used only as a check of the averaging): Pritychenko and Mughabghab, Nucl. Data Sheets 113, 3120 (2012), arXiv:1208.2879, Table XI.

## Rebuilding the data

```sh
# in the repository's folder; pdftotext (poppler) turns the two papers into text
uv run python -m playground.build fetch lib81 arxiv     # arXiv:1912.00844v1 and arXiv:1208.2879v3
uv run python -m playground.build apps chart-of-nuclides s-process
uv run uvicorn playground.app:app &                     # the checks ask the site
node apps/s-process/tools/check.mjs
```

`bake.py` prints which unstable nuclides on the path have no evaluation, and writes `data/work/s-process-report.json` (not in git) with a nuclide-by-nuclide comparison against the published 30 keV values.

## What the model is and is not

The classical model: constant temperature and neutron density, iron-56 as the only seed, (n,γ) and laboratory decays only. No isomers, no stellar decay rates, no stellar enhancement factors. The page's About box says where that matters (⁸⁰Kr, ¹⁵²Gd, ¹⁵⁴Gd, ¹⁷⁶Lu and ¹⁷⁶Hf, the ⁸⁵Kr branching).
