"""Monsters & Treasure: every stat block in /tmp/hb/mm/*.txt as an NPC actor in the "monsters" pack.

Stat block lines (the books' own DSL):
  = Name | Size type (subtype) | Level [solo]
  hd 3d6 · ac 15 · mv 30ft · mor 8 · tr R · no 2d6 · ab 15 14 14 12 10 13 (Str Dex Con Int Wis Cha)
  sk Perception (Master), Stealth · hp 135 (override) · atk ... · sp Name: text (repeated) · gm text
Saves (books v0.10.5): the attribute modifier + half the Level (minimum 1), Constitution for Fortitude, Dexterity for
Reflex and Wisdom for Will; Level ¼ and ½ count as 1 and Mythic as 30. (The older `sv`/`svx` lines still read.)
Skills: a listed skill adds the modifier (at least +1); Master also rolls with Advantage. HP: the HD average unless hp
overrides it.
Attacks become weapon items; special abilities become ability items whose text links saves, damage,
conditions and spells so the GM can click them.
"""
from senses_add import added_senses, dragon_blindsight, match_5e
import glob, html, json, math, os, re
from lib import actor, folder, OUT, fid
from icons import icon
import solo_types

import booksite
SRC = booksite.path("MT")
FILES = ["humanoids", "animals", "undead", "fiends_fey_elementals", "aberrations_monstrosities", "dragons_giants", "constructs_oozes_plants"]
DAMAGE = ["slashing", "piercing", "bludgeoning", "fire", "cold", "lightning", "thunder", "acid", "poison", "necrotic", "radiant", "psychic", "force"]
CONDITIONS = {"Blinded": "blinded", "Burning": "burning", "Charmed": "charmed", "Deafened": "deafened", "Dominated": "dominated",
              "Frightened": "frightened", "Terrified": "terrified", "Incapacitated": "incapacitated", "Invisible": "invisible", "Paralysed": "paralysed",
              "Petrified": "petrified", "Poisoned": "poisoned", "Prone": "prone", "Restrained": "restrained", "Stunned": "stunned",
              "Unconscious": "unconscious", "Sickened": "poisoned",
              # HB v0.10.103's new conditions.
              "Unbalanced": "unbalanced", "Dazed": "dazed", "Dazzled": "dazzled", "Addled": "addled", "Fascinated": "fascinated", "Bleeding": "bleeding",
              # HB 0.10.179: Grappled (counts as Restrained).
              "Grappled": "grappled"}
CONDITION_IMMUNE = {"charm": "charmed", "fear": "frightened", "frighten": "frightened", "unconscious": "unconscious", "paralyse": "paralysed", "paralysis": "paralysed", "poisoned": "poisoned",
                    "petrif": "petrified", "stun": "stunned", "blind": "blinded", "deafen": "deafened", "prone": "prone",
                    "grappl": "grappled"}   # HB 0.10.179: the Ghost Dragons' "Cannot be Exhausted or Grappled"
SAVE = {"fortitude": "fort", "reflex": "ref", "will": "will"}
# Skills a stat block names that aren't Skills (NWP) in the Player's Handbook: named attribute checks.
CHECK_SKILLS = {"Perception": "wis", "Stealth": "dex", "Deception": "cha", "Insight": "wis", "Intimidation": "cha",
                "Persuasion": "cha", "Performance": "cha", "Athletics": "str", "Investigation": "int",
                # M&T v0.10.63 (the Bheur Hag): Nature is no Handbook skill; a Wisdom check, as Perception and Insight.
                "Nature": "wis", "Sleight of Hand": "dex"}
ABIL_KEYS = ("str", "dex", "con", "int", "wis", "cha")
ABIL_NAMES = {"str": "Strength", "dex": "Dexterity", "con": "Constitution", "int": "Intelligence", "wis": "Wisdom", "cha": "Charisma"}
SAVE_ABIL = (("fort", "con"), ("ref", "dex"), ("will", "wis"))


SIZE_RUN = r"^(?:(?:tiny|small|medium|large|huge|gargantuan)\s+(?:or\s+)?)+"


def size_and_type(typ):
    """"Small or Medium construct" -> ("medium", "construct"): the larger size named, and the type after the sizes."""
    run = re.match(SIZE_RUN, typ, re.I)
    words = re.findall(r"tiny|small|medium|large|huge|gargantuan", run.group(0).lower()) if run else []
    order = ["tiny", "small", "medium", "large", "huge", "gargantuan"]
    return (max(words, key=order.index) if words else "medium"), re.sub(SIZE_RUN, "", typ, flags=re.I)


def ability_mod(score):
    """The Arneyan Modifier Table (config.mjs)."""
    for hi, m in ((0, -5), (2, -4), (3, -3), (5, -2), (8, -1), (12, 0), (15, 1), (17, 2), (18, 3), (20, 4), (22, 5), (25, 6), (27, 7), (29, 8)):
        if score <= hi:
            return m
    return 9


def save_level(lv):
    """The Level saves count: ¼ and ½ count as 1, Mythic as 30."""
    return {"¼": 1, "½": 1, "Mythic": 30}.get(lv) or int(lv)


# Made from the spell before Monsters & Treasure had them (0.10.43): the same ids, so copies already in a world match.
KEEP_IDS = {"Animated Object": "AnimObjMedium001", "Animated Object, Large": "AnimObjLarge0001"}
# Renamed monsters keep the ids (and earlier saves) of their old name. M&T v0.10.46 (K59): Skeleton Warrior.
# By pack: a creature the books renamed keeps the ids its old name gave. The second is Keeps & Kingdoms' (v0.5.4).
OLD_NAMES = {("monsters", "Bone Legionary"): "Skeleton Warrior", ("kk-monsters", "Orc Bloodchief"): "Orc Warchief"}
SKILL_DOCS = {}


def load_skills():
    for f in glob.glob(os.path.join(OUT, "skills", "items_*.json")):
        d = json.load(open(f))
        SKILL_DOCS[d["name"]] = d


def skill_items(line):
    """"Perception (Master), Stealth" -> skill items, trained or master. A Skill (NWP) is copied from the compendium;
    Perception, Stealth and the like are named attribute checks, made here."""
    out = []
    for raw in [x.strip() for x in line.split(",") if x.strip()]:
        master = "(master)" in raw.lower()
        name = re.sub(r"\s*\(master\)", "", raw, flags=re.I).strip()
        tier = "master" if master else "trained"
        d = SKILL_DOCS.get(name)
        if d:
            sysd = json.loads(json.dumps(d["system"]))
            sysd["tier"] = tier
            out.append({"name": d["name"], "type": "skill", "img": d["img"], "system": sysd, "effects": [],
                        "_stats": {"compendiumSource": f"Compendium.arneyan.skills.Item.{d['_id']}"}})
            continue
        ab = CHECK_SKILLS.get(name)
        assert ab, f"unknown monster skill: {name}"
        out.append({"name": name, "type": "skill", "img": icon("skill", ab),
                    "system": {"description": f"<p>{'An' if name[:1] in 'AEIOU' else 'A'} {name} check: a {ABIL_NAMES[ab]} check the creature is trained in.</p>",
                               "source": {"book": "mt", "page": 0}, "ability": ab, "tier": tier}})
    return out


