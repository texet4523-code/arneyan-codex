// HB v0.10.108 and M&T v0.10.97 (R-S54, K360, K361): servant dice, the Chain's swap, the Hulk's one Slam, doubled
// Shapeshifter forms, bargain item values.
import assert from "node:assert/strict";
import fs from "node:fs";
import "./harness.mjs";
for (const k of ["Actor", "Item", "Combatant", "ChatMessage"]) globalThis[k] ??= class {};
const S = await import("../arneyan/module/summons.mjs");
const T = await import("../arneyan/module/transform.mjs");
const M = await import("../arneyan/module/migrate.mjs");
const { attacksOf } = await import("../arneyan/module/multiattack.mjs");
const pack = dir => fs.readdirSync(new URL(`../packs-src/${dir}/`, import.meta.url)).filter(f => /^(items|actors)_/.test(f))
  .map(f => JSON.parse(fs.readFileSync(new URL(`../packs-src/${dir}/${f}`, import.meta.url), "utf8")));
const monsters = pack("monsters");
const monster = n => monsters.find(m => m.name === n && m.type);
const row = n => Object.values(S.PACT_PATHS).flatMap(p => p.pool.flat()).find(s => s.name === n);

// Servants: Tier 1 and 2 dice doubled; Tier 3, and Tier 4 of Level 9 or lower, their own dice (the table shows them).
assert.ok(S.pactDoubled(1) && S.pactDoubled(2) && !S.pactDoubled(3) && !S.pactDoubled(4, 7));
assert.match(row("Barbed Devil").stats, /Claw \+9 \(1d6\+3\) x2 and tail \+9 \(2d6\+3\)/);
assert.equal(monster("Barbed Devil").items.find(i => i.name.startsWith("Tail")).system.damage, "2d6+3", "the Bestiary's dice, as the row");
assert.match(row("Erinyes").stats, /longbow \+12 \(1d8\+3 plus 3d6 poison/);
// The Star Spawn Hulk makes one Slam.
const hulk = S.applyServantAttacks(structuredClone(monster("Star Spawn Hulk").items), row("Star Spawn Hulk").stats).filter(i => i.type === "weapon");
assert.deepEqual(hulk.map(i => i.name), ["Slam"]);
assert.equal(attacksOf(hulk[0]), 1);

// The Chain: Unbroken Chain at 9th, Two servants at 17th (HB 0.10.161).
const [chain] = pack("kits").filter(k => k.name === "Pact of the Chain (Warlock)");
const at = n => chain.system.features.find(f => f.name === n)?.level;
assert.equal(at("Unbroken Chain"), 9);
assert.equal(at("Two servants"), 17);
assert.equal(M.CLASS_REWORK, "0.10.183");
{
  // An 11th-level Chain Warlock from before: had Two servants (9th), not Unbroken Chain (15th). The grant skips a
  // place a feature already holds (as syncKitFeatures does), and updates land on the items (as Foundry's do).
  const KIT = "Compendium.arneyan.kits.Item.chain";
  const feats = [{ name: "Frame", level: 1 }, { name: "Unbroken Chain", level: 9 }, { name: "Two servants", level: 17 }];
  const fetch = async u => (u === KIT ? { system: { features: feats } } : null);
  const run = async (name, twoServants, lvl = 11) => {
    const cls = { id: "c1", uuid: `${name}.c1`, type: "class", name: "Warlock", flags: { arneyan: { reworked: M.CLASS_REWORK } }, system: { levels: lvl, features: [] }, update: async () => {} };
    const kit = { id: "k1", uuid: `${name}.k1`, type: "kit", name: "Pact of the Chain (Warlock)", flags: {}, _stats: { compendiumSource: KIT }, system: { features: feats }, update: async () => {} };
    const g = (id, n, src, level) => ({ id, type: "ability", name: n, system: { level }, flags: { arneyan: { grantedBy: "k1", source: src } } });
    const items = [cls, kit, g("a", "Frame", "k1.0", 1), ...(twoServants ? [g("b", "Two servants", twoServants[0], twoServants[1])] : [])];
    const actor = { id: name, name, type: "character", items, updateEmbeddedDocuments: async (_, ups) => {
      for (const u of ups) { const i = items.find(x => x.id === u._id); for (const [k, v] of Object.entries(u)) if (k !== "_id") { const ks = k.split("."); let o = i; while (ks.length > 1) o = o[ks.shift()] ??= {}; o[ks[0]] = v; } }
    } };
    const got = [];
    const grant = { cls: async () => [], kit: async (a, k, only) => {
      const have = new Set(a.items.map(i => i.flags?.arneyan?.source));
      const n = [...only].filter(s => !have.has(s)).map(s => k.system.features[Number(s.split(".").pop())].name);
      got.push(...n); return n;
    } };
    const notes = { failed: [], classAdded: {}, classGone: {}, classLater: {} };
    await M.classRework([actor], fetch, grant, notes, { kitBefore: new Map([[`${name}.k1`, [1, 9, 15]]]), kitNamesBefore: new Map([[`${name}.k1`, ["Frame", "Two servants", "Unbroken Chain"]]]), classOf: x => x.items[0] });
    return { got, notes, two: items.find(i => i.id === "b") };
  };
  // After the main pass (which re-keys an untouched feature and gives it its new level).
  let r = await run("After", ["k1.2", 17]);
  assert.deepEqual(r.got, ["Unbroken Chain"], "Unbroken Chain is granted at 11th");
  assert.deepEqual(r.notes.classLater.After, ["Two servants (now level 17)"], "the GM is told Two servants moved to 17th");
  // A feature the GM kept as edited (the main pass left it at its old place and level).
  r = await run("Kept", ["k1.1", 9]);
  assert.deepEqual(r.got, ["Unbroken Chain"], "its old place doesn't block Unbroken Chain");
  assert.deepEqual([r.two.flags.arneyan.source, r.two.system.level], ["k1.2", 17]);
  assert.deepEqual(r.notes.classLater.Kept, ["Two servants (now level 17)"]);
  // 17th: had both; nothing to grant or tell.
  r = await run("Old", ["k1.2", 17], 18);
  assert.deepEqual([r.got, r.notes.classLater], [[], {}]);
  // 5th: neither.
  r = await run("Young", null, 5);
  assert.deepEqual([r.got, r.notes.classLater], [[], {}]);
}

// Shapeshifter: forms with double HP and damage dice, HP never above twice the druid's Max HP.
const bear = monster("Brown Bear");
const asDoc = d => ({ ...d, uuid: `Actor.${d._id}`, toObject: () => structuredClone(d) });
const druid = (shifter, max) => ({ name: "Ash", uuid: "Actor.ash", items: shifter ? [{ type: "kit", name: "Shapeshifter (Druid)" }] : [],
  system: { attributes: { hp: { value: max, max } }, abilities: {} }, effects: { contents: [] }, toObject: () => ({ name: "Ash", items: [], system: {}, prototypeToken: {}, ownership: {} }) });
const base = T.formData(druid(false, 200), asDoc(bear), { wildShape: true });
const twice = T.formData(druid(true, 200), asDoc(bear), { wildShape: true });
assert.equal(twice.system.attributes.hp.max, 2 * bear.system.attributes.hp.max);
assert.equal(base.system.attributes.hp.max, bear.system.attributes.hp.max);
const dice = d => d.items.filter(i => i.type === "weapon").map(i => i.system.damage);
assert.deepEqual(dice(twice), dice(base).map(S.doubleDice));
assert.notDeepEqual(dice(twice), dice(base));
// The druid's own kept spells and features aren't doubled (Wild Shape Casting).
const caster = { ...druid(true, 200), toObject: () => ({ name: "Ash", items: [{ _id: "sp1", type: "spell", name: "Flame Blade", system: { damage: "3d6" } }], system: {}, prototypeToken: {}, ownership: {} }) };
const kept = T.formData(caster, asDoc(bear), { wildShape: true, keepSpells: true });
assert.equal(kept.items.find(i => i.name === "Flame Blade")?.system.damage, "3d6");
assert.deepEqual(dice(kept), dice(twice));
const capped = T.formData(druid(true, 20), asDoc(bear), { wildShape: true });
assert.equal(capped.system.attributes.hp.max, 40, "never above twice the druid's Max HP");
assert.equal(T.formData(druid(false, 20), asDoc(bear), { wildShape: true }).system.attributes.hp.max, Math.min(20, bear.system.attributes.hp.max));
assert.ok(twice.flags.arneyan.transform.doubled && !base.flags.arneyan.transform.doubled);

// Bargain items: the Value column.
const prices = Object.fromEntries(pack("equipment").filter(j => /Bargain item/.test(j.system.description ?? "")).map(j => [j.name, j.system.price]));
assert.deepEqual(prices, { "Ring of Invisibility and Contrariness": "350 gp", "Cloak of the Hanged Man": "300 gp", "Boots of the Restless Road": "150 gp",
  "Crown of Honest Answers": "400 gp", "Gauntlets of the Iron Debt": "300 gp", "Lantern of the Drowned": "50 gp", "Mask of a Thousand Faces": "350 gp", "Blade of the Hungry Moon": "450 gp" });
// Background feats can't be trained later; Deadly Shot's wording.
assert.ok(pack("feats").filter(j => j.system.path === "Background Path").every(j => /can't train a Background feat later/.test(j.system.description)));
assert.match(pack("class-features").find(j => j.name === "Deadly Shot").system.description, /a firearm shot that adds your Dexterity modifier to its damage adds it again/);
console.log("OK books 0208");
