/**
 * Bring a world's copies of compendium items up to date with each new system version: items already on sheets keep
 * the data they had when they were added, so a Backpack wouldn't become a container, a feature wouldn't get its new
 * Use, a feat wouldn't get its effects and a spell wouldn't get its save or area.
 *
 * Two kinds of change:
 * - Gear and the like (`fillFrom`): only fields that are still empty are filled; nothing set by hand is overwritten.
 * - Feats, features, kits, ancestries, spells and actions (`refreshFrom`): their mechanics (rules, switch, effects,
 *   activities, uses, save, damage, area, a kit's features) are replaced from the current compendium entry. Name,
 *   description, image, quantity and equipped stay, and so do a switch's on/off, uses left (up to the new maximum)
 *   and an attribute or weapon already picked.
 *
 * Safe for a live campaign (0.10.15): an item added from a compendium carries a fingerprint of each mechanical field
 * as it arrived (flags.arneyan.synced). The update replaces a field only while it still matches its fingerprint, so a
 * rule the GM changed stays and is listed in the GM's report, with a button to update it anyway. Items added before
 * fingerprints existed are the GM's call: update them all, or leave them (asked once per new version). An item
 * flagged `flags.arneyan.keepCustom` (the item sheet's "Keep my edits" box) is never touched, nor is anything that
 * didn't come from a system compendium.
 *
 * 0.10.25: the report lists, per character, what's now automatic (so a bonus added by hand can come off);
 * a character whose update failed is tried again the next time the world loads.
 */
import { formulaUsesFor } from "./data/actor-models.mjs";
import { unset } from "./compat.mjs";
import { groupsOfWeapons } from "./effects.mjs";
import { OLD_WORDS, OLD_SLOTS } from "./old-words.mjs";

export { groupsOfWeapons };
const SYS = "arneyan";
/** The version a run brings the world to: the installed system's. */
const currentVersion = () => game.system?.version ?? "0.10.15";
const PACKS = ["equipment", "spells", "class-features", "feats", "kits", "ancestries", "actions"];
const SOURCES = PACKS.map(p => `Compendium.${SYS}.${p}.`);
/** The item types whose mechanics are replaced from the compendium. */
const REFRESH = new Set(["feat", "ability", "kit", "ancestry", "spell"]);
/** The mechanical fields replaced (where the compendium entry's type has them). */
const FIELDS = ["rules", "toggle", "applies", "activities", "save", "saveEffect", "dc", "damage", "damageType", "template", "area", "auras"];

const clone = v => (v === undefined ? v : JSON.parse(JSON.stringify(v)));
/** The same data, whatever order its keys are in (stored data follows the schema's order, a fresh object doesn't). */
const stable = v => (Array.isArray(v) ? v.map(stable) : v && typeof v === "object" ? Object.fromEntries(Object.keys(v).sort().map(k => [k, stable(v[k])])) : v);
const same = (a, b) => JSON.stringify(stable(a ?? null)) === JSON.stringify(stable(b ?? null));

/**
 * The mechanical fields fingerprinted, as they're compared: without what play changes (uses left, a picked attribute,
 * picked weapons).
 */
const MECH = [...FIELDS, "uses", "abilityChoice", "weaponChoice", "optionChoice", "features"];
/**
 * A rule's blank weapon scope (0.10.18: every stored rule gained `weapon`, "" unless it's for some weapons) reads as
 * no field at all, so fingerprints taken before it existed still match an unedited rule.
 */
function plainRules(v) {
  if (Array.isArray(v)) return v.map(plainRules);
  if (!v || typeof v !== "object") return v;
  const out = {};
  for (const [k, x] of Object.entries(v)) out[k] = plainRules(x);
  if ("key" in out && "value" in out && out.weapon === "") delete out.weapon;
  // The same for the rule gates added in 0.10.156 (`during`, `armour`): blank reads as no field.
  if ("key" in out && "value" in out) for (const k of ["during", "armour"]) if (out[k] === "") delete out[k];
  // And an applies entry's `ends` (0.10.158).
  if ("target" in out && "statuses" in out && out.ends === "") delete out.ends;
  return out;
}
/**
 * What a fingerprint covers. A kit feature's weapon pick (0.10.18) reads as no field at all while it's blank: the
 * schema fills it in on every stored kit, which made kits stamped before it look edited. `legacy` is the 0.10.18 to
 * 0.10.21 view (blank picks included), so their stamps still match.
 */
function mechView(field, v, legacy = false, raw = false) {
  if (v == null) return null;
  // A pool (0.10.75: a Warlock's patron powers spend Patron Favour) only while set, so older stamps still match.
  if (field === "uses") return { max: Number(v.max) || 0, per: v.per ?? "", formula: v.formula ?? "", ...(v.pool ? { pool: v.pool } : {}) };
  if (field === "abilityChoice") return { options: [...(v.options ?? [])] };  // the pick and a move are play, not mechanics
  if (field === "weaponChoice") return { max: String(v.max ?? "") };
  if (field === "optionChoice") return (v.options?.length ? { label: v.label ?? "", max: String(v.max ?? ""), options: plainRules(v.options) } : null);
  if (field === "features" && Array.isArray(v)) return plainRules(v.map(f => {
    const c = clone(f) ?? {};
    // A blank pool (0.10.75) reads as no field: the schema fills it in on every stored kit feature.
    if (c.uses) { delete c.uses.value; if (!c.uses.pool) delete c.uses.pool; }
    if (c.abilityChoice) { delete c.abilityChoice.value; delete c.abilityChoice.moved; }
    if (c.weaponChoice) delete c.weaponChoice.value;
    if (!legacy && c.weaponChoice && !String(c.weaponChoice.max ?? "")) delete c.weaponChoice;
    if (Array.isArray(c.activities)) c.activities = mechView("activities", c.activities);
    // 0.10.43: a feature's text counts by its words, so a new layout (short points, bold terms) isn't a change.
    if (!legacy && !raw && typeof c.description === "string") c.description = wordsOf(c.description);
    return c;
  }));
  if (["rules", "applies", "auras"].includes(field)) return plainRules(v);
  // 0.10.68: activities gained `effect` and `spendAny`; blank ones read as no field, so older stamps still match.
  if (field === "activities" && Array.isArray(v)) return v.map(a => {
    if (!a || typeof a !== "object") return a;
    const c = { ...a };
    if (c.effect === "") delete c.effect;
    if (c.spendAny === false) delete c.spendAny;
    return c;
  });
  return v;
}
export function hash(view) {
  const str = JSON.stringify(stable(view));
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(36);
}
/** FNV-1a (32 bit) of a value's stable JSON, in base 36: short, and the same for the same data. */
export function fingerprint(field, v) { return hash(mechView(field, v)); }
/** Does a value still match its stamp (taken now, or by 0.10.18 to 0.10.21)? */
export function matchesStamp(field, v, stamp) {
  return fingerprint(field, v) === stamp
    || (field === "features" && (hash(mechView(field, v, false, true)) === stamp || hash(mechView(field, v, true)) === stamp));
}

/**
 * A kit's features with the compendium's layout for each description whose words are the same (by name, else by
 * place in the list): the GM's own edits (uses, a reworded text) stay.
 */
export function laidOutFeatures(features, srcFeatures) {
  if (!Array.isArray(features) || !Array.isArray(srcFeatures)) return null;
  let changed = false;
  const out = features.map((f, i) => {
    const src = srcFeatures.find(x => x?.name === f?.name) ?? srcFeatures[i];
    const d = layoutFrom(f?.description, src?.description);
    if (!d) return f;
    changed = true;
    return { ...clone(f), description: d };
  });
  return changed ? out : null;
}
/** Fingerprints of an item's mechanical fields (those its type has), from its stored system data. */
export function stampOf(type, system = {}) {
  if (!REFRESH.has(type)) return null;
  const out = {};
  for (const k of MECH) if (k in (system ?? {})) out[k] = fingerprint(k, system[k]);
  return out;
}
/** Does this item come from a system compendium (or a kit's features list), so updates follow it? */
export function tracked(item) {
  return REFRESH.has(item?.type) && !!(compendiumSourceOf(item) || item?.flags?.[SYS]?.grantedBy);
}

/**
 * The fingerprints a newly added item starts with: its compendium entry's, so a copy someone already changed counts as
 * changed. A feature a kit or class granted just now (no entry of its own) is fingerprinted as it is.
 */
export async function stampOnCreate(data) {
  if (!tracked(data)) return null;
  const uuid = compendiumSourceOf(data);
  if (uuid) {
    const src = await fromUuid(uuid).catch(() => null);
    if (src?.type === data.type) return stampOf(src.type, src._source?.system ?? src.system);
  }
  return data.flags?.[SYS]?.grantedBy ? stampOf(data.type, data.system) : null;
}

/** The system compendium entry an item came from, if any (features a class granted carry it in our own flag). */
export function compendiumSourceOf(item) {
  for (const s of [item?._stats?.compendiumSource, item?.flags?.core?.sourceId, item?.flags?.[SYS]?.source]) {
    if (typeof s === "string" && SOURCES.some(p => s.startsWith(p))) return s;
  }
  return null;
}
const sourceOf = compendiumSourceOf;

