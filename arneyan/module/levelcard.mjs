/**
 * The level-up card (the Sheet & Card Standard, R-F67 part 3): one card a level, listing all that came with it: new
 * features, spells, slots, the picks made and those still to make, hit points and Luck. Posted as soon as the level is
 * taken; each pick made after it (a Feat, an Eldritch Invocation, an attribute) is written into the same card.
 */
import { optionPicks } from "./effects.mjs";

const SYS = "arneyan";
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
/** How long a pick left for later still goes on its level's card. */
const OPEN_MS = 30 * 60 * 1000;

/** actor id → { ids, picks, card, info, at }: the sheet before the level, then its card. */
const open = new Map();

/** A character's items and picks as they stand: what the card compares with afterwards. */
function snapshot(actor) {
  const items = [...(actor.items ?? [])];
  return { ids: new Set(items.map(i => i.id)), picks: new Map(items.map(i => [i.id, picksOf(i)])) };
}

/** What an item's choices hold: options, an attribute, weapons. */
function picksOf(i) {
  const s = i.system ?? {};
  const ab = globalThis.CONFIG?.ARNEYAN?.abilities ?? {};
  return [...(s.optionChoice?.options?.length ? optionPicks(s) : []), ...(s.abilityChoice?.options?.length > 1 && s.abilityChoice.value ? [ab[s.abilityChoice.value] ?? String(s.abilityChoice.value)] : []),
    ...(s.weaponChoice?.value ?? []).map(v => String(v ?? "").trim())].filter(Boolean);
}

/**
 * What a level brought, from the sheet before (`was`: { ids, picks }) and now: { features, spells, picked, left }.
 * `feats`: the character levels that gave a Feat; `waits(item)`: how many picks (or true) an item still wants. Pure.
 */
export function levelGains(items, was, { feats = [], waits = () => 0 } = {}) {
  const fresh = items.filter(i => !was.ids.has(i.id));
  const features = fresh.filter(i => i.type === "ability").map(i => i.name);
  const spells = fresh.filter(i => i.type === "spell" && i.flags?.[SYS]?.grantedSpell).map(i => i.name);
  const taken = fresh.filter(i => i.type === "feat");
  const picked = taken.map(i => `Feat: ${i.name}`);
  const left = feats.filter(l => !items.some(i => i.type === "feat" && Number(i.system?.levelTaken) === l)).map(l => `a Feat (level ${l})`);
  for (const i of items) {
    const before = was.picks.get(i.id) ?? [];
    const now = picksOf(i).filter(p => !before.includes(p));
    if (now.length) picked.push(`${i.name}: ${now.join(", ")}`);
    if (waits(i)) left.push(i.name);
  }
  return { features, spells, picked, left };
}

/** The card. `info`: { title, hp (list items, HTML), luck, luckNow, slots (HTML) }. */
export function levelCardHtml(info, g) {
  const row = (label, text) => (text ? `<li><strong>${label}:</strong> ${text}</li>` : "");
  return `<div class="arn-card arn-level-card"><header class="arn-card-title"><i class="fa-solid fa-circle-up"></i> <span>${esc(info.title)}</span></header>
    <ul>${row("New", g.features.map(esc).join(", "))}${row("Spells", g.spells.map(esc).join(", "))}${row("Slots", info.slots.join(", "))}${row("Picked", g.picked.map(esc).join("; "))}${row("Still to pick", g.left.map(esc).join(", "))}</ul>
    <ul>${info.hp.join("")}</ul><p>+${info.luck} Luck (now ${info.luckNow}).</p></div>`;
}

export function startLevelCard(actor) {
  if (actor?.type === "character") open.set(actor.id, { ...snapshot(actor), card: null, info: null, at: Date.now() });
}

async function gainsOf(actor, o) {
  const { needsOptionChoice, needsAbilityChoice, needsWeaponChoice } = await import("./documents.mjs");
  return levelGains([...actor.items], o, { feats: o.info.feats, waits: i => needsOptionChoice(i) || needsAbilityChoice(i) || needsWeaponChoice(i) });
}

/** Post the level's card, once its features and spells are on the sheet. */
export async function postLevelCard(actor, { cls, from, target, hp, luck, luckNow, slots, feats }, rolls = []) {
  const o = open.get(actor.id) ?? { ...snapshot(actor), at: Date.now() };
  open.set(actor.id, o);
  const name = cls.flags?.[SYS]?.displayName || cls.name;
  o.info = { title: `${actor.name}: ${name} ${target - from > 1 ? `${from + 1} to ${target}` : target}`, hp, luck, luckNow, slots, feats };
  const content = levelCardHtml(o.info, await gainsOf(actor, o));
  o.card = await ChatMessage.create({ speaker: ChatMessage.getSpeaker({ actor }), rolls, content });
  o.shown = content;
  return o.card;
}

/** Write the picks made since into the level's card. `done`: the level change is over (nothing left: the card is closed). */
export async function refreshLevelCard(actor, { done = false } = {}) {
  const o = open.get(actor?.id);
  if (!o) return;
  if (!o.info || Date.now() - o.at > OPEN_MS || !globalThis.game?.messages?.get?.(o.card?.id)) { if (done || o.info) open.delete(actor.id); return; }
  const g = await gainsOf(actor, o);
  const content = levelCardHtml(o.info, g);
  if (content !== o.shown) {
    o.shown = content;
    await o.card.update({ content }).catch(err => console.warn("Arneyan | level card", err));
  }
  if (done) o.done = true;
  if (o.done && !g.left.length) open.delete(actor.id);
}

/** A pick made later (from the sheet, or a question answered after the level): onto the card, if it's still open. */
const timers = new Map();
export function registerLevelCards() {
  const later = (item, userId) => {
    const actor = item?.parent;
    if (userId !== game.user.id || !open.get(actor?.id)?.done) return;
    clearTimeout(timers.get(actor.id));
    timers.set(actor.id, setTimeout(() => { timers.delete(actor.id); refreshLevelCard(actor).catch(err => console.warn("Arneyan | level card", err)); }, 400));
  };
  Hooks.on("updateItem", (item, changes, options, userId) => {
    if (["optionChoice", "abilityChoice", "weaponChoice"].some(k => foundry.utils.hasProperty(changes, `system.${k}`))) later(item, userId);
  });
  Hooks.on("createItem", (item, options, userId) => { if (item.type === "feat") later(item, userId); });
}
