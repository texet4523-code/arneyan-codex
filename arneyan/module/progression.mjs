/**
 * Levelling for The Arneyan Codex: class levels, HP, Luck, class and kit features,
 * Feat and NWP prompts, and the 1st-level setup when a character takes its first class.
 */
import { startLevelCard, postLevelCard, refreshLevelCard, postFirstLevelCard, postAncestryCard, traitNames } from "./levelcard.mjs";
import { ARNEYAN } from "./config.mjs";
import { startingWealth } from "./starting.mjs";
import { scoresWindowFor, abilityScores } from "./chargen.mjs";
import { pickFromList, stepTitle } from "./picker.mjs";
import { badgeOf, badgeHtml } from "./badges.mjs";
import { PACT_DATA, PACT_SPELLS } from "./pact-data.mjs";

const { DialogV2 } = foundry.applications.api;
const FLAG = "arneyan";
const SYS = "arneyan";

const esc = s => foundry.utils.escapeHTML ? foundry.utils.escapeHTML(String(s)) : String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

/** Items an actor gained from a class or kit. */
function grantedBy(actor, sourceItem) {
  return actor.items.filter(i => i.getFlag(FLAG, "grantedBy") === sourceItem.id);
}

/** The class a kit belongs to on this actor (by name), or the first class. */
export function classForKit(actor, kit) {
  const classes = actor.items.filter(i => i.type === "class");
  const name = (kit.system.className || "").toLowerCase();
  return classes.find(c => c.name.toLowerCase() === name || c.name.toLowerCase().startsWith(name + " ")) ?? classes[0] ?? null;
}

/* -------------------------------------------- */
/*  Granting features                           */
/* -------------------------------------------- */

/** Class features a kit's features replace on this actor, for this class (by name: "Embolden"). */
function replacedFor(actor, cls) {
  const out = new Set();
  for (const i of actor.items) {
    const name = i.getFlag(FLAG, "replaces");
    const kit = name ? actor.items.get(i.getFlag(FLAG, "grantedBy")) : null;
    if (kit?.type === "kit" && classForKit(actor, kit)?.id === cls.id) out.add(name);
  }
  // And what a kit of this class will replace at this level, before its feature is granted (so a level-up card
  // doesn't list Embolden on the way to Steadfast Courage).
  for (const kit of actor.items.filter(i => i.type === "kit" && classForKit(actor, i)?.id === cls.id)) {
    for (const f of kit.system.features ?? []) if (f.replaces && (f.level ?? 1) <= (cls.system.levels ?? 1)) out.add(f.replaces);
  }
  return out;
}

/** Take off the class features a kit replaces (granted by the class, by name). */
async function dropReplaced(actor, cls, options) {
  if (!cls) return;
  const replaced = replacedFor(actor, cls);
  const ids = grantedBy(actor, cls).filter(i => replaced.has(i.name)).map(i => i.id);
  if (ids.length) await actor.deleteEmbeddedDocuments("Item", ids, { ...options, parent: undefined });
}

/** Add the class's features up to its level and remove any above it. */
export async function syncClassFeatures(actor, cls, options = { arneyanGrant: true }, { only = null } = {}) {
  const level = cls.system.levels;
  const have = grantedBy(actor, cls);
  const haveSources = new Set(have.map(i => i.getFlag(FLAG, "source")));
  // `only` (the 0.10.65 update): add just these features, and take nothing away.
  const toDelete = only ? [] : have.filter(i => (i.system.level ?? 1) > level).map(i => i.id);
  const wanted = (cls.system.features ?? []).filter(f => f.level <= level && f.uuid && !haveSources.has(f.uuid) && (!only || only.has(f.uuid)));
  const replaced = replacedFor(actor, cls);
  const create = [];
  for (const f of wanted) {
    const doc = await fromUuid(f.uuid);
    if (!doc || replaced.has(doc.name)) continue;
    const data = doc.toObject();
    delete data._id;
    data.folder = null;
    foundry.utils.setProperty(data, `flags.${FLAG}.grantedBy`, cls.id);
    foundry.utils.setProperty(data, `flags.${FLAG}.source`, f.uuid);
    foundry.utils.setProperty(data, "system.level", f.level);
    create.push(data);
  }
  if (toDelete.length) await actor.deleteEmbeddedDocuments("Item", toDelete);
  if (create.length) await actor.createEmbeddedDocuments("Item", create, { ...options, parent: undefined });
  await dropReplaced(actor, cls, options);
  await syncGrantedSpells(actor, cls, options);
  return create.map(c => c.name);
}

/**
 * Spells this class's features keep prepared (HB 0.10.110: "You always have Change Self prepared; it doesn't count
 * against your prepared spells"): each from its class level, from the Spells compendium, marked prepared. A spell of
 * that name already on the sheet is marked prepared instead; one this gave goes again if the class drops below its
 * level. What a feature grants is read from its compendium entry, so a world copy from before needs no update.
 */
const grantQueue = new Map();
export function syncGrantedSpells(actor, cls, options = { arneyanGrant: true }) {
  if (!actor || !cls) return Promise.resolve([]);
  // One at a time per character and class: a patron kit and a Pact kit added together each ask (review, 0.10.169).
  const key = `${actor.uuid}.${cls.id}`;
  const run = (grantQueue.get(key) ?? Promise.resolve()).catch(() => null).then(() => grantSpellsNow(actor, cls, options));
  grantQueue.set(key, run);
  return run;
}
async function grantSpellsNow(actor, cls, options) {
  const level = Number(cls.system?.levels) || 1;
  const wants = [];
  for (const f of grantedBy(actor, cls)) {
    const src = f.getFlag(FLAG, "source");
    const doc = src ? await fromUuid(src).catch(() => null) : null;
    for (const g of doc?.system?.grantSpells ?? f.system?.grantSpells ?? []) wants.push({ ...g, from: f });
  }
  // A Warlock's Path and Pact spells, always known, as each slot level unlocks (Kieran, 6 Dec).
  for (const w of warlockSpells(cls, actor.items)) if (!wants.some(x => x.name === w.name)) wants.push(w);
  const mine = actor.items.filter(i => i.type === "spell" && i.getFlag(FLAG, "grantedSpell") === cls.id);
  const gone = mine.filter(s => !wants.some(w => w.name === s.name && w.level <= level)).map(s => s.id);
  if (gone.length) await actor.deleteEmbeddedDocuments("Item", gone);
  const pack = game.packs.get(`${FLAG}.spells`);
  const index = pack ? await pack.getIndex() : [];
  const create = [], prep = [];
  for (const w of wants.filter(w => w.level <= level)) {
    const have = actor.items.find(i => i.type === "spell" && i.name === w.name);
    if (have) {
      const up = {};
      if (!have.system.prepared) up["system.prepared"] = true;
      // A Path or Pact spell is the slot level its table shows, on this Warlock's own copy (not another class's).
      if (w.slot && have.system.level !== w.slot && (!have.system.className || have.system.className === cls.name)) up["system.level"] = w.slot;
      if (Object.keys(up).length) prep.push({ _id: have.id, ...up });
      continue;
    }
    const e = index.find?.(x => x.name === w.name);
    const doc = e ? await pack.getDocument(e._id) : null;
    if (!doc) continue;
    const data = doc.toObject();
    delete data._id;
    data.folder = null;
    foundry.utils.setProperty(data, "system.prepared", true);
    foundry.utils.setProperty(data, "system.className", cls.name);
    // A Path or Pact spell is always the slot level its table shows (HB, Path Spells); a Pact's note goes with it
    // (the Blade's Haste: yourself only).
    if (w.slot) {
      foundry.utils.setProperty(data, "system.level", w.slot);
      foundry.utils.setProperty(data, `flags.${FLAG}.warlockSpell`, w.kind);
      if (w.note) data.system.description = `<p class="arn-note">${esc(w.note)}</p>${data.system.description ?? ""}`;
    }
    foundry.utils.setProperty(data, `flags.${FLAG}.grantedSpell`, cls.id);
    foundry.utils.setProperty(data, "_stats.compendiumSource", doc.uuid);
    create.push(data);
  }
  if (prep.length) await actor.updateEmbeddedDocuments("Item", prep);
  if (create.length) await actor.createEmbeddedDocuments("Item", create, { ...options, parent: undefined });
  // Same spell twice (HB, Spell Use): the player chooses another Warlock spell of that level, said once.
  const dups = wants.filter(w => w.dup && w.level <= level);
  const noted = dups.length ? (actor.getFlag?.(FLAG, "warlockTwins") ?? []) : [];
  const twins = dups.filter(w => !noted.includes(w.name));
  // Not during the world update (every Warlock at once): the next level-up or kit change says it.
  if (twins.length && !options?.arneyanMigration && !options?.arneyanQuiet) {
    await actor.setFlag(FLAG, "warlockTwins", [...noted, ...twins.map(w => w.name)]);
    ChatMessage.create({ speaker: ChatMessage.getSpeaker({ actor }),
      content: `<div class="arn-card"><p><i class="fa-solid fa-book"></i> ${esc(actor.name)}: your Path and your Pact both give ${twins.map(w => `<strong>${esc(w.name)}</strong>`).join(", ")}. Choose another Warlock spell of ${twins.length === 1 ? "that level" : "those levels"} in its place (Spell Use, "Same spell twice").</p></div>` }).catch(() => null);
  }
  return create.map(c => c.name);
}

/**
 * A Warlock's Path and Pact spells (HB, Spell Use: "Each time you unlock a slot level you gain three spells of that
 * level: your Path spell, your Pact spell, both always known, and one of your choice"): { name, level (the class level
 * it comes at), slot, kind }. The Path is read from the patron kit, the Pact from its kit or the class Warlock (Pact of
 * the Blade); a slot level unlocks at the first class level whose slot table row has one (the Blade's rows are lower).
 * A spell both give (Darkness: the Abyss and the Chain) comes once. Pure.
 */
export function warlockSpells(cls, items = []) {
  if (!/^warlock\b/i.test(String(cls?.name ?? ""))) return [];
  const list = [...items];
  const kitNames = list.filter(i => i.type === "kit").map(i => String(i.name).replace(/\s*\(Warlock\)\s*$/i, ""));
  const path = Object.values(PACT_DATA).find(p => (p.kits ?? []).some(k => kitNames.includes(k)));
  const pactKey = kitNames.map(n => n.match(/^Pact of the (\w+)/i)?.[1]?.toLowerCase()).find(Boolean)
    ?? (/pact of the blade/i.test(String(cls.name)) ? "blade" : null);
  const table = cls.system?.slotTable ?? [];
  const unlock = slot => { const i = table.findIndex(row => Number(row?.[slot]) > 0); return i < 0 ? null : i + 1; };
  // Every Warlock always knows Find Familiar (HB v0.10.136).
  const out = [{ name: "Find Familiar", level: 1, slot: 1, kind: "always" }];
  for (const [kind, spells] of [["path", path?.spells ?? []], ["pact", PACT_SPELLS[pactKey] ?? []]]) {
    for (const sp of spells) {
      const at = unlock(sp.level);
      if (at === null) continue;
      // "Same spell twice": the Path and Pact give the same spell, so the player picks another of that level (dup).
      const twin = out.find(o => o.name === sp.name);
      if (twin) { if (twin.kind !== "always") twin.dup = true; continue; }
      out.push({ name: sp.name, level: at, slot: sp.level, kind, ...(sp.note ? { note: sp.note } : {}) });
    }
  }
  return out;
}

