/**
 * The foot of a use card (the Sheet & Card Standard, R-F67 part 3): what a use spent and changed, kept on its card, so
 * Undo can give it back; and a plain card for a spend that has none of its own (nothing spent in silence).
 *
 * A use keeps a receipt: startReceipt(item) at the start of the flow; what spends (documents.mjs _spendUses and the
 * rest) notes entries on it; the card carries them as flags.arneyan.spent. Undo reads them back. Every entry is a
 * change to take back, not a snapshot, so a later use of the same pool isn't lost:
 *   { t: "uses", uuid, n, label }        n uses back (n below 0: a use gained, taken off again)
 *   { t: "luck", uuid, n }               n Luck back
 *   { t: "count", uuid, key, n }         a count kept in the item's flags (an option's daily count) down by n
 *   { t: "flag", uuid, key, was, now }   a flag as it was, if nothing has changed it since (`must`: or no Undo at all)
 *   { t: "active", uuid, was, label }    a switch as it was
 *   { t: "effect", uuid, label }         an effect it put on, off
 *   { t: "stat", uuid, key, was, now }   temporary HP or Exhaustion as it was, if nothing has changed it since
 *   { t: "hp", uuid, n }                 HP it gave (n) or took (below 0), the other way
 *   { t: "burn", uuid, key, n }          burned attribute points back
 *   { t: "conditions", uuid, effects }   conditions it ended, on again
 *   { t: "work", uuid, id }              an infusion, gadget or formula it made, off the Workshop list
 *   { t: "workback", uuid, entry }       one it used up, on the list again
 *   { t: "form", uuid }                  a shape it took, dropped
 *   { t: "slot", uuid, level, written }  a spell slot back (a class item's, or a monster's own); `written`: where a
 *                                        Wizard's slot was written ({ kind, level, index, at, was })
 *   { t: "qty", uuid, item, n, label }   n of a stack back (uuid: whose; the last one is made again from `item`)
 *   { t: "charges", uuid, item, n }      a wand's or staff's charges back (crumbled since: made again)
 *   { t: "made", uuid, label }           an item it made, gone again
 *   { t: "coins", uuid, key, n }         coins back
 *   { t: "summon", uuid, key, tokens }   the creatures it called, dismissed
 */
import { unset } from "./compat.mjs";
import { shownName } from "./names.mjs";

const SYS = "arneyan";
const ORD = ["", "1st", "2nd", "3rd", "4th", "5th", "6th", "7th", "8th", "9th"];
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

/* -------------------------------------------- */
/*  The cost line, and who sees a card          */
/* -------------------------------------------- */

/** "Ingenuity Points", or "Ingenuity Point" for one. Pure. */
const amountOf = (n, label) => (n === 1 ? String(label).replace(/ Points$/, " Point") : label);

/**
 * A use card's cost line (R-F67: always shown, the same words for every pool): "Cost: 1 Patron Favour (2 left)",
 * "Cost: 1 use (2 of 3 left)", "Cost: its own count (1 of 1 left this encounter)", "No cost". `counted`: the item's
 * usesCount before spending; `extra`: other things spent ("2 Luck"). Pure, for tests.
 */
