/**
 * The Arneyan effects layer: a small rule engine in the spirit of PF2e's rule elements.
 *
 * Rules live on items (`system.rules`), on Active Effects (`flags.arneyan.rules`) and on
 * conditions (CONFIG.ARNEYAN.conditions). Everything is worked out during data preparation, so
 * it behaves the same on Foundry v13 and v14 and never relies on core change application.
 */
import { shownName } from "./names.mjs";
import { ARNEYAN } from "./config.mjs";
import { servantOf, lostToForsaken } from "./favour.mjs";
import { reapply } from "./counters.mjs";
import { combatFor, combatOnScene, isCombatantOf, stampRunOut } from "./fight.mjs";
import { durationData } from "./duration.mjs";
import { unset } from "./compat.mjs";
import { WEAPON_GROUPS } from "./data/weapon-groups.mjs";
import { conditionImg } from "./condart.mjs";

const SYS = "arneyan";
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const FUNCS = Object.assign(Object.create(null), { floor: Math.floor, ceil: Math.ceil, round: Math.round, min: Math.min, max: Math.max, abs: Math.abs });

/* -------------------------------------------- */
/*  Formulas                                    */
/* -------------------------------------------- */

function getPath(obj, path) {
  return path.split(".").reduce((o, k) => (o == null ? undefined : o[k]), obj);
}

