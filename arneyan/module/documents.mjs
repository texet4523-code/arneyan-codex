import { endHiding, rollHide } from "./stealth.mjs";
import { SPELL_ALIASES } from "./spell-aliases.mjs";
import { areaButton } from "./areas.mjs";
import { isTouchAttack, touchLabel, touchParts, touchApplies, CURES, REVERSED_ONLY, TOUCH_THEN_SAVE, RANGED_TOUCH, thenSaveName, reverseBarred } from "./touch.mjs";
import { ARNEYAN } from "./config.mjs";
import { servantOf, godOf, lostToForsaken, strainedKey, highestSlotLevel, isTurnUndead, annotateAllegiance, itemNamesAlignment } from "./favour.mjs";
import { d20Roll, luckCheck, damageRoll, modeFromEvent, resolveFormula, payBurnedLuck } from "./rolls.mjs";
import { applyHomeMade, homeMadeOf, homeMadeText } from "./wizard.mjs";
import { fillFromPage, slotOffers } from "./wizardkits.mjs";
import { powerAttackOn, markPowerAttack, roundNow } from "./powerattack.mjs";
import { setClassLevel, syncKitFeatures, removeGrants, firstLevelSetup, firstLevelSetupRunning, promptSkill, ancestrySetup, LUCK_FEATS, syncLuckFeats, removeLuckFeat, newLuckRecord, levelChangeRunning } from "./progression.mjs";
import { stampOnCreate, stampOf, tracked } from "./migrate.mjs";
import { usesMax, effectDataFor, applyEffectTo, startConcentration, endConcentration, statusesOf, toggleCondition, immuneTo, fearEitherOr, weaponKey, weaponPickMax, featureLevel, rerollDice, rerollNote, chosenRules, levelText, optionPickMax, optionPicks, doublingUpParts, firearmForGunslinger, endOnAction } from "./effects.mjs";
import { useEquipment, spendAmmo, rechargeAtDawn, putOutData, ammoFor } from "./gear.mjs";
import { attackSituation, firstAgainst, markedFirst, mineOn, targetAC, combatUse, isSubdualWeapon, subdualUpdate, syncSubdual, isReactionFeature, firearmOf } from "./combat.mjs";
import { masterAdvantage } from "./legion.mjs";
import { formulaUsesFor } from "./data/actor-models.mjs";
import { metamagicHtml } from "./metamagic.mjs";
import { combatFor, combatantsOf, confirmRestInFight } from "./fight.mjs";
import { villainNo, villainGate, villainUsed, phasePreUpdate, isSolo as runsSolo, phaseOf } from "./solo.mjs";
import { unset, unsetKey } from "./compat.mjs";
import { startReceipt, noteSpend, spentFlags, attachReceipt, appendSpent, messageOf, useTitle, costText, costHtml, cardWhisper, spendCard, slotCost } from "./usecard.mjs";
export { costText, costHtml, cardWhisper };
import { regenFor, stoppingType } from "./regen.mjs";
import { attacksOf } from "./multiattack.mjs";

/**
 * Growth stops (HB 0.10.146, K402): a spell's power grows with caster level only up to 4 + twice its level (6th for a
 * 1st-level spell, 20th for 8th and 9th). Cantrips grow by their own steps (5th, 11th, 17th). Pure.
 */
export function growthCap(cl, spellLevel) {
  const lvl = Number(spellLevel) || 0, c = Number(cl) || 0;
  return lvl >= 1 ? Math.min(c, 4 + 2 * lvl) : c;
}

/** Versatile's two-handed die: the leading dice one size up (d4 to d6, d6 to d8, d8 to d10, d10 to d12; 2d4 to 2d6). */
export function versatileStep(formula) {
  return String(formula ?? "").replace(/^(\d*)d(4|6|8|10)\b/i, (m, n, d) => `${n}d${{ 4: 6, 6: 8, 8: 10, 10: 12 }[d]}`);
}
import { tidyDescription } from "./text.mjs";
import { shownName } from "./names.mjs";

const { DialogV2 } = foundry.applications.api;
const SYS = "arneyan";
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

/** The user's current targets as actors with names. */
/**
 * Casting Under Threat (the Codex) may apply: a creature with spells of 1st level or higher, hurt on its own turn in a
 * running fight (a readied attack, an Attack of Opportunity or another response to its casting). For the reminder card.
 */
export function castingThreat(actor, combat = globalThis.game?.combat) {
  try {
    const c = combat?.started ? combat.combatant : null;
    if (!c?.actor || !actor || (c.actor !== actor && c.actor.uuid !== actor.uuid)) return false;
    return [...(actor.items ?? [])].some(i => i.type === "spell" && Number(i.system?.level) > 0);
  } catch { return false; }
}

/**
 * Spellburn's cost (HB v0.10.86, S-F1): a flat 2 points from Strength, Dexterity or Constitution for a Metamagic
 * option's base effect; the enhanced effect comes from Wild Surge, not from points. The arguments are kept for older
 * callers and change nothing.
 */
export function spellburnCost(_burns = 0, _enhanced = false) {
  return 2;
}

/** The attributes Spellburn and Overchannel may burn (HB v0.10.86). */
export const BURNABLE = ["str", "dex", "con"];

/**
 * Burned points a long rest gives back (HB v0.10.86): 3 in all, 6 from 6th Sorcerer level (Blood Burn), split as the
 * player chooses; here the most burned score first (ties: Constitution, Dexterity, Strength). `burned` {str, dex, con}.
 * Returns {str, dex, con}: the points back. Pure, for tests.
 */
export function burnRecovery(burned = {}, sorcererLevel = 0) {
  let left = Number(sorcererLevel) >= 6 ? 6 : 3;
  const back = { str: 0, dex: 0, con: 0 };
  const have = { str: Math.max(0, Number(burned.str) || 0), dex: Math.max(0, Number(burned.dex) || 0), con: Math.max(0, Number(burned.con) || 0) };
  while (left > 0) {
    const k = ["con", "dex", "str"].filter(x => have[x] > 0).sort((a, b) => have[b] - have[a])[0];
    if (!k) break;
    have[k]--; back[k]++; left--;
  }
  return back;
}

export function targetActors() {
  return Array.from(game.user.targets ?? []).map(t => t.actor ? { token: t, actor: t.actor, name: t.name ?? t.actor.name } : null).filter(Boolean);
}

/** Targets with their Allegiance (books v0.10.19: anything that names an alignment goes by it). */
export function allegianceTargets(list = targetActors()) {
  return list.map(t => ({ name: t.name, allegiance: t.actor?.system?.allegiance?.value || "Unaligned" }));
}

/** A card line giving the targets' Allegiance, for spells and features that name an alignment. */
function allegianceLine(item) {
  if (!itemNamesAlignment(item)) return "";
  const targets = allegianceTargets();
  if (!targets.length) return "";
  return `<p class="arn-card-meta arn-allegiance-notes" data-tooltip="Anything that names an alignment affects only creatures with that Allegiance; Unaligned mortals don't register."><i class="fa-solid fa-scale-balanced"></i> Allegiance: ${targets.map(t => `${esc(t.name)}, ${esc(t.allegiance)}`).join("; ")}</p>`;
}

/** Merge several advantage sources into a mode and an explanation. */
function advFrom(event, ...sources) {
  const values = sources.flatMap(s => s?.values ?? []);
  const uniq = xs => [...new Set(xs)];
  const why = { adv: uniq(sources.flatMap(s => s?.adv ?? [])), dis: uniq(sources.flatMap(s => s?.dis ?? [])) };
  // Always applied, even by hand: a source marked `keep` (Extra Attack's later attacks); a whole roll
  // marked `auto` (no card buttons, or used at once).
  const keepSrc = sources.filter(s => s?.keep);
  why.kept = keepSrc.flatMap(s => [...(s.adv ?? []), ...(s.dis ?? [])]);
  const auto = sources.some(s => s?.auto);
  if (auto) why.auto = true;  // everything on it was rolled: the card says so plainly
  if (event?.shiftKey) why.adv.push("Shift-click");
  if (event?.ctrlKey || event?.metaKey) why.dis.push("Ctrl-click");
  return { mode: modeFromEvent(event, values, { auto, keep: keepSrc.flatMap(s => s.values ?? []) }), why };
}
/** A roll whose Advantage and Disadvantage are worked out by themselves even by hand (see advFrom). */
const AUTO = { values: [], adv: [], dis: [], auto: true };

const NONE = { values: [], adv: [], dis: [] };

/** Options a feature brings forward (books v0.10.56 Paths): the item, the option, and the features that unlock it early. */
const EARLY_OPTIONS = { "Command (Charisma)": { Embolden: ["Steadfast Courage"], Demoralise: ["Wall-Forged Dread"] } };

/** Does a spell's components line ("V, S, M (a pearl)") include a somatic component? */
export function hasSomatic(components) {
  return /(^|[\s,(])S($|[\s,)])/.test(String(components ?? "").replace(/\([^)]*\)/g, ""));
}

/** Spells whose dice grow against a creature below its maximum HP: the name, the die it rolls, the die it becomes. */
export const WOUNDED_DICE = { "Toll the Dead": ["d4", "d6"] };

/** Is this creature below its maximum HP? */
const isWounded = actor => {
  const hp = actor?.system?.attributes?.hp;
  const max = Number(hp?.effectiveMax ?? hp?.max) || 0;
  return max > 0 && (Number(hp?.value) || 0) < max;
};

/**
 * The formula and note for a spell with bigger dice against the wounded, for these targets (`hits`: actor uuids, or
 * the user's targets): { formula, note }, or null when the spell has none or nobody is targeted.
 */
export function woundedDiceFor(item, hits = null) {
  const pair = WOUNDED_DICE[item?.name] ?? (item?.flags?.arneyan?.woundedDice ?? null);
  if (!pair || !item?.system?.damage) return null;
  const [from, to] = pair;
  const actors = (Array.isArray(hits) && hits.length ? hits.map(h => globalThis.fromUuidSync?.(typeof h === "string" ? h : h?.uuid)) : [...(globalThis.game?.user?.targets ?? [])].map(t => t.actor)).filter(Boolean);
  if (!actors.length) return { formula: null, note: `${item.name}: ${to} instead of ${from} against a creature below its maximum HP (target it first and it's done for you).` };
  const hurt = actors.filter(isWounded);
  const swap = String(item.system.damage).replace(new RegExp(`(?<![A-Za-z])${from}(?!\\d)`, "g"), to);
  if (hurt.length === actors.length) return { formula: swap, note: `${item.name}: ${to}s, as ${actors.length > 1 ? "every target is" : `${actors[0].name} is`} below its maximum HP.` };
  if (!hurt.length) return { formula: null, note: "" };
  return { formula: null, note: `${item.name}: ${hurt.map(a => a.name).join(", ")} ${hurt.length > 1 ? "are" : "is"} below maximum HP and take${hurt.length > 1 ? "" : "s"} ${to}s: roll again with only ${hurt.length > 1 ? "them" : "it"} targeted.` };
}

/**
 * A number that grows with level: a level table ("4:1, 9:2, 13:3": +1 from 4th, +2 from 9th...; 0 below the first
 * step), or a number or formula (@cl is the feature's class level).
 */
export function byLevel(spec, level, data = {}) {
  const s = String(spec ?? "").trim();
  if (!s) return 0;
  if (/^\d+\s*:/.test(s)) {
    let out = 0;
    for (const [, at, v] of s.matchAll(/(\d+)\s*:\s*(-?\d+)/g)) if (level >= Number(at)) out = Number(v);
    return out;
  }
  // Bracketed, so a sum with no dice works out to one number ("10 + 3 + 2" is 15).
  const v = Number(resolveFormula(`(${s})`, { ...data, cl: level }));
  return Number.isFinite(v) ? v : 0;
}

/** Battle Caster's Broader Study (9th): after a spell of 1st level or higher, Arcane Cascade goes on the Spellblade. */
async function battleCasterCascade(actor) {
  const lvl = Number(actor.items.find(i => i.type === "class" && /^spellblade/i.test(i.name))?.system?.levels) || 0;
  if (lvl < 9 || !actor.items.some(i => i.name === "Broader Study")) return;
  const ac = actor.items.find(i => ["ability", "feat"].includes(i.type) && i.name === "Arcane Cascade");
  const idx = (ac?.system?.applies ?? []).findIndex(e => (e.name || ac.name) === "Arcane Cascade");
  if (idx < 0 || cascadeJustOn(actor)) return;
  const { applyItemEffect } = await import("./chat.mjs");
  await applyItemEffect(ac, idx, featureLevel(actor, ac), [actor]);
}

/** Arcane Cascade put on in the last few seconds (a Levelled Spellstrike casts and hits at once: once, not twice). */
export function cascadeJustOn(actor) {
  const now = Date.now();
  return [...(actor?.effects ?? [])].some(e => e.name === "Arcane Cascade" && now - (Number(e._stats?.createdTime) || 0) < 15000);
}

/** Is this creature a Pact of the Chain servant whose Warlock has Pack Hunter (7th)? */
export function packHunter(actor) {
  const info = actor?.flags?.[SYS]?.summoned;
  if (!info?.casterUuid) return false;
  let caster = null;
  try { caster = fromUuidSync(info.casterUuid); } catch { caster = null; }
  return !!caster?.items?.some?.(i => i.type === "ability" && i.name === "Pack Hunter") && caster?.getFlag?.(SYS, "summon")?.chain === true;
}

/**
 * The attribute an ancestry trait's Ancestry Save DC uses: the one its text names ("Ancestry Save DC, Strength"), else
 * Strength for a grapple, knockdown or shove and Constitution otherwise (breath, poison, bite: Character Creation).
 */
export function ancestryAbility(item) {
  const t = String(item?.system?.description ?? item?.description ?? "").replace(/<[^>]+>/g, " ");
  const m = t.match(/Ancestry Save DC,?\s*(Strength|Dexterity|Constitution|Intelligence|Wisdom|Charisma)/i);
  if (m) return { strength: "str", dexterity: "dex", constitution: "con", intelligence: "int", wisdom: "wis", charisma: "cha" }[m[1].toLowerCase()];
  return /\b(grapple|grappl|knock(?:ed)? ?down|prone|shove|push)/i.test(t) ? "str" : "con";
}

/** Does this weapon suit an attacks activity's `weapons` ("" any, "melee", "ranged", or an ammunition type)? */
export function weaponFits(w, want) {
  const k = String(want ?? "").toLowerCase();
  if (!k) return true;
  if (k === "unarmed") return /^(unarmed strike|fist)$/i.test(w._source?.name ?? w.name);
  if (k === "melee") return !w.system.ranged;
  if (k === "ranged") return !!w.system.ranged;
  return String(w.system.ammoType ?? "").toLowerCase() === k;
}

/** Damage terms with a feature's bonus added: where a rule from `noStack` already adds a bonus, the higher counts. */
export function featureBonusTerms(terms, notes, bonus) {
  const value = Number(bonus?.value) || 0;
  if (!value) return { terms, notes };
  const clash = bonus.noStack ? terms.filter(t => t.label === bonus.noStack && /^\s*\+?\s*-?\d+\s*$/.test(String(t.value))) : [];
  const theirs = clash.reduce((t, x) => t + Number(String(x.value).replace(/\s|\+/g, "")), 0);
  if (clash.length && theirs >= value) return { terms, notes: [...notes, `${bonus.label}: +${value} does not stack with ${bonus.noStack} (+${theirs}); the higher counts`] };
  const kept = terms.filter(t => !clash.includes(t));
  const out = [...notes];
  if (bonus.noStack) out.push(`${bonus.label}: does not stack with ${bonus.noStack}; use the higher`);
  return { terms: [...kept, { label: bonus.label, value: `+${value}` }], notes: out };
}

/** Weapon resistances: which weapons each trait word covers (physical damage only). */
export const WEAPON_TRAITS = {
  "weapons": "weapons", "non-magical": "non-magical weapons",
  "non-silvered": "non-magical, non-silvered weapons", "non-adamantine": "non-magical, non-adamantine weapons",
  // One type only (a Shifter's Beasthide, books v0.10.38): "non-magical-slashing 5".
  "non-magical-bludgeoning": "non-magical bludgeoning", "non-magical-piercing": "non-magical piercing", "non-magical-slashing": "non-magical slashing"
};
export function weaponTrait(word, type, weapon) {
  if (!weapon || !["slashing", "piercing", "bludgeoning"].includes(type)) return false;
  if (word === "weapons") return true;
  // "sure": a weapon whose wielder ignores physical Resistance (Iron Sinews, 15th) counts as magic here too.
  if (weapon === "magic" || weapon === "sure") return false;
  if (word === "non-magical") return true;
  const one = /^non-magical-(slashing|piercing|bludgeoning)$/.exec(word);
  if (one) return one[1] === type;
  if (word === "non-silvered") return weapon !== "silver";
  if (word === "non-adamantine") return weapon !== "adamantine";
  return false;
}

/** Does this item still need its attribute picked (several options, none chosen yet)? */
export function needsAbilityChoice(item) {
  const c = item?.system?.abilityChoice;
  return (c?.options?.length ?? 0) > 1 && !c.options.includes(c.value);
}

/** Ask which attribute an item's bonus goes to, and store it (system.abilityChoice.value). */
export async function promptAbilityChoice(item) {
  const c = item?.system?.abilityChoice;
  if (!item?.isOwner || !(c?.options?.length > 1)) return null;
  const amount = (item.system.rules ?? []).find(r => /^ability\./.test(r.key) && !r.when)?.value;
  const content = `<p>${esc(item.name)}${item.actor?.name ? ` (${esc(item.actor.name)})` : ""}: ${amount ? `+${esc(String(amount).replace(/^\+/, ""))} to ` : ""}which attribute?</p>
    <div class="arn-acts">${c.options.map((o, i) => `<label class="arn-act"><input type="radio" name="pick" value="${esc(o)}" ${i === 0 ? "checked" : ""}> <strong>${esc(ARNEYAN.abilities[o] ?? o)}</strong></label>`).join("")}</div>`;
  const pick = await DialogV2.wait({ window: { title: item.name, icon: "fa-solid fa-dumbbell" }, classes: ["arneyan"], position: { width: 360 }, content,
    buttons: [{ action: "ok", label: "Choose", default: true, callback: (ev, btn) => btn.form.querySelector("input[name=pick]:checked")?.value ?? "" },
      { action: "later", label: "Later" }], rejectClose: false }).catch(() => null);
  // Later or closed: nothing stored, no bonus yet; the sheet shows "Choose attribute" on the item.
  if (!c.options.includes(pick)) return null;
  await item.update({ "system.abilityChoice.value": pick });
  return pick;
}

/**
 * Starting Scores (Codex v0.10.0): when a character is created no score can go above 18, even after ancestry bonuses
 * and feats; a creation feat's points over 18 move to another attribute. Returns { from, amount } when this item's
 * attribute bonus takes a score past 18 on a 1st-level (or newer) character and hasn't been moved yet, else null.
 */
export function creationOverflow(item) {
  const actor = item?.parent;
  if (item?.type !== "feat" || !actor || actor.type !== "character" || (Number(actor.system?.level) || 0) > 1 || item.system?.abilityChoice?.moved) return null;
  const rule = chosenRules(item.system).find(r => /^ability\.\w+$/.test(String(r?.key ?? "")) && !r.when && Number(r.value) > 0);
  if (!rule) return null;
  const from = rule.key.split(".")[1];
  const a = actor.system.abilities?.[from];
  const total = Number(a?.total ?? a?.value) || 0;
  return total > 18 ? { from, amount: Number(rule.value) } : null;
}

/** Ask where a creation feat's points over 18 go (the next best attribute under 18 by default), and store it. */
export async function promptCreationOverflow(item) {
  const over = creationOverflow(item);
  if (!over || !item.isOwner) return null;
  const ab = item.parent.system.abilities;
  const keys = Object.keys(ARNEYAN.abilities).filter(k => k !== over.from && (Number(ab[k]?.total ?? ab[k]?.value) || 0) < 18);
  if (!keys.length) { ui.notifications.warn(`${item.name}: every attribute is at 18, so its bonus is lost (no score above 18 at creation).`); return null; }
  keys.sort((x, y) => (Number(ab[y]?.total ?? ab[y]?.value) || 0) - (Number(ab[x]?.total ?? ab[x]?.value) || 0));
  const name = k => ARNEYAN.abilities[k] ?? k;
  const content = `<p>${esc(item.name)}'s +${over.amount} would take ${esc(name(over.from))} past 18. When a character is created no score can go above 18, so the point goes to another attribute instead (that one also stops at 18).</p>
    <div class="form-group"><label>Move it to</label><select name="to">${keys.map(k => `<option value="${k}">${esc(name(k))} ${Number(ab[k]?.total ?? ab[k]?.value) || 0}</option>`).join("")}</select></div>`;
  const to = await DialogV2.wait({ window: { title: `${item.parent.name}: no score above 18`, icon: "fa-solid fa-arrows-left-right" }, classes: ["arneyan"], position: { width: 400 }, content,
    buttons: [{ action: "ok", label: "Move", default: true, callback: (ev, btn) => btn.form.elements.to.value }, { action: "later", label: "Later" }], rejectClose: false }).catch(() => null);
  if (!keys.includes(to)) return null;
  // Another feat may have moved its point while this was open (two creation feats on one attribute): check again.
  if (!creationOverflow(item)) return null;
  await item.update({ "system.abilityChoice.moved": to });
  return to;
}

/** Does this item still need its weapon picked (Weapon Specialisation with none chosen yet)? */
export function needsWeaponChoice(item) {
  const c = item?.system?.weaponChoice;
  return !!String(c?.max ?? "").trim() && !(c.value ?? []).some(v => String(v ?? "").trim());
}

/**
 * The weapons a pick offers: the character's own, then the Catalogue's (the equipment compendium's weapons) not
 * already among them. Names as they're stored, so the sheet and the prompt show the same list.
 */
export async function weaponOptions(actor) {
  const own = [...new Set((actor?.items ?? []).filter(i => i.type === "weapon").map(i => i.name))].sort((a, b) => a.localeCompare(b));
  let catalogue = [];
  try {
    const pack = game.packs?.get(`${SYS}.equipment`);
    const index = pack ? await pack.getIndex({ fields: ["type"] }) : [];
    catalogue = [...new Set([...index].filter(e => e.type === "weapon").map(e => e.name))].sort((a, b) => a.localeCompare(b));
  } catch (err) { console.warn("Arneyan | Catalogue weapons", err); }
  const mine = new Set(own.map(weaponKey));
  return { own, catalogue: catalogue.filter(n => !mine.has(weaponKey(n))) };
}

/** The <option>s of a weapon pick, the character's weapons first. `selected`: the name to mark. */
export function weaponOptionsHtml({ own = [], catalogue = [] }, selected = "") {
  const opt = n => `<option value="${esc(n)}"${n === selected ? " selected" : ""}>${esc(n)}</option>`;
  // A pick that's on neither list (a weapon since sold, a homebrew name) still shows as picked.
  const other = selected && !own.includes(selected) && !catalogue.includes(selected) ? `<optgroup label="Picked">${opt(selected)}</optgroup>` : "";
  return other + (own.length ? `<optgroup label="Your weapons">${own.map(opt).join("")}</optgroup>` : "")
    + (catalogue.length ? `<optgroup label="Catalogue">${catalogue.map(opt).join("")}</optgroup>` : "");
}

/**
 * Ask which weapon an item's weapon rules are for (Weapon Specialisation), and store it (system.weaponChoice.value).
 * From 13th level a Fighter may pick a second one: the prompt offers as many as are still free.
 */
export async function promptWeaponChoice(item) {
  const c = item?.system?.weaponChoice;
  if (!item?.isOwner || !String(c?.max ?? "").trim()) return null;
  const actor = item.actor ?? null;
  const max = weaponPickMax(item.system, featureLevel(actor, item));
  const have = (c.value ?? []).map(v => String(v ?? "").trim()).filter(Boolean);
  const free = Math.max(0, max - have.length);
  if (!free) return null;
  const options = await weaponOptions(actor);
  const selects = Array.from({ length: free }, (_, i) => `<label class="arn-act"><select name="pick${i}"><option value="">${i ? "None yet" : "Choose a weapon"}</option>${weaponOptionsHtml(options)}</select></label>`).join("");
  const content = `<p>${esc(item.name)}${actor?.name ? ` (${esc(actor.name)})` : ""}: which weapon${free > 1 ? "s" : ""}?${have.length ? ` Already picked: ${esc(have.join(", "))}.` : ""}</p>
    <div class="arn-acts">${selects}</div>`;
  const picked = await DialogV2.wait({ window: { title: item.name, icon: "fa-solid fa-khanda" }, classes: ["arneyan"], position: { width: 380 }, content,
    buttons: [{ action: "ok", label: "Choose", default: true, callback: (ev, btn) => [...btn.form.querySelectorAll("select[name^=pick]")].map(s => s.value).filter(Boolean) },
      { action: "later", label: "Later" }], rejectClose: false }).catch(() => null);
  // Later or closed: nothing stored; the rules stay reminders and the sheet shows "Choose weapon" on the item.
  if (!Array.isArray(picked) || !picked.length) return null;
  const value = [...new Set([...have, ...picked])].slice(0, max);
  await item.update({ "system.weaponChoice.value": value });
  return value;
}

/**
 * The level an option opens at, read from its text: a Path gift's "Path of the Fey, 8th level (1 Favour)", an
 * invocation's "(Shapes, from 6th level)", an arrow's "9th tier (2 of the pool)". 1 when it names none. Pure.
 */
export function optionMinLevel(o) {
  const t = String(o?.text ?? "");
  const m = t.match(/^Path of [^,]+,\s*(\d+)(?:st|nd|rd|th) level/i) ?? t.match(/\bfrom (\d+)(?:st|nd|rd|th) level\)\s*$/i) ?? t.match(/^(\d+)(?:st|nd|rd|th) tier\b/i);
  return m ? Number(m[1]) : 1;
}

/** May this option be picked at this level? Blade invocations ("(Blade, ...)") need the Pact of the Blade, except "any Pact". Pure. */
export function optionOpen(o, level, { blade = true, invocation = false } = {}) {
  if (optionMinLevel(o) > (Number(level) || 1)) return false;
  if (invocation && !blade) {
    const cat = String(o?.text ?? "").match(/\(([^()]*)\)\s*$/)?.[1] ?? "";
    if (/^Blade\b/i.test(cat) && !/any Pact/i.test(cat)) return false;
  }
  return true;
}

