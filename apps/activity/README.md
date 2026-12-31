# Activity

What neutrons make of a sample, and how radioactive the parts of a detector are. The owner chose it after turning down a
statistics tool, and its two views from three mock-ups.

**Irradiation.** A sample, a neutron flux and a time in the beam. The activity of all that is made is drawn through the
irradiation and up to a thousand years of cooling, with a line to drag through time, a list of what is there, and for the
chosen nuclide how it is made and its γ rays.

**Detector parts.** Mass and contamination of each part, the γ rays a day they give off by energy, and what share each part
has of those in a window. The parts are kept in the browser and in the link.

A link remembers what is set: `#m=copper_Cu&g=10&f=reactor&n=1e13&on=86400&t=3600&k=64Cu`, with `m` the sample (a material's
name, a formula or elements by mass), `g` grams, `f` the spectrum (reactor, thermal, fission, dt, dd, or five fluxes with commas between), `n` the
flux, `on` seconds in the beam, `t` seconds after it and `k` the nuclide chosen. The other view: `#v=parts&u=ppt&x=60Co&w=2000-2700&p=name,kg,U,Ra,Th,K,other;...`.
The pages of materials lead here with `m`.

## Files

- `core.js`: samples, activation, decay and chains, no drawing.
- `app.js`, `index.html`, `style.css`: the page.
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
- Left out: self-shielding (the thickness that halves thermal neutrons is given), burn-up (said where over 1%), fission.

The checks cover thermal cross sections and resonance integrals, averages over the fission spectrum, 14 MeV values, µBq/kg in a
ppt, ⁶⁰Co, ⁹⁹Mo and ¹⁹⁸Au, the growth of ²²²Rn and ²¹⁰Pb, positrons, and samples as typed.
