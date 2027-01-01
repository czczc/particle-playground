"""What the pages and the API read from the PDG's file."""
import re
import sqlite3

from . import apps, fmt, kinematics, mixing, scheme
from .data import EDITION

KIND = {"G": "gauge or Higgs boson", "L": "lepton", "Q": "quark", "M": "meson", "B": "baryon"}
# What people call the particles that the PDG names by a symbol: (entry, symbol, the name shown, other names)
NAMES = [
    ("S017", "n", "neutron", "antineutron"), ("S016", "p", "proton", "antiproton"), ("S003", "e", "electron", "positron"), ("S004", "μ", "muon"), ("S035", "τ", "tau lepton", "tauon"),
    ("S001", "νe", "electron neutrino", "neutrino", "antineutrino"), ("S002", "νμ", "muon neutrino", "neutrino", "antineutrino"), ("S036", "ντ", "tau neutrino", "neutrino", "antineutrino"),
    ("S000", "γ", "photon"), ("G021", "g", "gluon"), ("S043", "W", "W boson"), ("S044", "Z", "Z boson"), ("S126", "H", "Higgs boson", "Higgs"), ("G033", "", "graviton"), ("S029", "A⁰", "axion"),
    ("S008", "π±", "charged pion", "pion"), ("S009", "π⁰", "neutral pion", "pion"),
    ("S010", "K±", "charged kaon", "kaon"), ("S011", "K⁰", "neutral kaon", "kaon"), ("S012", "K⁰S", "K-short", "kaon"), ("S013", "K⁰L", "K-long", "kaon"),
    ("Q002", "u", "up quark"), ("Q001", "d", "down quark"), ("Q003", "s", "strange quark"), ("Q004", "c", "charm quark"), ("Q005", "b", "bottom quark", "beauty quark"), ("Q007", "t", "top quark"),
    ("S031", "D±", "charged D meson", "D meson"), ("S032", "D⁰", "neutral D meson", "D meson"), ("S041", "B±", "charged B meson", "B meson"), ("S042", "B⁰", "neutral B meson", "B meson"),
]
CALLED = {pdgid: name for pdgid, _, name, *_ in NAMES}
TREE = """WITH RECURSIVE tree(id) AS (SELECT id FROM pdgid WHERE pdgid = ?
          UNION ALL SELECT c.id FROM pdgid c JOIN tree ON c.parent_id = tree.id)"""


def named(q: str) -> list[tuple[bool, str, str, str]]:
    """Particles by what people call them: [the whole name was asked for, entry, symbol, name shown]. Each word asked for
    begins a word of one name (charged and neutral only in full). Whole names come first, then names that begin with the text. From three letters on."""
    asked = re.findall(r"[a-z]+", q.lower())
    if not re.fullmatch(r"[A-Za-z][A-Za-z -]*", q.strip()) or len("".join(asked)) < 3:
        return []
    out = []
    for pdgid, symbol, *names in NAMES:
        ranks = []
        for name in names:
            words = re.findall(r"[a-z]+", name.lower())
            if all(any((w == a if w in ("charged", "neutral") else w.startswith(a)) or a == w + "s" for w in words) for a in asked):
                whole = len(asked) == len(words) and all(a in (w, w + "s") for a, w in zip(asked, words))
                ranks.append(0 if whole else 1 if words[0].startswith(asked[0]) else 2)
        if ranks:
            out.append((min(ranks), pdgid, symbol, names[0]))
    return [(rank == 0, *rest) for rank, *rest in sorted(out, key=lambda x: x[0])]


def find(con: sqlite3.Connection, text: str) -> str | None:
    """The PDG identifier of a particle entry from the identifier (S010), a name (K+, kaon), or a Monte Carlo number (321)."""
    t = text.strip()
    if row := con.execute("SELECT pdgid FROM pdgid WHERE pdgid = ? AND data_type = 'PART'", (t.upper(),)).fetchone():
        return row["pdgid"]
    if row := con.execute("SELECT pdgid FROM pdgparticle WHERE name = ?", (t,)).fetchone():
        return row["pdgid"]
    if t.lstrip("-").isdigit() and (row := con.execute("SELECT pdgid FROM pdgparticle WHERE mcid = ?", (int(t),)).fetchone()):
        return row["pdgid"]
    return next((pdgid for whole, pdgid, *_ in named(t) if whole), None)


def shown(d: sqlite3.Row) -> str:
    return fmt.pdg(d["display_value_text"], d["display_power_of_ten"], d["display_in_percent"], d["unit_text"])


