"""Build every compendium for the Arneyan system from the wiki's rules_src (the books of record; see booksite.py)."""
import os, shutil, subprocess, sys
sys.path.insert(0, os.path.dirname(__file__))
import lib, icons
import build_classes, build_cc, build_spells, build_codex, build_shop, build_actions, build_monsters, build_gear, build_tidy, build_areas, build_auras, build_pregens, build_ancestry_choices, build_activities, build_class_kits, build_class_spells

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, ".."))
SYS = os.path.join(ROOT, "arneyan")

import booksite
print('books (from the wiki):', booksite.check())
import books_md
print('handbook sources:', books_md.prepare())

shutil.rmtree(lib.OUT, ignore_errors=True)
os.makedirs(lib.OUT)

build_classes.build(icons.kit_icon)
print('patron and artificer kits:', build_class_kits.build(icons.kit_icon))
build_cc.build(icons.icon)
print('ancestry choices:', build_ancestry_choices.build())
build_spells.build(icons.icon)
_cs = build_class_spells.build(icons.icon)
print('class-only spells:', len(_cs[0]), 'made; already in the compendium:', _cs[1])
print('spell areas:', build_areas.build())
build_codex.build()
build_shop.build(icons.icon)
build_actions.build()
# After the actions: activities go on class and kit features, feats and actions.
print('feature activities (and keys not found):', build_activities.build())

# Approved effects (feats, features, kits, ancestries, spells), before the monsters copy their spells.
import apply_effects
assert apply_effects.run(lib.OUT) == 0, "approved effects point at missing documents"

print('auras (features, spells):', build_auras.before_monsters())
print('monsters:', build_monsters.build())
print('auras (monsters):', build_auras.after_monsters())
# Keeps & Kingdoms (R-F28): its creatures and its chapters, each in a compendium of its own.
print('keeps & kingdoms (creatures, chapters):', __import__('build_kk').build())
print('gear:', build_gear.build(), 'catalogue entries made usable')
print('tidy: removed %d rule items; stray top folders: %s' % build_tidy.build())
print('books v0.10.0:', __import__('books_0100').build())
# books_0100_rules (the v0.10.0 wording of Books I, II and V) is retired: the Handbook v0.10.11 Markdown has all of it,
# and running it on the new text would add a second copy of the Catalogue's light ranges.
print('books v0.10.4:', __import__('books_0104').build())
print('books v0.10.5:', __import__('books_0105').build())
print('inventory rulings (F13, F15) in Book V:', __import__('rulings_inventory').build(), 'rows')
print('deity and patron kits, alignment and wiki links (B-F6):', __import__('b4_alignment').build())
_pg = build_pregens.build()
print('pregens:', _pg['made'], 'made;', len(_pg['missing']), 'not in a compendium:', '; '.join(_pg['missing']))
print('roll tables:', __import__('build_tables').build())
print('terrain encounters (A3):', __import__('build_terrain').build(), 'creatures')
print('pact servants (Shared Summons):', __import__('build_pact').build())
print('rules terms with hover cards (entries, words):', __import__('build_glossary').build())
print('readable descriptions:', __import__('build_readable').build(), 'documents')
print('wild shape forms:', __import__('build_wild_forms').build())

# Icons (storage places' default art too)
for glyph in ["locked-chest", "bank", "house", "galleon", "locked-box", "wooden-crate"]:
    icons.icon("place", glyph)
# Coins (Item Piles' currencies)
for coin in ("pp", "gp", "sp", "cp"):
    icons.icon(f"coin-{coin}", "two-coins")
icons.save(os.path.join(ROOT, "icons-used.json"))
subprocess.run(["node", os.path.join(HERE, "make_icons.mjs"), os.path.join(ROOT, "icons-used.json"), os.path.join(SYS, "assets", "icons")], check=True, cwd=ROOT)
subprocess.run(["node", os.path.join(HERE, "make_conditions.mjs")], check=True, cwd=ROOT)

# Class art
from PIL import Image
os.makedirs(os.path.join(SYS, "assets", "classes"), exist_ok=True)
# (The Builder's art folder, when it is on this machine; the class pictures are committed in assets/classes.)
for f in (os.listdir("/tmp/hb/art") if os.path.isdir("/tmp/hb/art") else []):
    name, ext = os.path.splitext(f)
    if ext.lower() == ".jpg" and name != "mt_cover":
        im = Image.open(os.path.join("/tmp/hb/art", f)).convert("RGB")
        im.thumbnail((512, 512))
        im.save(os.path.join(SYS, "assets", "classes", name + ".webp"), "WEBP", quality=82)

# Sanity check: every document needs a name, and folder references must exist.
import glob, json
ids = {}
for f in glob.glob(os.path.join(lib.OUT, "*", "*.json")):
    d = json.load(open(f))
    assert d.get("name"), f"no name: {f}"
    ids.setdefault(os.path.basename(os.path.dirname(f)), set()).add(d["_id"])
for f in glob.glob(os.path.join(lib.OUT, "*", "*.json")):
    d = json.load(open(f))
    pack = os.path.basename(os.path.dirname(f))
    assert d.get("folder") in (None, *ids[pack]), f"bad folder ref: {f}"
print("Documents per pack:", lib.STATS)

# Coverage checker (R-F67): the books against the compendiums; its summary line goes on each sync row.
cov = os.path.join(HERE, "coverage.py")
if os.path.exists(cov):
    subprocess.run([sys.executable, cov], cwd=ROOT, check=False)
