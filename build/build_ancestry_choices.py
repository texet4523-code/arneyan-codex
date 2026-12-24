"""Ancestry choices for the drop-in setup (Kieran, 19 Oct 2026: picking Tiefling should ask for its bloodline).

Read from each ancestry's own Character Creation text and stored on the item:
  system.bonuses    the attribute changes ("+2 Cha / +1 Int, −1 Wis" -> {cha: 2, int: 1, wis: -1})
  system.pickTwo    Human: +1 to any two attributes of the player's choice
  system.traitList  the Traits bullets [{name, text}], shown as ancestry traits on the sheet
  system.choice     {label: "Bloodline", options: [{name, text, bonuses, rules}]} for subtypes, bloodlines,
                    castes and lineages. A choice's rules are only what its text states as a number: a
                    resistance ("Resist fire": Resistance 5 to fire, as the ancestry's trait says), "+5ft speed"
                    "+1 natural armour AC" and a cantrip at creation (cantrips.extra). Everything else on it
                    is a reminder in its text. A trait's only rule is a cantrip at creation.
  system.family     Tiefling: also choose the ancestry of the family you were born into
"""
import glob, html, json, os, re
from lib import OUT

PACK = os.path.join(OUT, "ancestries")
ABBR = {"str": "str", "dex": "dex", "con": "con", "int": "int", "wis": "wis", "cha": "cha", "strength": "str", "dexterity": "dex",
        "constitution": "con", "intelligence": "int", "wisdom": "wis", "charisma": "cha"}
# Each Shifter lineage while shifted (only what its text gives as a number counts on its own; the rest are reminders).
SHIFTED = {
    "Longtooth": [{"key": "note.attack", "value": "Longtooth: once per round, when you hit a creature an ally also threatens, it falls Prone if it is no larger than you (Fortitude save, Ancestry Save DC, Strength, negates).", "when": "", "label": ""}],
    # HB v0.10.172: a scent trail up to a day old, with no check. HB 0.10.197: shifted or not; shifted, nothing within 30ft can hide.
    "Wildhunt": [{"key": "note.check", "value": "Wildhunt (shifted): you follow a scent trail up to a day old with no check (shifted or not), and no creature within 30ft can hide from you.", "when": "", "label": ""}],
    "Swiftstride": [{"key": "speed", "value": "15", "when": "", "label": ""}],
    # Books v0.10.38 (K45): Resistance 5 to one nonmagical weapon type, chosen when the lineage is taken (BEASTHIDE).
    # Temporary HP equal to your Constitution modifier each time you shift: given when the switch goes on (switch.temp).
    "Beasthide": [{"key": "switch.temp", "value": "@con.mod", "when": "", "label": ""}],
    "Gorebrute": [{"key": "note.attack", "value": "Gorebrute: move through an enemy's space; it makes a Fortitude save (Ancestry Save DC, Strength) or is knocked prone (once per creature per turn, up to one size larger).", "when": "", "label": ""}],
    # Books v0.10.46 (W4, L72): Ophidian-Sslyth is "Ophidian" (yuan-ti blood); same rules.
    "Ophidian": [{"key": "note.attack", "value": "Ophidian: a successful unarmed bite forces a Fortitude save (Ancestry Save DC, Constitution) or the target is Poisoned.", "when": "", "label": ""}],
}
# The type Beasthide resists, picked when the lineage is taken (the feature's own choice, item-models.mjs optionChoice).
BEASTHIDE = {"label": "Resistance", "max": "", "value": [], "options": [
    {"name": t.capitalize(), "text": f"Resistance 5 to nonmagical {t} while shifted.", "rules": [{"key": "resist", "value": f"non-magical-{t} 5", "when": "", "label": ""}]}
    for t in ("bludgeoning", "piercing", "slashing")]}
# A Half-Elf's Choose Your Blood (HB 0.10.197): Elven, one Wizard cantrip; Human, one more skill at Trained.
BLOOD = {"label": "Choose Your Blood", "max": "", "value": [], "options": [
    {"name": "Elven", "text": "You know one Wizard cantrip.", "rules": [{"key": "cantrips.extra", "value": "1", "when": "", "label": ""}]},
    {"name": "Human", "text": "You have one more skill at Trained, in addition to your 3 starting skills: add it from the Skills compendium.", "rules": []}]}
