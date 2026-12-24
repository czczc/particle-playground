"""The apps: what the site hands each one against the databases, and each app's own checks.

An app's data is checked here, in Python, against the database it was built from. An app's calculations
are JavaScript that runs in the browser, so their checks are JavaScript too (apps/<name>/tools/check.mjs):
each is run here with node, and has to end without a failure. Where a page asks the site's API for data, so
does its check: a site is started for them on a port of its own. A test is skipped where its app's bundle has
not been built, and the JavaScript checks where node is not installed. A Neutron in Matter's check is a
simulation that takes most of a minute, so it is left out here: `node tools/check.mjs` in its folder runs it.
"""
import collections
import json
import math
import os
import re
import shutil
import socket
import subprocess
import sys
import time
import urllib.request
from pathlib import Path

import pytest

from playground.data import APPDATA, NUCLEAR, PDG, connect

APPS = Path(__file__).resolve().parent.parent / "apps"
NODE = shutil.which("node")
SLOW = {"neutron-in-matter": "takes most of a minute; run node tools/check.mjs in its folder"}
NO_BUNDLE = {"particle-pins", "chart-of-nuclides", "decay-chains", "capture-skyline", "particle-flora", "pdg-history", "pdg-playbill", "reactor-antineutrinos"}          # all of their data is asked of the API
CHECKS = [pytest.param(name, marks=pytest.mark.skip(reason=SLOW[name])) if name in SLOW else name
          for name in sorted(p.parent.parent.name for p in APPS.glob("*/tools/check.mjs"))]


def asked(path: str) -> dict:
    """What the API answers an app, or skip the test where apps.sqlite has not been built."""
    if not APPDATA.exists():
        pytest.skip("data/apps.sqlite not built")
    from fastapi.testclient import TestClient
    from playground.app import app
    return TestClient(app).get(path).json()


def bundle(app: str, file: str = "data.js") -> dict:
    """The object a data bundle assigns, or skip the test where the bundle has not been built."""
    path = APPS / app / file
    if not path.exists():
        pytest.skip(f"{app}/{file} not built")
    text = path.read_text()
    start = re.search(r"^(?:window|globalThis)\.\w+\s*=\s*", text, re.M).end()       # past the comments above it
    return json.loads(text[start:text.rindex("}") + 1])


# ---- the calculations: each app's JavaScript checks ----

@pytest.fixture(scope="session")
def site():
    """The address of this site, running for as long as the tests do."""
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        port = s.getsockname()[1]
    address = f"http://127.0.0.1:{port}"
    server = subprocess.Popen([sys.executable, "-m", "uvicorn", "playground.app:app", "--port", str(port), "--log-level", "warning"],
                              cwd=APPS.parent)
    try:
        for _ in range(100):
            try:
                urllib.request.urlopen(address + "/health").close()
                break
            except OSError:
                time.sleep(0.1)
        yield address
    finally:
        server.terminate()
        server.wait()


@pytest.mark.skipif(NODE is None, reason="node is not installed")
@pytest.mark.parametrize("app", CHECKS)
def test_the_apps_own_checks_of_its_calculations(app, site):
    if not (APPDATA.exists() if app in NO_BUNDLE else (APPS / app / "data.js").exists() or (APPS / app / "data").is_dir()):
        pytest.skip(f"{app}: its data is not built")
    run = subprocess.run([NODE, "tools/check.mjs"], cwd=APPS / app, capture_output=True, text=True, timeout=600,
                         env=os.environ | {"PLAYGROUND": site})
    report = run.stdout + run.stderr
    assert run.returncode == 0 and "FAIL" not in report, report[-4000:]
    if app == "particle-flora":           # this one prints what it found and leaves the verdict to its reader
        assert "daughters without a name: 0" in report and "read back; wrong: none" in report, report[-4000:]


# ---- the data: Decay Chains and the Chart of Nuclides against NuDat in the database ----

def ground_states(con) -> dict:
    """{(z, n): the level NuDat's chart shows for the nuclide}: the first at zero energy, or else the first."""
    out = {}
    for r in con.execute("SELECT k.z, k.n, l.* FROM level l JOIN nuclide k ON k.id = l.nuclide_id ORDER BY l.nuclide_id, l.energy != 0, l.idx"):
        out.setdefault((r["z"], r["n"]), r)
    return out


@pytest.mark.skipif(not NUCLEAR.exists(), reason="data/ not built")
def test_decay_chains_has_every_decay_mode_of_nudat():
    rows = {(r[0], r[1]): r for r in asked("/api/decay-chains/nuclides")["nuc"]}
    con = connect(NUCLEAR)
    assert len(rows) == con.execute("SELECT count(*) FROM nuclide").fetchone()[0] == 3614
    modes = collections.defaultdict(list)
    for m in con.execute("SELECT level_id, mode, value FROM decay_mode WHERE observed ORDER BY level_id, idx"):
        modes[m["level_id"]].append((m["mode"], m["value"]))
    ground = ground_states(con)
    compared = 0
    for zn, row in rows.items():
        want = modes[ground[zn]["id"]] if zn in ground else []
        packed = [(m[0], m[1]) for m in row[5]]
        assert len(packed) == len(want) and all(m in packed for m in want), (zn, packed, want)
        compared += len(want)
    assert compared == 4244


