/**
 * Out-of-turn prompts (R-F50, K213 and K221). When a character is hit, missed, hurt or charged, or an enemy moves
 * through its reach, a card goes privately to its player with a button for each thing it could use right now:
 * Parry, Riposte, Acrobatic Escape, Cut Off, Uncanny Dodge, Misdirect, Deflect, Bone Shield, Living Shield, Heaven's Answer, Hold
 * Ground, Brace and Fire, Knight's Riposte, Primeval Will, Scapegoat and the rest below. Nothing fires by itself: the button uses the feature as its own
 * sheet button would (its use spent, its roll made). It only takes away the remembering.
 *
 * The active GM's client sees each event once and posts the cards. A world setting turns them off.
 */
import { startReceipt, noteSpend, spentFlags, costHtml } from "./usecard.mjs";
import { feetBetween } from "./qol.mjs";
import { statusesOf } from "./effects.mjs";
import { outcomeFor } from "./rolls.mjs";
import { reachFeet, markedBy, movementFeet } from "./turns.mjs";
import { shieldData } from "./data/actor-models.mjs";
import { combatFor } from "./fight.mjs";
import { shownName } from "./names.mjs";

const SYS = "arneyan";
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

/**
 * What can be used, and when. `item` is the feature's name on the sheet; `act` the option on it (none: the feature
 * itself). `on`: hit (an attack hit), miss (an attack missed), attack (an attack, hit or not), hurt (damage taken),
 * half (damage takes it to half its HP or less), down (to 0 HP), belowHalf (below half its HP), leave (an enemy leaves
 * its reach), endNear (an enemy ends its move within its reach), moveNear (an enemy within its reach moves), charge
 * (an enemy runs at it and ends beside it). `who`: self, ally (another creature on its side), either. `range` in feet
 * for an ally ("reach": its own reach; "aura": a Paladin's). `need`: an extra test (below).
 */
