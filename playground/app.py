import asyncio
import hashlib
import json
import re
import sqlite3
from functools import lru_cache
from pathlib import Path
from urllib.parse import quote

from fastapi import Depends, FastAPI, HTTPException, Query, Request
from fastapi.responses import FileResponse, HTMLResponse, RedirectResponse, Response
from fastapi.routing import APIRoute
from fastapi.staticfiles import StaticFiles
from fastapi.templating import Jinja2Templates
from markupsafe import Markup, escape

from . import activity, appdata, capture, doublebeta, fmt, history, homemap, kinematics, materials, mixing, nuclear, own, particles, response, scheme
from .apps import APPS, ENGINE, GALLERY, HERE as APPS_DIR, SUCCESSOR, address, search as search_apps
from .data import APPDATA, MEDIA, NUCLEAR, PDG, connect

HERE = Path(__file__).parent
# The API is for this site's own pages and apps: no page of documentation, no list of its addresses.
app = FastAPI(title="Particle Playground", description="Nuclear data from NNDC (NuDat 3, ENSDF) and particle data from the PDG.",
              docs_url=None, redoc_url=None, openapi_url=None)


class Files(StaticFiles):
    """Files a browser is to check before it uses its copy again (no-cache; unchanged, the answer is a 304). Without
    this it reuses a copy for a while unasked, and after an update puts an old script under a new page."""

    def file_response(self, *args, **kwargs) -> Response:
        response = super().file_response(*args, **kwargs)
        response.headers["Cache-Control"] = "no-cache"
        return response


app.mount("/static", Files(directory=HERE / "static"), name="static")
templates = Jinja2Templates(directory=HERE / "templates")


# ---- a validator for the API's answers ----
# An answer of the API depends on the address asked, the three databases and this code, and on nothing else. So every
# one carries the same ETag, made of the databases' and the code's sizes and times of writing, and is to be checked
# before it is used again (no-cache). A browser that still holds an answer is told 304, and the query is not run.

CODE = "|".join(f"{p.name}:{p.stat().st_mtime_ns}:{p.stat().st_size}" for p in sorted(HERE.glob("*.py")))


def validator() -> str:
    """Twenty hexadecimal digits that change when a database is rebuilt or the code is updated."""
    files = [f"{p.name}:{p.stat().st_mtime_ns}:{p.stat().st_size}" for p in (NUCLEAR, PDG, APPDATA) if p.exists()]
    return hashlib.sha256("|".join([CODE, *files]).encode()).hexdigest()[:20]


# What an app asks for as it opens is the same for every reader. Each of these lists is made once and kept until the
# validator changes, one at a time: made for several readers at once, row by row out of the database, they hold each other
# up, and four took twister 8 s where one takes 0.2 s.

KEPT: dict[str, tuple[str, bytes, str]] = {}          # path -> the validator it was made under, the answer, its type
MAKING = asyncio.Lock()


@lru_cache
def lists() -> frozenset[str]:
    """The addresses of the API that ask for nothing."""
    return frozenset(r.path for r in app.routes if isinstance(r, APIRoute) and r.path.startswith("/api/") and "{" not in r.path and not r.dependant.query_params)


async def kept(path: str, tag: str, make) -> Response:
    """The answer at one of lists(), from memory; `make` has it made where there is none yet."""
    if KEPT.get(path, ("",))[0] != tag:
        async with MAKING:
            if KEPT.get(path, ("",))[0] != tag:           # not made by another reader's request in the meantime
                made = await make()
                if made.status_code != 200:
                    return made
                KEPT[path] = tag, b"".join([part async for part in made.body_iterator]), made.headers["content-type"]
    _, body, kind = KEPT[path]
    return Response(body, headers={"Content-Type": kind})


@app.middleware("http")
async def not_modified(request: Request, call_next):
    path = request.scope["path"].removeprefix(prefix(request))
    if request.method != "GET" or not path.startswith("/api/"):
        return await call_next(request)
    tag = validator()
    headers = {"ETag": f'W/"{tag}"', "Cache-Control": "no-cache"}
    if tag in request.headers.get("if-none-match", ""):       # also as a proxy that compresses hands it back: "…-gzip"
        return Response(status_code=304, headers=headers)
    response = await kept(path, tag, lambda: call_next(request)) if path in lists() else await call_next(request)
    if response.status_code == 200:
        response.headers.update(headers)
    return response


# ---- redirects to this site's own pages name no host ----
# The framework sends an address without its last slash (/s-process) on to the one with it, and the other way for a
# page, as a full address made from the host this server was asked under. Behind two proxies that is the server's own
# name and not the one the reader asked, so the host is taken off and the browser keeps the one it has.

@app.middleware("http")
async def no_host(request: Request, call_next):
    response = await call_next(request)
    here = f"{request.url.scheme}://{request.url.netloc}"
    if response.headers.get("location", "").startswith(here + "/"):
        response.headers["location"] = response.headers["location"].removeprefix(here)
    return response


def nuclide_html(name: str) -> Markup:
    """137Cs with the mass number raised."""
    m = re.fullmatch(r"(\d+)(.+)", name)
    return Markup(f"<sup>{m.group(1)}</sup>{escape(m.group(2))}") if m else escape(name)


templates.env.filters["nuclide"] = nuclide_html
templates.env.filters["pdgname"] = lambda text: Markup(fmt.pdg_html(text).replace("&gt;=", "≥").replace("--", "–"))


def spin_html(text: str | None) -> Markup:
    """7/2+ with the parity raised."""
    return Markup(re.sub(r"(?<=[\d)])([+-])", lambda m: f"<sup>{m[1].replace('-', '−')}</sup>", str(escape(text or ""))))


def errors_html(text: str) -> Markup:
    """A PDG value with its unequal errors one above the other (0.826+0.017-0.015), and no line break after a ±."""
    text = re.sub(r"(^|\()-(?=\d)", r"\1−", str(escape(text))).replace("± ", "±&nbsp;")
    return Markup(re.sub(r"\+([\d.]+)-([\d.]+)", r'<span class="ss"><sup>+\1</sup><sub>−\2</sub></span>', text))


