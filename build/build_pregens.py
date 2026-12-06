"""Pregenerated characters (Kieran, 19 Oct 2026): the one-shots' pregens as ready characters in their own
compendium, one folder per adventure (and per act for The Broken Anvil: two acts since 28 Oct 2026, K26; the
Journeymen were cut).

Each character in build/pregens/*.json (see the schema in that folder's README) becomes a character actor with
its class, ancestry, kit, class and kit features, feats, skills, spells and gear copied from the system's own
compendiums, so they behave like a character built on the sheet. Anything that isn't in a compendium (a holy
symbol, a satchel) becomes a plain gear item with the sheet's slots. The sheet's own text (abilities,
personality, tactics) goes in the biography, so nothing on the printed sheet is lost.
"""
import glob, html, json, math, os, re
from lib import OUT, fid, write

HERE = os.path.dirname(os.path.abspath(__file__))
PACK = "pregens"
SYS = "arneyan"

# Adventures no longer in the playtest (Kieran, 8 Nov 2026: The Broken Anvil scrapped for Jacob's Well). Their characters
# are still built, from the same rules, but into test/fixtures/pregens (the tests use them), never into the compendium.
# Kieran, 9 Nov 2026: Jacob's Well is finished and comes out of Foundry; the pack stays for the next one-shot's pregens.
# (Jacob's Well itself goes to its own fixtures folder, pack_for; listed here so the build counts it as not shipped.)
RETIRED = {"The Broken Anvil", "Jacob's Well (first Keepers)", "Jacob's Well"}
FIXTURES = os.path.join("..", "test", "fixtures", "pregens")  # relative to packs-src, as write() takes it



KIT_RENAMES = {}


