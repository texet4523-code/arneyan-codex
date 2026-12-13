/** Static rules data for The Arneyan Codex. */
export const ARNEYAN = {};

ARNEYAN.abilities = {
  str: "Strength",
  dex: "Dexterity",
  con: "Constitution",
  int: "Intelligence",
  wis: "Wisdom",
  cha: "Charisma"
};

ARNEYAN.abilityAbbr = { str: "Str", dex: "Dex", con: "Con", int: "Int", wis: "Wis", cha: "Cha" };

ARNEYAN.saves = {
  fort: { label: "Fortitude", ability: "con" },
  ref: { label: "Reflex", ability: "dex" },
  will: { label: "Will", ability: "wis" }
};

/** Difficulty tiers (Core Resolution). */
ARNEYAN.difficulties = { easy: 10, moderate: 12, hard: 15, severe: 20 };

/**
 * The Arneyan Modifier Table. Score 0 is helpless or dead.
 * @param {number} score
 * @returns {number}
 */
ARNEYAN.abilityMod = function (score) {
  score = Math.floor(Number(score) || 0);
  if (score <= 0) return -5;
  if (score <= 2) return -4;
  if (score === 3) return -3;
  if (score <= 5) return -2;
  if (score <= 8) return -1;
  if (score <= 12) return 0;
  if (score <= 15) return 1;
  if (score <= 17) return 2;
  if (score === 18) return 3;
  if (score <= 20) return 4;
  if (score <= 22) return 5;
  if (score <= 25) return 6;
  if (score <= 27) return 7;
  if (score <= 29) return 8;
  return 9;
};

/** The highest character level (HB v0.10.86, the class rebuild: level cap 20). */
ARNEYAN.maxLevel = 20;

/** Base to Hit by Level, by progression group (index = level; characters stop at 20, the rows past it stay for NPCs). */
ARNEYAN.bthProgressions = {
  martial: { label: "Martial (+2 per 3 levels)", table: [0, 0, 1, 2, 2, 3, 4, 4, 5, 6, 6, 7, 8, 8, 9, 10, 10, 11, 12, 12, 13, 14, 14, 15, 16] },
  knight: { label: "Knight (one behind the Fighter)", table: [0, 0, 0, 1, 1, 2, 3, 3, 4, 5, 5, 6, 7, 7, 8, 9, 9, 10, 11, 11, 12, 13, 13, 14, 15] },
  divine: { label: "Divine (+1 per 3 levels)", table: [0, 0, 0, 1, 1, 1, 2, 2, 2, 3, 3, 3, 4, 4, 4, 5, 5, 5, 6, 6, 6, 7, 7, 7, 8] },
  // Books v0.10.41 (K48 B-S1): the Rogue and the Assassin join the Knight track from 13th (+7 at 13th, +15 at 24th).
  // HB v0.10.74 (K150, R-F35): a ramp to the jump: +3 at 9th, +4 at 11th, +5 at 12th.
  rogue: { label: "Rogue (+1 at 4th, +3 at 9th, +4 at 11th, +5 at 12th, then the Knight track)", table: [0, 0, 0, 0, 1, 1, 1, 1, 1, 3, 3, 4, 5, 7, 8, 9, 9, 10, 11, 11, 12, 13, 13, 14, 15] },
  arcane: { label: "Arcane (+1 per 6 levels)", table: [0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 2, 2, 2, 2, 2, 2, 3, 3, 3, 3, 3, 3, 4] }
};

ARNEYAN.bth = function (progression, level) {
  const p = ARNEYAN.bthProgressions[progression] ?? ARNEYAN.bthProgressions.arcane;
  const l = Math.clamp(Math.floor(level) || 0, 0, 24);
  return p.table[l];
};

ARNEYAN.hitDice = { d4: "d4", d6: "d6", d8: "d8", d10: "d10", d12: "d12" };

/** Small, Medium and Large are the Codex's sizes for characters; Monsters & Treasure adds Tiny, Huge and Gargantuan. */
ARNEYAN.sizes = { tiny: "Tiny", small: "Small", medium: "Medium", large: "Large", huge: "Huge", gargantuan: "Gargantuan" };
/** Token width and height in grid squares for each size. */
ARNEYAN.tokenSizes = { tiny: 0.5, small: 1, medium: 1, large: 2, huge: 3, gargantuan: 4 };