templates.env.filters["spin"] = spin_html
templates.env.filters["errors"] = errors_html
templates.env.filters["sentence"] = materials.sentence
templates.env.filters["sign"] = homemap.sign


def nuclear_db():
    con = connect(NUCLEAR)
    try:
        yield con
    finally:
        con.close()


def pdg_db():
    con = connect(PDG)
    try:
        yield con
    finally:
        con.close()


def app_db():
    con = connect(APPDATA)
    try:
        yield con
    finally:
        con.close()


@lru_cache
def about() -> dict:
    """What the footer and the home page say about the data: dates, citation, counts."""
    n, p = connect(NUCLEAR), connect(PDG)
    count = lambda con, sql: con.execute(sql).fetchone()[0]
    version = dict(n.execute("SELECT name, version FROM source"))
    info = dict(p.execute("SELECT name, value FROM pdginfo"))
    out = {
        "nudat": version["nudat"][5:16], "ensdf": version["ensdf"][5:16], "endf": version["endf-decay"], "lib81": version["lib81"],
        "pdg_citation": re.sub(r"<[^>]+>", "", info["citation"]), "pdg_license": info["license"],
        "nuclides": count(n, "SELECT count(*) FROM nuclide"),
        "levels": count(n, "SELECT count(*) FROM ensdf_level l JOIN ensdf_dataset d ON d.id = l.dataset_id WHERE d.kind = 'adopted'"),
        "particles": count(p, "SELECT count(*) FROM pdgid WHERE data_type = 'PART'"),
    }
    n.close(), p.close()
    return out


def prefix(request: Request) -> str:
    """The sub-path the site is served under, as the proxy in front tells it."""
    return request.scope.get("root_path", "")


def page(request: Request, name: str, status: int = 200, **context) -> HTMLResponse:
    root = prefix(request)
    return templates.TemplateResponse(request, name, {"root": root, "about": about(), "q": "", **context}, status_code=status)


def the_nuclide(name: str, con: sqlite3.Connection) -> sqlite3.Row:
    if row := nuclear.find(con, name):
        return row
    raise HTTPException(404, f"No nuclide {name!r}")


def the_particle(name: str, con: sqlite3.Connection) -> str:
    if pdgid := particles.find(con, name):
        return pdgid
    raise HTTPException(404, f"No particle {name!r}")


# ---- JSON ----

@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@app.get("/api/nuclide/{name}")
def api_nuclide(request: Request, name: str, con: sqlite3.Connection = Depends(nuclear_db)) -> dict:
    """A nuclide by name: Cs-137, 137Cs, cs137."""
    return nuclear.nuclide(con, the_nuclide(name, con), prefix(request))


WIDEST = 50          # keV, the widest tolerance: over the whole spectrum a search for γ rays takes the server a second


@app.get("/api/gammas")
def api_gammas(energy: float, tolerance: float = Query(1.0, ge=0, le=WIDEST), con: sqlite3.Connection = Depends(nuclear_db)) -> list[dict]:
    """Gamma rays from radioactive decay within the tolerance of an energy, both in keV, strongest first."""
    return nuclear.gammas(con, energy, tolerance)


@app.get("/api/betas")
def api_betas(endpoint: float, tolerance: float = Query(5.0, ge=0, le=WIDEST), con: sqlite3.Connection = Depends(nuclear_db)) -> list[dict]:
    """Beta-minus branches (ENDF/B-VIII.1) with an endpoint within the tolerance of an energy, both in keV, strongest first."""
    return nuclear.betas(con, endpoint, tolerance)


@app.get("/api/endf/decay/{name}")
def api_endf_decay(name: str, con: sqlite3.Connection = Depends(nuclear_db)) -> list[dict]:
    """A nuclide's ENDF/B-VIII.1 decay files with every spectrum and line, in the files' numbers: eV, seconds,
    line intensities to be multiplied by the spectrum's fd to give them per decay."""
    return nuclear.endf_decay(con, the_nuclide(name, con)["id"])


@app.get("/api/endf/fission/{name}")
def api_endf_fission(name: str, con: sqlite3.Connection = Depends(nuclear_db)) -> list[dict]:
    """Every ENDF/B-VIII.1 yield of a nuclide's neutron-induced fission, per neutron energy (eV): per fission."""
    return nuclear.endf_fission(con, the_nuclide(name, con)["id"])


@app.get("/api/lib81/{name}")
def api_lib81(name: str, con: sqlite3.Connection = Depends(nuclear_db)) -> list[dict]:
    """A nuclide's neutron cross sections in ENDF/B-VIII.1, as Los Alamos processed the library for 293.6 K (Lib81): its
    tables (the ground state, an isomer) and the reactions each has, by ENDF reaction number `mt`. In the tables' own
    numbers, MeV and barns: `q` the energy released, `from` and `to` the energies a curve runs between, `thermal` the
    cross section at 2.53e-08 MeV. `summed`: not in the table, added up here from its parts."""
    return nuclear.lib81(con, the_nuclide(name, con)["id"])


@app.get("/api/lib81/{name}/{mt}")
def api_lib81_curve(name: str, mt: int, state: int = 0, con: sqlite3.Connection = Depends(nuclear_db)) -> Response:
    """One reaction's cross section against the neutron's energy: `energy` in MeV, `sigma` in barns. The table's points,
    thinned: a straight line in log-log between two neighbours here is within 1% of every point left out. `state`: 0
    for the ground state as the target, 1 for its first isomer."""
    if curve := nuclear.lib81_curve(con, the_nuclide(name, con)["id"], mt, state):
        return Response(json.dumps(curve, separators=(",", ":")), media_type="application/json")
    raise HTTPException(404, f"No reaction {mt} for {name!r} in state {state}")


@app.get("/api/particle/{name:path}")
def api_particle(request: Request, name: str, con: sqlite3.Connection = Depends(pdg_db)) -> dict:
    """A particle by PDG identifier (S010), name (K+) or Monte Carlo number (321)."""
    return particles.particle(con, the_particle(name, con), prefix(request))


