/**
 * The Artificer's kits at the table (QoL Batch C): making things with Ingenuity Points, and using what was made.
 *
 * - **Make** (the kit's 1st-level feature's button, or the Workshop's +): pick a known option and what it goes on; the
 *   cost is worked out (Layered Infusion doubles, Reflexive Infusion +1, Rapid Deployment +1, a damaging formula 2,
 *   Efficient Brewing -1 to a minimum of 1, Combat Alchemy doubles; Master Artisan once per encounter for nothing), the
 *   Ingenuity Points are spent and the thing goes on the Workshop list. An infusion or a suit mod changes its item while
 *   it lasts (extra damage, AC, a save bonus, reach, Advantage on its own rolls, "counts as magic") and the change comes
 *   off again when the entry ends (its time runs out, a long rest, or it's crossed off).
 * - **Use** (the Workshop's row): a gadget or formula posts its card (save at the Class Save DC, damage, an area to
 *   place, temporary HP), and is used up unless it's the Reusable Chassis gadget (1 Ingenuity Point a use). Volatile
 *   Mastery adds a die to bombs and harmful formulas; Overclock (2 more Ingenuity Points) rolls the dice twice and keeps
 *   the higher.
 * - **Construct** (the Construct Companion's button): 1 Ingenuity Point to repair it (1d8 + Intelligence) or to give
 *   one of its hits this round +1d6 (+1d6 per four Artificer levels).
 * - **Integrated Arms** (Armourer): a second Spark Caster shot for 1 Ingenuity Point, from the Spark Caster's card.
 *
 * Effects written from the kits' Known lists (The Artificer's Workshop). Anything else known (a custom design) is made
 * and listed, with no effect of its own: the player applies it.
 */
import { startReceipt, noteSpend, spentFlags, costHtml } from "./usecard.mjs";
import { areaButton } from "./areas.mjs";
import { addWork, endWork, kitOf, workshopLimit, knownOptions } from "./ledgers.mjs";
import { combatFor } from "./fight.mjs";

const SYS = "arneyan";
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const features = actor => [...(actor?.items ?? [])].filter(i => ["ability", "feat"].includes(i.type));
const feature = (actor, name) => features(actor).find(i => i.name === name) ?? null;
const levelIn = actor => Number([...(actor?.items ?? [])].find(i => i.type === "class" && /^artificer/i.test(i.name))?.system?.levels) || 0;
const usesLeft = item => (item?.usesCount ? item.usesCount.value : 0);
const intMod = actor => Number(actor?.system?.abilities?.int?.mod) || 0;

/* -------------------------------------------- */
/*  What each known option does                 */
/* -------------------------------------------- */

/**
 * Infusions (Infuser) and suit mods (Armourer): what they go on, and what they change on it. `damage` is extra damage on
 * the weapon's hits; `rules` go on the item (a weapon's own rolls only, "item:<id>"; armour's for the wearer); `ac` and
 * `save` don't add to the item's own +N (the higher counts: "AC and save bonuses from infusions do not add to an item's
 * +N"). A weapon infusion makes the weapon count as magic.
 */
export const INFUSIONS = {
  Flametongue: { on: "weapon", damage: { formula: "1d6", type: "fire" }, text: "+1d6 fire on a hit; ignites flammables." },
  Frostbrand: { on: "weapon", damage: { formula: "1d6", type: "cold" }, text: "+1d6 cold on a hit; once per round the target's speed is halved for 1 round.",
    rules: [{ key: "note.damage", value: "once per round, the target's speed is halved for 1 round.", scoped: true }] },
  Shockgrip: { on: "weapon", damage: { formula: "1d6", type: "lightning" }, text: "+1d6 lightning on a hit." },
  "Guardian Plating": { on: "armour", ac: 2, text: "+2 AC." },
  Featherweight: { on: "any", text: "Half the slots (round up); worn armour's Strength requirement waived." },
  "Returning Throw": { on: "thrown", text: "A thrown weapon flies back to your hand after the attack.", rules: [{ key: "note.attack", value: "it flies back to your hand.", scoped: true }] },
  "Ward-Etched": { on: "shield", save: 1, text: "+1 to all saving throws." },
  "Glowing Ward": { on: "any", text: "Light in a 30ft radius; Advantage on saves vs fear.", rules: [{ key: "adv.save", value: "1", when: "vs fear" }] },
  "Silent Step": { on: "armourOrBoots", text: "Advantage on checks to move silently.", rules: [{ key: "adv.skill", value: "1", when: "Stealth, to move silently" }] },
  "Bloodhound's Edge": { on: "weapon", text: "Advantage on checks to track a creature it damaged in the last 24 hours.", rules: [{ key: "adv.check", value: "1", when: "to track a creature this weapon damaged in the last 24 hours" }] },
  "Reach Extended": { on: "melee", text: "+5ft reach.", rules: [{ key: "reach", value: "5", scoped: true }] },
  "Truth-Etched": { on: "tool", text: "Advantage on checks to detect forgeries, lies or magical disguises while in use.", rules: [{ key: "adv.check", value: "1", when: "to detect forgeries, lies or magical disguises with this tool" }] },
  // HB v0.10.170: one extra damage die (was Advantage on the attack).
  Deadweight: { on: "weapon", text: "+1 damage die against a Restrained, Prone or immobilised target.", rules: [{ key: "note.damage", value: "Deadweight: +1 damage die against a Restrained, Prone or immobilised target.", scoped: true }] }
};

