import { ARNEYAN } from "../config.mjs";
import { servantOf, godOf, characterAllegiance, npcAllegiance } from "../favour.mjs";
import { ModSet, collectRules, wordList, usesMax, featureLevel, optionPickMax, optionPicks, doubledResists, doubledSenses } from "../effects.mjs";
import { awarenessOf } from "../awareness.mjs";

const { NumberField, StringField, HTMLField, SchemaField, BooleanField, ArrayField } = foundry.data.fields;

const int = (initial = 0, opts = {}) => new NumberField({ required: true, nullable: false, integer: true, initial, ...opts });
const str = (initial = "") => new StringField({ required: true, blank: true, initial });

function abilitiesSchema() {
  const out = {};
  for (const k of Object.keys(ARNEYAN.abilities)) {
    // drain: points lost to a disease, a drain or the like, until restored. burn: Strength, Dexterity or Constitution
    // burned by Spellburn (HB v0.10.86): off the score for everything, Max HP and the death threshold included, back
    // with long rests.
    // beyond and beyondNote: a boost past The Mortal Limit from an extraordinary source the GM notes (HB Character
    // Creation: legendary magic, a god's blessing, a bargain), added after the cap.
    out[k] = new SchemaField({ value: int(10, { min: 0, max: 30 }), drain: int(0, { min: 0, max: 30 }), burn: int(0, { min: 0, max: 30 }),
      beyond: int(0, { min: 0, max: 10 }), beyondNote: str() });
  }
  return new SchemaField(out);
}

/**
 * The Ancestry Save DC (Character Creation; Codex): 10 + half the character level (minimum 1) + the stated attribute's
 * modifier, one for each attribute ({ str: 13, con: 14, ... }). Pure, for tests.
 */
export function ancestryDCs(level, abilities = {}) {
  const half = ARNEYAN.halfLevel(level);
  return Object.fromEntries(Object.entries(abilities).map(([k, v]) => [k, 10 + half + (Number(v?.mod) || 0)]));
}

/**
 * An attribute's score and modifier after rules, drain and burn. `modUnburned` is kept for older callers and, since
 * HB v0.10.86 (a burned score "uses its lowered value for everything, Max HP and the death threshold included"), is
 * the same as `mod`. `modWhole` leaves both out: the modifier a level's HP is rolled with (drained and burned points'
 * effect on Max HP is `drainMod` x level, taken off while it lasts, so it must not be rolled in as well).
 */
export function abilityAfter(a, bonus = 0) {
  const drain = Math.max(0, Number(a.drain) || 0), burn = Math.max(0, Number(a.burn) || 0);
  const whole = Math.clamp(a.value + bonus, 0, 30);
  const total = Math.clamp(a.value + bonus - drain - burn, 0, 30);
  return { total, mod: ARNEYAN.abilityMod(total), modUnburned: ARNEYAN.abilityMod(total), modWhole: ARNEYAN.abilityMod(whole), drainMod: ARNEYAN.abilityMod(total) - ARNEYAN.abilityMod(whole),
    lost: [...(drain ? [{ label: "Drained", value: -drain }] : []), ...(burn ? [{ label: "Burned (Spellburn)", value: -burn }] : [])] };
}

/**
 * The Mortal Limit (HB Character Creation): a character's score from its stored value and ordinary sources (ancestry,
 * feats, items, spells) stops at 20, the excess lost; a class's permanent attribute reward can carry it past 20, to 22
 * at most; an extraordinary source the GM notes (beyond) is added after the cap. Returns the score and the parts to
 * show: the points lost to each cap and the extraordinary boost. Pure, for tests.
 */
export function mortalLimit(value, ordinary = 0, reward = 0, beyond = 0, note = "", penalty = 0) {
  // Penalties (a curse, Reduce) come off after the cap, so a bonus the cap took can't swallow them.
  const plain = value + ordinary;
  const first = Math.min(plain, 20) + Math.min(0, Number(penalty) || 0);
  const second = reward > 0 ? Math.min(first + reward, Math.max(22, first)) : first + reward;
  const extra = Math.max(0, Number(beyond) || 0);
  return { score: second + extra, parts: [
    ...(plain > 20 ? [{ label: "The Mortal Limit: ordinary sources stop at 20", value: 20 - plain }] : []),
    ...(first + reward > second ? [{ label: "The Mortal Limit: a class reward stops at 22", value: second - first - reward }] : []),
    ...(extra ? [{ label: `Beyond the Mortal Limit${String(note ?? "").trim() ? ` (${String(note).trim()})` : ""}`, value: extra }] : [])
  ] };
}

/** Prepare ability modifiers on any actor. */
function prepareAbilities(system) {
  // Drained and burned points count here too, so rules that read a modifier (@abilities.cha.mod) follow them.
  for (const a of Object.values(system.abilities)) a.mod = ARNEYAN.abilityMod(Math.clamp(a.value - (Number(a.drain) || 0) - (Number(a.burn) || 0), 0, 30));
}

/** The class level a feature counts by: its class (or its kit's class), else the character's level. */
export function classLevelFor(item, classes, actor, level) {
  const name = String(item?.system?.className ?? "").toLowerCase();
  if (!name) return level;
  const named = n => classes.find(c => c.name.toLowerCase() === n || c.name.toLowerCase().startsWith(`${n} `));
  const kit = (actor.items ?? []).find?.(i => i.type === "kit" && i.name.toLowerCase() === name);
  const cls = named(name) ?? (kit?.system?.className ? named(String(kit.system.className).toLowerCase()) : null);
  return cls?.system?.levels ?? level;
}

/**
 * The attribute a class casts with on this character: a kit of that class can swap it (HB 0.10.110: the Glamourwright
 * Illusionist casts with Charisma, "for everything Intelligence does in this class"). Blank for a non-caster.
 */