export function costText(counted, cost = 0, { own = "", per = "", extra = [] } = {}) {
  const parts = [];
  const n = Number(cost) || 0;
  if (n > 0 && counted) {
    const left = Math.max(0, counted.value - n);
    parts.push(counted.label === "uses" ? `${n} use${n === 1 ? "" : "s"} (${left} of ${counted.max} left)` : `${n} ${amountOf(n, counted.label)} (${left} left)`);
  } else if (own) parts.push(`its own count (${own})`);
  else if (per) parts.push(`once per ${per}`);
  parts.push(...extra.filter(Boolean));
  return parts.length ? `Cost: ${parts.join(", ")}` : "No cost";
}
/** What a slot costs on a card: "Cost: 1 2nd-level slot (1 left)". Pure. */
export const slotCost = (level, left) => `Cost: 1 ${ORD[level] ?? level}-level slot (${Math.max(0, Number(left) || 0)} left)`;
/** What using one of a stack costs: "Cost: 1 Potion of Healing (2 left)", "(the last one)". Pure. */
const oneOf = name => (/\bof\b/i.test(String(name ?? "")) ? String(name) : plainOne(name));
const plainOne = name => String(name ?? "").replace(/\b(Arrow|Bolt|Bullet|Stone|Dart)s\b/i, "$1").replace(/\bTorches\b/i, "Torch").replace(/^Candles and Tapers$/i, "Candle");
export const stackCost = (name, left) => `Cost: 1 ${oneOf(name)} (${left > 0 ? `${left} left` : "the last one"})`;
/** What charges cost: "Cost: 2 charges (5 of 7 left)". Pure. */
export const chargeCost = (n, c) => (n > 0 && c?.max ? `Cost: ${n} charge${n === 1 ? "" : "s"} (${Math.max(0, c.value - n)} of ${c.max} left)` : "No cost");
/** The cost line as the card shows it. */
export const costHtml = (text) => `<p class="arn-card-cost"><i class="fa-solid fa-coins" inert></i> ${foundry.utils.escapeHTML(String(text ?? ""))}</p>`;

/**
 * Who sees a card (R-F67, K381 "Everyone, GM can hide"): public, except the GM's own monster cards, which go to the GM
 * only; a player's summon or companion stays public.
 */
export function cardWhisper(actor, html = "") {
  if (!game.user?.isGM || !actor || actor.type === "character" || actor.hasPlayerOwner) return {};
  // A card with a save for the players to roll, or an effect for them to apply, stays public.
  if (/arn-save-btn|arn-apply|arn-touch|arn-scroll-effect/.test(String(html))) return {};
  return { whisper: ChatMessage.getWhisperRecipients("GM").map(u => u.id) };
}

/* -------------------------------------------- */
/*  Receipts                                    */
/* -------------------------------------------- */

/** "Exploit" for an option named as its feature is, "Rally: Inspire" otherwise. Pure. */
export function useTitle(name, option) {
  const n = String(name ?? "").trim(), o = String(option ?? "").trim();
  return !o || o.toLowerCase() === n.toLowerCase() ? n : `${n}: ${o}`;
}

/** A new receipt, kept on each item that spends in this use (a feature, its pool's free source). */
export function startReceipt(...items) {
  const r = { entries: [], card: null };
  for (const i of items) if (i) i._receipt = r;
  return r;
}

/** Note what a use changed on the item's open receipt (none open: nothing kept). */
export function noteSpend(item, entry) {
  if (entry) item?._receipt?.entries.push(entry);
}

/** The card's flags for a receipt: {} when nothing was spent or changed. */
export const spentFlags = r => (r?.entries?.length ? { spent: r.entries.map(e => ({ ...e })) } : {});

/** The first chat message in what a use returned (a card, or several attacks' cards). */
export const messageOf = out => [out].flat().find(m => m?.documentName === "ChatMessage" || (m?.id && m?.speaker)) ?? null;

/** Put a use's receipt on its card, once the use is over. */
export async function attachReceipt(r, out) {
  const m = r?.card ?? messageOf(out);
  if (r && m) r.card = m;
  if (!r?.entries.length || !m?.id || typeof m.update !== "function" || !m.canUserModify?.(game.user, "update")) return;
  // What the card had of its own stays (the arrow an attack spent), beside what this use spent.
  const have = m.flags?.[SYS]?.spent ?? [], own = have.filter(h => !r.entries.some(e => same(e, h)));
  if (!own.length && have.length === r.entries.length) return;
  await m.update({ [`flags.${SYS}.spent`]: [...spentFlags(r).spent, ...own] }).catch(err => console.warn("Arneyan | use card", err));
}

/** Add to a card's receipt what its use changed after it was posted (a once-a-round mark, a Phantasm re-formed). */
export async function appendSpent(message, ...entries) {
  if (!message?.id || !message.canUserModify?.(game.user, "update")) return;
  const now = game.messages?.get?.(message.id) ?? message;
  await now.update({ [`flags.${SYS}.spent`]: [...(now.flags?.[SYS]?.spent ?? []), ...entries] }).catch(err => console.warn("Arneyan | use card", err));
}