export const SUIT_MODS = {
  "Guardian Plating": { ac: 2, text: "The suit grants +2 AC." },
  Featherweight: { text: "Half its slots (round up); no Cumbersome trait." },
  "Ward-Etched": { save: 1, text: "+1 to all saving throws." },
  "Glowing Ward": { text: "Light in a 30ft radius; Advantage on saves vs fear.", rules: [{ key: "adv.save", value: "1", when: "vs fear" }] },
  "Silent Step": { text: "Advantage on checks to move silently.", rules: [{ key: "adv.skill", value: "1", when: "Stealth, to move silently" }] },
  "Grasping Claw": { text: "Advantage on grapple attempts.", rules: [{ key: "adv.contest.grapple", value: "1" }] },
  "Lantern Core": { text: "Light in a 30ft radius or a 60ft beam, shuttered at will." },
  "Climbing Spikes": { text: "A climb speed equal to your speed." },
  "Alarm Core": { text: "+5 to your passive awareness against surprise.", rules: [{ key: "note.check", value: "Alarm Core: +5 to your passive awareness against surprise." }] },
  "Storage Cavity": { text: "A hidden compartment for up to 4 slots of items." }
};

/**
 * Gadgets and formulas when used: `save` (at your Class Save DC), `dice` (and `perFive`: +1d6 per five Artificer
 * levels, Fire Bomb), `type`, `area` (feet, a circle; `square` a square), `range`, `fail`/`pass` (what happens),
 * `temp` (temporary HP), `harmful` (Volatile Mastery's extra die), `damaging` (costs 2 to brew).
 */
export const GADGETS = {
  "Smoke Bomb": { area: 15, text: "A 15ft radius heavily obscured area for 1 minute." },
  "Shock Glove": { save: "fort", dice: "1d6", type: "lightning", half: true, text: "One creature within reach. On a failure 1d6 lightning, and Stunned for 1 round if its Level is no higher than half your Artificer level (minimum 1), otherwise Shaken for 1 round; on a success, half damage. A creature that recovers is immune to your Shock Glove for the rest of the encounter.", shock: true },
  "Grapnel Line": { text: "Close a 30ft gap to a solid anchor point, or pull a Medium or smaller target 15ft towards you." },
  "Flash Powder": { save: "fort", area: 10, range: 20, text: "Thrown, 20ft: a 10ft radius; Fortitude save or Blinded for 1 round.", status: "blinded" },
  "Adhesive Charge": { save: "ref", range: 20, text: "Thrown, 20ft: Reflex save or Restrained until the end of its next turn.", status: "restrained" },
  "Distraction Decoy": { text: "A small decoy moves and makes noise on your command for 1 minute." },
  "Rapid Ascent Boots": { text: "One use: a 20ft vertical or horizontal jump-assisted burst of movement." },
  "Noisemaker Dart": { range: 30, text: "A loud, distinct noise at a point within 30ft." },
  "Caltrop Scatter": { save: "ref", dice: "1d4", type: "piercing", square: 10, text: "A 10ft square of caltrops: a creature entering it makes a Reflex save or takes 1d4 damage and has its speed halved for the round." },
  "Pocket Ram": { dice: "1d8", type: "bludgeoning", text: "1d8 damage to a door, lock or barricade." },
  "Glass-Cutter Ring": { text: "Silently cuts a hole in glass or thin material large enough to reach through." },
  "Signal Flare": { text: "Visible for 1 mile in clear conditions, in a colour of your choosing." }
};