export function castingAbilityOf(cls) {
  const own = cls?.system?.castingAbility || "";
  if (!own) return "";
  const n = String(cls.name ?? "").toLowerCase();
  const kit = [...(cls.parent?.items ?? [])].find(i => i.type === "kit" && i.system?.castingAbility
    && (String(i.system.className ?? "").toLowerCase() === n || n.startsWith(`${String(i.system.className ?? "").toLowerCase()} `)));
  return kit?.system?.castingAbility || own;
}

/** The best magic bonus among the melee weapons in hand (the Swashbuckler's Parry adds it, HB 0.10.110). */
export function meleeMagicOf(actor) {
  let best = 0;
  try {
    for (const i of actor?.items ?? []) if (i.type === "weapon" && i.system?.equipped && !i.system?.ranged) best = Math.max(best, Number(i.system.magic) || 0);
  } catch { /* none */ }
  return best;
}

/** What a uses formula can read: attribute modifiers (@dex.mod), @level, @half and @casting.mod. */
/** The shield carried (Brace, HB v0.10.164): its AC bonus, and Brace's points (that + 1; none without a shield). */
export function shieldData(actor) {
  const ac = (actor?.items ?? []).filter(i => i.type === "armour" && i.system?.equipped && i.system?.category === "shield")
    .reduce((m, i) => Math.max(m, Number(i.system.ac) || 0), 0);
  return { ac, brace: ac > 0 ? ac + 1 : 0 };
}

function usesBase(s, classes, actor = null) {
  const ab = Object.fromEntries(Object.entries(s.abilities ?? {}).map(([k, v]) => [k, { value: v.total ?? v.value, mod: v.mod ?? ARNEYAN.abilityMod(v.total ?? v.value) }]));
  // "Your casting-stat modifier": the best among the casting classes.
  const casting = classes.filter(c => ab[castingAbilityOf(c)]).map(c => ab[castingAbilityOf(c)].mod);
  const level = s.level ?? Math.max(1, classes.reduce((t, c) => t + (c.system.levels || 0), 0));
  // Each casting class's own modifier too (@casting.illusionist: the Glamourwright's Charisma, the others' Intelligence).
  const byClass = Object.fromEntries(classes.filter(c => ab[castingAbilityOf(c)]).map(c => [String(c.name).toLowerCase().replace(/[^a-z]+/g, ""), ab[castingAbilityOf(c)].mod]));
  return { ...ab, abilities: ab, level, half: ARNEYAN.halfLevel(level), casting: { mod: casting.length ? Math.max(...casting) : 0, ...byClass }, shield: shieldData(actor) };
}

/** The rule key for extra uses of a feature: "uses.extra.wild-shape" for Wild Shape. */
export const usesExtraKey = name => `uses.extra.${String(name ?? "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}`;

/** Extra uses of a feature other features give (0 without any). */
function usesExtra(mods, name) {
  try { return Math.max(0, Math.floor(mods?.sum?.(usesExtraKey(name)) ?? 0)); } catch { return 0; }
}

/** An item's uses from its formula on this character as it is now (a feature added mid-game starts full), or null. */
export function formulaUsesFor(actor, item) {
  try {
    const f = item?.system?.uses?.formula;
    if (!f || actor?.type !== "character") return null;
    const classes = (actor.items ?? []).filter(i => i.type === "class");
    const base = usesBase(actor.system, classes, actor);
    const max = usesMax(f, { ...base, cl: classLevelFor(item, classes, actor, base.level) }, item.system.uses.max ?? 0);
    return max > 0 ? max + usesExtra(actor.system?.mods, item.name) : max;
  } catch {
    return null;
  }
}

/** Set uses.max on every item with a uses formula, from the character's numbers. Never throws. */
function prepareFormulaUses(actor, s, classes) {
  try {
    const base = usesBase(s, classes, actor);
    for (const i of actor.items ?? []) {
      const u = i.system?.uses;
      const extra = usesExtra(s.mods, i.name);
      if (!u?.formula && !extra) continue;
      try {
        if (u.formula) u.max = usesMax(u.formula, { ...base, cl: classLevelFor(i, classes, actor, s.level) }, u.max);
        // Extra uses another feature gives (Voice of the Grove: one more Wild Shape a day).
        if (extra && u.max > 0) u.max += extra;
        if (u.value > u.max) u.value = u.max;
      } catch (err) { console.warn(`Arneyan | uses formula on ${i.name}`, err); }
    }
  } catch (err) { console.warn("Arneyan | uses formulas", err); }
}

/* -------------------------------------------- */
/*  Player character                            */
/* -------------------------------------------- */

