/**
 * Table helpers borrowed from the PF2e tool modules (R-F80, Kieran 9 Dec), first batch:
 *  1. Death reminders: a monster dies, and the GM gets a whispered card with its traits that happen on death (Death
 *     Burst, Death Throes, Rejuvenation, Relentless), their save and damage buttons ready.
 *  4. Luck for a tenet, several characters at once: +1 each, never above 20 (gear.mjs luckForDeed). Luck never comes
 *     back with rest; levelling up gives its own +1.
 *  9. Delay: on its turn a combatant can wait. The tracker marks it Delayed, and "Act now" puts it straight after the
 *     current turn. If it waits until its place comes round again, it acts there as usual.
 * 10. Conditions in any text: Ctrl-click a condition link (or a condition word with a hover card) to put it on the
 *     selected tokens; the hover card has an Apply button.
 * 11. Post to chat from the right-click menu of an item or journal entry, in the sidebar or a compendium.
 */
import { ARNEYAN } from "./config.mjs";
import { toggleCondition } from "./effects.mjs";
import { reapply, counterKind } from "./counters.mjs";
import { luckForDeed } from "./gear.mjs";
import { partyMembers } from "./party.mjs";
import { itemToChat } from "./expand.mjs";
import { unset } from "./compat.mjs";

const SYS = "arneyan";
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const setting = (key, fallback) => { try { return game.settings.get(SYS, key) ?? fallback; } catch { return fallback; } };
const actingGM = () => !!game.user?.isGM && (game.users?.activeGM?.id ?? game.user.id) === game.user.id;

/* -------------------------------------------- */
/*  1. Death reminders                          */
/* -------------------------------------------- */

// A sentence that starts with the creature's own death ("When it dies", "If destroyed", "Once per day, when it drops
// to 0 HP", "Reduced to 0 HP, it collapses", "When the gas spore dies"). Not someone or something else's ("when a
// creature within 30ft drops to 0 HP", "If the amulet is destroyed", "When the form drops to 0 HP").
const DIES = "(?:dies|is destroyed|is killed|is slain|drops to 0 HP|is reduced to 0 HP)";
const DEATH_SUBJECT = new RegExp(`^(?:once per (?:day|round|encounter),\\s*)?(?:when|if|as soon as)\\s+(it|she|he|this creature|the [a-z'-]+(?: [a-z'-]+)?)\\s+${DIES}\\b`, "i");
const DEATH_BARE = [
  /^(?:once per (?:day|round|encounter),\s*)?(?:when|if)\s+(?:destroyed|killed|slain|reduced to 0 HP)\b/i,
  /^(?:once per (?:day|round|encounter),\s*)?when damage would (?:reduce|drop) (?:it|her|him) to 0 HP\b/i,
  /^(?:even )?reduced to 0 HP\b/i,
  /^(?:destroyed|slain|killed) (?:while|outside|away|anywhere|before|unless)\b/i
];
// "A lemure that is reduced to 0 HP": its own kind only.
const DEATH_KIND = /^(?:a|an|the|any)\s+([a-z' -]+?)\s+that\s+(?:is reduced to|drops to|dies)\b/i;
const DEATH_NAME = /\b(?:death (?:burst|throes)|dying curse|rejuvenation)\b/i;
const words = s => String(s ?? "").toLowerCase().split(/[^a-z']+/).filter(Boolean).map(w => w.replace(/s$/, ""));

/** Its text happens when the creature itself (`creature`: its name) dies. Pure, for tests. */
export function onDeathText(name, html, creature = "") {
  if (DEATH_NAME.test(name ?? "")) return true;
  const text = String(html ?? "").replace(/<[^>]+>/g, " ").replace(/@\w+\[[^\]]*\]\{([^}]*)\}/g, "$1").replace(/@\w+\[([^\]]*)\]/g, "$1").replace(/\s+/g, " ");
  const mine = new Set(words(creature));
  return text.split(/(?<=[.;:!?])\s*/).map(s => s.trim()).some(s => {
    if (DEATH_BARE.some(re => re.test(s))) return true;
    const k = s.match(DEATH_KIND);
    if (k) return words(k[1]).every(w => mine.has(w));
    const m = s.match(DEATH_SUBJECT);
    if (!m) return false;
    const who = m[1].toLowerCase();
    // "the gas spore" for a Gas Spore; "the amulet" is something else.
    return !who.startsWith("the ") || words(who.slice(4)).every(w => mine.has(w));
  });
}

/** The creature's on-death traits. */
export function deathTraits(actor) {
  return [...(actor?.items ?? [])].filter(i => onDeathText(i.name, i.system?.description?.value ?? i.system?.description, actor.name));
}

/** The GM's whispered card when a monster dies with something that happens on its death. */
export async function deathReminder(actor) {
  if (!actingGM() || !["npc", "hazard"].includes(actor?.type) || !setting("deathReminders", true)) return;
  const traits = deathTraits(actor);
  if (!traits.length) return;
  const TE = foundry.applications.ux.TextEditor.implementation;
  const parts = [];
  for (const it of traits) {
    const raw = it.system?.description?.value ?? it.system?.description ?? "";
    const html = await TE.enrichHTML(String(raw), { rollData: actor.getRollData?.() ?? {}, relativeTo: it }).catch(() => esc(raw));
    parts.push(`<h4 class="arn-group">${esc(it.name)}</h4>${html}`);
  }
  const name = actor.token?.name ?? actor.name;
  const content = `<div class="arn-card arn-death-note"><header class="arn-card-title"><img src="${esc(actor.token?.texture?.src ?? actor.img)}" alt=""> <span>${esc(name)} dies</span></header>`
    + `<div class="arn-card-meta">On its death (only you see this)</div>${parts.join("")}</div>`;
  return ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor, token: actor.token }), content,
    whisper: game.users.filter(u => u.isGM).map(u => u.id), flags: { [SYS]: { deathNote: true } }
  });
}