/** A small numeric formula's value, or null if it isn't one (bad words, strings, a syntax error). */
export function tryNumber(value, data = {}) {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (value === null || value === undefined) return null;
  let expr = String(value).trim();
  if (!expr) return null;
  expr = expr.replace(/@([\w.]+)/g, (_, p) => {
    const v = getPath(data, p);
    return Number.isFinite(Number(v)) ? `(${Number(v)})` : "(0)";
  });
  // Only digits, operators, brackets, commas and the whitelisted functions.
  const words = expr.match(/[a-z_]+/gi) ?? [];
  if (words.some(w => !Object.hasOwn(FUNCS, w))) return null;
  if (/\.\s*[a-z_]/i.test(expr) || /[`'"\[\]{};=]/.test(expr)) return null; // no property access or strings
  if (!/^[\d\s+\-*/().,a-z_]*$/i.test(expr)) return null;
  try {
    const n = Function(...Object.keys(FUNCS), `"use strict"; return (${expr});`)(...Object.values(FUNCS));
    return Number.isFinite(n) ? n : null;
  } catch {
    return null;
  }
}

/** Evaluate a small numeric formula such as "floor(@level/4)" or "@cl". Returns 0 if it can't. */
export function evalNumber(value, data = {}) {
  return tryNumber(value, data) ?? 0;
}

/**
 * Uses worked out from a formula (system.uses.formula): a level table on @cl ("5:1, 9:2, 13:3": 1 from 5th, 2 from
 * 9th...) or a formula ("max(1, @dex.mod)", "3 + @wis.mod", "@cl"). Never throws: anything it can't read gives
 * `fallback` (the stored maximum). Never below 0, always a whole number.
 */
export function usesMax(formula, data = {}, fallback = 0) {
  try {
    const s = String(formula ?? "").trim();
    if (!s) return fallback;
    let n = null;
    if (/^\d+\s*:/.test(s)) {
      const lvl = Number(data.cl ?? data.level ?? 1) || 0;
      n = 0;
      for (const [, at, v] of s.matchAll(/(\d+)\s*:\s*(-?\d+)/g)) if (lvl >= Number(at)) n = Number(v);
    } else n = tryNumber(s, data);
    return n === null ? fallback : Math.max(0, Math.floor(n));
  } catch {
    return fallback;
  }
}

/** Damage-style values keep dice: "+1d6" stays as it is; "@cl" style terms are resolved. */
function evalTerm(value, data) {
  const s = String(value ?? "").trim();
  if (!s) return "";
  if (/\d*d\d/i.test(s)) return s.replace(/@([\w.]+)/g, (_, p) => String(Number(getPath(data, p)) || 0));
  const n = evalNumber(s, data);
  return n ? (n > 0 ? `+${n}` : `${n}`) : "";
}

/* -------------------------------------------- */
/*  Collecting rules                            */
/* -------------------------------------------- */

const GEAR = new Set(["weapon", "armour", "equipment"]);

/** Is an item's rule set switched on? Gear must be equipped; toggles must be on. */
export function itemRulesActive(item) {
  const s = item.system;
  // Options picked (Elemental Mastery's element, Eldritch Invocations) carry rules of their own.
  if (!s?.rules?.length && !optionPicks(s).length) return false;
  if (GEAR.has(item.type) && !s.equipped) return false;
  if (s.toggle && !s.active) return false;
  return true;
}

/** Status ids currently on the actor, read from its effects (works before core sets actor.statuses). */
/** Every effect that applies to an actor: its own, plus those transferred from its items. */
export function appliedEffects(actor) {
  try {
    if (typeof actor.allApplicableEffects === "function") return [...actor.allApplicableEffects()];
  } catch { /* fall back */ }
  return [...(actor.effects ?? [])];
}

export function statusesOf(actor, { also = true } = {}) {
  const out = new Set();
  for (const e of appliedEffects(actor)) {
    if (e.disabled) continue;
    for (const s of e.statuses ?? []) out.add(s);
  }
  // A condition that counts as another (Grappled counts as Restrained, HB 0.10.179).
  if (also) for (const s of [...out]) for (const a of ARNEYAN.conditions?.[s]?.also ?? []) out.add(a);
  return out;
}

/**
 * An item's rules with its attribute choice applied: Will of Iron's `ability.wis` counts for Intelligence when the
 * player picked Intelligence. Never throws; anything odd leaves the rules as they are.
 */
export function chosenRules(sys, cl = null) {
  // The picked attribute first, then the 18 cap's move (a move to one of the item's own options still counts), then
  // the rules of the options picked (Elemental Mastery's element, Eldritch Invocations).
  return [...movedRules(sys, pickedRules(sys)), ...optionRules(sys, cl)];
}

/** How many options an item's choice allows at this class level (all of them when the level isn't known). */
export function optionPickMax(sys, cl = null) {
  const max = String(sys?.optionChoice?.max ?? "").trim();
  if (!max) return (sys?.optionChoice?.options?.length ?? 0) ? 1 : 0;
  // `extra`: picks a feature adds on top (the Sculptor's and Blade's Pact pick, set when the item is prepared).
  return cl === null ? Infinity : usesMax(max, { cl, level: cl }, 1) + (Number(sys?.optionChoice?.extra) || 0);
}
/** The options picked that count (in order, up to the number allowed at this level). */
export function optionPicks(sys, cl = null) {
  const names = new Set((sys?.optionChoice?.options ?? []).map(o => o?.name));
  const picked = [...new Set((sys?.optionChoice?.value ?? []).filter(v => names.has(v)))];
  return picked.slice(0, optionPickMax(sys, cl));
}
function optionRules(sys, cl) {
  try {
    const opts = sys?.optionChoice?.options ?? [];
    if (!opts.length) return [];
    const picks = optionPicks(sys, cl);
    return picks.flatMap(name => (opts.find(o => o?.name === name)?.rules ?? []).map(r => ({ ...r, label: r.label || name })));
  } catch {
    return [];
  }
}

function pickedRules(sys) {
  const rules = sys?.rules ?? [];
  try {
    const opts = (sys?.abilityChoice?.options ?? []).filter(o => Object.hasOwn(ARNEYAN.abilities, o));
    if (!opts.length) return rules;
    // Several options and none picked yet: no attribute bonus until the player chooses (never a silent default).
    const pick = opts.includes(sys.abilityChoice.value) ? sys.abilityChoice.value : opts.length === 1 ? opts[0] : null;
    return rules.flatMap(r => {
      const m = /^ability\.(\w+)$/.exec(String(r?.key ?? "").trim());
      if (!m || !opts.includes(m[1])) return [r];
      return pick ? [{ ...r, key: `ability.${pick}` }] : [];
    });
  } catch {
    return rules;
  }
}

/**
 * A creation feat whose attribute bonus would have taken a score past 18 (Codex v0.10.0): its unconditional
 * positive, unconditional `ability.*` bonus counts for the attribute it was moved to (abilityChoice.moved).
 */
function movedRules(sys, rules) {
  const to = sys?.abilityChoice?.moved;
  if (!to || !Object.hasOwn(ARNEYAN.abilities, to)) return rules;
  // Only the bonus itself moves (a positive, unconditional one), and only the first: a penalty stays where it is.
  let done = false;
  return rules.map(r => {
    if (done || !/^ability\.\w+$/.test(String(r?.key ?? "").trim()) || r.when || !(Number(r.value) > 0)) return r;
    done = true;
    return { ...r, key: `ability.${to}` };
  });
}

/* -------------------------------------------- */
/*  Rules for some weapons only                 */
/* -------------------------------------------- */

/**
 * A weapon name reduced to what identifies the weapon, so a "+1 Longsword", "Long Sword" and the Catalogue's "Sword,
 * Long" are all one weapon: no magic bonus, nothing in brackets ("Greatsword (specialised)"), the Catalogue's "Kind,
 * Variety" read the other way round, then letters only.
 */
export function weaponKey(name) {
  let s = String(name ?? "").toLowerCase().replace(/\([^)]*\)/g, " ").replace(/[+-]\s*\d+\b/g, " ");
  const parts = s.split(",").map(x => x.trim()).filter(Boolean);
  if (parts.length === 2) s = `${parts[1]} ${parts[0]}`;
  return s.replace(/[^a-z]/g, "");
}

/** The names a weapon answers to: its own, its name before any renaming, the compendium entry it came from, and the
 * weapon it is made from (a Named Unique: Wyrmsbane is a long sword). */
function weaponKeys(item) {
  const names = [item?.name, item?._source?.name, item?.flags?.arneyan?.baseWeapon];
  try {
    const uuid = item?._stats?.compendiumSource ?? item?.flags?.core?.sourceId;
    // A synchronous lookup only: the compendium index has the name without loading the entry.
    if (typeof uuid === "string" && uuid.startsWith("Compendium.") && typeof globalThis.fromUuidSync === "function") names.push(globalThis.fromUuidSync(uuid, { strict: false })?.name);
  } catch { /* no source to read: its own names do */ }
  return [...new Set(names.map(weaponKey).filter(Boolean))];
}

/**
 * Is this weapon being used two-handed? The Two-handed trait (the Catalogue's † melee weapons carry it) says so and
 * One-handed says not; a Versatile weapon is two-handed when its two-handed die is in the roll (`include` has
 * "versatile"). Copies on sheets from before the trait existed: a two-slot melee weapon that isn't Versatile or Light,
 * which is how the Catalogue marks its two-handed weapons. A Trident is one-handed (Kieran, 20 Oct), even on an older copy.
 */
export function isTwoHanded(item, { include = [] } = {}) {
  if (item?.type !== "weapon") return false;
  const traits = String(item.system?.traits ?? "");
  // A Lance: two-handed on foot, one-handed while its Mounted switch is on.
  if (item.system?.toggle && item.system?.active && /^mounted$/i.test(String(item.system?.modeLabel ?? "").trim())) return false;
  if (/\btwo[- ]handed\b/i.test(traits)) return true;
  if (/\bone[- ]handed\b/i.test(traits)) return false;
  if (/\bversatile\b/i.test(traits)) return include.includes("versatile");
  if (weaponKeys(item).includes("trident")) return false;
  // Power Attack asked for on its damage card ("held in two hands"): the player says so (powerattack.mjs).
  if (/\bheavy\b/i.test(traits) && !item.system?.ranged && include.some(k => /^power-attack\b/.test(k))) return true;
  return !item.system?.ranged && Number(item.system?.slots) >= 2 && !/\blight\b/i.test(traits);
}

/** Does a rule scoped to some weapons (`weapon`: "two-handed", "chosen" or "unarmed") count for this weapon? */
/** "Label: text", unless the text already starts with its label. */
const labelled = (label, text) => {
  const t = String(text ?? "").trim(), l = String(label ?? "").trim();
  return !l || t.toLowerCase().startsWith(`${l.toLowerCase()}:`) ? t : `${l}: ${t}`;
};

/** A rule's weapon scope without its ":remind" ("bow:remind": only a reminder, and only with a bow). */
export const weaponScope = rule => String(rule?.weapon ?? "").trim().toLowerCase().replace(/:remind$/, "");

/** A scoped rule that stays a reminder even with the weapon it's for (Running Shot: a bow, after moving 10ft). */
export const remindOnly = rule => /:remind$/i.test(String(rule?.weapon ?? "").trim());

export function weaponMatches(rule, item, opts = {}) {
  if (item?.type !== "weapon") return false;
  const scope = weaponScope(rule);
  // Bows (the Archer's Bow Mastery, Running Shot): short, long and composite bows, never a crossbow.
  if (scope === "bow") {
    const names = [item._source?.name, item.name, item.flags?.arneyan?.baseWeapon].map(n => String(n ?? ""));
    if (names.some(n => /\bbows?\b|\b(?:long|short|war)bows?\b/i.test(n))) return true;
    // The Arbalester kit (HB v0.10.72): every Archer feature that names a bow works with a crossbow.
    return names.some(n => /crossbow/i.test(n)) && [...(item.actor?.items ?? item.parent?.items ?? [])].some(i => i.type === "kit" && /^arbalester\b/i.test(i.name ?? ""));
  }
  if (scope === "two-handed") return isTwoHanded(item, opts);
  // Firearms (the Gunslinger's Deadly Shot, HB 0.10.106): what combat.mjs's firearmOf reads as one.
  if (scope === "firearm") return firearmForGunslinger(item);
  // Unarmed strikes (the Monk's Iron Fists, books v0.10.41): Unarmed Strike, or the Catalogue's Fist (the pregens carry it).
  if (scope === "unarmed") return /^(unarmed strike|fist)$/i.test(item._source?.name ?? item.name ?? "");
  // One weapon itself (an Artificer's infusion on it, QoL Batch C): "item:<its id>" (ids are case-sensitive).
  if (scope.startsWith("item:")) return item.id === String(rule.weapon).trim().replace(/:remind$/i, "").slice(5);
  if (scope === "chosen") {
    const want = new Set((rule.names ?? []).map(weaponKey).filter(Boolean));
    return want.size > 0 && weaponKeys(item).some(k => want.has(k));
  }
  // A weapon group (the Fighter's Weapon Specialisation, HB v0.10.70): "group:hew".
  if (scope.startsWith("group:")) return weaponGroup(item) === scope.slice(6).trim();
  return false;
}

/** A firearm: a weapon whose text names a misfire ("misfire on 1-2") or a silent mechanism, or a set misfire flag (combat.mjs firearmOf). */
export function isFirearm(item) {
  if (item?.type !== "weapon") return false;
  const s = item.system ?? {};
  const text = `${s.description ?? ""} ${s.traits ?? ""}`.replace(/<[^>]+>/g, " ");
  return /misfire\s+on\s+(never|\d+)/i.test(text) || /silent mechanism/i.test(text) || item.flags?.arneyan?.misfire !== undefined;
}

/**
 * A firearm as a Gunslinger feature counts one: a firearm, or with the Mechanist kit a repeating crossbow (HB: "every
 * Gunslinger feature that works with a firearm also works with a repeating crossbow").
 */
export function firearmForGunslinger(item) {
  if (isFirearm(item)) return true;
  if (item?.type !== "weapon") return false;
  const names = [item._source?.name, item.name, item.flags?.arneyan?.baseWeapon].map(n => String(n ?? ""));
  return names.some(n => /\brepeating\b/i.test(n) && /crossbow/i.test(n)) && [...(item.actor?.items ?? item.parent?.items ?? [])].some(i => i.type === "kit" && /^mechanist\b/i.test(i.name ?? ""));
}

/**
 * A weapon's group, lower case ("hew", "pinning fire"), or "" for none: its own Group field, else the Catalogue's
 * group for the weapon it is (a copy made before groups existed, a magic or renamed one, a Named Unique's base weapon).
 */
export function weaponGroup(item) {
  if (item?.type !== "weapon") return "";
  const own = String(item.system?.group ?? "").trim().toLowerCase();
  if (own) return own;
  for (const k of weaponKeys(item)) if (WEAPON_GROUPS[k]) return WEAPON_GROUPS[k];
  return "";
}

/** The weapon groups (option names, "Bind") of weapons picked by name ("Sword, Long"): the first one's, if any. */
export function groupsOfWeapons(weapons = [], names = new Set()) {
  const byLower = new Map([...names].map(n => [String(n).toLowerCase(), n]));
  for (const w of weapons ?? []) {
    const g = WEAPON_GROUPS[weaponKey(w)];
    if (g && byLower.has(g)) return [byLower.get(g)];
  }
  return [];
}

/** How many weapons an item's weapon pick allows at this class level (0: it has none). */
export function weaponPickMax(sys, cl = 1) {
  const max = String(sys?.weaponChoice?.max ?? "").trim();
  return max ? usesMax(max, { cl, level: cl }, 1) : 0;
}

/** The weapons picked on an item that count at this class level (a second pick only from 13th, for instance). */
export function weaponPicks(sys, cl = 1) {
  const n = weaponPickMax(sys, cl);
  if (!n) return [];
  return [...new Set((sys.weaponChoice.value ?? []).map(v => String(v ?? "").trim()).filter(Boolean))].slice(0, n);
}

/** The class level an item's rules work with on an actor (as collectRules works it out). */
export function featureLevel(actor, item) {
  const name = String(item?.system?.className ?? "").toLowerCase();
  const cls = name ? (actor?.items ?? []).find(i => i.type === "class" && i.name.toLowerCase().startsWith(name)) : null;
  return cls?.system?.levels ?? actor?.system?.level ?? 1;
}

/**
 * The weapon's own damage dice, each die showing `n` or less rolled again once (Foundry's r<=n): "2d6" reads
 * "2d6r<=2", an exploding "2d6x" reads "2d6r<=2x". A die that already rerolls is left as it is.
 */
export function rerollDice(formula, n) {
  const k = Math.floor(Number(n));
  if (!(k >= 1)) return formula;
  return String(formula ?? "").replace(/(\d*d\d+)([a-z][a-z0-9<>=]*)?/gi, (m, dice, mods = "") => (/r/i.test(mods) ? m : `${dice}r<=${k}${mods}`));
}

/** The damage card's line for a reroll: "Crushing Blow: 1s and 2s on the weapon's damage dice rerolled once". */
export function rerollNote(labels, n) {
  const which = n <= 1 ? "1s" : n === 2 ? "1s and 2s" : `1s to ${n}s`;
  return `${labels.join(", ") || "Reroll"}: ${which} on the weapon's damage dice rerolled once`;
}

/** What a rule's weapon scope reads as on the sheet: "with two-handed weapons", "with Greatsword". */
export function scopeText(rule) {
  const scope = String(rule?.weapon ?? "").trim();
  if (scope === "two-handed") return "with two-handed weapons";
  if (scope === "chosen") return rule.names?.length ? `with ${rule.names.join(" or ")}` : "with the picked weapon (none picked yet)";
  if (scope === "firearm") return "with firearms";
  if (scope.startsWith("group:")) return `with ${ARNEYAN.weaponGroups[scope.slice(6).trim()] ?? scope.slice(6)} weapons`;
  return scope ? `with ${scope} weapons` : "";
}

/**
 * Every active rule on an actor, with its source.
 * @returns {{key:string, value:any, when:string, label:string, source:string, data:object}[]}
 */
/**
 * Does a rule's gate let it count? `during`: the name of a switch (toggle) of the creature's that must be on ("Rage").
 * `armour`: the body armour it may wear, a comma list of "none", "light", "medium", "heavy" (a shield doesn't count).
 * A rule with neither always counts. Pure; never throws.
 */
export function ruleGateOpen(actor, r) {
  if (!r?.during && !r?.armour) return true;
  try {
    const items = [...(actor?.items ?? [])];
    const during = String(r?.during ?? "").trim().toLowerCase();
    if (during && !items.some(i => i.system?.toggle && i.system.active && String(i.name).trim().toLowerCase() === during)) return false;
    const armour = String(r?.armour ?? "").trim().toLowerCase();
    if (armour) {
      const allowed = armour.split(/\s*,\s*/);
      const body = items.filter(i => i.type === "armour" && i.system?.equipped && i.system.category !== "shield")
        .sort((a, b) => (Number(b.system.ac) || 0) - (Number(a.system.ac) || 0))[0];
      const cat = body ? String(body.system.category || "light") : "none";
      if (!allowed.includes(cat)) return false;
    }
    return true;
  } catch { return true; }
}

export function collectRules(actor, baseData = {}) {
  const out = [];
  const push = (rules, label, extra = {}, picks = []) => {
    const lvl = extra.cl ?? baseData.cl ?? baseData.level ?? 1;
    for (const r of rules ?? []) {
      if (!r?.key) continue;
      // Only while a switch of the creature's is on ("Rage": Savage Stride's speed), or in some armour ("none, light":
      // Thick Hide). Pure reads of the actor's items: never throws.
      if (!ruleGateOpen(actor, r)) continue;
      // A value or text that steps up with level (Sneak Attack's dice, Iron Body's save bonus) at this class level;
      // a whole level table that gives nothing yet (Iron Mind before 9th) is left out.
      // A table in braces that starts above this level (Aura of Courage's allies, from 6th) is left out too.
      if (isLevelTable(r.value) && levelText(r.value, lvl) === "0") continue;
      if (tableNotYet(r.value, lvl)) continue;
      const value = levelText(r.value, lvl);
      const rule = { key: String(r.key).trim(), value, when: levelText(r.when ?? "", lvl), label: r.label || label, data: { ...baseData, ...extra } };
      // Scoped to some weapons (Crushing Blow's two-handed, Weapon Specialisation's picked weapon): ModSet keeps it
      // apart, for the rolls with a weapon that fits.
      const weapon = String(r.weapon ?? "").trim();
      if (weapon) {
        rule.weapon = weapon;
        if (weapon === "chosen") {
          rule.names = picks;
          // Picked already: the reminder on other weapons' cards names it.
          if (picks.length && rule.when) rule.when = `${rule.when} (${picks.join(", ")})`;
        }
      }
      out.push(rule);
    }
  };
  // Items: feats, abilities, ancestry, equipped gear, switched-on toggles.
  // A Forsaken servant loses every class ability their god grants (books v0.10.19, Divine Favour).
  let forsaken = null;
  try { forsaken = actor.type === "character" && actor.system?.details?.favour === "forsaken" ? servantOf(actor.items ?? []) : null; } catch { forsaken = null; }
  // HB 0.10.95 (R-S15): AC and save bonuses from items other than armour and shields don't stack: only the best of
  // each counts. Ioun Stones are the exception. (Plain "ac" and "save" rules on gear; a "when" stays a reminder.)
  const itemBest = new Map();
  for (const item of actor.items ?? []) {
    if (!itemRulesActive(item)) continue;
    if (forsaken && lostToForsaken(item, forsaken)) continue;
    const cn = String(item.system.className ?? "").toLowerCase();
    const classNamed = n => actor.items.find(i => i.type === "class" && i.name.toLowerCase().startsWith(n));
    // A kit's feature carries the kit's name: its level is the kit's class level.
    const kit = cn ? actor.items.find(i => i.type === "kit" && i.name.toLowerCase() === cn) : null;
    const cls = cn ? (classNamed(cn) ?? (kit?.system?.className ? classNamed(String(kit.system.className).toLowerCase()) : null)) : null;
    const cl = cls?.system.levels ?? baseData.level ?? 1;
    let rules = chosenRules(item.system, cl);
    // A kit that swaps the class's casting attribute "for everything it does in this class" (HB 0.10.110, the
    // Glamourwright): the class's own bonus to that attribute (the 15th-level Intelligence Bonus) goes to the new one.
    const own = cls?.system?.castingAbility || "";
    const swap = own && item.type === "ability" ? [...(actor.items ?? [])].find(i => i.type === "kit" && i.system?.castingAbility && i.system.castingAbility !== own
      && cls.name.toLowerCase().startsWith(String(i.system.className ?? "").toLowerCase()) && String(i.system.className ?? "")) : null;
    if (swap) rules = (rules ?? []).map(r => String(r?.key ?? "").trim() === `ability.${own}` ? { ...r, key: `ability.${swap.system.castingAbility}` } : r);
    if (item.type === "equipment" && !/^Ioun Stone/i.test(item.name ?? "")) {
      // Bonuses only: a penalty (a cursed item's -1 AC) still counts.
      const capped = r => ["ac", "save"].includes(String(r?.key ?? "").trim()) && !String(r?.when ?? "").trim() && Number(r?.value) > 0;
      for (const r of (rules ?? []).filter(capped)) {
        const k = String(r.key).trim(), best = itemBest.get(k);
        if (!best || Number(r.value) > Number(best.rule.value)) itemBest.set(k, { rule: r, label: item.name, cl });
      }
      rules = (rules ?? []).filter(r => !capped(r));
    }
    // A class or kit feature (the 15th-level Strength Bonus and the like): its attribute bonus is a class reward, which
    // The Mortal Limit lets past 20 (to 22).
    push(rules, item.name, { cl, kind: item.type, ...(item.type === "ability" && cls && item.system?.kind !== "ancestry" ? { classFeature: true } : {}) }, weaponPicks(item.system, cl));
  }
  for (const { rule, label, cl } of itemBest.values()) push([rule], label, { cl });
  // Active Effects on the actor (spells, abilities and conditions applied to it).
  const conditionsDone = new Set();
  for (const e of appliedEffects(actor)) {
    if (e.disabled || e.isSuppressed) continue;
    const flags = e.flags?.[SYS] ?? {};
    push(flags.rules, e.name, { cl: flags.cl ?? baseData.level ?? 1 });
    for (const id of [...(e.statuses ?? [])].flatMap(id => [id, ...(ARNEYAN.conditions[id]?.also ?? [])])) {
      const c = ARNEYAN.conditions[id];
      if (!c || conditionsDone.has(id)) continue; // the same condition never stacks
      conditionsDone.add(id);
      push(c.rules, c.name);
    }
  }
  // Exhaustion track.
  const ex = actor.system?.attributes?.exhaustion ?? 0;
  // A solo ignores Exhaustion's Max HP loss (M&T v0.10.41, Solos and control): one run as a solo (v0.10.75, R-F33).
  const det = actor.system?.details ?? {};
  const solo = actor.type === "npc" && !!det.isSolo && (!!det.runSolo || det.levelText === "Mythic");
  for (let i = 1; i <= ex; i++) push(solo ? ARNEYAN.exhaustionRules[i].filter(r => r.key !== "hp.mult") : ARNEYAN.exhaustionRules[i], `Exhaustion ${i}`);
  return out;
}

/* -------------------------------------------- */
/*  The modifier set                            */
/* -------------------------------------------- */

const NOTE_GROUP = key => {
  if (key.startsWith("note.")) return key.slice(5);
  const k = key.replace(/^(adv|fail)\./, "");
  if (k.startsWith("attack")) return "attack";
  if (k.startsWith("damage") || k.endsWith("damage")) return "damage";
  if (k.startsWith("save")) return "save";
  if (k.startsWith("skill")) return "skill";
  if (k.startsWith("check")) return "check";
  if (k.startsWith("spell") || k.startsWith("slots")) return "spell";
  if (k === "init") return "init";
  if (k === "luck") return "luck";
  if (k === "concentration") return "save";
  return "other";
};

/** Dice whose count is worked out ("+(min(3,floor(10/5)))d6", Steady Shot's) read as the number of dice ("+2d6"). */
function diceCounts(term) {
  let out = String(term ?? ""), guard = 0;
  for (let i = out.search(/\)d\d/); i >= 0 && guard++ < 10; i = out.search(/\)d\d/)) {
    let depth = 0, j = i;
    for (; j >= 0; j--) { if (out[j] === ")") depth++; else if (out[j] === "(" && --depth === 0) break; }
    if (j < 0) break;
    const n = Math.max(0, Math.floor(evalNumber(out.slice(j + 1, i), {})));
    out = out.slice(0, j) + n + out.slice(i + 1);
  }
  return out;
}