SIZE = {"tiny": ("tiny", 0.5), "small": ("small", 1), "medium": ("medium", 1), "large": ("large", 2), "huge": ("huge", 3), "gargantuan": ("gargantuan", 4)}

# Token art: game-icons.net glyphs by name keyword, then by creature type.
NAME_GLYPH = [
    (r"kobold", "lizardman"), (r"goblin|hobgoblin|bugbear", "goblin-head"), (r"orc|orog", "orc-head"), (r"troll", "troll"),
    (r"dragon|drake|wyrm", "dragon-head"), (r"wyvern", "wyvern"), (r"wolf|worg|jackal", "wolf-head"), (r"bear(?!ded)", "bear-head"),
    (r"spider", "spider-face"), (r"skeleton", "skeleton"), (r"zombie", "shambling-zombie"), (r"ghost|spectre|specter|wraith|banshee|haunt|shadow", "ghost"),
    (r"vampire", "vampire-dracula"), (r"mummy", "mummy-head"), (r"giant", "giant"), (r"ogre", "ogre"), (r"snake|serpent|naga|cobra|viper|python", "snake"),
    (r"rat\b|rats\b", "rat"), (r"bat\b|bats\b", "bat"), (r"horse|pony|warhorse|mule|nightmare", "horse-head"), (r"boar", "boar"),
    (r"lion|tiger|panther|leopard|cat\b|sabre", "lion"), (r"eagle|hawk|vulture|raven|owl|bird|roc\b", "eagle-head"),
    (r"shark", "shark-fin"), (r"octopus|squid|kraken", "octopus"), (r"crab", "crab"), (r"scorpion", "scorpion"), (r"beetle", "beetle-shell"),
    (r"wasp|bee\b|hornet", "wasp-sting"), (r"\bants?\b", "ant"), (r"frog|toad", "frog"), (r"crocodile|alligator|lizard", "lizard-tongue"),
    (r"mimic", "mimic-chest"), (r"ooze|pudding|jelly|slime|cube", "slime"), (r"golem", "golem-head"), (r"treant|tree|blight|shambling", "vine-whip"),
    (r"myconid|shrieker|fung|violet", "mushroom-gills"), (r"imp\b|quasit", "imp"), (r"devil|demon|fiend|balor|pit|marilith|hezrou|vrock|glabrezu", "devil-mask"),
    (r"angel|deva|planetar|solar", "angel-wings"), (r"pixie|sprite|dryad|fairy|satyr|nymph", "fairy"), (r"unicorn", "unicorn"), (r"pegasus", "pegasus"),
    (r"griffon|griffin|hippogriff", "griffin-symbol"), (r"hydra", "hydra"), (r"medusa", "medusa-head"), (r"gargoyle", "gargoyle"),
    (r"minotaur", "minotaur"), (r"centaur", "centaur"), (r"harpy", "harpy"), (r"cyclops", "cyclops"), (r"werewolf|lycan|wererat|weretiger|werebear|wereboar", "werewolf"),
    (r"elephant|mammoth", "elephant-head"), (r"ape|gorilla", "gorilla"), (r"deer|elk|stag", "deer-head"), (r"bull|ox\b|bison|cattle", "bull-horns"),
    (r"goat|ram\b", "ram"), (r"hyena|gnoll", "hyena-head"), (r"badger", "badger"), (r"dinosaur|rex|allosaur|triceratops|pteranodon", "dinosaur-rex"),
    (r"salamander", "salamander"), (r"merfolk|merrow|mermaid|sahuagin", "mermaid"), (r"jellyfish", "jellyfish"), (r"worm|purple", "worm-mouth"),
    (r"centipede", "centipede"), (r"chimera|manticore|sphinx", "egyptian-sphinx"), (r"lich|necromancer|cultist|priest|acolyte|mage|wizard|warlock", "hooded-figure"),
    (r"bandit|thug|thief|assassin|spy", "bandit"), (r"pirate|sailor", "pirate-skull"), (r"knight|guard|soldier|veteran|gladiator|captain", "knight-banner"),
    (r"elemental|fire\b|flame", "fire-silhouette"), (r"water", "water-splash"), (r"air\b|wind|djinni", "tornado"), (r"earth|xorn|galeb", "rock-golem"),
    (r"eye|beholder|spectator", "all-seeing-eye"), (r"mind flayer|flayer|aboleth|brain", "brain-tentacle"), (r"hag", "witch-face"),
]
TYPE_GLYPH = {"beast": "paw", "humanoid": "person", "monstrosity": "tentacles-skull", "dragon": "dragon-head", "undead": "skeleton",
              "fiend": "devil-mask", "elemental": "fire-silhouette", "aberration": "all-seeing-eye", "plant": "vine-whip",
              "construct": "golem-head", "giant": "giant", "fey": "fairy", "celestial": "angel-wings", "ooze": "slime"}


def glyph_for(name, typ):
    n = name.lower()
    for pat, g in NAME_GLYPH:
        if re.search(pat, n):
            return g
    t = typ.lower()
    for k, g in TYPE_GLYPH.items():
        if k in t:
            return g
    return "monster-grasp"


def load(path):
    mons, cur, group = [], None, ""
    for ln in open(path, encoding="utf-8").read().split("\n"):
        ln = ln.rstrip()
        if not ln.strip() or ln.startswith("#"):
            continue
        if ln.startswith("== "):
            group = ln[3:].strip(); continue
        if ln.startswith("~ "):
            continue
        if ln.startswith("= "):
            name, typ, cl = [x.strip() for x in ln[2:].split("|")]
            cur = {"name": name, "type": typ, "cl": cl, "f": {}, "sp": [], "gm": "", "group": group}
            mons.append(cur); continue
        k, _, v = ln.partition(" ")
        if k == "sp":
            cur["sp"].append(v.strip())
        elif k == "gm":
            cur["gm"] = v.strip()
        else:
            cur["f"][k] = v.strip()
    return mons


def parse_hd(s):
    m = re.fullmatch(r"(½|\d+)d(\d+)([+-]\d+)?", s.strip())
    if not m:
        return None
    n = 0.5 if m.group(1) == "½" else int(m.group(1))
    d = int(m.group(2)); b = int(m.group(3) or 0)
    return n, max(1, math.floor(n * (d + 1) / 2) + b)


def named_type(name):
    """A damage type named in an attack or ability's name ("Acid Spray", "lightning bolt")."""
    m = re.search(r"\b(" + "|".join(DAMAGE) + r")\b", name.lower())
    return m.group(1) if m else ""