/* -------------------------------------------- */
/*  4. Luck for a tenet, for several            */
/* -------------------------------------------- */

/** The characters ticked at first: the selected tokens' characters, else none. Pure, for tests. */
export function luckPicks(members, controlledActorIds) {
  const ids = new Set(controlledActorIds);
  return members.map(a => ({ id: a.id, name: a.name, luck: Number(a.system?.luck?.value) || 0, checked: ids.has(a.id) }));
}

export async function awardLuckDialog() {
  if (!game.user.isGM) return;
  // The party; with no party folder, every character a player owns.
  const party = partyMembers();
  const members = party.length ? party : game.actors.filter(a => a.type === "character" && a.hasPlayerOwner);
  // The selected characters, party or not.
  for (const t of canvas?.tokens?.controlled ?? []) if (t.actor?.type === "character" && !members.includes(t.actor)) members.push(t.actor);
  if (!members.length) return ui.notifications.warn("No party members or selected characters.");
  const rows = luckPicks(members, (canvas?.tokens?.controlled ?? []).map(t => t.actor?.id));
  const content = `<p class="arn-hint">Acting on a tenet at real cost: +1 Luck, at most once a session, never above 20. Luck never comes back with rest.</p>`
    + rows.map(r => `<label class="arn-luck-pick"><input type="checkbox" name="${esc(r.id)}"${r.checked ? " checked" : ""}${r.luck >= 20 ? " disabled" : ""}> ${esc(r.name)} <span class="arn-hint">Luck ${r.luck}${r.luck >= 20 ? " (the maximum)" : ""}</span></label>`).join("");
  const picked = await foundry.applications.api.DialogV2.wait({
    window: { title: "Luck for a tenet", icon: "fa-solid fa-clover" }, classes: ["arneyan"], position: { width: 340 }, content,
    buttons: [
      { action: "give", label: "Give +1 Luck", icon: "fa-solid fa-clover", default: true, callback: (ev, btn) => [...btn.form.querySelectorAll("input[type=checkbox]:checked:not(:disabled)")].map(i => i.name) },
      { action: "cancel", label: "Cancel" }
    ],
    rejectClose: false
  }).catch(() => null);
  if (!Array.isArray(picked) || !picked.length) return;
  for (const id of picked) {
    const actor = members.find(a => a.id === id);
    if (actor) await luckForDeed(actor);
  }
}

/* -------------------------------------------- */
/*  9. Delay                                    */
/* -------------------------------------------- */

const isDelayed = c => !!c?.flags?.[SYS]?.delayed;

