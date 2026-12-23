import re
import sqlite3
from functools import lru_cache
from pathlib import Path

from fastapi import Depends, FastAPI, HTTPException, Request
from fastapi.responses import FileResponse, HTMLResponse, RedirectResponse
from fastapi.staticfiles import StaticFiles
from fastapi.templating import Jinja2Templates
from markupsafe import Markup, escape

from . import nuclear, particles
from .apps import APPS, HERE as APPS_DIR, address
from .data import NUCLEAR, PDG, connect

HERE = Path(__file__).parent
app = FastAPI(title="Particle Playground", description="Nuclear data from NNDC (NuDat 3, ENSDF) and particle data from the PDG.")
app.mount("/static", StaticFiles(directory=HERE / "static"), name="static")
templates = Jinja2Templates(directory=HERE / "templates")


def nuclide_html(name: str) -> Markup:
    """137Cs with the mass number raised."""
    m = re.fullmatch(r"(\d+)(.+)", name)
    return Markup(f"<sup>{m.group(1)}</sup>{escape(m.group(2))}") if m else escape(name)


templates.env.filters["nuclide"] = nuclide_html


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


@lru_cache
def about() -> dict:
    """What the footer and the home page say about the data: dates, citation, counts."""
    n, p = connect(NUCLEAR), connect(PDG)
    count = lambda con, sql: con.execute(sql).fetchone()[0]
    version = dict(n.execute("SELECT name, version FROM source"))
    info = dict(p.execute("SELECT name, value FROM pdginfo"))
    out = {
        "nudat": version["nudat"][5:16], "ensdf": version["ensdf"][5:16], "endf": version["endf-decay"],
        "pdg_citation": re.sub(r"<[^>]+>", "", info["citation"]), "pdg_license": info["license"],
        "nuclides": count(n, "SELECT count(*) FROM nuclide"),
        "levels": count(n, "SELECT count(*) FROM ensdf_level l JOIN ensdf_dataset d ON d.id = l.dataset_id WHERE d.kind = 'adopted'"),
        "gammas": count(n, "SELECT count(*) FROM ensdf_gamma"),
        "particles": count(p, "SELECT count(*) FROM pdgid WHERE data_type = 'PART'"),
        "measurements": count(p, "SELECT count(*) FROM pdgmeasurement"),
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


@app.get("/api/gammas")
def api_gammas(energy: float, tolerance: float = 1.0, con: sqlite3.Connection = Depends(nuclear_db)) -> list[dict]:
    """Gamma rays from radioactive decay within the tolerance of an energy, both in keV, strongest first."""
    return nuclear.gammas(con, energy, tolerance)


@app.get("/api/betas")
def api_betas(endpoint: float, tolerance: float = 5.0, con: sqlite3.Connection = Depends(nuclear_db)) -> list[dict]:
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


@app.get("/api/particle/{name:path}")
def api_particle(request: Request, name: str, con: sqlite3.Connection = Depends(pdg_db)) -> dict:
    """A particle by PDG identifier (S010), name (K+) or Monte Carlo number (321)."""
    return particles.particle(con, the_particle(name, con), prefix(request))


@app.get("/api/suggest")
def api_suggest(request: Request, q: str, limit: int = 8,
                n: sqlite3.Connection = Depends(nuclear_db), p: sqlite3.Connection = Depends(pdg_db)) -> list[dict]:
    """What a few typed characters could become, each with the page it leads to: nuclides (cs, 137, cs13),
    particles (K, pi, 321), or an energy in keV. A particle name typed exactly comes first."""
    root = prefix(request)
    found = particles.suggest(p, q, root)
    first = [x for x in found if x.pop("exact")]
    return (first + nuclear.suggest(n, q, root) + [x for x in found if x not in first])[:limit]


@app.get("/api/search")
def api_search(q: str, n: sqlite3.Connection = Depends(nuclear_db), p: sqlite3.Connection = Depends(pdg_db)) -> dict:
    """Nuclides by name or element, gamma rays and beta-minus endpoints by energy, particles by name."""
    return nuclear.search(n, q) | {"particles": particles.search(p, q)}


# ---- pages ----

@app.get("/", response_class=HTMLResponse, include_in_schema=False)
def home(request: Request):
    listed = [(address(folder, prefix(request)), title, line, data) for folder, title, line, data in APPS]
    return page(request, "home.html", apps=listed)


@app.get("/search", response_class=HTMLResponse, include_in_schema=False)
def search(request: Request, q: str = "", n: sqlite3.Connection = Depends(nuclear_db), p: sqlite3.Connection = Depends(pdg_db)):
    found = nuclear.search(n, q) | {"particles": particles.search(p, q)}
    return page(request, "search.html", q=q, found=found)


@app.get("/nuclide/{name}", response_class=HTMLResponse, include_in_schema=False)
def nuclide(request: Request, name: str, con: sqlite3.Connection = Depends(nuclear_db)):
    row = nuclear.find(con, name)
    if row is None:
        return page(request, "missing.html", 404, what=f"a nuclide called “{name}”", q=name)
    canonical = nuclear.slug(row["symbol"], row["a"])
    if name != canonical:
        return RedirectResponse(f"{prefix(request)}/nuclide/{canonical}")
    return page(request, "nuclide.html", x=nuclear.nuclide(con, row, prefix(request)))


@app.get("/particle/{name:path}", response_class=HTMLResponse, include_in_schema=False)
def particle(request: Request, name: str, con: sqlite3.Connection = Depends(pdg_db)):
    pdgid = particles.find(con, name)
    if pdgid is None:
        return page(request, "missing.html", 404, what=f"a particle called “{name}”", q=name)
    if name != pdgid:
        return RedirectResponse(f"{prefix(request)}/particle/{pdgid}")
    return page(request, "particle.html", x=particles.particle(con, pdgid, prefix(request)))


@app.get("/favicon.ico", include_in_schema=False)
def favicon():
    return FileResponse(HERE / "static" / "icon.svg", media_type="image/svg+xml")


# ---- the apps ----
# Each is served from apps/<folder>/, so the apps' links to each other (../decay-chains/#137Cs) work.

for folder, *_ in APPS:
    app.mount(f"/{folder}", StaticFiles(directory=APPS_DIR / folder, html=True), name=folder)
