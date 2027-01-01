# Particle Playground

Apps for exploring nuclear and particle data, served by one backend.

The data comes from two evaluated collections: the National Nuclear Data
Center (nuclides, levels, gamma rays, decays, cross sections) and the Particle
Data Group (particles, their properties and the measurements behind them).

So far: the data layer for nuclides and particles, a page for every nuclide and every particle, one
search across both, the same data as JSON, and the apps.

## Apps

Each app is a folder under `apps/`, served at `/<folder>/`: its page as it was made, with its own look.
What changed on moving here:

- none has a data file of its own. Each asks the API for its whole set as it starts
  (`static/app-data.js` is the few lines every such page begins with), and five ask for more as they go: Decay
  Chains its γ and α lines, Neutron Captures its level schemes, PDG History its particles, Shielding and
  Detector Response their elements and sources. So they need the site running, and do not work opened as files from disk;
- what an app's own script (`apps/<folder>/tools/`) works out from the databases is stored as tables in
  `data/apps.sqlite`; what is the source data repacked (Neutron Captures' datasets, PDG History's entries) the API
  reads from the source database when asked;
- the two apps on neutron cross sections are built from Los Alamos's tables themselves, which hold more than
  the database keeps of them (below);
- the site's mark and name lead back to this site (`playground/static/home-link.css`), and the tab has the same mark (`playground/static/icon.svg`);
- its card for a nuclide or a particle links to that page here.

```bash
uv run python -m playground.build apps            # data/apps.sqlite, about a minute; needs node for three of them
uv run python -m playground.build apps decay-chains
```