@pytest.mark.skipif(not NUCLEAR.exists(), reason="data/ not built")
def test_chart_of_nuclides_has_nudats_numbers():
    """Half-life, mass excess and eight columns of every nuclide, as the chart's check compared them with NuDat's file."""
    chart = asked("/api/chart-of-nuclides/chart")
    count = len(chart["cols"]["z"])
    column = lambda key: (lambda c: [math.nan if c[i] is None else c[i] for i in range(count)] if isinstance(c, list)
                          else [c.get(str(i), math.nan) for i in range(count)])(chart["cols"][key])
    index = {zn: i for i, zn in enumerate(zip(chart["cols"]["z"], chart["cols"]["n"]))}
    lt, me = column("lt"), column("me")
    pairs = {"qb": "qValues.betaMinus", "qec": "qValues.electronCapture", "qa": "qValues.alpha",
             "sn": "separationEnergies.neutronSeparationEnergy", "s2n": "separationEnergies.twoNeutronSeparationEnergy",
             "bea": "bindingEnergy", "e2": "excitedStateEnergies.firstTwoPlusEnergy", "fy235": "fissionYields.FY235U"}
    cols = {k: column(k) for k in pairs}
    con = connect(NUCLEAR)
    ground = ground_states(con)
    values = {(r["z"], r["n"], r["quantity"]): r["value"] for r in con.execute(
        "SELECT k.z, k.n, v.quantity, v.value FROM nuclide_value v JOIN nuclide k ON k.id = v.nuclide_id")}
    compared = 0
    for r in con.execute("SELECT z, n FROM nuclide"):
        zn = (r["z"], r["n"])
        i, g = index[zn], ground.get(zn)
        if g and g["half_life_s"] is not None:
            compared += 1
            assert math.isclose(10 ** lt[i], g["half_life_s"], rel_tol=1e-5), zn
        if g and g["stable"]:
            compared += 1
            assert lt[i] == 99, zn
        if g and g["mass_excess"] is not None:
            compared += 1
            assert abs(me[i] - g["mass_excess"]) <= 1e-3, zn
        for key, quantity in pairs.items():
            want = values.get((*zn, quantity))
            if want is None:
                assert math.isnan(cols[key][i]), (zn, key)
            else:
                compared += 1
                assert abs(cols[key][i] - want) <= abs(want) * 1e-6 + 1e-9, (zn, key)
    assert (count, len(index), compared) == (3614, 3614, 28431)


# ---- the data: Particle Pins and Who Measured the Book against the PDG's file ----

@pytest.mark.skipif(not PDG.exists(), reason="PDG file not in data/")
def test_particle_pins_has_every_mass_width_and_spin_of_the_pdg():
    """Every packed mass, width and lifetime against its own row in the file, and every spin."""
    pins = asked("/api/particle-pins/pins")["p"]
    db = connect(PDG)
    unit = {"eV": 1e-6, "keV": 1e-3, "MeV": 1, "GeV": 1e3, "s": 1, "yr": 3.15576e7, "years": 3.15576e7}
    numbers = from_text = 0
    for p in pins:
        spin = db.execute("SELECT quantum_j FROM pdgparticle WHERE pdgid = ?", (p["i"],)).fetchone()[0]
        assert (spin or None) == p.get("J"), p["n"]
        for o in (p["m"], p.get("w")):
            if not o:
                continue
            rows = db.execute("SELECT value, unit_text, value_text FROM pdgdata WHERE pdgid = ? AND edition = '2026' "
                              "ORDER BY in_summary_table DESC, sort", (o["id"],)).fetchall()
            numbers += 1
            if any(v is not None and abs(v * unit[u] - o["v"]) <= 1e-9 * abs(o["v"]) for v, u, _ in rows if u in unit):
                continue
            from_text += 1                # a range or an estimate: the number is read from the printed text
            printed = str(o["v"] / unit[o["u"]]).rstrip("0").rstrip(".")
            assert (o.get("q") == "R" and o["a"] <= o["v"] <= o["b"]) or printed in " ".join(r[2] for r in rows), (p["n"], o)
    assert (len(pins), numbers, from_text) == (397, 757, 69)


