/**
 * Monk kits at the table (QoL Batch D).
 *   Iron Ox Wrestler, Lift and Throw: at the start of each turn of a creature it grapples, the Monk's owner gets a card
 *     with its primary unarmed damage; Throw (in place of a blow) posts the throw: damage, Prone, the grapple ends.
 *   Pit Fighter, Opening Blow: once a round, a grapple, overbear or Dirty Trick won also deals primary unarmed damage
 *     (a button on the contest's result card).
 *   Survivor, Hard to Kill: the first drop below half HP each encounter readies one extra unarmed die (riders.mjs).
 *   Hermit, Mountain Communion (9th): ending a turn without moving puts its effect on the Monk.
 */

import { combatFor } from "./fight.mjs";
import { usedThisRound, stampOf } from "./riders.mjs";

const SYS = "arneyan";
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const features = actor => [...(actor?.items ?? [])].filter(i => ["ability", "feat"].includes(i.type));
const feature = (actor, name) => features(actor).find(i => i.name === name) ?? null;
const levelIn = (actor, cls) => Number([...(actor?.items ?? [])].find(i => i.type === "class" && i.name.startsWith(cls))?.system?.levels) || 0;
const isActiveGM = () => game.users?.activeGM?.isSelf ?? game.user?.isGM;
const owners = actor => game.users.filter(u => u.active && (u.isGM || actor.testUserPermission?.(u, "OWNER"))).map(u => u.id);

/** The creature's Unarmed Strike (added to the sheet if it isn't there yet). */
async function unarmedOf(actor) {
  const { ensureUnarmed } = await import("./combat.mjs");
  await ensureUnarmed(actor);
  return actor.items.find(i => i.type === "weapon" && /^(unarmed strike|fist)$/i.test(i._source?.name ?? i.name)) ?? null;
}

/** Roll the Monk's primary unarmed damage at one creature (Lift and Throw, Opening Blow); the card that asked says why. */
export async function primaryUnarmed(actor, target) {
  const fist = await unarmedOf(actor);
  if (!fist) return null;
  return actor.rollDamage(fist, { hits: target ? [{ name: target.name, uuid: target.uuid }] : null });
}

/* -------------------------------------------- */
/*  Lift and Throw                              */
/* -------------------------------------------- */

/** Who holds this creature in a grapple: the grapplers' actors (from the Grappled effect's grappledBy). */
export function grapplersOf(actor) {
  const out = [];
  for (const e of actor?.effects ?? []) {
    const by = e.disabled ? null : e.flags?.[SYS]?.grappledBy;
    if (!by) continue;
    let a = null;
    try { a = fromUuidSync(by); } catch { a = null; }
    if (a && !out.includes(a)) out.push(a);
  }
  return out;
}

/** The start of a grappled creature's turn: each grappler with Lift and Throw gets its damage button. */
export async function liftAndThrowTurn(combat, c) {
  const victim = c?.actor;
  if (!victim || !isActiveGM()) return;
  for (const g of grapplersOf(victim)) {
    if (!feature(g, "Lift and Throw")) continue;
    await ChatMessage.create({
      speaker: ChatMessage.getSpeaker({ actor: g }), whisper: owners(g),
      content: `<div class="arn-card"><header class="arn-card-title"><img src="${esc(feature(g, "Lift and Throw").img)}" alt=""> <span>Lift and Throw: ${esc(victim.name)}</span></header>
        <p>${esc(victim.name)} starts its turn in ${esc(g.name)}'s grapple: it takes ${esc(g.name)}'s primary unarmed damage.</p>
        <button type="button" class="arn-monk-unarmed" data-actor-uuid="${esc(g.uuid)}" data-target-uuid="${esc(victim.uuid)}" data-note="Lift and Throw: a creature you grapple takes your primary unarmed damage at the start of each of its turns."><i class="fa-solid fa-hand-fist"></i> Primary unarmed damage</button></div>`
    });
  }
}

