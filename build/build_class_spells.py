"""Class-only spells: the Witch's and Necromancer's "Class-Only Spells" lists and the Warlock's Eldritch Blast and
Path spells that aren't on the master list. They live only in the class text (cls/clean2/<Class>.docx), so they
become spell items here, one folder per class in the Spells compendium. Same fields as build_spells.py; damage
from spell_damage.py, and areas are read later by build_areas.py like every other spell.

Spells already in the compendium (by name) are never made again."""
import glob, json, os, re
from lib import *
import spell_damage, spell_saves

import books_md
SRC = books_md.CLASSES
LEVEL_WORD = {"Cantrip": 0, "1st": 1, "2nd": 2, "3rd": 3, "4th": 4, "5th": 5, "6th": 6, "7th": 7, "8th": 8, "9th": 9}
ICON = {"Witch": "enchantment", "Necromancer": "necromancy", "Warlock": "evocation"}
FOLDER_SORT = {"Necromancer": 10, "Warlock": 11, "Witch": 12}

# The Artificer's Spark Caster keeps the old Eldritch Blast dice: 1d6 at 1st, 1d8 at 5th, 2d6 at 9th, 2d8 at 13th, 3d6
# at 17th, 3d8 at 24th. Dice count N = 1 + floor((L-1)/8); the die is a d8 when floor((min(L,20)-1)/4) is odd, or at
# 24th. A d6 term and a d8 term, one of them always 0 dice (the roll card drops "0d8").
_L = "min(@cl, 24)"
_N = f"(1 + floor(({_L} - 1) / 8))"
_U = "floor((min(@cl, 20) - 1) / 4)"
_D8 = f"({_U} - 2 * floor({_U} / 2) + floor({_L} / 24))"
SPARK_CASTER = f"({_N} * (1 - {_D8}))d6 + ({_N} * {_D8})d8"
# Eldritch Blast from books v0.10.41 (K48, B-S3): 1d6 at 1st, 1d8 at 5th, 2d6 at 9th, 3d8 at 13th, 4d8 at 17th, 5d8 at
# 21st (Warlock, Class Abilities). Steps A to E are 1 from 5th, 9th, 13th, 17th and 21st: d6s 1 - A + 2B - 2C, d8s
# A - B + 3C + D + E (one term is always 0 dice).
_S = {n: f"min(1, floor(@cl / {n}))" for n in (5, 9, 13, 17, 21)}
# HB v0.10.76 (K176): 2d8 at 9th (was 2d6), so 1d6 at 1st, then one d8 more at each step.
# HB v0.10.86 (the class rebuild, level cap 20): 1d8, 2d8 at 5th, 3d8 at 11th and 4d8 at 17th, with no ability bonus.
_E = {n: f"min(1, floor(@cl / {n}))" for n in (5, 11, 17)}
ELDRITCH_BLAST = f"(1 + {_E[5]} + {_E[11]} + {_E[17]})d8"

# Wording spell_damage.py doesn't read: Slay Living's "1d6 per level necrotic damage (max 15d6)" (HB v0.10.74).
DAMAGE = {"Slay Living": ("(min(@cl, 15))d6", "necrotic")}


def save_of(text):
    """(save, on a save) from "Will negates", "Fortitude halves", "(Fortitude save for half)", "Reflex negates".
    "(touch attack)" (books v0.10.11): the touch attack replaces the save (touch.mjs), so none."""
    if re.search(r"\(touch attack\)", text):
        return "", ""
    m = re.search(r"\b(Will|Reflex|Fortitude)\b(?: save)?\s*(?:for\s+)?(negates|halves|half|to resist)?", text)
    if not m:
        return "", ""
    save = {"Will": "will", "Reflex": "ref", "Fortitude": "fort"}[m.group(1)]
    eff = {"negates": "Negates", "halves": "Half", "half": "Half", "to resist": "Negates"}.get(m.group(2) or "", "")
    return save, eff


