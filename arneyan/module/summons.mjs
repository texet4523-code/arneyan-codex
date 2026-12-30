/**
 * Summoning (Drop 4). Spellcasting in Arneyan, "Summoned and conjured attackers": unless a spell or feature says
 * otherwise you can have only one spell-made attacker at a time (a summoned creature, or the group from one
 * summoning); casting another ends the first. Summoned creatures act straight after you in the initiative order
 * and obey your spoken commands. Familiars and mounts do not count (see companions.mjs).
 *
 * A summoning spell's chat card (and the Warlock's Pact Summons card) gets a Summon button. The caster picks
 * creatures from the Bestiary within the spell's limits; the GM's client places them beside the caster, owned by
 * the caster's players, adds them to the caster's combat straight after the caster, and ends the caster's previous
 * summon. They go when the spell's duration runs out (combat rounds or the world clock), when concentration ends,
 * when they drop to 0 HP, or when dismissed.
 *
 * The caster keeps a record in flags.arneyan.summon: { id, name, source, kind, tier, sceneId, tokenIds, actorIds,
 * endsAt, expires: { combat, round, turn }, concentration }.
 */
import { appendSpent, costHtml, costText, noteSpend, slotCost, spendCard, spentFlags, startReceipt } from "./usecard.mjs";
import { shownName } from "./names.mjs";
import { ARNEYAN } from "./config.mjs";
import { formatSpan, MINUTE, HOUR, ROUND, roundSeconds } from "./worldtime.mjs";
import { PACT_DATA } from "./pact-data.mjs";

const SYS = "arneyan";
const SOCKET = `system.${SYS}`;
const FOLDER = "Summoned";
const MONSTERS = `${SYS}.monsters`;
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

/* -------------------------------------------- */
/*  What each summoning gives (from its text)   */
/* -------------------------------------------- */

/**
 * The summoning spells, from their text in the Spells compendium. Each option is one way of casting it:
 *   max         highest creature Level
 *   count       how many ("1", or dice rolled when it is cast: "1d4+1", all the same creature)
 *   totalLevels the creatures' Levels may add up to the caster level, to this cap (Summon Animals)
 *   filter      which creatures fit: any, animal (beasts), animalOrPlant, elemental, extraplanar, or a list of names
 * duration: n units, per caster level or not. concentration: ends with the caster's concentration.
 */
export const SUMMON_SPELLS = {
  "Summon Lesser Monster": { filter: "any", duration: { n: 1, unit: "minute", perLevel: true },
    options: [{ label: "One creature of Level 3 or lower", max: 3, count: "1" }, { label: "1d4+1 creatures of Level 1 or lower", max: 1, count: "1d4+1" }],
    note: "Animals, vermin or monsters with no spellcasting, summoning or at-will magic. They vanish at 0 HP." },
  "Summon Monster": { filter: "any", duration: { n: 1, unit: "minute", perLevel: true },
    options: [{ label: "One creature of Level 6 or lower", max: 6, count: "1" }, { label: "1d3 creatures of Level 3 or lower", max: 3, count: "1d3" }],
    note: "They act on your initiative, follow spoken commands and vanish at 0 HP." },
  "Summon Greater Monster": { filter: "any", duration: { n: 1, unit: "minute", perLevel: true },
    options: [{ label: "One non-unique monster of Level 12 or lower", max: 12, count: "1" }],
    note: "It will not take suicidal orders, and the spell ends early if you are Incapacitated." },
  "Summon Animals": { filter: "animal", duration: { n: 1, unit: "minute", perLevel: true },
    options: [{ label: "Natural animals of Level 4 or lower each, Levels adding up to your level (max 12)", max: 4, totalLevels: 12 }],
    note: "They act on your initiative, follow spoken commands and vanish at 0 HP." },
  "Summon Beasts or Plants": { filter: "animalOrPlant", duration: { n: 1, unit: "minute", perLevel: true },
    options: [{ label: "Animals or animate plants of Level 6 or lower each, Levels adding up to your level (max 14)", max: 6, totalLevels: 14 }],
    note: "They act on your initiative, follow spoken commands and vanish at 0 HP." },
  "Summon Elemental": { filter: "elemental", duration: { n: 1, unit: "minute", perLevel: true },
    options: [{ label: "One elemental (air, earth, fire or water) of Level 10 or lower", max: 10, count: "1" }],
    note: "If you are Incapacitated it attacks the nearest creature." },
  "Summon Elemental Swarm": { filter: "elemental", duration: { n: 1, unit: "minute", perLevel: true },
    options: [{ label: "1d4+1 elementals of one type, each of Level 10 or lower", max: 10, count: "1d4+1" }],
    note: "They act as one group." },
  "Summon Planar Ally": { filter: "extraplanar", duration: { n: 1, unit: "hour", perLevel: true },
    options: [{ label: "One extraplanar creature of Level 16 or lower", max: 16, count: "1" }],
    note: "Aligned with your deity or alignment. It performs one task for 10 gp per Level, refuses suicidal tasks and leaves if unpaid or attacked." },
  // Animate Objects (0.10.43): the objects the spell describes, as two Bestiary creatures made from its numbers
  // (build_animated.py): up to one per two caster levels, a Large one counting as two.
  "Animate Objects": { filter: ["Animated Object", "Animated Object, Large"], duration: { n: 1, unit: "round", perLevel: true },
    options: [{ label: "Objects up to 1 per two levels (a Large object counts as 2)", max: 99, units: { per: 2, weights: { "Animated Object, Large": 2 } } }],
    note: "Each obeys you and attacks one creature within reach each round, hitting automatically." },
  // Summon Swarm isn't here: the spell's swarm is a 10ft area that deals 1d6 (Reflex halves), placed with Place area.
};

/** Spell-made attackers with no creature to place (Spellcasting in Arneyan): casting one still ends the last summon. */
export const ATTACKER_SPELLS = ["Spiritual Weapon", "Mordenkainen's Sword", "Mordenkainen's Faithful Hound", "Bigby's Hand", "Shadow Monsters", "Changestaff"];
/** Old names a GM may keep on a sheet (HB v0.10.114: the three Bigby's hands are one Bigby's Hand). */
export const ATTACKER_OLD_NAMES = ["Bigby's Interposing Hand", "Bigby's Clenched Fist", "Bigby's Crushing Hand"];

/**
 * The Warlock's patron paths (Book III, Shared Summons, HB v0.10.103; built into pact-data.mjs): each path's patrons
 * (kits) and three servants a tier, Striker, Warden and Trickster, with the HP and AC the table gives (summons use
 * its stats, not the Bestiary's) and each one's Arrival (Pact of the Chain).
 */
export const PACT_PATHS = PACT_DATA;
/** Servants with double the damage dice of their Bestiary blocks (the table already shows them doubled): Tier 1 and 2
 * (HB 0.10.108). Tier 3 servants, and a Tier 4 servant of Level 9 or lower, have double HP but their own dice; every
 * servant's HP is the table's. `level` is kept for callers. */
export const pactDoubled = (tier, level = 99) => tier <= 2;
/** Warlock level each tier unlocks at, and the slot level it spends (Tier 4 needs Pact Summons (Tier 4): a 5th-level slot). */
export const PACT_TIERS = [{ tier: 1, level: 3, slot: 1 }, { tier: 2, level: 6, slot: 2 }, { tier: 3, level: 9, slot: 3 }, { tier: 4, level: 15, slot: 5 }];
/** A combat summons lasts 1 minute, a ritual summons (10 minutes to call) 1 hour. */
export const PACT_MODES = { combat: { label: "Combat summons (your action, 1 minute)", seconds: MINUTE }, ritual: { label: "Ritual summons (10 minutes, lasts 1 hour)", seconds: HOUR },
  bound: { label: "Persistent Summon (a combat summons of your highest tier, no slot)", seconds: MINUTE } };
/** Lasting Summons (an invocation, from 6th): combat summons last 10 minutes, ritual summons 8 hours. */
const LASTING = { combat: 10 * MINUTE, bound: 10 * MINUTE, ritual: 8 * HOUR };

/** A Warlock's path from their kit's name ("Asmodeus (Warlock)"), or "". */
export function pactPath(kitNames = []) {
  for (const n of kitNames) {
    const base = String(n).replace(/\s*\(Warlock\)\s*$/i, "").trim();
    for (const [k, p] of Object.entries(PACT_PATHS)) if (p.kits.includes(base)) return k;
  }
  return "";
}

/** The tiers a Warlock can call: unlocked by level (and Tier 4 by its own feature). */
export function pactTiers(warlockLevel, hasTier4 = false) {
  return PACT_TIERS.filter(t => warlockLevel >= t.level && (t.tier < 4 || hasTier4));
}

/** The Warlock's Pact, from its kit ("Pact of the Chain (Warlock)"): chain, sculptor, blade or "". */
export function pactKind(kitNames = []) {
  for (const n of kitNames) {
    const m = /^pact of the (chain|sculptor|blade)\b/i.exec(String(n));
    if (m) return m[1].toLowerCase();
  }
  return "";
}

/** Persistent Summons a day (HB v0.10.136, once Bound Servant): one (two from 10th), and one more with the Pact of the Chain's Bound Command. */
export const boundServants = (warlockLevel, pact = "") => (warlockLevel >= 3 ? (warlockLevel >= 10 ? 2 : 1) + (pact === "chain" ? 1 : 0) : 0);

/**
 * The tiers open to each way of calling (HB v0.10.136: only the Pact of the Chain has Pact Summons): a Persistent
 * Summon is always the highest tier; a combat or ritual summons any tier unlocked. No tiers without the Chain.
 */
export function pactTiersFor(mode, warlockLevel, { hasTier4 = false, pact = "" } = {}) {
  if (pact && pact !== "chain") return [];
  const open = pactTiers(warlockLevel, hasTier4);
  if (!open.length) return [];
  const top = open[open.length - 1].tier;
  if (mode === "bound") return open.filter(t => t.tier === top);
  return open;
}

/** Call the Rabble's minions (Pact of the Chain, HB v0.10.132): two, three from 7th, four from 11th. Pure. */
export const rabbleCount = warlockLevel => (warlockLevel >= 11 ? 4 : warlockLevel >= 7 ? 3 : 2);

/** The Eldritch Invocations a character has picked (names). */
function invocationsOf(actor) {
  const it = actor?.items?.find?.(i => i.name === "Eldritch Invocations");
  const picked = it?.system?.optionChoice?.value ?? [];
  return new Set(Array.isArray(picked) ? picked : []);
}

/** Can a slain servant be called again? Not until a long rest; a Chain servant once the encounter ends. */
export function pactSlainBlocks(actor) {
  const slain = actor?.getFlag?.(SYS, "pactSlain");
  if (!slain) return false;
  if (!String(slain).startsWith("encounter")) return true;
  // "encounter:<combat id>": only while that fight goes on (no id: any fight the summoner is in).
  const id = String(slain).split(":")[1] ?? "";
  if (id) return !!game.combats?.get?.(id)?.started;
  return (game.combats?.contents ?? []).some(c => c.started && c.combatants.some(cb => cb.actorId === actor.id || cb.actor === actor));
}

/** A creature's Level as a number: ½ and ¼ count as halves and quarters. */
export function creatureLevel(level, levelText = "") {
  if (levelText === "½") return 0.5;
  if (levelText === "¼") return 0.25;
  return Number(level) || 0;
}

