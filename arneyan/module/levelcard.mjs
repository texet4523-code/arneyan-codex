/**
 * The level-up card (the Sheet & Card Standard, R-F67 part 3): one card a level, listing all that came with it: new
 * features, spells, slots, the picks made and those still to make, hit points and Luck. Posted as soon as the level is
 * taken; each pick made after it (a Feat, an Eldritch Invocation, an attribute) is written into the same card.
 */
import { optionPicks } from "./effects.mjs";

const SYS = "arneyan";
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
/** Level changes under way on this client: actor id → the sheet before it. The card itself keeps the rest in its flags. */
const running = new Map();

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
  const features = fresh.filter(i => i.type === "ability" && i.flags?.[SYS]?.grantedBy).map(i => i.name);
  const spells = fresh.filter(i => i.type === "spell" && i.flags?.[SYS]?.grantedSpell).map(i => i.name);
  const taken = fresh.filter(i => i.type === "feat");
  const picked = [...fresh.filter(i => i.type === "kit").map(i => `Kit: ${i.name}`), ...taken.map(i => `Feat: ${i.name}`)];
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
  if (actor?.type === "character") running.set(actor.id, snapshot(actor));
}

async function gainsOf(actor, was, info) {
  const { needsOptionChoice, needsAbilityChoice, needsWeaponChoice } = await import("./documents.mjs");
  return levelGains([...actor.items], was, { feats: info.feats, waits: i => needsOptionChoice(i) || needsAbilityChoice(i) || needsWeaponChoice(i) });
}

/** Post the level's card, once its features and spells are on the sheet. What it compares with goes in its flags. */
export async function postLevelCard(actor, { cls, from, target, hp, luck, luckNow, slots, feats }, rolls = []) {
  const was = running.get(actor.id) ?? snapshot(actor);
  const name = cls.flags?.[SYS]?.displayName || cls.name;
  const info = { title: `${actor.name}: ${name} ${target - from > 1 ? `${from + 1} to ${target}` : target}`, hp, luck, luckNow, slots, feats };
  return ChatMessage.create({ speaker: ChatMessage.getSpeaker({ actor }), rolls, content: levelCardHtml(info, await gainsOf(actor, was, info)),
    flags: { [SYS]: { level: { actorId: actor.id, at: Number(actor.system?.level) || 0, ids: [...was.ids], picks: [...was.picks].filter(([, v]) => v.length), info } } } });
}

/** This character's last level card, while it still has something to pick and that's still its level; else null. */
function openCard(actor) {
  const m = [...(game.messages?.contents ?? [])].reverse().find(x => x.flags?.[SYS]?.level?.actorId === actor?.id);
  const l = m?.flags[SYS].level;
  return l && !l.closed && Number(l.at) === (Number(actor.system?.level) || 0) ? m : null;
}

/** Write the picks made since into the level's card. `done`: the level change is over. */
export async function refreshLevelCard(actor, { done = false } = {}) {
  if (done) running.delete(actor?.id);
  const m = openCard(actor);
  if (!m?.canUserModify?.(game.user, "update")) return;
  const l = m.flags[SYS].level;
  const g = await gainsOf(actor, { ids: new Set(l.ids), picks: new Map(l.picks) }, l.info);
  const content = levelCardHtml(l.info, g);
  await m.update({ content, ...(g.left.length ? {} : { [`flags.${SYS}.level.closed`]: true }) }).catch(err => console.warn("Arneyan | level card", err));
}

/**
 * A pick made later (from the sheet, or a question answered after the level), by anyone: written by the card's author,
 * or by the GM when the author isn't here.
 */
const timers = new Map();
export function registerLevelCards() {
  const later = item => {
    const actor = item?.parent;
    if (actor?.type !== "character" || running.has(actor.id)) return;
    const m = openCard(actor);
    if (!m || !(m.author?.active ? m.author.id === game.user.id : game.users.activeGM?.isSelf)) return;
    clearTimeout(timers.get(actor.id));
    timers.set(actor.id, setTimeout(() => { timers.delete(actor.id); if (!running.has(actor.id)) refreshLevelCard(actor).catch(err => console.warn("Arneyan | level card", err)); }, 400));
  };
  Hooks.on("updateItem", (item, changes) => {
    if (["optionChoice", "abilityChoice", "weaponChoice"].some(k => foundry.utils.hasProperty(changes, `system.${k}`))) later(item);
  });
  Hooks.on("createItem", item => { if (["feat", "kit"].includes(item.type)) later(item); });
}