def damage_type_of(name):
    n = name.lower()
    if named_type(n):
        return named_type(n)
    if re.search(r"bite|tusk|horn|gore|sting|spear|arrow|bow|dagger|javelin|pike|pick|trident|fang|beak|spike|spine|quill|lance|rapier|bolt|stinger|needle|dart|jaws|mandible|fork|harpoon|hook|snake hair", n):
        return "piercing"
    if re.search(r"claw|talon|scimitar|sword|axe|scythe|blade|sickle|glaive|halberd|whip|rake", n):
        return "slashing"
    return "bludgeoning"


def attack_segments(atk):
    """The attack line's segments, each with the form it is used in (or ""). "claws +6 (2d4+3), or spear +6 (1d6+3)
    in human form": the "or" goes, and a form named at the end covers every option from the first "or" on (M&T
    v0.10.46: the Werewolf's spear; the Weretiger's scimitar or longbow)."""
    out = []
    for seg in split_top(atk):
        alt = bool(re.match(r"or\s+", seg))
        seg = re.sub(r"^or\s+", "", seg)
        form = ""
        # "(goblin form) shortsword +6 (1d6+3)" (the Barghest, M&T v0.10.48): the form leads.
        lead = re.match(r"\((\w+) form\)\s+", seg)
        if lead:
            seg, form = seg[lead.end():], lead.group(1)
        fm = re.search(r"\s+in (\w+) form\s*$", seg)
        if fm:
            seg, form = seg[:fm.start()], fm.group(1)
        out.append([seg, form, alt])
    if out and out[-1][1]:
        first_or = next((k for k, o in enumerate(out) if o[2]), len(out) - 1)
        for o in out[first_or:]:
            o[1] = out[-1][1]
    return [(o[0], o[1], o[2]) for o in out]


def split_top(s, seps=(", ", " or ")):
    """Split on separators that are not inside brackets."""
    out, depth, buf, i = [], 0, "", 0
    while i < len(s):
        c = s[i]
        if c == "(":
            depth += 1
        elif c == ")":
            depth -= 1
        hit = next((sep for sep in seps if depth == 0 and s.startswith(sep, i)), None)
        if hit:
            # A bare " or " keeps its word, so the next segment knows it's an alternative.
            out.append(buf.strip()); buf = "or " if hit == " or " else ""; i += len(hit); continue
        buf += c; i += 1
    if buf.strip():
        out.append(buf.strip())
    return out


SPELLS = {}


SPELL_DOCS = {}


def load_spells():
    for f in glob.glob(os.path.join(OUT, "spells", "items_*.json")):
        d = json.load(open(f))
        SPELLS[d["name"].lower()] = d["_id"]
        SPELL_DOCS[d["name"].lower()] = d
    # A renamed spell's old name still finds it (HB 0.10.110: Magic Missile is Jorhim's Magic Missile).
    _r = json.load(open(os.path.join(os.path.dirname(__file__), "data", "spell_renames.json")))
    for new, old in [*_r["renames"].items(), *((n, o) for o, n in _r.get("merged", {}).items())]:
        if new.lower() in SPELL_DOCS:
            SPELLS.setdefault(old.lower(), SPELLS[new.lower()])
            SPELL_DOCS.setdefault(old.lower(), SPELL_DOCS[new.lower()])


def spell_items(text):
    """Copies of the spells a Spellcasting or Innate line names, so the GM can cast them from the sheet.
    Innate spells carry their frequency in the name ("Suggestion (3/day)")."""
    out = []
    freq = ""
    for chunk in re.split(r"(?<=\.)\s+", text):
        fm = re.match(r"(At will|\d+/day(?: each)?|Once per day(?: each)?|Twice per day(?: each)?)\s*:", chunk, re.I)
        if fm:
            # M&T v0.10.46 (K59, the Ogre Mage): "Once per day each: ...".
            freq = re.sub(r"(?i)once per day", "1/day", re.sub(r"(?i)twice per day", "2/day", fm.group(1))).replace(" each", "")
        # Italic names (*fireball*), or (M&T v0.10.76 on) plain Title Case names in the list after the colon:
        # "1/day each: Fireball (Reflex DC 20), Mass Suggestion (Will DC 20)".
        names = re.findall(r"\*([^*]+?)\*", chunk)
        body = chunk.split(":", 1)[1] if ":" in chunk else chunk
        body = re.sub(r"\([^()]*\)", "", body.replace("*", ""))
        names += [x.strip(" .;") for x in re.split(r",|;|\band\b", body)] + [x.strip(" .;") for x in re.split(r",|;", body)]
        # "Wish granting a bargain ...", "Wish (for others only)": a known spell name at the start of a list entry.
        names += [m.group(1) for x in re.split(r",|;", body) for m in [re.match(r"\s*([A-Z][\w'/ -]*?)\s+(?:granting|for|on|at|only)\b", x)] if m]
        seen = set()
        names = [re.sub(r"^(?:\w+ (?:to \w+ )?)?add\s+", "", n.strip()) for n in names]   # "Orange to blue add Colour Spray"
        for n in names:
            d = SPELL_DOCS.get(n.lower().strip())
            if not d or d["_id"] in seen:
                continue
            seen.add(d["_id"])
            out.append({
                "name": d["name"] + (f" ({freq.lower() if freq.lower() == 'at will' else freq})" if freq else ""),
                "type": "spell", "img": d["img"], "system": json.loads(json.dumps(d["system"])),
                "effects": [], "flags": {"arneyan": {"frequency": freq}},
                "_stats": {"compendiumSource": f"Compendium.arneyan.spells.Item.{d['_id']}"}
            })
    return out


def enrich(text):
    """Make saves, damage, conditions and spells in rules text clickable."""
    t = html.escape(text, quote=False)
    t = re.sub(r"\*\*(.+?)\*\*", r"<strong>\1</strong>", t)

    def spell(m):
        name = m.group(1)
        sid = SPELLS.get(html.unescape(name).lower().strip())
        return f"@UUID[Compendium.arneyan.spells.Item.{sid}]{{{name}}}" if sid else f"<em>{name}</em>"
    t = re.sub(r"\*([^*]+?)\*", spell, t)
    check = lambda m: f"@Check[{SAVE[m.group(1).lower()]}|dc:{m.group(3)}]{{{m.group(1)}{m.group(2) or ''} DC {m.group(3)}}}"
    # "Will save (DC 27)" loses both brackets; "(Will DC 13)" keeps its own.
    t = re.sub(r"\b(Fortitude|Reflex|Will)( save)? \(DC (\d+)\)", check, t)
    # (not inside a label the line above already made: "{Will save DC 17}")
    t = re.sub(r"(?<!\{)\b(Fortitude|Reflex|Will)( save)?,? DC (\d+)", check, t)
    t = re.sub(r"\b(\d+d\d+(?:\s*[+-]\s*\d+)?) (" + "|".join(DAMAGE) + r")( damage)?",
               lambda m: f"@Damage[{m.group(1).replace(' ', '')} {m.group(2)}]{{{m.group(1)} {m.group(2)}{m.group(3) or ''}}}", t)
    t = re.sub(r"\b(" + "|".join(CONDITIONS) + r")\b", lambda m: f"@Condition[{CONDITIONS[m.group(1)]}]{{{m.group(1)}}}", t)
    # A venom whose damage is Poisoned's own each turn (the Imp's sting, books v0.10.33): the link puts Poisoned on with
    # its venom number, so the 1d6 comes at the start of each turn (counters.mjs turnDamageFor).
    t = re.sub(r"@Condition\[poisoned\](\{[^}]*\} \(@Damage\[1d6 poison\]\{[^}]*\} a turn)", r"@Condition[poisoned|1]\1", t)
    return t


