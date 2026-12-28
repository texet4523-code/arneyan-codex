/**
 * The level-up card (the Sheet & Card Standard, R-F67 part 3): one card a level, listing all that came with it: new
 * features, spells, slots, the picks made and those still to make, hit points and Luck. Posted as soon as the level is
 * taken; each pick made after it (a Feat, an Eldritch Invocation, an attribute) is written into the same card.
 * 1st level's lists what the first-level windows added (kit, Feats, skills), and an ancestry has a card of its own the
 * same way: its attributes, traits and picks.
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
  // (Two due at one level, a Human's class and ancestry Feats: one taken leaves one.)
  const left = [...new Set(feats)].flatMap(l => Array(Math.max(0, feats.filter(x => x === l).length - items.filter(i => i.type === "feat" && Number(i.system?.levelTaken) === l).length)).fill(`a Feat (level ${l})`));
  for (const i of items) {
    const before = was.picks.get(i.id) ?? [];
    const now = picksOf(i).filter(p => !before.includes(p));
    if (now.length) picked.push(`${i.name}: ${now.join(", ")}`);
    if (waits(i)) left.push(i.name);
  }
  return { features, spells, picked, left };
}

/** An ancestry's traits, each by its name; a name that is only the start of its text, by its first words in full. Pure. */
export function traitNames(list) {
  return (list ?? []).map(t => (/…$/.test(t.name ?? "") ? String(t.text ?? "").split(/[.;]/)[0].trim() || t.name : t.name)).filter(Boolean);
}

/** The ancestry's card. `info`: { title, scores, moved, choice, family, traits }. Pure. */
export function ancestryCardHtml(info, g = { picked: [], left: [] }) {
  const row = (label, text) => (text ? `<li><strong>${esc(label)}:</strong> ${esc(text)}</li>` : "");
  return `<div class="arn-card arn-level-card"><header class="arn-card-title"><i class="fa-solid fa-person-rays"></i> <span>${esc(info.title)}</span></header>
    <ul>${row("Attributes", info.scores)}${row("Moved", info.moved)}${row(info.choice?.[0], info.choice?.[1])}${row("Family", info.family)}${row("Traits", (info.traits ?? []).join("; "))}${row("Picked", g.picked.join("; "))}${row("Still to pick", g.left.join(", "))}</ul></div>`;
}

/** The card. `info`: { title, hp (list items, HTML), luck, luckNow, slots (HTML) }. */
export function levelCardHtml(info, g) {
  const row = (label, text) => (text ? `<li><strong>${label}:</strong> ${text}</li>` : "");
  const luck = info.start !== undefined ? (info.start === null ? "" : `<p>Starting Luck <strong>${info.start}</strong>.</p>`) : `<p>+${info.luck} Luck (now ${info.luckNow}).</p>`;
  return `<div class="arn-card arn-level-card"><header class="arn-card-title"><i class="fa-solid fa-circle-up"></i> <span>${esc(info.title)}</span></header>
    <ul>${row("New", g.features.map(esc).join(", "))}${row("Spells", g.spells.map(esc).join(", "))}${row("Slots", info.slots.join(", "))}${row("Picked", g.picked.map(esc).join("; "))}${row("Skills", (g.skills ?? []).map(esc).join(", "))}${row("Still to pick", g.left.map(esc).join(", "))}</ul>
    <ul>${info.hp.join("")}</ul>${luck}</div>`;
}

export function startLevelCard(actor) {
  if (actor?.type === "character") running.set(actor.id, snapshot(actor));
}

/** A character's Starting Luck without what its Luck Feats add (Fated Survivor's +1). */
export const baseLuck = actor => (actor?.system?.luck ? Number(actor.system.luck.start) - [...(actor.items ?? [])].reduce((t, i) => t + (Number(i.flags?.[SYS]?.luck?.start) || 0), 0) : null);
/** Skills that fill a starting-skill place: all but a Knack of its own. */
export const placeSkills = items => [...(items ?? [])].filter(i => i.type === "skill" && i.system?.tier !== "knack").length;

