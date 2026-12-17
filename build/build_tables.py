"""The books' dice tables as Foundry RollTables in the "tables" pack.

Sources: Monsters & Treasure's Treasure chapter (/tmp/hb/mm/treasure.md), the Catalogue's Gems & Jewellery and
Magic Items pages, the Codex's Travelling Rules, Reaction Checks and Firearms pages (packs-src/rules), and the
dice tables written into spells and items (packs-src/spells, packs-src/equipment). Results that name a compendium
item link to it; a result that says "roll on" another table links to that table, so a draw rolls it too.
"""
import glob, html, json, os, re
import lib, icons

PACK = "tables"
import booksite
SRC_TREASURE = booksite.path("MT", "treasure.md")
SRC_FRONT = booksite.path("MT", "front.md")
# The Catalogue (Carousing): the Handbook source books_md reads.
import books_md
SRC_CATALOGUE = books_md.src("V_Catalogue")
DASH = "–"


# ---------------------------------------------------------------- sources

def _load(pack):
    out = {}
    for f in glob.glob(os.path.join(lib.OUT, pack, "*.json")):
        d = json.load(open(f))
        if d.get("_key", "").startswith(("!items!", "!journal!")):
            out[d["name"]] = d
    return out


def _plain(h):
    h = re.sub(r"</(p|h\d|li|tr)>", "\n", h)
    h = re.sub(r"<t[dh][^>]*>", " | ", h)
    return html.unescape(re.sub(r"<[^>]+>", "", h))


def _rows(text):
    """Table rows of a page's plain text as lists of cells."""
    out = []
    for line in text.splitlines():
        if "|" not in line:
            continue
        cells = [c.strip() for c in line.split("|")]
        while cells and not cells[0]:
            cells.pop(0)
        if cells:
            out.append(cells)
    return out


def _same_title(a, b):
    """Headings match with an em dash or a colon between their parts (HB v0.10.89's text pass uses colons)."""
    norm = lambda t: re.sub(r"\s*(?:—|:)\s*", ": ", t.strip())
    return norm(a) == norm(b)


def _rules_page(rules, name):
    for j in rules.values():
        for p in j.get("pages", []):
            if _same_title(p["name"], name):
                return _plain(p["text"]["content"])
    raise AssertionError(f"rules page not found: {name}")


def _md_table(md, heading):
    """Rows of the first markdown table after a heading (header row dropped)."""
    i = md.index(heading)
    rows = []
    for line in md[i:].splitlines()[1:]:
        if line.startswith("#") and rows:
            break
        if line.startswith("|"):
            cells = [c.strip() for c in line.strip().strip("|").split("|")]
            if set("".join(cells)) <= set("-: "):
                continue
            rows.append(cells)
        elif rows and line.strip():
            break
    return rows[1:]


def _span(s):
    s = s.replace("**", "").strip()
    m = re.match(rf"^(\d+)\s*[{DASH}-]\s*(\d+)$", s)
    if m:
        return int(m.group(1)), int(m.group(2))
    return int(s), int(s)


def _inline_list(text, die):
    """'Roll d4: 1 Javelin of Lightning, 2 Cloak ..., 18–20 the GM's choice' as [(lo, hi, text)]."""
    tail = text.split(f"Roll {die}:", 1)[1]
    tail = tail.rstrip(" .|")
    out = []
    for m in re.finditer(rf"(\d+)(?:\s*[{DASH}-]\s*(\d+))?\s+(.+?)(?=,\s*\d+(?:\s*[{DASH}-]\s*\d+)?\s|$)", tail):
        lo = int(m.group(1))
        hi = int(m.group(2) or lo)
        out.append((lo, hi, m.group(3).strip().rstrip(",")))
    return out


# ---------------------------------------------------------------- documents