export const PROMPTS = [
  { item: "Flourish Manoeuvres", act: "Parry", on: "hit", who: "self", melee: true, text: "Parry: a Parry roll (d20 + BtH + Dexterity + your weapon's magic bonus) against the attack roll; meet or beat it and the attack misses." },
  { item: "Flourish Manoeuvres", act: "Riposte", on: "miss", who: "self", melee: true, need: "inReach", text: "Riposte: one melee attack against it." },
  { item: "Flourish Manoeuvres", act: "Acrobatic Escape", on: "hit", who: "self", text: "Acrobatic Escape: halve this attack's damage, then move up to 10ft without provoking." },
  { item: "Flourish Manoeuvres", act: "Cut Off", on: "attack", who: "ally", need: "bravado", text: "Cut Off: it failed its save against your Bravado this round or last and made an attack roll (weapon or spell) against an ally within your reach: one melee attack against it." },
  { item: "Uncanny Dodge", act: "Uncanny Dodge", on: "hit", who: "self", text: "Halve the damage (an attacker you can see)." },
  // The Advantage sweep (HB v0.10.165 to 0.10.168): Evasive Manoeuvre, Showmanship, Armoured Fury.
  { item: "Evasive Manoeuvre", on: "miss", who: "self", melee: true, text: "Evasive Manoeuvre (once per round, twice from 15th; not while surprised): move up to 10ft without provoking Attacks of Opportunity." },
  { item: "Showmanship", on: "hit", who: "self", text: "Showmanship (once per encounter, twice from 9th): if one of your illusions is running within 30ft, swap places with it; the hit lands on the illusion instead, which ends it (a Phantasm takes the hit as normal)." },
  { item: "Armoured Fury", on: "attack", who: "ally", need: "armouredFury", text: "Armoured Fury: it attacked someone other than you from within your reach while you rage in medium or heavy armour: an Attack of Opportunity against it." },
  // Swashbuckler: Perfect Parry (15th) and The Last Word (20th, once per encounter).
  { item: "Perfect Parry", label: "Perfect Parry", card: true, on: "hit", who: "self", melee: true, text: "Perfect Parry: if your Parry roll is a natural 16 or higher, it succeeds whatever the attack roll was, and you also Riposte, at no cost." },
  { item: "The Last Word", on: "hit", who: "self", text: "The Last Word (once per encounter): this hit misses instead, no roll and no Flourish Manoeuvre. A melee attack: Riposte it if you have a Flourish Manoeuvre left this round (a critical hit if it hits)." },
  // The Holy Order of the Shield's Order Power (HB 0.10.189; once per day, twice from 9th): take an ally's hit in your Aura of Courage.
  { item: "Order Power (The Holy Order of the Shield)", on: "hit", who: "ally", range: "aura", text: "Order Power (once per day, twice from 9th but once per encounter): you take this hit's damage instead, reduced by your Charisma modifier." },
  { item: "Glamour", act: "Misdirect", on: "hit", who: "self", need: "glamour", text: "Misdirect: spend 1 Glamour ({left} left). The attacker makes a Will save, DC {dc}; on a failure the hit lands on an illusory double and misses. Click, then the attacker rolls the save from the card." },
  { item: "Glamour", act: "Misdirect", on: "hit", who: "ally", range: 30, level: ["Illusionist", 5], need: "glamour", text: "Misdirect for an ally within 30ft: spend 1 Glamour ({left} left). The attacker makes a Will save, DC {dc}; on a failure the hit lands on an illusory double and misses. Click, then the attacker rolls the save from the card." },
  { item: "Deflect (Dexterity)", act: "Deflect", on: "hit", who: "self", need: "deflect", text: "Deflect: a Dexterity check against the attack roll; on a success it does no damage." },
  { item: "Parrying Stance", act: "Parrying Stance", on: "hit", who: "self", melee: true, text: "Add your Wisdom modifier to your AC against this attack (unarmed and unarmoured)." },
  // Ascendant Dragon, Dragon's Reflex: a natural roll that beats any attack roll.
  { item: "Dragon's Reflex", act: "Dragon's Reflex (Parrying Stance)", on: "hit", who: "self", melee: true, text: "Dragon's Reflex: with Parrying Stance, roll a d20; on a natural 18 or higher (17 from 9th) the attack misses." },
  { item: "Dragon's Reflex", label: "Dragon's Reflex (Deflect)", card: true, on: "hit", who: "self", need: "deflect", text: "Dragon's Reflex: your Deflect succeeds on a natural 15 or higher (13 from 9th), whatever the attack roll." },
  { item: "Bone Shield", on: "hit", who: "self", need: "undeadNear", text: "One of your undead within 5ft takes the hit instead." },
  // Living Shield (an invocation; free for the Pact of the Chain): once per round, your servant within 5ft takes the hit.
  { item: ["Eldritch Invocations", "Free invocations"], label: "Living Shield", card: true, on: "hit", who: "self", need: "livingShield", text: "Living Shield (once per round): your servant within 5ft takes the hit instead." },
  { item: "Shield Brother", on: "hit", who: "ally", range: 5, text: "You take the hit instead (an ally beside you)." },
  // Mounted Combatant (feat): once per round, when your mount is hit, you take the hit instead (mounted.mjs ties them).
  { item: "Mounted Combatant", on: "hit", who: "ally", range: 5, need: "myMount", text: "Your mount was hit: take the hit instead (once per round)." },
  { item: "Scapegoat", on: "hit", who: "either", range: 60, need: "hexed", text: "Once per encounter: pass the damage to a creature under your Hex. It makes a Will save against your Class Save DC: on a failure it takes the damage instead; on a success the damage falls where it was aimed." },
  { item: "Knight's Riposte", on: "attack", who: "ally", range: "reach", need: "challenger", text: "Your Challenged foe attacked an ally within your reach: one melee attack against it." },
  { item: "Channel Divinity (Charisma)", act: "Heaven's Answer: halve damage", on: "hurt", who: "self", text: "Heaven's Answer (2 uses): halve this damage, and all you take until the start of your next turn." },
  { item: "Path, Patron and Pact", act: "Hellfire Rebuke", on: "hurt", who: "self", text: "Hellfire Rebuke: if a creature damaged you, it takes fire damage, no save." },
  { item: "Primeval Will", act: "Primeval Will", on: "half", who: "self", text: "Temporary HP equal to twice your Barbarian level (three times with Dragon-kin Resilience) until the encounter ends." },
  // Wild-born Sorcerer's Bloodline Ability (HB 0.10.190): any damage that leaves it at half its Max HP or below.
  { item: "Bloodline Ability", label: "Bloodline Ability (raw magic)", on: "hurt", who: "self", need: "wildBorn", text: "Raw magic bursts from you (once per encounter): each other creature within 10ft makes a Reflex save or takes the force damage on the card and is pushed 10ft away from you; half damage and no push on a success." },
  { item: "Lay on Hands", act: "Mercy's Reach", on: "down", who: "ally", range: "aura", text: "Mercy's Reach: spend Lay on Hands points on it at once, with no touch, and end one condition on it." },
  // Liberator (HB v0.10.165): an ally within 30ft; ending beside it, the next attack against it is made against you.
  { item: "Guardian's Reach", on: "belowHalf", who: "ally", range: 30, text: "Move up to half your speed towards it (your full speed from 9th), without provoking. If you end next to it, the next attack against it before the start of your next turn is made against you instead, against your AC." },
  { item: "Combat Reflexes", act: "Attack of Opportunity", orItem: true, on: "leave", who: "self", text: "Attack of Opportunity: one melee attack (it left your reach; moving past or through it counts too, and Disengage prevents it)." },
  { item: "Run Them Down", on: "leave", who: "self", need: "raging", text: "Move up to half your speed after it; if you end beside it, attack it once." },
  { item: "Hold Ground", on: "endNear", who: "self", text: "Move 5ft without provoking. If you end that move next to an ally, its first attack before your next turn has Disadvantage." },
  { item: "Hold the Line", on: "moveNear", who: "self", text: "It makes a Reflex save against your Class Save DC or its movement ends." },
  { item: "Brace and Fire", on: "charge", who: "self", text: "If it charged you: one ranged attack against it before it reaches you (Dead Eye applies). If it hits, it makes a Fortitude save against your Class Save DC or its charge stops." },
  // Ancestry traits (Character Creation).
  { item: "Stonebraced", on: "hit", who: "self", need: "crit", text: "Stonebraced (once per day): treat this critical hit as a normal hit." },
  { item: "Mountain Endurance", on: "hurt", who: "self", reduce: "1d12 + @con.mod", text: "Mountain Endurance (once per day, when hit): reduce the damage by 1d12 + your Constitution modifier (never more than the hit did)." },
  // Survivor, Hard to Kill (HB 0.10.196): once a round, a hit reduced by 1d6 (2d6 from 9th) + Wisdom modifier.
  { item: "Hard to Kill", on: "hurt", who: "self", once: "hardToKillCut", reduce: actor => `${levelIn(actor, "Monk") >= 9 ? 2 : 1}d6 + @wis.mod`,
    text: "Hard to Kill (once per round; an attack's hit only, not other damage): reduce this hit's damage by 1d6 + your Wisdom modifier, 2d6 from 9th level (never more than the hit did)." },
  // Shield-Wall, Brace (HB v0.10.164): 1 Brace point, a hit on you or an ally beside you reduced by 1d6 + half your
  // Fighter level (once per round, twice from 9th). The points: shield's AC bonus + 1, back when an encounter begins.
  // Not counted for you: once a round (twice from 9th), and only for a hit (the card comes for any damage).
  { item: "Brace", on: "hurt", who: "self", need: "brace", reduce: actor => braceDice(actor), text: "Brace (1 Brace point; once per round, twice from 9th; a hit only, not other damage): reduce this hit's damage by 1d6 + half your Fighter level (never more than the hit did)." },
  { item: "Brace", on: "allyHurt", who: "ally", range: 5, need: "brace", reduce: actor => braceDice(actor), text: "Brace (1 Brace point; once per round, twice from 9th; a hit only, not other damage): reduce the hit on your ally beside you by 1d6 + half your Fighter level (never more than the hit did)." }
];

