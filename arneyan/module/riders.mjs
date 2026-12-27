/**
 * Riders on a hit (R-F50, K213 and K221). Under a hit, the attack card lists the attacker's own riders (Codex, Riders:
 * an extra effect a class, kit or feat feature adds to a hit, once a round or once an encounter) that are still free
 * this round: the Fighter's weapon manoeuvre, Press the Advantage and Fighter Manoeuvres, Hunter's Tricks, Brutal and
 * Terrifying, Cleaving Fury, Blessed Weapon, Spellstrike, Exploit and Sneak Attack's dice, Favoured Enemy's die. One
 * click uses it (its roll, save or contest, as its own button would). Once one is used on a hit the others grey out,
 * since a hit carries one of your riders unless one names the other (Blessed Weapon and Smite, Hunter's Tricks and the
 * Favoured Enemy die, First Blood and Sneak Attack). A rider used this round greys out on later cards too.
 *
 * Only the attacker's owner sees the row; it is drawn when the card is shown, so it follows what is left.
 */
import { shownName } from "./names.mjs";
import { startReceipt, spendCard } from "./usecard.mjs";
import { weaponGroup, featureLevel, isFirearm, rerollDice } from "./effects.mjs";
import { outcomeFor, damageRoll } from "./rolls.mjs";
import { combatFor } from "./fight.mjs";
import { powerAttackFrom } from "./powerattack.mjs";
import { markedBy } from "./turns.mjs";
import { poisonOn, lethalDoseFree, poisonHit, lethalDose } from "./poisons.mjs";

const SYS = "arneyan";
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const features = actor => [...(actor?.items ?? [])].filter(i => ["ability", "feat"].includes(i.type));
const feature = (actor, name) => features(actor).find(i => i.name === name) ?? null;
const levelIn = (actor, cls) => Number([...(actor?.items ?? [])].find(i => i.type === "class" && i.name.startsWith(cls))?.system?.levels) || 0;
const raging = actor => features(actor).some(i => i.system?.toggle && i.system.active && /^rage$/i.test(i.name));
const acts = item => item?.availableActivities ?? item?.system?.activities ?? [];
const actOf = (item, name) => acts(item).find(a => a.name === name) ?? null;

/** The weapon's damage dice alone ("1d8+3" gives "1d8"). */
export const weaponDiceOf = weapon => (String(weapon?.system?.damage ?? "").match(/\d*d\d+/gi) ?? []).join("+");

const SIZES = ["tiny", "small", "medium", "large", "huge", "gargantuan"];
// Primeval Avatar: one size larger while raging (rule "size.step", for Brutal and Savage Swing).
const sizeIdx = a => Math.min(SIZES.length - 1, Math.max(0, SIZES.indexOf(a?.system?.details?.size ?? "medium")) + Math.max(0, Math.floor(Number(a?.system?.mods?.sum?.("size.step")) || 0)));

/** The weapon group manoeuvre (Weapon Training) for a group. */
export const GROUP_MANOEUVRE = {
  bind: { label: "Bind", contest: "disarm", text: "Bind: a Disarm contest against the target." },
  hew: { label: "Hew", save: "fort", text: "Hew: a creature your size or smaller makes a Fortitude save against your Class Save DC or is knocked Prone." },
  hook: { label: "Hook", contest: "trip", text: "Hook: a Trip contest against the target, at your weapon's full reach." },
  "pinning fire": { label: "Pinning Fire", text: "Pinning Fire: the target has Disadvantage on its next attack roll." },
  clinch: { label: "Clinch", contest: "grapple", text: "Clinch: a Grapple contest against the target." }
};

/**
 * The attacker's riders for a hit with this weapon on this target. Each: { key (once a round per key), label, text,
 * per ("round" or "encounter"), times (a round), joins (keys it combines with on one hit), and what it does: act
 * (an item's activity), use (an item used as itself), contest, save, damage ({ formula, type, crit }), or note }.
 */