/** Does a Bestiary entry fit the spell's kind of creature? */
export function fitsFilter(filter, entry) {
  const type = String(entry.type ?? "").toLowerCase();
  const name = String(entry.name ?? "");
  if (Array.isArray(filter)) return filter.includes(name);
  switch (filter) {
    case "animal": return type.startsWith("beast") && !type.includes("swarm");
    case "animalOrPlant": return (type.startsWith("beast") && !type.includes("swarm")) || type.includes("plant");
    case "elemental": return /^(air|earth|fire|water) elemental$/i.test(name);
    case "extraplanar": return /fiend|celestial|elemental/.test(type);
    default: return true;
  }
}

/** The Bestiary entries (index rows {uuid, name, img, level, levelText, type}) an option allows. */
export function candidates(spec, option, index) {
  return index.filter(e => fitsFilter(spec.filter, e) && creatureLevel(e.level, e.levelText) <= (option.max ?? 99))
    .sort((a, b) => creatureLevel(a.level, a.levelText) - creatureLevel(b.level, b.levelText) || a.name.localeCompare(b.name));
}

/**
 * Check what a caster picked against the option: [{entry, count}]. Returns "" when it's fine, or why not.
 * For a dice count ("1d4+1") one creature is picked and the number is rolled later.
 */
export function checkPicks(spec, option, picks, cl = 1) {
  const list = picks.filter(p => p.count > 0);
  if (!list.length) return "Pick a creature.";
  for (const p of list) {
    if (!fitsFilter(spec.filter, p.entry)) return `${p.entry.name} isn't the kind of creature this calls.`;
    if (creatureLevel(p.entry.level, p.entry.levelText) > (option.max ?? 99)) return `${p.entry.name} is above Level ${option.max}.`;
    if (!Number.isInteger(p.count) || p.count < 1 || p.count > 30) return "That's not a sensible number of creatures.";
  }
  // So many per caster levels, some counting double (Animate Objects: 1 per two levels, a Large object as 2).
  if (option.units) {
    const cap = Math.max(1, Math.floor(Math.max(1, cl) / (option.units.per || 1)));
    const used = list.reduce((t, p) => t + p.count * (option.units.weights?.[p.entry.name] ?? 1), 0);
    if (used > cap) return `That's ${used} (a Large object counts as 2); your limit is ${cap}.`;
    return "";
  }
  if (option.totalLevels) {
    const cap = Math.min(Math.max(1, cl), option.totalLevels);
    const total = list.reduce((t, p) => t + creatureLevel(p.entry.level, p.entry.levelText) * p.count, 0);
    if (total > cap + 1e-9) return `Their Levels add up to ${total}; your limit is ${cap}.`;
    return "";
  }
  if (list.length > 1 || list[0].count !== 1) return "Pick one creature.";
  return "";
}

/** How long a summoning lasts, in seconds, at this caster level. */
export function summonSeconds(spec, cl = 1) {
  const d = spec.duration;
  const unit = { round: ROUND, minute: MINUTE, hour: HOUR }[d.unit] ?? ROUND;
  return d.n * unit * (d.perLevel ? Math.max(1, cl) : 1);
}

/** Double the dice in a damage formula (Tier 1 servants): "1d4" to "2d4", "1d6+2" to "2d6+2". Flat numbers stay. */
export function doubleDice(formula) {
  return String(formula ?? "").replace(/(\d*)d(\d+)/gi, (_, n, f) => `${(Number(n) || 1) * 2}d${f}`);
}

/** Has a summon's time run out? Its combat's rounds while that combat runs, else the world clock. */
export function summonOver(rec, now, combats = null) {
  if (!rec) return false;
  const x = rec.expires;
  const c = x?.combat ? combats?.get?.(x.combat) : null;
  // Until the encounter ends (Call the Rabble): over once its combat is gone.
  if (rec.encounter && x?.combat && combats && !c) return true;
  if (c?.started) return c.round > x.round || (c.round === x.round && (c.turn ?? 0) >= x.turn);
  return Number.isFinite(rec.endsAt) && now >= rec.endsAt;
}

/**
 * Free spots beside a token, nearest first, in grid cells: the caster at cx, cy (w by h cells), the creature w2 by h2.
 * `taken` is a list of {x, y, w, h} cells already occupied.
 */
export function freeSpots(cx, cy, w, h, w2, h2, taken, n) {
  const out = [];
  const busy = [...taken, { x: cx, y: cy, w, h }];
  const clash = (x, y) => busy.some(b => x < b.x + b.w && x + w2 > b.x && y < b.y + b.h && y + h2 > b.y);
  for (let r = 1; r <= 8 && out.length < n; r++) {
    for (let y = cy - r - h2 + 1; y <= cy + h - 1 + r && out.length < n; y++) {
      for (let x = cx - r - w2 + 1; x <= cx + w - 1 + r && out.length < n; x++) {
        const ring = Math.max(cx - (x + w2 - 1), x - (cx + w - 1), cy - (y + h2 - 1), y - (cy + h - 1));
        if (ring !== r || clash(x, y)) continue;
        out.push({ x, y });
        busy.push({ x, y, w: w2, h: h2 });
      }
    }
  }
  return out;
}

/* -------------------------------------------- */
/*  The Bestiary                                */
/* -------------------------------------------- */

async function bestiaryIndex() {
  const pack = game.packs.get(MONSTERS);
  if (!pack) return [];
  const idx = await pack.getIndex({ fields: ["system.level", "system.details.levelText", "system.details.type"] });
  return idx.map(e => ({ uuid: e.uuid ?? `Compendium.${MONSTERS}.Actor.${e._id}`, id: e._id, name: e.name, img: e.img,
    level: e.system?.level ?? 0, levelText: e.system?.details?.levelText ?? "", type: e.system?.details?.type ?? "" }));
}

const levelLabel = e => (e.levelText || e.level);

/* -------------------------------------------- */
/*  The caster's side                           */
/* -------------------------------------------- */

/** The caster's token on the scene being viewed (or any scene), for placing summons beside it. */
function casterToken(actor) {
  if (actor.isToken) return actor.token;
  return actor.getActiveTokens?.(false, true)?.[0] ?? game.scenes.find(s => s.tokens.some(t => t.actorId === actor.id && t.actorLink))?.tokens.find(t => t.actorId === actor.id) ?? null;
}

function warlockOf(actor) {
  return actor.items.find(i => i.type === "class" && /^warlock/i.test(i.name)) ?? null;
}

/** The Summon button's job: open the picker for a spell or for Pact Summons. */
export async function openSummon(item, { mode = "", messageId = "" } = {}) {
  const actor = item?.actor;
  if (!actor?.isOwner) return ui.notifications.warn("You don't control that caster.");
  if (!game.users.activeGM) return ui.notifications.warn("Summoning needs the GM online.");
  const token = casterToken(actor);
  if (!token) return ui.notifications.warn(`Put ${actor.name}'s token on the scene first: summoned creatures appear beside it.`);
  const req = { action: "world.summon", casterUuid: actor.uuid, sceneId: token.parent?.id, tokenId: token.id, itemId: item.id, messageId };
  if (/^pact summons/i.test(item.name)) return pickPact(actor, item, req, mode);
  if (item.name === "Call the Rabble") return pickRabble(actor, item, req);
  // Ancestor's Call (Druid, Shaman): one spirit, built from the Druid's stats; a use of Wild Shape pays for it.
  if (item.name === "Ancestor's Call") {
    const ws = actor.items.find(i => i.name === "Wild Shape" && ["ability", "feat"].includes(i.type));
    if (ws?.usesCount && ws.usesCount.value < 1) return ui.notifications.warn(`${actor.name} has no Wild Shape use left.`);
    return send({ ...req, kind: "spirit" });
  }
  const spec = SUMMON_SPELLS[item.name];
  if (!spec) return;
  return pickSpell(actor, item, spec, req);
}

/**
 * The head every summon window has (the Sheet & Card Standard, section 7): what it costs, how many come, where they
 * appear, how long they last and when they act. `ids` rows can change with what is picked (data-row). Pure.
 */
export function summonHead({ cost, many, where, lasts, acts = "Right after you" }) {
  const row = (key, label, text) => `<div><dt>${label}</dt><dd data-row="${key}">${esc(text)}</dd></div>`;
  return `<dl class="arn-summon-head">${row("cost", "Cost", cost)}${row("many", "How many", many)}${row("where", "Where", where)}${row("lasts", "Lasts", lasts)}${row("acts", "Acts", acts)}</dl>`;
}
/** How many creatures an option of a summoning spell calls, in words. Pure. */
export function howMany(o, cl = 1) {
  if (o?.units) { const n = Math.max(1, Math.floor(Math.max(1, cl) / (o.units.per || 1))); return `Up to ${n} (a Large object counts as 2)`; }
  if (o?.totalLevels) return `As many as you like, their Levels adding up to ${Math.min(Math.max(1, cl), o.totalLevels)} or less`;
  return o?.count && o.count !== "1" ? `${o.count}, all the same creature (rolled as they come)` : "1";
}
const setRow = (root, key, text) => { const el = root?.querySelector?.(`.arn-summon-head [data-row="${key}"]`); if (el) el.textContent = text; };

const RABBLE_FIGHT = "Call the Rabble is for a fight: add the Warlock's token to the combat first.";
/** Is one of this creature's tokens, on any scene, in a combat? */
function inACombat(actor) {
  const own = game.scenes.contents.flatMap(sc => sc.tokens.filter(t => t.actorId === actor.id).map(t => t.id));
  return (game.combats?.contents ?? []).some(c => c.combatants.some(cb => own.includes(cb.tokenId)));
}

/** Call the Rabble (Pact of the Chain): which Tier 1 servant each minion is. */
async function pickRabble(actor, item, req) {
  const lock = warlockOf(actor);
  const lvl = lock?.system.levels ?? 0;
  const kits = actor.items.filter(i => i.type === "kit").map(i => i.name);
  if (pactKind(kits) !== "chain") return ui.notifications.warn("Call the Rabble is the Pact of the Chain's.");
  const pathKey = pactPath(kits);
  const path = PACT_PATHS[pathKey];
  if (!path) return ui.notifications.warn(`${actor.name} has no patron yet: their Path's Tier 1 servants answer the call.`);
  const favour = actor.items.find(i => ["ability", "feat"].includes(i.type) && i.name === "Patron Favour");
  if (favour && Number(favour.system.uses?.max) > 0 && (Number(favour.system.uses.value) || 0) < 1) return ui.notifications.warn(`${actor.name} has no Patron Favour left.`);
  if (!inACombat(actor)) return ui.notifications.warn(RABBLE_FIGHT);
  const n = rabbleCount(lvl);
  const options = path.pool[0].map((sv, i) => `<option value="${i}">${esc(sv.role)}: ${esc(sv.name)} (Level ${({ 0.25: "¼", 0.5: "½" })[sv.level] ?? sv.level})</option>`).join("");
  const content = `<div class="arn-summon">${summonHead({ cost: favour && Number(favour.system.uses?.max) > 0 ? `1 Patron Favour (you have ${Number(favour.system.uses.value) || 0})` : "Nothing", many: `${n} minions`, where: "Unoccupied spaces you can see within 30ft of you", lasts: "Until the encounter ends", acts: "Right after you, as one squad" })}
    <p>${esc(path.label)}: each is one of your Tier 1 servants, with 1 HP and its attacks and Level unchanged; no Arrival and nothing from Bound Command.</p>
    ${Array.from({ length: n }, (_, k) => `<label class="arn-field">Minion ${k + 1} <select name="m${k}">${options}</select></label>`).join("")}</div>`;
  const picks = await foundry.applications.api.DialogV2.wait({
    window: { title: "Call the Rabble", icon: "fa-solid fa-people-group" }, classes: ["arneyan", "arn-summon-app"], position: { width: 460 }, content,
    buttons: [{ action: "go", label: "Call them", icon: "fa-solid fa-people-group", default: true, callback: (ev, btn) => Array.from({ length: n }, (_, k) => Number(btn.form.elements[`m${k}`]?.value ?? 0)) },
      { action: "cancel", label: "Cancel" }], rejectClose: false }).catch(() => null);
  if (!Array.isArray(picks)) return;
  return send({ ...req, kind: "rabble", path: pathKey, picks });
}