export class CharacterData extends foundry.abstract.TypeDataModel {
  static defineSchema() {
    return {
      abilities: abilitiesSchema(),
      luck: new SchemaField({
        value: int(10, { min: 0, max: 20 }),
        start: int(10, { min: 0, max: 20 }),
        max: int(20, { min: 0 })
      }),
      attributes: new SchemaField({
        hp: new SchemaField({ value: int(1), max: int(1, { min: 0 }), temp: int(0, { min: 0 }) }),
        ac: new SchemaField({ bonus: int(0), override: new NumberField({ required: false, nullable: true, integer: true, initial: null }) }),
        speed: int(30, { min: 0 }),
        bthBonus: int(0),
        xp: int(0, { min: 0 }),
        exhaustion: int(0, { min: 0, max: 6 }),
        /** Below 0 HP but stabilised (an ally's Wisdom check, Last Chance, Spare the Dying): no longer bleeding. */
        stable: new BooleanField({ initial: false })
      }),
      /** Nightly HP from a safe haven, rolled once on checking in (0 when not in one). */
      rest: new SchemaField({ haven: int(0, { min: 0 }) }),
      /** Extra roll terms that class features and Active Effects can add to. */
      bonuses: new SchemaField({ attack: str(), damage: str(), spellDamage: str(), cantripDamage: str() }),
      saves: new SchemaField({
        fort: new SchemaField({ bonus: int(0) }),
        ref: new SchemaField({ bonus: int(0) }),
        will: new SchemaField({ bonus: int(0) })
      }),
      spellSlots: new SchemaField(Object.fromEntries(
        Array.from({ length: 10 }, (_, i) => [`l${i}`, new SchemaField({ value: int(0, { min: 0 }), max: int(0, { min: 0 }) })])
      )),
      currency: new SchemaField({ pp: int(0, { min: 0 }), gp: int(0, { min: 0 }), sp: int(0, { min: 0 }), cp: int(0, { min: 0 }) }),
      /** Extra Skill (NWP) slots the GM allowed ("Add it anyway"), on top of the level's. */
      nwpBonus: int(0, { min: 0 }),
      details: new SchemaField({
        /** The Outlook (books v0.10.19): one of the nine alignments, for roleplay and Luck only. */
        alignment: str(),
        /** One or two tenets in the player's own words. */
        tenets: str(),
        /** The GM's Allegiance for this character ("" = worked out: divine service, a pact, else Unaligned). */
        allegiance: str(),
        /** Divine Favour, for Clerics, Paladins and Battle Priests. */
        favour: new StringField({ required: true, initial: "favoured", choices: ["favoured", "strained", "forsaken"] }),
        deity: str(),
        size: new StringField({ required: true, initial: "medium", choices: () => ARNEYAN.sizes }),
        age: str(),
        languages: str(),
        senses: str(),
        resistances: str(),
        immunities: str(),
        vulnerabilities: str(),
        biography: new HTMLField({ required: true, blank: true }),
        backgroundStory: new HTMLField({ required: true, blank: true })
      })
    };
  }

