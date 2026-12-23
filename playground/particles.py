"""What the pages and the API read from the PDG's file."""
import sqlite3

from . import apps, fmt

EDITION = "2026"
KIND = {"G": "gauge or Higgs boson", "L": "lepton", "Q": "quark", "M": "meson", "B": "baryon"}
TREE = """WITH RECURSIVE tree(id) AS (SELECT id FROM pdgid WHERE pdgid = ?
          UNION ALL SELECT c.id FROM pdgid c JOIN tree ON c.parent_id = tree.id)"""


def find(con: sqlite3.Connection, text: str) -> str | None:
    """The PDG identifier of a particle entry from the identifier (S010), a name (K+), or a Monte Carlo number (321)."""
    t = text.strip()
    if row := con.execute("SELECT pdgid FROM pdgid WHERE pdgid = ? AND data_type = 'PART'", (t.upper(),)).fetchone():
        return row["pdgid"]
    if row := con.execute("SELECT pdgid FROM pdgparticle WHERE name = ?", (t,)).fetchone():
        return row["pdgid"]
    if t.lstrip("-").isdigit() and (row := con.execute("SELECT pdgid FROM pdgparticle WHERE mcid = ?", (int(t),)).fetchone()):
        return row["pdgid"]
    return None


def shown(d: sqlite3.Row) -> str:
    return fmt.pdg(d["display_value_text"], d["display_power_of_ten"], d["display_in_percent"], d["unit_text"])


def particle(con: sqlite3.Connection, pdgid: str, root: str = "") -> dict:
    entry = con.execute("SELECT * FROM pdgid WHERE pdgid = ?", (pdgid,)).fetchone()
    states = con.execute("SELECT * FROM pdgparticle WHERE pdgid = ? ORDER BY id", (pdgid,)).fetchall()
    first = states[0] if states else None
    # the 2026 value of each quantity under this entry: the Summary Table's where there is one
    rows = con.execute(
        TREE + """SELECT i.pdgid, i.description, i.data_type, d.display_value_text, d.display_power_of_ten,
                         d.display_in_percent, d.unit_text, d.in_summary_table
                  FROM tree JOIN pdgid i ON i.id = tree.id
                  LEFT JOIN pdgdata d ON d.id = (SELECT id FROM pdgdata WHERE pdgid_id = i.id AND +edition = ?     -- +: use the index on pdgid_id
                                                 ORDER BY in_summary_table DESC, sort LIMIT 1)
                  WHERE i.data_type != 'PART' ORDER BY i.sort""",
        (pdgid, EDITION),
    ).fetchall()
    properties, decays = [], []
    for r in rows:
        item = {"pdgid": r["pdgid"], "description": fmt.pdg_name(r["description"]),
                "value": shown(r) if r["display_value_text"] is not None else ""}
        if r["data_type"].startswith("BF"):
            decays.append(item | {"indent": int(r["data_type"][3:] or 0), "inclusive": r["data_type"].startswith("BFI")})
        elif r["in_summary_table"]:
            properties.append(item)
    mass = next((r["pdgid"] for r in rows if r["data_type"] == "M"), None)
    mcid = next((abs(s["mcid"]) for s in states if s["mcid"] is not None), None)
    measurements = con.execute(
        TREE + "SELECT count(*) FROM pdgmeasurement m JOIN tree ON m.pdgid_id = tree.id", (pdgid,)
    ).fetchone()[0]
    return {
        "pdgid": pdgid, "name": fmt.pdg_name(entry["description"]), "kind": KIND.get(entry["flags"], ""),
        "states": [{"name": s["name"], "mcid": s["mcid"], "charge": s["charge"]} for s in states],
        "quantum_numbers": {k: first["quantum_" + k.lower()] for k in "IGJPC" if first and first["quantum_" + k.lower()]},
        "properties": properties, "decays": decays, "n_measurements": measurements,
        "links": {
            "Particle Pins": f"{apps.address('particle-pins', root)}#p={pdgid}" if mass else None,
            "PDG History: the mass": f"{apps.address('pdg-history', root)}#q={mass}" if mass else None,
            "A Flora of the Particle Table": f"{apps.address('particle-flora', root)}#{mcid}" if mcid else None,
            "pdgLive": f"https://pdglive.lbl.gov/view/{pdgid}",
        },
    }


def search(con: sqlite3.Connection, q: str, limit: int = 40) -> list[dict]:
    """Particle entries whose name contains the text, the exact name first."""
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
    return [{"pdgid": r["pdgid"], "name": fmt.pdg_name(r["description"]), "states": r["names"]} for r in rows]


def suggest(con: sqlite3.Connection, q: str, root: str = "", limit: int = 4) -> list[dict]:
    """Particle entries one of whose names begins with the text, or whose identifier or Monte Carlo number it is.
    A name typed exactly comes first and is marked `exact`."""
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
    return [{"kind": "particle", "label": fmt.pdg_name(r["description"]), "note": "particle", "url": f"{root}/particle/{r['pdgid']}",
             "exact": r["rank"] == 0} for r in rows]