async function pickSpell(actor, item, spec, req) {
  const index = await bestiaryIndex();
  if (!index.length) return ui.notifications.warn("The Bestiary (Monsters & Treasure compendium) isn't available.");
  const cl = item.caster?.classLevel ?? actor.system.level ?? 1;
  const loosest = spec.options.reduce((a, o) => ((o.max ?? 99) > (a.max ?? 99) ? o : a), spec.options[0]);
  const rows = candidates(spec, loosest, index);
  if (!rows.length) return ui.notifications.warn("No creature in the Bestiary fits this summoning.");
  const secs = summonSeconds(spec, cl);
  const multi = o => !!(o.totalLevels || o.units);
  const content = `<div class="arn-summon">
    ${summonHead({ cost: "Paid as you cast the spell", many: howMany(spec.options[0], cl), where: `Unoccupied spaces you can see${item.system?.range ? ` within the spell's range (${String(item.system.range).replace(/^range\s+/i, "")})` : ""}; the map puts them beside you`, lasts: `${formatSpan(secs)} (caster level ${cl})${spec.concentration ? ", while you concentrate" : ""}` })}
    ${spec.note ? `<p>${esc(spec.note)}</p>` : ""}
    ${spec.options.length > 1 ? `<fieldset class="arn-summon-opts">${spec.options.map((o, i) => `<label><input type="radio" name="option" value="${i}" ${i === 0 ? "checked" : ""}> ${esc(o.label)}</label>`).join("")}</fieldset>` : `<p class="arn-muted">${esc(spec.options[0].label)}${spec.options[0].totalLevels ? `: up to ${Math.min(cl, spec.options[0].totalLevels)} Levels in all.` : spec.options[0].units ? `: up to ${Math.max(1, Math.floor(cl / spec.options[0].units.per))} in all.` : ""}</p><input type="hidden" name="option" value="0">`}
    <input type="search" class="arn-summon-filter" placeholder="Filter by name or type">
    <ul class="arn-summon-list">${rows.map(e => `<li data-level="${creatureLevel(e.level, e.levelText)}" data-name="${esc(`${e.name} ${e.type}`.toLowerCase())}">
      <input class="arn-pick-one" type="radio" name="pick" value="${esc(e.uuid)}">
      <input class="arn-pick-many" type="number" name="n.${esc(e.uuid)}" value="0" min="0" max="30">
      <img src="${esc(e.img)}" alt=""><span class="arn-summon-name">${esc(e.name)}</span><span class="arn-muted">Level ${esc(levelLabel(e))} · ${esc(e.type)}</span></li>`).join("")}</ul>
  </div>`;
  const read = form => {
    const option = Number(form.elements.option?.value ?? form.querySelector("input[name=option]:checked")?.value ?? 0) || 0;
    const opt = spec.options[option];
    let picks;
    if (multi(opt)) picks = rows.map(e => ({ entry: e, count: Number(form.elements[`n.${e.uuid}`]?.value) || 0 })).filter(p => p.count > 0);
    else {
      const uuid = form.querySelector("input[name=pick]:checked")?.value;
      picks = rows.filter(e => e.uuid === uuid).map(e => ({ entry: e, count: 1 }));
    }
    return { option, picks };
  };
  const result = await foundry.applications.api.DialogV2.wait({
    window: { title: `${item.name}: summon`, icon: "fa-solid fa-dragon" }, classes: ["arneyan", "arn-summon-app"], position: { width: 520 }, content,
    buttons: [{ action: "go", label: "Summon", icon: "fa-solid fa-dragon", default: true, callback: (ev, btn) => read(btn.form) }, { action: "cancel", label: "Cancel" }],
    rejectClose: false,
    render: (event, dialog) => wirePicker(dialog?.element ?? event?.target?.element, spec, cl)
  });
  if (!result || typeof result !== "object") return;
  const opt = spec.options[result.option];
  const err = checkPicks(spec, opt, result.picks, cl);
  if (err) return ui.notifications.warn(err);
  return send({ ...req, kind: "spell", option: result.option, picks: result.picks.map(p => ({ uuid: p.entry.uuid, count: p.count })) });
}

/** Filter box and the one-or-many switch in the picker. */
function wirePicker(root, spec, cl = 1) {
  if (!root) return;
  const list = root.querySelector(".arn-summon-list");
  const apply = () => {
    const i = Number(root.querySelector("input[name=option]:checked")?.value ?? root.querySelector("input[name=option]")?.value ?? 0) || 0;
    const o = spec.options[i];
    setRow(root, "many", howMany(o, cl));
    const q = String(root.querySelector(".arn-summon-filter")?.value ?? "").trim().toLowerCase();
    list.classList.toggle("many", !!(o.totalLevels || o.units));
    for (const li of list.children) li.hidden = Number(li.dataset.level) > (o.max ?? 99) || (q && !li.dataset.name.includes(q));
  };
  root.querySelectorAll("input[name=option]").forEach(r => r.addEventListener("change", apply));
  root.querySelector(".arn-summon-filter")?.addEventListener("input", apply);
  apply();
}

async function pickPact(actor, item, req, mode) {
  const lock = warlockOf(actor);
  if (!lock) return ui.notifications.warn(`${actor.name} has no Warlock levels.`);
  const lvl = lock.system.levels;
  const hasT4 = actor.items.some(i => /^pact summons \(tier 4\)/i.test(i.name));
  const kits = actor.items.filter(i => i.type === "kit").map(i => i.name);
  const pact = pactKind(kits);
  if (!pact) return ui.notifications.warn(`${actor.name} has no Pact yet: Pact Summons is the Pact of the Chain's (drag its kit from the Kits compendium).`);
  if (pact !== "chain") return ui.notifications.warn(`Only the Pact of the Chain calls servants. ${actor.name}'s familiar (Find Familiar) is their only servant.`);
  if (!pactTiers(lvl, hasT4).length) return ui.notifications.warn("Pact Summons opens at Warlock level 3.");
  let path = pactPath(kits);
  const caster = actor.system.casters?.find(c => c.id === lock.id);
  if (pactSlainBlocks(actor)) return ui.notifications.warn(`${actor.name}'s servant was slain: it can't be called again ${String(actor.getFlag(SYS, "pactSlain")).startsWith("encounter") ? "until the encounter ends" : "until a long rest"}.`);
  const boundMax = boundServants(lvl, pact);
  const boundLeft = Math.max(0, boundMax - (Number(actor.getFlag(SYS, "pactBound")) || 0));
  const pathPick = path ? `<p>${esc(PACT_PATHS[path].label)}</p>` : `<label>Path <select name="path">${Object.entries(PACT_PATHS).map(([k, p]) => `<option value="${k}">${esc(p.label)}</option>`).join("")}</select></label>`;
  // One radio per servant: Tier, role and name; what each way of calling allows is set when the mode changes.
  const servantRows = PACT_TIERS.map(t => [0, 1, 2].map(i => `<label class="arn-pact-servant" data-tier="${t.tier}"><input type="radio" name="servant" value="${t.tier}:${i}"> Tier ${t.tier} · <span class="arn-pact-role" data-tier="${t.tier}" data-i="${i}"></span> <span class="arn-pact-why"></span></label>`).join("")).join("");
  const modeRows = Object.entries(PACT_MODES).map(([k, m]) => {
    const why = k === "bound" ? (boundLeft > 0 ? `${boundLeft} of ${boundMax} left today` : `none left today (${boundMax} a day)`) : "";
    return `<label class="${k === "bound" && !boundLeft ? "arn-muted" : ""}"><input type="radio" name="mode" value="${k}" ${k === ((mode === "bound" && !boundLeft ? "" : mode) || "combat") ? "checked" : ""} ${k === "bound" && !boundLeft ? "disabled" : ""}> ${esc(m.label)}${why ? ` · ${esc(why)}` : ""}</label>`;
  }).join("");
  const lasting = invocationsOf(actor).has("Lasting Summons") && lvl >= 6;
  const span = m => formatSpan(lasting ? LASTING[m] ?? MINUTE : PACT_MODES[m]?.seconds ?? MINUTE);
  const content = `<div class="arn-summon">
    ${summonHead({ cost: "Pick a servant", many: "1 servant", where: "An unoccupied space you can see within 30ft of you", lasts: span(mode || "combat"), acts: "Right after you, moving and taking one action" })}
    ${pathPick}
    <fieldset class="arn-summon-opts">${modeRows}</fieldset>
    <fieldset class="arn-summon-opts arn-pact-list">${servantRows}</fieldset>
    <p class="arn-muted">It obeys your spoken commands (with none, it attacks the nearest visible enemy). One at a time. It has the HP and AC of your Path's Shared Summons table; Tier 1 and 2 servants have double the damage dice of their stat blocks, and Tier 3 and 4 servants their own. A combat summons (a Persistent Summon's too) makes its Arrival as it appears.</p></div>`;
  const result = await foundry.applications.api.DialogV2.wait({
    window: { title: "Pact Summons", icon: "fa-solid fa-dragon" }, classes: ["arneyan", "arn-summon-app"], position: { width: 520 }, content,
    buttons: [{ action: "go", label: "Summon", icon: "fa-solid fa-dragon", default: true, callback: (ev, btn) => {
      const v = String(btn.form.querySelector("input[name=servant]:checked:not(:disabled)")?.value ?? "");
      const [tier, pick] = v.split(":").map(Number);
      return { path: path || btn.form.elements.path?.value, tier: tier || 0, pick: Number.isFinite(pick) ? pick : -1,
        mode: btn.form.querySelector("input[name=mode]:checked")?.value || "combat" };
    } }, { action: "cancel", label: "Cancel" }],
    rejectClose: false,
    render: (event, dialog) => {
      const root = dialog?.element ?? event?.target?.element;
      if (!root) return;
      const show = () => {
        const p = path || root.querySelector("select[name=path]")?.value || "infernal";
        const m = root.querySelector("input[name=mode]:checked")?.value || "combat";
        const ok = new Set(pactTiersFor(m, lvl, { hasTier4: hasT4, pact }).map(t => t.tier));
        root.querySelectorAll(".arn-pact-role").forEach(sp => { const sv = PACT_PATHS[p].pool[sp.dataset.tier - 1][sp.dataset.i]; sp.textContent = `${sv.role}: ${sv.name} (Level ${({ 0.25: "¼", 0.5: "½" })[sv.level] ?? sv.level}, ${sv.hp} HP, AC ${sv.ac})`; });
        root.querySelectorAll(".arn-pact-servant").forEach(l => {
          const t = PACT_TIERS.find(x => x.tier === Number(l.dataset.tier));
          const left = caster?.slots?.[t.slot]?.left ?? 0;
          const why = !ok.has(t.tier) ? (t.tier > (pactTiers(lvl, hasT4).at(-1)?.tier ?? 0) ? (t.tier === 4 && lvl >= 15 ? "needs Pact Summons (Tier 4)" : `Warlock level ${t.level}`) : m === "bound" ? "a Persistent Summon is your highest tier" : "not for this way of calling")
            : m !== "bound" && left <= 0 ? `no ${ARNEYAN.spellLevels[t.slot]}-level slot left` : m === "bound" ? "no slot" : `${ARNEYAN.spellLevels[t.slot]}-level slot`;
          const off = !ok.has(t.tier) || (m !== "bound" && left <= 0);
          const input = l.querySelector("input");
          input.disabled = off;
          if (off) input.checked = false;
          l.classList.toggle("arn-muted", off);
          l.querySelector(".arn-pact-why").textContent = `· ${why}`;
        });
      };
      // The head follows what is picked: the slot the servant costs, how many bodies it is, how long it stays.
      const head = () => {
        const p = path || root.querySelector("select[name=path]")?.value || "infernal";
        const m = root.querySelector("input[name=mode]:checked")?.value || "combat";
        const [tier, i] = String(root.querySelector("input[name=servant]:checked:not(:disabled)")?.value ?? "").split(":").map(Number);
        const t = PACT_TIERS.find(x => x.tier === tier), sv = t ? PACT_PATHS[p].pool[tier - 1]?.[i] : null;
        const left = t ? caster?.slots?.[t.slot]?.left ?? 0 : 0;
        setRow(root, "cost", m === "bound" ? `1 Persistent Summon (${boundLeft} of ${boundMax} left today), no slot` : t ? `1 ${ARNEYAN.spellLevels[t.slot]}-level slot (you have ${left})` : "Pick a servant");
        setRow(root, "many", sv && sv.count > 1 ? `${sv.count}, as one servant` : "1 servant");
        setRow(root, "lasts", `${span(m)}${m === "ritual" ? " (10 minutes to call)" : ""}`);
      };
      root.querySelectorAll("input[name=servant]").forEach(r => r.addEventListener("change", head));
      root.addEventListener("change", ev => { if (["mode", "path"].includes(ev.target?.name)) head(); });
      root.querySelector("select[name=path]")?.addEventListener("change", show);
      root.querySelectorAll("input[name=mode]").forEach(r => r.addEventListener("change", show));
      show();
      head();
    }
  });
  if (!result || typeof result !== "object") return;
  if (!result.tier || result.pick < 0) return ui.notifications.warn("Pick a servant.");
  path = result.path;
  return send({ ...req, kind: "pact", tier: result.tier, pick: result.pick, path, mode: result.mode });
}

