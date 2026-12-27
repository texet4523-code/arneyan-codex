/**
 * Power Attack (HB 0.10.198 and 0.10.199, K471, K472): "Once per round, when you hit a creature with a Heavy melee
 * weapon, swung or thrown with two hands, and your attack roll beats its AC by 5 or more, roll one extra weapon damage
 * die (two from 10th level)." What rerolls the weapon's damage dice (Crushing Blow) rerolls this one too. Nothing to
 * switch on or declare, no Disadvantage, and not a rider, so it joins a hit that carries one. A critical rolls it once.
 *
 * The attack card's damage button reads its own roll against each target's AC. The die joins the damage by itself when
 * the one creature hit was beaten by 5. It is a button on the damage card when an AC isn't known, when the roll hit
 * several (the die is for one of them), or for a one-handed Heavy weapon that may be held in two hands. Once a round is
 * counted in a fight, by attack card and by the round of the attack: the same card's critical or second roll keeps the
 * die, a later attack's doesn't get it, and an attack that a second d20 turned into less gives the use back.
 */
import { isTwoHanded } from "./effects.mjs";
import { outcomeFor } from "./rolls.mjs";
import { combatFor } from "./fight.mjs";

const SYS = "arneyan";
/** The damage card's key for it, among the extras asked for. */
export const POWER_ATTACK = "power-attack";
const MARGIN = 5;

// (A copy kept from before, still a switch with its own Disadvantage and reminder, works its own way.)
const feat = actor => [...(actor?.items ?? [])].find(i => i.type === "feat" && i.name === "Power Attack" && !i.system?.toggle) ?? null;

/**
 * The extra die for a hit with this weapon: { formula: "1d12", held }, or null. `dice`: the weapon's own dice on this
 * roll, any reroll worked in ("1d12r<=2"); `held`: whether it is known to be in two hands (else the player says so).
 */
export function powerAttackDie(actor, item, dice, { include = [] } = {}) {
  if (!feat(actor) || item?.type !== "weapon" || item.system?.ranged || !/\bheavy\b/i.test(String(item.system?.traits ?? ""))) return null;
  const [, size, reroll = ""] = String(dice ?? "").match(/d(\d+)x?(r[<>=]*\d*)?/i) ?? [];
  if (!size) return null;
  const held = isTwoHanded(item, { include });
  // In one hand for certain: a Lance while mounted, or a Versatile weapon until its two-handed die is asked for.
  if (!held && (item.system?.toggle && item.system?.active && /^mounted$/i.test(String(item.system?.modeLabel ?? "").trim()) || /\b(versatile|one[- ]handed)\b/i.test(item.system?.traits ?? ""))) return null;
  return { formula: `${(Number(actor.system?.level) || 1) >= 10 ? 2 : 1}d${size}${reroll}`, held };
}

const pierces = item => /armou?r piercing/i.test(String(item?.system?.traits ?? ""));
/**
 * Whether an attack roll beat the AC it hit by 5: { state, who: [{ name, uuid }] }. "all": the one creature hit; "some":
 * several were hit, and these can take the die; "ask": nothing to compare, or Armour Piercing (up to 2 AC the card
 * doesn't count) could make the difference; "none". `f`: the attack card's flags; `only`: one target's uuid.
 */
export function powerAttackHit(f, { only = null, item = null } = {}) {
  const targets = (f?.targets ?? []).filter(t => !only || t.uuid === only);
  if (!targets.length) return { state: "ask", who: [] };
  const total = (Number(f.total) || 0) + (Number(f.luckBurned) || 0);
  const slack = pierces(item) ? 2 : 0;
  const known = t => t.ac !== null && t.ac !== undefined && t.ac !== "";
  const hits = targets.filter(t => !["failure", "nat1"].includes(outcomeFor(total, f.natural, t.ac, "attack")));
  const may = hits.filter(t => !known(t) || total - Number(t.ac) >= MARGIN - slack);
  if (!may.length) return { state: "none", who: [] };
  if (hits.length > 1) return { state: "some", who: may.map(({ name, uuid }) => ({ name, uuid })) };
  return { state: known(may[0]) && total - Number(may[0].ac) >= MARGIN ? "all" : "ask", who: [] };
}

