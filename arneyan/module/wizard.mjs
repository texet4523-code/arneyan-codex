/**
 * The Wizard's slots hold spells (HB 0.10.140 to 0.10.142, R-S79, K394). After each long rest the player writes one
 * spell from the spellbook into each slot; a slot casts only its spell. The same spell can fill several slots, and a
 * lower-level spell can sit in a higher slot.
 * - Open Slots: one slot left empty (two from 10th) is filled with any book spell of its level or lower as it is cast.
 * - School Focus: one extra slot (a second from 10th, Second School) of any level, holding a spell of that school.
 * - Arcane Recovery brings slots back holding their spells (the slot pips: restoring one frees its last-used slot).
 * - A Ritual spell written in a slot (or, with Ritual Scholar from 6th, any in the book of a level it can cast) casts as a ritual without
 *   spending a slot.
 * - Rote Learning (Apprentice kit): its 1st-level spell casts from any slot of 1st level or higher.
 * - Spell Mastery (20th): its spell needs no slot.
 *
 * The Spellblade writes its slots the same way (HB 0.10.145, K400), with one Open Slot (two from 10th, HB 0.10.159) and none of the Wizard's School
 * Focus, Rote Learning or Spell Mastery; a Ritual written in a slot casts as a ritual without the slot (HB 0.10.194), as
 * the Wizard's does; Warded Self (a spell that targets only you lasts twice as
 * long) is a note on the cast.
 *
 * The Necromancer too (HB 0.10.156): one Open Slot (two from 10th), and a Grave Slot (a second from 10th), an extra slot
 * of any level it can cast that holds a Necromancy spell (kept as a School Focus slot of Necromancy). Soul Tax is paid
 * at dawn before writing: a slot already spent when the slots are written holds nothing that day.
 *
 * HB 0.10.191 (K461): after a long rest the Wizard can also swap any of its cantrips for others on the Wizard list, in
 * the same window (not the Spellblade or the Necromancer, and not one a kit or a feature put on the sheet; an ancestry's extra
 * cantrip is added by hand, so it can't be told apart and is offered too).
 *
 * Hedge Wizard, Home-Made Spell (HB 0.10.194): one spell written in the slots and one change (two from 9th), chosen in
 * the same window and kept until the next writing; the spell's prepared data reads as changed (applyHomeMade).
 *
 * Kept on the Wizard class item: flags.arneyan.written = { levels: { "1": [{ spell, used, open, at }] }, school: [{
 * level, spell, used, school }], rote, mastery, homeMade: [{ spell, change }] }. A Wizard with nothing written casts as before (with a reminder), so
 * an older character keeps working until its player writes.
 */
import { unset } from "./compat.mjs";
import { slotCost } from "./usecard.mjs";
import { manyHandsNote } from "./wizardkits.mjs";
import { askRitual, fighting, ritualNote } from "./ritual.mjs";

const SYS = "arneyan";
const esc = s => foundry.utils.escapeHTML(String(s ?? ""));
const ORD = ["Cantrip", "1st", "2nd", "3rd", "4th", "5th", "6th", "7th", "8th", "9th"];

/** A class whose slots hold written spells: the Wizard, the Spellblade from HB 0.10.145, the Necromancer from 0.10.156. */
export const VANCIAN = /^(wizard|spellblade|necromancer)\b/i;
export const isWizard = cls => cls?.type === "class" && VANCIAN.test(String(cls.name ?? ""));
const isSpellblade = cls => /^spellblade\b/i.test(String(cls?.name ?? ""));
const isNecromancer = cls => /^necromancer\b/i.test(String(cls?.name ?? ""));
const feature = (actor, name) => [...(actor?.items ?? [])].find(i => ["ability", "feat"].includes(i.type) && i.name === name) ?? null;
const levelOf = cls => Number(cls?.system?.levels) || 0;

/** How many slots may be left open (Open Slots: 1, 2 from 10th). Pure. */
export function openCount(actor, cls) {
  if (isSpellblade(cls)) return levelOf(cls) >= 10 ? 2 : 1;   // HB 0.10.159: two from 10th
  if (isNecromancer(cls)) return levelOf(cls) >= 10 ? 2 : 1;
  // The Lorehunter's Straight from the Page (HB 0.10.202): one more.
  return (feature(actor, "Open Slots") ? (levelOf(cls) >= 10 ? 2 : 1) : 0) + (feature(actor, "Straight from the Page") ? 1 : 0);
}

/** The School Focus schools picked (one, two from 10th); a Necromancer's Grave Slots are Necromancy's. Pure. */
export function focusSchools(actor, cls = null) {
  if (cls && isNecromancer(cls)) return feature(actor, "Grave Slot") ? (levelOf(cls) >= 10 ? ["Necromancy", "Necromancy"] : ["Necromancy"]) : [];
  const f = feature(actor, "School Focus");
  const v = f?.system?.optionChoice?.value;
  return (Array.isArray(v) ? v : v ? [v] : []).map(String).filter(Boolean);
}