/**
 * A card for something spent that has none of its own (a reroll, a mark, a rider's use): the feature's header, the cost
 * line and what it was for. `noUndo`: why it can't be taken back.
 */
export async function spendCard(item, { title = "", cost = "", text = "", html = "", receipt = null, noUndo = "", whisper = null } = {}) {
  const actor = item?.actor;
  const head = item?._cardHead?.(title || item.cardName || item.name) ?? `<header class="arn-card-title"><span>${esc(title || item?.name)}</span></header>`;
  const body = `<div class="arn-card">${head}${costHtml(cost)}${text ? `<p>${esc(text)}</p>` : ""}${html}</div>`;
  return ChatMessage.create({ speaker: ChatMessage.getSpeaker({ actor }), ...(whisper ? { whisper } : cardWhisper(actor, body)), content: body,
    flags: { [SYS]: { itemUuid: item?.uuid ?? null, ...(noUndo ? { noUndo } : spentFlags(receipt)) } } });
}

/* -------------------------------------------- */
/*  Undo                                        */
/* -------------------------------------------- */

const STATS = { temp: "system.attributes.hp.temp", exhaustion: "system.attributes.exhaustion" };
const KEY = { test: k => /^[\w-]+(\.[\w-]+)*$/.test(k) && !/(^|\.)(__proto__|constructor|prototype)(\.|$)/.test(k) };
const get = (o, path) => path.split(".").reduce((v, k) => v?.[k], o);
const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/**
 * What taking an entry back changes on its document: { update, line } (line: what the report says), or null when there
 * is nothing left to take back. For the entries that are one update; the rest are in undoEntry. Pure.
 */
export function undoChange(e, doc) {
  const sys = doc?.system ?? {}, flags = doc?.flags?.[SYS] ?? {};
  const n = Number(e?.n) || 0;
  if (e?.t === "uses") {
    const u = sys.uses ?? {}, max = Number(u.max) || 0, now = Number(u.value) || 0;
    const to = Math.max(0, max > 0 ? Math.min(Math.max(max, now), now + n) : now + n);
    if (to === now) return null;
    const k = Math.abs(to - now), what = e.label === "uses" || !e.label ? `${k} use${k === 1 ? "" : "s"} of ${doc.cardName ?? doc.name}` : `${k} ${amountOf(k, e.label)}`;
    return { update: { "system.uses.value": to }, line: to > now ? `${what} back` : `${what} taken off again` };
  }
  if (e?.t === "luck") {
    const now = Number(sys.luck?.value) || 0, to = Math.min(20, now + n);
    return to === now ? null : { update: { "system.luck.value": Math.max(0, to) }, line: to > now ? `${to - now} Luck back` : `${now - Math.max(0, to)} Luck taken off again` };
  }
  if (e?.t === "count" && KEY.test(String(e.key))) {
    const now = Number(get(flags, e.key)) || 0;
    return now > 0 ? { update: { [`flags.${SYS}.${e.key}`]: Math.max(0, now - n) }, line: e.label ? `${e.label} back` : "" } : null;
  }
  if (e?.t === "flag" && KEY.test(String(e.key))) {
    if (e.must ? !stillSet(e, doc) : !same(get(flags, e.key), e.now)) return null;
    return { update: e.was === null || e.was === undefined ? unset(`flags.${SYS}.${e.key}`) : { [`flags.${SYS}.${e.key}`]: e.was }, line: "" };
  }
  if (e?.t === "slot") return slotBack(e, doc);
  if (e?.t === "coins" && ["cp", "sp", "gp", "pp"].includes(e.key) && n > 0) {
    return { update: { [`system.currency.${e.key}`]: (Number(sys.currency?.[e.key]) || 0) + n }, line: `${n} ${e.key} back` };
  }
  if (e?.t === "active") return !!sys.active === !!e.was ? null : { update: { "system.active": !!e.was }, line: `${doc.name} switched ${e.was ? "on again" : "off"}` };
  if (e?.t === "stat" && STATS[e.key]) {
    if ((Number(get(doc, STATS[e.key])) || 0) !== Number(e.now)) return null;
    return { update: { [STATS[e.key]]: Math.max(0, Number(e.was) || 0) }, line: e.key === "temp" ? `temporary HP back to ${Math.max(0, Number(e.was) || 0)}` : `Exhaustion back to ${Number(e.was) || 0}` };
  }
  if (e?.t === "hp" && n) {
    const hp = sys.attributes?.hp ?? {}, now = Number(hp.value) || 0, to = n > 0 ? now - n : Math.min(Math.max(now, Number(hp.max) || now), now - n);
    return to === now ? null : { update: { "system.attributes.hp.value": to }, line: `${shownName(doc)} back to ${to} HP` };
  }
  if (e?.t === "burn" && ["str", "dex", "con"].includes(e.key)) {
    const now = Number(get(doc?._source ?? doc, `system.abilities.${e.key}.burn`)) || 0, to = Math.max(0, now - n);
    return to === now ? null : { update: { [`system.abilities.${e.key}.burn`]: to }, line: `${now - to} burned ${e.label || e.key} back` };
  }
  return null;
}