/**
 * A Warlock's 1st-level invocations are the two its Pact gives (HB, Pacts): the Chain's Living Shield and Shared
 * Senses, the Sculptor's two Marks, the Blade's two Blade invocations. Which options those are. Pure.
 */
export function pactFreeInvocations(options, pact) {
  const cat = o => String(o?.text ?? "").match(/\(([^()]*)\)\s*$/)?.[1] ?? "";
  if (pact === "Chain") return options.filter(o => ["Living Shield", "Shared Senses"].includes(o.name));
  if (pact === "Sculptor") return options.filter(o => /^Marks\b/i.test(cat(o)));
  if (pact === "Blade") return options.filter(o => /^Blade\b/i.test(cat(o)));
  return options;
}

/** The Pact a character has: "Chain", "Sculptor" or "Blade" (a kit, or the class Warlock (Pact of the Blade)), else "". */
export function pactOf(actor) {
  const items = [...(actor?.items ?? [])];
  const kit = items.find(i => i.type === "kit" && /^pact of the (chain|sculptor|blade)\b/i.test(i.name));
  if (kit) { const w = kit.name.match(/^pact of the (\w+)/i)[1].toLowerCase(); return w[0].toUpperCase() + w.slice(1); }
  return items.some(i => i.type === "class" && /pact of the blade/i.test(i.name)) ? "Blade" : "";
}