/** Changing shape: harmless creatures from Monsters & Treasure offered as quick forms, and objects (helpless, own stats). */
ARNEYAN.harmlessForms = ["Toad", "Rat", "Moth", "Lizard", "Crab", "Black Cat", "Weasel", "Goat", "Raven", "Bat"];
ARNEYAN.objectForms = Object.fromEntries([
  ["teapot", "a teapot"], ["stone-block", "a block of stone"], ["wooden-chair", "a chair"], ["book-cover", "a book"],
  ["barrel", "a barrel"], ["flower-pot", "a flower pot"], ["chest", "a chest"], ["broom", "a broom"], ["top-hat", "a hat"],
  ["pumpkin", "a pumpkin"], ["stone-bust", "a statue"], ["old-lantern", "a lantern"], ["leather-boot", "a boot"],
  ["beer-stein", "a tankard"], ["acorn", "an acorn"], ["oak", "a tree"]
].map(([g, label]) => [g, { label, img: `systems/arneyan/assets/icons/form-${g}.svg` }]));

ARNEYAN.armourCategories = { light: "Light", medium: "Medium", heavy: "Heavy", shield: "Shield" };

ARNEYAN.castingAbilities = { "": "None", int: "Intelligence", wis: "Wisdom", cha: "Charisma" };

ARNEYAN.saveTypes = { "": "None", fort: "Fortitude", ref: "Reflex", will: "Will" };

ARNEYAN.weaponAbilities = { str: "Strength", dex: "Dexterity", finesse: "Finesse (best of Str/Dex)" };

/** Weapon traits from the Codex (Section III, Weapon Traits). `auto` says what the system does with each. */
/** Kinds of storage place, with their default art. */
ARNEYAN.storageKinds = {
  chest: { label: "Chest or strongbox", icon: "locked-chest" },
  bank: { label: "Bank vault", icon: "bank" },
  home: { label: "Home or base", icon: "house" },
  ship: { label: "Ship's hold or wagon", icon: "galleon" },
  locker: { label: "Guild or temple locker", icon: "locked-box" },
  other: { label: "Somewhere else", icon: "wooden-crate" }
};
ARNEYAN.storageIcon = kind => `systems/arneyan/assets/icons/place-${ARNEYAN.storageKinds[kind]?.icon ?? "locked-chest"}.svg`;

/**
 * Ready-made modes for magic weapons (the forge and a weapon's sheet): what it's called when switched on, the
 * extra damage it adds to every hit while on, and any light it gives. Flaming is the Catalogue's Flame Tongue.
 */
ARNEYAN.weaponModes = {
  flaming: { label: "Flaming", mode: "Ignited", formula: "1d6", type: "fire", light: 20 },
  frost: { label: "Frost", mode: "Rimed", formula: "1d6", type: "cold", light: 0 },
  shocking: { label: "Shocking", mode: "Crackling", formula: "1d6", type: "lightning", light: 0 },
  thundering: { label: "Thundering", mode: "Rumbling", formula: "1d6", type: "thunder", light: 0 },
  radiant: { label: "Radiant", mode: "Shining", formula: "1d6", type: "radiant", light: 20 },
  venomous: { label: "Venomous", mode: "Dripping", formula: "1d6", type: "poison", light: 0 },
  corrosive: { label: "Corrosive", mode: "Hissing", formula: "1d6", type: "acid", light: 0 },
  shadow: { label: "Shadow", mode: "Shadowed", formula: "1d6", type: "necrotic", light: 0 },
  psychic: { label: "Mindpiercing", mode: "Whispering", formula: "1d6", type: "psychic", light: 0 }
};

/** Ammunition kinds: a weapon fires one, an ammunition stack is one. */
ARNEYAN.ammoKinds = { "": "None", arrow: "Arrows", bolt: "Bolts", stone: "Sling stones", bullet: "Bullets (firearms)", dart: "Blowgun needles or darts" };

/** What a weapon is made of, for "non-silvered" and "non-adamantine" Resistance (Monsters & Treasure). Kept in its traits. */
ARNEYAN.weaponMaterials = {
  Silvered: "Silver weapon: full damage to creatures that resist non-silvered weapons (werewolves, devils).",
  Adamantine: "Adamantine weapon: full damage to creatures that resist non-adamantine weapons.",
  "Cold iron": "Cold iron: the bane of fey and fiends. Some monsters' Regeneration doesn't work against it (see their stat blocks).",
  Mithral: "Mithral: light, fine metal (the Catalogue's mithral tools). No rule of its own yet.",
  Nalwood: "Nalwood (Tariel): dead wood of the black-barked, half-aware Nal trees, treated until it is as hard as steel. It doesn't burn, and its field disrupts the Weave: a creature it wounds has Disadvantage on the save to keep concentrating on a spell. Not magic, so it doesn't beat non-magical resistance."
};

