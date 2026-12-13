"""The Warlock's Shared Summons, from Book III's Patron Paths (HB v0.10.103): for each Path its patrons (kits) and
three servants a tier, one for each role, with the stats the table gives (summons use them, not the Bestiary's) and
the servant's Arrival (Pact of the Chain). Writes arneyan/module/pact-data.mjs for summons.mjs."""
import glob, json, os, re
from lib import OUT

HERE = os.path.dirname(__file__)
DEST = os.path.join(HERE, "..", "arneyan", "module", "pact-data.mjs")
KEYS = {"Path of the Infernal": "infernal", "Path of the Abyss": "abyss", "Path of the Fey": "fey", "Path of the Great Old One": "goo"}
# The table's name for a creature, where the Bestiary files it under another, and how many come in one summons.
BESTIARY = {"Dretch pair": ("Dretch", 2), "Manes": ("Manes", 3), "Moonstone Dragon (young)": ("Moonstone Dragon, Young", 1),
            "Red Slaad": ("Slaad, Red", 1)}
ROLES = ("Striker", "Warden", "Trickster")


def level_of(s):
    s = s.strip()
    return {"¼": 0.25, "½": 0.5}.get(s, None) if not s.isdigit() else int(s)


def monsters():
    out = {}
    for f in glob.glob(os.path.join(OUT, "monsters", "*.json")):
        d = json.load(open(f))
        if d.get("type"):
            out[d["name"]] = d
    return out


def spell_name(cell):
    """A Path or Pact spell's name alone: "Enslave (Enchantment; V, S; ...): text" is Enslave, "Magic Circle vs
    Alignment‡" is Magic Circle vs Alignment, "Haste (yourself only)" is Haste."""
    n = re.split(r"\s*\(|:\s|\s+[—–]\s+", cell, maxsplit=1)[0]
    return re.sub(r"[‡†*]+", "", n).strip()


def pacts(text):
    """Each Pact's spells, one a slot level from 1st: {"chain": [{level, name}], ...}."""
    out = {}
    for m in re.finditer(r"^\*\*Pact of the (\w+)[^*]*\*\*\s*$", text, re.M):
        body = text[m.end():text.find("\n**Pact of the", m.end()) if text.find("\n**Pact of the", m.end()) > 0 else len(text)]
        sp = re.search(r"^- \*\*Pact spells:\*\*\s*(.+)$", body, re.M)
        assert sp, f"Pact of the {m.group(1)}: no Pact spells"
        raw = [re.sub(r"^and\s+", "", x.strip()) for x in re.split(r",\s*(?![^()]*\))", sp.group(1).strip().rstrip(".")) if x.strip()]
        names = [spell_name(x) for x in raw]
        # A bracketed note stays with the spell ("Haste (yourself only)").
        notes = [(re.search(r"\(([^()]+)\)\s*$", x) or [None, ""])[1] for x in raw]
        out[m.group(1).lower()] = [{"level": i + 1, "name": n, **({"note": f"Pact of the {m.group(1)}: {notes[i]}."} if notes[i] else {})} for i, n in enumerate(names)]
    assert set(out) == {"chain", "sculptor", "blade"}, sorted(out)
    return out


