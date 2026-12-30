/**
 * The Wizard kits of HB 0.10.201 and 0.10.202 (K474, K475, R-S128): the Court Mage's household, the Circle Mage's
 * circle and the Lorehunter's empty slots.
 *
 * - Household and Circle are effects put on allies from the kit's card. Both last until the Wizard's next long rest, and
 *   naming a new household ends the last one (the active GM's client takes them off).
 * - At Your Word and Linked Voices are offered on the card of a spell cast from a slot, while a use is left.
 * - Straight from the Page fills an empty slot with a spell read from a scroll or spellbook the Wizard carries.
 */
import { attachReceipt, noteSpend, slotCost, startReceipt } from "./usecard.mjs";
import { combatFor } from "./fight.mjs";

const SYS = "arneyan";
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const ORD = ["Cantrip", "1st", "2nd", "3rd", "4th", "5th", "6th", "7th", "8th", "9th"];
const feature = (actor, name) => [...(actor?.items ?? [])].find(i => ["ability", "feat"].includes(i.type) && i.name === name) ?? null;

/* -------------------------------------------- */
/*  Household and Circle                        */
/* -------------------------------------------- */

/** The effects that end with their Wizard's next long rest. */
export const REST_BONDS = ["Household", "Circle"];
/** Is this effect one of those, from this Wizard (any of the bonds, or the one named)? Pure. */
export const bondFrom = (e, casterUuid, name = "") => !!casterUuid && e?.flags?.[SYS]?.casterUuid === casterUuid && REST_BONDS.includes(e.name) && (!name || e.name === name);

/** The first of a creature's effects that is the same bond from the same Wizard as this one (itself, if there's no other). Pure. */
export const firstBond = (effects, effect, casterUuid) => effects.find(e => bondFrom(e, casterUuid, effect.name)) ?? effect;

/** How far a Touch spell reaches this creature: 60ft for one of the caster's household, else null (its own reach). Pure. */
export function householdReach(caster, target) {
  return [...(target?.effects ?? [])].some(e => !e.disabled && bondFrom(e, caster?.uuid, "Household")) ? 60 : null;
}

/** Take a Wizard's bonds off everyone who has them (the active GM's client): all of them, or the one named. */
async function endBonds(caster, name = "") {
  if (!game.users.activeGM?.isSelf) return;
  const seen = new Set();
  const all = [...game.actors, ...[...game.scenes].flatMap(s => [...s.tokens].filter(t => !t.actorLink && t.actor).map(t => t.actor))];
  for (const a of all) {
    if (seen.has(a.uuid)) continue;
    seen.add(a.uuid);
    const ids = [...a.effects].filter(e => bondFrom(e, caster.uuid, name)).map(e => e.id);
    if (ids.length) await a.deleteEmbeddedDocuments("ActiveEffect", ids).catch(err => console.warn("Arneyan | household", err));
  }
}

/** On the card of a ritual: the Circle Mage's helpers share one of 4th level or lower. Pure. */
export const manyHandsNote = (actor, level) => (feature(actor, "Many Hands") && Number(level) <= 4 ? "Many Hands: if it affects only you or one willing creature, it affects each helper as well." : "");

/* -------------------------------------------- */
/*  As you cast a spell from a slot             */
/* -------------------------------------------- */

const SLOT_POWERS = { "At Your Word": "each of your household within 60ft moves up to 15ft, before the spell takes effect", "Linked Voices": "cast it from the space of one of your circle within 60ft" };

/** The buttons a spell's card offers when a slot paid for it. */
export function slotOffers(actor) {
  return Object.entries(SLOT_POWERS).map(([name, what]) => {
    const item = feature(actor, name), left = item?.usesCount?.value ?? 0;
    return left > 0 ? `<button type="button" class="arn-slot-power" data-item-uuid="${esc(item.uuid)}"><i class="fa-solid fa-people-arrows"></i> ${esc(name)} (${left} left): ${esc(what)}</button>` : "";
  }).join("");
}

/**
 * Arcane Ward (Wizard 5th, books v0.10.25): a levelled spell from a slot gives temporary HP of (rule "cast.temp") x its
 * level, keeping the higher amount (it doesn't stack). It lasts until the encounter ends: the card's line says so ("" for
 * none). What it changed is noted on the item's receipt, for Undo.
 */