ARNEYAN.weaponTraits = {
  "Versatile": { text: "The damage die steps up one size when wielded two-handed (d6 to d8, d8 to d10, d10 to d12, 2d4 to 2d6).", auto: "The damage card offers the two-handed roll." },
  "Heavy": { text: "Disadvantage on the attack roll unless your Strength score is 13 or higher.", auto: "Disadvantage applied (Small creatures always; Large never)." },
  "Armour Piercing": { text: "Ignores 2 points of the target's AC from armour specifically (not Dexterity or Feats).", auto: "Reminder on the attack card." },
  "Cleaving": { text: "You can use the Cleave manoeuvre with this weapon up to twice per turn instead of once." },
  "Brace": { text: "Advantage on the attack roll against a charging enemy (stacks with Receiving Charge).", auto: "Reminder on the attack card." },
  "Sunder": { text: "Advantage on Disarm attempts and on checks to break objects." },
  "Finesse": { text: "Use Dexterity instead of Strength for attack and damage.", auto: "Uses the better of Strength and Dexterity." },
  "Reach": { text: "Extends melee range by 5ft." },
  "Light": { text: "Can be used in the off-hand under the Dual Wielding rules." },
  "Thrown": { text: "Can be thrown for the same damage as a melee strike." },
  "Concealable": { text: "Can be hidden on your person without a check; Advantage to keep it hidden during a search." },
  "Entangling": { text: "Advantage on Trip and Grapple attempts made with this weapon." },
  "Two-handed": { text: "Needs both hands; it can't be dual wielded.", auto: "Features for two-handed weapons (Crushing Blow) apply to it." },
  "Two-handed on foot": { text: "Held in both hands on foot, in one when mounted (a Lance).", auto: "Features for two-handed weapons apply unless its Mounted switch is on." }
};

/**
 * What a rule's `weapon` scope may say: the rule counts only on attack and damage rolls with a weapon that fits, and
 * is a reminder (its "when") on the rest.
 */
/** Weapon groups (HB v0.10.70, K132): the Fighter's Weapon Specialisation and Weapon Training go by group. */
ARNEYAN.weaponGroups = { bind: "Bind", hew: "Hew", hook: "Hook", "pinning fire": "Pinning Fire", clinch: "Clinch" };
ARNEYAN.ruleWeaponScopes = { "two-handed": "Two-handed weapons", chosen: "The weapons picked on the item",
  "group:bind": "Bind weapons", "group:hew": "Hew weapons", "group:hook": "Hook weapons", "group:pinning fire": "Pinning Fire weapons", "group:clinch": "Clinch weapons" };

// A Knack (an ancestry's "choose one skill at creation"): Advantage on its checks, not a Proficiency tier, no slot.
/** The crafting Skills: those with an Artisan's or Artificer toolkit (Handbook, Starting Packs). A "Craft skill" (the
 *  Dwarf's and the Automaton's Knack) is one of these. */
ARNEYAN.craftSkills = ["Alchemy", "Armourer", "Blacksmithing", "Bowyer/Fletcher", "Brewing", "Carpentry", "Cobbling", "Cooking",
  "Gem Cutting", "Leatherworking", "Pottery", "Stonemasonry", "Weaponsmithing", "Weaving", "Winemaking"];
ARNEYAN.skillTiers = { trained: "Trained", master: "Master", knack: "Knack" };

/** Session and month uses are not given back by a rest: the GM resets them (the sheet's uses box). */
ARNEYAN.usesPer = { "": "At will", encounter: "Per encounter", day: "Per day", rest: "Per long rest", week: "Per week", session: "Per session", month: "Per month" };

ARNEYAN.abilityKinds = { "class": "Class ability", action: "Action or manoeuvre", ancestry: "Ancestry trait", monster: "Monster ability", other: "Other" };

ARNEYAN.books = { phb: "Player's Handbook", mt: "Monsters & Treasure" };