@pytest.mark.skipif(not PDG.exists(), reason="PDG file not in data/")
def test_who_measured_the_book_recounted_from_the_pdg():
    """The playbill's numbers counted again straight from the PDG's file, without the page's engine."""
    bill = asked("/api/pdg-playbill/bill")
    db = connect(PDG)
    one = lambda sql: db.execute(sql).fetchone()[0]
    total = one("SELECT count(*) FROM pdgmeasurement")
    coded = one("SELECT count(*) FROM pdgmeasurement WHERE technique <> ''")
    codes = one("SELECT count(DISTINCT technique) FROM pdgmeasurement WHERE technique <> ''")
    assert (bill["total"], bill["coded"], bill["codes"]) == (total, coded, codes)

    # per code and year: measurements, those used in an average or fit (by their first-choice value column), papers
    used = collections.defaultdict(list)
    for mid, col, in_average, in_fit, value in db.execute(
            "SELECT pdgmeasurement_id, column_name, used_in_average, used_in_fit, value FROM pdgmeasurement_values ORDER BY pdgmeasurement_id, sort"):
        used[mid].append((col, bool(in_average) or bool(in_fit), value))

    def main_used(mid):
        vs = used.get(mid, [])
        m = next((x for x in vs if x[0] == "VALUE"), None) or next((x for x in vs if x[2] is not None), None) or (vs[0] if vs else None)
        return bool(m and m[1])

    count, count_used, papers = collections.Counter(), collections.Counter(), collections.defaultdict(set)
    for mid, code, year, document in db.execute(
            "SELECT m.id, m.technique, r.publication_year, r.document_id FROM pdgmeasurement m "
            "JOIN pdgreference r ON r.id = m.pdgreference_id WHERE m.technique <> ''"):
        count[code, year] += 1
        papers[code].add(document.strip())
        if main_used(mid):
            count_used[code, year] += 1
    mine = {(a[0], r[0]): (r[1], r[2]) for a in bill["acts"] for r in a[8]}
    off = {o[0]: o[2] for o in bill["off"]}
    on = {k: v for k, v in count.items() if k[0] not in off}
    assert set(mine) == set(on) and all(mine[k] == (count[k], count_used[k]) for k in on)      # every code on the bills, every year
    per_code = collections.Counter()
    for (code, _), n in count.items():
        per_code[code] += n
    assert all(per_code[c] == n for c, n in off.items())                                        # the codes left off
    assert (bill["offMeas"], bill["shown"], len(bill["acts"]) + len(off)) == (sum(off.values()), coded - sum(off.values()), codes)
    assert all(a[5] == len(papers[a[0]]) for a in bill["acts"])                                 # papers per code
    assert all(a[3] == sum(r[1] for r in a[8]) and a[4] == sum(r[2] for r in a[8]) for a in bill["acts"])

    # the key to the codes
    key = set()
    for line in (APPS / "pdg-playbill" / "tools" / "technique.txt").read_text().splitlines():
        if len(line) > 8 and line[0] == " " and line[1] not in " -" and not line.startswith(" CODE"):
            key.add(line.split()[0])
    assert bill["keyed"] == sum(1 for a in bill["acts"] if a[0] in key) and all((a[1] != "") == (a[0] in key) for a in bill["acts"])
    assert bill["keyedMeas"] == sum(a[3] for a in bill["acts"] if a[0] in key)

    # the holdings add up: every traced value is held exactly once
    book = bill["book"]
    held = sum(a[6] for a in bill["acts"]) + book["uncoded"] + book["off"]
    assert abs(held - book["traced"]) < 0.6
    assert book["traced"] == book["single"] + book["several"] and book["values"] == book["traced"] + book["untraced"]
    assert sum(a[7] for a in bill["acts"]) <= book["single"]
    assert abs(sum(y[1] for y in book["byYear"]) - book["onBill"]) < 0.6 and book["byYear"][0][0] <= book["median"] <= book["byYear"][-1][0]

    # one holding by hand: the neutron lifetime, eight measurements, weight 1 / error squared, all with counters
    rows = db.execute("""SELECT m.technique, v.error_positive, v.error_negative FROM pdgmeasurement m
                         JOIN pdgmeasurement_values v ON v.pdgmeasurement_id = m.id
                         WHERE m.pdgid = 'S017T' AND v.used_in_average = 1""").fetchall()
    weights = [1 / ((r[1] + r[2]) / 2) ** 2 for r in rows]
    assert len(rows) == 8 and {r[0] for r in rows} == {"CNTR"} and 0.5 < max(weights) / sum(weights) < 0.9

    # a field recounted from the tree of identifiers: neutrino physics is five sections of the Review
    parent = dict(db.execute("SELECT pdgid, parent_pdgid FROM pdgid"))

    def root(pdgid):
        while parent.get(pdgid):
            pdgid = parent[pdgid]
        return pdgid

    neutrinos = collections.Counter()
    for pdgid, code in db.execute("SELECT pdgid, technique FROM pdgmeasurement WHERE technique <> ''"):
        if code not in off and root(pdgid) in {"S066", "S007", "S076", "S067", "S077"}:
            neutrinos[code] += 1
    mine = {a[0]: sum(r[2] for r in a[11] if r[0] == 0) for a in bill["acts"]}
    assert bill["fields"][0][0] == "neutrinos" and all(mine[c] == n for c, n in neutrinos.items()) and sum(mine.values()) == sum(neutrinos.values())