/**
 * A spell slot back: one off what is spent at its level (nothing, if a rest gave it back already). A Wizard's slot also
 * holds its spell again, if it is still the one this cast spent. Pure.
 */
function slotBack(e, doc) {
  const lvl = Number(e.level), npc = doc?.type === "npc", path = npc ? "system.spellcasting.used" : "system.slotsUsed";
  if (!(lvl >= 1 && lvl <= 9)) return null;
  const used = Array.from({ length: 10 }, (_, i) => Number(get(doc, path)?.[i]) || 0);
  const line = `1 ${ORD[lvl]}-level slot back`;
  if (e.written) {
    const w = JSON.parse(JSON.stringify(doc?.flags?.[SYS]?.written ?? null));
    const list = e.written.kind === "school" ? w?.school : w?.levels?.[lvl], x = list?.[e.written.index];
    if (!x?.used || Number(x.at) !== Number(e.written.at)) return null;
    list[e.written.index] = { ...x, ...(e.written.was ?? {}), used: false, at: 0 };
    const update = { [`flags.${SYS}.written`]: w };
    if (e.written.kind !== "school") { used[lvl] = Math.max(0, used[lvl] - 1); update[path] = used; }
    return { update, line };
  }
  if (!(used[lvl] > 0)) return null;
  used[lvl] -= 1;
  return { update: { [path]: used }, line };
}

/** Is a flag still what this use made it (every part of it)? Pure. */
function stillSet(e, doc) {
  const now = get(doc?.flags?.[SYS] ?? {}, String(e.key));
  return !!now && Object.entries(e.now ?? {}).every(([k, v]) => same(now[k], v));
}

/**
 * A long rest since the card was posted has given this back already: slots, daily and encounter uses, daily counts. (A
 * weekly use, a potion, a charge: a rest doesn't, so Undo still does.) Only characters rest: a monster's slots are the
 * GM's to set, so an old card of its can still give one back. Pure.
 */
export function restedSince(e, doc, timestamp) {
  const owner = doc?.documentName === "Actor" || !doc?.actor ? doc : doc.actor, rested = Number(owner?.flags?.[SYS]?.restedAt) || 0;
  if (!rested || !(Number(timestamp) < rested)) return false;
  if (e?.t === "slot") return true;
  if (e?.t === "uses") return ["day", "rest", "encounter"].includes(doc.system?.uses?.per);
  if (e?.t !== "count") return false;
  if (e.key === "pactBound") return true;
  const slug = s => String(s ?? "").toLowerCase().replace(/[^a-z0-9]+/g, "-");
  return (doc.system?.activities ?? []).some(a => a.per === "day" && String(e.key) === `actUsed.${slug(a.name)}`);
}

