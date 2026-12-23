# The s-process: iron to lead, one neutron at a time

> In Particle Playground this app's data is not built from the site's databases, which do not hold ENDF.
> Its bundle (`data.js`) is the one built in the exhibition, where the app was first made, copied here; it
> is not in git. The sources and the steps that built it are below, as they were written there.

Open `index.html` in a browser. Nothing to build and nothing to serve; it needs the network only for its three typefaces.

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
| `data.js` | 399 nuclides from Fe to Po: Maxwellian-averaged (n,γ) cross sections at 14 thermal energies, half-lives, decay modes, solar abundances (61 kB) |
| `tools/bake.py` | builds `data.js` |
| `tools/check.mjs` | checks of the engine: `node tools/check.mjs` |

`tools/` and this file are not deployed.

## Sources

- Cross sections: ENDF/B-VIII.1 as LANL processes it for transport codes (Lib81, the `.10c` tables at 293.6 K, the same download `../neutron-in-matter` uses), averaged over a Maxwellian by `bake.py`.
- Half-lives and decay modes: NuDat 3, read from `../chart-of-nuclides/data.js`.
- Solar abundances: K. Lodders, "Solar Elemental Abundances" (2020), arXiv:1912.00844, Tables 8 and 9. Its Table 9 lacks the rows for ¹⁵²Gd and ¹⁵⁶Dy; they are filled in as the remainder to 100%.
- KADoNiS at 30 keV, and NNDC's own 30 keV averages for ENDF/B-VII.1 (used only as a check of the averaging): Pritychenko and Mughabghab, Nucl. Data Sheets 113, 3120 (2012), arXiv:1208.2879, Table XI.

## Rebuilding the data

```sh
pdftotext -layout lodders-2020.pdf lodders.txt          # arXiv:1912.00844
pdftotext -layout pritychenko-2012.pdf pritychenko.txt  # arXiv:1208.2879
python3 -I tools/bake.py <Lib81 directory> lodders.txt pritychenko.txt
node tools/check.mjs
```

`bake.py` prints which unstable nuclides on the path have no evaluation, and writes `tools/bake-report.json` (not kept in git) with a nuclide-by-nuclide comparison against the published 30 keV values.

## What the model is and is not

The classical model: constant temperature and neutron density, iron-56 as the only seed, (n,γ) and laboratory decays only. No isomers, no stellar decay rates, no stellar enhancement factors. The page's About box says where that matters (⁸⁰Kr, ¹⁵²Gd, ¹⁵⁴Gd, ¹⁷⁶Lu and ¹⁷⁶Hf, the ⁸⁵Kr branching).