/**
 * "Act now": an initiative that puts the delayed combatant straight after the current one. Between the current one
 * and the next (not counting itself); after the current one if nobody comes next, or the next has the same
 * initiative. Pure, for tests.
 */
export function actNowInitiative(turns, currentId, delayedId) {
  const order = turns.filter(t => t.id !== delayedId);
  const i = order.findIndex(t => t.id === currentId);
  const cur = Number(order[i]?.initiative);
  if (i < 0 || !Number.isFinite(cur)) return null;
  const next = order.slice(i + 1).find(t => Number.isFinite(Number(t.initiative)));
  const n = Number(next?.initiative);
  // Two decimals, as the tracker shows them: a midpoint that would show as a tie is not used.
  const mid = Math.round(((cur + n) / 2) * 100) / 100;
  if (next && n < cur && mid < cur && mid > n) return mid;
  return Math.round((cur - 0.01) * 100) / 100;
}

/** This user may delay the current combatant's turn. */
export function canDelay(combat, combatant = combat?.combatant, user = game.user) {
  if (!combat?.started || !combatant || combat.combatant?.id !== combatant.id || isDelayed(combatant)) return false;
  return !!user?.isGM || !!combatant.isOwner;
}

export async function delayTurn(combat) {
  const c = combat?.combatant;
  if (!canDelay(combat, c)) return;
  await c.update({ [`flags.${SYS}.delayed`]: true });
  await combat.nextTurn();
}

export async function actNow(combat, combatant) {
  if (!combat || !combatant || !isDelayed(combatant) || !(game.user.isGM || combatant.isOwner)) return;
  if (combat.combatant?.id === combatant.id) return combatant.update(unset(`flags.${SYS}.delayed`));
  const turns = combat.turns ?? [];
  const init = actNowInitiative(turns, combat.combatant?.id, combatant.id);
  // The current turn stays with the same combatant though the order shifts (as Foundry does when initiative is rolled
  // mid-round): it goes straight after the current one, so the current one's place is its place without it.
  const combatTurn = turns.filter(t => t.id !== combatant.id).findIndex(t => t.id === combat.combatant?.id);
  await combatant.update({ ...(init == null ? {} : { initiative: init }), ...unset(`flags.${SYS}.delayed`) }, init == null || combatTurn < 0 ? {} : { combatTurn });
}

function trackerButton(icon, tip, fn) {
  const b = document.createElement("button");
  b.type = "button";
  b.className = `inline-control combatant-control icon fa-solid ${icon} arn-delay-btn`;
  b.dataset.tooltip = tip;
  b.setAttribute("aria-label", tip);
  b.addEventListener("click", ev => { ev.preventDefault(); ev.stopPropagation(); fn(); });
  return b;
}

function onRenderTracker(app, html) {
  const root = html instanceof HTMLElement ? html : html?.[0];
  const combat = app.viewed ?? game.combat;
  if (!root || !combat) return;
  for (const li of root.querySelectorAll("li.combatant[data-combatant-id]")) {
    const c = combat.combatants.get(li.dataset.combatantId);
    if (!c) continue;
    li.querySelectorAll(".arn-delay-btn, .arn-delayed-tag").forEach(x => x.remove());
    const bar = li.querySelector(".combatant-controls") ?? li;
    if (canDelay(combat, c)) bar.append(trackerButton("fa-hourglass-half", "Delay: act later this round", () => delayTurn(combat)));
    if (!isDelayed(c)) { li.classList.remove("arn-delayed"); continue; }
    li.classList.add("arn-delayed");
    const tag = document.createElement("span");
    tag.className = "arn-delayed-tag";
    tag.textContent = "Delayed";
    (li.querySelector(".token-name .name") ?? li.querySelector(".token-name, .name") ?? li).append(tag);
    if ((game.user.isGM || c.isOwner) && combat.combatant?.id !== c.id) bar.append(trackerButton("fa-play", "Act now: straight after the current turn", () => actNow(combat, c)));
  }
}

/**
 * The combat dock (the Combat Tracker Dock module): the same Delay and Act now buttons on each portrait, with a
 * Delayed badge. Its portraits redraw themselves (CONFIG.combatTrackerDock.CombatantPortrait#renderInner).
 */