/** Add a kit's features up to its class's level and remove any above it. */
export async function syncKitFeatures(actor, kit, options = { arneyanGrant: true }, { only = null } = {}) {
  const cls = classForKit(actor, kit);
  const level = cls?.system.levels ?? 1;
  const have = grantedBy(actor, kit);
  const haveSources = new Set(have.map(i => i.getFlag(FLAG, "source")));
  // `only` (the 0.10.65 update): add just these features (by "<kit id>.<index>"), and take nothing away.
  const toDelete = only ? [] : have.filter(i => (i.system.level ?? 1) > level).map(i => i.id);
  const create = [];
  (kit.system.features ?? []).forEach((f, idx) => {
    const source = `${kit.id}.${idx}`;
    if (f.level > level || haveSources.has(source) || (only && !only.has(source))) return;
    create.push({
      name: f.name, type: "ability", img: kit.img,
      system: { description: f.description, kind: "class", level: f.level, className: kit.name,
        // Uses, save and activities set at build time (build_activities.py); older kits fall back to reading the text.
        uses: f.uses?.max || f.uses?.formula || f.uses?.pool ? foundry.utils.deepClone(f.uses) : usesOf(f.description), save: f.save || saveOf(f.description),
        damage: f.damage ?? "", ...(f.damageType ? { damageType: f.damageType } : {}),
        activities: foundry.utils.deepClone(f.activities ?? []),
        rules: foundry.utils.deepClone(f.rules ?? []), toggle: !!f.toggle, active: false, applies: foundry.utils.deepClone(f.applies ?? []),
        ...(f.abilityChoice?.options?.length ? { abilityChoice: foundry.utils.deepClone(f.abilityChoice) } : {}),
        // A weapon pick (as Weapon Specialisation's) goes with it, so the new feature asks which weapon.
        ...(String(f.weaponChoice?.max ?? "").trim() ? { weaponChoice: foundry.utils.deepClone(f.weaponChoice) } : {}),
        // An aura it gives (Fey Warding: QoL Batch E).
        ...(f.auras?.length ? { auras: foundry.utils.deepClone(f.auras) } : {}),
        // Options to pick (Reinforced Frame's damage type, Dragon Line), nothing picked yet: the sheet asks.
        ...(f.optionChoice?.options?.length ? { optionChoice: { ...foundry.utils.deepClone(f.optionChoice), value: [] } } : {}) },
      flags: { [FLAG]: { grantedBy: kit.id, source, ...(f.replaces ? { replaces: f.replaces } : {}) } }
    });
  });
  if (toDelete.length) await actor.deleteEmbeddedDocuments("Item", toDelete);
  if (create.length) await actor.createEmbeddedDocuments("Item", create, { ...options, parent: undefined });
  // The class feature this kit replaces goes (Embolden for a Hedge Knight's Steadfast Courage); it comes back if the
  // kit's feature does (levelling down, or the kit removed).
  await dropReplaced(actor, cls, options);
  if (toDelete.length && cls && have.some(i => toDelete.includes(i.id) && i.getFlag(FLAG, "replaces"))) await syncClassFeatures(actor, cls, options);
  // A Warlock's patron and Pact kits bring Path and Pact spells (warlockSpells).
  if (cls && /^warlock\b/i.test(cls.name)) await syncGrantedSpells(actor, cls, options);
  return create.map(c => c.name);
}

function usesOf(html) {
  const t = String(html).toLowerCase();
  for (const [re, per] of [[/once per encounter/, "encounter"], [/once per day|once a day|once\/day/, "day"], [/once per long rest/, "rest"], [/once per week/, "week"], [/once per session/, "session"], [/once per month/, "month"]]) {
    if (re.test(t)) return { value: 1, max: 1, per };
  }
  return { value: 0, max: 0, per: "" };
}

