"""What a spell's save does, for the chat card's "On a save: ..." line and for applying damage by saves.

The words matter to the system:
- chat.mjs (apply by saves): "negat" anywhere means no damage on a save, "full damage" means the save does not reduce
  the damage, anything else is half damage. So a half-damage line never says "negates".
- areas.mjs (lingering areas): "half" offers a half-damage button for a creature that saved.

Read from the spell's own text (Spellcasting in Arneyan v2 and the Handbook v0.9.9 Master Spell List, which match),
with the readings the plain parser would get wrong written out below."""
import re

# Spells whose Save column is "—" in both books, though the text names a save.
# (Polymorph: the books v0.10.11 print Touch, a touch attack on an unwilling creature. Since HB v0.10.74 an unwilling
# creature hit by Polymorph or Plane Shift then makes a Will save, Will negates: touch.mjs's TOUCH_THEN_SAVE.)
SAVE_ADD = {"Forcecage": "ref", "Odile's Mislead": "will", "Dispel Magic": "will", "Polymorph": "will", "Plane Shift": "will"}

EFFECT = {
    # HB v0.10.77: Book IV's Illusions and disbelief rule (a Will save on touching, being harmed by or studying it).
    "Programmed Illusion": "Disbelieves (sees through it for as long as it lasts)",
    "Polymorph": "Negates (an unwilling creature, after the touch attack hits)",
    "Plane Shift": "Negates (an unwilling creature, after the touch attack hits)",
    # Illusions: a save sees through them.
    "Minor Illusion": "Sees through it",
    "Silent Image": "Sees through it",
    "Greater Phantasmal Force": "Half damage and not Prone (a creature that sees through it ignores it)",
    "Displaced Image": "Sees through it",
    "Major Image": "Sees through it",
    "Hallucinatory Terrain": "Sees through it",
    "Permanent Illusion": "Sees through it",
    "Mirage Arcane": "Sees through the part it studied",
    "Veil": "Sees through it",
    "Odile's Mislead": "Sees through the double",
    "Shadow Monsters": "Sees through it and takes no damage from it",
    "Shadow Magic": "Sees through it and is unaffected",
    "Greater Shadow Magic": "Sees through it and is unaffected",
    # The save covers part of the spell only.
    # HB 0.10.191 (K461): a save against a damaging cantrip halves the damage and stops its other effects.
    "Ray of Frost": "Half damage and not slowed",
    "Thorn Whip": "Half damage and not pulled",
    "Vicious Mockery": "Half damage and not Shaken",
    # HB 0.10.192 (K462).
    "Cloudkill": "Half damage, and it does not die",
    "Wall of Ice": "Half damage and no push",
    "Compelled Duel": "Keeps moving (it saves each time it tries to move more than 30ft from you)",
    "Invisibility to Undead": "Negates (undead of Intelligence 3 or more only)",
    "Warp Wood": "A held wooden weapon or shield still works",
    "Sound Burst": "Full damage, but no stun",
    "Evard's Black Tentacles": "Full damage, but not Restrained",
    "Hunger of Hadar": "Full damage from the cold; no acid damage at the end of its turn",
    "Finger of Death": "Full damage instead of death",
    "Wail of the Banshee": "Full damage instead of death",
    "Shatter": "Half damage (attended objects are not shattered)",
    "Web": "Not Restrained; half damage if the web burns",
    "Thunderwave": "Half damage and no push",
    "Chill Touch": "Half damage, and it can still regain HP",
    "Guiding Bolt": "Half damage, and no Advantage against it",
    "Melf's Acid Arrow": "Half the first damage, and the acid stops",
    "Sunbeam": "Half damage and not Blinded",
    # HB v0.10.93 (K299): the death is negated; a creature that saved still takes half damage.
    "Circle of Death": "Half damage, and it does not die",
    "Shout": "Half damage and not Deafened",
    "Greater Dream": "Half damage and no Exhaustion (Nightmare)",
    "Prismatic Spray": "Half damage (red, orange, yellow); the other colours as listed",
    "Lyarin's Prismatic Wall": "Half damage (red, orange, yellow layers); the other layers as listed",
    "Prismatic Sphere": "Half damage (red, orange, yellow layers); the other layers as listed",
    # HB 0.10.110 (R-S56, K365): Phantasmal Killer no longer kills; Vision of Death (6th) does.
    "Phantasmal Killer": "Half damage and Shaken (on a failure, Frightened of you for 1d4 rounds)",
    "Vision of Death": "Negates (on a failure it makes a Fortitude save: failure drops it to 0 HP, success takes the damage and is Frightened of you for 1 round)",
    "Contact Other Plane": "No harm (your own Will save, DC 15, not your spell DC)",
    "Reverse Gravity": "Grabs a fixed object and stays put",
    "Halvard's Wall of Force": "Picks which side of the wall it is on",
    "Forcecage": "Slips out of the cage",
    "Dispel Magic": "A worn or carried magic item is not suppressed",
    # Reversible spells whose save is the reverse's.
    "Bless": "Negates (Bane only)",
    "Remove Fear": "Negates (Cause Fear only)",
    "Remove Blindness/Deafness": "Negates (Blindness/Deafness only)",
    "Remove Curse": "Negates (Curse only)",
    "Remove Disease": "Negates (Cause Disease only)",
    "Tongues": "Negates (Babble only)",
    "Find the Path": "Negates (Lose the Path only)",
    "Heal": "Negates (Harm only)",
    "Mass Heal": "Necrotic damage equal to a quarter of its current HP instead (Mass Harm only)",
    "Animate Dead": "Negates (Rest the Dead only)",
    "Restoration": "Negates (Withering Touch only)",
    "Enhance Attribute": "Negates (Diminish Attribute only)",
    "Cure Light Wounds": "Half damage (Cause Light Wounds only)",
    "Cure Serious Wounds": "Half damage (Cause Serious Wounds only)",
    "Cure Critical Wounds": "Half damage (Cause Critical Wounds only)",
    "Mass Cure Wounds": "Half damage (Mass Cause Wounds only)",
    # HB v0.10.103's new spells.
    "Bestial Curse": "Unbalanced for 1 round only",
    "Boil Blood": "Half damage and no Exhaustion",
    "Cast into Time": "Half damage; it doesn't vanish and isn't Sickened",
    "Curse of Lost Time": "Weakened and Unbalanced for 1 round only (a construct: half damage)",
    "Duplicate Foe": "The copy deals half damage and lasts 2 rounds",
    "Déjà Vu": "Negates",
    "Fabricated Truth": "Negates (on a natural 20 it knows you tried)",
    "Gravity Well": "Pulled 5ft instead of 15ft",
    "Impending Doom": "Only Frightened in round 3, then half damage",
    "Lightning Lasso": "Half damage and not held",
    "Living Thunderbolt": "Half damage and not Dazzled",
    "Necrotize": "Half damage, and the rot lasts 1 round",
    "Outcast's Curse": "Lasts 10 minutes instead",
    "Paranoia": "Lasts 1 round",
    "Phantom Prison": "Ends the spell",
    "Phantasmal Treasure": "Fascinated until the end of its turn only",
    "Planar Collision": "Half damage and no push",
    "Puppet Strings": "Not Slowed or controlled; Unbalanced for 1 round",
    "Wall of Flesh": "Not Restrained (Arms only; the Mouths' bite uses your spell attack)",
    "Ravenous Darkness": "Negates (the teeth don't latch on)",
    "Modify Memory": "Negates (it notices nothing)",
    "Seal Fate": "The weakness lasts 1 round only",
    "Shadow Army": "Half damage and no effect",
    "Spiritual Epidemic": "The conditions last 1 round only",
    "Steal Shadow": "Negates the damage; Weakened for 1 round only (a later wring: half damage)",
    "Stop Heart": "Half damage, and Sickened for 1 round only",
    "Tear the Veil": "Half damage and half the pull",
    "Unspeakable Shadow": "Frightened for 1 round only",
    "Vampiric Maiden": "Half damage and no hold",
    "Wave of Despair": "Lasts 1 round",
    "Weight of the World": "Half damage; not Stunned or Dazzled",
}

_S = r"(?:Will|Reflex|Fortitude)"
_PATTERNS = [
    (_S + r"(?: save)?(?: for)? (?:halves|half)\b", "Half"),
    (r"\(" + _S + r" save for half\)", "Half"),
    (_S + r" save \(halves damage\)", "Half"),
    (_S + r"(?: save)? (?:negates|to resist)\b", "Negates"),
    (_S + r" save \(negates\)", "Negates"),
    (r"\(negates\)", "Negates"),
    (r"\bmakes? an? " + _S + r" save or\b", "Negates"),
    (r"\b" + _S + r" or (?:take|be)\b", "Negates"),
    (r"\bsave negates\b", "Negates"),
]


def generic(text):
    """The first save wording in the text: "Reflex halves" -> Half, "Will negates" -> Negates."""
    best = None
    for p, v in _PATTERNS:
        m = re.search(p, text)
        if m and (best is None or m.start() < best[0]):
            best = (m.start(), v)
    return best[1] if best else ""


def save_effect(name, text, save):
    if not save:
        return ""
    return EFFECT.get(name) or generic(text)