export const FORMULAS = {
  "Fire Bomb": { save: "ref", dice: "2d6", perFive: true, type: "fire", half: true, area: 10, harmful: true, damaging: true, text: "Thrown: 2d6 fire, +1d6 per five Artificer levels, in a 10ft radius; Reflex save for half." },
  "Elixir of Vigour": { temp: true, text: "Drink: temporary HP equal to 1d8 + Intelligence modifier (from 9th, it lasts the encounter and adds your Artificer level)." },
  "Caustic Flask": { save: "ref", dice: "1d6", type: "acid", range: 20, harmful: true, damaging: true, rounds: 3, text: "Thrown, 20ft: Reflex save or 1d6 acid a round for 3 rounds." },
  "Draught of Clarity": { text: "Drink: Advantage on your next save vs a mind-affecting effect within 1 hour (from 9th, for the encounter)." },
  "Smoke Powder Bomb": { area: 15, range: 20, text: "Thrown, 20ft: a 15ft radius heavily obscured area for 1 minute (as the Smoke Bomb)." },
  "Sovereign Glue": { text: "Bonds two objects together permanently, or until dissolved by a specific solvent." },
  "Universal Solvent": { text: "A few drops dissolve any adhesive on contact." },
  "Draught of Steady Hands": { text: "Drink: Advantage on your next Dexterity-based check within 1 hour (from 9th, for the encounter)." },
  "Numbing Salve": { text: "Applied to a wound: the recipient ignores one level of Exhaustion for 1 hour." },
  "Choking Gas Vial": { save: "fort", area: 10, range: 20, harmful: true, text: "Thrown, 20ft: a 10ft radius; Fortitude save or can't speak or cast verbal spells for 1 round." },
  Quickfoam: { area: 10, text: "Thrown at a fire: extinguishes flames in a 10ft radius instantly." },
  "Reagent of Revealing": { text: "Reveals invisible writing, residue, or a recently handled object's last handler (GM's call)." }
};

/** What a kit makes: its list and the kind of entry. */
const KIT_MAKES = {
  Infuser: { list: INFUSIONS, kind: "infusion", verb: "Infuse Item", feature: "Infuse Item" },
  Gadgeteer: { list: GADGETS, kind: "gadget", verb: "Quickbuild Gadget", feature: "Quickbuild Gadget" },
  Alchemist: { list: FORMULAS, kind: "formula", verb: "Brew Formula", feature: "Brew Formula" },
  Armourer: { list: SUIT_MODS, kind: "mod", verb: "Turn on a suit mod", feature: "Suit Mods" }
};

/* -------------------------------------------- */
/*  Costs                                       */
/* -------------------------------------------- */

/**
 * The Ingenuity Point cost of making something. Infuser: 1, Layered Infusion doubles, Reflexive Infusion +1.
 * Gadgeteer: 1, Rapid Deployment +1. Alchemist: 1, a damaging formula 2, Efficient Brewing 1 less (minimum 1),
 * Combat Alchemy doubles. Armourer: 1 to turn a suit mod on for the day. Master Artisan: 0. Pure.
 */
export function makeCost(kit, { damaging = false, layered = false, reflexive = false, rapid = false, efficient = false, combat = false, free = false } = {}) {
  if (free) return 0;
  switch (kit) {
    case "Infuser": return (layered ? 2 : 1) + (reflexive ? 1 : 0);
    case "Gadgeteer": return 1 + (rapid ? 1 : 0);
    case "Alchemist": { const base = Math.max(1, (damaging ? 2 : 1) - (efficient ? 1 : 0)); return combat ? base * 2 : base; }
    case "Armourer": return 1;
    default: return 1;
  }
}

/** A gadget's or formula's dice at this level: Fire Bomb's +1d6 per five levels, Volatile Mastery's extra die. Pure. */
export function useDice(def, level, { volatile = false } = {}) {
  const m = String(def?.dice ?? "").match(/^(\d+)d(\d+)$/);
  if (!m) return "";
  let n = Number(m[1]) + (def.perFive ? Math.floor(level / 5) : 0);
  if (volatile && def.harmful) n += 1;
  return `${n}d${m[2]}`;
}

/** Overclock: roll the dice twice and keep the higher result. Pure. */
export const overclock = dice => (dice ? `{${dice}, ${dice}}kh` : "");

/** Overclock's extra Ingenuity Points: 2, or 1 from 15th level (Prototype Surge, HB v0.10.149). Pure. */
export const overclockCost = level => (level >= 15 ? 1 : 2);

/**
 * Spend Ingenuity Points (or Master Artisan's use). False when there aren't enough, else what the card needs (R-F67):
 * { text: its cost line, receipt }.
 */
async function pay(actor, cost, { free = false } = {}) {
  if (free) {
    const ma = feature(actor, "Master Artisan");
    if (!ma || usesLeft(ma) < 1) { ui.notifications.warn("Master Artisan is used this encounter."); return false; }
    const receipt = startReceipt(ma);
    return (await ma._spendUses(1)) ? { text: "Cost: Master Artisan, no Ingenuity Points", receipt } : false;
  }
  if (!cost) return { text: "No cost", receipt: startReceipt() };
  const ip = feature(actor, "Ingenuity Points");
  if (!ip) { ui.notifications.warn(`${actor.name} has no Ingenuity Points.`); return false; }
  if (usesLeft(ip) < cost && !(cost === 1 && ip.luckUseLeft > 0)) { ui.notifications.warn(`${actor.name} has ${usesLeft(ip)} Ingenuity Points; that costs ${cost}.`); return false; }
  const receipt = startReceipt(ip), before = ip.usesCount;
  return (await ip._spendUses(cost)) ? { text: ip._costLine(before, cost), receipt } : false;
}