/** What was written, or null. */
export const writtenOf = cls => cls?.flags?.[SYS]?.written ?? null;

/**
 * The slots to write: { level: count } from the caster's totals (the table, Intelligence bonus slots and extras).
 * Pure: `caster` as actor.system.casters gives it.
 */
export function slotCounts(caster) {
  const out = {};
  for (let l = 1; l <= 9; l++) { const n = Number(caster?.slots?.[l]?.total) || 0; if (n > 0) out[l] = n; }
  return out;
}

/** Is this spell of a level the caster can cast (a slot of its level or higher, spent or not)? `counts` from slotCounts. Pure. */
export const castable = (counts, level) => Object.keys(counts ?? {}).some(l => Number(l) >= (Number(level) || 0));
/** Ritual Scholar is the Wizard's: it doesn't reach a second class's spellbook (Spellblade, Necromancer). */
const isScholar = (actor, cls) => /^wizard\b/i.test(cls?.name ?? "") && !!feature(actor, "Ritual Scholar");
/**
 * The Ritual spells Ritual Scholar covers (HB 0.10.193, K463): in the spellbook, of a level the Wizard can cast. A higher
 * one copied in waits. A cantrip needs no slot, so it isn't one. Pure.
 */
export const scholarRituals = (book, counts) => (book ?? []).filter(s => s.system?.ritual && Number(s.system.level) > 0 && castable(counts, s.system.level));

/** The book spells that fit a slot of this level (its level or lower, 1st or higher), by level then name. Pure. */
export function bookFor(spells, level, school = "") {
  return spells.filter(s => (Number(s.system?.level) || 0) >= 1 && (Number(s.system?.level) || 0) <= level && (!school || String(s.system?.school ?? "").toLowerCase() === school.toLowerCase()))
    .sort((a, b) => (b.system.level - a.system.level) || a.name.localeCompare(b.name));
}

