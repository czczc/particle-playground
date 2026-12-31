# Fission Sands

> The first form of Reactor Antineutrinos, which is now the app in `apps/reactor-antineutrinos/`. This one loads that one's `core.js`
> and asks for the same nuclides (`/api/reactor-antineutrinos/nuclides`). It stands in the home page's gallery.

The reactor antineutrino spectrum by the summation method, taken apart. Sand falls one fission at a time (a simulation) and
grows into the exact hill; layers are the wait since the fission, or the sixteen leading parents. Any mix of the four fuels, any
running time, any time since shutdown and one distance.

The method, the checks and what is assumed for the sand are in `apps/reactor-antineutrinos/README.md`. The two typefaces come from Google Fonts.

A link remembers what is set: `f` the four fission shares in %, `on` and `off` the steps of the two time sliders, `v` the view (`emit`, `log`, `det`,
`share`), `l` the layers (`wait`, `parent`), `m` `sand` or `exact`, `w` the window in MeV, `d` km, `o=io` the inverted ordering, `r` the
resolution in %, `c=1` the line of the other ordering.

- `index.html`, `style.css`, `app.js`: the page (drawing and controls).

The buttons for a site take measured resolutions: JUNO 3.4% (⁶⁸Ge at the centre, arXiv:2511.14590), KamLAND 6.4% (arXiv:1303.4667),
Daya Bay 8.7% (a = 0.016, b = 0.081, c = 0.026 of arXiv:1610.04802 at 1 MeV). The line for the other ordering uses the PDG's splittings for
that ordering, without the fit an experiment makes.