def fraction(r: sqlite3.Row) -> dict:
    """A mode's branching fraction as a number: `fraction`, None where the PDG prints none; `limit` says it is an upper
    limit. A range, which the file has in words only (0.40 to 0.60, 7--12), is `range`."""
    ends = None
    if r["limit_type"] == "R" and (m := re.match(r"\(?([\d.]+)(?: to |--)([\d.]+)", r["display_value_text"] or "")):
        scale = 10.0 ** r["display_power_of_ten"]
        ends = [float(m[1]) * scale, float(m[2]) * scale]
    known = r["value"] is not None and r["value"] > 0 and r["limit_type"] in (None, "U")
    return {"fraction": r["value"] if known else None, "limit": r["limit_type"] == "U", "range": ends}


HBAR = 6.582119569e-22                 # MeV s
MEV = {"eV": 1e-6, "keV": 1e-3, "MeV": 1.0, "GeV": 1e3}
MASS_OF = {"S012": "S011", "S013": "S011"}          # K0S and K0L have no mass of their own in the Review: the K0's


def motion(rows: list[sqlite3.Row], pdgid: str, kind: str) -> dict | None:
    """What a particle's momentum, energy and decay length are worked out from: `mass` (MeV) and `life` (s), its mean life
    or ħ over its width (`by` says which), None without either. None for one without a measured mass, and for the quarks
    that are never free."""
    if kind == "Q" and pdgid != "Q007":
        return None
    first = lambda t, units: next((r["value"] * units[r["unit_text"]] for r in rows if r["data_type"] == t and r["in_summary_table"] and r["value"]
                                   and r["limit_type"] in (None, "R") and r["unit_text"] in units), None)
    mass, life, width = first("M", MEV), first("T", {"s": 1.0}), first("G", MEV)
    if mass is None:
        return None
    return {"mass": mass, "life": life or (HBAR / width if width else None), "by": "life" if life else "width" if width else None, "mass_of": None}


def particle(con: sqlite3.Connection, pdgid: str, root: str = "") -> dict:
    entry = con.execute("SELECT * FROM pdgid WHERE pdgid = ?", (pdgid,)).fetchone()
    states = con.execute("SELECT * FROM pdgparticle WHERE pdgid = ? ORDER BY id", (pdgid,)).fetchall()
    first = states[0] if states else None
    # the 2026 value of each quantity under this entry: the Summary Table's where there is one
    values = lambda of: con.execute(
        TREE + """SELECT i.pdgid, i.description, i.data_type, d.display_value_text, d.display_power_of_ten,
                         d.display_in_percent, d.unit_text, d.in_summary_table, d.value, d.limit_type
                  FROM tree JOIN pdgid i ON i.id = tree.id
                  LEFT JOIN pdgdata d ON d.id = (SELECT id FROM pdgdata WHERE pdgid_id = i.id AND +edition = ?     -- +: use the index on pdgid_id
                                                 ORDER BY in_summary_table DESC, sort LIMIT 1)
                  WHERE i.data_type != 'PART' ORDER BY i.sort""",
        (of, EDITION),
    ).fetchall()
    rows = values(pdgid)
    moving = motion(rows, pdgid, entry["flags"])
    if moving is None and (other := MASS_OF.get(pdgid)):
        moving = motion([*(r for r in values(other) if r["data_type"] == "M"), *(r for r in rows if r["data_type"] == "T")], pdgid, entry["flags"])
        moving["mass_of"] = fmt.pdg_name(con.execute("SELECT description FROM pdgid WHERE pdgid = ?", (other,)).fetchone()[0])
    properties, decays = [], []
    for r in rows:
        item = {"pdgid": r["pdgid"], "description": fmt.pdg_name(r["description"]),
                "value": shown(r) if r["display_value_text"] is not None else ""}
        if r["data_type"].startswith("BF"):
            decays.append(item | fraction(r) | {"indent": int(r["data_type"][3:] or 0), "inclusive": r["data_type"].startswith("BFI")})
        elif r["in_summary_table"]:
            properties.append(item | {"type": r["data_type"]})
    mass = next((r["pdgid"] for r in rows if r["data_type"] == "M"), None)
    mcid = next((abs(s["mcid"]) for s in states if s["mcid"] is not None), None)
    measurements = con.execute(
        TREE + "SELECT count(*) FROM pdgmeasurement m JOIN tree ON m.pdgid_id = tree.id", (pdgid,)
    ).fetchone()[0]
    return {
        "pdgid": pdgid, "name": fmt.pdg_name(entry["description"]), "kind": KIND.get(entry["flags"], ""),
        "states": [{"name": s["name"], "mcid": s["mcid"], "charge": s["charge"]} for s in states],
        "quantum_numbers": {k: first["quantum_" + k.lower()] for k in "IGJPC" if first and first["quantum_" + k.lower()]},
        "properties": properties, "decays": decays, "drawn": scheme.modes(decays), "n_measurements": measurements, "motion": moving, "mixing": mixing.of(con, pdgid),
        "links": {
            "Particle Pins": f"{apps.address('particle-pins', root)}#p={pdgid}" if mass else None,
            "PDG History": f"{apps.address('pdg-history', root)}#q={mass}" if mass else None,
            "Particle Garden": f"{apps.address('particle-flora', root)}#{mcid}" if mcid else None,
            "Kinematics": f"{apps.address('kinematics', root)}#b={mcid}" if mcid in kinematics.decaying() else None,
            "pdgLive": f"https://pdglive.lbl.gov/view/{pdgid}",
            "Double Beta Decay": f"{apps.address('double-beta', root)}#v=mass" if pdgid in ("S001", "S002", "S036") else None,
            "NuGlass": apps.NUGLASS if pdgid in ("S001", "S002", "S036") else None,
        },
    }