| App | Built from | Its data |
|---|---|---|
| `particle-flora` | the PDG file, and the Particles app's table for the channels (`data/raw/particles/pdg_table.json`, copied by hand) | its table in `apps.sqlite` |
| `particle-pins` | the PDG file; reads `particle-flora`'s table for its links | its pins in `apps.sqlite` |
| `pdg-history` | the PDG file | its list of identifiers and its statistics in `apps.sqlite`; the API reads a particle's entry from the PDG file |
| `pdg-playbill` | what `pdg-history`'s build leaves in `data/work/` | its counts in `apps.sqlite` |
| `decay-chains` | `nuclear.sqlite`: NuDat and the ENSDF decay datasets | its nuclides and lines in `apps.sqlite` |
| `capture-skyline` | `nuclear.sqlite`: CapGam, NIST and the ENSDF capture datasets | the API packs its datasets from `nuclear.sqlite`; its level schemes in `apps.sqlite` |
| `neutron-captures` | ENSDF's levels of ¹⁵⁶Gd and ¹⁵⁸Gd, CapGam and `capture-skyline`'s schemes, for a model of the γ rays that no list has | `capture_continuum` in `apps.sqlite`; `capture-skyline`'s datasets and level schemes from the API, with that app's `core.js` and `cascade-core.js` |
| `chart-of-nuclides` | `nuclear.sqlite`: NuDat; reads Decay Chains' tables for its γ lines | its nuclides in `apps.sqlite` |
| `nuclide-trends` | nothing of its own | the chart's nuclides from its address of the API, with the chart's `core.js` for the formulas |
| `reactor-antineutrinos` | `nuclear.sqlite`: ENDF/B-VIII.1 fission yields and decay data | its nuclides in `apps.sqlite` |
| `fission-sands` | nothing of its own | the nuclides of `reactor-antineutrinos` from its address of the API, with that app's `core.js` |
| `nuclide-island` | nothing of its own | the nuclides of `decay-chains` and, for a fission, of `reactor-antineutrinos` from their addresses of the API, with those apps' `core.js` |
| `double-beta` | the PDG file; the chart's Q values and Decay Chains' lines in `apps.sqlite` | nothing: the API works its data out on request (`playground/doublebeta.py`) |
| `detector-response` | ENSDF's level schemes and NuDat's branchings in `nuclear.sqlite`; the cross sections of `neutron-in-matter` and `shielding`, the cascades of `capture-skyline` | nothing: the API works a source out on request (`playground/response.py`) |
| `neutron-in-matter` (no page: the neutrons of Shielding and Detector Response) | Los Alamos's tables of ENDF/B-VIII.1 at 293.6 K in `data/raw/lib81/` (`fetch lib81`); NIST's abundances from `nuclear.sqlite`; the chart's element names | its elements, nuclides and bound hydrogen in `apps.sqlite` |
| `activity` | Los Alamos's tables of ENDF/B-VIII.1 (`fetch lib81`), Decay Chains' half-lives and lines, ENSDF's feedings; isotopes from `nuclear.sqlite` and materials from `stopping-power`'s tables; published rates of muon spallation, typed in `tools/muons.py` | its averaged cross sections, decays, spallation rates and laboratories in `apps.sqlite` |
| `kinematics` | masses, decays and levels from `nuclear.sqlite`; the particles and channels of `particle-flora`'s table | nothing: the API gives them as they are (`playground/kinematics.py`) |
| `s-process` | the same tables; NuDat as the chart has it in `apps.sqlite`; solar abundances and a table to compare with from two papers (`fetch arxiv`) | its nuclides in `apps.sqlite` |
| `shielding` | the photo-atomic sublibrary of ENDF/B-VIII.1 (`fetch photoat`); CapGam's lines from `nuclear.sqlite`; the photon production in Los Alamos's tables (`fetch lib81`); its neutrons are `neutron-in-matter`'s, built before it, its sources' lines the decay data in `nuclear.sqlite` | each element's photon cross sections and its nuclides' γ rays by capture and by other reactions of neutrons in `apps.sqlite`; what gets through a wall is worked out in the page |
| `stopping-power` | the PDG's *Atomic and Nuclear Properties of Materials*: its material file and muon tables (`fetch materials`); particle masses from the PDG's database | its materials and muon tables in `apps.sqlite`; the loss and range are worked out in the page |
| `hadron-cross-sections` | the PDG's data files of total and elastic cross sections, eleven records of HEPData, the sources of two papers and the IAEA's table of nuclear charge radii (`fetch hadronxs`); densities from `stopping-power`'s tables | every measured point in `apps.sqlite`, drawn as it is; worked out in the page and drawn apart are running means through the points, a Glauber calculation on a nucleus and, with `stopping-power`'s energy loss, how likely a slow pion is to interact in argon |
| `neutrino-cross-sections` | 38 records of HEPData, the source of one paper, the IAEA's table of nuclear charge radii, GENIE's pre-computed cross sections for one tune and MARLEY's table of strengths for argon (`fetch neutrinoxs`); constants from the PDG's database; two atomic masses from `nuclear.sqlite`; densities from `stopping-power`'s tables | the constants, a published table of deep-inelastic cross sections, GENIE's cross sections on six nuclei for six neutrinos added up by kind, MARLEY's table, every measured point and 15 measurements averaged over a spectrum (typed in from the papers) in `apps.sqlite`; the page calculates the cross sections off an electron, off a whole nucleus, off a free nucleon and of νe on argon from their formulas, and draws everything in layers, or two choices and their ratio |

The last two read Los Alamos's tables and not the database: one needs the angular and energy distributions,
which the database does not hold, and the other averages the capture cross section over the tables' full
grids, which the database holds thinned. Built here from a fresh download, both come out as they were where
the apps were first made, but for ¹⁸⁰ᵐTa, whose table Los Alamos replaced in June 2026 (each app's README has
the comparison). The build scripts need numpy, which `uv sync` installs with the development tools; the site
itself does not.

