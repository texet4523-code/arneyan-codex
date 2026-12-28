/**
 * Chat card buttons, the right-click menu on rolls, inline @Check / @Damage / @Condition links,
 * and a socket so players can apply damage and effects to creatures they don't own.
 */
import { ARNEYAN } from "./config.mjs";
import { shownName, nameForMe } from "./names.mjs";
import { spellTargets } from "./targeting.mjs";
import { burnLuck, damageRoll, outcomeFor, secondDie } from "./rolls.mjs";
import { regenerate, turnReminder } from "./qol.mjs";
import { unset } from "./compat.mjs";
import { tickCounters, turnDamageFor, reapply } from "./counters.mjs";
import { effectDataFor, wardedFactor, applyEffectTo, endConcentration, onConcentrationDeleted, expireEffects, toggleCondition, statusesOf } from "./effects.mjs";
import { skippedFor, phaseMarker, isSolo as soloRuns } from "./solo.mjs";
import { conditionImg } from "./condart.mjs";
import { putCondition, selectedThenTargeted } from "./gmqol.mjs";
import { powerAttackFrom } from "./powerattack.mjs";
import { useFoot, undoUse, undoChange, mayUndoCard } from "./usecard.mjs";

const SYS = "arneyan";
const SOCKET = `system.${SYS}`;
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

/* -------------------------------------------- */
/*  Who a button acts on                        */
/* -------------------------------------------- */

/** Creatures only: the party token stands in for a group and never rolls or takes damage. */
const creature = a => a && a.type !== "party" && a.type !== "storage";


/**
 * Who damage, healing and effects go to: your targets if you have any (you can be moving your own token and
 * targeting someone else), otherwise the tokens you have selected (yourself, once you drop the target).
 */
export function targetedThenSelected(message = null, { quiet = false } = {}) {
  const targets = Array.from(game.user.targets ?? []);
  const controlled = canvas?.tokens?.controlled ?? [];
  // The GM: the token selected now comes before an old target (TAC playtest, 6 Dec: "applying damage to that selected
  // token just applies it to that target instead"). Not the card's own speaker, who is usually selected to attack.
  if (game.user.isGM) {
    const speaker = message?.speaker?.token ?? "";
    const picked = controlled.filter(t => t.id !== speaker);
    if (picked.length && !(targets.length && picked.every(t => targets.includes(t)))) {
      // Said once, so a token still selected from moving it isn't hit by surprise.
      if (targets.length && !quiet) ui.notifications?.info?.(`Using your selection (${picked.map(t => t.name).join(", ")}), not your target. Deselect to use the target.`);
      return picked.map(t => t.actor).filter(creature);
    }
  }
  const list = targets.length ? targets : controlled;
  return list.map(t => t.actor).filter(creature);
}

/**
 * Damage with nobody targeted lands on your selected token, usually your own (Jacob's Well, 8 Nov: "damage applied to
 * the wrong token"). A player is asked first; the GM isn't.
 */
async function okToHurtOwn(actors, mult) {
  if (!(mult > 0) || game.user.isGM || (game.user.targets?.size ?? 0) > 0) return true;
  if (!actors.length || !actors.every(a => a.isOwner)) return true;
  const names = actors.map(a => foundry.utils.escapeHTML(a.name)).join(", ");
  return foundry.applications.api.DialogV2.confirm({ window: { title: "Apply damage" }, classes: ["arneyan"],
    content: `<p>Nobody is targeted, so this damage would go to <strong>${names}</strong> (your selected token). Apply it there?</p><p class="arn-hint">To hit someone else, target them (T, or right-click their token) and Apply again.</p>`,
    rejectClose: false }).catch(() => false);
}

/** Saves: whoever you are targeting, then selected tokens, then your own character. */
function saveRollers() {
  const targets = Array.from(game.user.targets ?? []).map(x => x.actor).filter(creature);
  if (targets.length) return targets;
  const controlled = (canvas?.tokens?.controlled ?? []).map(t => t.actor).filter(creature);
  if (controlled.length) return controlled;
  return game.user.character ? [game.user.character] : [];
}

/**
 * Roll a save (or check) for each actor. Creatures this user doesn't control are rolled by the
 * GM's client instead, so a player can target a monster and press "Reflex save DC 14".
 */
async function rollSavesFor(actors, { save = "", check = "", dc = null, concentration = false, disrupted = false, source = "", event = null, dis = "" } = {}) {
  const mine = actors.filter(a => a.isOwner);
  const others = actors.filter(a => !a.isOwner);
  for (const a of mine) {
    if (save) await a.rollSave(save, event, { dc, concentration, disrupted, source, dis });
    else if (check) await a.rollAbility(check, event);
  }
  if (others.length) {
    if (!gmOnline()) return;
    game.socket.emit(SOCKET, { action: "save", actorUuids: others.map(a => a.uuid), save, check, dc, concentration: !!concentration, disrupted: disrupted ? String(disrupted).slice(0, 40) : false, source: String(source).slice(0, 80), dis: String(dis ?? "").slice(0, 80) });
    ui.notifications.info(`The GM's client rolls for ${others.map(a => a.name).join(", ")}.`);
  }
}

function isActiveGM() {
  const gm = game.users.activeGM ?? game.users.find(u => u.isGM && u.active);
  return gm?.isSelf ?? (gm?.id === game.user.id);
}

/* -------------------------------------------- */
/*  Damage and effects (with GM relay)          */
/* -------------------------------------------- */

function gmOnline() {
  if (game.users.activeGM) return true;
  ui.notifications.warn("No GM is connected, so this can only affect creatures you control.");
  return false;
}

/**
 * Apply damage or healing. `ctx` says who did it and with what ({source, what}), for the chat report.
 */
/** Weapon kinds a damage card can carry (see damageRoll). */
const WEAPON_KINDS = ["", "plain", "silver", "adamantine", "magic", "sure"];

export async function applyDamageTo(actors, amount, opts, ctx = {}) {
  if (!actors.length) return ui.notifications.warn("Select or target the tokens to apply this to.");
  // The same card applied twice to the same creature (a double click, a second Apply): asked first (R-F80).
  if (ctx.from) {
    const sign = Math.sign(Number(opts?.mult) || 0);
    // A second click before the first one's report is in (or back from the GM): left out without asking.
    const key = a => `${ctx.from}:${sign}:${a.uuid}`;
    const busy = actors.filter(a => pendingApply.has(key(a)));
    if (busy.length) ui.notifications.info(`${busy.map(a => shownName(a)).join(", ")}: that is being applied already.`);
    actors = await notTwice(actors.filter(a => !pendingApply.has(key(a))), ctx.from, Number(opts?.mult) || 0, { ask: !ctx.quiet });
    if (!actors.length) return;
    for (const a of actors) { pendingApply.add(key(a)); setTimeout(() => pendingApply.delete(key(a)), 10000); }
    ctx = { ...ctx, mult: Number(opts?.mult) || 0 };
  }
  // One click can make several report cards (yours and the GM's; failed and saved): Undo on any of them undoes all.
  ctx = { ...ctx, group: ctx.group ?? foundry.utils.randomID() };
  if (actors.some(a => !a.isOwner) && !gmOnline()) actors = actors.filter(a => a.isOwner);
  const lines = [];
  const others = [];
  const undo = [];
  for (const actor of actors) {
    if (actor.isOwner) {
      const hp = actor.system.attributes?.hp ?? {};
      undo.push({ uuid: actor.uuid, value: hp.value ?? 0, temp: hp.temp ?? 0, subdual: actor.flags?.[SYS]?.subdual ?? 0, regenStopped: actor.flags?.[SYS]?.regenStopped ?? null, soloPhase: soloRuns(actor) ? (actor.flags?.[SYS]?.soloPhase ?? { n: 1, key: "" }) : null, name: actor.name });
      const r = await actor.applyDamage(amount, opts);
      lines.push(r.line ?? r.text);
    } else others.push(actor.uuid);
  }
  // Everything the GM has to do goes in one message, so it reports as one card.
  if (others.length) {
    game.socket.emit(SOCKET, { action: "damage", actorUuids: others, amount, opts,
      ctx: { source: String(ctx.source ?? "").slice(0, 80), what: String(ctx.what ?? "").slice(0, 80), whisper: ctx.whisper ?? null, blind: !!ctx.blind, group: ctx.group, from: ctx.from ?? null, mult: Number(opts?.mult) || 0 } });
  }
  await report({ ...ctx, undo, appliedBy: ctx.appliedBy ?? game.user.id }, lines, opts?.mult < 0 ? "heart" : "burst");
  // Its own report is in now: the next click is checked against it (an Undo frees it at once). The GM's stay held a moment.
  if (ctx.from) for (const e of undo) pendingApply.delete(`${ctx.from}:${Math.sign(Number(opts?.mult) || 0)}:${e.uuid}`);
}

/** Card, sign and creature being applied right now (a second click before the first is done). */
const pendingApply = new Set();

/**
 * Who already took this card's damage (or healing), on report cards not undone since: [uuid]. `mult` > 0 is damage,
 * < 0 healing; the two are counted apart (a card's damage, then its healing button, is no repeat). Pure on its inputs.
 */
export function alreadyApplied(messages, from, mult) {
  const sign = Math.sign(Number(mult) || 0);
  const out = new Set();
  for (const m of messages) {
    const f = m?.flags?.[SYS];
    if (!f || f.appliedFrom !== from || f.undone || Math.sign(Number(f.appliedMult) || 0) !== sign) continue;
    for (const e of f.undo ?? []) if (e?.uuid) out.add(e.uuid);
  }
  return out;
}