/** Has a once-a-round prompt (`once`: its key) been used this round? Outside a fight nothing is counted. Pure. */
export const onceStamp = combat => (combat?.started ? `${combat.id}.${combat.round}` : null);
const onceBusy = new Set();
/**
 * May a card's once-a-round use still be made? `stamp`: the card's round ("<combat>.<round>"), `used` the last round it was
 * used for, `now` the round it is. A hit at the end of a round can still be answered in the next. "" or why not. Pure.
 */
export function onceNo(stamp, used, now) {
  const read = s => { const m = String(s ?? "").match(/^(.*)\.(\d+)$/); return m ? { id: m[1], round: Number(m[2]) } : null; };
  const c = read(stamp), u = read(used), n = read(now);
  if (used === stamp || (c && u && u.id === c.id && u.round >= c.round)) return "used this round already";
  if (c && n && (n.id !== c.id || n.round > c.round + 1)) return "that hit was rounds ago";
  return "";
}
const usedOnce = (actor, key) => { const now = onceStamp(combatFor(actor)); return !!now && actor?.flags?.[SYS]?.ootOnce?.[key] === now; };

/** Brace's reduction: 1d6 + half the Fighter level (round down). */
export const braceDice = actor => { const h = Math.floor(levelIn(actor, "Fighter") / 2); return h > 0 ? `1d6 + ${h}` : "1d6"; };

/* -------------------------------------------- */
/*  Who could use what                          */
/* -------------------------------------------- */

const features = actor => [...(actor?.items ?? [])].filter(i => ["ability", "feat"].includes(i.type));
const levelIn = (actor, cls) => Number([...(actor?.items ?? [])].find(i => i.type === "class" && i.name.startsWith(cls))?.system?.levels) || 0;

/** The Paladin's aura: 10ft, 30ft from 15th, 50ft from 20th (Auras). */
export const auraFeet = level => (level >= 20 ? 50 : level >= 15 ? 30 : 10);
/**
 * A Paladin's Aura of Courage as it reaches on this character (HB 0.10.189): none before 2nd level (the Auras feature);
 * Torm's perk makes it 30ft from 2nd, and 20ft further than the table from 15th. Zindel of Mournas's reaches 10ft
 * further. At 1st level there is no aura yet, but an Order Power that reaches it works within 10ft (HB 0.10.195).
 */
export function auraReach(actor, level = levelIn(actor, "Paladin")) {
  // (The Cleric's kit of the same god names its perk the same, and has no aura.)
  const has = n => [...(actor?.items ?? [])].some(i => i?.name === n && !/\(Cleric\)/.test(String(i.system?.className ?? "")));
  if (level < 1) return 0;
  if (level < 2) return 10;
  if (has("Perk (Torm)")) return level >= 15 ? auraFeet(level) + 20 : 30;
  // Zindel of Mournas's perk: the aura reaches 10ft further.
  return auraFeet(level) + (has("Perk (Zindel of Mournas)") ? 10 : 0);
}

/**
 * The options a creature has for one event. `ev`: { on, self (it's the one hit, hurt or moved past), feet (from it to
 * the creature it happened to), melee, ranged, magical }; `tests`: the extra tests by name (functions of the actor).
 * Returns [{ item, act, text }], the item and activity found on its sheet; nothing for an option it doesn't have or
 * can't afford right now (a pool out of points).
 */