function describe(rule, n) {
  if (rule.key.startsWith("adv.")) return rule.value > 0 || n > 0 ? "Advantage" : "Disadvantage";
  if (rule.key.startsWith("note.")) return String(rule.value);
  if (typeof n === "number") return n >= 0 ? `+${n}` : `${n}`;
  return String(rule.value);
}

export class ModSet {
  constructor(rules = []) {
    this.rules = rules;
    this.numbers = new Map();   // key -> [{label, value}]
    this.terms = new Map();     // key -> [{label, value:string}] dice terms for damage
    this.flags = new Map();     // key -> [{label, value}] multipliers, limits, adv
    this.traits = { resist: [], immune: [], vuln: [], sense: [] };
    this.notes = new Map();     // group -> [text]
    this.situational = [];      // {label, text, group}
    this.scoped = [];           // {rule, note}: rules for some weapons only (forWeapon)
    for (const r of rules) {
      try { this.#add(r); } catch (err) { console.warn(`Arneyan | Skipped a bad rule from ${r?.label}`, r, err); }
    }
  }

  /** Add a rule after the fact (the sheet's own, such as being over the inventory limit). */
  add(rule) {
    this.rules.push(rule);
    try { this.#add(rule); } catch (err) { console.warn("Arneyan | Skipped a bad rule", rule, err); }
  }

  #push(map, key, entry) {
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(entry);
  }

  #add(r) {
    const key = r.key;
    // A rule for some weapons only: kept for the rolls with a weapon that fits (forWeapon), never applied to all.
    const scoped = String(r.weapon ?? "").trim() ? { rule: r, note: "" } : null;
    if (scoped) this.scoped.push(scoped);
    if (r.when) {
      // A resistance, immunity, weakness or sense only some of the time names what it is ("Resistance slashing 3").
      const TRAIT_WORD = { resist: "Resistance", immune: "Immune", vuln: "Vulnerable", sense: "Sense" };
      // Damage in dice (Blessed Weapon's +1d6 vs evil) reads as its dice, not as a number ("+0").
      const dice = (/damage$/.test(key) || key.startsWith("damage")) && key !== "damage.reroll" ? evalTerm(r.value, r.data) : "";
      const shown = diceCounts(dice);
      const amount = /d\d/i.test(shown) ? (/^[+-]/.test(shown) ? shown : `+${shown}`) : describe(r, evalNumber(r.value, r.data));
      const what = Object.hasOwn(TRAIT_WORD, key) ? `${TRAIT_WORD[key]} ${String(r.value ?? "").replace(/^condition:/, "")}`
        : `${amount} ${r.key.startsWith("adv.") || r.key.startsWith("note.") ? "" : `(${r.key})`}`;
      const text = `${r.label}: ${what} ${r.when}`.replace(/\s+/g, " ").trim();
      const group = NOTE_GROUP(key);
      this.situational.push({ label: r.label, text, group });
      this.#push(this.notes, group, text);
      // With the weapon it's for, the rule applies instead, and this reminder leaves that card.
      if (scoped) scoped.note = text;
      return;
    }
    if (scoped) return;
    // A note that is nothing at this level (a level table's empty step, "{1:, 17:...}") isn't shown.
    if (key.startsWith("note.")) return String(r.value ?? "").trim() ? this.#push(this.notes, key.slice(5), labelled(r.label, r.value)) : undefined;
    // Dice that replace a weapon's own (the Monk's unarmed strike: 1d4 at 1st up to 1d10): the biggest wins.
    if (key.endsWith(".dice")) {
      const v = String(r.value ?? "").trim();
      if (/^\d*d\d+$/i.test(v)) this.#push(this.flags, key, { label: r.label, value: v });
      return;
    }
    // Weapon damage dice rerolled at or below the value (Crushing Blow): a flag, not a damage term.
    if (key === "damage.reroll" || key === "heal.reroll") return this.#push(this.flags, key, { label: r.label, value: evalNumber(r.value, r.data) });
    if (Object.hasOwn(this.traits, key)) {
      for (const v of String(r.value ?? "").split(",").map(x => x.trim().toLowerCase()).filter(Boolean)) {
        // Doubling Up counts a character's own features (class, kit, ancestry and feat), not gear or spells on it.
        this.traits[key].push({ value: v, label: r.label, feature: FEATURE_KINDS.has(r.data?.kind) });
      }
      return;
    }
    if (/damage$/.test(key) || key.startsWith("damage")) {
      const t = evalTerm(r.value, r.data);
      if (t) this.#push(this.terms, key, { label: r.label, value: t });
      return;
    }
    if (key.startsWith("adv.") || key.startsWith("fail.") || key.startsWith("no.") || key.endsWith(".mult") || key.startsWith("crit.against")) {
      return this.#push(this.flags, key, { label: r.label, value: evalNumber(r.value, r.data), ...(FEATURE_KINDS.has(r.data?.kind) ? { feature: true } : {}) });
    }
    const n = evalNumber(r.value, r.data);
    if (n) this.#push(this.numbers, key, { label: r.label, value: n, ...(r.data?.classFeature && key.startsWith("ability.") ? { classReward: true } : {}) });
  }

