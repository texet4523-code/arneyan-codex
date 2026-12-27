/**
 * Power Attack (HB 0.10.198, K471): "Once per round, when you hit with a Heavy melee weapon held in two hands and your
 * attack roll beats the target's AC by 5 or more, roll one extra weapon damage die (two from 10th level)." Nothing to
 * switch on or declare, no Disadvantage, and not a rider, so it joins a hit that carries one.
 *
 * The attack card's damage button reads its own roll against each target's AC. The die joins the damage by itself when
 * every creature hit was beaten by 5; it is a button on the damage card when only some were, when an AC isn't known, or
 * for a one-handed Heavy weapon that may be held in two hands. Once a round is counted in a fight, by attack card: the
 * same card's critical or second roll keeps the die, a later attack's doesn't get it.
 */
import { isTwoHanded } from "./effects.mjs";
import { outcomeFor } from "./rolls.mjs";
import { combatFor } from "./fight.mjs";

const SYS = "arneyan";
/** The damage card's key for it, among the extras asked for. */
export const POWER_ATTACK = "power-attack";
const MARGIN = 5;

const feat = actor => [...(actor?.items ?? [])].find(i => i.type === "feat" && i.name === "Power Attack") ?? null;

/**
 * The extra die for a hit with this weapon: { formula: "1d12", held }, or null. `dice`: the weapon's own dice on this
 * roll; `held`: whether it is known to be in two hands (else the player says so).
 */
export function powerAttackDie(actor, item, dice, { include = [] } = {}) {
  if (!feat(actor) || item?.type !== "weapon" || item.system?.ranged || !/\bheavy\b/i.test(String(item.system?.traits ?? ""))) return null;
  const size = String(dice ?? "").match(/d(\d+)/i)?.[1];
  if (!size) return null;
  const held = isTwoHanded(item, { include });
  // In one hand for certain: a Lance while mounted, or a Versatile weapon until its two-handed die is asked for.
  if (!held && (item.system?.toggle && item.system?.active || /\b(versatile|one[- ]handed)\b/i.test(item.system?.traits ?? ""))) return null;
  return { formula: `${(Number(actor.system?.level) || 1) >= 10 ? 2 : 1}d${size}`, held };
}

/**
 * Whether an attack roll beat the ACs it hit by 5: { state, who }. "all": every creature hit; "some": these (`who`), or
 * these whose AC isn't known; "ask": nothing to compare; "none". `f`: the attack card's flags; `only`: one target's uuid.
 */
export function powerAttackHit(f, only = null) {
  const targets = (f?.targets ?? []).filter(t => !only || t.uuid === only);
  if (!targets.length) return { state: "ask", who: "" };
  const total = (Number(f.total) || 0) + (Number(f.luckBurned) || 0);
  const known = t => t.ac !== null && t.ac !== undefined && t.ac !== "";
  const hits = targets.filter(t => !["failure", "nat1"].includes(outcomeFor(total, f.natural, t.ac, "attack")));
  const by5 = hits.filter(t => known(t) && total - Number(t.ac) >= MARGIN), unknown = hits.filter(t => !known(t));
  if (!by5.length && !unknown.length) return { state: "none", who: "" };
  if (by5.length === hits.length) return { state: "all", who: "" };
  if (!by5.length && unknown.length === hits.length) return { state: "ask", who: "" };
  return { state: "some", who: [...by5, ...unknown].map(t => t.name).join(", ") };
}

/** What a damage roll needs to know from its attack card (kept on the damage card for its second roll). */
export const powerAttackFrom = (message, only = null) => ({ ...powerAttackHit(message?.flags?.[SYS], only), card: message?.id ?? "" });

const roundOf = combat => (combat?.started ? `${combat.id}.${combat.round}` : "");
/** Has another attack this round had the die already? Outside a fight nothing is counted. */
export function powerAttackUsed(actor, card = "") {
  const now = roundOf(combatFor(actor)), was = actor?.flags?.[SYS]?.powerAttack;
  return !!now && was?.round === now && was.card !== card;
}
/** Mark this round's as used by this attack card. */
export async function markPowerAttack(actor, card = "") {
  const round = roundOf(combatFor(actor)), was = actor?.flags?.[SYS]?.powerAttack;
  if (!round || !actor.isOwner || (was?.round === round && was.card === card)) return;
  await actor.setFlag(SYS, "powerAttack", { round, card }).catch(() => null);
}

/**
 * What Power Attack does to one damage roll: { term } (the die, on the roll), { offer } (a button), { note } or {}.
 * `attack`: powerAttackFrom of the attack card, or null for damage rolled from the sheet.
 */
export function powerAttackOn(actor, item, dice, { include = [], attack = null } = {}) {
  const die = powerAttackDie(actor, item, dice, { include });
  const { state = "ask", who = "", card = "" } = attack ?? {};
  if (!die || state === "none") return {};
  const asked = include.includes(POWER_ATTACK), sure = state === "all" && die.held;
  if (powerAttackUsed(actor, card)) return asked || sure ? { note: "Power Attack: already used this round, so no extra die." } : {};
  if (asked || sure) return { term: { label: "Power Attack", value: `+${die.formula}` } };
  const when = [...(die.held ? [] : ["held in two hands"]), ...(state === "all" ? [] : state === "some" ? [`only against ${who}, where the attack roll beat the AC by 5 or more`] : ["the attack roll beat the AC by 5 or more"])];
  return { offer: { formula: die.formula, type: item.system.damageType, when: `Power Attack: ${when.join(", and ")}`, key: POWER_ATTACK } };
}