The nuclear apps' scripts keep their own rules. `playground/build/export.py` hands them the database in
the shapes they were written for: NuDat's records, and ENSDF datasets and ENDF files as their readers
returned them.
`uv run pytest` checks the apps too (`tests/test_apps.py`): what four of them are given against the
databases, and every app's calculations. Those are JavaScript that runs in the browser, so their checks
are JavaScript (`apps/<folder>/tools/check.mjs`), run by pytest with node. Thirteen of them ask the site for data as
their pages do (PDG History's reads `data/work/`, since it goes over every entry): pytest starts a site for them; run by hand they ask
`http://127.0.0.1:8000`, or the address in `PLAYGROUND`.

## The video

`data/media/tour-wide.mp4` and `tour-tall.mp4` (720p, not in git) are the video about the site. The home page has "Watch the video" where both files are there, and
plays the upright one in an upright window; without them it leaves the entry out. They are served at `/media/`.

## Pages and API

| Address | What |
|---|---|
| `/` | home: search, and a map with the apps on it. The land is the chart of nuclides, each nuclide as high as its mass is above the most bound one of its mass number; the islands are the particles by mass and lifetime; below it, the list of apps |
| `/nuclide/Cs-137` | a nuclide, with its decay scheme drawn from ENSDF (or its own lowest levels, or the decays NuDat names): ground state and isomers, energies and cross sections, a plot of its neutron cross sections against energy, decay radiation, ENDF decay data, what its fission makes, how much of it fission makes, adopted levels. `137Cs` and `cs137` lead to the same page. |
| `/particle/S010` | a particle entry of the Review of Particle Physics, by PDG identifier: Summary Table values and decay modes, the modes drawn as wide as they are frequent. One with a measured mass has a calculator of momentum, energies, speed and decay length (`static/in-flight.js`). `K+` and `321` lead to the same page. The neutrinos and the quarks have their mixing (`playground/mixing.py`); the quarks' numbers are copied from the 2026 review "CKM Quark-Mixing Matrix". |
| `/element/Ar` | an element: its isotopes drawn by half-life, the natural ones with their thermal neutron cross sections, the radioisotopes that live a day or longer, and the materials that contain it. `argon` and `18` lead to the same page. |
| `/material/argon_liquid` | a material of the PDG's Atomic and Nuclear Properties of Materials (356 of the file's 359, without three that check its own code) or one of six liquids of detectors (`LIQUIDS` in `playground/materials.py`, worked out from their recipes): how far photons, neutrons, electrons, muons and protons go in it against their energy, its composition, radiation length, critical energy, Molière radius, and tables of photon attenuation and neutron free paths |
| `/materials` | all 362 materials by kind with density, radiation length and minimum ionization, each kind folded under its most used ones, those the reader saved before them, and a box to leave only some |
| `/material/own?made=Sn+63+%2B+Pb+37&density=8.4&state=solid&name=Solder` | the same page for a material of the reader's own (`playground/own.py`): the whole recipe is in the address, a mean excitation energy `i` in eV if they have one, up to 12 elements. New recipes are worked out one at a time, and with too many waiting the page says to try again. Without a recipe, the form to make one and the list of those saved. Saving is `static/own.js`, in the reader's browser only; Stopping Power and Shielding list them |
| `/search?q=` | a nuclide, an element, a material, a particle by its symbol or name (`K+`, `muon`), an app or a view in one by its name or its line (`playground/apps.py`), or the energy in keV of a gamma ray or a β⁻ endpoint |
| `/api/nuclide/{name}`, `/api/element/{name}`, `/api/material/{name}`, `/api/particle/{name}`, `/api/gammas?energy=&tolerance=`, `/api/betas?endpoint=&tolerance=`, `/api/search?q=` | the same as JSON; `/docs` describes them. A tolerance is at most 50 keV |
| `/api/suggest?q=` | what a few typed characters could become (`cs`, `137`, `cs13`, `K`, `garden`, `1460.8`), each with a note and the page it leads to; the search box shows them as you type. With `kind=nuclide`, nuclides only, for an app's own box |
| `/api/endf/decay/{name}`, `/api/endf/fission/{name}` | the full lists, in the files' own numbers: every spectrum and line of a nuclide's ENDF decay files; every yield of its fission |
| `/api/lib81/{name}`, `/api/lib81/{name}/{mt}?state=` | a nuclide's neutron cross sections in ENDF/B-VIII.1 at 293.6 K (Los Alamos's Lib81), in the tables' own numbers, MeV and barns: its tables and the reactions each has, by ENDF reaction number; one reaction's curve, thinned to 1% |
| `/api/detector-response/decay/{name}` | for Detector Response: the decays of a nuclide or isomer and of its daughters that live less than two hours, with the levels, γ rays and conversion coefficients they pass through |
| `/api/detector-response/reactions/{name}` | for Detector Response: the cross sections of a nuclide's collisions that leave a neutron, level by level |
| `/api/detector-response/levels/{name}` | for Detector Response: the levels a neutron can excite in a nuclide, up to its neutron separation energy, with their γ rays |
| `/api/activity/data` | for Activity: averaged cross sections of the isotopes found in nature, the decays of what they make and of nature's chains, the materials, and what muons make in underground detectors |
| `/api/kinematics/data`, `/api/kinematics/levels?of=7Be,8Be` | for Kinematics: the masses of nuclides and particles with their main decays; the adopted levels of up to 40 nuclides |
| `/api/neutron-in-matter/index`, `/api/neutron-in-matter/element/{symbol}`, `/api/neutron-in-matter/bound/{name}` | for the neutrons of Shielding and Detector Response: the elements with their isotopes and abundances; one element's cross sections, elastic angles and outgoing-neutron summaries, packed; hydrogen bound in water or polyethylene |
| `/api/s-process/nuclides` | for The s-process: the nuclides from iron to polonium with Maxwellian-averaged capture cross sections at 14 thermal energies, half-lives, decays followed and solar abundances |
| `/api/shielding/fast/{symbol}` | for Shielding: the γ rays of the reactions of neutrons other than capture and fission in an element's nuclides, from the library's photon production |
| `/api/shielding/element/{symbol}`, `/api/shielding/capture/{symbol}` | for Shielding: one element's cross sections for photons of 1 keV to 20 MeV (coherent, incoherent, photoelectric, pair), thinned to 0.1%; the γ rays of thermal neutron capture in its nuclides, one CapGam dataset a target, with the energy the capture releases |
| `/api/stopping-power/materials`, `/api/stopping-power/muons/{material}` | for Stopping Power: the particles, the 359 materials with their mean excitation energies and density-effect parameters, and the PDG's muon table of a material |
| `/api/hadron-cross-sections/data` | for Hadron Cross Sections: every measured point (beam momentum and its bin, cross section, errors, reference) of nine beams on 29 targets, set by set, with the PDG's fit of 2016, each target's material and density, and each nucleus's rms charge radius |
| `/api/neutrino-cross-sections/data` | for Neutrino Cross Sections: the constants its calculations take, the deep-inelastic cross sections on a nucleon from 50 GeV to 5 × 10¹¹ GeV as Cooper-Sarkar, Mertsch and Sarkar calculated them, five materials with their atoms, GENIE's cross sections on their six nuclei by kind of interaction from 100 MeV to 912 GeV, MARLEY's strengths of ⁴⁰Ar → ⁴⁰K, measurements averaged over a spectrum (the neutrinos, the value and how it is given, errors, energies, reference), and every measured point (neutrino energy and its bin, the value as the source gives it, errors, reference), set by set |
| `/api/decay-chains/nuclides`, `/api/decay-chains/lines?states=`, `/api/decay-chains/lines/near?energy=&window=&kind=&least=` | for Decay Chains: every nuclide with its half-life, modes, isomers and isomer feeding; the γ and α lines of the decays of the states asked for; the lines near an energy |
| `/api/neutron-captures/data`, `/api/neutron-captures/events/{target}` | for Neutron Captures: the materials made of elements found in nature, by mass, thermal capture cross sections, conversion coefficients the schemes lack, and the continuum of gadolinium; whole captures on `155Gd` and `157Gd` drawn from its model |
| `/api/capture-skyline/datasets`, `/api/capture-skyline/levels`, `/api/capture-skyline/levels/{dataset}` | for Neutron Captures and Capture Skyline: every CapGam dataset with its lines, cross section and the product's neutron separation energy, packed from the CapGam and NIST tables; the level schemes there are, in brief; one of them whole |
| `/api/pdg-history/index`, `/api/pdg-history/entry/{root}`, `/api/pdg-history/stats` | for PDG History: the tree of identifiers; every value, measurement and reference under one particle or section, read from the PDG file; the report card's statistics |
| `/api/pdg-playbill/bill` | for Particle Experiments: the Listings' measurements counted by technique code, year and field, and who holds the Summary Table's values |
| `/api/particle-flora/table` | for Particle Garden: 147 particles the PDG lists with its masses, widths and branching fractions, and the Particles app's table for channels it has no value for |
| `/api/reactor-antineutrinos/nuclides` | for Reactor Antineutrinos and Fission Sands: the fission products of four fuels with their yields, half-lives, decay modes and β⁻ branches, and the PDG's neutrino mixing values |
| `/api/double-beta/data` | for Double Beta Decay: the natural isotopes that can decay by two β⁻, the PDG's half-lives and Majorana mass limits, the γ lines of natural uranium, thorium and potassium, and the neutrino mixing |
| `/api/particle-pins/pins` | for Particle Pins: every particle entry with a mass, with its mass, its width or lifetime, quantum numbers and quark content, by the app's rules |
| `/api/home/map` | for the home page's map: per nuclide its height (MeV) and half-life, the s-process and the decay of ²³⁸U as ways over the land, the nuclides that fission of ²³⁵U makes 5% or more of, and the mass and lifetime of every particle that has both |
| `/api/chart-of-nuclides/chart` | for the Chart of Nuclides and Nuclide Trends: 45 numbers per nuclide of NuDat as columns, and per nuclide its half-life, decay modes, isomers and selected γ lines |