/* -------------------------------------------- */
/*  Infusions and suit mods on items            */
/* -------------------------------------------- */

const label = (name, kind) => `${name} (${kind === "mod" ? "suit mod" : "infusion"})`;

/** What an infusion or mod adds to an item: the update and the record of it (to take off later). Pure. */
export function infusionChanges(item, name, def, kind = "infusion", entryId = "") {
  const sys = item.system ?? {};
  const tag = label(name, kind);
  const magic = Number(sys.magic) || 0;
  const rules = [];
  // Scoped to the weapon itself; one with a "when" stays a reminder on that weapon's cards (":remind").
  for (const r of def.rules ?? []) rules.push({ key: r.key, value: String(r.value), when: r.when ?? "", label: tag, weapon: r.scoped && item.type === "weapon" ? `item:${item.id}${r.when ? ":remind" : ""}` : "" });
  // AC and save bonuses don't add to the item's own +N: the higher counts.
  if (def.ac) { const v = Math.max(0, def.ac - magic); if (v) rules.push({ key: "ac", value: String(v), when: "", label: tag, weapon: "" }); }
  if (def.save) { const v = Math.max(0, def.save - magic); if (v) rules.push({ key: "save", value: String(v), when: "", label: tag, weapon: "" }); }
  const upd = {};
  const record = { entryId, name, kind, rules: rules.length, bonus: null, magical: false };
  if (rules.length) upd["system.rules"] = [...(sys.rules ?? []), ...rules];
  if (item.type === "weapon" && def.damage) {
    const b = { formula: def.damage.formula, type: def.damage.type, when: "", mode: false };
    upd["system.bonusDamage"] = [...(sys.bonusDamage ?? []), b];
    record.bonus = b;
  }
  // "An infused weapon counts as magic while the infusion lasts."
  // The item remembers that an infusion put "magical" there (flags.arneyan.infusionMagic), so it comes off with the last.
  if (item.type === "weapon" && kind === "infusion" && !/(?<!non-)\bmagic(al)?\b/i.test(sys.traits ?? "") && !(magic > 0) && !item.flags?.[SYS]?.infusionMagic) {
    upd["system.traits"] = [String(sys.traits ?? "").trim(), "magical"].filter(Boolean).join(", ");
    upd[`flags.${SYS}.infusionMagic`] = true;
    record.magical = true;
  }
  upd[`flags.${SYS}.infusions`] = [...(item.flags?.[SYS]?.infusions ?? []), record];
  return upd;
}

/** Take an entry's infusion or mod off its item again (only what it added). Pure: the update, or null. */
export function infusionRemoval(item, entryId) {
  const list = item?.flags?.[SYS]?.infusions ?? [];
  // One entry may hold two properties (Layered Infusion): every record it made comes off.
  const recs = list.filter(r => r.entryId === entryId);
  if (!recs.length) return null;
  const sys = item.system ?? {};
  const left = list.filter(r => !recs.includes(r));
  const tags = new Set(recs.filter(r => r.rules).map(r => label(r.name, r.kind)));
  const upd = { [`flags.${SYS}.infusions`]: left };
  if (tags.size) upd["system.rules"] = (sys.rules ?? []).filter(r => !tags.has(r.label));
  let bonus = [...(sys.bonusDamage ?? [])];
  for (const rec of recs.filter(r => r.bonus)) {
    const i = bonus.findIndex(b => b.formula === rec.bonus.formula && b.type === rec.bonus.type && !b.when && !b.mode);
    if (i >= 0) bonus = bonus.filter((_, k) => k !== i);
  }
  if (bonus.length !== (sys.bonusDamage ?? []).length) upd["system.bonusDamage"] = bonus;
  // "magical" comes off only once no infusion is left on it (and only if an infusion put it there).
  if ((item.flags?.[SYS]?.infusionMagic || list.some(r => r.magical)) && !left.some(r => r.kind === "infusion")) {
    upd["system.traits"] = String(sys.traits ?? "").split(",").map(t => t.trim()).filter(t => t && t.toLowerCase() !== "magical").join(", ");
    upd[`flags.${SYS}.infusionMagic`] = false;
  }
  return upd;
}

/** Does this item take that kind of infusion? */
function fits(item, on) {
  const shield = item.type === "armour" && item.system?.category === "shield";
  switch (on) {
    case "weapon": return item.type === "weapon";
    case "melee": return item.type === "weapon" && !item.system?.ranged;
    case "thrown": return item.type === "weapon" && /\bthrown\b/i.test(item.system?.traits ?? "");
    case "armourOrBoots": return (item.type === "armour" && !shield) || item.type === "equipment";
    case "armour": return item.type === "armour" && !shield;
    case "shield": return shield;
    case "tool": return item.type === "equipment" || item.type === "tool";
    default: return ["weapon", "armour", "equipment"].includes(item.type);
  }
}

/* -------------------------------------------- */
/*  Making                                      */
/* -------------------------------------------- */