class Tables:
    def __init__(self):
        self.items = _load("equipment")
        self.spells = _load("spells")
        self.ids = {}
        self.docs = []

    def uuid_item(self, name):
        d = self.items.get(name)
        return f"Compendium.arneyan.equipment.Item.{d['_id']}" if d else None

    def uuid_spell(self, name):
        d = self.spells.get(name)
        return f"Compendium.arneyan.spells.Item.{d['_id']}" if d else None

    def table_id(self, name):
        return lib.fid(PACK, "table", name)

    def uuid_table(self, name):
        return f"Compendium.arneyan.{PACK}.RollTable.{self.table_id(name)}"

    def link_items(self, text, names=None, spells=False):
        """Put @UUID links on every compendium item (or spell) named in a result's text."""
        pool = self.spells if spells else self.items
        names = names or sorted(pool, key=len, reverse=True)
        out = html.escape(text, quote=False)
        kind = "spells" if spells else "equipment"
        for n in names:
            if n not in pool or len(n) < 4:
                continue
            pat = re.compile(rf"(?<![\w])({re.escape(html.escape(n, quote=False))})(?![\w])")
            # Only outside the links already made ("Light" inside "Cure Light Wounds" stays put).
            pieces = re.split(r"(@UUID\[[^\]]+\]\{[^}]*\})", out)
            for k in range(0, len(pieces), 2):
                if pat.search(pieces[k]):
                    pieces[k] = pat.sub(lambda m: f"@UUID[Compendium.arneyan.{kind}.Item.{pool[n]['_id']}]{{{m.group(1)}}}", pieces[k], count=1)
                    break
            out = "".join(pieces)
        return out

    def table(self, name, formula, results, folder, img, description="", sort=0, flags=None, key=None):
        # `key`: the name its id was made from (a table renamed in the books keeps its id: gp to sp, R-B54).
        tid = self.table_id(key or name)
        rs = []
        for i, r in enumerate(results):
            lo, hi = r["range"]
            rid = lib.fid(PACK, "result", key or name, str(i))
            doc = {"_id": rid, "_key": f"!tables.results!{tid}.{rid}", "type": r.get("type", "text"),
                   "name": _nodash(r.get("name", "")), "description": _nodash(r.get("description", "")), "img": r.get("img") or img,
                   "weight": max(1, hi - lo + 1), "range": [lo, hi], "drawn": False, "flags": {}}
            if r.get("uuid"):
                doc["type"] = "document"
                doc["documentUuid"] = r["uuid"]
            rs.append(doc)
        doc = {"_id": tid, "_key": f"!tables!{tid}", "name": name, "img": img, "description": description,
               "results": rs, "formula": formula, "replacement": True, "displayRoll": True,
               "folder": folder, "sort": sort, "ownership": {"default": 0}, "flags": flags or {}}
        lib.write(PACK, doc)
        self.docs.append(doc)
        return doc

    def text(self, lo, hi, label, description=None, uuid=None, img=None):
        r = {"range": (lo, hi), "name": label, "description": description if description is not None else html.escape(label, quote=False)}
        if uuid:
            r["uuid"] = uuid
        if img:
            r["img"] = img
        return r


def _nodash(t):
    """Player-facing text has no em dashes: the books' asides become a colon."""
    return re.sub(r"\s*\u2014\s*", ": ", t)


def _check_ranges(doc, top):
    seen = []
    for r in doc["results"]:
        seen.extend(range(r["range"][0], r["range"][1] + 1))
    assert sorted(seen) == list(range(doc["results"][0]["range"][0], top + 1)), f"{doc['name']}: ranges {sorted(seen)}"


# ---------------------------------------------------------------- the tables