  prepareDerivedData() {
    const s = this;
    const actor = this.parent;

    // Classes and level come first: rules can scale with them.
    const classes = actor.items.filter(i => i.type === "class");
    s.classes = classes;
    s.level = Math.max(1, classes.reduce((t, c) => t + (c.system.levels || 0), 0));
    const half = ARNEYAN.halfLevel(s.level);

    // Gather every rule from feats, features, gear, effects, conditions and exhaustion.
    prepareAbilities(s);
    const base = { level: s.level, half, abilities: Object.fromEntries(Object.entries(s.abilities).map(([k, v]) => [k, { mod: v.mod, value: v.value }])) };
    const sheetRules = [
      { key: "attack", value: s.bonuses.attack, label: "Sheet bonus" },
      { key: "damage", value: s.bonuses.damage, label: "Sheet bonus" },
      { key: "spell.damage", value: s.bonuses.spellDamage, label: "Sheet bonus" },
      { key: "cantrip.damage", value: s.bonuses.cantripDamage, label: "Sheet bonus" },
      ...wordList(s.details.resistances).map(v => ({ key: "resist", value: v, label: "Sheet" })),
      ...wordList(s.details.immunities).map(v => ({ key: "immune", value: v, label: "Sheet" })),
      ...wordList(s.details.vulnerabilities).map(v => ({ key: "vuln", value: v, label: "Sheet" }))
    ].filter(r => String(r.value ?? "").trim()).map(r => ({ ...r, when: "", data: base }));
    const mods = new ModSet([...sheetRules, ...collectRules(actor, base)]);
    Object.defineProperty(s, "mods", { value: mods, configurable: true, enumerable: false, writable: true });

    // Attribute scores after rules (the stored score stays as typed).
    for (const [k, a] of Object.entries(s.abilities)) {
      a.base = a.value;
      // The Mortal Limit: ordinary bonuses stop at 20, a class reward at 22, a GM's extraordinary boost on top.
      const bonus = mods.parts(`ability.${k}`);
      const pos = bonus.filter(p => p.value > 0), neg = bonus.filter(p => p.value < 0);
      const reward = pos.filter(p => p.classReward).reduce((t, p) => t + p.value, 0);
      const ordinary = pos.filter(p => !p.classReward).reduce((t, p) => t + p.value, 0);
      const limit = mortalLimit(a.value, ordinary, reward, a.beyond, a.beyondNote, neg.reduce((t, p) => t + p.value, 0));
      const after = abilityAfter(a, limit.score - a.value);
      a.total = after.total;
      a.mod = after.mod;
      a.modUnburned = after.modUnburned;
      a.modWhole = after.modWhole;
      a.drainMod = after.drainMod;
      a.parts = [{ label: "Score", value: a.base }, ...bonus.map(({ label, value }) => ({ label, value })), ...limit.parts, ...after.lost];
    }

    // BtH and XP rate.
    s.bthBase = Math.max(0, ...classes.map(c => ARNEYAN.bth(c.system.bthProgression, c.system.levels)));
    s.bth = s.bthBase + s.attributes.bthBonus;
    // K121 (books v0.10.66): every level costs 10 XP, for every class and multiclass character alike. Class items made
    // before it may still carry 8, 12 or the Battle Priest's 12; they no longer count.
    s.xpRate = 10;
    s.classLabel = classes.map(c => `${c.name} ${c.system.levels}`).join(" / ");

    // Uses worked out from a formula (Flèche: Dexterity modifier a day, minimum 1; Turn Undead: 3 + Wisdom).
    prepareFormulaUses(actor, s, classes);

    // Shields equipped (Shield Expert: +1 AC and the shield's AC to Reflex while one is held).
    const shieldsWorn = (actor?.items ?? []).filter(i => i.type === "armour" && i.system.equipped && i.system.category === "shield");
    const shieldAc = shieldsWorn.reduce((t, i) => t + (Number(i.system.ac) || 0) + (Number(i.system.magic) || 0), 0);
    // Saves: attribute modifier + half character level (minimum 1) + bonuses.
    for (const [k, cfg] of Object.entries(ARNEYAN.saves)) {
      const sv = s.saves[k];
      sv.label = cfg.label;
      sv.ability = cfg.ability;
      sv.parts = [
        { label: ARNEYAN.abilityAbbr[cfg.ability], value: s.abilities[cfg.ability].mod },
        { label: "Half level", value: half },
        { label: "Sheet bonus", value: sv.bonus },
        ...mods.parts("save", `save.${k}`),
        ...(k === "ref" && shieldAc && mods.sum("shield.reflex") > 0 ? [{ label: "Shield (Shield Expert)", value: shieldAc }] : [])
      ];
      sv.value = sv.parts.reduce((t, p) => t + p.value, 0);
      sv.autoFail = mods.has(`fail.save.${k}`);
    }

    // Armour Class: 10 + armour + shield + Dex (capped by armour category) + bonuses.
    const worn = actor.items.filter(i => i.type === "armour" && i.system.equipped);
    const body = worn.filter(i => i.system.category !== "shield").sort((a, b) => b.system.ac - a.system.ac)[0];
    const shields = worn.filter(i => i.system.category === "shield");
    const dex = s.abilities.dex.mod;
    let dexToAc = dex;
    if (body?.system.category === "medium") dexToAc = Math.min(dex, 2);
    else if (body?.system.category === "heavy") dexToAc = Math.min(dex, 0);
    let acBase = body ? 10 : Math.max(10, mods.best("ac.base") ?? 10);
    let acBaseLabel = acBase > 10 ? `Base (${mods.numbers.get("ac.base").find(e => e.value === acBase).label})` : "Base";
    // An AC that is the table value with no Dexterity, while wearing no armour or shield (the Monk's: "Your AC is the
    // table value; Dexterity does not add"; "Armour or a shield replaces the monk's table AC"). Another base AC (Mage
    // Armour) still wins when it gives more.
    const unarmoured = body || shields.length ? null : mods.best("ac.unarmoured");
    let dexLabel = `Dex${dexToAc !== dex ? " (capped)" : ""}`;
    if (unarmoured !== null && (acBase <= 10 || unarmoured > acBase + dexToAc)) {
      acBaseLabel = `Base (${mods.numbers.get("ac.unarmoured").find(e => e.value === unarmoured).label})`;
      acBase = unarmoured;
      dexToAc = 0;
      dexLabel = "Dex (not added)";
    }
    // The Warrior Monk's Armoured Discipline (HB): in light armour or with a shield, AC is 10 + the armour's bonus +
    // the shield's + half the Monk table's AC bonus (table AC minus 10, rounded down); Dexterity does not add.
    const tableAc = mods.best("ac.unarmoured");
    const disciplined = tableAc !== null && (body ? body.system.category === "light" : shields.length > 0)
      && (actor?.items ?? []).some(i => ["ability", "feat"].includes(i.type) && i.name === "Armoured Discipline");
    if (disciplined) { dexToAc = 0; dexLabel = "Dex (not added: Armoured Discipline)"; }
    const acParts = [
      { label: acBaseLabel, value: acBase },
      ...(disciplined ? [{ label: "Armoured Discipline (half the Monk table's AC bonus)", value: Math.max(0, Math.floor((tableAc - 10) / 2)) }] : []),
      ...(body ? [{ label: body.name, value: body.system.ac + body.system.magic }] : []),
      { label: dexLabel, value: dexToAc },
      ...shields.map(i => ({ label: i.name, value: i.system.ac + i.system.magic })),
      { label: "Sheet bonus", value: s.attributes.ac.bonus },
      ...mods.parts("ac"),
      ...(shields.length ? mods.parts("ac.shield") : [])
    ];
    s.attributes.ac.armour = body?.name ?? "";
    s.attributes.ac.parts = acParts;
    s.attributes.ac.value = s.attributes.ac.override ?? acParts.reduce((t, p) => t + p.value, 0);
    s.acTotal = s.attributes.ac.value;

    // Initiative.
    s.attributes.initParts = [{ label: "Dex", value: dex }, ...mods.parts("init")];
    s.attributes.init = s.attributes.initParts.reduce((t, p) => t + p.value, 0);
    // Passive awareness (books v0.10.10, K2).
    s.attributes.awareness = awarenessOf(s, mods, actor?.items ?? []);

    // Hit points: the stored maximum plus bonuses, then any halving (Debilitated).
    const hp = s.attributes.hp;
    hp.base = this.parent?._source?.system?.attributes?.hp?.max ?? hp.max;
    hp.parts = [{ label: "Levels", value: hp.base }, ...mods.parts("hp.max"), ...mods.parts("hp.level").map(p => ({ label: `${p.label} (x${s.level})`, value: p.value * s.level })),
      // Drained Constitution (the Codex, Drain Effects): Max HP follows the modifier for every level. Burned Constitution doesn't.
      ...(s.abilities.con.drainMod ? [{ label: `Constitution ${Number(s.abilities.con.burn) ? (Number(s.abilities.con.drain) ? "drained and burned" : "burned") : "drained"} (x${s.level})`, value: s.abilities.con.drainMod * s.level }] : [])];
    const hpMult = mods.mult("hp.mult");
    hp.raw = hp.parts.reduce((t, p) => t + p.value, 0);
    hp.mult = hpMult;
    hp.max = Math.max(1, Math.floor(hp.raw * hpMult));
    hp.effectiveMax = hp.max;
    hp.halved = hpMult < 1;
    // Allegiance and Divine Favour (books v0.10.19, B4).
    try {
      const servant = servantOf(actor?.items ?? []);
      s.servant = servant ? { label: servant.label, key: servant.key, god: godOf(servant.kit), className: servant.className } : null;
      s.favour = servant ? (s.details.favour || "favoured") : "";
      s.allegiance = characterAllegiance({ override: s.details.allegiance, favour: s.favour, items: actor?.items ?? [] });
    } catch (err) {
      console.warn("Arneyan | Allegiance", err);
      s.servant = null; s.favour = ""; s.allegiance = { value: "Unaligned", from: "" };
    }
    // Codex, Death & Dying: −10 HP minus the Constitution modifier (−20 from 11th level); a negative modifier counts as 0.
    s.attributes.deathAt = -(s.level >= 11 ? 20 : 10) - Math.max(0, s.abilities.con.modUnburned ?? s.abilities.con.mod);
    s.attributes.state = hp.value <= s.attributes.deathAt ? "dead" : hp.value < 0 ? (s.attributes.stable ? "stable" : "dying") : hp.value === 0 ? "stable" : "";

    // Spellcasting: each casting class keeps its own slots, DC and caster level.
    // DC = 10 + half class level (min 1) + casting modifier. Slots = the class's Spells Per Day
    // row, plus bonus slots from the casting stat (13+ one 1st, 16+ one 2nd, 18+ one 3rd, only
    // where the table gives that level; Sorcerers take a spell known instead), plus extras.
    s.casters = classes.filter(c => c.system.castingAbility && c.system.levels >= 1).map((c, ci) => {
      const lvl = Math.clamp(c.system.levels, 1, 24);
      const row = c.system.slotTable?.[lvl - 1] ?? [];
      const ability = castingAbilityOf(c) || c.system.castingAbility;
      const score = s.abilities[ability].total;
      const mod = s.abilities[ability].mod;
      const slots = Array.from({ length: 10 }, (_, n) => {
        const table = row[n] ?? 0;
        const bonus = (table > 0 && c.name !== "Sorcerer" && ((n === 1 && score >= 13) || (n === 2 && score >= 16) || (n === 3 && score >= 18))) ? 1 : 0;
        const fromRules = n > 0 && table > 0 ? mods.sum(`slots.${n}`) : 0;
        const total = n === 0 ? table : Math.max(0, table + bonus + fromRules + (c.system.extraSlots?.[n] ?? 0));
        const used = n === 0 ? 0 : Math.min(total, c.system.slotsUsed?.[n] ?? 0);
        return { level: n, table, bonus, total, used, left: total - used };
      });
      // One more slot of the highest level the table gives (Expanded Mind), for the first casting class only.
      const highest = ci === 0 ? mods.sum("slots.highest") : 0;
      const top = slots.findLast?.(x => x.level > 0 && x.table > 0) ?? [...slots].reverse().find(x => x.level > 0 && x.table > 0);
      if (highest && top) {
        top.total += highest;
        top.used = Math.min(top.total, c.system.slotsUsed?.[top.level] ?? 0);
        top.left = top.total - top.used;
      }
      const dcParts = [{ label: "Base", value: 10 }, { label: "Half class level", value: ARNEYAN.halfLevel(c.system.levels) }, { label: ARNEYAN.abilityAbbr[ability], value: mod }, ...mods.parts("spell.dc")];
      return {
        id: c.id, name: c.name, ability, mod, classLevel: c.system.levels,
        dc: dcParts.reduce((t, p) => t + p.value, 0), dcParts, slots,
        // An ancestry's cantrip at creation (High Elf, Tiefling, Mindryath, Genasi) is one more known, on the first casting class.
        cantrips: (row[0] ?? 0) + (ci === 0 && (row[0] ?? 0) > 0 ? mods.sum("cantrips.extra") : 0)
      };
    });
    s.spellDC = s.casters.length ? Math.max(...s.casters.map(c => c.dc)) : null;
    s.noCast = mods.has("no.cast");
    s.noAct = mods.has("no.act");
    s.exhaustionLabel = ARNEYAN.exhaustion[s.attributes.exhaustion] ?? "";
    s.attributes.exhaustionLabel = s.exhaustionLabel;

    // Class Save DC: 10 + half class level + the first class's key attribute, the higher where it lists two (books
    // v0.10.25). A manoeuvre or martial feature or feat that forces a save uses Strength or Dexterity, whichever is
    // higher, instead (martialDC).
    const first = classes[0];
    // The class's own key attribute, where it differs from the book's first (set on the class, or a kit's swap such as
    // the Frontier Vanguard's Strength for Dexterity), takes the first one's place.
    const book = first ? (ARNEYAN.classKeys?.[first.name] ?? []) : [];
    const own = first?.system?.keyAbility || "";
    const keys = (first ? (book.length ? (own && !book.includes(own) ? [own, ...book.slice(1)] : book) : [own || "str"]) : []).filter(k => s.abilities[k]);
    // A kit that swaps the casting attribute "for everything it does in this class" swaps the Class Save DC's too.
    const kitCast = first && castingAbilityOf(first) !== (first.system?.castingAbility || "") ? castingAbilityOf(first) : null;
    const dcKey = first ? (kitCast ?? ARNEYAN.classDCKey?.[first.name]) : null;
    const best = dcKey && s.abilities[dcKey] ? s.abilities[dcKey].mod : keys.length ? Math.max(...keys.map(k => s.abilities[k].mod)) : 0;
    s.classDC = first ? 10 + ARNEYAN.halfLevel(first.system.levels) + best + mods.sum("class.dc") : null;
    s.martialDC = first ? 10 + ARNEYAN.halfLevel(first.system.levels) + Math.max(s.abilities.str.mod, s.abilities.dex.mod) + mods.sum("class.dc") : null;

    // Skills (NWP): books v0.10.47 (K54) have no slots; skills are learned in downtime with no limit. Counted for the sheet.
    s.nwp = {
      max: Infinity,
      extra: 0,
      used: actor.items.filter(i => i.type === "skill").reduce((t, i) => t + (i.system.tier === "master" ? 2 : i.system.tier === "knack" ? 0 : 1), 0)
    };

    // Inventory slots (Codex, Carrying): coins 100 a slot, bundles as the item says, and nothing for
    // what's inside a container whose contents don't count (a Bag of Holding). Over the limit: speed −10ft
    // and Disadvantage on Dexterity checks and attack rolls.
    const coins = Object.values(s.currency).reduce((t, v) => t + v, 0);
    const gearItems = actor.items.filter(i => ["weapon", "armour", "equipment"].includes(i.type));
    const holder = id => { const c = actor.items.get(id); return c?.system?.container?.holds ? c : null; };
    // Options of the player's choice (Eldritch Invocations): "Choose" while the class level allows another pick.
    for (const i of actor.items) {
      const oc = i.system?.optionChoice;
      if (!(oc?.options?.length)) continue;
      try {
        const max = Math.min(optionPickMax(i.system, featureLevel(actor, i)), oc.options.length);
        i.system.needsOption = optionPicks(i.system).length < max;
      } catch { /* leave the item's own flag */ }
    }
    let itemSlots = 0;
    for (const i of gearItems) {
      // Every container it sits in (a pouch in a Bag of Holding) counts it; anything weightless above it makes it free.
      let free = false;
      const seen = new Set([i.id]);
      for (let c = i.system.inside ? holder(i.system.inside) : null; c && !seen.has(c.id); c = c.system.inside ? holder(c.system.inside) : null) {
        seen.add(c.id);
        c.system.contents = Math.round(((c.system.contents ?? 0) + i.system.totalSlots) * 100) / 100;
        if (c.system.container.weightless) free = true;
      }
      if (!free) itemSlots += i.system.totalSlots;
    }
    s.inventory = {
      max: ARNEYAN.inventorySlots(s.abilities.str.total) + mods.sum("inventory"),
      used: Math.round((itemSlots + Math.ceil(coins / 100)) * 100) / 100,
      coins: Math.ceil(coins / 100)
    };
    s.inventory.over = s.inventory.used > s.inventory.max;
    // Speed −10ft over the limit, and another −10ft for every full 5 slots over (1-4 over: −10, 5-9: −20...).
    s.inventory.overBy = s.inventory.over ? Math.round((s.inventory.used - s.inventory.max) * 100) / 100 : 0;
    // A Dwarf's or Duergar's speed isn't reduced by encumbrance (speed.steady).
    s.inventory.speedPenalty = s.inventory.over && !(mods.sum("speed.steady") > 0) ? 10 * (1 + Math.floor(s.inventory.overBy / 5)) : 0;
    if (s.inventory.over) {
      const label = "Over the inventory limit";
      mods.add({ key: "adv.check.dex", value: -1, label, when: "", data: base });
      mods.add({ key: "adv.attack", value: -1, label, when: "", data: base });
    }

    // Speed: base + bonuses, then halving or zero, then the inventory penalty (never below 0).
    // A base speed set by a feature (the Monk's Fast Movement: 35ft at 1st up to 60ft), used when higher; it's lost
    // while over the inventory limit.
    // Over the limit a Monk "moves at 30ft, reduced as normal", whatever the ancestry's speed.
    const fastRule = mods.best("speed.base");
    const fast = s.inventory.over ? null : fastRule;
    const fastFrom = fast !== null && fast > s.attributes.speed ? mods.numbers.get("speed.base").find(e => e.value === fast).label : "";
    const slowBase = fastRule !== null && s.inventory.over ? Math.max(s.attributes.speed, 30) : s.attributes.speed;
    const speedParts = [{ label: fastFrom ? `Base (${fastFrom})` : "Base", value: fastFrom ? fast : slowBase }, ...mods.parts("speed")];
    const speedMult = mods.mult("speed.mult");
    const beforePenalty = Math.floor(speedParts.reduce((t, p) => t + p.value, 0) * speedMult);
    if (s.inventory.over && s.inventory.speedPenalty) speedParts.push({ label: `Over the inventory limit (${s.inventory.overBy} slots over)`, value: -s.inventory.speedPenalty });
    s.attributes.speedParts = speedParts;
    s.attributes.speedNow = Math.max(0, beforePenalty - s.inventory.speedPenalty);
    s.attributes.speedMult = speedMult;

    // Traits.
    // Doubling Up (HB v0.10.103): two features' Resistances to one type add up (to 15), and a sense two features
    // give reaches 30ft further.
    s.traits = {
      resist: doubledResists(mods.traits.resist),
      immune: [...new Set(mods.traits.immune.map(t => t.value))],
      vuln: [...new Set(mods.traits.vuln.map(t => t.value))],
      // The ancestry's own vision counts even if it was never copied onto the sheet (characters made earlier); the
      // sheet's copy and the ancestry's are one source.
      senses: [...new Map([...doubledSenses([{ value: s.details.senses, label: "Ancestry", feature: true }, ...actor.items.filter(i => i.type === "ancestry").map(i => ({ value: i.system.vision, label: "Ancestry", feature: true })), ...mods.traits.sense]),
        ...(mods.best("speed.fly") ? [`Fly ${mods.best("speed.fly")}ft`] : [])]
        .filter(Boolean).map(v => [String(v).trim().toLowerCase(), String(v).trim()])).values()]
    };
    s.critRange = Math.clamp(mods.lowest("crit.range") ?? 20, 2, 20);
    s.dr = mods.sum("dr");
  }