async function notTwice(actors, from, mult, { ask = true } = {}) {
  const done = alreadyApplied(game.messages?.contents ?? [], from, mult);
  const again = actors.filter(a => done.has(a.uuid));
  if (!again.length) return actors;
  // Worked out for someone else (a player's click on the GM's client): the repeats are left out, no question.
  if (!ask) {
    ui.notifications.info(`${again.map(a => shownName(a)).join(", ")} already took that: left out.`);
    return actors.filter(a => !done.has(a.uuid));
  }
  const names = again.map(a => shownName(a)).join(", ");
  const what = mult < 0 ? "healing" : "damage";
  const yes = await foundry.applications.api.DialogV2.confirm({
    window: { title: `Apply again?`, icon: "fa-solid fa-triangle-exclamation" }, classes: ["arneyan"],
    content: `<p>${esc(names)} already took this card's ${what}${again.length < actors.length ? "; the others haven't" : ""}. Apply it to ${again.length > 1 ? "them" : "it"} again?</p>`,
    yes: { label: "Yes, again" }, no: { label: again.length < actors.length ? "Only the others" : "No", default: true }, rejectClose: false
  }).catch(() => false);
  return yes ? actors : actors.filter(a => !done.has(a.uuid));
}

/** A public line in chat: "Wiz's Burning Hands: Goblin takes 7 fire damage." Hit point totals stay off it. */
export function report(ctx, lines, icon = "burst") {
  if (!lines.length) return null;
  const who = [ctx.source, ctx.what].filter(Boolean);
  const head = who.length === 2 ? `${esc(who[0])}: ${esc(who[1])}` : esc(who[0] ?? "Applied");
  // A private or blind roll keeps its report private too.
  return ChatMessage.create({
    speaker: ctx.speaker ?? ChatMessage.getSpeaker(),
    ...(ctx.whisper ? { whisper: ctx.whisper } : {}),
    ...(ctx.blind ? { blind: true, whisper: game.users.filter(u => u.isGM).map(u => u.id) } : {}),
    content: `<div class="arn-card arn-report"><header class="arn-card-title"><i class="fa-solid fa-${icon}"></i> <span>${head}</span></header><ul>${lines.map(l => `<li>${esc(l)}</li>`).join("")}</ul>${ctx.undo?.length ? `<button type="button" class="arn-undo" data-tooltip="${ctx.undo.some(e => e.effects) ? "Take it off them again" : "Put their HP back as it was (the misclick on the wrong token)"}"><i class="fa-solid fa-rotate-left"></i> Undo</button>` : ""}</div>`,
    ...(ctx.undo?.length ? { flags: { [SYS]: { undo: ctx.undo, appliedBy: ctx.appliedBy ?? game.user.id, ...(ctx.useCard ? { useCard: String(ctx.useCard).slice(0, 32) } : {}), ...(ctx.group ? { undoGroup: String(ctx.group).slice(0, 32) } : {}), ...(ctx.from ? { appliedFrom: String(ctx.from).slice(0, 32), appliedMult: Number(ctx.mult) || 0 } : {}) } } } : {})
  });
}

/** Temporary HP and Exhaustion, which an effect can give outright (so its Undo takes them back too). */
const statsOf = a => ({ temp: Number(a.system?.attributes?.hp?.temp) || 0, exhaustion: Number(a.system?.attributes?.exhaustion) || 0 });
/** What Undo takes off after an effect landed: per creature, the effects made on it and the stats it changed. */
function effectUndo(actors, was, created) {
  return actors.map((a, i) => {
    const now = statsOf(a), stats = Object.fromEntries(Object.keys(now).filter(k => now[k] !== was[i][k]).map(k => [k, [was[i][k], now[k]]]));
    const effects = created.filter(e => e.parent?.uuid === a.uuid).map(e => e.uuid);
    return effects.length || Object.keys(stats).length ? { uuid: a.uuid, name: a.name, effects, stats } : null;
  }).filter(Boolean);
}

/**
 * Put effect data on creatures this user can change, and report it with its Undo. `card`: the use card it was applied
 * from, whose Undo takes it off too; `immune`: say who is immune (else only who took it). Returns the effects made.
 */
export async function applyWithReport(actors, data, { caster = null, source = "", what = "", card = null, appliedBy = null, immune = false } = {}) {
  const was = actors.map(statsOf);
  const created = await applyEffectTo(actors, data);
  const rounds = data.flags?.[SYS]?.rounds;
  // (Temporary HP or Exhaustion given outright leaves no effect behind, only the number.)
  const undo = effectUndo(actors, was, created), took = a => undo.some(e => e.uuid === a.uuid);
  const list = immune ? actors : actors.filter(took);
  if (list.length) report({ source: caster?.name ?? source, what, speaker: ChatMessage.getSpeaker({ actor: caster }), undo, appliedBy: appliedBy ?? game.user.id, useCard: card },
    list.map(a => (data.statuses?.length && !took(a)) ? `${shownName(a)} is immune to ${data.name}` : `${data.name} on ${shownName(a)}${rounds ? ` for ${rounds} round${rounds === 1 ? "" : "s"}` : ""}${data.statuses?.length ? ` (${data.statuses.map(s => ARNEYAN.conditions[s]?.name ?? s).join(", ")})` : ""}`), "wand-sparkles");
  return created;
}

/** `card`: the use card it was applied from, so that card's Undo takes it off too. */
export async function applyItemEffect(item, index, cl, actors, { card = null } = {}) {
  const entry = item.system.applies?.[index];
  if (!entry) return;
  if (!actors.length) return ui.notifications.warn("Target the creatures to affect (or select their tokens).");
  // Hold Animal holds animals, Charm Person charms humanoids: the wrong kind is left out (targeting.mjs).
  if (item.type === "spell") actors = spellTargets(item.name, actors);
  if (!actors.length) return;
  const caster = item.actor;
  const factor = wardedFactor(item, actors);
  const data = await effectDataFor(entry, item, { cl, caster, factor });
  const mine = actors.filter(a => a.isOwner);
  let others = actors.filter(a => !a.isOwner);
  if (others.length && !gmOnline()) others = [];
  const created = mine.length ? await applyWithReport(mine, data, { caster, source: game.user.name, what: item.name, card, immune: true }) : [];
  await linkToConcentration(caster, item, created.map(e => e.uuid));
  // The GM rebuilds the effect from the item itself, so nothing arbitrary travels over the socket.
  if (others.length) game.socket.emit(SOCKET, { action: "effect", actorUuids: others.map(a => a.uuid), itemUuid: item.uuid, index, cl, factor, casterUuid: caster?.uuid, card });
}

async function linkToConcentration(caster, item, uuids) {
  if (!caster || !item?.system.concentration || !uuids.length) return;
  const conc = caster.effects.find(e => e.flags?.[SYS]?.concentration && e.origin === item.uuid);
  if (!conc) return;
  const linked = [...(conc.flags[SYS].linked ?? []), ...uuids];
  if (conc.isOwner) await conc.update({ [`flags.${SYS}.linked`]: linked });
}

/** The roll tables a player's roll may ask the GM to draw (the tables pack is hidden from players). */
const SHARED_TABLES = ["Major Corruption", "Minor Corruption", "Carousing"];
const ROLL_MODES = ["publicroll", "gmroll", "blindroll", "selfroll"];

/**
 * Draw a table from the tables pack (or the world's own copy). A player can't read that pack, so on a player's
 * client the active GM draws it (socket); nothing names the table to the player, so a blind roll stays blind.
 * `total`: the result to read off (Carousing's d20 + 5), else the table rolls its own formula.
 * Returns the drawn result where this client drew it, else null.
 */
export async function drawTableFor(name, { rollMode = "publicroll", total = null } = {}) {
  const pack = game.packs?.get?.(`${SYS}.tables`);
  const own = game.tables?.getName?.(name);
  if (!own && !game.user?.isGM && !pack?.visible) {
    if (!game.users?.activeGM) { ui.notifications.warn("The GM needs to be online for this roll."); return null; }
    game.socket.emit(SOCKET, { action: "drawTable", name, rollMode, total });
    return null;
  }
  let table = own ?? null;
  if (!table && pack) {
    const idx = pack.index?.size ? pack.index : await pack.getIndex();
    const hit = idx.find(e => e.name === name);
    if (hit) table = await pack.getDocument(hit._id);
  }
  if (!table) { if (game.user?.isGM) ui.notifications.warn(`No "${name}" roll table found.`); return null; }
  if (total === null || total === undefined) return (await table.draw({ rollMode }))?.results?.[0] ?? null;
  const top = Math.max(...table.results.map(r => r.range[1]));
  const res = table.getResultsForRoll(Math.min(top, Math.max(1, Number(total) || 1)))?.[0];
  if (!res) return null;
  const roll = await new Roll(String(Number(total) || 1)).evaluate();
  await table.draw({ roll, results: [res], rollMode });
  return res;
}

