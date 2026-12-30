# Neutrino Cross Sections

> In Particle Playground this app's data is built here: `uv run python -m playground.build apps neutrino-cross-sections`,
> after `uv run python -m playground.build fetch neutrinoxs` has fetched the sources (180 MB, nearly all of it
> GENIE's file, kept in `data/raw/neutrinoxs/`) and Stopping Power's tables are built, whose densities it reads.
>
> The app has no data files of its own: the page asks the site for its constants, GENIE's and MARLEY's numbers
> and every measurement as it starts (`/api/neutrino-cross-sections/data`, 910 kB). So it needs
> the site running and does not work opened as a file from disk.

What a neutrino does when it interacts, from 1 MeV to 10 EeV, and how two neutrinos or two materials compare. All
of it is for one nucleon of the material chosen.

**Processes** is drawn as a geological section. Across is the neutrino's energy, and each layer is a process whose
thickness is its cross section (divided by the energy from 100 MeV up). Charged current is stacked upwards and neutral
current downwards, so the ground's surface is the total charged current and the measured points should lie on it. A
drill core at the chosen energy gives the share of each process. **Compare two** prints two cross sections in a blue
and a red ink, one over the other, above their ratio, for one process or the sum, with the numbers of all of them.

## What can be set

- **The neutrino**: νe, νμ, ντ or an antineutrino. **The material**: lead, liquid argon, water, plastic scintillator
  (polystyrene, CH) or iron. Both views have the same first choice; the second view adds another.
- **The energies**: 1 to 100 MeV, 0.1 to 350 GeV, or 100 GeV to 10 EeV.
- **The energy**: point at the chart, or use the arrow keys with it in focus.
- **The points**: charged current, or quasi-elastic ones, which are for one neutron or proton and are drawn as so many
  for one nucleon of the material. Below 100 MeV coherent scattering is shown on request, as it dwarfs the rest.

## What is calculated, and from what

Energies in GeV, cross sections in cm². Each is for one of what the neutrino hits.

| Curve | Formula | Range |
|---|---|---|
| ν e⁻ → ν e⁻ | the Standard Model at lowest order: dσ/dy = (G²mE/2π)[L² + R²(1 − y)² − LR y m/E] and its like (PDG 2024, eq. 10.30), with the W and Z propagators and, for ν̄e, the W made at rest (Gandhi, Quigg, Reno and Sarcevic, Astropart. Phys. 5, 81 (1996), eqs. 13 to 17) | all |
| νμ e⁻ → μ⁻ νe | the same paper's eq. 15 | from 10.923 GeV |
| ν̄e e⁻ → W⁻ → anything | its eqs. 18 and 19: the cross section into μ ν̄μ over B(W → μν) | √s from 40 to 160 GeV: 1.57 to 25.0 PeV |
| ν A → ν A | dσ/dT = (G²/4π) Q_W² M (1 − MT/2E²) F(q)² (Formaggio and Zeller, Rev. Mod. Phys. 84, 1307 (2012), eq. 15), with Helm's form factor, integrated up to q = 4 fm⁻¹ | all; it stops growing above 100 MeV |
| ν̄ p → l⁺ n, ν n → l⁻ p, free | Strumia and Vissani, Phys. Lett. B 564, 42 (2003), eqs. 3 to 7, with their radiative correction (eq. 14) and, for νe n, Sommerfeld's factor (eq. 15) for νe and ν̄e up to 200 MeV | threshold to 100 GeV |
| νe ⁴⁰Ar → e⁻ ⁴⁰K* | MARLEY 1.2's: for each level of ⁴⁰K, σ = (G²\|V_ud\|²/π) F_C (E_i E_f/s) E_e p_e B, with F_C Fermi's function or the modified effective-momentum approximation, whichever is nearer 1 (S. Gardiner, Comput. Phys. Commun. 269, 108123 (2021)), summed over MARLEY's table of 98 strengths | 3.79 MeV to 100 MeV, for νe in argon only |

Not calculated here:

- **GENIE**, release 3.6.0, tune AR23_20i_00_000: its pre-computed cross sections ("splines") on ¹H, ¹²C, ¹⁶O,
  ⁴⁰Ar, ⁵⁶Fe and ²⁰⁸Pb, from 100 MeV to 912 GeV, added up by kind in `tools/bake.py`: charged current
  quasi-elastic (the file's `NievesQELCCPXSec/ZExp`), off two nucleons (`SuSAv2MECPXSec`), through a resonance
  (`BergerSehgalRESPXSec2014`), deep inelastic (`KNOTunedQPMDISPXSec` and `AivazisCharmPXSecLO`), a pion off the
  whole nucleus and diffractive, quasi-elastic to charm or a hyperon; and the same for the neutral current. The
  file has 250 knots a spline from 10 MeV to 1 TeV; the build joins them by straight lines in the logarithms and
  keeps 199 energies, 50 a decade. Below 100 MeV GENIE is not drawn. The file's last knot, 1000 GeV, is left out:
  on every nucleus but hydrogen's the deep-inelastic cross sections there are a fraction of those one knot below
  (on argon a fourteenth). A compound is the sum of its atoms.
- The charged- and neutral-current cross sections on an isoscalar nucleon of A. Cooper-Sarkar, P. Mertsch and
  S. Sarkar, JHEP 08 (2011) 042 (arXiv:1106.3723), tables 1 and 2: 31 energies from 50 GeV to 5 × 10¹¹ GeV,
  joined by straight lines in the logarithms. Their uncertainty is shown beside each value (the downward one
  without their "member 9").

MARLEY's table is `ve40ArCC_Bhattacharya1998.react`, the one MARLEY 1.2 uses by default: strengths below 7 MeV
from the β decay of ⁴⁰Ti (Bhattacharya et al., Phys. Rev. C 58, 3677 (1998)), B(F) = 4 to the analogue state at
4.384 MeV from the sum rule, and above 7 MeV a QRPA calculation (Cheoun et al., Eur. Phys. J. A 48, 137 (2012)),
as the file's own head says. Only the table is taken; none of MARLEY's code is used, and nothing of what the
nucleus emits afterwards.

The constants, all given to the page by the API:

| | Value | From |
|---|---|---|
| G_F, (ħc)², α, N_A, u | 1.1663785 × 10⁻⁵ GeV⁻², 0.3893793721 GeV² mb, 1/137.035999177, 6.02214076 × 10²³, 931.49410372 MeV | PDG 2026, table 1.1 |
| \|V_ud\| | 0.97367 ± 0.00032 | PDG 2026, "CKM quark-mixing matrix", eq. 12.7 |
| g_V, g_A of νμ on an electron; sin²θ_W at zero momentum transfer | −0.0395, −0.5063; 0.23873 ± 0.00005 | PDG 2024, "Electroweak model", tables 10.3 and 10.2 (the 2026 Review's rewritten chapter does not print them) |
| masses of e, μ, p, n, π±, W, Z; Γ_W; B(W → μν); g_A/g_V of the neutron; the nucleons' magnetic moments | 80.3625 GeV for the W, Γ_W = 2.137 GeV, 0.1063, −1.2753, κ_p − κ_n = 3.7059 | the PDG's database of the 2026 Review (`pdgall-2026.0.sqlite`) |
| M_V², M_A | 0.71 GeV², 1 GeV | Strumia and Vissani's choice |
| Helm's surface thickness | 0.9 fm | the usual value (Lewin and Smith, Astropart. Phys. 6, 87 (1996)); typed from memory, not read from the paper |
| rms charge radii | 5.5012 fm for ²⁰⁸Pb, 3.4274 for ⁴⁰Ar, 3.7377 for ⁵⁶Fe, 2.6991 for ¹⁶O, 2.4702 for ¹²C | Angeli and Marinova, At. Data Nucl. Data Tables 99, 69 (2013), as the IAEA serves it |
| densities, atomic weights | 11.35, 1.396, 1.0, 1.06, 7.874 g/cm³ | the PDG's material tables, from Stopping Power's build |

Two atomic masses for MARLEY's formula are from the nuclear database (`nuclear.sqlite`): ⁴⁰Ar from its binding
energy, 39.962383 u, and ⁴⁰K 1.5044 MeV heavier, from the Q-value of its decay.

## The layers

For one formula unit of the material (an atom of lead, argon or iron, a molecule of water, a CH of scintillator)
`core.js`'s `shares` adds up, each cross section times the number of its targets in the unit:

- off an electron, at every energy; for νμ also νμ e⁻ → μ⁻ νe; for ν̄e between √s = 40 and 160 GeV the resonance,
  less as much as goes to ν̄μ μ⁻, because the W that goes back to ν̄e e⁻ is already in the elastic cross section;
- off a whole nucleus, at every energy, for each nucleus but hydrogen's;
- below 100 MeV: ν̄ p → l⁺ n on hydrogen's protons by the free-nucleon formula, and νe on argon by MARLEY's.
  Nothing else that a neutrino does to a bound nucleon there is counted, nor the neutral current on a proton;
- from 100 MeV to 912 GeV: every kind GENIE has, on every atom of the unit;
- above 912 GeV: the published table's charged and neutral current, for each nucleon as an isoscalar one.

`layers` gives the same for one nucleon, by layer. The neutrinos needed for one interaction in a kiloton are the
reciprocal of the cross section for a formula unit times the units in 10⁹ g. A ratio is not drawn where either cross
section is under 3 × 10⁻⁴¹ cm²/GeV: near a threshold GENIE's knots are too few for one.

## The measurements

256 points of 55 tables (one a column) of 38 records of [HEPData](https://www.hepdata.net) (CC0), chosen by hand
from what a search by reaction found: tables that give a cross section, or a cross section divided by the
energy, at stated neutrino energies and say which reaction. νμ: 145 charged-current points of 25 papers, 47
quasi-elastic of 7, 3 off an electron; ν̄μ: 59, 1 and 1. A point keeps its energy and bin, its value as the source
gives it (`given`: `sigma` or `ratio`) and its errors; a value given as σ/E is multiplied by the point's energy
in the page. Where a row gives a bin and no energy, the energy is the middle of the bin.

Left out, and why:

- Cross sections averaged over a beam's spectrum against the muon's angle and momentum, which is what most
  experiments of today publish (MINERvA, MiniBooNE, most of T2K and MicroBooNE).
- νe of NOvA against the energy: its paper (arXiv:2206.10585) has the values in a figure only.
- Tables 2 to 5 of Auchincloss et al. (HEPData ins27761): the neutrino table is labelled antineutrino there and
  the other way round. Its table 1 is kept.
- Ratios, structure functions, single channels with pions, neutral currents.

Three of the tables (Blair et al. and one of Baker et al., 1983) have the reaction written by HEPData as
`NU NUCLEON --> X`; the papers are of charged-current cross sections, and the rows say so.

### Averages over a spectrum

The points above are all νμ or ν̄μ. For the other neutrinos, and below 100 MeV and above a TeV, there are measurements
averaged over the spectrum of a source or a beam. 15 of them, of ten papers, are typed into `tools/bake.py` from the
papers' own text, each with its place there, and drawn as diamonds with a bar over the energies:

| | Measured | Drawn |
|---|---|---|
| LSND, νe on ¹²C | to the ground state 8.9 ± 0.3 ± 0.9, to excited states 4.3 ± 0.4 ± 0.6 × 10⁻⁴² cm² | in scintillator |
| LSND and Allen et al. (LAMPF), νe e⁻ | (10.1 ± 1.1 ± 1.0) × 10⁻⁴⁵ cm²/MeV; 3.18 ± 0.48 ± 0.29 × 10⁻⁴³ cm² at 31.7 MeV | νe |
| COHERENT, on argon | 2.2 ± 0.7 × 10⁻³⁹ cm², expected 1.8 | νe, νμ, ν̄μ in argon, as 1.22 times the layer |
| T2K, MicroBooNE, νe (and ν̄e) | 1.11 ± 0.20 × 10⁻³⁸ cm² a nucleon; 6.84 ± 1.51 ± 2.33 × 10⁻³⁹ | νe, at the mean energies 1.3 and 0.905 GeV |
| FASER's emulsion | σ/E = 1.2 (+0.8 −0.7) for νe, 0.5 ± 0.2 for νμ, × 10⁻³⁸ cm²/GeV | νe, νμ |
| Super-Kamiokande, ντ and ν̄τ | 0.94 ± 0.20 × 10⁻³⁸ cm² from 3.5 to 70 GeV, expected 0.64 | ντ, ν̄τ, as 1.47 times the charged current |
| IceCube (2017), νμ and ν̄μ | 1.30 (+0.21 −0.19) (+0.39 −0.43) of Cooper-Sarkar, Mertsch and Sarkar's, 6.3 to 980 TeV | νμ, ν̄μ |
| IceCube (2021), all | four factors on the same calculation, 60 TeV to 10 PeV: the 68.3% confidence intervals | all six |

Those given as so many times a prediction are drawn as so many times the layer here, which for COHERENT, IceCube and
nearly for Super-Kamiokande (NEUT) is the same prediction. The bar is the paper's range; for pions and muons that decay
at rest it is the central 68% of the known spectrum.

Left out: reactor experiments, whose HEPData records give a cross section for one fission and not for one neutrino;
the ντ of DONuT (0.72 ± 0.24 ± 0.36 × 10⁻³⁸ cm²/GeV with the τ's mass factored out) and OPERA (1.2 (+0.6 −0.5) of
GENIE's on lead), which state no range of energies; LSND's νμ on carbon near its threshold; COHERENT's CsI, which is
not among the materials.

## How it was checked

`node tools/check.mjs` (with the site running), 83 checks. Against the papers that give the formulas, with those
papers' own constants:

- Strumia and Vissani's table 1 of σ(ν̄e p → e⁺ n): 43 values from 2.25 to 200 MeV within 1.1% (the table gives its
  energies to three figures), −2.0% at 2.01 MeV just above the threshold; their simple formula within 1.1% from 2.5
  to 160 MeV.
- Gandhi et al.'s table 3 at the resonance: νμ e 1.006, ν̄μ e 0.983, νe e 0.992, ν̄e e 1.000, νμ e → μ νe 1.0009,
  ν̄e e → ν̄μ μ 0.9999 of their values.
- MARLEY: the six flux-averaged cross sections of S. Gardiner, Phys. Rev. C 103, 044604 (2021), table III (44.85,
  356.2, 7.72, 22.48, 50.16 and 76.55 × 10⁻⁴² cm² for a supernova's whole spectrum, muons decaying at rest and four
  moments of the supernova), with MARLEY's constants from its `marley_utils.hh`: all six within 0.001%, if the
  supernova spectra are cut off at 60 MeV. The paper does not say where it ends them; uncut, the first would be
  0.29% higher. With the page's constants the cross section is 0.12% lower.
- The electron's integral against a step-by-step one, coherent scattering against its closed form for a point
  nucleus, the form factor's slope against the radius it was given.
- GENIE: the baked value for νμ on ⁴⁰Ar, quasi-elastic, at 1 GeV against two knots read by hand from the file.

Against the measurements here: the four of νμ e and ν̄μ e are 0.86 to 1.16 of the curves; the quasi-elastic points
are, paper by paper, on average 0.79 to 1.08 of the curve on a free neutron; the charged-current points between 50
and 400 GeV (FASER's apart) are on average 1.058 (νμ) and 1.042 (ν̄μ) of the published table, which at 50 GeV is
0.945 and 0.898 of the PDG's world averages of σ/E, 0.677 and 0.334 × 10⁻³⁸ cm²/GeV.

GENIE held against the rest (found, not required: the checks keep them so that a change shows):

- the measured charged-current points over GENIE's curve on each point's own target (carbon where the record
  names none; FASER's and MicroBooNE's apart): νμ 1.012 from 1 to 10 GeV, 0.995 from 10 to 50 GeV, 0.994 above;
  ν̄μ 0.943, 0.963, 0.998. MicroBooNE's ten points on argon: 1.259 on average, between 0.92 and 1.76;
- the 47 quasi-elastic points: on average 1.199 of GENIE's curve for a neutron in carbon and 0.900 of the free
  neutron's. GENIE's bound curve is 0.782 of the free one at 1 GeV and 0.680 at 0.6 GeV; on hydrogen, where
  nothing is bound, GENIE's ν̄e p → e⁺ n is 0.966 to 0.925 of the page's formula from 0.1 to 2.5 GeV;
- GENIE's charged current on carbon over the published table: 1.068 at 50 GeV, 1.013 at 900 GeV for ν; 1.084 and
  0.929 for ν̄. At 50 GeV its σ/E is 0.683 and 0.325 × 10⁻³⁸ cm²/GeV;
- GENIE's own scattering off an electron, which the page does not draw, is 0.97 to 1.01 of the page's, and its
  νμ e → μ νe 1.022;
- at 100 MeV, where the page goes from MARLEY to GENIE for νe on argon: 4.33 against 1.86 × 10⁻³⁹ cm².

Some of what comes out: of a hundred νμ of 2.5 GeV that interact in liquid argon, 17 are quasi-elastic, 6 hit two
nucleons, 29 make a resonance, 21 break a nucleon up, 26 are neutral current and 1 bounces off the whole nucleus,
and 59,000 must cross each cm² of a kiloton for one to interact; a ν̄e of 1 MeV in lead bounces off a whole nucleus
99.6 times in a hundred; of a hundred ν̄e of 3 MeV in scintillator 78 do that, 17 are ν̄e p → e⁺ n and 5 hit an
electron; ν̄e p → e⁺ n is 2.646 × 10⁻⁴³ cm² at 3 MeV; νμ n → μ⁻ p is 1.068 × 10⁻³⁸ cm² at 1 GeV; the W is made at
6.319 PeV, where ν̄e e → anything is 4.83 × 10⁻³¹ cm².

## What it does not do

- GENIE's curves are one tune of one generator. No other generator, no other tune, no uncertainty.
- MARLEY's curve is its version 1.2's allowed approximation, which overshoots as the energy rises. Its author's
  newer calculation with forbidden transitions (arXiv:2604.26801) agrees below about 30 MeV and gives 35.3 and
  237.8 × 10⁻⁴² cm² for the supernova spectrum and muons at rest where 1.2 gives 44.9 and 356.2. It needs 27 MB of
  nuclear responses and is not here. Nor is what the nucleus emits after the capture.
- Below 100 MeV nothing for a bound nucleon but νe on argon: no ν̄e or νe on oxygen, carbon, iron or lead, no
  neutral-current excitation. The shares there are of what is counted.
- The coherent form factor takes the neutrons to be spread as the charge is.
- The deep-inelastic table is for an isoscalar nucleon and leaves out Q² below 1 GeV². At 912 GeV, where the
  layers go over to it from GENIE, GENIE's charged current in argon is 4% above it for νμ and 9% below for ν̄μ. It
  ignores the τ's mass, which at 912 GeV still takes 5% off ντ's and 7% off ν̄τ's charged current.

## Where GENIE's file is from

GENIE's site sends readers to `scisoft.fnal.gov` for its pre-computed cross sections, which answers only a
browser. The same files are published for machines in the CVMFS repository `larsoft.opensciencegrid.org`
(`/products/genie_xsec/v3_06_00/NULL/AR2320i00000-k250-e1000/data/`), and `playground/build/neutrinoxs.py` reads
`README` and `gxspl-NUbig.xml.gz` (180 MB) from Brookhaven's mirror of it over plain HTTP, without a CVMFS
client, and checks their SHA-256. MARLEY's table is fetched from its GitHub repository at a fixed commit; MARLEY is
GPL-3.0, and the table itself stays in `data/raw/`, out of git.

## Files

- `index.html`, `style.css`: the page.
- `core.js`: everything worked out (`window.NXS`, or `require` under node).
- `app.js`: asks, draws and writes.
- `tools/bake.py`: builds the tables `neutrino_xs_info` (constants, deep, materials, genie, marley, averaged,
  sets, points)
  and `neutrino_xs_set` in `data/apps.sqlite`.
- `tools/check.mjs`: the checks.