@app.get("/api/element/{name}")
def api_element(request: Request, name: str) -> dict:
    """An element by symbol, name or Z: its weight and radiation length (g/cm2), NuDat's isotopes, the natural ones with
    NIST's abundances and their cross sections for thermal neutrons in barns, its radioisotopes that live a day or longer,
    and the PDG's materials made of it. `photon`: `e` in MeV and cm2/g per interaction. `neutron`: per reaction of the
    natural element [MeV, barns per atom], `el` elastic, `n` others with a neutron out, `gone` absorption, `f` fission."""
    if e := materials.find_element(name):
        return materials.element(e["z"]) | {"links": materials.element_links(materials.element(e["z"]), prefix(request))}
    raise HTTPException(404, f"No element {name!r}")


@app.get("/api/material/{name}")
def api_material(request: Request, name: str) -> dict:
    """A material of the PDG's Atomic and Nuclear Properties of Materials (`argon_liquid`): composition, radiation length
    `x0` and Moliere radius (g/cm2), an electron's critical energy (MeV), and `curves`, per particle [energies in MeV,
    lengths in cm]: the mean free path of a photon and a neutron, the range of an electron, a muon and a proton."""
    if m := materials.find_material(name):
        x = materials.material(m["name"])
        return x | {"links": materials.links(x, prefix(request))}
    raise HTTPException(404, f"No material {name!r}")


@app.get("/api/suggest")
def api_suggest(request: Request, q: str, limit: int = 8, kind: str | None = Query(None, pattern="^nuclide$"),
                n: sqlite3.Connection = Depends(nuclear_db), p: sqlite3.Connection = Depends(pdg_db)) -> list[dict]:
    """What a few typed characters could become, each with the page it leads to: nuclides (cs, 137, cs13), elements and
    materials (argon, NaI), particles (K, muon, 321), the site's apps (garden), or an energy in keV. A particle name typed
    exactly comes first.
    With `kind=nuclide`, nuclides only: an app's own box for a nuclide asks that way."""
    root = prefix(request)
    if kind == "nuclide":
        return [x for x in nuclear.suggest(n, q, root, limit + 2) if x["kind"] == "nuclide"][:limit]      # past the two elements
    found = particles.suggest(p, q, root)
    first = [x for x in found if x.pop("exact")]
    apps = [(x["first"], {"kind": "app", "label": x["title"], "note": f"in {x['app']}" if x["app"] else "app", "url": x["url"]}) for x in search_apps(q, root) if x["named"]]
    return (first + [x for begins, x in apps if begins] + nuclear.suggest(n, q, root) + materials.suggest(q, root)
            + [x for begins, x in apps if not begins] + [x for x in found if x not in first])[:limit]


def found(q: str, n: sqlite3.Connection, p: sqlite3.Connection, root: str = "") -> dict:
    return nuclear.search(n, q) | {
        "apps": search_apps(q, root),
        "elements": [{k: e[k] for k in ("z", "symbol", "name")} for e in materials.search_elements(q)],
        "materials": [materials.listed(m) for m in materials.search_materials(q)], "particles": particles.search(p, q),
        "called": bool(particles.named(q))}                    # the text is what people call a particle: they come first


@app.get("/api/search")
def api_search(request: Request, q: str, n: sqlite3.Connection = Depends(nuclear_db), p: sqlite3.Connection = Depends(pdg_db)) -> dict:
    """Elements and materials by name, nuclides by name or element, gamma rays and beta-minus endpoints by energy,
    particles by name, and the site's apps and the views in them by name or by the line on each."""
    return found(q, n, p, prefix(request))


# ---- JSON for the apps: what each asks for as it goes ----

@app.get("/api/decay-chains/nuclides")
def api_chains(con: sqlite3.Connection = Depends(app_db)) -> Response:
    """Decay Chains: every nuclide of NuDat as the app has it. Each of `nuc`: [Z, N, log10 of the half-life in seconds
    (99 stable, null none given), the half-life as stated, spin and parity, decay modes, abundance in %, [Q(β⁻), Q(α),
    Q(ε)] in keV, isomers, mass excess in keV, 1 if that is from systematics, NuDat page flags, and from ENSDF how
    much of each decay ends in an isomer of the product]. `sym`: the elements' symbols by Z."""
    return Response(json.dumps(appdata.chains(con), ensure_ascii=False, separators=(",", ":")), media_type="application/json")


@app.get("/api/decay-chains/lines")
def api_chain_lines(states: str = Query(pattern=r"^\d{1,5}\.\d(,\d{1,5}\.\d)*$"), con: sqlite3.Connection = Depends(app_db)) -> dict[str, list[list[float]]]:
    """Decay Chains: the γ and α lines ENSDF's decay datasets give for every decay mode of the states asked for.
    A state is Z·200+N, a point, and 0 for the ground state or k for the k-th isomer NuDat lists: `18292.0,11281.1`
    (²³⁸U and ¹³⁷ᵐBa). The answer's keys add the mode (`18292.0.a`); each value is [γ rays, α lines], a flat list of
    energy in keV and intensity: photons per 100 decays by that mode, prompt only, or negative where ENSDF gives
    only intensities relative to the strongest (−100); α lines per 100 α decays."""
    return appdata.chain_lines(con, [tuple(int(x) for x in s.split(".")) for s in states.split(",")])


@app.get("/api/decay-chains/lines/near")
def api_chain_lines_near(energy: float, window: float, kind: str = Query("g", pattern="^[ga]$"), least: float = 0,
                         limit: int = Query(300, ge=0, le=1000), con: sqlite3.Connection = Depends(app_db)) -> dict:
    """Decay Chains: the γ rays (kind g) or α lines (a) within a window of an energy, both in keV, with at least an
    intensity (its size, for a relative one), among the states the app follows. `total` counts them; `lines` are the
    nearest, each [Z·200+N, state, mode, energy, intensity]."""
    return appdata.chain_lines_near(con, kind, energy, window, least, limit)