/** Throw a creature you grapple (in place of one of your blows): damage, Prone, the grapple ends. */
export async function throwGrappled(actor, event) {
  const targets = Array.from(game.user.targets ?? []).map(t => t.actor).filter(Boolean);
  const held = (canvas?.scene?.tokens?.contents ?? []).map(t => t.actor).filter(a => a && grapplersOf(a).includes(actor));
  const victim = targets.length === 1 ? targets[0] : held.length === 1 ? held[0] : null;
  if (!victim) return ui.notifications.warn("Lift and Throw: target the creature you're grappling.");
  if (!grapplersOf(victim).includes(actor)) return ui.notifications.warn(`${actor.name} isn't grappling ${victim.name}.`);
  const far = levelIn(actor, "Monk") >= 9;
  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor }),
    content: `<div class="arn-card"><header class="arn-card-title"><img src="${esc(feature(actor, "Lift and Throw")?.img ?? "")}" alt=""> <span>Lift and Throw: ${esc(victim.name)} thrown</span></header>
      <p>In place of one of your blows: throw it into a space within 5ft${far ? " (or up to 10ft into another creature: both take the damage and fall Prone)" : ""}. The grapple ends, it takes your primary unarmed damage and falls Prone.</p></div>`
  });
  await primaryUnarmed(actor, victim);
  const { toggleCondition } = await import("./effects.mjs");
  const grip = victim.effects.filter(e => e.flags?.[SYS]?.grappledBy === actor.uuid);
  if (victim.isOwner) {
    if (grip.length) await victim.deleteEmbeddedDocuments("ActiveEffect", grip.map(e => e.id));
    await toggleCondition(victim, "prone", true);
  } else if (game.users.activeGM) {
    game.socket.emit(`system.${SYS}`, { action: "monkThrow", actorUuid: actor.uuid, targetUuid: victim.uuid });
  }
  return true;
}

/** The GM's side of a throw by a player: the grapple ends and it falls Prone (checked against the sender). */
export async function monkThrowFromSocket(msg, sender) {
  if (!isActiveGM()) return;
  const actor = await fromUuid(String(msg.actorUuid)).catch(() => null);
  const victim = await fromUuid(String(msg.targetUuid)).catch(() => null);
  if (!actor || !victim || !actor.testUserPermission?.(sender, "OWNER") || !feature(actor, "Lift and Throw")) return;
  const grip = victim.effects.filter(e => e.flags?.[SYS]?.grappledBy === actor.uuid);
  if (!grip.length) return;
  await victim.deleteEmbeddedDocuments("ActiveEffect", grip.map(e => e.id));
  const { toggleCondition } = await import("./effects.mjs");
  await toggleCondition(victim, "prone", true);
}

/* -------------------------------------------- */
/*  Opening Blow                                */
/* -------------------------------------------- */

/** On a won grapple, overbear or Dirty Trick card: the Pit Fighter's Opening Blow, once a round. */
function openingBlow(message, html) {
  const r = message.flags?.[SYS]?.contestResult;
  if (!r?.won || !["grapple", "overbear", "dirty"].includes(r.kind)) return;
  let actor = null, target = null;
  try { actor = fromUuidSync(r.attackerUuid); target = fromUuidSync(r.targetUuid); } catch { actor = null; }
  if (!actor?.isOwner || !feature(actor, "Opening Blow")) return;
  if ((message.flags?.[SYS]?.openingBlow)) return;
  const used = (usedThisRound(actor)["opening-blow"] ?? 0) >= 1;
  const row = document.createElement("div");
  row.className = "arn-riders";
  row.innerHTML = `<button type="button" ${used ? "disabled" : ""} data-tooltip="Once per round: when you start a grapple, overbear a creature or land a Dirty Trick, you also deal your primary unarmed damage."><i class="fa-solid fa-hand-fist"></i> Opening Blow: primary unarmed damage</button>`;
  (html.querySelector(".arn-card") ?? html).appendChild(row);
  row.querySelector("button").addEventListener("click", async ev => {
    ev.preventDefault();
    const btn = ev.currentTarget;
    if (btn.disabled) return;
    btn.disabled = true;
    const done = await primaryUnarmed(actor, target);
    if (!done) { btn.disabled = false; return; }
    const stamp = stampOf(actor);
    if (stamp) { const u = usedThisRound(actor); u["opening-blow"] = (u["opening-blow"] ?? 0) + 1; await actor.setFlag(SYS, "riders", { stamp, used: u }).catch(() => null); }
    if (message.canUserModify?.(game.user, "update")) await message.setFlag(SYS, "openingBlow", true).catch(() => null);
  });
}

