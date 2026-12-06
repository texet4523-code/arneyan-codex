# Arneyan rule vocabulary (effects layer)

A **rule** is `{ "key": string, "value": string|number, "label": string (optional), "when": string (optional), "weapon": string (optional) }`.

- Dice in `applies` values and rounds ("1d4" rounds, "2d4" to a score) are rolled once when the effect lands.
- `value` is a number, or a formula string using `@level` (character level), `@half` (half level, min 1),
  `@cl` (level of the class that granted it, or caster level for spells), `@abilities.str.mod` etc.
  For damage keys it may be dice, written with a leading sign: `"+1d6"`, `"+2"`.
- `when`: a short condition ("vs undead", "while raging", "against traps"). A rule with `when` is NOT applied
  automatically; it is shown as a reminder note on the matching roll. Use it whenever the bonus is situational.
- `during`: the name of one of the creature's switches (toggles); the rule counts only while it is on ("Rage": Savage Stride's speed).
- `armour`: the body armour the rule allows, a comma list of `none`, `light`, `medium`, `heavy` (a shield doesn't count): Thick Hide's "none, light".
- `label`: optional override of the source name shown in breakdowns.
- `weapon`: the rule counts only on attack and damage rolls with weapons that fit; on any other roll it does nothing,
  or shows its `when` as a reminder. Values: `two-handed` (the Two-handed trait, or a Versatile weapon when its
  two-handed die is rolled), `chosen` (the weapons picked on the item: see `weaponChoice` below) and `unarmed`
  (Unarmed Strike: the Monk's Iron Fists, books v0.10.41). A scoped rule's
  `when` is the reminder shown with other weapons; it is dropped from the card when the weapon fits.
- An entry may carry `"weaponChoice": "1:1, 13:2"` (how many weapons may be picked, by class level): the player picks
  them when the item is added, and its `chosen` rules count with those weapons (Weapon Specialisation).

## Keys

Numbers (added):
- `ability.str` `ability.dex` `ability.con` `ability.int` `ability.wis` `ability.cha` (adds to the score)
- `ac`
- `attack` (all attack rolls), `attack.melee`, `attack.ranged`
- `damage`, `damage.melee`, `damage.ranged` (weapon damage; dice allowed: "+1d6")
- `damage.reroll` (the weapon's own damage dice showing this or less are rerolled once: 2 rerolls 1s and 2s; bonus
  dice are not; usually with `weapon`, as Crushing Blow's `two-handed`)
- `spell.damage`, `cantrip.damage` (dice allowed)
- `spell.dc`, `class.dc`
- `save` (all three), `save.fort`, `save.ref`, `save.will`
- `check` (every attribute check incl. skills), `check.str` … `check.cha`, `skill` (skill/NWP checks only)
- `init`, `speed` (feet), `hp.max`, `hp.level` (HP per character level), `nwp` (extra skill slots),
  `inventory` (extra inventory slots), `slots.1` … `slots.9` (extra spell slots of that level, each casting class)

More numbers:
- `ac.base` (unarmoured base AC, e.g. 13 for Mage Armour; the highest applies, only without body armour)
- `crit.range` (attacks crit on this natural roll or higher, e.g. 19)
- `dr` (damage reduction against every hit)
- `heal.perdie` (extra HP per healing die rolled)
- `speed.fly` (fly speed in feet)
- `reach` (feet added to the creature's melee reach: a Bugbear's +5ft)
- `crit.dice` (extra weapon damage dice on a critical hit, of the weapon's die: a Half-Orc's Brutal Strikes)
- `light.bright`, `light.dim` (the creature's token gives light this far, in feet: an Aasimar's light)

Applied once when an effect lands (only inside `applies`):
- `hp.temp` (temporary HP; dice allowed, e.g. "1d8")
- `exhaustion` (levels of Exhaustion gained)

Multipliers and flags:
- `speed.mult` (0.5 halves, 2 doubles, 0 = speed 0; several multiply together), `hp.mult` (0.5 halves Max HP)
- `speed.steady` (1 = speed isn't reduced by being over the inventory limit: Dwarf, Duergar)
- `no.cast` (1 = cannot cast spells), `no.act` (1 = no actions or reactions), `no.reactions` (1)

Advantage (+1) / Disadvantage (-1), on the creature's own rolls:
- `adv.attack`, `adv.attack.melee`, `adv.attack.ranged`, `adv.attack.first` (the first attack each round only), `adv.attack.first.melee` (the first melee attack each round only: Charge)
- `adv.save`, `adv.save.fort`, `adv.save.ref`, `adv.save.will`
- `adv.check`, `adv.check.str` … `adv.check.cha`, `adv.skill`
- `adv.init`, `adv.luck`, `adv.concentration`

When the item is switched on:
- `switch.temp` (temporary HP, a number or @-formula, each time it's switched on: a Beasthide Shifter's `@con.mod`)

After a long rest:
- `rest.heal` (number or @-formula: HP regained on top of the usual; the Monk's Fast Healing, `@cl`; books v0.10.38)

Against this creature (when it is the target):
- `adv.against` (+1: attacks against it have Advantage; -1: Disadvantage), `adv.against.melee`, `adv.against.ranged`
- `adv.contest`, `adv.contest.<kind>` (grapple, trip, disarm, dirty, overbear, escape): Advantage (+1) on this creature's own manoeuvre contests (Dirty Fighting).
- `contest.dex.<kind>` (1: Dexterity may be used for that contest as the attacker: Dirty Fighting's Disarm).
- `adv.resist`, `adv.resist.<kind>` (grapple, trip, disarm, dirty, overbear): Advantage (+1) on the check to resist that manoeuvre (Expert in Arms, Hold the Wall)
- `adv.against.first` (-1: the first attack against it each round has Disadvantage; books v0.10.26, K15), `adv.against.first.melee`
  (the first melee attack); with a number rule `against.first.count` (2: the first two attacks)
- `adv.against.first.mine` (+1: the first attack each round against it by the creature whose feature put the effect
  there has Advantage; nobody else's; books v0.10.38, the Ranger's Marked Prey)
- `crit.against.close` (1: melee hits from within 5ft are critical)
- `damage.against.mine` ("+1d6 necrotic": extra damage on hits by the creature whose feature put the effect there, rolled as a
  rider of its own type; Hex Brand), `crit.against.mine` (19: that creature's attacks on it are critical from this natural roll)

Automatic failure (value 1):
- `fail.save.fort` `fail.save.ref` `fail.save.will`, `fail.check.str` … `fail.check.cha`

Traits (value is a word):
- `resist`, `immune`, `vuln` (damage type: fire, cold, poison, slashing ... or `all`; `resist` may carry an amount, "fire 5", which takes 5 off instead of halving; `immune` may be `condition:<id>` for immunity to a condition)
- `sense` (e.g. "Darkvision 60ft")

Other numbers:
- `cast.temp` (Arcane Ward): casting a spell of 1st level or higher gives temporary HP of this times the spell's level,
  keeping the higher amount

Notes (value is reminder text shown on the matching chat card):
- `note.attack`, `note.damage`, `note.save`, `note.check`, `note.skill`, `note.spell`, `note.init`

## Containers

- **passive**: the item's `rules` apply all the time while the item is on the character
  (gear only when equipped).
- **toggle**: the item has `toggle: true`; its rules apply only while switched on (Rage, a stance, Defensive Fighting).
  A rule `{"key": "toggle.ends", "value": "encounter"}` among them switches it off when the encounter ends (Rage,
  books v0.10.25).
- **applies**: a spell or ability puts an effect on `self` or `target`(s) when used:
  `{ "name", "target": "self"|"target", "rounds": number|formula (0 = until removed; 10 rounds = 1 minute;
     "encounter" = until the encounter ends, books v0.10.25),
     "statuses": [condition ids], "rules": [...], "endsOn": "attack, cast" (optional: attacking or casting ends it) }`.
  Concentration spells are linked to the caster automatically.

## Condition ids

blinded, burning, charmed, deafened, dominated, frightened, incapacitated, invisible, paralysed,
petrified, poisoned, prone, restrained, stunned, unconscious (Exhaustion is a separate 1-6 track).