Every answer under `/api/` carries a validator (`ETag`) made of the three databases' and the backend code's sizes
and times of writing, and `Cache-Control: no-cache`: a browser keeps the answer, asks before using it again, and is
told `304` with no body, and no query run, unless a database was rebuilt or the code updated.
The lists an app asks for as it opens are the same for every reader, so each worker makes one once and keeps it in
memory (8.5 MB for all 20) until that validator changes.
The scripts and styles, the site's and the apps', are checked the same way, each by its own `ETag`, so an update never
leaves a browser with a new page and an old script.

The pages are rendered on the server (`playground/templates/`, one stylesheet, with `static/home.css` on top of it for the home page and `static/entry.css` for a nuclide's, an element's, a material's or a particle's). There are five scripts.
`static/cross-sections.js` draws a nuclide page's plot of neutron cross sections: it asks for a curve when its
reaction is ticked in the table under the plot, and without it the table is still there.
`static/home.js` draws the home page's land and islands from `/api/home/map`; the places, the apps' names and their
links are in the page (`playground/homemap.py` has where each stands), and work without it.
`static/entry.js` draws the figure at the head of a nuclide's or a particle's page from what the page carries, chosen by
`playground/scheme.py`: of a large decay the 9 busiest levels and 14 strongest γ rays among them, of a particle at most
its 12 largest modes. The tables below hold what they held, and work without it.
`static/app-header.css` is the header of the twelve apps that have a plain one (Neutron Captures, Detector Response, Kinematics, Activity, Chart of Nuclides, Nuclide Trends, Decay Chains, Double Beta Decay, the two cross-section apps, Stopping Power, Shielding): the name at the left edge, what to look at beside it, tools and the way back to the site at the right end, 58 px high. The apps drawn as something else keep their own.
What an app says about itself, and its long tables, are dialogs of the class `app-notes` in the same file, opened from the header by `command` and `commandfor` without a script, so that the app fits one window from 1280 × 720 up.