ARNEYAN.damageTypes = {
  slashing: "Slashing", piercing: "Piercing", bludgeoning: "Bludgeoning", fire: "Fire", cold: "Cold",
  lightning: "Lightning", thunder: "Thunder", acid: "Acid", poison: "Poison", necrotic: "Necrotic",
  radiant: "Radiant", psychic: "Psychic", force: "Force", healing: "Healing"
};

ARNEYAN.spellLevels = ["Cantrip", "1st", "2nd", "3rd", "4th", "5th", "6th", "7th", "8th", "9th"];

/** NWP slots before books v0.10.47 (K54 has none: skills are learned in downtime). Kept for old notes only. */
ARNEYAN.nwpSlots = function (level) {
  return 3 + [4, 8, 12, 16, 20, 24].filter(l => level >= l).length;
};

/** Inventory slots from Strength (F16): 16 at 6 or less, 18 at 7 to 12, 20 at 13 to 15, 22 at 16+. */
ARNEYAN.inventorySlots = function (str) {
  if (str >= 16) return 22;
  if (str >= 13) return 20;
  if (str <= 6) return 16;
  return 18;
};

/** F18: what the sheet adds on top of the Max HP box, as "+ 1 Toughness" ("" when nothing), so the box never reads as off by one.
 *  Characters name each bonus (hp.parts, first part = the box); monsters show one total (hp.raw - hp.base). Then any multiplier and the minimum of 1. */
ARNEYAN.hpBonusText = function (hp) {
  if (!hp) return "";
  const sign = n => `${n < 0 ? "\u2212" : "+"} ${Math.abs(n)}`;
  const words = [];
  if (Array.isArray(hp.parts)) {
    for (const p of hp.parts.slice(1)) if (Number(p?.value)) words.push(`${sign(Number(p.value))} ${String(p.label ?? "").replace(/\s*\(x\d+\)$/, "")}`.trim());
  } else if (Number.isFinite(hp.raw) && Number.isFinite(hp.base) && hp.raw !== hp.base) {
    words.push(`${sign(hp.raw - hp.base)} bonuses`);
  }
  const mult = Number.isFinite(hp.mult) ? hp.mult : (hp.halved ? 0.5 : 1);
  if (mult !== 1) words.push(mult === 0.5 ? "then halved" : mult === 2 ? "then doubled" : `then \u00d7${Math.round(mult * 100) / 100}`);
  if (Number.isFinite(hp.raw) && Number.isFinite(hp.max) && hp.max === 1 && Math.floor(hp.raw * mult) < 1) words.push("(minimum 1)");
  return words.join(" ");
};

/**
 * Each class's key attributes (Book III, the Core Chassis; books v0.10.25): the Class Save DC uses the higher where a
 * class lists two. A class not listed (homebrew) uses its own keyAbility.
 */
ARNEYAN.classKeys = {
  Archer: ["dex", "wis"], Artificer: ["int"], Assassin: ["dex", "int"], Barbarian: ["str", "con"], Bard: ["cha", "dex"],
  Cleric: ["wis"], "Cleric (Battle Priest)": ["wis"], Druid: ["wis"], Fighter: ["str", "dex"], Gunslinger: ["dex", "wis"],
  Illusionist: ["int"], Knight: ["cha", "str"], Spellblade: ["int", "str"], Magus: ["int", "str"], Monk: ["wis", "dex"], Necromancer: ["int"],
  Paladin: ["cha", "str"], Ranger: ["dex", "wis"], Rogue: ["dex", "int"], Sorcerer: ["cha"], Swashbuckler: ["dex", "cha"],
  Warlock: ["cha"], Witch: ["wis"], Wizard: ["int"]
};

/** Classes whose Class Save DC uses one attribute whatever the other key attribute (HB v0.10.80, the Core Chassis'
 * Class Save DC row): the Paladin's Charisma and the Spellblade's Intelligence. */
ARNEYAN.classDCKey = { Paladin: "cha", Spellblade: "int", Magus: "int" };

/** Half level, minimum 1, rounded down. */
ARNEYAN.halfLevel = function (level) {
  return Math.max(1, Math.floor((Number(level) || 0) / 2));
};

/** Exhaustion levels (cumulative). */
ARNEYAN.exhaustion = [
  "",
  "Sluggish: Disadvantage on Initiative",
  "Weary: speed halved",
  "Heavy Fatigue: Disadvantage on attribute checks and attacks",
  "Debilitated: Max HP halved",
  "Delirious: speed 0, cannot cast spells",
  "Dead"
];