async function onSocket(msg, senderId) {
  if (!isActiveGM() || !msg || typeof msg !== "object") return;
  const sender = game.users.get(senderId);
  if (!sender) return;
  // A player's roll that goes on to one of the books' tables (the Sorcerer's Corruption, Carousing).
  if (msg.action === "drawTable") {
    if (!SHARED_TABLES.includes(msg.name)) return;
    const t = Number(msg.total);
    await drawTableFor(msg.name, { rollMode: ROLL_MODES.includes(msg.rollMode) ? msg.rollMode : "publicroll",
      total: msg.total === null || msg.total === undefined || !Number.isFinite(t) ? null : Math.max(1, Math.min(100, Math.round(t))) });
    return;
  }
  if (msg.action === "damage") {
    const amount = Number(msg.amount);
    const mult = Number(msg.opts?.mult);
    if (!Number.isFinite(amount) || amount < 0 || amount > 9999 || ![1, 0.5, 2, -1].includes(mult)) return;
    const type = String(msg.opts?.type ?? "");
    // Several damage types: each part must be a known type and a sane amount.
    let parts = null;
    if (Array.isArray(msg.opts?.parts)) {
      parts = msg.opts.parts.slice(0, 8).map(p => ({ type: String(p?.type ?? ""), amount: Number(p?.amount) }))
        .filter(p => (p.type === "" || Object.hasOwn(ARNEYAN.damageTypes, p.type)) && Number.isFinite(p.amount) && p.amount >= 0 && p.amount <= 9999);
      if (!parts.length) parts = null;
    }
    const lines = [];
    const undo = [];
    // From a card: the GM's client checks again (it sees every report, blind ones too) and leaves out repeats.
    const from = typeof msg.ctx?.from === "string" ? msg.ctx.from.slice(0, 32) : null;
    const done = from ? alreadyApplied(game.messages.contents, from, mult) : new Set();
    const skipped = [];
    for (const uuid of (msg.actorUuids ?? [msg.actorUuid]).slice(0, 50)) {
      if (done.has(String(uuid))) { skipped.push(String(uuid)); continue; }
      const actor = await fromUuid(String(uuid)).catch(() => null);
      if (!(actor instanceof Actor) || !creature(actor) || actor.pack) continue;
      try {
        const hp0 = actor.system.attributes?.hp ?? {};
        undo.push({ uuid: actor.uuid, value: hp0.value ?? 0, temp: hp0.temp ?? 0, subdual: actor.flags?.[SYS]?.subdual ?? 0, regenStopped: actor.flags?.[SYS]?.regenStopped ?? null, soloPhase: soloRuns(actor) ? (actor.flags?.[SYS]?.soloPhase ?? { n: 1, key: "" }) : null, name: actor.name });
        const r = await actor.applyDamage(amount, { type: Object.hasOwn(ARNEYAN.damageTypes, type) ? type : "", mult, temp: !!msg.opts?.temp, weapon: WEAPON_KINDS.includes(msg.opts?.weapon) ? msg.opts.weapon : "", parts, spell: String(msg.opts?.spell ?? "").slice(0, 80), disrupt: msg.opts?.disrupt ? String(msg.opts.disrupt).slice(0, 40) : false, subdual: msg.opts?.subdual === true && mult > 0 });
        lines.push(r.line ?? r.text);
      } catch (err) { console.warn(`Arneyan | Could not apply damage to ${actor.name}`, err); }
    }
    const ids = new Set(game.users.map(u => u.id));
    const whisper = Array.isArray(msg.ctx?.whisper) ? msg.ctx.whisper.filter(id => ids.has(id)) : null;
    report({ source: String(msg.ctx?.source || sender.name).slice(0, 80), what: String(msg.ctx?.what ?? "").slice(0, 80),
      speaker: ChatMessage.getSpeaker({ user: sender }), whisper: whisper?.length ? whisper : null, blind: !!msg.ctx?.blind, undo, appliedBy: sender.id,
      group: typeof msg.ctx?.group === "string" ? msg.ctx.group.slice(0, 32) : null,
      from, mult }, lines, mult < 0 ? "heart" : "burst");
    if (skipped.length) {
      const names = (await Promise.all(skipped.map(u => fromUuid(u).catch(() => null)))).filter(Boolean).map(a => shownName(a));
      ChatMessage.create({ speaker: { alias: "Applied already" }, whisper: [sender.id, ...game.users.filter(u => u.isGM).map(u => u.id)],
        content: `<p>${esc(names.join(", "))} already took that card's ${mult < 0 ? "healing" : "damage"}: left out. (Undo the first to apply it again.)</p>` });
    }
  } else if (msg.action === "undo") {
    // Only the HP stored on those report cards (one click's), and only for whoever applied it (or a GM).
    const ids = Array.isArray(msg.messageIds) ? msg.messageIds.slice(0, 10) : [msg.messageId];
    const entries = [], done = [];
    for (const id of ids) {
      const m = game.messages.get(String(id));
      const e = m?.flags?.[SYS]?.undo;
      if (!m || !Array.isArray(e) || m.flags[SYS].undone) continue;
      // A GM-written report (players can't edit those) of damage this player applied, or a GM asking.
      if (!sender.isGM && !(m.author?.isGM && m.flags[SYS].appliedBy === sender.id)) continue;
      entries.push(...e); done.push(m);
    }
    if (!entries.length) return;
    await undoEntries(entries);
    for (const m of done) await m.setFlag(SYS, "undone", true);
  } else if (msg.action === "undoUse") {
    // A use taken back by its player, on a card or a creature only the GM can change (usecard.mjs checks who may).
    const m = game.messages.get(String(msg.messageId));
    if (m) await undoUse(m, { by: sender });
  } else if (msg.action === "applySaves") {
    const m = game.messages.get(String(msg.messageId));
    if (!m || m.flags?.[SYS]?.kind !== "damage") return;
    if (!sender.isGM && m.author?.id !== sender.id) return;
    const actors = (await Promise.all((msg.actorUuids ?? []).slice(0, 50).map(u => fromUuid(String(u)).catch(() => null)))).filter(a => a instanceof Actor && creature(a) && !a.pack);
    await applyBySaves(m, actors, sender);
  } else if (msg.action === "save") {
    const save = String(msg.save ?? "");
    const check = String(msg.check ?? "");
    if (save && !(save in ARNEYAN.saves)) return;
    if (check && !(check in ARNEYAN.abilities)) return;
    const dc = Number.isFinite(Number(msg.dc)) && msg.dc !== null ? Math.clamp(Number(msg.dc), 0, 60) : null;
    for (const uuid of (msg.actorUuids ?? []).slice(0, 50)) {
      const actor = await fromUuid(String(uuid)).catch(() => null);
      if (!(actor instanceof Actor) || !creature(actor) || actor.pack) continue;
      // Only creatures the sender can actually see on the map.
      const tok = actor.token ?? actor.getActiveTokens?.(false, true)?.[0];
      if (!tok || tok.hidden) continue;
      if (save) await actor.rollSave(save, null, { dc, concentration: !!msg.concentration, disrupted: msg.concentration && msg.disrupted ? String(msg.disrupted).slice(0, 40) : false, source: String(msg.source ?? "").slice(0, 80), dis: String(msg.dis ?? "").slice(0, 80) });
      else if (check) await actor.rollAbility(check, null);
    }
  } else if (msg.action === "effect") {
    // Only effects the sender's own spell or ability actually carries.
    const item = await fromUuid(String(msg.itemUuid)).catch(() => null);
    if (!(item instanceof Item) || !item.actor?.testUserPermission(sender, "OWNER")) return;
    const entry = item.system.applies?.[Number(msg.index)];
    if (!entry) return;
    const data = await effectDataFor(entry, item, { cl: Math.clamp(Number(msg.cl) || 1, 1, 30), caster: item.actor, factor: Math.clamp(Number(msg.factor) || 1, 1, 2) });
    const all = ((await Promise.all((msg.actorUuids ?? []).slice(0, 50).map(u => fromUuid(String(u)).catch(() => null)))).filter(a => a instanceof Actor && creature(a) && !a.pack));
    const actors = item.type === "spell" ? spellTargets(item.name, all, { notify: false }) : all;
    const created = await applyWithReport(actors, data, { caster: item.actor, source: sender.name, what: item.name, card: typeof msg.card === "string" ? msg.card : null, appliedBy: sender.id });
    await linkToConcentration(item.actor, item, created.map(e => e.uuid));
  }
}

/**
 * What a successful save leaves of the damage, from the item's "On a save" words: "Full damage, but no stun" (Sound
 * Burst) 1, anything that negates 0, otherwise half (build/spell_saves.py writes them this way).
 */
export function saveMultiplier(saveEffect) {
  const t = String(saveEffect ?? "");
  if (/\bfull damage\b/i.test(t)) return 1;
  return /negat/i.test(t) ? 0 : 0.5;
}