def facts(properties: list[dict]) -> list[tuple[str, str]]:
    """Mass, mean life and width from the Summary Table values, as the head of a page has them: the first of each kind,
    for a mass the first in electronvolts where there is one."""
    out = []
    for kind, label in (("M", "Mass"), ("T", "Mean life"), ("G", "Width")):
        found = [p["value"] for p in properties if p["type"] == kind]
        if found:
            out.append((label, next((v for v in found if v.endswith("eV")), found[0])))
    return out


def search(con: sqlite3.Connection, q: str, limit: int = 40) -> list[dict]:
    """Particle entries whose name contains the text, the exact name first, after those people call so (`called`)."""
    q = q.strip()
    if not q:
        return []
    like = "%" + q.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%"
    rows = con.execute(
        """SELECT i.pdgid, i.description, group_concat(p.name, ', ') AS names,
                  min(CASE WHEN p.name = ? THEN 0 WHEN p.name LIKE ? ESCAPE '\\' THEN 1 ELSE 2 END) AS rank
           FROM pdgparticle p JOIN pdgid i ON i.pdgid = p.pdgid
           WHERE p.name LIKE ? ESCAPE '\\' OR i.description LIKE ? ESCAPE '\\' OR CAST(p.mcid AS TEXT) = ?
           GROUP BY i.pdgid ORDER BY rank, i.sort LIMIT ?""",
        (q, like[1:], like, like, q, limit),
    )
    out = {r["pdgid"]: r for r in rows}
    ours = [pdgid for _, pdgid, *_ in named(q)]
    for pdgid in ours:
        out[pdgid] = con.execute("SELECT i.pdgid, i.description, (SELECT group_concat(name, ', ') FROM pdgparticle WHERE pdgid = i.pdgid) AS names FROM pdgid i WHERE i.pdgid = ?", (pdgid,)).fetchone()
    return [{"pdgid": k, "name": fmt.pdg_name(out[k]["description"]), "states": out[k]["names"], "called": CALLED.get(k, "")} for k in [*ours, *(k for k in out if k not in ours)]]


def suggest(con: sqlite3.Connection, q: str, root: str = "", limit: int = 4) -> list[dict]:
    """Particle entries one of whose names begins with the text, or whose identifier or Monte Carlo number it is.
    A name typed exactly comes first and is marked `exact`, and so are the particles people call by the text (muon)."""
    q = q.strip()
    if not q:
        return []
    begins = q.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%"
    rows = con.execute(
        """SELECT i.pdgid, i.description, min(CASE WHEN p.name = ? THEN 0 WHEN lower(p.name) = lower(?) THEN 1 ELSE 2 END) AS rank
           FROM pdgparticle p JOIN pdgid i ON i.pdgid = p.pdgid
           WHERE p.name LIKE ? ESCAPE '\\' OR i.pdgid = ? OR CAST(p.mcid AS TEXT) = ?
           GROUP BY i.pdgid ORDER BY rank, i.sort LIMIT ?""",
        (q, q, begins, q.upper(), q, limit),
    )
    ours = {pdgid: {"kind": "particle", "label": name[0].upper() + name[1:], "note": f"particle {symbol}".strip(), "url": f"{root}/particle/{pdgid}", "exact": True}
            for _, pdgid, symbol, name in named(q)[:6]}                       # six: the quarks
    return [*ours.values(), *({"kind": "particle", "label": fmt.pdg_name(r["description"]), "note": "particle", "url": f"{root}/particle/{r['pdgid']}",
                               "exact": r["rank"] == 0} for r in rows if r["pdgid"] not in ours)]