# Each Shifter lineage's save while shifted, as a button (Ancestry Save DC of the attribute the text names).
SHIFTED_SAVES = {
    "Longtooth": {"activities": [{"name": "Knock it Prone", "kind": "save", "save": "fort", "ability": "str", "cost": 0, "effect": "Prone (Longtooth)",
                                  "text": "Once per round, when you hit a creature an ally also threatens: it falls Prone if it is no larger than you (Fortitude save, Ancestry Save DC, Strength, negates)."}],
                  "applies": [{"name": "Prone (Longtooth)", "target": "target", "rounds": "", "statuses": ["prone"], "rules": []}]},
    "Gorebrute": {"activities": [{"name": "Through its space", "kind": "save", "save": "fort", "ability": "str", "cost": 0, "effect": "Prone (Gorebrute)",
                                  "text": "Move through an enemy's space: it makes a Fortitude save (Ancestry Save DC, Strength) or is knocked Prone (once per creature per turn, up to one size larger)."}],
                  "applies": [{"name": "Prone (Gorebrute)", "target": "target", "rounds": "", "statuses": ["prone"], "rules": []}]},
    "Ophidian": {"activities": [{"name": "Venom", "kind": "save", "save": "fort", "ability": "con", "cost": 0, "effect": "Poisoned (Ophidian)",
                                 "text": "A successful unarmed bite while shifted: Fortitude save (Ancestry Save DC, Constitution) or the target is Poisoned."}],
                 "applies": [{"name": "Poisoned (Ophidian)", "target": "target", "rounds": "", "statuses": ["poisoned"], "rules": []}]},
}