function send(msg) {
  if (!game.users.activeGM) return ui.notifications.warn("Summoning needs the GM connected.");
  if (game.users.activeGM?.isSelf) return doSummonRequest(msg, game.user.id).catch(err => ui.notifications.error(err.message));
  game.socket.emit(SOCKET, msg);
  ui.notifications.info("Summoning...");
}

/** Dismiss a caster's summon (anyone who controls the caster). */
export function dismissSummon(actor, key = "summon") {
  if (!actor?.isOwner) return;
  if (game.users.activeGM?.isSelf) return endSummon(actor, "dismissed", key);
  if (!game.users.activeGM) return ui.notifications.warn("Dismissing a summon needs the GM online.");
  game.socket.emit(SOCKET, { action: "world.dismissSummon", casterUuid: actor.uuid, key });
}

/* -------------------------------------------- */
/*  The GM's side                               */
/* -------------------------------------------- */

/** The Summoned folder, inside Player Characters (party.mjs). */
async function summonedFolder() {
  return (await import("./party.mjs")).partySubfolder(FOLDER);
}

/** Check a request from a player and do it. Throws with a reason the GM sees in the console. */
export async function doSummonRequest(msg, senderId) {
  const sender = game.users.get(senderId);
  const caster = await fromUuid(String(msg.casterUuid ?? "")).catch(() => null);
  if (!sender || !(caster instanceof Actor) || caster.pack || !caster.testUserPermission(sender, "OWNER")) throw new Error("Not your caster.");
  const scene = game.scenes.get(String(msg.sceneId ?? ""));
  const token = scene?.tokens.get(String(msg.tokenId ?? ""));
  if (!token || !(token.actor === caster || (token.actorLink && token.actorId === caster.id))) throw new Error("The caster's token isn't on that scene.");
  const item = caster.items.get(String(msg.itemId ?? ""));
  if (!item) throw new Error("No such spell or feature.");
  const index = await bestiaryIndex();
  const byUuid = new Map(index.map(e => [e.uuid, e]));
  const now = game.time.worldTime;
  let plan;
  if (msg.kind === "spell") {
    const spec = SUMMON_SPELLS[item.name];
    const opt = spec?.options?.[Number(msg.option)];
    if (item.type !== "spell" || !opt) throw new Error("Not a summoning spell.");
    const cl = item.caster?.classLevel ?? caster.system.level ?? 1;
    const picks = (Array.isArray(msg.picks) ? msg.picks : []).slice(0, 20).map(p => ({ entry: byUuid.get(String(p?.uuid)), count: Math.floor(Number(p?.count) || 0) })).filter(p => p.entry);
    const err = checkPicks(spec, opt, picks, cl);
    if (err) throw new Error(err);
    const rolls = !opt.totalLevels && !opt.units && opt.count && opt.count !== "1";
    if (rolls) picks[0].count = Math.max(1, (await new Roll(opt.count).evaluate()).total);
    plan = { name: item.name, kind: "spell", picks, seconds: summonSeconds(spec, cl), concentration: !!spec.concentration, note: spec.note ?? "", rolled: rolls ? opt.count : "", cost: "No cost (paid as the spell was cast)" };
  } else if (msg.kind === "pact") {
    if (!/^pact summons/i.test(item.name)) throw new Error("Not Pact Summons.");
    const lock = warlockOf(caster);
    const lvl = lock?.system.levels ?? 0;
    const kits = caster.items.filter(i => i.type === "kit").map(i => i.name);
    const pact = pactKind(kits);
    if (pact !== "chain") throw new Error("Only the Pact of the Chain calls servants.");
    const modeKey = String(msg.mode);
    const mode = PACT_MODES[modeKey];
    const tiers = pactTiersFor(modeKey, lvl, { hasTier4: caster.items.some(i => /^pact summons \(tier 4\)/i.test(i.name)), pact });
    const t = tiers.find(x => x.tier === Number(msg.tier));
    const path = PACT_PATHS[String(msg.path)];
    if (!t || !path || !mode) throw new Error("That tier isn't open for that way of calling.");
    if (pactSlainBlocks(caster)) throw new Error("The servant was slain: it can't be called again yet.");
    const servant = path.pool[t.tier - 1]?.[Number(msg.pick)];
    if (!servant) throw new Error("No such servant.");
    const entry = index.find(e => e.name === servant.creature);
    if (!entry) throw new Error(`${servant.creature} isn't in the Bestiary.`);
    let spent, back;
    if (modeKey === "bound") {
      // Persistent Summon: no slot, a few times a day (refilled by a long rest).
      const used = Number(caster.getFlag(SYS, "pactBound")) || 0;
      if (used >= boundServants(lvl, pact)) throw new Error("No Persistent Summon left today.");
      await caster.setFlag(SYS, "pactBound", used + 1);
      back = { t: "count", uuid: caster.uuid, key: "pactBound", n: 1, label: "1 Persistent Summon" };
      spent = `Persistent Summon, no slot (${boundServants(lvl, pact) - used - 1} left today)`;
    } else {
      // Every other summons spends a slot of the creature's tier.
      const used = Array.from({ length: 10 }, (_, i) => lock.system.slotsUsed?.[i] ?? 0);
      const slot = caster.system.casters?.find(c => c.id === lock.id)?.slots?.[t.slot];
      if (!slot || slot.left <= 0) throw new Error(`No ${ARNEYAN.spellLevels[t.slot]}-level slot left.`);
      used[t.slot] += 1;
      const left = slot.left - 1;
      await lock.update({ "system.slotsUsed": used });
      back = { t: "slot", uuid: lock.uuid, level: t.slot };
      spent = slotCost(t.slot, left).replace(/^Cost: /, "");
    }
    const invs = invocationsOf(caster);
    const lasting = invs.has("Lasting Summons") && lvl >= 6;
    // Servant's Vigour: the invocation, or the Pact of the Chain's Bound Command.
    const vigour = invs.has("Servant's Vigour") || pact === "chain";
    const notes = ["It acts straight after you; if you fall unconscious it only defends itself."];
    if (vigour) notes.push(`Servant's Vigour: ${lvl} temporary HP and +1 AC.`);
    if (pact === "chain") notes.push("Bound Command: it adds your Charisma modifier to its attack rolls, and to the damage of one hit each round.");
    plan = { name: "Pact Summons", kind: "pact", cost: `Cost: ${spent}`, entries: [back], tier: t.tier, picks: [{ entry, count: servant.count }], seconds: lasting ? LASTING[modeKey] : mode.seconds, concentration: false,
      double: pactDoubled(t.tier, servant.level), servant, vigour: vigour ? lvl : 0, chain: pact === "chain",
      arrival: pact === "chain" && modeKey !== "ritual" ? { ...servant.arrival, greater: lvl >= 15, dc: caster.system.classDC ?? null } : null,
      note: notes.join(" ") };
  } else if (msg.kind === "rabble") {
    // Call the Rabble (Pact of the Chain): minions of the Path's Tier 1 servants, one squad, until the encounter ends.
    if (item.name !== "Call the Rabble") throw new Error("Not Call the Rabble.");
    const lock = warlockOf(caster);
    const lvl = lock?.system.levels ?? 0;
    const kits = caster.items.filter(i => i.type === "kit").map(i => i.name);
    if (pactKind(kits) !== "chain") throw new Error("Call the Rabble is the Pact of the Chain's.");
    // They last until the encounter ends: only in a fight (the caster in a combat), so they have one to end with.
    // Token documents on every scene (the GM may be viewing another scene: no canvas).
    if (!inACombat(caster)) throw new Error(RABBLE_FIGHT);
    const path = PACT_PATHS[pactPath(kits)];
    if (!path) throw new Error("No Path: give the Warlock its patron kit.");
    const n = rabbleCount(lvl);
    const want = (Array.isArray(msg.picks) ? msg.picks : []).slice(0, n).map(Number).filter(i => i >= 0 && i <= 2);
    if (want.length !== n) throw new Error(`Call the Rabble calls ${n}.`);
    const counts = new Map();
    for (const i of want) counts.set(i, (counts.get(i) ?? 0) + 1);
    const picks = [];
    for (const [i, count] of counts) {
      const servant = path.pool[0][i];
      const entry = index.find(e => e.name === servant.creature);
      if (!entry) throw new Error(`${servant.creature} isn't in the Bestiary.`);
      // One creature a minion (the cautious reading, F-R31): a Manes pick is one manes, not the servant's three.
      picks.push({ entry, count, minion: true, servant });
    }
    // 1 Patron Favour, spent here so a refused call costs nothing.
    const favour = caster.items.find(i => ["ability", "feat"].includes(i.type) && i.name === "Patron Favour");
    let paid = "No cost", back = [];
    if (favour && Number(favour.system.uses?.max) > 0) {
      const left = Number(favour.system.uses.value) || 0;
      if (left < 1) throw new Error("No Patron Favour left.");
      await favour.update({ "system.uses.value": left - 1 });
      paid = `Cost: 1 Patron Favour (${left - 1} left)`;
      back = [{ t: "uses", uuid: favour.uuid, n: 1, label: "Patron Favour" }];
    }
    plan = { name: "Call the Rabble", kind: "rabble", tier: 1, picks, seconds: HOUR, concentration: false, minions: true,
      cost: paid, entries: back, note: "Minions (1 HP, attacks and Level unchanged): one squad, acting right after you. No Arrival and nothing from Bound Command. They last until the encounter ends." };
  } else if (msg.kind === "spirit") {
    if (item.name !== "Ancestor's Call") throw new Error("Not Ancestor's Call.");
    const lvl = Number(caster.items.find(i => i.type === "class" && /^druid/i.test(i.name))?.system?.levels) || 0;
    if (!lvl) throw new Error("Ancestor's Call is a Druid's.");
    const ws = caster.items.find(i => i.name === "Wild Shape" && ["ability", "feat"].includes(i.type));
    if (!ws || (ws.usesCount && ws.usesCount.value < 1)) throw new Error("No Wild Shape use left.");
    const was = ws.usesCount;
    await ws.update({ "system.uses.value": Math.max(0, (Number(ws.system.uses?.value) || 0) - 1) });
    plan = { name: "Ancestor's Call", kind: "spirit", picks: [{ data: spiritData(caster, lvl), count: 1 }], seconds: MINUTE, concentration: false,
      cost: was ? `Cost: 1 use of Wild Shape (${Math.max(0, was.value - 1)} of ${was.max} left)` : "No cost", entries: [{ t: "uses", uuid: ws.uuid, n: 1, label: "uses" }], note: "It acts right after you and obeys you freely. It can't be healed, and goes at 0 HP, after 1 minute, when you call another, or if you are Incapacitated." };
  } else throw new Error("Unknown summoning.");
  plan.item = item;
  const rec = await placeSummon(caster, token, plan, now);
  // A summoning spell's own card: its Undo gives the slot back, and the creatures go with it.
  const from = plan.kind === "spell" ? game.messages?.get?.(String(msg.messageId ?? "")) : null;
  if (from && plan.called && from.flags?.[SYS]?.itemUuid === item.uuid && (sender.isGM || from.author?.id === sender.id)) await appendSpent(from, plan.called);
  return rec;
}