/** Make something: the dialog, the cost, the points, the Workshop entry, and the item's change. */
export async function makeWork(actor) {
  const kit = kitOf(actor);
  const mk = KIT_MAKES[kit];
  if (!mk) return ui.notifications.info(kit === "Construct Engineer" ? "A Construct Engineer's mounts are swapped during a rest; use the Construct Companion's button for Ingenuity Points." : `${actor.name} has no Artificer kit that makes things.`);
  const names = knownOptions(actor);
  if (!names.length) return ui.notifications.warn(`${actor.name}'s kit lists no known options.`);
  const lvl = levelIn(actor);
  const items = actor.items.filter(i => ["weapon", "armour", "equipment"].includes(i.type));
  const has = n => !!feature(actor, n);
  const ma = feature(actor, "Master Artisan");
  const rapid = feature(actor, "Rapid Deployment");
  const reusableNow = actor.getFlag(SYS, "workshop")?.some?.(e => e.reusable);
  const opt = list => list.map(n => `<option value="${esc(n)}">${esc(n)}${mk.list[n] ? "" : " (custom: no effect of its own)"}</option>`).join("");
  const itemSel = kit === "Infuser" || kit === "Armourer" ? `<label class="arn-field">${kit === "Armourer" ? "Your built suit" : "On"} <select name="item">${items.filter(i => kit !== "Armourer" || (i.type === "armour" && i.system?.category !== "shield")).map(i => `<option value="${i.id}">${esc(i.name)}</option>`).join("")}</select></label>` : "";
  const content = `<div class="arn-make">
    <label class="arn-field">${esc(mk.verb)} <select name="name">${opt(names)}</select></label>
    ${itemSel}
    ${kit === "Infuser" && has("Layered Infusion") ? `<label class="arn-field">Layered Infusion: second property (double cost) <select name="second"><option value="">None</option>${opt(names)}</select></label>` : ""}
    ${kit === "Infuser" && has("Reflexive Infusion") ? `<label class="arn-field"><input type="checkbox" name="reflexive"> Reflexive Infusion: as part of another action (+1)</label>` : ""}
    ${kit === "Gadgeteer" && rapid ? `<label class="arn-field"><input type="checkbox" name="rapid" ${usesLeft(rapid) ? "" : "disabled"}> Rapid Deployment: out of turn as initiative is rolled (+1, once per encounter)</label>` : ""}
    ${kit === "Gadgeteer" && has("Reusable Chassis") && !reusableNow ? `<label class="arn-field"><input type="checkbox" name="reusable"> Reusable Chassis: this gadget stays built (1 point a use)</label>` : ""}
    ${kit === "Alchemist" && has("Combat Alchemy") ? `<label class="arn-field"><input type="checkbox" name="combat"> Combat Alchemy: brew it as your action and use it at once (double cost)</label>` : ""}
    ${ma ? `<label class="arn-field"><input type="checkbox" name="free" ${usesLeft(ma) ? "" : "disabled"}> Master Artisan: no Ingenuity Points (once per encounter)</label>` : ""}
    <label class="arn-field"><input type="checkbox" name="gift"> No cost: First Creation, or one the GM gives you</label>
    <p class="arn-tiny arn-muted">Ingenuity Points: ${usesLeft(feature(actor, "Ingenuity Points"))}.${kit === "Alchemist" ? ` A damaging formula costs 2${has("Efficient Brewing") ? " (Efficient Brewing: 1 less, minimum 1)" : ""}.` : ""}</p>
    ${kit === "Alchemist" ? `<p class="arn-tiny arn-muted">Brew at the end of a long rest, from the pool you have just recovered${has("Combat Alchemy") ? "; Combat Alchemy brews one as your action" : ""}.</p>` : ""}
  </div>`;
  const pick = await foundry.applications.api.DialogV2.wait({ window: { title: `${actor.name}: ${mk.verb}`, icon: "fa-solid fa-screwdriver-wrench" }, classes: ["arneyan"], position: { width: 460 }, content,
    buttons: [{ action: "ok", label: "Make", default: true, callback: (ev, btn) => { const f = btn.form.elements; return { name: f.name.value, item: f.item?.value ?? "", second: f.second?.value ?? "", reflexive: !!f.reflexive?.checked, rapid: !!f.rapid?.checked, reusable: !!f.reusable?.checked, combat: !!f.combat?.checked, free: !!f.free?.checked, gift: !!f.gift?.checked }; } },
      { action: "cancel", label: "Cancel" }], rejectClose: false }).catch(() => null);
  if (!pick || typeof pick !== "object" || !pick.name) return null;
  const def = mk.list[pick.name] ?? null, def2 = pick.second ? (mk.list[pick.second] ?? null) : null;
  if (pick.second && pick.second === pick.name) return ui.notifications.warn("Layered Infusion needs two different properties.");
  if (def?.damage && def2?.damage) return ui.notifications.warn("Layered Infusion: only one of the two properties may add damage.");
  const item = pick.item ? actor.items.get(pick.item) : null;
  if ((kit === "Infuser" || kit === "Armourer") && !item) return ui.notifications.warn("Pick the item it goes on.");
  for (const [n, d] of [[pick.name, def], [pick.second, def2]]) if (n && d && item && d.on && !fits(item, d.on)) return ui.notifications.warn(`${n} goes on ${({ any: "an item", melee: "a melee weapon", thrown: "a thrown weapon", armourOrBoots: "armour or boots" })[d.on] ?? `a ${d.on}`}, not ${item.name}.`);
  // The Armourer's suit carries one mod (two from 3rd).
  if (kit === "Armourer") {
    const on = (actor.getFlag(SYS, "workshop") ?? []).filter(e => e.kind === "mod").length;
    if (on >= (lvl >= 3 ? 2 : 1)) return ui.notifications.warn(`The suit carries ${lvl >= 3 ? "two mods" : "one mod"} at once: cross one off the Workshop list first.`);
  }
  const cost = pick.gift ? 0 : makeCost(kit, { damaging: !!def?.damaging, layered: !!def2, reflexive: pick.reflexive, rapid: pick.rapid, efficient: has("Efficient Brewing"), combat: pick.combat, free: pick.free });
  const paid = await pay(actor, cost, { free: !pick.gift && pick.free });
  if (!paid) return null;
  if (pick.rapid && rapid) {
    rapid._receipt = paid.receipt;
    const quick = rapid.usesCount;
    if (await rapid._spendUses(1)) paid.text += `, ${rapid.name}${quick ? ` (${Math.max(0, quick.value - 1)} of ${quick.max} left)` : ""}`;
  }
  // One entry, one item (a Layered Infusion's two properties share it).
  const made = [pick.name, pick.second].filter(Boolean);
  const lim = workshopLimit(kit, lvl, intMod(actor));
  const had = new Set((actor.getFlag(SYS, "workshop") ?? []).map(e => e.id));
  await addWork(actor, { name: made.join(" and "), on: item?.name ?? "", itemId: item?.id ?? "", kind: mk.kind, reusable: pick.reusable, lasts: kit === "Infuser" && has("Sustained Working") ? "rest" : lim?.lasts, parts: made });
  const entry = (actor.getFlag(SYS, "workshop") ?? []).at(-1);
  if (entry && !had.has(entry.id)) paid.receipt.entries.push({ t: "work", uuid: actor.uuid, id: entry.id });
  for (const n of made) {
    const d = mk.list[n];
    const fresh = item ? actor.items.get(item.id) : null;
    if (fresh && d && entry) await fresh.update(infusionChanges(fresh, n, d, mk.kind, entry.id));
  }
  await ChatMessage.create({ speaker: ChatMessage.getSpeaker({ actor }), flags: { [SYS]: spentFlags(paid.receipt) }, content: `<div class="arn-card"><header class="arn-card-title"><i class="fa-solid fa-screwdriver-wrench"></i> <span>${esc(mk.verb)}</span></header>${costHtml(paid.text)}
    <p>${esc(actor.name)} makes ${esc(made.join(" and "))}${item ? ` on ${esc(item.name)}` : ""}.</p>
    ${made.map(n => mk.list[n] ? `<p class="arn-tiny">${esc(n)}: ${esc(mk.list[n].text)}</p>` : "").join("")}</div>` });
  // Combat Alchemy: used at once.
  if (pick.combat) {
    const entry = (actor.getFlag(SYS, "workshop") ?? []).at(-1);
    if (entry) await useWork(actor, entry.id, { paid: true });
  }
  return made;
}