/** Whose documents a user's Undo may change: their own (an effect goes by the creature it's on; a card by its author). */
export function mayUndo(doc, user) {
  if (!doc || user?.isGM) return true;
  if (doc.documentName === "ChatMessage") return doc.author?.id === user?.id;
  const owner = doc.documentName === "ActiveEffect" ? doc.parent : doc;
  return !!owner?.testUserPermission?.(user, "OWNER");
}

/** Take one entry back; the line for the report ("" for none). */
async function undoEntry(e, doc) {
  if (!doc) return "";
  if (e.t === "effect") {
    const on = doc.parent ? shownName(doc.parent) : "";
    if (doc.documentName !== "ActiveEffect") return "";
    await doc.delete();
    return `${doc.name} off${on ? ` ${on}` : ""}`;
  }
  if (e.t === "conditions") {
    const data = (Array.isArray(e.effects) ? e.effects : []).slice(0, 30).filter(x => x && !doc.effects?.has?.(x._id));
    if (!data.length) return "";
    await doc.createEmbeddedDocuments("ActiveEffect", data, { keepId: true });
    return `${data.map(x => x.name).join(", ")} back on ${shownName(doc)}`;
  }
  if (e.t === "work" || e.t === "workback") {
    const L = await import("./ledgers.mjs");
    const list = doc.getFlag?.(SYS, "workshop") ?? [];
    if (e.t === "work") {
      const x = list.find(w => w.id === e.id);
      if (!x) return "";
      await L.endWork(doc, e.id);
      return `${x.name} off the Workshop list`;
    }
    if (!e.entry?.id || list.some(w => w.id === e.entry.id)) return "";
    await doc.setFlag(SYS, "workshop", [...list, e.entry]);
    return `${e.entry.name} on the Workshop list again`;
  }
  if (e.t === "qty" || e.t === "charges") return itemBack(e, doc);
  if (e.t === "made") {
    if (doc.documentName !== "Item") return "";
    await doc.delete();
    return `${e.label || doc.name} gone again`;
  }
  if (e.t === "summon") {
    const S = await import("./summons.mjs");
    const name = await S.undoSummon(doc, S.recKey(e.key), Array.isArray(e.tokens) ? e.tokens : []);
    return name ? `${name} gone` : "";
  }
  if (e.t === "form") {
    const { revertTransform } = await import("./transform.mjs");
    if (doc.getFlag?.(SYS, "transform")) await revertTransform(doc);
    return "";
  }
  const c = undoChange(e, doc);
  if (!c) return "";
  // Marked as an Undo: HP going down isn't a fresh hit, and uses back to full aren't a rest.
  await doc.update(c.update, { arneyanUndo: true });
  return c.line;
}

/** Some of a stack, or a wand's charges, back on whoever used it: on the item, or on one made again if it's gone. */
async function itemBack(e, actor) {
  const data = e.item, n = Math.max(0, Math.floor(Number(e.n) || 0));
  if (actor.documentName !== "Actor" || !data?._id || !n) return "";
  const item = actor.items.get(data._id), what = e.label || data.name;
  if (e.t === "qty") {
    if (item) await item.update({ "system.quantity": (Number(item.system.quantity) || 0) + n }, { arneyanUndo: true });
    else await actor.createEmbeddedDocuments("Item", [{ ...data, system: { ...data.system, quantity: n } }], { keepId: true, arneyanUndo: true });
    return `${n} ${what} back`;
  }
  const max = Number((item ?? data).system?.charges?.max) || 0;
  if (item) {
    const now = Number(item.system.charges?.value) || 0, to = Math.min(max, now + n);
    if (to === now) return "";
    await item.update({ "system.charges.value": to }, { arneyanUndo: true });
    return `${to - now} charge${to - now === 1 ? "" : "s"} of ${what} back`;
  }
  // It crumbled on its last charge: whole again, with the charges it had.
  await actor.createEmbeddedDocuments("Item", [data], { keepId: true, arneyanUndo: true });
  const had = Number(data.system?.charges?.value) || n;
  return `${what} back, with ${had} charge${had === 1 ? "" : "s"}`;
}