export async function arcaneWard(actor, level, item) {
  const ward = actor?.type === "character" && level > 0 ? Math.floor(Number(actor.system.mods?.sum?.("cast.temp")) || 0) * level : 0;
  if (!(ward > 0)) return "";
  const now = Number(actor.system.attributes?.hp?.temp) || 0, had = actor.getFlag(SYS, "wardTemp") ?? null;
  if (ward > now) {
    // The amount is kept on the creature so the end of the encounter takes it away (effects.mjs endEncounterEffects).
    const fight = combatFor(actor), mark = { amount: ward, combat: fight?.started ? fight.id : "next" };
    await actor.update({ "system.attributes.hp.temp": ward, [`flags.${SYS}.wardTemp`]: mark }).catch(() => null);
    noteSpend(item, { t: "stat", uuid: actor.uuid, key: "temp", was: now, now: ward });
    noteSpend(item, { t: "flag", uuid: actor.uuid, key: "wardTemp", was: had, now: mark });
  }
  const label = (actor.system.mods?.numbers?.get?.("cast.temp") ?? [])[0]?.label || "Arcane Ward";
  return `<p class="arn-card-meta"><i class="fa-solid fa-shield-heart"></i> ${esc(label)}: ${ward > now ? `${ward} temporary HP` : `${now} temporary HP kept (it doesn't stack)`} until the encounter ends.</p>`;
}

/* -------------------------------------------- */
/*  Straight from the Page (Lorehunter)         */
/* -------------------------------------------- */

const ARCANE = ["Wizard", "Sorcerer", "Illusionist", "Necromancer", "Warlock", "Witch", "Bard", "Spellblade"];
/** Would Decipher let a Wizard copy this spell: on an arcane class's list, and not class-only or a Path spell? Pure. */
export function decipherable(sys) {
  return (sys?.classes ?? []).some(c => ARCANE.includes(c)) && !/class-only spell|path spell/i.test(String(sys?.description ?? ""));
}

/** Fill an empty slot with a spell off a page: pick the slot and the spell, then it is cast from the slot. */
export async function fillFromPage(item) {
  const actor = item?.actor;
  if (!actor?.isOwner) return null;
  if (actor.system?.noCast) { ui.notifications.warn(`${actor.name} cannot cast right now.`); return null; }
  const W = await import("./wizard.mjs"), { castSpellCard } = await import("./gear.mjs");
  const cls = actor.items.find(i => i.type === "class" && /^wizard\b/i.test(i.name));
  const caster = (actor.system.casters ?? []).find(c => c.id === cls?.id);
  const open = cls ? W.openSlots(actor, cls) : [];
  if (!open.length) { ui.notifications.warn(`${actor.name} has no empty slot to fill. Leave one open when you write your slots (Spells tab).`); return null; }
  const top = Math.max(...open);
  const pack = game.packs.get(`${SYS}.spells`);
  const index = [...(await pack.getIndex({ fields: ["system.level", "system.classes", "system.description"] }))];
  const list = index.filter(e => Number(e.system?.level) >= 1 && Number(e.system.level) <= top && decipherable(e.system)).sort((a, b) => a.name.localeCompare(b.name));
  // The scrolls the Wizard carries (an unidentified one isn't named), first.
  const scrolls = actor.items.filter(i => i.type === "equipment" && i.system.scroll?.spell && i.system.identified !== false && Number(i.system.scroll.spell.system?.level) >= 1 && Number(i.system.scroll.spell.system.level) <= top && decipherable(i.system.scroll.spell.system));
  const res = await foundry.applications.api.DialogV2.wait({
    window: { title: "Straight from the Page", icon: "fa-solid fa-book-open-reader" }, classes: ["arneyan"], position: { width: 420 },
    content: `<p>Fill an empty slot with a spell you have deciphered in a scroll or spellbook you are carrying, as you cast it. The writing isn't used up. From 9th level, a spell you learn by watching it cast counts at once.</p>
      <div class="form-group"><label>Slot</label><select name="slot">${[...new Set(open)].map(l => `<option value="${l}">${ORD[l]} level (${open.filter(x => x === l).length} empty)</option>`).join("")}</select></div>
      ${scrolls.length ? `<div class="form-group"><label>From a scroll</label><select name="scroll"><option value="">(none: a spellbook, below)</option>${scrolls.map(s => `<option value="${s.id}">${esc(s.system.scroll.spell.name)} (${ORD[s.system.scroll.spell.system.level]})</option>`).join("")}</select></div>` : ""}
      <div class="form-group"><label>From a spellbook</label><input type="text" name="spell" list="arn-page-spells" placeholder="Type the spell's name"></div>
      <datalist id="arn-page-spells">${list.map(e => `<option value="${esc(e.name)}">${ORD[e.system.level]} level</option>`).join("")}</datalist>`,
    buttons: [{ action: "ok", label: "Cast it", icon: "fa-solid fa-wand-magic-sparkles", default: true, callback: (ev, b) => ({ slot: Number(b.form.elements.slot.value), scroll: b.form.elements.scroll?.value ?? "", spell: b.form.elements.spell.value.trim() }) },
      { action: "cancel", label: "Cancel" }],
    rejectClose: false
  }).catch(() => null);
  if (!res || typeof res !== "object") return null;
  const row = res.scroll ? null : list.find(e => e.name.toLowerCase() === res.spell.toLowerCase());
  const sp = res.scroll ? foundry.utils.deepClone(actor.items.get(res.scroll)?.system.scroll.spell) : row ? (await pack.getDocument(row._id))?.toObject() : null;
  if (!sp) { ui.notifications.warn(res.spell ? `${res.spell} isn't a spell Decipher would let you copy at that level.` : "Pick a scroll, or type a spell's name."); return null; }
  if (Number(sp.system.level) > res.slot) { ui.notifications.warn(`${sp.name} is ${ORD[sp.system.level]} level: it can't sit in a ${ORD[res.slot]}-level slot.`); return null; }
  const paid = await W.spendOpen(actor, cls, res.slot);
  if (!paid) return null;
  const receipt = startReceipt(item);
  noteSpend(item, paid.entry);
  // What any spell from a slot does: hiding ends, and Arcane Ward's temporary HP.
  await (await import("./stealth.mjs")).endHiding(actor, "casts a spell").catch(() => null);
  const html = await arcaneWard(actor, Number(sp.system.level) || 0, item);
  await castSpellCard(actor, sp, { cl: caster?.classLevel ?? cls.system.levels, dc: caster?.dc ?? actor.system.spellDC, from: "a page (Straight from the Page)", cost: slotCost(res.slot, paid.left), receipt, html });
  await attachReceipt(receipt, receipt.card);
  return receipt.card;
}

/* -------------------------------------------- */

export function registerWizardKits() {
  // The Wizard's long rest (documents.mjs restAt marks it) ends the household and the circle.
  Hooks.on("updateActor", (actor, changes) => {
    if (foundry.utils.getProperty(changes, `flags.${SYS}.restedAt`) && actor.items.some(i => ["Household", "Many Hands"].includes(i.name))) endBonds(actor);
  });
  // Applied twice to the same ally (Apply pressed again): the first mark stays, so undoing the second press takes nothing away.
  Hooks.on("createActiveEffect", effect => {
    const by = effect.flags?.[SYS]?.casterUuid, on = effect.parent;
    if (!game.users.activeGM?.isSelf || on?.documentName !== "Actor" || !bondFrom(effect, by)) return;
    if (firstBond([...on.effects], effect, by) !== effect) on.deleteEmbeddedDocuments("ActiveEffect", [effect.id]).catch(() => null);
  });
  // Naming a new household ends the last.
  Hooks.on("createChatMessage", message => {
    const f = message.flags?.[SYS];
    if (f?.act !== "Name your household" || !game.users.activeGM?.isSelf) return;
    const item = fromUuidSync(String(f.itemUuid ?? ""));
    if (item?.name === "Household" && item.actor && item.actor.testUserPermission?.(message.author, "OWNER")) endBonds(item.actor, "Household");
  });
  Hooks.on("renderChatMessageHTML", (message, html) => {
    for (const btn of html.querySelectorAll?.(".arn-slot-power") ?? []) {
      let item = null;
      try { item = fromUuidSync(btn.dataset.itemUuid); } catch { item = null; }
      if (!item?.isOwner) { btn.remove(); continue; }
      btn.addEventListener("click", async ev => {
        ev.preventDefault();
        btn.disabled = true;
        const done = await item.use(ev);
        if (!done) btn.disabled = false;
      });
    }
  });
}