`static/app-header.css` has the header and the controls that most apps share: tabs, switches, buttons. An app sets `--accent`, `--edge` and `--field` for
its own colours. The apps that are pictures of something keep their own.
`static/raised.css` has larger digits for superscripts and subscripts written as characters (¹⁵⁷Gd): put `Raised` before the font's name
in a new app. `playground/build/raised.py` made its two files from Fira Sans (SIL Open Font License, `static/raised-LICENSE.txt`).
`static/matter.js` draws the figure of an element's and of a material's page. `playground/materials.py` finds them and
puts the pages together from what Stopping Power, Shielding and the neutron engine keep in `apps.sqlite`;
`playground/passage.py` has the physics. Radiation lengths are Tsai's formula, as the PDG calculates them; ranges are those of the
Stopping Power app, written again in Python. A page is worked out when it is first asked for and kept in memory.
`static/suggest.js` adds the suggestions to any search form marked `data-suggest`; without it the form still searches.
Four apps load it too, for the box that takes a nuclide (Decay Chains' Start from, the Chart of Nuclides' Find,
Find a nuclide in Reactor Antineutrinos and Fission Sands): the app keeps the suggestions it can open, writes each with its own
half-life, and choosing one does what the box's button does. The other apps' boxes already list matches from
their own data as you type. Links are
written with the prefix the site is served under, so it works at `/` and behind a proxy at a sub-path.

