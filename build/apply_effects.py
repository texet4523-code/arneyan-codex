"""Write approved effects (build/effects/approved.json) into the compendium sources.

approved.json has the same shape as proposed.json, keyed "<pack>/<id>" or "kits/<id>#<index>".
Rule values are stored as strings (the item data model's rule fields are text).
"""
import glob, json, os

HERE = os.path.dirname(os.path.abspath(__file__))


def rule(r):
    out = {"key": str(r["key"]), "value": str(r.get("value", "")), "when": str(r.get("when", "") or ""), "label": str(r.get("label", "") or "")}
    # For some weapons only ("two-handed", or "chosen": the weapons picked on the item); left out when it's for any.
    if r.get("weapon"):
        out["weapon"] = str(r["weapon"])
    # Gates: only while a switch is on ("Rage"), or in some body armour ("none, light").
    for k in ("during", "armour"):
        if r.get(k):
            out[k] = str(r[k])
    return out


def applies(a):
    return {
        "name": str(a.get("name", "")),
        "target": "self" if a.get("target") == "self" else "target",
        "rounds": str(a.get("rounds", "") if a.get("rounds") is not None else ""),
        "statuses": [str(s) for s in a.get("statuses", [])],
        "rules": [rule(r) for r in a.get("rules", [])],
        # What ends it early ("attack, cast": Invisibility); left out when nothing does.
        **({"endsOn": str(a["endsOn"])} if a.get("endsOn") else {}),
        # How its rounds count down where it says other than the Codex's Rounds line ("start", "mine").
        **({"ends": str(a["ends"])} if a.get("ends") else {}),
    }


def patch(system, entry):
    c = entry.get("container", "passive")
    if c in ("passive", "toggle"):
        system["rules"] = [rule(r) for r in entry.get("rules", [])]
        # A passive effect never switches off a toggle an earlier builder set (Rage, a stance).
        if c == "toggle" or not system.get("toggle"):
            system["toggle"] = c == "toggle"
            system["active"] = False
    # An attribute bonus of the player's choice (Will of Iron: Wis, Int or Cha): the options; the first is the default.
    if entry.get("abilityChoice"):
        system["abilityChoice"] = {"options": [str(o) for o in entry["abilityChoice"]], "value": ""}
    # Weapons of the player's choice (Weapon Specialisation): how many may be picked (a number or a level table on
    # the class level, "1:1, 13:2"); its rules scoped to "chosen" count with them. None picked in the compendium.
    if entry.get("weaponChoice"):
        system["weaponChoice"] = {"max": str(entry["weaponChoice"]), "value": []}
    # Options of the player's choice, each with its own rules (Elemental Mastery's element, Eldritch Invocations).
    if entry.get("optionChoice"):
        oc = entry["optionChoice"]
        system["optionChoice"] = {"label": str(oc.get("label", "")), "max": str(oc.get("max", "") or ""),
                                  "options": [{"name": str(o["name"]), "text": str(o.get("text", "")), "rules": [rule(r) for r in o.get("rules", [])]} for o in oc.get("options", [])],
                                  "value": []}
    if entry.get("applies"):
        # Keep applies the spell or feature already had; add the approved ones not there yet (by name).
        have = {a.get("name") for a in system.get("applies", []) or []}
        system["applies"] = (system.get("applies") or []) + [applies(a) for a in entry["applies"] if str(a.get("name", "")) not in have]


def run(out_dir):
    path = os.path.join(HERE, "effects", "approved.json")
    if not os.path.exists(path):
        print("effects: no approved.json, nothing applied")
        return 0
    approved = json.load(open(path))
    files = {}
    for f in glob.glob(os.path.join(out_dir, "*", "items_*.json")):
        d = json.load(open(f))
        files[(os.path.basename(os.path.dirname(f)), d["_id"])] = (f, d)
    done = missing = 0
    touched = set()
    for key, entry in approved.items():
        pack, rest = key.split("/", 1)
        idx = None
        if "#" in rest:
            rest, idx = rest.split("#")
            idx = int(idx)
        hit = files.get((pack, rest))
        if not hit:
            missing += 1
            print("effects: not found", key)
            continue
        f, d = hit
        if idx is None:
            patch(d["system"], entry)
        else:
            feats = d["system"].get("features", [])
            if idx >= len(feats):
                missing += 1
                print("effects: no feature", key)
                continue
            # A kit's feature list can change under the index (the Warlock's three patron features became one Patron
            # boon in HB v0.10.86): an entry lands only on the feature it was approved for.
            # HB v0.10.86 put a "Reshapes" line first in every kit, so the entry follows its feature's name.
            if entry.get("name") and feats[idx].get("name") != entry["name"]:
                same = [k for k, ft in enumerate(feats) if ft.get("name") == entry["name"]]
                if len(same) != 1:
                    missing += 1
                    print(f"effects: feature renamed {key}: approved for {entry['name']!r}, now {feats[idx].get('name')!r}")
                    continue
                idx = same[0]
            patch(feats[idx], entry)
        touched.add((pack, rest))
        done += 1
    for k in touched:
        f, d = files[k]
        with open(f, "w") as fh:
            json.dump(d, fh, indent=1, ensure_ascii=False)
    print(f"effects: {done} applied, {missing} missing")
    return missing