def link_spells(text):
    """A Spellcasting or Innate line, enriched, with its plain spell names (M&T v0.10.76 on prints them without
    italics) as links to the Spells compendium: the spells spell_items finds in the line, longest name first, each
    linked once. They are held out of the text before the other links are made ("Burning Hands" is not the condition).
    The name as the compendium spells it is tried first, so a word of the prose before the list ("It can command
    undead. Typical spells: Command") is not taken for the spell; any other case is tried only if that finds nothing."""
    ids = {it["_stats"]["compendiumSource"].rsplit(".", 1)[-1] for it in spell_items(text)}
    # Every name that finds the spell: its own, and a renamed spell's old one (the M&T text's "Wall of Force").
    spells = sorted({(d["name"], d["_id"]) for d in SPELL_DOCS.values() if d["_id"] in ids}
                    | {(k, d["_id"]) for k, d in SPELL_DOCS.items() if d["_id"] in ids and k != d["name"].lower()}, key=lambda x: -len(x[0]))
    held = []
    for n, sid in spells:
        def hold(m, sid=sid):
            held.append(f"@UUID[Compendium.arneyan.spells.Item.{sid}]{{{html.escape(m.group(0), quote=False)}}}")
            return f"\x00{len(held) - 1}\x00"
        # Not an italic name (the italics pass links those), nor part of a longer word.
        pat = r"(?<![\w*'])" + re.escape(n) + r"(?![\w*'])"
        text, k = re.subn(pat, hold, text, count=1)
        if not k:
            text = re.sub(pat, hold, text, count=1, flags=re.I)
    return re.sub(r"\x00(\d+)\x00", lambda m: held[int(m.group(1))], enrich(text))


def uses_of(text):
    m = re.search(r"\b(once|twice|\d+ times|\d+/day)\b[^.]*?\b(per|a|each)?\s*(day|encounter|long rest|rest)\b", text, re.I)
    if not m:
        m2 = re.match(r"\s*(\d+)/day", text)
        if m2:
            return {"value": int(m2.group(1)), "max": int(m2.group(1)), "per": "day"}
        return {"value": 0, "max": 0, "per": ""}
    word = m.group(1).lower()
    n = 1 if word == "once" else 2 if word == "twice" else int(re.match(r"\d+", word).group(0))
    per = {"day": "day", "encounter": "encounter", "long rest": "rest", "rest": "rest"}[m.group(3).lower()]
    return {"value": n, "max": n, "per": per}


SPELL_LINE = re.compile(r"(Spellcasting|Innate)(?:\s*\(spell DC (\d+)\))?$")


def ability_item(name, text, img):
    sl = SPELL_LINE.match(name)
    if sl:
        # "Innate (spell DC 14)" (books v0.10.8, F1): the creature's spell DC. Older lines only give DCs on single
        # spells, and the highest counts. The spells themselves are added to the sheet.
        name = sl.group(1)
        named = sl.group(2) or (re.search(r"\bspell DC (\d+)", text) or [None, None])[1]
        text_dc = [int(named)] if named else [int(x) for x in re.findall(r"DC (\d+)", text)]
        if sl.group(2):
            text = f"Spell DC {sl.group(2)}. {text}"
        return {"name": "Innate Spellcasting" if name == "Innate" else name, "type": "ability", "img": img,
                "system": {"description": f"<p>{link_spells(text)}</p>", "source": {"book": "mt", "page": 0}, "kind": "monster",
                           "uses": {"value": 0, "max": 0, "per": ""}, "save": "", "dc": None, "damage": "", "damageType": "",
                           "level": 0, "className": "", "rules": [], "toggle": False, "active": False, "applies": []},
                "_dcs": text_dc}
    sv = re.search(r"\b(Fortitude|Reflex|Will)\b(?: save)?,? \(?DC (\d+)", text)
    # Damage only where the text says so: "2d6 fire", "2d6 fire damage" or "2d6 damage" (not "1d4 rounds" or "1d4 Strength").
    dmg = re.search(r"\b(\d+d\d+(?:\s*[+-]\s*\d+)?)\s+(?:(" + "|".join(DAMAGE) + r")\b|(?=damage\b))", text)
    dtype = dmg.group(2) if dmg and dmg.group(2) else ""
    # Poisoned's own 1d6 a turn (the Imp's sting) isn't damage the card should roll: the condition deals it each turn.
    if dmg and re.search(r"\bis Poisoned \(\d*d\d+ poison damage a turn", text):
        dmg, dtype = None, ""
    if not dmg:
        half = re.search(r"half of (\d+d\d+(?:\s*[+-]\s*\d+)?)", text)
        if half:
            dmg = half
    # "A rust monster's touch deals it 2d8 damage" (the Iron Golem's Lightning and Rust): damage it takes, untyped.
    if dmg and not dtype and not re.search(r"\bdeals it\b", text):
        dtype = named_type(name)
    if dmg and not dtype and re.search(r"constrict|buffet|throttle|trampl|crush|slam|gore|bite|claw|tail|stomp", name, re.I):
        dtype = damage_type_of(name)
    # M&T v0.10.50 (K65): "Villain Action 1 (Opener): *Twin Bellow.* ...": once a fight each, numbered for the solo rules.
    va = re.fullmatch(r"Villain Action ([123]) \((Opener|Crowd Control|Ultimate)\)", name)
    flags = {}
    if va:
        title = re.match(r"\*([^*]+?)\.?\*\s*", text)
        if title:
            name, text = f"{name}: {title.group(1).strip()}", text[title.end():]
        flags = {"arneyan": {"villainAction": int(va.group(1))}}
    return {
        "name": name, "type": "ability", "img": img, **({"flags": flags} if flags else {}),
        "system": {
            "description": f"<p>{enrich(text)}</p>", "source": {"book": "mt", "page": 0}, "kind": "monster",
            "uses": {"value": 1, "max": 1, "per": "encounter"} if va else uses_of(text), "save": SAVE[sv.group(1).lower()] if sv else "", "dc": int(sv.group(2)) if sv else None,
            "damage": dmg.group(1).replace(" ", "") if dmg else "",
            "damageType": dtype,
            "level": 0, "className": "", "rules": [], "toggle": False, "active": False, "applies": []
        }
    }


