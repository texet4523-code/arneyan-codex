/**
 * Rerolls on a d20 card (Character Creation: a Halfling's Lucky, a Half-Elf's Dual Heritage, a Gnome's Clever Fallback,
 * a Hobgoblin's Fortune's Favour, an Iiria Elf's Sea Legs; the Lucky feat). Under a roll that one of these could
 * reroll, the player whose character has it sees a button: it spends the use (or 1 Luck where the trait allows a
 * second use for Luck), rolls a new d20 and the new result stands. Nothing happens by itself.
 *
 * Fortune's Favour also works for an ally within 30ft: its button shows on the ally's card for the Hobgoblin's player.
 * A card only the GM's client can rewrite is rerolled there, through the socket.
 */
import { startReceipt, spendCard } from "./usecard.mjs";
import { outcomeFor, rerollD20, SECOND_KINDS } from "./rolls.mjs";
import { feetBetween } from "./qol.mjs";

const SYS = "arneyan";
const SOCKET = `system.${SYS}`;
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

/**
 * What can reroll what. `find`: the item on the character; `act`: its option, if the reroll is one; `kinds`: the rolls;
 * `when`: "fail" (a failed save or check, a missed attack, or one whose DC or AC isn't on the card) or "nat1";
 * `ability`: checks with that attribute only; `save`: that save only; `ally`: feet within which an ally's roll counts.
 */
export const REROLLS = [
  { label: "Lucky", find: i => i.type === "ability" && i.name === "Lucky" && i.system?.kind === "ancestry", kinds: ["attack", "check", "save", "skill"], when: "nat1" },
  { label: "Lucky (feat)", find: i => i.type === "feat" && i.name === "Lucky", kinds: ["attack", "check", "save", "skill"], when: "nat1" },
  { label: "Dual Heritage", find: i => i.type === "ability" && i.name === "Dual Heritage", kinds: ["check", "save", "skill"], when: "fail" },
  { label: "Clever Fallback", find: i => i.type === "ability" && i.name === "Clever Fallback", kinds: ["check", "skill"], ability: "int", when: "fail" },
  { label: "Sea Legs", find: i => i.type === "ability" && /^Subtype: Iiria Elf/i.test(i.name), act: "Sea Legs", kinds: ["save"], save: "ref", when: "fail" },
  { label: "Fortune's Favour", find: i => i.type === "ability" && i.name === "Fortune's Favour", kinds: ["attack", "save"], when: "fail", ally: 30 }
];

/** An ancestry trait that is a reroll (Lucky, Dual Heritage): its button comes up on the roll's card. */
export const rerollTrait = item => item?.system?.kind === "ancestry" && REROLLS.some(r => r.find(item));

/** Did the roll fail (or miss)? true, false, or null when the card has no DC or AC to tell. */
export function rollFailed(f) {
  const total = (Number(f.total) || 0) + (Number(f.luckBurned) || 0);
  if (f.kind === "attack" && (f.targets ?? []).length) {
    const known = f.targets.filter(t => t.ac !== null && t.ac !== undefined && t.ac !== "");
    if (!known.length) return f.natural === 1 ? true : null;
    return known.some(t => ["failure", "nat1"].includes(outcomeFor(total, f.natural, t.ac, "attack")));
  }
  if (f.target === null || f.target === undefined || f.target === "") return f.natural === 1 ? true : null;
  return ["failure", "nat1"].includes(outcomeFor(total, f.natural, f.target, f.kind));
}

/** Does this source apply to this card (its kind, attribute, save, and what happened)? */
export function sourceFits(src, f) {
  if (!f || !src.kinds.includes(f.kind) || f.autoFail) return false;
  if ((f.rerolled ?? []).includes(src.label)) return false;
  // "Reroll and must take the new result": once either Lucky has rerolled a card, neither rerolls it again.
  if (src.when === "nat1" && (f.rerolled ?? []).some(l => /^Lucky\b/.test(l))) return false;
  if (src.ability && f.ability !== src.ability) return false;
  if (src.save && f.save !== src.save) return false;
  if (src.when === "nat1") return Number(f.natural) === 1;
  return rollFailed(f) !== false;
}

/** The item's uses left (its own count, or the option's), and whether Luck can buy another. */
function canUse(item, act) {
  const c = item.usesCount;
  if (!c) return true;
  const cost = act ? Number(act.cost ?? 1) : 1;
  return c.value >= cost || (cost === 1 && item.luckUseLeft > 0);
}

/** The rerolls this user's characters could make on this card: [{ src, actor, item, act }]. */
export function rerollsFor(message, user = game.user) {
  const f = message?.flags?.[SYS];
  if (!f || !SECOND_KINDS.includes(f.kind)) return [];
  let roller = null;
  try { roller = f.actorUuid ? fromUuidSync(f.actorUuid) : ChatMessage.getSpeakerActor(message.speaker); } catch { roller = null; }
  if (!roller) return [];
  const mine = [...(game.actors?.contents ?? [])].filter(a => a.type === "character" && a.testUserPermission?.(user, "OWNER"));
  const out = [];
  for (const src of REROLLS) {
    if (!sourceFits(src, f)) continue;
    // Your own roll, or (Fortune's Favour) an ally's within range: on your side, never an enemy's.
    const who = src.ally ? mine.filter(a => a === roller || a.id === roller.id || (allies(a, roller) && nearEnough(a, roller, src.ally))) : mine.filter(a => a === roller || a.id === roller.id);
    for (const actor of who) {
      const item = actor.items.find(src.find);
      if (!item) continue;
      const act = src.act ? (item.availableActivities ?? item.system?.activities ?? []).find(a => a.name === src.act) ?? null : null;
      if (src.act && !act) continue;
      if (!canUse(item, act)) continue;
      out.push({ src, actor, item, act });
    }
  }
  return out;
}