/** A spell's own Natural 20 line (HB v0.10.135: Bestow Curse, Flense, Imprisonment, Temporal Stasis), or "". Pure. */
export function spellNat20(item) {
  const t = String(item?.system?.description ?? "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
  const m = t.match(/\bOn a natural 20\b,?\s*([^.]+\.)/i) ?? t.match(/\bNatural 20\s*:\s*([^.]+\.)/i);
  return m ? m[1].replace(/\s+([.,;:])/g, "$1").trim() : "";
}

/** An item whose options of the player's choice (Elemental Mastery, Eldritch Invocations) have room for a pick. */
export function needsOptionChoice(item) {
  const c = item?.system?.optionChoice;
  if (!(c?.options?.length)) return false;
  const level = featureLevel(item.actor ?? null, item);
  const max = optionPickMax(item.system, level);
  const open = c.options.filter(o => optionMinLevel(o) <= (Number(level) || 1)).length;
  return optionPicks(item.system).length < Math.min(max, open);
}

/** Ask which options an item's choice takes (ticked up to the number allowed at this level), and store them. */
const optionDialogs = new Set();
export async function promptOptionChoice(item) {
  const c = item?.system?.optionChoice;
  if (!item?.isOwner || !(c?.options?.length)) return null;
  // One question per item at a time (a level up and the item's arrival can both ask).
  if (optionDialogs.has(item.uuid)) return null;
  optionDialogs.add(item.uuid);
  try {
    return await askOptions(item, c);
  } finally {
    optionDialogs.delete(item.uuid);
  }
}
async function askOptions(item, c) {
  const actor = item.actor ?? null;
  // The Warlock's Path gifts (HB v0.10.86): only your Path's, read from your patron kit, and none chosen for you.
  const pathGifts = item.name === "Path, Patron and Pact";
  if (pathGifts) {
    const { pactPath, PACT_PATHS } = await import("./summons.mjs");
    const path = PACT_PATHS[pactPath((actor?.items ?? []).filter(i => i.type === "kit").map(i => i.name))]?.label;
    if (path) c = { ...c, options: c.options.filter(o => String(o.text ?? "").startsWith(`${path},`)) };
  }
  const level = featureLevel(actor, item);
  const have = new Set(optionPicks(item.system));
  // Only what this level opens (a Path gift's "8th level", an invocation's "from 9th level", an arrow's "9th tier"), and
  // Blade invocations only with the Pact of the Blade (Life Drinker with any Pact). A pick already made stays listed.
  const kitNames = (actor?.items ?? []).filter(i => i.type === "kit").map(i => i.name);
  const blade = kitNames.some(n => /^pact of the blade\b/i.test(n)) || (actor?.items ?? []).some(i => i.type === "class" && /pact of the blade/i.test(i.name));
  c = { ...c, options: c.options.filter(o => have.has(o.name) || optionOpen(o, level, { blade, invocation: item.name === "Eldritch Invocations" })) };
  // At 1st level a Warlock's two invocations are its Pact's (its own pick comes at 2nd).
  const firstLevel = item.name === "Eldritch Invocations" && (Number(level) || 1) < 2 && actor?.items?.some?.(i => i.type === "class" && /^warlock\b/i.test(i.name));
  const pact = firstLevel ? pactOf(actor) : "";
  if (firstLevel && !pact) {
    ui.notifications.info(`${actor.name}: take your Pact first (drag a "Pact of the ..." kit from the Kits compendium onto the sheet), then choose the two invocations it gives.`);
    return null;
  }
  if (pact) {
    const free = pactFreeInvocations(c.options, pact);
    c = { ...c, options: c.options.filter(o => have.has(o.name) || free.includes(o)) };
  }
  const max = Math.min(optionPickMax(item.system, level), c.options.length);
  const label = c.label || "option";
  const text = o => String(o?.text ?? "");
  const pickNote = item.name === "Eldritch Invocations" && Number(c.extra) > 0 && !pact ? `<p>Pact pick: one of these is your Pact's extra invocation (${pactOf(actor) === "Sculptor" ? "a Mark" : "a Blade invocation"}).</p>` : "";
  const pactNote = pact ? `<p>At 1st level, pick the two your Pact of the ${esc(pact)} gives${pact === "Chain" ? "" : pact === "Sculptor" ? " (two Marks)" : " (any two Blade invocations)"}; your own pick comes at 2nd level.</p>` : "";
  const content = `${pactNote}${pickNote}<p>${esc(item.name)}${actor?.name ? ` (${esc(actor.name)})` : ""}: choose ${max === 1 ? `one ${esc(label.toLowerCase())}` : `up to ${max} (${esc(label.toLowerCase())}s)`}.</p>
    <div class="arn-acts">${c.options.map((o, i) => `<label class="arn-act"><input type="${max === 1 ? "radio" : "checkbox"}" name="pick" value="${esc(o.name)}" ${have.has(o.name) || (max === 1 && !have.size && i === 0 && !pathGifts) ? "checked" : ""}> <strong>${esc(o.name)}</strong>${text(o) ? `<br><small>${esc(text(o))}</small>` : ""}</label>`).join("")}</div>`;
  const picked = await DialogV2.wait({ window: { title: item.name, icon: "fa-solid fa-list-check" }, classes: ["arneyan"], position: { width: 460 }, content,
    buttons: [{ action: "ok", label: "Choose", default: true, callback: (ev, btn) => [...btn.form.querySelectorAll("input[name=pick]:checked")].map(i => i.value) },
      { action: "later", label: "Later" }], rejectClose: false }).catch(() => null);
  if (!Array.isArray(picked) || !picked.length) return null;
  if (picked.length > max) {
    ui.notifications.warn(`${item.name}: choose at most ${max}.`);
    return askOptions(item, c);
  }
  await item.update({ "system.optionChoice.value": picked });
  return picked;
}

/** Slots a skill takes: one, two for a Master, none for a Knack (an ancestry's chosen skill). */
const skillCost = tier => (tier === "master" ? 2 : tier === "knack" ? 0 : 1);

/**
 * Skills (NWP): a new skill costs one slot, a Master one more. Over the limit a player is stopped; the GM is asked, and
 * an extra slot the GM allows is kept (system.nwpBonus) so later level-ups count it.
 */
export async function skillSlotOk(actor, cost, what, user) {
  const nwp = actor?.system?.nwp;
  if (!nwp || actor.type !== "character" || user?.id !== game.user.id) return true;
  if (nwp.used + cost <= nwp.max) return true;
  const short = nwp.used + cost - nwp.max;
  const msg = `${actor.name} has ${nwp.used} of ${nwp.max} Skill (NWP) slots used. ${what}: ${cost} more needed.`;
  if (!game.user.isGM) { ui.notifications.warn(`${msg} Ask the GM for an extra slot.`); return false; }
  const ok = await DialogV2.confirm({ window: { title: "Skill slots" }, content: `<p>${esc(msg)}</p><p>Add it anyway? ${esc(actor.name)} keeps ${short === 1 ? "an extra slot" : `${short} extra slots`} for it, which later level-ups count.</p>`, rejectClose: false });
  if (!ok) return false;
  await actor.update({ "system.nwpBonus": (actor._source?.system?.nwpBonus ?? actor.system.nwpBonus ?? 0) + short });
  return true;
}

/**
 * New skills arriving on a character together (one createEmbeddedDocuments call): which are already known (on the
 * character or earlier in the batch), and which fit in the free slots in order. Pure, for the operation and tests.
 */
export function planSkills(actor, skills) {
  const known = new Set((actor.items ?? []).filter(i => i.type === "skill").map(i => i.name));
  const nwp = actor.system?.nwp ?? { used: 0, max: Infinity };
  const dupes = [], fit = [], over = [];
  let used = nwp.used;
  for (const d of skills) {
    if (known.has(d.name)) { dupes.push(d); continue; }
    known.add(d.name);
    const c = skillCost(d.system?.tier);
    if (used + c <= nwp.max) { fit.push(d); used += c; }
    else over.push(d);
  }
  return { dupes, fit, over, cost: [...fit, ...over].reduce((t, d) => t + skillCost(d.system?.tier), 0) };
}

/**
 * Current HP can never be above maximum HP (Kieran, 25 Oct 2026). A change that sets current HP is held to the
 * maximum: the derived maximum now, moved by however much the change alters the stored maximum. (Lowering the
 * maximum by an effect or item brings current HP down after the fact: combat.mjs checkHpMax.)
 */
export function capHpChange(actor, changes) {
  if (!["character", "npc"].includes(actor?.type)) return;
  const val = foundry.utils.getProperty(changes, "system.attributes.hp.value");
  const newStored = foundry.utils.getProperty(changes, "system.attributes.hp.max");
  const hp = actor.system?.attributes?.hp;
  if (!hp) return;
  if (val === undefined && newStored === undefined) return;
  const derived = hp.effectiveMax ?? hp.max;
  if (!Number.isFinite(derived)) return;
  const oldStored = Number(actor._source?.system?.attributes?.hp?.max ?? hp.max) || 0;
  // Anything besides current HP in the change (a new stored maximum, a level, a score) can move the maximum: work it
  // out on a copy with the change applied, so halving (Debilitated) and per-level bonuses count.
  const onlyValue = Object.keys(changes.system ?? {}).length === 1 && Object.keys(changes.system?.attributes ?? {}).length === 1
    && Object.keys(changes.system?.attributes?.hp ?? {}).every(k => k === "value" || k === "temp") && Object.keys(changes).every(k => k === "system" || k === "_id");
  let max = derived;
  if (!onlyValue) {
    let copy = null;
    try { copy = typeof actor.clone === "function" ? actor.clone(foundry.utils.deepClone(changes)) : null; } catch { copy = null; }
    const m = copy?.system?.attributes?.hp;
    max = Number.isFinite(m?.effectiveMax ?? m?.max) ? (m.effectiveMax ?? m.max)
      : newStored !== undefined && Number.isFinite(Number(newStored)) ? Math.max(1, derived + (Number(newStored) - oldStored)) : derived;
  }
  if (val !== undefined) {
    if (Number.isFinite(Number(val)) && Number(val) > max) foundry.utils.setProperty(changes, "system.attributes.hp.value", max);
  } else if (newStored !== undefined && Number(hp.value) > max) {
    foundry.utils.setProperty(changes, "system.attributes.hp.value", max);
  }
}

/**
 * Deadly Shot (the Gunslinger, HB 0.10.106): from 9th, a firearm critical hit explodes every damage die once, whatever it
 * rolled, and the new dice explode as normal. The weapon's own dice again, exploding ("2d6x"), or "" when it doesn't apply.
 */
export function deadlyShotDice(actor, item, formula) {
  if (actor?.type !== "character" || !firearmForGunslinger(item)) return "";
  if (!(actor.items ?? []).some(i => i.type === "ability" && i.name === "Deadly Shot")) return "";
  const cl = Number((actor.items ?? []).find(i => i.type === "class" && i.name === "Gunslinger")?.system?.levels) || 0;
  if (cl < 9) return "";
  const dice = [...String(formula ?? "").matchAll(/(\d*)d(\d+)/gi)].map(m => `${m[1] || 1}d${m[2]}x`);
  return dice.join(" + ");
}

/** What made a concentration check harder (a damage card's or button's "disrupt"): Nalwood, Spellbreaker. Pure. */
// What disrupts a concentration check (the prompt and the save's Disadvantage reason): only the books' names; anything
// else (an old card's "1" or true, a stray socket value) reads as Nalwood.
export const DISRUPTS = ["Nalwood", "Spellbreaker"];
export function disruptName(d) { return DISRUPTS.includes(d) ? d : "Nalwood"; }
/** Its line on the roll. Pure. */
export function disruptLabel(d) { const n = disruptName(d); return n === "Nalwood" ? "Nalwood disrupts the Weave" : n === "Spellbreaker" ? "Spellbreaker: a Spellstrike hit" : n; }

export class ArneyanActor extends Actor {
  async _preCreate(data, options, user) {
    if ((await super._preCreate(data, options, user)) === false) return false;
    // A pregen or monster from the system's compendiums: its items are as shipped, so they start fingerprinted
    // (migrate.mjs). A duplicated or imported character keeps whatever its items had.
    // The world update's backups don't travel with a duplicated or imported character.
    // (Embedded items merge by id, so the key has to be deleted, not just left out.)
    const backed = (this._source.items ?? []).filter(i => i.flags?.arneyan?.before);
    if (backed.length) this.updateSource({ items: backed.map(i => ({ _id: i._id, flags: { arneyan: { ...unsetKey("before") } } })) });
    const from = this._source?._stats?.compendiumSource ?? "";
    if (typeof from !== "string" || !from.startsWith("Compendium.arneyan.") || this._source?._stats?.duplicateSource) return;
    let changed = false;
    const items = (this._source.items ?? []).map(i => {
      if (i.flags?.arneyan?.synced || !tracked(i)) return i;
      const st = stampOf(i.type, i.system);
      if (!st) return i;
      changed = true;
      return foundry.utils.mergeObject(i, { flags: { arneyan: { synced: st } } }, { inplace: false });
    });
    if (changed) this.updateSource({ items });
  }


  /** A monster's "½" or "¼" no longer applies once the GM types a new Level. */
  async _preUpdate(changes, options, user) {
    if ((await super._preUpdate(changes, options, user)) === false) return false;
    options.arneyanPrevHp ??= {};
    options.arneyanPrevHp[this.id] = this.system.attributes?.hp?.value;
    options.arneyanPrevTemp ??= {};
    options.arneyanPrevTemp[this.id] = this.system.attributes?.hp?.temp ?? 0;
    options.arneyanPrevSubdual ??= {};
    options.arneyanPrevSubdual[this.id] = Number(this.flags?.[SYS]?.subdual ?? 0) || 0;
    const lvl = foundry.utils.getProperty(changes, "system.level");
    if (this.type === "npc" && lvl !== undefined && lvl !== this.system.level && foundry.utils.getProperty(changes, "system.details.levelText") === undefined) {
      foundry.utils.setProperty(changes, "system.details.levelText", "");
    }
    // A minion (R-F26): ticked, current and maximum HP are 1; unticked, the HP it had before comes back.
    const minion = foundry.utils.getProperty(changes, "system.attributes.minion");
    if (this.type === "npc" && minion !== undefined && !!minion !== !!this.system.attributes?.minion) {
      if (minion) {
        foundry.utils.setProperty(changes, `flags.${SYS}.minionHp`, this.system.attributes.hp.value);
        foundry.utils.setProperty(changes, "system.attributes.hp.value", 1);
      } else {
        const back = Number(this.flags?.[SYS]?.minionHp);
        foundry.utils.setProperty(changes, "system.attributes.hp.value", Number.isFinite(back) && back > 0 ? back : this.system.attributes.hp.fullMax ?? 1);
      }
    }
    // A solo run as one (M&T v0.10.75): at 0 HP its next phase starts at full HP, or it holds at 1 for the round.
    phasePreUpdate(this, changes, options);
    // Current HP never goes above the maximum (Kieran, 25 Oct 2026), the maximum as this change leaves it.
    capHpChange(this, changes);
  }

  _onUpdate(changed, options, userId) {
    super._onUpdate(changed, options, userId);
    // Non-lethal damage: knocked out at current HP, awake again below it (combat.mjs).
    if (userId === game.user.id && (foundry.utils.hasProperty(changed, "flags.arneyan.subdual") || foundry.utils.hasProperty(changed, "system.attributes.hp.value"))) {
      syncSubdual(this).catch(err => console.warn("Arneyan | subdual", err));
    }
    if (userId !== game.user.id || options.arneyanDowned) return;
    if (foundry.utils.hasProperty(changed, "system.attributes.hp.value") || foundry.utils.hasProperty(changed, "system.attributes.hp.max")) {
      this._syncDowned(options.arneyanPrevHp?.[this.id]).catch(err => console.warn("Arneyan | downed", err));
    }
  }

  getRollData() {
    return this.system.getRollData?.() ?? super.getRollData();
  }

  /** The rule set worked out during data preparation. */
  get mods() {
    return this.system.mods;
  }

  /**
   * Switching a status off removes every effect that carries it, including ones a spell created
   * (core only looks for its own fixed-id effect), so the token HUD and the sheet always agree.
   */
  async toggleStatusEffect(statusId, options = {}) {
    const existing = this.effects.filter(e => e.statuses?.has?.(statusId));
    if (existing.length && options.active !== true) {
      await this.deleteEmbeddedDocuments("ActiveEffect", existing.map(e => e.id));
      return false;
    }
    if (existing.length && options.active === true) return true;
    // Switching one on from the token HUD respects immunity too (a solo that Shook it off, a Knight's Inspire against
    // Frightened), as the sheet and chat buttons already do (effects.mjs toggleCondition).
    if (!existing.length && options.active !== false && immuneTo(this, statusId)) {
      globalThis.ui?.notifications?.info?.(`${this.name} is immune to ${ARNEYAN.conditions[statusId]?.name ?? statusId}.`);
      return false;
    }
    // Frightened or Terrified, never both (HB v0.10.72).
    if (!existing.length && options.active !== false && ["frightened", "terrified"].includes(statusId) && !(await fearEitherOr(this, [statusId])).length) return false;
    return super.toggleStatusEffect(statusId, options);
  }

  /** Current AC for either actor type. */
  get acTotal() {
    return this.system.acTotal ?? (this.type === "npc" ? this.system.attributes.ac : this.system.attributes.ac.value);
  }

  /** Attribute check: d20 + attribute modifier. Level never adds. */
  /** Attribute check. `bonus`: a one-off addition from a feature (Primeval Instincts' +4), labelled `label`. */
  rollAbility(key, event, { bonus = 0, label = "", dc = null, title = "", footer = "", extra = {}, advKeys = [], notes: more = [], rollMode = null, auto = false } = {}) {
    const m = this.mods;
    const parts = [{ label: ARNEYAN.abilityAbbr[key], value: this.system.abilities[key].mod }, ...(m?.parts("check", `check.${key}`) ?? [])];
    if (Number(bonus)) parts.push({ label: label || "Bonus", value: Number(bonus) });
    const advCheck = m?.adv("adv.check", `adv.check.${key}`, ...advKeys) ?? NONE;
    parts.push(...doublingUpParts(advCheck));
    const { mode, why } = advFrom(event, advCheck, ...(auto ? [AUTO] : []));
    const fail = m?.has(`fail.check.${key}`) ? m.sources(`fail.check.${key}`).join(", ") : "";
    return d20Roll({ actor: this, kind: "check", mode, why, title: title || `${ARNEYAN.abilities[key]} Check`, parts, target: dc, notes: [...new Set([...(m?.notesFor("check") ?? []), ...more])], autoFail: fail, footer, rollMode, extra: { ...extra, ability: key } });
  }

  /** Saving throw. Pass a DC to show success or failure; concentration saves add their own Advantage. */
  rollSave(key, event, { dc = null, concentration = false, disrupted = false, source = "", rollMode = null, noSecond = false, dis = "" } = {}) {
    const m = this.mods;
    const label = `${ARNEYAN.saves[key].label} Save${concentration ? " (Concentration)" : ""}`;
    let parts;
    if (this.type === "npc") {
      const s = this.system.saveList.find(x => x.key === key);
      parts = s.parts;
    } else {
      parts = this.system.saves[key].parts;
    }
    let adv = m?.adv("adv.save", `adv.save.${key}`, ...(concentration ? ["adv.concentration"] : [])) ?? NONE;
    // Wounded by Nalwood: the Weave falters, Disadvantage to keep concentrating.
    // Spellbreaker (HB 0.10.160): a Spellstrike hit gives the same Disadvantage.
    if (concentration && disrupted) adv = { ...adv, values: [...(adv.values ?? []), -1], dis: [...(adv.dis ?? []), disruptLabel(disrupted)] };
    // Disadvantage the creature that forced the save gives it (Poisoner's Edge, Marked for Death: QoL Batch D): always
    // applied, as the button that asked for the save said so.
    const forced = String(dis ?? "").trim() ? { values: [-1], adv: [], dis: [String(dis).trim()], keep: true } : NONE;
    const lastChance = /^Last Chance/.test(String(source ?? ""));
    // Doubling Up (HB v0.10.103): a second Advantage on the same save gives +2.
    const doubled = doublingUpParts(adv);
    if (doubled.length) parts = [...parts, ...doubled];
    const { mode, why } = advFrom(event, adv, forced, ...(noSecond || lastChance ? [AUTO] : []));
    const fail = m?.has(`fail.save.${key}`) ? m.sources(`fail.save.${key}`).join(", ") : "";
    return d20Roll({
      actor: this, kind: "save", mode, why, title: source ? `${label}: ${source}` : label, parts, target: dc, rollMode,
      notes: m?.notesFor("save") ?? [], autoFail: fail,
      extra: { save: key, concentration, actorUuid: this.uuid, source, ...(noSecond ? { noSecond: true } : {}), ...(lastChance ? { lastChance: true } : {}) },
      footer: concentration ? `<button type="button" class="arn-end-conc" data-actor-uuid="${this.uuid}"><i class="fa-solid fa-circle-xmark"></i> Concentration broken: end it</button>` : ""
    });
  }

  /** Skill (NWP) check. Untrained is a plain d20. Trained adds the modifier (minimum +1). Master also has Advantage. */
  rollSkill(item, event, { dc = null, title = "", footer = "", extra = {}, advKeys = [], notes: more = [], rollMode = null, auto = false } = {}) {
    const m = this.mods;
    if (!item) {
      const { mode, why } = advFrom(event, m?.adv("adv.check", "adv.skill") ?? NONE, ...(auto ? [AUTO] : []));
      return d20Roll({ actor: this, kind: "skill", mode, why, title: title ? `${title} (untrained)` : "Untrained Skill Check", parts: [...(m?.parts("check", "skill") ?? [])], target: dc, notes: m?.notesFor("check", "skill") ?? [], rollMode, extra: { ...extra, skill: "" } });
    }
    const ab = item.system.ability;
    const mod = this.system.abilities[ab].mod;
    const master = item.system.tier === "master";
    // A Knack alone is untrained (a plain d20) with Advantage; a Knack skill also trained keeps its Advantage.
    const knackOnly = item.system.tier === "knack";
    const knack = knackOnly || !!item.flags?.arneyan?.knack;
    const parts = knackOnly ? [...(m?.parts("check", "skill") ?? [])] : [{ label: ARNEYAN.abilityAbbr[ab], value: mod <= 0 ? 1 : mod }, ...(m?.parts("check", `check.${ab}`, "skill") ?? [])];
    const masterSrc = master || knack ? { values: [1], adv: [master ? "Master" : "Knack"], dis: [] } : NONE;
    // Perception (a monster's, or a character's) also takes Advantage on noticing (adv.awareness).
    const keys = /^perception$/i.test(String(item.name).trim()) && !advKeys.includes("adv.awareness") ? [...advKeys, "adv.awareness"] : advKeys;
    const advSkill = m?.adv("adv.check", `adv.check.${ab}`, "adv.skill", ...keys) ?? NONE;
    parts.push(...doublingUpParts(advSkill, master ? ["Master training"] : []));
    const { mode, why } = advFrom(event, masterSrc, advSkill, ...(auto ? [AUTO] : []));
    const fail = m?.has(`fail.check.${ab}`) ? m.sources(`fail.check.${ab}`).join(", ") : "";
    return d20Roll({
      actor: this, kind: "skill", mode, why, title: `${title ? `${title}: ` : ""}${item.name} (${ARNEYAN.skillTiers[item.system.tier] ?? "Trained"})`, parts, target: dc,
      notes: [...new Set([...(m?.notesFor("check", "skill") ?? []), ...more])], autoFail: fail, footer, rollMode, extra: { ...extra, skill: item.name, ability: ab }
    });
  }

  rollLuck(event) {
    if (this.type !== "character") return;
    return luckCheck(this, event);
  }

  /** Attack parts: attribute, BtH, rules, magic and item bonus. */
  attackParts(item) {
    const m = this.mods;
    const ranged = !!item.system.ranged;
    const parts = [];
    if (this.type === "npc") {
      parts.push({ label: "Attack", value: this.system.attributes.attack });
    } else {
      const abilityKey = this._weaponAbility(item);
      parts.push({ label: ARNEYAN.abilityAbbr[abilityKey], value: this.system.abilities[abilityKey].mod });
      parts.push({ label: "BtH", value: this.system.bth });
    }
    parts.push(...(m?.parts("attack", ranged ? "attack.ranged" : "attack.melee") ?? []));
    // Rules for some weapons only (scoped to this one): their attack bonuses too.
    parts.push(...(m?.forWeapon(item).mods.parts("attack", ranged ? "attack.ranged" : "attack.melee") ?? []));
    parts.push({ label: "Magic", value: item.system.magic });
    parts.push({ label: "Weapon bonus", value: item.system.attackBonus });
    return parts;
  }

  /** Total attack bonus for a weapon (shown on the sheet and used for the roll). */
  attackBonus(item) {
    return this.attackParts(item).reduce((t, p) => t + (Number(p.value) || 0), 0);
  }

  /**
   * Damage terms from rules for this weapon: everyone's, and those scoped to weapons that fit this one (Weapon
   * Specialisation's bonus with the picked weapon). `include`: the extras in the roll ("versatile": two-handed).
   */
  damageTerms(item, { include = [] } = {}) {
    const m = this.mods;
    if (!m) return [];
    const keys = ["damage", item.system.ranged ? "damage.ranged" : "damage.melee"];
    return [...m.damage(keys), ...m.forWeapon(item, { include }).mods.damage(keys)];
  }

  /**
   * The weapon's own damage dice for a roll, with any reroll worked in (Crushing Blow: 1s and 2s on a two-handed
   * weapon), and the damage card's notes: reminders, less those a weapon-scoped rule now applies, plus what was
   * rerolled. Bonus dice (riders) are never rerolled; Versatile two-handed steps the weapon's own die up first.
   */
  /**
   * A weapon's own damage dice: its stored dice, or for an Unarmed Strike the dice a feature gives when they're
   * bigger (Hand-to-Hand Combat: 1d4 at Monk 1st up to 1d10 at 7th).
   */
  ownDice(item) {
    const own = item?.system?.damage;
    if (item?.type !== "weapon") return own;
    // A Monk's chosen monk weapon (Weapon Mastery: rule "weapon.unarmed") uses the unarmed dice when they're bigger.
    let through = false;
    try { through = (Number(this.mods?.forWeapon?.(item)?.mods?.sum?.("weapon.unarmed")) || 0) > 0; } catch { through = false; }
    if (!through && !/^(unarmed strike|fist)$/i.test(item._source?.name ?? item.name)) return own;
    const best = this.mods?.dice?.("unarmed.dice");
    if (!best) return own;
    // The weapon's leading dice ("1d2+1" counts as 1d2; its "+1" is kept only if its own dice win).
    const avg = d => { const m = String(d ?? "").trim().match(/^(\d*)d(\d+)/i); return m ? (Number(m[1]) || 1) * (Number(m[2]) + 1) / 2 : 0; };
    return avg(best.value) > avg(own) ? best.value : own;
  }

  weaponDice(item, { include = [], dice = "" } = {}) {
    const m = this.mods;
    // `dice`: this attack's own dice (a Monk's second unarmed attack: the Secondary column).
    let own = String(dice ?? "").trim() || this.ownDice(item);
    // Versatile wielded two-handed: the die steps up one size (Codex, HB v0.10.74).
    if (include.includes("versatile") && /\bversatile\b/i.test(item?.system?.traits ?? "")) own = versatileStep(own);
    if (!m) return { formula: own, notes: [] };
    const fw = m.forWeapon(item, { include });
    const all = m.reroll(), mine = fw.mods.reroll();
    const n = Math.max(all.value, mine.value);
    const formula = n ? rerollDice(own, n) : own;
    const notes = [...new Set([...m.notesFor("damage").filter(t => !fw.drop.has(t)), ...fw.mods.notesFor("damage")])];
    if (formula !== own) notes.unshift(rerollNote([...new Set([...all.labels, ...mine.labels])], n));
    return { formula, notes };
  }

  /** Damage as shown on the sheet, with its types, e.g. "1d8+3 slashing + 1d6 fire". */
  damageLabel(item) {
    let mod = item.system.magic;
    if (this.type === "character") mod += this.system.abilities[this._weaponAbility(item)].mod;
    const f = this.ownDice(item) || "-";
    const extra = this.damageTerms(item).map(t => t.value).join("");
    const type = item.system.damageType ? ` ${item.system.damageType}` : "";
    const riders = (item.system.bonusDamage ?? []).filter(b => b.formula && !b.when && (!b.mode || item.system.active)).map(b => ` + ${String(b.formula).replace(/^\+\s*/, "")} ${b.type || item.system.damageType}`).join("");
    return `${f}${mod ? `${mod > 0 ? "+" : ""}${mod}` : ""}${extra}${type}${riders}`;
  }

  /**
   * Attack: d20 + attribute modifier + BtH (+ magic and rules), against each target's AC. Bows and the like spend ammunition.
   * A feature making several attacks (activities of kind "attacks") passes: `adv`, an extra Advantage/Disadvantage source;
   * `targets`, this attack's own targets; `label`, the card title ("Twin Nock, arrow 2 of 2"); `notes`; and `bonus`, bonus
   * damage on a hit ({ value, label, noStack }) that the damage buttons carry.
   */
  async rollAttack(item, event, { offhand = false, adv = null, targets: only = null, label = "", notes: more = [], bonus = null, noDamage = "", dice = "" } = {}) {
    const targets = only ?? targetActors();
    // Combat rules (combat.mjs): Full Cover, a jammed gun, off-hand, flanking and crowding.
    const sit = await attackSituation(this, item, targets, { offhand });
    if (sit.block) return null;
    // A creature that can't act doesn't use up ammunition.
    const { ok, ammo, note: shotNote = "", entry: shot = null } = this.system.noAct ? { ok: true, ammo: null } : await spendAmmo(this, item);
    if (!ok) return null;
    // Attacking ends hiding (books v0.10.10, Disengage & Hide), and anything that ends on an attack (Invisibility).
    await endHiding(this, "attacks").catch(() => null);
    await endOnAction(this, "attack").catch(() => null);
    const ammoName = ammo?._source?.name ?? ammo?.name ?? "";
    const ammoPlus = Number(ammoName.match(/\+(\d)/)?.[1] ?? 0);
    const m = this.mods;
    const ranged = !!item.system.ranged;
    // A Disadvantage you choose (Shield Blow, Called Shot) is never offset (books v0.10.56, K89). Rolled
    // normally: both with the Fighter's Manoeuvre Mastery (2nd); a Called Shot for an Archer or Gunslinger from 10th,
    // and with a repeating crossbow for a Mechanist (Clockwork Precision).
    const has = n => (this.items ?? []).some(i => i.type === "ability" && i.name === n);
    const levelIn = n => Number((this.items ?? []).find(i => i.type === "class" && i.name === n)?.system?.levels) || 0;
    const mastery = has("Manoeuvre Mastery");
    const freeShot = mastery || (has("Called Shot (Archer)") && levelIn("Archer") >= 10) || (has("Called Shot") && levelIn("Gunslinger") >= 10)
      || (has("Clockwork Precision") && /repeating crossbow/i.test(item.name ?? ""));
    const skip = new Set([...(mastery ? ["Shield Blow"] : []), ...(freeShot ? ["Called Shot"] : [])]);
    const own = m?.advExcept(skip.size ? skip : null, "adv.attack", ranged ? "adv.attack.ranged" : "adv.attack.melee") ?? NONE;
    // Conditions on a single target (Prone, Restrained, Invisible...) change the attacker's roll.
    let against = NONE;
    // Rules scoped to weapons that fit this one apply; their reminders leave the card.
    const fw = m?.forWeapon(item) ?? null;
    const notes = annotateAllegiance([...new Set([...more, ...(m?.notesFor("attack") ?? []).filter(t => !fw?.drop.has(t)), ...(fw?.mods.notesFor("attack") ?? [])])], allegianceTargets(targets));
    if (targets.length === 1) {
      const tm = targets[0].actor.system.mods;
      if (tm) {
        const a = tm.adv("adv.against", ranged ? "adv.against.ranged" : "adv.against.melee");
        against = { values: a.values, adv: a.adv.map(l => `${targets[0].name}: ${l}`), dis: a.dis.map(l => `${targets[0].name}: ${l}`) };
        // The first attack (or first few) against it (K15: Shield, Arcane Cascade), from the chat.
        const fa = firstAgainst(targets[0].actor, { ranged, name: targets[0].name });
        const mk = markedFirst(this, targets[0].actor, { name: targets[0].name });
        // Its master's features (legion.mjs): reminders now, no Advantage (HB v0.10.167, 0.10.169).
        const ma = masterAdvantage(this, targets[0].actor, { name: targets[0].name });
        notes.push(...ma.notes);
        against = { values: [...against.values, ...fa.values, ...mk.values, ...ma.values], adv: [...against.adv, ...fa.adv, ...mk.adv, ...ma.adv], dis: [...against.dis, ...fa.dis, ...mk.dis, ...ma.dis] };
        if (!ranged && tm.has("crit.against.close")) notes.push(`${targets[0].name} (${tm.sources("crit.against.close").join(", ")}): a melee hit from within 5ft is a critical hit`);
      }
    }
    // Advantage on the first attack each round (Bless, Favoured Enemy and the like).
    let first = NONE, firstWith = NONE;
    const firstKeys = ["adv.attack.first", ...(ranged ? [] : ["adv.attack.first.melee"])];
    const firstSrc = m?.adv(...firstKeys) ?? NONE;
    // ...and on the first attack with a particular weapon each round (Weapon Specialisation), tracked per weapon.
    const withSrc = fw?.mods.adv(...firstKeys) ?? NONE;
    if (firstSrc.values.length || withSrc.values.length) {
      const combat = combatFor(this);
      const stamp = combat?.started ? `${combat.id}.${combat.round}` : null;
      if (firstSrc.values.length) {
        const last = this.getFlag?.(SYS, "lastAttack");
        if (!stamp || last !== stamp) first = { values: firstSrc.values, adv: firstSrc.adv.map(l => `${l} (first attack)`), dis: firstSrc.dis.map(l => `${l} (first attack)`) };
        if (stamp && this.isOwner) await Promise.resolve().then(() => this.setFlag(SYS, "lastAttack", stamp)).catch(() => null);
      }
      if (withSrc.values.length) {
        const key = weaponKey(item.name) || item.id;
        const w = this.getFlag?.(SYS, "firstWith");
        const used = stamp && w?.stamp === stamp ? (w.used ?? []) : [];
        if (!stamp || !used.includes(key)) firstWith = { values: withSrc.values, adv: withSrc.adv.map(l => `${l} (first attack with ${item.name})`), dis: withSrc.dis.map(l => `${l} (first attack with ${item.name})`) };
        if (stamp && this.isOwner && !used.includes(key)) await Promise.resolve().then(() => this.setFlag(SYS, "firstWith", { stamp, used: [...used, key] })).catch(() => null);
      }
    }
    // Weapon traits (Codex): Heavy needs Strength 13 (Small creatures always struggle, Large never do).
    const traits = String(item.system.traits ?? "");
    let heavy = NONE;
    if (this.type === "character" && /\bheavy\b/i.test(traits)) {
      const size = this.system.details?.size;
      const str = this.system.abilities.str.total ?? this.system.abilities.str.value;
      if (size === "small" || size === "tiny") heavy = { values: [-1], adv: [], dis: ["Heavy weapon (Small)"] };
      else if (size !== "large" && size !== "huge" && size !== "gargantuan" && str < 13) heavy = { values: [-1], adv: [], dis: ["Heavy weapon (Strength under 13)"] };
    }
    // Reach and range (Feature Board QoL): beyond reach or range warns; between a range and its long range (twice the
    // listed range, or the second number in "60–200 ft") the attack has Disadvantage.
    const from = this.token?.object ?? this.getActiveTokens?.()?.[0];
    if (from && targets.length && canvas?.scene) {
      const { rangeOf, feetBetween } = await import("./qol.mjs");
      const r = rangeOf(item);
      const worst = Math.max(...targets.map(t => feetBetween(from.document, t.token.document)));
      if (worst > r.reach) {
        if (!r.normal) { ui.notifications.warn(`${item.name}: the target is ${worst}ft away, beyond your ${r.reach}ft reach.`); notes.unshift(`Out of reach: ${worst}ft (reach ${r.reach}ft)`); }
        else if (worst > r.long) { ui.notifications.warn(`${item.name}: the target is ${worst}ft away, beyond its ${r.long}ft range.`); notes.unshift(`Out of range: ${worst}ft (range ${r.normal}/${r.long}ft)`); }
        // Long range: the players' call too (Kieran, 8 Nov), noted for the card's Disadvantage button.
        else if (worst > r.normal) {
          const longs = targets.filter(t => feetBetween(from.document, t.token.document) > r.normal).map(t => t.name);
          notes.push(`Disadvantage if it applies: long range (${targets.length > 1 ? `${longs.join(", ")}, ` : ""}${worst}ft, range ${r.normal}ft). The card's button applies it.`);
        }
      }
    }
    if (/armou?r piercing/i.test(traits)) notes.push("Armour Piercing: ignores 2 points of the target's AC from armour (not Dexterity or feats).");
    if (/\bbrace\b/i.test(traits)) notes.push("Brace: Advantage against a charging enemy.");
    // An attack's own (Extra Attack's) applies even by hand.
    const advKeep = adv ? { ...adv, keep: true } : NONE;
    const { mode, why } = advFrom(event, own, against, first, firstWith, heavy, advKeep, ...sit.adv);
    notes.push(...sit.notes);
    // Smite (books v0.10.38, K44 S4; HB v0.10.98): the Paladin's first hit each encounter Smites and spends a use, unless they choose not to.
    const smite = this.firstSmite();
    if (smite) notes.push(`Smite: your first hit this encounter Smites and spends a use, unless you choose not to (${ArneyanItem.usesLeftText(smite.item.usesCount)}).`);
    if (this.system.noAct) notes.unshift(`${this.name} cannot take actions right now.`);
    if (shotNote) notes.unshift(shotNote);
    // A critical range on one creature for this attacker alone (Hex Brand: 19 or 20 against the branded foe).
    const mineCrit = targets.length === 1 ? Math.min(20, ...mineOn(this, targets[0].actor, "crit.against.mine").map(r => Number(r.value) || 20)) : 20;
    if (mineCrit < 20) notes.push(`${targets[0].name}: ${mineOn(this, targets[0].actor, "crit.against.mine").map(r => r.label).join(", ")} (a critical on ${mineCrit} or more)`);
    return sit.after(await d20Roll({
      actor: this, kind: "attack", mode, why, critAt: Math.min(this.system.critRange ?? 20, fw?.mods.lowest("crit.range") ?? 20, mineCrit),
      targets: targets.map(t => ({ name: t.name, ac: targetAC(t.actor, { ranged }), uuid: t.actor.uuid })),
      title: `${item.name}: ${label || `${offhand ? "Off-hand " : ""}Attack`}${ammo ? ` (${ammo.name})` : ""}`, parts: [...this.attackParts(item), ...(ammoPlus ? [{ label: ammo.name, value: ammoPlus }] : [])], notes,
      extra: { itemId: item.id, actorUuid: this.uuid, ammoName, ...(shot ? { spent: [shot] } : {}), ...(bonus ? { featureBonus: bonus } : {}), ...(dice ? { weaponDice: dice } : {}), ...sit.extra },
      // A natural 1 is a miss: no damage buttons. A critical leads with critical damage; either way both are there.
      // A gun that misfires has none either (combat.mjs).
      footer: sit.footer(({ natural, crit, outcome }) => {
        if (natural === 1 && !crit) return "";
        // A manoeuvre that hits "instead of dealing damage" (Push): no damage buttons.
        if (noDamage) return `<p class="arn-card-meta"><i class="fa-solid fa-hand"></i> On a hit: ${esc(noDamage)}. No damage.</p>`;
        const normal = `<button type="button" class="arn-damage" data-item-id="${item.id}" data-crit="0"><i class="fa-solid fa-burst"></i> ${crit ? "Normal damage" : "Roll damage"}</button>`;
        const critical = `<button type="button" class="arn-damage ${crit ? "" : "ghost"}" data-item-id="${item.id}" data-crit="1"><i class="fa-solid fa-star"></i> Critical${crit ? " damage" : ""}</button>`;
        // Not on an attack that missed its one target's AC (several targets: shown, the Paladin judges).
        const smiteBtn = smite && !["failure", "nat1"].includes(outcome) ? `<button type="button" class="arn-smite" data-item-id="${smite.item.id}"><i class="fa-solid fa-sun"></i> Smite (first hit this encounter)</button>` : "";
        return `<div class="arn-dmg-buttons">${crit ? critical + normal : normal + critical}</div>${smiteBtn}`;
      })
    }));
  }

  /**
   * The Smite a Paladin's first hit this encounter makes (books v0.10.38, K44 S4): the feature with a Smite option and a
   * use left, while a combat is running and no Smite was used in it yet. null otherwise.
   */
  firstSmite() {
    if (this.type !== "character") return null;
    const c = combatFor(this);
    if (!c?.started || this.getFlag?.(SYS, "smote") === c.id) return null;
    for (const item of this.items) {
      if (!["ability", "feat"].includes(item.type)) continue;
      const act = (item.availableActivities ?? []).find(a => a.name === "Smite");
      const count = act ? item.usesCount : null;
      if (act && count && count.value >= Number(act.cost ?? 1)) return { item, act };
    }
    return null;
  }

  /**
   * A touch spell's attack (touch.mjs): d20 + BtH + casting modifier against each target's AC, in place of the save.
   * On a hit its damage and effects go to the ones hit.
   */
  async rollSpellAttack(item, event, { cl = 1 } = {}) {
    await endHiding(this, "casts a spell").catch(() => null);
    const targets = targetActors();
    if (!targets.length) ui.notifications.info("Target the creature you touch (an ally needs no roll).");
    // A ranged touch attack (Doom Mark) is a ranged attack; the rest are melee.
    const ranged = RANGED_TOUCH.has(String(item.name ?? "").trim());
    const own = this.mods?.adv("adv.attack", ranged ? "adv.attack.ranged" : "adv.attack.melee") ?? NONE;
    // A single target's conditions change the roll, as for any melee attack (Blinded, Stunned, Paralysed...).
    let against = NONE;
    const tm = targets.length === 1 ? targets[0].actor.system.mods : null;
    if (tm) {
      const a = tm.adv("adv.against", ranged ? "adv.against.ranged" : "adv.against.melee");
      const fa = firstAgainst(targets[0].actor, { ranged, name: targets[0].name });
      const mk = markedFirst(this, targets[0].actor, { name: targets[0].name });
      against = { values: [...a.values, ...fa.values, ...mk.values], adv: [...a.adv.map(l => `${targets[0].name}: ${l}`), ...fa.adv, ...mk.adv], dis: [...a.dis.map(l => `${targets[0].name}: ${l}`), ...fa.dis, ...mk.dis] };
    }
    const { mode, why } = advFrom(event, own, against);
    const sys = item.system;
    const cure = CURES.has(item.name);
    return d20Roll({
      actor: this, kind: "attack", mode, why, critAt: 20,
      targets: targets.map(t => ({ name: t.name, ac: targetAC(t.actor, { ranged }), uuid: t.actor.uuid })),
      title: `${item.name}: ${ranged ? "Spell attack" : "Touch attack"}`, parts: touchParts(this, item),
      notes: [...(this.system.noAct ? [`${this.name} cannot take actions right now.`] : []), TOUCH_THEN_SAVE.has(item.name) ? `A touch spell: on a hit, the creature then makes ${thenSaveName(item, ARNEYAN.saveTypes)}; on a miss, nothing.` : "A touch spell: the attack replaces the save. On a hit it takes full effect; on a miss, none."],
      // Counted as a melee attack against the target this round ("the first attack against it", firstAgainst).
      extra: { itemId: item.id, actorUuid: this.uuid, touchSpell: item.uuid, cl, melee: !ranged, ...(ranged ? { ranged: true } : {}), ...(combatFor(this)?.started ? { stamp: `${combatFor(this).id}.${combatFor(this).round}` } : {}) },
      footer: ({ natural }) => {
        if (natural === 1) return "";
        const b = [];
        if (natural === 20) {
          const own = spellNat20(item);
          const line = own ? esc(own) : sys.save ? "the target has Disadvantage on its save against this spell" : sys.damage && (sys.damageType !== "healing" || cure) ? "the damage dice are at their maximum" : "";
          if (line) b.push(`<p class="arn-card-meta"><i class="fa-solid fa-star"></i> Natural 20 (spells never crit): ${line}.</p>`);
        }
        if (cure && sys.damage) {
          b.push(`<button type="button" class="arn-touch-damage" data-as="undead"><i class="fa-solid fa-sun"></i> Damage the undead: ${esc(item.damageFormulaLabel())} radiant</button>`);
          if (!reverseBarred(item)) b.push(`<button type="button" class="arn-touch-damage" data-as="reversed"><i class="fa-solid fa-skull"></i> Cast reversed: ${esc(item.damageFormulaLabel())} necrotic</button>`);
        } else if (sys.damage && sys.damageType !== "healing") {
          b.push(`<button type="button" class="arn-touch-damage"><i class="fa-solid fa-burst"></i> Roll damage: ${esc(item.damageFormulaLabel())}</button>`);
        }
        for (const { e, i } of touchApplies(item)) {
          b.push(`<button type="button" class="arn-touch-effect" data-index="${i}"><i class="fa-solid fa-wand-sparkles"></i> Apply ${esc(e.name || item.name)} to the one hit</button>`);
        }
        if (!b.length) b.push(`<p class="arn-card-meta"><i class="fa-solid fa-hand-sparkles"></i> On a hit, ${TOUCH_THEN_SAVE.has(item.name) ? `the creature makes ${esc(thenSaveName(item, ARNEYAN.saveTypes))}${item.system.save ? " (the button on the spell's card)" : ""}` : `${esc(item.name)} takes effect (no save)`}.</p>`);
        return b.join("");
      }
    });
  }

  /** Damage: weapon dice + the same attribute modifier as the attack (+ magic and rules). */
  rollDamage(item, { crit = false, include = [], ammo = "", hits = null, misses = [], offhand = false, bonus = null, dice = "", powerAttack = null } = {}) {
    const sys = item.system;
    const ammoPlus = Number(String(ammo).match(/\+(\d)/)?.[1] ?? 0);
    // Extra damage with a condition ("against undead", Versatile two-handed) joins the roll only when asked for.
    // Extra damage tied to the weapon's mode (a Flame Tongue's fire) counts on every hit while it's on, and not at all while it's off.
    const extras = [...(sys.bonusDamage ?? []).map((b, i) => ({ ...b, key: `b${i}` })).filter(b => !b.mode || sys.active).map(b => (b.mode ? { ...b, when: "" } : b)), ...this._versatileDie(item)]
      .map(x => (include.includes(x.key) ? { ...x, when: "", label: x.when ? `${x.formula} ${x.type || sys.damageType} (${x.when})` : "" } : x))
      // Versatile's step-up is in the weapon's own dice (weaponDice), not a die of its own.
      .filter(x => !(x.swap && include.includes(x.key)));
    let mod = sys.magic + ammoPlus;
    // An off-hand weapon adds no attribute modifier to damage (Codex, Dual Wielding).
    if (this.type === "character" && !offhand) mod += this.system.abilities[this._weaponAbility(item)].mod;
    // The weapon's dice (rerolls worked in) and the card's notes; the damage terms count rules scoped to this weapon.
    const own = this.weaponDice(item, { include, dice });
    const { terms, notes } = featureBonusTerms(this.damageTerms(item, { include }), annotateAllegiance(own.notes, allegianceTargets()), bonus);
    // Deadly Shot's Dexterity again (HB 0.10.108): only on a shot that adds Dexterity (not off-hand, not a weapon on
    // another attribute).
    if (offhand || this.type !== "character" || this._weaponAbility(item) !== "dex") for (let i = terms.length - 1; i >= 0; i--) if (terms[i].label === "Deadly Shot") terms.splice(i, 1);
    const ds = crit ? deadlyShotDice(this, item, own.formula) : "";
    if (ds) terms.push({ label: "Deadly Shot (each die explodes once more)", value: `+${ds}` });
    // A critical's extra weapon dice (a Half-Orc's Brutal Strikes: one more die of the weapon's type).
    const critDice = crit ? Math.floor(Number(this.mods?.sum?.("crit.dice")) || 0) : 0;
    const die = String(own.formula).match(/d(\d+)/i)?.[1];
    if (critDice > 0 && die) terms.push({ label: this.mods.sources("crit.dice").join(", ") || "Critical", value: `+${critDice}d${die}` });
    // Extra damage that counts only on this attacker's hits against one creature (Hex Brand's 1d6 necrotic): on the roll
    // when every creature hit carries it, else a button for the ones that do.
    const hitActors = (hits ?? []).map(h => { try { return fromUuidSync(h.uuid); } catch { return null; } }).filter(Boolean);
    const mineDmg = hitActors.map(a => mineOn(this, a, "damage.against.mine"));
    if (mineDmg.some(l => l.length)) {
      const all = mineDmg.every(l => l.length);
      const who = hitActors.filter((a, i) => mineDmg[i].length).map(a => a.name).join(", ");
      for (const r of mineDmg.find(l => l.length)) {
        const [f, ty] = String(r.value).replace(/^\+/, "").split(/\s+/);
        const key = `mine-${r.label}`;
        // Typed, so it's rolled as its own rider (Resistance meets each type on its own).
        extras.push({ formula: f, type: ty || sys.damageType, label: `${f} ${ty || ""} (${r.label})`.replace(/\s+\(/, " ("), ...(all || include.includes(key) ? {} : { when: `against ${who} (${r.label})`, key }) });
      }
    }
    // Power Attack: an extra weapon die once a round, on a hit that beat the AC by 5 (powerattack.mjs).
    const attack = powerAttack ?? { state: "ask", who: [], card: foundry.utils.randomID(), round: roundNow(this) };
    const pa = powerAttackOn(this, item, own.formula, { include, attack });
    if (pa.term) { terms.push(pa.term); markPowerAttack(this, attack, pa.only?.uuid); }
    if (pa.only && hits) hits = hits.filter(h => h.uuid === pa.only.uuid);
    if (pa.offers) extras.push(...pa.offers);
    if (pa.note) notes.push(pa.note);
    return damageRoll({ ammo, offhand, subdual: isSubdualWeapon(item), featureBonus: bonus, weaponDice: dice || "", powerAttack: attack,
      actor: this, item, title: `${item.name}: ${offhand ? "Off-hand " : ""}${crit ? "Critical Damage" : "Damage"}`, formula: own.formula, mod, crit, damageType: sys.damageType,
      terms, notes, extras, include, hits, misses
    });
  }

  /**
   * Versatile (Codex, HB v0.10.74 and v0.10.75): two-handed, the damage die steps up one size (d6 to d8, d8 to d10, d10 to d12, 2d4 to
   * 2d6). Offered as a button on the damage card; asked for, the weapon's own dice step up (weaponDice) and this adds none.
   */
  _versatileDie(item) {
    if (!/\bversatile\b/i.test(item.system.traits ?? "")) return [];
    const own = String(this.ownDice(item) ?? "");
    const up = versatileStep(own);
    return up !== own ? [{ formula: up.match(/^\d*d\d+/i)?.[0] ?? up, type: item.system.damageType, when: `two-handed (Versatile: ${own.match(/^\d*d\d+/i)?.[0] ?? own} steps up)`, key: "versatile", swap: true }] : [];
  }

  _weaponAbility(item) {
    let a = item.system.ability;
    // The Finesse trait: the better of Strength and Dexterity, whatever the attribute box says.
    if (a === "str" && /\bfinesse\b/i.test(item.system.traits ?? "")) a = "finesse";
    // A Monk's unarmed strikes use Strength or Dexterity, the player's choice: the better one.
    if (a === "str" && item.type === "weapon" && /^(unarmed strike|fist)$/i.test(item._source?.name ?? item.name) && this.mods?.dice?.("unarmed.dice")) a = "finesse";
    if (a === "finesse") return this.system.abilities.dex.mod >= this.system.abilities.str.mod ? "dex" : "str";
    return a;
  }

  /**
   * Take damage or healing. Damage goes through immunity, resistance (half) and vulnerability (double),
   * then temporary HP. Concentration calls for a Fortitude save.
   * @param {number} amount
   * @param {object} [o]
   * @param {string} [o.type]       Damage type.
   * @param {number} [o.mult]       1 normal, 0.5 half, 2 double, -1 healing.
   * @param {boolean} [o.temp]      Healing given as temporary HP.
   * @param {string} [o.weapon]     The weapon that dealt it: "plain", "silver", "adamantine", "magic" or "" (not a weapon).
   * @param {{type:string, amount:number}[]} [o.parts]  Damage of several types (a flaming sword); replaces amount and type.
   */
  async applyDamage(amount, { type = "", mult = 1, temp = false, weapon = "", parts = null, spell = "", disrupt = false, subdual = false } = {}) {
    const hp = this.system.attributes.hp;
    const before = hp.value;
    const maxHp = hp.max;
    const lines = [];
    if (mult < 0) {
      if (temp) {
        const newTemp = Math.max(hp.temp ?? 0, amount);
        await this.update({ "system.attributes.hp.temp": newTemp });
        return { text: `${shownName(this)} gains ${amount} temporary HP`, line: `${shownName(this)} gains ${amount} temporary HP` };
      }
      // Healing a creature below 0 HP first sets it to 0, then adds the rest (Codex, Death & Dying).
      const value = Math.min(maxHp, Math.max(0, before) + amount);
      // Healing removes as much non-lethal damage as the HP it restores (Codex v0.10.0, Subdual Damage): read as the
      // healing's full amount, so a creature knocked out at full HP still wakes.
      const sub = Math.max(0, Number(this.flags?.arneyan?.subdual) || 0);
      const subLeft = Math.max(0, sub - Math.max(0, Math.floor(amount) || 0));
      await this.update({ "system.attributes.hp.value": value, ...(sub ? { "flags.arneyan.subdual": subLeft } : {}) }, { arneyanDowned: true });
      await this._syncDowned(before);
      const subText = sub ? `, ${sub - subLeft} non-lethal damage gone` : "";
      return { text: `${shownName(this)} heals ${value - before} HP (now ${value}/${maxHp})${subText}`, line: `${shownName(this)} is healed for ${value - before} HP${subText}` };
    }
    const t = this.system.traits ?? { resist: [], immune: [], vuln: [] };
    // Immune to a particular spell (Shield stops Magic Missile): nothing gets through. A renamed spell's old name
    // still names it (HB 0.10.110: Jorhim's Magic Missile).
    const spellKey = n => { const l = String(n).toLowerCase().replace(/\s*\((?:at will|\d+\/day)\)$/, ""); return (SPELL_ALIASES[l] ?? l).toLowerCase(); };
    if (spell && (t.immune ?? []).some(x => /^spell:/i.test(String(x)) && spellKey(String(x).slice(6)) === spellKey(spell))) {
      const text = `${shownName(this)} is immune to ${spell}: no damage`;
      return { text, line: text };
    }
    if (mult !== 1) lines.push(mult === 0.5 ? "halved" : "doubled");
    const match = (list, ty) => list.map(x => String(x).split(/\s+/)).find(([w]) => w === ty || w === "all" || weaponTrait(w, ty, weapon));
    const label = (w, ty) => WEAPON_TRAITS[w] ?? ty;
    // Each damage type meets the creature's immunities, resistances and vulnerabilities on its own.
    const list = (parts?.length ? parts : [{ type, amount }]).map(p => ({ type: p.type || "", amount: Math.max(0, Number(p.amount) || 0) }));
    const taken = [];
    let exact = 0;
    // One hit is one instance: a flat resistance ("all 5") comes off once, however many types the hit has.
    const usedFlat = new Set();
    for (const p of list) {
      let d = p.amount * mult;
      const ty = p.type;
      const im = ty ? match(t.immune, ty) : null;
      if (im) { d = 0; lines.push(`immune to ${label(im[0], ty)}`); }
      else {
        // Of several Resistances to the type (a halving one and a flat one), the one that takes off more.
        // Iron Sinews (15th) and Cold Blood: Resistance to slashing, piercing and bludgeoning is ignored ("sure"); never immunity.
        const sure = weapon === "sure" && ["slashing", "piercing", "bludgeoning"].includes(ty);
        const rs = ty && !sure ? t.resist.map(x => String(x).split(/\s+/)).filter(([w]) => w === ty || w === "all" || weaponTrait(w, ty, weapon)) : [];
        const off = x => { const n = Number(x[x.length - 1]); return n ? Math.min(d, n) : d / 2; };
        const r = rs.length ? rs.reduce((best, x) => (off(x) > off(best) ? x : best)) : null;
        if (r) {
          const amt = Number(r[r.length - 1]);
          const key = r.join(" ");
          if (!amt) { d = d / 2; lines.push(`resists ${label(r[0], ty)}`); }
          else if (!usedFlat.has(key)) { usedFlat.add(key); d = Math.max(0, d - amt); lines.push(`resists ${label(r[0], ty)} ${amt}`); }
        }
        if (ty && match(t.vuln, ty)) { d *= 2; lines.push(`vulnerable to ${ty}`); }
      }
      exact += d;
      taken.push({ type: ty, amount: Math.floor(d) });
    }
    // Rounded down once, at the end.
    let dmg = Math.floor(exact);
    const rolledDmg = dmg;
    const after = [];
    const dr = this.system.dr ?? 0;
    if (dr && dmg > 0) { after.push(`damage reduction ${Math.min(dr, dmg)}`); dmg = Math.max(0, dmg - dr); }
    let tempLeft = hp.temp ?? 0;
    const soaked = Math.min(tempLeft, dmg);
    tempLeft -= soaked;
    const toHp = dmg - soaked;
    if (soaked) after.push(`${soaked} on temporary HP`);
    // Non-lethal (subdual) damage goes on its own track instead of off HP (combat.mjs).
    let value = subdual ? before : before - toHp;
    // Relentless Endurance (a Half-Orc's and an Orc's, once a day): damage that would drop it to 0 HP or below drops it
    // to 1 HP instead. Not optional in the book, so it happens by itself while a use is left.
    let kept = null;
    const relentless = this.type === "character" && value <= 0 && before > 0 && !subdual
      ? this.items.find(i => i.type === "ability" && i.name === "Relentless Endurance" && (Number(i.system.uses?.value) || 0) > 0) : null;
    if (relentless) {
      value = 1;
      kept = await keptUp(relentless, `${this.name} drops to 1 HP instead of going down.`);
      lines.push("Relentless Endurance: drops to 1 HP instead");
    }
    // The Gunslinger's Grit (once a day): reduced to 0 HP or below, it stays at 1 HP (the Freelance kit's Stubborn: it
    // recovers 1d6 HP instead, 2d6 from 9th). Not optional in the book, so it happens by itself while a use is left.
    const grit = !relentless && this.type === "character" && value <= 0 && before > 0 && !subdual
      ? this.items.find(i => i.type === "ability" && i.name === "Grit" && (Number(i.system.uses?.value) || 0) > 0) : null;
    if (grit) {
      const stubborn = this.items.some(i => i.type === "ability" && i.name === "Stubborn");
      const gl = Number(this.items.find(i => i.type === "class" && /^gunslinger/i.test(i.name))?.system?.levels) || 0;
      let back = 1;
      if (stubborn) { try { back = Math.max(1, (await new Roll(gl >= 9 ? "2d6" : "1d6").evaluate()).total); } catch { back = 1; } }
      value = Math.min(back, maxHp);
      kept = await keptUp(grit, stubborn ? `Stubborn: ${this.name} recovers to ${value} HP instead of going down.` : `${this.name} stays at 1 HP instead of going down.`);
      lines.push(stubborn ? `Grit (Stubborn): recovers to ${value} HP instead` : "Grit: stays at 1 HP instead");
    }
    // The Armourer's Great Work, The Walking Fortress (20th): once per encounter, dropping to 0 HP, the suit keeps you
    // standing at 1 HP (not optional: it happens by itself).
    const fortressFight = !relentless && !grit && this.type === "character" && value <= 0 && before > 0 && !subdual
      && this.items.some(i => i.type === "kit" && /^armourer/i.test(i.name)) && this.items.some(i => i.type === "ability" && i.name === "Great Work")
      && (Number(this.items.find(i => i.type === "class" && /^artificer/i.test(i.name))?.system?.levels) || 0) >= 20 ? (game.combat?.started ? game.combat.id : "none") : null;
    if (fortressFight && this.getFlag(SYS, "fortressIn") !== fortressFight) {
      value = 1;
      await this.setFlag(SYS, "fortressIn", fortressFight);
      lines.push("The Walking Fortress: the suit keeps them standing at 1 HP (once this encounter)");
    }
    // Fire on a troll (and the like): its Regeneration skips its next turn (regen.mjs, qol.mjs).
    const regenAuto = (() => { try { return game.settings.get(SYS, "autoRegen") !== false; } catch { return false; } })();
    const stopsRegen = dmg > 0 && regenAuto && game.combat?.started ? stoppingType(regenFor(this)?.regen, taken) : "";
    // A solo run as one (M&T v0.10.75): its phase before the hit, to word what the hit did.
    const soloNow = runsSolo(this), phaseBefore = soloNow ? phaseOf(this) : 0;
    await this.update({ "system.attributes.hp.value": value, "system.attributes.hp.temp": tempLeft, ...(subdual && toHp > 0 ? subdualUpdate(this, toHp) : {}), ...(stopsRegen ? { [`flags.${SYS}.regenStopped`]: { type: stopsRegen, combat: game.combat.id } } : {}) }, { arneyanDowned: true });
    // Its card once the HP is written, so nothing waits on chat.
    if (kept) kept().catch(err => console.warn("Arneyan | use card", err));
    if (stopsRegen) lines.push(`${stopsRegen} stops its regeneration next turn`);
    await this._syncDowned(before);
    // Casting Under Threat (the Codex): damage on a caster's own turn may be a response to their casting. A reminder
    // for the table; nothing is rolled or lost unless someone clicks.
    if (dmg > 0 && castingThreat(this)) {
      const dc = Math.max(10, Math.floor(dmg / 2));
      const down = value <= 0;
      ChatMessage.create({
        speaker: ChatMessage.getSpeaker({ actor: this }),
        content: `<div class="arn-card"><header class="arn-card-title">${esc(shownName(this))}: casting under threat?</header>
          <p>Took ${dmg} damage on their own turn. If it came while they were casting a spell (not a cantrip): ${down ? "they are down, so the spell is lost with its slot, with no save." : `Fortitude save, DC ${dc} (10 or half the damage), or the spell is lost with its slot.`}</p>
          ${down ? "" : `<button type="button" class="arn-save-btn" data-save="fort" data-dc="${dc}" data-source="Casting Under Threat" data-actor-uuid="${this.uuid}"><i class="fa-solid fa-shield-halved"></i> Roll Fortitude save</button>`}</div>`
      });
    }
    // Concentration check. HB 0.10.95 (R-S14): Steady Focus's "damage of 10 or less never breaks your concentration"
    // (rule key concentration.ignore: the most damage that can't break it).
    const steady = dmg > 0 ? (this.mods?.best?.("concentration.ignore") ?? 0) : 0;
    if (dmg > 0 && dmg <= steady && this.effects.some(e => e.flags?.[SYS]?.concentration)) {
      ChatMessage.create({ speaker: ChatMessage.getSpeaker({ actor: this }),
        content: `<div class="arn-card"><p>${esc(shownName(this))} took ${dmg} damage: concentration holds (${steady} or less never breaks it).</p></div>` });
    } else if (dmg > 0 && this.effects.some(e => e.flags?.[SYS]?.concentration)) {
      const dc = Math.max(10, Math.floor(dmg / 2));
      ChatMessage.create({
        speaker: ChatMessage.getSpeaker({ actor: this }),
        content: `<div class="arn-card"><header class="arn-card-title">${esc(shownName(this))}: hold concentration?</header>
          <p>Took ${dmg} damage. Fortitude save, DC ${dc} (10 or half the damage).${disrupt ? ` <strong>${esc(disruptName(disrupt))}:</strong> ${disruptName(disrupt) === "Spellbreaker" ? "a Spellstrike hit" : "the Weave falters"}, Disadvantage.` : ""}</p>
          <button type="button" class="arn-save-btn" data-save="fort" data-dc="${dc}" data-concentration="1"${disrupt ? ` data-disrupted="${esc(disruptName(disrupt))}"` : ""} data-actor-uuid="${this.uuid}"><i class="fa-solid fa-shield-halved"></i> Roll Fortitude save</button></div>`
      });
    }
    // "Goblin takes 9 damage: 7 slashing, 2 fire (resists fire)", or "Goblin takes 7 slashing damage".
    const typed = taken.filter(x => x.amount > 0 || taken.length === 1);
    const kinds = typed.length > 1 ? `damage: ${typed.map(x => `${x.amount} ${x.type || "untyped"}`).join(", ")}` : `${typed[0]?.type ? `${typed[0].type} ` : ""}damage`;
    const what = `${shownName(this)} takes ${rolledDmg} ${subdual ? "non-lethal " : ""}${kinds}${lines.length ? ` (${lines.join(", ")})` : ""}${after.length ? `; ${toHp} to HP after ${after.join(" and ")}` : ""}`;
    const ko = subdual && value > 0 && (Number(this.flags?.[SYS]?.subdual) || 0) >= value;
    // A solo's real HP after the update (a new phase at full HP, or held at 1 for the round).
    const shown = soloNow ? Number(this.system.attributes.hp.value) : value;
    const phaseAfter = soloNow ? phaseOf(this) : 0;
    const down = soloNow && phaseAfter > phaseBefore ? ` and starts phase ${phaseAfter} of 3 at full HP`
      : soloNow && value <= 0 && shown >= 1 && before > 0 ? " and is held at 1 HP (it changed phase this round)"
      : value <= 0 && before > 0 ? " and goes down" : ko ? " and is knocked out" : "";
    return { text: `${what}. HP ${shown}/${soloNow ? Number(this.system.attributes.hp.max) : maxHp}${subdual ? `, non-lethal ${Number(this.flags?.[SYS]?.subdual) || 0}` : ""}`, line: `${what}${down}` };
  }

  /**
   * Keep Unconscious and Dead in step with HP, whoever changed it (damage, healing or a number typed on the sheet).
   * Monsters die at 0. Characters fall unconscious at 0 or below, bleed below 0 until stabilised, and die at
   * their death threshold.
   */
  async _syncDowned(prev) {
    if (!["character", "npc"].includes(this.type) || this.getFlag?.(SYS, "transform")) return;
    const hp = this.system.attributes.hp.value;
    const st = statusesOf(this);
    const on = id => (st.has(id) ? null : toggleCondition(this, id, true, id === "dead" ? { overlay: true } : {}).catch(() => null));
    // Taking a condition off removes only the plain condition, never a spell's effect that carries it (Sleep).
    const off = async id => {
      if (!st.has(id)) return;
      const plainId = CONFIG.statusEffects?.find(s => s.id === id)?._id;
      const plain = this.effects.filter(e => (e.statuses?.has?.(id) ?? e.statuses?.includes?.(id)) && (e.id === plainId || (!e.origin && (e.statuses?.size ?? e.statuses?.length ?? 0) === 1)));
      if (plain.length) await this.deleteEmbeddedDocuments("ActiveEffect", plain.map(e => e.id)).catch(() => null);
    };
    if (this.type === "npc") {
      // Defeated in the combat tracker too, so its turns are skipped (and back if it's healed).
      // Only when HP crosses 0, so a GM's manual "defeated" (or undefeated) mark isn't undone by every scratch.
      const defeated = hp <= 0;
      const crossed = prev === undefined || prev === null ? true : (Number(prev) > 0) !== (hp > 0);
      // Every encounter it's in, not only the one this client's tracker shows.
      if (crossed) for (const c of combatantsOf(this, { all: true }).filter(c => c.actor === this || !c.token?.actorLink)) {
        if (c.defeated !== defeated && c.isOwner) await c.update({ defeated }).catch(() => null);
      }
      if (defeated) return on("dead");
      return off("dead");
    }
    // No longer dying (stable, at 0 or more, or dead): the next time they're dying brings a new Last Chance.
    if (this.getFlag?.(SYS, "lastChance") && (hp >= 0 || hp <= this.system.attributes.deathAt || this.system.attributes.stable)) {
      await this.update({ ...unset(`flags.${SYS}.lastChance`) }).catch(() => null);
    }
    const deathAt = this.system.attributes.deathAt;
    if (hp <= deathAt) {
      await off("unconscious");
      return on("dead");
    }
    if (hp <= 0) {
      await off("dead");
      await on("unconscious");
      // Hurt again while stable: the bleeding starts again.
      if (this.system.attributes.stable && prev !== undefined && hp < prev && hp < 0) await this.update({ "system.attributes.stable": false });
      return;
    }
    // Back above 0: wake up and stop being dead (only the plain conditions from going down).
    if (prev === undefined || prev <= 0) {
      await off("dead");
      if (prev !== undefined) await off("unconscious");
    }
    if (this.system.attributes.stable) await this.update({ "system.attributes.stable": false });
  }

  /**
   * Last Chance: burn 1 Luck for a Fortitude save, DC 10. A success stabilises the character. Once each time they're
   * dying (Kieran, 28 Oct 2026: "once per dying episode"): after a failure only an ally (or the Spare the Dying cantrip) can stabilise
   * them. Stabilised, healed to 0 or more, or dead, the next time they're dying is a new chance.
   */
  async lastChance(event) {
    if (this.type !== "character" || this.system.attributes.state !== "dying") return ui.notifications.warn(`${this.name} isn't dying.`);
    // A second click while the first is still on its way: one roll per Luck.
    if (this._lastChanceBusy) return;
    if (this.getFlag(SYS, "lastChance")) return ui.notifications.warn(`${this.name} has had their Last Chance this time: only an ally (a Wisdom check, DC 10) or the Spare the Dying cantrip can stabilise them now.`);
    if ((this.system.luck?.value ?? 0) < 1) return ui.notifications.warn(`${this.name} has no Luck left to burn.`);
    this._lastChanceBusy = true;
    try { await this._lastChanceRoll(event); } finally { this._lastChanceBusy = false; }
  }
  async _lastChanceRoll(event) {
    await payBurnedLuck(this, 1, { [`flags.${SYS}.lastChance`]: true });
    const msg = await this.rollSave("fort", event, { dc: 10, source: "Last Chance (1 Luck burned)" });
    const f = msg?.flags?.[SYS] ?? {};
    const ok = lastChanceOk(f);
    // Kept on the card: Advantage or Disadvantage pressed afterwards works it out again (redo.mjs).
    if (msg?.canUserModify?.(game.user, "update")) await msg.setFlag(SYS, "lastChanceOk", ok).catch(() => null);
    if (ok) await this.update({ "system.attributes.stable": true, ...unset(`flags.${SYS}.lastChance`) });
    ChatMessage.create({ speaker: ChatMessage.getSpeaker({ actor: this }), content: `<div class="arn-card"><p>${esc(this.name)} ${ok ? "is stabilised and stops bleeding." : "is still dying. That was their Last Chance this time: only an ally (a Wisdom check, DC 10) or the Spare the Dying cantrip can stabilise them now."}</p></div>` });
  }

  /** An ally's successful Wisdom check (DC 10), the Spare the Dying cantrip, or the GM's say-so. */
  async stabilise() {
    if (this.type !== "character" || !game.user.isGM) return;
    await this.update({ "system.attributes.stable": true, ...unset(`flags.${SYS}.lastChance`) });
    ChatMessage.create({ speaker: ChatMessage.getSpeaker({ actor: this }), content: `<div class="arn-card"><p>${esc(this.name)} is stabilised and stops bleeding.</p></div>` });
  }

  /** Raise a class by one level (the sheet's up-arrow). */
  levelUp(cls) {
    if (!cls) return;
    return setClassLevel(this, cls, cls.system.levels + 1);
  }

  /** Set a class to any level (the sheet's level box). */
  setClassLevel(cls, level) {
    return setClassLevel(this, cls, level);
  }

  /**
   * Rest. A long rest restores spell slots and 1/long rest abilities, ends temporary HP and removes
   * one level of Exhaustion. Healing depends on where: a safe haven heals the largest Hit Die + Con
   * (rolled once per stay, negative Con counts as 0) each night; outdoors heals 1 HP, or the Con
   * modifier (minimum 1) with shelter. Luck never recovers. Armour isn't checked: it's assumed to come off for the
   * night, and the GM rules otherwise (Kieran, 25 Oct 2026).
   */
  async rest() {
    if (this.type !== "character") return;
    if (!(await confirmRestInFight(this))) return;
    const haven = this.system.rest.haven;
    const where = await DialogV2.wait({
      window: { title: `${this.name}: Rest` },
      content: `<p>Where are you resting?</p>
        <ul class="arn-help-list">
          <li><strong>Safe haven</strong> (town, inn, stronghold): heal your largest Hit Die + Con each night, rolled once per stay${haven ? ` (this stay: ${haven} HP a night)` : ""}.</li>
          <li><strong>Camp with shelter</strong> (tent, bedroll): heal your Con modifier, minimum 1.</li>
          <li><strong>Camp in the open</strong>: heal 1 HP.</li>
        </ul>`,
      buttons: [
        { action: "haven", label: "Safe haven", icon: "fa-solid fa-house" },
        { action: "shelter", label: "Camp, shelter", icon: "fa-solid fa-campground", default: true },
        { action: "open", label: "Camp, open", icon: "fa-solid fa-moon" }
      ],
      rejectClose: false
    });
    if (!where) return;
    return this.restAt(where);
  }

  /**
   * Rest at a place ("haven", "shelter" or "open") with no dialog. Posts its own card unless `quiet`; returns a
   * one-line summary either way (the party sheet's Rest the party puts every member's line on one card).
   */
  async restAt(where, { quiet = false } = {}) {
    if (this.type !== "character") return "";
    // A long rest lets a slain pact servant be called again (Warlock, Pact Summons).
    if (this.getFlag(SYS, "pactSlain")) await this.unsetFlag(SYS, "pactSlain").catch(() => null);
    // The Warlock's Bound Servants come back with a long rest (HB v0.10.103).
    if (this.getFlag(SYS, "pactBound")) await this.unsetFlag(SYS, "pactBound").catch(() => null);
    // What lasts until the next long rest in an Artificer's workshop ends (ledgers.mjs, R-F50).
    await (await import("./ledgers.mjs")).afterRest(this).catch(err => console.warn("Arneyan | workshop", err));
    // A 20th-level Sorcerer's second Metamagic option on one spell comes back (metamagic.mjs).
    if (this.getFlag(SYS, "metamagicTwice")) await this.unsetFlag(SYS, "metamagicTwice").catch(() => null);
    const haven = this.system.rest.haven;
    const con = this.system.abilities.con.mod;
    let heal = 0;
    let note = "";
    // (restedAt: what lasts until this creature's next long rest ends: wizardkits.mjs.)
    const updates = { [`flags.${SYS}.restedAt`]: Date.now() };
    const rolls = [];
    if (where === "haven") {
      heal = haven;
      if (!heal) {
        const dice = this.items.filter(i => i.type === "class").map(c => Number(c.system.hitDie.slice(1)));
        const largest = Math.max(4, ...dice);
        const r = await new Roll(`1d${largest}`).evaluate();
        rolls.push(r);
        heal = r.total + Math.max(0, con);
        updates["system.rest.haven"] = heal;
        note = ` (rolled d${largest}: ${r.total}, + Con, for every night of this stay)`;
      }
    } else {
      updates["system.rest.haven"] = 0;
      heal = where === "shelter" ? Math.max(1, con) : 1;
    }
    // On top of the usual (the Monk's Fast Healing: 1 HP per Monk level, books v0.10.38).
    const more = this.mods?.parts?.("rest.heal") ?? [];
    const plus = Math.max(0, Math.floor(more.reduce((t, p) => t + (Number(p.value) || 0), 0)));
    if (plus) { heal += plus; note += ` (${more.map(p => `${p.label || "a feature"} +${Math.floor(Number(p.value) || 0)}`).join(", ")})`; }
    const hp = this.system.attributes.hp;
    const max = hp.effectiveMax ?? hp.max;
    updates["system.attributes.hp.value"] = Math.min(max, Math.max(hp.value, 0) + heal);
    updates["system.attributes.hp.temp"] = 0;
    // A full rest heals all non-lethal damage (Codex v0.10.0, Subdual Damage).
    const hadSubdual = Number(this.flags?.arneyan?.subdual) > 0;
    if (hadSubdual) updates["flags.arneyan.subdual"] = 0;
    const hadExhaustion = this.system.attributes.exhaustion > 0;
    updates["system.attributes.exhaustion"] = Math.max(0, this.system.attributes.exhaustion - 1);
    await this.update(updates);
    // Spell slots and daily abilities.
    const items = [];
    for (const c of this.items.filter(i => i.type === "class")) items.push({ _id: c.id, "system.slotsUsed": Array(10).fill(0) });
    // A Wizard writes the day's spells into its slots (wizard.mjs): a card with the button, every slot unused.
    if (this.items.some(i => i.type === "class" && /^(wizard|spellblade|necromancer)\b/i.test(i.name))) (await import("./wizard.mjs")).restWizard(this).catch(err => console.warn("Arneyan | wizard", err));
    for (const a of this.items.filter(i => ["ability", "feat"].includes(i.type) && ["day", "rest", "encounter"].includes(i.system.uses?.per) && i.system.uses.max > 0)) {
      items.push({ _id: a.id, "system.uses.value": a.system.uses.max });
    }
    // Options with their own daily count (Animate Dead's free corpses): refilled. Weekly and monthly ones stay.
    for (const a of this.items.filter(i => i.flags?.[SYS]?.actUsed)) {
      const daily = new Set((a.system.activities ?? []).filter(x => x.per === "day").map(x => String(x.name ?? "").toLowerCase().replace(/[^a-z0-9]+/g, "-")));
      const row = items.find(r => r._id === a.id) ?? (items.push({ _id: a.id }), items.at(-1));
      for (const k of Object.keys(a.flags[SYS].actUsed)) if (daily.has(k)) row[`flags.${SYS}.actUsed.${k}`] = 0;
    }
    // Burned points (Spellburn, HB v0.10.86): 3 back in all, 6 from 6th Sorcerer level (Blood Burn).
    const src = this._source.system.abilities ?? {};
    const sorcLevel = this.items.find(i => i.type === "class" && /^sorcerer\b/i.test(i.name))?.system?.levels ?? 0;
    const back = burnRecovery({ str: src.str?.burn, dex: src.dex?.burn, con: src.con?.burn }, sorcLevel);
    const unburned = back.str + back.dex + back.con;
    if (unburned) await this.update(Object.fromEntries(BURNABLE.filter(k => back[k]).map(k => [`system.abilities.${k}.burn`, (Number(src[k]?.burn) || 0) - back[k]])));
    const burnedBack = unburned ? `, ${unburned} burned point${unburned === 1 ? "" : "s"} back (${BURNABLE.filter(k => back[k]).map(k => `${ARNEYAN.abilityAbbr?.[k] ?? k} ${back[k]}`).join(", ")})` : "";
    for (const b of this.items.filter(i => i.flags?.[SYS]?.burnsToday)) {
      const row = items.find(r => r._id === b.id) ?? (items.push({ _id: b.id }), items.at(-1));
      row[`flags.${SYS}.burnsToday`] = 0;
    }
    if (items.length) await this.updateEmbeddedDocuments("Item", items);
    // Dawn: staffs regain charges (Catalogue, magic item rules).
    const recharged = await rechargeAtDawn(this);
    const label = { haven: "in a safe haven", shelter: "in camp with shelter", open: "in the open" }[where];
    const line = `${this.name}: +${heal} HP${hadSubdual ? ", non-lethal damage gone" : ""}${hadExhaustion ? ", one Exhaustion level off" : ""}${burnedBack}${recharged.length ? `; ${recharged.join("; ")}` : ""}.`;
    if (quiet) return line;
    ChatMessage.create({
      speaker: ChatMessage.getSpeaker({ actor: this }), rolls,
      content: `<div class="arn-card"><header class="arn-card-title">${this.name} rests ${label}</header>
        <p>Heals <strong>${heal} HP</strong>${note}. Spell slots and daily abilities restored, temporary HP gone${hadSubdual ? ", all non-lethal damage healed" : ""}${hadExhaustion ? ", one level of Exhaustion removed" : ""}${burnedBack}. Luck does not recover with rest.</p>${recharged.length ? `<p>At dawn: ${recharged.map(esc).join("; ")}.</p>` : ""}</div>`
    });
  }

  /** Long rest shortcut kept for macros. */
  longRest() {
    return this.rest();
  }
}

/** A feature that keeps its owner up by itself (Relentless Endurance, Grit): its use spent, what posts its card, with Undo, returned. */
async function keptUp(item, text) {
  const receipt = startReceipt(item), before = item.usesCount;
  const left = Math.max(0, (Number(item.system.uses.value) || 0) - 1);
  await item.update({ "system.uses.value": left });
  noteSpend(item, { t: "uses", uuid: item.uuid, n: 1, label: "uses" });
  return () => spendCard(item, { cost: costText(before, 1), text, receipt });
}

/** Pools with a name of their own: used straight from the feature (a signature blast), the cost still says the name. */
const POOL_NAMES = new Set(["Patron Favour", "Ingenuity Points", "Ki", "Glamour"]);

/** "1st", "2nd", "13th". */
const ordinalOf = n => `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] ?? "th"}`;

/**
 * A class or kit feature's source line (the Sheet & Card Standard, R-F67): "Warlock 1st · Pact of the Chain" for a kit
 * feature ("Pact of the Chain (Warlock)"), "Rogue 1st" for a class one, "" with no class. Pure, for tests.
 */
export function sourceLine(className, level) {
  const from = String(className ?? "").trim();
  if (!from) return "";
  const m = from.match(/^(.*?)\s*\(([^()]+)\)\s*$/);
  const cls = m ? m[2].trim() : from, kit = m ? m[1].trim() : "";
  const lv = Number(level) > 0 ? ` ${ordinalOf(Number(level))}` : "";
  return `${cls}${lv}${kit ? ` · ${kit}` : ""}`;
}

/**
 * An ancestry trait's source line (R-F67): "Bugbear ancestry", "Goliath ancestry · Jotunas Goliath". A bracket that is
 * part of the ancestry's own name stays with it ("Nu'Dravi (Drow) ancestry"). Pure, for tests.
 */
export function ancestryLine(className) {
  const from = String(className ?? "").trim();
  if (!from) return "Ancestry trait";
  const m = from.match(/^(.*?)\s*\(([^()]+)\)\s*$/);
  return m && !/^(Nu'Dravi|Deep Gnomes?)\b/i.test(from) ? `${m[1].trim()} ancestry · ${m[2].trim()}` : `${from} ancestry`;
}

/** Ancestry traits the books name after something other than what you use: what their cards are called. */
const TRAIT_CARDS = { "Draconic type": "Breath Weapon", "Innate Dancing Lights at will": "Innate spells" };

export class ArneyanItem extends Item {
  /**
   * What a card calls this when it's used: its name, but an ancestry trait whose name is only its first words ("Once per
   * encounter") goes by the one thing it does ("Bonus damage").
   */
  get cardName() {
    const s = this.system ?? {};
    if (this.type !== "ability" || s.kind !== "ancestry") return this.name;
    return TRAIT_CARDS[this.name] ?? (!s.toggle && s.activities?.length === 1 && s.activities[0].name ? s.activities[0].name : this.name);
  }

  /** Where a feature or feat comes from and the level it arrives at, for sheets and chat ("Cleric · Level 3"). */
  get levelLabel() {
    const sys = this.system ?? {};
    if (this.type === "ability") {
      if (sys.kind === "ancestry") return ancestryLine(sys.className);
      // A custom ability with no class or kit says nothing (no "Level 1" for something made by hand).
      // The standard's source line (R-F67): "Warlock 1st · Pact of the Chain", "Rogue 1st".
      return sourceLine(sys.className, sys.level);
    }
    if (this.type === "feat") return ["Feat", [sys.path, ...(sys.alsoPaths ?? [])].filter(Boolean).join(", "), sys.levelTaken > 0 ? `taken at level ${sys.levelTaken}` : ""].filter(Boolean).join(" · ");
    if (this.type === "kit") return [sys.className, "Kit"].filter(Boolean).join(" · ");
    return "";
  }


  /** Unidentified gear: players see a plain name and description until the GM reveals it (PF2e's mystified items). */
  prepareDerivedData() {
    super.prepareDerivedData();
    const s = this.system;
    // Pact pick (Sculptor and Blade, 3rd; HB v0.10.136): one more invocation from the Pact (a Mark, a Blade invocation).
    if (this.name === "Eldritch Invocations" && s?.optionChoice && this.actor?.items?.some?.(i => i.type === "ability" && /^pact pick/i.test(i.name))) {
      const pact = pactOf(this.actor);
      s.optionChoice.extra = pact === "Sculptor" || pact === "Blade" ? 1 : 0;
    }
    // Hedge Wizard's Home-Made Spell: the change chosen as the slots were written (wizard.mjs).
    if (this.type === "spell" && this.actor?.type === "character") applyHomeMade(this);
    if (s?.identified === false && game.user && !game.user.isGM) {
      this.name = s.unidentifiedName || `Unidentified ${{ weapon: "weapon", armour: "armour", equipment: "item" }[this.type] ?? "item"}`;
      s.description = s.unidentifiedDescription || "<p>You haven't worked out what this is yet. Identify reveals one property per casting.</p>";
    }
  }

  async _preUpdate(changes, options, user) {
    if ((await super._preUpdate(changes, options, user)) === false) return false;
    // Uses back to full (a rest, a new encounter, a new session): the uses bought with Luck this period start again.
    const usesNow = foundry.utils.getProperty(changes, "system.uses.value");
    // (Any update setting it to full counts: a rest writes full even when the free use was never spent.)
    // Not an Undo (usecard.mjs): it gives a use back, not a new day.
    if (usesNow !== undefined && !options?.arneyanUndo && this.flags?.[SYS]?.luckBought && Number(usesNow) >= (Number(this.system.uses?.max) || 0))
      foundry.utils.setProperty(changes, `flags.${SYS}.luckBought`, 0);
    // A new attribute pick undoes the 18 cap's move (the new pick is checked against the cap afresh).
    const pickNow = foundry.utils.getProperty(changes, "system.abilityChoice.value");
    if (pickNow !== undefined && pickNow !== this.system.abilityChoice?.value && this.system.abilityChoice?.moved
      && foundry.utils.getProperty(changes, "system.abilityChoice.moved") === undefined) {
      foundry.utils.setProperty(changes, "system.abilityChoice.moved", "");
    }
    const tier = foundry.utils.getProperty(changes, "system.tier");
    if (this.type === "skill" && this.parent instanceof Actor && tier && tier !== this.system.tier) {
      // A Knack comes only from an ancestry at creation: a trained skill can't be turned into one (it would give back
      // its slots for nothing). The GM may, to correct a sheet.
      if (tier === "knack" && !user?.isGM) {
        if (user?.id === game.user.id) ui.notifications.warn(`${this.name}: a Knack comes from your ancestry at creation; a trained skill can't become one.`);
        for (const app of new Set([this._sheet, ...Object.values(this.apps ?? {})])) if (app?.rendered) app.render();
        return false;
      }
      // A higher tier costs the slots between them (Trained to Master one, a Knack to Trained one, to Master two).
      const more = skillCost(tier) - skillCost(this.system.tier);
      if (more > 0 && !(await skillSlotOk(this.parent, more, `Making ${this.name} ${ARNEYAN.skillTiers[tier] ?? tier}`, user))) {
        // Refused: redraw the open sheet so its Training select goes back to what it was.
        for (const app of new Set([this._sheet, ...Object.values(this.apps ?? {})])) if (app?.rendered) app.render();
        return false;
      }
    }
  }

  /**
   * Skills added to a character, checked as one batch (several dropped or created at once): one of each, and only as
   * many as the slots allow (a Master takes two). The GM is asked once for the lot; a player keeps those that fit.
   */
  static async _preCreateOperation(documents, operation, user) {
    if ((await super._preCreateOperation?.(documents, operation, user)) === false) return false;
    const actor = operation?.parent;
    if (!(actor instanceof Actor) || actor.type !== "character" || operation.arneyanGrant) return;
    const skills = documents.filter(d => d.type === "skill" && !actor.items.has(d.id));
    if (!skills.length) return;
    const plan = planSkills(actor, skills);
    const drop = new Set(plan.dupes);
    if (plan.dupes.length && user?.id === game.user.id) {
      ui.notifications.warn(`${actor.name} already has ${[...new Set(plan.dupes.map(d => d.name))].join(", ")}. To improve a skill, set it to Master.`);
    }
    if (plan.over.length) {
      const what = [...plan.fit, ...plan.over].map(d => d.name).join(", ");
      if (!(await skillSlotOk(actor, plan.cost, what, user))) for (const d of plan.over) drop.add(d);
    }
    for (let i = documents.length - 1; i >= 0; i--) if (drop.has(documents[i])) documents.splice(i, 1);
    if (!documents.length) return false;
  }

  async _preCreate(data, options, user) {
    if ((await super._preCreate(data, options, user)) === false) return false;
    // The world update's fingerprints (migrate.mjs): what this item's mechanics were in the compendium it came from.
    const stored = this._source ?? this;
    if (!stored.flags?.arneyan?.synced && !options?.arneyanMigration) {
      try { const st = await stampOnCreate(stored); if (st) this.updateSource({ "flags.arneyan.synced": st }); } catch (err) { console.warn("Arneyan | fingerprint", err); }
    }
    // The world update's copy of what it replaced belongs to the item it was taken from, not to copies of it.
    if (stored.flags?.arneyan?.before && !options?.arneyanMigration) this.updateSource({ ...unset("flags.arneyan.before") });
    // A lit torch handed to someone else arrives unlit.
    if (this.system?.light?.lit && !options.arneyanGrant) this.updateSource(putOutData(this.system.light));
    const actor = this.parent;
    if (!(actor instanceof Actor) || actor.type !== "character") return;
    // A feat new to the character records the level it was taken at (options.arneyanKeepLevel keeps the one it has).
    if (this.type === "feat" && !actor.items.has(this.id) && !options.arneyanKeepLevel) this.updateSource({ "system.levelTaken": actor.system.level || 0 });
    // Where the 18 cap moved a feat's bonus belongs to the character it was moved on: a copy dragged to another starts
    // again (and is asked afresh if it goes past 18 there). A whole duplicated or imported character keeps its own.
    // A Luck feat (Fated Survivor) new to this character: a fresh record, so it gives its +1 (a copy dragged from another
    // sheet starts over; one arriving with its actor, or by import or update, keeps what it has).
    if (this.type === "feat" && LUCK_FEATS[this.name] && actor?.type === "character" && !options.arneyanMigration && !options.arneyanImport && !actor.items.has(this.id)) {
      this.updateSource({ "flags.arneyan.luck": newLuckRecord(this._source.system?.levelTaken || actor.system?.level || 1) });
    }
    if (this.type === "feat" && this.system.abilityChoice?.moved && !options.arneyanMigration && !options.arneyanImport && !actor.items.has(this.id)) this.updateSource({ "system.abilityChoice.moved": "" });
    // Skills: one of each, and only as many as the slots allow; checked for the whole batch in _preCreateOperation.
    // A count worked out from a formula (Flèche: Dexterity modifier a day) starts full.
    if (this.system?.uses?.formula && !actor.items.has(this.id)) {
      const n = formulaUsesFor(actor, this);
      if (n !== null) this.updateSource({ "system.uses.value": n });
    }
    // An import (import.mjs) sets classes, ancestries and spells' classes itself.
    if (options.arneyanImport) return;
    if (this.type === "class") {
      // Items arriving with their actor (duplicating or importing a character) are left as they are.
      if (actor.items.has(this.id)) return;
      // Dropping a class the character already has raises that class by a level instead.
      const existing = actor.items.find(i => i.type === "class" && i.name === this.name && i.id !== this.id);
      if (existing) {
        if (user.id === game.user.id) setClassLevel(actor, existing, existing.system.levels + 1);
        return false;
      }
      this.updateSource({ "system.levels": 1, "system.hpRolls": [], "system.luckGains": [], "system.slotsUsed": [], "system.extraSlots": [], "flags.arneyan.fresh": true });
    }
    if (this.type === "ancestry" && !actor.items.has(this.id)) {
      // Dropped on (not arriving with an imported or duplicated character): set it up, starting clean.
      this.updateSource({ "flags.arneyan.fresh": true, ...unset("flags.arneyan.ancestry"), name: this.name.replace(/\s*\(.*\)$/, "") });
    }
    if (this.type === "spell" && !this.system.className) {
      // Cast it as the first class on this character whose list has it.
      const lists = this.system.classes ?? [];
      const caster = actor.items.find(i => i.type === "class" && i.system.castingAbility && lists.some(l => i.name === l || i.name.startsWith(l + " ")));
      if (caster) this.updateSource({ "system.className": caster.name });
    }
  }

  async _onCreate(data, options, userId) {
    super._onCreate(data, options, userId);
    const actor = this.parent;
    // An attribute bonus of the player's choice (Will of Iron, a Fighter's Attribute Bonus): ask the one who added it,
    // granted by a level up too. Nothing picked (Later, or closed): no bonus yet, and the sheet shows "Choose attribute".
    // A new character's 1st-level steps go first: the question waits until they're over (and isn't asked if it was
    // answered or the item removed meanwhile).
    const ask = (needs, prompt, what, { atLevelEnd = false } = {}) => {
      if (userId !== game.user.id || !(actor instanceof Actor) || actor.type !== "character" || options.arneyanNoChoice || !needs(this)) return;
      const run = () => (actor.items.has(this.id) && needs(this) ? prompt(this) : null);
      const wait = firstLevelSetupRunning(actor);
      // Granted by a level up: that level change asks once it's over (setClassLevel), not in the middle of it.
      if (atLevelEnd && !wait && levelChangeRunning(actor)) return;
      (wait ? wait.then(run) : Promise.resolve(run())).catch(err => console.warn(`Arneyan | ${what} choice`, err));
    };
    ask(needsAbilityChoice, promptAbilityChoice, "attribute");
    // The same for a weapon of the player's choice (Weapon Specialisation): Later leaves its rules as reminders.
    ask(needsWeaponChoice, promptWeaponChoice, "weapon");
    // Options of the player's choice (Elemental Mastery's element, Eldritch Invocations).
    ask(needsOptionChoice, promptOptionChoice, "option", { atLevelEnd: true });
    // A creation feat's attribute bonus over 18 (Toughness's +1 Con on a Con 18 character): where it goes instead.
    ask(i => !!creationOverflow(i), promptCreationOverflow, "creation cap");
    // A feat that raises Luck (Fated Survivor), new to the sheet: its +1, once the 1st-level setup (which rolls
    // Starting Luck) is over; during a level change, that change syncs it at the end.
    if (userId === game.user.id && this.type === "feat" && LUCK_FEATS[this.name] && actor instanceof Actor && actor.type === "character"
      && this.flags?.arneyan?.luck?.units === 0) {
      // The 1st-level setup (it holds the level lock too) first: its Luck roll, then the +1 on top.
      const wait = firstLevelSetupRunning(actor);
      if (wait || !levelChangeRunning(actor)) {
        (wait ? wait.catch(() => {}) : Promise.resolve()).then(() => (actor.items.has(this.id) ? syncLuckFeats(actor) : null))
          .catch(err => console.warn("Arneyan | Luck feat", err));
      }
    }
    // Skilled (books v0.10.47, K54; HB 0.10.95: two skills at Trained, or one made Master) when it's taken, however it arrives (a feat level, the 1st-level
    // setup, a drag onto the sheet); never for an import, a grant or the update.
    if (userId === game.user.id && this.type === "feat" && this.name === "Skilled" && actor instanceof Actor && actor.type === "character"
      && !options.arneyanGrant && !options.arneyanImport && !options.arneyanMigration) {
      const wait = firstLevelSetupRunning(actor);
      (wait ? wait.catch(() => {}) : Promise.resolve()).then(() => (actor.items.has(this.id) ? promptSkill(actor, actor.system.level, { skilled: true }) : null))
        .catch(err => console.warn("Arneyan | Skilled", err));
    }
    if (userId !== game.user.id || !(actor instanceof Actor) || actor.type !== "character" || options.arneyanGrant) return;
    if (this.type === "class") {
      if (!this.flags.arneyan?.fresh) return;
      const classes = actor.items.filter(i => i.type === "class");
      if (classes.length === 1) {
        await this.update({ ...unset("flags.arneyan.fresh") });
        return firstLevelSetup(actor, this);
      }
      // A new class for a multiclass character: its 1st level is a normal level up.
      await this.update({ "system.levels": 0, ...unset("flags.arneyan.fresh") });
      const done = await setClassLevel(actor, this, 1);
      if (done === false && actor.items.has(this.id)) {
        ui.notifications.info(`${this.name} was not added.`);
        await this.delete({ arneyanGrant: true });
      }
      return;
    }
    if (this.type === "kit") return syncKitFeatures(actor, this);
    if (this.type === "ancestry") {
      if (!this.flags.arneyan?.fresh) return;
      await this.update({ ...unset("flags.arneyan.fresh") });
      const old = actor.items.filter(i => i.type === "ancestry" && i.id !== this.id).map(i => i.id);
      if (old.length) await actor.deleteEmbeddedDocuments("Item", old);
      await actor.update({ "system.attributes.speed": this.system.speed, "system.details.size": this.system.size, "system.details.senses": this.system.vision ?? "" });
      if (!options.arneyanSkipSetup) await ancestrySetup(actor, this, { replacing: old.length > 0 });
    }
  }

  _onUpdate(changed, options, userId) {
    super._onUpdate(changed, options, userId);
    // An attribute just picked (Steady Hand: Strength) that a new character's 18 cap stops: ask where it goes.
    if (userId === game.user.id && !options.arneyanMigration && !options.arneyanNoChoice && foundry.utils.hasProperty(changed, "system.abilityChoice.value") && creationOverflow(this)) {
      promptCreationOverflow(this).catch(err => console.warn("Arneyan | creation cap", err));
    }
  }

  _onDelete(options, userId) {
    super._onDelete(options, userId);
    const actor = this.parent;
    if (userId !== game.user.id || !(actor instanceof Actor) || options.arneyanGrant) return;
    if (this.type === "class" || this.type === "kit" || this.type === "ancestry") removeGrants(actor, this);
    // A Luck feat removed: what it added comes off.
    if (this.type === "feat" && actor.type === "character" && LUCK_FEATS[this.name]) removeLuckFeat(actor, this).catch(() => {});
    // A character that loses an ancestry has had one: the next isn't part of making it (no 18 cap past 1st level).
    if (this.type === "ancestry" && actor.type === "character" && !actor.flags?.arneyan?.hadAncestry) actor.update({ "flags.arneyan.hadAncestry": true }).catch(() => {});
  }

  /** Post the item to chat, or roll it where that makes sense. */
  async use(event) {
    const actor = this.actor;
    // Contests, Unarmed Strike and features used out of turn (combat.mjs).
    const handled = await combatUse(this, event);
    if (handled !== undefined) return handled;
    if (["spell", "ability", "feat"].includes(this.type) && this._forsakenBlocked()) return null;
    switch (this.type) {
      case "weapon": {
        // A monster's "Claw ×2" (or "2 attacks"): every attack in one click, each its own card. Alt rolls just one.
        const n = attacksOf(this);
        if (!actor || actor.type !== "npc" || event?.altKey || (n <= 1 && !packHunter(actor))) return actor?.rollAttack(this, event);
        let last = null;
        for (let k = 1; k <= n; k++) {
          const msg = await actor.rollAttack(this, event, n > 1 ? { label: `Attack ${k} of ${n}` } : {});
          if (!msg) break;
          last = msg;
        }
        // Pack Hunter (Pact of the Chain, 7th): the servant makes one more attack, with a Disadvantage nothing cancels.
        if (last && packHunter(actor)) last = await actor.rollAttack(this, event, { label: "Pack Hunter (one more)", adv: { values: [-2], adv: [], dis: ["Pack Hunter (no Advantage cancels it)"] } }) ?? last;
        return last;
      }
      case "skill": return actor?.rollSkill(this, event);
      case "spell": {
        // Books v0.10.49 (K56): a grappled caster can't perform somatic components (only spells with no S).
        if (actor && hasSomatic(this.system.components) && (actor.effects.some(e => !e.disabled && e.flags?.[SYS]?.grappledBy) || statusesOf(actor, { also: false }).has("grappled"))) {
          ui.notifications.warn(`${actor.name} is grappled and can't perform somatic components: only spells with no S component.`);
          if (!game.user.isGM) return null;
        }
        return this._castSpell(event);
      }
      case "ability": {
        // Villain actions (M&T v0.10.50): not while it can't act, one a round; then its second turn is skipped.
        if (!villainNo(this)) return this._useAbility(event);
        if (!villainGate(this)) return null;
        const before = Number(this.system.uses?.value);
        const round = this.actor?.getFlag?.(SYS, "villainRound") ?? null;
        const out = await this._useAbility(event);
        if (Number(this.system.uses?.value) < before) {
          await villainUsed(this);
          // Undo (usecard.mjs): its second turn comes back too.
          const now = this.actor?.getFlag?.(SYS, "villainRound") ?? null;
          const used = this._receipt?.card ?? messageOf(out);
          if (used && JSON.stringify(now) !== JSON.stringify(round)) await appendSpent(used, { t: "flag", uuid: this.actor.uuid, key: "villainRound", was: round, now });
        }
        return out;
      }
      // A feat with an active use (uses, options, a switch or effects) works as an ability does; the rest post their card.
      case "feat": return this._useAbility(event);
      case "equipment": return useEquipment(this, event);
      default: return this.toChat();
    }
  }

  /**
   * The item's card. `cost`: a use's cost line (R-F67), shown under the source line, before what it does; a card that
   * isn't a use (Show in chat) has none. The description is open, the buttons (`extraHtml`) under it.
   */
  async toChat(extraHtml = "", { flags = {}, cost = null, use = false, speaker = null, source = "", rolls = [] } = {}) {
    const description = await foundry.applications.ux.TextEditor.implementation.enrichHTML(tidyDescription(this.system.description, this), { rollData: this.actor?.getRollData?.() ?? {}, relativeTo: this });
    const content = await foundry.applications.handlebars.renderTemplate("systems/arneyan/templates/chat/item-card.hbs", {
      item: this, title: use ? this.cardName : this.name, config: ARNEYAN, description, extraHtml, open: true, source, cost: cost == null ? "" : costHtml(cost), page: this.system.source?.page, book: this.system.source?.book, url: this.system.source?.url
    });
    // Whispered only as a use (never Show in chat), and never with a button the players need (a save to roll).
    return ChatMessage.create({ speaker: speaker ?? ChatMessage.getSpeaker({ actor: this.actor }), content, ...(rolls.length ? { rolls } : {}), ...(use ? cardWhisper(this.actor, content) : {}), flags: { arneyan: { itemUuid: this.uuid, ...flags } } });
  }

  /** A use card's header: icon, title and the source line ("Warlock 1st · Pact of the Chain"). */
  _cardHead(title = this.name) {
    const src = this.levelLabel;
    return `<header class="arn-card-title"><img src="${esc(this.img)}" alt=""> <span>${esc(title)}</span></header>${src ? `<div class="arn-card-meta">${esc(src)}</div>` : ""}`;
  }

  /** Buttons for the chat card: save request, damage, effects. */
  _actionButtons({ dc = null, cl = 1, disrupt = "" } = {}) {
    const sys = this.system;
    const out = [];
    // A touch spell: an attack roll in place of the save (touch.mjs). One that only harms has its damage and effects
    // on the attack's card, for the creature it hits; a cure or a reversible spell keeps them here for an ally.
    const touch = isTouchAttack(this);
    const forAllies = touch && (CURES.has(this.name) || REVERSED_ONLY.has(this.name) || TOUCH_THEN_SAVE.has(this.name));
    if (touch) out.push(`<button type="button" class="arn-touch-attack" data-item-uuid="${this.uuid}" data-cl="${cl}" data-tooltip="d20 + BtH + casting modifier against the target's AC (${TOUCH_THEN_SAVE.has(this.name) ? "on a hit, the creature then makes its save" : "no save"}). An ally is touched automatically."><i class="fa-solid fa-hand-sparkles"></i> ${esc(touchLabel(this))}</button>`);
    if (touch && !forAllies) return out.concat(sys.template?.type && this.actor ? [areaButton(this, { actor: this.actor, dc, cl, formula: sys.damage ? this.damageFormulaLabel() : "", itemUuid: this.uuid })] : []).join("");
    if (sys.save && (!touch || TOUCH_THEN_SAVE.has(this.name))) {
      out.push(`<button type="button" class="arn-save-btn" data-save="${sys.save}" data-dc="${dc ?? ""}" data-source="${esc(this.cardName)}"${this.type === "spell" ? ' data-spell="1"' : ""}><i class="fa-solid fa-shield-halved"></i> ${ARNEYAN.saveTypes[sys.save]} save${dc ? ` DC ${dc}` : ""}</button>`);
      if (sys.saveEffect) out.push(`<p class="arn-save-effect">On a save: ${esc(sys.saveEffect)}</p>`);
    }
    if (sys.damage) {
      const heal = sys.damageType === "healing";
      out.push(`<button type="button" class="arn-item-damage" data-item-uuid="${this.uuid}"${disrupt ? ` data-disrupt="${esc(disruptName(disrupt))}"` : ""}><i class="fa-solid fa-${heal ? "heart" : "burst"}"></i> ${heal ? "Roll healing" : "Roll damage"}: ${esc(this.damageFormulaLabel())}${(() => { const p = WOUNDED_DICE[this.name] ?? this.flags?.arneyan?.woundedDice; return Array.isArray(p) && p[1] ? ` (${esc(p[1])}s against the hurt)` : ""; })()}</button>`);
      // Handbook v0.10.6: "a Cause Wounds spell heals an undead instead".
      if (heal && CURES.has(this.name) && !reverseBarred(this)) out.push(`<p class="arn-card-meta"><i class="fa-solid fa-skull"></i> Cast reversed on an undead, it heals: use Roll healing on it (no attack).</p>`);
    }
    // HB 0.10.179: a reversed form must fit the class's theme line.
    if (sys.reversible && reverseBarred(this)) out.push(`<p class="arn-card-meta"><i class="fa-solid fa-ban"></i> A ${esc(String(sys.className).replace(/\s*\(.*$/, ""))} can't cast it reversed.</p>`);
    if (sys.template?.type && this.actor) out.push(areaButton(this, { actor: this.actor, dc, cl, formula: sys.damage ? this.damageFormulaLabel() : "", itemUuid: this.uuid }));
    const noRev = reverseBarred(this);
    (sys.applies ?? []).forEach((e, i) => {
      if (e.target === "self") return;
      // The reversed form's effects (all of a reversed-only touch spell's: Remove Curse's curses), which this class can't cast.
      if (noRev && (REVERSED_ONLY.has(this.name) || /reversed/i.test(e.name ?? ""))) return;
      out.push(`<button type="button" class="arn-apply-effect" data-item-uuid="${this.uuid}" data-index="${i}" data-cl="${cl}"><i class="fa-solid fa-wand-sparkles"></i> Apply ${esc(e.name || this.name)} to targets</button>`);
    });
    return out.join("");
  }

  /**
   * Put this item's self effects on its owner; start concentration if needed. `fresh`: skip an effect of this item's
   * that is still on (a feature used again through another of its options doesn't stack a second copy).
   */
  async _applySelf(cl, { fresh = false, only = null, factor = 1 } = {}) {
    const actor = this.actor;
    if (!actor) return [];
    const created = [];
    const stat = () => ({ temp: Number(actor.system?.attributes?.hp?.temp) || 0, exhaustion: Number(actor.system?.attributes?.exhaustion) || 0 });
    const was = stat();
    for (const e of (this.system.applies ?? []).filter(x => x.target === "self" && (!only || only.has(x.name || this.name)))) {
      const name = e.name || this.name;
      if (fresh && (actor.effects ?? []).some?.(x => x.origin === this.uuid && x.name === name && !x.disabled)) continue;
      created.push(...await applyEffectTo([actor], await effectDataFor(e, this, { cl, caster: actor, factor })));
    }
    const conc = this.system.concentration ? await startConcentration(actor, this, created) : null;
    // For Undo (usecard.mjs): what it put on its user, and temporary HP or Exhaustion given outright.
    // (Concentration last: its end takes what it holds with it.)
    for (const e of [...created, conc]) if (e?.uuid) noteSpend(this, { t: "effect", uuid: e.uuid, label: e.name });
    const now = stat();
    for (const key of ["temp", "exhaustion"]) if (now[key] !== was[key]) noteSpend(this, { t: "stat", uuid: actor.uuid, key, was: was[key], now: now[key] });
    return created;
  }

  /** The casting class entry (slots, DC, class level) this spell uses on its actor. */
  get caster() {
    const actor = this.actor;
    if (actor?.type !== "character" || this.type !== "spell") return null;
    const casters = actor.system.casters;
    const want = [this.system.className, ...(this.system.classes ?? [])].filter(Boolean).map(n => n.toLowerCase());
    return casters.find(c => c.name.toLowerCase() === (this.system.className || "").toLowerCase())
      ?? casters.find(c => want.some(w => c.name.toLowerCase() === w || c.name.toLowerCase().startsWith(w + " ")))
      ?? casters[0] ?? null;
  }

  async _castSpell() {
    const actor = this.actor;
    const sys = this.system;
    let dc = null;
    let caster = null;
    let wizardNote = "";
    let noSlot = false;   // cast as a ritual, or by Spell Mastery
    // What it costs, and what Undo gives back (usecard.mjs).
    const receipt = startReceipt(this);
    let cost = "No cost";
    if (actor?.system.noCast) return ui.notifications.warn(`${actor.name} cannot cast spells right now (${actor.mods.sources("no.cast").join(", ")}).`);
    if (this._forsakenBlocked()) return null;
    if (actor && canvas?.scene) (await import("./qol.mjs")).warnSpellRange(actor, this);
    if (actor?.type === "character") {
      caster = this.caster;
      // A Wizard's slots hold spells (wizard.mjs, HB 0.10.140): the slot this spell is written in.
      const wizCls = caster && sys.level > 0 ? actor.items.get(caster.id) : null;
      const W = wizCls && /^(wizard|spellblade|necromancer)\b/i.test(wizCls.name) ? await import("./wizard.mjs") : null;
      const wrote = W ? await W.castWritten(actor, wizCls, this) : null;
      if (wrote && !wrote.ok) return null;
      if (wrote) {
        wizardNote = wrote.note;
        noSlot = !!wrote.noSlot;
        if (wrote.cost) cost = wrote.cost;
        noteSpend(this, wrote.entry ?? null);
      }
      else if (W) wizardNote = "Write your slots after a long rest (the Spells tab): until then any slot of the level is spent.";

      // A Ritual spell, prepared or known: without its slot, if the player wants (ritual.mjs, HB 0.10.190).
      let ritual = false;
      if (caster && sys.ritual && !W) {
        const R = await import("./ritual.mjs");
        if (R.canRitual(this, caster, { fighting: R.fighting(actor) })) {
          const hasSlot = (caster.slots?.[sys.level]?.total ?? 0) > 0;
          const ans = await R.askRitual(this, { slot: hasSlot ? `a ${ARNEYAN.spellLevels[sys.level]}-level slot` : "" });
          if (ans === null) return null;
          ritual = ans;
          if (ritual) { wizardNote = R.ritualNote(this); noSlot = true; }
        }
      }
      if (caster && sys.level > 0 && !wrote && !ritual) {
        const slot = caster.slots[sys.level];
        if (slot.total <= 0) return ui.notifications.warn(`${caster.name} has no ${ARNEYAN.spellLevels[sys.level]}-level spell slots.`);
        if (slot.left <= 0) return ui.notifications.warn(`${caster.name}: no ${ARNEYAN.spellLevels[sys.level]}-level slots left.`);
        const cls = actor.items.get(caster.id);
        const used = Array.from({ length: 10 }, (_, i) => cls.system.slotsUsed?.[i] ?? 0);
        used[sys.level] += 1;
        await cls.update({ "system.slotsUsed": used });
        cost = slotCost(sys.level, slot.left - 1);
        noteSpend(this, { t: "slot", uuid: cls.uuid, level: sys.level });
      }
      dc = caster?.dc ?? actor.system.spellDC;
    } else if (actor?.type === "npc") {
      dc = actor.system.spellDC;
      // Innate spells: so many a day. Class spells: the monster's slots.
      const often = String(this.getFlag(SYS, "frequency") ?? ""), per = often.match(/^(\d+)\/day/i);
      if (per) {
        const used = this.getFlag(SYS, "used") ?? 0;
        if (used >= Number(per[1])) return ui.notifications.warn(`${actor.name} has used ${this.name} ${per[1]} time${per[1] === "1" ? "" : "s"} today.`);
        await this.setFlag(SYS, "used", used + 1);
        cost = `Cost: 1 use (${Number(per[1]) - used - 1} of ${per[1]} left today)`;
        noteSpend(this, { t: "count", uuid: this.uuid, key: "used", n: 1, label: `1 use of ${this.name}` });
      } else if (sys.level > 0 && actor.system.casters?.[0] && !this.getFlag(SYS, "frequency")) {
        const slot = actor.system.casters[0].slots[sys.level];
        if (slot.total <= 0) return ui.notifications.warn(`${actor.name} has no ${ARNEYAN.spellLevels[sys.level]}-level slots.`);
        if (slot.left <= 0) return ui.notifications.warn(`${actor.name}: no ${ARNEYAN.spellLevels[sys.level]}-level slots left.`);
        const used = Array.from({ length: 10 }, (_, i) => actor.system.spellcasting.used?.[i] ?? 0);
        used[sys.level] += 1;
        await actor.update({ "system.spellcasting.used": used });
        cost = slotCost(sys.level, slot.left - 1);
        noteSpend(this, { t: "slot", uuid: actor.uuid, level: sys.level });
      } else if (/^at will/i.test(often)) cost = "No cost (at will)";
    }
    // Casting ends hiding (once the spell is really cast: slots and uses checked).
    if (actor) await endHiding(actor, "casts a spell").catch(() => null);
    if (actor) await endOnAction(actor, "cast").catch(() => null);
    // Battle Caster (Spellblade, 9th): Arcane Cascade also follows a spell of 1st level or higher.
    if (actor?.type === "character" && sys.level >= 1) await battleCasterCascade(actor).catch(() => null);
    // Living Bark (Druid 7th): a spell of 3rd level or higher gives Resistance 5 to physical damage (druid.mjs).
    if (actor?.type === "character" && sys.level >= 3) await (await import("./druid.mjs")).livingBark(actor, sys.level).catch(err => console.warn("Arneyan | Living Bark", err));
    const cl = caster?.classLevel ?? actor?.system.spellcasting?.level ?? actor?.system.level ?? 1;
    // Spellblade, Warded Self (HB 0.10.145): a spell that targets only you lasts twice as long. A Self spell with no
    // area always does; a Touch spell (or Haste, self only for a Spellblade) does when you are its only target.
    const sbCaster = caster && /^spellblade\b/i.test(caster.name ?? "");
    const selfOnly = /^self$/i.test(String(sys.range ?? "").trim()) && !sys.template?.type;
    const tgts = [...(game.user?.targets ?? [])];
    const touchSelf = (/^touch$/i.test(String(sys.range ?? "").trim()) || /^haste$/i.test(this.name)) && tgts.length > 0 && tgts.every(t => t.actor === actor);
    const warded = sbCaster && (selfOnly || touchSelf);
    const wardNote = warded ? `Warded Self: ${selfOnly ? "it lasts" : "on yourself it lasts"} twice as long.` : "";
    const self = await this._applySelf(cl, { factor: warded ? 2 : 1 });
    const lines = [];
    // How it was cast, where that isn't plain from the cost: a ritual, an open slot filled, Warded Self.
    const how = [wizardNote, wardNote].filter(Boolean);
    if (how.length) lines.push(`<p class="arn-card-meta">${how.map(esc).join(" · ")}</p>`);
    // Arcane Ward (Wizard 5th, books v0.10.25): a levelled spell gives temporary HP of (rule "cast.temp") x its level,
    // keeping the higher amount (it doesn't stack). It lasts until the encounter ends: the card says so.
    // Only when a slot is spent: not on a ritual or Spell Mastery.
    const ward = actor?.type === "character" && sys.level > 0 && !noSlot ? Math.floor(Number(actor.system.mods?.sum?.("cast.temp")) || 0) * sys.level : 0;
    if (ward > 0) {
      const now = Number(actor.system.attributes?.hp?.temp) || 0, had = actor.getFlag(SYS, "wardTemp") ?? null;
      // The amount is kept on the creature so the end of the encounter takes it away (effects.mjs endEncounterEffects).
      if (ward > now) await actor.update({ "system.attributes.hp.temp": ward, [`flags.${SYS}.wardTemp`]: { amount: ward, combat: combatFor(actor)?.started ? combatFor(actor).id : "next" } }).catch(() => null);
      if (ward > now) {
        noteSpend(this, { t: "stat", uuid: actor.uuid, key: "temp", was: now, now: ward });
        noteSpend(this, { t: "flag", uuid: actor.uuid, key: "wardTemp", was: had, now: actor.getFlag(SYS, "wardTemp") ?? null });
      }
      const label = (actor.system.mods?.numbers?.get?.("cast.temp") ?? [])[0]?.label || "Arcane Ward";
      lines.push(`<p class="arn-card-meta"><i class="fa-solid fa-shield-heart"></i> ${esc(label)}: ${ward > now ? `${ward} temporary HP` : `${now} temporary HP kept (it doesn't stack)`} until the encounter ends.</p>`);
    }
    const home = homeMadeOf(actor, this.id);
    if (actor?.type === "character" && receipt.entries.some(e => e.t === "slot")) lines.push(slotOffers(actor));
    if (home.length) lines.push(`<p class="arn-card-meta"><i class="fa-solid fa-flask"></i> Home-Made Spell: ${esc(home.map(homeMadeText).join("; "))}.</p>`);
    const strained = this._strainedLine();
    if (strained) lines.push(strained);
    const sides = allegianceLine(this);
    if (sides) lines.push(sides);
    if (self.length) lines.push(`<p class="arn-card-meta">On ${esc(actor.name)}: ${self.map(e => esc(e.name)).join(", ")}</p>`);
    if (sys.concentration) lines.push(`<p class="arn-card-meta"><i class="fa-solid fa-brain"></i> Concentrating</p>`);
    const notes = actor?.mods?.notesFor("spell") ?? [];
    if (notes.length) lines.push(`<ul class="arn-notes">${notes.map(n => `<li>${esc(n)}</li>`).join("")}</ul>`);
    lines.push(this._actionButtons({ dc, cl }));
    // A Sorcerer's Metamagic, paid from the card (metamagic.mjs, R-F50).
    if (actor?.type === "character") lines.push(metamagicHtml(actor, this));
    const source = [caster ? `Cast as ${caster.name} ${caster.classLevel}` : "", dc && sys.save ? `DC ${dc}` : ""].filter(Boolean).join(" · ");
    return this.toChat(lines.join(""), { flags: { cast: true, ...spentFlags(receipt) }, cost, use: true, source });
  }

  /**
   * Divine Favour (books v0.10.19): a Forsaken servant has lost every class ability their god grants. True (with a
   * warning) when this item is one of them, so the use stops.
   */
  _forsakenBlocked() {
    const actor = this.actor;
    if (actor?.type !== "character" || actor.system?.favour !== "forsaken") return false;
    const servant = servantOf(actor.items);
    if (!lostToForsaken(this, servant, this._favourClass())) return false;
    const god = godOf(servant.kit) || "Their god";
    ui.notifications.warn(`${actor.name} is Forsaken: ${god} no longer grants ${this.name}. Atonement moves them back towards Favoured.`);
    return true;
  }

  /** The class this spell is cast as (its own, or its caster's when it has none), for Divine Favour. */
  _favourClass() {
    if (this.type !== "spell") return null;
    return this.system.className || this.caster?.name || null;
  }

  /**
   * Divine Favour, Strained: Turn Undead and the highest-level spells need a DC 12 check with the class's key attribute
   * (Kieran's R6 call) as they are used; a failure spends the use or slot. The card carries the check as a button.
   */
  _strainedLine() {
    const actor = this.actor;
    if (actor?.type !== "character" || actor.system?.favour !== "strained") return "";
    const servant = servantOf(actor.items);
    if (!servant || !lostToForsaken(this, servant, this._favourClass())) return "";
    if (this.type === "spell") {
      const caster = this.caster;
      const top = highestSlotLevel(caster);
      if (!(this.system.level > 0) || !top || this.system.level < top) return "";
    } else if (!isTurnUndead(this.name)) return "";
    const what = this.type === "spell" ? "the spell fails and the slot is spent" : "the use is spent and nothing happens";
    const key = strainedKey(this, servant, this._favourClass());
    const attr = ARNEYAN.abilities[key] ?? key;
    return `<div class="arn-favour-strained"><p><i class="fa-solid fa-hand-holding-heart"></i> <strong>Strained:</strong> ${esc(godOf(servant.kit) || "their god")}'s favour is in doubt. Roll ${esc(attr)} (DC 12) first; on a failure ${what}.</p>`
      + `<button type="button" class="arn-favour-check" data-actor-uuid="${actor.uuid}" data-ability="${key}" data-source="${esc(this.name)}"><i class="fa-solid fa-dice-d20"></i> ${esc(attr)} check DC 12</button></div>`;
  }

  /** Roll data for this item's damage: the actor's data plus @cl (caster or class level) and @mod. */
  damageRollData() {
    const actor = this.actor;
    const data = actor?.getRollData?.() ?? {};
    if (this.type === "spell" && actor?.type === "character") {
      const c = this.caster;
      data.cl = growthCap(c?.classLevel ?? actor.system.level, this.system.level);
      data.mod = c?.mod ?? 0;
    } else if (actor?.type === "npc") {
      data.cl = this.type === "spell" ? growthCap(actor.system.level, this.system.level) : actor.system.level;
    } else if (actor && ["ability", "feat"].includes(this.type)) {
      // A feature's damage that grows with its class level (Eldritch Blast: 1d6 at 1st up to 3d8 at 24th).
      data.cl = this.featureLevel;
    }
    return data;
  }

  /** The damage formula with @cl resolved, for buttons and tooltips. */
  damageFormulaLabel() {
    try {
      // "(min(@cl,10))d6" at 12th level reads "10d6".
      return resolveFormula(this.system.damage, this.damageRollData()).replace(/\s+/g, "");
    } catch {
      return this.system.damage;
    }
  }

  /** Roll this spell or ability's damage (or healing). */
  rollItemDamage({ hits = null, misses = [], crit = false, as = "", disrupt = "" } = {}) {
    const actor = this.actor;
    // Bigger dice against a wounded creature (Toll the Dead: d4s, or d6s below its maximum HP), worked out from the
    // targets (Jacob's Well, 8 Nov): all wounded, the bigger dice; some, a note naming them.
    const wounded = woundedDiceFor(this, hits);
    // A cure's dice as damage after a touch attack: radiant to an undead, necrotic cast reversed (touch.mjs).
    const heal = this.system.damageType === "healing" && !as;
    const damageType = as === "undead" ? "radiant" : as === "reversed" ? "necrotic" : this.system.damageType;
    let terms = [];
    if (this.type === "spell" && actor && !heal) {
      terms = actor.mods?.damage("spell.damage", ...(this.system.level === 0 ? ["cantrip.damage"] : [])) ?? [];
    }
    // Healer and the like: +N HP per healing die.
    const perDie = heal ? (actor?.mods?.sum("heal.perdie") ?? 0) : 0;
    if (perDie) {
      const resolved = Roll.replaceFormulaData(this.system.damage, this.damageRollData());
      const dice = [...resolved.matchAll(/(\d*)d\d+/gi)].reduce((t, m) => t + (Number(m[1]) || 1), 0);
      if (dice) terms.push({ label: "Per healing die", value: `+${dice * perDie}` });
    }
    // Turn of Seasons, Spring (spell.heal): each creature a spell heals regains this much more, once per casting.
    if (heal && this.type === "spell") for (const p of actor?.mods?.parts?.("spell.heal") ?? []) if (Number(p.value)) terms.push({ label: p.label, value: `+${Number(p.value)}` });
    // Forest Vigour and the like (heal.reroll): a healing spell's dice at or below N are rerolled once.
    const healReroll = heal && this.type === "spell" ? (actor?.mods?.reroll("heal.reroll") ?? { value: 0, labels: [] }) : { value: 0, labels: [] };
    let base = wounded?.formula ?? this.system.damage;
    // A spell attack's natural 20 (HB v0.10.134 and 0.10.135): no critical. The spell's own Natural 20 line if it has
    // one; else Disadvantage on its save; else its damage dice at their maximum.
    const n20 = [];
    if (crit && this.type === "spell") {
      crit = false;
      const own = spellNat20(this);
      if (own) n20.push(`Natural 20: ${own}`);
      else if (this.system.save) n20.push("Natural 20 on the spell attack: the target has Disadvantage on its save against this spell.");
      else if (!heal) {
        base = resolveFormula(base, this.damageRollData()).replace(/(\d*)d(\d+)(?:[a-z]+\d*)*/gi, (m, n, f) => String((Number(n) || 1) * Number(f)));
        n20.push("Natural 20 on the spell attack: its damage dice are at their maximum (spells never crit).");
      }
    }
    // A spell whose damage the book calls nonlethal (Greater Phantasmal Force) deals subdual damage, unless the caster
    // has Half-Real (the Illusionist's 15th level: it can drop a creature to 0 HP).
    const nonlethal = !heal && this.type === "spell" && /\bnonlethal\b/i.test(String(this.system.description ?? "").replace(/<[^>]+>/g, " "))
      && !(actor?.items ?? []).some(i => i.type === "ability" && i.name === "Half-Real");
    return damageRoll({
      subdual: nonlethal, disrupt: disrupt ? disruptName(disrupt) : "",
      actor, item: this, title: `${this.cardName}: ${heal ? "Healing" : as === "reversed" ? "Damage (reversed)" : as === "undead" ? "Damage to the undead" : "Damage"}`,
      formula: healReroll.value ? rerollDice(base, healReroll.value) : base, damageType, terms, rollData: this.damageRollData(), hits, misses, crit,
      notes: heal ? (healReroll.value ? [rerollNote(healReroll.labels, healReroll.value).replace("the weapon's damage dice", "the healing dice")] : [])
        : [...n20, ...(wounded?.note ? [wounded.note] : []), ...(actor?.mods?.notesFor("damage") ?? [])]
    });
  }

  /** This feature's class level on its actor (Paladin 7 for Lay on Hands), else the character's level. */
  get featureLevel() {
    const actor = this.actor;
    const name = String(this.system.className ?? "").toLowerCase();
    if (!actor || actor.type !== "character" || !name) return actor?.system?.level ?? 1;
    const classNamed = n => actor.items.find(i => i.type === "class" && (i.name.toLowerCase() === n || i.name.toLowerCase().startsWith(`${n} `)));
    // A kit's feature carries the kit's name: its level is the kit's class level.
    const kit = actor.items.find(i => i.type === "kit" && i.name.toLowerCase() === name);
    const cls = classNamed(name) ?? (kit?.system?.className ? classNamed(String(kit.system.className).toLowerCase()) : null);
    return cls?.system?.levels ?? actor.system.level ?? 1;
  }

  /** The options open at this level. */
  get availableActivities() {
    const lvl = this.featureLevel;
    // Options picked on the item (Arrow Repertoire's arrows): an activity named for an option not picked is hidden.
    const oc = this.system.optionChoice;
    const picked = new Set(optionPicks(this.system));
    const offered = new Set((oc?.options ?? []).map(o => String(o.name ?? "").toLowerCase()));
    // "Fallen Light: fire" belongs to the option "Fallen Light" (the Warlock's Path gifts, HB v0.10.86).
    const optionOf = a => { const n = String(a.name ?? "").toLowerCase(); return offered.has(n) ? n : [...offered].find(o => n.startsWith(`${o}:`)) ?? null; };
    const notPicked = a => { const o = optionOf(a); return picked.size > 0 && !!o && ![...picked].some(p => p.toLowerCase() === o); };
    // An option a Path brings forward (the Hedge Knight's Embolden from 1st, the Castellan's Demoralise from 5th).
    const early = a => (EARLY_OPTIONS[this.name]?.[a.name] ?? []).some(f => (this.actor?.items ?? []).some(i => i.type === "ability" && i.name === f));
    const open = (this.system.activities ?? []).filter(a => ((a.minLevel ?? 0) <= lvl || early(a)) && (!a.maxLevel || lvl <= a.maxLevel) && !notPicked(a));
    // Damage that steps up with level ("Spark Caster (1d6)", "(1d8)" at 5th): only the highest step reached.
    const base = a => `${a.kind}|${String(a.name).replace(/\s*\(\d*d\d+(?:\s*[+-]\s*\d+)?\)\s*$/i, "")}`;
    const best = new Map();
    for (const a of open) if (!best.has(base(a)) || (a.minLevel ?? 0) >= (best.get(base(a)).minLevel ?? 0)) best.set(base(a), a);
    // Text and formulas with level tables read at this level ("up to {1:2, 6:3, 10:4} foes" reads "up to 3 foes" at 6th).
    return open.filter(a => best.get(base(a)) === a).map(a => ({ ...a, text: levelText(a.text ?? "", lvl), formula: levelText(a.formula ?? "", lvl) }));
  }

  /**
   * How many uses an activity that spends any number (`spendAny`: Lay on Hands' healing points) takes: asked, from 1 to
   * what's left. null when cancelled or there are none.
   */
  async _askSpend(act) {
    const left = Number(this.system.uses?.value) || 0;
    if (left <= 0) { ui.notifications.warn(`${this.name} has no uses left.`); return null; }
    const res = await DialogV2.wait({ window: { title: `${this.name}: ${act.name}`, icon: "fa-solid fa-hand-holding-heart" }, classes: ["arneyan"], position: { width: 340 },
      content: `<p>${esc(act.text || act.name)}</p><label class="arn-field">How many (${left} left) <input type="number" name="n" value="${Math.min(left, Math.max(1, Number(act.cost) || 1))}" min="1" max="${left}" step="1" autofocus></label>`,
      buttons: [{ action: "ok", label: "Spend", default: true, callback: (ev, btn) => Number(btn.form.querySelector("input[name=n]")?.value) }, { action: "cancel", label: "Cancel" }],
      rejectClose: false }).catch(() => null);
    const n = Math.floor(Number(res));
    return Number.isFinite(n) && n >= 1 ? Math.min(n, left) : null;
  }

  /**
   * The item whose uses this one spends: itself, or the feature its uses name as a pool (books v0.10.32: a Warlock's
   * Dark Gift, Patron's Mark and Patron Feature spend Patron Favour). null when the pool isn't on the character.
   */
  get usesStore() {
    const pool = String(this.system.uses?.pool ?? "").trim();
    if (!pool) return this;
    return this.actor?.items.find(i => i !== this && ["ability", "feat"].includes(i.type) && i.name === pool) ?? null;
  }

  /** The uses counted for this feature, its own or its pool's: { item, value, max, label }, or null when none are. */
  get usesCount() {
    const store = this.usesStore;
    const u = store?.system.uses;
    if (!store || !(Number(u?.max) > 0)) return null;
    return { item: store, value: Number(u.value) || 0, max: Number(u.max) || 0, label: store === this && !POOL_NAMES.has(this.name) ? "uses" : store.name };
  }

  /** A `switch.temp` rule's temporary HP, given when the switch goes on (kept if it already has more). The line for chat. */
  async _switchTemp() {
    const actor = this.actor;
    const rule = (this.system.rules ?? []).find(r => r.key === "switch.temp");
    if (!rule || !actor?.isOwner) return "";
    const n = Math.max(0, Math.floor(byLevel(rule.value, this.featureLevel, actor.getRollData?.() ?? {})));
    if (!n) return "";
    const now = Number(actor.system?.attributes?.hp?.temp) || 0;
    if (now >= n) return `Temporary HP: ${now} already (${n} doesn't add).`;
    await actor.update({ "system.attributes.hp.temp": n });
    noteSpend(this, { t: "stat", uuid: actor.uuid, key: "temp", was: now, now: n });
    return `${n} temporary HP.`;
  }

  /**
   * The cost line for a use just spent (R-F67): `counted` is the count before it. Says so when Patron's Hand paid or
   * Luck bought the use, and when the pool isn't on the character ("not tracked").
   */
  _costLine(counted, cost = 0, opts = {}) {
    const via = this._spentVia;
    this._spentVia = null;
    const more = (opts.extra ?? []).filter(Boolean).map(x => `, ${x}`).join("");
    if (via === "hand") return `Cost: Patron's Hand, no Patron Favour${counted ? ` (${counted.value} left)` : ""}${more}`;
    if (via === "luck") return `Cost: 1 Luck${this._luckLeft()} for another use${counted ? ` (no ${counted.label} left)` : ""}${more}`;
    const pool = this.system?.uses?.pool;
    if (Number(cost) > 0 && !counted && pool) return `Cost: ${cost} ${pool} (not tracked: ${this.actor?.name ?? "the character"} has no ${pool})`;
    return costText(counted, cost, opts);
  }

  /** " (4 left)": the character's Luck now, for a cost line. */
  _luckLeft() {
    const n = Number(this.actor?.system?.luck?.value ?? NaN);
    return Number.isFinite(n) ? ` (${n} left)` : "";
  }

  /** "2 of 3 uses left" ("2 of 3 Patron Favour left"), after spending `cost`. */
  static usesLeftText(c, cost = 0) {
    return c ? `${Math.max(0, c.value - cost)} of ${c.max} ${c.label} left` : "";
  }

  /**
   * Are there `cost` uses to spend (its own or its pool's)? Warns when not. A pool the character doesn't have (a class
   * the GM keeps as edited, so the update didn't add Patron Favour) doesn't block the power: it's used, uncounted.
   */
  _canSpend(cost = 1) {
    if (!(cost > 0)) return true;
    const pool = String(this.system.uses?.pool ?? "").trim();
    if (pool && !this.usesStore) { ui.notifications.warn(`${this.name} spends ${pool}, which ${this.actor?.name ?? "this character"} doesn't have: not counted. Add the ${pool} feature to track it.`); return true; }
    const c = this.usesCount;
    if (c && c.value < cost) {
      // Out of uses, but 1 Luck buys another ("1 Luck for a second use"): asked when it's spent.
      if (this.luckUseLeft > 0 && cost === 1) return true;
      ui.notifications.warn(c.item === this ? `${this.name} has no uses left.` : `No ${c.label} left for ${this.name}.`);
      return false;
    }
    return true;
  }

  /** How many more uses 1 Luck each can still buy this period (0 when the feature has none, or the Luck is gone). */
  get luckUseLeft() {
    const max = Number(this.system.uses?.luck) || 0;
    if (!max || !this.actor || this.actor.type !== "character") return 0;
    if ((Number(this.actor.system.luck?.value) || 0) < 1) return 0;
    return Math.max(0, max - (Number(this.flags?.[SYS]?.luckBought) || 0));
  }

  /** Spend `cost` uses from this feature or its pool; false (with a warning) when there aren't enough. */
  async _spendUses(cost = 1) {
    // What paid, for the card's cost line: Patron's Hand or a use bought with Luck (else the uses themselves).
    this._spentVia = null;
    // Patron's Hand (Warlock 10th): once an encounter, one Path gift costs no Patron Favour.
    if (cost > 0 && this.system.uses?.pool === "Patron Favour" && this.actor) {
      const hand = this.actor.items.find(i => i.type === "ability" && i.name === "Patron's Hand");
      if (hand && (Number(hand.system.uses?.value) || 0) > 0) {
        const free = await DialogV2.confirm({ window: { title: this.name, icon: "fa-solid fa-hand-sparkles" }, classes: ["arneyan"],
          content: `<p>Use Patron's Hand, so ${esc(this.name)} costs no Patron Favour (once per encounter)?</p>`, rejectClose: false }).catch(() => false);
        if (free) { hand._receipt = this._receipt; const ok = await hand._spendUses(1); if (ok) this._spentVia = "hand"; return ok; }
      }
    }
    if (!this._canSpend(cost)) return false;
    // A count worked out from the character that comes to nothing (Brace with no shield): nothing to spend, never free.
    if (cost > 0 && this.system.uses?.formula && this.actor?.type === "character" && !(Number(this.system.uses.max) > 0) && !this.system.uses?.pool) {
      ui.notifications.warn(`${this.name} has no uses now.`);
      return false;
    }
    const c = this.usesCount;
    if (cost > 0 && c && c.value < cost) { const ok = await this._buyUseWithLuck(); if (ok) this._spentVia = "luck"; return ok; }
    if (cost > 0 && c) {
      await c.item.update({ "system.uses.value": Math.max(0, c.value - cost) });
      noteSpend(this, { t: "uses", uuid: c.item.uuid, n: cost, label: c.label });
    }
    return true;
  }

  /** Out of uses: spend 1 Luck for one more (Character Creation: "1 Luck for a second use"), if the player says so. */
  async _buyUseWithLuck() {
    const actor = this.actor;
    const luck = Number(actor?.system?.luck?.value) || 0;
    if (!(this.luckUseLeft > 0) || luck < 1) { ui.notifications.warn(`${this.name} has no uses left.`); return false; }
    const ok = await DialogV2.confirm({ window: { title: this.name, icon: "fa-solid fa-clover" }, classes: ["arneyan"],
      content: `<p>${esc(this.name)} has no uses left. Spend 1 Luck (${luck} now) for another?</p>`, rejectClose: false }).catch(() => false);
    if (!ok) return false;
    await actor.update({ "system.luck.value": luck - 1 });
    await this.update({ [`flags.${SYS}.luckBought`]: (Number(this.flags?.[SYS]?.luckBought) || 0) + 1 });
    // The use's own card says so in its cost line (_costLine).
    noteSpend(this, { t: "luck", uuid: actor.uuid, n: 1 });
    noteSpend(this, { t: "count", uuid: this.uuid, key: "luckBought", n: 1 });
    return true;
  }

  /** An option's own Luck cost (Onslaught, a Duergar's Enlarge/Reduce): spent now; false when there isn't enough. */
  async _spendActLuck(act, { check = false } = {}) {
    const n = Number(act?.luck) || 0;
    if (!n || !this.actor) return true;
    const luck = Number(this.actor.system?.luck?.value) || 0;
    if (luck < n) { ui.notifications.warn(`${act.name || this.name} costs ${n} Luck; ${this.actor.name} has ${luck}.`); return false; }
    // On a feature whose uses Luck can add to (a Duergar's Invisibility: "1 Luck for a second use, or to cast
    // Enlarge/Reduce instead"), the option is that Luck-bought use: one a period, shared with a second use.
    const bought = Number(this.system.uses?.luck) > 0;
    if (bought && !(this.luckUseLeft > 0)) { ui.notifications.warn(`${this.name}: the use 1 Luck buys is already spent ${this.system.uses?.per === "encounter" ? "this encounter" : "today"}.`); return false; }
    if (check) return true;
    await this.actor.update({ "system.luck.value": luck - n });
    noteSpend(this, { t: "luck", uuid: this.actor.uuid, n });
    if (bought) {
      await this.update({ [`flags.${SYS}.luckBought`]: (Number(this.flags?.[SYS]?.luckBought) || 0) + 1 });
      noteSpend(this, { t: "count", uuid: this.uuid, key: "luckBought", n: 1 });
    }
    return true;
  }

  /** Spend an activity's cost from the feature's uses (or its pool's); false (with a warning) when there aren't enough. */
  async _spendFor(act) {
    return this._spendUses(Number(act.cost ?? 1));
  }

  /**
   * The effects an activity offers (its `effect`: "Inspired, Emboldened"). null: all of the item's. On an item where
   * some option names its effects (a pool), an option that names none offers none (Rally, Divine Intervention).
   */
  _effectsFor(act) {
    if (!act) return null;
    const names = String(act.effect ?? "").split(",").map(x => x.trim()).filter(Boolean);
    if (names.length) return new Set(names);
    return (this.system.activities ?? []).some(a => String(a?.effect ?? "").trim()) ? new Set() : null;
  }

  /** The "Apply ... to targets" buttons for effects this item puts on others (kept on an activity's card). */
  _applyButtons(cl, act = null) {
    const only = this._effectsFor(act);
    const own = (this.system.applies ?? []).map((e, i) => (e.target === "self" || (only && !only.has(e.name || this.name)) ? "" : `<button type="button" class="arn-apply-effect" data-item-uuid="${this.uuid}" data-index="${i}" data-cl="${cl}"><i class="fa-solid fa-wand-sparkles"></i> Apply ${esc(e.name || this.name)} to targets</button>`)).join("");
    // A kit feature that strengthens this option names its own version "<effect> (<feature>)" (a Hedge Knight's
    // "Inspired (Steadfast Courage)"): offered beside it, to apply in its place.
    const more = only?.size && this.actor ? [...this.actor.items].filter(i => i !== this).flatMap(i => (i.system?.applies ?? []).map((e, k) => ({ i, e, k })))
      .filter(({ e }) => e.target !== "self" && / \([^()]+\)$/.test(e.name ?? "") && only.has(String(e.name).replace(/ \([^()]+\)$/, "")))
      .map(({ i, e, k }) => `<button type="button" class="arn-apply-effect" data-item-uuid="${i.uuid}" data-index="${k}" data-cl="${featureLevel(this.actor, i)}"><i class="fa-solid fa-wand-sparkles"></i> Apply ${esc(e.name)} to targets (in its place)</button>`).join("") : "";
    return own + more;
  }

  /** A class feature, kit feature or feat used out of turn (Riposte, Combat Reflexes): say so in chat. Nothing is tracked. */
  async _reacted(act) {
    if (!this.actor || !isReactionFeature(this, act)) return;
    const what = act?.name && act.name !== this.name ? `${this.name}: ${act.name}` : this.name;
    await ChatMessage.create({ speaker: ChatMessage.getSpeaker({ actor: this.actor }),
      content: `<div class="arn-card arn-report arn-reaction-note"><p><i class="fa-solid fa-bolt"></i> <strong>${esc(what)}</strong> is used out of turn: ${this.system.uses?.per === "encounter" && Number(act?.cost ?? 1) > 0 ? "once per encounter" : "once per round, regained at the start of your turn"}.</p></div>` }).catch(() => null);
  }

  /** The item's own effects on its user, once per use of an activity (Storm Form, Undying Reputation's Advantage). */
  async _selfForActivity(cl, act = null) {
    if (!(this.system.applies ?? []).some(e => e.target === "self")) return [];
    try { return await this._applySelf(cl, { fresh: true, only: this._effectsFor(act) }); } catch (err) { console.warn("Arneyan | self effect", err); return []; }
  }

  /**
   * Burn attribute points (the Sorcerer's Spellburn and Overchannel, HB v0.10.86): asks which of Strength, Dexterity
   * and Constitution, takes them off the score (never below 1) as burned points, and posts the card. A burned score
   * counts for everything, Max HP and the death threshold included; HP above the new maximum drop to it.
   * `formula` "flat" (or the older "double"): Spellburn, 2 points from one score; "level": Overchannel, points equal to
   * the spell's level split between the three as the player likes, then 1d6 damage per spell level.
   */
  async _useBurn(act) {
    const actor = this.actor;
    const ab = actor?.system?.abilities;
    if (!ab?.con || !actor.isOwner) return null;
    const over = act.formula === "level";
    const label = k => ARNEYAN.abilities?.[k] ?? k;
    // Only your own score burns (HB v0.10.86): a spell, potion, item or form that raises it gives nothing more to burn.
    // Your own: the stored score, plus permanent bonuses from feats and class or ancestry features (Iron Constitution,
    // Strength Bonus), less drained and burned points; gear, effects and forms are not.
    const permanent = k => (actor.items ?? []).filter(i => ["feat", "ability", "ancestry"].includes(i.type))
      .flatMap(i => i.system?.rules ?? []).filter(r => r.key === `ability.${k}` && !r.when).reduce((t, r) => t + (Number(r.value) || 0), 0);
    const own = k => { const s = actor._source.system.abilities?.[k] ?? {}; return (Number(s.value) || 0) + permanent(k) - (Number(s.drain) || 0) - (Number(s.burn) || 0); };
    const room = k => Math.max(0, Math.min(own(k), ab[k]?.total ?? 0) - 1);
    const rooms = BURNABLE.map(k => `${label(k)} ${ab[k].total}${ab[k].burn ? ` (${ab[k].burn} burned)` : ""}: up to ${room(k)}`).join("; ");
    const best = [...BURNABLE].sort((a, b) => room(b) - room(a))[0];
    const content = over
      ? `<p>${esc(act.text)}</p><div class="form-group"><label>Spell level</label><input type="number" name="level" value="1" min="1" max="9" autofocus></div>
         <p class="arn-help">Points from each (they must add up to the spell's level):</p>
         ${BURNABLE.map(k => `<div class="form-group"><label>${label(k)}</label><input type="number" name="${k}" value="${k === best ? 1 : 0}" min="0" max="9"></div>`).join("")}`
      : `<p>${esc(act.text)}</p><div class="form-group"><label>Burn 2 from</label><select name="ability">${BURNABLE.map(k => `<option value="${k}"${k === best ? " selected" : ""}>${label(k)}</option>`).join("")}</select></div>`;
    const res = await DialogV2.prompt({ window: { title: `${this.name}: ${act.name}`, icon: "fa-solid fa-fire" }, classes: ["arneyan"], position: { width: 400 },
      content: `${content}<p class="arn-help">${esc(rooms)}. A burned score counts for everything, Max HP and the death threshold included.</p>`,
      ok: { label: "Burn", icon: "fa-solid fa-fire", callback: (ev, button) => {
        const f = button.form.elements;
        if (!over) return { split: { [f.ability.value]: 2 } };
        const level = Math.clamp(Math.floor(Number(f.level.value) || 1), 1, 9);
        return { level, split: Object.fromEntries(BURNABLE.map(k => [k, Math.max(0, Math.floor(Number(f[k].value) || 0))])) };
      } },
      rejectClose: false }).catch(() => null);
    if (!res) return null;
    const split = Object.fromEntries(Object.entries(res.split).filter(([, v]) => v > 0));
    const total = Object.values(split).reduce((t, v) => t + v, 0);
    if (over && total !== res.level) { ui.notifications.warn(`Overchannel burns points equal to the spell's level: ${res.level}, not ${total}.`); return null; }
    const short = Object.entries(split).find(([k, v]) => v > room(k));
    if (short) { ui.notifications.warn(`${actor.name} can't burn ${short[1]} ${label(short[0])}: only ${room(short[0])} above 1.`); return null; }
    const src = actor._source.system.abilities;
    const receipt = startReceipt(this);
    for (const [k, v] of Object.entries(split)) noteSpend(this, { t: "burn", uuid: actor.uuid, key: k, n: v, label: label(k) });
    await actor.update(Object.fromEntries(Object.entries(split).map(([k, v]) => [`system.abilities.${k}.burn`, (Number(src[k]?.burn) || 0) + v])));
    // HP above the new maximum drop to it (HB v0.10.86).
    const hp = actor.system.attributes?.hp;
    if (hp && Number(hp.value) > Number(hp.max)) {
      noteSpend(this, { t: "hp", uuid: actor.uuid, n: Number(hp.max) - Number(hp.value) });
      await actor.update({ "system.attributes.hp.value": hp.max });
    }
    const sign = v => (v >= 0 ? `+${v}` : `${v}`);
    const parts = Object.keys(split).map(k => `${split[k]} ${label(k)}, now ${actor.system.abilities[k].total} (${sign(actor.system.abilities[k].mod)})`).join("; ");
    const sorc = actor.items.find(i => i.type === "class" && /^sorcerer\b/i.test(i.name))?.system?.levels ?? 0;
    return ChatMessage.create({ speaker: ChatMessage.getSpeaker({ actor }),
      flags: { [SYS]: { itemUuid: this.uuid, ...spentFlags(receipt) } },
      content: `<div class="arn-card">${this._cardHead(useTitle(this.name, act.name))}${costHtml(`Cost: ${Object.keys(split).map(k => `${split[k]} ${label(k)}`).join(", ")}`)}
        <p>Burns ${esc(parts)}${over ? ` (a spell of level ${res.level})` : ""}. Max HP and the death threshold follow the lowered score.</p>
        ${over ? `<p>The magic tears through you: [[/r ${res.level}d6]] damage. Temporary HP absorb it first; Resistance and other reductions don't apply.</p>` : ""}
        <p class="arn-card-meta">A long rest gives back ${sorc >= 6 ? 6 : 3} burned points in all.</p></div>` });
  }

  /**
   * An option's own count, when it has one: no cost to the item's uses, a period of a day, week or month, and a count
   * that isn't dice (its formula: a number, a level table or @cl; none means once). { key, max, used, left } or null.
   */
  _ownCount(act) {
    if (!act || Number(act.cost ?? 1) !== 0 || !["day", "week", "month"].includes(String(act.per ?? ""))) return null;
    // A rolled option (Ancestral Calling's temporary HP): its formula is the amount, so once a period.
    const amount = ["damage", "heal", "temp"].includes(act.kind);
    const f = amount ? "" : String(act.formula ?? "").trim();
    if (/\d*d\d/i.test(f) || /@martialDC|@\w*dc/i.test(f)) return null;
    const cl = this.featureLevel;
    const max = f ? usesMax(f, { ...(this.actor?.getRollData?.() ?? {}), cl, level: cl }, 1) : 1;
    if (!(max > 0)) return null;
    const key = String(act.name ?? "").toLowerCase().replace(/[^a-z0-9]+/g, "-");
    let used = Number(this.getFlag?.(SYS, "actUsed")?.[key]) || 0;
    // A weekly or monthly count starts again 7 or 30 days (game time) after its first use in that span.
    const span = { week: 7, month: 30 }[act.per];
    const since = Number(this.getFlag?.(SYS, "actSince")?.[key]);
    const now = Number(globalThis.game?.time?.worldTime) || 0;
    if (span && Number.isFinite(since) && now - since >= span * 86400) used = 0;
    return { key, max, used, left: max - used, span, since: Number.isFinite(since) && used > 0 ? since : now };
  }

  /** Use one of a feature's activities, and keep on its card what it spent and changed (Undo, usecard.mjs). */
  async _useActivity(act, event) {
    const receipt = startReceipt(this);
    const out = await this._useActivityNow(act, event, receipt);
    await attachReceipt(receipt, out);
    return out;
  }

  /** Spend an activity's use, then roll or post what it does. */
  async _useActivityNow(act, event, receipt) {
    const sys = this.system;
    const actor = this.actor;
    if (this._forsakenBlocked()) return null;
    if (this.name === "Straight from the Page" && act.name === "Fill an empty slot") return fillFromPage(this);
    if (act.kind === "attacks") return this._useAttacks(act, event);
    if (act.kind === "burn") return this._useBurn(act);
    // Any number of uses (Lay on Hands' points): asked, then spent as the activity's cost; @spent in its formula.
    let spent = null;
    if (act.spendAny && sys.uses?.max > 0) {
      spent = await this._askSpend(act);
      if (spent === null) return null;
      act = { ...act, cost: spent };
    }
    // An innate spell that can't be cast now (Paralysed, silenced; not in the compendium) spends nothing.
    if (act.kind === "spell" && !(await this._innateReady(act))) return null;
    // Hermit, Mountain Communion (HB v0.10.165): a Stun Attack made before you have moved this turn costs no ki.
    if (act.name === "Stun Attack" && Number(act.cost ?? 1) > 0 && actor?.items?.some(i => ["ability", "feat"].includes(i.type) && i.name === "Mountain Communion")) {
      const { turnInfo } = await import("./turns.mjs");
      const t = turnInfo(actor);
      if (t?.mine && !(Number(t.moved) > 0)) act = { ...act, cost: 0, text: `${act.text ? `${act.text} ` : ""}Mountain Communion: no ki (you haven't moved this turn).` };
    }
    // Not enough Luck for it: refused before its use is spent.
    if (!(await this._spendActLuck(act, { check: true }))) return null;
    if (!(await this._spendFor(act))) return null;
    if (!(await this._spendActLuck(act))) return null;
    // An option with its own daily (weekly, monthly) count and no use of the item's (Animate Dead's free corpses,
    // Ancestral Calling): counted on the item now, refilled by a rest for "day" (Jacob's Well, 8 Nov).
    const own = this._ownCount(act);
    if (own) {
      // Counted, never refused: going over is the player's to pay for (Animate Dead's extra corpses take a 3rd-level-or-higher
      // slot each) or the GM's call. A daily count refills on a rest; weekly and monthly ones after 7 or 30 days.
      const when = act.per === "day" ? "today" : `this ${act.per}`;
      if (this.isOwner) await this.update({ [`flags.${SYS}.actUsed.${own.key}`]: own.used + 1, ...(own.span ? { [`flags.${SYS}.actSince.${own.key}`]: own.since } : {}) });
      noteSpend(this, { t: "count", uuid: this.uuid, key: `actUsed.${own.key}`, n: 1 });
      act = { ...act, _ownLeft: own.left > 0 ? `${own.left - 1} of ${own.max} ${act.name} left ${when}` : `Over the count: ${own.used + 1} ${act.name} ${when}, of ${own.max} (any more need what the feature says, or the GM's leave)` };
      if (own.left <= 0) ui.notifications.warn(`${this.name}: that's more ${act.name} than its count (${own.max}) ${when}.`);
    }
    await this._reacted(act);
    // A Smite used this encounter: the first-hit Smite button stops offering it (books v0.10.38, K44 S4).
    if (act.name === "Smite" && actor?.isOwner) {
      const c = combatFor(actor);
      if (c?.started) {
        const was = actor.getFlag(SYS, "smote") ?? null;
        await actor.setFlag(SYS, "smote", c.id).catch(() => null);
        if (was !== c.id) noteSpend(this, { t: "flag", uuid: actor.uuid, key: "smote", was, now: c.id });
      }
    }
    const cost = Number(act.cost ?? 1);
    const cl = this.featureLevel;
    const self = await this._selfForActivity(cl, act);
    const rollData = { ...(actor?.getRollData?.() ?? {}), cl, spent: spent ?? cost };
    // An ancestry trait's option goes by its own name (the source line says whose): "Bonus damage", "Faerie Fire".
    const title = sys.kind === "ancestry" ? act.name || this.cardName : useTitle(this.name, act.name);
    const counted = this.usesCount;
    // `counted` is after this use was spent; the line says what it cost and what's left.
    // (Unless Patron's Hand or Luck paid: then the count wasn't touched.)
    const before = counted && cost > 0 && !this._spentVia ? { ...counted, value: counted.value + cost } : counted;
    const left = this._costLine(cost > 0 ? before : null, cost, { own: act._ownLeft || "", per: cost > 0 ? "" : act.per || "", extra: Number(act.luck) > 0 ? [`${Number(act.luck)} Luck${this._luckLeft()}`] : [] });
    const onSelf = self.length ? `On ${actor.name}: ${self.map(e => e.name).join(", ")}` : "";
    const meta = [costHtml(left), act.text ? `<p>${esc(act.text)}</p>` : "", onSelf ? `<p class="arn-card-meta">${esc(onSelf)}</p>` : "", this._strainedLine(), allegianceLine(this)].join("");
    // An innate spell (an ancestry's): cast without a slot, at character level, its DC the Ancestry Save DC.
    if (act.kind === "spell" && act.formula && actor) return this._castInnate(act, left, receipt);
    if (act.removeConditions && actor?.isOwner) {
      const gone = actor.effects.filter(e => [...(e.statuses ?? [])].some(s => ARNEYAN.conditions[s] && !["dead", "concentrating"].includes(s)));
      if (gone.length) {
        noteSpend(this, { t: "conditions", uuid: actor.uuid, effects: gone.map(e => e.toObject()) });
        await actor.deleteEmbeddedDocuments("ActiveEffect", gone.map(e => e.id));
      }
    }
    if (["heal", "temp", "damage"].includes(act.kind) && act.formula) {
      const heal = act.kind !== "damage";
      const notes = [act.text, left, onSelf, act.kind === "temp" ? "Temporary HP: use the Temp HP button." : "", act.target === "self" ? `On ${actor?.name ?? "yourself"}: select your token (no targets), then Apply.` : ""].filter(Boolean);
      // Ironhide's Dragon-kin Resilience: Primeval Will gives three times the Barbarian level, not twice.
      const ironhide = this.name === "Primeval Will" && act.kind === "temp" && actor?.items?.some(i => ["ability", "feat"].includes(i.type) && i.name === "Dragon-kin Resilience");
      return damageRoll({ actor, item: this, title, formula: ironhide ? "3*@cl" : act.formula, damageType: heal ? "healing" : (act.damageType || ""), rollData, notes: ironhide ? [...notes, "Dragon-kin Resilience: three times your Barbarian level."] : notes });
    }
    if (act.kind === "check" && act.ability && actor?.rollAbility) {
      // A Rogue's or Assassin's Hide sets how hidden the creature is, as the sheet's Hide box does (K2).
      // (The Actions compendium's Hide, whose check is "Dexterity (Stealth)", too.)
      if (/^hide$/i.test(String(act.name ?? "").trim()) || (/^hide$/i.test(String(this.name).trim()) && act.ability === "dex")) return rollHide(actor, event, { text: act.text });
      receipt.card = await ChatMessage.create({ speaker: ChatMessage.getSpeaker({ actor }), ...cardWhisper(actor), content: `<div class="arn-card">${this._cardHead(title)}${meta}</div>`, flags: { [SYS]: { itemUuid: this.uuid, ...spentFlags(receipt) } } });
      const bonus = byLevel(act.bonus, cl, rollData);
      return actor.rollAbility(act.ability, event, bonus ? { bonus, label: this.name } : {});
    }
    // A formula posted to chat (Holy Campaign's troops; a roll only the GM sees for "gm").
    if (act.kind === "roll" && act.formula) {
      const roll = await new Roll(resolveFormula(act.formula, rollData)).evaluate();
      const rollMode = act.target === "gm" ? "blindroll" : game.settings.get("core", "rollMode");
      const msg = await roll.toMessage({ speaker: ChatMessage.getSpeaker({ actor }), flavor: `<div class="arn-card">${this._cardHead(title)}${meta}</div>` },
        { rollMode });
      // Its result rolls on a table (the Sorcerer's Corruption, M&T v0.10.48): drawn the same way, blind for the GM's.
      const name = tableFor(act.tables, roll.total);
      if (name) {
        const { drawTableFor } = await import("./chat.mjs");
        await drawTableFor(name, { rollMode });
      }
      return msg;
    }
    let buttons = "";
    if (act.kind === "save" && act.save) {
      // A DC of its own where the text gives one (Intimidating Presence: 10 + half your level + Charisma), else the Class Save DC.
      const own = act.formula ? Math.round(byLevel(act.formula, cl, rollData)) : 0;
      const anc = !own && sys.kind === "ancestry" && actor?.type === "character" ? actor.getRollData?.()?.ancDC?.[act.ability || ancestryAbility(this)] : null;
      const dc = own || sys.dc || anc || (actor?.type === "character" ? ((sys.kind === "action" ? actor.system.martialDC : null) || actor.system.classDC) : actor?.system?.spellDC) || "";
      // Disadvantage this creature puts on the save (Marked for Death), and what its features add (Sanctioned Strike, Signature Style).
      const { saveEdges } = await import("./edges.mjs");
      const tgts = targetActors();
      const edges = saveEdges(actor, this, act, tgts.length === 1 ? tgts[0] : null);
      const dis = edges.auto.join("; ");
      const label = `${ARNEYAN.saveTypes[act.save] ?? act.save} save${dc ? ` DC ${dc}` : ""}`;
      const against = sys.kind === "ancestry" ? title : this.name;
      buttons = `<button type="button" class="arn-save-btn" data-save="${esc(act.save)}" data-dc="${dc}" data-source="${esc(against)}"${dis ? ` data-dis="${esc(dis)}"` : ""}><i class="fa-solid fa-shield-halved"></i> ${label}${dis ? ` (Disadvantage: ${esc(dis)})` : ""}</button>`;
      for (const o of edges.optional) buttons += `<button type="button" class="arn-save-btn" data-save="${esc(act.save)}" data-dc="${dc}" data-source="${esc(this.name)}" data-dis="${esc(o.reason)}"${o.flag ? ` data-edge-flag="${esc(o.flag)}" data-edge-actor="${esc(actor?.uuid ?? "")}"` : ""}><i class="fa-solid fa-shield-halved"></i> ${label} with Disadvantage (${esc(o.label)})</button>`;
      // What the creature's features add to this save (Sanctioned Strike's Bleeding, Signature Style's reach).
      for (const n of edges.notes ?? []) buttons += `<p class="arn-card-meta">${esc(n)}</p>`;
    }
    // A reminder with a number worked out for you (Parry: half your Level, minimum 1, + Dexterity).
    const value = act.kind === "note" && act.formula ? (/d\d/i.test(act.formula) ? resolveFormula(act.formula, rollData) : String(byLevel(act.formula, cl, rollData))) : "";
    const shown = value ? `<p class="arn-card-meta"><strong>${esc(value)}</strong></p>` : "";
    const body = `<div class="arn-card">${this._cardHead(title)}${meta}${shown}${buttons}${this._applyButtons(cl, act)}</div>`;
    return ChatMessage.create({ speaker: ChatMessage.getSpeaker({ actor }), ...cardWhisper(actor, body), content: body, flags: { arneyan: { itemUuid: this.uuid, act: act.name ?? "", ...spentFlags(receipt) } } });
  }

  /**
   * Cast an innate spell (Character Creation: a Duergar's Invisibility, a Drow's Faerie Fire): the spell's card from the
   * Spells compendium, at character level, its save DC the Ancestry Save DC of the option's attribute (Charisma for a
   * Drow's Faerie Fire), or 10 + half your level when it names none.
   */
  async _castInnate(act, cost = "", receipt = null) {
    const actor = this.actor;
    const { spellByName, castSpellCard } = await import("./gear.mjs");
    const sp = await spellByName(act.formula);
    if (!sp) return null;
    // A class or kit feature's (Voice of the Grove's Barkskin) is cast at that class's level, not the character's.
    const level = (this.type === "ability" && this.system.kind === "class" ? Number(this.featureLevel) : 0) || Number(actor.system?.level) || 1;
    const dc = actor.getRollData?.()?.ancDC?.[act.ability] ?? 10 + ARNEYAN.halfLevel(level);
    return castSpellCard(actor, sp.toObject(), { cl: level, dc, from: this.system.kind === "ancestry" ? this.levelLabel : this.name, cost, receipt });
  }

  /** Can this innate spell be cast now (not barred from casting, and in the Spells compendium)? Warns when not. */
  async _innateReady(act) {
    const actor = this.actor;
    if (!actor) return false;
    if (actor.system?.noCast) { ui.notifications.warn(`${actor.name} cannot cast spells right now.`); return false; }
    const { spellByName } = await import("./gear.mjs");
    if (!(await spellByName(act.formula))) { ui.notifications.warn(`${act.formula} isn't in the Spells compendium.`); return false; }
    return true;
  }

  /**
   * Several weapon attacks in one go (Twin Nock, Combat Dominance, Extra Attack): pick the weapon (and, with several
   * targets, who each attack goes at), then roll each through the usual attack. The count, which attacks have
   * Disadvantage and until what level, and bonus damage on each come from the activity.
   */
  async _useAttacks(act, event) {
    const actor = this.actor;
    if (!actor?.rollAttack) return null;
    const lvl = this.featureLevel;
    const rollData = { ...(actor.getRollData?.() ?? {}), cl: lvl };
    // "targets": one attack against each targeted creature (Combat Dominance, books v0.10.57).
    const n = act.count === "targets" ? Math.max(1, targetActors().length) : Math.max(1, Math.floor(byLevel(act.count || "1", lvl, rollData)));
    const kindLabel = { melee: "melee weapon", ranged: "ranged weapon", unarmed: "Unarmed Strike", "": "weapon" }[act.weapons ?? ""] ?? `weapon that fires ${act.weapons}s`;
    // Unarmed attacks (a Monk's): the Unarmed Strike, added to the sheet if it isn't there yet.
    if (act.weapons === "unarmed") {
      const { ensureUnarmed } = await import("./combat.mjs");
      await ensureUnarmed(actor);
    }
    const weapons = actor.items.filter(i => i.type === "weapon" && weaponFits(i, act.weapons))
      .sort((x, y) => Number(!!y.system.equipped) - Number(!!x.system.equipped));
    if (!weapons.length) { ui.notifications.warn(`${this.name}: ${actor.name} has no ${kindLabel}.`); return null; }
    const targets = targetActors();
    let weapon = weapons[0];
    let aim = Array.from({ length: n }, (_, i) => (targets.length > 1 ? [targets[i % targets.length]] : targets));
    if (weapons.length > 1 || targets.length > 1) {
      const opt = (list, sel, f) => list.map((x, i) => `<option value="${i}" ${i === sel ? "selected" : ""}>${esc(f(x))}</option>`).join("");
      const content = `<p>${esc(this.name)}: ${n} attack${n === 1 ? "" : "s"}.</p>
        ${weapons.length > 1 ? `<label class="arn-field">Weapon <select name="weapon">${opt(weapons, 0, w => w.name)}</select></label>` : ""}
        ${targets.length > 1 ? Array.from({ length: n }, (_, i) => `<label class="arn-field">Attack ${i + 1} <select name="t${i}">${opt(targets, i % targets.length, t => t.name)}</select></label>`).join("") : ""}`;
      const pick = await DialogV2.wait({ window: { title: this.name, icon: "fa-solid fa-crosshairs" }, classes: ["arneyan"], position: { width: 380 }, content,
        buttons: [{ action: "ok", label: "Attack", default: true, callback: (ev, btn) => {
          const f = btn.form;
          return { w: Number(f.querySelector("select[name=weapon]")?.value ?? 0), t: Array.from({ length: n }, (_, i) => Number(f.querySelector(`select[name=t${i}]`)?.value ?? (i % Math.max(1, targets.length)))) };
        } }, { action: "cancel", label: "Cancel" }], rejectClose: false });
      if (!pick || typeof pick !== "object") return null;
      weapon = weapons[pick.w] ?? weapons[0];
      if (targets.length > 1) aim = pick.t.map(i => [targets[i] ?? targets[0]]);
    }
    // Enough uses for it? Spent only once an attack has actually rolled. Luck it costs (Onslaught): spent now.
    const cost = Number(act.cost ?? 1);
    if (!this._canSpend(cost)) return null;
    if (!(await this._spendActLuck(act, { check: true }))) return null;
    const notes = [];
    if (act.text) notes.push(`${this.name}: ${act.text}`);
    // Out of uses: the one Luck is about to buy (asked once an attack has rolled).
    const buys = cost > 0 && (this.usesCount?.value ?? cost) < cost;
    notes.push(buys ? "Cost: 1 Luck for another use" : costText(cost > 0 ? this.usesCount : null, cost, { per: cost > 0 ? "" : act.per || "", extra: Number(act.luck) > 0 ? [`${Number(act.luck)} Luck (${Math.max(0, (Number(actor.system?.luck?.value) || 0) - Number(act.luck))} left)`] : [] }));
    // Combat Dominance: only against creatures of Level up to half yours.
    if (act.targetLevel === "half") {
      const cap = Math.floor((actor.system.level ?? lvl) / 2);
      const over = targets.filter(t => (Number(t.actor.system?.level) || 0) > cap);
      if (over.length) {
        const msg = `${this.name}: ${over.map(t => t.name).join(", ")} ${over.length === 1 ? "is" : "are"} above Level ${cap} (half yours), so it doesn't apply.`;
        ui.notifications.warn(msg);
        notes.push(msg);
      }
    }
    const disOn = act.disadvantage && !(act.disUntil && lvl >= act.disUntil);
    const per = byLevel(act.damageBonus, lvl, rollData);
    const bonus = per ? { value: per, label: this.name, noStack: act.noStack || "" } : null;
    // Each attack's own weapon dice, where the activity gives them ("; 1d6; 1d4": the first uses the weapon's own).
    const diceFor = String(act.formula ?? "").split(";").map(d => d.trim()).map(d => (/^\d*d\d+$/i.test(d) ? d : ""));
    const out = [];
    for (let i = 0; i < n; i++) {
      const dis = disOn && (["all", "fixed"].includes(act.disadvantage) || (["rest", "extra"].includes(act.disadvantage) && i > 0));
      // "extra" (after the first) and "fixed" (every one): an extra attack's Disadvantage, which Advantage from any
      // source never cancels (books v0.10.38, K44; F-R4: Flèche and Flowing Strikes against the creature just hit too).
      const fixed = ["extra", "fixed"].includes(act.disadvantage);
      const msg = await actor.rollAttack(weapon, event, {
        adv: dis ? { values: [fixed ? -2 : -1], adv: [], dis: [`${this.name}: attack ${i + 1}${fixed ? " (no Advantage cancels it)" : ""}`] } : null,
        targets: aim[i], label: `${act.name || this.name} ${i + 1} of ${n}${diceFor[i] ? ` (${diceFor[i]})` : ""}`, notes: out.length ? [] : notes, bonus, dice: diceFor[i] || "",
        noDamage: act.noDamage ? (act.text || act.name || this.name).replace(/^On a hit,?\s*/i, "").replace(/\s*instead of dealing damage\.?$/i, "").replace(/\.$/, "") : ""
      });
      if (msg === null || msg === undefined) {
        // Out of ammunition, or a gun that jammed or needs reloading: no more attacks with it. A target behind Full
        // Cover only blocks its own attack: carry on with the rest.
        if ((weapon.system.ammoType && actor.type === "character" && !ammoFor(actor, weapon)) || firearmOf(weapon)) break;
        continue;
      }
      // The first attack that rolls spends the use (and notes a feature used out of turn in chat), once.
      if (!out.length) {
        await this._spendUses(cost);
        await this._spendActLuck(act);
        await this._reacted(act);
        await this._selfForActivity(lvl, act);
      }
      out.push(msg);
    }
    return out;
  }

  async _useAbility(event) {
    const sys = this.system;
    const actor = this.actor;
    // Eldritch Blast: plain or signature, its Shape and Mark, and Patron Favour (blast.mjs).
    if (this.name === "Eldritch Blast" && actor?.type === "character" && actor.items.some(i => i.type === "class" && /^warlock/i.test(i.name))) {
      const { useBlast } = await import("./blast.mjs");
      return useBlast(this, event);
    }
    // Ancestor's Call (Druid, Shaman): the spirit, from the Druid's stats, paid with a use of Wild Shape; Call the Rabble
    // (Pact of the Chain): minions of the Path's Tier 1 servants for 1 Patron Favour (summons.mjs).
    if ((this.name === "Ancestor's Call" || this.name === "Call the Rabble") && actor?.type === "character") {
      const { openSummon } = await import("./summons.mjs");
      return openSummon(this);
    }
    // The Illusionist's Phantasm (C42): put it on the map, or weave it the first time (companions.mjs).
    if (this.name === "Phantasm" && actor?.type === "character" && actor.items.some(i => i.type === "class" && /^illusionist/i.test(i.name))) {
      const C = await import("./companions.mjs");
      const mine = C.companionsOf(actor).find(c => c.flags?.[SYS]?.companion?.preset === "phantasm");
      if (!mine) return C.addCompanion(actor, null, { only: "phantasm" });
      // Destroyed: re-form it beside you for 1 Glamour (the feature's own button spends it).
      if ((Number(mine.system?.attributes?.hp?.value) || 0) <= 0) {
        const act = this.availableActivities.find(a => /^re-form/i.test(a.name));
        const paid = act ? await this._useActivity(act, event) : true;
        if (!paid || (Array.isArray(paid) && !paid.length)) return null;
        const was = Number(mine.system.attributes.hp.value) || 0, full = Number(mine.system.attributes.hp.max) || 1;
        await mine.update({ "system.attributes.hp.value": full });
        if (paid?.id) await appendSpent(paid, { t: "hp", uuid: mine.uuid, n: full - was });
      }
      return C.placeCompanion(mine);
    }
    // An Artificer's kit: making things with Ingenuity Points (artificer.mjs); the construct's Ingenuity options.
    if (actor?.type === "character" && ["Infuse Item", "Quickbuild Gadget", "Brew Formula", "Suit Mods", "Combat Alchemy"].includes(this.name)) {
      const { makeWork } = await import("./artificer.mjs");
      return makeWork(actor);
    }
    if (actor?.type === "character" && this.name === "Construct Companion" && game.actors?.some?.(a => a.flags?.[SYS]?.companion?.master === actor.id && a.flags[SYS].companion.preset === "construct")) {
      const { constructBoost } = await import("./artificer.mjs");
      return constructBoost(actor);
    }
    // Iron Ox Wrestler, Lift and Throw: throw the creature you grapple (monk.mjs).
    if (this.name === "Lift and Throw" && actor?.type === "character") {
      const { throwGrappled } = await import("./monk.mjs");
      return throwGrappled(actor, event);
    }
    // Turn of Seasons: choose today's season (druid.mjs).
    if (this.name === "Turn of Seasons" && actor?.type === "character") {
      const { chooseSeason } = await import("./druid.mjs");
      return chooseSeason(actor);
    }
    // Undying Legion (Necromancer, 10th): once a day, the undead destroyed this encounter rise at half HP (legion.mjs).
    if (this.name === "Undying Legion" && actor?.type === "character") {
      const { undyingLegion } = await import("./legion.mjs");
      return undyingLegion(this);
    }
    // Wild Shape: pick the beast to become (transform.mjs).
    if (this.name === "Wild Shape" && actor && ["character", "npc"].includes(actor.type)) {
      const { wildShape } = await import("./transform.mjs");
      return wildShape(this, event);
    }
    // Features with options: one goes straight through, several ask which. A switch that's on with options of its own
    // (a Shifter's lineage while shifted) asks: one of them, or switch it off.
    const acts = this.availableActivities;
    if (acts.length && sys.toggle && sys.active) {
      const content = `<p>${esc(this.name)} is on.</p><div class="arn-acts">${acts.map((a, i) => `<label class="arn-act"><input type="radio" name="act" value="${i}" ${i === 0 ? "checked" : ""}>
        <strong>${esc(a.name)}</strong><br><small>${esc(a.text)}</small></label>`).join("")}<label class="arn-act"><input type="radio" name="act" value="-2"> <strong>Switch it off</strong></label></div>`;
      const pick = await DialogV2.wait({ window: { title: this.name, icon: "fa-solid fa-hand-sparkles" }, classes: ["arneyan"], position: { width: 420 }, content,
        buttons: [{ action: "ok", label: "Use", default: true, callback: (ev, btn) => Number(btn.form.querySelector("input[name=act]:checked")?.value ?? -1) }, { action: "cancel", label: "Cancel" }],
        rejectClose: false });
      if (typeof pick !== "number" || pick === -1) return;
      if (pick >= 0) return this._useActivity(acts[pick], event);
    }
    if (acts.length && !sys.toggle) {
      let act = acts[0];
      if (acts.length > 1) {
        const counted = this.usesCount;
        const usesLeft = counted ? counted.value : null;
        const content = `<p>${esc(this.name)}${counted ? ` (${esc(ArneyanItem.usesLeftText(counted))})` : ""}: pick one.</p>
          <div class="arn-acts">${acts.map((a, i) => `<label class="arn-act"><input type="radio" name="act" value="${i}" ${i === 0 ? "checked" : ""} ${(a.cost ?? 1) > 0 && usesLeft !== null && usesLeft < (a.cost ?? 1) && !((a.cost ?? 1) === 1 && this.luckUseLeft > 0) ? "disabled" : ""}>
            <strong>${esc(a.name)}</strong>${(a.cost ?? 1) === 0 ? ` <em>(${a.per ? `per ${esc(a.per)}` : "no use spent"})</em>` : ""}<br><small>${esc(a.text)}</small></label>`).join("")}</div>`;
        const pick = await DialogV2.wait({ window: { title: this.name, icon: "fa-solid fa-hand-sparkles" }, classes: ["arneyan"], position: { width: 420 }, content,
          buttons: [{ action: "ok", label: "Use", default: true, callback: (ev, btn) => Number(btn.form.querySelector("input[name=act]:checked")?.value ?? -1) }, { action: "cancel", label: "Cancel" }],
          rejectClose: false });
        if (typeof pick !== "number" || pick < 0) return;
        act = acts[pick];
      }
      return this._useActivity(act, event);
    }
    // Switchable abilities (Rage, a stance): using one flips it.
    if (sys.toggle) {
      const receipt = startReceipt(this);
      const on = !sys.active;
      const countedOn = on ? this.usesCount : null;
      if (on && (this.usesCount || sys.uses?.pool)) {
        if (!(await this._spendUses(1))) return;
        await this.update({ "system.active": true });
      } else {
        await this.update({ "system.active": on });
      }
      noteSpend(this, { t: "active", uuid: this.uuid, was: !on });
      if (on) await this._reacted();
      // Temporary HP each time it's switched on (a Beasthide Shifter's Constitution modifier).
      const temp = on ? await this._switchTemp() : "";
      // R-F67: the cost line on switching on (Rage's use), "No cost" switching off.
      const cost = on ? costHtml(this._costLine(countedOn, countedOn || sys.uses?.pool ? 1 : 0)) : costHtml("No cost");
      // What it does, in the book's words (R-F67), when it goes on.
      const words = on && String(sys.description ?? "").trim() ? `<details class="arn-card-desc" open><summary>Description</summary>${await foundry.applications.ux.TextEditor.implementation.enrichHTML(tidyDescription(sys.description, this), { rollData: actor?.getRollData?.() ?? {}, relativeTo: this })}</details>` : "";
      return ChatMessage.create({ speaker: ChatMessage.getSpeaker({ actor }), ...cardWhisper(actor), content: `<div class="arn-card">${this._cardHead()}${cost}<p>${on ? "Switched on" : "Switched off"}.${temp ? ` ${esc(temp)}` : ""}</p>${words}</div>`, flags: { arneyan: { itemUuid: this.uuid, ...spentFlags(receipt) } } });
    }
    const receipt = startReceipt(this);
    const counted = this.usesCount;
    if (!(await this._spendUses(1))) return;
    await this._reacted();
    let dc = sys.dc;
    // A manoeuvre that forces a save (Shield Blow) uses Strength or Dexterity, whichever is higher (books v0.10.25).
    // An ancestry trait's save uses the Ancestry Save DC, for the attribute its text names (Constitution by default).
    if (!dc && sys.save && sys.kind === "ancestry" && actor?.type === "character") dc = actor.getRollData?.()?.ancDC?.[ancestryAbility(this)] ?? null;
    if (!dc && sys.save && actor?.type === "character") dc = (sys.kind === "action" ? actor.system.martialDC : null) || actor.system.classDC;
    if (!dc && sys.save && actor?.type === "npc") dc = actor.system.spellDC;
    // A feature's effects scale with its class level (Stun Attack: 1d4 rounds from Monk 10th).
    const cl = actor?.type === "character" ? this.featureLevel : (actor?.system.level ?? 1);
    const self = await this._applySelf(cl);
    const lines = [];
    if (self.length) lines.push(`<p class="arn-card-meta">On ${esc(actor.name)}: ${self.map(e => esc(e.name)).join(", ")}</p>`);
    lines.push(this._actionButtons({ dc, cl }));
    return this.toChat(lines.join(""), { use: true, cost: this._costLine(counted, counted || sys.uses?.pool ? 1 : 0, { per: counted ? "" : sys.uses?.per || "" }), flags: spentFlags(receipt) });
  }
}

/** Last Chance (Fort DC 10): a natural 20 always stabilises, a natural 1 never does. */
export function lastChanceOk(f) {
  return !f.autoFail && (f.natural === 20 || (f.natural !== 1 && (Number(f.total) || 0) + (Number(f.luckBurned) || 0) >= 10));
}

/** Initiative: d20 + Dex + rules, with Advantage or Disadvantage from rules (Exhaustion 1 and so on). */
export class ArneyanCombatant extends Combatant {
  _getInitiativeFormula() {
    const a = this.actor;
    if (!a?.system?.mods) return super._getInitiativeFormula();
    const src = a.system.mods.adv("adv.init");
    const mode = modeFromEvent(null, src.values, { auto: true });
    const die = mode > 0 ? "2d20kh" : mode < 0 ? "2d20kl" : "1d20";
    const init = a.system.attributes.init ?? 0;
    return `${die} + ${init}`;
  }
}

/** The table an activity's roll result goes on: "1=Major Corruption; 2-20=Minor Corruption" and a total. */
export function tableFor(spec, total) {
  for (const part of String(spec ?? "").split(";")) {
    const m = part.trim().match(/^(\d+)(?:\s*-\s*(\d+))?\s*=\s*(.+)$/);
    if (m && total >= Number(m[1]) && total <= Number(m[2] ?? m[1])) return m[3].trim();
  }
  return "";
}