function saveOf(html) {
  // A save the feature calls for, not a bonus to the owner's own saves ("+1 to Fortitude and Reflex saves"), the
  // owner's own save ("when you succeed on a Will save"; "it must succeed on a Fortitude save" is one it calls for), or
  // a save named in quotes ('with "Will negates"'). On the plain text, so a quote before a bold save is seen.
  const t = String(html).replace(/<[^>]+>/g, "");
  for (const m of t.matchAll(/\b(Fortitude|Reflex|Will) (?:save(?!s)(?! DC is)|(?=negates\b|halves\b))/gi)) {
    const before = t.slice(Math.max(0, m.index - 30), m.index);
    if (/(?:(?<!must )(?<!must also )succeed on|advantage on|first) (?:an? |the )?$/i.test(before) || /["\u201c]\s*$/.test(before)) continue;
    return { fortitude: "fort", reflex: "ref", will: "will" }[m[1].toLowerCase()];
  }
  return "";
}

/** Remove everything a class or kit granted (when it is deleted). */
export async function removeGrants(actor, source) {
  const ids = grantedBy(actor, source).map(i => i.id);
  if (source.type === "class") {
    // Kits that belong to this class go with it (their own features follow via their delete).
    const base = source.name.toLowerCase();
    const kits = actor.items.filter(i => i.type === "kit" && i.system.className
      && (base === i.system.className.toLowerCase() || base.startsWith(i.system.className.toLowerCase() + " ")));
    ids.push(...kits.map(k => k.id), ...kits.flatMap(k => grantedBy(actor, k).map(i => i.id)));
    // And the spells its features kept prepared (syncGrantedSpells).
    ids.push(...actor.items.filter(i => i.type === "spell" && i.getFlag(FLAG, "grantedSpell") === source.id).map(i => i.id));
    // Take off the HP and Luck this class gave.
    const hp = (source.system.hpRolls ?? []).reduce((a, b) => a + b, 0);
    const luck = (source.system.luckGains ?? []).reduce((a, b) => a + b, 0);
    if (hp || luck) {
      const newMax = Math.max(1, actor._source.system.attributes.hp.max - hp);
      await actor.update({
        "system.attributes.hp.max": newMax,
        "system.attributes.hp.value": Math.min(actor.system.attributes.hp.value, newMax),
        "system.luck.value": Math.max(0, actor.system.luck.value - luck)
      });
      ChatMessage.create({ speaker: ChatMessage.getSpeaker({ actor }), content: `<p>${esc(source.name)} removed: −${hp} max HP${luck ? `, −${luck} Luck` : ""}${kits.length ? `, kit ${kits.map(k => esc(k.name)).join(", ")} removed` : ""}.</p>` });
    }
    // Fewer levels: Luck feats' steps above the new level come off.
    syncLuckFeats(actor, { fromLevel: (actor.system.level ?? 1) + (source.system.levels ?? 0) }).catch(err => console.warn("Arneyan | Luck feats", err));
  }
  if (source.type === "ancestry") {
    const applied = source.getFlag(FLAG, "ancestry")?.applied ?? {};
    const upd = {};
    for (const [k, v] of Object.entries(applied)) if (v) upd[`system.abilities.${k}.value`] = Math.max(0, actor._source.system.abilities[k].value - v);
    if (Object.keys(upd).length) await actor.update(upd);
    // Nothing silent (R-F67): what goes with it.
    const back = bonusText(Object.fromEntries(Object.entries(applied).map(([k, v]) => [k, -v])));
    ChatMessage.create({ speaker: ChatMessage.getSpeaker({ actor }), content: `<p>${esc(source.name)} removed: its traits${back ? ` and attribute changes (${esc(back)})` : ""} come off.</p>` });
  }
  const unique = [...new Set(ids)].filter(id => actor.items.has(id));
  // A kit's replacement feature leaving: the class's own comes back.
  const restore = source.type === "kit" && grantedBy(actor, source).some(i => i.getFlag(FLAG, "replaces")) ? classForKit(actor, source) : null;
  if (unique.length) await actor.deleteEmbeddedDocuments("Item", unique, { arneyanGrant: true });
  if (restore && actor.items.has(restore.id)) await syncClassFeatures(actor, restore);
  // A Warlock's patron or Pact kit removed: its Path or Pact spells go (and another kit's come).
  const wcls = source.type === "kit" ? classForKit(actor, source) : null;
  if (wcls && /^warlock\b/i.test(wcls.name) && actor.items.has(wcls.id)) await syncGrantedSpells(actor, wcls);
}

/* -------------------------------------------- */
/*  Levels and HP                               */
/* -------------------------------------------- */

/**
 * Set a class to a new level. Going up rolls or averages HP for each level, adds Luck,
 * grants features and prompts for Feats and NWPs. Going down undoes HP and removes features.
 */
/* One level change at a time per character, so double clicks can't stack HP and prompts. */
const busy = new Set();
async function locked(actor, fn) {
  if (busy.has(actor.id)) {
    ui.notifications.warn(`Finish the current level change for ${actor.name} first.`);
    return false;
  }
  busy.add(actor.id);
  try { return await fn(); } finally { busy.delete(actor.id); }
}

/** Returns false if the change was cancelled or refused. */
export function setClassLevel(actor, cls, target) {
  return locked(actor, async () => {
    const before = actor.system?.level ?? null;
    // The level's one card (R-F67, levelcard.mjs): what came, posted with the hit points, then the picks as they're made.
    startLevelCard(actor);
    try {
      return await changeClassLevel(actor, cls, target);
    } finally {
      // Luck from feats that step up with level (Fated Survivor at 5th, 10th, 15th and 20th), and from one taken
      // during this level change (its own sync waits for this one). Run even when the change was cancelled.
      await syncLuckFeats(actor, { fromLevel: before }).catch(err => console.warn("Arneyan | Luck feats", err));
      await syncThiefSkills(actor).catch(err => console.warn("Arneyan | Thief Skills", err));
      // A new level that allows another option pick (Eldritch Invocations at 5th, 9th...): ask for it.
      if (actor.type === "character" && (actor.system?.level ?? 0) > (before ?? 0)) {
        const { needsOptionChoice, promptOptionChoice } = await import("./documents.mjs");
        for (const item of actor.items.filter(i => i.system?.optionChoice?.options?.length && needsOptionChoice(i))) {
          await promptOptionChoice(item).catch(err => console.warn("Arneyan | option choice", err));
        }
      }
      await refreshLevelCard(actor, { done: true }).catch(err => console.warn("Arneyan | level card", err));
    }
  });
}

/* -------------------------------------------- */
/*  Thief Skills (books v0.10.49, K57)          */
/* -------------------------------------------- */

/** Rogues: Lockpicking, Traps, Pick Pocket and Climb Trained free, Master from 5th (Climb rolled with Dexterity).
 * Assassins: Traps Trained free, Master from 7th. On top of the 3 starting skills. */
export const THIEF_SKILLS = { Rogue: { skills: ["Lockpicking", "Traps", "Pick Pocket", "Climb"], master: 5, dex: ["Climb"] },
  Assassin: { skills: ["Traps"], master: 7, dex: [], dexIfOwned: ["Climb"] } };

/** What a character's Rogue and Assassin levels give: { name: { tier, ability? } }, the higher of the two. Pure. */
export function thiefSkillsFor(classLevels) {
  const out = {};
  for (const [cls, def] of Object.entries(THIEF_SKILLS)) {
    const lvl = Number(classLevels?.[cls]) || 0;
    if (!lvl) continue;
    for (const name of def.skills) {
      const tier = lvl >= def.master ? "master" : "trained";
      const was = out[name];
      out[name] = { tier: was?.tier === "master" ? "master" : tier, ...(def.dex.includes(name) || was?.ability ? { ability: "dex" } : {}) };
    }
  }
  return out;
}

/** Skills a class rolls with Dexterity if the character has them, without granting them (Kieran 4 Nov: an Assassin's Climb). */
export function thiefDexFor(classLevels) {
  return Object.entries(THIEF_SKILLS).filter(([cls]) => Number(classLevels?.[cls]) > 0).flatMap(([, d]) => [...d.dex, ...(d.dexIfOwned ?? [])]);
}

/** Add or raise a Rogue's or Assassin's Thief Skills from the Skills compendium (never lowers one; Knacks stay). */
export async function syncThiefSkills(actor) {
  if (actor?.type !== "character" || !actor.isOwner) return;
  const levels = {};
  for (const c of actor.items.filter(i => i.type === "class")) levels[c.name] = (levels[c.name] ?? 0) + (Number(c.system.levels) || 0);
  const want = thiefSkillsFor(levels);
  // A skill the class rolls with Dexterity when the character has it (an Assassin who learns Climb).
  for (const name of thiefDexFor(levels)) {
    if (want[name]) continue;
    const own = actor.items.find(i => i.type === "skill" && i.name === name);
    if (own && own.system.ability !== "dex" && !own.flags?.[SYS]?.thiefSkill)
      await own.update({ "system.ability": "dex", [`flags.${SYS}.thiefSkill`]: true }, { arneyanGrant: true });
  }
  if (!Object.keys(want).length) return;
  const pack = game.packs.get(`${SYS}.skills`);
  const index = pack ? await pack.getIndex() : [];
  const add = [], upd = [];
  for (const [name, w] of Object.entries(want)) {
    const own = actor.items.find(i => i.type === "skill" && i.name === name);
    if (own) {
      const change = {};
      if (w.tier === "master" && own.system.tier !== "master") change["system.tier"] = "master";
      // A Knack becomes Trained and keeps its Advantage (the knack flag, as the 1st-level Knack has).
      if (own.system.tier === "knack" && w.tier === "trained") { change["system.tier"] = "trained"; change[`flags.${SYS}.knack`] = true; }
      // The Rogue's Climb with Dexterity: set once, when it becomes a Thief Skill (a GM's later change stays).
      if (w.ability && own.system.ability !== w.ability && !own.flags?.[SYS]?.thiefSkill) { change["system.ability"] = w.ability; change[`flags.${SYS}.thiefSkill`] = true; }
      if (Object.keys(change).length) upd.push({ _id: own.id, ...change });
      continue;
    }
    const e = [...index].find(x => x.name === name);
    if (!e) continue;
    const data = (await pack.getDocument(e._id)).toObject();
    delete data._id;
    data.folder = null;
    data.system.tier = w.tier;
    if (w.ability) data.system.ability = w.ability;
    foundry.utils.setProperty(data, "_stats.compendiumSource", e.uuid ?? `Compendium.${pack.collection}.Item.${e._id}`);
    foundry.utils.setProperty(data, `flags.${SYS}.thiefSkill`, true);
    add.push(data);
  }
  if (add.length) await actor.createEmbeddedDocuments("Item", add, { arneyanGrant: true });
  if (upd.length) await actor.updateEmbeddedDocuments("Item", upd, { arneyanGrant: true });
}

/** Is a level change running for this actor (its Luck feats are synced at the end)? */
export function levelChangeRunning(actor) { return busy.has(actor?.id); }

/* -------------------------------------------- */
/*  Feats that raise Luck                       */
/* -------------------------------------------- */

/**
 * Feats that add to Luck when taken and again at set character levels. Fated Survivor: "+1 to your Starting Luck
 * Score immediately upon taking this Feat, with further +1 increases at 5th, 10th, 15th, and 20th level (your Current
 * Luck rises by the same amount, to a maximum of 20)". The Codex doesn't say whether a feat taken late gets the steps
 * already passed; the cautious reading is used: +1 on taking it, then the steps reached after that.
 */
export const LUCK_FEATS = { "Fated Survivor": [5, 10, 15, 20] };

/**
 * How many +1s a Luck feat owes at `level`, by its record: 1 for taking it (`base`, 0 for a feat from before
 * 0.10.48, whose Luck the GM handled by hand) plus each step above the level it was taken at (`taken`).
 */
export function luckDue(name, level, { taken = 0, base = 1 } = {}) {
  const steps = LUCK_FEATS[name];
  if (!steps) return 0;
  return base + steps.filter(l => l > (Number(taken) || 0) && (Number(level) || 0) >= l).length;
}

/** A fresh record for a Luck feat new to a character at this level (set before it's saved, item _preCreate). */
export const newLuckRecord = level => ({ taken: Number(level) || 1, base: 1, units: 0, start: 0, value: 0, gains: [] });

/** One Luck sync at a time per character (each reads Luck and writes it back). */
const luckQueue = new Map();

/**
 * Bring Luck in line with the character's Luck feats at its level now. Each feat records (flags.arneyan.luck) the
 * level it was taken at, the +1s it has accounted for (`units`) and what it actually added to Starting and Current
 * Luck (`start`, `value`: less than `units` where 20 capped it). Steps reached add to both (to 20); steps lost to a
 * level down take off no more than the feat added. A feat with no record (on a sheet before 0.10.48) gets one: taken
 * at `fromLevel` (the level before this change), with its Luck so far left to the GM.
 */
export function syncLuckFeats(actor, { fromLevel = null } = {}) {
  if (actor?.type !== "character" || !actor.isOwner) return Promise.resolve(0);
  return queueLuck(actor, () => syncLuckNow(actor, fromLevel));
}

/** Run one Luck change after any already queued for this character; the queue never holds a rejection. */
function queueLuck(actor, fn) {
  const prev = luckQueue.get(actor.id) ?? Promise.resolve();
  const run = prev.then(fn);
  const tail = run.catch(() => {});
  luckQueue.set(actor.id, tail);
  tail.then(() => { if (luckQueue.get(actor.id) === tail) luckQueue.delete(actor.id); });
  return run;
}

async function syncLuckNow(actor, fromLevel) {
  const feats = (actor.items ?? []).filter(i => i.type === "feat" && LUCK_FEATS[i.name]);
  const luck = actor.system?.luck;
  if (!feats.length || !luck) return 0;
  const level = actor.system?.level ?? 1;
  let start = luck.start ?? 0, value = luck.value ?? 0;
  const upd = [], lines = [];
  for (const feat of feats) {
    const old = feat.flags?.[FLAG]?.luck;
    const rec = old && typeof old === "object" ? { ...old, gains: [...(old.gains ?? [])] } : { taken: Number(fromLevel ?? level) || 1, base: 0, units: 0, start: 0, value: 0, gains: [] };
    const due = luckDue(feat.name, level, rec);
    // What each +1 actually added ([Starting, Current]: 0 where 20 capped it), so a level down takes off only that.
    if (!rec.gains.length && (Number(rec.units) || 0) > 0) {
      // A record from before the per-step list: rebuilt from its totals.
      rec.gains = Array.from({ length: Number(rec.units) }, (_, i) => [i < (rec.start || 0) ? 1 : 0, i < (rec.value || 0) ? 1 : 0]);
    }
    let added = 0, addedV = 0, lost = 0;
    for (let n = rec.gains.length; n < due; n++) {
      const g = [start < 20 ? 1 : 0, value < 20 ? 1 : 0];
      start += g[0]; value += g[1]; rec.gains.push(g); added++; addedV += g[1];
    }
    while (rec.gains.length > due) {
      const [gs, gv] = rec.gains.pop();
      start -= gs; value -= gv; lost += gv;
    }
    rec.units = due;
    rec.start = rec.gains.reduce((t, g) => t + g[0], 0);
    rec.value = rec.gains.reduce((t, g) => t + g[1], 0);
    if (added) lines.push(`${feat.name}: +${addedV} Luck${addedV < added ? " (Current Luck is at 20)" : ""}`);
    if (lost) lines.push(`${feat.name}: −${lost} Luck (levels removed)`);
    if (JSON.stringify(rec) !== JSON.stringify(old ?? null)) upd.push({ _id: feat.id, [`flags.${FLAG}.luck`]: rec });
  }
  if (upd.length) await actor.updateEmbeddedDocuments("Item", upd, { arneyanGrant: true, arneyanNoChoice: true });
  const changed = start !== luck.start || value !== luck.value;
  if (changed) await actor.update({ "system.luck.value": Math.clamp(value, 0, 20), "system.luck.start": Math.clamp(start, 0, 20) });
  if (lines.length) await ChatMessage.create({ speaker: ChatMessage.getSpeaker({ actor }), content: `<p>${lines.map(esc).join("<br>")} (Luck now ${Math.clamp(value, 0, 20)}).</p>` }).catch(() => null);
  return lines.length;
}

/** A Luck feat removed: what it added comes off Starting and Current Luck. */
export async function removeLuckFeat(actor, feat) {
  const rec = feat.flags?.[FLAG]?.luck;
  if (actor?.type !== "character" || !actor.isOwner || !rec || !(rec.start > 0 || rec.value > 0)) return;
  return queueLuck(actor, async () => {
    const value = Math.max(0, (actor.system.luck.value ?? 0) - (rec.value || 0)), start = Math.max(0, (actor.system.luck.start ?? 0) - (rec.start || 0));
    await actor.update({ "system.luck.value": value, "system.luck.start": start });
    await ChatMessage.create({ speaker: ChatMessage.getSpeaker({ actor }), content: `<p>${esc(feat.name)} removed: −${rec.value || 0} Luck (now ${value}).</p>` }).catch(() => null);
  });
}

async function changeClassLevel(actor, cls, target) {
  const from = cls.system.levels;
  // HB v0.10.86 caps characters at 20th; one already above it (made before the cap) is never levelled down by a stray
  // edit: it can go down by choice, not up.
  target = Math.clamp(Math.floor(Number(target) || 0), 1, Math.max(ARNEYAN.maxLevel, from));
  if (target === from) return;
  if (target < from) return levelDown(actor, cls, target);

  const otherLevels = actor.system.level - from;
  if (otherLevels + target > ARNEYAN.maxLevel) { ui.notifications.warn(`A character's total level cannot go above ${ARNEYAN.maxLevel}.`); return false; }

  // One window: what this level brings, then how to do HP.
  const needsChoice = Array.from({ length: target - from }, (_, i) => otherLevels + from + i + 1).some(l => l <= 10);
  const avg = Number(cls.system.hitDie.slice(1)) / 2 + 1;
  const buttons = needsChoice
    ? [{ action: "roll", label: `Roll ${cls.system.hitDie}`, icon: "fa-solid fa-dice-d20", default: true },
       { action: "average", label: `Take ${avg}`, icon: "fa-solid fa-equals" },
       { action: "cancel", label: "Cancel", icon: "fa-solid fa-xmark" }]
    : [{ action: "flat", label: "Level up", icon: "fa-solid fa-circle-up", default: true },
       { action: "cancel", label: "Cancel", icon: "fa-solid fa-xmark" }];
  const method = await DialogV2.wait({
    window: { title: `${cls.name}: level ${from} to ${target}`, icon: "fa-solid fa-circle-up" },
    position: { width: 480 },
    classes: ["arneyan", "arn-levelup-dialog"],
    content: levelPreview(actor, cls, from, target, otherLevels, needsChoice, avg),
    buttons,
    rejectClose: false
  });
  if (!method || method === "cancel") return false;

  const die = Number(cls.system.hitDie.slice(1));
  const con = actor.system.abilities.con.modWhole ?? actor.system.abilities.con.mod;   // a level's HP ignores burned and drained Constitution
  const gains = [];
  const lines = [];
  const hpRolls = [];
  for (let lvl = from + 1; lvl <= target; lvl++) {
    const charLevel = otherLevels + lvl;
    let base;
    let how;
    if (charLevel > 10) {
      base = cls.system.hpBeyond10; how = `flat ${base}`;
    } else if (method === "average") {
      base = die / 2 + 1; how = `average ${base}`;
    } else {
      const r = await new Roll(hitDieFormula(die)).evaluate();
      hpRolls.push(r);
      base = r.total; how = `rolled ${base}`;
    }
    const gain = Math.max(1, base + con);
    gains.push(gain);
    lines.push(`<li>${cls.name} ${lvl}: ${how}, Con ${con >= 0 ? "+" : ""}${con} = <strong>+${gain} HP</strong></li>`);
  }
  const total = gains.reduce((a, b) => a + b, 0);
  // Keep one HP entry and one Luck entry per class level, so levelling down takes off exactly what was added.
  const priorHp = Array.from({ length: from }, (_, i) => cls.system.hpRolls?.[i] ?? 0);
  const priorLuck = Array.from({ length: from }, (_, i) => cls.system.luckGains?.[i] ?? (i === 0 ? 0 : 1));
  const luckBefore = actor.system.luck.value;
  const luckAfter = Math.min(20, luckBefore + (target - from));
  const luckGains = Array.from({ length: target - from }, (_, i) => (luckBefore + i + 1 <= 20 ? 1 : 0));
  const luckGain = luckAfter - luckBefore;
  await cls.update({ "system.levels": target, "system.hpRolls": [...priorHp, ...gains], "system.luckGains": [...priorLuck, ...luckGains] });
  // Per-level HP from rules (Toughness: +1 a level) grows the maximum with each level; current HP gains it too.
  let perLevel = 0;
  try { perLevel = Number(actor.system.mods?.sum?.("hp.level")) || 0; } catch { perLevel = 0; }
  const ruleGain = Math.max(0, perLevel * (target - from));
  await actor.update({
    "system.attributes.hp.max": actor._source.system.attributes.hp.max + total,
    "system.attributes.hp.value": actor.system.attributes.hp.value + total + ruleGain,
    "system.luck.value": luckAfter
  });
  if (ruleGain) lines.push(`<li>Per-level HP from feats and features: <strong>+${ruleGain} HP</strong></li>`);

  await syncClassFeatures(actor, cls);
  for (const kit of actor.items.filter(i => i.type === "kit" && classForKit(actor, i)?.id === cls.id)) await syncKitFeatures(actor, kit);

  const due = Array.from({ length: target - from }, (_, i) => otherLevels + from + i + 1).filter(l => featLevels(actor).includes(l));
  await postLevelCard(actor, { cls, from, target, hp: lines, luck: luckGain, luckNow: luckAfter, slots: slotChanges(actor, cls, from, target), feats: due }, hpRolls);

  // Feats and NWPs, by character level.
  for (let charLevel = otherLevels + from + 1; charLevel <= otherLevels + target; charLevel++) {
    if (featLevels(actor).includes(charLevel)) await promptFeat(actor, charLevel);
    // Books v0.10.47 (K54): no skill slots at level-up; skills are learned in downtime.
  }
}

/** Whether 1s on a level's Hit Die are rerolled (the world setting, on unless switched off). */
export function rerollsHitDieOnes() {
  try { return game.settings.get("arneyan", "rerollHitDieOnes") !== false; } catch { return true; }
}
/** One Hit Die for a level (1d4 to 1d12), with a 1 rolled again once (r1) if the setting is on. */
export function hitDieFormula(die) { return `1d${die}${rerollsHitDieOnes() ? "r1" : ""}`; }

/** What going from one class level to another changes in its slots and cantrips: ["2nd-level slots 1 to 2", ...] (HTML). */
export function slotChanges(actor, cls, from, target) {
  const sys = cls.system;
  if (!sys.castingAbility || !sys.slotTable?.length) return [];
  const a = sys.slotTable[Math.clamp(from, 1, ARNEYAN.maxLevel) - 1] ?? [];
  const b = sys.slotTable[Math.clamp(target, 1, ARNEYAN.maxLevel) - 1] ?? [];
  const changes = [];
  // An ancestry's cantrip counts on the first casting class (as the sheet does).
  let extra = 0;
  try { extra = actor.system.casters?.[0]?.id === cls.id ? Number(actor.system.mods?.sum?.("cantrips.extra")) || 0 : 0; } catch { extra = 0; }
  for (let n = 0; n <= 9; n++) {
    const x = (a[n] ?? 0) + (n === 0 && (a[n] ?? 0) > 0 ? extra : 0), y = (b[n] ?? 0) + (n === 0 && (b[n] ?? 0) > 0 ? extra : 0);
    if (y === x) continue;
    const label = n === 0 ? "cantrips known" : `${ARNEYAN.spellLevels[n]}-level slots`;
    changes.push(x === 0 && n > 0 ? `<strong>${label} unlocked</strong> (${y})` : `${label} ${x} to ${y}`);
  }
  return changes;
}

/** What a level up brings, shown before HP is rolled. */
export function levelPreview(actor, cls, from, target, otherLevels, needsChoice, avg) {
  const sys = cls.system;
  const charFrom = otherLevels + from;
  const charTo = otherLevels + target;
  const con = actor.system.abilities.con.modWhole ?? actor.system.abilities.con.mod;   // a level's HP ignores burned and drained Constitution
  const li = [];
  const signed = n => (n >= 0 ? `+${n}` : `${n}`);
  // Hit points.
  const early = Array.from({ length: target - from }, (_, i) => charFrom + i + 1).filter(l => l <= 10).length;
  const late = target - from - early;
  const hp = [];
  if (early) hp.push(`${early} level${early === 1 ? "" : "s"}: roll ${sys.hitDie}${rerollsHitDieOnes() ? " (1s rerolled once)" : ""} or take ${avg}, ${signed(con)} Con, minimum 1`);
  if (late) hp.push(`${late} level${late === 1 ? "" : "s"} past 10th: ${signed(sys.hpBeyond10)} ${signed(con)} Con each`);
  li.push(`<li><strong>Hit points:</strong> ${hp.join("; ")}</li>`);
  li.push(`<li><strong>Luck:</strong> +${target - from} (to a maximum of 20)</li>`);
  // Base to Hit, saves and DCs.
  const bthNow = actor.system.bth;
  const others = actor.items.filter(i => i.type === "class" && i.id !== cls.id).map(c => ARNEYAN.bth(c.system.bthProgression, c.system.levels));
  const bthNew = Math.max(0, ARNEYAN.bth(sys.bthProgression, target), ...others) + (actor.system.attributes.bthBonus ?? 0);
  if (bthNew !== bthNow) li.push(`<li><strong>Base to Hit:</strong> ${signed(bthNow)} to ${signed(bthNew)}</li>`);
  const halfFrom = ARNEYAN.halfLevel(charFrom);
  const halfTo = ARNEYAN.halfLevel(charTo);
  if (halfTo !== halfFrom) li.push(`<li><strong>Saves:</strong> ${signed(halfTo - halfFrom)} to Fortitude, Reflex and Will</li>`);
  const dcUp = ARNEYAN.halfLevel(target) - ARNEYAN.halfLevel(from);
  if (dcUp) li.push(`<li><strong>${sys.castingAbility ? "Spell DC and " : ""}Class DC:</strong> ${signed(dcUp)}</li>`);
  // Features.
  const feats = (sys.features ?? []).filter(f => f.level > from && f.level <= target).map(f => `${esc(f.name)} (${f.level})`);
  if (feats.length) li.push(`<li><strong>New class abilities:</strong> ${feats.join(", ")}</li>`);
  for (const kit of actor.items.filter(i => i.type === "kit" && classForKit(actor, i)?.id === cls.id)) {
    const kf = (kit.system.features ?? []).filter(f => f.level > from && f.level <= target).map(f => `${esc(f.name)} (${f.level})`);
    if (kf.length) li.push(`<li><strong>${esc(kit.name)}:</strong> ${kf.join(", ")}</li>`);
  }
  // Spell slots.
  const changes = slotChanges(actor, cls, from, target);
  if (changes.length) li.push(`<li><strong>Spells:</strong> ${changes.join(", ")}</li>`);
  // Choices to make.
  const choiceFeats = Array.from({ length: charTo - charFrom }, (_, i) => charFrom + i + 1).filter(l => featLevels(actor).includes(l));
  if (choiceFeats.length) li.push(`<li><strong>Choose a feat</strong> at character level ${choiceFeats.join(" and ")}</li>`);

  return `<div class="arn-level-preview">
    <p class="arn-lp-head">Character level <strong>${charFrom}</strong> to <strong>${charTo}</strong></p>
    <ul>${li.join("")}</ul>
    ${needsChoice ? "<p class=\"arn-lp-q\">How do you want your hit points?</p>" : ""}
  </div>`;
}

async function levelDown(actor, cls, target) {
  const ok = await DialogV2.confirm({
    window: { title: `Lower ${cls.name} to ${target}?` },
    content: `<p>This removes the HP gained at the higher levels and any class or kit features above level ${target}. Feats and skills you chose stay on the sheet; remove them by hand if needed.</p>`
  });
  if (!ok) return false;
  const from = cls.system.levels;
  const rolls = Array.from({ length: from }, (_, i) => cls.system.hpRolls?.[i] ?? 0);
  const luck = Array.from({ length: from }, (_, i) => cls.system.luckGains?.[i] ?? (i === 0 ? 0 : 1));
  const lost = rolls.splice(target).reduce((a, b) => a + b, 0);
  const luckLost = luck.splice(target).reduce((a, b) => a + b, 0);
  const newMax = Math.max(1, actor._source.system.attributes.hp.max - lost);
  await cls.update({ "system.levels": target, "system.hpRolls": rolls, "system.luckGains": luck });
  await actor.update({
    "system.attributes.hp.max": newMax,
    "system.attributes.hp.value": Math.min(actor.system.attributes.hp.value, newMax),
    "system.luck.value": Math.max(0, actor.system.luck.value - luckLost)
  });
  await syncClassFeatures(actor, cls);
  for (const kit of actor.items.filter(i => i.type === "kit" && classForKit(actor, i)?.id === cls.id)) await syncKitFeatures(actor, kit);
}

/** Feat levels follow the Feat Progression of the character's first class. */
function featLevels(actor) {
  const first = actor.items.find(i => i.type === "class");
  return first?.system.featLevels ?? [1, 4, 8, 12, 16, 20];
}

/** A feat is open if its Path, or another Path that also lists it (HB v0.10.61), is open to the character. */
export const featOpen = (e, paths) => paths.has(e.system?.path) || (e.system?.alsoPaths ?? []).some(p => paths.has(p));
/** The Path a picker shows a feat under: its own if open to the character, else the first other Path that is. */
export const featGroup = (e, paths) => (paths.has(e.system?.path) ? e.system.path : (e.system?.alsoPaths ?? []).find(p => paths.has(p))) ?? e.system?.path ?? "";

/** Feat Paths open to the character: General plus every class's Paths. */
function featPaths(actor) {
  const paths = new Set(["General Path"]);
  for (const c of actor.items.filter(i => i.type === "class")) (c.system.featPaths ?? []).forEach(p => paths.add(p));
  return paths;
}

/* -------------------------------------------- */
/*  Prompts                                     */
/* -------------------------------------------- */

async function packOptions(packName, filter, more = []) {
  const pack = game.packs.get(`arneyan.${packName}`);
  if (!pack) return [];
  const index = await pack.getIndex({ fields: ["system.path", "system.alsoPaths", "system.className", "system.ability", ...more] });
  return index.filter(filter).sort((a, b) => a.name.localeCompare(b.name));
}

/** Copy a compendium item onto the actor, linked back to it (as the browser does), so updates from the compendium reach it. */
export async function addFromUuid(actor, uuid, { levelTaken = 0, extra = null } = {}) {
  if (!uuid) return;
  const doc = await fromUuid(uuid);
  if (!doc) return;
  const data = doc.toObject();
  delete data._id;
  data.folder = null;
  // A Knack skill (tier and flag), or anything else the caller sets on the copy.
  if (extra) foundry.utils.mergeObject(data, extra);
  foundry.utils.setProperty(data, "_stats.compendiumSource", doc.uuid);
  const maxBefore = Number(actor.system.attributes?.hp?.max) || 0;
  // A Feat granted for a level records that level, even when several levels are taken at once (1st to 4th).
  let made;
  if (levelTaken && data.type === "feat") {
    foundry.utils.setProperty(data, "system.levelTaken", levelTaken);
    made = await actor.createEmbeddedDocuments("Item", [data], { arneyanKeepLevel: true });
  } else made = await actor.createEmbeddedDocuments("Item", [data]);
  // Taken while making or levelling the character: a feat that raises max HP (Toughness) raises current HP as much.
  const maxAfter = Number(actor.system.attributes?.hp?.max) || 0;
  if (maxAfter > maxBefore && actor.type === "character") await actor.update({ "system.attributes.hp.value": (actor.system.attributes.hp.value ?? 0) + (maxAfter - maxBefore) });
  return made;
}

export async function promptFeat(actor, charLevel) {
  const owned = new Set(actor.items.filter(i => i.type === "feat").map(i => i.name));
  const paths = featPaths(actor);
  // Weapon Master can be taken again, for another weapon (books v0.10.49, K57).
  const list = await packOptions("feats", e => featOpen(e, paths) && (!owned.has(e.name) || e.name === "Weapon Master"));
  if (!list.length) return;
  // Browser-style: the list on the left, what the Feat does on the right.
  const uuid = await pickFromList({
    title: `${actor.name}: choose a Feat (level ${charLevel})`,
    intro: `<p>You gain a Feat at level ${charLevel}. Open to you: ${[...paths].map(esc).join(", ")}. Click one to read it.</p>`,
    entries: list.map(e => ({ value: e.uuid, uuid: e.uuid, name: e.name, img: e.img, group: featGroup(e, paths) })).sort((x, y) => x.group.localeCompare(y.group) || x.name.localeCompare(y.name)),
    takeLabel: "Take Feat"
  });
  // Skilled's skills are asked for when it lands on the sheet (documents.mjs).
  if (uuid && uuid !== "later") await addFromUuid(actor, uuid, { levelTaken: charLevel });
}

/**
 * Skilled (HB 0.10.95, R-S14): two skills at Trained (a new skill, or training a Knack), or one Trained skill made
 * Master; asked as a first pick, then a second Trained pick unless the first made a skill Master (`second`).
 * `skilled` false: the old level-up slot.
 */
export async function promptSkill(actor, charLevel, { skilled = false, second = false } = {}) {
  const owned = actor.items.filter(i => i.type === "skill");
  const ownedNames = new Set(owned.map(i => i.name));
  const list = await packOptions("skills", e => !ownedNames.has(e.name));
  const upgrade = owned.filter(i => i.system.tier === "trained");
  const knacks = owned.filter(i => i.system.tier === "knack");
  // One pick: a new skill, a Master, or training a Knack (it keeps its Advantage); each shows what it does. Skilled's
  // second pick (no Master) follows below.
  const entries = [
    ...knacks.map(i => ({ value: `train:${i.id}`, uuid: i.uuid, img: i.img, name: `${i.name} (train your Knack)`, group: "Train a Knack (keeps its Advantage)", meta: ARNEYAN.abilities[i.system.ability] ?? "" })),
    ...(second ? [] : upgrade).map(i => ({ value: `master:${i.id}`, uuid: i.uuid, img: i.img, name: `${i.name} (make Master)`, group: "Make a trained skill Master", meta: ARNEYAN.abilities[i.system.ability] ?? "" })),
    ...list.map(e => ({ value: e.uuid, uuid: e.uuid, name: e.name, img: e.img, group: `New skill: ${ARNEYAN.abilities[e.system?.ability] ?? "Other"}` }))
      .sort((x, y) => x.group.localeCompare(y.group) || x.name.localeCompare(y.name))
  ];
  const pick = await pickFromList({
    title: second ? `${actor.name}: Skilled, your second skill at Trained` : skilled ? `${actor.name}: Skilled, two skills at Trained or one made Master` : `${actor.name}: new Skill slot (level ${charLevel})`,
    intro: second ? `<p>Skilled: your second skill at Trained, a new skill or training your Knack.</p>`
      : skilled ? `<p>Skilled gives you two skills at Trained (a new skill, or training your Knack), or raises one Trained skill to Master. Pick a Master now, or your first Trained skill and then the second. From now on you learn skills in half the time.</p>`
      : `<p>You gain a Skill (NWP) slot at level ${charLevel}. Spend it on one new skill, on making a trained one Master, or on training your Knack.</p>`,
    entries, takeLabel: "Take"
  });
  if (!pick || pick === "later") return;
  if (pick.startsWith("master:")) await actor.items.get(pick.slice(7))?.update({ "system.tier": "master" });
  else if (pick.startsWith("train:")) await actor.items.get(pick.slice(6))?.update({ "system.tier": "trained", "flags.arneyan.knack": true });
  else await addFromUuid(actor, pick);
  if (skilled && !second && !pick.startsWith("master:")) await promptSkill(actor, charLevel, { skilled, second: true });
}

/* -------------------------------------------- */
/*  1st-level setup                             */
/* -------------------------------------------- */

/**
 * When a character takes its first class: set HP, grant 1st-level features, then a few steps, each a browser-style
 * list with descriptions: the ancestry (if it has none), the Kit, the 1st-level Feat and three starting skills, and
 * last the Starting Luck roll. Each step has Choose later (leave that one empty). Skip in any step stops choosing:
 * what was chosen in the steps before is added, then starting gold. Closing a step (X) stops the setup: nothing
 * chosen is added and there is no starting gold. HP and the class features are set either way.
 */
export async function firstLevelSetup(actor, cls) {
  // Already setting this character up (the class removed and dropped again mid-way): the first one carries on.
  if (setups.has(actor.id)) {
    ui.notifications.warn(`Finish the current level change for ${actor.name} first.`);
    return false;
  }
  let done;
  const mine = new Promise(r => { done = r; });
  setups.set(actor.id, mine);
  try {
    const next = await locked(actor, () => setUpFirstLevel(actor, cls));
    // Starting gold runs after the level-change lock is released, so leaving the gear window open blocks nothing.
    // Only Apply or Skip go on to it; closing a window (X) doesn't.
    if (next === "gold") await startingWealth(actor, cls);
    return next;
  } finally { if (setups.get(actor.id) === mine) setups.delete(actor.id); done(); }
}
const setups = new Map();
/**
 * While a new character's 1st-level steps run, a promise that settles when they're over (null otherwise): a class
 * feature's own question (Weapon Specialisation's weapon) waits for it rather than opening beside the steps.
 */
export function firstLevelSetupRunning(actor) { return setups.get(actor?.id) ?? null; }

const reEsc = s => String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Classes that take a Path and a Kit (books v0.10.56): two steps at 1st level. */
const PATH_AND_KIT = new Set(["Ranger"]);

/**
 * A Warlock's kit list split in two (Book III, Core Chassis: "a Path, a patron within it (your kit) and a Pact"):
 * `patrons` grouped under their Path (PACT_DATA), and `pacts`. The Pact of the Blade only for the class
 * "Warlock (Pact of the Blade)", and only it there. { } for any other class. Pure, for tests.
 */
export function warlockKits(base, className, kits = []) {
  if (base !== "Warlock") return {};
  const isPact = e => /^Pact of the /i.test(e.name);
  const blade = /pact of the blade/i.test(String(className));
  const pathOf = name => Object.values(PACT_DATA).find(p => (p.kits ?? []).includes(name))?.label ?? "Other patrons";
  const order = Object.values(PACT_DATA).map(p => p.label);
  const patrons = kits.filter(e => !isPact(e)).map(e => ({ ...e, group: pathOf(e.name) }))
    .sort((x, y) => (order.indexOf(x.group) + 1 || 99) - (order.indexOf(y.group) + 1 || 99) || x.name.localeCompare(y.name));
  const pacts = kits.filter(isPact).filter(e => blade === /blade/i.test(e.name)).map(e => ({ ...e, group: "Pacts" }));
  return { patrons, pacts, blade };
}

/** The lists for the 1st-level steps, as picker entries. */
async function firstLevelLists(actor, cls) {
  const base = cls.name.replace(/\s*\(.*\)$/, "");
  // Kits: "Deity: Bane (Cleric)" goes under Deity as "Bane"; the class name in brackets is dropped. A god's kit
  // (HB 0.10.189) goes under its Domain or Holy Order, with its pantheon badge and the pantheon's name beneath.
  const tail = new RegExp(`\\s*\\(${reEsc(base)}\\)$`);
  const kits = (await packOptions("kits", e => (e.system?.className ?? "") === base, ["flags.arneyan"])).map(e => {
    const m = e.name.match(/^([^:()]+):\s*(.+)$/);
    const b = badgeOf(e);
    return { value: e.uuid, uuid: e.uuid, img: e.img, name: (m ? m[2] : e.name).replace(tail, ""), group: b?.group || (m ? m[1] : `${base} Kits`),
      ...(b ? { badge: badgeHtml(e), meta: b.pantheon } : {}) };
  }).sort((x, y) => x.group.localeCompare(y.group) || x.name.localeCompare(y.name));
  const paths = featPaths(actor);
  const ownedFeats = new Set(actor.items.filter(i => i.type === "feat").map(i => i.name));
  const feats = (await packOptions("feats", e => featOpen(e, paths) && !ownedFeats.has(e.name)))
    .map(e => ({ value: e.uuid, uuid: e.uuid, name: e.name, img: e.img, group: featGroup(e, paths) }))
    .sort((x, y) => x.group.localeCompare(y.group) || x.name.localeCompare(y.name));
  // Skills by attribute, in sheet order.
  const ownedSkills = new Set(actor.items.filter(i => i.type === "skill").map(i => i.name));
  const order = k => { const n = ABILITY_KEYS.indexOf(k); return n < 0 ? 99 : n; };
  const skills = (await packOptions("skills", e => !ownedSkills.has(e.name)))
    .sort((x, y) => order(x.system?.ability) - order(y.system?.ability) || x.name.localeCompare(y.name))
    .map(e => ({ value: e.uuid, uuid: e.uuid, name: e.name, img: e.img, group: ARNEYAN.abilities[e.system?.ability] ?? "Other" }));
  // The Knack can be any skill, one already on the sheet included (a Rogue's Thief Skills, one added by hand).
  const allSkills = (await packOptions("skills", () => true))
    .sort((x, y) => order(x.system?.ability) - order(y.system?.ability) || x.name.localeCompare(y.name))
    .map(e => ({ value: e.uuid, uuid: e.uuid, name: e.name, img: e.img, group: ARNEYAN.abilities[e.system?.ability] ?? "Other" }));
  const ancestries = actor.items.some(i => i.type === "ancestry") ? [] : await ancestryEntries();
  return { base, kits, feats, skills, allSkills, ancestries };
}

/**
 * What a character's ancestry adds to its 1st-level choices, from the trait texts: an extra General Path Feat (a
 * Human's "additional Feat from the General Path"), and a Knack ("Choose one [Craft / Wisdom or Charisma] skill at
 * creation; you have Advantage on checks with it ... does not take an NWP slot"). The Knack's skills are limited by
 * attribute where the trait names attributes; anything else (a Craft skill) is the player's and the GM's call.
 */
export function ancestryExtras(actor) {
  const anc = actor.items.find(i => i.type === "ancestry");
  const traits = (anc?.system?.traitList ?? []).map(t => `${t.name ?? ""} ${t.text ?? ""}`);
  const bonusFeat = traits.some(t => /additional Feat from the General Path/i.test(t));
  const kt = traits.find(t => /Choose one (?:additional )?.*?skill at creation/i.test(t));
  let knack = null;
  if (kt) {
    const what = (kt.match(/Choose one (?:additional )?(.*?)\s*skill at creation/i)?.[1] ?? "").trim();
    const abilities = Object.entries(ARNEYAN.abilities).filter(([, label]) => new RegExp(`\\b${label}\\b`, "i").test(what)).map(([k]) => k);
    // Named kinds of skill (player feedback, 23 Oct 2026: the Dwarf saw every skill): Craft, and Engineering.
    const names = [...(/\bcraft/i.test(what) ? ARNEYAN.craftSkills : []), ...(/\bengineering\b/i.test(what) ? ["Engineering"] : [])];
    knack = { what, abilities, names };
  }
  return { bonusFeat, knack };
}

async function setUpFirstLevel(actor, cls) {
  // A new character's ability scores window comes first: wait until it's closed. A character still waiting for its
  // scores with no window open (the GM made it for a player, then dropped the class) asks whoever is setting it up.
  if (!scoresWindowFor(actor) && actor.getFlag?.("arneyan", "needsScores") && ABILITY_KEYS.every(k => actor.system.abilities[k].value === 10)) {
    try { await abilityScores(actor); } catch { /* closed either way */ }
  }
  try { await scoresWindowFor(actor); } catch { /* closed either way */ }
  const lists = await firstLevelLists(actor, cls);
  const { base, feats, skills, ancestries } = lists;
  const allSkills = lists.allSkills ?? skills;
  // Paths (books v0.10.56): a Ranger takes a Path and a Kit, each its own step; a Knight's list is all Paths and a
  // Spellblade's has the Battle Caster Path among its Kits, one step either way.
  const paths = PATH_AND_KIT.has(base) ? lists.kits.filter(e => e.group === "Path") : [];
  let kits = paths.length ? lists.kits.filter(e => e.group !== "Path") : lists.kits;
  // A Warlock takes a patron (its kit, under its Path) and a Pact, each its own step (Book III, Core Chassis, Path &
  // Kit). The Pact of the Blade goes with the class "Warlock (Pact of the Blade)" (its Hit Die, BtH and training).
  const split = warlockKits(base, cls.name, kits);
  kits = split.patrons ?? kits;
  const pacts = split.pacts ?? [];
  const kitWord = split.patrons ? "Patron" : base === "Cleric" ? "Domain" : base === "Paladin" ? "Holy Order" : kits.length && kits.every(e => e.group === "Path") ? "Path" : kits.some(e => e.group === "Path") ? "Kit or Path" : "Kit";
  // The ancestry's extra Feat and Knack are steps too; known once the ancestry is (step 1, or already on the sheet).
  let extras = ancestryExtras(actor);
  const stepList = () => [ancestries.length && "ancestry", paths.length && "path", kits.length && "kit", pacts.length && "pact", feats.length && "feat", extras.bonusFeat && feats.length && "bonusFeat",
    skills.length && "skills", extras.knack && allSkills.length && "knack", "finish"].filter(Boolean);
  let steps = stepList();
  const stepOf = key => (steps.length > 1 ? `Step ${steps.indexOf(key) + 1} of ${steps.length}` : "");

  // No ancestry yet: pick it first, since its Constitution change counts towards Hit Points.
  let stop = "";
  if (ancestries.length) {
    const anc = await pickAncestry(actor, { step: stepOf("ancestry"), entries: ancestries, skip: true });
    if (anc === null) stop = "close";
    else if (anc === "skip") stop = "skip";
  }
  extras = ancestryExtras(actor);
  steps = stepList();
  const con = actor.system.abilities.con.modWhole ?? actor.system.abilities.con.mod;   // a level's HP ignores burned and drained Constitution
  const hp = Math.max(1, Number(cls.system.hitDie.slice(1)) + con);
  await cls.update({ "system.levels": 1, "system.hpRolls": [hp], "system.luckGains": [0] });
  await actor.update({ "system.attributes.hp.max": hp, "system.attributes.hp.value": hp });
  await syncClassFeatures(actor, cls);
  // A Rogue's or Assassin's Thief Skills come free (K57), so they're on the sheet before the 3 starting skills are picked.
  await syncThiefSkills(actor).catch(err => console.warn("Arneyan | Thief Skills", err));
  // Chosen so far: added at the end (Apply or Skip), nothing if a window is closed.
  const chosen = { path: "", kit: "", pact: "", feat: "", bonusFeat: "", skills: [], knack: "" };
  // The level's card (R-F67): what's on the sheet and what the windows left for later (all of it, if one was closed).
  const levelCard = (base = null, taken = chosen) => {
    const skillNames = [...new Set([...taken.skills, taken.knack].filter(Boolean))].map(s => nameOf.get(s)).filter(Boolean);
    const got = new Set(taken.skills.filter(Boolean)).size;
    const kitsLeft = [paths.length && !taken.path && "a Path", kits.length && !taken.kit && `a ${kitWord}`, pacts.length && !taken.pact && "a Pact"].filter(Boolean);
    const total = [paths, kits, pacts].filter(l => l.length).length;
    // A Starting Luck roll made in private isn't given away here.
    const open = ["publicroll", "public"].includes(game.settings.get("core", "rollMode"));
    return postFirstLevelCard(actor, cls, { hp: [`<li>Hit points: <strong>${hp}</strong> (${esc(cls.system.hitDie)} maximum + Con)</li>`],
      start: base === null ? null : base.rolled && !open ? "" : actor.system?.luck?.start ?? null, skills: skillNames,
      feats: [feats.length && 1, extras.bonusFeat && feats.length && 1].filter(Boolean),
      first: { kits: total, kitsLeft, skills: skills.length ? 3 - got : 0, skillsHad: actor.items.filter(i => i.type === "skill").length, knack: !!(extras.knack && allSkills.length && !taken.knack), luck: base === null ? actor.system?.luck?.start ?? null : null }
    }).catch(err => console.warn("Arneyan | level card", err));
  };
  const NONE = { path: "", kit: "", pact: "", skills: [], knack: "" };
  const nameOf = new Map([...paths, ...kits, ...pacts, ...feats, ...allSkills].map(e => [e.value, e.name]));
  const finish = async luck => {
    if (chosen.path) await addFromUuid(actor, chosen.path);
    if (chosen.kit) await addFromUuid(actor, chosen.kit);
    if (chosen.pact) await addFromUuid(actor, chosen.pact);
    if (chosen.feat) await addFromUuid(actor, chosen.feat, { levelTaken: 1 });
    if (chosen.bonusFeat && chosen.bonusFeat !== chosen.feat) await addFromUuid(actor, chosen.bonusFeat, { levelTaken: 1 });
    // One at a time, so each skill goes through the slot check.
    for (const s of [...new Set(chosen.skills.filter(Boolean))]) await addFromUuid(actor, s);
    // The Knack: no slot, Advantage on its checks (its own skill item, or the flag on one already taken).
    if (chosen.knack) {
      const name = nameOf.get(chosen.knack);
      const have = actor.items.find(i => i.type === "skill" && i.name === name);
      if (have) await have.update({ "flags.arneyan.knack": true });
      else await addFromUuid(actor, chosen.knack, { extra: { system: { tier: "knack" }, flags: { arneyan: { knack: true } } } });
    }
    // An Assassin who picks Climb (a starting skill or the Knack) rolls it with Dexterity (Kieran 4 Nov).
    await syncThiefSkills(actor).catch(err => console.warn("Arneyan | Thief Skills", err));
    // Starting Luck: rolled here, or typed in from a roll at the table (player feedback, 23 Oct 2026: no auto-roll).
    let base = null;
    if (luck === "roll") {
      const r = await new Roll("4d6dl").evaluate();
      // Our own card: the four dice with the lowest struck through, not Foundry's "4d6dl" formula.
      const dice = (r.dice?.[0]?.results ?? []).map(d => `<span class="arn-die${d.active === false || d.discarded ? " dropped" : ""}">${d.result}</span>`).join("");
      await ChatMessage.create({ speaker: ChatMessage.getSpeaker({ actor }), rolls: [r],
        content: `<div class="arn-card"><header class="arn-card-title">Starting Luck (4d6, drop the lowest)</header><div class="arn-card-dice">${dice}</div><div class="arn-card-result"><span class="arn-total">${r.total}</span></div></div>` },
        { rollMode: game.settings.get("core", "rollMode") });
      base = r.total;
    } else if (typeof luck === "number") {
      base = luck;   // rolled at the table: on the level's card below
    }
    if (base !== null) {
      // A Luck feat added before the roll (Fated Survivor dropped on early) keeps its +1 on top of it.
      const recs = actor.items.filter(i => i.type === "feat" && LUCK_FEATS[i.name]).map(i => i.flags?.[FLAG]?.luck).filter(Boolean);
      const plusS = recs.reduce((t, x) => t + (x.start || 0), 0), plusV = recs.reduce((t, x) => t + (x.value || 0), 0);
      await actor.update({ "system.luck.start": Math.min(20, base + plusS), "system.luck.value": Math.min(20, base + plusV) });
    }
    // The level's card (R-F67): everything these windows added.
    await levelCard(base === null ? null : { rolled: luck === "roll" });
    // Then starting gold and gear (after the kit, so an Artificer's toolkit matches it), once the lock is released.
    return "gold";
  };
  if (stop === "close") { await levelCard(null, NONE); return null; }
  if (stop === "skip") return finish(false);

  // The HP line and how the steps work head the first class step.
  let lead = `<p class="arn-step-lead">Max HP is set to <strong>${hp}</strong> (${cls.system.hitDie} maximum + Con) and your 1st-level class features are on the sheet.${steps.length > 1 ? " <strong>Choose later</strong> leaves a step empty; <strong>Skip</strong> stops choosing and goes on to starting money with what you have chosen so far." : ""}</p>`;
  const intro = text => { const out = lead + text; lead = ""; return out; };
  const pickers = [
    paths.length && { key: "path", ask: () => pickFromList({
      title: `${actor.name}: ${base} Path`, step: stepOf("path"), entries: paths, takeLabel: "Take Path", skipLabel: "Skip",
      intro: intro(`<p>Choose your Path: its 1st-level features go on the sheet, and it grows at 5th and 10th. Your Kit comes next. Click one to read it.</p>`)
    }), set: v => { chosen.path = v; } },
    kits.length && { key: "kit", ask: () => pickFromList({
      title: `${actor.name}: ${base} ${kitWord}`, step: stepOf("kit"), entries: kits, takeLabel: `Take ${kitWord === "Path" ? "Path" : kitWord === "Patron" ? "Patron" : kitWord === "Domain" || kitWord === "Holy Order" ? "God" : "Kit"}`, skipLabel: "Skip",
      intro: intro(kitWord === "Domain" || kitWord === "Holy Order"
        ? `<p>Choose your god, listed under its ${kitWord}: your kit is the god's favoured weapon, tenet and perk, and the ${kitWord}'s power and standing. The badge is the god's pantheon. Click one to read it.</p>`
        : kitWord === "Patron"
        ? `<p>Choose your patron (your kit), listed under its Path: the Path gives your passive, spells, servants and gifts, the patron an out-of-combat boon. Your Pact comes next. Click one to read it.</p>`
        : `<p>Choose your ${kitWord}: its 1st-level features go on the sheet. Click one to read it.</p>`)
    }), set: v => { chosen.kit = v; } },
    pacts.length && { key: "pact", ask: () => pickFromList({
      title: `${actor.name}: ${base} Pact`, step: stepOf("pact"), entries: pacts, takeLabel: "Take Pact", skipLabel: "Skip",
      intro: intro(`<p>Choose your Pact: your way of fighting (its frame, core feature and two invocations).${split.blade ? "" : " The Pact of the Blade comes with the class <strong>Warlock (Pact of the Blade)</strong> (its Hit Die, BtH and training): to take it, use that class instead."} Click one to read it.</p>`)
    }), set: v => { chosen.pact = v; } },
    feats.length && { key: "feat", ask: () => pickFromList({
      title: `${actor.name}: 1st-level Feat`, step: stepOf("feat"), entries: feats, takeLabel: "Take Feat", skipLabel: "Skip",
      intro: intro(`<p>Choose your 1st-level Feat. Open to you: ${[...featPaths(actor)].map(esc).join(", ")}. Click one to read it.</p>`)
    }), set: v => { chosen.feat = v; } },
    extras.bonusFeat && feats.length && { key: "bonusFeat", ask: () => pickFromList({
      title: `${actor.name}: ancestry Feat (General Path)`, step: stepOf("bonusFeat"), takeLabel: "Take Feat", skipLabel: "Skip",
      entries: feats.filter(e => e.group === "General Path" && e.value !== chosen.feat),
      intro: intro(`<p>Your ancestry gives you an extra Feat from the General Path at 1st level, on top of your class Feat. Click one to read it.</p>`)
    }), set: v => { chosen.bonusFeat = v; } },
    skills.length && { key: "skills", ask: () => pickFromList({
      title: `${actor.name}: starting Skills`, step: stepOf("skills"), entries: skills, max: 3, takeLabel: "Take Skills", skipLabel: "Skip",
      intro: intro(`<p>Choose three starting skills (NWP), each a different skill: you start Trained in them. More are learned in downtime (Learn a Skill), with no limit.</p>`)
    }), set: v => { chosen.skills = Array.isArray(v) ? v : [v]; } },
    extras.knack && allSkills.length && { key: "knack", ask: () => {
      const k = extras.knack;
      const fits = allSkills.filter(e => k.abilities.some(a => e.group === ARNEYAN.abilities[a]) || k.names?.includes(e.name));
      const narrowed = k.abilities.length || k.names?.length;
      const which = k.what ? `one ${esc(k.what)} skill` : "one skill";
      return pickFromList({
        title: `${actor.name}: Knack`, step: stepOf("knack"), entries: narrowed && fits.length ? fits : allSkills, takeLabel: "Take Knack", skipLabel: "Skip",
        intro: intro(`<p>Your ancestry lets you choose ${which}: you have Advantage on checks with it. It isn't a Proficiency tier and doesn't use up one of your 3 starting skills: it can be a skill you just chose, one already on your sheet, or another.${k.what && !narrowed ? " The GM checks it counts as the kind your ancestry names." : ""}</p>`)
      });
    }, set: v => { chosen.knack = v; } }
  ].filter(Boolean);
  for (const p of pickers) {
    const r = await p.ask();
    if (r === null) { await levelCard(null, NONE); return null; }
    if (r === "skip") return finish(false);
    if (r !== "later") p.set(r);
  }

  // Last step: what was chosen, and the Starting Luck roll.
  const lines = [chosen.path && `<li><strong>Path:</strong> ${esc(nameOf.get(chosen.path) ?? "")}</li>`,
    chosen.kit && `<li><strong>${kitWord === "Path" ? "Path" : kitWord === "Patron" ? "Patron" : kitWord === "Domain" || kitWord === "Holy Order" ? "God" : "Kit"}:</strong> ${esc(nameOf.get(chosen.kit) ?? "")}</li>`,
    chosen.pact && `<li><strong>Pact:</strong> ${esc(nameOf.get(chosen.pact) ?? "")}</li>`,
    chosen.feat && `<li><strong>Feat:</strong> ${esc(nameOf.get(chosen.feat) ?? "")}</li>`,
    chosen.bonusFeat && `<li><strong>Ancestry Feat:</strong> ${esc(nameOf.get(chosen.bonusFeat) ?? "")}</li>`,
    chosen.skills.length && `<li><strong>Skills:</strong> ${chosen.skills.map(s => esc(nameOf.get(s) ?? "")).join(", ")}</li>`,
    chosen.knack && `<li><strong>Knack:</strong> ${esc(nameOf.get(chosen.knack) ?? "")} (Advantage; not one of your 3 starting skills)</li>`].filter(Boolean);
  const head = intro("");
  const askFinal = async () => {
  const res = await DialogV2.wait({
    window: { title: stepTitle(`${actor.name}: 1st-level ${cls.name}`, stepOf("finish")), icon: "fa-solid fa-flag-checkered" },
    classes: ["arneyan", "arn-step-final"], position: { width: 460 },
    content: `${head}
      ${lines.length ? `<p>Added when you press Apply:</p><ul>${lines.join("")}</ul>` : `<p>Nothing chosen here: add a Kit, Feat or Skills later from the compendium.</p>`}
      <fieldset class="arn-luck-pick"><legend>Starting Luck (4d6, drop the lowest)</legend>
        <label><input type="radio" name="luckHow" value="type" checked> I rolled it at the table: <input type="number" name="luckTyped" min="3" max="18" step="1" class="short"></label>
        <label><input type="radio" name="luckHow" value="roll"> Roll it for me</label>
        <label><input type="radio" name="luckHow" value="later"> Later (type it on the sheet)</label>
      </fieldset>
      <p class="hint">Apply adds them, sets Luck as chosen, and goes on to starting money. Skip adds them and leaves Luck for later. Closing this window adds nothing.</p>`,
    render: (ev, dialog) => {
      // Typing a number picks "rolled at the table".
      const el = dialog?.element ?? ev?.target?.element;
      el?.querySelector("input[name=luckTyped]")?.addEventListener("focus", () => { const r = el.querySelector("input[name=luckHow][value=type]"); if (r) r.checked = true; });
    },
    buttons: [
      { action: "ok", label: "Apply", icon: "fa-solid fa-check", default: true, callback: (ev, btn) => {
        const f = btn.form?.elements;
        const how = btn.form?.querySelector?.("input[name=luckHow]:checked")?.value ?? "later";
        if (how !== "type") return { luck: how };
        const raw = String(f?.luckTyped?.value ?? "").trim();
        const n = Math.floor(Number(raw));
        if (!raw || !Number.isFinite(n) || n < 3 || n > 18) {
          ui.notifications.warn("Type the Luck you rolled (3 to 18), or choose Roll it for me or Later.");
          return "retry";
        }
        return { luck: n };
      } },
      { action: "skip", label: "Skip" }
    ],
    rejectClose: false
  });
  if (!res) { await levelCard(null, NONE); return null; }
  if (res === "retry") return askFinal();
  return finish(res === "skip" ? false : res.luck);
  };
  return askFinal();
}

/* -------------------------------------------- */
/*  Ancestry                                    */
/* -------------------------------------------- */

const ABILITY_KEYS = ["str", "dex", "con", "int", "wis", "cha"];
const signedN = n => (n >= 0 ? `+${n}` : `−${-n}`);
const bonusText = b => Object.entries(b ?? {}).filter(([, v]) => v).map(([k, v]) => `${signedN(v)} ${ARNEYAN.abilityAbbr[k]}`).join(", ");

/** Starting Scores (Player's Handbook): when a character is created, no score can go above 18. */
export const START_CAP = 18;
const pts = n => `${n} point${n === 1 ? "" : "s"}`;

/**
 * Attribute changes at creation: each score after its change, stopped at 18, and the points that went over
 * (only a bonus goes over; a score already above 18 keeps its value and the whole bonus is spare).
 */
export function capAtCreation(scores, deltas) {
  const after = { ...scores };
  const over = {};
  for (const [k, v] of Object.entries(deltas)) {
    let next = scores[k] + v;
    if (v > 0 && next > START_CAP) { over[k] = next - Math.max(scores[k], START_CAP); next = Math.max(scores[k], START_CAP); }
    after[k] = next;
  }
  return { after, over };
}

/** Where spare points go by default: the next best attribute still under 18 (ties in sheet order). */
export function overflowTarget(after, exclude = []) {
  return ABILITY_KEYS.filter(k => !exclude.includes(k) && after[k] < START_CAP).sort((a, b) => after[b] - after[a])[0] ?? null;
}

/**
 * "Moving the excess": the points an ancestry bonus would take past 18 go to another attribute the owner picks
 * (by default the next best one under 18), which also stops at 18. Changes `after` in place; returns what moved
 * ({ int: 2 }), one line per move, and the points nowhere could take.
 */
export async function placeOverflow(actor, after, over) {
  const moved = {};
  const lines = [];
  let lost = 0;
  for (const [from, total] of Object.entries(over)) {
    let left = total;
    while (left > 0) {
      const def = overflowTarget(after, [from]);
      if (!def) { lost += left; break; }
      const room = ABILITY_KEYS.filter(k => k !== from && after[k] < START_CAP);
      const options = room.map(k => {
        const put = Math.min(left, START_CAP - after[k]);
        return `<option value="${k}" ${k === def ? "selected" : ""}>${ARNEYAN.abilities[k]} ${after[k]} (to ${after[k] + put}${put < left ? `, room for ${put}` : ""})</option>`;
      }).join("");
      const pick = await DialogV2.wait({
        window: { title: `${actor.name}: no score above 18`, icon: "fa-solid fa-arrow-right-arrow-left" }, position: { width: 440 },
        content: `<p>Your ancestry bonus would take ${ARNEYAN.abilities[from]} past 18. When a character is created no score can go above 18, so put the ${pts(left)} that would be lost into another attribute instead. That attribute also stops at 18.</p>
          <div class="form-group"><label>Move ${pts(left)} to</label><select name="to">${options}</select></div>`,
        buttons: [{ action: "ok", label: "Move", default: true, callback: (ev, btn) => btn.form.elements.to.value }],
        rejectClose: false
      });
      // Closing the window puts them on the default rather than losing them.
      const to = room.includes(pick) ? pick : def;
      const put = Math.min(left, START_CAP - after[to]);
      after[to] += put;
      moved[to] = (moved[to] ?? 0) + put;
      lines.push(`${pts(put)} from ${ARNEYAN.abilityAbbr[from]} to ${ARNEYAN.abilityAbbr[to]}`);
      left -= put;
    }
  }
  return { moved, lines, lost };
}

/**
 * A Tiefling sees as its family's people do (HB v0.10.117): the family ancestry's vision, as a sense rule on the
 * Family feature (none for a family with no special vision).
 */
export async function familyVisionRules(family) {
  if (!family) return [];
  const idx = await game.packs.get(`${SYS}.ancestries`)?.getIndex({ fields: ["system.vision"] });
  const e = [...(idx ?? [])].find(x => ancestryNameMatches(x.name, family));
  const v = String(e?.system?.vision ?? "").trim();
  // Labelled as the ancestry's own vision, so it never counts twice with it for Doubling Up.
  return v ? [{ key: "sense", value: v, when: "", label: "Ancestry" }] : [];
}
/** "Nu'Dravi (Drow)" answers to itself, "Nu'Dravi" and "Drow"; "Deep Gnomes (Svirfneblin)" to "Deep Gnome" too. */
export function ancestryNameMatches(name, wanted) {
  const n = s => String(s ?? "").trim().toLowerCase().replace(/[’']/g, "'").replace(/s$/, "");
  const full = String(name ?? ""), m = /^(.*?)\s*\((.*)\)\s*$/.exec(full);
  return [full, m?.[1], m?.[2]].filter(Boolean).some(c => n(c) === n(wanted));
}

/** The ancestries compendium as picker entries: grouped by size, the attribute changes under each name. */
/** The Family feature's words. */
export const familyText = family => `Born into a ${family} family: you speak its language, its people treat you as one of their own once they look past the marks, and you see as they do.`;

async function ancestryEntries(filter = () => true) {
  const sizes = Object.keys(ARNEYAN.sizes);
  const rank = s => { const n = sizes.indexOf(s); return n < 0 ? 99 : n; };
  return (await packOptions("ancestries", filter, ["system.size", "system.attributes"]))
    .sort((a, b) => rank(a.system?.size) - rank(b.system?.size) || a.name.localeCompare(b.name))
    .map(e => ({ value: e.uuid, uuid: e.uuid, name: e.name, img: e.img, group: ARNEYAN.sizes[e.system?.size] ?? "Other", meta: e.system?.attributes ?? "" }));
}

/** The classes to choose from when making a character (the Classes compendium), with each one's Hit Die and key attribute. */
async function classEntries() {
  return (await packOptions("classes", () => true, ["system.hitDie", "system.keyAbility"]))
    .map(e => ({ value: e.uuid, uuid: e.uuid, name: e.name, img: e.img,
      meta: [e.system?.hitDie ? `Hit Die ${e.system.hitDie}` : "", (ARNEYAN.classKeys?.[e.name] ?? [e.system?.keyAbility]).map(k => ARNEYAN.abilities[k]).filter(Boolean).join(" / ")].filter(Boolean).join(" · ") }));
}

/**
 * Making a character without dragging anything (Kieran, 27 Oct 2026: "jump straight into picking a class, race and
 * everything else ... with the option to do it later"): its class from a list, then the same 1st-level steps as a
 * class dropped on the sheet (ancestry, Kit, Feats, skills, Starting Luck, starting gold). Later leaves it for now;
 * the sheet's Set up button (or dragging a class on) starts it again.
 * Returns the class item, "later", "has" (it has a class already) or null (closed).
 */
export function pickClass(actor) {
  // One class list per character at a time: Set up pressed while the scores window (which goes on to the list) is
  // open, or pressed twice, shares the list already coming rather than opening another.
  if (classPicks.has(actor?.id)) return classPicks.get(actor.id);
  const run = pickClassOnce(actor).finally(() => classPicks.delete(actor?.id));
  classPicks.set(actor?.id, run);
  return run;
}
const classPicks = new Map();
async function pickClassOnce(actor) {
  if (!actor?.isOwner || actor.type !== "character") return null;
  if (actor.items.some(i => i.type === "class")) return "has";
  const entries = await classEntries();
  if (!entries.length) return "later";
  const uuid = await pickFromList({
    title: `${actor.name}: class`, entries, takeLabel: "Choose class", laterLabel: "Later", width: 820, art: true,
    intro: `<p>Choose ${esc(actor.name)}'s class. Click one to read it. Its 1st-level choices follow: ${actor.items.some(i => i.type === "ancestry") ? "" : "ancestry, "}Kit, Feats, skills and Starting Luck, then starting money. <strong>Later</strong> stops here: <strong>Set up</strong> on the sheet starts again, or drag a class onto it.</p>`
  });
  if (uuid === null || uuid === "later") return uuid;
  // Chosen while the window was open: a class dropped on the sheet meanwhile has already started the setup.
  if (actor.items.some(i => i.type === "class")) return "has";
  const doc = await fromUuid(uuid);
  if (!doc) return "later";
  if (actor.items.some(i => i.type === "class")) return "has";
  const data = doc.toObject();
  delete data._id;
  data.folder = null;
  foundry.utils.setProperty(data, "_stats.compendiumSource", doc.uuid);
  // Added as a drop is: the class's own creation runs the 1st-level setup (documents.mjs, a first class).
  const [cls] = await actor.createEmbeddedDocuments("Item", [data]);
  return cls ?? "later";
}

/**
 * The sheet's Set up button: the ability scores first if they're still to do, then the class (and the steps after
 * it). Later on the scores stops there.
 */
export async function setUpCharacter(actor) {
  if (!actor?.isOwner || actor.type !== "character") return null;
  if (actor.items.some(i => i.type === "class")) return "has";
  const blank = ABILITY_KEYS.every(k => actor.system.abilities[k].value === 10);
  if (actor.getFlag?.(FLAG, "needsScores") && blank) {
    const done = await abilityScores(actor);
    if (done !== true) return "later";
  }
  return pickClass(actor);
}

/**
 * Pick an ancestry for a character that has none (the first class dropped on a blank sheet), then set it up.
 * Returns the ancestry, "later" (none picked, or none to pick), "skip" (Skip pressed, when `skip` is set) or null
 * (a window closed).
 */
export async function pickAncestry(actor, { step = "", entries = null, skip = false } = {}) {
  entries ??= await ancestryEntries();
  if (!entries.length) return "later";
  const uuid = await pickFromList({
    title: `${actor.name}: ancestry`, step, entries, takeLabel: "Choose ancestry", skipLabel: skip ? "Skip" : "", width: 720,
    intro: `<p>${esc(actor.name)} has no ancestry yet. Pick one first: its attribute changes count towards your starting Hit Points. Click one to read it.${skip ? " <strong>Choose later</strong> leaves a step empty; <strong>Skip</strong> stops choosing and goes on to starting gold." : ""}</p>`
  });
  if (uuid === null) return null;
  if (uuid === "later" || uuid === "skip") return uuid;
  const doc = await fromUuid(uuid);
  if (!doc) return "later";
  const data = doc.toObject();
  delete data._id;
  data.folder = null;
  foundry.utils.setProperty(data, "_stats.compendiumSource", doc.uuid);
  const [anc] = await actor.createEmbeddedDocuments("Item", [data], { arneyanSkipSetup: true });
  if (!anc) return "later";
  const done = await ancestrySetup(actor, anc, { step, skip });
  if (done === false) return null;
  if (done === "skip" && skip) return "skip";
  return anc;
}


/**
 * How many weapons an ancestry's weapon training leaves to the player: the Half-Elf's "plus one martial weapon of
 * choice", the Human's "any two martial weapons of choice". 0 when it names them all. Pure.
 */
export function traitWeaponPicks(text) {
  const m = String(text ?? "").replace(/<[^>]+>/g, " ").match(/\b(one|two|three|a|an)\s+(?:[a-z]+\s+)?weapons?\s+of\s+(?:your\s+)?choice\b/i);
  return m ? ({ one: 1, a: 1, an: 1, two: 2, three: 3 })[m[1].toLowerCase()] : 0;
}

/**
 * What an ancestry trait (or choice) brings to its feature beyond its text and rules (build_ancestry_choices.py POWERS):
 * uses (with what 1 Luck buys), buttons, its save and damage, and effects it puts on. "@choice" as a damage type is the
 * type the character's choice gives (a Dragonborn's draconic type, a Tiefling's bloodline). Pure, for tests.
 */
export function traitExtras(t, choice = null) {
  const out = {};
  // A weapon of the player's choice (Kieran's table, 6 Dec: a Half-Elf couldn't pick its martial weapon): the sheet asks.
  const picks = /^weapon training$/i.test(String(t.name ?? "")) ? traitWeaponPicks(t.text) : 0;
  if (picks) out.weaponChoice = { max: String(picks), value: [] };
  const type = v => (v === "@choice" ? (choice?.damageType ?? "") : v);
  if (t.uses) out.uses = { value: Number(t.uses.max) || 0, max: Number(t.uses.max) || 0, per: t.uses.per ?? "", formula: t.uses.formula ?? "", luck: Number(t.uses.luck) || 0 };
  if (t.activities?.length) out.activities = t.activities.map(a => ({ ...a, ...(a.damageType ? { damageType: type(a.damageType) } : {}) }));
  if (t.applies?.length) out.applies = foundry.utils.deepClone(t.applies);
  if (t.optionChoice?.options?.length) out.optionChoice = foundry.utils.deepClone(t.optionChoice);
  if (t.save) out.save = t.save;
  if (t.damage) out.damage = t.damage;
  if (t.damageType) out.damageType = type(t.damageType);
  return out;
}

/** A trait's natural attack as a weapon (an unarmed strike: subdual unless a feature says otherwise, Codex). */
export function naturalWeapon(w, anc) {
  return {
    name: w.name, type: "weapon", img: "systems/arneyan/assets/icons/action-fist.svg",
    system: { damage: w.damage, damageType: w.damageType || "bludgeoning", ability: "str", ranged: false, traits: "Subdual", equipped: true, slots: 0,
      description: `<p>${esc(w.name)} unarmed strike (${esc(anc.name)}): ${esc(w.damage)} + Strength modifier. Like any unarmed strike it deals subdual damage unless a feature says otherwise (Codex).</p>` },
    flags: { [FLAG]: { grantedBy: anc.id, source: `${anc.id}.${w.name}` } }
  };
}

/**
 * When an ancestry lands on a character: its subtype, bloodline, caste or lineage, a Human's two +1s, a Tiefling's
 * family, and its attribute changes (at creation, no score above 18). Its traits go on the sheet as ancestry
 * features, and the choice's own numbers (a bloodline's Resistance 5) apply as rules. The choice and the family are
 * picked from lists that show their text; the +1s and the scores box are a small form after.
 * Returns false when a window is closed and "skip" when Skip is pressed (nothing set up either way).
 */
export async function ancestrySetup(actor, anc, { step = "", replacing = false } = {}) {
  const s = anc.system;
  const baseName = anc.name.replace(/\s*\(.*\)$/, "");
  const opts = s.choice?.options ?? [];
  // Starting Scores: "the cap applies at any starting level". A character's first ancestry is part of making it, at
  // any level (attribute rewards from higher levels are effects on top, not in these scores). Swapping one ancestry
  // for another later is not, and neither is a character that has had one before.
  const firstAncestry = !replacing && !actor.flags?.[FLAG]?.hadAncestry;
  const atCreation = (actor.system.level ?? 0) <= 1 || firstAncestry;
  // Add the attribute changes by default at 1st level, or above it when the scores window set the scores; scores
  // typed in by hand for a higher-level character may already include them.
  const addByDefault = (actor.system.level ?? 0) <= 1 || (firstAncestry && !!actor.flags?.[FLAG]?.scoresRolled);
  const anyBonus = Object.keys(s.bonuses ?? {}).length || s.pickTwo || opts.some(o => Object.keys(o.bonuses ?? {}).length);
  const head = `<p><strong>${esc(anc.name)}</strong>${bonusText(s.bonuses) ? `: ${esc(bonusText(s.bonuses))}` : ""}.`;

  // The subtype, bloodline, caste or lineage, each with what it gives.
  let choice = null;
  if (opts.length) {
    const what = esc(s.choice.label.toLowerCase());
    const pick = await pickFromList({
      title: `${actor.name}: ${baseName} ${s.choice.label.toLowerCase()}`, step, width: 680, img: anc.img,
      intro: `${head} Choose your ${what}: click one to read what it gives.</p>`,
      entries: opts.map((o, i) => {
        const b = bonusText(o.bonuses);
        return { value: String(i), name: o.name, meta: b, group: s.choice.label,
          html: `<h3>${esc(o.name)}</h3>${b ? `<p class="arn-pick-meta">${esc(b)}</p>` : ""}<p>${esc(o.text)}</p>` };
      }),
      takeLabel: `Choose ${what}`, skipLabel: "Skip"
    });
    if (pick === null) return false;
    if (pick === "skip") return "skip";
    if (pick !== "later" && opts[Number(pick)]) choice = Number(pick);
  }

  // A Tiefling's family: another ancestry, with its description.
  let family = "";
  if (s.family) {
    const families = await ancestryEntries(e => e.name !== baseName);
    if (families.length) {
      const human = families.find(e => e.name === "Human");
      const pick = await pickFromList({
        title: `${actor.name}: family`, step, width: 720,
        intro: `${head} Which family were you born into? You speak its language. Click one to read about it.</p>`,
        entries: families.map(e => ({ ...e, value: e.name })), preselect: human ? "Human" : null,
        takeLabel: "Choose family", skipLabel: "Skip"
      });
      if (pick === null) return false;
      if (pick === "skip") return "skip";
      if (pick !== "later") family = pick;
    }
  }

  // The rest in a small form: a Human's two +1s and whether to add the attribute changes.
  const o = choice !== null ? opts[choice] : null;
  const attrOpts = ABILITY_KEYS.map(k => `<option value="${k}">${ARNEYAN.abilities[k]}</option>`).join("");
  const picked = [o && `${esc(s.choice.label)}: <strong>${esc(o.name)}</strong>${bonusText(o.bonuses) ? ` (${esc(bonusText(o.bonuses))})` : ""}`,
    family && `Family: <strong>${esc(family)}</strong>`].filter(Boolean);
  const content = `<div class="arn-anc-setup">
    ${head} Speed, size and vision are set; its traits go on the Features tab.</p>
    ${picked.length ? `<p>${picked.join("<br>")}</p>` : ""}
    ${s.pickTwo ? `<div class="form-group"><label>+1 to</label><select name="pick1">${attrOpts}</select></div>
      <div class="form-group"><label>and +1 to</label><select name="pick2">${attrOpts.replace('value="dex"', 'value="dex" selected')}</select></div>` : ""}
    ${anyBonus ? `<div class="form-group"><label>Add the attribute changes to the scores</label><input type="checkbox" name="scores" ${addByDefault ? "checked" : ""}></div>
      <p class="hint">${[addByDefault ? "" : "Leave this off if the scores already include them.", atCreation ? "When a character is created no score can go above 18. If a bonus would take a score past 18, you choose another attribute for the extra points (it also stops at 18)." : ""].filter(Boolean).join(" ")}</p>` : ""}
  </div>`;
  let res;
  for (;;) {
    res = await DialogV2.wait({
      window: { title: stepTitle(`${actor.name}: ${anc.name}`, step) }, position: { width: 460 }, content,
      buttons: [
        { action: "ok", label: "Apply", default: true, callback: (ev, btn) => {
          const f = btn.form.elements;
          return { picks: s.pickTwo ? [f.pick1.value, f.pick2.value] : [], scores: !!f.scores?.checked };
        } },
        { action: "skip", label: "Skip" }
      ],
      rejectClose: false
    });
    if (!res) return false;
    if (res === "skip") return "skip";
    if (!(s.pickTwo && res.scores && res.picks[0] === res.picks[1])) break;
    ui.notifications.warn("A Human's two +1s go to two different attributes: pick again.");
  }
  if (!actor.items.has(anc.id)) return;
  res = { ...res, picks: res.picks ?? [], choice, family };
  const short = o ? o.name.replace(/\s*\(.*\)$/, "") : "";
  const label = short ? `${baseName} (${short})` : baseName;

  // Traits and the choice, as ancestry features that go when the ancestry does.
  const grant = (name, text, rules = [], extra = {}) => ({
    name, type: "ability", img: anc.img,
    system: { description: `<p>${esc(text)}</p>`, kind: "ancestry", level: 1, className: label, rules, ...extra },
    flags: { [FLAG]: { grantedBy: anc.id, source: `${anc.id}.${name}` } }
  });
  const create = (s.traitList ?? []).filter(t => !(res.family && t.name === "Family")).map(t => grant(t.name, t.text, t.rules ?? [], traitExtras(t, o)));
  // A trait's natural attack (a Lizardfolk's Bite, a Minotaur's Horns) as a weapon on the sheet.
  for (const t of s.traitList ?? []) if (t.weapon) create.push(naturalWeapon(t.weapon, anc));
  // A choice that only counts while switched on (a Shifter's lineage while shifted) comes as a switch, with its uses.
  if (o) create.unshift(grant(`${s.choice.label}: ${o.name}`, o.text, (o.rules ?? []).map(r => ({ ...r, label: r.label || short })),
    { ...(o.toggle ? { toggle: true, active: false } : {}), ...traitExtras(o, o),
      // Its own pick (Beasthide's resisted type, books v0.10.38): asked when it arrives.
      ...(o.optionChoice ? { optionChoice: foundry.utils.deepClone(o.optionChoice) } : {}) }));
  if (res.family) create.unshift(grant(`Family: ${res.family}`, familyText(res.family), await familyVisionRules(res.family)));
  if (create.length) await actor.createEmbeddedDocuments("Item", create, { arneyanGrant: true });

  // Attribute changes.
  const deltas = {};
  const add = (k, v) => { if (k && v) deltas[k] = (deltas[k] ?? 0) + v; };
  if (res.scores) {
    for (const [k, v] of Object.entries(s.bonuses ?? {})) add(k, v);
    for (const [k, v] of Object.entries(o?.bonuses ?? {})) add(k, v);
    for (const k of res.picks) add(k, 1);
  }
  const scores = Object.fromEntries(ABILITY_KEYS.map(k => [k, actor._source.system.abilities[k].value]));
  let after = Object.fromEntries(Object.entries(deltas).map(([k, v]) => [k, scores[k] + v]));
  let moves = { moved: {}, lines: [], lost: 0 };
  if (atCreation) {
    const capped = capAtCreation(scores, deltas);
    if (Object.keys(capped.over).length) moves = await placeOverflow(actor, capped.after, capped.over);
    after = capped.after;
  }
  // What the ancestry added to each score, the moved points included, so removing the ancestry takes it all back.
  const applied = {};
  const upd = {};
  for (const k of ABILITY_KEYS) {
    if (!(k in deltas) && !(k in moves.moved)) continue;
    applied[k] = after[k] - scores[k];
    if (applied[k]) upd[`system.abilities.${k}.value`] = after[k];
  }
  if (!actor.flags?.[FLAG]?.hadAncestry) upd[`flags.${FLAG}.hadAncestry`] = true;
  if (Object.keys(upd).length) await actor.update(upd);
  await anc.update({ name: label, [`flags.${FLAG}.ancestry`]: { choice: o?.name ?? "", family: res.family, applied, moved: moves.moved } });
  // Its card (R-F67: one card listing what came): attributes, the choice, its traits, and the picks they ask for.
  await postAncestryCard(actor, anc, { title: `${actor.name}: ${label}`, scores: bonusText(applied),
    moved: moves.lines.length ? `${moves.lines.join(", ")} (no score above 18 at creation)` : "", choice: o ? [s.choice.label, o.name] : null, family: res.family || "",
    traits: traitNames((s.traitList ?? []).filter(t => !(res.family && t.name === "Family"))) }).catch(err => console.warn("Arneyan | ancestry card", err));
  if (moves.lost) ui.notifications.warn(`No score above 18 at creation, and every other attribute is already 18: ${pts(moves.lost)} lost.`, { permanent: true });
}