/** Apply a damage card by each creature's latest save against its spell. */
async function applyBySaves(message, actors, user) {
  const flags = message.flags?.[SYS] ?? {};
  const spell = flags.spell || flags.what || "";
  actors = spellTargets(flags.spell, actors, { notify: user?.id === game.user.id });
  const item = flags.itemUuid ? await fromUuid(flags.itemUuid).catch(() => null) : null;
  const halfOrNone = saveMultiplier(item?.system?.saveEffect);
  const failed = [], saved = [], unknown = [];
  for (const a of actors) {
    const r = latestSave(a, spell);
    if (!r) unknown.push(shownName(a));
    else (r.saved ? saved : failed).push(a);
  }
  const ctx = { ...sourceOf(message), appliedBy: user?.id ?? game.user.id, group: foundry.utils.randomID(), quiet: user?.id !== game.user.id };
  if (unknown.length) {
    const text = `No save against ${spell || "this"} with a DC yet for ${unknown.join(", ")}: left out.`;
    if (user?.id === game.user.id) ui.notifications.warn(text); else report({ ...ctx, whisper: [user.id, ...game.users.filter(u => u.isGM).map(u => u.id)] }, [text], "shield-halved");
  }
  // The card's flags could have been edited by whoever wrote it: the same checks as the damage relay.
  const total = Math.clamp(Number(flags.total) || 0, 0, 9999);
  const type = Object.hasOwn(ARNEYAN.damageTypes, flags.damageType ?? "") ? flags.damageType : "";
  let parts = Array.isArray(flags.split) && flags.split.length > 1 ? flags.split.slice(0, 8).map(p => ({ type: String(p?.type ?? ""), amount: Number(p?.amount) }))
    .filter(p => (p.type === "" || Object.hasOwn(ARNEYAN.damageTypes, p.type)) && Number.isFinite(p.amount) && p.amount >= 0 && p.amount <= 9999) : null;
  if (!parts?.length) parts = null;
  const base = { type, weapon: WEAPON_KINDS.includes(flags.weapon) ? flags.weapon : "", parts, spell: String(flags.spell ?? "").slice(0, 80), disrupt: flags.disrupt || false };
  if (failed.length) await applyDamageTo(failed, total, { ...base, mult: 1 }, { ...ctx, what: `${ctx.what || spell} (failed the save)` });
  if (saved.length && halfOrNone) await applyDamageTo(saved, total, { ...base, mult: halfOrNone }, { ...ctx, what: `${ctx.what || spell} (saved: ${halfOrNone === 1 ? "full damage" : "half"})` });
  if (saved.length && !halfOrNone) report(ctx, saved.map(a => `${shownName(a)} saved: no damage`), "shield-halved");
}

/** Put HP and temporary HP back as a report card stored them. */
async function undoEntries(entries) {
  const lines = [];
  for (const e of entries.slice(0, 50)) {
    const a = await fromUuid(String(e.uuid)).catch(() => null);
    if (!(a instanceof Actor) || !a.isOwner) continue;
    // An effect applied from a card: off again, with the temporary HP or Exhaustion it gave (if nothing changed them since).
    if (Array.isArray(e.effects)) {
      const off = [];
      for (const u of e.effects.slice(0, 20)) {
        const x = await fromUuid(String(u)).catch(() => null);
        if (x?.documentName !== "ActiveEffect" || x.parent?.uuid !== a.uuid) continue;
        off.push(x.name);
        await x.delete();
      }
      for (const [key, [was, now]] of Object.entries(e.stats ?? {})) {
        const c = undoChange({ t: "stat", key, was, now }, a);
        if (c) { await a.update(c.update); off.push(c.line); }
      }
      if (off.length) lines.push(`${shownName(a)}: ${off.join(", ")} off`);
      continue;
    }
    const value = Number(e.value), temp = Number(e.temp);
    if (!Number.isFinite(value) || !Number.isFinite(temp)) continue;
    const sub = Number(e.subdual);
    await a.update({ "system.attributes.hp.value": value, "system.attributes.hp.temp": Math.max(0, temp), ...(Number.isFinite(sub) && e.subdual !== undefined ? { [`flags.${SYS}.subdual`]: Math.max(0, sub) } : {}),
      // A misclicked fire hit on a troll no longer stops its regeneration.
      ...(e.regenStopped !== undefined && !e.regenStopped && a.flags?.[SYS]?.regenStopped ? unset(`flags.${SYS}.regenStopped`) : {}),
      // A solo's phase as it was (a hit that started a new phase, undone); the marker follows (solo.mjs).
      ...(e.soloPhase && Number(e.soloPhase.n) !== Number(a.flags?.[SYS]?.soloPhase?.n ?? 1) ? { [`flags.${SYS}.soloPhase`]: e.soloPhase } : {}) },
      { arneyanUndo: true });
    if (e.soloPhase) await phaseMarker(a).catch(() => null);
    lines.push(`${shownName(a)} back to ${value} HP`);
  }
  if (lines.length) report({ source: "Undo" }, lines, "rotate-left");
}

/** Take back what report cards applied (HP, effects), here or on the GM's client. False when no GM is there to do it. */
export async function undoReports(cards) {
  if (!cards.length) return true;
  const mine = [], theirs = [];
  for (const e of cards.flatMap(m => m.flags?.[SYS]?.undo ?? [])) {
    const a = await fromUuid(e.uuid).catch(() => null);
    if (!a) continue;
    (a.isOwner ? mine : theirs).push(e);
  }
  // Creatures the player doesn't own, or a GM-written card the player can't mark as undone: the GM does it.
  if ((theirs.length || cards.some(m => !m.isOwner)) && !game.user.isGM) {
    if (!gmOnline()) return false;
    // Your own cards (your own creatures) here; the GM's cards on the GM's client.
    const own = cards.filter(m => m.isOwner);
    if (own.length) {
      await undoEntries(own.flatMap(m => m.flags?.[SYS]?.undo ?? []));
      for (const m of own) await m.setFlag(SYS, "undone", true);
    }
    const gms = cards.filter(m => !m.isOwner);
    if (gms.length) game.socket.emit(SOCKET, { action: "undo", messageId: gms[0].id, messageIds: gms.map(m => m.id) });
    return true;
  }
  await undoEntries([...mine, ...theirs]);
  for (const m of cards) if (m.isOwner) await m.setFlag(SYS, "undone", true);
  return true;
}

/** This creature's latest save against a spell (by its name), in the last 60 chat messages: { saved }. */
function latestSave(actor, spell) {
  const msgs = game.messages.contents.slice(-60).reverse();
  for (const m of msgs) {
    const f = m.flags?.[SYS];
    if (f?.kind !== "save" || f.actorUuid !== actor.uuid) continue;
    if (!spell || !f.source || String(f.source).toLowerCase() !== String(spell).toLowerCase()) continue;
    const o = outcomeFor((f.total ?? 0) + (f.luckBurned ?? 0), f.natural, f.target, "save", !!f.autoFail);
    if (!o) return null; // no DC on that save: can't tell
    return { saved: o === "success" || o === "nat20" };
  }
  return null;
}

/**
 * The saves rolled against a spell since its card was posted, latest per creature (C42, 6 Dec: Hold Person's Held went
 * on a PC while the creature that failed was someone else): { failed: [uuid], saved: [uuid] }. Pure apart from the read.
 */
export function savesSince(spell, since = 0, messages = game.messages.contents) {
  const seen = new Map();
  for (const m of [...messages].slice(-120).reverse()) {
    // The server's time, not the posting computer's clock (players' clocks differ).
    if (postedAt(m) < since) continue;
    const f = m.flags?.[SYS];
    if (f?.kind !== "save" || !f.actorUuid || seen.has(f.actorUuid)) continue;
    if (!spell || String(f.source ?? "").toLowerCase() !== String(spell).toLowerCase()) continue;
    const o = outcomeFor((f.total ?? 0) + (f.luckBurned ?? 0), f.natural, f.target, "save", !!f.autoFail);
    if (!o) continue;
    seen.set(f.actorUuid, o === "success" || o === "nat20");
  }
  const failed = [], saved = [];
  for (const [uuid, ok] of seen) (ok ? saved : failed).push(uuid);
  return { failed, saved };
}

/** When a message was posted, by the server's clock where it's known. */
export const postedAt = m => Number(m?._stats?.createdTime ?? m?.timestamp ?? 0) || 0;

/** Who rolled a damage card, and with what. */
function sourceOf(message) {
  const f = message.flags?.[SYS] ?? {};
  const actor = ChatMessage.getSpeakerActor(message.speaker);
  // The speaker's name as shown (an unknown monster's token name), and the card it came from (no repeats, R-F80).
  return { source: message.speaker?.alias || actor?.name || message.author?.name || "", what: f.what ?? "", speaker: message.speaker,
    whisper: message.whisper?.length ? [...message.whisper] : null, blind: !!message.blind, from: message.id };
}

/* -------------------------------------------- */
/*  Card buttons                                */
/* -------------------------------------------- */

/**
 * The GM's hide toggle on every card (R-F67, K381 "Everyone, GM can hide"): an eye in the card's header whispers it to
 * the GM, or shows it to everyone again.
 */
function hideToggle(message, html) {
  if (!game.user?.isGM) return;
  const head = html.querySelector(".arn-card .arn-card-title");
  if (!head || head.querySelector(".arn-card-hide")) return;
  // Hidden: whispered to GMs only. A card whispered to a player (an out-of-turn prompt) isn't the GM's to toggle.
  const gmIds = new Set(game.users.filter(u => u.isGM).map(u => u.id));
  const w = message.whisper ?? [];
  if (w.length && !w.every(id => gmIds.has(id))) return;
  const hidden = w.length > 0;
  const b = document.createElement("a");
  b.className = "arn-card-hide";
  b.dataset.tooltip = hidden ? "Only the GM sees this: show it to everyone" : "Hide this card from the players";
  b.innerHTML = `<i class="fa-solid ${hidden ? "fa-eye-slash" : "fa-eye"}" inert></i>`;
  b.addEventListener("click", ev => {
    ev.preventDefault();
    ev.stopPropagation();
    const gms = ChatMessage.getWhisperRecipients("GM").map(u => u.id);
    message.update({ whisper: hidden ? [] : gms, [`flags.${SYS}.hiddenByGM`]: !hidden }).catch(err => ui.notifications.error(err.message));
  });
  head.append(b);
}

