"""The Lib81 loader on a small table written here in the format's own layout, so it runs without the 22 GB of
archives. Needs numpy, as the loader does."""
import json
import math
import sqlite3
import struct

import pytest

pytest.importorskip("numpy")

from playground.build import lib81     # noqa: E402

N = 41
written = lambda values: [float(f"{v:.11E}") for v in values]              # a table gives twelve figures
ENERGY = written(1e-11 * 10 ** (k * 0.3) for k in range(N))                # MeV: 1e-11 to 1e1
CAPTURE = written(2.0 * math.sqrt(2.53e-8 / e) for e in ENERGY)            # 1/v: a straight line in log-log
ELASTIC = written(5.0 + 400.0 * math.exp(-((k - 20) / 1.5) ** 2) for k in range(N))         # flat, with one resonance
LEVEL = [0.0, 0.3, 0.5]                                                    # (n,n') to the first level, from the 39th energy


def table() -> str:
    """An ACE table of type 1: two reactions, 102 over the whole grid and 51 over the last three energies."""
    total = [c + e + (LEVEL[k - 38] if k >= 38 else 0.0) for k, (c, e) in enumerate(zip(CAPTURE, ELASTIC))]
    xss = ENERGY + total + CAPTURE + ELASTIC + [0.0] * N                    # the five columns of the main block
    jxs = [0] * 32
    jxs[0] = 1
    for slot, block in ((2, [102, 51]), (3, [6.5, -1.2]), (4, [0, 1]), (5, [1, N + 3])):       # MT, Q, neutrons out, where each curve starts
        jxs[slot] = len(xss) + 1
        xss += block
    jxs[6] = len(xss) + 1
    xss += [1, N] + CAPTURE + [39, 3] + LEVEL                               # per curve: its first energy, how many, the values
    nxs = [len(xss), 18040, N, 2, 1] + [0] * 11
    head = f"{'18040.10c':>10}{39.6191:12.6f}{2.53e-08:12.4E}   10/10/24\n" + "Ar40 made here for the test".ljust(70) + "mat1837\n" + "\n" * 4
    ints = "".join("".join(f"{v:9d}" for v in (nxs + jxs)[i:i + 8]) + "\n" for i in range(0, 48, 8))
    return head + ints + "".join("".join(f"{v:20.11E}" for v in xss[i:i + 4]) + "\n" for i in range(0, len(xss), 4))


@pytest.fixture
def con(tmp_path):
    (tmp_path / "18040.10c").write_text(table())
    (tmp_path / "sources.json").write_text(json.dumps({
        "Lib81.tgz": {"url": "https://example.org/Lib81.tgz", "released": "2025-09-11", "sha256": "aa", "kept": ["18040.10c"]},
        "Pt-Ta-Lib81.tar.gz": {"url": "https://example.org/Pt-Ta-Lib81.tar.gz", "released": "2026-06-15", "sha256": "bb", "kept": []}}))
    con = sqlite3.connect(":memory:")
    con.row_factory = sqlite3.Row
    con.execute("CREATE TABLE source (name TEXT PRIMARY KEY, url TEXT, version TEXT, sha256 TEXT)")
    lib81.load(con, tmp_path)
    return con


def curve(con, mt):
    r = con.execute("SELECT * FROM lib81_reaction WHERE mt = ?", (mt,)).fetchone()
    n = r["points"]
    return r, struct.unpack(f"<{n}d", r["energy"]), struct.unpack(f"<{n}d", r["sigma"])


def test_the_table_and_its_reactions_are_loaded_in_its_own_numbers(con):
    t = con.execute("SELECT * FROM lib81_table").fetchone()
    assert tuple(t) == (1, "18040.10c", "Lib81.tgz", "18040.10c", 18040, 0, 39.6191, 2.53e-08, "10/10/24", N)
    assert [tuple(r) for r in con.execute("SELECT name, version FROM source ORDER BY name")] == [("lib81", "2025-09-11"), ("lib81-erratum", "2026-06-15")]
    # the three columns every table has, its two reactions, and the inelastic sum the table does not give
    assert [(r["mt"], r["q"], r["summed"]) for r in con.execute("SELECT * FROM lib81_reaction ORDER BY mt")] == [
        (1, None, 0), (2, None, 0), (4, None, 1), (51, -1.2, 0), (101, None, 0), (102, 6.5, 0)]


def test_a_straight_line_in_log_log_keeps_its_two_ends(con):
    r, energy, sigma = curve(con, 102)
    assert (energy, r["points"]) == ((1e-11, ENERGY[-1]), 2) and sigma == (CAPTURE[0], CAPTURE[-1])
    k = max(i for i in range(N) if ENERGY[i] <= 2.53e-8)                    # at 0.0253 eV: on the straight line between the table's two points
    share = (2.53e-8 - ENERGY[k]) / (ENERGY[k + 1] - ENERGY[k])
    assert r["thermal"] == pytest.approx(CAPTURE[k] + share * (CAPTURE[k + 1] - CAPTURE[k]), rel=1e-12)


def test_a_resonance_keeps_the_points_it_needs_and_no_point_left_out_is_more_than_1_percent_off(con):
    r, energy, sigma = curve(con, 2)
    assert 2 < r["points"] < N and set(zip(energy, sigma)) <= set(zip(ENERGY, ELASTIC))        # the table's own numbers
    for e, s in zip(ENERGY, ELASTIC):
        k = max(i for i in range(len(energy) - 1) if energy[i] <= e)
        line = math.log(sigma[k]) + (math.log(sigma[k + 1]) - math.log(sigma[k])) * (math.log(e) - math.log(energy[k])) / (math.log(energy[k + 1]) - math.log(energy[k]))
        assert abs(line - math.log(s)) <= math.log(1.01) + 1e-12, e


def test_a_reaction_starts_where_the_table_starts_it(con):
    r, energy, sigma = curve(con, 51)
    assert (energy, sigma, r["thermal"]) == (tuple(ENERGY[38:]), (0.0, 0.3, 0.5), None)
    summed, energy4, sigma4 = curve(con, 4)                                 # the only level: the sum is that level
    assert (energy4, sigma4, summed["q"]) == (energy, sigma, None)