/** May this user take the card's use back: the GM, whoever posted it, or the creature's owner. */
export function mayUndoCard(message, user = game.user) {
  if (user?.isGM || message.author?.id === user?.id) return true;
  try { return !!ChatMessage.getSpeakerActor(message.speaker)?.testUserPermission?.(user, "OWNER"); } catch { return false; }
}

/**
 * The reports of effects applied from this card, still on. Only effects (HP keeps its own Undo), and a player's own
 * report only over creatures that player may change, so a made-up one does nothing.
 */
async function linkedReports(message) {
  const out = [];
  for (const m of game.messages.contents) {
    const g = m.flags?.[SYS];
    if (g?.useCard !== message.id || !g.undo?.length || g.undone || !g.undo.every(e => Array.isArray(e?.effects))) continue;
    const on = await Promise.all(g.undo.map(e => fromUuid(String(e.uuid)).catch(() => null)));
    if (on.every(a => mayUndo(a, m.author))) out.push({ m, on });
  }
  return out;
}

/** A switch used again since: this card's Undo gives its use back but leaves the later one on. */
function switchedSince(message, uuid) {
  const all = game.messages.contents, at = all.indexOf(message);
  return at >= 0 && all.slice(at + 1).some(m => { const g = m.flags?.[SYS]; return !g?.spentUndone && (g?.spent ?? []).some(e => e?.t === "active" && e.uuid === uuid); });
}

/** Cards being taken back now (each is drawn twice, and the GM's client also works for the players). */
const undoing = new Set();

/**
 * Take a use back: what it spent returns, what it put on its user comes off, and the effects applied from its card
 * come off too (their own
 * reports). HP already applied keeps its own Undo. `by`: the user asking (a player, when the
 * GM's client does it for them). True once done or handed to the GM.
 */
export async function undoUse(message, { by = game.user } = {}) {
  if (!message?.id || undoing.has(message.id)) return false;
  undoing.add(message.id);
  try { return await undoNow(message, by); } finally { undoing.delete(message.id); }
}

async function undoNow(message, by) {
  const f = message?.flags?.[SYS];
  if (!Array.isArray(f?.spent) || !f.spent.length || f.spentUndone || !mayUndoCard(message, by)) return false;
  const list = [];
  for (const e of f.spent.slice(0, 40)) list.push({ e, doc: await fromUuid(String(e?.uuid ?? "")).catch(() => null) });
  const barred = list.find(x => !mayUndo(x.doc, by));
  if (barred) { if (by === game.user) ui.notifications.warn(`Only ${barred.doc.parent?.name ?? barred.doc.name ?? "that card"}'s owner or the GM can undo this.`); return false; }
  // Something made and used already: its use first, or it would have been free.
  const used = list.find(x => (x.e?.t === "work" && x.doc && !(x.doc.getFlag?.(SYS, "workshop") ?? []).some(w => w.id === x.e.id)) || (x.e?.t === "made" && !x.doc)
    || (x.e?.t === "flag" && x.e.must && x.doc && !stillSet(x.e, x.doc)));
  if (used) { if (by === game.user) ui.notifications.warn("What it made is used or gone already. Undo its use first."); return false; }
  // Creatures it called, still there: only the active GM's client can send them away, so it does the whole Undo.
  const called = list.some(x => x.e?.t === "summon" && (x.doc?.flags?.[SYS]?.[x.e.key]?.tokenIds ?? []).some(id => (x.e.tokens ?? []).includes(id)));
  if (called && !game.users.activeGM?.isSelf) {
    if (!game.users.activeGM) { ui.notifications.warn("No GM is connected to undo that."); return false; }
    game.socket.emit(`system.${SYS}`, { action: "undoUse", messageId: message.id });
    return true;
  }
  // The effects its Apply buttons put on others, whoever pressed them.
  const linked = await linkedReports(message);
  // A card the GM's client posted (Wild Shape), or something that isn't this user's to change: the GM's client does it all.
  if (!game.user.isGM && (!message.canUserModify(game.user, "update") || list.some(x => x.doc && x.doc.isOwner === false)
    || linked.some(({ m, on }) => !m.canUserModify(game.user, "update") || on.some(a => a && !a.isOwner)))) {
    if (!game.users.activeGM) { ui.notifications.warn("No GM is connected to undo that."); return false; }
    game.socket.emit(`system.${SYS}`, { action: "undoUse", messageId: message.id });
    return true;
  }
  if (message.flags?.[SYS]?.spentUndone) return false;
  // Marked first, so two clicks (or two people) can't give it back twice.
  await message.setFlag(SYS, "spentUndone", true);
  const chat = await import("./chat.mjs");
  if (linked.length) await chat.undoReports(linked.map(x => x.m));
  const lines = [];
  // A shape first: its use then goes back on the creature's own sheet. Then the creatures it called, before the
  // concentration that holds them.
  const rank = x => (x.e.t === "form" ? 0 : x.e.t === "summon" ? 1 : 2);
  list.sort((a, b) => rank(a) - rank(b));
  // Numbers and flags changed twice in one use go back last first.
  const twice = x => ["stat", "flag"].includes(x.e.t), back = list.filter(twice).reverse();
  for (const x of list.map(y => (twice(y) ? back.shift() : y))) {
    const { e } = x;
    if (restedSince(e, x.doc, message._stats?.createdTime ?? message.timestamp)) continue;
    if (e.t === "active" && switchedSince(message, e.uuid)) continue;
    // Looked up afresh: taking one thing off can take another with it (concentration and what it held).
    try { const line = await undoEntry(e, await fromUuid(String(e.uuid ?? "")).catch(() => null)); if (line) lines.push(line); } catch (err) { console.warn("Arneyan | undo", err); }
  }
  chat.report({ source: "Undo", what: cardTitle(message), speaker: message.speaker, whisper: message.whisper?.length ? [...message.whisper] : null }, lines.length ? lines : ["nothing left to give back"], "rotate-left");
  return true;
}