/** A description's words alone (no tags, no spaces), to tell a new layout from a reworded text. */
export function wordsOf(h) { return String(h ?? "").replace(/<[^>]+>/g, "").replace(/&nbsp;|&#160;/g, "").replace(/\s+/g, ""); }

/**
 * 0.10.43: descriptions laid out for reading (short points, key terms in bold). A copy on a sheet takes the new
 * layout only when its words are exactly the compendium's: a description anyone reworded stays as it is.
 */
export function layoutFrom(desc, srcDesc) {
  if (typeof desc !== "string" || typeof srcDesc !== "string" || desc === srcDesc) return null;
  return wordsOf(desc) === wordsOf(srcDesc) ? srcDesc : null;
}

/** A short mark of a description's words (hash of wordsOf), to know an old book text without keeping it. */
export const textMark = desc => hash(wordsOf(desc));

/** What to fill in on one item from its compendium entry (nothing if it's already set). */
export function fillFrom(item, src) {
  const s = item.system ?? {}, o = src.system ?? {};
  const upd = {};
  if (item.type === "equipment") {
    if (o.container?.holds && !s.container?.holds) upd["system.container"] = o.container;
    if ((o.light?.bright || o.light?.dim) && !s.light?.bright && !s.light?.dim) {
      upd["system.light.bright"] = o.light.bright; upd["system.light.dim"] = o.light.dim;
      upd["system.light.hours"] = o.light.hours; upd["system.light.angle"] = o.light.angle ?? 360;
    }
    if (o.itemSpells?.length && !s.itemSpells?.length) {
      upd["system.itemSpells"] = o.itemSpells; upd["system.castLevel"] = o.castLevel ?? 0;
      upd["system.nonCasterCl"] = o.nonCasterCl ?? 0; upd["system.nonCasterDc"] = o.nonCasterDc ?? 0;
    }
  }
  if (item.type === "spell" && o.applies?.length && !s.applies?.length) upd["system.applies"] = o.applies;
  // Spell areas (Place area) and auras (Aura of Courage, Spirit Guardians), new in 0.7.0.
  if (item.type === "spell" && o.template?.type && !s.template?.type) { upd["system.template"] = o.template; if (o.area && !s.area) upd["system.area"] = o.area; }
  // 0.7.3: Earthquake's radius grows with level; a light or an object (Daylight, Secret Page) isn't an area after all.
  if (item.type === "spell" && o.template?.sizeFormula && s.template?.type && !s.template?.sizeFormula) upd["system.template.sizeFormula"] = o.template.sizeFormula;
  if (item.type === "spell" && o.template && !o.template.type && s.template?.type) upd["system.template.type"] = "";
  if (o.auras?.length && !s.auras?.length) upd["system.auras"] = o.auras;
  // 0.9.1: what a feature does when used (Lay on Hands heals; options ask which).
  if (item.type === "ability" && o.activities?.length && !s.activities?.length) upd["system.activities"] = o.activities;
  // 0.10.24: the Trident is one-handed and a Lance "Two-handed on foot" (Kieran, 20 Oct). Copies of those two from
  // before get the Catalogue's traits, once (flags.arneyan.handsSet), and only where the Two-handed part is all that
  // differs: a GM who changes it back later keeps the change.
  const srcName = String(src.name ?? "");
  if (item.type === "weapon" && /^(Trident|Lance, (Light|Heavy))$/.test(srcName) && !item.flags?.[SYS]?.handsSet
      && typeof o.traits === "string" && typeof s.traits === "string") {
    const plainT = t => t.replace(/,?\s*Two-handed(?: on foot)?(?=\s*(?:,|$))/gi, "").replace(/^[,\s]+|[,\s]+$/g, "").trim();
    if (s.traits !== o.traits && plainT(s.traits) === plainT(o.traits)) upd["system.traits"] = o.traits;
    upd[`flags.${SYS}.handsSet`] = true;
  }
  // 0.10.52: torches bundle 5 a slot and the Backpack takes no slot (Kieran, 25 Oct). Copies from before change once
  // (flags.arneyan.slotsSet), and only while they still have the old values: a GM's own change stays.
  // 0.10.60: Knives and scrolls bundle 5 a slot too (Kieran, 25 Oct); Daggers don't.
  const bundles = /^(Torch|Knife)$|^Scroll\b/.test(srcName);
  if (((item.type === "equipment" && (/^(Torch|Backpack)$/.test(srcName) || /^Scroll\b/.test(srcName))) || (item.type === "weapon" && srcName === "Knife")) && !item.flags?.[SYS]?.slotsSet) {
    let set = false;
    if (bundles && o.bundle === 5 && !(s.bundle > 0) && Number(s.slots) === 1) { upd["system.bundle"] = 5; set = true; }
    if (srcName === "Backpack" && Number(o.slots) === 0 && Number(s.slots) === 1) { upd["system.slots"] = 0; set = true; }
    if (set) upd[`flags.${SYS}.slotsSet`] = true;
  }
  // A weapon that gained a mode (a Flame Tongue ignites, a Lance's Mounted switch): its mode, and the extra damage
  // tied to the mode; extra damage of its own (a forged Lance of Shocking) stays.
  if (item.type === "weapon" && o.toggle && o.modeLabel && !s.modeLabel) {
    upd["system.toggle"] = true; upd["system.modeLabel"] = o.modeLabel; upd["system.modeLight"] = o.modeLight ?? 0;
    const modeDmg = (o.bonusDamage ?? []).filter(b => b.mode);
    if (modeDmg.length) upd["system.bonusDamage"] = [...(s.bonusDamage ?? []).filter(b => !b.mode), ...modeDmg];
  }
  // What the GM put back after an update stays as it is: it isn't filled in again.
  const back = item.flags?.[SYS]?.putBack ?? [];
  if (back.length) for (const k of Object.keys(upd)) if (back.some(p => k === p || k.startsWith(`${p}.`) || p.startsWith(`${k}.`))) delete upd[k];
  return upd;
}

/**
 * Uses from the compendium, keeping how many are left: never more than the new maximum (`maxNow`, the maximum
 * its formula gives on this character, when it has one). A feature that had no uses before starts full.
 */
export function usesFrom(old = {}, src = {}, maxNow = null) {
  const out = { max: Number(src.max) || 0, per: src.per ?? "", formula: src.formula ?? "" };
  // A pool (0.10.75: Patron Favour) only where either side has one, so an unchanged feature stays unchanged.
  if (src.pool || old.pool) out.pool = src.pool ?? "";
  const max = Number.isFinite(maxNow) && maxNow !== null ? maxNow : out.max;
  const had = Number(old.max) || 0;
  const value = Number(old.value) || 0;
  out.value = !had && !old.formula ? max : Math.max(0, Math.min(value, max));
  return out;
}

/** A kit's features from the compendium, keeping uses left (and a picked attribute) where a feature is still there. */
export function kitFeaturesFrom(oldFeatures = [], srcFeatures = []) {
  return (srcFeatures ?? []).map(f => {
    const nf = clone(f);
    const old = (oldFeatures ?? []).find(x => x.name === f.name);
    if (old && nf.uses) nf.uses.value = Math.max(0, Math.min(Number(old.uses?.value) || 0, Number(nf.uses.max) || 0));
    if (old?.abilityChoice?.value && nf.abilityChoice?.options?.includes(old.abilityChoice.value)) nf.abilityChoice.value = old.abilityChoice.value;
    if (old?.abilityChoice?.moved && nf.abilityChoice) nf.abilityChoice.moved = old.abilityChoice.moved;
    if (old?.weaponChoice?.value?.length && nf.weaponChoice) nf.weaponChoice.value = [...old.weaponChoice.value];
    return nf;
  });
}

/**
 * The mechanical fields of a feat, feature, kit, ancestry, spell or action, replaced from its compendium entry (an
 * object `src` with `type` and `system`). `maxNow` is what a uses formula gives on the owner. Returns an update (empty
 * when nothing differs, so a second run changes nothing).
 *
 * A field is replaced only while it still matches its fingerprint (flags.arneyan.synced); one that doesn't is the
 * GM's edit and stays (its name goes in `report.kept`). An item with no fingerprints at all (added before they
 * existed) follows `legacy`: "update" replaces, "skip" leaves it (and sets `report.unstamped`). `force` replaces
 * every field whatever the fingerprints say ("Update these anyway"). Keep my edits always wins.
 */
export function refreshFrom(item, src, { maxNow = null, legacy = "update", force = false, report = null } = {}) {
  const upd = {};
  if (!item || !src || !REFRESH.has(item.type) || item.type !== src.type || item.flags?.[SYS]?.keepCustom) return upd;
  // The stored data, not what data preparation made of it (a uses formula's maximum, a clamped value).
  const s = item._source?.system ?? item.system ?? {}, o = src.system ?? {};
  const stamps = item._source?.flags?.[SYS]?.synced ?? item.flags?.[SYS]?.synced ?? null;
  const unstamped = !stamps || typeof stamps !== "object";
  if (unstamped && legacy === "skip" && !force) {
    // Nothing to tell an edit from the release it came with: only if anything would change does it count.
    const probe = refreshFrom(item, src, { maxNow, legacy: "update" });
    if (Object.keys(probe).some(k => k.startsWith("system."))) { if (report) report.unstamped = true; return {}; }
    // Already the same as the compendium: nothing to lose, so it just gets its fingerprints.
    return probe;
  }
  const next = { ...(unstamped ? {} : stamps) };
  const kept = [];
  // A blank weapon scope on one side only is no difference (stored rules have it, an older entry may not).
  // A blank uses pool (0.10.75) is no difference either: the schema fills it in on every stored item.
  const plainIf = (k, v) => (k === "features" ? mechView("features", v) : ["rules", "applies", "auras"].includes(k) ? plainRules(v)
    : k === "uses" && v && typeof v === "object" ? (({ pool, luck, ...rest }) => ({ ...rest, ...(pool ? { pool } : {}), ...(luck ? { luck } : {}) }))(v) : v);
  const set = (k, v) => {
    if (same(plainIf(k, s[k]), plainIf(k, v))) { next[k] = fingerprint(k, v); return; }
    // Changed by hand since it arrived (or since the last update): keep it, and its old fingerprint.
    if (!force && !unstamped && stamps[k] !== undefined && !matchesStamp(k, s[k], stamps[k])) {
      // Listed only when the compendium changed more than its layout (the copy's own text read in its place).
      const asBefore = k === "features" ? (laidOutFeatures(v, s[k]) ?? v) : v;
      if (!matchesStamp(k, v, stamps[k]) && !matchesStamp(k, asBefore, stamps[k])) kept.push(k);
      return;
    }
    upd[`system.${k}`] = clone(v);
    next[k] = fingerprint(k, v);
  };
  for (const k of FIELDS) if (o[k] !== undefined && k in s) set(k, o[k]);
  // No longer a switch (Power Attack, HB 0.10.198): not left on.
  // A copy whose rules someone edited keeps its switch: without it they'd be always on.
  if (upd["system.toggle"] === false) {
    if (!same(plainIf("rules", upd["system.rules"] ?? s.rules), plainIf("rules", o.rules))) { delete upd["system.toggle"]; if (stamps?.toggle !== undefined) next.toggle = stamps.toggle; else delete next.toggle; }
    else if (s.active) upd["system.active"] = false;
  }
  // An attribute picked already stays, if the new options still have it.
  if (o.abilityChoice !== undefined && "abilityChoice" in s) {
    const opts = o.abilityChoice?.options ?? [];
    set("abilityChoice", { options: opts, value: opts.includes(s.abilityChoice?.value) ? s.abilityChoice.value : "", moved: s.abilityChoice?.moved ?? "" });
  }
  // Weapons picked already stay (the player's choice, never the GM's edit); the compendium decides how many may be.
  if (o.weaponChoice !== undefined && "weaponChoice" in s) set("weaponChoice", { max: String(o.weaponChoice?.max ?? ""), value: [...(s.weaponChoice?.value ?? [])] });
  // Options picked already stay where the compendium still has them (Elemental Mastery's element).
  if (o.optionChoice?.options?.length && "optionChoice" in s) {
    const names = new Set(o.optionChoice.options.map(x => x?.name));
    let value = (s.optionChoice?.value ?? []).filter(v => names.has(v));
    // HB v0.10.70 (K131): Weapon Specialisation picks a weapon group now; a weapon picked before gives its group.
    if (!value.length && o.optionChoice.label === "Weapon group") value = groupsOfWeapons(s.weaponChoice?.value, names);
    set("optionChoice", { ...clone(o.optionChoice), value });
  }
  // A choice the compendium no longer asks on this item (0.10.66: Elemental Mastery (Improved) follows Elemental
  // Mastery's pick): cleared while nothing is picked on it, so the sheet stops asking.
  if (!o.optionChoice?.options?.length && s.optionChoice?.options?.length && !(s.optionChoice.value ?? []).length) set("optionChoice", { label: "", max: "", options: [], value: [] });
  if (o.uses !== undefined && "uses" in s) set("uses", usesFrom(s.uses, o.uses, maxNow));
  if (item.type === "kit" && Array.isArray(o.features)) set("features", kitFeaturesFrom(s.features, o.features));
  if (report && kept.length) report.kept = kept;
  // Record the fingerprints when they change (a first stamp, or a field updated), not on every run.
  if (!same(stamps, next)) upd[`flags.${SYS}.synced`] = next;
  return upd;
}

/**
 * 0.10.64 (B-F6): a deity's or patron's alignment and wiki page, filled in where the kit copy has none. Only blanks are
 * filled, so it runs beside the fingerprinted refresh (even for older items the GM chose to leave), and a GM's own
 * alignment stays. Not for a kit with "Keep my edits".
 */
export function kitFill(item, src) {
  const upd = {};
  if (item?.type !== "kit" || src?.type !== "kit" || item.flags?.[SYS]?.keepCustom) return upd;
  const s = item._source?.system ?? item.system ?? {}, o = src.system ?? {};
  const f = item._source?.flags?.[SYS] ?? item.flags?.[SYS] ?? {};
  // Once only (flags.arneyan.alignFilled), and never over what the GM put back: a GM who clears it later keeps it clear.
  const back = f.putBack ?? [];
  if (o.alignment && !String(s.alignment ?? "").trim() && !f.alignFilled && !back.includes("system.alignment")) {
    upd["system.alignment"] = o.alignment;
    upd[`flags.${SYS}.alignFilled`] = true;
  }
  const wiki = src.flags?.[SYS]?.wiki;
  if (wiki && !f.wiki) upd[`flags.${SYS}.wiki`] = wiki;
  // A kit that casts with another attribute (HB 0.10.110: the Glamourwright's Charisma).
  if ((o.castingAbility ?? "") !== (s.castingAbility ?? "") && !back.includes("system.castingAbility")) upd["system.castingAbility"] = o.castingAbility ?? "";
  return upd;
}

/** A feature a kit granted (flags.arneyan.source "<kit id>.<index>"), refreshed from the kit's (new) features. */
export function refreshGranted(item, features, { maxNow = null, ...opts } = {}) {
  if (item?.type !== "ability" || item.flags?.[SYS]?.keepCustom) return {};
  const source = String(item.flags?.[SYS]?.source ?? "");
  const idx = Number(source.split(".").pop());
  const at = Number.isInteger(idx) && features?.[idx]?.name === item.name ? idx : (features ?? []).findIndex(x => x?.name === item.name);
  // Books v0.10.56 (R-B59): a kit's feature that moved in its list keeps following it (its source names the new
  // place), and one whose name is gone from the list is the feature now in its place, renamed ("Maritime Strike" is
  // Tideblade's Unsteady Ground).
  const slot = at >= 0 ? at : (Number.isInteger(idx) && features?.[idx] ? idx : -1);
  const f = slot >= 0 ? features[slot] : null;
  if (!f) return {};
  const upd = refreshFrom(item, { type: "ability", system: f }, { maxNow, ...opts });
  if (at < 0 && f.name) upd.name = f.name;
  if (slot !== idx && source.includes(".")) upd[`flags.${SYS}.source`] = `${source.slice(0, source.lastIndexOf("."))}.${slot}`;
  // Its level as the kit now gives it (the Wild Warden's Nature Magic moved from 1st to 5th).
  if (Number(f.level) && Number(f.level) !== Number((item._source?.system ?? item.system)?.level)) upd["system.level"] = Number(f.level);
  return upd;
}

/** The uses maximum a formula from `srcUses` gives on this actor (null without one). */
function maxOn(actor, item, srcUses) {
  if (!actor || !srcUses?.formula) return null;
  return formulaUsesFor(actor, { type: item.type, name: item.name, system: { className: item.system?.className ?? "", uses: { ...srcUses } } });
}

export function registerMigration() {
  game.settings.register(SYS, "migratedTo", { scope: "world", config: false, type: String, default: "" });
  game.settings.register(SYS, "migrateRetry", { scope: "world", config: false, type: Object, default: {} });
  Hooks.once("ready", () => runMigration().catch(err => console.warn("Arneyan | migration", err)));
  // The GM's report: "Update these anyway" for the items whose edits were kept.
  Hooks.on("renderChatMessageHTML", (message, html) => {
    const btn = html?.querySelector?.(".arn-migrate-force");
    if (!btn || !game.user.isGM) return;
    if (message.getFlag(SYS, "migrateForced")) { btn.disabled = true; btn.innerHTML = '<i class="fa-solid fa-check"></i> Updated'; return; }
    btn.addEventListener("click", async () => {
      btn.disabled = true;
      const uuids = message.getFlag(SYS, "migrateKept") ?? [];
      const changed = [];
      const res = await forceUpdate(uuids, { changed, version: message.getFlag(SYS, "migrateVersion") ?? null });
      await message.update({ [`flags.${SYS}.migrateForced`]: true,
        [`flags.${SYS}.migrateChanged`]: [...new Set([...(message.getFlag(SYS, "migrateChanged") ?? []), ...changed])] });
      ui.notifications.info(`Updated ${res} item${res === 1 ? "" : "s"} from the compendiums.`);
    });
  });
  // 0.10.182 (Kieran, 7 Dec: "updated items should stay updated"): no more putting back. An older report's button goes.
  Hooks.on("renderChatMessageHTML", (message, html) => {
    for (const el of html?.querySelectorAll?.(".arn-migrate-putback") ?? []) {
      const meta = el.previousElementSibling;
      if (meta?.classList?.contains("arn-card-meta") && /keeps a copy/.test(meta.textContent ?? "")) meta.remove();
      el.remove();
    }
  });
}

const plain = d => (typeof d?.toObject === "function" ? d.toObject() : d);
const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

/**
 * Every update for one set of items (an actor's, or the Items directory), in one batch. `notes` collects the items
 * whose edits were kept ({ uuid, label, fields }) and counts those added before fingerprints (`unstamped`).
 */
export async function updatesFor(items, actor, fetch, { legacy, force = false, forceIds = null, notes }) {
  const updates = [];
  const kitFeatures = new Map();
  // Kits first: the features they granted follow the kit's new list.
  const ordered = [...items].sort((a, b) => Number(b.type === "kit") - Number(a.type === "kit"));
  for (const i of ordered) {
    const uuid = sourceOf(i);
    const src = uuid ? plain(await fetch(uuid)) : null;
    const report = {};
    let upd = {};
    if (src) {
      // Feats, features, kits, ancestries, spells and actions only through the fingerprinted refresh (an area the
      // GM cleared stays cleared); gear gets its empty fields filled, unless Keep my edits is ticked.
      if (REFRESH.has(i.type)) upd = refreshFrom(i, src, { maxNow: maxOn(actor, i, src.system?.uses), legacy, force: force || !!forceIds?.has(i.id), report });
      else if (!i.flags?.[SYS]?.keepCustom) upd = fillFrom(i, src);
      // A feature the books renamed in place (the same compendium entry) takes the new name, unless it was renamed by
      // hand: the Ki options find their pool by name.
      const rn = RENAMED_FEATURES[uuid];
      if (rn && [rn[0]].flat().includes(i.name) && !i.flags?.[SYS]?.keepCustom) upd.name = rn[1];
      // A monster's copy carries its frequency ("Time Stop (1/day)"): it keeps it (HB 0.10.110's renamed spells).
      else if (rn && i.type === "spell" && !i.flags?.[SYS]?.keepCustom) {
        const m = String(i.name).match(/^(.*?)(\s*\((?:at will|\d+\/day)\))$/i);
        if (m && [rn[0]].flat().includes(m[1])) upd.name = rn[1] + m[2];
      }
      if (i.type === "kit") Object.assign(upd, kitFill(i, src));
      if (i.type === "spell") Object.assign(upd, spellFieldsFill(i, src));
      // The features a kit granted follow the kit as it will be: the compendium's list if the kit takes it, or the
      // kit's own list if it keeps an edit (or is left as it was).
      if (i.type === "kit") kitFeatures.set(i.id, clone(upd["system.features"] ?? (i._source?.system ?? i.system)?.features ?? []));
      // The new layout of the same words (not while the GM is still to be asked about older items).
      const back = i.flags?.[SYS]?.putBack ?? [];
      if (!i.flags?.[SYS]?.keepCustom && !report.unstamped) {
        const d = !back.includes("system.description") && layoutFrom((i._source?.system ?? i.system)?.description, src.system?.description);
        if (d) upd["system.description"] = d;
        if (i.type === "kit") {
          const now = upd["system.features"] ?? (i._source?.system ?? i.system)?.features;
          const laid = laidOutFeatures(now, src.system?.features);
          if (laid) {
            upd["system.features"] = laid;
            kitFeatures.set(i.id, clone(laid));
            // A stamp that matched before still matches (its words are the same): stamped again in the new form.
            const synced = upd[`flags.${SYS}.synced`] ?? i._source?.flags?.[SYS]?.synced;
            if (synced && typeof synced === "object" && matchesStamp("features", now, synced.features)) upd[`flags.${SYS}.synced`] = { ...synced, features: fingerprint("features", laid) };
          }
        }
      }
    } else if (i.type === "ability" && kitFeatures.has(i.flags?.[SYS]?.grantedBy)) {
      const features = kitFeatures.get(i.flags[SYS].grantedBy);
      const idx = Number(String(i.flags[SYS].source ?? "").split(".").pop());
      const f = features[idx]?.name === i.name ? features[idx] : features.find(x => x.name === i.name);
      upd = refreshGranted(i, features, { maxNow: maxOn(actor, i, f?.uses), legacy, force: force || !!forceIds?.has(i.id), report });
      // A kit the books renamed (books v0.10.56): its features name it as their class, so they take its new name too.
      const kitNow = actor?.items?.get?.(i.flags[SYS].grantedBy);
      const krn = kitNow ? RENAMED_FEATURES[sourceOf(kitNow)] : null;
      if (krn && [krn[0]].flat().includes(String((i._source?.system ?? i.system)?.className ?? ""))) upd["system.className"] = krn[1];
      const d = !i.flags?.[SYS]?.keepCustom && !report.unstamped && !(i.flags?.[SYS]?.putBack ?? []).includes("system.description") && layoutFrom((i._source?.system ?? i.system)?.description, f?.description);
      if (d) upd["system.description"] = d;
    } else if (i.type === "ability" && actor && !i.flags?.[SYS]?.toggleSet && !i.flags?.[SYS]?.keepCustom) {
      // 0.10.54: a Shifter's lineage counts only while shifted, as a switch with its uses (Batch 8). One granted
      // before gets the switch, its uses and its rules once (flags.arneyan.toggleSet); a GM's own rules stay.
      const anc = actor.items?.get?.(i.flags?.[SYS]?.grantedBy);
      const ancUuid = anc?.type === "ancestry" ? sourceOf(anc) : null;
      const ancSrc = ancUuid ? plain(await fetch(ancUuid)) : null;
      const ch = ancSrc?.system?.choice;
      const o = (ch?.options ?? []).find(x => x?.toggle && `${ch.label}: ${x.name}` === renameOphidian(i.name));
      if (o && !(i._source?.system ?? i.system)?.toggle) {
        const short = String(o.name).replace(/\s*\(.*\)$/, "");
        upd["system.toggle"] = true;
        upd["system.active"] = false;
        if (o.uses) upd["system.uses"] = { ...o.uses, value: maxOn(actor, i, o.uses) ?? o.uses.value };
        if (!((i._source?.system ?? i.system)?.rules ?? []).length && o.rules?.length) upd["system.rules"] = o.rules.map(r => ({ ...r, label: r.label || short }));
        if (o.optionChoice && !((i._source?.system ?? i.system)?.optionChoice?.options ?? []).length) upd["system.optionChoice"] = clone(o.optionChoice);
        upd[`flags.${SYS}.toggleSet`] = true;
        upd[`flags.${SYS}.shiftSet`] = SHIFT_REWORK;
      }
    }
    // Books v0.10.46 (W4, L72): the Shifter lineage Ophidian-Sslyth is "Ophidian", same rules. Renamed in place (a
    // GM's own wording of its bite note stays; the system's own takes the new name).
    // The lineage's feature, and the Shifter ancestry item ("Shifter (Ophidian-Sslyth)", its choice flag).
    if (actor && i.type === "ancestry" && OPHIDIAN.test(String(i.flags?.[SYS]?.ancestry?.choice ?? ""))) upd[`flags.${SYS}.ancestry.choice`] = renameOphidian(i.flags[SYS].ancestry.choice);
    if (actor && i.type === "ancestry" && OPHIDIAN.test(i.name)) upd.name = renameOphidian(i.name);
    if (i.type === "ability" && actor && OPHIDIAN.test(i.name) && !i.flags?.[SYS]?.keepCustom) {
      upd.name = renameOphidian(i.name);
      const cur = (i._source?.system ?? i.system)?.rules ?? [];
      if (cur.some(r => OLD_SSLYTH_RULES.has(`${r.key}|${r.value}`))) upd["system.rules"] = cur.map(r => (OLD_SSLYTH_RULES.has(`${r.key}|${r.value}`) ? { ...r, value: renameOphidian(r.value).replace(/^Sslyth:/, "Ophidian:"), label: r.label ? renameOphidian(r.label) : r.label } : (r.label ? { ...r, label: renameOphidian(r.label) } : r)));
      const desc = (i._source?.system ?? i.system)?.description;
      if (typeof desc === "string" && OPHIDIAN.test(desc)) upd["system.description"] = renameOphidian(desc);
    }
    // 0.10.79 (books v0.10.37, K39): a Shifter's shift is once per encounter and lasts it; Longtooth knocks Prone and
    // the Ophidian bite Poisons. A lineage feature switched over in 0.10.54 takes the new uses and rules once
    // (flags.arneyan.shiftSet), where its rules are still the system's own. A Shifter granted as a switch from 0.10.54 on
    // never had toggleSet, so being a switch is enough (only a Shifter lineage option is one).
    if (i.type === "ability" && actor && (i.flags?.[SYS]?.toggleSet || (i._source?.system ?? i.system)?.toggle) && i.flags?.[SYS]?.shiftSet !== SHIFT_REWORK && !i.flags?.[SYS]?.keepCustom) {
      const anc = actor.items?.get?.(i.flags?.[SYS]?.grantedBy);
      const ancUuid = anc?.type === "ancestry" ? sourceOf(anc) : null;
      const ancSrc = ancUuid ? plain(await fetch(ancUuid)) : null;
      const ch = ancSrc?.system?.choice;
      const o = (ch?.options ?? []).find(x => x?.toggle && `${ch.label}: ${x.name}` === renameOphidian(i.name));
      if (o) {
        const short = String(o.name).replace(/\s*\(.*\)$/, "");
        const cur = (i._source?.system ?? i.system)?.rules ?? [];
        const ours = r => (o.rules ?? []).some(n => n.key === r.key && String(n.value) === String(r.value)) || LEGACY_SHIFT_RULES.has(`${r.key}|${r.value}`);
        if (cur.every(ours)) upd["system.rules"] = (o.rules ?? []).map(r => ({ ...r, label: r.label || short }));
        if (o.uses) upd["system.uses"] = { ...o.uses, value: maxOn(actor, i, o.uses) ?? o.uses.value };
        // Beasthide's resisted type (books v0.10.38, K45): the sheet asks for it ("Choose option").
        if (o.optionChoice && !((i._source?.system ?? i.system)?.optionChoice?.options ?? []).length) upd["system.optionChoice"] = clone(o.optionChoice);
        upd[`flags.${SYS}.shiftSet`] = SHIFT_REWORK;
      }
    }
    if (report.kept?.length) notes.kept.push({ uuid: i.uuid, label: actor ? `${actor.name}: ${i.name}` : i.name, fields: report.kept });
    if (report.unstamped) { notes.unstamped += 1; notes.unstampedActors.add(actor?.id ?? "items"); }
    if (Object.keys(upd).length) updates.push({ _id: i.id, ...upd });
  }
  return updates;
}

/** Is a rule one the system applies (not a reminder note)? */
const autoRule = r => !!r?.key && !String(r.key).startsWith("note.");
/**
 * What an update makes automatic that wasn't (Crushing Blow's note turning into its reroll; a spell gaining its
 * effect or aura): true when the item had no applied rule with a key it has now, or gains effects or auras.
 */
export function becameAutomatic(before = {}, upd = {}) {
  if (Array.isArray(upd["system.rules"])) {
    const had = new Set((before.rules ?? []).filter(autoRule).map(r => r.key));
    if (upd["system.rules"].some(r => autoRule(r) && !had.has(r.key))) return true;
  }
  for (const k of ["applies", "auras"]) if (Array.isArray(upd[`system.${k}`]) && upd[`system.${k}`].length && !(before[k] ?? []).length) return true;
  return false;
}

/**
 * The old put-back copies and marks to clear (pure): an update entry for each item that still has one. A copy
 * (flags.arneyan.before) goes, and so does a "put back" mark (flags.arneyan.putBack), so an item the GM once put back
 * follows the books again.
 */
export function copiesToClear(items) {
  return (items ?? []).filter(i => { const f = (i._source ?? i).flags?.[SYS] ?? {}; return f.before !== undefined || f.putBack !== undefined; })
    .map(i => ({ _id: i.id ?? i._id, ...unset(`flags.${SYS}.before`), ...unset(`flags.${SYS}.putBack`) }));
}

/**
 * What an update changed, for the GM's report: adds to `notes.changed` (uuids) and `notes.automatic`. Updated items stay
 * updated (Kieran, 7 Dec 2026): 0.10.25 to 0.10.181 also kept a copy of what an update replaced, so it could be put
 * back; 0.10.182 keeps none, and a world update clears the old copies.
 */
export function keepCopies(items, updates, version, notes = null, label = null) {
  for (const u of updates) {
    const keys = Object.keys(u).filter(k => k.startsWith("system."));
    if (!keys.length) continue;
    const item = items.find(i => i.id === u._id);
    if (!item) continue;
    const src = item._source ?? item;
    if (!notes) continue;
    notes.changed?.push(item.uuid);
    if (notes.automatic && becameAutomatic(src.system ?? {}, u)) {
      const who = label ?? item.parent?.name ?? "Items directory";
      (notes.automatic[who] ??= []).push(item.name);
    }
  }
  return updates;
}


function mergeNotes(notes, mine) {
  if (!notes) return;
  notes.changed?.push(...mine.changed);
  if (notes.automatic) for (const [who, names] of Object.entries(mine.automatic)) (notes.automatic[who] ??= []).push(...names);
}

const ABILITY_KEYS = ["str", "dex", "con", "int", "wis", "cha"];

/**
 * Books v0.10.5: monsters have attribute scores. A Bestiary monster copied into the world before then (all six at 10)
 * takes the stat block's scores, each save still at the old book's number (half HD, +2 if good; an edited save
 * stays), and its skills if it has none. Once per monster. Returns { update, skills, changed } or null.
 */
export function scoresFrom(actor, src) {
  if (!actor || !src || actor.flags?.[SYS]?.scoresFilled) return null;
  const mine = actor.system?.abilities ?? {}, theirs = src.system?.abilities ?? {};
  const value = (a, k) => Number(a?.[k]?.value ?? a?.[k]) || 0;
  const update = { [`flags.${SYS}.scoresFilled`]: true };
  // Scores only onto a sheet still at all 10s; then each save still at the old book's number takes the new one (a
  // save the GM changed stays). A sheet whose scores the GM set keeps its saves too.
  if (ABILITY_KEYS.every(k => value(mine, k) === 10)) {
    for (const k of ABILITY_KEYS) if (value(theirs, k) !== 10) update[`system.abilities.${k}.value`] = value(theirs, k);
    const before = src.flags?.[SYS]?.savesBefore;
    if (before) for (const k of ["fort", "ref", "will"]) {
      const now = Number(src.system?.saves?.[k]) || 0;
      if (Number(actor.system?.saves?.[k]) === Number(before[k]) && now !== Number(before[k])) update[`system.saves.${k}`] = now;
    }
  }
  const items = actor.items?.contents ?? actor.items ?? [];
  const has = items.some?.(i => i.type === "skill");
  const srcItems = src.items?.contents ?? src.items ?? [];
  const skills = has ? [] : srcItems.filter(i => i.type === "skill").map(i => {
    const d = typeof i.toObject === "function" ? i.toObject() : foundry.utils.deepClone(i);
    delete d._id;
    return d;
  });
  return { update, skills, changed: Object.keys(update).length > 1 || skills.length > 0 };
}

/** One pass over the world: every character's and monster's items, then the Items directory. */
async function pass(fetch, opts) {
  let items = 0, world = 0, stamped = 0;
  const actors = opts.actorIds ?? new Set();
  const count = ups => ups.filter(u => Object.keys(u).some(k => k.startsWith("system.") || k === "name")).length;
  const only = opts.only ?? null;
  for (const actor of game.actors) {
    if (only && !only.actors.has(actor.id)) continue;
    try {
      const updates = await updatesFor(actor.items.contents, actor, fetch, opts);
      // Monsters from the Bestiary: their abilities' auras (Fire Aura, Fear Aura), matched by name.
      // (A companion or mount kept from the Bestiary names its monster in flags.arneyan.bestiary.)
      const msrc = actor._stats?.compendiumSource ?? actor.flags?.core?.sourceId ?? actor.flags?.[SYS]?.bestiary ?? "";
      if (actor.type === "npc" && typeof msrc === "string" && msrc.startsWith(`Compendium.${SYS}.monsters.`)) {
        const m = await fetch(msrc);
        for (const i of actor.items) {
          const o = m?.items?.find(x => x.name === i.name && x.type === i.type);
          // Once (a monster added before auras existed); one the GM took the aura off, or marked Keep my edits, stays.
          if (o?.system?.auras?.length && !i.system.auras?.length && !i.flags?.[SYS]?.aurasFilled && !i.flags?.[SYS]?.keepCustom && !updates.some(u => u._id === i.id)) updates.push({ _id: i.id, "system.auras": o.system.auras, [`flags.${SYS}.aurasFilled`]: true });
          // An ability that has gained a rule (0.10.68, M&T v0.10.30: Parry is the first melee attack against it each
          // round at Disadvantage): the rule and the book's new wording for it, once; edits and put-back as above.
          else if (o?.system?.rules?.length && !(i.system.rules ?? []).length && !i.flags?.[SYS]?.rulesFilled && !i.flags?.[SYS]?.keepCustom && !updates.some(u => u._id === i.id)) updates.push({ _id: i.id, "system.rules": o.system.rules, "system.description": o.system.description ?? i.system.description, [`flags.${SYS}.rulesFilled`]: true });
        }
        const sc = scoresFrom(actor, m);
        if (sc) {
          // Skills first: the flag that stops a second try is written only once they're on.
          if (sc.skills.length) await actor.createEmbeddedDocuments("Item", sc.skills, { arneyanGrant: true, arneyanMigration: true });
          await actor.update(sc.update, { arneyanMigration: true });
          if (sc.changed) { opts.notes?.scored?.push({ id: actor.id, name: actor.name }); actors.add(actor.id); }
        }
      }
      if (!updates.length) continue;
      // Listed only once the update went through.
      const mine = { changed: [], automatic: {} };
      keepCopies(actor.items.contents, updates, opts.version, mine, actor.name);
      await actor.updateEmbeddedDocuments("Item", updates, { arneyanForce: true, arneyanMigration: true });
      mergeNotes(opts.notes, mine);
      const n = count(updates);
      items += n; stamped += updates.length - n; if (n) actors.add(actor.id);
      if (opts.notes?.failed) opts.notes.failed = opts.notes.failed.filter(f => f.id !== actor.id);
    } catch (err) {
      console.warn(`Arneyan | migration: ${actor.name}`, err);
      if (opts.notes?.failed && !opts.notes.failed.some(f => f.id === actor.id)) opts.notes.failed.push({ id: actor.id, name: actor.name });
    }
  }
  if (!only || only.items) {
    try {
      const updates = await updatesFor(game.items.contents, null, fetch, opts);
      if (updates.length) {
        const mine = { changed: [], automatic: {} };
        keepCopies(game.items.contents, updates, opts.version, mine, "Items directory");
        await Item.updateDocuments(updates, { arneyanMigration: true }); world = count(updates); stamped += updates.length - world;
        mergeNotes(opts.notes, mine);
      }
      if (opts.notes?.failed) opts.notes.failed = opts.notes.failed.filter(f => f.id !== "items");
    } catch (err) {
      console.warn("Arneyan | migration: Items directory", err);
      if (opts.notes?.failed && !opts.notes.failed.some(f => f.id === "items")) opts.notes.failed.push({ id: "items", name: "the Items directory" });
    }
  }
  return { items, actors: actors.size, world, stamped };
}

/** Ask the GM what to do with items added before fingerprints: "update" or "skip". */
async function askLegacy(n, actors, version) {
  const res = await foundry.applications.api.DialogV2.wait({
    window: { title: `Arneyan ${version}: older items`, icon: "fa-solid fa-arrows-rotate" }, classes: ["arneyan"], position: { width: 460 },
    content: `<p>${n} item${n === 1 ? "" : "s"} on ${actors} sheet${actors === 1 ? "" : "s"} came from the compendiums before this version, and the compendiums have changed since. They were added before the system kept track of edits, so it can't tell whether you changed their rules.</p>
      <p><strong>Update them</strong> to bring their rules, effects, uses, saves and areas up to date (names, descriptions and uses left stay; any rule you changed by hand on them is replaced). <strong>Leave them</strong> to keep them exactly as they are; you'll be asked again after the next update. Items with "Keep my edits" ticked are never changed.</p>`,
    buttons: [{ action: "update", label: "Update them", icon: "fa-solid fa-arrows-rotate", default: true }, { action: "skip", label: "Leave them" }],
    rejectClose: false
  }).catch(() => null);
  return res === "update" ? "update" : "skip";
}

/**
 * Run the update if this world hasn't had it for this version yet (the active GM only). `legacy` decides items added
 * before fingerprints without asking ("update" or "skip"). Returns { items, actors, world, kept, unstamped }.
 */
/**
 * The latest version whose books changed class feature lists: 0.10.65 (books v0.10.22 and v0.10.23, B7: new levels),
 * then 0.10.68 (books v0.10.25 to v0.10.30, R-B7 and K19 to K24: Commands, Performance and Channel Divinity pools, renamed and
 * always-on features), then 0.10.75 (books v0.10.32, K28 and K29: the Warlock's Patron Favour, the Monk's Iron Mind,
 * Sorcerer Metamagic at 1st), then 0.10.79 (books v0.10.36, K36: the Witch's Cauldron Brews; v0.10.38: First Blood), then 0.10.81
 * (books v0.10.41 to v0.10.43, K48 and K51: about 30 new class features), 0.10.111, then 0.10.126 (HB v0.10.86 to
 * v0.10.89, the class rebuild: level cap 20, Renown at 10th and 15th, new 13th and 17th features, features moved from
 * 21st to 24th down to 20th and below). A world coming from before it runs `classRework` once.
 */
/** HB 0.10.110 (R-S56): spells whose level, concentration, range or area the books changed. The refresh doesn't copy
 * those fields, so world copies (on characters and monsters) take them once, unless Keep my edits is ticked:
 * Dispel Illusion, Dispel Magic, Feeblemind, Greater Phantasmal Force, Displaced Image, Veil. */
export const SPELL_FIELDS_0210 = new Set(["PhMkojxFFzsctTL6", "1Cb6U9s3sOq0u5Mp", "teHIr9w7eqL9Po3G", "EuxBJLZa7X31h7rz", "9Y4JhamjGL6foZwt", "yTisRd2rHKaPAIp4"]);
/** HB 0.10.114 (R-S57 to R-S59): Bigby's Hand (Interposing Hand's entry, now one spell of four uses) is concentration. */
export const SPELL_FIELDS_0214 = new Set(["QVzdNF6DNXCpICzW"]);
export function spellFieldsFill(item, src) {
  if (item?.type !== "spell" || !src || item.flags?.[SYS]?.keepCustom) return {};
  const id = String(item._stats?.compendiumSource ?? item.flags?.core?.sourceId ?? "").split(".").pop();
  const flag = SPELL_FIELDS_0210.has(id) ? "spells0210" : SPELL_FIELDS_0214.has(id) ? "spells0214" : null;
  if (!flag || item.flags?.[SYS]?.[flag]) return {};
  const s = item._source?.system ?? item.system ?? {}, o = src.system ?? {};
  const upd = { [`flags.${SYS}.${flag}`]: true };
  for (const k of ["level", "concentration", "range", "area"]) if (o[k] !== undefined && JSON.stringify(s[k]) !== JSON.stringify(o[k])) upd[`system.${k}`] = clone(o[k]);
  return upd;
}

export const CLASS_REWORK = "0.10.183";   // 0.10.183, HB v0.10.160 and v0.10.161: Spell Sight improves, Two servants at 17th. Before: 0.10.180, HB v0.10.159: the Spellblade's slots to 7th level. Before: 0.10.179, HB v0.10.157 and v0.10.158: Blade Ascendant twice a day, the Necromancer's Spell Progression line. Before: 0.10.178, HB v0.10.154 to v0.10.156: the Necromancer writes its slots (Open Slot, Grave Slot), Hexed Blow, Blade Ascendant. Before: 0.10.177, HB v0.10.143 to v0.10.153: the Spellblade rework (Vancian, Blade Style, Steel and Spell, Blade Ascendant, Ironclad), named Extra Attacks, Prototype Surge. Before: 0.10.174, HB v0.10.140 to v0.10.142: the Wizard rework (R-S79). Before: 0.10.170, HB v0.10.138: the Chain's Call the Rabble, Pact Summons the Chain's alone, Drake's Fury's 9th-level line. Before: 0.10.167: a Warlock's Eldritch Invocations at 1st (its Pact's two invocations, F-R29). Before: 0.10.160, HB v0.10.124: Drake's Followers splits Drake's Instincts from Drake's Fury. Before: 0.10.148, HB v0.10.110: Illusionist and Wizard slot tables (15th to 18th), the Illusionist's always-prepared spells, the Glamourwright's Charisma. Before: 0.10.147, HB v0.10.108: the Chain's Unbroken Chain (9th) and Two servants (15th) swap places. Before: 0.10.146, Deadly Shot at 5th; 0.10.143, the Swashbuckler and Archer rebuilt, the Chain's Arrival kit entries
/** 0.10.167: an ancestry's weapon of choice (Half-Elf, Human) gets its pick on the sheet. */
export const TRAIT_WEAPONS = "0.10.167";
/** 0.10.169: a Warlock's Path and Pact spells, always known, are on the sheet (Kieran, 6 Dec). */
export const WARLOCK_SPELLS = "0.10.206";   // 0.10.169: Path and Pact spells granted; 0.10.206: the Sculptor's Wall of Force and Disintegrate (runs once more)
/** 0.10.156: a kit's Reshapes line that swaps a class feature ("Armoured Fury takes Thick Hide's place") now replaces it. */
export const KIT_REPLACES = "0.10.157";   // 0.10.156: kit swaps listed; 0.10.157: Patron's Change claws added too (runs once more for both)

/**
 * The class features a character still has that one of its kits now replaces (QoL Batch D review): names, for the
 * world update's card (the GM deletes them; nothing is taken away by itself). A kit's feature counts from its level.
 */
export function kitReplacedNames(actor) {
  const items = [...(actor?.items ?? [])];
  const out = new Set();
  for (const kit of items.filter(i => i.type === "kit")) {
    const kc = String(kit.system?.className ?? "").toLowerCase();
    const cls = items.find(i => i.type === "class" && kc && i.name.toLowerCase().startsWith(kc));
    if (!cls) continue;
    const lvl = Number(cls.system?.levels) || 0;
    for (const f of kit.system?.features ?? []) {
      if (!f?.replaces || f.replaces === f.name || (Number(f.level) || 1) > lvl) continue;
      if (items.some(i => i.type === "ability" && i.name === f.replaces && i.flags?.[SYS]?.grantedBy === cls.id)) out.add(f.replaces);
    }
  }
  return [...out];
}

/** The Shifter's lineage rework (books v0.10.37, K39), and the rules it replaces that the system set before. */
export const SHIFT_REWORK = "0.10.79";
/** 0.10.81 (books v0.10.40, K47): solos lose Legendary Resistance (solo.mjs gives the new rules). */
export const SOLO_REWORK = "0.10.81";
/** M&T v0.10.75 (B-F69, R-F33): solos fight in phases (no Bloodied), with their type's villain actions. */
export const PHASE_REWORK = "0.10.109";

/**
 * A world monster that the Bestiary marks Solo (pure, for tests): what to change so it matches M&T v0.10.75. `actor` the
 * world copy, `m` the Bestiary's. Returns { update, drop, add } or null: its Solo fields, description and phase HP (current
 * HP too if it was full or is now above the new maximum), the old villain actions out and the new ones in. A copy the GM
 * marked Keep my edits keeps its villain actions.
 */
export function phaseRework(actor, m) {
  if (!m?.system?.details?.isSolo) return null;
  const d = m.system.details;
  const hp = actor.system?.attributes?.hp ?? {};
  const newMax = Number(m.system.attributes?.hp?.max) || 0;
  const update = { "system.details.isSolo": true, "system.details.soloType": d.soloType ?? "", "system.details.soloHalves": !!d.soloHalves,
    "system.details.description": d.description ?? actor.system?.details?.description ?? "", ...(actor.flags?.[SYS]?.bloodied !== undefined ? unset(`flags.${SYS}.bloodied`) : {}) };
  if (newMax && Number(hp.max) !== newMax) {
    update["system.attributes.hp.max"] = newMax;
    if (Number(hp.value) >= Number(hp.max) || Number(hp.value) > newMax) update["system.attributes.hp.value"] = newMax;
  } else if (newMax && Number(hp.value) > newMax) update["system.attributes.hp.value"] = newMax;
  const isVa = i => !!(i.flags?.[SYS]?.villainAction);
  const items = [...(actor.items ?? [])];
  // Already the Bestiary's three (an unlinked token whose base actor was just updated): leave its items alone.
  const same = items.filter(isVa).map(i => i.name).join("|") === [...(m.items ?? [])].filter(isVa).map(i => i.name).join("|");
  const keep = same || items.some(i => isVa(i) && i.flags?.[SYS]?.keepCustom);
  const drop = keep ? [] : items.filter(isVa).map(i => i.id ?? i._id);
  const add = keep ? [] : [...(m.items ?? [])].filter(isVa).map(i => (i.toObject ? i.toObject() : foundry.utils.deepClone(i)));
  for (const a of add) delete a._id;
  if (same && actor.isToken) delete update["system.details.description"];
  return { update, drop, add, marks: bloodiedMarks(actor) };
}
/** The old Bloodied markers on any creature (the rule and its icon are gone). */
export const bloodiedMarks = actor => [...(actor.effects ?? [])].filter(e => [...(e.statuses ?? [])].includes("bloodied") || e.flags?.[SYS]?.bloodied).map(e => e.id ?? e._id);

/** 0.10.117 (Keeps & Kingdoms v0.5.4, B-F76): the Kingfissure Worm is on Running a Solo: 110 HP a phase, not 375. */
export const KK_SOLO = "0.10.117";
/** The worm's two lines that spoke of Bloodied (its GM line and Three Tongues), and what v0.5.4 prints. */
const KK_SOLO_TEXT = [["leaves when it's Bloodied and has eaten", "leaves once it has changed phase and eaten"],
  ["Bloodied doesn't regrow them", "A phase change doesn't regrow them"]];
const kkSoloText = h => KK_SOLO_TEXT.reduce((t, [a, b]) => t.split(a).join(b), String(h ?? ""));
/**
 * A world copy of a Keeps & Kingdoms creature the book moved onto Running a Solo (pure, for tests). `actor` the world
 * copy, `m` the compendium's, `was` the HP the book gave before. Returns { update, items } or null.
 * - HP: only a copy whose own (stored) maximum is still the old one changes; one the GM gave its own HP keeps it. Current
 *   HP follows if it was full or is now above the new maximum. An unlinked token whose actor was just updated keeps
 *   its own current HP, so that comes down to the new maximum too.
 * - Text: the two sentences that spoke of Bloodied are swapped where they still stand; the rest of the description and
 *   any edits stay. Not on an unlinked token, whose actor carries the text.
 */
export function kkSoloHp(actor, m, was = 375) {
  if (!m?.system?.details?.isSolo) return null;
  const hp = actor.system?.attributes?.hp ?? {};
  const newMax = Number(m.system?.attributes?.hp?.max) || 0;
  if (!newMax || newMax === was) return null;
  const stored = Number(actor._source?.system?.attributes?.hp?.max ?? hp.base ?? hp.max);
  const update = {}, items = [];
  if (stored === was) {
    update["system.attributes.hp.max"] = newMax;
    if (Number(hp.value) >= Number(hp.max) || Number(hp.value) > newMax) update["system.attributes.hp.value"] = newMax;
  } else if (actor.isToken && stored === newMax && Number(hp.value) > Math.max(newMax, Number(hp.max) || 0)) update["system.attributes.hp.value"] = newMax;
  if (!actor.isToken) {
    const desc = actor.system?.details?.description;
    if (typeof desc === "string" && kkSoloText(desc) !== desc) update["system.details.description"] = kkSoloText(desc);
    for (const i of actor.items ?? []) {
      const d = i.system?.description;
      if (typeof d === "string" && kkSoloText(d) !== d) items.push({ _id: i.id ?? i._id, "system.description": kkSoloText(d) });
    }
  }
  return Object.keys(update).length || items.length ? { update, items } : null;
}

/** Books v0.10.49 (K57): the Thief Skills reach existing Rogues and Assassins. */
export const THIEF_REWORK = "0.10.88";
/** Books v0.10.55 (R-B54): the Magus is the Spellblade. */
export const SPELLBLADE = "0.10.95";

/**
 * HB 0.10.95 (R-S18): eleven ancestries trade Darkvision 60ft for Low-Light Vision. The item update leaves an ancestry's
 * vision alone, so a world copy still on "Darkvision 60ft" takes "Low-Light", and so does a character's own senses
 * line where it is still that ancestry's old "Darkvision 60ft" (set when the ancestry was applied). Anything else
 * there is the GM's and stays.
 */
export const BOOKS_0195 = "0.10.136";   // the version the step ran at (kept: worlds already past it skip it)
export const LOW_LIGHT_ANCESTRIES = new Set(["8fDt6G3CKfEi2FFE", "QHcNshKXNlrHuPdc", "O4k3ieeKKu0n1cSg", "iPA3up5l6ictxIjK", "8qbjLEguWipsGDW8",
  "GncQZ7IeG92sBKW9", "6EcXJH1hl7Chebhv", "vzNzVYJRsNgCtMGN", "zNisi9VgUGbBth7H", "PtJo8m3MpGc3d8vQ", "EgSikDGm7KbLndot"].map(id => `Compendium.arneyan.ancestries.Item.${id}`));
const OLD_SIGHT = /^\s*Darkvision 60\s*ft\.?\s*$/i;
/**
 * HB v0.10.116 to 0.10.118 (R-S61 to R-S63): the ancestries' vision lines. As BOOKS_0195: a world copy of an ancestry
 * still on its old vision takes the new one, and so does the character's senses line where it is still that old vision
 * (set when the ancestry was applied); anything else there is the GM's. Water Genasi get Low-Light Vision on their
 * Caste feature, and a Tiefling's Family feature its family's vision (the Tiefling has none of its own now).
 */
export const VISION_0217 = "0.10.151";

/** Batch A of the QoL review (F-R20): ancestry traits' uses and buttons, natural weapons. */
export const ANCESTRY_0218 = "0.10.152";
/** The trait rule keys 0.10.152 brought (the migration adds only these). */
const NEW_TRAIT_RULES = new Set(["switch.temp", "reach", "crit.dice", "speed.fly"]);

/**
 * What an older character's ancestry traits lack that the ancestry now gives them (build_ancestry_choices.py POWERS):
 * uses (and what 1 Luck buys), buttons, saves, effects and new rules, filled in only where empty (nothing of the
 * player's is replaced); natural weapons (Bite, Horns) not on the sheet. `packAnc` is the compendium ancestry, `extras`
 * progression.mjs traitExtras. Returns { items: [updates], create: [new items], stray: [names] } or null. Pure.
 */
export function ancestryPowerFixes(actor, packAnc, extras, weapon) {
  const anc = [...(actor?.items ?? [])].find(i => i.type === "ancestry");
  if (!anc || !packAnc?.system) return null;
  const s = packAnc.system;
  const chose = anc.flags?.[SYS]?.ancestry?.choice ?? "";
  const o = (s.choice?.options ?? []).find(x => x.name === chose) ?? null;
  const mine = [...actor.items].filter(i => i.type === "ability" && i.system?.kind === "ancestry" && i.flags?.[SYS]?.grantedBy === anc.id);
  const items = [], create = [], stray = [];
  const fill = (item, want, rulesWanted = []) => {
    const u = {}, sys = item.system ?? {};
    if (want.uses && !(Number(sys.uses?.max) > 0)) u["system.uses"] = want.uses;
    else if (want.uses?.luck && !(Number(sys.uses?.luck) > 0)) u["system.uses.luck"] = want.uses.luck;
    if (want.activities?.length && !(sys.activities ?? []).length) u["system.activities"] = want.activities;
    if (want.applies?.length && !(sys.applies ?? []).length) u["system.applies"] = want.applies;
    for (const k of ["save", "damage", "damageType"]) if (want[k] && !sys[k]) u[`system.${k}`] = want[k];
    const have = sys.rules ?? [];
    const add = rulesWanted.filter(r => !have.some(h => h.key === r.key));
    if (add.length) {
      // A Beasthide's switch.temp replaces the old reminder of the same thing.
      const keep = add.some(r => r.key === "switch.temp") ? have.filter(h => !(h.key === "note.init" && /^Beasthide:/.test(String(h.value)))) : have;
      u["system.rules"] = [...keep, ...add];
    }
    if (Object.keys(u).length) items.push({ _id: item.id, ...u });
  };
  // Only the rules this update brought (a rule taken off on purpose before stays off).
  const fresh = rs => rs.filter(r => NEW_TRAIT_RULES.has(r.key) || (r.key === "adv.save" && r.label === "1st Generation"));
  for (const item of mine) {
    const t = (s.traitList ?? []).find(x => x.name === item.name);
    if (t) { fill(item, extras(t, o), fresh(t.rules ?? [])); continue; }
    if (o && item.name === `${s.choice.label}: ${o.name}`) { fill(item, extras(o, o), fresh(o.rules ?? []).map(r => ({ ...r, label: r.label || o.name.replace(/\s*\(.*\)$/, "") }))); continue; }
    // HB v0.10.118: a Genasi's caste lines were given to every Genasi as traits of their own (Earth, Water, Air).
    if (packAnc.name === "Genasi" && /^(Fire|Earth|Water|Air)$/.test(item.name)) stray.push(item.name);
  }
  // Natural weapons on a world character only (an unlinked token's copy follows its actor).
  if (!actor.isToken) for (const t of s.traitList ?? []) if (t.weapon && ![...actor.items].some(i => i.type === "weapon" && (i.name === t.weapon.name || i.flags?.[SYS]?.source === `${anc.id}.${t.weapon.name}`))) create.push(weapon(t.weapon, anc));
  return items.length || create.length || stray.length ? { items, create, stray } : null;
}
export const VISION_MOVES = new Map([
  ["8fDt6G3CKfEi2FFE", ["Low-Light", ""]],   // Aasimar
  ["QHcNshKXNlrHuPdc", ["Low-Light", ""]],   // Automaton
  ["jQFIAd0PYqAtCkwN", ["Darkvision 60ft", "Low-Light"]],   // Bugbear
  ["O4k3ieeKKu0n1cSg", ["Low-Light", ""]],   // Changeling
  ["agzKBkfci3I3olPw", ["Darkvision 120ft", "Deep darkvision 120ft"]],   // Deep Gnomes (Svirfneblin)
  ["iPA3up5l6ictxIjK", ["Low-Light", ""]],   // Dragonborn
  ["h0F3GCS8PATdW4UR", ["Darkvision 120ft", "Deep darkvision 120ft"]],   // Duergar
  ["8qbjLEguWipsGDW8", ["Low-Light", ""]],   // Firbolg
  ["GncQZ7IeG92sBKW9", ["Low-Light", ""]],   // Genasi
  ["vzNzVYJRsNgCtMGN", ["Low-Light", ""]],   // Goliath
  ["5fIRaLesUzrS5qrF", ["Darkvision 60ft", "Low-Light"]],   // Half-Orc
  ["hmLro81fkNsv3NaX", ["Darkvision 60ft", "Low-Light"]],   // Hobgoblin
  ["yUzVuriqqBmeInCn", ["Darkvision 90ft", "Darkvision 60ft"]],   // Kobold
  ["zNisi9VgUGbBth7H", ["Low-Light", ""]],   // Lizardfolk
  ["EgSikDGm7KbLndot", ["Low-Light", ""]],   // Minotaur
  ["mHBMnpKV78NL7K2s", ["Darkvision 120ft", "Deep darkvision 120ft"]],   // Nu'Dravi (Drow)
  ["JJjvnYFZ270EHrCL", ["Darkvision 60ft", "Low-Light"]],   // Orc
  ["llnGaa0xA8flx67x", ["Darkvision 60ft", ""]]   // Tiefling
].map(([id, v]) => [`Compendium.arneyan.ancestries.Item.${id}`, v]));
/** One sense as written, for comparing: "Darkvision 60 ft." and "darkvision 60" match, as do "Low-Light Vision" and "Low-Light". */
export const sightKey = s => String(s ?? "").trim().toLowerCase().replace(/\s+/g, " ").replace(/\s*(?:ft\.?|feet|foot)$/, "").replace(/^low[- ]light(?: vision)?$/, "low-light");
/**
 * { update, items } for one actor (or null; actor null for the Items directory): the senses line and the ancestry items.
 * In a senses line of several senses ("Darkvision 90ft, Tremorsense 10ft") only the old vision is swapped (or dropped).
 */
export function visionFix(actor, items = actor?.items ?? []) {
  const its = [];
  let update = {};
  let line = actor ? String((actor._source?.system ?? actor.system)?.details?.senses ?? "") : "";
  for (const i of [...items].filter(i => i.type === "ancestry" && VISION_MOVES.has(sourceOf(i)))) {
    const [was, now] = VISION_MOVES.get(sourceOf(i));
    if (sightKey((i._source?.system ?? i.system)?.vision) === sightKey(was)) its.push({ _id: i.id, "system.vision": now });
    if (!actor) continue;
    const parts = line.split(",").map(s => s.trim()).filter(Boolean);
    const at = parts.findIndex(p => sightKey(p) === sightKey(was));
    if (at < 0) continue;
    if (now) parts[at] = now; else parts.splice(at, 1);
    line = parts.join(", ");
    update = { "system.details.senses": line };
  }
  return its.length || Object.keys(update).length ? { update, items: its } : null;
}
/**
 * The ancestry features that gain a sense: a Water Genasi's "Caste: Water" (Low-Light) and a Tiefling's "Family: X"
 * (rulesFor(X), the family's vision). [{ _id, "system.rules" }], only for features without a sense rule yet.
 */
export function senseFeatureFixes(items, rulesFor = () => []) {
  const out = [];
  for (const i of items ?? []) {
    if (i.type !== "ability" || i.system?.kind !== "ancestry") continue;
    const rules = (i._source?.system ?? i.system)?.rules ?? [];
    if (rules.some(r => r?.key === "sense")) continue;
    let add = [];
    if (/^Caste:\s*Water\b/i.test(i.name)) add = [{ key: "sense", value: "Low-Light", when: "", label: "Ancestry" }];
    else { const m = /^Family:\s*(.+)$/.exec(i.name); if (m) add = rulesFor(m[1].trim()) ?? []; }
    if (add.length) out.push({ _id: i.id, "system.rules": [...rules, ...add] });
  }
  return out;
}
/** { update, items } for one actor (or null): the senses line and the ancestry items to change. */
export function lowLightFix(actor, items = actor?.items ?? []) {
  const anc = [...items].filter(i => i.type === "ancestry" && LOW_LIGHT_ANCESTRIES.has(sourceOf(i)));
  if (!anc.length) return null;
  const its = anc.filter(i => OLD_SIGHT.test(String((i._source?.system ?? i.system)?.vision ?? ""))).map(i => ({ _id: i.id, "system.vision": "Low-Light" }));
  const senses = actor ? String((actor._source?.system ?? actor.system)?.details?.senses ?? "") : "";
  const update = actor && OLD_SIGHT.test(senses) ? { "system.details.senses": "Low-Light" } : {};
  return its.length || Object.keys(update).length ? { update, items: its } : null;
}
/**
 * M&T 0.10.90 (R-S24, K312, R-F53): sixteen monsters change Level, and their saves follow it (half the Level plus the
 * attribute). A world copy (or an unlinked token's) still at the old Level takes the new one; each save still at its
 * old value takes the new one. A GM's own numbers stay.
 */
export const LEVELS_0190 = "0.10.138";
/**
 * M&T 0.10.109 and 0.10.110 (R-S95, R-S96): the Damage targets step up at Levels 11 and 17, and 22 monsters hit harder.
 * A world copy (or an unlinked token's) of a Bestiary monster takes the compendium's new damage on each attack or power
 * still at its old value (a GM's own numbers stay), and a solo's "as a normal creature" cap still at the old target
 * takes the new one.
 */
export const DAMAGE_0185 = "0.10.185";
const DAMAGE_RETUNE = {
  "Abominable Yeti": { "Claw ×2": "1d6+4" }, "Death Knight": { "Greatsword ×2": "2d6+4" },
  "Fire Giant": { Greatsword: "4d6+6", Boulder: "3d6+6" }, "Frost Giant": { "Two-handed axe": "4d6+6", Boulder: "3d8+6" },
  "Horned Devil": { Fork: "1d8+4", Tail: "1d8+4", "Hurl Flame": "4d6" }, Marid: { "Trident ×2": "1d6+4", "Water Jet": "6d6" },
  "Marsh Giant": { "Barbed harpoon": "4d6+6", "Thrown harpoon": "3d8+6" }, "Stone Giant": { Club: "4d6+6", Boulder: "3d8+6" },
  "Slaad, Grey": { "Greatsword ×2": "1d6+2", Claw: "1d10+2" }, Tyrannosaurus: { Bite: "2d12+3", Tail: "1d8+3" },
  ...Object.fromEntries(["Amethyst", "Blue", "Diabolic", "Empyreal", "Ghost", "Gold", "Magma", "Sapphire", "Silver", "Sovereign", "Underworld"]
    .map(c => [`${c} Dragon, Young`, { Bite: "2d8+1", "Claw ×2": "1d6+1" }])),
  "Shadow Dragon": { Bite: "2d8+1", "Claw ×2": "1d6+1" }
};
/** The changes for one world monster against its compendium entry `src`: { items, update } or null. Pure, for tests. */
export function damageRetune(actor, src) {
  if (!actor || !src) return null;
  const old = DAMAGE_RETUNE[src.name] ?? {};
  const items = [];
  for (const it of actor.items ?? []) {
    const was = old[it.name];
    if (!was || String(it.system?.damage ?? "") !== was || it.flags?.arneyan?.keepCustom) continue;
    const now = [...(src.items ?? [])].find(i => i.name === it.name && i.type === it.type);
    if (!now || now.system?.damage === was) continue;
    // A power's text: only its dice change, so a GM's own wording stays.
    const text = String(it.system?.description ?? "");
    items.push({ _id: it.id ?? it._id, "system.damage": now.system.damage,
      ...(it.type !== "weapon" && text.includes(was) ? { "system.description": text.split(was).join(now.system.damage) } : {}) });
  }
  const CAP = /(Damage target for its Level in a round \()(\d+)(\))/;
  const desc = String(actor.system?.details?.description ?? ""), want = CAP.exec(String(src.system?.details?.description ?? ""));
  const have = CAP.exec(desc);
  // Only a cap still at the old target for its Level (27 from 11th to 20th, then 28 to 30); a GM's own number stays.
  const lvl = Number(src.system?.level), oldCap = lvl >= 11 && lvl <= 20 ? 27 : { 21: 28, 22: 29, 23: 29, 24: 30 }[lvl];
  const update = have && want && have[2] !== want[2] && Number(have[2]) === oldCap && Number(actor.system?.level) === lvl
    ? { "system.details.description": desc.replace(CAP, `$1${want[2]}$3`) } : {};
  return items.length || Object.keys(update).length ? { items, update } : null;
}
export const LEVEL_MOVES = new Map([
  ["oz0Vpe42kH99pz15", [3, 4, {fort:1,ref:3,will:2}, {fort:2,ref:4,will:3}]],   // Allip
  ["b9YdEsbhMqT7c5Ov", [4, 5, {fort:2,ref:3,will:2}, {fort:2,ref:3,will:2}]],   // Apparition
  ["fkfBurPQ7wzfB7En", [4, 6, {fort:2,ref:3,will:3}, {fort:3,ref:4,will:4}]],   // Cult Fanatic
  ["Q45fAxS8bS2yHPk6", [8, 9, {fort:8,ref:4,will:3}, {fort:8,ref:4,will:3}]],   // Cyclops
  ["yTLJdRReZ2CxBfPf", [6, 5, {fort:7,ref:4,will:3}, {fort:6,ref:3,will:2}]],   // Galeb Duhr
  ["3GX6eqZuHN5aw0SL", [6, 7, {fort:4,ref:4,will:4}, {fort:4,ref:4,will:4}]],   // Gauth
  ["Kge2LkBLiPoIuIgv", [4, 5, {fort:3,ref:2,will:3}, {fort:3,ref:2,will:3}]],   // Hobgoblin Devastator
  ["onbhSHTvsnPThlLJ", [9, 10, {fort:9,ref:4,will:4}, {fort:10,ref:5,will:5}]],   // Mammoth
  ["drdU8DzdQav2Yfhf", [12, 13, {fort:12,ref:6,will:8}, {fort:12,ref:6,will:8}]],   // Marid
  ["SGZO41UbyGdg1mKj", [9, 11, {fort:4,ref:4,will:6}, {fort:5,ref:5,will:7}]],   // Mind Flayer Arcanist
  ["dibmNlPfRmbQ2uXC", [6, 8, {fort:3,ref:3,will:5}, {fort:4,ref:4,will:6}]],   // Mind Flayer
  ["tVCMF9K4GvnWrRT0", [3, 2, {fort:1,ref:4,will:1}, {fort:1,ref:4,will:1}]],   // Poisonous Snake Swarm
  ["pFPCASJFbihizrJF", [6, 7, {fort:5,ref:3,will:4}, {fort:5,ref:3,will:4}]],   // Polar Bear
  ["3IMAV8i56kD1XWrD", [3, 2, {fort:1,ref:3,will:0}, {fort:1,ref:3,will:0}]],   // Quipper Swarm
  ["re2chA2w3NulWRO1", [5, 4, {fort:3,ref:1,will:2}, {fort:3,ref:1,will:2}]],   // Rhinoceros
  ["Ann0qGTyhpKyFGDL", [6, 7, {fort:5,ref:3,will:2}, {fort:5,ref:3,will:2}]]   // Slaad, Red
].map(([id, v]) => [`Compendium.arneyan.monsters.Actor.${id}`, v]));
/** The update for one monster actor (or null): ('system.level', 'system.saves.x'). */
export function levelMove(actor) {
  // Actors from the Monsters pack (not one of the item packs sourceOf knows).
  const src = [actor?._stats?.compendiumSource, actor?.flags?.core?.sourceId, actor?.baseActor?._stats?.compendiumSource].find(x => typeof x === "string" && LEVEL_MOVES.has(x));
  const mv = src && LEVEL_MOVES.get(src);
  if (!mv) return null;
  const [from, to, oldSv, newSv] = mv;
  const sys = actor._source?.system ?? actor.system ?? {};
  if (Number(sys.level) !== from) return null;
  const up = { "system.level": to };
  for (const k of ["fort", "ref", "will"]) if (Number(sys.saves?.[k]) === oldSv[k] && oldSv[k] !== newSv[k]) up[`system.saves.${k}`] = newSv[k];
  return up;
}

/** HB 0.10.95 and M&T 0.10.89: gone from the books (their ids aren't reused). A world's copies are named, not deleted. */
export const GONE_0195 = new Map([["Compendium.arneyan.spells.Item.UtjRPPHpnuJ813iR", "Open/Close (Mage Hand now does it)"],
  ["Compendium.arneyan.spells.Item.nkbTY84hVJUkgLEG", "Dismissal (Banishment is on the Paladin's list)"], ["Compendium.arneyan.feats.Item.jhJ7Tl00cgGly3kl", "Blood Magic (Cross-Trained replaces it)"],
  ["Compendium.arneyan.equipment.Item.9Ov7HWkacmSOq9va", "Ring of Swimming"], ["Compendium.arneyan.equipment.Item.D3zrYB5V334tdj2P", "Ring of Jumping"]]);

/** HB 0.10.112 to 0.10.114 (R-S58, R-S59): spells folded into another (build/data/spell_renames.json "merged"). Their
 * world copies are named for the GM, not deleted; the old name still finds the spell they joined. */
export const SPELLS_0214 = "0.10.149";
/** HB 0.10.182 (K446): Cyric is cut from Arneyan. A character with his kit is named for the GM (choose another god). */
export const DEITIES_0208 = "0.10.208";
export const GONE_0208 = new Map([["Compendium.arneyan.kits.Item.O8daK30vKLCtDu9F", "Deity: Cyric (Cleric) is cut from the Handbook; choose another deity"],
  ["Compendium.arneyan.kits.Item.zCftzVqHZkGwzOQ1", "Deity: Cyric (Paladin) is cut from the Handbook; choose another deity"]]);
/**
 * HB 0.10.190 to 0.10.193 (K459, K461 to K463, R-S123, R-S124): what these items do changed with their words (a damaging cantrip halves
 * on a save, the Wild-born's burst), and the main pass changes only what they do. So a copy that still has the last
 * book's words exactly takes the new ones; one anyone reworded, or marked Keep my edits, stays. A Sorcerer's slot table
 * that is still the old book's takes the new one (two 7th-level slots at 15th).
 * HB 0.10.194 to 0.10.197 (K466 to K469, R-S125): the class, ancestry and feat checks the same way: Clerics' and Druids'
 * slot tables, the gods' perks, kits, class features and feats; an ancestry also takes its new traits and choices.
 */
export const BOOK_WORDS = "0.10.217";
// A list with its blank fields dropped: the schema fills them in on a stored copy, an entry may not have them.
const asList = v => (v ?? []).map(x => Object.fromEntries(Object.entries(x ?? {}).filter(([, y]) => y !== "" && y !== null && y !== undefined && y !== false && y !== 0)));
/** Does this copy do what the book's entry does now (its save, damage, uses, rules and options)? Then its words can say so. */
export function doesAsBook(s = {}, o = {}) {
  const v = x => String(x ?? "");
  return ["save", "saveEffect", "damage", "damageType"].every(k => v(s[k]) === v(o[k]))
    && (Number(s.uses?.max) || 0) === (Number(o.uses?.max) || 0) && v(s.uses?.per) === v(o.uses?.per)
    && ["rules", "activities"].every(k => fingerprint(k, asList(s[k])) === fingerprint(k, asList(o[k])));
}
/** The updates for one set of items (an actor's or the Items directory's), as [{ _id, ... }] with `names`. */
export async function bookWords(items, fetch, marks = OLD_WORDS, slots = OLD_SLOTS) {
  const updates = [], names = [];
  const list = [...(items ?? [])];
  for (const i of list) {
    if (i.flags?.[SYS]?.keepCustom) continue;
    const s = i._source?.system ?? i.system ?? {};
    const uuid = i.type === "class" ? classSource(i) : compendiumSourceOf(i);
    let key = uuid, at = -1, from = uuid;
    // A feature a kit gave: the kit's entry, and its place in the kit's list.
    if (!uuid && i.type === "ability" && i.flags?.[SYS]?.grantedBy) {
      const kit = list.find(k => k.type === "kit" && (k.id ?? k._id) === i.flags[SYS].grantedBy);
      from = kit ? compendiumSourceOf(kit) : null;
      at = Number(String(i.flags[SYS].source ?? "").split(".").pop());
      key = from && Number.isInteger(at) ? `${from}#${at}` : null;
    }
    // What an unidentified item passes for (a Vacuous Grimoire reads as a blank spellbook) changes with it.
    const guise = `${key}#unidentified`;
    if (!key || !(key in marks || key in slots || guise in marks)) continue;
    const upd = {};
    const src = plain(await fetch(from));
    const book = at >= 0 ? src?.system?.features?.[at] : src?.system;
    const text = book?.description;
    // Only where the main pass gave it the new rules too: an older item the GM left, or a rule he edited, keeps the
    // words that go with it.
    const now = i.type === "class" || (i.type === "kit" ? (book?.features ?? []).every((f, n) => doesAsBook(s.features?.[n], f)) : doesAsBook(s, book));
    if (typeof text === "string" && now && [marks[key] ?? []].flat().includes(textMark(s.description)) && s.description !== text) upd["system.description"] = text;
    const looks = book?.unidentifiedDescription;
    if (typeof looks === "string" && now && [marks[guise] ?? []].flat().includes(textMark(s.unidentifiedDescription)) && s.unidentifiedDescription !== looks) upd["system.unidentifiedDescription"] = looks;
    // An ancestry whose words are the book's also takes its new traits and choices (what applying it again gives).
    if (i.type === "ancestry" && upd["system.description"]) for (const k of ["traitList", "choice"]) if (src?.system?.[k] !== undefined) upd[`system.${k}`] = clone(src.system[k]);
    if (slots[key] && s.slotTable && [slots[key]].flat().includes(hash(s.slotTable)) && Array.isArray(src?.system?.slotTable)) upd["system.slotTable"] = clone(src.system.slotTable);
    if (!Object.keys(upd).length) continue;
    updates.push({ _id: i.id ?? i._id, ...upd });
    names.push(i.name);
  }
  return { updates, names };
}

/** HB 0.10.197 (K469, R-S125): the ancestry traits on characters' sheets take the book's new words and rules. */
export const ANCESTRY_0215 = "0.10.215";
/** A trait's text as marked: an apostrophe or & stored as an entity reads the same. */
export const traitMark = desc => textMark(String(desc ?? "").replace(/&#0?39;|&#x27;|&apos;/gi, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&"));
/** A trait whose place another takes (its name now), by the ancestry. */
const TRAIT_RENAMES = { "Half-Elf": { "Advantage on social checks with both humans…": "Choose Your Blood" } };
/** Traits the book added, given to characters who have the ancestry already. */
const TRAIT_NEW = { "Half-Elf": ["Choose Your Blood"], Shifter: ["Beast Kin"] };
/** What an untouched trait's rules said before: [key, the old `when` or value, the new key if another]. The new rule replaces it. */
const TRAIT_OLD_RULES = [["adv.save", "vs forced shutdown, disable or override"], ["note.check", "Wildhunt (shifted): you follow a scent trail up to a day old with no check."],
  ["adv.skill", "Perception or Survival involving scent or tracking", "note.check"]];
/**
 * What a character's ancestry traits need so they read and work as the book does now. A trait anyone reworded, or marked
 * Keep my edits, stays as it is. `packAnc` is the compendium ancestry, `extras` progression.mjs traitExtras, `marks` the
 * older texts by "<ancestry uuid>#<trait>". Returns { items, create, names } or null. Pure.
 */
export function ancestryTraitFixes(actor, packAnc, extras, marks = OLD_WORDS) {
  const anc = [...(actor?.items ?? [])].find(i => i.type === "ancestry");
  const s = packAnc?.system;
  if (!anc || !s) return null;
  const uuid = packAnc.uuid ?? `Compendium.${SYS}.ancestries.Item.${packAnc._id ?? packAnc.id}`;
  const html = t => `<p>${esc(t)}</p>`;
  const opts = s.choice?.options ?? [];
  const chosen = opts.find(x => x.name === anc.flags?.[SYS]?.ancestry?.choice) ?? null;
  const renames = TRAIT_RENAMES[packAnc.name] ?? {};
  const mine = [...actor.items].filter(i => i.type === "ability" && i.system?.kind === "ancestry" && i.flags?.[SYS]?.grantedBy === anc.id);
  const items = [], create = [], names = [], have = new Set(mine.map(i => i.name));
  const srcFlag = name => ({ [`flags.${SYS}.source`]: `${anc.id}.${name}` });
  for (const item of mine) {
    if (item.flags?.[SYS]?.keepCustom) continue;
    const sys = item._source?.system ?? item.system ?? {};
    if (!(marks[`${uuid}#${item.name}`] ?? []).includes(traitMark(sys.description))) continue;
    const to = renames[item.name];
    if (to && have.has(to)) continue;
    const opt = opts.find(x => `${s.choice.label}: ${x.name}` === item.name);
    const t = opt ?? (s.traitList ?? []).find(x => x.name === (to ?? item.name));
    if (!t) continue;
    const x = extras(t, opt ?? chosen), u = { "system.description": html(t.text) };
    if (to) {
      Object.assign(u, { name: to, ...srcFlag(to) });
      if (x.optionChoice) u["system.optionChoice"] = clone(x.optionChoice);
      have.add(to);
    }
    // The breath weapon's damage, a Boast's period, an option's words: only where still as the system gave them.
    if (x.damage && sys.damage === "@level" && x.damage !== sys.damage) u["system.damage"] = x.damage;
    if (x.uses?.per && sys.uses?.per && x.uses.per !== sys.uses.per && Number(sys.uses.max) === Number(x.uses.max)) u["system.uses.per"] = x.uses.per;
    const acts = sys.activities ?? [];
    if (x.activities?.length && acts.length === x.activities.length && acts.every((a, n) => a.name === x.activities[n].name) && acts.some((a, n) => a.text !== x.activities[n].text)) u["system.activities"] = acts.map((a, n) => ({ ...a, text: x.activities[n].text }));
    const rules = sys.rules ?? [];
    const swapped = rules.map(r => {
      const old = TRAIT_OLD_RULES.find(([k, was]) => k === r.key && (r.when === was || String(r.value) === was));
      const now = old ? (t.rules ?? []).find(n => n.key === (old[2] ?? r.key)) : null;
      return now ? { ...r, key: now.key, value: now.value, when: now.when ?? "" } : r;
    });
    // A copy from before the trait had its rules, uses or buttons gets them with the words that name them.
    if (!rules.length && t.rules?.length) u["system.rules"] = clone(t.rules).map(r => (opt ? { ...r, label: r.label || String(opt.name).replace(/\s*\(.*\)$/, "") } : r));
    else {
      // (A Water Genasi had its sight but not yet its Resistance.)
      const all = [...swapped, ...(t.rules ?? []).filter(r => r.key === "resist" && !swapped.some(x => x.key === "resist"))];
      if (!same(rules, all)) u["system.rules"] = all;
    }
    if (x.uses && !(Number(sys.uses?.max) > 0) && !sys.uses?.formula) u["system.uses"] = clone(x.uses);
    for (const k of ["activities", "applies"]) if (x[k]?.length && !(sys[k] ?? []).length) u[`system.${k}`] = clone(x[k]);
    for (const k of ["save", "damage", "damageType"]) if (x[k] && !sys[k]) u[`system.${k}`] = x[k];
    items.push({ _id: item.id ?? item._id, ...u });
    names.push(to ?? item.name);
  }
  // Not on an unlinked token, whose copy follows its actor.
  if (!actor.isToken) for (const name of TRAIT_NEW[packAnc.name] ?? []) {
    const t = (s.traitList ?? []).find(x => x.name === name);
    if (!t || have.has(name)) continue;
    create.push({ name, type: "ability", img: anc.img, system: { description: html(t.text), kind: "ancestry", level: 1, className: anc.name, rules: clone(t.rules ?? []), ...clone(extras(t, chosen)) },
      flags: { [SYS]: { grantedBy: anc.id, source: `${anc.id}.${name}` } } });
    names.push(name);
  }
  return items.length || create.length ? { items, create, names } : null;
}

/** HB 0.10.196 (R-S125): features the book added to a kit, given to characters who have the kit already. */
export const KIT_NEW_0215 = "0.10.215";
const KIT_NEW = { "Compendium.arneyan.kits.Item.GARmKRgAYwPXPANC": ["Heave Together"] };
/** The places ("<kit id>.<index>") of a kit's new features this character lacks. Pure. */
export function newKitFeatures(actor, kit, wanted = KIT_NEW) {
  const names = wanted[sourceOf(kit)] ?? [];
  if (!names.length || kit.flags?.[SYS]?.keepCustom) return new Set();
  const have = new Set([...actor.items].filter(i => i.flags?.[SYS]?.grantedBy === kit.id).map(i => i.name));
  return new Set((kit.system?.features ?? []).map((f, n) => (names.includes(f.name) && !have.has(f.name) ? `${kit.id}.${n}` : null)).filter(Boolean));
}

/**
 * HB 0.10.189 (K452, R-S122): a god's kit is its favoured weapon, tenet and perk, and its Domain's or Holy Order's power
 * and standing; the god's own Granted Power is gone. A character's deity kit takes the compendium's features in place
 * (its name and id stay), the features it granted go, and the new ones come, with a line for the GM.
 */
export const DEITIES_0211 = "0.10.211";
/** The deity kits on an actor still in the old form, with the items they granted (pure, for tests). */
export function oldDeityKits(actor) {
  const items = [...(actor?.items ?? [])];
  return items.filter(i => i.type === "kit" && /^Deity:/i.test(String(i.name ?? ""))).map(kit => {
    const granted = items.filter(i => i.flags?.[SYS]?.grantedBy === (kit.id ?? kit._id));
    const feats = (kit._source?.system ?? kit.system)?.features ?? [];
    const old = !feats.some(f => /^Perk \(/.test(f?.name ?? "")) || granted.some(i => /^Granted Power \(/.test(String(i.name ?? "")))
      || !feats.some(f => /^(Domain|Order) Power \(/.test(f?.name ?? "")) || !granted.some(i => /^(Domain|Order) Power \(/.test(String(i.name ?? "")));
    return old ? { kit, granted } : null;
  }).filter(Boolean);
}
/** The GM's line for one actor's kit: what went and what came. */
export function deityLine(actorName, kitName, gone, added) {
  return `${actorName} (${godName(kitName)}): ${gone.length ? `${nameList(gone)} replaced by ` : "now has "}${nameList(added)}`;
}
/** "Deity: Ilmater (The Winter's Solace) (Cleric)" reads "Ilmater"; an Aspect "Sehanine Moonbow". */
function godName(kitName) {
  return String(kitName).replace(/^Deity:\s*/i, "").split(" (")[0].trim();
}
/** The compendium's features, words and badge for a deity kit, stamped as the compendium's so later updates reach it. */
function deityKitData(src) {
  return { "system.features": src.system.features, "system.description": src.system.description,
    [`flags.${SYS}`]: { ...(src.flags?.[SYS] ?? {}), synced: stampOf("kit", src.system) } };
}

/**
 * The 0.10.211 step (run before the main update pass, so the pass finds these kits already new): each old deity kit on
 * these actors takes its compendium entry's features, words and badge, the items it granted go (any marked Keep my
 * edits stay), and the kit's features are granted again. A kit marked Keep my edits, or not linked to the compendium,
 * is left as it is. Items-directory copies take the kit's new data. A line per kit in notes.deities.
 */
export async function deityKitUpdate(actors, fetch, syncKitFeatures, notes, worldItems = []) {
  const line = t => (notes.deities ??= []).push(t);
  for (const actor of actors ?? []) {
    for (const { kit, granted } of oldDeityKits(actor)) {
      const who = `${actor.name} (${godName(kit.name)})`;
      if (kit.flags?.[SYS]?.keepCustom) { line(`${who}: kit marked Keep my edits, left as it was; drop the god's kit from the compendium on again to update it`); continue; }
      const src = sourceOf(kit) ? (await fetch(sourceOf(kit)))?.toObject?.() : null;
      if (!src?.system?.features?.length) { line(`${who}: kit not linked to the compendium, left as it was; drop the god's kit from the compendium on again to update it`); continue; }
      try {
        await kit.update(deityKitData(src), { arneyanMigration: true });
        const kept = granted.filter(i => i.flags?.[SYS]?.keepCustom);
        const drop = granted.filter(i => !i.flags?.[SYS]?.keepCustom);
        if (drop.length) await actor.deleteEmbeddedDocuments("Item", drop.map(i => i.id), { arneyanGrant: true, arneyanMigration: true });
        // A kept one stays as the GM's own ability, off the kit's slots, so the new features are all granted.
        if (kept.length) await actor.updateEmbeddedDocuments("Item", kept.map(i => ({ _id: i.id, ...unset(`flags.${SYS}.source`), ...unset(`flags.${SYS}.grantedBy`) })), { arneyanMigration: true });
        // Granted as the class update grants (quiet, no choices asked), so they're stamped as the compendium's.
        const added = await syncKitFeatures(actor, actor.items.get(kit.id) ?? kit, { arneyanGrant: true, arneyanNoChoice: true, arneyanQuiet: true });
        line(deityLine(actor.name, kit.name, drop.map(i => i.name), added ?? []) + (kept.length ? ` (kept, as marked Keep my edits: ${nameList(kept.map(i => i.name))})` : ""));
      } catch (err) {
        console.warn(`Arneyan | ${actor.name}: ${kit.name}`, err);
        line(`${who}: the update failed partway; delete the kit and drop the god's kit from the compendium on again`);
      }
    }
  }
  for (const kit of worldItems ?? []) {
    if (kit?.type !== "kit" || !/^Deity:/i.test(String(kit.name ?? "")) || kit.flags?.[SYS]?.keepCustom || !oldDeityKits({ items: [kit] }).length) continue;
    const src = sourceOf(kit) ? (await fetch(sourceOf(kit)))?.toObject?.() : null;
    if (!src?.system?.features?.length) continue;
    try { await kit.update(deityKitData(src), { arneyanMigration: true }); line(`Items directory: ${kit.name} updated`); }
    catch (err) { console.warn(`Arneyan | Items directory: ${kit.name}`, err); }
  }
}

/**
 * Lines naming the world's copies of items the books dropped (pure, for tests): `gone` maps a compendium uuid to its line.
 * An unlinked token counts only the items of its own (its delta's), not those it inherits from its actor, which the
 * actor's line already names.
 */
export function goneCopies(actors = [], tokens = [], items = [], gone = new Map()) {
  const out = [];
  for (const a of actors ?? []) for (const i of a.items ?? []) if (gone.has(compendiumSourceOf(i))) out.push(`${a.name}: ${gone.get(compendiumSourceOf(i))}`);
  for (const t of tokens ?? []) for (const i of t.delta?.items ?? []) if (gone.has(compendiumSourceOf(i))) out.push(`${t.name} (token): ${gone.get(compendiumSourceOf(i))}`);
  for (const i of items ?? []) if (gone.has(compendiumSourceOf(i))) out.push(`Items directory: ${gone.get(compendiumSourceOf(i))}`);
  return [...new Set(out)];
}
export const GONE_0214 = new Map([["Compendium.arneyan.spells.Item.ZFhwUhijKSXifKDv", "Obscuring Mist (now part of Fog Cloud)"], ["Compendium.arneyan.spells.Item.XrmsybBWPBZqdXgI", "Wraithform (now part of Gaseous Form)"], ["Compendium.arneyan.spells.Item.jJVzFOCcwnam91Vg", "Detect Neutrality (now part of Detect Alignment)"], ["Compendium.arneyan.spells.Item.KPQcsntSmUxX7swM", "Bigby's Clenched Fist (now part of Bigby's Hand)"], ["Compendium.arneyan.spells.Item.iNAM5iNqmZOQBlWw", "Bigby's Crushing Hand (now part of Bigby's Hand)"]]);

/**
 * The renames a Magus's items need (class name, Kits "(Magus)", and every system.className that names it, kit-granted
 * features' "Battle Caster (Magus)" included): [{ _id, ... }] for updateEmbeddedDocuments or updateDocuments.
 */
export function spellbladeRenames(items) {
  const re = /\bMagus\b/g;
  const out = [];
  for (const i of items ?? []) {
    const upd = {};
    if (i.type === "class" && i.name === "Magus") upd.name = "Spellblade";
    if (i.type === "kit" && /\(Magus\)$/.test(i.name ?? "")) upd.name = i.name.replace(/\(Magus\)$/, "(Spellblade)");
    // The same books: the Minotaur's Goring Charge is Horn Charge (a granted trait from an imported character).
    if (i.type === "ability" && i.name === "Goring Charge") upd.name = "Horn Charge";
    const cn = String((i._source?.system ?? i.system)?.className ?? "");
    if (/\bMagus\b/.test(cn)) upd["system.className"] = cn.replace(re, "Spellblade");
    if (Object.keys(upd).length) out.push({ _id: i.id ?? i._id, ...upd });
  }
  return out;
}
/** The Bestiary's own Legendary Resistance abilities among these items (ids): name and its old words, not a GM's own. */
export function dropLegendary(items) {
  return [...(items ?? [])].filter(i => i.type === "ability" && i.name === "Legendary Resistance"
    && /when it fails a save it may succeed instead/i.test(String(i.system?.description ?? "").replace(/<[^>]+>/g, ""))).map(i => i.id);
}
/**
 * 0.10.184 (The Mortal Limit): a character's stored scores above 20 move their excess to beyond (at most 10, on top of
 * any already there), with a note. The update, or null when nothing is above 20. Pure, for tests.
 */
export function beyondCarry(actor) {
  if (actor?.type !== "character") return null;
  const src = actor._source?.system?.abilities ?? actor.system?.abilities ?? {};
  const up = {};
  for (const [k, a] of Object.entries(src)) {
    const v = Number(a?.value) || 0;
    if (v <= 20) continue;
    up[`system.abilities.${k}.value`] = 20;
    up[`system.abilities.${k}.beyond`] = Math.min(10, (Number(a.beyond) || 0) + v - 20);
    if (!String(a.beyondNote ?? "").trim()) up[`system.abilities.${k}.beyondNote`] = "carried over from before the Mortal Limit (0.10.184)";
  }
  return Object.keys(up).length ? up : null;
}

/** Class features books v0.10.38 renamed in place (B-F25, K45 and Fable M5): compendium entry -> [old name, new name]. */
export const RENAMED_FEATURES = Object.fromEntries([
  // HB v0.10.160: the Spellblade's 13th-level Spell Sight is now Spell Sight improves (Spell Sight itself joined Spellstrike at 1st).
  ["H9npeSWa7O18xSch", "Spell Sight", "Spell Sight improves"],
  ["EEd86TSRn8QJQNK3", "Stun Attack", "Ki"], ["waqGtTczSTgFSdmM", "Body of Iron", "Ki: Body of Iron"], ["gH5YblxxKBxOtKQK", "Death Strike", "Ki: Death Strike"],
  ["LsWKxgs0ZtOLLPCd", "Fascinate (Charisma)", "Performance: Fascinate"],
  ["UTIrytRZu4fYc46O", "Sorcerer's Spark", "Wild Surge improves"], ["oJxxsvpo4WgI1u92", "Sorcerer's Spark (Improved)", "Wild Surge improves"],
  // HB v0.10.76 to v0.10.78: renamed, same id.
  ["G0I66J8JwKVyGyGR", "Arcane Analysis", "Arcane Analysis (Intelligence)"], ["x4BNaAofsl6URL2V", "Legend Lore (Charisma)", "Bardic Lore (Charisma)"],
  ["wZQ5eWYv2qvnVPGB", "Renown: Lodge of the March", "Renown: The Lodge"], ["lLoBEobcT6Ny5jhw", "3rd-Level Features", "Patron Boon (Curse)"],
  ["86ZftZ9zHtUjJ2lv", "7th-Level Features", "Patron Boon (Physical Change)"], ["Hg7eZciRYQeAHuNg", "Evil Eye", "Far Hex"],
  ["ISiPTJE3KZ0U5ZxJ", "Patron Boon (Buff) improves", "Patron's Recipe improves"],
  // HB v0.10.145 and v0.10.148: Extra Attacks with their own names; Blade Style replaces War Magic.
  ["1EXUcbGsNsp8hgFQ", "Extra Attack", "Cutting Verse"], ["2TigRpnh59PKb8Z0", "Extra Attack", "Righteous Blow"],
  ["RdF8p3K5XMvVVQOp", "Extra Attack (Battle Priest only)", "Divine Blow (Battle Priest only)"],
  ["IlnhFgJFRPISlsAf", "Extra Attack", "Steel and Spell"], ["hqB8ZkPxk79nkJGu", "War Magic", "Blade Style"]
].map(([id, from, to]) => [`Compendium.${SYS}.class-features.Item.${id}`, [from, to]]));
// Books v0.10.41 (K49): the Warlock's Hex spell is Malediction (the Witch's Hex feature keeps its name).
RENAMED_FEATURES[`Compendium.${SYS}.spells.Item.0zqPnCOdDm0Tb4IW`] = ["Hex", "Malediction"];
// Renamed spells, HB 0.10.110 to 0.10.114 (R-S56, R-S58, R-S59; build/data/spell_renames.json).
RENAMED_FEATURES[`Compendium.${SYS}.spells.Item.AQrHYMRn6oDA17KZ`] = ["Magic Missile", "Jorhim's Magic Missile"];
RENAMED_FEATURES[`Compendium.${SYS}.spells.Item.7HR2PiOVhrNBSQMq`] = ["Arcane Eye", "Talithaln's Arcane Eye"];
RENAMED_FEATURES[`Compendium.${SYS}.spells.Item.VdasPug6iHfrOl21`] = ["Mislead", "Odile's Mislead"];
RENAMED_FEATURES[`Compendium.${SYS}.spells.Item.5hER9G7OSUDbnEfc`] = ["Wall of Force", "Halvard's Wall of Force"];
RENAMED_FEATURES[`Compendium.${SYS}.spells.Item.kU2XAL9NNqNtyJ7S`] = ["Globe of Invulnerability", "Kas'zin's Globe of Invulnerability"];
RENAMED_FEATURES[`Compendium.${SYS}.spells.Item.plviZS0VEOdMNLkC`] = ["Disintegrate", "Orrin's Disintegrate"];
RENAMED_FEATURES[`Compendium.${SYS}.spells.Item.K5yC38tndzb5KEst`] = ["Chain Lightning", "Zolaeir's Chain Lightning"];
RENAMED_FEATURES[`Compendium.${SYS}.spells.Item.SAtF0LNwzwEv6Wrg`] = ["Delayed Blast Fireball", "Hoshiro's Delayed Blast Fireball"];
RENAMED_FEATURES[`Compendium.${SYS}.spells.Item.Cmj74cHCLZMh8sB7`] = ["Power Word Stun", "Kavya's Power Word Stun"];
RENAMED_FEATURES[`Compendium.${SYS}.spells.Item.ElpO9rmFfdh2PjKr`] = ["Sequester", "Zylan's Sequester"];
RENAMED_FEATURES[`Compendium.${SYS}.spells.Item.35OfUCQegJFuZ6eJ`] = ["Maze", "Venaran's Maze"];
RENAMED_FEATURES[`Compendium.${SYS}.spells.Item.VMC963NO1k180xwT`] = ["Prismatic Wall", "Lyarin's Prismatic Wall"];
RENAMED_FEATURES[`Compendium.${SYS}.spells.Item.Jfoz0POJfUxp55qa`] = ["Teleportation Circle", "Elnora's Teleportation Circle"];
RENAMED_FEATURES[`Compendium.${SYS}.spells.Item.1Irpo4tQMGtAtIZP`] = ["Gate", "Theodore's Gate"];
RENAMED_FEATURES[`Compendium.${SYS}.spells.Item.zniMPWasYRhIIVoa`] = ["Shapechange", "Nora's Shapechange"];
RENAMED_FEATURES[`Compendium.${SYS}.spells.Item.iUWzlYMevPeoGOU9`] = ["Time Stop", "Atreus's Time Stop"];
RENAMED_FEATURES[`Compendium.${SYS}.spells.Item.BqnljtarRPIIaAdQ`] = ["Spectral Force", "Major Image"];
RENAMED_FEATURES[`Compendium.${SYS}.spells.Item.WYEqhPNiYURpK2iR`] = ["Improved Invisibility", "Greater Invisibility"];
RENAMED_FEATURES[`Compendium.${SYS}.spells.Item.EuxBJLZa7X31h7rz`] = ["Improved Phantasmal Force", "Greater Phantasmal Force"];
RENAMED_FEATURES[`Compendium.${SYS}.spells.Item.IEltIjSpKzAX1mmV`] = ["Summon Familiar", "Find Familiar"];
RENAMED_FEATURES[`Compendium.${SYS}.spells.Item.xO0a5ncl8m3FZUAQ`] = ["Wall of Wind", "Wind Wall"];
RENAMED_FEATURES[`Compendium.${SYS}.spells.Item.mCAoJa6jUZH1YDB1`] = ["Permanent Image", "Permanent Illusion"];
RENAMED_FEATURES[`Compendium.${SYS}.spells.Item.RWHXptVyleQ5mGan`] = ["Magic Stones", "Magic Stone"];
RENAMED_FEATURES[`Compendium.${SYS}.spells.Item.FfBp4kAbfysequoE`] = ["Discern Lies", "Detect Lie"];
RENAMED_FEATURES[`Compendium.${SYS}.spells.Item.P63SK4E6c1F8LWqR`] = ["Command Plants", "Animate Plants"];
RENAMED_FEATURES[`Compendium.${SYS}.spells.Item.iHgo1M034afBfBnO`] = ["Dreaming", "Greater Dream"];
RENAMED_FEATURES[`Compendium.${SYS}.spells.Item.PjD8kUhW711tqkw0`] = ["Remove Blindness or Deafness", "Remove Blindness/Deafness"];
RENAMED_FEATURES[`Compendium.${SYS}.spells.Item.5T8WoNldYvJWq5u8`] = ["Mnemonic Enhancer", "Rary's Mnemonic Enhancer"];
RENAMED_FEATURES[`Compendium.${SYS}.spells.Item.598BLm2IlRGoaJub`] = ["Telepathic Bond", "Rary's Telepathic Bond"];
RENAMED_FEATURES[`Compendium.${SYS}.spells.Item.dFeCq1a2PEj4JorY`] = ["Disjunction", "Mordenkainen's Disjunction"];
RENAMED_FEATURES[`Compendium.${SYS}.spells.Item.LzVuYzLSBtwgRUfe`] = ["Rewrite Memory", "Modify Memory"];
RENAMED_FEATURES[`Compendium.${SYS}.spells.Item.fY7H9EPpM6fiNS3R`] = ["Protection from Elements", "Protection from Energy"];
RENAMED_FEATURES[`Compendium.${SYS}.spells.Item.VWVWdR2yWnDfbMl2`] = ["First Aid", "Spare the Dying"];
RENAMED_FEATURES[`Compendium.${SYS}.spells.Item.suPeAK50yuKj2lug`] = ["Clairaudience/Clairvoyance", "Clairvoyance"];
RENAMED_FEATURES[`Compendium.${SYS}.spells.Item.do2FllQRU9sJuZsq`] = ["Change Self", "Disguise Self"];
RENAMED_FEATURES[`Compendium.${SYS}.spells.Item.cQXELZRRfPKJO9p3`] = ["Enlarge", "Enlarge/Reduce"];
RENAMED_FEATURES[`Compendium.${SYS}.spells.Item.KpltA0NrjCWDXuAy`] = ["Flame Arrow", "Flame Arrows"];
RENAMED_FEATURES[`Compendium.${SYS}.spells.Item.tBnRcggMBTUWyqna`] = ["Antipathy", "Antipathy/Sympathy"];
RENAMED_FEATURES[`Compendium.${SYS}.spells.Item.5dmy5MBWIGjglbd1`] = ["Anti-Magic Shell", "Antimagic Field"];
RENAMED_FEATURES[`Compendium.${SYS}.spells.Item.M8lAYJXCbrDNutZo`] = ["Major Creation", "Creation"];
RENAMED_FEATURES[`Compendium.${SYS}.spells.Item.4cH37sbUYkEaBzQS`] = ["Healing Circle", "Mass Cure Wounds"];
RENAMED_FEATURES[`Compendium.${SYS}.spells.Item.QVzdNF6DNXCpICzW`] = ["Bigby's Interposing Hand", "Bigby's Hand"];
// Books v0.10.55 (R-B54, K77): the Magus is the Spellblade, its class and Kits renamed in place (same documents).
RENAMED_FEATURES[`Compendium.${SYS}.classes.Item.LvKwCIHxnmqy9ycn`] = ["Magus", "Spellblade"];
// Books v0.10.56 to v0.10.58 (R-B59 to R-B64): kits renamed for their style ("Gladiator, The Pit-Forged" is
// Gladiator), the Knight's, Ranger's and Battle Caster's Paths ("Path: Cavalier"), and class features renamed in place
// (each martial's Extra Attack, Sneak Attack as Exploit, Detect Magic as Arcane Analysis, the 20th-level Seats). The
// Spellblade kits' "(Magus)" names (books v0.10.55) are here too. [pack, id, old name or names, new name].
for (const [pack, id, from, to] of [
  ["class-features", "62OC4bUQYm1cFCmV", "Skirmisher's Grace", "Skirmish"],
  ["class-features", "BdQ095dAhRId2IqS", "Lasting Work improves", "Renown: Workshop"],
  ["class-features", "uK8P0scQNmrf2Dbk", "Extra Attack", "Twist the Knife"],
  ["class-features", "N25afn6yXRGW2l6x", "Marked Prey", "Dossier"],
  ["class-features", "12r60eED90uq58Pr", "Quick Reflexes", "Cold Blood"],
  ["class-features", "VkVLCNJ3it9jWN1i", ["Quick Reflexes (Improved)", "Marked for Death (Improved)"], "Open Vein"],
  // HB v0.10.72 (R-B94, K146): the Rogue's rework names its features (Back Attack is Backstab).
  ["class-features", "8qIgZFStG8JBG61j", "Back Attack", "Backstab"],
  ["class-features", "YGCVjC9mUfm0216U", "1st-Level Features", "Thieves' Cant"],
  ["class-features", "NWBykczmWaN2vdDu", "17th-Level Features", "Fleet Shadow"],
  ["class-features", "F1NLweBWzm8qXgeP", "24th-Level Features", "Unseen Stride"],
  ["class-features", "isoyrXlKsMeUUBqj", "Extra Attack", "Savage Swing"],
  ["class-features", "4ttPYYMgzrO97TDU", "Ancestral Calling", "Cleaving Fury"],
  ["class-features", "cPG4C1pCFRwCbBIh", "Warlord", "Renown: War-camp"],
  ["class-features", "4qqHboQmU4JcT7qH", "Quest", "Renown: College"],
  ["class-features", "dTpQQ9CCam9IXNPr", "Holy Campaign", "Renown: Temple"],
  ["class-features", "Q8Rzh5IxUJGo4mc7", "Extra Attack", "Press On"],
  ["class-features", "l0T0N90jxq1w9oCV", "Shield Mastery", "Hold Ground"],
  ["class-features", "Rgsqt53SjH8tIspx", "Extra Attack", "Two-Gun Shot"],
  ["class-features", "1YI3nwYAqHY63Jck", "Detect Magic (Intelligence)", "Arcane Analysis (Intelligence)"],
  ["class-features", "VqRSC5j8eG2wcPpU", "Sharp Senses", "Eye for the False"],
  ["class-features", "VHDu11dWUT5mMhQM", "Minor Figment", "Glamour"],
  ["class-features", "KlzX2tyIHERdZedH", "Rallying Cry", "Knight's Riposte"],
  ["class-features", "rKQ6kskz9SbLUBUX", "Extra Attack", "Challenger's Blow"],
  ["class-features", "UckUIv8wZJ7Uuob2", "Call-to-Arms", "Renown: Castle"],
  ["class-features", "GOKLoYXjDzcYgpad", "Iron Discipline", "Iron Body"],
  ["class-features", "KmUuGj3VT408VPmk", "Deflect Missiles (Dexterity)", "Deflect (Dexterity)"],
  ["class-features", "Hf4NJtXTzPZminn3", "Quick Reflexes", "Flowing Form"],
  ["class-features", "rHfRR0zSDCTbxJZh", "Bequeath Virtue", "Blessed Token"],
  ["class-features", "exG0emggBTiTai1N", "Divine Will", "Renown: Holy Order"],
  ["class-features", "BmWnLgQbDj3vwatI", "Combat Marauder", "Hunter's Edge"],
  ["class-features", "TeHdw0YChFdEa0Md", "Extra Attack", "Quarry Strike"],
  ["class-features", "ksFXEzB68ifNtFcY", ["Sneak Attack", "Exploit (Sneak Attack)"], "Exploit"],
  ["class-features", "wMRvnl9bZQO0tb4l", "Extra Attack", "Cut and Run"],
  ["class-features", "e8xjs8uHxKKAnpui", "Quick Reflexes", "Slippery"],
  ["class-features", "mUljAWFviDMM2z02", "Quick Reflexes (Improved)", "Perfect Timing"],
  ["class-features", "oJxxsvpo4WgI1u92", ["Sorcerer's Spark (Improved)", "Wild Surge improves"], "Renown: Bloodline Seat"],
  ["class-features", "g9HqaWdixBTXpRhZ", "Extra Attack", "Dazzling Combo"],
  ["class-features", "G0I66J8JwKVyGyGR", "Detect Magic", "Arcane Analysis"],
  ["kits", "X6VhKo8j6GufXbbe", ["The Gifted Ward (Wizard)"], "Apprentice (Wizard)"],
  ["kits", "ByyzVAg8zpdMEmbW", ["Students of the Ascendant Dragon (Monk)"], "Ascendant Dragon (Monk)"],
  ["kits", "S9ukVEZRfWR68UCh", ["Ashes of the Phoenix, Zaun (Assassin)", "Ashes of the Phoenix — Zaun (Assassin)"], "Ashes of the Phoenix (Assassin)"],
  ["kits", "vXB0bc6uo7HxIZY7", ["Komodo Isle Skirmisher (Archer)"], "Beast-Fletcher (Archer)"],
  ["kits", "HpaIs8fp3QvxCOYw", ["Bladebound (Magus)"], "Bladebound (Spellblade)"],
  ["kits", "OPZ41afbze95Ivu3", ["Opal Isles Pirate (Gunslinger)"], "Boarder (Gunslinger)"],
  ["kits", "Meg7LBecunl7cL8y", ["Mournas Circle (Druid)"], "City Druid (Druid)"],
  ["kits", "ig2l7w2qrwlyVMag", ["Slums Con Artist (Illusionist)"], "Con Artist (Illusionist)"],
  ["kits", "R2GSdvlBkuCK49yD", ["Eltor Court Bard (Bard)"], "Courtier (Bard)"],
  ["kits", "LGxAbADMr1tfUcIr", ["Mournas Street Thief (Rogue)"], "Cutpurse (Rogue)"],
  ["kits", "jO6xMTLzOj0XyLuT", ["Mercenary Outrider (Gunslinger)"], "Dragoon (Gunslinger)"],
  ["kits", "Ehk2rOsrPogqG06P", ["Followers of Drake (Barbarian)"], "Drake's Followers (Barbarian)"],
  ["kits", "gCvz9fRgu84Qy71E", ["Swordmaster, The Eltor Duelist (Fighter)", "Swordmaster — The Eltor Duelist (Fighter)"], "Duellist (Fighter)"],
  ["kits", "rhTGYTzdz1190RhY", ["Myllnoris Cabal (Druid)"], "Fey Warden (Druid)"],
  ["kits", "ekcWjuVk2liVW10x", ["Mournas Freelance (Gunslinger)"], "Freelance (Gunslinger)"],
  ["kits", "AVBy314CbBUdzNTB", ["Gladiator, The Pit-Forged (Fighter)", "Gladiator — The Pit-Forged (Fighter)"], "Gladiator (Fighter)"],
  ["kits", "kulEToLobrTmUlBy", ["Silver Tower Illusionist (Illusionist)"], "Glamour Scholar (Illusionist)"],
  ["kits", "DEtRTFISH0l358nI", ["Nalwood Cabal (Druid)"], "Grove Healer (Druid)"],
  ["kits", "n97HrctQdnq2MXNf", ["The Guild, Crow Track (Assassin)", "The Guild — Crow Track (Assassin)"], "Guild Crow (Assassin)"],
  ["kits", "ihmjokGtIE5hAHR6", ["O.M.G.A. Initiate (Wizard)"], "Guild Mage (Wizard)"],
  ["kits", "Fi2yWZ5a0hSU3mwp", ["The Guild, Robin Track (Rogue)", "The Guild — Robin Track (Rogue)"], "Guild Robin (Rogue)"],
  ["kits", "lvYelQDWVK3pLHAq", ["The Heavy Hand (Fighter)"], "Heavy Hand (Fighter)"],
  ["kits", "MrnBoL13grjKz5wD", ["The Hollow Mountain (Monk)"], "Hermit (Monk)"],
  ["kits", "VSeb3BKHP3BDyXX1", ["Iron Ox Wrestlers (Monk)"], "Iron Ox Wrestler (Monk)"],
  ["kits", "ZVBih2EBbCwaHbZ1", ["Depsopteron Ironhide (Barbarian)"], "Ironhide (Barbarian)"],
  ["kits", "bALqpS4MeCkdNeVU", ["Mournas Liberator (Fighter)"], "Liberator (Fighter)"],
  ["kits", "hxKu3MfhoHTQ9l30", ["Red Waste Tracker (Archer)"], "Longsight (Archer)"],
  ["kits", "ntQRdCKuC7CDPq3b", ["Tenor Hold Mechanist (Gunslinger)"], "Mechanist (Gunslinger)"],
  ["kits", "5aNain0gSDVHlnRe", ["Wandering Mountebank (Illusionist)"], "Mountebank (Illusionist)"],
  ["kits", "pIDvLs80I6qozfyW", ["The Opportunist (Fighter)"], "Opportunist (Fighter)"],
  ["kits", "jGVbG6ezuKWLMVAk", ["Mercenary, Blade for Hire (Fighter)", "Mercenary — Blade for Hire (Fighter)"], "Outrider (Fighter)"],
  // HB v0.10.86: the Spellblade's Battle Caster and the Ranger's three traditions are kits again ("Kit: Hunter").
  ["kits", "o15Vvrk1VosCMHlq", ["Path: Battle Caster (Spellblade)", "Battle Caster (Magus)"], "Battle Caster (Spellblade)"],
  ["kits", "BMaBYqyABILDjiNj", ["Path: Beast Master (Ranger)"], "Beast Master (Ranger)"],
  ["kits", "lo7VFmTRPD7VpKro", ["Path: Hunter (Ranger)"], "Hunter (Ranger)"],
  ["kits", "WtB20YgHDIiDxb5Q", ["Boldock Wall-Knights (Knight)"], "Path: Castellan (Knight)"],
  ["kits", "C40ePAoIJ813ZscO", ["Knights of Holfast (Knight)"], "Path: Cavalier (Knight)"],
  ["kits", "gVuTPk2exlMMJDzM", ["Hedge Knights (Knight)"], "Path: Hedge Knight (Knight)"],
  ["kits", "sWP1kgpHl9CvXe6N", ["Wandering Knights Errant (Knight)"], "Path: Knight Errant (Knight)"],
  ["kits", "3YaX8paRQg69pYsP", ["Path: Wild Warden (Ranger)"], "Wild Warden (Ranger)"],
  ["kits", "8jOVJRRQs0XGFMr4", ["Myllnoris Phantomsmith (Illusionist)"], "Phantomsmith (Illusionist)"],
  ["kits", "4sWm57LGm7BhimnN", ["Mournas Fight Club (Monk)"], "Pit Fighter (Monk)"],
  ["kits", "t32f3e2VTWabhteJ", ["Monster Hunter (Ranger)"], "Quarry Hunter (Ranger)"],
  ["kits", "aWVs4Wj6e5DswX5g", ["Red Waste Marauder (Barbarian)"], "Raider (Barbarian)"],
  ["kits", "YMKl8Km3TxVRTqEl", ["Depsopteron Scale-Fist (Monk)"], "Scale-Fist (Monk)"],
  ["kits", "d4dE6lsDguQT2COi", ["Westfront Defender (Gunslinger)", "Fort Dunwell Defender (Gunslinger)"], "Sentinel (Gunslinger)"],
  ["kits", "br5JCSRGfkQYXHY2", ["Shadow Edge (Magus)"], "Shadow Edge (Spellblade)"],
  ["kits", "GARmKRgAYwPXPANC", ["Opal Shanty-Master (Bard)"], "Shanty-Master (Bard)"],
  ["kits", "hviYzyxxOQvRIL7n", ["The Sharpshooter (Fighter)"], "Sharpshooter (Fighter)"],
  ["kits", "a9c6Lt8lNOCQtAZq", ["Dul Khagul Shieldbearer (Fighter)"], "Shield-Wall (Fighter)"],
  ["kits", "jfRP63QVBHFycIT4", ["Skalds of the Red Waste (Bard)"], "Skald (Bard)"],
  ["kits", "xdIZvKbLrMXwMaWW", ["Red Waste Skulker (Rogue)"], "Skulker (Rogue)"],
  ["kits", "drkSYSPmTJYTWsoF", ["Jinia Isles Smuggler (Rogue)"], "Smuggler (Rogue)"],
  ["kits", "pGxznlNS2jkU7pAN", ["Mournas Rebel (Barbarian)"], "Street Fighter (Barbarian)"],
  ["kits", "YouyZrX1hyfoLMUS", ["Mournas Street Poet (Bard)"], "Street Poet (Bard)"],
  ["kits", "Rb1ZvMykda14c3cX", ["Slave Pits Survivor (Monk)"], "Survivor (Monk)"],
  ["kits", "lBB8nHgbUymZ55kN", ["Jinia Isles Tideblade (Assassin)"], "Tideblade (Assassin)"],
  ["kits", "gCASxDJKrZ51Vn5l", ["Silver Tower Scholar (Wizard)"], "Tower Scholar (Wizard)"],
  ["kits", "pABZPl5YBwZFN2ju", ["Tanatharen Grove (Druid)"], "Tree-Speaker (Druid)"],
  ["kits", "oKaT9HHk4VgtMJQJ", ["Frontier Vanguard (Ranger)"], "Vanguard (Ranger)"],
  ["kits", "2DIdlFH7tFNIipm9", ["The Veiled Ones, Information Gatherer (Rogue)", "The Veiled Ones — Information Gatherer (Rogue)"], "Veiled Gatherer (Rogue)"],
  ["kits", "Qc8GsQhcP4KgH0F8", ["The Veiled Ones, Shadow Operative (Assassin)", "The Veiled Ones — Shadow Operative (Assassin)"], "Veiled Operative (Assassin)"],
  ["kits", "7SipgwkVCMcbQFBC", ["O.M.G.A. Veilweaver (Illusionist)"], "Veilweaver (Illusionist)"],
  ["kits", "zDMRX1wfcZ7EVA2X", ["Westfront Wall-Archer (Archer)", "Fort Dunwell Wall-Archer (Archer)"], "Wall Archer (Archer)"],
  ["kits", "pEuTwbNHPW98sSqe", ["Boldock Wall Guard (Fighter)"], "Wall Guard (Fighter)"],
  ["kits", "ioMzfnluzghImDnW", ["Dul Khagul Wall-Breaker (Barbarian)"], "Wall-Breaker (Barbarian)"],
  ["kits", "UGjKmpWCrGYm4ojI", ["Wandering Druid (Druid)"], "Wanderer (Druid)"],
  ["kits", "by2i0r0U9tTKFIV9", ["The Wandering Blades (Assassin)"], "Wandering Blade (Assassin)"],
  ["kits", "j7eZxpvFKIZmwacA", ["Holfast City Watch (Gunslinger)"], "Watchman (Gunslinger)"],
  ["kits", "IRmJxYnSYm9v1vl0", ["Saevren Pathfinder (Archer)"], "Woodland Stalker (Archer)"],
  // HB v0.10.76 (R-B110, R-B111): renamed kits, same ids.
  ["kits", "t2bu2fvJjsIad1Gb", ["War-Caster (Wizard)"], "Battle Mage (Wizard)"],
  ["kits", "pKqgl0RgApjf1WsV", ["Awakened (Sorcerer)"], "Wild-born (Sorcerer)"],
  // Kits merged into another (their own entries are gone; a world copy keeps its old features): the importer's names.
  // HB v0.10.76 (K162): the Forest Warden folds into the Wild Warden path.
  ["kits", "4JgUpVLSKmAflyjU", ["Nalwood Warden (Ranger)", "Forest Warden (Ranger)"], "Wild Warden (Ranger)"],
  ["kits", "k7NWOpHjUSYrcfuv", ["Jinia Isles Hunter (Ranger)"], "Quarry Hunter (Ranger)"],
  ["kits", "JAy2MYioJqawi03K", ["Ordenvael Demon Hunter (Ranger)"], "Quarry Hunter (Ranger)"],
  ["kits", "8ZeeQnQKk3CQaxNl", ["Treaty Hold Scout (Ranger)"], "Quarry Hunter (Ranger)"],
  ["kits", "VYtbwoz2nWOT89rN", ["Eltor Cavalry Guard (Knight)"], "Path: Cavalier (Knight)"],
  // HB v0.10.79 and v0.10.80 (B-F73, B-F74): renamed in place, same id.
  ["class-features", "hi6cvVDyEDasF9CW", "Intimidate (Strength)", "Intimidate"],
  ["class-features", "ygZKe7rX7DTQIjI1", "Death's Embrace & Lich's Will", "Death's Embrace"],
  ["class-features", "IkYOQZnzlctncsUI", "Renown", "Renown: Necropolis"],   // HB v0.10.86 names it again
  ["class-features", "cfhrMYhZ8lF6Ghhq", "Magnum Opus", "Great Work"],
  ["class-features", "tSqTs7IEczqwLYOL", "Channel: Divine Intervention", "Channel: Heaven's Answer"],
  ["class-features", "xMVHhH53Y6L66Q1t", "Aura of Devotion", "Auras"],
  ["class-features", "5MT88w46XR8Db1ma", "9th-Level Features", "Acrobatic Escape"],
  ["kits", "JaksV12FoxGLfh2j", ["Deity: Tharizdun (The Shattered God) (Cleric)"], "Deity: Tharizdun (The Chained God) (Cleric)"],
  ["kits", "7Vd2CCkCQlBvpgY9", ["Deity: Tharizdun (Paladin)"], "Deity: Tharizdun (The Chained God) (Paladin)"],
  // HB v0.10.86 (the class rebuild, S-F1): renamed in place, same id.
  ["class-features", "3gIR77E7xLXq5uxV", "Command: Expert in Arms", "Expert in Arms"],
  ["class-features", "2V18RRJiy3I6UgG7", "Battle Lord", "Knight's Favour"],
  ["class-features", "wUDfID3GbQaDq2OG", ["Animate Dead", "Raise the Dead"], "Master of the Dead"],
  ["class-features", "KGUdCUGs7JdT7FUT", "Dark Gift", "Path, Patron and Pact"],
  ["class-features", "ExQfX6J8B6CA1vbj", "Patron Feature", "Second Path gift"],
  ["class-features", "iG2fFKdcciI8ytpv", "Spellburn", "Metamagic"],
  // HB v0.10.94 (S-F9): Mystra takes Brigh's seat in the Tarielian Pantheon; renamed in place, same ids.
  ["kits", "Nex4UELjP2glRKa4", ["Deity: Brigh (The Crafted Turn) (Cleric)"], "Deity: Brigh (Cleric)"],
  ["kits", "MCKRbFLyMiZux0Ki", ["Deity: Brigh (The Crafted Turn) (Paladin)"], "Deity: Brigh (Paladin)"],
  ["kits", "eXnwrkDsTYNjO6WQ", ["Deity: Mystra (Cleric)"], "Deity: Mystra (The Woven Turn) (Cleric)"],
  ["kits", "NkWIjalCtasB26kT", ["Deity: Mystra (Paladin)"], "Deity: Mystra (The Woven Turn) (Paladin)"],
  // HB v0.10.98 (S-F15, K325 to K332): renamed in place, same ids.
  ["class-features", "lLoBEobcT6Ny5jhw", ["3rd-Level Features", "Patron Boon (Curse)"], "Patron's Curse"],
  ["class-features", "86ZftZ9zHtUjJ2lv", ["7th-Level Features", "Patron Boon (Physical Change)"], "Patron's Change"],
  ["class-features", "3Fc8REh2QoxMQIjX", ["Patron Boon (Curse) improves"], "Patron's Curse improves"],
  ["class-features", "4RUJYI92Q1s68PWA", ["Quickened Illusion"], "Layered Illusion"],
  ["class-features", "EZ6s3ZMJSTaAoxcI", ["Banish"], "Turn the Outsider"],
  ["class-features", "Sqxt8w1xDKWpnqaM", ["Surprise"], "Perfect Ambush"],
  ["class-features", "ILGtErOpERx5YO3t", ["Shadow Step"], "Killer's Step"],
  ["spells", "sh0dTaLqWSwdpbzT", ["Hex of Stumbling"], "Stumbling Curse"],
  // HB 0.10.140 (R-S79): the Wizard's Flexible Preparation is Open Slots.
  ["class-features", "2mTkMP6h7bPlSVBh", ["Flexible Preparation"], "Open Slots"],
  // HB 0.10.182 (K446): Eilistraee is an Aspect of Corellon; renamed in place, same ids.
  ["kits", "xfKMGfy3vnGPSI8R", ["Deity: Eilistraee (Cleric)"], "Deity: Eilistraee (Aspect of Corellon) (Cleric)"],
  ["kits", "uR3ON2UXJRN5fIAv", ["Deity: Eilistraee (Paladin)"], "Deity: Eilistraee (Aspect of Corellon) (Paladin)"]

]) RENAMED_FEATURES[`Compendium.${SYS}.${pack}.Item.${id}`] = [from, to];
// Books v0.10.49 (K57): the Mountaineering skill is Climb.
RENAMED_FEATURES[`Compendium.${SYS}.skills.Item.QwBrDsUjGQiCN3qz`] = ["Mountaineering", "Climb"];
/** Books v0.10.46 (W4): "Ophidian-Sslyth" becomes "Ophidian". */
export const OPHIDIAN = /Ophidian-Sslyth/;
export const renameOphidian = s => String(s ?? "").replace(/Ophidian-Sslyth/g, "Ophidian");
const OLD_SSLYTH_RULES = new Set([
  "note.attack|Sslyth: a successful unarmed bite forces a Fortitude save (Ancestry Save DC, Constitution) or the target is Poisoned.",
  "note.attack|Sslyth: a successful unarmed bite forces a Fortitude save (Ancestry Save DC, Constitution) or the target is poisoned for the shift's duration."
]);
const LEGACY_SHIFT_RULES = new Set([
  "adv.attack.first.melee|1",
  // Beasthide before books v0.10.38 (K45): Resistance 3 to every nonmagical weapon; now 5 to one chosen type.
  "resist|non-magical 3",
  // Beasthide's temporary HP as a reminder, before 0.10.152 gave it on switching on (switch.temp).
  "note.init|Beasthide: temporary HP equal to your Constitution modifier each time you shift.",
  "note.attack|Sslyth: a successful unarmed bite forces a Fortitude save (Ancestry Save DC, Constitution) or the target is poisoned for the shift's duration.",
  "note.attack|Sslyth: a successful unarmed bite forces a Fortitude save (Ancestry Save DC, Constitution) or the target is Poisoned."
]);

/** Is version `a` newer than `b` ("0.10.65" than "0.10.64")? Numbers compared part by part. */
export function newerThan(a, b) {
  const pa = String(a ?? "0").split(".").map(Number), pb = String(b ?? "0").split(".").map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const x = pa[i] || 0, y = pb[i] || 0;
    if (x !== y) return x > y;
  }
  return false;
}

/** A class feature list as a comparable key: each feature's level, name and compendium entry. */
const featureKey = list => JSON.stringify((list ?? []).map(f => [Number(f?.level) || 0, String(f?.name ?? ""), String(f?.uuid ?? "")]));

/** Class features the books dropped: in v0.10.22 (B7), Battle Space (Improved), now part of Battle Space, and the
 * Artificer's 11th-level kit tier, now at 5th; in v0.10.25 to v0.10.27 (R-B7), the features the pools replaced (the
 * Knight's Inspire, Embolden, Demoralise and Expert in Arms, now Command options; the Bard's Exalt, Discord, Rally,
 * Exhort Greatness and Words of Power, now Performance options; the Paladin's Smite Evil, Turn Undead and Divine
 * Intervention, now Channel Divinity options), the Wizard's Scribe's Insight, Perfect Recall, Counterspell and
 * Signature Spells and the Illusionist's Perfect Recall, Quick Reaction, renamed Quick Reflexes, and Arcane Reserve
 * (books v0.10.25, gone again in v0.10.28, K19). A class's list
 * loses these; anything else not in the compendium (homebrew) stays. */
export const DROPPED_FEATURES = new Set(["Compendium.arneyan.class-features.Item.I2r5qtG2KwQTR6iK", "Compendium.arneyan.class-features.Item.Rn6ITCaMUuOEzKtD",
  ...["PGT74NWPoMAAKgp7", "9LMT5x0O4r7fkocP", "UuTSGIvWzg5QslOT", "vjHmF66KtVOxZDDU", "uSTUZxOJHdvFNgWR", "JIaD39xKsToGFQqI", "kRQIqmxGqZ793v4R", "eYTrrXe7aFfrOTyg", "dRkz1FNkc0dlZnex", "s1yZv1dE0bEj5BOv", "xG5wRGsRMzXivujQ", "ZE561JAXiWa2pFqL", "rvBtNNIjxzyJA17V", "FNO70JvfLoZanKqm", "bdwwOd80cGPmzxut", "7aWDedO6ICkfxNO3", "hjEk4CMWD5TSmD3U", "gKVwolNGBNNiLG6q", "H3neu8yzLSGCe5yL", "v5Af6iwBOG6WQMBU", "TuG1EEi0FYQBtn7p", "hU9kcAPORzWXsrOh", "UrSW25YSYzhk2JKs", "OeBvaMJNJnuII8ki", "EYjMeqRHAqP2eDk9",
    // Books v0.10.56 to v0.10.58: features cut or folded into others (Whirlwind Attack, Slow Kill, Point Blank, the
    // Illusionist's Minor Figment line and the rest).
    "sM4aMdsdJwwJlNMt", "YwLVnNE5GblkmG5N", "C4AlftJdL4MAUPN8", "oOW5jdY7w7TBOs9C", "sHuLRpT2IuAR085F", "2HlL0aqGs7bGEZof", "wMiux84hUnuI9iMG", "XiWikB5r2tsfKW4W", "Hy6Zo1cU4VQR0YW8", "dczkcDK2eHgF7KYJ", "Ox5tFKTnK5svhp1q", "lg2m2jTRaAPPs8ii", "33wdcJJ6CFZeZpQZ", "Q6ihjzt6YWOU1sh7", "tnBzwCIrNXCjuycO", "ImomMrYnSQza53HJ", "kDmg3jkWHvNlCDiq", "u7eycEucV2EbX0yM", "AbFHSxyH6yNJ4SQ5", "Zm8c8FOKZGsdneoK", "eToytwdcMNSj9fUd", "Y0XHP7OheJg1ODcK", "wqjbPzcUykb6Su6v", "WwPHXqZfeZsFpA0l", "FUe978IIp3OzShvH", "fnmz4UWH2Y51Z1Ox", "KIjoOntxPHcgFBFp",
    // HB v0.10.72 (K146): the Rogue's 3rd-level Hide-and-Move-Silently line (now 1st) and Slippery; the Knight's Battle
    // Lord improves (Battle Lord's troop rules moved to Keeps & Kingdoms).
    "zwfxpS7JHuXSOVmN", "e8xjs8uHxKKAnpui", "VFZfr75GIfknqbqK",
    // HB 0.10.140 (R-S79): the Wizard's Potent Cantrips (now on Spell Use), Cantrip Expertise and Ritual Adept.
    "cVJOC5PNKdh7FG7X", "wSp3drjfzXCu5kzX", "7PaiaSQGpKZ6ZX5V",
    // HB v0.10.76 to v0.10.78 (B-F70, B-F71): the Ranger's Light Step; the Wizard's Arcane Ward improves and Second
    // School; the Illusionist's See Invisible, Arcane Analysis and Displacement; the Sorcerer's Wild Surge improves,
    // Blood Burn and Overchannel improves; the Cleric's one Turn Undead entry (Turn Undead improves, Turning Radiance),
    // Banish and Divine Monolith (Improved); the Druid's Perfect Recall, Language of the Wilderlands, Wild Shape
    // Casting improves, Advanced Nature Lore, Dismiss Woodland Creatures, Elemental Mastery (Improved) and Awaken
    // Woodland Spirit; the Witch's Bonded Familiar, Hag's Vigour improves, Twin Hex (Improved) and Cauldron improves.
    // HB v0.10.79 and v0.10.80 (B-F73, B-F74): the Swashbuckler's 3rd-level Riposte line (now a Flourish option at
    // 1st), Light Feet, Hit and Run and Master Duelist (Improved); the Paladin's Aura of Resolve (now in Auras), Blessed
    // Token, Divine Healing and Smite improves (now in Smite); the Assassin's Class Skills heading; the Ranger's
    // Hunter's Quarry (now in Marked Prey); the Spellblade's Everstrike improves; the Archer's and Gunslinger's
    // (Improved) features, now dated lines in Perfect Loose, Dead Aim and Perfect Shot.
    "5Da0jFwQ4vge9uqQ", "TBdSJtKfwbdIsH2y", "hkMczVteeUDEIYSY", "0FV0BOGe6LSRuyzK", "6KnvsKVmfEMQyXjz", "rHfRR0zSDCTbxJZh",
    "yGy859etfLShU7my", "pqi1fqyRJ1EGdnnE", "xSXEDyj1Q46ulmgP", "pvvQciAicNmRUPdF", "3QSAd9QndLfZ3KQW", "d3zV0G7bWbGYV43G",
    "GSqrOdw248KEDAYq", "82ymENjtohdKkNfn",
    "TkjyeXYuj9r4ud4q", "1YI3nwYAqHY63Jck", "LmPa3baYEBdC5tcR", "MNYAdbLrAC9B6ENZ", "qjN9qC9wbBdGmzKV", "xI8qSmvEAhwkBS7n", "FUij9aQcV4itlZxV", "K94HkoZdVJgTl4hh", "PWPfDxohJxW1k6ab", "VyDNqJme3aEMq9Yk", "evoDIAWIrF8yRPxi", "QIcD2J9uMn4MYDnQ", "JauRuWRLPPADXGuw", "ebrUjtZylJkwokce", "YdQb4ZVbriq05QYc", "5pf4di3y2OSw81O5", "hkD8xcb8ShHCl8dM", "tcjlnEXGQPWKQOWG", "q5ytP3aFd70PX3Ee", "1hUKY1rVQ7gfBTeG", "tV2RgR80PQPDdNSx", "8MyaEVB3o6YlTGW5", "UTIrytRZu4fYc46O", "htfHPooYPhlXxkWY",
    // HB v0.10.86 to v0.10.89 (the class rebuild, S-F1 to S-F4): features cut or folded into others (Misdirect, Phantom
    // Wound and Disguise into Glamour and Eye for the False, Wild Surge and Corruption into Metamagic, Decipher Script
    // into Bardic Lore, Patron's Recipe into Cauldron Brews) and the steps past 20th. The Sorcerer's Blood Burn
    // (dropped in v0.10.78) is back at 6th.
    // HB v0.10.98 (R-S35, K333): the Witch's Hag's Vigour improves (dropped in v0.10.78) is back at 8th.
    "1UMuzwvgTUdIc8oO", "4GElPAMUOsgjLcSl", "5waTR44flK1LDhMk", "F1NLweBWzm8qXgeP", "Hn7B5bjkQcablalR", "ISiPTJE3KZ0U5ZxJ",
    "LUQGopO0lyZpTc4H", "MucfZi6JImLUYJCh", "N7PD4mDKIBqqhbbY", "T8Kd655Ju4wEzbWQ", "VkVLCNJ3it9jWN1i", "bdYKt1a0xD9hV2mD",
    "hQU0JRCSWCJuMYdi", "lks3nolNNh8o534F", "ogym3rQFcp6fY1k1", "qQnGuk0Ssjyg4FgO", "qiamCd80Q8iAikJL", "tKjUGhmoYFPguIGY",
    "uaw41MlXMGlocIE4"].map(id => `Compendium.arneyan.class-features.Item.${id}`)]);

/** The class a world or actor copy came from, if it's the system's compendium. */
const classSource = cls => {
  const uuid = cls?._stats?.compendiumSource ?? cls?.flags?.core?.sourceId ?? "";
  return typeof uuid === "string" && uuid.startsWith(`Compendium.${SYS}.classes.`) ? uuid : "";
};

/** Each kit's feature levels before this update changes them (a kit's list is refreshed by the main pass). */
/** The names of each kit's features before the update (by kit uuid), so the rework can tell a feature the books added
 * to a kit's list (HB v0.10.98: the Beast Master's Pack Tactics, the Necromancer kits' Reshapes lines) from one the GM
 * deleted. Pure, for tests. */
export function kitNamesOf(actors) {
  const out = new Map();
  for (const actor of actors ?? []) for (const k of actor?.items?.filter?.(i => i.type === "kit") ?? []) out.set(k.uuid ?? `${actor.id}.${k.id}`, (k.system?.features ?? []).map(f => f?.name ?? ""));
  return out;
}

export function kitLevelsOf(actors) {
  const out = new Map();
  for (const actor of actors ?? []) for (const k of actor?.items?.filter?.(i => i.type === "kit") ?? []) out.set(k.uuid ?? `${actor.id}.${k.id}`, (k.system?.features ?? []).map(f => Number(f?.level) || 1));
  return out;
}

/**
 * A class's granted features whose level the Handbook moved, for a character of this class level. `lower`: features
 * that now come earlier take the new level. `later`: features the character already has (their old level reached)
 * that now come later than the character's level; their level rises and the GM is told. Pure, for tests.
 * @param {Iterable<object>} items the actor's items  @param {{uuid:string, level:number}[]} list the class's features now
 * @returns {{lower: {id:string, name:string, level:number}[], later: {id:string, name:string, level:number}[]}}
 */
export function featureLevelMoves(items, list, level, classId) {
  const flag = (i, k) => i?.flags?.[SYS]?.[k];
  const at = new Map((list ?? []).map(f => [f.uuid, Number(f.level) || 1]));
  const mine = [...(items ?? [])].filter(i => flag(i, "grantedBy") === classId && at.has(flag(i, "source")));
  const now = i => at.get(flag(i, "source")), was = i => Number(i.system?.level) || 1;
  const row = i => ({ id: i.id ?? i._id, name: i.name, level: now(i) });
  return { lower: mine.filter(i => now(i) < was(i)).map(row), later: mine.filter(i => now(i) > level && was(i) <= level).map(row) };
}

/**
 * 0.10.65: classes and kits on sheets take the books' new feature levels (B7: every core feature by 5th), once.
 * - A class's feature list becomes the compendium's (homebrew entries kept, the two features the books dropped
 *   removed); the list it had is kept in flags.arneyan.featuresBefore, marked with the rework's version
 *   (featuresBeforeFor) so a later rework never reads an earlier one's list.
 * - Only what the character's level newly reaches is added (a 6th-level Fighter gets Battle Space, Unbroken and Legend
 *   of Battle); a feature the GM deleted earlier stays deleted, and nothing is taken away. Kits the same, from the
 *   levels their features had before the update (`kitBefore`, from kitLevelsOf).
 * - Features already on the sheet that now come earlier take their new level (levelling down then keeps them).
 * - A dropped feature still on a sheet is listed for the GM. A class marked "Keep my edits", or not from the system's
 *   compendium, is left alone. Classes in the Items directory get the new list too (nothing to grant there).
 * `grant` = { cls(actor, cls, only), kit(actor, kit, only) } adds features (progression.mjs); `classOf(actor, kit)` is
 * the class a kit belongs to.
 */
/**
 * HB v0.10.98 (K327 F12): a class's spell slot table follows the compendium's in the class rework (the Battle Priest's
 * slots moved to one row behind, two from 7th). Update paths, or {} when it already matches or has none. Pure, for tests.
 */
export function slotTableFrom(cls, src) {
  const now = src?.system?.slotTable;
  if (!Array.isArray(now) || !now.length) return {};
  const had = (cls?._source?.system ?? cls?.system)?.slotTable ?? [];
  return JSON.stringify(had) === JSON.stringify(now) ? {} : { "system.slotTable": clone(now) };
}

export async function classRework(actors, fetch, grant, notes, { kitBefore = new Map(), kitNamesBefore = new Map(), worldItems = [], classOf = null } = {}) {
  const flag = (i, k) => i?.flags?.[SYS]?.[k];
  for (const cls of worldItems ?? []) {
    try {
      const uuid = cls?.type === "class" ? classSource(cls) : "";
      if (!uuid || flag(cls, "keepCustom") || flag(cls, "reworked") === CLASS_REWORK) continue;
      const src = plain(await fetch(uuid)), list = src?.system?.features;
      if (!Array.isArray(list)) continue;
      const old = cls.system.features ?? [];
      const merged = [...clone(list), ...old.filter(f => !list.some(x => x.uuid === f.uuid) && !DROPPED_FEATURES.has(f.uuid))];
      await cls.update({ "system.features": merged, ...slotTableFrom(cls, src), [`flags.${SYS}.featuresBefore`]: clone(old), [`flags.${SYS}.featuresBeforeFor`]: CLASS_REWORK, [`flags.${SYS}.reworked`]: CLASS_REWORK }, { arneyanMigration: true });
    } catch (err) { console.warn(`Arneyan | class features: ${cls?.name}`, err); }
  }
  for (const actor of actors) {
    if (actor?.type !== "character") continue;
    try {
      for (const cls of actor.items.filter(i => i.type === "class")) {
        const uuid = classSource(cls);
        if (!uuid || flag(cls, "keepCustom") || flag(cls, "reworked") === CLASS_REWORK) continue;
        const src = plain(await fetch(uuid)), list = src?.system?.features;
        if (!Array.isArray(list)) continue;
        // The list before this update (kept from a try that stopped half-way).
        // Only this rework's own copy: an earlier rework (0.10.65) left its list behind, which is older than the sheet.
        const kept = flag(cls, "featuresBeforeFor") === CLASS_REWORK ? flag(cls, "featuresBefore") : null;
        const old = kept ?? cls.system.features ?? [];
        const level = Number(cls.system.levels) || 1;
        const reached = new Set(old.filter(f => (Number(f.level) || 1) <= level).map(f => f.uuid));
        const only = new Set(list.filter(f => (Number(f.level) || 1) <= level && !reached.has(f.uuid)).map(f => f.uuid));
        const merged = [...clone(list), ...old.filter(f => !list.some(x => x.uuid === f.uuid) && !DROPPED_FEATURES.has(f.uuid))];
        await cls.update({ "system.features": merged, ...slotTableFrom(cls, src), [`flags.${SYS}.featuresBefore`]: clone(old), [`flags.${SYS}.featuresBeforeFor`]: CLASS_REWORK }, { arneyanMigration: true });
        const added = only.size ? await grant.cls(actor, cls, only) : [];
        if (added?.length) (notes.classAdded[actor.name] ??= []).push(...added);
        // Spells its features keep prepared (HB 0.10.110), for a class whose features didn't change too.
        const spells = !only.size && grant.spells ? await grant.spells(actor, cls) : [];
        if (spells?.length) (notes.classAdded[actor.name] ??= []).push(...spells);
        // Features already here that now come earlier take their new level.
        const moves = featureLevelMoves(actor.items, list, level, cls.id);
        const lower = moves.lower.map(m => ({ _id: m.id, "system.level": m.level }));
        if (lower.length) await actor.updateEmbeddedDocuments("Item", lower, { arneyanMigration: true });
        // Features that now come later than the character's level (HB v0.10.76: the Wizard's Spell Mastery, 13th to 24th):
        // their level rises, and the GM is told (they stay on the sheet until he removes them).
        const later = moves.later;
        if (later.length) {
          await actor.updateEmbeddedDocuments("Item", later.map(m => ({ _id: m.id, "system.level": m.level })), { arneyanMigration: true });
          (notes.classLater[actor.name] ??= []).push(...later.map(m => `${m.name} (now level ${m.level})`));
        }
        const gone = actor.items.filter(i => flag(i, "grantedBy") === cls.id && DROPPED_FEATURES.has(flag(i, "source"))).map(i => i.name);
        if (gone.length) (notes.classGone[actor.name] ??= []).push(...gone);
        // HB v0.10.86 caps characters at 20th: one above it is left as it is, and the GM is told.
        if ((Number(actor.system?.level) || 0) > 20) (notes.overCap ??= []).push(`${actor.name} (level ${actor.system.level})`);
        await cls.update({ [`flags.${SYS}.reworked`]: CLASS_REWORK }, { arneyanMigration: true });
      }
      for (const kit of actor.items.filter(i => i.type === "kit")) {
        if (flag(kit, "reworked") === CLASS_REWORK) continue;
        // Its levels before this update: kept on the kit while the update hasn't reached it yet (a retry), else the
        // snapshot taken before the main pass.
        const before = (flag(kit, "featureLevelsBeforeFor") === CLASS_REWORK ? flag(kit, "featureLevelsBefore") : null) ?? kitBefore.get(kit.uuid ?? `${actor.id}.${kit.id}`);
        const feats = kit.system?.features ?? [];
        const levels = feats.map(f => Number(f?.level) || 1);
        const ksrc = compendiumSourceOf(kit);
        const wantFeats = ksrc ? (plain(await fetch(ksrc))?.system?.features ?? []) : null;
        const want = wantFeats ? wantFeats.map(f => Number(f?.level) || 1) : null;
        // Its names before this update, kept on the kit beside the levels for a retry (a snapshot taken on a later run
        // would already read the new list).
        const namesBefore = (flag(kit, "featureNamesBeforeFor") === CLASS_REWORK ? flag(kit, "featureNamesBefore") : null) ?? kitNamesBefore.get(kit.uuid ?? `${actor.id}.${kit.id}`) ?? null;
        const names = feats.map(f => f?.name ?? "");
        // Two features can swap levels with the levels list unchanged (HB 0.10.108: the Chain's Unbroken Chain to 9th,
        // Two servants to 15th): the names say the list moved.
        const sameNames = list => !namesBefore || JSON.stringify(list) === JSON.stringify(namesBefore);
        // The books didn't move this kit's features: nothing to do.
        const wantNames = wantFeats ? wantFeats.map(f => f?.name ?? "") : [];
        if (!before || !want || (JSON.stringify(want) === JSON.stringify(before) && (!wantNames.some(Boolean) || sameNames(wantNames)))) continue;
        // The main pass hasn't given it the new levels yet (it failed, or the GM keeps the kit's own list): keep the
        // old levels on it and look again on the next try.
        if (JSON.stringify(levels) === JSON.stringify(before) && sameNames(names)) {
          if (flag(kit, "featureLevelsBeforeFor") !== CLASS_REWORK) await kit.update({ [`flags.${SYS}.featureLevelsBefore`]: before, [`flags.${SYS}.featureLevelsBeforeFor`]: CLASS_REWORK,
            ...(namesBefore ? { [`flags.${SYS}.featureNamesBefore`]: namesBefore, [`flags.${SYS}.featureNamesBeforeFor`]: CLASS_REWORK } : {}) }, { arneyanMigration: true });
          continue;
        }
        const cls = classOf ? classOf(actor, kit) : null;
        if (cls) {
          const level = Number(cls.system?.levels) || 1;
          // Its old level by name where the list moved (a feature inserted earlier shifts the later ones' places).
          const oldLevel = (f, idx) => (namesBefore?.includes(f.name) ? before[namesBefore.indexOf(f.name)] : before[idx]) ?? 99;
          // First, the features this kit gave: found by name (a list whose order changed moves their places), they take
          // their new place and level, before anything is granted by place (a stale place would block the new feature
          // there). One that now comes later than the character's level is listed for the GM; its old level is the
          // snapshot's, since the main pass may already have given the item its new one.
          const ups = [], later = [];
          for (const i of actor.items.filter(x => flag(x, "grantedBy") === kit.id)) {
            const idx = Number(String(flag(i, "source") ?? "").split(".").pop());
            const at = feats[idx]?.name === i.name ? idx : feats.findIndex(f => f?.name === i.name);
            if (at < 0) continue;
            const lv = Number(feats[at]?.level) || 0, had = Number(i.system?.level) || 1;
            const up = {};
            if (at !== idx) up[`flags.${SYS}.source`] = `${kit.id}.${at}`;
            if (lv && lv !== had) up["system.level"] = lv;
            if (lv > level && oldLevel(feats[at], at) <= level) later.push(`${i.name} (now level ${lv})`);
            if (Object.keys(up).length) ups.push({ _id: i.id, ...up });
          }
          if (ups.length) await actor.updateEmbeddedDocuments("Item", ups, { arneyanMigration: true });
          if (later.length) (notes.classLater[actor.name] ??= []).push(...later);
          // Newly reached, or a new place in the list (books v0.10.56: a Path's list grew from two features to four).
          // A feature the books added in the middle of the list (HB v0.10.98) counts as new too, when its name wasn't in
          // the kit before and the character has no feature of that name from this kit (one the GM deleted stays gone).
          // Never a second copy of a feature this kit already gave.
          const granted = new Set(actor.items.filter(i => flag(i, "grantedBy") === kit.id).map(i => i.name));
          const added0 = (f, idx) => !!namesBefore && !namesBefore.includes(f.name) && !granted.has(f.name);
          const only = new Set(feats.map((f, idx) => ((Number(f.level) || 1) <= level && !granted.has(f.name) && (oldLevel(f, idx) > level || added0(f, idx)) ? `${kit.id}.${idx}` : null)).filter(Boolean));
          const added = only.size ? await grant.kit(actor, kit, only) : [];
          if (added?.length) (notes.classAdded[actor.name] ??= []).push(...added);
        }
        await kit.update({ [`flags.${SYS}.reworked`]: CLASS_REWORK }, { arneyanMigration: true });
      }
    } catch (err) {
      console.warn(`Arneyan | class features: ${actor.name}`, err);
      if (!notes.failed.some(f => f.id === actor.id)) notes.failed.push({ id: actor.id, name: actor.name });
    }
  }
}

export async function runMigration({ force = false, legacy = null } = {}) {
  if (!game.users.activeGM?.isSelf) return null;
  const version = currentVersion();
  // Sheets an earlier run couldn't update (an error on one character) are tried again, this version's run or not.
  const retry = readRetry();
  const due = force || foundry.utils.isNewerVersion(version, game.settings.get(SYS, "migratedTo") || "0");
  if (!due && !retry) return null;
  const only = due ? null : { actors: new Set(retry.actors), items: retry.items };
  const cache = new Map();
  const fetch = async uuid => {
    if (!cache.has(uuid)) cache.set(uuid, await fromUuid(uuid).catch(() => null));
    return cache.get(uuid);
  };
  const notes = { kept: [], unstamped: 0, unstampedActors: new Set(), changed: [], automatic: {}, failed: [], scored: [], classAdded: {}, classGone: {}, classLater: {} };
  const actorIds = new Set();
  const from = game.settings.get(SYS, "migratedTo") || "0";
  // 0.10.65: class features at the books' new levels (once, coming from an earlier version, or for a retried actor).
  const rework = (due && !newerThan(CLASS_REWORK, version) && newerThan(CLASS_REWORK, from)) || (!due && !!retry?.classes);
  const kitBefore = rework ? kitLevelsOf(only ? game.actors.filter(a => only.actors.has(a.id)) : game.actors) : new Map();
  const kitNamesBefore = rework ? kitNamesOf(only ? game.actors.filter(a => only.actors.has(a.id)) : game.actors) : new Map();
  // HB 0.10.189: each deity kit takes its Domain's or Holy Order's features; the old Granted Power goes. Before the main
  // pass, so the pass finds these kits already new (and doesn't rename the old power into the new list first).
  if (due && newerThan(DEITIES_0211, from) && !newerThan(DEITIES_0211, version)) {
    try {
      const P = await import("./progression.mjs");
      await deityKitUpdate(game.actors.filter(a => a.type === "character" && (!only || only.actors.has(a.id))), fetch, P.syncKitFeatures, notes,
        only ? [] : (game.items?.contents ?? []));
    } catch (err) { console.warn("Arneyan | HB 0.10.189 step", err); }
  }
  // First everything that's safe: unedited items, and older items already the same as the compendium.
  const res = await pass(fetch, { legacy: legacy ?? "skip", notes, actorIds, version, only });
  let legacyDone = 0;
  if (notes.unstamped && legacy === null) {
    const choice = await askLegacy(notes.unstamped, notes.unstampedActors.size, version);
    if (choice === "update") {
      const second = { kept: [], unstamped: 0, unstampedActors: new Set(), changed: notes.changed, automatic: notes.automatic, failed: notes.failed, scored: notes.scored };
      const more = await pass(fetch, { legacy: "update", notes: second, actorIds, version, only });
      notes.failed = second.failed;
      res.items += more.items; res.world += more.world; res.actors = actorIds.size; legacyDone = notes.unstamped;
    }
  }
  if (rework) {
    const P = await import("./progression.mjs");
    // The world update adds them for the GM: a feature with a choice (Eldritch Invocations) shows its Choose button on the
    // sheet for the player, instead of asking the GM.
    const opts = { arneyanGrant: true, arneyanNoChoice: true, arneyanQuiet: true };
    await classRework(only ? game.actors.filter(a => only.actors.has(a.id)) : game.actors, fetch,
      { cls: (actor, cls, ids) => P.syncClassFeatures(actor, cls, opts, { only: ids }), kit: (actor, kit, ids) => P.syncKitFeatures(actor, kit, opts, { only: ids }),
        spells: (actor, cls) => P.syncGrantedSpells(actor, cls, opts) },
      notes, { kitBefore, kitNamesBefore, worldItems: only ? [] : (game.items?.contents ?? []), classOf: P.classForKit });
  }
  // 0.10.169: Warlocks get their Path and Pact spells for the slot levels they have.
  if (due && newerThan(WARLOCK_SPELLS, from) && !newerThan(WARLOCK_SPELLS, version)) {
    try {
      const P = await import("./progression.mjs");
      for (const actor of game.actors.filter(a => a.type === "character" && (!only || only.actors.has(a.id)))) {
        for (const cls of actor.items.filter(i => i.type === "class" && /^warlock\b/i.test(i.name))) {
          const added = await P.syncGrantedSpells(actor, cls, { arneyanGrant: true, arneyanNoChoice: true, arneyanMigration: true }).catch(err => { console.warn(`Arneyan | ${actor.name}`, err); return []; });
          if (added?.length) (notes.classAdded[actor.name] ??= []).push(...added);
        }
      }
    } catch (err) { console.warn("Arneyan | Warlock spells step", err); }
  }
  // 0.10.167: the weapon training an ancestry leaves to the player (Half-Elf, Human) shows its Choose weapon button.
  if (due && newerThan(TRAIT_WEAPONS, from) && !newerThan(TRAIT_WEAPONS, version)) {
    try {
      const { traitWeaponPicks } = await import("./progression.mjs");
      for (const actor of game.actors.filter(a => a.type === "character" && (!only || only.actors.has(a.id)))) {
        const ups = actor.items.filter(i => /^weapon training$/i.test(i.name) && !i.system?.weaponChoice?.max && traitWeaponPicks(i.system?.description))
          .map(i => ({ _id: i.id, "system.weaponChoice": { max: String(traitWeaponPicks(i.system.description)), value: [] } }));
        if (ups.length) await actor.updateEmbeddedDocuments("Item", ups, { arneyanMigration: true }).catch(err => console.warn(`Arneyan | ${actor.name}`, err));
      }
    } catch (err) { console.warn("Arneyan | ancestry weapon step", err); }
  }
  // 0.10.156: class features a kit now replaces, listed for the GM (after the refresh brought the kits' features up to date).
  if (due && newerThan(KIT_REPLACES, from) && !newerThan(KIT_REPLACES, version)) {
    try {
      for (const actor of game.actors.filter(a => a.type === "character" && (!only || only.actors.has(a.id)))) {
        const names = kitReplacedNames(actor);
        if (names.length) (notes.kitReplaced ??= {})[actor.name] = names;
        // A Witch with Patron's Change from before: its natural weapon (QoL Batch E).
        // (Not for a Patron's Change this run just granted: its own hook adds the claws.)
        const pc = actor.items.find(i => i.type === "ability" && i.name === "Patron's Change");
        const fresh = pc && (Number(game.time?.serverTime) || Date.now()) - (Number(pc._stats?.createdTime) || 0) < 120000;
        const claws = fresh ? null : (await import("./qol.mjs")).patronClaws(actor);
        if (claws) await actor.createEmbeddedDocuments("Item", [claws], { arneyanMigration: true }).catch(err => console.warn(`Arneyan | ${actor.name}`, err));
      }
    } catch (err) { console.warn("Arneyan | kit replaces step", err); }
  }
  // 0.10.81 (books v0.10.40, K47): Legendary Resistance leaves the game; the Bestiary's line comes off solos in the world.
  if (due && newerThan(SOLO_REWORK, from) && !newerThan(SOLO_REWORK, version)) {
    // World monsters, then unlinked tokens on scenes (a token whose copy changed keeps its own items). game.scenes is
    // a Collection, not an array: spread it first (0.10.85: its missing flatMap stopped every world update since 0.10.81).
    // One step can't stop the whole update again: an error here is logged and the update still finishes.
    try {
      const npcs = [...game.actors.filter(a => a.type === "npc"), ...[...(game.scenes ?? [])].flatMap(s => [...(s.tokens ?? [])].filter(t => !t.actorLink && t.actor?.type === "npc").map(t => t.actor))];
      for (const actor of npcs) {
        const lr = dropLegendary(actor.items);
        if (lr.length) await actor.deleteEmbeddedDocuments("Item", lr, { arneyanMigration: true }).catch(err => console.warn(`Arneyan | ${actor.name}`, err));
      }
    } catch (err) {
      console.warn("Arneyan | Legendary Resistance step", err);
    }
  }
  // M&T v0.10.75 (B-F69): world solos from the Bestiary take phase HP, their type and its villain actions; Bloodied goes.
  if (due && newerThan(PHASE_REWORK, from) && !newerThan(PHASE_REWORK, version)) {
    try {
      const npcs = [...game.actors.filter(a => a.type === "npc"), ...[...(game.scenes ?? [])].flatMap(s => [...(s.tokens ?? [])].filter(t => !t.actorLink && t.actor?.type === "npc").map(t => t.actor))];
      for (const actor of npcs) {
        try {
          // Any creature: the old Bloodied marker and flag go (the rule and its icon are gone).
          const old = bloodiedMarks(actor);
          if (old.length) await actor.deleteEmbeddedDocuments("ActiveEffect", old, { arneyanMigration: true });
          if (actor.flags?.[SYS]?.bloodied !== undefined) await actor.update(unset(`flags.${SYS}.bloodied`), { arneyanMigration: true });
          const msrc = actor._stats?.compendiumSource ?? actor.flags?.core?.sourceId ?? "";
          const base = actor.isToken ? actor.baseActor : null;
          // The Bestiary, or Keeps & Kingdoms' creatures.
          const bestiary = x => typeof x === "string" && (x.startsWith(`Compendium.${SYS}.monsters.`) || x.startsWith(`Compendium.${SYS}.kk-monsters.`));
          const src = bestiary(msrc) ? msrc : String(base?._stats?.compendiumSource ?? "");
          if (!bestiary(src)) continue;
          const r = phaseRework(actor, await fetch(src));
          if (!r) continue;
          if (r.drop.length) await actor.deleteEmbeddedDocuments("Item", r.drop, { arneyanMigration: true });
          if (r.add.length) await actor.createEmbeddedDocuments("Item", r.add, { arneyanMigration: true, arneyanGrant: true });
          await actor.update(r.update, { arneyanMigration: true });
          if (!actor.isToken) (notes.phase ??= []).push(actor.name);
        } catch (err) {
          console.warn(`Arneyan | solo phases: ${actor.name}`, err);
        }
      }
      // Fights already running: a creature marked Solo but not run as one has no second turn.
      const { isSolo: runs } = await import("./solo.mjs");
      for (const combat of game.combats ?? []) {
        const gone = [...combat.combatants].filter(c => c.flags?.[SYS]?.soloOf && c.actor && !runs(c.actor)).map(c => c.id);
        if (gone.length) await combat.deleteEmbeddedDocuments("Combatant", gone).catch(() => null);
      }
    } catch (err) {
      console.warn("Arneyan | solo phases step", err);
    }
  }
  // Keeps & Kingdoms v0.5.4 (B-F76): a world Kingfissure Worm still on 375 HP takes its phase HP (110); its two lines
  // about Bloodied speak of a phase change. World actors first, so an unlinked token then sees its actor's new maximum.
  if (due && newerThan(KK_SOLO, from) && !newerThan(KK_SOLO, version)) {
    try {
      const npcs = [...game.actors.filter(a => a.type === "npc"), ...[...(game.scenes ?? [])].flatMap(s => [...(s.tokens ?? [])].filter(t => !t.actorLink && t.actor?.type === "npc").map(t => t.actor))];
      for (const actor of npcs) {
        try {
          const kk = x => typeof x === "string" && x.startsWith(`Compendium.${SYS}.kk-monsters.`);
          const own = actor._stats?.compendiumSource ?? actor.flags?.core?.sourceId ?? "";
          const src = kk(own) ? own : String((actor.isToken ? actor.baseActor : null)?._stats?.compendiumSource ?? "");
          if (!kk(src)) continue;
          const r = kkSoloHp(actor, await fetch(src));
          if (!r) continue;
          if (Object.keys(r.update).length) await actor.update(r.update, { arneyanMigration: true });
          if (r.items.length) await actor.updateEmbeddedDocuments("Item", r.items, { arneyanMigration: true });
          if (!actor.isToken) (notes.kkSolo ??= []).push(actor.name);
        } catch (err) {
          console.warn(`Arneyan | Keeps & Kingdoms solo: ${actor.name}`, err);
        }
      }
    } catch (err) {
      console.warn("Arneyan | Keeps & Kingdoms solo step", err);
    }
  }
  // Books v0.10.49 (K57): Rogues and Assassins get their Thief Skills (Lockpicking, Traps, Pick Pocket, Climb).
  if (due && newerThan(THIEF_REWORK, from) && !newerThan(THIEF_REWORK, version)) {
    try {
      // Mountaineering is Climb (the skill pack isn't in the item update, so rename it here, before the Thief Skills
      // check, or a Rogue would end up with both).
      const holders = [...game.actors, ...[...(game.scenes ?? [])].flatMap(s => [...(s.tokens ?? [])].filter(t => !t.actorLink && t.actor).map(t => t.actor))];
      for (const actor of holders) {
        const old = actor.items.filter(i => i.type === "skill" && i.name === "Mountaineering").map(i => ({ _id: i.id, name: "Climb" }));
        if (old.length) await actor.updateEmbeddedDocuments("Item", old, { arneyanMigration: true }).catch(err => console.warn(`Arneyan | ${actor.name}`, err));
      }
      const loose = game.items.filter(i => i.type === "skill" && i.name === "Mountaineering").map(i => ({ _id: i.id, name: "Climb" }));
      if (loose.length) await Item.implementation.updateDocuments(loose, { arneyanMigration: true }).catch(err => console.warn("Arneyan | skills", err));
      const { syncThiefSkills } = await import("./progression.mjs");
      for (const actor of game.actors.filter(a => a.type === "character" && a.items.some(i => i.type === "class" && ["Rogue", "Assassin"].includes(i.name)))) {
        const before = actor.items.filter(i => i.type === "skill").length;
        await syncThiefSkills(actor).catch(err => console.warn(`Arneyan | ${actor.name}`, err));
        if (actor.items.filter(i => i.type === "skill").length !== before) (notes.thief ??= []).push(actor.name);
      }
    } catch (err) {
      console.warn("Arneyan | Thief Skills step", err);
    }
  }
  // Books v0.10.55 (R-B54): the Magus is the Spellblade: its class item (classes aren't in the item update), Kits and
  // whatever names it as its class, on every actor, unlinked token and the Items directory.
  if (due && newerThan(SPELLBLADE, from) && !newerThan(SPELLBLADE, version)) {
    try {
      const holders = [...game.actors, ...[...(game.scenes ?? [])].flatMap(s => [...(s.tokens ?? [])].filter(t => !t.actorLink && t.actor).map(t => t.actor))];
      for (const actor of holders) {
        const ups = spellbladeRenames(actor.items.contents ?? [...actor.items]);
        if (ups.length) await actor.updateEmbeddedDocuments("Item", ups, { arneyanMigration: true }).catch(err => console.warn(`Arneyan | ${actor.name}`, err));
      }
      const loose = spellbladeRenames(game.items.contents ?? [...game.items]);
      if (loose.length) await Item.implementation.updateDocuments(loose, { arneyanMigration: true }).catch(err => console.warn("Arneyan | Spellblade", err));
    } catch (err) {
      console.warn("Arneyan | Spellblade step", err);
    }
  }
  // 0.10.182 (Kieran, 7 Dec: "updated items should stay updated"): the copies older updates kept so they could be put
  // back go, and so do the marks of what was put back (those items follow the books again), from every item on every
  // sheet, unlinked token and the Items directory.
  if (due) {
    try {
      const holders = [...game.actors, ...[...(game.scenes ?? [])].flatMap(s => [...(s.tokens ?? [])].filter(t => !t.actorLink && t.actor).map(t => t.actor))];
      for (const actor of holders) {
        const ups = copiesToClear(actor.items.contents ?? [...actor.items]);
        if (ups.length) await actor.updateEmbeddedDocuments("Item", ups, { arneyanMigration: true }).catch(err => console.warn(`Arneyan | ${actor.name}`, err));
      }
      const loose = copiesToClear(game.items.contents ?? [...game.items]);
      if (loose.length) await Item.implementation.updateDocuments(loose, { arneyanMigration: true }).catch(err => console.warn("Arneyan | copies", err));
    } catch (err) {
      console.warn("Arneyan | clearing copies", err);
    }
  }
  // 0.10.181 (Kieran, 7 Dec): a class renamed before keeps the books' name again, its new one shown on the sheet, so its
  // features and spells work (a renamed Necromancer wasn't one to the system). Every update, in case one slipped by.
  if (due) {
    try {
      const { classNameFixes } = await import("./protect.mjs");
      const pack = game.packs.get(`${SYS}.classes`);
      const names = new Map(((await pack?.getIndex?.()) ?? []).map(e => [e.uuid ?? `Compendium.${SYS}.classes.Item.${e._id}`, e.name]));
      const holders = [...game.actors, ...[...(game.scenes ?? [])].flatMap(s => [...(s.tokens ?? [])].filter(t => !t.actorLink && t.actor).map(t => t.actor))];
      for (const actor of holders) {
        const ups = classNameFixes(actor.items.contents ?? [...actor.items], names);
        if (ups.length) await actor.updateEmbeddedDocuments("Item", ups, { arneyanMigration: true }).catch(err => console.warn(`Arneyan | ${actor.name}`, err));
      }
      const loose = classNameFixes(game.items.contents ?? [...game.items], names);
      if (loose.length) await Item.implementation.updateDocuments(loose, { arneyanMigration: true }).catch(err => console.warn("Arneyan | class names", err));
    } catch (err) {
      console.warn("Arneyan | class names step", err);
    }
  }
  // 0.10.184 (R-F79, The Mortal Limit): a character's typed score above 20 (a Manual, a Tome, a giant's belt written
  // in by hand) would now stop at 20; its extra points move to Beyond the Mortal Limit, with a note, so nothing is lost.
  if (due && newerThan("0.10.184", from) && !newerThan("0.10.184", version)) {
    try {
      for (const actor of game.actors ?? []) {
        const up = beyondCarry(actor);
        if (up) await actor.update(up, { arneyanMigration: true }).catch(err => console.warn(`Arneyan | ${actor.name}`, err));
      }
    } catch (err) {
      console.warn("Arneyan | Mortal Limit step", err);
    }
  }
  // M&T 0.10.90 (R-S24): sixteen monster Levels, in the world and on unlinked tokens.
  if (due && newerThan(LEVELS_0190, from) && !newerThan(LEVELS_0190, version)) {
    try {
      const holders = [...game.actors, ...[...(game.scenes ?? [])].flatMap(s => [...(s.tokens ?? [])].filter(t => !t.actorLink && t.actor).map(t => t.actor))];
      for (const actor of holders) {
        if (actor.type !== "npc") continue;
        try {
          const up = levelMove(actor);
          if (!up) continue;
          await actor.update(up, { arneyanMigration: true });
          (notes.levels ??= []).push(`${actor.name}${actor.isToken ? " (a token)" : ""}: Level ${up["system.level"]}`);
        } catch (err) {
          console.warn(`Arneyan | Level: ${actor.name}`, err);
        }
      }
    } catch (err) {
      console.warn("Arneyan | M&T 0.10.90 step", err);
    }
  }
  // M&T 0.10.109 and 0.10.110 (R-S95, R-S96): the new Damage targets and the 22 monsters that hit harder.
  if (due && newerThan(DAMAGE_0185, from) && !newerThan(DAMAGE_0185, version)) {
    try {
      const holders = [...game.actors, ...[...(game.scenes ?? [])].flatMap(s => [...(s.tokens ?? [])].filter(t => !t.actorLink && t.actor).map(t => t.actor))];
      const bestiary = x => typeof x === "string" && (x.startsWith(`Compendium.${SYS}.monsters.`) || x.startsWith(`Compendium.${SYS}.kk-monsters.`));
      for (const actor of holders) {
        if (actor.type !== "npc") continue;
        try {
          const own = actor._stats?.compendiumSource ?? actor.flags?.core?.sourceId ?? "";
          const src = bestiary(own) ? own : String((actor.isToken ? actor.baseActor : null)?._stats?.compendiumSource ?? "");
          if (!bestiary(src)) continue;
          const r = damageRetune(actor, await fetch(src));
          if (!r) continue;
          if (r.items.length) await actor.updateEmbeddedDocuments("Item", r.items, { arneyanMigration: true });
          if (Object.keys(r.update).length) await actor.update(r.update, { arneyanMigration: true });
          if (!actor.isToken) (notes.damage ??= []).push(actor.name);
        } catch (err) {
          console.warn(`Arneyan | damage targets: ${actor.name}`, err);
        }
      }
    } catch (err) {
      console.warn("Arneyan | M&T 0.10.110 step", err);
    }
  }
  // HB 0.10.95 (R-S18, R-S12, R-S14, R-S15): Low-Light Vision for eleven ancestries; name what left the books.
  if (due && newerThan(BOOKS_0195, from) && !newerThan(BOOKS_0195, version)) {
    try {
      // World actors, then unlinked tokens on scenes (their own copies of the ancestry).
      const holders = [...game.actors, ...[...(game.scenes ?? [])].flatMap(s => [...(s.tokens ?? [])].filter(t => !t.actorLink && t.actor).map(t => t.actor))];
      for (const actor of holders) {
        try {
          const r = lowLightFix(actor);
          if (r?.items.length) await actor.updateEmbeddedDocuments("Item", r.items, { arneyanMigration: true });
          if (r && Object.keys(r.update).length) await actor.update(r.update, { arneyanMigration: true });
          if (r && !actor.isToken) (notes.sight ??= []).push(actor.name);
          if (!actor.isToken) for (const i of actor.items) if (GONE_0195.has(sourceOf(i))) (notes.gone ??= []).push(`${actor.name}: ${GONE_0195.get(sourceOf(i))}`);
        } catch (err) {
          console.warn(`Arneyan | Low-Light Vision: ${actor.name}`, err);
        }
      }
      const loose = lowLightFix(null, game.items ?? []);
      if (loose?.items.length) await Item.implementation.updateDocuments(loose.items, { arneyanMigration: true });
      for (const i of game.items ?? []) if (GONE_0195.has(sourceOf(i))) (notes.gone ??= []).push(`Items directory: ${GONE_0195.get(sourceOf(i))}`);
    } catch (err) {
      console.warn("Arneyan | HB 0.10.95 step", err);
    }
  }
  // HB 0.10.116 to 0.10.118 (R-S61 to R-S63): the ancestries' vision lines; Water Genasi and Tieflings' families.
  if (due && newerThan(VISION_0217, from) && !newerThan(VISION_0217, version)) {
    try {
      const { familyVisionRules } = await import("./progression.mjs");
      const families = new Map();
      for (const a of game.actors) for (const i of a.items) { const m = i.type === "ability" && /^Family:\s*(.+)$/.exec(i.name); if (m && !families.has(m[1].trim())) families.set(m[1].trim(), await familyVisionRules(m[1].trim())); }
      const holders = [...game.actors, ...[...(game.scenes ?? [])].flatMap(s => [...(s.tokens ?? [])].filter(t => !t.actorLink && t.actor).map(t => t.actor))];
      for (const actor of holders) {
        try {
          const r = visionFix(actor);
          const feats = senseFeatureFixes(actor.items, f => families.get(f) ?? []);
          const its = [...(r?.items ?? []), ...feats];
          if (its.length) await actor.updateEmbeddedDocuments("Item", its, { arneyanMigration: true });
          if (r && Object.keys(r.update).length) await actor.update(r.update, { arneyanMigration: true });
          if ((r || feats.length) && !actor.isToken) (notes.vision ??= []).push(actor.name);
        } catch (err) {
          console.warn(`Arneyan | vision lines: ${actor.name}`, err);
        }
      }
      const loose = visionFix(null, game.items ?? []);
      if (loose?.items.length) await Item.implementation.updateDocuments(loose.items, { arneyanMigration: true });
    } catch (err) {
      console.warn("Arneyan | HB 0.10.117 step", err);
    }
  }
  // QoL review, Batch A (F-R20): ancestry traits get their uses and buttons, and natural weapons their place.
  if (due && newerThan(ANCESTRY_0218, from) && !newerThan(ANCESTRY_0218, version)) {
    try {
      const { traitExtras, naturalWeapon } = await import("./progression.mjs");
      const pack = await game.packs.get(`${SYS}.ancestries`)?.getDocuments() ?? [];
      const bare = n => String(n ?? "").replace(/\s*\(.*\)$/, "").trim();
      const holders = [...game.actors, ...[...(game.scenes ?? [])].flatMap(s => [...(s.tokens ?? [])].filter(t => !t.actorLink && t.actor).map(t => t.actor))];
      for (const actor of holders) {
        if (actor.type !== "character") continue;
        try {
          const anc = actor.items.find(i => i.type === "ancestry");
          const packAnc = anc ? pack.find(d => d.name === anc.name || bare(d.name) === bare(anc.name)) : null;
          const r = ancestryPowerFixes(actor, packAnc, traitExtras, naturalWeapon);
          if (!r) continue;
          if (r.items.length) await actor.updateEmbeddedDocuments("Item", r.items, { arneyanMigration: true });
          if (r.create.length) await actor.createEmbeddedDocuments("Item", r.create, { arneyanMigration: true, arneyanGrant: true });
          if (!actor.isToken && (r.items.length || r.create.length)) (notes.ancestry ??= []).push(actor.name);
          if (!actor.isToken) for (const n of r.stray) (notes.gone ??= []).push(`${actor.name}: ${n} (a Genasi caste line given as a trait; your caste's own feature holds it)`);
        } catch (err) {
          console.warn(`Arneyan | ancestry traits: ${actor.name}`, err);
        }
      }
    } catch (err) {
      console.warn("Arneyan | QoL Batch A step", err);
    }
  }
  // HB 0.10.112 to 0.10.114: name the copies of spells folded into another (Obscuring Mist into Fog Cloud).
  if (due && newerThan(SPELLS_0214, from) && !newerThan(SPELLS_0214, version)) {
    try {
      const tokens = [...(game.scenes ?? [])].flatMap(s => [...(s.tokens ?? [])].filter(t => !t.actorLink));
      (notes.gone ??= []).push(...goneCopies(game.actors, tokens, game.items, GONE_0214));
    } catch (err) {
      console.warn("Arneyan | HB 0.10.114 step", err);
    }
  }
  // HB 0.10.182: name the characters whose god was cut (Cyric).
  if (due && newerThan(DEITIES_0208, from) && !newerThan(DEITIES_0208, version)) {
    try {
      const tokens = [...(game.scenes ?? [])].flatMap(s => [...(s.tokens ?? [])].filter(t => !t.actorLink));
      (notes.gone ??= []).push(...goneCopies(game.actors, tokens, game.items, GONE_0208));
    } catch (err) {
      console.warn("Arneyan | HB 0.10.182 step", err);
    }
  }
  // HB 0.10.196: a kit's new features (Heave Together), once the main pass has given the kit its new list.
  // (With the two steps after it: again for a character whose update failed, as the words are.)
  const wording = (due && newerThan(BOOK_WORDS, from) && !newerThan(BOOK_WORDS, version)) || (!due && !!retry?.words);
  const missed = actor => { if (!actor.isToken && !notes.failed.some(f => f.id === actor.id)) notes.failed.push({ id: actor.id, name: actor.name }); };
  if ((due && newerThan(KIT_NEW_0215, from) && !newerThan(KIT_NEW_0215, version)) || (!due && wording)) {
    const P = await import("./progression.mjs");
    for (const actor of game.actors.filter(a => a.type === "character" && (!only || only.actors.has(a.id)))) {
      for (const kit of actor.items.filter(i => i.type === "kit")) {
        try {
          const places = newKitFeatures(actor, kit);
          // A feature marked Keep my edits kept its old place in the kit's list, which the new one now has.
          const feats = kit.system?.features ?? [];
          const stale = places.size ? actor.items.filter(i => i.flags?.[SYS]?.grantedBy === kit.id && places.has(i.flags[SYS].source)).map(i => ({ _id: i.id, n: feats.findIndex(f => f.name === i.name) })).filter(x => x.n >= 0) : [];
          if (stale.length) await actor.updateEmbeddedDocuments("Item", stale.map(({ _id, n }) => ({ _id, [`flags.${SYS}.source`]: `${kit.id}.${n}` })), { arneyanMigration: true });
          const added = places.size ? await P.syncKitFeatures(actor, kit, { arneyanGrant: true, arneyanNoChoice: true, arneyanQuiet: true }, { only: places }) : [];
          if (added?.length) (notes.classAdded[actor.name] ??= []).push(...added);
        } catch (err) { console.warn(`Arneyan | ${actor.name}: ${kit.name}`, err); missed(actor); }
      }
    }
  }
  // HB 0.10.197: ancestry traits.
  if ((due && newerThan(ANCESTRY_0215, from) && !newerThan(ANCESTRY_0215, version)) || (!due && wording)) {
    try {
      const { traitExtras } = await import("./progression.mjs");
      const pack = await game.packs.get(`${SYS}.ancestries`)?.getDocuments() ?? [];
      const bare = n => String(n ?? "").replace(/\s*\(.*\)$/, "").trim();
      const holders = [...game.actors, ...[...(game.scenes ?? [])].flatMap(s => [...(s.tokens ?? [])].filter(t => !t.actorLink && t.actor).map(t => t.actor))];
      for (const actor of holders) {
        if (actor.type !== "character" || (only && !only.actors.has(actor.id))) continue;
        try {
          const anc = actor.items.find(i => i.type === "ancestry");
          const packAnc = anc ? pack.find(d => d.uuid === sourceOf(anc)) ?? pack.find(d => d.name === anc.name || bare(d.name) === bare(anc.name)) : null;
          const r = ancestryTraitFixes(actor, packAnc, traitExtras);
          if (!r) continue;
          if (r.items.length) await actor.updateEmbeddedDocuments("Item", r.items, { arneyanMigration: true });
          if (r.create.length) await actor.createEmbeddedDocuments("Item", r.create, { arneyanMigration: true, arneyanGrant: true, arneyanNoChoice: true });
          if (!actor.isToken) (notes.words ??= []).push(`${actor.name}: ${nameList(r.names)} (ancestry)`);
        } catch (err) {
          console.warn(`Arneyan | ancestry traits: ${actor.name}`, err);
          missed(actor);
        }
      }
    } catch (err) {
      console.warn("Arneyan | HB 0.10.197 step", err);
    }
  }
  // HB 0.10.190 to 0.10.197: the new words for what changed, where a copy still has an older book's.
  if (wording) {
    for (const actor of game.actors) {
      if (only && !only.actors.has(actor.id)) continue;
      try {
        const { updates, names } = await bookWords(actor.items.contents ?? actor.items, fetch);
        if (!updates.length) continue;
        await actor.updateEmbeddedDocuments("Item", updates, { arneyanMigration: true });
        (notes.words ??= []).push(`${actor.name}: ${nameList([...new Set(names)])}`);
      } catch (err) {
        console.warn(`Arneyan | ${actor.name}: book words`, err);
        if (!notes.failed.some(f => f.id === actor.id)) notes.failed.push({ id: actor.id, name: actor.name });
      }
    }
    try {
      const world = only && !only.items ? [] : (game.items?.contents ?? []);
      const { updates, names } = await bookWords(world, fetch);
      if (updates.length) { await Item.updateDocuments(updates, { arneyanMigration: true }); (notes.words ??= []).push(`Items directory: ${nameList([...new Set(names)])}`); }
    } catch (err) {
      console.warn("Arneyan | Items directory: book words", err);
      if (!notes.failed.some(f => f.id === "items")) notes.failed.push({ id: "items", name: "the Items directory" });
    }
  }
  // HB 0.10.199 (R-S127): a Spellblade's Blade Style is a pick now.
  if (due && newerThan("0.10.217", from)) notes.styles = game.actors.filter(a => a.type === "character" && a.items.some(i => i.name === "Blade Style" && i.system?.optionChoice?.options?.length && !i.system.optionChoice.value?.length)).map(a => a.name);
  if (due) await game.settings.set(SYS, "migratedTo", version);
  // Tried again on the next loads, three times in all (then at the next version).
  const tries = due ? 1 : (Number(retry?.tries) || 1) + 1;
  const giveUp = notes.failed.length > 0 && tries >= 3;
  await writeRetry(notes.failed.length && !giveUp ? { version, actors: notes.failed.filter(f => f.id !== "items").map(f => f.id), items: notes.failed.some(f => f.id === "items"), tries, ...(rework ? { classes: true } : {}), ...(wording ? { words: true } : {}) } : null);
  const left = legacyDone ? 0 : (legacy === "update" ? 0 : notes.unstamped);
  const auto = Object.entries(notes.automatic);
  const scored = [...new Map(notes.scored.map(x => [x.id, x.name])).values()];
  const classAdded = Object.entries(notes.classAdded), classGone = Object.entries(notes.classGone), classLater = Object.entries(notes.classLater ?? {});
  const kitReplaced = Object.entries(notes.kitReplaced ?? {});
  const thief = notes.thief ?? [];
  const phased = [...new Set(notes.phase ?? [])];
  const kkSolo = [...new Set(notes.kkSolo ?? [])];
  const overCap = [...new Set(notes.overCap ?? [])];
  const vision = [...new Set(notes.vision ?? [])];
  const ancestry = [...new Set(notes.ancestry ?? [])];
  const deities = [...new Set(notes.deities ?? [])], words = [...new Set(notes.words ?? [])];
  const sight = [...new Set(notes.sight ?? [])], gone = [...new Set(notes.gone ?? [])], levels = [...new Set(notes.levels ?? [])], hitHarder = [...new Set(notes.damage ?? [])];
  if (words.length || deities.length || ancestry.length || vision.length || levels.length || hitHarder.length || sight.length || gone.length || overCap.length || res.items || res.world || notes.kept.length || left || notes.failed.length || scored.length || classAdded.length || classGone.length || classLater.length || kitReplaced.length || thief.length || phased.length || kkSolo.length) {
    const gms = game.users.filter(u => u.isGM).map(u => u.id);
    const extra = res.world ? ` and ${res.world} in the Items directory` : "";
    const keptList = notes.kept.slice(0, 40).map(k => `<li>${esc(k.label)} (${esc(k.fields.join(", "))})</li>`).join("") + (notes.kept.length > 40 ? `<li>and ${notes.kept.length - 40} more</li>` : "");
    const autoList = auto.slice(0, 40).map(([who, names]) => `<li><strong>${esc(who)}:</strong> ${esc([...new Set(names)].join(", "))}</li>`).join("") + (auto.length > 40 ? `<li>and ${auto.length - 40} more</li>` : "");
    const changed = [...new Set(notes.changed)];
    const any = res.items + res.world > 0;
    const head = any ? `${due ? "Updated" : "Tried again and updated"} ${res.items} item${res.items === 1 ? "" : "s"} on ${res.actors} actor${res.actors === 1 ? "" : "s"}${extra} from the compendiums.`
      : due ? "Nothing on your sheets was updated from the compendiums." : "Tried the update again.";
    const content = `<div class="arn-card"><p><strong>Arneyan ${esc(version)}:</strong> ${head}</p>`
      + (any ? `<p class="arn-card-meta">Rules, effects, uses, activities, saves, damage and areas now match the compendium, and descriptions take the new layout where their words are unchanged. Names, reworded descriptions and uses left stay. Tick "Keep my edits" on an item to stop updates changing it.</p>` : "")
      + (scored.length ? `<p><strong>Monsters given their scores</strong> (Monsters &amp; Treasure v0.10.5: attribute scores, saves worked out from them where yours were the book's old ones, and skills): ${esc(nameList(scored.length > 30 ? [...scored.slice(0, 30), `${scored.length - 30} more`] : scored))}.</p>` : "")
      + (classAdded.length ? `<p><strong>New class features</strong> (from the Handbook since this world last updated its classes). Added:</p><ul>${classAdded.slice(0, 40).map(([who, names]) => `<li><strong>${esc(who)}:</strong> ${esc(nameList([...new Set(names)]))}</li>`).join("")}${classAdded.length > 40 ? `<li>and ${classAdded.length - 40} more</li>` : ""}</ul>` : "")
      + (phased.length ? `<p><strong>Solos</strong> (Monsters &amp; Treasure v0.10.75): ${esc(nameList(phased.length > 30 ? [...phased.slice(0, 30), `${phased.length - 30} more`] : phased))} now fight in three phases with their phase HP, and take their type's villain actions; Bloodied is gone. Their descriptions are the Bestiary's new ones (any edits of yours there were replaced). Each is a normal creature until you tick <em>Run as solo</em> on its sheet (or in the Encounter Builder).</p>` : "")
      + (kkSolo.length ? `<p><strong>Keeps &amp; Kingdoms v0.5.4</strong> (the Kingfissure Worm is on Running a Solo): updated ${esc(nameList(kkSolo))}. A copy still on 375 HP now has 110 a phase, and the two lines that spoke of Bloodied, where they still stood as printed, speak of a phase change. Nothing else of yours on it was touched.</p>` : "")
      + (thief.length ? `<p><strong>Thief Skills</strong> (books v0.10.49): added to ${esc(nameList(thief))} (a Rogue: Lockpicking, Traps, Pick Pocket and Climb; an Assassin: Traps). Mountaineering is now Climb. The Rogue's old Open Locks, Pick Pocket, Find/Disable/Set Trap and Climb checks are now these skills.</p>` : "")
      + (classLater.length ? `<p><strong>Now at a higher level</strong> (Handbook changes): these features now come later than these characters' level. Remove them until the character reaches it:</p><ul>${classLater.slice(0, 40).map(([who, names]) => `<li><strong>${esc(who)}:</strong> ${esc(nameList([...new Set(names)]))}</li>`).join("")}</ul>` : "")
      + (hitHarder.length ? `<p><strong>Hit harder</strong> (Monsters &amp; Treasure v0.10.110: the new Damage targets; attacks you'd changed kept yours): ${esc(nameList(hitHarder))}.</p>` : "")
      + (levels.length ? `<p><strong>New Levels</strong> (Monsters &amp; Treasure v0.10.90; their saves follow the Level, other stats unchanged): ${esc(nameList(levels))}.</p>` : "")
      + (vision.length ? `<p><strong>Vision</strong> (Handbook v0.10.117: Drow, Duergar and Deep Gnomes have Deep darkvision; Bugbears, Half-Orcs, Hobgoblins and Orcs Low-Light Vision; Kobolds Darkvision 60ft; several peoples no special vision; Water Genasi Low-Light Vision; Tieflings see as their family does): ${esc(nameList(vision))}. Their ancestry, and their senses line where it still said the old vision, now match the book. Ancestry traits already on their sheets (the old sunlight lines) keep their old words: apply the ancestry again to refresh them.</p>` : "")
      + (ancestry.length ? `<p><strong>Ancestry traits</strong> (their once-a-day powers now have uses and buttons, with 1 Luck for another use where the book allows; Bite and Horns are weapons on the sheet): ${esc(nameList(ancestry))}. Uses already spent today count as full until the next rest.</p>` : "")
      + (sight.length ? `<p><strong>Low-Light Vision</strong> (Handbook v0.10.95: Aasimar, Automaton, Changeling, Dragonborn, Firbolg, Genasi, Gnome, Goliath, Lizardfolk, Mindryath and Minotaur no longer have darkvision): ${esc(nameList(sight))}. Their ancestry, and their senses line where it still said Darkvision 60ft, now give Low-Light Vision.</p>` : "")
      + (words.length ? `<p><strong>New book wording</strong> (Handbook v0.10.190 to v0.10.199: the gods' perks, the class, kit, ancestry and feat checks; Clerics and Druids no longer lose spell slots from 15th level). ${newerThan("0.10.216", from) && words.some(g => /Power Attack/.test(g)) ? "Power Attack has no switch now: once a round, damage rolled from an attack card that beat the AC by 5 or more has the extra die on it." : ""}${words.some(g => /Choose Your Blood/.test(g)) ? " A Half-Elf's Choose Your Blood waits for its pick on the sheet." : ""} These now read as the book does; any you'd reworded, or that still carry a rule of yours, were left:</p><ul>${words.slice(0, 40).map(g => `<li>${esc(g)}</li>`).join("")}${words.length > 40 ? `<li>and ${words.length - 40} more</li>` : ""}</ul>` : "")
      + (notes.styles?.length ? `<p><strong>Blade Style</strong> is a pick on the sheet now (Great Weapon's reroll is then rolled for you). To choose: ${esc(nameList(notes.styles))}.</p>` : "")
      + (deities.length ? `<p><strong>Gods' kits</strong> (Handbook v0.10.189: each god now gives its Domain's or Holy Order's power, twice a day from 9th, and standing, with its own perk; the god's own Granted Power is gone). Kits updated in place, new uses full:</p><ul>${deities.slice(0, 40).map(g => `<li>${esc(g)}</li>`).join("")}${deities.length > 40 ? `<li>and ${deities.length - 40} more</li>` : ""}</ul>` : "")
      + (gone.length ? `<p><strong>No longer in the books</strong> (cut, or folded into another, by a Handbook or Monsters &amp; Treasure update). Left where they are: delete them, or keep them as your own rules.</p><ul>${gone.slice(0, 40).map(g => `<li>${esc(g)}</li>`).join("")}${gone.length > 40 ? `<li>and ${gone.length - 40} more</li>` : ""}</ul>` : "")
      + (overCap.length ? `<p><strong>Above 20th level</strong> (the Handbook's cap since v0.10.86): ${esc(nameList(overCap))}. Their sheets are left as they are; level them down to 20th, or keep them as they are.</p>` : "")
      + (classGone.length ? `<p><strong>No longer in the books</strong> (cut, or folded into another feature, by a Handbook change since this world last updated its classes). Delete them, or they count twice:</p><ul>${classGone.slice(0, 40).map(([who, names]) => `<li><strong>${esc(who)}:</strong> ${esc(nameList([...new Set(names)]))}</li>`).join("")}</ul>` : "")
      + (kitReplaced.length ? `<p><strong>Replaced by a kit's feature</strong> (the kit's Reshapes line: Armoured Fury takes Thick Hide's place, Hold the Line replaces Combat Reflexes). They go at the character's next level up; delete them now, or they count twice until then:</p><ul>${kitReplaced.slice(0, 40).map(([who, names]) => `<li><strong>${esc(who)}:</strong> ${esc(nameList(names))}</li>`).join("")}</ul>` : "")
      + (auto.length ? `<p><strong>Now automatic</strong> (if you added a bonus by hand for any of these, take it off, or it counts twice):</p><ul>${autoList}</ul>` : "")
      + (notes.kept.length ? `<p><strong>Your edits kept</strong> on ${notes.kept.length} item${notes.kept.length === 1 ? "" : "s"} (the compendium changed these too):</p><ul>${keptList}</ul><button type="button" class="arn-migrate-force"><i class="fa-solid fa-arrows-rotate"></i> Update these anyway</button>` : "")
      + (left ? `<p>${left} older item${left === 1 ? "" : "s"} left as ${left === 1 ? "it was" : "they were"}; you'll be asked again after the next update.</p>` : "")
      + (notes.failed.length ? `<p class="arn-bad"><strong>Couldn't update</strong> ${esc(nameList(notes.failed.map(f => f.name)))} (the browser console has the error). ${giveUp ? `After ${tries} tries ${notes.failed.length === 1 ? "it's" : "they're"} left until the next version.` : `${notes.failed.length === 1 ? "It's" : "They're"} tried again the next time the world loads.`}</p>` : "")
      + `</div>`;
    await ChatMessage.create({ whisper: gms, speaker: { alias: "The Arneyan Codex" }, content, flags: { [SYS]: { migrateKept: notes.kept.map(k => k.uuid), migrateChanged: changed, migrateVersion: version } } });
  }
  return { items: res.items, actors: res.actors, world: res.world, scored: scored.length, kept: notes.kept.length, unstamped: left, automatic: auto.length, failed: notes.failed.length, changed: new Set(notes.changed).size };
}

const nameList = names => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);
/** What an earlier run couldn't update: { version, actors: [ids], items: bool }, or null. */
function readRetry() {
  try {
    const r = game.settings.get(SYS, "migrateRetry");
    return r && (r.actors?.length || r.items) ? r : null;
  } catch { return null; }
}
async function writeRetry(v) {
  try { await game.settings.set(SYS, "migrateRetry", v ?? {}); } catch { /* not registered (tests) */ }
}

/** "Update these anyway": replace the listed items' mechanics from the compendium, edits or not. Returns how many. */
export async function forceUpdate(uuids = [], { changed = null, version = null } = {}) {
  if (!game.user.isGM) return 0;
  const cache = new Map();
  const fetch = async uuid => {
    if (!cache.has(uuid)) cache.set(uuid, await fromUuid(uuid).catch(() => null));
    return cache.get(uuid);
  };
  let n = 0;
  const items = (await Promise.all(uuids.map(u => fromUuid(u).catch(() => null)))).filter(i => i instanceof Item);
  const byParent = new Map();
  for (const i of items) { const k = i.parent ?? null; byParent.set(k, [...(byParent.get(k) ?? []), i]); }
  for (const [actor, list] of byParent) {
    // A kit's granted features need their kit in the same pass; a kit updated here takes its granted features along
    // (Crushing Blow follows The Heavy Hand), with their own edits kept as in any update.
    // The listed items are forced; anything else here follows the fingerprints, and one with none is left alone.
    const ids = new Set(list.map(i => i.id));
    const listedKits = new Set(list.filter(i => i.type === "kit").map(i => i.id));
    const kits = actor ? actor.items.filter(x => x.type === "kit" && list.some(i => i.flags?.[SYS]?.grantedBy === x.id)) : [];
    const granted = actor ? actor.items.filter(x => x.type === "ability" && listedKits.has(x.flags?.[SYS]?.grantedBy) && !ids.has(x.id)) : [];
    const pool = actor ? [...new Set([...list, ...kits, ...granted])] : list;
    const ups = (await updatesFor(pool, actor, fetch, { legacy: "skip", forceIds: ids, notes: { kept: [], unstamped: 0, unstampedActors: new Set() } }))
      .filter(u => ids.has(u._id) || granted.some(i => i.id === u._id));
    if (!ups.length) continue;
    const mine = { changed: [] };
    keepCopies(pool, ups, version ?? currentVersion(), mine);
    try {
      if (actor) await actor.updateEmbeddedDocuments("Item", ups, { arneyanForce: true, arneyanMigration: true });
      else await Item.updateDocuments(ups, { arneyanMigration: true });
    } catch (err) { console.warn(`Arneyan | update anyway: ${actor?.name ?? "Items directory"}`, err); continue; }
    changed?.push(...mine.changed);
    // Counted as the report counts: an item whose mechanics changed (not only its fingerprints).
    n += ups.filter(u => Object.keys(u).some(k => k.startsWith("system."))).length;
  }
  return n;
}
