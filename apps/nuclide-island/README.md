# Nuclide Island

The chart of nuclides as a 3D island: a block per nuclide, as high as its mass above the most bound nuclide of the same mass
number, so β decays run downhill and the stable nuclides lie along the bottom of a valley. Three things to do with it:

- **Decays.** A nuclide's most frequent decays, one after another, to a stable one, with the energy and half-life of each step.
- **Fission.** ²³⁵U, ²³⁸U, ²³⁹Pu or ²⁴¹Pu splits, and both fragments decay: the energy at once, the energy later, the antineutrinos.
- **One mass number.** The island cut at a mass number, which shows its mass parabola, or two for an even one.

It has no data and no tables of its own. The nuclides, isomers, branches and decay energies are Decay Chains'
(`/api/decay-chains/nuclides` and that app's `core.js`); the yields and the pairs of fragments are Reactor Antineutrinos'
(`/api/reactor-antineutrinos/nuclides` and its `core.js`), asked for with the first fission. It stands in the home page's gallery.

A link remembers what is shown: `#p=238U` a nuclide or an isomer, `#f=235U` a fission, `#a=132` a cut, with `&p=132Sn` the
nuclide decaying along it.

- `index.html`, `style.css`: the page. The header and the controls take their form from `playground/static/app-header.css`.
- `core.js`: the heights, the way down, the isobars and a fission, with no drawing in it.
- `land.js`: the picture of the land and the water, in WebGL 2 without a library. The shade is worked out once into a texture.
- `app.js`: the camera, the mouse and the finger, the balls and the card.
- `tools/check.mjs`: `core.js` against results known independently (`uv run pytest` runs it).

It draws only when something has changed, at most 60 pictures a second and 3.5 million pixels.

## The flight from the home page and back

"Fly over in 3D" on the home page opens this one over the map: the camera starts straight above, where that page has its land, with the
picture stretched as that map is and the blocks sunk, and then tilts as they rise. "Land" is the same backwards.
`playground/static/flight.js` and `flight.css` take care of the change of pages for both: the browser's transition between pages holds the
old page's picture until the new one has drawn the same land. Where a browser has no such transition there is a blink, and
with reduced motion there is no flight, only the other page. The frame of the map is `FRAME` in `app.js`, the same as
`FRAME` in `playground/homemap.py`.

## Choices made here

- The height of a nuclide without a mass in NuDat is the mean of its neighbours'. The card says so.
- An α decay leads to another mass number, whose heights have their own zero, so it can go up on the island.
- Which isomer a decay goes to is ENSDF's, as in Decay Chains. A state NuDat gives no share for goes to the ground state.
- A fission's fragments are followed until they are stable or live longer than a billion years.
- The library does not say which fragments are made together. The pairs are drawn as for Fission Sands: charges add up, and the
  neutrons are what is left of the nucleons. For ²³⁸U the masses of the library's yields leave 2.89 neutrons on average.
- The energy at once is the mass difference between ²³⁵U with a neutron and what the fission leaves, so it includes the kinetic energy
  of the fragments, the neutrons and the prompt γ rays.

## Checks

The way of ²³⁸U and of ²³²Th step by step; 51.69 MeV from ²³⁸U to ²⁰⁶Pb; no β decay on the way of any nuclide goes uphill; charge and
nucleons add up in 4,000 fissions of each fuel; ²³⁵U: 6.0 antineutrinos and 202 MeV per fission.
