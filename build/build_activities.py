"""Feature activities (Kieran, 20 Oct 2026: Lay on Hands does nothing; features with options should ask which).

data/activities.json, keyed "<name>|<source>", was drafted from each item's own text: what a player picks when using
it (heal 2 x Paladin level, roll a Dexterity check against the attack, call for a Will save, make two attacks, or a
reminder). Nothing is invented: amounts are only those the text states, and anything set by a progression table is
a level table ("4:1, 9:2") read from that table. Stored as system.activities on:

  class features   "<feature>|<class>"        (class-features pack)
  kit features     "<feature>|<kit name>"     (kits pack, each kit's system.features; copied to the actor on grant)
  feats            "<feat>|Feat"              (feats pack)
  actions          "<action>|Action"          (actions pack)

Feats and kit features also get their uses here ("Once per session", "Once/day"), read from the text the way class
features are (build_classes.uses_of), and kit features their save. An entry's "uses" ({"max": 0}) overrides what the
text reading found, where a frequency in the text isn't a pool ("each target only once per day"); its "save",
"damage" and "damageType" set the item's own (Use then offers the save and the damage roll together). A "uses" entry
may carry a "formula" (Flèche: "max(1, @dex.mod)"; Wild Surge: the level table "5:1, 9:2, 13:3, 17:4"), worked out on
the character from its attribute modifiers, @cl (the class level), @level and @casting.mod (best casting attribute).
A kit feature that costs "1 Patron Favour" (books v0.10.32) spends the Warlock's Patron Favour feature instead
(uses.pool, item-models.mjs usesField), and its options keep their costs.
"""
import glob, html, json, os, re
from lib import OUT
from build_classes import uses_of, save_of

HERE = os.path.dirname(__file__)
FIELDS = {"name": "", "kind": "note", "formula": "", "damageType": "", "ability": "", "save": "", "text": "",
          "minLevel": 0, "maxLevel": 0, "cost": 1, "per": "", "target": "", "removeConditions": False,
          "bonus": "", "count": "", "weapons": "", "disadvantage": "", "disUntil": 0, "damageBonus": "",
          "noStack": "", "targetLevel": "", "reaction": False, "noDamage": False, "effect": "", "spendAny": False, "tables": "", "luck": 0}
KINDS = {"heal", "temp", "damage", "check", "save", "note", "roll", "attacks", "burn", "spell"}
INTS = ("minLevel", "maxLevel", "disUntil", "luck")
STRS = ("formula", "damageType", "ability", "save", "per", "target", "name", "bonus", "count", "weapons",
        "disadvantage", "damageBonus", "noStack", "targetLevel", "effect", "tables")


def clean(a):
    out = {k: a.get(k, v) for k, v in FIELDS.items()}
    out["kind"] = out["kind"] if out["kind"] in KINDS else "note"
    out["text"] = str(out["text"]).replace("—", ",").replace("–", "-")
    for k in INTS:
        out[k] = int(out[k] or 0)
    out["cost"] = int(out["cost"] if out["cost"] is not None else 1)
    out["removeConditions"] = bool(out["removeConditions"])
    out["reaction"] = bool(out["reaction"])
    out["noDamage"] = bool(out["noDamage"])
    out["spendAny"] = bool(out["spendAny"])
    for k in STRS:
        out[k] = str(out[k] if out[k] is not None else "")
    if out["disadvantage"] not in ("", "rest", "all", "extra", "fixed"):
        out["disadvantage"] = ""
    # Only the activities whose roll goes on to a table carry the field (the Sorcerer's Corruption): the schema defaults it.
    if not out["tables"]:
        del out["tables"]
    # Likewise Luck (Onslaught): only where an option costs it.
    if not out["luck"]:
        del out["luck"]
    return out


def plain(h):
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", h or ""))).strip()


def apply(system, entry, text):
    """Activities (and a uses override) onto one item's system data. Returns True if it got activities."""
    # The item's own save and damage, where its text states them (a once-a-day 3d6 lightning strike, Reflex half).
    for k in ("save", "damage", "damageType"):
        if entry and k in entry:
            system[k] = entry[k]
    if entry and "uses" in entry:
        n = int(entry["uses"].get("max", 0))
        # A count the text works out ("Dexterity modifier times per day, minimum 1"): the formula sets the maximum on a
        # character (item-models.mjs usesField); `max` is the fallback shown in the compendium.
        pool = entry["uses"].get("pool", "") or (system.get("uses") or {}).get("pool", "")
        system["uses"] = {"value": n, "max": n, "per": entry["uses"].get("per", "") if n else "",
                          "formula": str(entry["uses"].get("formula", "") or ""), **({"pool": pool} if pool else {})}
    acts = [clean(a) for a in (entry or {}).get("activities", []) if a.get("name")]
    if not acts:
        return False
    # A feature with no uses can't spend one: its options are free. One that spends a pool (Patron Favour) keeps its costs.
    if not (system.get("uses") or {}).get("max") and not (system.get("uses") or {}).get("pool"):
        for a in acts:
            a["cost"] = 0
    system["activities"] = acts
    return True


def build():
    data = json.load(open(os.path.join(HERE, "data", "activities.json")))
    n = 0
    seen = set()
    for pack, tag in (("class-features", None), ("feats", "Feat"), ("actions", "Action")):
        for f in glob.glob(os.path.join(OUT, pack, "items_*.json")):
            d = json.load(open(f))
            if d.get("type") not in ("ability", "feat"):
                continue
            s = d["system"]
            key = f"{d['name']}|{tag or s.get('className', '')}"
            entry = data.get(key)
            if pack == "feats":
                s["uses"] = uses_of(plain(s.get("description", "")))
            if entry:
                seen.add(key)
            if not entry and pack != "feats":
                continue
            n += apply(s, entry, plain(s.get("description", "")))
            json.dump(d, open(f, "w"), ensure_ascii=False, indent=1)
    for f in glob.glob(os.path.join(OUT, "kits", "items_*.json")):
        d = json.load(open(f))
        if d.get("type") != "kit":
            continue
        for ft in d["system"].get("features", []):
            text = plain(ft.get("description", ""))
            ft["uses"] = uses_of(text)
            # Books v0.10.32 (K29): a Warlock's Dark Gift, Patron's Mark and Patron Feature cost "1 Patron Favour", a pool
            # on the Warlock's Patron Favour feature (1, 2 and 3 a day at 1st, 4th and 8th) instead of a use of their own.
            if re.search(r"\bFor 1 Patron Favour\b", text):
                ft["uses"] = {"value": 0, "max": 0, "per": "", "formula": "", "pool": "Patron Favour"}
            # A deity's once-a-day Granted Power works twice a day from 9th, once an encounter (HB, Cleric and Paladin
            # deity kits). Selûne's 9th level widens the dream in place of a second use.
            if d["name"].startswith("Deity: ") and not d["name"].startswith("Deity: Selûne") and ft["name"].startswith("Granted Power") and ft["uses"].get("per") == "day" and ft["uses"].get("max") == 1:
                ft["uses"]["formula"] = "1:1, 9:2"
            ft["save"] = save_of(text)
            key = f"{ft['name']}|{d['name']}"
            entry = data.get(key)
            if entry:
                seen.add(key)
                n += apply(ft, entry, text)
        json.dump(d, open(f, "w"), ensure_ascii=False, indent=1)
    missing = sorted(set(data) - seen)
    return n, missing