export function optionsFor(actor, ev, tests = {}) {
  const out = [];
  for (const p of PROMPTS) {
    if (p.on !== ev.on) continue;
    if (p.who === "self" && !ev.self) continue;
    if (p.who === "ally" && ev.self) continue;
    if (p.melee && !ev.melee) continue;
    if (p.level && levelIn(actor, p.level[0]) < p.level[1]) continue;
    if (!ev.self && p.range !== undefined) {
      const range = p.range === "reach" ? reachFeet(actor) : p.range === "aura" ? auraReach(actor) : p.range;
      if (!(ev.feet <= range)) continue;
    }
    const names = [p.item].flat();
    // Two of a name (a class's placeholder beside its kit's Bloodline Ability): the one the test takes.
    const same = features(actor).filter(i => names.includes(i.name));
    const item = (same.length > 1 && p.need && tests[p.need] ? same.find(i => tests[p.need](actor, ev, i)) : null) ?? same[0];
    if (!item || (p.once && usedOnce(actor, p.once))) continue;
    let act = null;
    if (p.act) {
      act = (item.availableActivities ?? item.system?.activities ?? []).find(a => a.name === p.act) ?? null;
      // The Fighter's Combat Reflexes (a class feature with no option of its own) is used as itself.
      if (!act && !(p.orItem && !(item.system?.activities ?? []).length)) continue;
    }
    if (p.need && tests[p.need] && !tests[p.need](actor, ev, item)) continue;
    // A cost the item can't pay now (Glamour, Channel): left out.
    const cost = act ? Number(act.cost ?? 1) : 0;
    const count = item.usesCount;
    // Out of uses: still offered where 1 Luck buys another (an ancestry trait's second use).
    const luck = item.luckUseLeft > 0;
    if (cost > 0 && count && count.value < cost && !(cost === 1 && luck)) continue;
    if (!act && item.system?.uses?.max > 0 && count && count.value < 1 && !luck) continue;
    // "{dc}": the creature's Class Save DC as a number; "{left}": the pool's points left (Misdirect, C42).
    const dcNow = Number(actor.system?.classDC) || 0;
    const text = String(p.text).replace(", DC {dc}", dcNow ? `, DC ${dcNow}` : " against your Class Save DC").replace("{left}", String(count?.value ?? "?"));
    out.push({ item, act, text, key: `${[p.item].flat().join("/")}|${p.act ?? p.label ?? ""}`, ...(p.reduce ? { reduce: typeof p.reduce === "function" ? p.reduce(actor) : p.reduce } : {}), ...(p.once ? { once: p.once, stamp: onceStamp(combatFor(actor)) ?? "" } : {}), ...(p.label ? { label: p.label } : {}), ...(p.card ? { card: true } : {}) });
  }
  // One button per option (Misdirect for yourself and for an ally is one option).
  return out.filter((o, i) => out.findIndex(x => x.key === o.key) === i);
}

/* -------------------------------------------- */
/*  The card                                    */
/* -------------------------------------------- */

/** The players who own the character and are here; else the GMs. */
function readers(actor) {
  const own = game.users.filter(u => u.active && !u.isGM && actor.testUserPermission?.(u, "OWNER")).map(u => u.id);
  return own.length ? own : game.users.filter(u => u.isGM).map(u => u.id);
}

export function promptHtml(actor, what, options) {
  const rows = options.map(o => `<div class="arn-oot-row"><button type="button" class="arn-oot-use" data-actor-uuid="${esc(actor.uuid)}" data-item-id="${esc(o.item.id)}" data-act="${esc(o.act?.name ?? "")}"${o.card ? ` data-card="${esc(o.label ?? "")}" data-text="${esc(o.text)}"` : ""}${o.reduce ? ` data-reduce="${esc(o.reduce)}" data-cap="${Number(o.cap) || 0}" data-after="${Number(o.after) || 0}"${o.once ? ` data-once="${esc(o.once)}" data-stamp="${esc(o.stamp ?? "")}"` : ""}${o.target ? ` data-target-uuid="${esc(o.target)}"` : ""}` : ""}>`
    + `<i class="fa-solid fa-bolt"></i> ${esc(o.act?.name ?? o.label ?? o.item.name)}</button> <span class="arn-tiny">${esc(o.text)}</span></div>`).join("");
  return `<div class="arn-card arn-oot"><header class="arn-card-title"><i class="fa-solid fa-hand"></i> <span>${esc(actor.name)}: out of turn?</span></header>
    <p>${esc(what)}</p>${rows}<p class="arn-card-meta">Only if you want it, and only one out-of-turn use a round unless a feature says otherwise.</p></div>`;
}

/** An ancestry trait whose use is offered when it comes up (Stonebraced, Mountain Endurance): the sheet lists it out of turn. */
export const promptedTrait = item => item?.type === "ability" && item.system?.kind === "ancestry" && PROMPTS.some(p => p.item === item.name);

/** A trait that happens by itself, once a day (an Orc's and a Half-Orc's): nothing to press on the sheet or the HUD. */
export const selfUsed = item => item?.type === "ability" && item.system?.kind === "ancestry" && item.name === "Relentless Endurance";

async function post(actor, what, options) {
  if (!options.length) return null;
  return ChatMessage.create({ speaker: ChatMessage.getSpeaker({ actor }), whisper: readers(actor), flags: { [SYS]: { kind: "outOfTurn" } }, content: promptHtml(actor, what, options) });
}

/* -------------------------------------------- */
/*  The tests                                   */
/* -------------------------------------------- */

// Token documents, not placeables: the active GM's client that posts the cards may be looking at another scene.
/** The scene's creatures (token documents). */
const sceneTokens = scene => (scene?.tokens?.contents ?? []).filter(t => t.actor && !t.hidden);
/** The creature's token on a scene (its own token for an unlinked one). */
export const tokenIn = (scene, actor) => (actor?.token?.parent === scene ? actor.token : null)
  ?? (scene?.tokens?.contents ?? []).find(t => t.actor === actor || (t.actorLink && t.actorId === actor?.id)) ?? null;
/** The scene a creature is fighting on: its token's, or its encounter's. */
const sceneOf = actor => actor?.token?.parent ?? (game.combats?.contents ?? []).filter(c => c.started).map(c => c.scene).find(s => s && tokenIn(s, actor)) ?? globalThis.canvas?.scene ?? null;