/** The class's spells (its own and those with no class), the spellbook as the sheet holds it. */
function bookOf(actor, cls) {
  const own = String(cls?.name ?? "Wizard").split(/\s*\(/)[0].toLowerCase();
  return [...actor.items].filter(i => i.type === "spell" && (!i.system?.className || String(i.system.className).toLowerCase() === own));
}

/* -------------------------------------------- */
/*  Home-Made Spell (Hedge Wizard, HB 0.10.194) */
/* -------------------------------------------- */

/** The damage types a home-made spell can deal instead of its own. */
export const HOMEMADE_TYPES = ["acid", "cold", "fire", "lightning", "thunder"];
const HOMEMADE = { range: "its range doubles", quiet: "it needs no verbal components", still: "it needs no somatic components" };
/** A change in words: "all its damage is cold", "its range doubles". */
export const homeMadeText = change => HOMEMADE[change] ?? `all its damage is ${change}`;
/** How many changes this Wizard makes as it writes its slots: 1, 2 from 9th; 0 without the feature. Pure. */
export const homeMadeCount = (actor, cls) => (/^wizard\b/i.test(cls?.name ?? "") && feature(actor, "Home-Made Spell") ? (levelOf(cls) >= 9 ? 2 : 1) : 0);

const hasV = c => /(^|[\s,])V(?=\s*(,|\(|$))/.test(String(c ?? "").replace(/\([^)]*\)/g, ""));
const hasS = c => /(^|[\s,])S(?=\s*(,|\(|$))/.test(String(c ?? "").replace(/\([^)]*\)/g, ""));
const without = (c, letter) => String(c ?? "").replace(new RegExp(`(^|,\\s*)${letter}(?=\\s*(,|\\(|$))`), "").replace(/^\s*,\s*/, "").trim();
const INWORDS = /\d+d\d+[^.;]{0,40}\b(damage|acid|cold|fire|force|lightning|necrotic|poison|psychic|radiant|thunder)\b/i;
/** Why a spell (its own data) can't take a change, or "" when it can. Pure. */
export function homeMadeNo(sys, change) {
  // Some deal theirs in their words only (Prismatic Wall): the change is the note on the card.
  if (HOMEMADE_TYPES.includes(change)) return sys?.damage ? (sys.damageType !== "healing" ? "" : "it deals no damage") : INWORDS.test(String(sys?.description ?? "").replace(/<[^>]+>/g, "")) ? "" : "it deals no damage";
  if (change === "range") return /\d+\s*(ft|mile)/i.test(String(sys?.range ?? "")) && !/\btouch\b|^\s*self\b/i.test(String(sys.range)) && !sys?.template?.fromSelf ? "" : "it has no range to double (Self, Touch or an area from you)";
  if (change === "quiet") return hasV(sys?.components) ? "" : "it has no verbal components";
  if (change === "still") return hasS(sys?.components) ? "" : "it has no somatic components";
  return "that isn't one of the changes";
}
/** What the changes make of a spell's own data: { damageType, range, components }, only what differs. Pure. */
export function homeMadeSystem(sys, changes) {
  const out = {};
  for (const c of changes ?? []) {
    if (homeMadeNo({ ...sys, ...out }, c)) continue;
    if (HOMEMADE_TYPES.includes(c)) { if (sys.damage) out.damageType = c; }
    else if (c === "range") out.range = String(sys.range).replace(/(\d+)(?=\s*(?:ft|mile))/gi, n => String(Number(n) * 2)).replace(/\bmile\b/, "miles");
    else out.components = without(out.components ?? sys.components, c === "quiet" ? "V" : "S");
  }
  return out;
}
/** The changes on this spell until its Wizard next writes slots: ["cold"], or []. */
export function homeMadeOf(actor, spellId) {
  if (actor?.type !== "character") return [];
  for (const cls of actor.items ?? []) {
    const list = cls.type === "class" ? cls.flags?.[SYS]?.written?.homeMade : null;
    if (list?.length && homeMadeCount(actor, cls)) { const mine = list.filter(x => x.spell === spellId).map(x => x.change); if (mine.length) return mine; }
  }
  return [];
}
/** Prepared data only (never saved): the spell reads as changed wherever it is used, and as itself again after. */
export function applyHomeMade(item) {
  const changes = homeMadeOf(item.actor, item.id);
  if (!changes.length && !item._homeMade) return;
  const own = item._source?.system ?? {};
  Object.assign(item.system, { damageType: own.damageType ?? "", range: own.range ?? "", components: own.components ?? "" }, homeMadeSystem(own, changes));
  item._homeMade = changes.length > 0;
}
/**
 * The picks in the write-slots window ("home-0", "homeChange-0"...) as [{ spell, change }], or { error }. `inSlots`: the
 * ids written into slots; `get` looks a spell up. Pure.
 */
export function homeMadePicks(res, count, inSlots, get) {
  const out = [];
  for (let k = 0; k < count; k++) {
    const spell = res?.[`home-${k}`] || "", change = res?.[`homeChange-${k}`] || "";
    if (!spell && !change) continue;
    if (!spell || !change) return { error: "Home-Made Spell: choose both the spell and its change." };
    const s = get(spell), name = s?.name ?? "That spell";
    if (!inSlots.has(spell)) return { error: `Home-Made Spell: ${name} isn't written in one of your slots.` };
    const no = homeMadeNo(s?._source?.system ?? s?.system, change);
    if (no) return { error: `Home-Made Spell: ${name} can't take that change (${no}).` };
    if (out.some(x => x.spell === spell && (x.change === change || (HOMEMADE_TYPES.includes(change) && HOMEMADE_TYPES.includes(x.change))))) return { error: `Home-Made Spell: ${name} already has that change; pick another.` };
    out.push({ spell, change });
  }
  return out;
}

/**
 * Pick the slot a cast spends (pure): the lowest unused slot at the spell's level or higher holding it; else Rote
 * Learning's any slot of 1st or higher; else the lowest open (empty) slot at its level or higher, filled as it is cast.
 * Returns { kind: "level"|"school", level, index, fill } or null.
 */
export function pickSlot(written, spellId, spellLevel, { rote = "" } = {}) {
  if (!written) return null;
  const lv = Object.keys(written.levels ?? {}).map(Number).filter(l => l >= spellLevel).sort((a, b) => a - b);
  // The lowest slot holding it, a School Focus slot included.
  const holding = [];
  for (const l of lv) { const i = written.levels[l].findIndex(e => !e.used && e.spell === spellId); if (i >= 0) holding.push({ kind: "level", level: l, index: i, fill: false }); }
  (written.school ?? []).forEach((e, i) => { if (!e.used && e.spell === spellId && e.level >= spellLevel) holding.push({ kind: "school", level: e.level, index: i, fill: false }); });
  if (holding.length) return holding.sort((a, b) => a.level - b.level || (a.kind === "level" ? -1 : 1))[0];
  if (rote && rote === spellId) {
    for (const l of lv) {
      const i = written.levels[l].findIndex(e => !e.used);
      if (i >= 0) return { kind: "level", level: l, index: i, fill: false, rote: true };
    }
  }
  for (const l of lv) {
    const i = written.levels[l].findIndex(e => !e.used && e.open && !e.spell);
    if (i >= 0) return { kind: "level", level: l, index: i, fill: true };
  }
  return null;
}

/** Every slot unused again (a long rest); what was written stays as the starting choice. Pure. */
export function freshDay(written) {
  if (!written) return null;
  const levels = Object.fromEntries(Object.entries(written.levels ?? {}).map(([l, list]) => [l, list.map(({ tax, ...e }) => ({ ...e, used: false, at: 0, spell: e.open ? "" : e.spell, ...(tax ? { open: true } : {}) }))]));
  return { ...written, levels, school: (written.school ?? []).map(({ tax, ...e }) => ({ ...e, used: false, at: 0 })), due: true };
}

/**
 * The slot pips changed (Arcane Recovery, or a slot ticked by hand): match the written slots to `usedCount` at that
 * level, freeing the most recently spent first or spending unused ones in order. Pure: a new written record.
 */
export function matchUsed(written, level, usedCount) {
  if (!written?.levels?.[level]) return written;
  const list = written.levels[level].map(e => ({ ...e }));
  let used = list.filter(e => e.used).length;
  while (used > usedCount) {
    const last = list.filter(e => e.used).sort((a, b) => (b.at ?? 0) - (a.at ?? 0))[0];
    last.used = false; last.at = 0; used--;
    // A Soul Tax slot given back is open again (as at the next dawn).
    if (last.tax) { delete last.tax; last.open = true; last.spell = ""; }
  }
  for (const e of list) { if (used >= usedCount) break; if (!e.used) { e.used = true; e.at = Date.now(); used++; } }
  return { ...written, levels: { ...written.levels, [level]: list } };
}

/** The cantrips a Wizard may swap as it writes its slots after a long rest: its own, not granted ones. Pure. */
export function swappableCantrips(book) {
  return (book ?? []).filter(s => (Number(s.system?.level) || 0) === 0 && !s.flags?.[SYS]?.grantedBy && !s.flags?.[SYS]?.grantedSpell)
    .sort((a, b) => a.name.localeCompare(b.name));
}
/** The swaps picked ({ "cantrip-<id>": uuid }) as [{ id, uuid }], or null when one new cantrip was picked twice. Pure. */
export function cantripSwaps(res, own) {
  const out = own.map(s => ({ id: s.id, uuid: res?.[`cantrip-${s.id}`] || "" })).filter(x => x.uuid);
  return new Set(out.map(x => x.uuid)).size === out.length ? out : null;
}
/** The Wizard list's cantrips this character doesn't have yet: [{ uuid, name }]. */
async function wizardCantrips(actor) {
  const pack = game.packs?.get?.(`${SYS}.spells`);
  if (!pack) return [];
  const have = new Set(actor.items.filter(i => i.type === "spell").map(i => i.name));
  return [...await pack.getIndex({ fields: ["system.level", "system.classes"] })]
    .filter(e => e.type === "spell" && Number(e.system?.level) === 0 && (e.system?.classes ?? []).includes("Wizard") && !have.has(e.name))
    .map(e => ({ uuid: e.uuid, name: e.name })).sort((a, b) => a.name.localeCompare(b.name));
}
/** Swap them: the new one arrives first, then the old one goes. Returns ["Light for Ray of Frost"]. */
async function swapCantrips(actor, swaps) {
  const lines = [];
  for (const { id, uuid } of swaps) {
    const old = actor.items.get(id), doc = await fromUuid(uuid).catch(() => null);
    if (!old || !doc) continue;
    const data = doc.toObject();
    delete data._id;
    data.folder = null;
    foundry.utils.setProperty(data, "system.className", old.system.className ?? "");
    foundry.utils.setProperty(data, "system.prepared", !!old.system.prepared);
    foundry.utils.setProperty(data, "_stats.compendiumSource", doc.uuid);
    const made = await actor.createEmbeddedDocuments("Item", [data], { arneyanGrant: true });
    if (!made?.length) continue;
    const name = old.name;
    await actor.deleteEmbeddedDocuments("Item", [id]);
    lines.push(`${doc.name} for ${name}`);
  }
  return lines;
}

/** Store the written record whole (a level no longer there doesn't linger in the flag). */
async function saveWritten(cls, written, extra = {}, { whole = false } = {}) {
  if (whole) await cls.update({ ...unset(`flags.${SYS}.written`) });
  return cls.update({ [`flags.${SYS}.written`]: written, ...extra });
}

/** The dialog: write a spell into each slot. Saves on the class item. */
export async function writeSlots(actor, cls, draft = null) {
  if (!actor?.isOwner || !isWizard(cls)) return null;
  const caster = actor.system.casters?.find(c => c.id === cls.id);
  const counts = slotCounts(caster);
  const book = bookOf(actor, cls);
  if (!Object.keys(counts).length) return ui.notifications.info(`${actor.name} has no spell slots yet.`);
  const before = writtenOf(cls);
  const open = openCount(actor, cls);
  const schools = focusSchools(actor, cls);
  const necro = isNecromancer(cls);
  // Soul Tax applies when writing after a rest (or for the first time); written again mid-day, spent slots stay as they were.
  const dawn = necro && (!before || !!before.due);
  // Soul Tax (Necromancer): slots already spent at dawn hold nothing today. For anyone else, written again mid-day:
  // the slots already spent stay spent (the first of each level, as many as the pips show).
  const spent = Array.from({ length: 10 }, (_, i) => Number(cls.system.slotsUsed?.[i]) || 0);
  // What the player just picked (a refused try), else what was written before.
  const prev = (l, i) => draft ? { spell: draft[`slot-${l}-${i}`] ?? "", open: !draft[`slot-${l}-${i}`] } : (before?.levels?.[l]?.[i] ?? null);
  const opt = (list, sel) => `<option value="">${open ? "Open (filled as you cast)" : "(nothing)"}</option>` + list.map(s => `<option value="${s.id}"${s.id === sel ? " selected" : ""}>${esc(s.name)}${s.system.level ? ` (${ORD[s.system.level]})` : ""}${s.system.ritual ? " · Ritual" : ""}</option>`).join("");
  const rows = Object.entries(counts).map(([l, n]) => {
    const list = bookFor(book, Number(l));
    const sels = Array.from({ length: n }, (_, i) => {
      if (dawn && i < (spent[l] ?? 0)) return `<em class="arn-muted">Soul Tax (spent)</em>`;
      const p = prev(l, i);
      return `<select name="slot-${l}-${i}">${opt(list, p && !p.open ? p.spell : "")}</select>`;
    }).join("");
    return `<div class="arn-write-row"><strong>${ORD[l]}</strong> <span class="arn-write-sels">${sels}</span></div>`;
  }).join("");
  const maxLevel = Math.max(...Object.keys(counts).map(Number));
  const schoolRows = schools.map((sc, k) => {
    const tried = draft ? draft[`school-spell-${k}`] ?? "" : null;
    const p = draft ? { level: Number(draft[`school-level-${k}`]) || 1, spell: tried === "__tax" ? "" : tried, tax: tried === "__tax" } : before?.school?.[k];
    const lvls = Object.keys(counts).map(l => `<option value="${l}"${Number(p?.level) === Number(l) ? " selected" : ""}>${ORD[l]}</option>`).join("");
    const list = bookFor(book, maxLevel, sc);
    return `<div class="arn-write-row"><strong>${necro ? "Grave Slot" : `${esc(sc)} slot`}</strong> <select name="school-level-${k}">${lvls}</select>
      <select name="school-spell-${k}"><option value="">(nothing)</option>${necro ? `<option value="__tax"${p?.tax ? " selected" : ""}>Soul Tax (spent today)</option>` : ""}${list.map(s => `<option value="${s.id}"${s.id === p?.spell ? " selected" : ""}>${esc(s.name)} (${ORD[s.system.level]})</option>`).join("")}</select></div>`;
  }).join("");
  const homes = homeMadeCount(actor, cls);
  const rote = feature(actor, "Rote Learning"), mastery = levelOf(cls) >= 20 ? feature(actor, "Spell Mastery") : null;
  const pickRow = (name, label, list, sel) => `<div class="arn-write-row"><strong>${esc(label)}</strong> <select name="${name}"><option value="">(choose)</option>${list.map(s => `<option value="${s.id}"${s.id === sel ? " selected" : ""}>${esc(s.name)}</option>`).join("")}</select></div>`;
  const extras = [
    rote ? pickRow("rote", "Rote Learning (a 1st-level spell, cast from any slot of 1st or higher)", book.filter(s => s.system.level === 1), (draft ?? before)?.rote ?? "") : "",
    mastery ? pickRow("mastery", "Spell Mastery (3rd level or lower, no slot)", book.filter(s => s.system.level >= 1 && s.system.level <= 3), (draft ?? before)?.mastery ?? "") : "",
    // Ritual Scholar's Ritual Study: one Ritual (two from 13th) cast as a ritual in 1 minute until you next write.
    ...(isScholar(actor, cls) ? Array.from({ length: levelOf(cls) >= 13 ? 2 : 1 }, (_, k) => pickRow(`quick-${k}`, "Ritual Study (cast as a ritual in 1 minute)", scholarRituals(book, counts), (draft ? draft[`quick-${k}`] : (before?.ritualQuick ?? [])[k]) ?? "")) : []),
    // Hedge Wizard's Home-Made Spell: a spell written in the slots and its change (two from 9th), until you next write.
    ...Array.from({ length: homes }, (_, k) => {
      const was = draft ? { spell: draft[`home-${k}`], change: draft[`homeChange-${k}`] } : before?.homeMade?.[k];
      const optn = (v, t) => `<option value="${v}"${v === was?.change ? " selected" : ""}>${t}</option>`;
      const list = book.filter(s => Number(s.system.level) > 0 && Number(s.system.level) <= maxLevel).sort((a, b) => a.name.localeCompare(b.name));
      return `<div class="arn-write-row"><strong>Home-Made Spell${homes > 1 ? ` ${k + 1}` : ""}</strong> <select name="home-${k}"><option value="">(a spell in your slots)</option>${list.map(s => `<option value="${s.id}"${s.id === was?.spell ? " selected" : ""}>${esc(s.name)}</option>`).join("")}</select>
        <select name="homeChange-${k}"><option value="">(its change)</option>${HOMEMADE_TYPES.map(t => optn(t, `Damage: ${t}`)).join("")}${optn("range", "Range doubled")}${optn("quiet", "Quiet (no verbal)")}${optn("still", "Still (no somatic)")}</select></div>`;
    })
  ].join("");
  // After a long rest (or the first time), a Wizard can swap cantrips too (HB 0.10.191).
  const swaps = /^wizard\b/i.test(cls.name) && (!before || before.due) ? swappableCantrips(book) : [];
  const others = swaps.length ? await wizardCantrips(actor) : [];
  const cantripRows = others.length ? `<details class="arn-write-cantrips"${swaps.some(s => draft?.[`cantrip-${s.id}`]) ? " open" : ""}><summary>Swap cantrips (any of yours, for others on the Wizard list)</summary>${swaps.map(s => `<div class="arn-write-row"><strong>${esc(s.name)}</strong> <select name="cantrip-${s.id}"><option value="">Keep it</option>${others.map(o => `<option value="${esc(o.uuid)}"${draft?.[`cantrip-${s.id}`] === o.uuid ? " selected" : ""}>${esc(o.name)}</option>`).join("")}</select></div>`).join("")}</details>` : "";
  const content = `<div class="arn-write">
    <p>After a long rest, with your spellbook in hand, write one spell into each slot. A slot casts only its spell; the same spell can fill several slots, and a lower-level spell can sit in a higher slot.${open ? ` Leave ${open === 1 ? "one slot" : "up to two slots"} open (${necro ? "Open Slot" : "Open Slots"}) to fill as you cast.` : ""}</p>
    ${necro ? `<p class="arn-muted">Soul Tax comes first: tick the slots you spend on it on the Spells tab before you write (or choose Soul Tax for a Grave Slot). A slot spent on it holds nothing today.</p>` : ""}
    ${rows}${schoolRows ? `<p class="arn-muted">${necro ? "Grave Slot: an extra slot of any level you can cast, holding a Necromancy spell (with none of that level in your book, one of the nearest level below)." : "School Focus: an extra slot of any level you can cast, holding a spell of your school."}</p>${schoolRows}` : ""}${extras}${cantripRows}</div>`;
  const res = await foundry.applications.api.DialogV2.wait({
    window: { title: `${actor.name}: write your slots`, icon: "fa-solid fa-book-open" }, classes: ["arneyan", "arn-write-app"], position: { width: 560 }, content,
    buttons: [{ action: "ok", label: "Write", icon: "fa-solid fa-feather", default: true, callback: (ev, btn) => Object.fromEntries([...btn.form.elements].filter(e => e.name).map(e => [e.name, e.value])) },
      { action: "cancel", label: "Cancel" }],
    rejectClose: false
  }).catch(() => null);
  if (!res || typeof res !== "object") return null;
  const levels = {};
  let empty = 0;
  for (const [l, n] of Object.entries(counts)) {
    levels[l] = Array.from({ length: n }, (_, i) => {
      if (dawn && i < (spent[l] ?? 0)) return { spell: "", used: true, open: false, tax: true, at: 1 };
      const spell = res[`slot-${l}-${i}`] || "";
      if (!spell) empty++;
      return { spell, used: false, open: !spell, at: 0 };
    });
  }
  if (empty > open) {
    ui.notifications.warn(open ? `Only ${open} slot${open === 1 ? "" : "s"} can be left open (Open Slots): fill the others.` : "Write a spell into every slot.");
    return writeSlots(actor, cls, res);
  }
  // A School Focus slot already spent today stays spent when you write again.
  const school = schools.map((sc, k) => {
    // A Grave Slot can pay Soul Tax like any slot: spent, holding nothing today.
    if (necro && res[`school-spell-${k}`] === "__tax") return { school: sc, level: Number(res[`school-level-${k}`]) || 1, spell: "", used: true, tax: true, at: 1 };
    return { school: sc, level: Number(res[`school-level-${k}`]) || 1, spell: res[`school-spell-${k}`] || "", used: !!before?.school?.[k]?.used && !before?.school?.[k]?.tax, at: before?.school?.[k]?.at ?? 0 };
  });
  for (const s of school) {
    const sp = actor.items.get(s.spell);
    if (sp && sp.system.level > s.level) { ui.notifications.warn(`${sp.name} is ${ORD[sp.system.level]} level: it can't sit in a ${ORD[s.level]}-level slot.`); return writeSlots(actor, cls, res); }
  }
  const swapping = others.length ? cantripSwaps(res, swaps) : [];
  if (!swapping) { ui.notifications.warn("Two of your cantrips can't both become the same one."); return writeSlots(actor, cls, res); }
  const inSlots = new Set([...Object.values(levels).flat(), ...school].map(e => e.spell).filter(Boolean));
  const homeMade = homeMadePicks(res, homes, inSlots, id => actor.items.get(id));
  if (homeMade.error) { ui.notifications.warn(homeMade.error); return writeSlots(actor, cls, res); }
  const ritualQuick = [res["quick-0"], res["quick-1"]].filter(Boolean);
  if (!dawn) for (const [l, list] of Object.entries(levels)) list.forEach((e, i) => { if (i < (spent[l] ?? 0)) Object.assign(e, { used: true, at: 1 }); });
  const written = { levels, school, rote: res.rote ?? before?.rote ?? "", mastery: res.mastery ?? before?.mastery ?? "", ritualQuick, ...(homeMade.length ? { homeMade } : {}), due: false };
  await saveWritten(cls, written, {}, { whole: true });
  const swapped = swapping.length ? await swapCantrips(actor, swapping) : [];
  const names = id => actor.items.get(id)?.name ?? "open";
  ChatMessage.create({ speaker: ChatMessage.getSpeaker({ actor }), content: `<div class="arn-card"><header class="arn-card-title"><i class="fa-solid fa-book-open"></i> <span>${esc(actor.name)} writes the day's spells</span></header>
    <ul>${Object.entries(levels).map(([l, list]) => `<li><strong>${ORD[l]}:</strong> ${list.map(e => e.tax ? "Soul Tax" : esc(names(e.spell))).join(", ")}</li>`).join("")}${school.filter(s => s.spell || s.tax).map(s => `<li><strong>${necro ? "Grave Slot" : esc(s.school)} (${ORD[s.level]}):</strong> ${s.tax ? "Soul Tax" : esc(names(s.spell))}</li>`).join("")}${homeMade.map(h => `<li><strong>Home-Made Spell:</strong> ${esc(names(h.spell))} (${esc(homeMadeText(h.change))})</li>`).join("")}${swapped.length ? `<li><strong>Cantrips swapped:</strong> ${swapped.map(esc).join(", ")}</li>` : ""}</ul></div>` });
  return written;
}

/**
 * A Wizard casts a levelled spell: spend the slot it is written in. Returns { ok, note, slotLevel } where ok false
 * means don't cast; null when the Wizard has written nothing (the old way: any slot of the spell's level).
 */
export async function castWritten(actor, cls, spell) {
  const stored = writtenOf(cls);
  const lvl = Number(spell.system?.level) || 0;
  // Spell Mastery: no slot.
  if (stored?.mastery && stored.mastery === spell.id && levelOf(cls) >= 20) return { ok: true, noSlot: true, note: "Spell Mastery.", cost: "No cost" };
  if (!stored?.levels) return null;
  // Slots gained since writing (a new level, more Intelligence) are open until the next long rest.
  const written = writtenNow(actor, cls);
  const counts = slotCounts(actor.system.casters?.find(c => c.id === cls.id));
  // A Ritual: written in a slot, or with Ritual Scholar any in the book of a level it can cast (HB 0.10.193), casts as a
  // ritual without the slot.
  const writtenAnywhere = Object.values(written.levels).some(list => list.some(e => e.spell === spell.id)) || (written.school ?? []).some(e => e.spell === spell.id);
  // Never in combat (HB, Spellcasting VII); Wish and the like by their own Ritual text (ritual.mjs).
  if (spell.system?.ritual && !fighting(actor) && (writtenAnywhere || (isScholar(actor, cls) && castable(counts, lvl)))) {
    const asRitual = await askRitual(spell, { time: (written.ritualQuick ?? []).includes(spell.id) ? "1 more minute (Ritual Study)" : "10 more minutes", slot: "its slot" });
    if (asRitual === null) return { ok: false };
    if (asRitual) return { ok: true, noSlot: true, note: [ritualNote(spell), manyHandsNote(actor, lvl)].filter(Boolean).join(" ") };
  }
  const p = pickSlot(written, spell.id, lvl, { rote: written.rote });
  if (!p) {
    ui.notifications.warn(`${spell.name} isn't written in an unused slot of ${ORD[lvl]} level or higher${openCount(actor, cls) ? ", and no open slot is left" : ""}. Write your slots after a long rest (Spells tab).`);
    return { ok: false };
  }
  const now = Date.now();
  const upd = written;
  const list = p.kind === "school" ? upd.school : upd.levels[p.level], was = { ...list[p.index] };
  if (p.kind === "school") Object.assign(upd.school[p.index], { used: true, at: now });
  else Object.assign(upd.levels[p.level][p.index], { used: true, at: now, ...(p.fill ? { spell: spell.id } : {}) });
  const changes = {};
  if (p.kind === "level") {
    const used = Array.from({ length: 10 }, (_, i) => cls.system.slotsUsed?.[i] ?? 0);
    used[p.level] += 1;
    changes["system.slotsUsed"] = used;
  }
  await saveWritten(cls, upd, changes);
  const where = p.kind === "school" ? (isNecromancer(cls) ? `your Grave Slot (${ORD[p.level]})` : `your ${upd.school[p.index].school} slot (${ORD[p.level]})`) : `a ${ORD[p.level]}-level slot`;
  // The cost line, and what Undo puts back (usecard.mjs).
  const left = list.filter(e => !e.used && (p.kind === "level" || Number(e.level) === p.level)).length;
  const entry = { t: "slot", uuid: cls.uuid, level: p.level, written: { kind: p.kind, level: p.level, index: p.index, at: now, was } };
  return { ok: true, slotLevel: p.level, cost: p.kind === "school" ? `Cost: ${where}` : slotCost(p.level, left), entry, note: p.fill ? `${isNecromancer(cls) ? "Open Slot" : "Open Slots"}: written into ${where} as it is cast.` : p.rote ? `Rote Learning: cast from ${where}.` : p.kind === "level" && p.level > lvl ? `Cast from ${where}.` : "" };
}

/** What the Spells tab shows for a Wizard: each slot and its spell. Pure apart from item lookups. */
export function writtenRows(actor, cls) {
  const w = writtenOf(cls);
  if (!w?.levels) return null;
  const name = id => actor.items.get(id)?.name ?? "";
  const rows = Object.entries(w.levels).map(([l, list]) => ({ label: ORD[l], slots: list.map(e => ({ name: e.tax ? "Soul Tax" : e.spell ? name(e.spell) : "Open", id: e.spell, used: !!e.used, open: !e.spell && !e.tax })) }));
  for (const s of w.school ?? []) rows.push({ label: `${isNecromancer(cls) ? "Grave Slot" : s.school} (${ORD[s.level]})`, slots: [{ name: s.tax ? "Soul Tax" : s.spell ? name(s.spell) : "(nothing)", id: s.spell, used: !!s.used, open: !s.spell && !s.tax }] });
  return { rows, due: !!w.due };
}

/** What was written, with the slots gained since (a new level, more Intelligence) open until the next long rest. */
function writtenNow(actor, cls) {
  const stored = writtenOf(cls);
  if (!stored?.levels) return null;
  const written = foundry.utils.deepClone(stored);
  for (const [l, n] of Object.entries(slotCounts(actor.system.casters?.find(c => c.id === cls.id)))) {
    const list = (written.levels[l] ??= []);
    while (list.length < n) list.push({ spell: "", used: false, open: true, at: 0 });
  }
  return written;
}
const isOpen = e => !e.used && e.open && !e.spell;
/** The level of every empty slot still to fill, lowest first. */
export function openSlots(actor, cls) {
  const w = writtenNow(actor, cls);
  return Object.entries(w?.levels ?? {}).flatMap(([l, list]) => list.filter(isOpen).map(() => Number(l))).sort((a, b) => a - b);
}
/** Spend an empty slot on a spell that isn't in the book (the Lorehunter's, off a page): { entry, left } or null. */
export async function spendOpen(actor, cls, level) {
  const w = writtenNow(actor, cls), list = w?.levels?.[level], index = (list ?? []).findIndex(isOpen);
  if (index < 0) return null;
  const at = Date.now(), was = { ...list[index] };
  Object.assign(list[index], { used: true, at });
  const used = Array.from({ length: 10 }, (_, i) => cls.system.slotsUsed?.[i] ?? 0);
  used[level] += 1;
  await saveWritten(cls, w, { "system.slotsUsed": used });
  return { entry: { t: "slot", uuid: cls.uuid, level, written: { kind: "level", level, index, at, was } }, left: list.filter(e => !e.used).length };
}

/** A long rest: every slot unused, and a card asking the Wizard to write the day's slots. */
export async function restWizard(actor) {
  for (const cls of actor.items.filter(isWizard)) {
    // A Spellblade has no slots at 1st and 2nd level: nothing to write yet.
    const caster = (actor.system?.casters ?? []).find(c => c.id === cls.id);
    if (!caster || !Object.keys(slotCounts(caster)).length) continue;
    const w = writtenOf(cls);
    if (w) await cls.update({ [`flags.${SYS}.written`]: freshDay(w) });
    ChatMessage.create({ speaker: ChatMessage.getSpeaker({ actor }), whisper: game.users.filter(u => actor.testUserPermission(u, "OWNER")).map(u => u.id),
      content: `<div class="arn-card"><p><i class="fa-solid fa-book-open"></i> ${esc(actor.name)}: write today's spells into your slots.${isNecromancer(cls) ? " Pay Soul Tax first: tick the slots you spend on it on the Spells tab, then write." : ""}</p><button type="button" class="arn-write-slots" data-actor-uuid="${actor.uuid}" data-class-id="${cls.id}"><i class="fa-solid fa-feather"></i> Write your slots</button></div>` }).catch(() => null);
  }
}

export function registerWizard() {
  Hooks.on("renderChatMessageHTML", (message, html) => {
    html.querySelectorAll?.(".arn-write-slots").forEach(btn => btn.addEventListener("click", async ev => {
      ev.preventDefault();
      const actor = await fromUuid(btn.dataset.actorUuid).catch(() => null);
      const cls = actor?.items?.get(btn.dataset.classId);
      if (!actor?.isOwner) return ui.notifications.warn("Only the caster's player can write their slots.");
      return writeSlots(actor, cls);
    }));
  });
}