/* -------------------------------------------- */
/*  Hard to Kill, Mountain Communion            */
/* -------------------------------------------- */

/**
 * Hard to Kill: the update that first takes a Survivor below half its HP this encounter readies the extra die (the
 * flag rides along in the same update). Pure on its inputs apart from reading the actor.
 */
export function hardToKillChange(actor, changed) {
  const hp = foundry.utils.getProperty(changed, "system.attributes.hp.value");
  if (hp === undefined || !feature(actor, "Hard to Kill")) return null;
  const max = Number(actor.system?.attributes?.hp?.max) || 0, was = Number(actor.system?.attributes?.hp?.value);
  if (!(max > 0) || !(was >= max / 2) || !(Number(hp) < max / 2)) return null;
  const fight = combatFor(actor)?.started ? combatFor(actor).id : "none";
  if (actor.getFlag?.(SYS, "hardToKill")?.fight === fight) return null;
  return { fight, ready: true, hp: Number(hp) };
}

/** A Hermit (9th) who ends its turn where it started: the first attack against it before its next turn has Disadvantage. */
export async function afterTurnEnd(combat, combatant, ended) {
  const actor = combatant?.actor;
  if (!actor || !ended || Number(ended.moved) > 0 || combatant.defeated) return;
  // A turn it couldn't act (Incapacitated, Stunned, Paralysed, Unconscious) isn't a turn spent standing its ground.
  if ([...(actor.statuses ?? [])].some(s => ["incapacitated", "stunned", "paralysed", "unconscious", "petrified"].includes(s))) return;
  const mc = feature(actor, "Mountain Communion");
  if (!mc || levelIn(actor, "Monk") < 9) return;
  const idx = (mc.system?.applies ?? []).findIndex(e => e.name === "Mountain Communion");
  if (idx < 0) return;
  const { applyItemEffect } = await import("./chat.mjs");
  await applyItemEffect(mc, idx, levelIn(actor, "Monk"), [actor]);
}

/* -------------------------------------------- */
/*  Hooks                                       */
/* -------------------------------------------- */

export function registerMonk() {
  Hooks.once("ready", () => game.socket.on(`system.${SYS}`, (msg, senderId) => {
    if (msg?.action !== "monkThrow") return;
    const sender = game.users.get(senderId);
    if (sender) monkThrowFromSocket(msg, sender).catch(err => console.warn("Arneyan | throw", err));
  }));
  Hooks.on("preUpdateActor", (actor, changed) => {
    try {
      const h = hardToKillChange(actor, changed);
      if (h) foundry.utils.setProperty(changed, `flags.${SYS}.hardToKill`, h);
    } catch (err) { console.warn("Arneyan | Hard to Kill", err); }
  });
  Hooks.on("renderChatMessageHTML", (message, html) => {
    try { openingBlow(message, html); } catch (err) { console.warn("Arneyan | Opening Blow", err); }
    html.querySelectorAll?.(".arn-monk-unarmed").forEach(btn => btn.addEventListener("click", async ev => {
      ev.preventDefault();
      const actor = await fromUuid(btn.dataset.actorUuid).catch(() => null);
      const target = await fromUuid(btn.dataset.targetUuid).catch(() => null);
      if (!actor?.isOwner) return ui.notifications.warn(`Only ${actor?.name ?? "its"} owner can roll it.`);
      btn.disabled = true;
      try { await primaryUnarmed(actor, target); } finally { btn.disabled = false; }
    }));
  });
}