export const TESTS = {
  inReach: (actor, ev) => ev.attackerFeet === undefined || ev.attackerFeet <= reachFeet(actor),
  glamour: (actor, ev, item) => !item.usesCount || item.usesCount.value >= 1,
  // Deflect: a missile only (a nonmagical one until 10th). HB v0.10.98 (K325 F3): Parrying Stance is the melee answer.
  deflect: (actor, ev) => !ev.melee && (!ev.magical || levelIn(actor, "Monk") >= 10),
  undeadNear: actor => {
    const scene = sceneOf(actor), me = tokenIn(scene, actor);
    if (!me) return true;
    return sceneTokens(scene).some(t => t.actor?.flags?.[SYS]?.companion?.master === actor.id && t.actor.flags[SYS].companion.preset === "raisedUndead" && feetBetween(me, t) <= 5);
  },
  // A creature under your Hex somewhere on the map.
  hexed: actor => sceneTokens(sceneOf(actor)).some(t => [...(t.actor.effects ?? [])].some(e => !e.disabled && /hex/i.test(e.name ?? "") && String(e.origin ?? "").startsWith(`${actor.uuid}.`))),
  challenger: (actor, ev) => !!ev.attacker && markedBy(ev.attacker, actor, "Challenged"),
  // Cut Off (Swashbuckler, HB v0.10.103): the attacker carries your Bravado's Taunt or Rattle.
  // It must be within your reach (the ally needn't be).
  bravado: (actor, ev) => {
    if (!ev.attacker || !["Bravado: Taunt", "Bravado: Rattle"].some(n => markedBy(ev.attacker, actor, n))) return false;
    const scene = sceneOf(actor), me = tokenIn(scene, actor), them = tokenIn(scene, ev.attacker);
    return !me || !them || feetBetween(me, them) <= reachFeet(actor);
  },
  raging: actor => features(actor).some(i => i.system?.toggle && i.system.active && /^rage$/i.test(i.name)),
  // Brace: a shield carried and a Brace point left (no shield: no points, never free).
  brace: (actor, ev, item) => shieldData(actor).brace > 0 && (Number(item?.system?.uses?.value) || 0) >= 1,
  // Armoured Fury: raging in medium or heavy armour, and the attacker within your reach (the ally needn't be).
  armouredFury: (actor, ev) => {
    if (!TESTS.raging(actor) || !(actor?.items ?? []).some(i => i.type === "armour" && i.system?.equipped && ["medium", "heavy"].includes(i.system?.category))) return false;
    const scene = sceneOf(actor), me = tokenIn(scene, actor), them = ev.attacker ? tokenIn(scene, ev.attacker) : null;
    return !me || !them || feetBetween(me, them) <= reachFeet(actor);
  },
  // The creature hit is the mount you're riding (mounted.mjs: the mount's token carries its rider's token id).
  myMount: (actor, ev) => {
    const by = ev.victimToken?.flags?.[SYS]?.riddenBy;
    const me = by ? tokenIn(ev.victimToken.parent, actor) : null;
    return !!me && me.id === by;
  },
  // Living Shield: you have it (picked, or the Pact of the Chain's free one) and a servant of yours is within 5ft.
  livingShield: actor => {
    const picked = features(actor).find(i => i.name === "Eldritch Invocations")?.system?.optionChoice?.value ?? [];
    const has = (Array.isArray(picked) && picked.includes("Living Shield")) || features(actor).some(i => i.name === "Free invocations" && /Living Shield/.test(i.system?.description ?? ""));
    const rec = actor?.flags?.[SYS]?.summon;
    if (!has || rec?.kind !== "pact" || !rec.tokenIds?.length) return false;
    const scene = sceneOf(actor), me = tokenIn(scene, actor);
    if (!me || scene?.id !== rec.sceneId) return !!me ? false : true;
    return rec.tokenIds.some(id => { const t = scene.tokens.get(id); return t && feetBetween(me, t) <= 5; });
  },
  // The Wild-born bloodline (each bloodline's ability has the same name), hurt to half its Max HP or below.
  wildBorn: (actor, ev, item) => {
    if (!ev.atHalf || !item?.system?.damage) return false;
    const by = item?.flags?.[SYS]?.grantedBy;
    return [...(actor?.items ?? [])].some(i => i.type === "kit" && /^Wild-born\b/i.test(i.name ?? "") && (!by || by === i.id));
  },
  // The hit was a critical (Stonebraced).
  crit: (actor, ev) => !!ev.crit
};

/* -------------------------------------------- */
/*  Events                                      */
/* -------------------------------------------- */

const enabled = () => { try { return game.settings.get(SYS, "outOfTurnPrompts") !== false; } catch { return true; } };
const isActiveGM = () => !!globalThis.game?.users?.activeGM?.isSelf;
const pcs = scene => sceneTokens(scene).filter(t => t.actor.type === "character" && !statusesOf(t.actor).has("dead") && !t.actor.system?.noAct);
const sameSide = (a, b) => (a.disposition ?? 0) === (b.disposition ?? 0) && (a.disposition ?? 0) !== 0;
const foes = (a, b) => (a.disposition ?? 0) * (b.disposition ?? 0) === -1;

/**
 * An attack card: whom it hit and missed, and who could answer. Run again when the roll changes (the card's Advantage
 * button, Luck): only a target whose hit or miss changed is asked again, and each outcome once (flags.arneyan.oot).
 */