/* -------------------------------------------- */
/*  Conditions (The Arneyan Codex, Section IV)  */
/* -------------------------------------------- */

const R = (key, value, when) => (when ? { key, value, when } : { key, value });
const INCAP = [R("no.act", 1), R("no.cast", 1)];
const HELPLESS = [...INCAP, R("speed.mult", 0), R("fail.check.str", 1), R("fail.check.dex", 1), R("fail.save.ref", 1), R("adv.against", 1)];

/**
 * Conditions as token status effects. `rules` use the same vocabulary as feats and features.
 * Things that need judgement (line of sight, the source of fear) are left as notes.
 */
ARNEYAN.conditions = {
  blinded: { name: "Blinded", icon: "blindfold", rules: [R("adv.attack", -1), R("adv.against", 1), R("note.check", "Blinded: automatically fails checks that rely on sight")],
    text: "Cannot see. Automatically fails checks that rely on sight. Attacks against it have Advantage; its own attacks have Disadvantage, and it must guess the target's square." },
  burning: { name: "Burning", icon: "flame", rules: [R("note.init", "Burning: takes 1d6 fire damage at the start of each turn")],
    text: "On fire. Takes 1d6 fire damage at the start of each of its turns. Ends when doused: an action to stop, drop and roll, full immersion in water, or an ally spending an action to smother the flames. Each time it is set alight again adds 1d6 (Burning 2: 2d6).", turnDamage: { formula: "1d6", type: "fire" }, counter: "stack" },
  charmed: { name: "Charmed", icon: "charm", rules: [R("note.attack", "Charmed: cannot attack the charmer or target them with harmful abilities or spells")],
    text: "Regards the charmer as a trusted friend. Cannot attack the charmer or target them with harmful abilities or spells. The charmer has Advantage on Charisma checks against it." },
  deafened: { name: "Deafened", icon: "sound-off", rules: [R("note.check", "Deafened: automatically fails checks that rely on hearing")],
    text: "Cannot hear. Automatically fails checks that rely on hearing. Immune to effects that work only through sound." },
  dominated: { name: "Dominated", icon: "puppet", rules: [R("note.attack", "Dominated: the controller can command it")],
    text: "As Charmed, but the controller can command it (an action to issue orders). It gets a fresh save whenever ordered to act against its nature or to harm itself." },
  // HB v0.10.72 (R-B94): Frightened is the lesser fear, Terrified the greater; a creature is one or the other, never both.
  frightened: { name: "Frightened", icon: "terror", rules: [R("adv.attack", -1, "while it can see the source of its fear"), R("note.attack", "Frightened: speed halved while it moves closer to the source of its fear")],
    text: "The lesser fear. Disadvantage on attack rolls while it can see the source of its fear, and its speed is halved while it moves closer to the source. An effect that makes a creature flee or move away makes it Terrified instead." },
  terrified: { name: "Terrified", icon: "screaming", rules: [R("adv.attack", -1, "while it can see the source of its fear"), R("adv.check", -1, "while it can see the source of its fear"), R("note.attack", "Terrified: can't willingly move closer to the source of its fear")],
    text: "The greater fear. Disadvantage on attack rolls and attribute checks while it can see the source of its fear, and it can't willingly move closer to it. If the effect says it must flee, it spends its turns moving away at full speed and drops anything it holds if told to." },
  turned: { name: "Turned", icon: "holy-symbol", rules: [R("adv.attack", -1, "while it can see the turner"), R("adv.check", -1, "while it can see the turner"), R("note.attack", "Turned: Terrified of the turner, and spends its turns moving away from it")],
    text: "Turn Undead: Terrified of the turner, and must also spend its turns moving away from it. Lasts 1 minute or until the turner attacks it." },
  incapacitated: { name: "Incapacitated", icon: "drop-weapon", rules: [...INCAP],
    text: "Cannot take actions or act out of turn. It can still move unless another condition says otherwise, and it cannot cast spells or maintain concentration." },
  invisible: { name: "Invisible", icon: "invisible", rules: [R("adv.attack", 1), R("adv.against", -1)],
    text: "Cannot be seen without magic or special senses. Attacks against it have Disadvantage; its own attacks have Advantage. Ends the moment it attacks or casts a spell." },
  paralysed: { name: "Paralysed", icon: "frozen-body", rules: [...HELPLESS, R("crit.against.close", 1)],
    text: "Incapacitated, Speed 0 and unable to speak. Automatically fails Strength and Dexterity checks and Reflex saves. Attacks against it have Advantage, and any melee hit from within 5ft is a critical hit." },
  petrified: { name: "Petrified", icon: "stone-bust", counter: "none", rules: [...HELPLESS, R("crit.against.close", 1), R("immune", "poison")],
    text: "Turned to stone. Treated as Paralysed and unaware of its surroundings. It does not age or need food, and is immune to poison and disease." },
  poisoned: { name: "Poisoned / Sickened", icon: "poison-bottle", counter: "stage", rules: [R("adv.attack", -1), R("adv.check", -1), R("note.save", "Poisoned: repeat the Fortitude save at the end of each turn")],
    text: "Disadvantage on attack rolls and attribute checks. If the source is a poison, it takes 1d6 poison damage at the start of each turn, the same every turn, and repeats the Fortitude save at the end of each turn; a success ends it." },
  prone: { name: "Prone", icon: "falling", counter: "none", rules: [R("adv.against.melee", 1), R("adv.against.ranged", -1)],
    text: "Melee attacks against it have Advantage; ranged attacks against it have Disadvantage. Standing up costs half its movement." },
  restrained: { name: "Restrained", icon: "manacles", rules: [R("speed.mult", 0), R("adv.attack", -1), R("adv.save.ref", -1), R("adv.against", 1)],
    text: "Speed 0. Disadvantage on its attacks and on Reflex saves; attacks against it have Advantage. Breaking free is a Strength or Dexterity check against the source's DC, as an action." },
  // HB 0.10.179 (K444): held fast. Counts as Restrained, and no somatic components.
  // `also`: the conditions it counts as (statusesOf adds them, and their rules apply once).
  grappled: { name: "Grappled", icon: "grab", also: ["restrained"], rules: [R("note.spell", "Grappled: it can't perform somatic components, so only spells with no S component")],
    text: "Held fast. Counts as Restrained (see Unarmed Combat & Grappling), and it can't perform somatic components. Until it breaks free." },
  stunned: { name: "Stunned", icon: "knockout", rules: [...HELPLESS],
    text: "Incapacitated, Speed 0 and able to speak only falteringly. Automatically fails Strength and Dexterity checks and Reflex saves. Attacks against it have Advantage." },
  unconscious: { name: "Unconscious", icon: "night-sleep", counter: "none", rules: [...HELPLESS, R("crit.against.close", 1)],
    text: "Incapacitated, Speed 0 and unaware. Drops anything it holds and falls Prone. Automatically fails Strength and Dexterity checks and Reflex saves. Attacks against it have Advantage, and any melee hit from within 5ft is a critical hit." },
  // The rest of the Codex's conditions table (Section IV).
  confused: { name: "Confused", icon: "spinning-top", rules: [R("note.init", "Confused: roll 1d10 at the start of each turn (1-3 attack the nearest creature, 4-6 do nothing, 7-8 move randomly at full speed, 9-10 act normally)")],
    text: "Acts at random. At the start of each of its turns roll 1d10: 1-3 it attacks the nearest creature, friend or foe; 4-6 it does nothing; 7-8 it moves in a random direction at full speed; 9-10 it acts normally." },
  // HB v0.10.103: Shaken covers the next attack roll or check (HB 0.10.110: not a save, which reads adv.save).
  shaken: { name: "Shaken", icon: "worried-eyes", rules: [R("adv.attack", -1), R("adv.check", -1), R("note.attack", "Shaken: remove it after this roll"), R("note.check", "Shaken: remove it after this check")],
    text: "Disadvantage on its next attack roll or check. Ends after that roll or check, or the effect's duration." },
  slowed: { name: "Slowed", icon: "snail", rules: [R("speed.mult", 0.5), R("note.attack", "Slowed: only one attack per round")],
    text: "Half Speed, and only one attack per round." },
  weakened: { name: "Weakened", icon: "arm-sling", rules: [R("adv.attack", -1, "with a Strength-based attack"), R("adv.check.str", -1), R("adv.save.fort", -1)],
    text: "The body fails. Disadvantage on Strength-based attacks, Strength checks and Fortitude saves." },
  // New in HB v0.10.103.
  unbalanced: { name: "Unbalanced", icon: "foot-trip", rules: [R("adv.against", 1), R("adv.save.ref", -1), R("adv.check.dex", -1)],
    text: "Caught out of position. Attacks against it have Advantage, and it has Disadvantage on Reflex saves and Dexterity checks. Lasts until the end of its next turn; it ends early when it spends half its movement to recover its footing." },
  dazed: { name: "Dazed", icon: "knocked-out-stars", rules: [R("no.reactions", 1), R("note.attack", "Dazed: on its turn it can move or take its action, not both")],
    text: "Stunned a little. On its turn it can move or take its action, not both, and it can't act out of turn." },
  dazzled: { name: "Dazzled", icon: "sunglasses", rules: [R("adv.attack.ranged", -1), R("note.attack", "Dazzled: everything it sees counts as Partially Hidden to it")],
    text: "Its sight swims. Everything it sees counts as Partially Hidden to it, and it has Disadvantage on ranged attacks." },
  addled: { name: "Addled", icon: "brainstorm", rules: [R("adv.save.will", -1), R("adv.check.int", -1), R("adv.check.wis", -1), R("adv.check.cha", -1), R("note.spell", "Addled: casting a spell needs a concentration check (DC 10 + the spell's level), or the spell is lost")],
    text: "The mind fogged. Disadvantage on Will saves and on Intelligence, Wisdom and Charisma checks. Casting a spell needs a concentration check (DC 10 + the spell's level), or the spell is lost." },
  fascinated: { name: "Fascinated", icon: "psychic-waves", rules: [R("note.attack", "Fascinated: can't take actions other than watching or moving towards the source; ends if it or an ally is attacked or clearly threatened")],
    text: "Rapt. It can't take actions other than watching or moving towards the source, and doesn't notice anything else. Ends at once if it or an ally is attacked or clearly threatened." },
  bleeding: { name: "Bleeding", icon: "bleeding-wound", rules: [R("note.init", "Bleeding: takes 1d4 damage at the start of each turn")],
    text: "Bleeding from wounds. Takes 1d4 at the start of each of its turns, and 1d4 more each time a new wound opens (Bleeding 2 deals 2d4). Ends when it is healed by any amount, is treated (First Aid, a Treating wounds check against DC 12, or a bandage), or saves (Fortitude, the source's DC) at the end of a turn.", turnDamage: { formula: "1d4", type: "" }, counter: "stack" },
  // Hiding tiers (books v0.10.10, K2): set from a Hide roll's card (stealth.mjs), one at a time.
  hiddenPartial: { name: "Partially Hidden", icon: "semi-closed-eye", counter: "none", rules: [],
    text: "Hide 12-14: Search DC 12. Stays hidden only while heavily obscured or behind three-quarters or full cover. Darkvision doesn't find it. Attacking, casting a spell or a loud noise ends it." },
  hiddenFull: { name: "Hidden", icon: "hood", counter: "none", rules: [],
    text: "Hide 15-19: Search DC 15. Stays hidden while lightly or heavily obscured or behind any cover. Darkvision and tremorsense don't find it. Attacking, casting a spell or a loud noise ends it." },
  hiddenComplete: { name: "Completely Hidden", icon: "cowled", counter: "none", rules: [],
    text: "Hide 20+: Search DC 20. As Hidden, and blindsight and truesight don't find it either. Attacking, casting a spell or a loud noise ends it." },
  surprised: { name: "Surprised", icon: "surprised", counter: "none", rules: [...INCAP, R("speed.mult", 0), R("no.reactions", 1)],
    text: "Caught unaware: in the surprise round it can't move, take actions or act out of turn. Comes off when the next round begins." },
  // A solo's phase marker (M&T v0.10.75, Running a Solo: Phases; replaces Bloodied), put on by solo.mjs. No rules of its own.
  phase: { name: "New phase", icon: "cracked-shield", counter: "none", rules: [],
    text: "A solo in its second or third phase (Running a Solo): its HP came back in full, its conditions and hostile effects ended. A marker of the phase; it has no effect of its own." },
  concentrating: { name: "Concentrating", icon: "concentration-orb", counter: "none", rules: [], system: true,
    text: "Maintaining a concentration effect. Taking damage calls for a Fortitude save, DC 10 or half the damage, whichever is higher." },
  dead: { name: "Dead", icon: "skull-crossed-bones", rules: [...HELPLESS], system: true, counter: "none", text: "Dead." }
};