@app.get("/api/capture-skyline/datasets")
def api_skyline(con: sqlite3.Connection = Depends(nuclear_db)) -> Response:
    """Neutron Captures: every CapGam dataset as the app has it, read from the CapGam and NIST tables. `ds`, per
    dataset: the target (`z`, `a`, `sym`), CapGam's names and link, `xs` the thermal capture cross section in barns,
    `nr` ENSDF's normalization, `sn` the neutron separation energy of the product in keV (worked out from NIST's
    masses), `ab` the target's abundance, and its lines in order of energy: `e` the energies as written joined by
    "|", `i` intensities per 100 captures where `nr` is given and relative elsewhere, `p` 1 for a primary.
    `nat`: NIST's natural isotopes per element. `baked`: the day CapGam was read."""
    return Response(json.dumps(capture.skyline(con), ensure_ascii=False, separators=(",", ":")), media_type="application/json")


@app.get("/api/capture-skyline/levels")
def api_capture_schemes(con: sqlite3.Connection = Depends(app_db)) -> dict[str, list[int]]:
    """Neutron Captures: the level schemes there are, by CapGam's name for the dataset: [levels, capture state,
    ground state], the two states by their place among the levels, −1 where the dataset has none."""
    return appdata.capture_schemes(con)


@app.get("/api/capture-skyline/levels/{file}")
def api_capture_scheme(file: str, con: sqlite3.Connection = Depends(app_db)) -> dict:
    """Neutron Captures: the level scheme of one dataset (`2H_1H-N-G-E-THERMAL`), from the ENSDF dataset CapGam is
    made from. `lv`: levels [keV, energy as written, spin and parity, 1 if doubtful]. `g`: the γ rays under a level
    [from, to, energy as written, RI, conversion coefficient, share], levels by their place in `lv`. `cap`, `gs`: the
    capture state and the ground state. `nr`: photons per 100 captures = RI × nr. `un`: γ records under no level."""
    if scheme := appdata.capture_scheme(con, file):
        return scheme
    raise HTTPException(404, f"No capture dataset {file!r}")


@app.get("/api/neutron-captures/data")
def api_captures(con: sqlite3.Connection = Depends(app_db), nuclear: sqlite3.Connection = Depends(nuclear_db)) -> dict:
    """Neutron Captures: `mat`, the materials by mass, [name, title, formula, g/cm³, [[symbol, share, mass number if it is one
    isotope], ...]], and `sigma`, the thermal capture cross section in barns of the isotopes found in nature (ENDF/B-VIII.1),
    for those CapGam has none for. `sn`: the energy of a capture on them in keV, NuDat's. `cc`: conversion coefficients the level schemes lack, from ENSDF's other datasets, by dataset
    and place among its γ rays. `continuum`: the γ rays no list has, for ¹⁵⁵Gd and ¹⁵⁷Gd, by a model: per 100 captures in bins of
    `step` MeV from 0 on, with what the model says beside measurements in `facts`. The datasets and level schemes are those of `/api/capture-skyline/`."""
    return {"mat": materials.mixtures(), "cc": capture.conversion(nuclear, con), "sn": capture.separation(nuclear),
            "continuum": {r["target"]: {"step": r["step"], "bins": json.loads(r["bins"]), "facts": json.loads(r["facts"])} for r in con.execute("SELECT * FROM capture_continuum")}, "sigma": {r["target"]: r["thermal"] for r in con.execute("SELECT target, thermal FROM activity_reaction WHERE mt = 102")}}


@app.get("/api/neutron-captures/events/{target}")
def api_capture_events(target: str, con: sqlite3.Connection = Depends(app_db)) -> Response:
    """Neutron Captures: whole captures on ¹⁵⁵Gd or ¹⁵⁷Gd drawn from the model of their continuum, each a list of its γ rays in
    keV one after another, negative for a conversion electron."""
    if row := con.execute("SELECT events FROM capture_continuum WHERE target = ?", (target,)).fetchone():
        return Response(row["events"], media_type="application/json")
    raise HTTPException(404, f"No model of {target!r}")


@app.get("/api/pdg-history/index")
def api_history_index(con: sqlite3.Connection = Depends(app_db)) -> Response:
    """PDG History: the PDG's tree of identifiers, those with a value or a measurement and their ancestors. Each of
    `nodes`: [identifier, the place in `nodes` of the one it stands under (−1 at the root of a particle or section),
    description, data type, flags, the number of editions that hold a value for it, the earliest of them, the number
    of measurements in the latest Listings]. `editions`: every edition in the file."""
    return Response(json.dumps(appdata.history_index(con), ensure_ascii=False, separators=(",", ":")), media_type="application/json")


@app.get("/api/pdg-history/entry/{root}")
def api_history_entry(root: str, con: sqlite3.Connection = Depends(pdg_db)) -> dict:
    """PDG History: everything the PDG's file holds under one particle or section of the Review, by the identifier
    at the root of its tree (`S010`). `q`, by identifier: `d`, the values of every edition as runs of identical rows;
    `m`, the measurements of the latest Listings; `t`, the Listings' header notes; `map`, for a decay mode the
    blocks that measure it. `refs`: the references the measurements point to by their place."""
    if (entry := history.entry(con, root)) is None:
        raise HTTPException(404, f"No particle or section {root!r} with a value or a measurement")
    return entry


@app.get("/api/pdg-history/stats")
def api_history_stats(con: sqlite3.Connection = Depends(app_db)) -> dict:
    """PDG History: what its build worked out over every entry. `cal`: per earlier edition, where the latest value
    lies in that edition's error bars. `jumps`: the largest moves between two editions, [identifier, from, to, in
    error bars of the earlier]. `tense`: values printed with a scale factor of 2 or more, [identifier, S, series,
    1 if it has an ideogram]. `hunts`: entries with ten or more published limits, [identifier, limits, first year,
    last year]. And single counts."""
    return appdata.history_stats(con)


@app.get("/api/particle-pins/pins")
def api_pins(con: sqlite3.Connection = Depends(app_db)) -> dict:
    """Particle Pins: every particle entry of the Review with a mass, by the app's rules: its mass (`m`) and its
    width or lifetime (`w`; `k` says which) in MeV and seconds with the text the Review prints, quantum numbers,
    charges, quark content. `left`: the entries without a pin, and why."""
    return appdata.pins(con)