/**
 * The Shaman's ancestor spirit (Ancestor's Call): AC 12 + Wisdom modifier, HP three times the Druid level (minimum 10),
 * the Druid's saves, fly 30ft, and a magical melee attack (reach 5ft) at Base to Hit + Wisdom modifier for 1d8 (2d8
 * from 9th) + Wisdom modifier force damage. Actor data, pure apart from reading the Druid.
 */
export function spiritData(caster, lvl) {
  const wis = Number(caster.system?.abilities?.wis?.mod) || 0;
  const bth = Number(caster.system?.bth) || 0;
  const hp = Math.max(10, 3 * lvl);
  const save = k => Number(caster.system?.saves?.[k]?.value) || 0;
  const text = `An ancestor spirit called by ${caster.name}. It is a spirit, not undead, and can't be Turned; it is a class companion, not a spell-made attacker. It can't be healed.${lvl >= 9 ? " Allies within 10ft of it have Advantage on saves against fear." : ""}`;
  return {
    name: "Ancestor Spirit", type: "npc", img: "icons/svg/aura.svg",
    system: { abilities: {}, level: lvl, hd: "", attributes: { hp: { value: hp, max: hp }, ac: 12 + wis, speed: "fly 30ft", attack: bth + wis, morale: 12 },
      saves: { fort: save("fort"), ref: save("ref"), will: save("will") },
      details: { type: "spirit", size: "medium", description: `<p>${esc(text)}</p>` } },
    items: [{ name: "Spirit Strike", type: "weapon", img: "icons/svg/aura.svg",
      system: { damage: `${lvl >= 9 ? "2d8" : "1d8"}${wis ? `${wis > 0 ? "+" : ""}${wis}` : ""}`, damageType: "force", magic: 0, traits: "magical, reach 5ft", ability: "str", quantity: 1, slots: 0, equipped: true } },
    { name: "Spirit", type: "ability", img: "icons/svg/aura.svg", system: { description: `<p>${esc(text)}</p>`, kind: "monster", rules: [{ key: "note.save", value: "Ancestor spirit: it can't be healed.", when: "", label: "" }] } }],
    prototypeToken: { name: "Ancestor Spirit", width: 1, height: 1 }
  };
}

/**
 * A Warlock's servant uses a power the Bestiary gives "once per 3 rounds" once per encounter (books v0.10.32, m47:
 * the Hell Hound's breath, the Pixie's dust, the Redcap's charge, the Vrock's spores, the Star Spawn Hulk's
 * discharge), tracked as one use. Changes the actor data in place.
 */
export function pactPowers(data) {
  const every3 = /once per (?:<strong>)?3 rounds(?:<\/strong>)?/i;
  for (const it of data?.items ?? []) {
    const d = String(it.system?.description ?? "");
    if (it.type !== "ability" || !every3.test(d)) continue;
    it.system.description = d.replace(every3, m => (m[0] === "O" ? "Once per encounter" : "once per encounter"));
    it.system.uses = { ...(it.system.uses ?? {}), value: 1, max: 1, per: "encounter" };
  }
  return data;
}

/**
 * A servant's attack named as its Shared Summons row counts it: "Tail spine ×2" in the Bestiary becomes "Tail spine"
 * where the row reads "one tail spine +4 (...)", and gains "×2" where the row adds "x2". Unchanged when the row doesn't
 * name the attack.
 */
