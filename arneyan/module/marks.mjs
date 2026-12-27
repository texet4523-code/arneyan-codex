/**
 * Marks: effects a character's feature puts on a foe that count for that character alone (Marked Prey, Challenged,
 * Studied, Hex Brand, a Hunter's quarry, a Dossier). The effects and their rules come from the features' `applies`
 * (build/effects/approved.json); this file adds what happens around them at the table:
 *
 * - On an attack card, for the attacker's player: Hex Brand (Warlock, Pact of the Blade: "as part of a hit, brand the
 *   creature") and Challenge (Knight: "as part of an attack, name one foe", the first attack of an encounter by
 *   default) as one-click buttons for the creature attacked. They spend the feature's use and put the mark on it.
 * - When a marked foe drops to 0 HP, the one who marked it gets a card: Hex Brand's healing (your Warlock level) and,
 *   with Hungering Brand, the brand moving on; Marked Prey's free new mark from Ranger 5th; Challenge passing on.
 * - A Hunter's Read the Quarry: marking a creature whispers its weakest save and its Resistances, immunities and
 *   vulnerabilities to the Ranger's player.
 *
 * - Eldritch Strike (Pact of the Blade): on a weapon hit against your Hex-Branded foe, once per round, a button that
 *   opens the signature blast (blast.mjs) through the blade.
 *
 * Nothing is rolled or applied without a click, except Read the Quarry's whisper (the book: "you learn").
 */
import { shownName } from "./names.mjs";
import { startReceipt, noteSpend, appendSpent, spentFlags, spendCard, costHtml } from "./usecard.mjs";
import { cardHit } from "./riders.mjs";
import { markedBy } from "./turns.mjs";
import { applyItemEffect } from "./chat.mjs";
import { combatFor } from "./fight.mjs";
import { featureLevel } from "./effects.mjs";
import { useBlast, blastItem } from "./blast.mjs";

const SYS = "arneyan";
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const features = actor => [...(actor?.items ?? [])].filter(i => ["ability", "feat"].includes(i.type));
const feature = (actor, name) => features(actor).find(i => i.name === name) ?? null;
const levelIn = (actor, cls) => Number([...(actor?.items ?? [])].find(i => i.type === "class" && i.name.startsWith(cls))?.system?.levels) || 0;
const isActiveGM = () => !!globalThis.game?.users?.activeGM?.isSelf;
const usable = item => !item?.usesCount || item.usesCount.value >= 1 || item.luckUseLeft > 0;

/** The index of an item's `applies` entry by its name ("Hex Brand", "Challenged"), or -1. */
export const appliesIndex = (item, name) => (item?.system?.applies ?? []).findIndex(e => (e.name || item.name) === name);

/** Has this attacker used its Challenge in the encounter it's fighting? (Its first attack Challenges by default.) */
function challengedThisFight(actor) {
  const c = combatFor(actor);
  return !!c && actor.getFlag?.(SYS, "challengedIn") === c.id;
}

/**
 * The mark buttons for an attack card: [{ key, label, text, item, mark, target }]. `hit`: the card hit `target`.
 * Pure apart from reading the actor and target, for tests.
 */
/** This round of the attacker's encounter, as a key ("" out of combat). */
function roundKey(actor) {
  const c = combatFor(actor);
  return c ? `${c.id}.${c.round}` : "";
}

export function markOptions(actor, target, { hit = false, weapon = false } = {}) {
  const out = [];
  if (actor?.type !== "character" || !target) return out;
  const brand = feature(actor, "Hex Brand");
  if (brand && hit && !markedBy(target, actor, "Hex Brand") && usable(brand)) {
    out.push({ key: "hex-brand", label: `Hex Brand ${shownName(target)}`, item: brand, mark: "Hex Brand", target,
      text: "As part of this hit, brand it for the encounter: your hits on it deal +1d6 necrotic and are critical on a 19 or 20, and you regain HP equal to your Warlock level when it drops." });
  }
  // Eldritch Strike (Pact of the Blade): once per round, a weapon hit on your Hex-Branded foe releases your signature
  // blast through the blade (1 Patron Favour, or free once per encounter from 9th). The foe must already be branded.
  const strike = feature(actor, "Eldritch Strike");
  if (strike && hit && weapon && markedBy(target, actor, "Hex Brand") && blastItem(actor)
    && !(roundKey(actor) && actor.getFlag?.(SYS, "strikeRound") === roundKey(actor))) {
    out.push({ key: "eldritch-strike", label: `Eldritch Strike ${shownName(target)}`, item: strike, target,
      text: "Release your signature blast through the blade: it takes the blast's damage with no save, and saves against its Mark as usual (once per round, 1 Patron Favour)." });
  }
  const ch = feature(actor, "Challenge");
  if (ch && !markedBy(target, actor, "Challenged") && usable(ch)) {
    const first = !challengedThisFight(actor);
    out.push({ key: "challenge", label: `Challenge ${shownName(target)}${first ? " (first attack: it does unless you choose another)" : ""}`, item: ch, mark: "Challenged", target,
      text: "As part of this attack: it makes a Will save against your Class Save DC or has Disadvantage on attacks against anyone but you for the encounter. Either way you have Advantage on your first attack each round against it." });
  }
  return out;
}