export function ridersFor(actor, weapon, target, { melee = !weapon?.system?.ranged, coat = null, lethalFree = false } = {}) {
  const out = [];
  if (actor?.type !== "character" || weapon?.type !== "weapon") return out;
  // Fighter: the group manoeuvre of your Weapon Specialisation group, with that group's weapons.
  const spec = feature(actor, "Weapon Specialisation");
  const picked = String((spec?.system?.optionChoice?.value ?? [])[0] ?? "").toLowerCase();
  const group = weaponGroup(weapon);
  if (feature(actor, "Weapon Training") && picked && group === picked && GROUP_MANOEUVRE[group]) {
    const g = GROUP_MANOEUVRE[group];
    const small = g.save !== "fort" || !target || sizeIdx(target) <= sizeIdx(actor);
    if (small) out.push({ key: "weapon-training", label: g.label, text: g.text, contest: g.contest, save: g.save, item: feature(actor, "Weapon Training"), note: !g.contest && !g.save });
  }
  // Press the Advantage (3rd): one contest on a melee hit.
  if (melee && feature(actor, "Press the Advantage")) {
    for (const [kind, label] of [["trip", "Trip"], ["disarm", "Disarm"], ["dirty", "Dirty Trick"]])
      out.push({ key: "press-the-advantage", label: `Press the Advantage: ${label}`, text: `A ${label} contest against the creature you hit.`, contest: kind, item: feature(actor, "Press the Advantage") });
  }
  // Fighter Manoeuvres (4th): the ones learned, each once a round.
  const fm = feature(actor, "Fighter Manoeuvres");
  for (const a of acts(fm)) out.push({ key: `fm-${a.name}`, label: a.name, text: a.text, act: a, item: fm });
  // Ranger: Hunter's Tricks on a hit against your marked prey; Favoured Enemy's extra die.
  const ht = feature(actor, "Hunter's Tricks");
  if (ht && target && markedBy(target, actor, "Marked Prey")) {
    for (const a of acts(ht)) out.push({ key: "hunters-tricks", label: a.name, text: a.text, act: a, item: ht, joins: ["favoured-enemy"] });
  }
  const fe = feature(actor, "Favoured Enemy");
  if (fe && weaponDiceOf(weapon)) {
    const die = weaponDiceOf(weapon).match(/d\d+/i)?.[0] ?? "d6";
    out.push({ key: "favoured-enemy", label: "Favoured Enemy die", text: `Against a favoured enemy: one extra weapon damage die (1${die}), ignoring its Resistance.`, damage: { formula: `1${die}`, type: weapon.system.damageType ?? "" }, item: fe, joins: ["hunters-tricks"] });
  }
  // Barbarian, while raging: Brutal or Terrifying (the rage's style), and Cleaving Fury on a melee hit.
  if (raging(actor)) {
    const rs = feature(actor, "Rage Styles");
    const bl = levelIn(actor, "Barbarian");
    const brutal = actOf(rs, "Brutal");
    // Kits that replace a style (Drake's Followers: Drake's Fury for Brutal; Street Fighter: Cheap Shot for Terrifying).
    const drake = feature(actor, "Drake's Fury"), cheap = feature(actor, "Cheap Shot");
    // Wall-Breaker, Break the Line: a Brutal shove lets you step into the space it left (15ft shoves from 9th).
    const btl = feature(actor, "Break the Line");
    const btlText = btl ? ` Break the Line: when you shove it, you can step into the space it left as part of the same attack, provoking no Attacks of Opportunity${bl >= 9 ? "; your shoves move it 15ft" : ""}.` : "";
    if (brutal && !drake && (!target || sizeIdx(target) <= sizeIdx(actor) + 1)) out.push({ key: "brutal", label: "Brutal", text: `${brutal.text}${btlText}`, act: brutal, item: rs, times: bl >= 8 ? 2 : 1 });
    if (drake) for (const [kind, label] of [["trip", "Trip"], ["grapple", "Grapple"]])
      out.push({ key: "drakes-fury", label: `Drake's Fury: ${label}`, text: `Drake's Fury (while raging, once per round): a ${label} contest against the creature you hit, with Advantage.`, contest: kind, adv: "Drake's Fury", item: drake });
    const intim = feature(actor, "Intimidate");
    if (actOf(rs, "Terrifying") && intim && !cheap) out.push({ key: "terrifying", label: "Terrifying", text: actOf(rs, "Terrifying").text, use: intim, item: rs });
    // HB v0.10.166: from 9th a Dirty Trick that lands also leaves it Dazed until the end of its next turn (no Advantage).
    if (cheap) out.push({ key: "cheap-shot", label: "Cheap Shot: Dirty Trick", text: `Cheap Shot (while raging, once per round): a Dirty Trick against the creature you hit.${bl >= 9 ? " If it lands, the creature is also Dazed until the end of its next turn." : ""}`, contest: "dirty", item: cheap });
    const cf = feature(actor, "Cleaving Fury");
    if (cf && melee && weaponDiceOf(weapon)) {
      // "A roll of your weapon's damage dice": what rerolls them (the Orc's two-handed 1s) counts.
      const n = Number(String(actor.weaponDice?.(weapon)?.formula ?? "").match(/r<=(\d+)/)?.[1]) || 0;
      const cfDice = rerollDice(weaponDiceOf(weapon), n);
      // From 15th it adds your Rage bonus (+4 from 15th).
      const bonus = levelIn(actor, "Barbarian") >= 15 ? "+4" : "";
      out.push({ key: "cleaving-fury", label: "Cleaving Fury", text: `Another enemy within your reach takes ${weaponDiceOf(weapon)}${bonus ? ` + your Rage bonus` : ""} damage, no attack roll (target it first).`, damage: { formula: `${cfDice}${bonus}`, type: weapon.system.damageType ?? "", other: true }, item: cf });
    }
  }
  // Paladin: Blessed Weapon's radiant die (it adds to a Smite).
  const bw = feature(actor, "Blessed Weapon");
  const bwa = actOf(bw, "Blessed Weapon");
  if (bwa) out.push({ key: "blessed-weapon", label: "Blessed Weapon", text: `${bwa.text} Rolled here on its own card: don't also tick it on the damage card.`, damage: { formula: bwa.formula, type: bwa.damageType }, item: bw, joins: ["smite"] });
  // Spellblade: Spellstrike (a cantrip's, or a slot's), once a round (through your bonded weapon type: the player's to say).
  const ss = feature(actor, "Spellstrike");
  if (ss) {
    const cantrip = acts(ss).filter(a => /^Cantrip Spellstrike/.test(a.name)).at(-1);
    const levelled = acts(ss).filter(a => /^Levelled Spellstrike/.test(a.name));
    const sl = levelIn(actor, "Spellblade");
    // Bladebound, Bladesong (HB 0.10.145, in place of Attuned Edge's dice): the creature the Spellstrike hits has
    // Disadvantage on a Reflex save against its spell, while you wield only your bonded weapon in light armour or none.
    const bladesong = !!feature(actor, "Bladesong");
    const attuned = false;
    // Shadow Edge, First Cut: against an unaware target, one more Cantrip Spellstrike die, and Disadvantage on the
    // Levelled Spellstrike's save (9th: also a creature that can't see you). The player says whether it applies.
    const firstCut = !!feature(actor, "First Cut");
    const unaware = sl >= 9 ? "unaware of you (surprised, or you are Hidden from it), or it can't see you" : "unaware of you (surprised, or you are Hidden from it)";
    if (cantrip) {
      const f = cantripFormula(cantrip.formula, { attuned, sixes: attuned && sl >= 9 });
      out.push({ key: "spellstrike", label: cantrip.name.replace(/\(.*\)/, `(${f})`), text: `${cantrip.text}${attuned ? ` Attuned Edge: 1s are rerolled${sl >= 9 ? ", and the dice are d6s" : ""}.` : ""}`, damage: { formula: f, type: cantrip.damageType || "force", noCrit: true }, item: ss, spellstrike: true });
      // HB v0.10.154: an attack cantrip you know delivered this way lands its own damage and effect too, resolving as
      // that cantrip normally would (its card follows the Spellstrike dice, which take its damage type).
      for (const sp of attackCantrips(actor)) {
        out.push({ key: "spellstrike", label: `Cantrip Spellstrike: ${sp.name} (${f} ${sp.system.damageType})`, text: `Cantrip Spellstrike delivering ${sp.name}: ${f} ${sp.system.damageType} through the strike, then ${sp.name}'s own damage and effect land on the creature hit, resolving as the cantrip normally would.`,
          damage: { formula: f, type: sp.system.damageType, noCrit: true }, item: ss, spellstrike: true, cantrip: sp.uuid });
        if (firstCut) {
          const g = cantripFormula(cantrip.formula, { attuned, sixes: attuned && sl >= 9, extra: 1 });
          out.push({ key: "spellstrike", label: `Cantrip Spellstrike, First Cut: ${sp.name} (${g} ${sp.system.damageType})`, text: `Only if the target is ${unaware}: one more die. Then ${sp.name}'s own damage and effect land on the creature hit.`,
            damage: { formula: g, type: sp.system.damageType, noCrit: true }, item: ss, spellstrike: true, cantrip: sp.uuid });
        }
      }
      if (firstCut) {
        const g = cantripFormula(cantrip.formula, { attuned, sixes: attuned && sl >= 9, extra: 1 });
        out.push({ key: "spellstrike", label: `Cantrip Spellstrike, First Cut (${g})`, text: `Only if the target is ${unaware}: one more die.`, damage: { formula: g, type: cantrip.damageType || "force", noCrit: true }, item: ss, spellstrike: true });
      }
    }
    for (const a of levelled) out.push({ key: "spellstrike", label: a.name, text: `${a.text}${firstCut ? ` First Cut: if the target is ${unaware}, it makes the spell's save with Disadvantage.` : ""}${bladesong ? " Bladesong (only your bonded weapon in hand, light armour or none): it makes any Reflex save against the spell with Disadvantage." : ""} Declared before you roll; if the attack misses, the spell stays held on your blade (its slot spent) and your next hit with your bonded weapon type delivers it (HB 0.10.143).`, damage: { formula: a.formula, type: a.damageType || "force", noCrit: true }, item: ss, spellstrike: true });
  }
  // Knight: Knight's Favour (10th), an extra weapon damage die once a round (on your own hit or an ally's: the ally's
  // button is on their card, below); Champion's Blow (Champion) and Honour Attack's 15th-level doubling on a hit on
  // your Challenged foe (one doubling per hit).
  const kf = feature(actor, "Knight's Favour");
  if (kf && weaponDiceOf(weapon)) {
    const die = weaponDiceOf(weapon).match(/d\d+/i)?.[0] ?? "d6";
    out.push({ key: "knights-favour", label: "Knight's Favour die", text: `Knight's Favour: one extra weapon damage die (1${die}), once per round (yours or an ally's hit). It can land on the same hit as Inspire's extra die.`, damage: { formula: `1${die}`, type: weapon.system.damageType ?? "" }, item: kf, joins: ["champions-blow", "honour-doubled"] });
  }
  const challenged = target && markedBy(target, actor, "Challenged");
  const cb = feature(actor, "Champion's Blow");
  if (cb && challenged && weaponDiceOf(weapon) && (!cb.usesCount || cb.usesCount.value > 0)) out.push({ key: "champions-blow", label: "Champion's Blow: double the dice", text: "Your hit on your Challenged foe doubles the weapon's damage dice (flat modifiers are not doubled). Rolled here in place of the card's damage. One doubling per hit (not with a lance's charge).", doubled: true, spend: cb, item: cb, joins: ["knights-favour"] });
  const ha = feature(actor, "Honour Attack");
  if (ha && challenged && levelIn(actor, "Knight") >= 15 && weaponDiceOf(weapon) && ha.usesCount && ha.usesCount.value > 0) out.push({ key: "honour-doubled", label: "Honour Attack: double the dice", text: "Once per encounter, your first hit on your Challenged foe doubles the weapon's damage dice (flat modifiers are not doubled). Rolled here in place of the card's damage. One doubling per hit (not with a lance's charge).", doubled: true, spend: ha, item: ha, joins: ["knights-favour"] });
  // Swashbuckler: Opening Flourish, Charisma (minimum 1) on the first melee weapon hit each round (the first two with
  // Every Move a Statement). Not a rider: a button under the hit (C42, 6 Dec: "forgot to add Opening Flourish").
  const flo = feature(actor, "Opening Flourish");
  if (flo && melee) {
    const cha = Math.max(1, Number(actor.system?.abilities?.cha?.mod) || 0);
    const two = !!feature(actor, "Every Move a Statement");
    // HB v0.10.167: from 9th, both hits on one creature that fails the second hit's Bravado save: Taunt and Rattle both.
    const both = two && levelIn(actor, "Swashbuckler") >= 9 ? " Every Move a Statement: when both hits land on the same creature and it fails its save against the Bravado on the second, it suffers both Taunt and Rattle." : "";
    out.push({ key: "opening-flourish", label: `Opening Flourish (+${cha})`, text: `Once per round${two ? " (twice, Every Move a Statement)" : ""}, when you hit a creature with a melee weapon attack: your Charisma modifier (minimum 1) to the damage.${both}`,
      damage: { formula: String(cha), type: weapon.system.damageType || "" }, item: flo, free: true, times: two ? 2 : 1 });
  }
  // Rogue and Assassin: the extra dice (once a round).
  const ex = feature(actor, "Exploit"), exa = actOf(ex, "Exploit damage");
  if (exa) out.push({ key: "exploit", label: `Exploit dice${exa.formula ? ` (+${exa.formula})` : ""}`, text: exa.text || "Exploit's extra dice (its conditions met: see the card).", damage: { formula: exa.formula, type: exa.damageType || weapon.system.damageType || "" }, item: ex });
  // Backstab (Rogue): a Light or Finesse melee hit on a creature that can't see you multiplies the weapon's dice (the
  // Progression Table's multiplier at this level); not with Exploit. Its button rolls the hit's damage in place of the card's.
  const bs = feature(actor, "Backstab"), bsa = actOf(bs, "Backstab");
  const bsMult = Number(String(bsa?.text ?? "").match(/damage dice by (\d+)/i)?.[1]) || 0;
  if (bs && bsMult > 1 && melee && /\b(light|finesse)\b/i.test(String(weapon.system?.traits ?? "")) && weaponDiceOf(weapon)) {
    out.push({ key: "backstab", label: `Backstab: ×${bsMult} weapon dice (${multipliedDice(weaponDiceOf(weapon), bsMult)})`, text: `Only if it can't see you: the hit's weapon dice ×${bsMult} (flat modifiers are not multiplied). Rolled here in place of the card's damage. Not with Exploit; it counts as an Exploit for Snatch, Dirty Fighting and your kit.`, doubled: true, mult: bsMult, item: bs, joins: ["dirty-fighting", "guild-contract"] });
  }
  const sa = feature(actor, "Sneak Attack"), saa = actOf(sa, "Sneak Attack damage");
  // A Sneak Attack and the extra dice that go with it (one family: any of them can land on the same hit).
  const saJoins = key => SA_FAMILY.filter(k => k !== key);
  // Cold Blood (15th): every Sneak Attack die ignores Resistance to physical damage (not immunity).
  const cold = !!feature(actor, "Cold Blood");
  if (saa) out.push({ key: "sneak-attack", label: `Sneak Attack dice${saa.formula ? ` (+${saa.formula})` : ""}`, text: saa.text || "Sneak Attack's extra dice.", damage: { formula: saa.formula, type: saa.damageType || weapon.system.damageType || "", sure: cold }, item: sa, joins: saJoins("sneak-attack") });
  const fb = feature(actor, "First Blood"), fba = acts(fb)[0];
  if (fba && target) out.push({ key: "first-blood", label: "First Blood die", text: fba.text || "First Blood: one extra Sneak Attack die against a creature that hasn't acted yet.", damage: { formula: fba.formula, type: fba.damageType || weapon.system.damageType || "", sure: cold }, item: fb, joins: saJoins("first-blood") });
  if (saa) {
    const al = levelIn(actor, "Assassin");
    // Finishing Blow (10th): against a creature at half its HP or less.
    const fin = feature(actor, "Finishing Blow");
    const hp = target?.system?.attributes?.hp;
    if (fin && hp && Number(hp.max) > 0 && Number(hp.value) <= Number(hp.max) / 2)
      out.push({ key: "finishing-blow", label: "Finishing Blow die (1d6)", text: "Finishing Blow: a Sneak Attack against a creature at half its HP or less deals one extra Sneak Attack die.", damage: { formula: "1d6", type: weapon.system.damageType || "", sure: cold }, item: fin, joins: saJoins("finishing-blow") });
    // Guild Crow, Sanctioned Strike (9th): the first Sneak Attack each encounter against a contract target (a Dossier).
    const sst = feature(actor, "Sanctioned Strike");
    if (sst && al >= 9 && target && markedBy(target, actor, "Dossier") && actor.getFlag?.(SYS, "sanctioned") !== fightKey())
      out.push({ key: "sanctioned-strike", label: "Sanctioned Strike die (1d6)", text: "Sanctioned Strike: your first Sneak Attack each encounter against a contract target deals one extra Sneak Attack die.", damage: { formula: "1d6", type: weapon.system.damageType || "", sure: cold }, item: sst, perFight: "sanctioned", joins: saJoins("sanctioned-strike") });
    // Veiled Operative, Clean Hands (9th): after a Hide that succeeded, the next Sneak Attack on a creature that can't see you.
    const ch = feature(actor, "Clean Hands");
    if (ch && al >= 9) out.push({ key: "clean-hands", label: "Clean Hands die (1d6)", text: "Only if the Hide you made after a Sneak Attack succeeded, and this creature can't see you: one extra Sneak Attack die.", damage: { formula: "1d6", type: weapon.system.damageType || "", sure: cold }, item: ch, joins: saJoins("clean-hands") });
  }
  // Perfect Study (15th): study as part of an attack. Not a rider: it never takes the hit's rider.
  const ps = feature(actor, "Perfect Study"), study = actOf(feature(actor, "Study"), "Study");
  if (ps && study && target && !markedBy(target, actor, "Studied")) out.push({ key: "perfect-study", label: "Perfect Study: study it", text: "Perfect Study: you study the creature as part of this attack (target it, then apply Studied).", act: study, item: feature(actor, "Study"), free: true });
  // Tideblade, Unsteady Ground (9th): a creature on unsteady ground makes a Reflex save or falls Prone (the player's call).
  const ug = feature(actor, "Unsteady Ground");
  if (ug && levelIn(actor, "Assassin") >= 9) out.push({ key: "unsteady-ground", label: "Unsteady Ground: Reflex save", text: "If it is swimming, in water above its knees, or on ice, a ledge or a pitching deck: it makes a Reflex save against your Class Save DC or falls Prone (or into the water).", save: "ref", item: ug, free: true });
  // Survivor, Hard to Kill: after the first drop below half HP this encounter, the next unarmed hit deals an extra die.
  const htk = feature(actor, "Hard to Kill");
  if (htk && /^(unarmed strike|fist)$/i.test(weapon._source?.name ?? weapon.name) && actor.getFlag?.(SYS, "hardToKill")?.ready) {
    const die = String(actor.ownDice?.(weapon) ?? weapon.system.damage ?? "").match(/d\d+/i)?.[0] ?? "d4";
    out.push({ key: "hard-to-kill", label: `Hard to Kill die (1${die})`, text: "Hard to Kill: your first unarmed hit since you dropped below half HP this encounter deals an extra unarmed damage die.", damage: { formula: `1${die}`, type: weapon.system.damageType || "bludgeoning" }, item: htk, free: true, clears: "hardToKill" });
  }
  // Swashbuckler, Disarming Strike (4th; the Black Street's Anything Goes from 1st, for held items other than weapons).
  const ds = feature(actor, "Disarming Strike"), ag = feature(actor, "Anything Goes");
  if (melee && (ds || ag)) out.push({ key: "disarming-strike", label: "Disarming Strike", text: `It makes a Fortitude save against your Class Save DC or drops one ${ds ? "item" : "held item other than a weapon (a flask, key, document or pouch)"} it holds; you can knock it up to 10ft away.${ag ? " Anything Goes: no save if your attack roll beat its AC by 10 or more and it is no more than one size larger than you." : ""}`, save: "fort", item: ds ?? ag });
  // Rogue: Dirty Fighting's Dirty Trick and Snatch, when Exploit hits a creature within 5ft (the player's call); the
  // Guild Robin's Guild Contract marks it for the next ally's attack.
  const exf = feature(actor, "Exploit");
  if (exf && melee) {
    const df = feature(actor, "Dirty Fighting");
    if (df) out.push({ key: "dirty-fighting", label: "Dirty Fighting: Dirty Trick", text: "When your Exploit hits a creature within 5ft: a Dirty Trick contest against it as part of the hit (once per round).", contest: "dirty", item: df, joins: ["exploit", "guild-contract"] });
    const sn = feature(actor, "Snatch");
    if (sn) {
      const tl = Number(target?.system?.level ?? target?.system?.details?.level) || 0;
      out.push({ key: "exploit", label: "Snatch (instead of the Exploit die)", text: `When your Exploit hits a creature within 5ft: in place of the Exploit's damage die, take one unsecured item (a pouch, potion, scroll or wand) with a Pick Pocket check${target ? ` against DC ${10 + Math.floor(tl / 2)} (10 + half its Level)` : " against 10 + half its Level"}.`, item: sn, note: true, joins: ["dirty-fighting", "guild-contract"] });
    }
  }
  const gc = feature(actor, "Guild Contract");
  const gci = (gc?.system?.applies ?? []).findIndex(e => e.name === "Guild Mark");
  if (gc && gci >= 0 && target) out.push({ key: "guild-contract", label: "Guild Contract: Guild Mark", text: `When your Exploit hits: the next ally to hit it before your next turn deals your Exploit die as extra damage.${levelIn(actor, "Rogue") >= 9 ? " From 9th every ally's first hit on it does." : ""}`, applyIdx: gci, item: gc, free: true });
  // Watchman, Precision Placement: once per round, a firearm hit becomes a Called Shot (Leg; Arm too from 9th).
  const pp = feature(actor, "Precision Placement"), cs = feature(actor, "Called Shot");
  if (pp && isFirearm(weapon)) {
    const parts = levelIn(actor, "Gunslinger") >= 9 && cs ? ["Leg", "Arm"] : ["Leg"];
    // Before the Called Shot feature (4th), from 1st: the save on a plain card (the Codex's Called Shot: Leg).
    const LEG = "Leg: it makes a Fortitude save against your Class Save DC or its speed is halved for 1 round (see Called Shot in the Codex).";
    for (const p of parts) {
      const a = actOf(cs, p);
      const text = `This hit becomes a Called Shot (${p}), undeclared and without Disadvantage: your one called shot this round. ${a?.text ?? (p === "Leg" ? LEG : "")}`;
      out.push(a ? { key: "called-shot", label: `Precision Placement: Called Shot (${p})`, text, act: a, item: cs }
        : { key: "called-shot", label: `Precision Placement: Called Shot (${p})`, text, save: "fort", item: pp });
    }
  }
  // Duellist, Counterstroke: the next hit on a creature that missed you in melee (or an ally within your reach, from 9th).
  const cst = feature(actor, "Counterstroke");
  if (cst && weaponDiceOf(weapon)) {
    const die = weaponDiceOf(weapon).match(/d\d+/i)?.[0] ?? "d6";
    out.push({ key: "counterstroke", label: `Counterstroke die (1${die})`, text: `Only if it missed ${levelIn(actor, "Fighter") >= 9 ? "you, or an ally within your reach," : "you"} with a melee attack since the start of your last turn: one extra weapon damage die.`, damage: { formula: `1${die}`, type: weapon.system.damageType ?? "" }, item: cst, free: true });
  }
  // Poison on the weapon when this attack was made (poisons.mjs; the card keeps it), and Lethal Dose's first poisoned
  // hit each encounter: not riders either.
  if (coat) {
    out.push({ key: "poison", label: `${coat.name}`, text: `Poisoned weapon: ${coat.name}'s save${coat.damage ? `, ${coat.damage} poison damage` : ""}${coat.poisoned ? " and Poisoned" : ""}. Counts this hit.`, poison: coat, free: true, times: 99 });
    if (lethalFree && lethalDoseFree(actor)) out.push({ key: "lethal-dose", label: "Lethal Dose (+1d6 poison)", text: "The first hit each encounter with a poisoned weapon also deals +1d6 poison damage (a Fortitude save against your Class Save DC negates it).", lethal: true, free: true });
  }
  return out;
}

/** Sneak Attack and the extra dice that land with it. */
const SA_FAMILY = ["sneak-attack", "first-blood", "finishing-blow", "sanctioned-strike", "clean-hands"];

/** This fight's id ("none" outside one), for uses once an encounter. */
const fightKey = () => (game.combat?.started ? game.combat.id : "none");

/**
 * The Cantrip Spellstrike's dice with a kit's changes: Attuned Edge rerolls 1s ("r1") and rolls d6s from 9th; First
 * Cut adds a die. "2d4" with { attuned, extra: 1 } gives "3d4r1". Pure.
 */
export function cantripFormula(formula, { attuned = false, sixes = false, extra = 0 } = {}) {
  return String(formula ?? "").replace(/(\d*)d(\d+)/i, (_, n, f) => `${(Number(n) || 1) + extra}d${sixes ? 6 : f}${attuned ? "r1" : ""}`);
}

/**
 * After a Spellstrike hits: Arcane Cascade goes on the Spellblade (the book: it happens), and a card offers what the
 * kit adds: Warding Strike on the targeted ally (allies from 9th) within 10ft, and Drift Step's free 10ft.
 */
async function afterSpellstrike(actor) {
  const { applyItemEffect } = await import("./chat.mjs");
  const lines = [], buttons = [];
  const ac = feature(actor, "Arcane Cascade");
  const ai = (ac?.system?.applies ?? []).findIndex(e => (e.name || ac.name) === "Arcane Cascade");
  const sl = levelIn(actor, "Spellblade");
  const { cascadeJustOn } = await import("./documents.mjs");
  if (ai >= 0 && !cascadeJustOn(actor)) {
    await applyItemEffect(ac, ai, featureLevel(actor, ac), [actor]);
    lines.push(`Arcane Cascade is on ${actor.name}: the first ${sl >= 9 ? "two attacks" : "attack"} against them before their next turn ${sl >= 9 ? "have" : "has"} Disadvantage.`);
  }
  // Arcane Cascade also covers one ally within 10ft (every ally from 9th; HB 0.10.145, taking in Warding Strike), and
  // with Wardblade's Shield and Sigil every ally adjacent to you while you carry a shield.
  const allyIdx = (ac?.system?.applies ?? []).findIndex(e => e.name === "Arcane Cascade (ally)");
  if (allyIdx >= 0) {
    const shield = !!feature(actor, "Shield and Sigil") && [...actor.items].some(i => i.type === "armour" && i.system?.equipped && i.system?.category === "shield");
    lines.push(`Arcane Cascade: ${sl >= 9 ? "every ally" : "one ally you choose"} within 10ft${shield ? ", and every ally adjacent to you (Shield and Sigil)" : ""}: the first attack against ${sl >= 9 || shield ? "each" : "it"} before your next turn has Disadvantage.`);
    buttons.push(`<button type="button" class="arn-apply-effect" data-item-uuid="${ac.uuid}" data-index="${allyIdx}" data-cl="${featureLevel(actor, ac)}"><i class="fa-solid fa-shield"></i> Arcane Cascade: apply to the targeted ${sl >= 9 || shield ? "allies" : "ally"}</button>`);
  }
  // Driving Strike (1st): a Strength melee Spellstrike can push (Prone, Fortitude negates, from 9th). Not a rider.
  if (feature(actor, "Spellstrike") && sl >= 1) lines.push(`Driving Strike (if the hit was a melee attack that used Strength): push the target 5ft (10ft if it is your size or smaller); into a wall, a creature or a drop it takes 1d6 bludgeoning${sl >= 9 ? `; or instead knock it Prone (Fortitude save DC ${actor.system?.classDC ?? ""} negates)` : ""}.`);
  // Ironclad: temporary HP equal to Strength modifier + the spell's level, in heavy armour.
  if (feature(actor, "Ironclad") && [...actor.items].some(i => i.type === "armour" && i.system?.equipped && /heavy/i.test(String(i.system?.category ?? "")))) {
    const str = Number(actor.system?.abilities?.str?.mod) || 0;
    lines.push(`Ironclad: temporary HP equal to ${str} (Strength) plus the spell's level (0 for a Cantrip Spellstrike)${sl >= 9 ? "; while you have them you can't be pushed or knocked Prone" : ""}.`);
  }
  if (feature(actor, "Drift Step")) lines.push("Drift Step: you can move up to 10ft now, in addition to your movement, without provoking Attacks of Opportunity.");
  if (!lines.length) return null;
  return ChatMessage.create({ speaker: ChatMessage.getSpeaker({ actor }), content: `<div class="arn-card"><header class="arn-card-title"><i class="fa-solid fa-wand-sparkles"></i> <span>Spellstrike hit</span></header><p>${lines.map(esc).join("</p><p>")}</p>${buttons.join("")}</div>` });
}

/* -------------------------------------------- */
/*  Used this round                             */
/* -------------------------------------------- */

export const stampOf = actor => { const c = combatFor(actor); return c?.started ? `${c.id}.${c.round}` : null; };

/** How many times each rider has been used this round: { key: n }. Outside a fight, nothing is counted. */
export function usedThisRound(actor) {
  const stamp = stampOf(actor);
  const f = actor?.getFlag?.(SYS, "riders");
  return stamp && f?.stamp === stamp ? { ...(f.used ?? {}) } : {};
}

/** Which riders are still free on this hit: { key: true }. `onCard` is the key already used on this hit, if any. */
export function freeRiders(list, used = {}, onCard = null, freeOnCard = []) {
  const out = {};
  for (const r of list) {
    const left = (used[r.key] ?? 0) < (r.times ?? 1);
    // Not a rider (a poison's save, Perfect Study): never limited by the hit's rider, once on each hit.
    if (r.free) { out[r.key] = left && !(freeOnCard ?? []).includes(r.key); continue; }
    const fits = !onCard || onCard === r.key || (r.joins ?? []).includes(onCard) || (list.find(x => x.key === onCard)?.joins ?? []).includes(r.key);
    out[r.key] = left && fits && onCard !== r.key;
  }
  return out;
}

/* -------------------------------------------- */
/*  On the card                                 */
/* -------------------------------------------- */

/** Did this attack card hit (any of its targets)? And the first creature it hit. */
export function cardHit(f) {
  const total = (Number(f.total) || 0) + (Number(f.luckBurned) || 0);
  if (!(f.targets ?? []).length) return { hit: f.natural !== 1, target: null };
  const hits = f.targets.filter(t => !["failure", "nat1"].includes(outcomeFor(total, f.natural, t.ac, "attack")));
  return { hit: hits.length > 0, target: hits[0] ?? null };
}

/** Was this attack card a critical (on its first target hit, or its natural roll)? */
function cardCrit(f) {
  return !!(f.crit || Number(f.natural) === 20);
}

export function ridersHtml(list, free) {
  if (!list.length) return "";
  const button = (r, i) => `<button type="button" class="arn-rider" data-index="${i}" ${free[r.key] ? "" : "disabled"} data-tooltip="${esc(r.text)}"><i class="fa-solid fa-${r.free ? "circle-plus" : "plus"}"></i> ${esc(r.label)}</button>`;
  const riders = list.map((r, i) => (r.free ? "" : button(r, i))).join("");
  const others = list.map((r, i) => (r.free ? button(r, i) : "")).join("");
  return `<div class="arn-riders">${riders ? `<div class="arn-tiny arn-muted">Riders on this hit (one, unless one names the other):</div>${riders}` : ""}${others ? `<div class="arn-tiny arn-muted">Also on this hit:</div>${others}` : ""}</div>`;
}

/** A weapon's damage dice multiplied ("1d8" by 3 gives "3d8"; "2d6+1d4" by 2 gives "4d6+2d4"). Pure. */
export const multipliedDice = (dice, n = 2) => String(dice ?? "").replace(/(\d*)d(\d+)/gi, (_, c, f) => `${n * (Number(c) || 1)}d${f}`);
/** A weapon's damage dice doubled. Pure. */
export const doubledDice = dice => multipliedDice(dice, 2);

async function useRider(message, actor, weapon, target, r, ev) {
  let done = null;
  if (r.doubled) {
    // The hit's damage, with the weapon's dice doubled; its use is spent once the roll is made.
    if (r.spend?.usesCount && r.spend.usesCount.value < 1) { ui.notifications.warn(`${r.spend.name}: no use left this encounter.`); return false; }
    const f = message.flags?.[SYS] ?? {};
    const crit = cardCrit(f);
    done = await actor.rollDamage(weapon, { crit, include: f.include ?? [], hits: target ? [{ name: shownName(target), uuid: target.uuid }] : null, offhand: !!f.offhand, bonus: f.featureBonus ?? null, dice: multipliedDice(f.weaponDice || weaponDiceOf(weapon), r.mult ?? 2), powerAttack: powerAttackFrom(message, { only: target?.uuid ?? null, item: weapon }) });
    done = done !== false && done !== null && done !== undefined;
    if (done && r.spend) {
      const receipt = startReceipt(r.spend), before = r.spend.usesCount;
      if (await r.spend._spendUses(1)) await spendCard(r.spend, { title: r.label, cost: r.spend._costLine(before, before ? 1 : 0), text: `On ${actor.name}'s hit${target ? ` on ${shownName(target)}` : ""}: its damage card replaces the first.`, receipt });
    }
  } else if (r.act) { done = await r.item._useActivity(r.act, ev); if (Array.isArray(done)) done = done.length > 0; }
  else if (r.use) done = await r.use.use(ev);
  else if (r.poison) done = await poisonHit(actor, weapon, target, r.poison);
  else if (r.applyIdx !== undefined) {
    if (!target) { ui.notifications.warn(`${r.label}: target the creature first.`); return false; }
    const { applyItemEffect } = await import("./chat.mjs");
    await applyItemEffect(r.item, r.applyIdx, featureLevel(actor, r.item), [target]);
    done = true;
  }
  else if (r.lethal) done = await lethalDose(actor, target);
  else if (r.contest) {
    // Counted once the contest's card is posted (a refusal, such as a size limit, posts none).
    const before = game.messages?.size ?? 0;
    await (await import("./combat.mjs")).startContest(actor, r.contest, ev, { target, adv: r.adv ?? "" });
    done = (game.messages?.size ?? 0) > before;
  }
  else if (r.damage) {
    const f = message.flags?.[SYS] ?? {};
    // Extra dice from features and spells are rolled once and never maximised (Codex, Critical Hits).
    const cl = r.item ? featureLevel(actor, r.item) : 1;
    done = await damageRoll({ actor, item: r.item, title: `${r.item?.name ?? r.label}: ${r.label}`, formula: r.damage.formula, damageType: r.damage.type || "", crit: false,
      rollData: { ...(actor.getRollData?.() ?? {}), cl }, notes: [r.text, ...(r.damage.sure ? ["Cold Blood: these dice ignore Resistance to physical damage (not immunity)."] : [])],
      hits: r.damage.other ? null : target ? [{ name: shownName(target), uuid: target.uuid }] : null, ...(r.damage.sure ? { weaponKind: "sure" } : {}),
      // Spellbreaker (HB 0.10.160): a creature concentrating on a spell makes the check from this hit with Disadvantage.
      ...(r.spellstrike ? { disrupt: "Spellbreaker" } : {}) });
  } else {
    const dc = r.save ? (actor.system?.classDC || "") : "";
    const save = r.save ? `<button type="button" class="arn-save-btn" data-save="${r.save}" data-dc="${dc}" data-source="${esc(r.label)}"><i class="fa-solid fa-shield-halved"></i> ${r.save === "fort" ? "Fortitude" : r.save === "will" ? "Will" : "Reflex"} save${dc ? ` DC ${dc}` : ""}</button>` : "";
    done = await ChatMessage.create({ speaker: ChatMessage.getSpeaker({ actor }), content: `<div class="arn-card"><header class="arn-card-title"><img src="${esc(r.item?.img ?? weapon.img)}" alt=""> <span>${esc(r.label)}${target ? ` on ${esc(shownName(target))}` : ""}</span></header><p>${esc(r.text)}</p>${save}</div>` });
  }
  // Cancelled, or not enough uses: nothing counted, and the row stays as it was.
  if (!done) return false;
  if (r.cantrip) await deliverCantrip(actor, r.cantrip, target).catch(err => console.warn("Arneyan | cantrip spellstrike", err));
  // Counted for the round, and on this hit.
  const stamp = stampOf(actor);
  if (stamp && actor.isOwner) {
    const used = usedThisRound(actor);
    used[r.key] = (used[r.key] ?? 0) + 1;
    await actor.setFlag(SYS, "riders", { stamp, used }).catch(() => null);
  }
  // Once an encounter (Sanctioned Strike), or until the next drop below half HP (Hard to Kill).
  if (r.perFight && actor.isOwner) await actor.setFlag(SYS, r.perFight, fightKey()).catch(() => null);
  if (r.clears && actor.isOwner) await actor.setFlag(SYS, r.clears, { ...(actor.getFlag(SYS, r.clears) ?? {}), ready: false }).catch(() => null);
  if (message.canUserModify?.(game.user, "update")) {
    if (r.free) await message.update({ [`flags.${SYS}.ridersFree`]: [...new Set([...(message.flags?.[SYS]?.ridersFree ?? []), r.key])] }).catch(() => null);
    else await message.update({ [`flags.${SYS}.rider`]: r.key }).catch(() => null);
  }
  if (r.spellstrike) await afterSpellstrike(actor).catch(err => console.warn("Arneyan | spellstrike", err));
  return true;
}

/**
 * Knight's Favour on an ally's hit: on an attack card that hit, a button for each Knight the viewer plays (not the
 * attacker) whose Favour is still free this round. It rolls one of the attacker's weapon dice for the creature hit.
 */
function favourForAllies(message, html, f, attacker, weapon, target) {
  const knights = game.actors.filter(a => a.type === "character" && a !== attacker && a.isOwner && (!game.user.isGM || !a.hasPlayerOwner)
    && feature(a, "Knight's Favour") && !(usedThisRound(a)["knights-favour"] >= 1));
  const die = weaponDiceOf(weapon).match(/d\d+/i)?.[0];
  if (!knights.length || !die) return;
  const row = document.createElement("div");
  row.className = "arn-riders arn-favour";
  row.innerHTML = knights.map((k, i) => `<button type="button" data-index="${i}" data-tooltip="Once a round: one extra weapon damage die on an ally's hit."><i class="fa-solid fa-crown"></i> Knight's Favour from ${esc(k.name)} (1${die})</button>`).join("");
  (html.querySelector(".arn-card") ?? html).appendChild(row);
  row.querySelectorAll("button").forEach(btn => btn.addEventListener("click", async ev => {
    ev.preventDefault();
    const k = knights[Number(btn.dataset.index)];
    if (!k || usedThisRound(k)["knights-favour"] >= 1) return ui.notifications.warn("Knight's Favour: once per round.");
    btn.disabled = true;
    const kf = feature(k, "Knight's Favour");
    await damageRoll({ actor: k, item: kf, title: `Knight's Favour on ${attacker.name}'s hit`, formula: `1${die}`, damageType: weapon.system.damageType || "", crit: false,
      notes: ["Knight's Favour: one extra weapon damage die on an ally's hit (once per round)."], hits: target ? [{ name: shownName(target), uuid: target.uuid }] : null });
    const stamp = stampOf(k);
    if (stamp) { const used = usedThisRound(k); used["knights-favour"] = (used["knights-favour"] ?? 0) + 1; await k.setFlag(SYS, "riders", { stamp, used }).catch(() => null); }
  }));
}

export function registerRiders() {
  // An attack with a poisoned weapon: the card keeps the coat as it was (so its buttons don't change as the coat is used).
  Hooks.on("preCreateChatMessage", (message) => {
    try {
      const f = message.flags?.[SYS];
      if (f?.kind !== "attack" || !f.itemId) return;
      const actor = f.actorUuid ? fromUuidSync(f.actorUuid) : ChatMessage.getSpeakerActor(message.speaker);
      const weapon = actor?.items?.get?.(f.itemId);
      const coat = weapon ? poisonOn(weapon) : null;
      if (coat) message.updateSource({ [`flags.${SYS}.coat`]: coat, [`flags.${SYS}.lethalFree`]: lethalDoseFree(actor) });
    } catch (err) { console.warn("Arneyan | poison on the card", err); }
  });
  // An ally's hit: Knight's Favour from a Knight you play.
  Hooks.on("renderChatMessageHTML", (message, html) => {
    const f = message.flags?.[SYS];
    if (f?.kind !== "attack" || !f.itemId) return;
    let attacker = null;
    try { attacker = f.actorUuid ? fromUuidSync(f.actorUuid) : ChatMessage.getSpeakerActor(message.speaker); } catch { attacker = null; }
    const weapon = attacker?.items?.get?.(f.itemId);
    const { hit, target: t } = cardHit(f);
    if (!attacker || !weapon || weapon.type !== "weapon" || !hit) return;
    // Allies only: a character, or a creature on the players' side.
    const friendly = attacker.type === "character" || (attacker.token?.disposition ?? attacker.prototypeToken?.disposition) === 1;
    if (!friendly) return;
    let target = null;
    try { target = t?.uuid ? fromUuidSync(t.uuid) : null; } catch { target = null; }
    favourForAllies(message, html, f, attacker, weapon, target);
  });
  Hooks.on("renderChatMessageHTML", (message, html) => {
    const f = message.flags?.[SYS];
    if (f?.kind !== "attack" || !f.itemId) return;
    let actor = null;
    try { actor = f.actorUuid ? fromUuidSync(f.actorUuid) : ChatMessage.getSpeakerActor(message.speaker); } catch { actor = null; }
    if (!actor?.isOwner || actor.type !== "character") return;
    const weapon = actor.items.get(f.itemId);
    const { hit, target: t } = cardHit(f);
    if (!weapon || !hit) return;
    let target = null;
    try { target = t?.uuid ? fromUuidSync(t.uuid) : null; } catch { target = null; }
    const list = ridersFor(actor, weapon, target, { melee: f.melee !== undefined ? !!f.melee : !weapon.system.ranged, coat: f.coat ?? null, lethalFree: !!f.lethalFree });
    if (!list.length) return;
    const free = freeRiders(list, usedThisRound(actor), f.rider ?? null, f.ridersFree ?? []);
    const box = document.createElement("div");
    box.innerHTML = ridersHtml(list, free);
    const row = box.firstElementChild;
    (html.querySelector(".arn-dmg-buttons")?.parentElement ?? html.querySelector(".arn-card") ?? html).appendChild(row);
    row.querySelectorAll(".arn-rider").forEach(btn => btn.addEventListener("click", async ev => {
      ev.preventDefault();
      const r = list[Number(btn.dataset.index)];
      if (!r || btn.disabled) return;
      const before = [...row.querySelectorAll(".arn-rider")].map(b => b.disabled);
      row.querySelectorAll(".arn-rider").forEach(b => { b.disabled = true; });
      let ok = false;
      try { ok = await useRider(message, actor, weapon, target, r, ev); } catch (err) { console.error("Arneyan | rider", err); ui.notifications.error(err.message); }
      if (!ok) row.querySelectorAll(".arn-rider").forEach((b, i) => { b.disabled = before[i]; });
    }));
  });
}

/** The attack cantrips a character knows (HB v0.10.154): cantrips that deal damage to one creature, not an area or healing. Pure. */
export function attackCantrips(actor) {
  return (actor?.items ?? []).filter(i => i.type === "spell" && Number(i.system?.level) === 0 && i.system?.damage
    && i.system.damageType && i.system.damageType !== "healing" && !i.system.template?.type)
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** A delivered attack cantrip's own card: its save, damage and effect buttons, for the creature the Spellstrike hit. */
async function deliverCantrip(actor, uuid, target) {
  const sp = await fromUuid(uuid);
  if (!sp) return;
  const c = sp.caster;
  const dc = c?.dc ?? actor.system?.spellDC ?? null;
  const cl = c?.classLevel ?? actor.system?.level ?? 1;
  const head = `<p class="arn-card-meta">Delivered by Cantrip Spellstrike${target ? ` to ${esc(shownName(target))}` : ""}: no attack roll or action of its own; it resolves as the cantrip normally would.</p>`;
  const { isTouchAttack } = await import("./touch.mjs");
  // A touch cantrip's touch is the weapon hit: no second roll, its damage straight away.
  if (isTouchAttack(sp)) {
    await sp.toChat(head);
    return sp.rollItemDamage({ hits: target ? [{ name: shownName(target), uuid: target.uuid }] : null, disrupt: "Spellbreaker" });
  }
  return sp.toChat(head + sp._actionButtons({ dc, cl, disrupt: "Spellbreaker" }));
}