@app.get("/api/chart-of-nuclides/chart")
def api_chart(con: sqlite3.Connection = Depends(app_db)) -> Response:
    """Chart of Nuclides: every nuclide of NuDat as the chart has it. `cols`: one number per nuclide and column (lt the
    log10 of the half-life in seconds, 99 stable; ab abundance in %; me mass excess in keV; energies in keV, cross
    sections in barns, fission yields per fission), in the order of Z and N; a column that is mostly empty is {index:
    value}. `rows`: per nuclide [half-life as stated, short, spin and parity, decay modes, 1 if the mass is from
    systematics, isomers, where discovered, page flags, γ lines]. `sym`, `names`: the elements."""
    return Response(json.dumps(appdata.chart(con), ensure_ascii=False, separators=(",", ":")), media_type="application/json")     # 1.5 MB: written once, as it is


@app.get("/api/particle-flora/table")
def api_flora(con: sqlite3.Connection = Depends(app_db)) -> Response:
    """Particle Garden: the particles the PDG lists, with its numbers, and an older table's channels where it has none. `rows`:
    [Monte Carlo number, name, class, charge in thirds of e, mass and width in GeV, channels [branching fraction,
    [daughters], source?], source?]. A row's source names the Review's entry and gives the mass and the width or
    lifetime as printed, and the table's old numbers; a channel's is [PDG identifier, printed value, what was done
    to it]. `anti`: the antiparticles by name."""
    return Response(json.dumps(appdata.flora(con), ensure_ascii=False, separators=(",", ":")), media_type="application/json")


@app.get("/api/pdg-playbill/bill")
def api_playbill(con: sqlite3.Connection = Depends(app_db)) -> Response:
    """Particle Experiments: the measurements of the PDG's Listings counted by technique code. `acts`, per code on
    the bills: [code, the PDG's name for it, kind, measurements, of these used in an average or fit, papers,
    Summary Table values held, values resting on it alone, by year, the particles it measured most, its largest
    holdings, by field and year]. `off`: codes left off every bill. `book`: the Summary Table's values and who
    holds them. `q`, `roots`: the quantities and particles named. And the counts the page prints."""
    return Response(json.dumps(appdata.playbill(con), ensure_ascii=False, separators=(",", ":")), media_type="application/json")


@app.get("/api/reactor-antineutrinos/nuclides")
def api_reactor(con: sqlite3.Connection = Depends(app_db), pdg: sqlite3.Connection = Depends(pdg_db)) -> Response:
    """Reactor Antineutrinos: the fission products of four fuels and what their decays lead to, from ENDF/B-VIII.1.
    Per nuclide: `z`, `a`, `m` the isomer number, `yi` and `yc` the independent and cumulative yields per fission of
    each of `fuels`, `t` the half-life in seconds, `md` its decay modes [code, branching, the place in `nuc` of the
    product, Q in keV], `b` its β⁻ branches [endpoint in keV, per decay, kind], with `f` 1 where they are fitted to
    the library's continuous electron spectrum. `mix`: the Review's neutrino mixing, sin²θ₁₂, sin²θ₁₃, Δm²₂₁
    and δ, and [normal, inverted ordering] of sin²θ₂₃ and Δm²₃₂, and how it prints them."""
    return Response(json.dumps(appdata.reactor(con) | {"mix": mixing.neutrinos(pdg)}, ensure_ascii=False, separators=(",", ":")), media_type="application/json")


@app.get("/api/double-beta/data")
def api_double_beta(con: sqlite3.Connection = Depends(app_db), pdg: sqlite3.Connection = Depends(pdg_db)) -> Response:
    """Double Beta Decay. `iso`: the nuclides found in nature that can decay by two β⁻ at once, with `q` the Q value in keV
    and `ab` the abundance in percent (NuDat). `h0`, `h2`, `mass`: the Review's measurements of the half-life in years
    without and with neutrinos, and its limits on the effective Majorana mass, `lo` to `hi` eV by the nuclear matrix
    elements. `lines`: the γ lines of natural uranium, thorium and potassium, [U, Th or K, nuclide, keV, photons per 100
    decays of ²³⁸U, ²³²Th or ⁴⁰K in equilibrium] (ENSDF). `mix`: the Review's neutrino mixing."""
    return Response(json.dumps(doublebeta.data(con, pdg), ensure_ascii=False, separators=(",", ":")), media_type="application/json")


@app.get("/api/detector-response/decay/{name}")
def api_response(name: str, con: sqlite3.Connection = Depends(nuclear_db)) -> dict:
    """Detector Response: the decays of a nuclide or isomer (`137Cs`, `Cs-137`, `99mTc`) and of its daughters that live
    less than two hours, as the app walks them: ENSDF's level schemes with NuDat's branchings. `nodes`: per state
    {name, z, a, hl (half-life in s), modes, left (the share of the decays that is not followed)}; the source is the
    first. A mode: `mode`, `share` of all decays, `q` in keV to the daughter's ground state, `feed` [level, relative
    intensity, share of β⁺, n of a unique n-th forbidden β], `levels` [keV, half-life in s, [[level reached, keV,
    relative photon intensity, conversion coefficient], ...]], `to` {level: place among the nodes}."""
    if found := response.chain(con, name):
        return found
    raise HTTPException(404, f"No nuclide {name!r}")


@app.get("/api/detector-response/levels/{name}")
def api_response_levels(name: str, con: sqlite3.Connection = Depends(nuclear_db)) -> list:
    """Detector Response: the levels a neutron can excite in a nuclide (`40Ar`), ENSDF's adopted ones: [keV, half-life
    in s if over 0.1 ns, [[level reached, keV, relative photon intensity, conversion coefficient], ...]], and last the
    neutron separation energy. Without a way down a level breaks up or lives over two hours; null: no γ ray is known."""
    if (found := response.excited(con, name)) is not None:
        return found
    raise HTTPException(404, f"No nuclide {name!r}")