function dockPortrait(portrait) {
  const el = portrait?.element, c = portrait?.combatant, combat = c?.parent;
  if (!el || !c || !combat) return;
  el.querySelectorAll(".arn-dock-btn, .arn-delayed-tag").forEach(x => x.remove());
  el.classList.toggle("arn-delayed", isDelayed(c));
  const bar = el.querySelector(".combatant-buttons");
  const add = (icon, tip, fn) => {
    if (!bar) return;
    const i = document.createElement("i");
    i.className = `fa-solid ${icon} arn-dock-btn`;
    i.dataset.tooltip = tip;
    i.setAttribute("aria-label", tip);
    // The portrait acts on a mouse press (select the token): the button's press stays the button's.
    for (const ev of ["mousedown", "pointerdown", "dblclick", "contextmenu"]) i.addEventListener(ev, e => e.stopPropagation());
    i.addEventListener("click", e => { e.preventDefault(); e.stopPropagation(); fn(); });
    bar.append(i);
  };
  if (canDelay(combat, c)) add("fa-hourglass-half", "Delay: act later this round", () => delayTurn(combat));
  if (!isDelayed(c)) return;
  const tag = document.createElement("span");
  tag.className = "arn-delayed-tag";
  tag.textContent = "Delayed";
  (el.querySelector(".combatant-wrapper") ?? el).append(tag);
  if ((game.user.isGM || c.isOwner) && combat.combatant?.id !== c.id) add("fa-play", "Act now: straight after the current turn", () => actNow(combat, c));
}

function patchDock() {
  const P = CONFIG.combatTrackerDock?.CombatantPortrait?.prototype;
  if (!P || typeof P.renderInner !== "function" || P.renderInner.arnDelay) return;
  const orig = P.renderInner;
  P.renderInner = async function (...args) {
    const out = await orig.apply(this, args);
    try { dockPortrait(this); } catch (err) { console.warn("Arneyan | dock delay", err); }
    return out;
  };
  P.renderInner.arnDelay = true;
}

function combatantMenu(app, options) {
  if (!Array.isArray(options) || hasEntry(options, "Act now")) return;
  const of = li => (app.viewed ?? game.combat)?.combatants?.get((li?.dataset ?? li?.[0]?.dataset)?.combatantId);
  options.push(
    menuEntry("Delay turn", "fa-hourglass-half", li => canDelay(app.viewed ?? game.combat, of(li)), () => delayTurn(app.viewed ?? game.combat)),
    menuEntry("Act now", "fa-play", li => { const c = of(li); return isDelayed(c) && (game.user.isGM || !!c?.isOwner); }, li => actNow(app.viewed ?? game.combat, of(li)))
  );
}

/* -------------------------------------------- */
/*  10. Conditions from any text                */
/* -------------------------------------------- */

/** The condition id for a hover-card term ("Prone" to prone, "Poisoned / Sickened" to poisoned). Pure, for tests. */
export function conditionIdFor(term, conditions = ARNEYAN.conditions) {
  const t = String(term ?? "").trim().toLowerCase();
  if (!t) return null;
  for (const [id, c] of Object.entries(conditions ?? {})) {
    if (id === "dead") continue;
    if (id.toLowerCase() === t || String(c?.name ?? "").toLowerCase() === t) return id;
  }
  return null;
}

/** The selected tokens' creatures; with none selected, the targeted ones. */
export function selectedThenTargeted() {
  const pick = list => [...list].map(t => t.actor).filter(a => a && a.type !== "party" && a.type !== "storage");
  const sel = pick(canvas?.tokens?.controlled ?? []);
  return sel.length ? sel : pick(game.user?.targets ?? []);
}

/** Put a condition on these creatures (each one this user controls). `value`: its number (Slowed 2). */
export async function putCondition(actors, id, value = 0) {
  if (!actors?.length) return ui.notifications.warn("Select or target the tokens first.");
  const name = ARNEYAN.conditions[id]?.name ?? id;
  const done = [];
  for (const a of actors) {
    if (!a.isOwner) { ui.notifications.warn(`You don't control ${a.name}.`); continue; }
    const had = a.effects?.some?.(e => e.statuses?.has?.(id) || e.statuses?.includes?.(id));
    // Already on: toggleCondition adds or keeps the longer itself. New: it goes on at 1 (a stack) or bare, then its number.
    await toggleCondition(a, id, true, { value: value || 1 });
    if (!had && value) {
      const v = counterKind(id) === "stack" ? value - 1 : value;
      if (v > 0) await reapply(a, id, v);
    }
    // Immune, or the fear choice cancelled: nothing went on.
    if (a.effects?.some?.(e => e.statuses?.has?.(id) || e.statuses?.includes?.(id))) done.push(a.name);
  }
  if (done.length) ui.notifications.info(`${name}: ${done.join(", ")}.`);
}