function onRender(message, html) {
  const flags = message.flags?.[SYS] ?? {};
  hideToggle(message, html);
  const on = (sel, fn) => html.querySelectorAll(sel).forEach(el => el.addEventListener("click", ev => {
    ev.preventDefault();
    if (el.dataset.busy) return;
    el.dataset.busy = "1";
    Promise.resolve().then(() => fn(ev, el)).catch(err => { console.error("Arneyan |", err); ui.notifications.error(err.message); }).finally(() => { delete el.dataset.busy; });
  }));

  // Who a damage button goes to (TAC playtest, 6 Dec): the attack's hits, named on the button.
  if (Array.isArray(flags.hits) && flags.hits.length) {
    const names = flags.hits.map(h => h.name).join(", ");
    html.querySelectorAll(".arn-apply-dmg").forEach(el => { if (Number(el.dataset.mult) > 0) el.dataset.tooltip = `Goes to ${names}, whom the attack hit. Alt-click: your selection or targets.`; });
  }

  on(".arn-burn", () => burnLuck(message));
  on(".arn-second-die", (ev, btn) => {
    const dir = Number(btn.dataset.dir) || 1;
    if (message.canUserModify(game.user, "update")) return secondDie(message, dir);
    // A card the GM's client rolled for the player's creature (resisting a grapple): the GM's client rolls it.
    if (!game.users.activeGM) return ui.notifications.warn("No GM is connected to roll the second die.");
    game.socket.emit(`system.${SYS}`, { action: "secondDieCard", messageId: message.id, dir });
  });
  // Only the roller and the GM see the Advantage and Disadvantage buttons.
  {
    const roller = ChatMessage.getSpeakerActor(message.speaker);
    const may = game.user.isGM || !!roller?.isOwner || (message.isAuthor && message.canUserModify(game.user, "update"));
    html.querySelectorAll(".arn-second").forEach(b => { b.hidden = !may || !!flags.secondDie; });
  }

  on(".arn-damage", async (ev, btn) => {
    const actor = flags.actorUuid ? await fromUuid(flags.actorUuid) : ChatMessage.getSpeakerActor(message.speaker);
    const item = actor?.items.get(flags.itemId);
    if (!item) return ui.notifications.warn("That weapon is no longer on the sheet.");
    if (!actor.isOwner) return ui.notifications.warn(`Only ${actor.name}'s owner can roll its damage.`);
    const crit = btn.dataset.crit !== undefined ? btn.dataset.crit === "1" : !!(flags.crit || flags.natural === 20);
    // Several targets: the damage goes to the ones this attack hit (PF2e style).
    let hits = null, misses = [];
    if ((flags.targets ?? []).length >= 1) {
      const total = (flags.total ?? 0) + (flags.luckBurned ?? 0);
      const res = flags.targets.map(t => ({ name: t.name, uuid: t.uuid, hit: !["failure", "nat1"].includes(outcomeFor(total, flags.natural, t.ac, "attack")) })); // no AC to test: counts as a hit
      hits = res.filter(r => r.hit).map(({ name, uuid }) => ({ name, uuid }));
      misses = res.filter(r => !r.hit).map(({ name, uuid }) => ({ name, uuid }));
    }
    return actor.rollDamage(item, { crit, ammo: flags.ammoName ?? "", hits, misses, offhand: !!flags.offhand, bonus: flags.featureBonus ?? null, dice: flags.weaponDice ?? "", powerAttack: powerAttackFrom(message, { item }) });
  });

  // Smite on the first hit of the encounter (books v0.10.38, K44 S4): the Paladin's Channel, spent now.
  on(".arn-smite", async (ev, btn) => {
    const actor = flags.actorUuid ? await fromUuid(flags.actorUuid) : ChatMessage.getSpeakerActor(message.speaker);
    const item = actor?.items.get(btn.dataset.itemId);
    if (!item) return ui.notifications.warn("That feature is no longer on the sheet.");
    if (!actor.isOwner) return ui.notifications.warn(`Only ${actor.name}'s owner can Smite.`);
    // Only while it is still the first Smite of the running encounter (not a second click, an older card or last fight's).
    if (actor.firstSmite?.()?.item?.id !== item.id) return ui.notifications.info(`${actor.name} has already Smitten this encounter (or has no use left): Smite again from ${item.name} on the sheet.`);
    const act = item.availableActivities.find(a => a.name === "Smite");
    if (!act) return ui.notifications.warn(`${item.name} has no Smite.`);
    return item._useActivity(act, ev);
  });

  // Rage ending at the end of a turn with no attack and no damage taken (turns.mjs, R-F50): switched off on a click.
  on(".arn-rage-end", async (ev, btn) => {
    const actor = await fromUuid(btn.dataset.actorUuid).catch(() => null);
    const item = actor?.items?.get(btn.dataset.itemId);
    if (!item) return ui.notifications.warn("That Rage is no longer on the sheet.");
    if (!actor.isOwner) return ui.notifications.warn(`Only ${actor.name}'s owner can end the rage.`);
    if (!item.system.active) return ui.notifications.info(`${actor.name} isn't raging.`);
    await item.update({ "system.active": false });
    btn.disabled = true;
    return ChatMessage.create({ speaker: ChatMessage.getSpeaker({ actor }), content: `<div class="arn-card"><header class="arn-card-title"><img src="${item.img}" alt=""> <span>${foundry.utils.escapeHTML(item.name)}</span></header><p>The rage ends.</p></div>` });
  });

  // A damage roll that should have been a critical, or that needs its conditional extra damage: roll it again.
  const reroll = async opts => {
    const item = flags.itemUuid ? await fromUuid(flags.itemUuid).catch(() => null) : null;
    const actor = item?.actor;
    if (!item || !actor) return ui.notifications.warn("That weapon is no longer on the sheet.");
    if (!actor.isOwner) return ui.notifications.warn(`Only ${actor.name}'s owner can roll its damage.`);
    return actor.rollDamage(item, opts);
  };
  on(".arn-recrit", () => reroll({ crit: true, include: flags.include ?? [], ammo: flags.ammo ?? "", hits: flags.hits ?? null, misses: flags.misses ?? [], offhand: !!flags.offhand, bonus: flags.featureBonus ?? null, dice: flags.weaponDice ?? "", powerAttack: flags.powerAttack ?? null }));
  on(".arn-reroll-with", (ev, btn) => reroll({ crit: !!flags.crit, include: [...(flags.include ?? []), btn.dataset.key], ammo: flags.ammo ?? "", hits: flags.hits ?? null, misses: flags.misses ?? [], offhand: !!flags.offhand, bonus: flags.featureBonus ?? null, dice: flags.weaponDice ?? "", powerAttack: flags.powerAttack ?? null }));

  // Touch spells (touch.mjs): the attack, then its damage or effects on the ones it hit.
  on(".arn-touch-attack", async (ev, btn) => {
    const item = await fromUuid(btn.dataset.itemUuid);
    if (!item?.actor) return ui.notifications.warn("That spell is no longer on the sheet.");
    if (!item.actor.isOwner) return ui.notifications.warn(`Only ${item.actor.name}'s owner can make its attack.`);
    return item.actor.rollSpellAttack(item, ev, { cl: Number(btn.dataset.cl) || 1 });
  });
  const touchHits = () => {
    if (!(flags.targets ?? []).length) return { hits: null, misses: [] };
    const total = (flags.total ?? 0) + (flags.luckBurned ?? 0);
    const res = flags.targets.map(t => ({ name: t.name, uuid: t.uuid, hit: !["failure", "nat1"].includes(outcomeFor(total, flags.natural, t.ac, "attack")) }));
    return { hits: res.filter(r => r.hit).map(({ name, uuid }) => ({ name, uuid })), misses: res.filter(r => !r.hit).map(({ name, uuid }) => ({ name, uuid })) };
  };
  on(".arn-touch-damage", async (ev, btn) => {
    const item = flags.touchSpell ? await fromUuid(flags.touchSpell) : null;
    if (!item) return ui.notifications.warn("That spell is no longer on the sheet.");
    if (!item.actor?.isOwner) return ui.notifications.warn(`Only ${item.actor?.name ?? "its caster"}'s owner can roll its damage.`);
    const { hits, misses } = touchHits();
    return item.rollItemDamage({ hits, misses, crit: !!(flags.crit || flags.natural === 20), as: btn.dataset.as ?? "" });
  });
  on(".arn-touch-effect", async (ev, btn) => {
    const item = flags.touchSpell ? await fromUuid(flags.touchSpell) : null;
    if (!item) return ui.notifications.warn("That spell is no longer on the sheet.");
    const { hits } = touchHits();
    const actors = hits ? (await Promise.all(hits.map(h => fromUuid(h.uuid).catch(() => null)))).filter(a => a && creature(a)) : targetedThenSelected(message);
    if (!actors.length) return ui.notifications.info("The touch missed: no effect.");
    return applyItemEffect(item, Number(btn.dataset.index), Number(flags.cl) || 1, actors);
  });

  on(".arn-item-damage", async (ev, btn) => {
    const item = await fromUuid(btn.dataset.itemUuid);
    if (!item) return ui.notifications.warn("That item is no longer on the sheet.");
    return item.rollItemDamage({ disrupt: btn.dataset.disrupt ?? "" });
  });

  on(".arn-apply-dmg", async (ev, btn) => {
    const box = btn.closest(".arn-apply");
    const total = Number(box?.dataset.total ?? flags.total ?? 0);
    const mult = Number(btn.dataset.mult);
    // From an attack on several targets: damage goes to the ones it hit; healing and Alt-click use your targets.
    let actors;
    if (Array.isArray(flags.hits) && mult > 0 && !ev.altKey) {
      actors = (await Promise.all(flags.hits.map(h => fromUuid(h.uuid).catch(() => null)))).filter(a => a && creature(a));
      if (!actors.length) return ui.notifications.info("That attack hit nobody. (Alt-click Apply to use your targets anyway.)");
    } else {
      actors = targetedThenSelected(message);
      if (!(await okToHurtOwn(actors, mult))) return;
    }
    // A spell that only harms one kind of creature (Disrupt Undead) leaves the others out.
    if (flags.spell && mult > 0) {
      actors = spellTargets(flags.spell, actors);
      if (!actors.length) return;
    }
    // Non-lethal: the button says, else the card's default (unarmed strikes).
    const subdual = mult > 0 && (btn.dataset.subdual !== undefined ? btn.dataset.subdual === "1" : !!flags.subdual);
    return applyDamageTo(actors, total, { type: box?.dataset.type ?? "", mult, temp: !!btn.dataset.temp, weapon: box?.dataset.weapon ?? "",
      parts: mult > 0 && flags.split?.length > 1 ? flags.split : null, spell: flags.spell ?? "", disrupt: flags.disrupt || false, subdual }, sourceOf(message));
  });

  // Apply by saves: full damage to those who failed this spell's save, half (or none) to those who saved.
  // Monsters' saves are often whispered to the GM, so a player's click is worked out on the GM's client.
  on(".arn-apply-saves", async () => {
    const actors = targetedThenSelected(message);
    if (!actors.length) return ui.notifications.warn("Target the creatures that rolled their saves (or select them).");
    if (!game.user.isGM && actors.some(a => !a.isOwner)) {
      if (message.author?.id !== game.user.id) return ui.notifications.warn("Only whoever rolled this damage (or the GM) can apply it to creatures they don't own.");
      if (!gmOnline()) return;
      game.socket.emit(SOCKET, { action: "applySaves", messageId: message.id, actorUuids: actors.map(a => a.uuid) });
      return ui.notifications.info("The GM's client applies it by the saves.");
    }
    return applyBySaves(message, actors, game.user);
  });

  // Undo: put the HP back as it was before this report's damage or healing.
  if (flags.undo?.length) {
    const may = game.user.isGM || flags.appliedBy === game.user.id;
    html.querySelectorAll(".arn-undo").forEach(b => { b.hidden = !may || !!flags.undone; });
  }
  on(".arn-undo", async (ev, btn) => {
    if (flags.undone) return;
    // Every card from the same click (failed and saved, yours and the GM's), not undone yet.
    const cards = flags.undoGroup ? game.messages.contents.filter(m => m.flags?.[SYS]?.undoGroup === flags.undoGroup && !m.flags[SYS].undone) : [message];
    if (!cards.includes(message)) cards.push(message);
    if (await undoReports(cards)) btn.hidden = true;
  });

  // Divine Favour, Strained: the servant's check before Turn Undead or a highest-level spell (books v0.10.19, R6).
  on(".arn-favour-check", async (ev, btn) => {
    const actor = await fromUuid(btn.dataset.actorUuid ?? "");
    if (!actor?.rollAbility) return;
    if (!actor.isOwner) return ui.notifications.warn(`Only ${actor.name}'s owner or the GM rolls this.`);
    await actor.rollAbility(btn.dataset.ability || "wis", ev, { dc: 12, title: `Divine Favour (Strained): ${btn.dataset.source ?? ""}`.replace(/:\s*$/, ""), footer: "On a failure the use or slot is spent and nothing happens." });
  });

  on(".arn-save-btn", async (ev, btn) => {
    const dc = btn.dataset.dc ? Number(btn.dataset.dc) : null;
    const concentration = !!btn.dataset.concentration;
    const picked = btn.dataset.actorUuid ? [await fromUuid(btn.dataset.actorUuid)].filter(Boolean) : saveRollers();
    if (!picked.length) return ui.notifications.warn("Target the creatures that should roll (or select them, or assign your character).");
    // Creatures the spell can't work on don't roll (Hold Animal and a goblin).
    const actors = btn.dataset.spell ? spellTargets(btn.dataset.source, picked) : picked;
    if (!actors.length) return;
    // A once-an-encounter Disadvantage (Signature Style) is spent by the button that uses it.
    if (btn.dataset.edgeFlag && btn.dataset.edgeActor) {
      const by = await fromUuid(btn.dataset.edgeActor).catch(() => null);
      const E = await import("./edges.mjs");
      // Already used this encounter (another card, or a second click): not again.
      if (by?.getFlag?.(SYS, btn.dataset.edgeFlag) === E.fightKey()) return ui.notifications.warn(`${btn.dataset.dis}: already used.`);
      if (!by?.isOwner) return ui.notifications.warn(`Only ${by?.name ?? "its"} owner can use ${btn.dataset.dis}.`);
      await E.spendEdge(by, btn.dataset.edgeFlag);
    }
    // data-dis: the creature that forced the save gives it Disadvantage (Poisoner's Edge, Marked for Death), naming why.
    await rollSavesFor(actors, { save: btn.dataset.save, dc, concentration, disrupted: btn.dataset.disrupted || false, source: btn.dataset.source ?? "", event: ev, dis: btn.dataset.dis ?? "" });
  });

  on(".arn-apply-effect", async (ev, btn) => {
    const item = await fromUuid(btn.dataset.itemUuid);
    if (!item) return ui.notifications.warn("That spell or ability is no longer on the sheet.");
    // A spell with a save: its effect goes to the creatures that failed it since this card (Alt-click: your targets).
    const to = ev.altKey ? { actors: targetedThenSelected(message) } : effectGoes(item, message);
    if (to.none) return ui.notifications.info(`Everyone who rolled saved against ${item.name}: no effect. (Alt-click to apply it anyway.)`);
    if (to.saved) ui.notifications.info(`${to.saved} saved against ${item.name}: left out.`);
    return applyItemEffect(item, Number(btn.dataset.index), Number(btn.dataset.cl) || 1, to.actors, { card: message.id });
  });

  on(".arn-end-conc", async (ev, btn) => {
    const actor = await fromUuid(btn.dataset.actorUuid);
    if (!actor?.isOwner) return;
    await endConcentration(actor);
    ui.notifications.info(`${actor.name} stops concentrating.`);
  });

  // Only show "end concentration" on a failed concentration save.
  if (flags.concentration) {
    const failed = ["failure", "nat1", "autofail"].some(c => html.querySelector(`.arn-outcome.${c}`));
    html.querySelectorAll(".arn-end-conc").forEach(b => { b.hidden = !failed; });
  }
}