/** On the same side: their tokens' dispositions match (and aren't neutral). */
export function allies(a, b) {
  const da = (a.getActiveTokens?.()?.[0]?.document ?? a.prototypeToken)?.disposition ?? 0;
  const db = (b.token ?? b.getActiveTokens?.()?.[0]?.document ?? b.prototypeToken)?.disposition ?? 0;
  return da !== 0 && da === db;
}

/** Two creatures within `feet` of each other on the scene being viewed (an ally's roll for Fortune's Favour). */
function nearEnough(a, b, feet) {
  const ta = a.getActiveTokens?.()?.[0]?.document, tb = b.token ?? b.getActiveTokens?.()?.[0]?.document;
  if (!ta || !tb || ta.parent !== tb.parent) return false;
  return feetBetween(ta, tb) <= feet;
}

/** "Vex's roll", for the reroll's card. */
const rolledBy = message => { const n = message.speaker?.alias; return n ? `${n}'s roll` : "that roll"; };

/** Spend the use (or Luck, asked), then reroll the card here or on the GM's client. */
async function useReroll(message, { src, actor, item, act }) {
  // Already rerolled by this (the card changed since it was drawn): nothing is spent.
  if (!sourceFits(src, game.messages?.get?.(message.id)?.flags?.[SYS] ?? message.flags?.[SYS])) return false;
  startReceipt(item);
  const n = act ? Number(act.cost ?? 1) : 1, before = item.usesCount;
  if (act) {
    if (!(await item._spendFor(act))) return false;
  } else if (!(await item._spendUses(1))) return false;
  // What it cost, on its own card (R-F67): the card rerolled only says who rerolled it.
  await spendCard(item, { cost: item._costLine(before, before ? n : 0), text: `${actor.name} rerolls the d20 on ${rolledBy(message)}.`, noUndo: "The die is rolled: no Undo.",
    whisper: message.whisper?.length ? [...message.whisper] : null }).catch(err => console.warn("Arneyan | reroll", err));
  const by = actor.id === (ChatMessage.getSpeakerActor(message.speaker)?.id) ? "" : actor.name;
  if (message.canUserModify(game.user, "update")) await rerollD20(message, src.label, by);
  else if (game.users?.activeGM) game.socket.emit(SOCKET, { action: "rerollCard", messageId: message.id, source: REROLLS.indexOf(src), actorUuid: actor.uuid, itemId: item.id });
  else { ui.notifications.warn("No GM is here to change that card: the use is spent, so roll the d20 again by hand."); return true; }
  return true;
}

/** The GM's client: a reroll a player paid for on a card only the GM can rewrite. */
export async function rerollFor(msg, senderId) {
  const sender = game.users.get(senderId);
  const message = game.messages.get(String(msg.messageId ?? ""));
  const actor = await fromUuid(String(msg.actorUuid ?? "")).catch(() => null);
  if (!sender || !message || !actor?.testUserPermission(sender, "OWNER")) return null;
  const src = REROLLS[Number(msg.source)];
  if (!src || !actor.items.get(String(msg.itemId ?? "")) || !sourceFits(src, message.flags?.[SYS])) return null;
  // Fortune's Favour for someone else: an ally's roll only.
  let roller = null;
  try { roller = ChatMessage.getSpeakerActor(message.speaker); } catch { roller = null; }
  if (src.ally && roller && roller.id !== actor.id && !allies(actor, roller)) return null;
  return rerollD20(message, src.label, roller && roller.id !== actor.id ? actor.name : "");
}

export function registerRerolls() {
  Hooks.on("renderChatMessageHTML", (message, html) => {
    let list = [];
    try { list = rerollsFor(message); } catch (err) { console.warn("Arneyan | rerolls", err); }
    if (!list.length) return;
    const row = document.createElement("div");
    row.className = "arn-rerolls arn-dmg-buttons";
    row.innerHTML = list.map((r, i) => {
      const c = r.item.usesCount;
      const left = c ? (c.value > 0 ? ` (${c.value} left)` : " (1 Luck)") : "";
      const who = r.actor.id === (ChatMessage.getSpeakerActor(message.speaker)?.id) ? "" : ` for ${r.actor.name}`;
      return `<button type="button" class="arn-reroll" data-index="${i}" data-tooltip="${esc(r.src.when === "nat1" ? "Reroll the natural 1; the new roll stands" : "Reroll it; the new roll stands")}"><i class="fa-solid fa-dice-d20"></i> ${esc(r.src.label)}${esc(who)}${esc(left)}</button>`;
    }).join("");
    (html.querySelector(".arn-card") ?? html).append(row);
    row.querySelectorAll(".arn-reroll").forEach(btn => btn.addEventListener("click", async ev => {
      ev.preventDefault();
      const r = list[Number(btn.dataset.index)];
      if (!r) return;
      row.querySelectorAll("button").forEach(b => { b.disabled = true; });
      try { await useReroll(message, r); } catch (err) { console.error("Arneyan | reroll", err); ui.notifications.error(err.message); }
      finally { row.querySelectorAll("button").forEach(b => { b.disabled = false; }); }
    }));
  });
  Hooks.once("ready", () => game.socket.on(SOCKET, (m, id) => {
    if (m?.action === "rerollCard" && game.users.activeGM?.isSelf) rerollFor(m, id).catch(err => console.error("Arneyan | reroll", err));
  }));
}