/**
 * What 1st level's windows left for later (`info.first`, set by firstLevelCard) and is still missing: kits, skills, the
 * Knack, Starting Luck. Pure.
 */
export function firstLeft(first, items, luckStart) {
  if (!first) return [];
  const out = [], n = t => items.filter(i => i.type === t).length;
  const kits = Math.max(0, first.kits - n("kit"));
  if (kits) out.push(...(kits >= first.kitsLeft.length ? first.kitsLeft : [first.kitsLeft.join(" or ")]));
  const skills = Math.max(0, first.skills - (placeSkills(items) - first.skillsHad));
  if (skills) out.push(`${skills} starting skill${skills === 1 ? "" : "s"}`);
  if (first.knack && !items.some(i => i.type === "skill" && (i.system?.tier === "knack" || i.flags?.[SYS]?.knack))) out.push("a Knack");
  if (first.luck !== null && Number(luckStart) === Number(first.luck)) out.push(`Starting Luck (${first.luck} until you set it)`);
  return out;
}

async function gainsOf(actor, was, info) {
  const { needsOptionChoice, needsAbilityChoice, needsWeaponChoice } = await import("./documents.mjs");
  // An ancestry's traits and picks are on its own card.
  const anc = new Set([...actor.items].filter(i => i.type === "ancestry").map(i => i.id));
  const items = [...actor.items].filter(i => !anc.has(i.flags?.[SYS]?.grantedBy));
  const g = levelGains(items, was, { feats: info.feats, waits: i => needsOptionChoice(i) || needsAbilityChoice(i) || needsWeaponChoice(i) });
  if (info.first) {
    g.left.push(...firstLeft(info.first, items, baseLuck(actor)));
    g.skills = items.filter(i => i.type === "skill" && !was.ids.has(i.id)).map(i => (i.system?.tier === "knack" || i.flags?.[SYS]?.knack ? `${i.name} (Knack)` : i.name));
  }
  return g;
}

/** Post the level's card, once its features and spells are on the sheet. What it compares with goes in its flags. */
export async function postLevelCard(actor, { cls, from, target, hp, luck, luckNow, slots, feats }, rolls = []) {
  const was = running.get(actor.id) ?? snapshot(actor);
  const name = cls.flags?.[SYS]?.displayName || cls.name;
  const info = { title: `${actor.name}: ${name} ${target - from > 1 ? `${from + 1} to ${target}` : target}`, hp, luck, luckNow, slots, feats };
  return ChatMessage.create({ speaker: ChatMessage.getSpeaker({ actor }), rolls, content: levelCardHtml(info, await gainsOf(actor, was, info)),
    flags: { [SYS]: { level: { actorId: actor.id, clsId: cls.id, at: Number(actor.system?.level) || 0, ids: [...was.ids], picks: [...was.picks].filter(([, v]) => v.length), info } } } });
}

/**
 * 1st level's card, once its windows are done: the class's and kits' features, the Feats and skills taken, hit points
 * and Starting Luck (`start`: the number, null when it's left for later, "" when its roll was private). `skills`: the
 * names just taken; `first`: what the windows offered (firstLeft).
 */
export async function postFirstLevelCard(actor, cls, { hp = [], start = null, skills = [], feats = [], first = null } = {}) {
  await kitsIn(actor);
  const kits = () => actor.items.filter(i => i.type === "kit");
  const mine = new Set([cls.id, ...kits().map(k => k.id)]);
  // New at this level: what the class and its kits gave, the kits and the Feats. The ancestry's traits have their card.
  const ids = [...actor.items].filter(i => !["kit", "feat"].includes(i.type) && !(i.type === "skill" && skills.includes(i.name)) && !mine.has(i.flags?.[SYS]?.grantedBy) && !(i.type === "spell" && mine.has(i.flags?.[SYS]?.grantedSpell))).map(i => i.id);
  const info = { title: `${actor.name}: ${cls.flags?.[SYS]?.displayName || cls.name} 1`, hp, start: start === "" ? null : start, slots: [], feats, first };
  return ChatMessage.create({ speaker: ChatMessage.getSpeaker({ actor }), content: levelCardHtml(info, await gainsOf(actor, { ids: new Set(ids), picks: new Map() }, info)),
    flags: { [SYS]: { level: { actorId: actor.id, clsId: cls.id, at: 1, ids, picks: [], info } } } });
}