@app.get("/api/detector-response/reactions/{name}")
def api_response_reactions(name: str, con: sqlite3.Connection = Depends(nuclear_db)) -> dict:
    """Detector Response: how a nuclide's (`40Ar`) collisions that leave a neutron share out in ENDF/B-VIII.1. `e`: neutron
    energies in MeV; at each, in barns: `levels` [keV of the level, cross sections], `rest` inelastic scattering to
    levels from `start` keV on that the library does not separate, `one` a neutron with charged particles, `many`
    two neutrons or more."""
    if found := response.reactions(con, name):
        return found
    raise HTTPException(404, f"No such reactions of {name!r}")


@app.get("/api/activity/data")
def api_activity(con: sqlite3.Connection = Depends(app_db), nuclear: sqlite3.Connection = Depends(nuclear_db)) -> Response:
    """Activity: what neutrons make of the isotopes found in nature, how that and nature's own chains decay, and the
    materials, as playground/activity.py describes them."""
    return Response(json.dumps(activity.data(con, nuclear), ensure_ascii=False, separators=(",", ":")), media_type="application/json")


@app.get("/api/kinematics/data")
def api_kinematics(con: sqlite3.Connection = Depends(nuclear_db), apps: sqlite3.Connection = Depends(app_db)) -> Response:
    """Kinematics: the masses of nuclides (NuDat) and particles (PDG) with their main decays, as playground/kinematics.py
    describes them."""
    return Response(json.dumps(kinematics.data(con, apps), ensure_ascii=False, separators=(",", ":")), media_type="application/json")


@app.get("/api/kinematics/levels")
def api_kinematics_levels(of: str = Query(max_length=400), con: sqlite3.Connection = Depends(nuclear_db)) -> dict[str, list]:
    """Kinematics: the adopted levels of up to 40 nuclides, `of=7Be,8Be`: {name: [[MeV, spin and parity], ...]}."""
    return kinematics.levels(con, of.split(",")[:40])


@app.get("/api/neutron-in-matter/index")
def api_neutron_index(con: sqlite3.Connection = Depends(app_db)) -> dict:
    """A Neutron in Matter: the elements it has cross sections for (ENDF/B-VIII.1 at 293.6 K, from Los Alamos's Lib81).
    `el`, per element symbol: `z`, `name`, `sum` of the natural abundances in percent, `iso` [A, abundance in percent,
    atomic mass in u] and `w` the atomic weight that follows. `cap`: the nuclides Neutron Captures has γ rays for.
    `angE`: the energies in eV of the elastic angle tables. `tol`: how closely the thinned curves follow the library."""
    return appdata.neutron_index(con)


@app.get("/api/neutron-in-matter/element/{symbol}")
def api_neutron_element(symbol: str, con: sqlite3.Connection = Depends(app_db)) -> Response:
    """A Neutron in Matter: the natural isotopes of one element (`Ar`; `H` has tritium too), each on its own thinned
    energy grid of `np` points. Arrays are base64 of little-endian bytes. `E`: energies in eV, 4-byte floats. `el`
    elastic, `g` capture, `x` other reactions with no neutron out (`xl` names the largest), `f` fission, `n` every other
    reaction with a neutron out: two bytes a point, 3200 × (log10 of barns + 12), 0 for none. `ang`: 32 equally likely
    cosines of elastic scattering, × 127 in signed bytes, at each of the index's `angE`. `nn`: for `n`, at energies `e`
    the mean number of neutrons out `y` and 16 equally likely bins of E_out/E (`r` edges, `rm` means, × 50000 in two
    bytes) with the mean laboratory cosine of each (`mu`, × 127)."""
    if element := appdata.neutron_element(con, symbol):
        return Response(json.dumps(element, ensure_ascii=False, separators=(",", ":")), media_type="application/json")
    raise HTTPException(404, f"No element {symbol!r} here")


@app.get("/api/neutron-in-matter/bound/{name}")
def api_neutron_bound(name: str, con: sqlite3.Connection = Depends(app_db)) -> dict:
    """A Neutron in Matter: hydrogen bound in water (`h2o`) or in polyethylene (`poly`), from the library's thermal
    scattering tables at 293.6 K. Arrays are base64 as for an element. `E`: `ne` incident energies in eV; `s` the
    inelastic cross section at each; `eo`, `em`: per incident energy 17 edges of 16 equally likely bins of the outgoing
    energy and the mean in each, eV, 4-byte floats; `mu` the mean cosine of each bin, × 127. Polyethylene has
    incoherent elastic scattering as well: `Ee`, `se`, and `nc` equally likely cosines per energy in `emu`."""
    if bound := appdata.neutron_bound(con, name):
        return bound
    raise HTTPException(404, f"No bound hydrogen called {name!r}")


@app.get("/api/shielding/element/{symbol}")
def api_shielding_element(symbol: str, con: sqlite3.Connection = Depends(app_db)) -> Response:
    """Shielding: how photons of 1 keV to 20 MeV interact with one element (`Pb`), from the photo-atomic sublibrary
    of ENDF/B-VIII.1. `e`: energies in eV, an absorption edge twice (below it, then above). `coh`, `inc`, `pe`,
    `pair`: barns per atom of coherent and incoherent scattering, photoelectric absorption and pair production at
    each, to be joined by straight lines in log-log (a 0 taken as 10⁻¹² b), which gives the library's curves back
    within 0.1%."""
    if element := appdata.shielding_element(con, symbol):
        return Response(json.dumps(element, separators=(",", ":")), media_type="application/json")
    raise HTTPException(404, f"No element {symbol!r} here")


@app.get("/api/shielding/capture/{symbol}")
def api_shielding_capture(symbol: str, con: sqlite3.Connection = Depends(app_db)) -> Response:
    """Shielding: the γ rays a thermal neutron's capture gives in each nuclide of one element (`Fe`), from CapGam, one
    dataset a target (`file`, `dsid`). `e`: energies in keV; `i`: the intensity of each, per 100 captures where
    `normalized` is 1, else relative. `sn`: the energy the capture releases, keV; `listed`: the energy the lines carry
    per capture, keV (null where relative). `iso` is empty for an element CapGam has nothing for."""
    if element := appdata.shielding_capture(con, symbol):
        return Response(json.dumps(element, separators=(",", ":")), media_type="application/json")
    raise HTTPException(404, f"No element {symbol!r} here")