  getRollData() {
    const ab = {};
    for (const [k, v] of Object.entries(this.abilities)) ab[k] = { value: v.total ?? v.value, mod: v.mod };
    const meleeMagic = meleeMagicOf(this.parent);
    return { ...ab, abilities: ab, level: this.level, half: ARNEYAN.halfLevel(this.level), bth: this.bth, luck: this.luck.value, cl: this.level,
      classDC: this.classDC ?? 0, martialDC: this.martialDC ?? 0, meleeMagic, ancDC: ancestryDCs(this.level, ab),
      // The best spell save DC (Land's Blessing: its uses save against your spell DC).
      spellDC: this.spellDC ?? 0 };
  }
}

/* -------------------------------------------- */
/*  NPC and monster                             */
/* -------------------------------------------- */

export class NpcData extends foundry.abstract.TypeDataModel {
  static defineSchema() {
    return {
      abilities: abilitiesSchema(),
      level: int(1, { min: 0 }),
      hd: str("1d8"),
      attributes: new SchemaField({
        hp: new SchemaField({ value: int(5), max: int(5, { min: 0 }), temp: int(0, { min: 0 }) }),
        ac: int(10),
        speed: str("30ft"),
        attack: int(0),
        morale: int(0),
        /** The stat block's spell save DC; 0 works it out from Level and the best mental ability. */
        spellDC: int(0, { min: 0 }),
        /** A minion (Kieran, 9 Nov, R-F26): 1 HP, everything else as the block. */
        minion: new BooleanField({ initial: false })
      }),
      /** A stat block's "casts as an 11th-level cleric": that class's spell slots, and how many are spent. */
      spellcasting: new SchemaField({
        className: str(),
        level: int(0, { min: 0 }),
        slots: new ArrayField(int(0, { min: 0 })),
        used: new ArrayField(int(0, { min: 0 }))
      }),
      saves: new SchemaField({ fort: int(0), ref: int(0), will: int(0) }),
      /** What it carries (TAC playtest, 6 Dec: "None of my NPC monsters have an inventory"). */
      currency: new SchemaField({ pp: int(0, { min: 0 }), gp: int(0, { min: 0 }), sp: int(0, { min: 0 }), cp: int(0, { min: 0 }) }),
      details: new SchemaField({
        type: str(),
        size: new StringField({ required: true, initial: "medium", choices: () => ARNEYAN.sizes }),
        alignment: str(),
        /** The Allegiance its entry gives, or the GM's ("" = by its nature: fiends, celestials and undead hold one). */
        allegiance: str(),
        xp: str(),
        numberAppearing: str(),
        resistances: str(),
        immunities: str(),
        vulnerabilities: str(),
        senses: str(),
        /** Marked Solo in Monsters & Treasure (v0.10.75): a normal creature that the GM may run as a solo. */
        isSolo: new BooleanField({ initial: false }),
        /** Run as a solo this fight (R-F33): phases, two turns, villain actions, shaking it off, the whole budget. */
        runSolo: new BooleanField({ initial: false }),
        /** Its Solo line's type ("Dragon", "Spellcaster"; blank for its own villain actions). */
        soloType: str(),
        /** Its Solo line says that, as a normal creature, it also halves its attack damage. */
        soloHalves: new BooleanField({ initial: false }),
        /** The book's Level when it isn't a whole number ("¼", "½", "Mythic"); blank otherwise. */
        levelText: str(),
        page: int(0, { min: 0 }),
        description: new HTMLField({ required: true, blank: true }),
        treasure: new HTMLField({ required: true, blank: true })
      })
    };
  }

