/**
 * Casting a Ritual spell without its slot (HB, Spellcasting VII; 0.10.190, K459): from your prepared list, or from your
 * Spells Known if you don't prepare spells (Sorcerer, Bard, Warlock). It takes 10 more minutes, and never in combat.
 * Wish, Miracle, Nature's Bidding and Alter Reality follow their own Ritual text instead. The classes whose slots hold
 * written spells (Wizard, Spellblade, Necromancer) are asked in wizard.mjs, with the same words.
 */
import { combatFor } from "./fight.mjs";

const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
/** Spells whose own Ritual text applies (an hour, a cost, Exhaustion). */
export const OWN_RITUAL = new Set(["Wish", "Miracle", "Nature's Bidding", "Alter Reality"]);
/** Classes that never prepare: every spell they have is a Spell Known. */
export const KNOWN_CASTERS = /^(sorcerer|bard|warlock)\b/i;

/**
 * Can this caster cast this spell as a ritual now? `caster` as actor.system.casters gives it. Its spell level must be
 * one the caster can cast (a slot of that level or higher, spent or not). A Warlock or Bard of 17th level or higher can
 * perform Alter Reality as a Ritual, though not cast it as a spell. Pure.
 */
export function canRitual(spell, caster, { fighting = false } = {}) {
  const s = spell?.system ?? {}, level = Number(s.level) || 0;
  if (!s.ritual || level < 1 || !caster || fighting) return false;
  if (!KNOWN_CASTERS.test(caster.name ?? "") && !s.prepared) return false;
  if (spell.name === "Alter Reality" && /^(bard|warlock)\b/i.test(caster.name ?? "")) return (Number(caster.classLevel) || 0) >= 17;
  return (caster.slots ?? []).some((x, n) => n >= level && (Number(x?.total) || 0) > 0);
}

/** In a started encounter. */
export const fighting = actor => !!combatFor(actor)?.started;

/** Ask: as a ritual, or from its slot (`slot` "": no slot can cast it)? True for the ritual, false for the slot, null when closed. */
export function askRitual(spell, { time = "10 more minutes", slot = "a slot" } = {}) {
  const own = OWN_RITUAL.has(spell.name);
  return foundry.applications.api.DialogV2.wait({ window: { title: `${spell.name}: as a ritual?`, icon: "fa-solid fa-book-open" }, classes: ["arneyan"],
    content: own ? `<p>Cast ${esc(spell.name)} as a ritual, by its own Ritual text (its time, cost and Exhaustion)? It spends no slot.</p>`
      : `<p>Cast ${esc(spell.name)} as a ritual? It takes ${esc(time)} and spends no slot.</p>`,
    buttons: [{ action: "ritual", label: "As a ritual", icon: "fa-solid fa-hourglass-half", callback: () => "ritual" },
      slot ? { action: "slot", label: `From ${slot}`, icon: "fa-solid fa-wand-magic-sparkles", default: true, callback: () => "slot" } : { action: "cancel", label: "Cancel", default: true }],
    rejectClose: false }).then(r => (r === "ritual" ? true : r === "slot" ? false : null)).catch(() => null);
}

/** What the card says. */
export const ritualNote = spell => (OWN_RITUAL.has(spell.name) ? "Cast as a ritual by its own Ritual text: no slot spent." : "Cast as a ritual: no slot spent.");