DICE = r"\d+(?:d\d+)?(?:\s*[+-]\s*\d+)?"
TYPES = "|".join(DAMAGE)


def damage_targets():
    """The Damage target by Level, from M&T's Level table (front.md: "| Level | HP | AC | Attack | Damage |" twice a row)."""
    out = {}
    for ln in open(os.path.join(SRC, "front.md"), encoding="utf-8"):
        cells = [c.strip() for c in ln.strip().strip("|").split("|")]
        if len(cells) == 10 and cells[0].isdigit() and cells[5].isdigit():
            out[int(cells[0])] = int(cells[4])
            out[int(cells[5])] = int(cells[9])
    assert sorted(out) == list(range(1, 25)), f"M&T Level table: {sorted(out)}"
    return out


def weapon_item(seg, base_attack, img):
    """"bite +6 (1d10+3 plus 2d8 poison, 10ft) x2" -> a weapon. A rider ("plus 2d8 poison") stays its own
    typed roll, linked in the description, so resistances apply to each part correctly."""
    # A note after the count stays a note: "bite +30 (3d10+9) ×3 (any three heads)" (Tiamat, M&T v0.10.48).
    m = re.match(r"(.+?)\s+([+-]\d+)\s*\(([^()]*)\)\s*(?:[x×]\s*(\d+))?\s*(?:\(([^()]*)\))?\s*$", seg)
    if not m:
        return None
    name, bonus, inner, times = m.group(1).strip(), int(m.group(2)), m.group(3), m.group(4)
    tail_note = (m.group(5) or "").strip()
    parts = [p.strip() for p in re.split(r",|;", inner)]
    dmg_txt = parts[0]
    rng, notes = "", []
    for p in parts[1:]:
        if re.fullmatch(r"\d+(?:/\d+)?\s*ft", p):
            rng = p
        elif p:
            notes.append(p)
    main = re.match(rf"({DICE})\s*({TYPES})?\s*(?:(?:plus|\+)\s+(.+))?$", dmg_txt)
    traits, desc, bonus_damage = [], "", []
    if main:
        base, dtype, rider = main.group(1).replace(" ", ""), main.group(2) or damage_type_of(name), main.group(3)
    else:
        base, dtype, rider = "0", damage_type_of(name), None
        traits.append(dmg_txt)
        desc = f"<p>On a hit: {enrich(dmg_txt)} (see the creature's abilities).</p>"
    if rider:
        rm = re.match(rf"({DICE})\s+({TYPES})", rider)
        um = re.fullmatch(r"(\d+d\d+(?:[+-]\d+)?)", rider.strip())
        if um:
            base = f"{base}+{um.group(1)}"
            rider = None
        elif rm:
            bonus_damage.append({"formula": rm.group(1).replace(" ", ""), "type": rm.group(2), "when": ""})
        else:
            traits.append(f"plus {rider}")
            desc = f"<p>On a hit: plus {enrich(rider)} (see the creature's abilities).</p>"
    if times:
        traits.append(f"{times} attacks")
    traits += notes + ([tail_note] if tail_note else [])
    label = name[0].upper() + name[1:] + (f" ×{times}" if times else "")
    return {
        "name": label, "type": "weapon", "img": img,
        "system": {
            "description": desc, "source": {"book": "mt", "page": 0}, "quantity": 1, "slots": 0, "price": "", "equipped": True,
            "damage": base, "damageType": dtype, "ability": "str",
            "ranged": bool(rng) and not re.search(r"dagger|javelin|spear|hand ?axe|trident|hammer", name, re.I), "range": rng,
            "magic": 0, "attackBonus": bonus - base_attack, "traits": ", ".join(traits), "bonusDamage": bonus_damage,
            "rules": [], "toggle": False, "active": False, "applies": []
        }
    }


def _words(txt):
    txt = re.sub(r"\bdamage\b|\bto\b", " ", txt)
    return [w.strip().lower() for w in re.split(r",|\band\b|\bor\b", txt) if w.strip()]


def _weapon_word(sentence, part):
    """Which weapons a resistance or immunity is against: non-magical, non-silvered, non-adamantine, or all weapons."""
    if "weapon" not in part:
        return None
    if "silver" in sentence:
        return "non-silvered"
    if "adamantine" in sentence:
        return "non-adamantine"
    if "non-magical" in part or "other weapons" in part:
        return "non-magical"
    return "weapons"


def traits_from(sp):
    resist, immune, vuln, senses = [], [], [], []
    for raw in sp:
        # "Blindsight 60ft, darkvision 120ft": a sense later in a list is in lower case (0.10.118: darkvision was lost).
        # M&T v0.10.103 (K387): "Deep darkvision 120ft" and "Low-light vision" are senses too (tokens.mjs reads them).
        for m in re.finditer(r"\b(deep darkvision|darkvision|truesight|blindsight|tremorsense) (\d+)\s*ft", raw, re.I):
            if m.group(1).lower() == "darkvision" and re.search(r"deep\s+$", raw[:m.start()], re.I):
                continue
            sense = f"{m.group(1).capitalize()} {m.group(2)}ft"
            if sense not in senses:
                senses.append(sense)
        if re.search(r"\blow-light vision\b", raw, re.I) and "Low-light vision" not in senses:
            senses.append("Low-light vision")
        s = re.sub(r"^[^:.;]{1,40}:\s*", "", raw).replace("nonmagical", "non-magical")
        for sent in [x.strip() for x in re.split(r"(?<=\.)\s+", s) if x.strip()]:
            sent = sent.rstrip(".")
            # Immunities
            for m in re.finditer(r"Immune to ([^;]+)", sent):
                # M&T v0.10.46 (K59, Green Slime): "Immune to weapons, and to spells other than those dealing fire or
                # cold damage": the exception isn't an immunity, and plain "weapons" means every weapon, magic too.
                what = re.split(r",?\s*(?:and\s+)?to spells other than\b", m.group(1))[0]
                for w in _words(what):
                    if w in DAMAGE:
                        immune.append(w)
                    elif w == "weapons":
                        immune.append("weapons")
                    elif "weapon" in w:
                        immune.append(_weapon_word(sent, w + " non-magical"))
                    else:
                        immune += [f"condition:{c}" for k, c in CONDITION_IMMUNE.items() if k in w]
            for m in re.finditer(r"cannot be ([^;]+)", sent, re.I):
                if re.search(r"\bwhile\b|\bunless\b", m.group(1)):
                    continue
                for w in _words(m.group(1)):
                    immune += [f"condition:{c}" for k, c in CONDITION_IMMUNE.items() if k in w]
            # Resistances: "Resistance 10 against non-magical weapons, and (Resistance) 5 to acid, cold ..."
            i = sent.find("Resistance ")
            if i >= 0:
                text = sent[i:]
                for chunk in re.split(r",?\s+and\s+(?=(?:Resistance\s+)?\d+\s+(?:to|against)\b)", text):
                    cm = re.match(r"(?:Resistance\s+)?(\d+)\s+(?:to|against)\s+(.*)", chunk)
                    if not cm:
                        continue
                    amt = cm.group(1)
                    for part in re.split(r",?\s+and\s+(?:to|against)\s+", cm.group(2)):
                        ex = re.match(r"all other damage except (.+)", part)
                        if ex:
                            skip = set(_words(ex.group(1)))
                            resist += [f"{d} {amt}" for d in DAMAGE if d not in skip]
                            continue
                        if "from spells" in part:
                            continue
                        # M&T v0.10.46 (K59, the Wraith): "Resistance 10 against non-magical weapons (5 against silvered
                        # ones)": non-silvered first, then the smaller one for silver (the first match is the one taken).
                        sv = re.search(r"\((\d+) against silvered ones\)", part)
                        if sv and "weapon" in part:
                            resist += [f"non-silvered {amt}", f"non-magical {sv.group(1)}"]
                            continue
                        ww = _weapon_word(sent, part)
                        if ww:
                            resist.append(f"{ww} {amt}")
                            continue
                        resist += [f"{w} {amt}" for w in _words(part) if w in DAMAGE]
            # Vulnerabilities
            for m in re.finditer(r"(?:[Tt]akes double damage from|[Vv]ulnerable to) ([^;(]+)", sent):
                vuln += [w for w in _words(m.group(1)) if w in DAMAGE]
    uniq = lambda xs: list(dict.fromkeys(x for x in xs if x))
    immune = uniq(immune)
    resist = [r for r in uniq(resist) if r.split()[0] not in immune]
    return resist, immune, uniq(vuln), uniq(senses)