/** Use a mark button: spend the feature's use (or Luck), put the mark on the creature, and post what follows. */
async function useMark(actor, o) {
  if (o.key === "eldritch-strike") {
    const card = await useBlast(blastItem(actor), null, { strike: true, target: o.target });
    const now = roundKey(actor), was = actor.getFlag(SYS, "strikeRound") ?? null;
    if (card && now) {
      await actor.setFlag(SYS, "strikeRound", now).catch(() => null);
      await appendSpent(card, { t: "flag", uuid: actor.uuid, key: "strikeRound", was, now });
    }
    return !!card;
  }
  const idx = appliesIndex(o.item, o.mark);
  if (idx < 0) { ui.notifications.warn(`${o.item.name} has no ${o.mark} to put on.`); return false; }
  const receipt = startReceipt(o.item);
  const before = o.item.usesCount;
  if (!(await o.item._spendUses(1))) return false;
  const cost = o.item._costLine(before, before ? 1 : 0);
  const cl = featureLevel(actor, o.item);
  // The first Challenge of the fight is made (its Undo lets the next attack make it again).
  const fight = o.key === "challenge" && actor.isOwner ? combatFor(actor)?.id : null;
  if (fight) {
    const was = actor.getFlag(SYS, "challengedIn") ?? null;
    await actor.setFlag(SYS, "challengedIn", fight).catch(() => null);
    if (was !== fight) noteSpend(o.item, { t: "flag", uuid: actor.uuid, key: "challengedIn", was, now: fight });
  }
  // Its card first (R-F67): the cost, and Undo, which takes the mark off too.
  const card = o.key === "challenge" ? await challengeCard(actor, o.item, o.target, cl, { cost, receipt })
    : await spendCard(o.item, { title: `${o.item.name}: ${shownName(o.target)}`, cost, text: o.text, receipt });
  await applyItemEffect(o.item, idx, cl, [o.target], { card: card?.id });
  return true;
}

/** Challenge's card: the Will save, and the effect for a failed save (the GM, or the Knight, applies it). */
async function challengeCard(actor, item, target, cl, { cost = "No cost", receipt = null } = {}) {
  const dc = actor.system?.classDC ?? "";
  const fail = appliesIndex(item, "Challenged: failed save");
  const cowed = feature(actor, "Champion's Reckoning");
  const cowIdx = cowed ? appliesIndex(cowed, "Cowed") : -1;
  const buttons = [`<button type="button" class="arn-save-btn" data-save="will" data-dc="${dc}" data-source="Challenge"><i class="fa-solid fa-shield-halved"></i> Will save DC ${dc}</button>`,
    fail >= 0 ? `<button type="button" class="arn-apply-effect" data-item-uuid="${item.uuid}" data-index="${fail}" data-cl="${cl}"><i class="fa-solid fa-wand-sparkles"></i> Failed: apply Challenged (Disadvantage on others) to targets</button>` : "",
    cowIdx >= 0 ? `<button type="button" class="arn-apply-effect" data-item-uuid="${cowed.uuid}" data-index="${cowIdx}" data-cl="${cl}"><i class="fa-solid fa-wand-sparkles"></i> Failed: apply Cowed (Champion's Reckoning) to targets</button>` : ""].join("");
  return ChatMessage.create({ speaker: ChatMessage.getSpeaker({ actor }), flags: { [SYS]: { itemUuid: item.uuid, ...spentFlags(receipt) } }, content: `<div class="arn-card">${item._cardHead?.(`Challenge: ${shownName(target)}`) ?? ""}${costHtml(cost)}
    <p>${esc(shownName(target))} is Challenged: you have Advantage on your first attack roll each round against it this encounter. It makes a Will save; on a failure it has Disadvantage on attack rolls against anyone but you.</p>${buttons}</div>` });
}

/* -------------------------------------------- */
/*  A marked foe drops                          */
/* -------------------------------------------- */