const attackBase = name => String(name ?? "").replace(/\s+[×x]\s*\d+\s*$/i, "").trim();
/** Sets a weapon's attack count in its name and in its "N attacks" trait (multiattack.mjs reads the larger of the two). */
function setAttacks(it, n) {
  it.name = n > 1 ? `${attackBase(it.name)} ×${n}` : attackBase(it.name);
  const t = String(it.system?.traits ?? "");
  if (!/\b\d+\s+attacks\b/i.test(t)) return;
  it.system.traits = (n > 1 ? t.replace(/\b\d+\s+attacks\b/i, `${n} attacks`) : t.replace(/,?\s*\b\d+\s+attacks\b/i, "")).replace(/^[,\s]+|[,\s]+$/g, "");
}
/** How many times the Shared Summons row says this attack is made (null when the row doesn't name it). */
export function servantAttackCount(name, stats) {
  const base = attackBase(name);
  if (!base || !stats) return null;
  const esc = base.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const m = new RegExp(`\\b${esc}\\s*\\+\\d+(?:,\\s*(two|three|four)\\s+shots)?\\s*\\([^)]*\\)(\\s*[x×]\\s*(\\d+))?`, "i").exec(stats);
  if (!m) return null;
  if (m[1]) return { two: 2, three: 3, four: 4 }[m[1].toLowerCase()];
  return m[3] ? Number(m[3]) : 1;
}
/** The attack bonus the Shared Summons row gives this attack (12 from "Slam +12 (2d10+4)"); null when the row doesn't name it. */
export function servantAttackBonus(name, stats) {
  const base = attackBase(name);
  if (!base || !stats) return null;
  const m = new RegExp(`\\b${base.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*\\+(\\d+)`, "i").exec(String(stats));
  return m ? Number(m[1]) : null;
}
/** The damage the Shared Summons row gives this attack ("2d4" from "Shortbow +3, two shots (2d4 each, ..."); null when the row doesn't name it. */
export function servantAttackDamage(name, stats) {
  const base = attackBase(name);
  if (!base || !stats) return null;
  const esc = base.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const m = new RegExp(`\\b${esc}\\s*\\+\\d+(?:,\\s*\\w+\\s+shots)?\\s*\\(\\s*(\\d*d\\d+(?:\\s*[+\\-−]\\s*\\d+(?![\\dd]))?)`, "i").exec(stats);
  return m ? m[1].replace(/\s+/g, "").replace("−", "-") : null;
}
export function servantAttackName(name, stats) {
  const n = servantAttackCount(name, stats);
  if (n == null) return name;
  return n > 1 ? `${attackBase(name)} ×${n}` : attackBase(name);
}
/** Renames a servant's weapons so the attack count follows its table row. Weapons already listed once per attack (the Quasit's two Claws) are kept as they are. */
export function applyServantAttacks(items, stats, { damage = false, orig = null, attack = null } = {}) {
  const groups = new Map();
  for (const it of items ?? []) if (it.type === "weapon") {
    const k = attackBase(it.name).toLowerCase();
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(it);
  }
  for (const list of groups.values()) {
    const n = servantAttackCount(list[0].name, stats);
    if (n == null) continue;
    if (list.length === 1) setAttacks(list[0], n);
    else if (n === list.length) for (const it of list) setAttacks(it, 1);
  }
  // Its damage follows the row too (HB v0.10.154: the Sprite's shots are 2d4 each; the Imp's sting 2d4). Called after
  // Tier 1 and 2 doubling, so the row's dice are the final ones.
  if (damage) {
    for (const it of items ?? []) {
      if (it.type !== "weapon" || !it.system) continue;
      const d = servantAttackDamage(it.name, stats);
      if (d) it.system.damage = d;
      // And its attack bonus (HB 0.10.162: the Star Spawn Hulk's Slam +12, the Bestiary's +14).
      const b = servantAttackBonus(it.name, stats);
      if (b != null && attack != null) {
        const now = Number(attack) + (Number(it.system.magic) || 0) + (Number(it.system.attackBonus) || 0);
        if (now !== b) it.system.attackBonus = (Number(it.system.attackBonus) || 0) + b - now;
      }
    }
    servantAbilities(items, stats, orig);
    // A power the row says it doesn't have as your servant (HB 0.10.162: "no Psychic Discharge of its own"; it is the
    // Star Spawn Hulk's Arrival instead).
    for (const m of String(stats ?? "").matchAll(/\bhas no ([A-Z][\w' -]*?) of its own\b/g)) {
      const name = m[1].trim().toLowerCase();
      for (let i = items.length - 1; i >= 0; i--) if (items[i]?.type !== "weapon" && String(items[i]?.name ?? "").trim().toLowerCase() === name) items.splice(i, 1);
    }
  }
  return items;
}
/**
 * A servant's abilities as its row reads them (HB v0.10.154): damage the row prints undoubled stays undoubled (the
 * Gazer's Frost ray, 2d6 cold), the Gazer picks one of its two rays, and the Sprite's sleep lasts until the end of the
 * target's next turn.
 */
function servantAbilities(items, stats, orig) {
  const row = String(stats ?? "");
  for (const it of items ?? []) {
    if (it.type === "weapon" || !it.system) continue;
    const was = orig?.get?.(it);
    const type = String(it.system.damageType ?? "").trim();
    if (was && was !== it.system.damage && type) {
      const has = d => new RegExp(`\\b${String(d).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s+${type}\\b`, "i").test(row);
      if (has(was) && !has(it.system.damage)) it.system.damage = was;
    }
    let d = String(it.system.description ?? "");
    if (/one it chooses and one rolled at random/i.test(row)) {
      d = d.replace(/Two random rays a turn/i, "Two rays a turn, one it chooses and one rolled at random,")
        .replace(/two at random each turn/i, "two each turn: one it chooses, one at random");
    }
    if (/Unconscious until the end of its next turn/i.test(row) && /sleep/i.test(it.name)) {
      d = d.replace(/for <strong>1d6<\/strong> hours/i, "until the end of its next turn").replace(/for 1d6 hours/i, "until the end of its next turn");
      if (/the first hit/i.test(row) && !/first hit/i.test(d)) d = d.replace(/^<p>A creature hit/i, "<p>The first creature it hits each turn");
    }
    it.system.description = d;
  }
}

/**
 * A Pact of the Chain servant's Arrival (HB v0.10.103), on the summons card: saves against the Class Save DC, effects
 * until the end of the creature's next turn unless it says otherwise; Greater Arrivals (15th) doubles a radius and
 * lets a one-enemy Arrival take two.
 */
export function arrivalHtml(a) {
  const dc = a.dc ? ` Saves are against your Class Save DC (${a.dc}).` : " Saves are against your Class Save DC.";
  return `<p><strong>Arrival, ${esc(a.name)}:</strong> ${esc(a.text)}</p>
    <p class="arn-card-meta">${esc(`Effects last until the end of the creature's next turn unless it says otherwise.${dc} A creature Stunned by an Arrival can't be Stunned by an Arrival again this encounter.${a.greater ? " Greater Arrivals: its radius doubles, and if it targets one enemy it targets two." : ""}`)}</p>`;
}

/** Make the creatures, put them on the map and in the combat, and remember them on the caster. */
async function placeSummon(caster, token, plan, now) {
  // The Shaman's spirit is a class companion, not a spell-made attacker: its own record ("spirit"), so a summoning
  // spell and the spirit don't replace each other.
  const key = recKey(plan.kind);
  // Two servants (Pact of the Chain, 17th from HB 0.10.161): a second pact servant at least one tier lower than the first joins the
  // first instead of replacing it. Each keeps its own time.
  const before = caster.getFlag(SYS, key);
  const second = secondServant(caster, before, plan);
  if (!second) await endSummon(caster, "replaced", key);
  const scene = token.parent;
  const folder = await summonedFolder();
  const owners = Object.fromEntries(game.users.filter(u => !u.isGM && caster.testUserPermission(u, "OWNER")).map(u => [u.id, CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER]));
  const grid = scene.grid?.size ?? 100;
  const taken = scene.tokens.filter(t => !t.hidden).map(t => ({ x: Math.round(t.x / grid), y: Math.round(t.y / grid), w: Math.max(1, Math.round(t.width)), h: Math.max(1, Math.round(t.height)) }));
  const actorIds = [];
  const tokenData = [];
  const names = [];
  for (const p of plan.picks) {
    // A creature from the Bestiary, or one built from its caster's stats (the Shaman's ancestor spirit).
    const src = p.data ? null : await fromUuid(p.entry.uuid);
    if (!p.data && !src) continue;
    const data = p.data ? foundry.utils.deepClone(p.data) : src.toObject();
    delete data._id;
    data.folder = folder?.id ?? null;
    data.ownership = { default: CONST.DOCUMENT_OWNERSHIP_LEVELS.NONE, ...owners };
    data.prototypeToken = { ...(data.prototypeToken ?? {}), actorLink: false, disposition: token.disposition ?? 1 };
    foundry.utils.setProperty(data, `flags.${SYS}.summoned`, { casterUuid: caster.uuid, source: plan.name, ...(key !== "summon" ? { key } : {}) });
    if (p.entry) foundry.utils.setProperty(data, `flags.${SYS}.bestiary`, p.entry.uuid);
    if (plan.kind === "pact" || plan.kind === "rabble") pactPowers(data);
    // Call the Rabble: minions of the Shared Summons servants (their table's attacks; 1 HP).
    if (p.minion) {
      foundry.utils.setProperty(data, "system.attributes.minion", true);
      foundry.utils.setProperty(data, "system.attributes.hp.value", 1);
      foundry.utils.setProperty(data, "system.attributes.hp.max", 1);
    }
    const orig = new Map((data.items ?? []).map(it => [it, it.system?.damage]));
    // Call the Rabble's minions are Tier 1 servants: doubled as one, then their row's attacks (HB v0.10.138).
    if (plan.double || (p.minion && p.servant)) {
      for (const it of data.items ?? []) {
        if (it.system?.damage) it.system.damage = doubleDice(it.system.damage);
        for (const b of it.system?.bonusDamage ?? []) b.formula = doubleDice(b.formula);
      }
    }
    if (p.minion && p.servant) applyServantAttacks(data.items, p.servant.stats, { damage: true, orig, attack: data.system?.attributes?.attack });
    // A Warlock's servant has the HP and AC of its Shared Summons table (HB v0.10.103), and Servant's Vigour adds
    // temporary HP equal to the Warlock's level and +1 AC.
    if (plan.servant) {
      // How many times each attack is made follows the table too (HB v0.10.105: the Spined Devil throws one tail spine).
      applyServantAttacks(data.items, plan.servant.stats, { damage: true, orig, attack: data.system?.attributes?.attack });
      // What the Warlock's Pact and invocations give it (Bound Command, Servant's Fury, Honed Servant, Feeding Bond).
      data.items = [...(data.items ?? []), ...servantGifts(caster, plan)];
      const hp = data.system.attributes.hp;
      hp.max = plan.servant.hp; hp.value = hp.max;
      data.system.attributes.ac = plan.servant.ac + (plan.vigour ? 1 : 0);
      if (plan.vigour) hp.temp = plan.vigour;
    }
    const actor = await Actor.create(data, { arneyanGrant: true });
    actorIds.push(actor.id);
    const w = Math.max(1, Math.round(data.prototypeToken.width ?? 1)), h = Math.max(1, Math.round(data.prototypeToken.height ?? 1));
    const spots = freeSpots(Math.round(token.x / grid), Math.round(token.y / grid), Math.max(1, Math.round(token.width)), Math.max(1, Math.round(token.height)), w, h, taken, p.count);
    const label = p.entry?.name ?? data.name;
    names.push(spots.length > 1 ? `${label} × ${spots.length}` : label);
    for (const s of spots) {
      taken.push({ x: s.x, y: s.y, w, h });
      const doc = await actor.getTokenDocument({ x: s.x * grid, y: s.y * grid, disposition: token.disposition ?? 1, actorLink: false }, { parent: scene });
      tokenData.push(doc.toObject());
    }
  }
  const made = tokenData.length ? await scene.createEmbeddedDocuments("Token", tokenData) : [];
  // Straight after the caster in the caster's combat.
  const combat = game.combats.find(c => c.scene?.id === scene.id && c.combatants.some(cb => cb.tokenId === token.id))
    ?? game.combats.find(c => c.scene?.id === scene.id && c.combatants.some(cb => cb.actorId === caster.id));
  let expires = null;
  if (combat) {
    const cb = combat.combatants.find(x => x.tokenId === token.id);
    const init = Number.isFinite(cb?.initiative) ? cb.initiative - 0.01 : null;
    await combat.createEmbeddedDocuments("Combatant", made.map(t => ({ tokenId: t.id, sceneId: scene.id, actorId: t.actorId, initiative: init, flags: { [SYS]: { summonedBy: cb?.id ?? "" } } })), { arneyanSummon: true });
    if (combat.started) expires = { combat: combat.id, round: combat.round + Math.ceil(plan.seconds / roundSeconds()), turn: combat.turn ?? 0 };
    // Until the encounter ends (Call the Rabble): tied to this combat even before it starts.
    else if (plan.kind === "rabble") expires = { combat: combat.id, round: 99999, turn: 0 };
  }
  let rec = {
    id: foundry.utils.randomID(), name: names.join(", "),
    source: plan.name, kind: plan.kind, tier: plan.tier ?? 0, sceneId: scene.id, tokenIds: made.map(t => t.id), actorIds,
    endsAt: now + plan.seconds, expires, concentration: plan.concentration, ...(plan.chain ? { chain: true } : {}), ...(plan.kind === "rabble" ? { encounter: true } : {})
  };
  const came = rec.name;
  if (second) rec = mergeServants(before, rec);
  await caster.update({ [`flags.${SYS}.${key}`]: rec });
  // Undo (usecard.mjs): these creatures go, and what they cost comes back.
  plan.called = { t: "summon", uuid: caster.uuid, key, tokens: made.map(t => t.id) };
  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor: caster }),
    flags: { [SYS]: spentFlags({ entries: [plan.called, ...(plan.entries ?? [])] }) },
    content: `<div class="arn-card">${plan.item?._cardHead?.(plan.name) ?? `<header class="arn-card-title"><i class="fa-solid fa-dragon"></i> <span>${esc(plan.name)}</span></header>`}${costHtml(plan.cost || "No cost")}
      <p>${esc(shownName(caster))} calls ${esc(came)}${plan.rolled ? ` (${esc(plan.rolled)} rolled: ${made.length})` : ""}. ${made.length} creature${made.length === 1 ? "" : "s"} beside ${esc(shownName(caster))}, ${plan.kind === "rabble" ? "until the encounter ends" : `for ${formatSpan(plan.seconds)}`}${plan.concentration ? " while concentrating" : ""}.${combat ? " They act straight after their summoner." : ""}</p>
      ${plan.note ? `<p class="arn-card-meta">${esc(plan.note)}</p>` : ""}${plan.arrival ? arrivalHtml(plan.arrival) : ""}</div>`
  });
  return rec;
}

/**
 * Two servants (Pact of the Chain, 17th from HB 0.10.161: "the second at least one tier lower"): may this pact summons join the one
 * already there? Only a Chain Warlock of 17th, with one servant out (not two), and the new one lower. Pure.
 */
export function secondServant(caster, rec, plan) {
  if (!rec || rec.kind !== "pact" || plan?.kind !== "pact" || !plan.chain || (rec.parts?.length ?? 1) >= 2) return false;
  const lvl = Number(caster?.items?.find?.(i => i.type === "class" && /^warlock/i.test(i.name))?.system?.levels) || 0;
  if (lvl < 17 || !caster.items.some(i => i.type === "ability" && i.name === "Two servants")) return false;
  // "The second at least one tier lower": a second servant of the same or a higher tier replaces the first instead.
  return Number(plan.tier) < Number(rec.tier);
}

/** One record for two servants: each one's tokens and time kept as a part; the record lasts while either does. Pure. */
export function mergeServants(first, second) {
  const part = r => ({ name: r.name, tier: r.tier, tokenIds: r.tokenIds, actorIds: r.actorIds, endsAt: r.endsAt, expires: r.expires });
  const parts = [...(first.parts ?? [part(first)]), part(second)];
  const later = (a, b) => (!a ? b : !b ? a : (b.round > a.round ? b : a));
  return { ...first, name: parts.map(p => p.name).join(" and "), tier: Math.max(...parts.map(p => Number(p.tier) || 0)),
    tokenIds: parts.flatMap(p => p.tokenIds), actorIds: parts.flatMap(p => p.actorIds), parts,
    endsAt: Math.max(...parts.map(p => Number(p.endsAt) || 0)), expires: parts.map(p => p.expires).reduce(later, null) };
}

/**
 * What a Warlock's servant gets from the Pact and the invocations, as features on its sheet: Bound Command (Chain:
 * your Charisma modifier on its attack rolls, and on one hit's damage a round), Servant's Fury (+1d6 of your Path's kind
 * on one hit a round), Honed Servant (12th: critical on 19 or 20), Feeding Bond (HP back when it drops a creature).
 */