const ootRuns = new Map();      // message id -> { run (the last run's promise), done (what was asked) }, on this GM's client
export function onAttack(message) {
  const f = message.flags?.[SYS];
  if (f?.kind !== "attack" || !enabled() || !isActiveGM()) return Promise.resolve(0);
  // One run at a time per card, so a quick Advantage or Luck change waits for the first run's prompts.
  const prev = ootRuns.get(message.id);
  const run = (prev?.run ?? Promise.resolve()).then(() => askOnAttack(message, ootRuns.get(message.id)?.done ?? message.flags?.[SYS]?.oot ?? {}));
  ootRuns.set(message.id, { run, done: prev?.done });
  if (ootRuns.size > 200) ootRuns.delete(ootRuns.keys().next().value);
  return run;
}

async function askOnAttack(message, before) {
  const f = message.flags?.[SYS] ?? {};
  // Keyed by the target's place on the card (t0, t1...): a uuid's dots would nest in the flag.
  const done = { ...before };
  let attacker = null;
  try { attacker = f.actorUuid ? fromUuidSync(f.actorUuid) : ChatMessage.getSpeakerActor(message.speaker); } catch { attacker = null; }
  // The scene the attack is on: the card's speaker's, else the attacker's.
  const scene = game.scenes?.get?.(message.speaker?.scene) ?? sceneOf(attacker);
  if (!scene) return 0;
  const from = (message.speaker?.token ? scene.tokens.get(message.speaker.token) : null) ?? tokenIn(scene, attacker);
  let posted = 0;
  const total = (Number(f.total) || 0) + (Number(f.luckBurned) || 0);
  for (const [i, t] of (f.targets ?? []).entries()) {
    let target = null;
    try { target = fromUuidSync(t.uuid); } catch { target = null; }
    const tt = tokenIn(scene, target);
    if (!target || !tt || (from && !foes(from, tt))) continue;
    const o = outcomeFor(total, f.natural, t.ac, "attack");
    const hit = !["failure", "nat1"].includes(o);
    const key = `t${i}`;
    const was = done[key];
    if (was === (hit ? "hit" : "miss")) continue;
    done[key] = hit ? "hit" : "miss";
    const base = { melee: !!f.melee, ranged: !f.melee, magical: !!f.magical, crit: !!f.crit, attacker, attackerFeet: from ? feetBetween(from, tt) : undefined, victimToken: tt };
    // "attack" (hit or miss) only the first time.
    const ons = [hit ? "hit" : "miss", ...(was ? [] : ["attack"])];
    // The one attacked.
    if (target.type === "character") {
      const options = ons.flatMap(on => optionsFor(target, { ...base, on, self: true }, TESTS));
      if (options.length) { await post(target, `${from?.name || shownName(attacker) || "An attack"} ${hit ? "hit" : "missed"} you${t.ac ? ` (${total} against AC ${t.ac})` : ""}.`, options); posted++; }
    }
    // Its allies nearby.
    // (A mount counts for its rider whatever its token's disposition: Mounted Combatant.)
    for (const pc of pcs(scene).filter(p => p.id !== tt.id && (sameSide(p, tt) || tt.flags?.[SYS]?.riddenBy === p.id))) {
      const feet = feetBetween(pc, tt);
      const options = ons.flatMap(on => optionsFor(pc.actor, { ...base, on, self: false, feet }, TESTS));
      if (options.length) { await post(pc.actor, `${from?.name || shownName(attacker) || "An attack"} ${hit ? "hit" : "missed"} ${tt.name} (${feet}ft from you).`, options); posted++; }
    }
  }
  const entry = ootRuns.get(message.id);
  if (entry) entry.done = done;
  if (JSON.stringify(done) !== JSON.stringify(f.oot ?? {})) await message.update({ [`flags.${SYS}.oot`]: done }).catch(() => null);
  return posted;
}

/** Damage taken: the hurt one's own answers, and its allies' (to half, below half, down). */
export async function onHurt(actor, { before, after, max }) {
  if (!enabled() || !isActiveGM() || !(after < before)) return 0;
  const scene = sceneOf(actor), me = tokenIn(scene, actor);
  let posted = 0;
  const half = (Number(max) || 0) / 2;
  // Primeval Will: "to half your HP or less"; Guardian's Reach: "below half HP".
  const ons = (self) => [self ? "hurt" : "allyHurt", self && before > half && after <= half ? "half" : null, !self && before >= half && after < half ? "belowHalf" : null, !self && before > 0 && after <= 0 ? "down" : null].filter(Boolean);
  if (actor.type === "character") {
    // A reduction (Mountain Endurance) is never more than this hit took.
    const options = ons(true).flatMap(on => optionsFor(actor, { on, self: true, atHalf: after <= half }, TESTS)).map(o => (o.reduce ? { ...o, cap: before - after, after } : o));
    if (options.length) { await post(actor, `You took ${before - after} damage (${after} HP left).`, options); posted++; }
  }
  if (!me) return posted;
  for (const pc of pcs(scene).filter(p => p.id !== me.id && sameSide(p, me))) {
    const feet = feetBetween(pc, me);
    // A reduction for an ally (Brace) works on the ally's HP, never more than this hit took.
    const options = ons(false).flatMap(on => optionsFor(pc.actor, { on, self: false, feet }, TESTS)).map(o => (o.reduce ? { ...o, cap: before - after, after, target: actor.uuid } : o));
    const what = after <= 0 && before > 0 ? "drops to 0 HP" : before >= half && after < half ? "drops below half its HP" : `takes ${before - after} damage`;
    if (options.length) { await post(pc.actor, `${me.name} ${what} (${feet}ft from you).`, options); posted++; }
  }
  return posted;
}