  prepareDerivedData() {
    const s = this;
    const actor = this.parent;
    prepareAbilities(s);
    const half = ARNEYAN.halfLevel(s.level);
    const base = { level: s.level, half, cl: s.level, abilities: Object.fromEntries(Object.entries(s.abilities).map(([k, v]) => [k, { mod: v.mod, value: v.value }])) };
    const mods = new ModSet([
      ...wordList(s.details.resistances).map(v => ({ key: "resist", value: v, label: "Stat block", when: "", data: base })),
      ...wordList(s.details.immunities).map(v => ({ key: "immune", value: v, label: "Stat block", when: "", data: base })),
      ...wordList(s.details.vulnerabilities).map(v => ({ key: "vuln", value: v, label: "Stat block", when: "", data: base })),
      ...collectRules(actor, base)
    ]);
    Object.defineProperty(s, "mods", { value: mods, configurable: true, enumerable: false, writable: true });
    for (const [k, a] of Object.entries(s.abilities)) {
      a.base = a.value;
      const after = abilityAfter(a, mods.sum(`ability.${k}`));
      a.total = after.total;
      a.mod = after.mod;
      a.modUnburned = after.modUnburned;
      a.modWhole = after.modWhole;
    }
    s.attributes.initParts = [{ label: "Dex", value: s.abilities.dex.mod }, ...mods.parts("init")];
    s.attributes.init = s.attributes.initParts.reduce((t, p) => t + p.value, 0);
    s.attributes.awareness = awarenessOf(s, mods, actor?.items ?? []);
    s.bth = s.attributes.attack;
    s.acParts = [{ label: "Stat block", value: s.attributes.ac }, ...mods.parts("ac")];
    s.acTotal = s.acParts.reduce((t, p) => t + p.value, 0);
    s.saveList = Object.entries(ARNEYAN.saves).map(([k, cfg]) => {
      const parts = [{ label: "Stat block", value: s.saves[k] }, ...mods.parts("save", `save.${k}`)];
      return { key: k, label: cfg.label, value: s.saves[k], total: parts.reduce((t, p) => t + p.value, 0), parts, autoFail: mods.has(`fail.save.${k}`) };
    });
    const hp = s.attributes.hp;
    hp.base = this.parent?._source?.system?.attributes?.hp?.max ?? hp.max;
    hp.raw = hp.base + mods.sum("hp.max") + mods.sum("hp.level") * s.level;
    hp.mult = mods.mult("hp.mult");
    // A minion has 1 HP whatever its block says; fullMax is the block's, for when it stops being one.
    hp.fullMax = Math.max(1, Math.floor(hp.raw * hp.mult));
    hp.max = s.attributes.minion ? 1 : hp.fullMax;
    hp.effectiveMax = hp.max;
    hp.halved = hp.mult < 1;
    try { s.allegiance = npcAllegiance({ override: s.details.allegiance, type: s.details.type }); }
    catch (err) { console.warn("Arneyan | Allegiance", err); s.allegiance = { value: "Unaligned", from: "" }; }
    s.attributes.state = hp.value <= 0 ? "dead" : "";
    s.attributes.speedMult = mods.mult("speed.mult");
    s.noCast = mods.has("no.cast");
    s.noAct = mods.has("no.act");
    s.spellDC = s.attributes.spellDC ? s.attributes.spellDC + mods.sum("spell.dc") : 10 + half + Math.max(s.abilities.int.mod, s.abilities.wis.mod, s.abilities.cha.mod) + mods.sum("spell.dc");
    // Spell slots for a monster that casts as a class.
    const sc = s.spellcasting;
    s.casters = sc?.level > 0 ? [{
      id: "npc", name: `Casts as a ${sc.className || "caster"} of level ${sc.level}`, ability: "", mod: 0, classLevel: sc.level,
      dc: s.spellDC, dcParts: [{ label: "Stat block", value: s.spellDC }], cantrips: sc.slots[0] ?? 0, npc: true,
      slots: Array.from({ length: 10 }, (_, n) => {
        const total = n === 0 ? 0 : (sc.slots[n] ?? 0);
        const used = Math.min(total, sc.used[n] ?? 0);
        return { total, used, left: total - used };
      })
    }] : [];
    s.traits = {
      resist: [...new Set(mods.traits.resist.map(t => t.value))],
      immune: [...new Set(mods.traits.immune.map(t => t.value))],
      vuln: [...new Set(mods.traits.vuln.map(t => t.value))],
      senses: [s.details.senses, ...mods.traits.sense.map(t => t.value), ...(mods.best("speed.fly") ? [`Fly ${mods.best("speed.fly")}ft`] : [])].filter(Boolean)
    };
    s.critRange = Math.clamp(mods.lowest("crit.range") ?? 20, 2, 20);
    s.dr = mods.sum("dr");
  }