def _header(t):
    """"Name (1st; Necromancy; V, S, M‡ (black onyx, 25 gp)) — text" (books v0.10.11) or "Name (1st) — text":
    (name, level word, school, components, text), or None."""
    m = re.match(r"^(.+?)\s*\((Cantrip|\d(?:st|nd|rd|th))\b", t)
    if not m:
        return None
    i = t.index("(", len(m.group(1)))
    depth, j = 0, i
    for j in range(i, len(t)):
        depth += {"(": 1, ")": -1}.get(t[j], 0)
        if depth == 0:
            break
    else:
        return None
    parts, cur, d = [], "", 0
    for ch in t[i + 1:j]:
        d += {"(": 1, ")": -1}.get(ch, 0)
        if ch == ";" and d == 0:
            parts.append(cur.strip()); cur = ""
        else:
            cur += ch
    parts.append(cur.strip())
    # "(...) — text", or (HB v0.10.89's text pass) "(...): text".
    rest = re.match(r"^\s*(?:[—–-]|:)\s*(.+)$", t[j + 1:])
    if not rest:
        return None
    # A fourth part, "Ritual" (the Wizard's rituals, HB 0.10.141), rides on the components for build() to read.
    comps = (parts[2] if len(parts) > 2 else "") + ("; Ritual" if any(p.lower() == "ritual" for p in parts[3:]) else "")
    return m.group(1).strip(), parts[0], (parts[1] if len(parts) > 1 else ""), comps, rest.group(1).strip()


def class_only(name):
    """[(spell name, level, text, school, components)] from a class's "Class-Only Spells" section."""
    d = book(os.path.join(SRC, f"{name}.json"))
    out, on = [], False
    for kind, obj, info in walk_book(d):
        if kind != "p":
            continue
        t = info["text"]
        if info["style"].startswith("Heading"):
            on = t.strip() == "Class-Only Spells"
            continue
        if not on:
            continue
        h = _header(t)
        if h:
            nm, lvl, school, comps, text = h
            if "‡" in nm:   # "Siege Sigil‡": the book's costly-component mark goes on the components, not the name
                comps = "‡" + comps
            nm = nm.rstrip("‡†* ").strip()
            out.append((nm, LEVEL_WORD[lvl], text, school, comps))
    return out


def warlock_path_spells():
    """Path spells (Warlock, Patron Paths) missing from the master list: (name, slot level, text, path)."""
    d = book(os.path.join(SRC, "Warlock.json"))
    out, path = [], ""
    for kind, obj, info in walk_book(d):
        if kind == "p":
            if info["style"] == "Heading 1" and info["text"].startswith("Path of"):
                path = info["text"].strip()
            continue
        rows = obj
        if rows and rows[0][:3] == ["Unlocks", "Slot Level", "Spell"]:
            for r in rows[1:]:
                # "Name (school; components) — text", or (HB v0.10.76 on) "Name (...): text".
                m = re.match(r"^(.+?)(?:\s+[—–]\s+|(?<=\)):\s+)(.+)$", r[2])
                lv = re.match(r"(\d)", r[1])
                if m and lv:
                    out.append((m.group(1).strip(), int(lv.group(1)), m.group(2).strip(), path))
    return out


def existing():
    names = {}
    for f in glob.glob(os.path.join(OUT, "spells", "*.json")):
        d = json.load(open(f))
        if d.get("type") == "spell":
            names[d["name"].lower()] = (f, d)
    return names