/** A kit just added brings its features a moment later: wait for them (a kit with none: a second at most). */
async function kitsIn(actor) {
  for (let n = 0; n < 10 && actor.items.some(k => k.type === "kit" && !actor.items.some(i => i.flags?.[SYS]?.grantedBy === k.id)); n++) await new Promise(r => setTimeout(r, 100));
}

/** An ancestry's picks so far, on the features it gave: { picked, left }. */
async function ancestryGains(actor, ancId) {
  const { needsOptionChoice, needsAbilityChoice, needsWeaponChoice } = await import("./documents.mjs");
  const items = [...actor.items].filter(i => i.flags?.[SYS]?.grantedBy === ancId);
  // Its own picks; the trait naming them is on the card already.
  return levelGains(items, { ids: new Set(items.map(i => i.id)), picks: new Map() }, { waits: i => needsOptionChoice(i) || needsAbilityChoice(i) || needsWeaponChoice(i) });
}

/** The ancestry's card, once it's set up. */
export async function postAncestryCard(actor, anc, info) {
  return ChatMessage.create({ speaker: ChatMessage.getSpeaker({ actor }), content: ancestryCardHtml(info, await ancestryGains(actor, anc.id)),
    flags: { [SYS]: { level: { kind: "ancestry", actorId: actor.id, ancId: anc.id, info } } } });
}

/** This character's last card of a kind, while it still has something to pick and still holds (its level, its ancestry). */
function openCard(actor, kind = "level") {
  const m = [...(game.messages?.contents ?? [])].reverse().find(x => { const l = x.flags?.[SYS]?.level; return l?.actorId === actor?.id && (l.kind ?? "level") === kind; });
  const l = m?.flags[SYS].level;
  if (!l || l.closed) return null;
  return (kind === "ancestry" ? actor.items.has(l.ancId) : Number(l.at) === (Number(actor.system?.level) || 0) && (!l.clsId || actor.items.has(l.clsId))) ? m : null;
}

/** Write the picks made since into the level's card. `done`: the level change is over. */
export async function refreshLevelCard(actor, { done = false } = {}) {
  if (done) running.delete(actor?.id);
  await Promise.all(["level", "ancestry"].map(kind => rewrite(actor, openCard(actor, kind))));
}

async function rewrite(actor, m) {
  if (!m?.canUserModify?.(game.user, "update")) return;
  const l = m.flags[SYS].level, anc = l.kind === "ancestry";
  if (!anc) await kitsIn(actor);
  // Starting Luck set since: on the card now.
  if (l.info.first && l.info.first.luck !== null && baseLuck(actor) !== Number(l.info.first.luck)) l.info = { ...l.info, start: actor.system.luck.start };
  const g = anc ? await ancestryGains(actor, l.ancId) : await gainsOf(actor, { ids: new Set(l.ids), picks: new Map(l.picks) }, l.info);
  const content = anc ? ancestryCardHtml(l.info, g) : levelCardHtml(l.info, g);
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
    const mine = m => m && (m.author?.active ? m.author.id === game.user.id : game.users.activeGM?.isSelf);
    if (!["level", "ancestry"].some(kind => mine(openCard(actor, kind)))) return;
    clearTimeout(timers.get(actor.id));
    timers.set(actor.id, setTimeout(() => { timers.delete(actor.id); if (!running.has(actor.id)) refreshLevelCard(actor).catch(err => console.warn("Arneyan | level card", err)); }, 400));
  };
  Hooks.on("updateItem", (item, changes) => {
    if (["optionChoice", "abilityChoice", "weaponChoice"].some(k => foundry.utils.hasProperty(changes, `system.${k}`))) later(item);
  });
  Hooks.on("createItem", item => { if (["feat", "kit", "skill"].includes(item.type)) later(item); });
  Hooks.on("updateActor", (actor, changes) => { if (foundry.utils.hasProperty(changes, "system.luck.start")) later({ parent: actor }); });
}