  /** Sum of numeric rules for any of the keys. */
  sum(...keys) {
    return keys.flat().reduce((t, k) => t + (this.numbers.get(k) ?? []).reduce((a, e) => a + e.value, 0), 0);
  }

  /** Breakdown parts {label, value} for any of the keys. */
  parts(...keys) {
    return keys.flat().flatMap(k => this.numbers.get(k) ?? []);
  }

  /** Extra damage terms joined as a formula fragment, e.g. "+1d6 +2". */
  damage(...keys) {
    return keys.flat().flatMap(k => this.terms.get(k) ?? []);
  }

  /** Is any flag with these keys set (value not 0)? */
  has(...keys) {
    return keys.flat().some(k => (this.flags.get(k) ?? []).some(e => e.value));
  }

  /** All multipliers for a key multiplied together (1 if none): Haste x2 and Exhaustion x0.5 cancel out. */
  mult(key) {
    const list = this.flags.get(key) ?? [];
    return list.reduce((t, e) => t * e.value, 1);
  }

  /** Highest value among the keys (for "set to" style rules like ac.base), or null. */
  best(key) {
    const list = this.numbers.get(key) ?? [];
    return list.length ? Math.max(...list.map(e => e.value)) : null;
  }

  /** The biggest dice among rules with this key ("1d10" beats "1d8"; "2d6" beats "1d10"), and who gives them, or null. */
  dice(key) {
    const avg = d => { const m = String(d).match(/^(\d*)d(\d+)$/i); return m ? (Number(m[1]) || 1) * (Number(m[2]) + 1) / 2 : 0; };
    const list = (this.flags.get(key) ?? []).filter(e => avg(e.value) > 0);
    if (!list.length) return null;
    return list.reduce((a, b) => (avg(b.value) > avg(a.value) ? b : a));
  }

