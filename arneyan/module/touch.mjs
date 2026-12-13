/**
 * Touch spells roll to hit (Kieran, 22 Oct 2026): "Touch spells are roll to hit now based on the caster's BtH +
 * caster mod. Only roll to hit against enemies of course; touch spells on allies are automatic." The attack takes the
 * place of the save: on a hit the spell takes full effect, on a miss none.
 *
 * Healing (Cure Light, Serious and Critical Wounds): no save and no roll on an ally. Against an undead, or cast
 * reversed (Cause ... Wounds), it's a touch attack, and on a hit its dice are damage: radiant to an undead, necrotic
 * when reversed.
 *
 * Listed by name: the spells whose touch delivers the harm to one creature. Touch spells that set a trap or a ward
 * (Glyph of Warding, Fire Trap, Sanctuary) or whose reversed form has a range (Tongues, Remove Fear, Find the Path)
 * keep their saves.
 */
import { ARNEYAN } from "./config.mjs";
export const TOUCH_ATTACK = new Set([
  "Shocking Grasp", "Chill Touch", "Cause Light Wounds", "Vampiric Touch", "Ghoul Touch", "Bestow Curse", "Contagion",
  "Harm", "Touch of Fatigue", "Death Knell", "Polymorph", "Plane Shift", "Temporal Stasis", "Imprisonment",
  // "As Bestow Curse" (Necromancer class-only spell, Handbook v0.10.11).
  "Bestow Curse (Greater)",
  // HB v0.10.103's new touch spells; Doom Mark's is a ranged touch attack. (Stop Heart is a Fortitude save from 0.10.104.)
  "Flense", "Doom Mark",
  // Reversible: the touch attack is for the reversed form (or, for the cures, an undead).
  "Cure Light Wounds", "Cure Serious Wounds", "Cure Critical Wounds", "Heal", "Remove Curse", "Remove Disease",
  "Remove Blindness/Deafness", "Enhance Attribute", "Restoration"
]);

/** Spells whose touch heals an ally and harms (or, reversed, wounds) on a hit. */
export const CURES = new Set(["Cure Light Wounds", "Cure Serious Wounds", "Cure Critical Wounds"]);

/**
 * Reversed forms a class can't cast (HB 0.10.179, K444): a reversed form must fit the class's theme line. The Bard
 * and Paladin can't cast Cause Light or Cause Serious Wounds; the Paladin can't cast Curse Water (Bless Water's),
 * Bestow Curse (Remove Curse's) or Withering Touch (Restoration's). By the spell's own name and its casting class.
 */
export const NO_REVERSE = {
  Bard: new Set(["Cure Light Wounds", "Cure Serious Wounds"]),
  Paladin: new Set(["Cure Light Wounds", "Cure Serious Wounds", "Bless Water", "Remove Curse", "Restoration"])
};
export function reverseBarred(item) {
  const cls = String(item?.system?.className ?? "").replace(/\s*\(.*$/, "").trim().toLowerCase();
  const key = Object.keys(NO_REVERSE).find(k => k.toLowerCase() === cls);
  return !!(key && NO_REVERSE[key].has(String(item?.name ?? "").trim()));
}

/** Spells whose touch attack is only for the reversed form (an ally gets the spell as normal). */
export const REVERSED_ONLY = new Set(["Heal", "Remove Curse", "Remove Disease", "Remove Blindness/Deafness", "Enhance Attribute", "Restoration"]);

/** A creature hit by one of these then makes a save as well: Polymorph and Plane Shift (HB v0.10.74, Will negates, an
 * unwilling creature), Ghoul Touch (Fortitude negates) and Contagion (the disease's own save against your spell DC). */
export const TOUCH_THEN_SAVE = new Set(["Polymorph", "Plane Shift", "Ghoul Touch", "Contagion"]);

/** Ranged touch attacks (HB v0.10.103: Doom Mark): the attack takes ranged modifiers, not melee ones. */
export const RANGED_TOUCH = new Set(["Doom Mark"]);

/** The save a touch-then-save spell asks for: "its Will save", or the disease's for Contagion. */
export function thenSaveName(item, saveTypes = {}) {
  const s = item?.system?.save;
  return s && saveTypes[s] ? `its ${saveTypes[s]} save` : "the save the spell names (Contagion: the disease's, against your spell DC)";
}

/** Names the books have since changed: a copy already on a character keeps working (HB v0.10.74: Cause Light Wounds). */
export const TOUCH_OLD_NAMES = new Set(["Inflict Light Wounds", "Remove Blindness or Deafness"]);   // HB v0.10.112: Remove Blindness/Deafness

export const isTouchAttack = item => {
  const n = String(item?.name ?? "").trim();
  // A reversed-only touch attack the caster's class can't cast reversed: no attack, the spell as normal (HB 0.10.179).
  if (REVERSED_ONLY.has(n) && reverseBarred(item)) return false;
  return item?.type === "spell" && (TOUCH_ATTACK.has(n) || TOUCH_OLD_NAMES.has(n));
};

/** What the touch attack button says. */
export function touchLabel(item) {
  const n = String(item?.name ?? "").trim();
  if (CURES.has(n)) return reverseBarred(item) ? "Touch attack: an undead" : "Touch attack: an undead, or cast reversed";
  if (REVERSED_ONLY.has(n) || n === "Remove Blindness or Deafness") return "Touch attack (cast reversed)";   // an old copy kept under its name
  if (n === "Polymorph" || n === "Plane Shift") return "Touch attack (an unwilling creature)";
  if (RANGED_TOUCH.has(n)) return "Spell attack";   // HB v0.10.114 calls it a spell attack (a touch attack roll at range)
  return "Touch attack";
}

/** The attack's parts: BtH and the caster's casting modifier (a monster: its attack bonus). */
export function touchParts(actor, item) {
  if (!actor) return [];
  // Bless, a curse on attacks and the like count, as on any melee attack.
  const rules = actor.system?.mods?.parts?.("attack", RANGED_TOUCH.has(String(item?.name ?? "").trim()) ? "attack.ranged" : "attack.melee") ?? [];
  if (actor.type !== "character") return [{ label: "Attack", value: Number(actor.system?.attributes?.attack ?? actor.system?.bth ?? 0) || 0 }, ...rules];
  const c = item?.caster ?? null;
  const parts = [{ label: "BtH", value: Number(actor.system?.bth ?? 0) || 0 }, ...rules];
  if (c) parts.push({ label: `${ARNEYAN.abilities?.[c.ability] ?? "Casting"} (casting)`, value: Number(c.mod ?? 0) || 0 });
  return parts;
}

/** On a hit, the effects to offer: a reversible spell's reversed ones only (no buff for the enemy). */
export function touchApplies(item) {
  const all = (item?.system?.applies ?? []).map((e, i) => ({ e, i })).filter(x => x.e.target !== "self");
  if (!REVERSED_ONLY.has(String(item?.name ?? "").trim())) return all;
  const rev = all.filter(x => /reversed/i.test(x.e.name ?? ""));
  return rev.length ? rev : all;
}