_SENSE = r"(?:(?:Deep darkvision|Darkvision|Truesight|Blindsight|Tremorsense) \d+\s*ft|Low-light vision)"
SENSE_LEAD = rf"(?i)^{_SENSE}(?:,\s*{_SENSE})*(?:;[^.]*)?\.\s*"
DEFENCE = re.compile(r"^(?:Immune to|Resistance \d+|Cannot be|Takes double damage|Vulnerable to)", re.I)
# Reminder notes for common abilities, shown on the matching roll (situational, never applied automatically).
NOTES = {
    "Magic Resistance": [{"key": "adv.save", "value": "1", "when": "against spells and magical effects"}],
    "Pack Tactics": [{"key": "adv.attack", "value": "1", "when": "an ally is within 5ft of the target"}],
    "Sunlight Sensitivity": [{"key": "note.attack", "value": "Sunlight Sensitivity: Disadvantage in sunlight"}],
    # M&T v0.10.103 (K387): the Codex tiers, as the ancestries have them (reminders, by the GM's call on the light).
    "Severe Sunlight Sensitivity": [{"key": "adv.attack", "value": "-1", "when": "in direct sunlight (Severe Sunlight Sensitivity)"},
                                    {"key": "adv.check", "value": "-1", "when": "checks that rely on sight, in direct sunlight (Severe Sunlight Sensitivity)"}],
    "Mild Sunlight Sensitivity": [{"key": "adv.check", "value": "-1", "when": "checks that rely on sight, in direct sunlight (Mild Sunlight Sensitivity)"}],
}
# Rules read from an ability's text, whatever its name (M&T v0.10.30, B16/K24: Parry is the first melee attack against it
# each round at Disadvantage; the system counts the attacks).
TEXT_RULES = [
    (re.compile(r"^The first melee attack against it each round has (?:\*\*)?Disadvantage", re.I), [{"key": "adv.against.first.melee", "value": "-1"}]),
]


def sp_items(s, img):
    rest = re.sub(SENSE_LEAD, "", s.strip()).strip()
    if not rest:
        return []
    mm = re.match(r"([^:.;]{1,40}):\s*(.*)", rest)
    if mm:
        it = ability_item(mm.group(1).strip(), mm.group(2).strip(), img)
        it["system"]["rules"] = [dict(r) for r in NOTES.get(it["name"], [])]
        for rx, rules in TEXT_RULES:
            if rx.search(mm.group(2).strip()):
                it["system"]["rules"] += [dict(r) for r in rules]
        return [it]
    sentences = [x.strip() for x in re.split(r"(?<=\.)\s+", rest) if x.strip()]
    if all(DEFENCE.match(x) for x in sentences):
        return []
    if rest.lower().startswith("advantage on saves"):
        return [ability_item("Resilient", rest, img)]
    return [ability_item(sentences[0].rstrip(".")[:40], rest, img)]


DETECTION = {"Truesight": "seeAll", "Blindsight": "senseAll", "Tremorsense": "feelTremor"}


ADDED = {}


def vision_of(senses):
    """Token sight from the senses: Darkvision (or Truesight) N ft sees N ft in the dark; Deep darkvision the system's
    brighter mode; Low-light vision its own mode with no range (tokens.mjs works it out again on the table)."""
    rng = max([int(m.group(1)) for s in senses for m in re.finditer(r"(?:Darkvision|Truesight) (\d+)", s, re.I)] or [0])
    text = " ".join(senses)
    mode = ("deepDarkvision" if re.search(r"deep darkvision \d", text, re.I) else "darkvision") if rng else ("lowLight" if re.search(r"low-light", text, re.I) else "basic")
    return {"enabled": True, "range": rng, "visionMode": mode}


def detection_of(senses):
    """Truesight, Blindsight and Tremorsense as Foundry detection modes."""
    out = []
    for word, mode in DETECTION.items():
        m = re.search(word + r" (\d+)", " ".join(senses))
        if m:
            out.append({"id": mode, "range": int(m.group(1)), "enabled": True})
    return out


# Objects a creature can be turned into (Polymorph Any Object: helpless). Icons only; the creature keeps its own stats.
OBJECT_FORMS = ["teapot", "stone-block", "wooden-chair", "book-cover", "barrel", "flower-pot", "chest", "broom", "top-hat",
                "pumpkin", "stone-bust", "old-lantern", "leather-boot", "beer-stein", "acorn", "oak"]


CLASS_SLOTS = {}


