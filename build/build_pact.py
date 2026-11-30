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
        paths[key] = {"label": name, "kits": kits, "pool": pool}
    assert set(paths) == set(KEYS.values()), sorted(paths)
    return paths


def build():
    paths = parse()
    mons = monsters()
    missing = [s["creature"] for p in paths.values() for row in p["pool"] for s in row if s["creature"] not in mons]
    assert not missing, f"Shared Summons servants not in the Bestiary: {missing}"
    with open(DEST, "w") as fh:
        fh.write("// Built by build/build_pact.py from the Warlock's Shared Summons tables (Book III). Don't edit by hand.\n")
        fh.write("export const PACT_DATA = ")
        json.dump(paths, fh, ensure_ascii=False, separators=(",", ":"))
        fh.write(";\n")
    return sum(len(row) for p in paths.values() for row in p["pool"])


if __name__ == "__main__":
    print(build())