  /** Lowest value among the keys (crit range), or null. */
  lowest(key) {
    const list = this.numbers.get(key) ?? [];
    return list.length ? Math.min(...list.map(e => e.value)) : null;
  }

  /** Advantage sources for these keys as [+1, -1] style values plus who gave them. */
  adv(...keys) {
    return this.advExcept(null, ...keys);
  }

  /** As adv, leaving out the sources named in `skip` (a Set of labels). A value of -2 or less stays -2: a Disadvantage
   *  nothing offsets (a chosen one, books v0.10.56, K89: Shield Blow, Called Shot). */
  advExcept(skip, ...keys) {
    const list = keys.flat().flatMap(k => this.flags.get(k) ?? []).filter(e => e.value && !skip?.has(e.label));
    return {
      values: list.map(e => (e.value <= -2 ? -2 : Math.sign(e.value))),
      adv: list.filter(e => e.value > 0).map(e => e.label),
      feat: list.filter(e => e.value > 0 && e.feature).map(e => e.label),
      dis: list.filter(e => e.value < 0).map(e => e.label)
    };
  }

  /** Who imposes a flag. */
  sources(...keys) {
    return keys.flat().flatMap(k => (this.flags.get(k) ?? []).filter(e => e.value).map(e => e.label));
  }

  /** Reminder notes for these roll groups. */
  notesFor(...groups) {
    return [...new Set(groups.flat().flatMap(g => this.notes.get(g) ?? []))];
  }

  /**
   * The rules scoped to weapons that count for this one, as their own ModSet (`mods`), and the reminders they leave
   * behind on its cards (`drop`). `include`: the damage card's extras in the roll ("versatile": wielded two-handed).
   */
  forWeapon(item, { include = [] } = {}) {
    const hit = [], drop = new Set();
    for (const s of this.scoped) {
      const fits = weaponMatches(s.rule, item, { include });
      if (fits && remindOnly(s.rule)) continue;           // with its weapon: the reminder stays (Running Shot)
      if (fits) { hit.push(s); if (s.note) drop.add(s.note); continue; }
      // Not for this weapon: its reminder leaves this card too (Bow Mastery on an axe), unless the weapon isn't
      // picked yet (Weapon Master before the choice), so the player still sees it.
      const unpicked = weaponScope(s.rule) === "chosen" && !(s.rule.names ?? []).length;
      if (s.note && !unpicked) drop.add(s.note);
    }
    return { mods: new ModSet(hit.map(s => ({ ...s.rule, when: "", weapon: "" }))), drop };
  }

  /** Damage dice rerolled at or below this (the highest `damage.reroll`), and who gives it. */
  reroll(key = "damage.reroll") {
    const list = (this.flags.get(key) ?? []).filter(e => e.value >= 1);
    return { value: list.length ? Math.max(...list.map(e => Math.floor(e.value))) : 0, labels: [...new Set(list.map(e => e.label))] };
  }
}

/**
 * Doubling Up (the Codex, HB v0.10.103): when two of your features give you the same thing, the second still counts.
 * Resistances to the same type from two features add up, to 15 at most; a halving resistance stays as it is, and one
 * typed on the sheet is kept beside them (not added). `list`: [{ value: "fire 5", label }].
 */
const FEATURE_KINDS = new Set(["ability", "feat", "ancestry", "kit", "class"]);
export function doubledResists(list) {
  const flat = new Map(), out = [];
  for (const t of list ?? []) {
    const v = String(t?.value ?? "").trim().toLowerCase();
    const m = /^(\S+)\s+(\d+)$/.exec(v);
    if (!v) continue;
    if (!m || !t.feature) { out.push(v); continue; }
    const g = flat.get(m[1]) ?? new Map();
    const key = t.label || `#${g.size}`;
    g.set(key, Math.max(g.get(key) ?? 0, Number(m[2])));
    flat.set(m[1], g);
  }
  // The features' totals first: the damage takes the first entry for a type, so a doubled one isn't shadowed.
  const totals = [...flat].map(([w, g]) => {
    const amts = [...g.values()];
    return `${w} ${amts.length > 1 ? Math.min(15, amts.reduce((a, b) => a + b, 0)) : amts[0]}`;
  });
  return [...new Set([...totals, ...out])];
}

/**
 * Doubling Up for senses: a sense you already have reaches 30ft further for each other feature that gives it, and
 * low-light vision a second time becomes darkvision 30ft. `list`: [{ value: "Darkvision 60ft", label }] (one source
 * per label; the ancestry's vision and the sheet's copy of it share one).
 */