def parse():
    import booksite
    text = open(booksite.path("HB", "III_Classes.md"), encoding="utf-8").read()
    start = text.index("<!-- CLASS: Warlock -->")
    text = text[start:text.index("<!-- CLASS:", start + 10)]
    clean = lambda t: re.sub(r"\*\*|\*", "", t).strip()
    paths = {}
    for m in re.finditer(r"^# \*\*(Path of [^*]+)\*\*\s*$", text, re.M):
        name = m.group(1).strip()
        key = KEYS[name]
        end = text.find("\n# **", m.end())
        body = text[m.end():end if end > 0 else len(text)]
        kits = [k.strip() for k in re.findall(r"^\*\*Kit: ([^*]+)\*\*\s*$", body, re.M)]
        pool = [[], [], [], []]
        for line in body.splitlines():
            cells = [c.strip() for c in line.strip().strip("|").split("|")] if line.startswith("|") else []
            if len(cells) != 4 or not re.fullmatch(r"\*\*[1-4]\*\*", cells[0]) or cells[1] not in ROLES:
                continue
            tier, role, creature, stats = int(cells[0].strip("*")), cells[1], clean(cells[2]), cells[3]
            arr = re.search(r"\*\*Arrival, ([^:*]+):\*\*\s*(.+)$", stats)
            assert arr, f"{name} {creature}: no Arrival"
            base = clean(stats[:arr.start()]).rstrip()
            lvl = re.search(r"Level ([\d¼½]+)", base)
            hp = re.search(r"(\d+) HP", base)
            ac = re.search(r"AC (\d+)", base)
            assert lvl and hp and ac, f"{name} {creature}: can't read Level, HP or AC"
            bname, count = BESTIARY.get(creature, (creature, 1))
            pool[tier - 1].append({"role": role, "name": creature, "creature": bname, "count": count, "level": level_of(lvl.group(1)),
                                   "hp": int(hp.group(1)), "ac": int(ac.group(1)), "stats": base,
                                   "arrival": {"name": clean(arr.group(1)), "text": clean(arr.group(2))}})
        for t, row in enumerate(pool, 1):
            assert [s["role"] for s in row] == list(ROLES), f"{name} Tier {t}: roles {[s['role'] for s in row]}"
        assert kits, f"{name}: no patrons"
        # Path spells (Kieran, 6 Dec: added on level-up): one a slot level, "Name (...): text" or "Name‡" in the table.
        spells = []
        for line in body.splitlines():
            cells = [c.strip() for c in line.strip().strip("|").split("|")] if line.startswith("|") else []
            lv = re.fullmatch(r"(\d)(?:st|nd|rd|th)", clean(cells[1])) if len(cells) == 3 else None
            if lv and re.match(r"Level \d+", clean(cells[0])):
                spells.append({"level": int(lv.group(1)), "name": spell_name(clean(cells[2]))})
        assert len(spells) >= 5, f"{name}: Path spells {spells}"
        paths[key] = {"label": name, "kits": kits, "pool": pool, "spells": spells}
    assert set(paths) == set(KEYS.values()), sorted(paths)
    return paths, pacts(text)


def build():
    paths, pact_spells = parse()
    mons = monsters()
    missing = [s["creature"] for p in paths.values() for row in p["pool"] for s in row if s["creature"] not in mons]
    assert not missing, f"Shared Summons servants not in the Bestiary: {missing}"
    # The book names a few by their short name (Wall of Force, Disintegrate) where the spell is Halvard's Wall of
    # Force and Orrin's Disintegrate: the one spell ending "'s <name>" is that spell, so the Warlock is given it.
    spells = {d["name"] for f in glob.glob(os.path.join(OUT, "spells", "*.json")) for d in [json.load(open(f))] if d.get("type") == "spell"}
    def resolve(sp):
        if sp["name"] not in spells:
            hit = [n for n in spells if n.endswith("'s " + sp["name"])]
            if len(hit) == 1:
                sp["name"] = hit[0]
    for p in paths.values():
        for sp in p["spells"]:
            resolve(sp)
    for v in pact_spells.values():
        for sp in v:
            resolve(sp)
    with open(DEST, "w") as fh:
        fh.write("// Built by build/build_pact.py from the Warlock's Shared Summons tables (Book III). Don't edit by hand.\n")
        fh.write("export const PACT_DATA = ")
        json.dump(paths, fh, ensure_ascii=False, separators=(",", ":"))
        fh.write(";\n")
        fh.write("// Each Pact's spells (always known, one a slot level, as that slot level unlocks).\n")
        fh.write("export const PACT_SPELLS = ")
        json.dump(pact_spells, fh, ensure_ascii=False, separators=(",", ":"))
        fh.write(";\n")
    want = [s["name"] for p in paths.values() for s in p["spells"]] + [s["name"] for v in pact_spells.values() for s in v]
    lost = sorted({n for n in want if n not in spells})
    if lost:
        print("Path and Pact spells not in the Spells compendium:", lost)
    return sum(len(row) for p in paths.values() for row in p["pool"])


if __name__ == "__main__":
    print(build())