export function servantGifts(caster, plan) {
  const invs = invocationsOf(caster);
  const lvl = Number(warlockOf(caster)?.system?.levels) || 0;
  const cha = Number(caster.system?.abilities?.cha?.mod) || 0;
  const kits = caster.items.filter(i => i.type === "kit").map(i => i.name);
  const path = pactPath(kits);
  const fury = { infernal: "fire", abyss: "acid", fey: "cold", goo: "psychic" }[path] ?? "";
  const out = [];
  // Two servants (17th): Bound Command, Pack Hunter and the Summons invocations go to one servant of your choice each round.
  const two = lvl >= 17 && caster.items.some(i => i.type === "ability" && i.name === "Two servants");
  const gift = (name, text, rules) => out.push({ name, type: "ability", img: "icons/svg/aura.svg", system: { description: `<p>${esc(text)}${two ? " With two servants out, this applies to one of them each round (your choice)." : ""}</p>`, kind: "monster", rules } });
  if (plan.chain) gift("Bound Command", `From ${caster.name}'s Pact of the Chain: +${cha} (Charisma) to its attack rolls, and +${cha} to the damage of one hit each round.`,
    [{ key: "attack", value: String(cha), when: "", label: "Bound Command" }, { key: "note.damage", value: `Bound Command: +${cha} to the damage of one hit this round.`, when: "", label: "" }]);
  if (invs.has("Servant's Fury") && fury) gift("Servant's Fury", `One of its hits each round deals +1d6 ${fury} damage.`, [{ key: "note.damage", value: `Servant's Fury: +1d6 ${fury} on one hit this round.`, when: "", label: "" }]);
  if (invs.has("Honed Servant") && lvl >= 12) gift("Honed Servant", "Its attacks score a critical hit on a 19 or 20.", [{ key: "crit.range", value: "19", when: "", label: "Honed Servant" }]);
  if (invs.has("Feeding Bond")) gift("Feeding Bond", `When it drops a creature, it regains ${lvl} HP (${caster.name}'s Warlock level).`, [{ key: "note.attack", value: `Feeding Bond: when it drops a creature, it regains ${lvl} HP.`, when: "", label: "" }]);
  return out;
}

/** Where a summoning's record lives on its caster: "spirit" for the Shaman's ancestor spirit, "rabble" for Call the Rabble's minions, else "summon". Pure. */
export const recKey = kind => (kind === "spirit" ? "spirit" : kind === "rabble" ? "rabble" : "summon");
const REC_KEYS = ["summon", "spirit", "rabble"];

/**
 * Whose turn a combatant follows, in its fight: a summoned creature's caster, a companion's master, or (for a creature a
 * player owns that isn't a character, such as a Phantasm made by hand) that player's character. null when none.
 */
export function leaderOf(c) {
  const combat = c?.parent;
  const actor = c?.actor ?? c?.token?.actor ?? null;
  if (!combat || !actor || actor.type === "character") return null;
  const f = actor.flags?.[SYS] ?? {};
  let lead = "";
  const casterUuid = f.summoned?.casterUuid;
  if (casterUuid) lead = globalThis.fromUuidSync?.(casterUuid)?.id ?? String(casterUuid).split(".").pop();
  else if (f.companion?.master) lead = f.companion.master;
  else if (actor.type === "npc") {
    const owners = (game.users?.contents ?? []).filter(u => !u.isGM && actor.testUserPermission?.(u, "OWNER"));
    const chars = [...new Set(owners.map(u => u.character?.id).filter(Boolean))];
    if (chars.length === 1) lead = chars[0];
  }
  if (!lead) return null;
  return combat.combatants.find(x => x.id !== c.id && x.actorId === lead) ?? null;
}

/** End a caster's summon (or spirit): tokens, combatants and the summoned actors go. GM only. */
export async function endSummon(caster, reason = "ended", key = "summon") {
  const rec = caster?.getFlag?.(SYS, key);
  if (!rec || !game.users.activeGM?.isSelf) return;
  await caster.unsetFlag(SYS, key);
  const scene = game.scenes.get(rec.sceneId);
  const ids = new Set(rec.tokenIds ?? []);
  for (const combat of game.combats) {
    const gone = combat.combatants.filter(c => ids.has(c.tokenId)).map(c => c.id);
    if (gone.length) await combat.deleteEmbeddedDocuments("Combatant", gone).catch(() => null);
  }
  const tokens = scene ? [...ids].filter(id => scene.tokens.has(id)) : [];
  if (tokens.length) await scene.deleteEmbeddedDocuments("Token", tokens).catch(() => null);
  for (const id of rec.actorIds ?? []) {
    const a = game.actors.get(id);
    if (a && !game.scenes.some(s => s.tokens.some(t => t.actorId === id))) await a.delete({ arneyanForce: true }).catch(() => null);
  }
  // A slain servant: not again until a long rest; a Pact of the Chain servant once the encounter ends (HB v0.10.103).
  if (reason === "slain" && rec.kind === "pact") {
    // The fight it fell in: the one going on now with its summoner (a lasting servant can outlive the fight it came in).
    const fight = (game.combats?.contents ?? []).find(c => c.started && c.combatants.some(cb => cb.actorId === caster.id))?.id ?? rec.expires?.combat ?? "";
    await caster.setFlag(SYS, "pactSlain", rec.chain ? `encounter:${fight}` : true);
  }
  const why = { replaced: "a new summoning replaces it", dismissed: "dismissed", time: "its time is up", concentration: "concentration ended", slain: "slain", attacker: "another spell-made attacker replaces it" }[reason] ?? reason;
  if (rec.name && reason !== "undone") await summonCard(caster, `${rec.source} ends`, `<p>${esc(shownName(caster))}'s ${esc(rec.name)} departs: ${esc(why)}.${reason === "slain" && rec.kind === "pact" ? (rec.chain ? " It can be called again once the encounter ends." : " It can't be called again until a long rest.") : ""}</p>`);
}

/** A bare line about a summoning, as a card (the Sheet & Card Standard, R-F67). */
const summonCard = (caster, title, html) => ChatMessage.create({ speaker: ChatMessage.getSpeaker({ actor: caster }), content: `<div class="arn-card"><header class="arn-card-title"><i class="fa-solid fa-dragon"></i> <span>${esc(title)}</span></header>${html}</div>` });

/**
 * Undo on a summoning's card (usecard.mjs): the creatures it called go, with no card of their own. `tokens`: the ones
 * that card called, so the other of two servants stays. The active GM's client does it. Returns their name, "" for none.
 */
export async function undoSummon(caster, key, tokens = []) {
  const rec = caster?.getFlag?.(SYS, key), mine = new Set(tokens ?? []);
  if (!rec || !(rec.tokenIds ?? []).some(id => mine.has(id))) return "";
  if (!game.users.activeGM?.isSelf) return "";
  const parts = (rec.parts ?? []).filter(p => (p.tokenIds ?? []).some(id => mine.has(id)));
  if (parts.length && parts.length < rec.parts.length) { await endPart(caster, rec, parts, { quiet: true }); return parts.map(p => p.name).join(" and "); }
  await endSummon(caster, "undone", key);
  return rec.name;
}

/** Actors (world and unlinked tokens) holding a summon record. */
function summoners(key = "summon") {
  const out = game.actors.filter(a => a.flags?.[SYS]?.[key]);
  for (const s of game.scenes) for (const t of s.tokens) if (!t.actorLink && t.actor?.flags?.[SYS]?.[key]) out.push(t.actor);
  return out;
}

async function checkTimes() {
  if (!game.users.activeGM?.isSelf) return;
  const now = game.time.worldTime;
  for (const key of REC_KEYS) for (const a of summoners(key)) {
    const rec = a.getFlag(SYS, key);
    if (summonOver(rec, now, game.combats)) { await endSummon(a, "time", key); continue; }
    // Two servants: the one whose time is up goes, the other stays.
    const done = (rec?.parts ?? []).filter(p => summonOver(p, now, game.combats));
    if (done.length) await endPart(a, rec, done);
  }
}

/** Two servants: one of them goes (its time is up); the record keeps the other. GM only. */
async function endPart(caster, rec, done, { quiet = false } = {}) {
  const scene = game.scenes.get(rec.sceneId);
  const ids = new Set(done.flatMap(p => p.tokenIds ?? []));
  for (const combat of game.combats) {
    const gone = combat.combatants.filter(c => ids.has(c.tokenId)).map(c => c.id);
    if (gone.length) await combat.deleteEmbeddedDocuments("Combatant", gone).catch(() => null);
  }
  const tokens = scene ? [...ids].filter(id => scene.tokens.has(id)) : [];
  if (tokens.length) await scene.deleteEmbeddedDocuments("Token", tokens).catch(() => null);
  // The departed servant's actor goes too (as endSummon does).
  for (const id of done.flatMap(p => p.actorIds ?? [])) {
    const a = game.actors.get(id);
    if (a && !game.scenes.some(sc => sc.tokens.some(t => t.actorId === id))) await a.delete({ arneyanForce: true }).catch(() => null);
  }
  const keep = rec.parts.filter(p => !done.includes(p));
  const only = keep[0];
  await caster.setFlag(SYS, "summon", { ...rec, name: only.name, tier: only.tier, tokenIds: only.tokenIds, actorIds: only.actorIds, endsAt: only.endsAt, expires: only.expires, parts: null });
  if (!tokens.length || quiet) return;
  await summonCard(caster, `${rec.source} ends`, `<p>${esc(shownName(caster))}'s ${esc(done.map(p => p.name).join(" and "))} departs: its time is up.</p>`);
}

