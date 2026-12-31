# Kinematics

Thresholds, open channels, energies and angles of any reaction or decay. The owner chose it from four tools a particle or
nuclear physicist would use, and its two views from three mock-ups.

**Open channels.** A beam and a target, and the channels as bars that begin at their thresholds, with the levels of the
heavier product under the chosen one. A line at the beam energy can be dragged. Beside it are the energies of both products
against the lab angle, or the Dalitz plot of three. Without a target the beam decays.

**Detector hall.** The plan of a hall with a detector to drag round the target, the energies it sees level by level, flight
times and where the other product goes.

A link remembers what is set: `#b=p&e=6&t=7Li&c=n 7Be&x=0.42908&v=hall&d=1&a=40`, with `b` the beam (a name or a Monte Carlo
number), `e` its kinetic energy in MeV, `t` the target, `e2` the target's energy against the beam, `c` the products, `x` the
level in MeV, `v` the view, `d` the product detected and `a` its angle in degrees. The pages of nuclides and particles lead
here with `b` alone, or with neutrons on a stable nuclide.

## Files

- `core.js`: the kinematics and the names, no drawing.
- `app.js`, `index.html`, `style.css`: the page.
- `tools/check.mjs`: the checks, against a running site; `uv run pytest` runs it.
- The site's `playground/kinematics.py` gives the data.

## Data

`/api/kinematics/data`: mass excesses and the decays of ground states from NuDat, and the particles and channels of Particle
Garden's table that carry the PDG's numbers. `/api/kinematics/levels?of=7Be,8Be`: ENSDF's adopted levels, without those on an
unknown energy or marked doubtful.

## The rules

- Nuclear masses are atomic masses less those of the electrons. The binding of the electrons is left out, so Q values are
  those of the usual tables.
- Two-body channels come from conservation: charge, baryon and lepton numbers, and strangeness, charm and bottom unless a
  neutrino comes in. With nuclei the light product is γ, n, p, d, t, ³He, α or π, or a lepton. Spin, parity and isospin are not asked.
- Particles wider than 150 MeV are not offered as products. Δ, ρ and the like stand at their nominal mass.
- Three products are two of n, p, d, t, ³He, α with a nucleus, or two hadrons or leptons with a pion.
- An angle can have two energies. The threshold with the target in motion is solved in closed form.
- A three-body spectrum at an angle is phase space, p·q/M with q the momentum of the other two in their own frame and M
  their mass. Peaks of two-body channels have equal areas. There are no cross sections here.
- Electron capture takes the mass of an electron in and gives off no X-rays.

The checks cover known thresholds (⁷Li(p,n), inverse beta decay, neutrinos on ³⁷Cl, ⁴⁰Ar and ⁷¹Ga, antiprotons), decays
(π, K, μ, ²¹⁰Po, ⁷Be, ³H), Compton scattering, colliding beams, and energy and momentum balance.