/* -------------------------------------------- */
/*  Using                                       */
/* -------------------------------------------- */

/** Use a gadget or formula from the Workshop list: its card; used up unless it's the reusable gadget. */
export async function useWork(actor, id, { paid = false } = {}) {
  const entry = (actor.getFlag(SYS, "workshop") ?? []).find(e => e.id === id);
  if (!entry) return null;
  const def = GADGETS[entry.name] ?? FORMULAS[entry.name] ?? null;
  const lvl = levelIn(actor);
  const volatile = !!feature(actor, "Volatile Mastery") && !!FORMULAS[entry.name];
  let dice = def ? useDice(def, lvl, { volatile }) : "";
  // Overclock (6th): 2 more Ingenuity Points on a damaging effect, its dice rolled twice, the higher kept (1 from 15th,
  // Prototype Surge, HB v0.10.149).
  let over = false;
  const overCost = overclockCost(lvl);
  const extra = entry.reusable && !paid ? 1 : 0;
  if (dice && feature(actor, "Overclock")) {
    over = await foundry.applications.api.DialogV2.confirm({ window: { title: `${entry.name}: Overclock?` }, classes: ["arneyan"],
      content: `<p>Spend ${overCost} more Ingenuity Point${overCost === 1 ? "" : "s"} to roll ${esc(dice)} twice and keep the higher?</p>`, rejectClose: false }).catch(() => false);
  }
  const cost = extra + (over ? overCost : 0);
  // Made and used at once (Combat Alchemy): paid for on the making card.
  const spent = await pay(actor, cost);
  if (!spent) return null;
  if (over) dice = overclock(dice);
  const dc = actor.system?.classDC ?? "";
  const lines = [esc(def?.text ?? "A custom design: apply what it does.")];
  const buttons = [];
  if (def?.save) buttons.push(`<button type="button" class="arn-save-btn" data-save="${def.save}" data-dc="${dc}" data-source="${esc(entry.name)}"><i class="fa-solid fa-shield-halved"></i> ${def.save === "fort" ? "Fortitude" : def.save === "will" ? "Will" : "Reflex"} save DC ${dc}</button>`);
  if (dice) buttons.push(`<button type="button" class="arn-inline arn-inline-damage" data-formula="${esc(dice)}" data-type="${esc(def.type ?? "")}"><i class="fa-solid fa-burst"></i> ${esc(dice)} ${esc(def.type ?? "")}${def.half ? " (half on a success)" : ""}${def.rounds ? `, each round for ${def.rounds} rounds` : ""}</button>`);
  if (def?.temp) {
    const f = `1d8 + ${Math.max(0, intMod(actor))}${lvl >= 9 ? ` + ${lvl}` : ""}`;
    buttons.push(`<button type="button" class="arn-inline arn-inline-damage" data-formula="${esc(f)}" data-type="healing"><i class="fa-solid fa-heart"></i> Temporary HP: ${esc(f)} (use the Temp HP button)</button>`);
  }
  if (def?.area || def?.square) {
    const pseudo = { name: entry.name, system: { template: def.square ? { type: "rect", size: def.square } : { type: "circle", size: def.area }, save: def.save ?? "", damageType: def.type ?? "", saveEffect: def.half ? "Half damage" : "" } };
    buttons.push(areaButton(pseudo, { actor, dc, cl: lvl, formula: dice }));
  }
  if (def?.shock) lines.push(`Stunned only if its Level is ${Math.max(1, Math.floor(lvl / 2))} or lower; otherwise Shaken for 1 round.`);
  if (volatile && def?.harmful && def.dice) lines.push("Volatile Mastery: one more die.");
  if (over) lines.push("Overclock: the dice are rolled twice and the higher kept.");
  if (entry.reusable) lines.push("Reusable Chassis: it stays built.");
  if (!entry.reusable) {
    await endWork(actor, id);
    if (!entry.itemId) spent.receipt.entries.push({ t: "workback", uuid: actor.uuid, entry: foundry.utils.deepClone(entry) });
  }
  return ChatMessage.create({ speaker: ChatMessage.getSpeaker({ actor }), flags: { [SYS]: spentFlags(spent.receipt) }, content: `<div class="arn-card"><header class="arn-card-title"><i class="fa-solid fa-flask"></i> <span>${esc(entry.name)}</span></header>${costHtml(cost ? spent.text : paid ? "Cost: paid when it was made" : "No cost")}<p>${lines.join("</p><p>")}</p>${buttons.join("")}</div>` });
}

