# Activity

What neutrons make of a sample, and how radioactive the parts of a detector are. The owner chose it after turning down a
statistics tool, and its two views from three mock-ups.

**Irradiation.** A sample, a neutron flux and a time in the beam. The activity of all that is made is drawn through the
irradiation and up to a thousand years of cooling, with a line to drag through time, a list of what is there, and for the
chosen nuclide how it is made and its γ rays.

**Detector impurity.** Mass and contamination of each part, the γ rays a day they give off by energy, and what share each part
has of those in a window. The parts are kept in the browser and in the link.

**Muon spallation.** A detector's material and mass, a laboratory or a depth, and a veto after each muon. Each isotope stands
at its half-life with the atoms made a day and what the veto leaves; the axis of time is also that of the veto. The owner
asked for it as a part of this app, and for the second way to draw it, by energy: the spectra of the decays, as made and after
the veto, with a window to count in.

A link remembers what is set: `#m=copper_Cu&g=10&f=reactor&n=1e13&on=86400&t=3600&k=64Cu`, with `m` the sample (a material's
name, a formula or elements by mass), `g` grams, `f` the spectrum (reactor, thermal, fission, dt, dd, or five fluxes with commas between), `n` the
flux, `on` seconds in the beam, `t` seconds after it and `k` the nuclide chosen. The other view: `#v=parts&u=ppt&x=60Co&w=2000-2700&p=name,kg,U,Ra,Th,K,other;...`.
The third: `#v=muons&d=argon&w=10kt&at=surf&t=0.25&by=near&q=5&k=40Cl`, with `d` ls, water, argon, xenon or germanium, `at` a
laboratory's key or a depth in km of water, `t` the veto in seconds, `by` near (3 m around the track) or an area in m² for the
whole detector, and `q` the least Q value in MeV. `e=5-20` draws by energy with that window in MeV, and `beta=1` leaves the γ rays out.
The pages of materials lead here with `m`.

## Files

- `core.js`: samples, activation, decay and chains, no drawing.
- `app.js`, `index.html`, `style.css`: the page.
- `muons.js`: the view of muon spallation, which `app.js` calls.
- `tools/muons.py`: the published spallation rates and the laboratories' muons, typed from the papers it names, for the database.
- `tools/bake.py`: the averages of the cross sections and the decays, for the site's database.
- `tools/check.mjs`: the checks, against a running site; `uv run pytest` runs it.
- The site's `playground/activity.py` gives the data at `/api/activity/data`.

## Data

Cross sections are averaged over Los Alamos's full tables of ENDF/B-VIII.1 (`fetch lib81`), not over the site's database: its
thinned copies put a resonance integral up to 11% too high. Kept for each isotope found in nature: 0.0253 eV, the resonance integral
from 0.5 eV to 100 keV, the average over the Watt spectrum of ²³⁵U, 14.1 and 2.45 MeV, for (n,γ), (n,2n), (n,3n), (n,p), (n,α), (n,np), (n,d),
(n,t) and (n,nα). Half-lives, branchings and the feeding of isomers are Decay Chains' (NuDat and ENSDF), γ rays ENSDF's, and the
share of β⁺ comes from ENSDF's feedings. Isotopes are NIST's, materials the PDG's. Stainless steel 304 is added in `app.js` with a common composition.

## The rules

- The rate of a reaction is atoms × (thermal flux × σ + epithermal flux per unit of ln E × resonance integral + fast flux ×
  average + ...). "Reactor" has 4% and 15% of the thermal flux as the second and third.
- Decay is the exponential of the decay matrix by squaring, whose terms are all positive. A difference of exponentials
  loses its digits early in a chain.
- Uranium and thorium are in equilibrium. A value for ²²⁶Ra sets the chain from there down; ²³⁵U goes with uranium.
- The library does not split a reaction between an isomer and the ground state, and all goes to the ground state. Marked with † where the
  isomer lives over a minute, and said below where it outlives the ground state and matters (¹¹⁶ᵐIn, ¹¹⁰ᵐAg).
- Spallation is rate × (flux ratio) × (ratio of the mean energies)^power from the site it was measured or calculated for. The
  powers are KamLAND's (Table IV) for scintillator, but for ⁸He and ⁹Li, and 0.77 elsewhere (Daya Bay's fit for neutrons). Water stands on
  Super-Kamiokande's rates per kt and day, not on its yields: with KamLAND's flux the yields give a rate 20% lower.
- ⁸He in scintillator is Daya Bay's (arXiv:2402.05383), eight times below KamLAND's 0.7 ± 0.4 scaled to the same energy. ⁹Li is Daya
  Bay's fit to Double Chooz, RENO, KamLAND, Borexino and itself; its 6% comes from a repeat of that fit. JUNO's published estimate of
  40 ⁸He a day stands on KamLAND's and Borexino's older numbers, so it is no check.
- A veto near the track removes 91.6%, the share of ¹²B that KamLAND finds within 3 m. Muons are counted through a sphere of the
  detector's mass, which gives KamLAND's 0.2 a second; for xenon and germanium through 100 m², as their shields are larger.
- The energy of a decay is the β's with the level it feeds, plus 1.022 MeV for a positron, in bins of 20 keV and without a
  resolution. A level that breaks up (above the neutron's separation energy, or the proton's or α particle's up to fluorine) adds
  nothing, as its fragments give little light. β spectra are those of Detector Response. ³¹Al has no branches in ENSDF and goes
  to the ground state. The mean energies agree with ENDF/B-VIII.1's to 1% for most; for ⁸B, ⁹C, ¹¹Li and the like ENDF has only a third
  or a quarter of Q. Daughters are left out.
- Rates in xenon and germanium come mostly from neutrons and hold for the shields of EXO-200 and GERDA.
- Left out: self-shielding (the thickness that halves thermal neutrons is given), burn-up (said where over 1%), fission.

The checks cover thermal cross sections and resonance integrals, averages over the fission spectrum, 14 MeV values, µBq/kg in a
ppt, ⁶⁰Co, ⁹⁹Mo and ¹⁹⁸Au, the growth of ²²²Rn and ²¹⁰Pb, positrons, samples as typed, and spallation at Borexino, JUNO, Hyper-Kamiokande and KamLAND.