/* -------------------------------------------- */
/*  Goes to: who a card's buttons land on       */
/* -------------------------------------------- */

/**
 * Who an effect button takes: for a spell with a save, those who failed it since this card (nobody when all of them
 * saved); else your targets or selection. { actors, how, none, saved }. `messages`: the saves to count.
 */
function effectGoes(item, message, { quiet = false, messages = undefined } = {}) {
  if (item?.system?.save) {
    const { failed, saved } = savesSince(item.cardName ?? item.name, postedAt(message), messages);
    const actors = failed.map(u => { try { return fromUuidSync(u); } catch { return null; } }).filter(a => a && creature(a));
    if (actors.length) return { actors, how: "failed the save", saved: saved.length };
    if (saved.length && !failed.length) return { actors: [], none: "everyone saved" };
  }
  return { actors: targetedThenSelected(message, { quiet }) };
}

/**
 * "Goes to: Goblin Boss", from who each kind of button would take now: [label, { names, how, none }] pairs. One line
 * when they all go the same way. Pure.
 */
export function goesText(kinds) {
  const one = x => (x.none ? `nobody (${x.none})` : x.names.length ? `${x.names.join(", ")}${x.how ? ` (${x.how})` : ""}` : "nobody yet (target a creature)");
  const parts = [];
  for (const [label, x] of kinds) { const t = one(x); if (!parts.some(p => p[0] === label && p[1] === t)) parts.push([label, t]); }
  if (!parts.length) return "";
  return parts.every(p => p[1] === parts[0][1]) ? `Goes to: ${parts[0][1]}` : parts.map(p => `${p[0]}: ${p[1]}`).join(" · ");
}

/** Which of a card's buttons act on whoever is targeted (not one with its own creature, or an attack's hits). */
function goesKinds(message, html) {
  const all = sel => [...html.querySelectorAll(sel)];
  const save = all(".arn-save-btn").filter(b => !b.dataset.actorUuid && !b.dataset.concentration);
  return { touch: all(".arn-touch-attack").length > 0, save: save.length ? { spell: save[0].dataset.spell ? save[0].dataset.source ?? "" : "" } : null,
    damage: !Array.isArray(message.flags?.[SYS]?.hits) && all(".arn-apply-dmg, .arn-apply-saves").length > 0,
    effects: [...new Set(all(".arn-apply-effect").map(b => b.dataset.itemUuid ?? ""))], scroll: all(".arn-scroll-effect").length > 0 };
}