/** A token's space at a position (for distances before and after a move). */
const at = (doc, pos) => ({ x: pos?.x ?? doc.x, y: pos?.y ?? doc.y, width: pos?.width ?? doc.width, height: pos?.height ?? doc.height, parent: doc.parent });

/** Each (mover, character, trigger) once a turn: keyboard moves come a square at a time. */
const asked = new Set();
export const askOnce = (combat, moverId, pcId, on) => {
  const k = `${combat?.id}.${combat?.round}.${combat?.turn}|${moverId}|${pcId}|${on}`;
  if (asked.has(k)) return false;
  if (asked.size > 500) asked.clear();
  asked.add(k);
  return true;
};

/** An enemy moved: whose reach it left, entered or crossed, and who it ran at. */
export async function onMove(doc, movement) {
  if (!enabled() || !isActiveGM() || !doc?.parent) return 0;
  const passed = movement?.passed;
  const feetMoved = Number(passed?.distance) || 0;
  if (!(movementFeet(movement) > 0)) return 0;
  const mover = doc;
  const combat = (game.combats?.contents ?? []).find(c => c.started && c.combatants.some(x => x.tokenId === doc.id));
  if (!mover?.actor || !combat) return 0;
  const start = at(doc, movement.origin), end = at(doc, movement.destination);
  const ended = !(movement.pending?.waypoints?.length);
  let posted = 0;
  for (const pc of pcs(doc.parent).filter(p => foes(p, mover))) {
    const reach = reachFeet(pc.actor);
    const a = feetBetween(pc, start), b = feetBetween(pc, end);
    const ons = [];
    if (a <= reach && b > reach) ons.push("leave");
    if (ended && b <= reach) ons.push("endNear");
    if (a <= reach) ons.push("moveNear");
    if (ended && feetMoved >= 10 && a > 5 && b <= 5) ons.push("charge");
    const options = ons.filter(on => askOnce(combat, doc.id, pc.id, on)).flatMap(on => optionsFor(pc.actor, { on, self: true }, TESTS));
    if (!options.length) continue;
    const what = ons.includes("leave") ? "left your reach" : ons.includes("charge") ? "ran at you" : ons.includes("endNear") ? "ended its move within your reach" : "moved within your reach";
    await post(pc.actor, `${mover.name} ${what}.`, options);
    posted++;
  }
  return posted;
}

/* -------------------------------------------- */
/*  Hooks                                       */
/* -------------------------------------------- */