export function doubledSenses(list) {
  const groups = new Map();
  for (const t of list ?? []) {
    for (const v of String(t?.value ?? "").split(",").map(x => x.trim()).filter(Boolean)) {
      const m = /^(.*?)\s*(\d+)\s*ft\.?$/i.exec(v);
      const text = (m ? m[1] : v).trim();
      const key = text.toLowerCase();
      const g = groups.get(key) ?? { text, feet: null, labels: new Set() };
      if (m) g.feet = Math.max(g.feet ?? 0, Number(m[2]));
      // Only features count twice (the ancestry's vision is one); a spell's or an item's sense is the longer of the two.
      g.labels.add(t.feature === false ? "" : (t.label || v));
      groups.set(key, g);
    }
  }
  const out = [];
  for (const [key, g] of groups) {
    const more = Math.max(0, [...g.labels].filter(Boolean).length - 1);
    if (/^low-light(?: vision)?$/.test(key) && more > 0 && ![...groups.keys()].some(k => /darkvision$/.test(k))) out.push("Darkvision 30ft");
    else if (g.feet === null) out.push(g.text);
    else out.push(`${g.text} ${g.feet + 30 * more}ft`);
  }
  return out;
}

/** Doubling Up for Advantage: a save or check that already has Advantage from one feature gets +2 from a second. */
export function doublingUpParts(adv, already = []) {
  // Two of your features (HB v0.10.103): Advantage from gear, spells or effects doesn't count towards it. Master
  // training in the skill counts as the first (HB 0.10.110): `already` names it.
  const from = [...new Set([...already, ...(adv?.feat ?? [])])];
  return from.length >= 2 && !(adv?.dis ?? []).length ? [{ label: `Doubling Up (${from[1]}: a second Advantage)`, value: 2 }] : [];
}

/**
 * A value that changes with level, as a level table: "1:1, 10:1d4" is 1 from 1st and 1d4 from 10th (Stun Attack's
 * rounds). Anything else comes back as it is.
 */
export function byLevelTable(value, level) {
  const s = String(value ?? "").trim();
  if (!/^\d+\s*:/.test(s)) return value;
  let out = "0";
  // Steps split only where the next "N:" starts, so a step's own text can hold commas (a Witch's brew tiers).
  for (const part of s.split(/,(?=\s*\d+\s*:)/)) {
    // An empty step ("{1:, 4:also ends Frightened}") is nothing until the next one.
    const m = part.match(/^\s*(\d+)\s*:\s*(.*?)\s*$/);
    if (m && Number(level) >= Number(m[1])) out = m[2];
  }
  return out;
}

/**
 * Text or a value that changes with level: a whole level table ("1:13, 2:14, 4:15" is 14 at 3rd) or level tables in
 * braces inside text ("add {1:1d6, 13:2d6, 18:3d6} once per round" reads "add 2d6 once per round" at 13th). Anything
 * that isn't a string, or has no table, comes back as it is.
 */
export function levelText(value, level) {
  if (typeof value !== "string") return value;
  const lvl = Number(level) || 1;
  if (isLevelTable(value)) return byLevelTable(value.trim(), lvl);
  return value.replace(/\{(\s*\d+\s*:[^{}]*)\}/g, (_, table) => byLevelTable(table.trim(), lvl));
}

/**
 * A whole value that is a level table of numbers or dice ("1:13, 2:14", "1:1d4, 7:1d10"). Text never is ("10:00
 * curfew: ..." stays text): a table inside text goes in braces.
 */
export function isLevelTable(value) {
  return typeof value === "string" && /^\s*\d+\s*:\s*-?(?:\d*d\d+|\d+)\s*(?:,\s*\d+\s*:\s*-?(?:\d*d\d+|\d+)\s*)*$/i.test(value);
}