function goesNow(message, kinds) {
  const targeted = (game.user.targets?.size ?? 0) > 0;
  const chosen = new Set([...(game.user.targets ?? [])].map(t => t.actor?.uuid));
  const who = (list, spell = "", own = "your selected token") => {
    const ok = spell ? spellTargets(spell, list, { notify: false }) : list;
    return { names: ok.map(a => nameForMe(a)), none: list.length && !ok.length ? "the spell can't affect them" : "", how: targeted && ok.every(a => chosen.has(a.uuid)) ? "" : own };
  };
  const out = [];
  const picked = () => targetedThenSelected(message, { quiet: true });
  if (kinds.touch) out.push(["Attack", { names: [...(game.user.targets ?? [])].filter(t => t.actor).map(t => nameForMe(t.actor)), how: "" }]);
  if (kinds.save) out.push(["Save", who(saveRollers(), kinds.save.spell, targeted || (canvas?.tokens?.controlled ?? []).length ? undefined : "your character")]);
  if (kinds.damage) out.push(["Damage", who(picked(), message.flags?.[SYS]?.spell ?? "")]);
  if (kinds.scroll) out.push(["Apply", who(picked())]);
  for (const uuid of kinds.effects) {
    let item = null;
    try { item = fromUuidSync(uuid); } catch { item = null; }
    const spell = item?.type === "spell" ? item.name : "";
    // Saves the GM keeps to themselves aren't given away here: a player's line then names nobody.
    const mine = game.user.isGM ? undefined : game.messages.contents.filter(m => m.isContentVisible !== false && !m.blind);
    if (mine && item?.system?.save) {
      const a = savesSince(item.cardName ?? item.name, postedAt(message)), b = savesSince(item.cardName ?? item.name, postedAt(message), mine);
      if (JSON.stringify(a) !== JSON.stringify(b)) { out.push(["Apply", { names: ["whoever failed the save"], how: "" }]); continue; }
    }
    const to = effectGoes(item, message, { quiet: true, messages: mine });
    out.push(["Apply", to.none ? { names: [], none: to.none } : to.how ? { ...who(to.actors, spell), how: to.how } : who(to.actors, spell)]);
  }
  return goesText(out);
}

/** The line itself, for whoever would press the buttons (the GM, the card's author or its creature's owner), or null. */
function goesLine(message, html) {
  if (!mayUndoCard(message)) return null;
  const kinds = goesKinds(message, html);
  if (!kinds.touch && !kinds.effects.length && !kinds.scroll && !kinds.damage && !kinds.save) return null;
  const el = document.createElement("span");
  el.className = "arn-goes";
  el._arnGoes = () => { const t = goesNow(message, kinds); if (el.textContent !== t) el.textContent = t; };
  el._arnGoes();
  return el;
}

/** Your targets or selection changed, or a save came in: the lines follow (once for several changes together). */
let goesTimer = null;
function refreshGoes() {
  if (goesTimer) return;
  goesTimer = setTimeout(() => {
    goesTimer = null;
    document.querySelectorAll(".arn-goes").forEach(el => { try { el._arnGoes?.(); } catch { /* a card whose item is gone */ } });
  }, 80);
}

/** The foot of every use card, after everything else has put its buttons on it (registered last). */
export function registerUseFoot() {
  Hooks.on("renderChatMessageHTML", (message, html) => {
    // Older cards: Foundry drops the "hidden" that kept an unused "+0 Luck burned" out of sight.
    html.querySelectorAll?.(".arn-luck-burned").forEach(e => { if (/^\+0 /.test(e.textContent.trim())) e.textContent = ""; });
    try { useFoot(message, html, { goes: goesLine(message, html) }); } catch (err) { console.warn("Arneyan | use card", err); }
  });
  Hooks.on("targetToken", user => { if (user?.id === game.user.id) refreshGoes(); });
  Hooks.on("controlToken", refreshGoes);
  Hooks.on("canvasReady", refreshGoes);
  for (const h of ["createChatMessage", "updateChatMessage"]) Hooks.on(h, m => { if (m.flags?.[SYS]?.kind === "save") refreshGoes(); });
}

/* -------------------------------------------- */
/*  Right-click menu on chat rolls              */
/* -------------------------------------------- */

function contextOptions(app, options) {
  const msgOf = li => game.messages.get((li?.dataset ?? li?.[0]?.dataset)?.messageId);
  const canApply = li => {
    const m = msgOf(li);
    return !!m && (m.rolls?.length > 0) && ["damage", "healing"].includes(m.flags?.[SYS]?.kind);
  };
  const apply = (mult, subdual) => async li => {
    const m = msgOf(li);
    const f = m.flags[SYS];
    const who = targetedThenSelected(m);
    if (!(await okToHurtOwn(who, mult))) return;
    applyDamageTo(who, f.total ?? m.rolls[0].total, { type: f.damageType ?? "", mult, weapon: f.weapon ?? "",
      parts: mult > 0 && f.split?.length > 1 ? f.split : null, spell: f.spell ?? "", disrupt: f.disrupt || false, subdual: mult > 0 && (subdual ?? !!f.subdual) }, sourceOf(m));
  };
  const add = (name, icon, mult, subdual) => options.push({ name, label: name, icon: `<i class="fa-solid ${icon}"></i>`, condition: canApply, callback: apply(mult, subdual) });
  add("Apply damage", "fa-burst", 1);
  add("Apply as non-lethal", "fa-hand-fist", 1, true);
  add("Apply half damage", "fa-shield-halved", 0.5);
  add("Apply double damage", "fa-angles-up", 2);
  add("Apply as healing", "fa-heart", -1);
}

/* -------------------------------------------- */
/*  Inline links in text                        */
/* -------------------------------------------- */

function link(cls, data, iconCls, text) {
  const a = document.createElement("a");
  a.classList.add("arn-inline", cls);
  for (const [k, v] of Object.entries(data)) a.dataset[k] = v;
  const i = document.createElement("i");
  i.className = `fa-solid ${iconCls}`;
  a.append(i, ` ${text}`);
  return a;
}

/** The ability keys by the names features use ("using Charisma"). */
const ABILITY_BY_NAME = { strength: "str", dexterity: "dex", constitution: "con", intelligence: "int", wisdom: "wis", charisma: "cha" };

/**
 * K333: the number behind "your Class Save DC" in a character's feature text. `using`: the words after it ("Strength
 * or Dexterity", "Charisma"), which pick the attribute. Null for a creature with no Class Save DC. Pure, for tests.
 */
export function classDCNumber(actor, using = "", item = null) {
  const s = actor?.system;
  if (!s?.classDC) return null;
  const u = String(using ?? "").toLowerCase().replace(/^your\s+/, "");
  if (/strength or dexterity|dexterity or strength/.test(u)) return s.martialDC ?? s.classDC;
  // Codex: a manoeuvre or martial feat that forces a save uses Strength or Dexterity, whichever is higher (Called
  // Shot, Shove), as the save buttons do.
  if (!u && (item?.system?.kind === "action" || (item?.type === "feat" && /martial/i.test(item?.system?.path ?? "")))) return s.martialDC ?? s.classDC;
  const key = ABILITY_BY_NAME[u.trim()];
  const mod = key ? s.abilities?.[key]?.mod : undefined;
  if (mod === undefined || s.martialDC === undefined) return s.classDC;
  return s.martialDC - Math.max(s.abilities.str?.mod ?? 0, s.abilities.dex?.mod ?? 0) + mod;
}

/** The actor a description belongs to: the item's owner, or the actor itself. */
const ownerOf = doc => (doc?.documentName === "Actor" ? doc : doc?.actor ?? doc?.parent ?? null);
const itemOf = doc => (doc?.documentName === "Item" ? doc : null);

function registerEnrichers() {
  // @Check[ref|dc:14]{Reflex save}  or  @Check[str|dc:15] for an attribute check.
  CONFIG.TextEditor.enrichers.push({
    pattern: /@Check\[(\w+)(?:\|dc:(\d+))?\](?:\{([^}]+)\})?/g,
    enricher: async match => {
      const [, what, dc, label] = match;
      const key = what.toLowerCase();
      const isSave = key in ARNEYAN.saves;
      const name = isSave ? `${ARNEYAN.saves[key].label} save` : `${ARNEYAN.abilities[key] ?? key} check`;
      return link("arn-inline-check", { check: key, dc: dc ?? "", save: isSave ? "1" : "" }, "fa-dice-d20", label ?? `${name}${dc ? ` DC ${dc}` : ""}`);
    }
  });
  // @Damage[2d6 fire]{label}
  CONFIG.TextEditor.enrichers.push({
    pattern: /@Damage\[([^\]\s]+)(?:\s+(\w+))?\](?:\{([^}]+)\})?/g,
    enricher: async match => {
      const [, formula, type, label] = match;
      return link("arn-inline-damage", { formula, type: type ?? "" }, type === "healing" ? "fa-heart" : "fa-burst", label ?? `${formula}${type ? ` ${type}` : ""}`);
    }
  });
  // @Condition[prone]{label}: click to put it on targeted or selected tokens.
  CONFIG.TextEditor.enrichers.push({
    // @Condition[poisoned|1]: with its number (a venom's Poisoned deals 1d6 at the start of each turn).
    pattern: /@Condition\[(\w+)(?:\|(\d+))?\](?:\{([^}]+)\})?/g,
    enricher: async match => {
      const [, id, value, label] = match;
      const c = ARNEYAN.conditions[id.toLowerCase()];
      if (!c) return null;
      const a = link("arn-inline-condition", { condition: id.toLowerCase(), ...(value ? { value } : {}) }, "fa-circle-exclamation", label ?? c.name);
      a.dataset.tooltip = c.text;
      return a;
    }
  });
}