## Data

Three SQLite files in `data/` (not in git), opened read-only by the app:

- `pdgall-2026.0.sqlite`: the Particle Data Group's own file, as shipped (CC BY 4.0).
  Download it from https://pdg.lbl.gov/2026/api/index.html and put it in `data/`.
- `nuclear.sqlite`: built here from NNDC's files and Los Alamos's cross-section tables.
- `apps.sqlite` (38 MB): what the apps' build scripts work out from the other two and from Los Alamos's tables, and the apps ask the API for. `python -m playground.build apps` writes it; the tables are listed at the end of this section.

```bash
uv run python -m playground.build fetch    # downloads into data/raw/ (6.1 GB kept; see below)
uv run python -m playground.build fetch endf   # or one source: nudat, ensdf, capgam, endf, lib81, arxiv, materials, photoat, hadronxs, neutrinoxs
uv run python -m playground.build          # writes data/nuclear.sqlite (292 MB, about 75 s; needs numpy)
```

`fetch lib81` reads 22 GB from Los Alamos (three archives, about ten minutes on a fast line) and keeps 6 GB: the
archives are read as they arrive, each is checked against the sha512 its page gives, and only the tables at
293.6 K are written. `fetch arxiv` needs `pdftotext` (poppler). CapGam is 288 requests, two minutes. `fetch
materials` is 717 small files from the PDG, one from the OpenMC code's repository and 430 requests to NIST a second
apart, ten minutes and 22 MB; NIST's
tables are its Standard Reference Data, kept on the build machine for the Stopping Power app's check and never
served or committed (see `apps/stopping-power/README.md`). `fetch photoat` is one archive of 34 MB from NNDC and 95
pages of NIST's attenuation tables a second apart, two minutes; those pages are Standard Reference Data too, kept
for the Shielding app's check alone. `fetch hadronxs` is 30 small files from the PDG, 139 requests to HEPData
2.5 s apart (it slows a client that asks faster), two papers' sources from arXiv and the IAEA's table of charge radii: seven minutes, 3 MB. `fetch neutrinoxs` is 91 requests to HEPData, one paper's source from arXiv, the same table of charge radii, one file of MARLEY from GitHub and GENIE's cross sections for one tune from a public CVMFS mirror: four minutes, 180 MB, nearly all of it GENIE's. All the rest is 106 MB.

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
**NIST**'s isotope table (relative atomic masses and isotopic compositions), which Neutron Captures needs.

| Table | Rows | What |
|---|---|---|
| `capgam_dataset` | 287 | one per target (27 targets have two): cross section, normalization, the ENSDF dataset it is made from |
| `capgam_gamma` | 79,038 | energy, primary or not, intensity as in ENSDF and per 100 captures |
| `nist_isotope` | 3,352 | symbol, relative atomic mass, isotopic composition |