def build():
    T = Tables()
    rules = _load("rules")
    md = open(SRC_TREASURE, encoding="utf8").read()

    img_gem = icons.icon("treasure", "gems")
    img_art = icons.icon("treasure", "jeweled-chalice")
    img_trade = icons.icon("treasure", "wooden-crate")
    img_magic = icons.icon("treasure", "magic-swirl")
    img_road = icons.icon("treasure", "compass")
    img_talk = icons.icon("treasure", "conversation")
    img_gun = icons.icon("treasure", "pistol-gun")
    img_wand = icons.icon("treasure", "fairy-wand")
    img_d20 = icons.icon("treasure", "dice-twenty-faces-twenty")
    # Used by the hazard actor and the environmental timers (module/hazards.mjs).
    icons.icon("hazard", "box-trap")
    icons.icon("hazard", "hazard-sign")

    f_tre = lib.folder(PACK, "Treasure", "RollTable", sort=100000, color="#2a1414")
    f_gems = lib.folder(PACK, "Gems & Art", "RollTable", parent=f_tre, sort=100000)
    f_magic = lib.folder(PACK, "Magic Items", "RollTable", sort=200000, color="#22163a")
    f_road = lib.folder(PACK, "Travel & Encounters", "RollTable", sort=300000, color="#1A3320")
    f_spell = lib.folder(PACK, "Spells & Items", "RollTable", sort=400000, color="#13263a")
    f_combat = lib.folder(PACK, "Combat", "RollTable", sort=500000, color="#3a1f17")

    # -- Gems: stones by tier (the Catalogue), then the three grades (M&T).
    cat_gems = _rules_page(rules, "Gems & Jewellery — Value Tiers")
    tiers = {}
    for cells in _rows(cat_gems):
        m = re.match(r"([A-Z][\w-]+)(?: \[\w+\])?$", cells[0])
        v = re.match(r"([\d,]+) ([gsc]p)$", cells[1]) if len(cells) > 2 else None
        if m and v:
            tiers[m.group(1)] = (int(v.group(1).replace(",", "")), [x.strip() for x in cells[2].split(",") if x.strip()], v.group(2))
    assert list(tiers) == ["Ornamental", "Semi-Precious", "Fancy", "Precious", "Gem", "Jewel"], tiers.keys()
    # Silver standard (books v0.10.55): the same numbers in sp; each table keeps the id it had in gp.
    # Prices in gold (books v0.10.59, K103): a tier of 10 sp or more prints in gp; the id still comes from the sp figure.
    in_sp = lambda t: tiers[t][0] * {"gp": 10, "sp": 1, "cp": 0.1}[tiers[t][2]]
    stone = lambda t: f"{t} Stones ({tiers[t][0]:,} {tiers[t][2]})"
    stone_key = lambda t: f"{t} Stones ({round(in_sp(t)):,} gp)"
    for i, (tier, (value, stones, unit)) in enumerate(tiers.items()):
        T.table(stone(tier), f"1d{len(stones)}",
                [T.text(n + 1, n + 1, s, img=img_gem) for n, s in enumerate(stones)], f_gems, img_gem,
                f"<p>The Catalogue's example stones for the {tier} tier ({value:,} {unit} each). The GM may choose instead; cut and quality can move a stone up or down a band.</p>",
                sort=200000 + i * 1000, key=stone_key(tier))
    rows = _md_table(md, "## Gems and Art")
    for gi, grade in enumerate(["Lesser", "Fine", "Superb"]):
        res = []
        for r in rows:
            lo, hi = _span(r[0])
            cell = r[1 + gi]
            m = re.match(r"(.+?) \(([\d,]+) [gsc]p\)", cell)
            tier = m.group(1)
            stones = next(n for n in tiers if n == tier)
            res.append(T.text(lo, hi, cell, f"{html.escape(cell, quote=False)}: @UUID[{T.uuid_table(stone_key(stones))}]{{choose or draw a stone}}"))
        T.table(f"{grade} Gems", "1d6", res, f_gems, img_gem,
                f"<p>Roll a d6 for each {grade} gem a hoard gives. Up to 5 gems of one tier fit in 1 slot.</p>", sort=100000 + gi * 1000)

    # -- Art objects: the book's examples (value rolled as it says).
    art = re.search(r"Minor art is worth (1d6 × [\d,]+ [gsc]p): (.+?)\. Major art is worth (2d6 × [\d,]+ [gsc]p): (.+?)\. ", md)
    for i, (grade, formula, slots, items) in enumerate([("Minor", art.group(1), 1, art.group(2)), ("Major", art.group(3), 2, art.group(4))]):
        ex = [re.sub(r"^an? ", "", x.strip()) for x in items.split(",") if x.strip()]
        ex = [x[0].upper() + x[1:] for x in ex]
        T.table(f"{grade} Art Objects", f"1d{len(ex)}", [T.text(n + 1, n + 1, e, img=img_art) for n, e in enumerate(ex)], f_gems, img_art,
                f"<p>{grade} art is worth {formula} and takes {slots} slot{'s' if slots > 1 else ''}. It sells to a patron or a dealer; a fence pays half. These are the book's examples.</p>",
                sort=300000 + i * 1000)

    # -- Trade goods (d8).
    res = []
    for r in _md_table(md, "## Trade Goods"):
        lo, hi = _span(r[0])
        res.append(T.text(lo, hi, f"{r[1]} ({r[2]})", img=img_trade))
    T.table("Trade Goods", "1d8", res, f_tre, img_trade,
            "<p>Some hoards hold goods in bulk instead of coin. Each lot takes 2 slots and sells for its full value to a merchant who deals in it; a shopkeeper elsewhere pays half.</p>", sort=200000)

    # -- Magic items from a hoard, with their iconic sub-tables.
    enchanted = {"weapon": "A weapon", "armour": "Armour", "shield": "A shield"}
    subs = {}
    for rarity, die in [("Uncommon", "d4"), ("Rare", "d20"), ("Very Rare", "d12")]:
        rows = _md_table(md, f"### {rarity} Items (d10)")
        last = rows[-1][1]
        if f"Roll {die}:" in last:
            entries = _inline_list(last, die)
            top = int(die[1:])
            res = []
            for lo, hi, txt in entries:
                base = re.sub(r",? or a Unique.*$", "", txt).strip()
                uuid = T.uuid_item(base)
                if uuid and base == txt:
                    res.append(T.text(lo, hi, base, "", uuid=uuid))
                else:
                    res.append(T.text(lo, hi, txt[0].upper() + txt[1:], T.link_items(txt[0].upper() + txt[1:])))
            name = f"Iconic {rarity} Items"
            doc = T.table(name, f"1{die}", res, f_magic, img_magic, f"<p>Iconic {rarity} items from a hoard (Monsters &amp; Treasure).</p>", sort=400000 + len(subs) * 1000)
            _check_ranges(doc, top)
            subs[rarity] = name
    for i, rarity in enumerate(["Uncommon", "Rare", "Very Rare"]):
        res = []
        for r in _md_table(md, f"### {rarity} Items (d10)"):
            lo, hi = _span(r[0])
            txt = r[1]
            if "Iconic" in txt and rarity in subs:
                lead = txt.split(". Roll")[0]
                res.append(T.text(lo, hi, lead, "", uuid=T.uuid_table(subs[rarity]), img=img_magic))
                continue
            single = T.uuid_item(re.sub(r",? or .*$", "", txt).strip())
            if single and re.sub(r",? or .*$", "", txt).strip() == txt:
                res.append(T.text(lo, hi, txt, "", uuid=single))
            else:
                res.append(T.text(lo, hi, txt, T.link_items(txt), img=img_magic))
        doc = T.table(f"{rarity} Magic Items", "1d10", res, f_magic, img_magic,
                      f"<p>Where a hoard gives an {rarity} item, roll here or choose one. A hoard's items should not all be useless to the party.</p>", sort=100000 + i * 1000)
        _check_ranges(doc, 10)

    # -- Uniques: power and quirk (the Catalogue's Magic Items page).
    mi = _rules_page(rules, "Magic Items")
    for i, what in enumerate(["Power", "Quirk"]):
        block = mi.split(f"| d12 | {what}", 1)[1]
        res = []
        for cells in _rows(block):
            if not cells[0].isdigit() or len(cells) < 2:
                continue
            n = int(cells[0])
            if res and n <= res[-1]["range"][0]:
                break
            res.append(T.text(n, n, cells[1].split(":")[0].strip(), html.escape(cells[1], quote=False)))
        assert len(res) == 12, (what, len(res))
        T.table(f"Unique Item {what}", "1d12", res, f_magic, img_magic, f"<p>Make a Unique quickly: one signature {what.lower()}.</p>", sort=500000 + i * 1000)
    # M&T 0.10.112 (K453): armour and shields have their own power table (Uniques, a numbered list in M&T's Treasure).
    blk = md.split("### Armour and Shield Power (d12)", 1)[1].split("###", 1)[0]
    res = []
    for m in re.finditer(r"^(\d+)\.\s+\*\*([^:*]+):\*\*\s*(.+)$", blk, re.M):
        n = int(m.group(1))
        res.append(T.text(n, n, m.group(2).strip(), html.escape(f"{m.group(2).strip()}: {m.group(3).strip()}", quote=False)))
    assert len(res) == 12, ("Armour and Shield Power", len(res))
    T.table("Unique Armour and Shield Power", "1d12", res, f_magic, img_magic,
            "<p>Make a Unique armour or shield quickly: one signature power. Its quirk comes from Unique Item Quirk, rerolling "
            "Bloodthirsty, Jealous, Thirsty and Choosy (they only make sense for a weapon).</p>", sort=502000)

    # -- Travel: the encounter check, and reaction checks.
    tr = _rules_page(rules, "Travelling Rules")
    res = []
    # "Random Encounter Rules" before HB v0.10.89, "Random encounters" after its text pass.
    for cells in _rows(re.split(r"Random Encounter(?: Rules|s)", tr, maxsplit=1, flags=re.I)[1]):
        if not re.match(r"^\d+(-\d+)?$", cells[0]):
            continue
        lo, hi = _span(cells[0].replace("-", DASH))
        res.append(T.text(lo, hi, cells[1].rstrip(".") + "."))
    doc = T.table("Encounter Check", "1d12", res, f_road, img_road,
                  "<p>At the start of each new segment of dangerous travel (daily travel or a dungeon phase), roll a d12 for each day travelled or dungeon phase. Resting in hostile territory: an 11 or 12 is a Hard Encounter, never Deadly.</p>")
    _check_ranges(doc, 12)
    rc = _rules_page(rules, "Reaction Checks")
    res = []
    for cells in _rows(rc):
        m = re.match(r"^(\d+)(?: or less|-(\d+)|\+)?$", cells[0])
        if not m or len(cells) < 2:
            continue
        lo = int(m.group(1))
        hi = int(m.group(2) or lo)
        if "or less" in cells[0]:
            lo = 2
        txt = cells[1]
        res.append(T.text(lo, hi, txt.split(" — ")[0].split(" - ")[0], html.escape(txt.replace(" — ", ": "), quote=False)))
    doc = T.table("Reaction Check", "2d6", res, f_road, img_talk,
                  "<p>2d6 plus the Charisma modifier of whoever leads the talk (the Background Story Bonus can apply). This table rolls plain 2d6: add the modifier yourself and read the row.</p>")
    _check_ranges(doc, 12)

    # -- Combat: a firearm's catastrophic misfire.
    fa = _rules_page(rules, "Firearms")
    m = re.search(r"roll a d6: (.+?)\n", fa, re.I)
    res = []
    if m and re.match(r"\d", m.group(1)):
        parts = [(p.group(1), p.group(2), p.group(3)) for p in re.finditer(r"(\d)(?:-(\d))? (.+?)(?:;|$)", m.group(1))]
    else:
        # HB v0.10.89: one sub-point a result ("1 to 2: the weapon is damaged ...;").
        after = re.split(r"roll a d6:", fa, maxsplit=1, flags=re.I)[1]
        parts = re.findall(r"^\W*(\d)(?: to (\d))?: (.+?);?\.?$", after, re.M)[:4]
    for lo, hi, txt in parts:
        lo = int(lo); hi = int(hi or lo)
        txt = txt.strip().rstrip(".;")
        res.append(T.text(lo, hi, txt[0].upper() + txt[1:] + "."))
    doc = T.table("Firearm Catastrophe", "1d6", res, f_combat, img_gun,
                  "<p>A natural 1 on a firearm attack (except Silent Mechanism weapons): roll a d6.</p>")
    _check_ranges(doc, 6)

    # -- Spells and items that roll on a table of their own.
    def from_text(name, src, die, top, folder, img, intro, spells_link=False):
        desc = _plain(src["system"]["description"])
        m = re.search(rf"roll {die}[^:]*:\s*(.+?)\.(?:\s|$)", desc.replace("\n", " "), re.I)
        assert m, f"no {die} table in {name}"
        body = m.group(1)
        res = []
        for part in re.finditer(rf"(\d+)(?:\s*[{DASH}-]\s*(\d+))?\s+(.+?)(?=[;,]\s*\d+(?:\s*[{DASH}-]\s*\d+)?\s|$)", body):
            lo = int(part.group(1)); hi = int(part.group(2) or lo)
            txt = part.group(3).strip().rstrip(";,.").strip("'")
            txt = txt[0].upper() + txt[1:]
            res.append(T.text(lo, hi, txt, T.link_items(txt, spells=True) if spells_link else html.escape(txt, quote=False)))
        link = f"@UUID[Compendium.arneyan.{'equipment' if src.get('type') != 'spell' else 'spells'}.Item.{src['_id']}]{{{name}}}"
        doc = T.table(name, die if die[0].isdigit() else f"1{die}", res, folder, img, f"<p>{intro} ({link}).</p>")
        _check_ranges(doc, top)

    from_text("Wand of Wonder", T.items["Wand of Wonder"], "d10", 10, f_spell, img_wand, "What the wand does when aimed", spells_link=True)
    from_text("Efreeti Bottle", T.items["Efreeti Bottle"], "d20", 20, f_spell, img_magic, "What comes out when the bottle is unstopped")
    from_text("Confusion", T.spells["Confusion"], "1d10", 10, f_spell, img_d20, "At the start of each affected creature's turn")
    from_text("Prismatic Spray", T.spells["Prismatic Spray"], "d8", 8, f_spell, img_d20, "Roll for each creature in the cone")
    from_text("Contact Other Plane", T.spells["Contact Other Plane"], "1d20", 20, f_spell, img_d20, "Roll for each question")

    # -- M&T v0.10.48 to v0.10.50 (K62, K63): Sorcerer's Corruption, Madness, Chases; the Catalogue's Carousing.
    front = open(SRC_FRONT, encoding="utf8").read()
    img_corrupt = icons.icon("treasure", "evil-moon")
    img_mad = icons.icon("treasure", "brain")
    img_chase = icons.icon("treasure", "run")
    img_carouse = icons.icon("treasure", "beer-stein")
    f_gm = lib.folder(PACK, "Downtime & Mishaps", "RollTable", sort=600000, color="#3a2d12")

    def label(txt, n=60):
        """A result's short name: up to its first colon or full stop, cut at a word."""
        head = re.split(r"(?<=[a-z\)])[:.](?:\s|$)", txt, 1)[0].strip()
        return head if len(head) <= n else head[:n].rsplit(" ", 1)[0] + "..."

    for i, tier in enumerate(["Minor", "Major"]):
        res = []
        for r in _md_table(md, f"## {tier} Corruption (d100)"):
            n = 100 if r[0] == "00" else int(r[0])
            res.append(T.text(n, n, label(r[1].replace("*", "")), lib.md_inline(r[1]), img=img_corrupt))
        doc = T.table(f"{tier} Corruption", "1d100", res, f_spell, img_corrupt,
                      f"<p>GM only. A Sorcerer's Wild Surge: the GM rolls d20 in secret, 1 is Major Corruption, 2 to 5 Minor and 6 or more nothing "
                      f"(tell the player the surge passed cleanly), then d100 here (Monsters &amp; Treasure, Sorcerer's Corruption). The Sorcerer's "
                      f"own save against its surge is DC 15; others use its spell DC.</p>",
                      sort=900000 + i * 1000)
        _check_ranges(doc, 100)

    mad = front.split("# Madness", 1)[1]
    for i, (kind, dur) in enumerate([("Short-term", "1d10 minutes"), ("Long-term", "1d10 × 10 hours"), ("Indefinite", "until cured")]):
        line = re.search(rf"\*\*{kind}\*\* \(([^)]+)\): (.+)", mad)
        assert line, kind
        res = []
        # The list ends where its numbers do ("...; 10 "Light hurts". The player plays the flaw ...": the rest is the intro's).
        body = re.sub(r"\.\s+(?=[A-Z][a-z]+ [a-z])(?!.*; \d+ ).*$", "", line.group(2).strip()).rstrip(".")
        for part in re.finditer(r"(\d+) (.+?)(?=; \d+ |$)", body):
            txt = part.group(2).strip().rstrip(".")
            txt = txt[0].upper() + txt[1:]
            res.append(T.text(int(part.group(1)), int(part.group(1)), label(txt), html.escape(txt + ".", quote=False), img=img_mad))
        doc = T.table(f"Madness ({kind})", "1d10", res, f_combat, img_mad,
                      f"<p>{kind} madness lasts {html.escape(line.group(1), quote=False)} (Monsters &amp; Treasure, Madness). Roll, or describe one to suit."
                      + (" The player plays the flaw; the GM gives Advantage or Disadvantage where it bites." if kind == "Indefinite" else "") + "</p>", sort=100000 + i * 1000)
        _check_ranges(doc, 10)

    # M&T 0.10.96 (R-S52): Lingering curse seeds (d6), from the GM section Lingering Curses.
    curse = front.split("# Lingering Curses", 1)[1].split("\n# ", 1)[0]
    seeds = re.findall(r"^(\d)\. (.+)$", curse.split("**Lingering curse seeds (d6)**", 1)[1], re.M)
    assert len(seeds) == 6, len(seeds)
    img_curse = icons.icon("treasure", "evil-moon")
    res = [T.text(int(n), int(n), lib.plain(re.match(r"\*\*(.+?)\*\*", txt).group(1)) if re.match(r"\*\*(.+?)\*\*", txt) else label(txt), lib.md_inline(txt), img=img_curse) for n, txt in seeds]
    doc = T.table("Lingering Curse Seeds", "1d6", res, f_gm, img_curse,
                  "<p>A seed for a lingering curse (Monsters &amp; Treasure, Lingering Curses): onset in weeks or months, three stages, "
                  "and a key. Remove Curse ends a lingering curse only with its key present; without it, a successful casting check holds "
                  "the curse at its stage for a month. About one curse an adventure at most, never two on one character.</p>", sort=700000)
    _check_ranges(doc, 6)

    chase = front.split("# Chases", 1)[1]
    rows = [[c.strip() for c in line.strip().strip("|").split("|")] for line in chase.splitlines() if re.match(r"\|\s*\d+\s*\|", line)]
    assert len(rows) == 10, len(rows)
    for i, (where, col) in enumerate([("Town", 1), ("Wild", 2)]):
        res = [T.text(int(r[0]), int(r[0]), label(r[col]), html.escape(r[col], quote=False), img=img_chase) for r in rows]
        res.append(T.text(11, 20, "No complication", img=img_chase))
        doc = T.table(f"Chase Complications ({where})", "1d20", res, f_road, img_chase,
                      "<p>At the end of each participant's turn in a chase, roll a d20: on 1 to 10 it meets that complication, and the next creature behind it meets the same one (Monsters &amp; Treasure, Chases).</p>",
                      sort=400000 + i * 1000)
        _check_ranges(doc, 20)

    cat = open(SRC_CATALOGUE, encoding="utf8").read().split("### Carousing", 1)[1]
    res = []
    for line in cat.splitlines():
        cells = [c.strip() for c in line.strip().strip("|").split("|")]
        if len(cells) == 4 and re.match(r"\d+\+?$", cells[0]):
            for n, txt in ((cells[0], cells[1]), (cells[2], cells[3])):
                lo = int(n.rstrip("+"))
                res.append(T.text(lo, 25 if n.endswith("+") else lo, label(txt), html.escape(txt, quote=False), img=img_carouse))
        elif res and line.startswith("#"):
            break
    res.sort(key=lambda r: r["range"][0])
    doc = T.table("Carousing", "1d20", res, f_gm, img_carouse,
                  "<p>A week of carousing (downtime): spend gold by Tier (10, 50, 250 or 1,000 gp), make a Charisma check (DC 12), then roll a d20, adding 5 if the check succeeded (the Shopkeeper's Catalogue). The Carouse downtime plan rolls it for you.</p>",
                  flags={"arneyan": {"top": 25}})
    _check_ranges(doc, 25)

    links = sum(1 for d in T.docs for r in d["results"] if r["type"] == "document" or "@UUID" in r["description"])
    return f"{len(T.docs)} tables, {links} results linked"