def build(icon):
    have = existing()
    # name -> {level, text, classes, folder class, path note}
    spells = {}
    # The Wizard's rituals (HB 0.10.141) and the Spellblade's edges (HB 0.10.145) too.
    for cls in ("Witch", "Necromancer", "Wizard", "Spellblade"):
        for name, lvl, text, school, comps in class_only(cls):
            s = spells.setdefault(name, {"level": lvl, "text": text, "classes": [], "home": cls, "notes": [], "school": school, "components": comps})
            s["classes"].append(cls)
    # Eldritch Blast is a class feature, not a spell on the Warlock list (HB v0.10.89): no cantrip in the Spells
    # compendium (Kieran, 6 Dec: it showed as a cantrip as well as the class's ability). The feature casts it.
    for name, lvl, text, path in warlock_path_spells():
        bare = re.sub(r"\s*\(.*?\)", "", name).strip()  # "Cause Fear (the reverse of Remove Fear)"
        # A Path spell isn't on the Warlock Spell List (HB 0.10.173, R-S107): always known, never a choice, so the
        # class list filter leaves it out. It still names the Warlock on its card ("shown").
        if bare in spells:
            spells[bare].setdefault("shown", list(spells[bare]["classes"])).append("Warlock")
            spells[bare]["notes"].append(f"Warlock {path} Path spell ({ordinal(lvl)}-level slot).")
            continue
        if bare.lower() in have:
            continue
        text = text[:1].upper() + text[1:]
        spells[bare] = {"level": lvl, "text": text, "classes": [], "shown": ["Warlock"], "home": "Warlock",
                        "notes": [f"Warlock {path} Path spell ({ordinal(lvl)}-level slot)."]}

    folders = {}
    made, skipped = [], []
    for i, (name, s) in enumerate(sorted(spells.items(), key=lambda kv: (kv[1]["level"], kv[0]))):
        if name.lower() in have:
            skipped.append(name)
            continue
        home = s["home"]
        if home not in folders:
            folders[home] = folder("spells", home, sort=FOLDER_SORT.get(home, 20))
        text = fix(s["text"])
        rng = re.match(r"^(Range [^;.]+|Touch|Self|Personal)", text)
        dmg, dtype = (s["damage"], s["damageType"]) if "damage" in s else DAMAGE.get(name) or spell_damage.parse(text)
        save, eff = s.get("save") or save_of(text)
        eff = spell_saves.EFFECT.get(name, eff)
        classes = s["classes"]
        shown = s.get("shown", classes)
        desc = f"<p>{esc(text)}</p>"
        desc += "".join(f'<p class="arn-note">{esc(n)}</p>' for n in s["notes"])
        desc += f'<p class="arn-note"><strong>Classes:</strong> {esc(", ".join(shown))} (class-only spell, from the class entry)</p>'
        material = re.search(r"\bMaterial:\s*([^.]+)", text)
        comps = s.get("components", "")
        # "V, S, M; Ritual" (the Wizard's rituals, HB 0.10.141): the tag is the spell's, not a component.
        ritual = bool(re.search(r";\s*Ritual\s*$", comps))
        comps = re.sub(r";\s*Ritual\s*$", "", comps)
        data = {
            "description": desc, "source": {"book": "phb", "page": 0},
            "level": s["level"], "className": shown[0] if len(shown) == 1 else "",
            "classes": classes, "school": s.get("school", ""),
            "castingTime": "1 action", "range": rng.group(1) if rng else "",
            "duration": "", "area": "", "components": re.sub(r"\s*\(.*\)\s*$", "", comps.replace("‡", "")).strip() if comps else ("M" if material else ""),
            "concentration": bool(re.search(r"\bconcentration\b", text, re.I)), "ritual": ritual, "prepared": False,
            "save": save, "saveEffect": eff, "damage": dmg, "damageType": dtype,
            "reversible": False, "costly": "‡" in comps or bool(material and re.search(r"\b[gsp]p\b", material.group(1)))
        }
        data.update(FIELD_FIX.get(name, {}))
        item("spells", name, "spell", data, icon("spell", ICON.get(home, "")), folder=folders[home], sort=i, key=f"class-only|{ITEM_IDS.get(name, name)}")   # a renamed spell keeps its id (item_ids.json)
        made.append(name)
    return made, skipped


# Fields the text parser reads wrongly (HB 0.10.159): Avatar of the Blade's "Advantage on Fortitude saves" is its buff,
# not a save; Sealing Strike ends the target's concentration, it needs none.
FIELD_FIX = {
    "Avatar of the Blade": {"save": "", "saveEffect": ""},   # its 1d8 force stays as the card's damage button, for each hit
    "Sealing Strike": {"concentration": False},
    "Duelling Circle": {"saveEffect": "Negates"},   # "On a failure" only: a save escapes it
}


def ordinal(n):
    return f"{n}{'th' if 10 <= n % 100 <= 20 else {1: 'st', 2: 'nd', 3: 'rd'}.get(n % 10, 'th')}"