/* -------------------------------------------- */
/*  The construct                               */
/* -------------------------------------------- */

/** Spend 1 Ingenuity Point on the construct: repair it, or one hit this round deals more. */
export async function constructBoost(actor) {
  const lvl = levelIn(actor);
  const extra = `${1 + Math.floor(lvl / 4)}d6`;
  const heal = `1d8 + ${Math.max(0, intMod(actor))}`;
  const pick = await foundry.applications.api.DialogV2.wait({ window: { title: `${actor.name}: the construct` }, classes: ["arneyan"],
    content: `<p>Spend 1 Ingenuity Point as part of your action (${usesLeft(feature(actor, "Ingenuity Points"))} left):</p>`,
    buttons: [{ action: "heal", label: `Repair: ${heal} HP` }, { action: "hit", label: `One hit this round: +${extra}` }, { action: "cancel", label: "Cancel" }], rejectClose: false }).catch(() => null);
  if (pick !== "heal" && pick !== "hit") return null;
  const spent = await pay(actor, 1);
  if (!spent) return null;
  const f = pick === "heal" ? heal : extra;
  return ChatMessage.create({ speaker: ChatMessage.getSpeaker({ actor }), flags: { [SYS]: spentFlags(spent.receipt) }, content: `<div class="arn-card"><header class="arn-card-title"><i class="fa-solid fa-robot"></i> <span>Construct: ${pick === "heal" ? "repair" : "boost"}</span></header>${costHtml(spent.text)}
    <p>${pick === "heal" ? "Your construct regains HP (select its token, then Apply)." : "One of your construct's hits this round deals more damage."}</p>
    <button type="button" class="arn-inline arn-inline-damage" data-formula="${esc(f)}" data-type="${pick === "heal" ? "healing" : ""}"><i class="fa-solid fa-${pick === "heal" ? "heart" : "burst"}"></i> ${esc(f)}</button></div>` });
}