def build(pack="monsters", entries=None):
    """The Bestiary from M&T's sources; or, given `entries` ([monster dicts as load() makes]), those into `pack`
    (Keeps & Kingdoms' creatures, R-F28)."""
    for f in glob.glob(os.path.join(OUT, "classes", "items_*.json")):
        d = json.load(open(f))
        if d["system"].get("slotTable"):
            table = d["system"]["slotTable"]
            # HB 0.10.140 (R-S79): the Wizard's table carries one more slot of every level because its slots hold
            # written spells. A monster that "casts as a wizard" writes no slots, so it keeps the table without that
            # slot (the cautious reading, F-R32).
            if d["name"] == "Wizard":
                table = [[row[0]] + [max(0, n - 1) for n in row[1:]] for row in table]
            CLASS_SLOTS.setdefault(d["name"], table)
    for g in OBJECT_FORMS:
        icon("form", g)
    load_spells()
    load_skills()
    global TARGETS
    TARGETS = damage_targets()
    # M&T v0.10.75 (R-B92): the nine solo types' villain actions and the Villain Action Damage table.
    front = open(os.path.join(SRC, "front.md"), encoding="utf-8").read()
    VA_TABLE = solo_types.damage_table(front)
    VA_SETS, ELEMENTS = solo_types.types(front)
    before = json.load(open(os.path.join(os.path.dirname(__file__), "data", "monster_saves_0102.json")))
    groups = {}
    count = 0
    if entries is None:
        entries = [m for fn in FILES for m in load(os.path.join(SRC, fn + ".txt"))]
    # M&T v0.10.84 (R-B140, MD17): the imperial dragons' flight is said once, in the chapter's intro, not on each block.
    # Each imperial dragon's description carries that sentence, so the GM has it on the sheet.
    intro = next((ln for ln in open(os.path.join(SRC, "dragons_giants.txt"), encoding="utf-8") if ln.startswith("~")), "") if pack == "monsters" else ""
    imperial = (re.search(r"The imperial dragons [^.]*\.", intro) or [""])[0]
    for m in [m for m in entries]:
        if True:
            g = m["group"]
            if g not in groups:
                groups[g] = folder(pack, g, type_="Actor", sort=len(groups) * 10, color="#2a1414")
            f = m["f"]
            cl = m["cl"]
            solo = "solo" in cl
            # Keeps & Kingdoms: "1 minion", "4 leader", "5 support": a role after the Level (R-F28, K101).
            role = (re.search(r"\b(minion|leader|support)\b", cl) or [None, ""])[1]
            lv = re.sub(r"\b(solo|minion|leader|support)\b", "", cl).strip()
            level_text = lv if lv in ("¼", "½", "Mythic") else ""
            level = {"¼": 0, "½": 0, "Mythic": 25}.get(lv, None)
            if level is None:
                level = int(lv)
            hd = parse_hd(f.get("hd", "")) if f.get("hd", "—") != "—" else None
            n = hd[0] if hd else 1
            hp = int(f["hp"]) if "hp" in f else (hd[1] if hd else 1)
            scores = [int(x) for x in f["ab"].split()] if "ab" in f else [10] * 6
            assert len(scores) == 6, f"{m['name']}: ab needs six scores"
            abilities = dict(zip(ABIL_KEYS, scores))
            if "ab" in f:
                half = max(1, save_level(lv) // 2)
                saves = {k: ability_mod(abilities[a]) + half for k, a in SAVE_ABIL}
            else:
                base = max(1, int(n) // 2) if n >= 1 else 1
                good = f.get("sv", "")
                saves = {k: base + (2 if letter in good else 0) for k, letter in (("fort", "F"), ("ref", "R"), ("will", "W"))}
            if "svx" in f:
                for k, lab in (("fort", "Fort"), ("ref", "Ref"), ("will", "Will")):
                    mm = re.search(lab + r"\s*\+?(-?\d+)", f["svx"])
                    if mm:
                        saves[k] = int(mm.group(1))
            ac = int(re.match(r"\d+", f.get("ac", "10")).group(0))
            size_word, type_only = size_and_type(m["type"])
            size, token = SIZE.get(size_word, ("medium", 1))
            img = icon("monster", glyph_for(m["name"], m["type"]))
            # Attacks
            forms = [] if f.get("atk", "none").strip().lower() in ("none", "—", "-", "") else attack_segments(f["atk"])
            segs = [sg for sg, _, _ in forms]
            first = next((int(x.group(1)) for x in (re.match(r".+?\s+([+-]\d+)\s*\(", s) for s in segs) if x), 0)
            items = []
            group = []  # the attacks made together since the last "or"
            for seg, form, alt in forms:
                auto = re.match(rf"(.+?)\s*\(hits automatically,\s*({DICE})\s*({TYPES})?\)\s*$", seg)
                if auto:
                    nm = auto.group(1).strip()
                    it = ability_item(f"{nm[0].upper() + nm[1:]} (hits automatically)",
                                      f"Attacks one creature within reach, **hitting automatically** (no roll) for {auto.group(2)} {auto.group(3) or damage_type_of(nm)} damage.", img)
                    items.append(it)
                    continue
                w = weapon_item(seg, first, img)
                if w:
                    if form:
                        w["system"]["traits"] = ", ".join(t for t in (w["system"]["traits"], f"{form} form only") if t)
                    # "axe +9 (2d12+5) or gore +9 (2d8+5)" (M&T v0.10.105, the Minotaur): one or the other, not both.
                    elif alt and group:
                        them = " and the ".join(group)
                        w["system"]["description"] = (w["system"].get("description") or "") + f"<p>Used <strong>instead of</strong> the {them}: one or the other, not both.</p>"
                    if alt:
                        group = []
                    items.append(w)
                    group.append(re.sub(r"\s*[×x]\s?\d+\s*$", "", w["name"]).lower())
                else:
                    nm = re.match(r"([^(]+)", seg).group(1).strip()
                    items.append(ability_item(nm[0].upper() + nm[1:], seg, img))
            # The Solo line (M&T v0.10.75): its type, and whether it halves its attacks as a normal creature. Not an item.
            solo_line = next((x for x in m["sp"] if x.startswith("Solo:")), "")
            solo_kind = (re.match(r"Solo: ([A-Z][a-z]+(?: [a-z]+)*)\.", solo_line) or [None, ""])[1]
            if solo_kind not in VA_SETS:
                solo_kind = ""
            halves = "halves its attack damage" in solo_line
            # Every creature marked Solo has its Solo line (Keeps & Kingdoms' Kingfissure Worm from v0.5.4: "own villain actions").
            if solo:
                assert solo_line, f"{m['name']}: marked Solo with no Solo line"
            # Special abilities. Senses, immunities and resistances also go on the stat line (and into the damage engine).
            for s_ in [x for x in m["sp"] if not x.startswith("Solo:")]:
                items += sp_items(s_, img)
                cm = re.match(r"(Spellcasting|Innate)(?:\s*\(spell DC \d+\))?:\s*(.*)", s_)
                if cm:
                    items += spell_items(cm.group(2))
            if "sk" in f:
                items += skill_items(f["sk"])
            dcs = [x for it in items for x in it.pop("_dcs", [])]
            if solo and solo_kind:
                breath = next((x for x in m["sp"] if re.match(r"[^:]*Breath[^:]*:", x)), "")
                element = (re.search(r"\d+d\d+(?:\s*[+-]\s*\d+)? (" + TYPES + r")\b", breath) or [None, ""])[1]
                if solo_kind == "Dragon":
                    assert element, f"{m['name']}: a Dragon solo with no breath weapon element"
                mods = {k: ability_mod(v) for k, v in abilities.items()}
                items += solo_types.villain_items(m["name"], solo_kind, level, mods, max(dcs) if dcs else 0, element,
                                                  VA_TABLE, VA_SETS, ELEMENTS, enrich, img, list(DAMAGE))
            # Its own villain actions (Ssendam, Ygorl, Primus, Keeps & Kingdoms' Kingfissure Worm): used as written; the
            # Villain Action Damage table does not add to them (M&T v0.10.80, Running a Solo: Villain actions).
            # "Casts as an 11th-level cleric": that class's spell slots at that level.
            spellcasting = {"className": "", "level": 0, "slots": [], "used": []}
            for s_ in m["sp"]:
                cm = re.search(r"Casts as an? (\d+)\w\w-level (\w+)", s_)
                if cm:
                    cname = cm.group(2).capitalize()
                    lvl = int(cm.group(1))
                    table = CLASS_SLOTS.get(cname, [])
                    spellcasting = {"className": cname, "level": lvl, "slots": table[min(lvl, len(table)) - 1] if table else [], "used": []}
            resist, immune, vuln, senses = traits_from(m["sp"])
            if not senses:
                senses = added_senses(m["name"], type_only.split()[0].split("(")[0].lower())
                if senses:
                    ADDED[m["name"]] = senses
            more = dragon_blindsight(m["name"], senses)
            if more:
                senses = more + senses
                ADDED[m["name"]] = more
            senses = match_5e(m["name"], senses)
            desc = f"<p><em>{html.escape(m['type'])}</em></p>"
            if m["gm"]:
                desc += f"<p><strong>GM:</strong> {enrich(m['gm'])}</p>"
            if imperial and re.search(r"\(imperial\)", m["type"]):
                desc += f"<p><strong>Imperial dragon.</strong> {enrich(imperial)}</p>"
            if role == "minion":
                desc += ("<p><strong>Minion</strong> (Keeps &amp; Kingdoms): 1 HP, its attacks and Level as the block; any damage drops "
                         "it. Minions of a kind share a turn, attack and save in groups of up to five, and check Morale as one.</p>")
            elif role == "leader":
                desc += ("<p><strong>Leader</strong> (Keeps &amp; Kingdoms): a boss who fights with a crew. Its Command works once per "
                         "round, out of turn, straight after one of its allies' turns. Kill it, and its crew checks Morale at once.</p>")
            if solo:
                # M&T v0.10.75 (R-B92; K141, K142, K145, K146, K158, K159): marked Solo. A normal creature unless the GM
                # runs it as a solo (the sheet's Run as solo box, or the Encounter Builder); the Mythic three always.
                mythic = level_text == "Mythic"
                if mythic:
                    hp = hp // 3
                own = "its own villain actions (in its abilities)" if not solo_kind else f"the {solo_kind.lower()} type's three (in its abilities, worked out for its Level)"
                desc += ("<p><strong>Solo" + (f": {html.escape(solo_kind)}" if solo_kind else "") + ".</strong> "
                         + ("Always run as a solo; its 600 HP split into three phases of " + str(hp) + ". " if mythic else
                            "A normal creature of its Level unless the GM runs it as a solo (tick <em>Run as solo</em> before the fight). ")
                         + "As a solo: it fights in three phases with this HP in each; at 0 HP its next phase starts at full HP "
                         "(damage beyond 0 is lost) and every condition and hostile effect on it ends; at its first phase change only, "
                         "its breath weapons and other limited-use abilities recover (never spells); once a round, so for the rest of a "
                         "round in which it changed phase damage can't take it below 1 HP; at 0 HP in its third phase it dies (all "
                         "automatic). It acts twice a round, on its initiative and again 10 lower (the second turn repeats its attacks, "
                         f"never a spell or limited ability). Villain actions: {own}; the opener straight after the first enemy turn, "
                         "the crowd control after the turn that starts its second phase, the ultimate after the turn that starts its "
                         "third; it skips its second turn in a round it uses one, if that turn is still to come. Anything that stops it "
                         "acting, attacking, moving or casting, or banishes, imprisons or petrifies it, ends after two of its turns (one, "
                         "the second time in a fight), then nothing of the kind affects it until the end of the following round. A kill "
                         "effect deals damage equal to its current HP (yours to apply). A lasting area, aura or ongoing effect damages it "
                         "once a round, at the start of its first turn, however many of its turns or moves pass through it; a spell that "
                         "deals its damage when cast works as normal.</p>")
                if not mythic:
                    # M&T v0.10.76 (K163 M11): the cap in place of halving its attacks.
                    cap = TARGETS.get(min(max(int(level), 1), 24))
                    desc += ("<p><strong>As a normal creature:</strong> its HP once, one turn a round, no villain actions and no "
                             "shaking it off. Its breath weapon, and any spell or other power that hits more than one creature, deals "
                             f"half damage, and its attacks deal no more than the Damage target for its Level in a round ({cap}).</p>")
            system = {
                "abilities": {k: {"value": v} for k, v in abilities.items()},
                "level": level, "hd": f.get("hd", "—"),
                "attributes": {"hp": {"value": hp, "max": hp, "temp": 0}, **({"minion": True} if role == "minion" else {}), "ac": ac, "speed": f.get("mv", ""), "attack": first, "spellDC": max(dcs) if dcs else 0,
                               "morale": int(re.match(r"-?\d+", f.get("mor", "0")).group(0)) if re.match(r"-?\d+", f.get("mor", "0")) else 0},
                "saves": saves, "spellcasting": spellcasting,
                "details": {
                    "type": type_only, "size": size,
                    "alignment": "", "xp": "", "numberAppearing": f.get("no", ""), "resistances": ", ".join(resist),
                    "immunities": ", ".join(immune), "vulnerabilities": ", ".join(vuln), "senses": ", ".join(senses),
                    "isSolo": solo, "soloType": solo_kind, "soloHalves": halves, "levelText": level_text, "page": 0, "description": desc,
                    "treasure": f"<p>Treasure type <strong>{html.escape(f.get('tr', '-').replace('\u2014', '-'))}</strong> (see the Treasure tables).</p>"
                }
            }
            proto = {"name": m["name"], "texture": {"src": img}, "actorLink": False, "width": token, "height": token,
                     "disposition": -1, "displayBars": 20, "bar1": {"attribute": "attributes.hp"},
                     "sight": vision_of(senses)}
            # Detection modes (Truesight, Blindsight, Tremorsense) are worked out by the system when a token is
            # prepared: Foundry 13 keeps them as a list and Foundry 14 by id, so the Bestiary stores none.
            # The saves Monsters & Treasure v0.10.2 gave (half HD, +2 if good), so a copy in a world still on them can
            # take the new ones (migrate.mjs) while one the GM edited keeps its own.
            was = OLD_NAMES.get((pack, m["name"]), m["name"])
            flags = {"arneyan": {"savesBefore": dict(zip(("fort", "ref", "will"), before[was]))}} if was in before else None
            if pack != "monsters":
                flags = None
            actor(pack, m["name"], "npc", system, img, items=items, folder=groups[g], prototype=proto, flags=flags, _id=KEEP_IDS.get(m["name"]), seed=was)
            count += 1
    return count