**ENDF/B-VIII.1** (https://www.nndc.bnl.gov/endf-releases/?version=B-VIII.1), two of its sublibraries:
the neutron-induced fission yields of 31 nuclides, and the decay data of 3,821 nuclides and isomers.
The numbers are the files', unchanged: energies in eV, half-lives in seconds, yields and branchings as
fractions. Not loaded: the spontaneous-fission neutron data that 27 decay files carry.

| Table | Rows | What |
|---|---|---|
| `endf_material` | 3,852 | one per file: the nuclide, its isomer number, the evaluators' description |
| `endf_yield` | 64,636 | per fissioning nuclide, neutron energy and product: the independent and the cumulative yield |
| `endf_decay` | 3,821 | half-life, mean energies per decay, spin and parity; 245 are stable |
| `endf_decay_mode` | 5,212 | what is emitted, Q, branching, the daughter's isomer number |
| `endf_spectrum` | 7,115 | per kind of radiation: normalization, mean energy, and for 839 a continuous spectrum |
| `endf_line` | 224,118 | the lines of a spectrum; for β⁻ and capture they are the branches, with their endpoints |

**Lib81** (https://nucleardata.lanl.gov/ace/lib81, released 2025-09-11): the neutron sublibrary of
ENDF/B-VIII.1 as Los Alamos processed it into tables for transport codes, at 293.6 K, where the target's
thermal motion is folded into the cross sections. Ten tables (¹⁹⁰⁻¹⁹⁸Pt and ¹⁸⁰ᵐTa) are those of its erratum
of 2026-06-15: the platinum tables have the cross sections of the first ones, ¹⁸⁰ᵐTa's differ by up to 0.11%.
The numbers are the tables', MeV and barns, but not all of them: a point is left out where a straight line
in log-log between its kept neighbours is within 1% of it (7.4 million points kept; the tables' grids have
6.2 million energies, each carrying several reactions). Two sums are added where a table gives only the
parts: inelastic scattering for 510 tables, fission for ²⁴⁰U. Not loaded: the damage energy, heating, every
angular and energy distribution, photon production, the unresolved-resonance probability tables.

| Table | Rows | What |
|---|---|---|
| `lib81_table` | 558 | one per target: 535 ground states and 23 isomers, of 546 nuclides; the table's name, mass, temperature and the day it was made |
| `lib81_reaction` | 32,769 | per table and ENDF reaction number (343 of them): the energy released, the cross section at 0.0253 eV, and the curve as two arrays of 8-byte floats |

NuDat and ENSDF are occasionally an evaluation apart (¹³⁷Cs: 30.007 y in NuDat, 30.08 y in this ENSDF
decay dataset), and 42 nuclides ENSDF has are not on NuDat's chart.

The column comments are in `playground/build/nudat.py`, `ensdf.py`, `capgam.py`, `endf.py` and `lib81.py`.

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
| `particle_flora_particle`, `_channel`, `_antiparticle`, `_info` | 147, 1,012, 122, 4 | the particles of the Particles app's table that the PDG lists: per particle its mass and width, per decay channel its branching fraction, with the PDG's entry and printed value where the number is the PDG's | `apps/particle-flora/tools/bake.py` |
| `reactor_antineutrinos_nuclide`, `_fuel` | 1,324, 4 | per fission product: yields for four fuels, half-life, decay modes, β⁻ branches (for 273, fitted to the library's continuous spectrum) | `apps/reactor-antineutrinos/tools/tables.py`, from `tools/bake.py` and `tools/fit.mjs` |
| `neutron_in_matter_nuclide`, `_element`, `_bound`, `_info` | 289, 84, 2, 8 | per nuclide of NIST's table of isotopic compositions, and tritium: five cross sections on a grid thinned to 1% (1,673,459 points in all), elastic angles, and a summary of every other neutron-producing reaction; hydrogen bound in water and in polyethylene | `apps/neutron-in-matter/tools/bake.py` |
| `s_process_nuclide`, `_element`, `_info` | 399, 85, 7 | per nuclide from iron to polonium: half-life, decays followed, the Maxwellian-averaged (n,γ) cross section at 14 thermal energies, solar abundance, KADoNiS at 30 keV | `apps/s-process/tools/bake.py` |
| `shielding_photon`, `_capture`, `_fast`, `_info` | 100, 254, 375, 11 | per element up to fermium: the cross sections of coherent and incoherent scattering, photoelectric absorption and pair production for photons of 1 keV to 20 MeV, on a grid thinned to 0.1% (40,490 points in all); per target nuclide the lines of one CapGam dataset (63,088 in all); the photons per collision and their energies for the other reactions of neutrons, with a neutron out (208 nuclides) and without (167) | `apps/shielding/tools/bake.py` |
| `stopping_power_material`, `_element`, `_atom`, `_muon`, `_b`, `_brems`, `_particle`, `_info` | 359, 912, 118, 51,910, 5,370, 5,700, 10, 7 | the PDG's materials (density, mean excitation energy, Sternheimer's density-effect parameters), what each is made of, the elements, the rows of the muon tables and of the tables of b(E), an electron's radiative loss in each element up to fermium at 57 energies (Seltzer and Berger's spectra, integrated), the particles' masses |
| `hadron_xs_set`, `_target`, `_info` | 229, 29, 7 | per table of a source: a beam, a target, what is counted and the source's word for it, and its measured points (6,204 in all: momentum and bin, cross section, errors, reference); the targets with atomic weight, the PDG material a mean free path is worked out for and, for a nucleus, the measured rms charge radius of its most abundant isotope; the PDG's fit of 2016 and what the page's calculation on a nucleus takes as given | `apps/hadron-cross-sections/tools/bake.py` |
| `neutrino_xs_set`, `_info` | 55, 8 | per column of a table of HEPData: a neutrino, what is counted (charged current, quasi-elastic, off an electron), what one target is, and its measured points (256 in all: energy and bin, the value as given, errors), with its reference; the constants the page calculates with, each from its source, the published deep-inelastic table, five materials with their atoms, GENIE's cross sections on six nuclei by kind at 199 energies, MARLEY's 98 strengths, and 15 measurements averaged over a spectrum | `apps/neutrino-cross-sections/tools/bake.py` |
| `particle_pins_pin`, `_left`, `_info` | 397, 41, 5 | per particle entry with a mass: the mass and the width or lifetime taken (MeV, seconds, and the Review's text), quantum numbers, charges, quark content; the entries left out and why; the PDG's citation | `apps/particle-pins/tools/bake.py` |

The column comments are in those scripts. `data/work/` holds what one stage of an app's build hands to the next
as JSON (PDG History's list, entries and statistics; the playbill's and the reactor app's sets before they are
stored), and the two cross-section apps' build reports; it is not served.

## Run

```bash
uv sync
uv run uvicorn playground.app:app --reload
```

Then open http://127.0.0.1:8000/health.

## Test

```bash
uv run pytest
```

With `data/` built, the tests also compare every number in `nuclear.sqlite` with NuDat's file and
count its ENSDF records against the archive. Without it those tests are skipped. With the apps' tables
built and node installed, they run each app's checks as well, except those of the neutron engine (`apps/neutron-in-matter/`), which take
most of a minute: `node tools/check.mjs` in its folder runs it.

## Layout

```
playground/   the FastAPI app: app.py (routes), nuclear.py, particles.py and mixing.py (queries), appdata.py, capture.py
              and history.py (what the apps ask for), fmt.py (numbers as text), templates/ and static/ (pages);
              build/ fetches the sources, builds the database and runs the apps' builds
apps/         the apps, one folder each
tests/        pytest
data/         databases, built or downloaded (not in git)
deploy/       server units and runbook (not in git)
```