/** What a mark's maker may do when the marked creature drops: [{ key, label, text, item, actor }] for one effect. */
export function onDropOptions(maker, effectName) {
  const out = [];
  if (!maker) return out;
  if (effectName === "Hex Brand") {
    const brand = feature(maker, "Hex Brand");
    const lvl = levelIn(maker, "Warlock");
    if (brand && lvl) out.push({ key: "brand-heal", label: `Regain ${lvl} HP`, text: "Hex Brand: your branded foe dropped, so you regain HP equal to your Warlock level.", item: brand, heal: lvl });
    if (brand && feature(maker, "Hungering Brand")) out.push({ key: "brand-jump", label: "Brand another foe (target it, within 30ft)", text: "Hungering Brand: the brand jumps at once to another foe within 30ft (no use spent).", item: brand, mark: "Hex Brand" });
  }
  if (effectName === "Marked Prey" && levelIn(maker, "Ranger") >= 5) {
    const mp = feature(maker, "Marked Prey");
    if (mp) out.push({ key: "prey-again", label: "Mark a new creature (target it; no use spent)", text: "Marked Prey (5th): your marked prey dropped, so you can mark a new creature you can see at once, without spending a use.", item: mp, mark: "Marked Prey" });
  }
  if (effectName === "Challenged") {
    const ch = feature(maker, "Challenge");
    if (ch) out.push({ key: "challenge-pass", label: "Challenge passes on (target the next creature you attack)", text: "Challenge: your Challenged foe dropped, so your Challenge passes to the next creature you attack (no use spent).", item: ch, mark: "Challenged" });
  }
  return out;
}

/** The players who own the character and are here; else the GMs. */
function readers(actor) {
  const own = game.users.filter(u => u.active && !u.isGM && actor.testUserPermission?.(u, "OWNER")).map(u => u.id);
  return own.length ? own : game.users.filter(u => u.isGM).map(u => u.id);
}

async function onDropped(actor) {
  const marks = [...(actor.effects ?? [])].filter(e => !e.disabled && ["Hex Brand", "Marked Prey", "Challenged"].includes(e.name));
  for (const e of marks) {
    const makerUuid = String(e.origin ?? "").split(".Item.")[0];
    let maker = null;
    try { maker = makerUuid ? await fromUuid(makerUuid) : null; } catch { maker = null; }
    if (maker?.type !== "character") continue;
    const opts = onDropOptions(maker, e.name);
    if (!opts.length) continue;
    const rows = opts.map(o => `<div class="arn-oot-row"><button type="button" class="arn-mark-drop" data-actor-uuid="${esc(maker.uuid)}" data-item-id="${esc(o.item.id)}" data-key="${esc(o.key)}" data-heal="${o.heal ?? ""}" data-mark="${esc(o.mark ?? "")}"><i class="fa-solid fa-bolt"></i> ${esc(o.label)}</button> <span class="arn-tiny">${esc(o.text)}</span></div>`).join("");
    await ChatMessage.create({ speaker: ChatMessage.getSpeaker({ actor: maker }), whisper: readers(maker),
      content: `<div class="arn-card arn-oot"><header class="arn-card-title"><i class="fa-solid fa-crosshairs"></i> <span>${esc(maker.name)}: ${esc(e.name)}</span></header><p>${esc(actor.name)} dropped to 0 HP.</p>${rows}</div>` });
  }
}

/* -------------------------------------------- */
/*  Read the Quarry                             */
/* -------------------------------------------- */

/** What a Hunter learns of a creature it marks: its weakest save, and any Resistance or vulnerability (the book's words). Pure. */
export function quarryText(target) {
  const saves = target?.system?.saveList ?? [];
  const weakest = saves.length ? saves.reduce((a, b) => ((b.total ?? 0) < (a.total ?? 0) ? b : a)) : null;
  const t = target?.system?.traits ?? {};
  const list = xs => (xs ?? []).map(x => String(x)).filter(Boolean).join(", ");
  return [weakest ? `Weakest save: ${weakest.label} (${weakest.total >= 0 ? "+" : ""}${weakest.total})` : "",
    `Resistances: ${list(t.resist) || "none"}`, `Vulnerabilities: ${list(t.vuln) || "none"}`].filter(Boolean);
}

async function readTheQuarry(effect) {
  const target = effect.parent;
  if (!(target instanceof Actor)) return;
  const makerUuid = String(effect.origin ?? "").split(".Item.")[0];
  let maker = null;
  try { maker = makerUuid ? await fromUuid(makerUuid) : null; } catch { maker = null; }
  if (!maker || !feature(maker, "Read the Quarry")) return;
  await ChatMessage.create({ speaker: ChatMessage.getSpeaker({ actor: maker }), whisper: readers(maker),
    content: `<div class="arn-card"><header class="arn-card-title"><i class="fa-solid fa-magnifying-glass"></i> <span>Read the Quarry: ${esc(shownName(target))}</span></header><ul>${quarryText(target).map(l => `<li>${esc(l)}</li>`).join("")}</ul></div>` });
}