@app.get("/api/shielding/fast/{symbol}")
def api_shielding_fast(symbol: str, con: sqlite3.Connection = Depends(app_db)) -> Response:
    """Shielding: the γ rays fast neutrons give in each nuclide of one element (`Fe`) other than by capture and fission, from
    the photon production of ENDF/B-VIII.1. `n`: collisions with a neutron out (inelastic, (n,2n)); `x`: without one
    ((n,p), (n,α)). `e`: neutron energies in eV; `y`: photons per collision at each; `lines`: photon energies in eV;
    `w`: per neutron energy the relative weight of each line and then of each bin between the energies `bins`, two bytes
    each, little-endian, base64. A nuclide without such photons in the library is not in `iso`."""
    if element := appdata.shielding_fast(con, symbol):
        return Response(json.dumps(element, separators=(",", ":")), media_type="application/json")
    raise HTTPException(404, f"No element {symbol!r} here")


@app.get("/api/s-process/nuclides")
def api_sprocess(con: sqlite3.Connection = Depends(app_db)) -> Response:
    """The s-process: the nuclides from iron to polonium that slow neutron capture can reach from ⁵⁶Fe, and the stable
    ones beside them. `kT`: thermal energies in keV. `el`: symbol → [Z, solar abundance (Si = 10⁶), its 1σ] (Lodders
    2020). Each of `nuc`: [Z, A, half-life in seconds (null: stable, or longer than 10¹² y), the half-life as NuDat
    prints it, the decays followed [dZ, dA, share], the Maxwellian-averaged (n,γ) cross section in mb at each `kT`
    (ENDF/B-VIII.1 at 293.6 K; null: no evaluation), its solar abundance, 1 if the path can reach it, its isomers
    living over an hour, KADoNiS at 30 keV [mb, uncertainty, T theoretical or C calculated], 1 if Neutron Captures
    has a tower for it]."""
    return Response(json.dumps(appdata.sprocess(con), ensure_ascii=False, separators=(",", ":")), media_type="application/json")


@app.get("/api/hadron-cross-sections/data")
def api_hadron_cross_sections(con: sqlite3.Connection = Depends(app_db)) -> Response:
    """Hadron Cross Sections: every measured point the page draws. `data`: one set a table of a source, with its
    `beam`, `target`, `kind` (total, elastic, inelastic, or part of the inelastic), the `word` the source uses for it,
    and `points`: [beam momentum, the low and high end of its bin (GeV/c), cross section, + and − error, + and −
    statistical error, + and − systematic error (mb), index into `refs`]; an error the source does not give apart is
    null. `given`: T where the source gives kinetic energy and the momentum is worked out from it. `source`: pdg (the
    PDG's data files), hepdata, or paper (read from the paper's own table). `fit`: the PDG's fit of 2016 to the total
    cross sections above √s = 5 GeV. `targets`: atomic weight, the PDG material and its density (g/cm³) a mean
    free path is worked out for, and for a nucleus the measured rms charge radius (fm) of its most abundant
    `isotope`, which with `glauber` is what the page calculates a cross section on a nucleus from."""
    return Response(json.dumps(appdata.hadron_cross_sections(con), ensure_ascii=False, separators=(",", ":")), media_type="application/json")


@app.get("/api/neutrino-cross-sections/data")
def api_neutrino_cross_sections(con: sqlite3.Connection = Depends(app_db)) -> Response:
    """Neutrino Cross Sections: what the page calculates from, and every measured point it draws. `constants`: the
    Fermi constant, masses, couplings and form-factor parameters (GeV, fm). `deep`: the charged- and neutral-current
    cross sections on an isoscalar nucleon from 50 GeV to 5 × 10¹¹ GeV that Cooper-Sarkar, Mertsch and Sarkar
    calculated (JHEP 08 (2011) 042), for neutrinos and antineutrinos: [energy (GeV), σ CC (cm²), its uncertainty up
    and down (%), σ NC, up, down]. `materials`: what a mean free path is worked out in, with density (g/cm³) and
    atoms. `data`: one set a column of a table of HEPData, with the neutrino `nu`, the `kind` (cc: charged current,
    everything; qe: quasi-elastic; e: elastic off an electron), what one target is (`per`), and `points`: [neutrino
    energy, the low and high end of its bin (GeV), value, + and − error, + and − statistical error, + and −
    systematic error]; an error the source does not give apart is null. The value is a cross section in cm² where
    `given` is sigma, and a cross section divided by the energy, in cm²/GeV, where it is ratio."""
    return Response(json.dumps(appdata.neutrino_cross_sections(con), ensure_ascii=False, separators=(",", ":")), media_type="application/json")


@app.get("/api/stopping-power/materials")
def api_stopping_materials(con: sqlite3.Connection = Depends(app_db)) -> dict:
    """Stopping Power: the particles (mass in MeV, charge) and the materials of the PDG's Atomic and Nuclear
    Properties of Materials. A material: its density (g/cm³), mean excitation energy `i_ev` (eV), Sternheimer's
    density-effect parameters `cbar`, `x0`, `x1`, `a`, `k`, `delta0` at `density_fit` (`cbar` 0: the file has none),
    and `parts`: [Z, atoms in the formula, share of the mass]. `atoms`: Z → [symbol, atomic weight, mean excitation
    energy of the element, its state]."""
    return appdata.stopping_materials(con)


@app.get("/api/stopping-power/muons/{name}")
def api_stopping_muons(name: str, con: sqlite3.Connection = Depends(app_db)) -> dict:
    """Stopping Power: the PDG's muon table of a material (`argon_liquid`), by columns. `t`, `p`: kinetic energy and
    momentum, MeV and MeV/c; `ionization`, `brems`, `pair`, `photonuclear`, `radiative`, `total`, `restricted`:
    MeV cm²/g; `csda`: range in g/cm²; `b`: the table of b(E), `e` in GeV and the four b in 10⁻⁶ cm²/g."""
    if table := appdata.stopping_muons(con, name):
        return table
    raise HTTPException(404, f"No muon table for a material called {name!r}")