def silver_standard(cur):
    """Coins written before the silver standard (books v0.10.55, R-B54): gp are the same number of sp, sp of cp, pp of
    gp, and cp a tenth (rounded, at least 1 if there were any)."""
    cp = cur.get("cp", 0)
    copper = cur.get("sp", 0) + (max(1, round(cp / 10)) if cp else 0)
    # Ten copper make a silver piece.
    return {"pp": 0, "gp": cur.get("pp", 0), "sp": cur.get("gp", 0) + copper // 10, "cp": copper % 10}

# Jacob's Well's six (shipped until 0.10.95) keep a folder of their own, so the tests that check a shipped set still can.
FIXTURES_JW = os.path.join("..", "test", "fixtures", "pregens-jw")


def pack_for(adventure):
    if adventure == "Jacob's Well":
        return FIXTURES_JW
    return FIXTURES if adventure in RETIRED else PACK


FOLDERS = [  # (adventure, sub-folder, colour); order is the sidebar order
    ("The Broken Anvil", "", "#5a2a1a"),
    ("The Broken Anvil", "Level 1 - The Recruits", "#5a2a1a"),
    ("The Broken Anvil", "Level 9 - The Veterans", "#5a2a1a"),
    ("Jacob's Well", "", "#2a3a4a"),
    ("Jacob's Well (first Keepers)", "", "#2a3a4a"),
    # Kieran, 6 Dec 2026: characters made to order, ready to hand to a player (Bimble the clown).
    ("Ready-made characters", "", "#6a3a7a"),
]

# Sheet names that the Catalogue spells differently.
ALIAS = {
    "longsword": "Sword, Long", "long sword": "Sword, Long", "short sword": "Sword, Short", "shortsword": "Sword, Short",
    "bastard sword": "Sword, Bastard", "broadsword": "Sword, Broad", "rapier": "Sword, Rapier", "scimitar": "Sword, Scimitar",
    "falchion": "Sword, Falchion", "war hammer": "Hammer, War", "warhammer": "Hammer, War", "light hammer": "Hammer, Light",
    "hand axe": "Axe, Hand/Throwing", "handaxe": "Axe, Hand/Throwing", "throwing axe": "Axe, Hand/Throwing",
    "battleaxe": "Axe, Battle", "battle axe": "Axe, Battle", "two-handed axe": "Axe, Two-Handed", "greataxe": "Axe, Two-Handed",
    "light crossbow": "Crossbow, Light", "heavy crossbow": "Crossbow, Heavy", "hand crossbow": "Crossbow, Hand",
    "longbow": "Bow, Long", "long bow": "Bow, Long", "shortbow": "Bow, Short", "short bow": "Bow, Short",
    "composite longbow": "Bow, Long Composite", "composite shortbow": "Bow, Short Composite",
    "light mace": "Mace, Light", "heavy mace": "Mace, Heavy", "mace": "Mace, Light", "quarterstaff": "Staff",
    "light flail": "Flail, Light", "heavy flail": "Flail, Heavy", "light pick": "Pick, Light", "heavy pick": "Pick, Heavy",
    "leather armour": "Leather Armour", "leather": "Leather Armour", "studded leather armour": "Studded Leather",
    "chain shirt": "Chain Mail Shirt", "chain mail": "Chain Mail Hauberk", "chainmail": "Chain Mail Hauberk",
    "medium wooden shield": "Shield, Medium Wooden", "medium steel shield": "Shield, Medium Steel",
    "large wooden shield": "Shield, Large Wooden", "large steel shield": "Shield, Large Steel",
    "wooden shield": "Shield, Medium Wooden", "steel shield": "Shield, Medium Steel", "shield": "Shield, Medium Wooden",
    "ration pack, 1 week": "Week's Rations", "week's rations": "Week's Rations", "rations": "Day's Rations",
    "canteen": "Personal Woollen Canteen", "waterskin": "Bladder Canteens", "torches": "Torch",
    "50ft hemp rope": "Rope, Hemp (50ft)", "rope, hemp (50ft)": "Rope, Hemp (50ft)", "hemp rope": "Rope, Hemp (50ft)",
    "lockpicks, expanded": "Lockpicks (Expanded)", "lockpicks": "Lockpicks (Expanded)", "thieves' tools": "Thieves' Tools",
    "lamp oil": "Lamp Oil", "oil": "Lamp Oil", "flasks of oil": "Lamp Oil", "chalk": "Slate and Chalk",
    "holy symbol": "Holy Symbols", "spellbook": "Spellbook, blank", "bolts": "Bolts", "arrows": "Arrows",
    "sling stones": "Sling Stones", "potion of healing": "Healing Potion (Regular)", "healing potion": "Healing Potion (Regular)",
}


# Sheet names matched by pattern (a holy symbol of any god is the Catalogue's Holy Symbols).
PATTERNS = [(r"^holy symbol", "Holy Symbols"), (r"canteen", "Personal Woollen Canteen"), (r"^arrows\b", "Arrows"),
            (r"^bolts\b", "Bolts"), (r"^(?:a )?spellbook", "Spellbook, blank"), (r"^chalk", "Slate and Chalk")]


def norm(s):
    s = html.unescape(str(s)).lower().replace("’", "'")
    s = re.sub(r"\s*\((?:keepers' kit|specialised|included|x\d+|\d+)\)", "", s)
    s = re.sub(r"^\+\d\s+|\s+\+\d$", "", s)
    return re.sub(r"\s+", " ", s).strip(" .")


def load(pack):
    out = []
    for f in glob.glob(os.path.join(OUT, pack, "*.json")):
        d = json.load(open(f))
        if d.get("_key", "").startswith("!items!"):
            out.append(d)
    return out


# Renamed spells, old name -> new (build/data/spell_renames.json).
_SR = json.load(open(os.path.join(os.path.dirname(__file__), "data", "spell_renames.json")))
SPELL_RENAMED = {**{norm(o): n for n, o in _SR["renames"].items()}, **{norm(o): n for o, n in _SR.get("merged", {}).items()}}

class Index:
    """Name lookups in one compendium: exact, aliased, "Long Sword" for "Sword, Long", then a singular form."""
    def __init__(self, pack, types=None):
        self.pack = pack
        self.docs = [d for d in load(pack) if not types or d["type"] in types]
        self.by = {}
        for d in self.docs:  # exact names first, so "Cleric" never lands on "Cleric (Battle Priest)"
            self.by.setdefault(norm(d["name"]), d)
        for d in sorted(self.docs, key=lambda d: d.get("sort", 0)):
            n = norm(d["name"])
            bare = re.sub(r"\s*\(.*?\)", "", n).strip()
            for key in {n, re.sub(r"^(.*), (.*)$", r"\2 \1", n), n.replace(" (", " ").replace(")", ""), bare,
                        re.sub(r"^(.*), (.*)$", r"\2 \1", bare)}:
                self.by.setdefault(key, d)

    def find(self, name):
        n = norm(name)
        # A renamed spell's old name (HB 0.10.110: Magic Missile is Jorhim's Magic Missile).
        if self.pack == "spells":
            n = norm(SPELL_RENAMED.get(n, n))
        bare = re.sub(r"\s*\(.*?\)", "", n).strip()
        head = bare.split(",")[0].strip()
        tries = []
        for k in (n, bare, head):
            tries += [k, ALIAS.get(k, ""), re.sub(r"e?s$", "", k), ALIAS.get(re.sub(r"s$", "", k), "")]
        for pat, target in PATTERNS:
            if re.search(pat, n):
                tries.append(target)
        for key in tries:
            key = norm(key)
            if key and key in self.by:
                return self.by[key]
        return None


def uuid(pack, d):
    return f"Compendium.{SYS}.{pack}.Item.{d['_id']}"


def rule_number(value, level, cl):
    """A rule's value as the sheet works it out (effects.mjs evalNumber): numbers, @level/@cl/@half, + - * / and
    min/max/floor/ceil. Anything else counts 0, as there."""
    expr = str(value).strip()
    half = max(1, level // 2)
    expr = re.sub(r"@(\w+)", lambda m: str({"level": level, "cl": cl, "half": half}.get(m.group(1), 0)), expr)
    if not re.fullmatch(r"[\d\s+\-*/().,a-z]*", expr) or set(re.findall(r"[a-z]+", expr)) - {"min", "max", "floor", "ceil"}:
        return 0
    try:
        import math
        return float(eval(expr, {"__builtins__": {}}, {"min": min, "max": max, "floor": math.floor, "ceil": math.ceil}))
    except Exception:
        return 0


def ability_mod(score):
    """The modifier for a score (config.mjs ARNEYAN.abilityMod)."""
    s = int(score)
    for top, m in ((0, -5), (2, -4), (3, -3), (5, -2), (8, -1), (12, 0), (15, 1), (17, 2), (18, 3), (20, 4), (22, 5), (25, 6), (27, 7), (29, 8)):
        if s <= top:
            return m
    return 9


def fill_uses(items, level, scores):
    """Features whose uses come from a formula ("max(1, @cl + @wis.mod)", "1:2, 5:3") start full: the sheet works out
    the maximum, but the stored value would otherwise stay at the compendium's fallback (Ki 1 of 11, Rage 2 of 4)."""
    for it in items:
        u = (it.get("system") or {}).get("uses") or {}
        f = str(u.get("formula") or "").strip()
        if not f:
            continue
        if re.fullmatch(r"\d+\s*:\s*\d+(\s*,\s*\d+\s*:\s*\d+)*", f):
            n = 0
            for at, v in re.findall(r"(\d+)\s*:\s*(\d+)", f):
                if level >= int(at):
                    n = int(v)
        else:
            expr = re.sub(r"@(str|dex|con|int|wis|cha)\.mod", lambda m: f"({ability_mod(scores[m.group(1)])})", f)
            n = int(rule_number(expr, level, level))
        if n > 0:
            u["value"] = u["max"] = n


def hp_from_rules(items, level):
    """Max HP the sheet adds from rules (actor-models.mjs): hp.max as it is, hp.level times the character level. Only
    rules that count all the time: no `when`, gear equipped, switches on."""
    total = 0
    for it in items:
        s = it.get("system", {})
        if it.get("type") in ("weapon", "armour", "equipment") and not s.get("equipped"):
            continue
        if s.get("toggle") and not s.get("active"):
            continue
        cl = level  # a pregen has one class: its class level is its level
        for r in s.get("rules", []) or []:
            if r.get("when"):
                continue
            if r.get("key") == "hp.max":
                total += rule_number(r.get("value", 0), level, cl)
            elif r.get("key") == "hp.level":
                total += rule_number(r.get("value", 0), level, cl) * level
    return int(total)


def copy(pack, d, actor_id, salt, **system):
    """An embedded copy of a compendium item, linked back to it (so 0.7 migrations and the sheet's links work)."""
    item = json.loads(json.dumps(d))
    item["_id"] = fid("pregen-item", actor_id, salt)
    item["_key"] = f"!actors.items!{actor_id}.{item['_id']}"
    item.pop("folder", None)
    item.pop("sort", None)
    item["_stats"] = {"compendiumSource": uuid(pack, d)}
    item.setdefault("flags", {})
    for k, v in system.items():
        cur = item["system"]
        path = k.split(".")
        for p in path[:-1]:
            cur = cur.setdefault(p, {})
        cur[path[-1]] = v
    # An attribute of the player's choice (Will of Iron, Steady Hand): the printed sheet's numbers use the attribute
    # the item's own rule names, so that's the pick (the sheet would otherwise ask, and give no bonus until answered).
    ch = item["system"].get("abilityChoice")
    if isinstance(ch, dict) and len(ch.get("options") or []) > 1 and not ch.get("value"):
        named = [r["key"].split(".", 1)[1] for r in item["system"].get("rules") or [] if str(r.get("key", "")).startswith("ability.") and not r.get("when")]
        ch["value"] = next((k for k in named if k in ch["options"]), ch["options"][0])
    return item


def named_weapon(item, named):
    """A magic weapon with its own name, a line of who it belongs to and one thing of its own beyond its bonus
    (Kieran 29 Oct, K32: no generic +1 weapons). It keeps its link to the Catalogue entry it's made from, so weapon
    picks and traits still know it ("Thunderbite" is still a two-handed axe)."""
    if not named:
        return item
    item["name"] = named["name"]
    sys_ = item["system"]
    lead = f"<p><em>{html.escape(named['text'])}</em></p><p><strong>{html.escape(named['name'])}.</strong> {html.escape(named['property'])}</p>"
    sys_["description"] = lead + (sys_.get("description") or "")
    if named.get("bonusDamage"):
        sys_["bonusDamage"] = list(sys_.get("bonusDamage") or []) + named["bonusDamage"]
    if named.get("rules"):
        sys_["rules"] = list(sys_.get("rules") or []) + named["rules"]
    if "misfire" in named:
        item.setdefault("flags", {}).setdefault(SYS, {})["misfire"] = int(named["misfire"])
        # The Catalogue's line under it says the same, so the sheet doesn't contradict itself.
        n = int(named["misfire"])
        sys_["description"] = re.sub(r"misfire on \d+(?:\s*[-–]\s*\d+)?", f"misfire on {n}" if n else "misfire on never", sys_["description"], flags=re.I)
    return item


def picked_weapons(feature, c, gear):
    """A weapon pick from the printed sheet: "Weapon Specialisation (Greatsword)" in its class features or its
    abilities text names it.

    Each name in the brackets must be a Catalogue weapon (stored by its Catalogue name) or one of the pregen's own
    weapons; anything unclear leaves the pick empty, and the sheet asks the player instead.
    """
    text = re.sub(r"<[^>]+>", " ", f"{c.get('abilitiesText', '')} {c.get('abilitiesHtml', '')}")
    found = [re.match(rf"^{re.escape(feature)}\s*\(([^)]+)\)", str(line), re.I) for line in c.get("classFeatures", [])]
    found += [re.search(rf"{re.escape(feature)}\s*\(([^)]+)\)", text, re.I)]
    for m in found:
        if not m:
            continue
        out = []
        for part in re.split(r",|/|\band\b", m.group(1)):
            part = part.strip()
            if not part:
                continue
            d = gear.find(part)
            own = next((w["name"] for w in c.get("weapons", []) if norm(w["name"]) == norm(part)), None)
            if d and d["type"] == "weapon":
                out.append(d["name"])
            elif own:
                out.append(own)
            else:
                return []
        return out
    return []


PRINTED_SLOTS = re.compile(r"(?i)slots?:\s*(\d+(?:\.\d+)?)|\b(?:all \w+|both(?: \w+)?) take (\d+) slots?")


def printed_slots(entry):
    """The slots a printed sheet gives an entry in all: its own "slots", else "Slots: 1 (all 3)", "All four take 1
    slot" or "Both axes take 1 slot" in its notes. None when the sheet doesn't say."""
    if isinstance(entry.get("slots"), (int, float)):
        return float(entry["slots"])
    m = PRINTED_SLOTS.search(str(entry.get("notes", "")))
    return float(m.group(1) or m.group(2)) if m else None


def fit_slots(item, entry):
    """Make a copied Catalogue item take the slots its printed sheet gives (12 sticks of chalk in 1 slot, four Fire
    Bombs in 1): a bundle when they share slots, else the slots each. An item the Catalogue gives no slot (the
    Backpack, Kieran 25 Oct, F-B6) stays free, whatever an older sheet says; a printed 0 is left to the Catalogue."""
    want = printed_slots(entry)
    sys_ = item.get("system", {})
    # Weapons count as the Catalogue says (Kieran, 25 Oct: Daggers and Hand/Throwing Axes take 1 slot each, Knives
    # bundle 5), whatever an older sheet's note says ("Both daggers take 1 slot"). A weapon's slots also mean
    # two-handed (effects.mjs isTwoHanded).
    if item.get("type") == "weapon":
        return item
    if want is None or "slots" not in sys_ or not (sys_.get("slots") or 0):
        return item
    qty = max(1, int(sys_.get("quantity") or 1))
    each = float(sys_.get("slots") or 1)
    bundle = int(sys_.get("bundle") or 0)
    now = math.ceil(qty / bundle) * each if bundle > 0 else each * qty
    if abs(now - want) < 0.01 or want <= 0:
        return item
    stacks = want / each
    if want < now and stacks == int(stacks) and math.ceil(qty / math.ceil(qty / stacks)) == stacks:
        sys_["bundle"] = math.ceil(qty / stacks)
    else:
        sys_["bundle"] = 0
        sys_["slots"] = round(want / qty, 4)
    return item


def plain_item(actor_id, salt, name, itype="equipment", description="", **system):
    sys_ = {"description": description, "quantity": 1, "slots": 1}
    sys_.update(system)
    _id = fid("pregen-item", actor_id, salt)
    if itype != "equipment":
        sys_.pop("quantity", None); sys_.pop("slots", None)
    return {"_id": _id, "_key": f"!actors.items!{actor_id}.{_id}", "name": name, "type": itype,
            "img": "icons/svg/item-bag.svg" if itype == "equipment" else "icons/svg/book.svg", "system": sys_, "effects": [], "flags": {}}


def feat_level(f, char_level):
    """The level a pregen took a feat at, from its note ("Martial, 2nd", "1st-level feat", "Human bonus feat"), else 0."""
    try:
        char_level = int(char_level or 0)
    except (TypeError, ValueError):
        char_level = 0
    if char_level == 1:
        return 1
    if isinstance(f.get("level"), int):
        return f["level"]
    note = str(f.get("note") or "")
    # "2nd", "1st-level feat", "1st level." but not "One extra 2nd-level slot".
    m = re.search(r"\b(\d+)(?:st|nd|rd|th)(?=(?:[- ]level)?(?:\s+feat)?\s*(?:[,.;)]|$))", note)
    if m:
        return int(m.group(1))
    if re.search(r"\bbonus\b", note, re.I) and re.search(r"\bhuman\b", note, re.I):
        return 1  # a Human's bonus feat comes at 1st level
    return 0


def para(text):
    text = str(text or "").strip()
    if not text:
        return ""
    if text.startswith("<"):
        return text
    return "".join(f"<p>{html.escape(p.strip())}</p>" for p in re.split(r"\n\s*\n|\n", text) if p.strip())


def ability_html(c):
    if c.get("abilitiesHtml"):
        return c["abilitiesHtml"]
    out = []
    for p in re.split(r"\n\s*\n|\n", c.get("abilitiesText") or ""):
        p = p.strip()
        if not p:
            continue
        m = re.match(r"^\*\*(.{2,120}?)\*\*\s*(.*)$", p, re.S) or re.match(r"^([^.]{2,80}\.)\s+(.*)$", p, re.S)
        bold = lambda t: re.sub(r"\*\*(.+?)\*\*", r"<strong>\1</strong>", html.escape(t))
        out.append(f"<p><strong>{html.escape(m.group(1))}</strong> {bold(m.group(2))}</p>" if m else f"<p>{bold(p)}</p>")
    return "".join(out)


def build():
    classes = Index("classes")
    ancestries = Index("ancestries")
    kits = load("kits")
    # Old kit names (data/kit_ids.json: each new name to the one before it) to the current kit, by class.
    global KIT_RENAMES
    KIT_RENAMES = {}
    _ids = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "data", "kit_ids.json"), encoding="utf-8"))
    _split = lambda n: (lambda m: (norm(m.group(1)), norm(m.group(2))) if m else (norm(n), ""))(re.match(r"^(.*)\s*\(([^()]*)\)$", n))
    for k in kits:
        o, seen = _ids.get(k["name"]), set()
        while o and o not in seen:
            seen.add(o)
            stem, cl = _split(o)
            new_stem = _split(k["name"])[0]
            KIT_RENAMES[(stem, cl)] = re.sub(r"^path:\s*", "", new_stem)
            KIT_RENAMES[(stem.replace(" — ", ", "), cl)] = KIT_RENAMES[(stem, cl)]
            o = _ids.get(o)
    feats = Index("feats")
    skills = Index("skills")
    spells = Index("spells")
    gear = Index("equipment")
    features = {d["_id"]: d for d in load("class-features")}

    # Folders (the retired adventures' fixtures start clean each build)
    import shutil
    shutil.rmtree(os.path.join(OUT, FIXTURES), ignore_errors=True)
    shutil.rmtree(os.path.join(OUT, FIXTURES_JW), ignore_errors=True)
    shutil.rmtree(os.path.join(OUT, PACK), ignore_errors=True)
    fold = {}
    for i, (adv, sub, colour) in enumerate(FOLDERS):
        _id = fid("pregen-folder", adv, sub)
        fold[(adv, sub)] = _id
        write(pack_for(adv), {"_id": _id, "_key": f"!folders!{_id}", "name": sub or adv, "type": "Actor",
                     "folder": fold[(adv, "")] if sub else None, "sorting": "m", "sort": i * 1000, "color": colour,
                     "flags": {}, "description": ""})

    report = {"made": 0, "missing": []}
    for path in sorted(glob.glob(os.path.join(HERE, "pregens", "*.json"))):
        for c in json.load(open(path)):
            actor_id = fid("pregen", c["adventure"], c["name"])
            miss = lambda what, n: report["missing"].append(f"{c['name']}: {what} '{n}'")
            items = []

            # Class, with its features up to the character's level.
            cls_doc = classes.find(c["class"])
            if not cls_doc:
                miss("class", c["class"]); continue
            cls = copy("classes", cls_doc, actor_id, "class", levels=c["level"])
            items.append(cls)
            feats_raw = cls_doc["system"].get("features")
            feats_list = feats_raw if isinstance(feats_raw, list) else []
            for f in feats_list:
                if f.get("level", 1) > c["level"] or not f.get("uuid"):
                    continue
                fdoc = features.get(f["uuid"].rsplit(".", 1)[-1])
                if not fdoc:
                    continue
                it = copy("class-features", fdoc, actor_id, f"cf-{fdoc['_id']}", level=f["level"])
                it["flags"][SYS] = {"grantedBy": cls["_id"], "source": f["uuid"]}
                # A weapon of the player's choice (Weapon Specialisation): the one the printed sheet names.
                wc = it["system"].get("weaponChoice")
                if isinstance(wc, dict) and wc.get("max") and not wc.get("value"):
                    wc["value"] = picked_weapons(fdoc["name"], c, gear)
                # A weapon group of the player's choice (Weapon Specialisation from HB v0.10.70): the group of the weapon
                # the printed sheet names ("Weapon Specialisation (Longsword)" is Bind).
                oc = it["system"].get("optionChoice")
                if isinstance(oc, dict) and oc.get("label") == "Weapon group" and not oc.get("value"):
                    import build_shop
                    groups = [build_shop.WEAPON_GROUPS.get(build_shop.weapon_key(w)) for w in picked_weapons(fdoc["name"], c, gear)]
                    names = {o["name"].lower(): o["name"] for o in oc.get("options", [])}
                    # Or the group itself ("Weapon Specialisation (Bind)" on a sheet written since).
                    txt = re.sub(r"<[^>]+>", " ", f"{c.get('abilitiesText', '')} {c.get('abilitiesHtml', '')} {' '.join(c.get('classFeatures', []))}")
                    groups += [m.group(1).lower() for m in re.finditer(rf"{re.escape(fdoc['name'])}\s*\(([^)]+)\)", txt, re.I)]
                    oc["value"] = [names[g] for g in groups if g in names][:1]
                items.append(it)

            # Ancestry
            anc = ancestries.find(c["ancestry"])
            if anc:
                anc_item = copy("ancestries", anc, actor_id, "ancestry")
                items.append(anc_item)
                # Its subtype or bloodline (as on the sheet) and its traits, as the drop-in setup would add them.
                ch = anc["system"].get("choice") or {}
                note = norm(c.get("ancestryNote", ""))
                pick = next((o for o in ch.get("options", []) if note and (norm(o["name"]).split(" (")[0] in note or note.split(",")[0] in norm(o["name"]))), None)
                label = anc["name"] + (f" ({pick['name'].split(' (')[0]})" if pick else "")
                anc_item["name"] = label
                def extras(t):
                    # As progression.mjs traitExtras: uses, buttons, save, damage and effects ("@choice": the pick's type).
                    ty = lambda v: (pick or {}).get("damageType", "") if v == "@choice" else v
                    out = {}
                    if t.get("uses"):
                        u = t["uses"]; out["uses"] = {"value": u["max"], "max": u["max"], "per": u.get("per", ""), "formula": u.get("formula", ""), "luck": u.get("luck", 0)}
                    if t.get("activities"):
                        out["activities"] = [{**a, **({"damageType": ty(a["damageType"])} if a.get("damageType") else {})} for a in t["activities"]]
                    for k in ("applies", "save", "damage"):
                        if t.get(k):
                            out[k] = t[k]
                    if t.get("damageType"):
                        out["damageType"] = ty(t["damageType"])
                    return out
                grants = [(t["name"], t["text"], t.get("rules", []), extras(t)) for t in anc["system"].get("traitList", [])]
                if pick:  # its resistances count; its speed is already in the sheet's speed
                    grants.insert(0, (f"{ch['label']}: {pick['name']}", pick["text"], [r for r in pick.get("rules", []) if r["key"] != "speed"], extras(pick)))
                for gi, (gname, gtext, grules, gextra) in enumerate(grants):
                    _id = fid("pregen-item", actor_id, f"anc-{gi}")
                    items.append({"_id": _id, "_key": f"!actors.items!{actor_id}.{_id}", "name": gname, "type": "ability", "img": anc.get("img", ""),
                                  "effects": [], "system": {"description": f"<p>{html.escape(gtext)}</p>", "kind": "ancestry", "level": 1,
                                                            "className": label, "rules": grules, **gextra},
                                  "flags": {SYS: {"grantedBy": anc_item["_id"], "source": f"{anc_item['_id']}.{gname}"}}})
                for gi, t in enumerate(t for t in anc["system"].get("traitList", []) if t.get("weapon")):
                    w = t["weapon"]; _id = fid("pregen-item", actor_id, f"anc-w{gi}")
                    items.append({"_id": _id, "_key": f"!actors.items!{actor_id}.{_id}", "name": w["name"], "type": "weapon", "img": "systems/arneyan/assets/icons/action-fist.svg",
                                  "effects": [], "system": {"damage": w["damage"], "damageType": w["damageType"], "ability": "str", "ranged": False, "traits": "Subdual", "equipped": True, "slots": 0,
                                                            "description": f"<p>{html.escape(w['name'])} unarmed strike ({html.escape(anc['name'])}): {w['damage']} + Strength modifier. Like any unarmed strike it deals subdual damage unless a feature says otherwise (Codex).</p>"},
                                  "flags": {SYS: {"grantedBy": anc_item["_id"], "source": f"{anc_item['_id']}.{w['name']}"}}})
                anc_item["flags"][SYS] = {"ancestry": {"choice": pick["name"] if pick else "", "family": "", "applied": {}}}
            else:
                miss("ancestry", c["ancestry"])

            # Kit (named "The Heavy Hand (Fighter)", or "Deity: Ilmater (The Winter's Solace) (Cleric)").
            base_cls = re.sub(r"\s*\(.*", "", c["class"])
            want = norm(re.sub(r"(?i)^(patron|deity|path|kit):\s*", "", c.get("kit", "")).split(",")[0])
            words = lambda t: set(re.findall(r"[a-z0-9']+", t)) - {"the", "of", "and"}
            # A kit the books renamed (v0.10.56: "Dul Khagul Shieldbearer" is Shield-Wall) by its old name.
            want = KIT_RENAMES.get((want, norm(base_cls)), want)
            note = norm(c.get("classNote", ""))
            kit = None
            for k in kits:
                kn = norm(k["name"])
                if not kn.endswith(f"({norm(base_cls)})"):
                    continue
                stem = kn[: -len(f"({norm(base_cls)})")].strip()
                if want and (stem == want or stem.startswith(want) or want in stem or words(want) <= words(stem)
                             or (note and stem.startswith("deity:") and note in stem)):
                    kit = k
                    break
            if kit:
                kit_item = copy("kits", kit, actor_id, "kit")
                items.append(kit_item)
                for idx, f in enumerate(kit["system"].get("features", [])):
                    if f.get("level", 1) > c["level"]:
                        continue
                    _id = fid("pregen-item", actor_id, f"kitf-{idx}")
                    items.append({"_id": _id, "_key": f"!actors.items!{actor_id}.{_id}", "name": f["name"], "type": "ability",
                                  "img": kit.get("img", "icons/svg/book.svg"), "effects": [],
                                  "system": {"description": f.get("description", ""), "kind": "class", "level": f.get("level", 1),
                                             "className": kit["name"], "rules": f.get("rules", []), "toggle": bool(f.get("toggle")),
                                             "active": False, "applies": f.get("applies", []),
                                             # As on a grant in Foundry (progression.mjs): uses, save, damage, activities.
                                             **{k: f[k] for k in ("uses", "save", "damage", "damageType", "activities") if f.get(k)}},
                                  "flags": {SYS: {"grantedBy": kit_item["_id"], "source": f"{kit_item['_id']}.{idx}",
                                                  **({"replaces": f["replaces"]} if f.get("replaces") else {})}}})
                    # The class feature this one replaces goes (Embolden for Steadfast Courage), as in Foundry.
                    if f.get("replaces"):
                        items[:] = [i for i in items if not (i["name"] == f["replaces"] and i.get("flags", {}).get(SYS, {}).get("grantedBy") == cls["_id"])]
            elif c.get("kit"):
                miss("kit", c["kit"])

            # Feats
            for i, f in enumerate(c.get("feats", [])):
                d = feats.find(f["name"])
                if d:
                    it = copy("feats", d, actor_id, f"feat-{i}", levelTaken=feat_level(f, c.get("level", 0)))
                    # The starting cap of 18 moved its point elsewhere ("+1 Strength, moved to Wisdom by the starting cap").
                    text = re.sub(r"<[^>]+>", " ", f"{c.get('abilitiesText', '')} {c.get('abilitiesHtml', '')} {f.get('note', '')}")
                    mv = re.search(rf"{re.escape(f['name'])}.{{0,80}}?moved to (\w+) by the starting cap", text, re.I)
                    names = {"strength": "str", "dexterity": "dex", "constitution": "con", "intelligence": "int", "wisdom": "wis", "charisma": "cha"}
                    if mv and mv.group(1).lower() in names and isinstance(it["system"].get("abilityChoice"), dict):
                        it["system"]["abilityChoice"]["moved"] = names[mv.group(1).lower()]
                    elif mv and mv.group(1).lower() in names:
                        it["system"]["abilityChoice"] = {"options": [], "value": "", "moved": names[mv.group(1).lower()]}
                    items.append(it)
                else:
                    items.append(plain_item(actor_id, f"feat-{i}", f["name"], "ability", para(f.get("note", "")), kind="other"))

            # Skills (NWPs)
            for i, s in enumerate(c.get("skills", [])):
                d = skills.find(s["name"])
                if d:
                    items.append(copy("skills", d, actor_id, f"skill-{i}", tier=s.get("tier", "trained")))
                else:
                    miss("skill", s["name"])
            # Books v0.10.49 (K57): a Rogue's Thief Skills (Master from 5th, Climb with Dexterity); an Assassin's Traps (Master from 7th).
            thief = {"Rogue": (["Lockpicking", "Traps", "Pick Pocket", "Climb"], 5), "Assassin": (["Traps"], 7)}.get(c.get("class"))
            have = {s["name"] for s in c.get("skills", [])}
            for j, name in enumerate(thief[0] if thief else []):
                if name in have:
                    continue
                d = skills.find(name)
                if not d:
                    miss("skill", name)
                    continue
                it = copy("skills", d, actor_id, f"thief-{j}", tier="master" if int(c.get("level", 1)) >= thief[1] else "trained")
                if c.get("class") == "Rogue" and name == "Climb":
                    it["system"]["ability"] = "dex"
                it.setdefault("flags", {}).setdefault("arneyan", {})["thiefSkill"] = True
                items.append(it)

            # Weapons and armour, worn and ready.
            for i, w in enumerate(c.get("weapons", [])):
                if re.search(r"(?i)\bcantrip\b", w["name"]):
                    continue  # a cantrip's attack line: the spell is on the sheet
                d = gear.find(w["name"])
                extra = {"equipped": True, "quantity": max(1, int(w.get("qty") or 1))}
                if w.get("magic"):
                    extra["magic"] = int(w["magic"])
                if d and d["type"] == "weapon":
                    items.append(fit_slots(named_weapon(copy("equipment", d, actor_id, f"w-{i}", **extra), w.get("named")), w))
                elif d:  # Alchemist's Fire and the like: thrown gear, not a weapon
                    items.append(fit_slots(copy("equipment", d, actor_id, f"w-{i}", quantity=extra["quantity"]), w))
                else:
                    miss("weapon", w["name"])
                    items.append(fit_slots(plain_item(actor_id, f"w-{i}", w["name"], "equipment", para(w.get("notes", "")), quantity=extra["quantity"]), w))
            for i, a in enumerate(c.get("armour", [])):
                d = gear.find(a["name"])
                extra = {"equipped": True}
                if a.get("magic"):
                    extra["magic"] = int(a["magic"])
                if d and d["type"] == "armour":
                    items.append(fit_slots(copy("equipment", d, actor_id, f"a-{i}", **extra), a))
                else:
                    miss("armour", a["name"])
                    items.append(plain_item(actor_id, f"a-{i}", a["name"], "equipment", para(a.get("notes", "")), slots=a.get("slots", 1)))
            for i, g in enumerate(c.get("gear", [])):
                if re.match(r"(?i)coin purse|coins?\b", g["name"]):
                    continue  # the coins are on the sheet's currency
                d = gear.find(g["name"])
                qty = max(1, int(g.get("qty") or 1))
                worn = bool(re.search(r"(?i)\bworn\b|^ring of|^amulet|^cloak of|^boots of|^bracers", g["name"]))
                if d:
                    items.append(fit_slots(copy("equipment", d, actor_id, f"g-{i}", quantity=qty, **({"equipped": True} if worn else {})), g))
                else:
                    items.append(plain_item(actor_id, f"g-{i}", g["name"][:1].upper() + g["name"][1:], quantity=qty,
                                            slots=float(g.get("slots", 1)) / qty if qty > 1 else g.get("slots", 1)))

            # Spells: cantrips and prepared ones ready, the rest in the book.
            sp = c.get("spells") or {}
            seen = set()
            known_ready = not (sp.get("prepared") or [])  # a caster with no "prepared" list casts what it knows
            for group, prepared in (("cantrips", True), ("prepared", True), ("known", known_ready)):
                for n in sp.get(group, []) or []:
                    n = re.sub(r"\s*\((?:\d\w\w|book|ritual|cantrip)[^)]*\)|\*", "", n).strip()
                    if not n or n.lower() in seen:
                        continue
                    seen.add(n.lower())
                    d = spells.find(n)
                    if not d and any(norm(i["name"]) == norm(n) for i in items if i["type"] == "ability"):
                        continue  # a class feature (Eldritch Blast), already on the sheet
                    if d:
                        items.append(copy("spells", d, actor_id, f"sp-{n}", prepared=prepared, className=c["class"]))
                    else:
                        # Class-only spells (the Witch's hexes) aren't separate items yet: a note on the sheet instead.
                        miss("spell", n)
                        items.append(plain_item(actor_id, f"sp-{n}", f"{n} ({base_cls} spell)", "ability",
                                                f"<p>A {html.escape(base_cls)} spell; its full text is in the {html.escape(base_cls)} class entry.</p>", kind="other"))

            # Thick Hide (+2 AC in light armour or none) is only a reminder in the engine, which can't tell the armour
            # worn. A pregen's armour is fixed, so when it starts in light armour or none, the bonus counts on that
            # actor, as the printed sheet counts it (Jacob's Well, 8 Nov 2026: Kavra's studded leather).
            body = [i for i in items if i["type"] == "armour" and i["system"].get("category") not in ("shield", None)]
            if all(i["system"].get("category") == "light" for i in body):
                for it in items:
                    if it["name"] == "Thick Hide" and it.get("flags", {}).get(SYS, {}).get("grantedBy") == cls["_id"]:
                        for r in it["system"].get("rules") or []:
                            if r.get("key") == "ac" and r.get("when"):
                                r.pop("when")

            # Biography: the printed sheet's own words.
            # A ready-made character (Kieran, 6 Dec 2026) has no seat at a one-shot: its role, and a Hook, not "Tonight".
            ready = c["adventure"] == "Ready-made characters"
            head = f"<p><em>{html.escape(c['adventure'])}" + (f" · {html.escape(c['folder'])}" if c.get("folder") else "") + \
                   (f" · {html.escape(c.get('role', ''))}" if ready else f" · Seat {c['seat']}, {html.escape(c.get('role', ''))}") + "</em></p>"
            bio = head + para(c.get("personality"))
            if c.get("hook"):
                bio += f"<p><strong>{'Hook' if ready else 'Tonight'}:</strong> {html.escape(c['hook'])}</p>"
            if c.get("inAFight"):
                bio += f"<h3>In a fight</h3>{para(c['inAFight'])}"
            # Kept to the rules as they stand (8 Nov 2026, Jacob's Well prep), not to the old printed sheet.
            story = f"<h3>Abilities</h3>{ability_html(c)}"
            if sp.get("notes"):
                story += f"<h3>Casting</h3>{para(sp['notes'])}"
            if c.get("acBreakdown"):
                story += f"<p><strong>Armour Class on the sheet:</strong> {html.escape(c['acBreakdown'])}</p>"

            # The sheet's scores already include feat bonuses (Toughness +1 Con): once a feat's effect is approved and
            # adds the point itself, take it off the base so the total still matches the printed sheet.
            a = dict(c["attributes"])
            for it in items:
                if it["type"] != "feat":
                    continue
                moved = (it["system"].get("abilityChoice") or {}).get("moved") or ""
                for r in it["system"].get("rules", []) or []:
                    m = re.match(r"ability\.(str|dex|con|int|wis|cha)$", str(r.get("key", "")))
                    if m and not r.get("when") and re.fullmatch(r"-?\d+", str(r.get("value", "")).strip()):
                        # A point moved by the starting cap is counted where it went.
                        k = moved if moved and int(r["value"]) > 0 else m.group(1)
                        a[k] = int(a[k]) - int(r["value"])
            # The same for HP: the printed maximum already counts Toughness (+1 per level) and Hag's Vigour (+class level),
            # and the sheet adds those rules to the stored maximum, so the stored one leaves them out.
            hp_max = int(c["hpMax"]) - hp_from_rules(items, int(c["level"]))
            fill_uses(items, int(c["level"]), c["attributes"])
            size = (anc or {}).get("system", {}).get("size", "medium")
            img = cls_doc.get("img") or "icons/svg/mystery-man.svg"
            actor = {
                "_id": actor_id, "_key": f"!actors!{actor_id}", "name": c["name"], "type": "character", "img": img,
                "folder": fold[(c["adventure"], c.get("folder", ""))], "sort": c.get("seat", 0) * 100,
                "system": {
                    "abilities": {k: {"value": int(a[k])} for k in ("str", "dex", "con", "int", "wis", "cha")},
                    "luck": {"value": int(c.get("luck", 12)), "start": int(c.get("luck", 12)), "max": 20},
                    "attributes": {"hp": {"value": int(c["hpMax"]), "max": hp_max, "temp": 0},
                                   "speed": int(c.get("speed") or (anc or {}).get("system", {}).get("speed", 30))},
                    # Sheets written before the silver standard convert; a sheet written since says so ("silverStandard").
                    "currency": (lambda cur: cur if c.get("silverStandard") else silver_standard(cur))({k: int((c.get("coins") or {}).get(k, 0) or 0) for k in ("pp", "gp", "sp", "cp")}),
                    "details": {"alignment": c.get("alignment", ""), "deity": c.get("classNote", "") if base_cls in ("Cleric", "Paladin") else "",
                                "size": size, "languages": ", ".join(c.get("languages", [])), "biography": bio, "backgroundStory": story},
                },
                "items": items, "effects": [],
                "prototypeToken": {"name": c["name"].split('"')[-1].strip() or c["name"], "actorLink": True, "disposition": 1,
                                   "texture": {"src": img}, "displayBars": 20, "bar1": {"attribute": "attributes.hp"},
                                   "sight": {"enabled": True, "range": 0, "visionMode": "basic"},
                                   "width": 0.5 if size == "tiny" else 2 if size == "large" else 1,
                                   "height": 0.5 if size == "tiny" else 2 if size == "large" else 1},
                "ownership": {"default": 0},
                "flags": {SYS: {"pregen": {"adventure": c["adventure"], "seat": c.get("seat"), "role": c.get("role", ""),
                                           "sheet": {"ac": c.get("ac"), "saves": c.get("saves"), "bth": c.get("bth"), "hp": c.get("hpMax")}}}},
            }
            write(pack_for(c["adventure"]), actor)
            if c["adventure"] not in RETIRED:
                report["made"] += 1
    return report