/** A summoned creature at 0 HP vanishes; when the last of a summoning goes, the summon ends. */
const vanishing = new Set();
async function vanishIfDown(tokenDoc) {
  if (!game.users.activeGM?.isSelf || !tokenDoc?.actor) return;
  // updateActor and updateToken can both fire for one change: only once per token.
  if (vanishing.has(tokenDoc.id)) return;
  vanishing.add(tokenDoc.id);
  try { return await vanishOnce(tokenDoc); } finally { setTimeout(() => vanishing.delete(tokenDoc.id), 1000); }
}
async function vanishOnce(tokenDoc) {
  const info = tokenDoc.actor.flags?.[SYS]?.summoned;
  if (!info || (tokenDoc.actor.system?.attributes?.hp?.value ?? 1) > 0) return;
  const caster = await fromUuid(info.casterUuid).catch(() => null);
  const key = REC_KEYS.includes(info.key) ? info.key : "summon";
  const rec = caster?.getFlag(SYS, key);
  if (!rec?.tokenIds?.includes(tokenDoc.id)) return;
  // Unbroken Chain (Pact of the Chain, 9th): once an encounter, a servant that drops rises again at half its HP.
  const unbroken = rec.chain ? caster.items.find(i => i.type === "ability" && i.name === "Unbroken Chain" && (Number(i.system.uses?.value) || 0) > 0) : null;
  if (unbroken) {
    const max = Number(tokenDoc.actor.system?.attributes?.hp?.max) || 1, had = unbroken.usesCount;
    await unbroken.update({ "system.uses.value": Math.max(0, (Number(unbroken.system.uses.value) || 0) - 1) });
    await tokenDoc.actor.update({ "system.attributes.hp.value": Math.max(1, Math.floor(max / 2)) });
    return spendCard(unbroken, { cost: costText(had, 1), text: `${tokenDoc.name} rises again at half its HP (${Math.max(1, Math.floor(max / 2))}).`, noUndo: "It is back up: no Undo." });
  }
  const left = rec.tokenIds.filter(id => id !== tokenDoc.id && tokenDoc.parent.tokens.has(id));
  if (!left.length) return endSummon(caster, "slain", key);
  for (const combat of game.combats) {
    const gone = combat.combatants.filter(c => c.tokenId === tokenDoc.id).map(c => c.id);
    if (gone.length) await combat.deleteEmbeddedDocuments("Combatant", gone).catch(() => null);
  }
  let next = { ...rec, tokenIds: left };
  if (rec.parts) {
    // Two servants: a servant whose last token drops is gone (its actor too); the record keeps the other.
    const parts = rec.parts.map(p => ({ ...p, tokenIds: (p.tokenIds ?? []).filter(id => id !== tokenDoc.id) }));
    const gone = parts.filter(p => !p.tokenIds.length), kept = parts.filter(p => p.tokenIds.length);
    next = kept.length === 1 ? { ...rec, name: kept[0].name, tier: kept[0].tier, tokenIds: kept[0].tokenIds, actorIds: kept[0].actorIds, endsAt: kept[0].endsAt, expires: kept[0].expires, parts: null } : { ...next, parts };
    next.goneActors = gone.flatMap(p => p.actorIds ?? []);
  }
  const goneActors = next.goneActors ?? [];
  delete next.goneActors;
  await caster.setFlag(SYS, key, next);
  await tokenDoc.delete().catch(() => null);
  // Two servants: the departed servant's actor goes once its last token has.
  for (const id of goneActors) {
    const a = game.actors.get(id);
    if (a && !game.scenes.some(sc => sc.tokens.some(t => t.actorId === id))) await a.delete({ arneyanForce: true }).catch(() => null);
  }
}

async function onSocket(msg, senderId) {
  if (!game.users.activeGM?.isSelf || !msg || typeof msg !== "object") return;
  try {
    if (msg.action === "world.summon") await doSummonRequest(msg, senderId);
    else if (msg.action === "world.dismissSummon") {
      const sender = game.users.get(senderId);
      const caster = await fromUuid(String(msg.casterUuid ?? "")).catch(() => null);
      if (caster instanceof Actor && sender && caster.testUserPermission(sender, "OWNER")) await endSummon(caster, "dismissed", REC_KEYS.includes(msg.key) ? msg.key : "summon");
    }
  } catch (err) {
    console.warn("Arneyan | summon", err);
    if (msg.action === "world.summon") ChatMessage.create({ whisper: [senderId, game.user.id], content: `<div class="arn-card"><header class="arn-card-title"><i class="fa-solid fa-dragon"></i> <span>Summoning didn't happen</span></header><p>${esc(err.message)}</p></div>` });
  }
}

/** How long a summoning (or one of two servants) has left, in words. */
function timeLeft(rec) {
  const now = globalThis.game?.time?.worldTime ?? 0;
  const c = rec.expires?.combat ? globalThis.game?.combats?.get?.(rec.expires.combat) : null;
  if (rec.encounter) return "gone when the encounter ends";
  if (c?.started) { const n = Math.max(0, rec.expires.round - c.round); return `${n} round${n === 1 ? "" : "s"} left`; }
  return Number.isFinite(rec.endsAt) ? `${formatSpan(rec.endsAt - now)} left` : "";
}

/** The summons on an actor for its sheet, each { name, source, left, concentration, key }: a spell or Pact summons, the Shaman's ancestor spirit, Call the Rabble's minions. */
export function summonList(actor) {
  return REC_KEYS.map(key => [key, actor?.flags?.[SYS]?.[key]]).filter(([, rec]) => rec)
    .map(([key, rec]) => ({ name: rec.name, source: rec.source, left: timeLeft(rec), concentration: !!rec.concentration, key }));
}
export const summonSummary = actor => summonList(actor)[0] ?? null;

/**
 * On a summoned creature's own sheet (the Sheet & Card Standard, section 5): who called it, with what, and how long it
 * lasts. null for any other creature.
 */
export function summonedBy(actor) {
  const f = actor?.flags?.[SYS]?.summoned;
  if (!f?.casterUuid) return null;
  let caster = null;
  try { caster = globalThis.fromUuidSync?.(f.casterUuid) ?? null; } catch { caster = null; }
  const rec = caster?.flags?.[SYS]?.[f.key ?? "summon"], mine = r => (r?.actorIds ?? []).includes(actor.id);
  const own = rec?.parts?.find(mine) ?? (mine(rec) ? rec : null);
  return { kind: "Summoned", label: f.source || "Summoned", name: caster ? shownName(caster) : "someone no longer here", id: caster && !caster.isToken ? caster.id : "",
    text: "It acts right after its caster.", lasts: own ? `${timeLeft({ ...own, encounter: rec.encounter })}${rec.concentration ? ", while its caster concentrates" : ""}` : "" };
}

/** The clock or the round moved on: open sheets that say how long a summons has left say it afresh. */
function refreshSummonSheets() {
  for (const app of foundry.applications.instances?.values?.() ?? []) {
    const f = app.rendered && app.document?.documentName === "Actor" ? app.document.flags?.[SYS] : null;
    if (f && (f.summoned || REC_KEYS.some(k => f[k]))) app.render();
  }
}

/* -------------------------------------------- */
/*  Hooks                                       */
/* -------------------------------------------- */

function chatItem(message) {
  const uuid = message.flags?.[SYS]?.itemUuid;
  if (!uuid || typeof fromUuidSync !== "function") return null;
  try { return fromUuidSync(uuid); } catch { return null; }
}

export function registerSummons() {
  Hooks.once("ready", () => game.socket.on(SOCKET, onSocket));

  // A Summon button on summoning spells' cards and on Pact Summons, for whoever controls the caster.
  Hooks.on("renderChatMessageHTML", (message, html) => {
    // The spell's own card, not its damage or attack card.
    if (message.flags?.[SYS]?.kind) return;
    const item = chatItem(message);
    if (!item?.actor?.isOwner) return;
    const pact = item.type === "ability" && /^pact summons/i.test(item.name) && !/tier 4/i.test(item.name);
    if (!pact && !(item.type === "spell" && SUMMON_SPELLS[item.name])) return;
    const card = html.querySelector?.(".arn-card") ?? html;
    if (!card || card.querySelector(".arn-summon-btn")) return;
    const title = card.querySelector(".arn-card-title")?.textContent ?? "";
    const mode = /ritual/i.test(title) ? "ritual" : /bound servant|persistent summon/i.test(title) ? "bound" : "combat";
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "arn-summon-btn";
    btn.innerHTML = `<i class="fa-solid fa-dragon"></i> ${pact ? "Call your patron's servant" : "Summon creatures"}`;
    btn.addEventListener("click", ev => { ev.preventDefault(); openSummon(item, { mode, messageId: message.id }); });
    card.append(btn);
  });

  // Casting another spell-made attacker (a summoning, Spiritual Weapon and the like) ends the summon (GM).
  Hooks.on("createChatMessage", message => {
    if (!game.users.activeGM?.isSelf || message.flags?.[SYS]?.kind) return;
    let item = chatItem(message);
    // A spell from a scroll, a wand or a page has no item of its own: its card carries it.
    const f = message.flags?.[SYS];
    if (!item && f?.scrollSpell && f.actorUuid) item = { type: "spell", name: f.scrollSpell.name, actor: fromUuidSync(f.actorUuid), cast: true };
    if (item?.type !== "spell" || !item.actor || !(ATTACKER_SPELLS.includes(item.name) || ATTACKER_OLD_NAMES.includes(item.name) || SUMMON_SPELLS[item.name])) return;
    if (!f?.cast && !item.cast && !/Cast as|Concentrating/.test(message.content ?? "") && item.actor.type !== "npc") return;
    if (item.actor.getFlag(SYS, "summon")) endSummon(item.actor, "attacker");
  });

  // Durations: the world clock and the combat's rounds.
  Hooks.on("updateWorldTime", () => { checkTimes().catch(err => console.warn("Arneyan | summon time", err)); refreshSummonSheets(); });
  Hooks.on("updateCombat", (combat, changed) => {
    if ("turn" in changed || "round" in changed) checkTimes().catch(() => null);
    if ("round" in changed) refreshSummonSheets();
  });
  Hooks.on("deleteCombat", () => checkTimes().catch(() => null));

  // Concentration ends: a summon held by it ends too.
  Hooks.on("deleteActiveEffect", effect => {
    if (!game.users.activeGM?.isSelf || !effect.flags?.[SYS]?.concentration) return;
    const actor = effect.parent;
    const rec = actor?.getFlag?.(SYS, "summon");
    if (rec?.concentration && rec.source === effect.flags[SYS].sourceName) endSummon(actor, "concentration");
  });

  // 0 HP: the creature vanishes.
  Hooks.on("updateActor", actor => { if (actor.isToken && actor.flags?.[SYS]?.summoned) vanishIfDown(actor.token).catch(() => null); });
  Hooks.on("updateToken", (token, changes) => {
    if (foundry.utils.hasProperty(changes, "delta.system.attributes.hp.value")) vanishIfDown(token).catch(() => null);
  });

  // They act straight after their summoner, whatever is rolled for them. Also a companion (its master), and a creature a
  // player made by hand that isn't a character, such as an Illusionist's Phantasm (TAC playtest, 6 Dec): after the
  // player's character in the same fight.
  Hooks.on("preCreateCombatant", c => {
    if (c.flags?.[SYS]?.summonedBy) return;
    const lead = leaderOf(c);
    if (!lead) return;
    c.updateSource({ [`flags.${SYS}.summonedBy`]: lead.id, ...(Number.isFinite(lead.initiative) ? { initiative: lead.initiative - 0.01 } : {}) });
  });
  Hooks.on("preUpdateCombatant", (c, changes, options) => {
    if (!("initiative" in changes) || changes.initiative === null || options.arneyanSummon) return;
    const by = c.flags?.[SYS]?.summonedBy;
    const m = (by ? c.parent?.combatants?.get(by) : null) ?? leaderOf(c);
    if (Number.isFinite(m?.initiative)) changes.initiative = m.initiative - 0.01;
  });
  Hooks.on("updateCombatant", (c, changes) => {
    if (!game.users.activeGM?.isSelf || !("initiative" in changes) || !Number.isFinite(c.initiative)) return;
    const follows = x => x.flags?.[SYS]?.summonedBy === c.id || leaderOf(x)?.id === c.id;
    const followers = c.parent.combatants.filter(x => x.id !== c.id && follows(x) && x.initiative !== c.initiative - 0.01);
    if (followers.length) c.parent.updateEmbeddedDocuments("Combatant", followers.map(x => ({ _id: x.id, initiative: c.initiative - 0.01 })), { arneyanSummon: true }).catch(() => null);
  });

  // A long rest lets a slain pact servant be called again, and refills the Bound Servants.
  Hooks.on("updateActor", (actor, changes, options, userId) => {
    if (userId !== game.user.id || !foundry.utils.hasProperty(changes, "system.rest.haven")) return;
    if (actor.getFlag(SYS, "pactSlain")) actor.unsetFlag(SYS, "pactSlain");
    if (actor.getFlag(SYS, "pactBound")) actor.unsetFlag(SYS, "pactBound");
  });
}