  getRollData() {
    const ab = {};
    for (const [k, v] of Object.entries(this.abilities)) ab[k] = { value: v.total ?? v.value, mod: v.mod };
    return { ...ab, abilities: ab, level: this.level, half: ARNEYAN.halfLevel(this.level), bth: this.bth, cl: this.level, meleeMagic: meleeMagicOf(this.parent) };
  }
}

/* -------------------------------------------- */
/*  Party (members, shared stash, party token)  */
/* -------------------------------------------- */

export class PartyData extends foundry.abstract.TypeDataModel {
  static defineSchema() {
    return {
      members: new ArrayField(new StringField({ required: true, blank: false })),
      currency: new SchemaField({ pp: int(0, { min: 0 }), gp: int(0, { min: 0 }), sp: int(0, { min: 0 }), cp: int(0, { min: 0 }) }),
      details: new SchemaField({ notes: new HTMLField({ required: true, blank: true }) })
    };
  }

  prepareDerivedData() {
    const items = this.parent.items.filter(i => ["weapon", "armour", "equipment"].includes(i.type));
    const coins = Object.values(this.currency).reduce((t, v) => t + v, 0);
    this.stashSlots = Math.round((items.reduce((t, i) => t + (i.system.totalSlots ?? 0), 0) + Math.ceil(coins / 100)) * 100) / 100;
  }