/* -------------------------------------------- */
/*  Hooks                                       */
/* -------------------------------------------- */

export function registerMarks() {
  // The buttons on an attack card, for the attacker's player.
  Hooks.on("renderChatMessageHTML", (message, html) => {
    const f = message.flags?.[SYS];
    if (f?.kind !== "attack" || !f.itemId || !(f.targets ?? []).length) return;
    let actor = null;
    try { actor = f.actorUuid ? fromUuidSync(f.actorUuid) : ChatMessage.getSpeakerActor(message.speaker); } catch { actor = null; }
    if (!actor?.isOwner || actor.type !== "character") return;
    const { hit, target: t } = cardHit(f);
    let target = null;
    try { target = fromUuidSync((t ?? f.targets[0]).uuid); } catch { target = null; }
    const weapon = actor.items.get(f.itemId)?.type === "weapon";
    const list = markOptions(actor, target, { hit, weapon });
    if (!list.length) return;
    const row = document.createElement("div");
    row.className = "arn-marks";
    row.innerHTML = `<div class="arn-tiny arn-muted">Marks on this attack (not riders):</div>${list.map((o, i) => `<button type="button" class="arn-mark" data-index="${i}" data-tooltip="${esc(o.text)}"><i class="fa-solid fa-crosshairs"></i> ${esc(o.label)}</button>`).join("")}`;
    (html.querySelector(".arn-card") ?? html).append(row);
    row.querySelectorAll(".arn-mark").forEach(btn => btn.addEventListener("click", async ev => {
      ev.preventDefault();
      const o = list[Number(btn.dataset.index)];
      if (!o) return;
      btn.disabled = true;
      let ok = false;
      try { ok = await useMark(actor, o); } catch (err) { console.error("Arneyan | mark", err); ui.notifications.error(err.message); }
      if (!ok) btn.disabled = false;
    }));
  });
  // The drop card's buttons.
  Hooks.on("renderChatMessageHTML", (message, html) => {
    html.querySelectorAll?.(".arn-mark-drop").forEach(btn => btn.addEventListener("click", async ev => {
      ev.preventDefault();
      const actor = await fromUuid(btn.dataset.actorUuid).catch(() => null);
      const item = actor?.items?.get(btn.dataset.itemId);
      if (!item) return ui.notifications.warn("That feature is no longer on the sheet.");
      if (!actor.isOwner) return ui.notifications.warn(`Only ${actor.name}'s owner can use it.`);
      btn.disabled = true;
      if (btn.dataset.heal) {
        // Once a card, even after a reload (the card is the GM's, so the character keeps the record).
        const done = actor.getFlag(SYS, "markHealed") ?? [];
        if (done.includes(message.id)) return ui.notifications.info(`${actor.name} has already taken that HP.`);
        await actor.setFlag(SYS, "markHealed", [...done.slice(-20), message.id]);
        await actor.applyDamage(Number(btn.dataset.heal) || 0, { mult: -1 });
        return ChatMessage.create({ speaker: ChatMessage.getSpeaker({ actor }), content: `<p>${esc(actor.name)} regains ${Number(btn.dataset.heal) || 0} HP (${esc(item.name)}).</p>` });
      }
      const targets = [...(game.user.targets ?? [])].map(t => t.actor).filter(Boolean);
      if (!targets.length) { btn.disabled = false; return ui.notifications.warn("Target the creature first."); }
      const idx = appliesIndex(item, btn.dataset.mark);
      if (idx < 0) return ui.notifications.warn(`${item.name} has no ${btn.dataset.mark}.`);
      await applyItemEffect(item, idx, featureLevel(actor, item), targets.slice(0, 1));
      if (btn.dataset.key === "challenge-pass") await challengeCard(actor, item, targets[0], featureLevel(actor, item));
    }));
  });
  // A marked foe drops: the active GM's client posts the card.
  Hooks.on("updateActor", (actor, changed, options) => {
    const hp = foundry.utils.getProperty(changed, "system.attributes.hp.value");
    const was = Number(options?.arneyanPrevHp?.[actor.id]);
    if (options?.arneyanUndo || hp === undefined || !Number.isFinite(was) || !(was > 0 && Number(hp) <= 0) || !isActiveGM()) return;
    onDropped(actor).catch(err => console.warn("Arneyan | marks", err));
  });
  // Read the Quarry: on the client that made the mark.
  Hooks.on("createActiveEffect", (effect, options, userId) => {
    if (userId !== game.user.id || effect.name !== "Marked Prey") return;
    readTheQuarry(effect).catch(err => console.warn("Arneyan | read the quarry", err));
  });
}
