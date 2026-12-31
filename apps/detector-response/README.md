# Detector Response

What a detector sees of a decay, a γ ray or a neutron. Asked for by the owner as one app in place of a photon and a
neutron one (A Neutron in Matter, which it replaced: its old address leads here), with the point that a source inside liquid scintillator or argon has its β and γ energy recorded together
unless the γ ray is delayed.

**Inside and outside.** The same source anywhere in the detector and 1 to 5 cm from its side wall: one event of each to
scale, and the energy seen in 100,000 of each.

**First and second.** One event close up, the energy of the second signal against that of the first, and the time
between them, for 8,000 events of the source. The gate, which can be dragged, decides what is seen as one signal. Other
sources were drawn beside it at first; the owner found that confusing.

A link remembers what is set: `#s=214Bi&d=ls&v=pair`, with `s` a nuclide, `gamma 2.6` or `neutron 2.45` (MeV), `d` the
detector (lar, ls, gdls, lxe, nai, ge), `wide`, `high` (cm), `sigma` (% at 1 MeV), `gate` (power of ten of seconds) and `xs=artie`.

Recoils and α particles are listed with their true energy and what it is seen as. The true energy includes the recoils
that give no light (carbon in scintillator).

## Files

- `core.js`: the simulation, no drawing. It uses the engines of `../neutron-in-matter/core.js` (materials, neutrons) and
  `../shielding/core.js` (photon cross sections, Compton scattering).
- `app.js`, `index.html`, `style.css`: the page.
- `tools/check.mjs`: the checks, against a running site; `uv run pytest` runs it.
- The site's `playground/response.py` puts a source together.

## Data

`/api/detector-response/decay/{name}` gives the source and the daughters that live less than two hours: NuDat's branchings,
and per decay mode the levels, feedings, γ rays and conversion coefficients of ENSDF's dataset (the one with most γ rays
where there are several). An isomer of a daughter is a state of its own if it has more than 1% of other decays than to the
ground state (²³⁴ᵐPa); otherwise its level keeps its half-life in the cascade (¹³⁷ᵐBa). Modes without a dataset, delayed
neutrons and fission are not followed; `left` is their share.
`/api/detector-response/levels/{name}` gives a nuclide's adopted levels in ENSDF up to its neutron separation energy.

## The simulation

- **β.** Phase space with Fermi's function of a point nucleus, and the unique forbidden shapes where ENSDF marks them. The
  others have the allowed shape.
- **Cascade.** From a level, a γ ray by its intensity and conversion coefficient. A conversion electron has the whole
  energy of the transition, its X-rays with it. No angular correlation. X-rays after electron capture are left out (in
  ¹³³Ba they are 40 keV a decay).
- **Photons.** As in Shielding: Compton scattering on a free electron, absorption, pair production.
- **Electrons.** Straight, for half the extrapolated range of Katz and Penfold; what is left at the wall is lost. No
  bremsstrahlung.
- **Neutrons.** With the engine in `../neutron-in-matter/` (its limits are in the README there). A capture follows ENSDF's level scheme where its primaries carry 90% of the
  captures; elsewhere (gadolinium, germanium, iodine) CapGam's lines are drawn until the neutron's separation energy is
  used up.
- **Inelastic collisions.** The nucleus takes a recoil by the neutron's momenta before and after, which is quenched like
  any other, and is left in the ENSDF level nearest to the energy that remains, from which it falls by its γ rays. The
  library averages the outgoing neutrons over 16 energies, so the neutron's own energy can be off by 0.2 MeV. A level that
  breaks up gives nothing more; the pieces and further neutrons of such collisions are not counted as light.
  Against the library's level cross sections the lines are right under about 5 MeV in light and medium nuclei. Above, too few
  pass through the first levels: at 14.1 MeV ⁴⁰Ar gives its 1461 keV line in 13% of these collisions, the library in about 40%.
- **Light.** In MeV of an electron with the same light. α: LAB from von Krosigk et al. (arXiv:1510.00458, table I and
  ¹⁴⁷Sm), argon 0.710 (Doke et al. in arXiv:2406.18597), xenon 21.6/17.9 (Doke et al. 2002), NaI 0.467 + 0.0257 E
  (arXiv:0804.2738). Protons: Cecil et al. 1979 for NE-213. Argon recoils 0.25 (Gastler et al. 2012), xenon, germanium,
  sodium and iodine Lindhard's formula, carbon in scintillator none.
- A signal is what is left within the gate after its first deposit, and is seen from 20 keV. The second signal is the
  largest of the later ones with 50 keV or more besides recoils.

## What was compared

- Mean energies per decay with ENDF/B-VIII.1's decay library, for 508 nuclides with half-lives over a minute: the median
  difference is 0.4 keV for electrons and −6 keV for photons; for a tenth of them the photons are more than 87 keV low,
  where ENSDF's scheme is incomplete or X-rays count. The checks hold nine common ones to 3%.
- NaI of 3 × 3 inches, 10 cm from a point source: 57% of the 662 keV counts and 26% of the 2615 keV ones are in the peak.
- Capture in LAB after 206 to 213 µs on average, with 0.1% gadolinium after 31 µs.

## Limits

No vessel, surfaces, light collection or noise. Resolution is one number times √E.

## Neutrons in argon

A neutron is captured at any energy, half of them above 60 eV in the largest tank: a collision takes 5% of the energy, and
a neutron of 1 eV has 8 collisions before its capture. Near 57 keV the library's total cross section is 0.011 b, a free path
of 42 m in the liquid.

The ARTIE choice (asked for by the owner) puts the measured points of Andringa et al., Phys. Rev. C 108, L011601
(arXiv:2212.05448) in place of the library from 22 to 70 keV. The paper has no table, so they were read from the vector
drawing of its figure 4; the lowest comes out at 54.87 keV and 0.0339 b, as in the text. The library stays below 22 keV,
where the resonance of ³⁶Ar is. The points are not corrected for the experiment's energy resolution. The paper's curve of
ENDF smeared by it has its minimum near 0.02 b.

Captured, of 2.45 MeV neutrons from the middle, in a tank as wide as high:

| | 2 m | 10 m | 20 m | 60 m |
| --- | --- | --- | --- | --- |
| ENDF | 0.4% | 3% | 8% | 32% |
| ARTIE | 0.4% | 4% | 10% | 54% |