# Ancestry traits that do something at the table (Character Creation): uses (and how many more 1 Luck each can buy:
# "1 Luck for a second use" reads as one more), buttons, saves and effects. Matched by the trait's name. `weapon`: a
# natural attack the trait gives, added to the sheet as a weapon (an unarmed strike: subdual unless a feature says
# otherwise, Codex). "@choice" as a damage type is the type the character's choice gives (draconic type, bloodline).
DAY = lambda luck=0: {"max": 1, "value": 1, "per": "day", "formula": "", "luck": luck}
POWERS = {
    "Aasimar": {
        r"^Resistance 5 to necrotic": {"activities": [{"name": "Celestial light", "kind": "note", "cost": 0, "effect": "Celestial light",
            "text": "At will: bright light 10ft around you (illumination only). Remove it from the effects panel to put it out."}],
            "applies": [{"name": "Celestial light", "target": "self", "rounds": "", "statuses": [], "rules": [{"key": "light.bright", "value": "10"}]}]},
        r"^Celestial Wings": {"rules": [{"key": "speed.fly", "value": "1:0, 3:30", "when": "", "label": "Celestial Wings"}]},
        r"^Ascension": {"uses": {"max": 1, "value": 1, "per": "day", "formula": "1:0, 5:1", "luck": 1},
            "activities": [{"name": "Ascension", "kind": "note", "cost": 1, "minLevel": 5, "effect": "Ascension", "text": "Your fly speed doubles for the encounter."}],
            "applies": [{"name": "Ascension", "target": "self", "rounds": "encounter", "statuses": [], "rules": [{"key": "speed.fly", "value": "60"}]}]},
    },
    "Bugbear": {
        r"^\+5ft reach": {"rules": [{"key": "reach", "value": "5", "when": "", "label": "Bugbear"}]},
        r"^Once per encounter": {"uses": {"max": 1, "value": 1, "per": "encounter", "formula": "", "luck": 1},
            "activities": [{"name": "Bonus damage", "kind": "damage", "formula": "@level", "cost": 1,
                            "text": "Bonus damage equal to your character level against a creature that hasn't acted yet this encounter."}]},
    },
    "Changeling": {
        r"^Shapechanger": {"activities": [{"name": "Change shape", "kind": "note", "cost": 0, "text": "As an action, alter your appearance to any similar-size humanoid (clothing and gear unaffected)."}]},
        r"^Perfect Mask": {"uses": DAY(1), "activities": [{"name": "Perfect Mask", "kind": "note", "cost": 1, "text": "Your assumed disguise becomes undetectable for one scene, resisting even magical discernment."}]},
    },
    "Deep Gnomes (Svirfneblin)": {
        r"^Innate Blindness": {"uses": DAY(), "activities": [{"name": "Blindness/Deafness", "kind": "spell", "formula": "Blindness/Deafness", "ability": "con", "cost": 1,
            "text": "Cast Blindness/Deafness innately (Fortitude save, Ancestry Save DC, Constitution)."}]},
    },
    "Dragonborn": {
        r"^Draconic type": {"uses": DAY(1), "save": "ref", "damage": "1d6 + @level", "damageType": "@choice"},
    },
    "Duergar": {
        r"^Innate Invisibility": {"uses": DAY(1), "activities": [
            {"name": "Invisibility", "kind": "note", "cost": 1, "effect": "Invisible (innate)", "text": "You turn Invisible until you attack or cast, or up to 1 minute."},
            {"name": "Enlarge/Reduce (1 Luck)", "kind": "spell", "formula": "Enlarge/Reduce", "ability": "con", "cost": 0, "luck": 1,
             "text": "For 1 Luck, cast Enlarge/Reduce instead of a second Invisibility (once a day: the use 1 Luck buys)."}],
            "applies": [{"name": "Invisible (innate)", "target": "self", "rounds": "10", "statuses": ["invisible"], "rules": [], "endsOn": "attack, cast"}]},
    },
    "Dwarf": {
        r"^Stonebraced": {"uses": DAY()},
    },
    "Firbolg": {
        r"^Speech of Beast and Leaf": {"uses": DAY(1), "activities": [{"name": "Vanish", "kind": "note", "cost": 1, "effect": "Invisible (Firbolg)",
            "text": "As part of your movement: invisible until you attack or cast, or until the end of your next turn."}],
            "applies": [{"name": "Invisible (Firbolg)", "target": "self", "rounds": "1", "statuses": ["invisible"], "rules": [], "endsOn": "attack, cast"}]},
    },
    "Gnome": {r"^Clever Fallback": {"uses": DAY(1)}},
    "Goblin": {
        r"^Mob Tactics": {"uses": DAY(1), "activities": [{"name": "Bonus damage", "kind": "damage", "formula": "@level", "cost": 1,
            "text": "Bonus damage equal to your character level when you damage a larger creature."}]},
    },
    "Goliath": {
        r"^Mountain Endurance": {"uses": DAY(1), "activities": [{"name": "Mountain Endurance", "kind": "heal", "formula": "1d12 + @con.mod", "target": "self", "cost": 1,
            "text": "When hit: reduce the damage by 1d12 + your Constitution modifier (apply it as healing, no more than the hit took; the private card when you're hurt does this for you)."}]},
    },
    "Half-Elf": {r"^Dual Heritage": {"uses": DAY(1)},
        # HB 0.10.197 (R-S125): one or the other, asked when the trait arrives.
        r"^Choose Your Blood": {"optionChoice": BLOOD}},
    "Half-Orc": {
        r"^Relentless Endurance": {"uses": DAY()},
        r"^Brutal Strikes": {"rules": [{"key": "crit.dice", "value": "1", "when": "", "label": "Brutal Strikes"}]},
        r"^Onslaught": {"activities": [{"name": "Onslaught", "kind": "attacks", "count": "1", "cost": 0, "luck": 1,
            "text": "Once per round, spend 1 Luck: one more weapon attack, as part of the same action, against a creature you've just damaged. No daily limit."}]},
    },
    "Halfling": {r"^Lucky": {"uses": {"max": 3, "value": 3, "per": "session", "formula": "", "luck": 0}}},
    "Hobgoblin": {r"^Fortune's Favour": {"uses": DAY(1)}},
    "Lizardfolk": {
        r"^Bite": {"weapon": {"name": "Bite", "damage": "1d4", "damageType": "piercing"}},
        r"^Swamp's Grip": {"uses": DAY(), "save": "fort", "applies": [{"name": "Grappled and Restrained (Swamp's Grip)", "target": "target", "rounds": "1", "statuses": ["restrained"], "rules": []}]},
    },
    "Mindryath": {r"^Roving Grace": {"uses": DAY(), "activities": [{"name": "Roving Grace", "kind": "note", "cost": 1,
        "text": "Cross between the Feywild and the material plane without a portal or ritual, arriving at the matching point on the other plane (no passengers)."}]}},
    "Minotaur": {r"^Horns": {"weapon": {"name": "Horns", "damage": "1d8", "damageType": "piercing"}}},
    "Nu'Dravi (Drow)": {
        r"^Innate Dancing Lights": {"uses": DAY(), "activities": [
            {"name": "Dancing Lights", "kind": "spell", "formula": "Dancing Lights", "cost": 0, "text": "At will."},
            {"name": "Darkness", "kind": "spell", "formula": "Darkness", "cost": 1, "text": "Once a day (Darkness or Faerie Fire)."},
            {"name": "Faerie Fire", "kind": "spell", "formula": "Faerie Fire", "ability": "cha", "cost": 1, "text": "Once a day (Darkness or Faerie Fire): Reflex save, Ancestry Save DC, Charisma."}]},
    },
    "Orc": {r"^Relentless Endurance": {"uses": DAY()}},
    "Tiefling": {
        r"^Fiendish Retort": {"uses": {"max": 1, "value": 1, "per": "day", "formula": "1:1, 11:2", "luck": 0},
            "activities": [{"name": "Fiendish Retort", "kind": "damage", "formula": "1:1d6, 5:1d8, 9:2d6, 13:2d8, 17:3d6", "damageType": "@choice", "cost": 1,
                            "text": "When a creature within 30ft damaged you: unleash it back at it as part of your action on your next turn."}]},
    },
    "Ysoki": {r"^Bite": {"weapon": {"name": "Bite", "damage": "1d4", "damageType": "piercing"}}},
}
# A subtype's own uses and buttons (matched by the option's name).
CHOICE_POWERS = {
    "Automaton": {r"^2nd Generation": {"uses": DAY(1), "activities": [{"name": "Modular Repair", "kind": "heal", "formula": "1d8 + @con.mod", "target": "self", "cost": 1,
        "text": "Field maintenance: restore 1d8 + your Constitution modifier HP."}]},
        r"^1st Generation": {"rules": [{"key": "adv.save", "value": "1", "when": "vs being Charmed or controlled", "label": "1st Generation"}]}},
    # HB v0.10.172 (R-S106): a Strongroar Goliath's Boast (once a session from HB 0.10.197) and an Abyssal Tiefling's Shifting Face (once a day).
    "Goliath": {r"^Tribe Greater Goliath": {"uses": {**DAY(), "per": "session"}, "activities": [{"name": "Boast", "kind": "note", "cost": 1,
        "text": "Before a fight or a feat, boast aloud what you will do; the GM decides whether it is hard enough. If you do it, every ally who saw it regains 1 Luck. If you fail, you lose 1 Luck."}]}},
    "Tiefling": {r"^Abyssal": {"uses": DAY(), "activities": [{"name": "Shifting Face", "kind": "note", "cost": 1,
        "text": "Your features twist into a different face for an hour, and anyone who saw you before doesn't recognise you."}]}},
    "Elf": {r"^Saevren": {"uses": DAY(), "activities": [{"name": "Camouflage", "kind": "note", "cost": 1,
        "text": "As part of your movement in natural terrain: undetectable to passive notice until you move or act."}]},
        r"^Iiria": {"uses": DAY(), "activities": [{"name": "Sea Legs", "kind": "note", "cost": 1,
        "text": "Reroll a failed Reflex save while aboard a vessel or in open water (the reroll button on the save's card spends it)."}]}},
}