/** A card's title, from its header. */
function cardTitle(message) {
  const m = `${message.flavor ?? ""}${message.content ?? ""}`.match(/class="arn-card-title"[^>]*>([\s\S]*?)<\/header>/);
  const t = m ? m[1].replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim() : "";
  if (!t) return "";
  const d = globalThis.document?.createElement?.("textarea");
  if (d) d.innerHTML = t;
  return d?.value || t;
}

/** The card's foot: who its buttons go to (chat.mjs fills it in) and Undo. */
export function useFoot(message, html, { goes = null } = {}) {
  const f = message.flags?.[SYS] ?? {};
  const card = html.querySelector?.(".arn-card");
  if (!card || html.querySelector(".arn-use-foot")) return;
  const undo = Array.isArray(f.spent) && f.spent.length > 0 && mayUndoCard(message);
  if (f.spentUndone) {
    card.classList.add("arn-undone");
    // An attack stays rolled: only its use came back.
    if (f.kind !== "attack") card.querySelectorAll("button").forEach(b => { b.disabled = true; });
  }
  if (!goes && !undo && !f.spentUndone && !f.noUndo) return;
  const foot = document.createElement("div");
  foot.className = "arn-use-foot";
  if (goes && !f.spentUndone) foot.append(goes);
  if (f.spentUndone) foot.insertAdjacentHTML("beforeend", `<span class="arn-undone-note"><i class="fa-solid fa-rotate-left" inert></i> Undone</span>`);
  else if (undo) {
    foot.insertAdjacentHTML("beforeend", `<button type="button" class="arn-undo-use" data-tooltip="Give back what this use spent and take off what it put on. HP already applied has its own Undo."><i class="fa-solid fa-rotate-left" inert></i> Undo</button>`);
    const b = foot.querySelector(".arn-undo-use");
    b.addEventListener("click", async ev => {
      ev.preventDefault();
      b.disabled = true;
      let ok = false;
      try { ok = await undoUse(message); } catch (err) { console.error("Arneyan |", err); ui.notifications.error(err.message); }
      if (!ok) b.disabled = false;
    });
  } else if (f.noUndo) foot.insertAdjacentHTML("beforeend", `<span class="arn-tiny arn-muted">${esc(f.noUndo)}</span>`);
  card.append(foot);
}