/* -------------------------------------------- */
/*  Integrated Arms                             */
/* -------------------------------------------- */

/**
 * Integrated Arms (Armourer): when you fire the Spark Caster, 1 Ingenuity Point fires the other gauntlet too: a
 * separate save, the same model, no Intelligence modifier. Added to the Spark Caster's card for its owner.
 */
function integratedArms(message, html) {
  const f = message.flags?.[SYS];
  // On the Spark Caster's own card, not its damage card; once per card.
  if (!f || f.kind === "damage" || f.integrated) return;
  let item = null;
  try { item = f?.itemUuid ? fromUuidSync(f.itemUuid) : null; } catch { item = null; }
  const actor = item?.actor;
  if (item?.name !== "Spark Caster" || !actor?.isOwner || !feature(actor, "Integrated Arms")) return;
  if (html.querySelector?.(".arn-integrated")) return;
  // The dice at this level (1d8 at 7th, 2d6 at 9th...), without the Intelligence modifier.
  const label = typeof item.damageFormulaLabel === "function" ? item.damageFormulaLabel() : String(item.system?.damage ?? "");
  const dice = (label.match(/\d+d\d+/g) ?? []).join(" + ");
  if (!dice) return;
  const row = document.createElement("div");
  row.className = "arn-integrated";
  row.innerHTML = `<button type="button"><i class="fa-solid fa-hand-fist"></i> Integrated Arms: fire the other gauntlet (1 Ingenuity Point)</button>`;
  (html.querySelector(".arn-card") ?? html).append(row);
  row.querySelector("button").addEventListener("click", async ev => {
    ev.preventDefault();
    if (message.getFlag?.(SYS, "integrated")) return ui.notifications.warn("Integrated Arms: once each time you fire.");
    const spent = await pay(actor, 1);
    if (!spent) return;
    if (await message.setFlag(SYS, "integrated", true).catch(() => null)) spent.receipt.entries.push({ t: "flag", uuid: message.uuid, key: "integrated", was: null, now: true });
    const dc = actor.system?.classDC ?? "";
    const type = item.system?.damageType || "lightning";
    await ChatMessage.create({ speaker: ChatMessage.getSpeaker({ actor }), flags: { [SYS]: spentFlags(spent.receipt) }, content: `<div class="arn-card"><header class="arn-card-title"><i class="fa-solid fa-hand-fist"></i> <span>Integrated Arms: the second gauntlet</span></header>${costHtml(spent.text)}
      <p>The same model, at the same or another target in range. A separate save; no Intelligence modifier.</p>
      <button type="button" class="arn-save-btn" data-save="${esc(item.system?.save || "ref")}" data-dc="${dc}" data-source="Spark Caster"><i class="fa-solid fa-shield-halved"></i> Reflex save DC ${dc}</button>
      <button type="button" class="arn-inline arn-inline-damage" data-formula="${esc(dice)}" data-type="${esc(type)}"><i class="fa-solid fa-burst"></i> ${esc(dice)} ${esc(type)} (half on a success)</button>
      <p class="arn-tiny">Bulwark model (a creature within 5ft): a Fortitude save and thunder damage instead.</p>
      <button type="button" class="arn-save-btn" data-save="fort" data-dc="${dc}" data-source="Spark Caster (Bulwark)"><i class="fa-solid fa-shield-halved"></i> Bulwark: Fortitude save DC ${dc}</button>
      <button type="button" class="arn-inline arn-inline-damage" data-formula="${esc(dice)}" data-type="thunder"><i class="fa-solid fa-burst"></i> Bulwark: ${esc(dice)} thunder (half on a success)</button></div>` });
  });
}

/* -------------------------------------------- */
/*  Hooks                                       */
/* -------------------------------------------- */

/** Infusions whose hours have run out come off (the active GM's client, as the clock moves). */
let expiring = false;
async function expireWork() {
  if (!game.users?.activeGM?.isSelf || expiring) return;
  expiring = true;
  try { await expireNow(); } finally { expiring = false; }
}
async function expireNow() {
  const now = game.time.worldTime;
  for (const a of game.actors.filter(x => x.type === "character")) {
    for (const e of a.getFlag(SYS, "workshop") ?? []) if (e.until !== null && e.until !== undefined && now >= e.until) await endWork(a, e.id);
  }
}

export function registerArtificer() {
  Hooks.on("updateWorldTime", () => { expireWork().catch(err => console.warn("Arneyan | workshop", err)); });
  Hooks.on("renderChatMessageHTML", (message, html) => { try { integratedArms(message, html); } catch (err) { console.warn("Arneyan | integrated arms", err); } });
}