/* -------------------------------------------- */
/*  11. Post to chat from the sidebar menus     */
/* -------------------------------------------- */

async function entryDoc(app, li) {
  const el = li instanceof HTMLElement ? li : li?.[0];
  const id = el?.dataset?.entryId ?? el?.dataset?.documentId;
  const coll = app?.collection;
  if (!id || !coll) return null;
  return coll.getDocument ? coll.getDocument(id) : coll.get(id);
}

async function postJournal(entry) {
  const page = [...(entry?.pages?.contents ?? [])].sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0)).find(p => p.type === "text" && p.text?.content);
  if (!page) return ui.notifications.warn(`${entry?.name ?? "That entry"} has no text to show.`);
  const TE = foundry.applications.ux.TextEditor.implementation;
  const html = await TE.enrichHTML(page.text.content, { relativeTo: page });
  return ChatMessage.create({ speaker: ChatMessage.getSpeaker(), content: `<div class="arn-card"><header class="arn-card-title"><span>${esc(entry.name)}</span></header>${entry.pages.size > 1 ? `<div class="arn-card-meta">${esc(page.name)}</div>` : ""}${html}</div>` });
}

/** A right-click entry in the shape this Foundry wants (v14: label, visible, onClick). */
function menuEntry(label, icon, visible, run) {
  return (game.release?.generation ?? 13) >= 14
    ? { label, icon: `fa-solid ${icon}`, visible, onClick: (event, li) => run(li) }
    : { name: label, icon: `<i class="fa-solid ${icon}"></i>`, condition: visible, callback: li => run(li) };
}
const hasEntry = (options, label) => options.some(o => o?.name === label || o?.label === label);

function postMenu(kind) {
  return (app, options) => {
    if (!Array.isArray(options) || hasEntry(options, "Post to chat")) return;
    // Journal entries are the GM's to show; an item, anyone who can see all of it (not a Limited one; a compendium's
    // entries are for anyone who can open the compendium).
    options.push(menuEntry("Post to chat", "fa-comment", () => kind === "Item" || game.user.isGM, async li => {
      const doc = await entryDoc(app, li).catch(() => null);
      if (!doc) return;
      if (!game.user.isGM && !doc.pack && !doc.testUserPermission?.(game.user, "OBSERVER")) return ui.notifications.warn(`You can't see all of ${doc.name}.`);
      // Shown by the user, not by whichever token happens to be selected.
      if (kind === "Item") return doc.system?.identified === false ? itemToChat(doc) : doc.toChat("", { speaker: { alias: game.user.name } });
      return postJournal(doc);
    }));
  };
}

/* -------------------------------------------- */

export function registerGmQol() {
  game.settings.register(SYS, "deathReminders", {
    name: "Death reminders", hint: "When a monster dies, whisper the GM its traits that happen on death (Death Burst, Rejuvenation, Relentless), with their save and damage buttons.",
    scope: "world", config: true, type: Boolean, default: true
  });
  Hooks.on("renderCombatTracker", onRenderTracker);
  Hooks.on("getCombatantContextOptions", combatantMenu);
  // Its place came round again while it waited: it acts there, no longer delayed.
  Hooks.on("updateCombat", (combat, changed) => {
    if (!actingGM() || !("turn" in changed || "round" in changed)) return;
    const c = combat.combatant;
    if (isDelayed(c)) c.update(unset(`flags.${SYS}.delayed`)).catch(() => null);
  });
  // At setup, before the dock draws its first portraits; at ready, any it drew already are redrawn with the buttons.
  Hooks.once("setup", patchDock);
  Hooks.once("ready", () => { patchDock(); for (const p of ui.combatDock?.portraits ?? []) p.renderInner?.()?.catch?.(() => null); });
  Hooks.on("getItemContextOptions", postMenu("Item"));
  Hooks.on("getJournalEntryContextOptions", postMenu("JournalEntry"));
}