/** Text whose level tables in braces haven't started at this level (Aura of Courage's range before 6th). */
export function tableNotYet(value, level) {
  if (typeof value !== "string") return false;
  const lvl = Number(level) || 1;
  return [...value.matchAll(/\{\s*(\d+)\s*:/g)].some(m => Number(m[1]) > lvl);
}

/** Parse "fire, cold" style text into a list of lower-case words. */
export function wordList(text) {
  return String(text ?? "").split(/[,;]/).map(s => s.trim().toLowerCase()).filter(Boolean);
}

/** Tooltip text for a breakdown. */
export function breakdown(parts) {
  return parts.filter(p => p.value !== 0 && p.value !== "" && p.value !== undefined)
    .map(p => `${p.label} ${typeof p.value === "number" ? (p.value >= 0 ? `+${p.value}` : p.value) : p.value}`).join(" · ");
}

/* -------------------------------------------- */
/*  Applying effects from spells and abilities  */
/* -------------------------------------------- */

/** The default Active Effect data for an "applies" entry, ready to create on a target. */
/**
 * Warded Self (Spellblade, HB 0.10.145): a spell that targets only its caster lasts twice as long. 2 when a Spellblade's
 * Self spell (no area), Touch spell or Haste (self only for a Spellblade) goes on the caster alone, else 1.
 */
export function wardedFactor(item, actors) {
  if (item?.type !== "spell" || !actors?.length || !item.actor) return 1;
  const c = item.caster;
  if (!c || !/^spellblade\b/i.test(String(c.name ?? ""))) return 1;
  const range = String(item.system?.range ?? "").trim();
  const fits = /^touch$/i.test(range) || /^haste$/i.test(item.name) || (/^self$/i.test(range) && !item.system?.template?.type);
  return fits && actors.every(a => a === item.actor) ? 2 : 1;
}

export async function effectDataFor(entry, item, { cl = 1, caster = null, factor = 1 } = {}) {
  const data0 = { cl, level: cl, half: ARNEYAN.halfLevel(cl) };
  // Growth stops (HB 0.10.146): a spell's power (its rule values) grows only to caster level 4 + twice its level; its
  // duration keeps the full caster level. `factor`: Warded Self doubles a self-only spell's duration (HB 0.10.145).
  const lvl = item?.type === "spell" ? Number(item.system?.level) || 0 : 0;
  const pcl = lvl >= 1 ? Math.min(Number(cl) || 0, 4 + 2 * lvl) : cl;
  const dataP = { cl: pcl, level: pcl, half: ARNEYAN.halfLevel(pcl) };
  // Rolled durations and values ("1d4" rounds, "2d4" to a score) are rolled once, when applied.
  const rollIf = async (v, d = data0) => {
    const s = String(v ?? "").trim();
    if (!/\d*d\d/i.test(s)) return v;
    try { return (await new Roll(s.replace(/@([\w.]+)/g, (_, p) => String(Number(getPath(d, p)) || 0))).evaluate()).total; } catch { return 0; }
  };
  // "encounter": it lasts until the encounter ends (books v0.10.25: buffs last the encounter, not rounds by level).
  const encounter = String(entry.rounds ?? "").trim().toLowerCase() === "encounter";
  const roundsRaw = encounter ? 0 : await rollIf(byLevelTable(entry.rounds ?? 0, cl));
  const rounds = Math.max(0, Math.floor(evalNumber(roundsRaw, data0) * (Number(factor) || 1)));
  const DAMAGEISH = /damage/;
  const rules = [];
  for (const r of entry.rules ?? []) rules.push({ ...r, value: DAMAGEISH.test(r.key) ? r.value : String(await rollIf(r.value, dataP)) });
  const data = {
    name: entry.name || item.name,
    img: item.img,
    origin: item.uuid,
    statuses: (entry.statuses ?? []).filter(s => s in ARNEYAN.conditions),
    description: item.system.description ?? "",
    flags: { [SYS]: { rules, cl: pcl, durCl: cl, ...(Number(factor) > 1 ? { factor: Number(factor) } : {}), sourceName: item.name, casterUuid: caster?.uuid ?? null, rounds, ...(entry.endsOn ? { endsOn: String(entry.endsOn) } : {}), ...(entry.ends ? { ends: String(entry.ends) } : {}) } }
  };
  if (encounter) {
    // Ended by the end of the encounter the caster (or this creature) is in; out of combat, by the next one to end.
    const combat = combatFor(caster) ?? combatFor(item?.actor) ?? combatOnScene(globalThis.canvas?.scene?.id);
    data.flags[SYS].encounter = combat?.id ?? "next";
  }
  if (rounds) {
    // Foundry's own duration too, in the shape this Foundry stores (v13 { rounds }, v14 { value, units }).
    data.duration = durationData({ rounds });
    // The encounter the caster is fighting in (game.combat is only the one this client's tracker shows).
    const combat = combatFor(caster) ?? combatFor(item?.actor) ?? combatOnScene(globalThis.canvas?.scene?.id);
    if (combat?.started) data.flags[SYS].expires = { combat: combat.id, round: combat.round + rounds, turn: combat.turn ?? 0 };
  }
  return data;
}

/**
 * When a condition that lasts N rounds ends on the creature it's on (the Codex's Rounds line, HB 0.10.119): at the end
 * of that creature's Nth turn from now. `turnIndex` is its place in the turn order, `round`/`turn` the encounter's now.
 * Returns { round, turn, after: true }: it goes once the encounter has moved past that turn. Pure.
 */
export function endOfTurnExpiry(turnIndex, round, turn, rounds) {
  const n = Math.max(1, Math.floor(Number(rounds) || 1));
  const first = turnIndex > turn ? round : round + 1;
  return { round: first + n - 1, turn: turnIndex, after: true };
}

/**
 * Which of a creature's places in the turn order counts as "its next turn" from now (a solo has two): the first one
 * after the current turn, else its first one (next round). -1 when it isn't in the encounter. Pure on the list.
 */
export function nextTurnIndex(indexes, turn) {
  const list = [...indexes].filter(i => i >= 0).sort((a, b) => a - b);
  if (!list.length) return -1;
  return list.find(i => i > turn) ?? list[0];
}

/**
 * How an effect for N rounds counts down on the creature it lands on (the Codex's Rounds line): a condition, or a Mark,
 * to the end of that creature's Nth turn ("after"); an entry that says otherwise: `ends: "start"` (the start of its
 * next turn: Stinking Cloud's Retching), `ends: "mine"` (the end of the maker's next turn: Withering, Beacon). Anything
 * else (Arcane Cascade, Living Bark, a Ward "before your next turn") keeps the start of the maker's Nth turn. Pure.
 */
export function roundsRule(data) {
  const f = data?.flags?.arneyan ?? {};
  if (f.ends === "start") return "start";
  if (f.ends === "mine") return "mine";
  if ((data?.statuses ?? []).length || /^Mark: /.test(String(data?.name ?? ""))) return "theirs";
  return "maker";
}

/** Create an effect on each actor. Players can only affect actors they own; the GM affects anyone. */
export async function applyEffectTo(actors, data) {
  const done = [];
  for (const actor of actors) {
    if (!actor) continue;
    if (!actor.isOwner) {
      ui.notifications.warn(`You don't control ${actor.name}; ask the GM to apply ${data.name}.`);
      continue;
    }
    // Immune to a condition: skip those statuses.
    let statuses = (data.statuses ?? []).filter(s => !immuneTo(actor, s));
    // Frightened or Terrified, never both (HB v0.10.72): a new Terrified ends Frightened; a new Frightened adds
    // nothing while the creature is Terrified.
    statuses = await fearEitherOr(actor, statuses);
    // One-off grants when the effect lands: temporary HP and Exhaustion levels.
    const once = (data.flags?.[SYS]?.rules ?? []).filter(r => ["hp.temp", "exhaustion"].includes(r.key) && !r.when);
    const keep = (data.flags?.[SYS]?.rules ?? []).filter(r => !once.includes(r));
    const effData = foundry.utils.deepClone({ ...data, statuses });
    effData.flags[SYS].rules = keep;
    // A condition (or a Mark) for N rounds lasts to the end of the affected creature's Nth turn (Codex, Rounds); see
    // roundsRule for the entries that say otherwise. The stamp names the combatant whose turn it counts to.
    try {
      const x = effData.flags[SYS].expires;
      const how = x ? roundsRule({ ...effData, statuses }) : "maker";
      const combat = x ? game.combats?.get?.(x.combat) : null;
      if (combat && how !== "maker") {
        const turns = Array.from(combat.turns ?? []);
        let who = actor;
        if (how === "mine") { try { who = fromUuidSync(effData.flags[SYS].casterUuid) ?? null; } catch { who = null; } }
        const idx = who ? nextTurnIndex(turns.map((c, i) => (isCombatantOf(c, who) ? i : -1)), combat.turn ?? 0) : -1;
        if (idx >= 0) {
          const end = endOfTurnExpiry(idx, combat.round, combat.turn ?? 0, effData.flags[SYS].rounds);
          effData.flags[SYS].expires = { combat: x.combat, ...end, cid: turns[idx].id, ...(how === "start" ? { after: false } : {}) };
        }
      }
    } catch (err) { console.warn("Arneyan | condition rounds", err); }
    const upd = {};
    const cl = data.flags?.[SYS]?.cl ?? 1;
    for (const r of once) {
      // @target.level: the creature it lands on (Exhort Greatness: temporary HP twice its Level).
      const n = Math.floor(evalNumber(r.value, { cl, level: cl, target: { level: Number(actor.system?.level ?? actor.system?.details?.level) || 1 } }));
      if (r.key === "hp.temp") upd["system.attributes.hp.temp"] = Math.max(actor.system.attributes.hp.temp ?? 0, n);
      if (r.key === "exhaustion" && actor.type === "character") upd["system.attributes.exhaustion"] = Math.clamp((actor.system.attributes.exhaustion ?? 0) + n, 0, 6);
    }
    if (Object.keys(upd).length) await actor.update(upd);
    if (!keep.length && !statuses.length && !data.flags?.[SYS]?.rounds && once.length) continue;
    // Its only status was one the creature is immune to, and it carries nothing else: no empty effect.
    if (!keep.length && !statuses.length && (data.statuses ?? []).length && !once.length) continue;
    const [effect] = await actor.createEmbeddedDocuments("ActiveEffect", [effData]);
    if (effect) done.push(effect);
  }
  return done;
}

/**
 * Frightened or Terrified, never both (HB v0.10.72). `statuses`: what is about to go on. Returns them without
 * Frightened while the creature is (or is about to be) Terrified, and removes a Frightened it has when Terrified lands.
 */
export async function fearEitherOr(actor, statuses = []) {
  const on = s => [...(actor?.effects ?? [])].filter(e => !e.disabled && (e.statuses?.has?.(s) || e.statuses?.includes?.(s)));
  let out = [...statuses];
  if (out.includes("terrified")) {
    out = out.filter(s => s !== "frightened");
    const fr = on("frightened");
    // An effect that is only Frightened goes; one that carries more (Prismatic Spray's Blinded) keeps the rest.
    const only = fr.filter(e => [...(e.statuses ?? [])].length <= 1);
    const more = fr.filter(e => [...(e.statuses ?? [])].length > 1);
    if (only.length && typeof actor.deleteEmbeddedDocuments === "function") await actor.deleteEmbeddedDocuments("ActiveEffect", only.map(e => e.id));
    for (const e of more) if (typeof e.update === "function") await e.update({ statuses: [...e.statuses].filter(x => x !== "frightened") });
  } else if (out.includes("frightened") && on("terrified").length) out = out.filter(s => s !== "frightened");
  return out;
}

/** Is the actor immune to this condition (a trait, or an effect such as Shook it off)? */
export function immuneTo(actor, id) {
  const immune = actor?.system?.mods?.traits?.immune?.map?.(t => t?.value ?? t) ?? [];
  const has = x => immune.includes(`condition:${x}`) || immune.includes(x);
  // Anything that ends, prevents or gives Advantage against Frightened covers Terrified too (HB v0.10.72).
  // Immune to Restrained covers Grappled, which counts as Restrained (HB 0.10.179): Freedom of Movement.
  return has(id) || (id === "terrified" && has("frightened")) || (id === "grappled" && has("restrained"));
}

/** Toggle a condition on an actor (used by the sheet and chat buttons). */
export async function toggleCondition(actor, id, active, { overlay = false, value = 1 } = {}) {
  // Remove every effect carrying the status (spells create their own effects with random ids).
  const existing = actor.effects.filter(e => e.statuses?.has?.(id) || e.statuses?.includes?.(id));
  if (existing.length && active !== true) return actor.deleteEmbeddedDocuments("ActiveEffect", existing.map(e => e.id));
  // Frightened or Terrified, never both (HB v0.10.72): Terrified replaces Frightened; Frightened adds nothing to Terrified.
  if (!existing.length && active !== false && ["frightened", "terrified"].includes(id) && !immuneTo(actor, id)) {
    if (!(await fearEitherOr(actor, [id])).length) return;
  }
  // Already on: Burning stacks, a timed one keeps the longer (counters.mjs).
  if (existing.length && active === true) return reapply(actor, id, value);
  if (existing.length || active === false) return;
  // Immune to it (a trait, or an effect such as a Knight's Inspire against Frightened): nothing goes on.
  if (immuneTo(actor, id)) {
    globalThis.ui?.notifications?.info?.(`${actor.name} is immune to ${ARNEYAN.conditions[id]?.name ?? id}.`);
    return;
  }
  if (typeof actor.toggleStatusEffect === "function") return actor.toggleStatusEffect(id, { active: true, overlay });
  {
    const c = ARNEYAN.conditions[id];
    return actor.createEmbeddedDocuments("ActiveEffect", [{ name: c.name, img: conditionImg(id), statuses: [id] }]);
  }
}

/* -------------------------------------------- */
/*  Concentration                               */
/* -------------------------------------------- */

/** Start concentrating on a spell: ends any earlier concentration first. */
export async function startConcentration(actor, item, linked = []) {
  if (!actor?.isOwner) return;
  await endConcentration(actor);
  const [effect] = await actor.createEmbeddedDocuments("ActiveEffect", [{
    name: `Concentrating: ${item.name}`,
    img: conditionImg("concentrating"),
    origin: item.uuid,
    statuses: ["concentrating"],
    flags: { [SYS]: { concentration: true, linked: linked.map(e => e.uuid), sourceName: item.name } }
  }]);
  return effect;
}

/** Stop concentrating: removes the effects the spell put on others. */
export async function endConcentration(actor) {
  const conc = actor.effects.filter(e => e.flags?.[SYS]?.concentration);
  if (!conc.length) return;
  // Remove the linked effects this user can remove now; the GM's client handles the rest.
  for (const c of conc) {
    for (const uuid of c.flags[SYS].linked ?? []) {
      const e = await fromUuid(uuid).catch(() => null);
      if (e?.isOwner) await e.delete().catch(() => null);
    }
  }
  if (!game.users.activeGM && conc.some(c => (c.flags[SYS].linked ?? []).length)) {
    ui.notifications.warn("No GM is connected: effects on creatures you don't control stay until the GM removes them.");
  }
  await actor.deleteEmbeddedDocuments("ActiveEffect", conc.map(e => e.id).filter(id => actor.effects.has(id)));
}

/** When a concentration effect goes, take its linked effects with it (run by the GM). */
export async function onConcentrationDeleted(effect) {
  const linked = effect.flags?.[SYS]?.linked ?? [];
  for (const uuid of linked) {
    const e = await fromUuid(uuid).catch(() => null);
    if (e) await e.delete().catch(() => null);
  }
}

/* -------------------------------------------- */
/*  Durations in combat                         */
/* -------------------------------------------- */

/**
 * An encounter ended: effects that last the encounter (`flags.arneyan.encounter`, its id, or "next" when applied out of
 * combat) leave every creature in it, and Arcane Ward's temporary HP go. An ally given one who isn't in the tracker (a
 * Command, Exalt) loses it too: the world's actors and the scene's tokens are swept for this encounter's. Called by the
 * active GM. Returns how many effects went.
 */
export async function endEncounterEffects(combat) {
  let n = 0;
  const seen = new Set();
  const sweep = async (actor, inIt) => {
    if (!actor || seen.has(actor.uuid ?? actor)) return;
    seen.add(actor.uuid ?? actor);
    // Arcane Ward's temporary HP end with the encounter: whatever is left of them (none if more came from elsewhere).
    // (Its own encounter, or "next" when cast out of combat; a flag from before 0.10.68's fix is a bare number.)
    const w = actor.flags?.[SYS]?.wardTemp;
    const ward = inIt && w && (typeof w !== "object" || w.combat === combat.id || w.combat === "next") ? Number(typeof w === "object" ? w.amount : w) || 0 : 0;
    if (ward && actor.update) {
      const temp = Number(actor.system?.attributes?.hp?.temp) || 0;
      await actor.update({ ...(temp <= ward ? { "system.attributes.hp.temp": 0 } : {}), ...unset(`flags.${SYS}.wardTemp`) }).catch(() => null);
    }
    const gone = (actor.effects ?? []).filter(e => {
      const x = e.flags?.[SYS]?.encounter;
      return x && (x === combat.id || (inIt && x === "next"));
    });
    if (!gone.length) return;
    try {
      await actor.deleteEmbeddedDocuments("ActiveEffect", gone.map(e => e.id).filter(id => actor.effects.has(id)));
      n += gone.length;
      ChatMessage.create({ speaker: ChatMessage.getSpeaker({ actor }), whisper: game.users.filter(u => u.isGM).map(u => u.id), content: `<p><strong>${esc(actor.name)}</strong>: ${gone.map(e => esc(e.name)).join(", ")} ended with the encounter.</p>` });
    } catch (err) { console.warn(`Arneyan | encounter effects: ${actor.name}`, err); }
  };
  for (const c of combat?.combatants ?? []) await sweep(c.actor, true);
  const others = [...(game.actors?.contents ?? []), ...((combat?.scene?.tokens?.contents ?? combat?.scene?.tokens ?? []).map?.(t => t.actor) ?? [])];
  for (const a of others) await sweep(a, false);
  return n;
}

/** Remove effects whose rounds have run out. Called by the GM when the turn changes. */
export async function expireEffects(combat) {
  if (!combat?.started) return;
  for (const c of combat.combatants) {
    const actor = c.actor;
    if (!actor) continue;
    const gone = actor.effects.filter(e => {
      const x = e.flags?.[SYS]?.expires;
      if (!x || x.combat !== combat.id) return false;
      // `after`: to the end of that turn (a condition, a Mark); else the start of it.
      return stampRunOut(combat, x);
    });
    if (!gone.length) continue;
    await actor.deleteEmbeddedDocuments("ActiveEffect", gone.map(e => e.id).filter(id => actor.effects.has(id))).catch(() => null);
    ChatMessage.create({ speaker: ChatMessage.getSpeaker({ actor }), whisper: game.users.filter(u => u.isGM).map(u => u.id), content: `<p><strong>${esc(actor.name)}</strong>: ${gone.map(e => esc(e.name)).join(", ")} ended.</p>` });
  }
}

/**
 * Effects on a creature that end when it attacks or casts (Invisibility; a Firbolg's or Duergar's vanishing): removed
 * now. `what` is "attack" or "cast". Returns their names.
 */
export async function endOnAction(actor, what) {
  if (!actor?.isOwner) return [];
  const gone = [...(actor.effects ?? [])].filter(e => String(e.flags?.[SYS]?.endsOn ?? "").split(/[,\s]+/).includes(what));
  if (!gone.length) return [];
  await actor.deleteEmbeddedDocuments("ActiveEffect", gone.map(e => e.id)).catch(() => null);
  const names = [...new Set(gone.map(e => e.name))];
  await ChatMessage.create({ speaker: ChatMessage.getSpeaker({ actor }), content: `<div class="arn-card"><header class="arn-card-title"><i class="fa-solid fa-hourglass-end"></i> <span>${foundry.utils.escapeHTML(names.join(", "))} ends</span></header><p>${foundry.utils.escapeHTML(shownName(actor))} ${what === "cast" ? "casts" : "attacks"}: ${foundry.utils.escapeHTML(names.join(", "))} ends.</p></div>` }).catch(() => null);
  return names;
}