@app.get("/api/home/map")
def api_home_map(con: sqlite3.Connection = Depends(app_db), pdg: sqlite3.Connection = Depends(pdg_db)) -> dict:
    """The home page's map: every nuclide with its height above the most bound one of its mass number (MeV) and its
    half-life, the ways of the s-process and of 238U's decay, what fission of 235U makes most of, and the particles by
    mass and lifetime, with the neutrinos' effective masses."""
    return homemap.land(con, pdg)


# ---- pages ----

@app.get("/", response_class=HTMLResponse, include_in_schema=False)
def home(request: Request):
    listed = {folder: {"url": address(folder, prefix(request)), "title": title, "line": line, "data": data} for folder, title, line, data in APPS}
    tour = all((MEDIA / name).exists() for name in TOUR)
    return page(request, "home.html", tour=tour, apps=listed, gallery=GALLERY, places=homemap.places(), map=homemap, materials=len(materials.materials()))


@app.get("/search", response_class=HTMLResponse, include_in_schema=False)
def search(request: Request, q: str = "", n: sqlite3.Connection = Depends(nuclear_db), p: sqlite3.Connection = Depends(pdg_db)):
    return page(request, "search.html", q=q, found=found(q, n, p, prefix(request)))


@app.get("/nuclide/{name}", response_class=HTMLResponse, include_in_schema=False)
def nuclide(request: Request, name: str, con: sqlite3.Connection = Depends(nuclear_db)):
    row = nuclear.find(con, name)
    if row is None:
        return page(request, "missing.html", 404, what=f"a nuclide called “{name}”", q=name)
    canonical = nuclear.slug(row["symbol"], row["a"])
    if name != canonical:
        return RedirectResponse(f"{prefix(request)}/nuclide/{canonical}")
    x = nuclear.nuclide(con, row, prefix(request))
    return page(request, "nuclide.html", x=x, numbers=nuclear.grouped(x["values"]))


@app.get("/particle/{name:path}", response_class=HTMLResponse, include_in_schema=False)
def particle(request: Request, name: str, con: sqlite3.Connection = Depends(pdg_db)):
    pdgid = particles.find(con, name)
    if pdgid is None:
        return page(request, "missing.html", 404, what=f"a particle called “{name}”", q=name)
    if name != pdgid:
        return RedirectResponse(f"{prefix(request)}/particle/{pdgid}")
    x = particles.particle(con, pdgid, prefix(request))
    return page(request, "particle.html", x=x, facts=particles.facts(x["properties"]), listed=scheme.listed(x["decays"]))


@app.get("/element/{name}", response_class=HTMLResponse, include_in_schema=False)
def element(request: Request, name: str):
    e = materials.find_element(name)
    if e is None:
        return page(request, "missing.html", 404, what=f"an element called “{name}”", q=name)
    if name != e["symbol"]:
        return RedirectResponse(f"{prefix(request)}/element/{e['symbol']}")
    x = materials.element(e["z"])
    return page(request, "element.html", x=x | {"links": materials.element_links(x, prefix(request))})


@app.get("/materials", response_class=HTMLResponse, include_in_schema=False)
def all_materials(request: Request):
    return page(request, "materials.html", kinds=materials.everything(), many=len(materials.materials()), liquids=len(materials.LIQUIDS))


@app.get("/material/own", response_class=HTMLResponse, include_in_schema=False)
def own_material(request: Request, made: str = "", density: str = "", state: str = "solid", i: str = "", name: str = ""):
    """A material of the reader's own, all of it in the address; without a recipe, or with one that cannot be read, the
    form to make one."""
    asked = {"made": made[:own.LONGEST], "density": density[:20], "state": state, "i": i[:20], "name": name[:60]}
    if not made.strip():
        return page(request, "own.html", recipe=asked, wrong="")
    try:
        x = materials.own_material(made, density, state, i, name)
    except own.Unreadable as e:
        return page(request, "own.html", 400, recipe=asked, wrong=str(e))
    except own.Busy as e:
        busy = page(request, "own.html", 503, recipe=asked, wrong=str(e))
        busy.headers["Retry-After"] = "5"
        return busy
    return page(request, "material.html", x=x | {"name": x["title"], "links": materials.links(x, prefix(request))}, recipe=x["recipe"])


@app.get("/material/{name}", response_class=HTMLResponse, include_in_schema=False)
def material(request: Request, name: str):
    m = materials.find_material(name)
    if m is None:
        return page(request, "missing.html", 404, what=f"a material called “{name}”", q=name)
    if name != m["name"]:
        return RedirectResponse(f"{prefix(request)}/material/{quote(m['name'])}")
    x = materials.material(name)
    return page(request, "material.html", x=x | {"name": x["title"], "links": materials.links(x, prefix(request))})


TOUR = ("tour-wide.mp4", "tour-tall.mp4")          # the video about the site, kept beside the databases and not in git


@app.get("/media/{name}", include_in_schema=False)
def media(name: str):
    if name not in TOUR or not (MEDIA / name).exists():
        raise HTTPException(404, "no such file")
    return FileResponse(MEDIA / name, headers={"Cache-Control": "public, max-age=3600"})         # answers a player that asks for a part


@app.get("/favicon.ico", include_in_schema=False)
def favicon():
    return FileResponse(HERE / "static" / "icon.svg", media_type="image/svg+xml")


# ---- the apps ----
# Each is served from apps/<folder>/, so the apps' links to each other (../decay-chains/#137Cs) work.

@app.get(f"/{ENGINE}", include_in_schema=False)
@app.get(f"/{ENGINE}/", include_in_schema=False)
def neutron_in_matter(request: Request):
    return RedirectResponse(f"{address(SUCCESSOR, prefix(request))}#s=neutron+2.45")


app.mount(f"/{ENGINE}", Files(directory=APPS_DIR / ENGINE), name=ENGINE)
for folder, *_ in APPS:
    app.mount(f"/{folder}", Files(directory=APPS_DIR / folder, html=True), name=folder)
