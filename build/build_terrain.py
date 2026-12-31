"""Ready-made encounters by terrain and Level (A3; F-R7, F-R10; Kieran's approval K210, lore R96).

Reads build/data/terrain_encounters.json (the approved lists) and the built monsters pack, checks that every creature
exists, that a creature marked solo is marked Solo in its block and that the dice can be read, and writes
arneyan/module/data/terrains.mjs for the system (each foe with its compendium uuid, Level, type and picture).
"""
import glob, json, os, re

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
SRC = os.path.join(HERE, "data", "terrain_encounters.json")
OUT = os.path.join(ROOT, "arneyan", "module", "data", "terrains.mjs")
PACK = os.path.join(ROOT, "packs-src", "monsters")
DICE = re.compile(r"^(\d+|\d+d\d+(\+\d+)?|\d+-\d+)$")


def monsters():
    out = {}
    for f in glob.glob(os.path.join(PACK, "*.json")):
        d = json.load(open(f))
        if d.get("type") != "npc":
            continue
        s = d["system"]; det = s.get("details", {})
        out[d["name"]] = {
            "uuid": f"Compendium.arneyan.monsters.Actor.{d['_id']}", "level": s.get("level", 1), "levelText": det.get("levelText", ""),
            "type": det.get("type", ""), "marked": bool(det.get("isSolo")), "na": det.get("numberAppearing", ""), "img": d.get("img", "")
        }
    return out


# R-F54 (K310): the Codex's Terrain table and wetland hazards (HB v0.10.95), read from the book, so the card shows the
# "spotted at" distance and the twists that now have numbers. A twist named here takes that Codex rule.
TWIST_RULES = {"Sucking mud": "Sucking mud", "Channels": "Hidden drop-offs and channels", "Sinking sand": "Sinking sand",
               "Lake ice": "Lake ice and snow crust", "Snowfield": "Lake ice and snow crust",
               "Wet rocks": "Slippery ground"}


def codex_terrain():
    """{ terrains: {name: {pace, spotted, lost, watch}}, spottedNote, hazards: {title: [lines]} } from the Codex."""
    import booksite
    text = open(booksite.path("HB", "I_Codex.md"), encoding="utf-8").read()
    clean = lambda t: re.sub(r"\*\*|\*", "", t).strip()
    rows = {}
    head = text.index("| Terrain | Pace | Spotted at | Lost | What to watch for |")
    for line in text[head:].splitlines()[2:]:
        if not line.startswith("|"):
            break
        cells = [clean(c) for c in line.strip().strip("|").split("|")]
        rows[cells[0]] = {"pace": cells[1], "spotted": cells[2], "lost": cells[3], "watch": cells[4]}
    tiers = {m.group(1): int(m.group(2)) for m in re.finditer(r"^\|\s*\*\*(Easy|Moderate|Hard|Very Hard|Extreme)\*\*\s*\|\s*DC (\d+)", text, re.M)}
    assert {"Easy", "Moderate", "Hard"} <= set(tiers), tiers
    # "(Moderate)" or "(Moderate; Hard in heavy armour)": each tier with its DC from General Difficulty Tiers.
    dc = lambda line: re.sub(r"\b(Easy|Moderate|Hard)\b(?=[);]| in )", lambda m: f"{m.group(1)}, DC {tiers[m.group(1)]}", line)
    note = re.search(r"\*\*Spotted at\.\*\*\s*(.+)", text).group(1).strip()
    hazards = {}
    for title in sorted(set(TWIST_RULES.values())):
        m = re.search(r"^\*\*" + re.escape(title) + r"\*\*\s*\n(.*?)(?=^\*\*[^*\n]+\*\*\s*$)", text, re.S | re.M)
        assert m, f"Codex hazard {title!r} not found"
        hazards[title] = [dc(clean(l[2:])) for l in m.group(1).splitlines() if l.startswith("- ")]
        assert hazards[title], title
    return {"terrains": rows, "spottedNote": note, "hazards": hazards, "twistRules": TWIST_RULES}


def build():
    data = json.load(open(SRC))
    data["codex"] = codex_terrain()
    # The lists' names against the Codex's rows ("Swamp" is the Codex's "Swamp and marsh").
    rows = data["codex"]["terrains"]
    for ter in data["terrains"]:
        hit = ter["name"] if ter["name"] in rows else next((k for k in rows if k.startswith(ter["name"] + " ")), None)
        assert hit, f"{ter['name']} is not in the Codex Terrain table"
        rows[ter["name"]] = rows[hit]
    mons = monsters()
    problems, n = [], 0
    for ter in data["terrains"]:
        assert len(ter["twists"]) == 6, ter["name"]
        assert list(ter["bands"]) == data["bands"], ter["name"]
        for band, rows in ter["bands"].items():
            assert len(rows) == 8 and "nonfight" in rows[0], (ter["name"], band)
            for i, row in enumerate(rows[1:], 2):
                for opt in row["options"]:
                    for foe in opt:
                        m = mons.get(foe["name"])
                        where = f"{ter['name']} {band} #{i} {foe['name']}"
                        if not m:
                            problems.append(f"{where}: no such monster"); continue
                        if not DICE.match(foe["dice"]):
                            problems.append(f"{where}: can't read {foe['dice']!r}")
                        if bool(foe.get("solo")) and not m["marked"]:
                            problems.append(f"{where}: run as a solo but not marked Solo")
                        foe.update({k: m[k] for k in ("uuid", "level", "levelText", "type", "na", "img")})
                        foe["marked"] = m["marked"]
                        n += 1
    assert not problems, "terrain encounters:\n" + "\n".join(problems)
    data.pop("note", None)
    with open(OUT, "w") as fh:
        fh.write("// Built by build/build_terrain.py from build/data/terrain_encounters.json and the Codex's Terrain table. Don't edit by hand.\n")
        fh.write("export const TERRAIN_DATA = ")
        json.dump(data, fh, ensure_ascii=False, separators=(",", ":"))
        fh.write(";\n")
    return n


if __name__ == "__main__":
    print(build(), "creatures placed in the terrain tables")