/** K333's enricher, registered last (after @Check, @Damage, @Condition, @PHB and @MT, whose labels may hold the words). */
export function registerClassDCEnricher() {
  // K333: "your Class Save DC" in a character's feature text shows its number ("Class Save DC (14)"). The words after
  // it that pick the attribute ("using Strength or Dexterity, whichever is higher", "using Charisma") stay as written.
  CONFIG.TextEditor.enrichers.push({
    pattern: /Class Save DC(?! ?\(\d)((?:,| \(|) ?using (?:your )?([A-Z][a-z]+(?: or [A-Z][a-z]+)?))?/g,
    enricher: async (match, options) => {
      const n = classDCNumber(ownerOf(options?.relativeTo), match[2] ?? "", itemOf(options?.relativeTo));
      if (n === null || n === undefined) return null;
      const span = document.createElement("span");
      span.className = "arn-class-dc";
      span.dataset.tooltip = "Your Class Save DC for this";
      span.append(`Class Save DC (${n})${match[1] ?? ""}`);
      return span;
    }
  });
}

/**
 * The number behind "Ancestry Save DC, Strength" in a character's ancestry trait (Character Creation: 10 + half the
 * character level, minimum 1, + the attribute's modifier). Null for a creature that isn't a character. Pure, for tests.
 */
export function ancestryDCNumber(actor, attribute = "") {
  if (actor?.type !== "character") return null;
  const key = ABILITY_BY_NAME[String(attribute ?? "").trim().toLowerCase()] ?? "con";
  const dcs = actor.getRollData?.()?.ancDC;
  return dcs?.[key] ?? null;
}

/** "Ancestry Save DC, Constitution" in a character's trait text shows its number: "Ancestry Save DC (13), Constitution". */
export function registerAncestryDCEnricher() {
  CONFIG.TextEditor.enrichers.push({
    pattern: /Ancestry Save DC(?! ?\(\d)(,\s*(Strength|Dexterity|Constitution|Intelligence|Wisdom|Charisma))?/g,
    enricher: async (match, options) => {
      const n = ancestryDCNumber(ownerOf(options?.relativeTo), match[2] ?? "");
      if (n === null || n === undefined) return null;
      const span = document.createElement("span");
      span.className = "arn-class-dc";
      span.dataset.tooltip = "Your Ancestry Save DC: 10 + half your level + the attribute's modifier";
      span.append(`Ancestry Save DC (${n})${match[1] ?? ""}`);
      return span;
    }
  });
}

function onBodyClick(event) {
  const el = event.target.closest?.(".arn-inline");
  if (!el) return;
  event.preventDefault();
  if (el.classList.contains("arn-inline-check")) {
    const actors = saveRollers();
    if (!actors.length) return ui.notifications.warn("Target or select a token (or assign your character) to roll.");
    const dc = el.dataset.dc ? Number(el.dataset.dc) : null;
    rollSavesFor(actors, { save: el.dataset.save ? el.dataset.check : "", check: el.dataset.save ? "" : el.dataset.check, dc, event });
  } else if (el.classList.contains("arn-inline-damage")) {
    const speaker = canvas?.tokens?.controlled?.[0]?.actor ?? game.user.character ?? null;
    damageRoll({ actor: speaker, title: el.textContent.trim(), formula: el.dataset.formula, damageType: el.dataset.type, spell: el.dataset.spell ?? "" });
  } else if (el.classList.contains("arn-inline-condition")) {
    // Ctrl-click (Cmd on a Mac): the selected tokens, whatever is targeted (R-F80).
    const actors = event.ctrlKey || event.metaKey ? selectedThenTargeted() : targetedThenSelected();
    if (!actors.length) return ui.notifications.warn("Target or select the tokens first.");
    putCondition(actors, el.dataset.condition, Number(el.dataset.value) || 0).catch(err => console.warn("Arneyan | condition", err));
  }
}

/* -------------------------------------------- */
/*  Turn start reminders (Burning)              */
/* -------------------------------------------- */

async function onTurnChange(combat, changed, options = {}) {
  if (!isActiveGM()) return;
  if (!("turn" in changed) && !("round" in changed)) return;
  // The turn this change started (later awaits must not pick up a turn the tracker has moved on to since).
  const current = combat.combatant;
  const round = combat.round;
  // A solo's second turn passed over for a villain action (solo.mjs) wasn't a turn: nothing ticks, no reminder.
  const skipped = c => !!c && !!c.flags?.[SYS]?.soloOf && !!c.actor && skippedFor(c.actor, combat, c === current ? round : combat.previous?.round);
  // The creature whose turn just ended: its numbered conditions go down one (Slowed 2 to Slowed 1, then gone).
  const prevId = combat.previous?.combatantId;
  const prev = prevId ? combat.combatants.get(prevId) : null;
  if (options.direction !== -1 && prev && prevId !== current?.id && !skipped(prev)) await tickCounters(prev.actor).catch(err => console.warn("Arneyan | counters", err));
  await expireEffects(combat);
  const actor = current?.actor;
  if (!actor || skipped(current)) return;
  // Bleeding out: a dying character loses 1 HP at the start of its turn until stabilised.
  // Only when the turn moves on, not when the GM steps back.
  if (options.direction !== -1 && actor.type === "character" && actor.system.attributes?.state === "dying") {
    const hp = actor.system.attributes.hp.value - 1;
    await actor.update({ "system.attributes.hp.value": hp });
    const dead = hp <= actor.system.attributes.deathAt;
    ChatMessage.create({
      speaker: ChatMessage.getSpeaker({ actor }),
      content: `<div class="arn-card"><header class="arn-card-title"><i class="fa-solid fa-droplet"></i> <span>${esc(actor.name)} is bleeding out</span></header>
        <p>${dead ? `${esc(actor.name)} dies.` : `HP ${hp}; death at ${actor.system.attributes.deathAt}. An ally can spend an action on a Wisdom check (DC 10) to stabilise them.${actor.getFlag?.("arneyan", "lastChance") ? " They have had their Last Chance this time." : " They can also burn 1 Luck for Last Chance (once while dying)."}`}</p></div>`
    });
  }
  const st = statusesOf(actor);
  // A solo takes ongoing damage once a round, at the start of its first turn (M&T v0.10.41, Once a round).
  const secondTurn = !!current?.flags?.[SYS]?.soloOf;
  for (const id of Object.keys(ARNEYAN.conditions)) {
    if (!st.has(id) || secondTurn) continue;
    const d = turnDamageFor(actor, id);
    if (!d || options.direction === -1) continue;
    ChatMessage.create({
      speaker: ChatMessage.getSpeaker({ actor }),
      content: `<div class="arn-card"><header class="arn-card-title">${esc(actor.name)}: ${esc(d.label)}</header>
        <button type="button" class="arn-inline arn-inline-damage" data-formula="${d.formula}" data-type="${d.type}"><i class="fa-solid fa-${d.type === "poison" ? "skull-crossbones" : d.type === "fire" ? "fire" : "droplet"}"></i> ${d.formula}${d.type ? ` ${d.type}` : ""} damage</button>${d.note ? `<p class="arn-card-meta">${esc(d.note)}</p>` : ""}</div>`
    });
  }
  // The reminder card comes last, after the expired effects are gone and the bleeding and burning cards.
  if (options.direction !== -1) await regenerate(combat, current, round).catch(err => console.warn("Arneyan | regeneration", err));
  if (options.direction !== -1) await turnReminder(combat, current).catch(err => console.warn("Arneyan | reminder", err));
  // A creature held by an Iron Ox Wrestler takes its damage at the start of its turn (monk.mjs).
  if (options.direction !== -1) await (await import("./monk.mjs")).liftAndThrowTurn(combat, current).catch(err => console.warn("Arneyan | Lift and Throw", err));
}

/* -------------------------------------------- */
/*  Registration                                */
/* -------------------------------------------- */

export function registerChat() {
  registerEnrichers();
  // After every init hook has added its enrichers (the @PHB and @MT links are added in the system's own init).
  Hooks.once("setup", registerClassDCEnricher);
  Hooks.once("setup", registerAncestryDCEnricher);
  Hooks.on("renderChatMessageHTML", onRender);
  Hooks.on("getChatMessageContextOptions", contextOptions);
  Hooks.on("updateCombat", onTurnChange);
  Hooks.on("deleteActiveEffect", effect => {
    if (effect.flags?.[SYS]?.concentration && isActiveGM()) onConcentrationDeleted(effect);
  });
  Hooks.once("ready", () => {
    game.socket.on(SOCKET, onSocket);
    document.body.addEventListener("click", onBodyClick);
  });
}

/** Conditions as token status effects. */
export function registerConditions() {
  CONFIG.statusEffects = Object.entries(ARNEYAN.conditions).map(([id, c]) => ({
    id, _id: `arneyan${id}`.padEnd(16, "0").slice(0, 16), name: c.name, img: conditionImg(id), description: `<p>${c.text}</p>`,
    hud: id !== "concentrating"
  }));
  CONFIG.specialStatusEffects.DEFEATED = "dead";
  CONFIG.specialStatusEffects.INVISIBLE = "invisible";
  CONFIG.specialStatusEffects.BLIND = "blinded";
}