def apply_powers(ancestry, trait_list):
    """An ancestry's traits get their uses, buttons and natural weapons (POWERS), matched by name. Run again by any
    later step that rewrites the traits (books_0104 rewrites the Dragonborn's)."""
    for t in trait_list:
        for pat, extra in POWERS.get(ancestry, {}).items():
            if re.search(pat, t["name"]):
                t.update({k: v for k, v in extra.items() if k != "rules"})
                if extra.get("rules"):
                    t["rules"] = [r for r in t.get("rules", []) if r not in extra["rules"]] + extra["rules"]
    return trait_list


LABELS = {"Subtypes": "Subtype", "Bloodlines": "Bloodline", "Castes": "Caste", "Lineages": "Lineage"}
DAMAGE = "fire|cold|lightning|thunder|acid|poison|necrotic|radiant|psychic|force"


def text(s):
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", "", s))).strip()


def bonuses(s):
    out = {}
    for sign, n, a in re.findall(r"([+−-])\s*(\d)\s+(Str|Dex|Con|Int|Wis|Cha)\b", s, re.I):
        out[ABBR[a.lower()]] = int(n) * (-1 if sign in "−-" else 1)
    return out


def items(ul):
    """<li><strong>Name:</strong> text</li> -> (name, text); an unlabelled bullet is named by its first clause."""
    out = []
    for li in re.findall(r"<li>(.*?)</li>", ul, re.S):
        m = re.match(r"\s*<strong>([^<]{1,60}?)(:?)\s*</strong>(:?)\s*(.*)$", li, re.S)
        if m and (m.group(2) or m.group(3)):
            out.append((text(m.group(1)), text(m.group(4))))
            continue
        t = text(li)
        name = re.split(r"[:;,(]|\. ", t)[0].strip().rstrip(".")
        out.append((name if len(name) <= 48 else name[:45].rsplit(" ", 1)[0] + "…", t))
    return out