  getRollData() {
    return {};
  }
}

/* -------------------------------------------- */
/*  Storage (a bank vault, a chest back home)   */
/* -------------------------------------------- */

/** Slots a storage place's gear and coins take: contents of a weightless container (Bag of Holding) are free. */
export function storageSlots(items, currency) {
  const byId = new Map(items.map(i => [i.id, i]));
  const free = i => {
    for (let c = byId.get(i.system?.inside), n = 0; c && n < 8; c = byId.get(c.system?.inside), n++) if (c.system?.container?.weightless) return true;
    return false;
  };
  const gear = items.filter(i => !free(i)).reduce((t, i) => t + (i.system?.totalSlots ?? 0), 0);
  const coins = Object.values(currency ?? {}).reduce((t, v) => t + (Number(v) || 0), 0);
  return Math.round((gear + Math.ceil(coins / 100)) * 100) / 100;
}

export class StorageData extends foundry.abstract.TypeDataModel {
  static defineSchema() {
    return {
      kind: new StringField({ required: true, blank: false, initial: "chest", choices: () => Object.keys(ARNEYAN.storageKinds) }),
      location: str(),
      // The GM's switch: the party is at this place and can put things in and take them out.
      here: new BooleanField({ required: true, initial: false }),
      capacity: int(0, { min: 0 }),
      currency: new SchemaField({ pp: int(0, { min: 0 }), gp: int(0, { min: 0 }), sp: int(0, { min: 0 }), cp: int(0, { min: 0 }) }),
      ledger: new ArrayField(new SchemaField({
        when: str(), worldTime: new NumberField({ required: true, nullable: false, initial: 0 }),
        who: str(), text: str()
      })),
      details: new SchemaField({ notes: new HTMLField({ required: true, blank: true }) })
    };
  }

  prepareDerivedData() {
    const items = this.parent.items.filter(i => ["weapon", "armour", "equipment"].includes(i.type));
    this.usedSlots = storageSlots(items, this.currency);
    this.full = this.capacity > 0 && this.usedSlots >= this.capacity;
    this.over = this.capacity > 0 && this.usedSlots > this.capacity;
  }

  getRollData() {
    return {};
  }
}