/** Exhaustion as rules (cumulative). */
ARNEYAN.exhaustionRules = [
  [],
  [R("adv.init", -1)],
  [R("speed.mult", 0.5)],
  [R("adv.check", -1), R("adv.attack", -1)],
  [R("hp.mult", 0.5)],
  [R("speed.mult", 0), R("no.cast", 1)],
  []
];

/** Rule keys, for the editor and validation. Keys ending in a dot take a suffix. */
ARNEYAN.ruleKeys = {
  "Numbers": ["ability.str", "ability.dex", "ability.con", "ability.int", "ability.wis", "ability.cha", "ac", "attack", "attack.melee", "attack.ranged",
    "damage", "damage.melee", "damage.ranged", "spell.damage", "cantrip.damage", "spell.dc", "class.dc", "save", "save.fort", "save.ref", "save.will",
    "check", "check.str", "check.dex", "check.con", "check.int", "check.wis", "check.cha", "skill", "init", "speed", "hp.max", "hp.level", "nwp", "inventory",
    "slots.1", "slots.2", "slots.3", "slots.4", "slots.5", "slots.6", "slots.7", "slots.8", "slots.9", "slots.highest",
    "ac.base", "crit.range", "dr", "heal.perdie", "speed.fly",
    // The Monk's: AC with no Dexterity while unarmoured, and a base speed lost over the inventory limit.
    "ac.unarmoured", "speed.base",
    // One more use of the named feature (Voice of the Grove: uses.extra.wild-shape; the Champion's Twice Challenged:
    // uses.extra.challenge; the Witch's Curse at 18th: uses.extra.patron-curse).
    "uses.extra.wild-shape", "uses.extra.challenge", "uses.extra.patron-curse",
    // Passive awareness (books v0.10.10, K2): a flat bonus; surprise: added to it only to notice an ambush;
    // surprise.against: taken off the targets' passive awareness when this creature is among the ambushers;
    // surprise.tier: its Hide counts that many tiers higher against creatures it ambushes (the Assassin's Surprise).
    "awareness", "surprise", "surprise.against", "surprise.tier",
    // HP regained on top of the usual after a long rest (the Monk's Fast Healing, books v0.10.38).
    "rest.heal",
    // While a shield is equipped (Shield Expert, 8 Nov 2026): ac.shield adds to AC; shield.reflex adds the shields' AC to Reflex.
    "ac.shield", "shield.reflex", "cantrips.extra",
    // Damage this much or less never breaks concentration (Steady Focus, HB 0.10.95: 10).
    "concentration.ignore",
    // Light the creature sheds, in feet (the Light spell on it or on something it holds: light.bright 20, light.dim 40).
    "light.bright", "light.dim"],
  "When applied (once)": ["hp.temp", "exhaustion"],
  "Multipliers and limits": ["speed.mult", "hp.mult", "no.cast", "no.act", "no.reactions"],
  // Value n: the weapon's own damage dice showing n or less are rolled again once (2: Crushing Blow's 1s and 2s).
  // unarmed.dice: dice ("1d8") an Unarmed Strike uses instead of its own when bigger (Monk's Hand-to-Hand Combat).
  "Weapon dice": ["damage.reroll", "unarmed.dice", "heal.reroll"],
  "Advantage (+1) or Disadvantage (-1)": ["adv.attack", "adv.attack.melee", "adv.attack.ranged", "adv.attack.first", "adv.attack.first.melee", "adv.save", "adv.save.fort", "adv.save.ref", "adv.save.will",
    "adv.check", "adv.check.str", "adv.check.dex", "adv.check.con", "adv.check.int", "adv.check.wis", "adv.check.cha", "adv.skill", "adv.init", "adv.luck", "adv.concentration",
    "adv.awareness", "adv.surprise"],
  "Against this creature": ["adv.against", "adv.against.melee", "adv.against.ranged", "adv.against.first", "adv.against.first.melee", "adv.against.first.mine", "crit.against.close"],
  "Automatic failure": ["fail.save.fort", "fail.save.ref", "fail.save.will", "fail.check.str", "fail.check.dex", "fail.check.con", "fail.check.int", "fail.check.wis", "fail.check.cha"],
  "Traits": ["resist", "immune", "vuln", "sense"],
  "Reminders": ["note.attack", "note.damage", "note.save", "note.check", "note.skill", "note.spell", "note.init"]
};
ARNEYAN.allRuleKeys = new Set(Object.values(ARNEYAN.ruleKeys).flat());