/** What a damage roll needs to know from its attack card (kept on the damage card for its second roll). */
export const powerAttackFrom = (message, opts = {}) => ({ ...powerAttackHit(message?.flags?.[SYS], opts), card: message?.id ?? "", round: message?.flags?.[SYS]?.stamp ?? "", ...(pierces(opts.item) ? { pierces: true } : {}) });

/** The round now ("<combat>.<round>"), or "" outside a fight, where nothing is counted. */
export const roundNow = actor => { const c = combatFor(actor); return c?.started ? `${c.id}.${c.round}` : ""; };
const usesOf = actor => { const u = actor?.flags?.[SYS]?.powerAttack; return Array.isArray(u) ? u : []; };
/** Did an attack card that used the die stop beating the AC by 5 afterwards (a second d20)? Its use is free again. */
const undone = u => { const f = globalThis.game?.messages?.get?.(u.card)?.flags?.[SYS]; return f?.kind === "attack" && (f.targets ?? []).length > 0 && powerAttackHit(f, { item: { system: { traits: u.pierces ? "Armour Piercing" : "" } } }).state === "none"; };
/** Has another attack made in this round had the die already, or this one against another creature it hit (`uuid`)? */
export function powerAttackUsed(actor, { card = "", round = "" } = {}, uuid = "") {
  return !!round && usesOf(actor).some(u => u.round === round && (u.card !== card || (u.uuid ?? "") !== uuid) && !undone(u));
}
/** Mark the attack's round as used by its card (the last few are kept: damage can be rolled after the round ends). */
export async function markPowerAttack(actor, { card = "", round = "", pierces: ap = false } = {}, uuid = "") {
  const uses = usesOf(actor);
  if (!round || !actor.isOwner || uses.some(u => u.round === round && u.card === card && (u.uuid ?? "") === uuid)) return;
  await actor.setFlag(SYS, "powerAttack", [...uses, { round, card, ...(uuid ? { uuid } : {}), ...(ap ? { pierces: true } : {}) }].slice(-6)).catch(() => null);
}

/**
 * What Power Attack does to one damage roll: { term } (the die, on the roll; `only`, the one creature that card is then
 * for), { offers } (buttons) or { note }. `attack`: powerAttackFrom of the attack card, or null for damage rolled from
 * the sheet.
 */
export function powerAttackOn(actor, item, dice, { include = [], attack = null } = {}) {
  const die = powerAttackDie(actor, item, dice, { include });
  const { state = "ask", who = [] } = attack ?? {};
  if (!die || state === "none") return {};
  const asked = include.find(k => String(k).startsWith(POWER_ATTACK)), sure = state === "all" && die.held;
  const spent = { note: "Power Attack: already used this round, so no extra die." };
  // Several hit by one roll: the die is for one of them, once.
  if (state !== "some" && powerAttackUsed(actor, attack ?? {})) return asked || sure ? spent : {};
  const term = { label: "Power Attack", value: `+${die.formula}` };
  if (asked && state === "some") {
    const only = who.find(w => asked === `${POWER_ATTACK}:${w.uuid}`);
    if (only && powerAttackUsed(actor, attack, only.uuid)) return spent;
    return only ? { term, only, note: `This card is for ${only.name} alone (Power Attack). The first card's damage is for the others hit: target only them, then Alt-click its apply button.` } : {};
  }
  if (asked || sure) return { term };
  const hands = die.held ? "" : "held in two hands", offer = (when, key) => ({ formula: die.formula, type: item.system.damageType, when: `Power Attack: ${[when, hands].filter(Boolean).join(", ")}`, key });
  if (state === "some") return { offers: who.filter(w => !powerAttackUsed(actor, attack, w.uuid)).map(w => offer(`against ${w.name} alone`, `${POWER_ATTACK}:${w.uuid}`)) };
  return { offers: [offer(state === "all" ? "" : "the attack roll beat the AC by 5 or more", POWER_ATTACK)] };
}