CANTRIP_RE = re.compile(r"\bone (?:\w+ )?cantrip\b", re.I)
CANTRIP = {"key": "cantrips.extra", "value": "1", "when": "", "label": ""}


def choice_rules(t):
    rules = []
    for m in re.finditer(rf"\bresist(?:ance)?(?: 5 to)?\s+({DAMAGE})\b", t, re.I):
        rules.append({"key": "resist", "value": f"{m.group(1).lower()} 5", "when": "", "label": ""})
    m = re.search(r"\+(\d+)\s*ft speed", t, re.I)
    if m:
        rules.append({"key": "speed", "value": m.group(1), "when": "", "label": ""})
    m = re.search(r"\+(\d) natural armour AC", t, re.I)
    if m:
        rules.append({"key": "ac", "value": m.group(1), "when": "", "label": ""})
    # An ancestry's cantrip at creation is one more known (counted on the first casting class).
    if CANTRIP_RE.search(t):
        rules.append(dict(CANTRIP))
    return rules


def build():
    n = 0
    for f in glob.glob(os.path.join(PACK, "*.json")):
        d = json.load(open(f))
        if d.get("type") != "ancestry":
            continue
        desc = d["system"].get("description", "")
        s = d["system"]
        s["bonuses"] = bonuses(s.get("attributes", ""))
        s["pickTwo"] = bool(re.search(r"\+1\s*/\s*\+1 to any two", s.get("attributes", ""), re.I))
        s["family"] = d["name"] == "Tiefling"
        # Traits
        m = re.search(r"<em>Traits</em></strong></p>\s*<ul>(.*?)</ul>", desc, re.S)
        traits = items(m.group(1)) if m else []
        # A line that only steps up the trait before it ("From 11th level, Fiendish Retort can be used twice per day")
        # is part of that trait, not a trait of its own (Jacob's Well, 8 Nov).
        folded = []
        for a, b in traits:
            if folded and re.match(r"From \d+(?:st|nd|rd|th) level\b", a, re.I):
                folded[-1] = (folded[-1][0], f"{folded[-1][1].rstrip()} {b}".strip())
            else:
                folded.append((a, b))
        traits = folded
        # A trait's only rule is its cantrip at creation (Tiefling, Mindryath, Genasi): one more known.
        s["traitList"] = [{"name": a, "text": b, **({"rules": [CANTRIP]} if CANTRIP_RE.search(b) and not re.match(r"Choose Your Blood\b", a) else {})} for a, b in traits]
        apply_powers(d["name"], s["traitList"])
        # Subtypes, bloodlines...
        choice = None
        m = re.search(r"<em>(Subtypes|Bloodlines|Castes|Lineages)</em></strong></p>\s*<ul>(.*?)</ul>", desc, re.S)
        if m:
            opts = [{"name": a, "text": b, "bonuses": {}, "rules": choice_rules(b)} for a, b in items(m.group(2))]
            choice = {"label": LABELS[m.group(1)], "options": opts}
        else:
            # Genasi and Shifter: the attribute list before the traits names the castes or lineages.
            pre = re.search(r"</strong></p>\s*<ul>(.*?)</ul>\s*<p><strong><em>Traits", desc, re.S)
            if pre:
                opts = []
                for a, b in items(pre.group(1)):
                    key = a.split("-")[-1].strip()
                    # The caste's own line: in its text ("Castes: Fire: ...") or named for it ("Earth: Strength-themed, ...",
                    # HB v0.10.118; before 0.10.200 only the Fire caste got its resistance and perk).
                    detail = " ".join(t for n_, t in traits if n_ == key or re.search(rf"\b{re.escape(key)}\b", t))
                    opts.append({"name": a, "text": (b + (". " + detail if detail else "")).strip(), "bonuses": bonuses(b), "rules": choice_rules(detail)})
                label = "Caste" if d["name"] == "Genasi" else "Lineage"
                choice = {"label": label, "options": opts}
                # The per-caste lines belong to the choice, not the general traits.
                keys = [o["name"].split("-")[-1].strip() for o in opts]
                # HB v0.10.118: a caste's own line ("Earth: Strength-themed, ...") is named for it, not in its text.
                s["traitList"] = [t for t in s["traitList"] if not any(re.search(rf"\b{re.escape(k)}\b", t["text"]) or t["name"] == k for k in keys)
                                  and not t["text"].lower().startswith("castes")]
        if d["name"] == "Genasi" and choice:
            # HB v0.10.117: "No special vision (Water Genasi: Low-Light Vision)": the Water caste sees in low light.
            for o in choice["options"]:
                if re.search(r"\bWater\b", o["name"]):
                    o["rules"] = [r for r in o["rules"] if r.get("key") != "sense"] + [{"key": "sense", "value": "Low-Light", "when": "", "label": "Ancestry"}]
        if d["name"] == "Dragonborn":
            types = ["fire", "cold", "lightning", "poison", "acid"]
            choice = {"label": "Draconic type", "options": [{"name": t.capitalize(), "text": f"Resistance 5 to {t}; your breath weapon deals {t} damage.",
                                                            "bonuses": {}, "rules": [{"key": "resist", "value": f"{t} 5", "when": "", "label": ""}], "damageType": t} for t in types]}
        if d["name"] == "Shifter" and choice:
            # Lineage benefits count only while shifted (Batch 8, 25 Oct 2026): the lineage's feature gets a Shifted
            # switch with The Beast Within's use (books v0.10.37, K39: once per encounter, lasting the encounter), and
            # its rules apply while it's on.
            for o in choice["options"]:
                key = o["name"].split("-")[-1].strip()
                o["rules"] = SHIFTED.get(key, []) + [{"key": "toggle.ends", "value": "encounter", "when": "", "label": ""}]
                o["toggle"] = True
                o["uses"] = {"value": 1, "max": 1, "per": "encounter", "formula": ""}
                if key == "Beasthide":
                    o["optionChoice"] = BEASTHIDE
                if key in SHIFTED_SAVES:
                    o.update(SHIFTED_SAVES[key])
        if choice:
            for o in choice["options"]:
                for pat, extra in CHOICE_POWERS.get(d["name"], {}).items():
                    if re.search(pat, o["name"]):
                        o.update({k: v for k, v in extra.items() if k != "rules"})
                        o["rules"] = o.get("rules", []) + extra.get("rules", [])
                # A Tiefling's bloodline sets Fiendish Retort's damage type ("Retort deals fire").
                m = re.search(rf"Retort deals ({DAMAGE})", o.get("text", ""), re.I)
                if m:
                    o["damageType"] = m.group(1).lower()
        s["choice"] = choice
        json.dump(d, open(f, "w"), ensure_ascii=False, indent=1)
        n += 1
    return n