export function registerOutOfTurn() {
  game.settings.register(SYS, "outOfTurnPrompts", {
    name: "Out-of-turn prompts",
    hint: "When a character is hit, missed or hurt, or an enemy leaves, enters or charges into its reach, its player gets a private card with a button for each feature it could use right now (Parry, Riposte, Uncanny Dodge, Misdirect, Deflect, an Attack of Opportunity and the like). Nothing is used by itself.",
    scope: "world", config: true, type: Boolean, default: true
  });
  Hooks.on("createChatMessage", message => { onAttack(message).catch(err => console.warn("Arneyan | out of turn", err)); });
  // The roll changed after it was made (the card's Advantage button, Luck): a miss can become a hit.
  Hooks.on("updateChatMessage", (message, changed) => {
    const f = changed?.flags?.[SYS];
    if (!f || !["natural", "total", "luckBurned"].some(k => k in f)) return;
    onAttack(message).catch(err => console.warn("Arneyan | out of turn", err));
  });
  Hooks.on("updateActor", (actor, changed, options) => {
    const hp = foundry.utils.getProperty(changed, "system.attributes.hp.value");
    const was = Number(options?.arneyanPrevHp?.[actor.id]);
    if (options?.arneyanUndo || hp === undefined || !Number.isFinite(was)) return;
    onHurt(actor, { before: was, after: Number(hp), max: actor.system?.attributes?.hp?.max }).catch(err => console.warn("Arneyan | out of turn", err));
  });
  // A once-a-round use taken back (usecard.mjs): its card can be used again.
  Hooks.on("updateChatMessage", (message, changed) => {
    if (!changed?.flags?.[SYS]?.spentUndone) return;
    for (const e of message.flags?.[SYS]?.spent ?? []) if (e?.t === "flag" && String(e.key).startsWith("ootOnce.")) onceBusy.delete(`${e.uuid}|${e.key.slice(8)}|${e.now}`);
  });
  Hooks.on("moveToken", (doc, movement) => { onMove(doc, movement).catch(err => console.warn("Arneyan | out of turn", err)); });
  Hooks.on("renderChatMessageHTML", (message, html) => {
    html.querySelectorAll?.(".arn-oot-use").forEach(btn => btn.addEventListener("click", async ev => {
      ev.preventDefault();
      const actor = await fromUuid(btn.dataset.actorUuid).catch(() => null);
      const item = actor?.items?.get(btn.dataset.itemId);
      if (!item) return ui.notifications.warn("That feature is no longer on the sheet.");
      if (!actor.isOwner) return ui.notifications.warn(`Only ${actor.name}'s owner can use it.`);
      // Damage taken back (Mountain Endurance): its use spent, then its roll, healed up to what the hit took.
      if (btn.dataset.reduce) {
        btn.disabled = true;
        // Once a round (Hard to Kill): this card's round only, once; outside a fight, once a card. Marked before the roll.
        const once = btn.dataset.once;
        if (once) {
          const stamp = btn.dataset.stamp || `card.${message.id}`, busy = `${actor.uuid}|${once}|${stamp}`;
          const used = actor.flags?.[SYS]?.ootOnce?.[once];
          const no = onceBusy.has(busy) || used === stamp ? "used already" : btn.dataset.stamp ? onceNo(stamp, used, onceStamp(combatFor(actor))) : "";
          if (no) return ui.notifications.warn(`${item.name}: ${no}.`);
          onceBusy.add(busy);
          try { await actor.setFlag(SYS, `ootOnce.${once}`, stamp); } catch { /* the use still counts here */ }
        }
        const receipt = startReceipt(item), before = item.usesCount;
        if (!(await item._spendUses(1))) { btn.disabled = false; return; }
        const kept = once ? actor.flags?.[SYS]?.ootOnce?.[once] : null;
        if (kept) noteSpend(item, { t: "flag", uuid: actor.uuid, key: `ootOnce.${once}`, was: null, now: kept });
        const cost = costHtml(item._costLine(before, before ? 1 : 0, { per: before ? "" : once ? "round" : "" }));
        const { resolveFormula } = await import("./rolls.mjs");
        const roll = await new Roll(resolveFormula(btn.dataset.reduce, actor.getRollData?.() ?? {})).evaluate();
        const back = Math.max(0, Math.min(roll.total, Number(btn.dataset.cap) || 0));
        // An ally's hit (Brace): healed back on the ally, through the GM where the player doesn't own it.
        const other = btn.dataset.targetUuid && btn.dataset.targetUuid !== actor.uuid ? await fromUuid(btn.dataset.targetUuid).catch(() => null) : null;
        if (other) {
          const { applyDamageTo } = await import("./chat.mjs");
          // Below 0 HP it goes back to where the hit would have left it (as for your own), not up from 0.
          const was = Number(btn.dataset.after) || 0, to = was + back;
          let line = `${back} HP back`;
          if (was < 0 && to <= 0) {
            if (other.isOwner) {
              const now = Number(other.system?.attributes?.hp?.value) || 0;
              await other.update({ "system.attributes.hp.value": to });
              if (to !== now) noteSpend(item, { t: "hp", uuid: other.uuid, n: to - now });
            }
            else line = `its HP should be ${to} (the GM sets it)`;
          } else await applyDamageTo([other], was < 0 ? to : back, { mult: -1 }, { source: item.name, what: `${other.name} braced` });
          return roll.toMessage({ speaker: ChatMessage.getSpeaker({ actor }), flavor: `<div class="arn-card"><header class="arn-card-title"><img src="${esc(item.img)}" alt=""> <span>${esc(item.name)}</span></header>${cost}<p>The hit on ${esc(other.name)} is reduced by ${roll.total}: ${line}${back < roll.total ? ` (all the hit took)` : ""}.</p></div>`, flags: { [SYS]: spentFlags(receipt) } });
        }
        // Healing below 0 HP starts from 0 (Codex), so from there it heals to where the hit would have left it.
        const after = Number(btn.dataset.after) || 0;
        const hpWas = Number(actor.system?.attributes?.hp?.value) || 0;
        if (after < 0 && after + back <= 0) await actor.update({ "system.attributes.hp.value": after + back });
        else await actor.applyDamage(after < 0 ? after + back : back, { mult: -1 });
        // The reduced hit never took it below half HP: the Survivor's extra die it readied isn't due yet.
        const h = actor.getFlag?.(SYS, "hardToKill"), hpNow = actor.system?.attributes?.hp ?? {};
        const healed = (Number(hpNow.value) || 0) - hpWas;
        if (healed) noteSpend(item, { t: "hp", uuid: actor.uuid, n: healed });
        if (h?.ready && h.hp === after && Number(hpNow.value) >= (Number(hpNow.max) || 0) / 2) await actor.unsetFlag(SYS, "hardToKill").catch(() => null);
        return roll.toMessage({ speaker: ChatMessage.getSpeaker({ actor }), flavor: `<div class="arn-card"><header class="arn-card-title"><img src="${esc(item.img)}" alt=""> <span>${esc(item.name)}</span></header>${cost}<p>The hit is reduced by ${roll.total}: ${esc(actor.name)} gets ${back} HP back${back < roll.total ? ` (all the hit took)` : ""}.</p></div>`, flags: { [SYS]: spentFlags(receipt) } });
      }
      // An option that is part of a bigger feature (Living Shield, one of the Eldritch Invocations): a card saying it's used.
      if (btn.dataset.card) {
        btn.disabled = true;
        return ChatMessage.create({ speaker: ChatMessage.getSpeaker({ actor }), content: `<div class="arn-card"><header class="arn-card-title"><img src="${esc(item.img)}" alt=""> <span>${esc(btn.dataset.card)}</span></header><p>${esc(btn.dataset.text)}</p></div>` });
      }
      const act = btn.dataset.act ? (item.availableActivities ?? []).find(a => a.name === btn.dataset.act) : null;
      if (btn.dataset.act && !act) return ui.notifications.warn(`${item.name}: ${btn.dataset.act} isn't available.`);
      btn.disabled = true;
      try { return act ? await item._useActivity(act, ev) : await item.use(ev); } finally { btn.disabled = false; }
    }));
  });
}
