// HB v0.10.110 and M&T v0.10.98 (R-S56, K365; R-S55, K362): renamed spells keep their ids, the session 7 spells,
// the Illusionist's always-prepared spells, the Glamourwright's Charisma, Parry's magic bonus, Doubling Up with Master.
import assert from "node:assert/strict";
import fs from "node:fs";
import "./harness.mjs";
for (const k of ["Actor", "Item", "Combatant", "ChatMessage"]) globalThis[k] ??= class {};
const pack = dir => fs.readdirSync(new URL(`../packs-src/${dir}/`, import.meta.url)).filter(f => /^(items|actors)_/.test(f))
  .map(f => JSON.parse(fs.readFileSync(new URL(`../packs-src/${dir}/${f}`, import.meta.url), "utf8")));
const spells = pack("spells"), sp = n => spells.find(s => s.name === n);
const R = JSON.parse(fs.readFileSync(new URL("../build/data/spell_renames.json", import.meta.url), "utf8"));
const { SPELL_ALIASES } = await import("../arneyan/module/spell-aliases.mjs");
const M = await import("../arneyan/module/migrate.mjs");
const E = await import("../arneyan/module/effects.mjs");
const AM = await import("../arneyan/module/data/actor-models.mjs");
const P = await import("../arneyan/module/progression.mjs");

// Renamed spells: same id, the new name; the old name still finds them; world copies are renamed.
assert.equal(Object.keys(R.renames).length, 42);   // 19, then 23 more in HB v0.10.114
for (const [now, was] of Object.entries(R.renames)) {
  const s = sp(now);
  assert.ok(s, now);
  assert.equal(s._id, R.ids[now], `${now} keeps ${was}'s id`);
  assert.ok(!sp(was), `no ${was} left`);
  assert.equal(SPELL_ALIASES[was.toLowerCase()], now);
  assert.deepEqual(M.RENAMED_FEATURES[`Compendium.arneyan.spells.Item.${s._id}`], [was, now]);
}
assert.equal(SPELL_ALIASES.hex, "Malediction");
const wand = pack("equipment").find(e => e.name === "Wand of Magic Missiles");
assert.deepEqual(wand.system.itemSpells.map(e => e.name), ["Jorhim's Magic Missile"]);
const lich = pack("monsters").filter(m => m.type && m.items.some(i => i.type === "spell" && /^Atreus's Time Stop/.test(i.name)));
assert.ok(lich.length > 0, "monsters cast the renamed spells");
assert.ok(!pack("monsters").some(m => m.type && m.items.some(i => i.type === "spell" && /^(Time Stop|Magic Missile|Spectral Force)\b/.test(i.name))));

// The session 7 spells.
assert.match(sp("Phantasmal Killer").system.saveEffect, /^Half damage and Shaken/);
assert.equal(sp("Vision of Death").system.level, 6);
assert.match(sp("Vision of Death").system.saveEffect, /^Negates/);
assert.deepEqual(sp("Vision of Death").system.classes, ["Illusionist", "Necromancer", "Warlock"]);
assert.equal(sp("Greater Phantasmal Force").system.level, 5);
assert.equal(sp("Dispel Illusion").system.level, 2);
assert.equal(sp("Dispel Magic").system.level, 4);
assert.equal(sp("Feeblemind").system.level, 7);
for (const n of ["Slow", "Gaseous Form", "Reverse Gravity", "Sunburst", "Astral Projection"]) assert.ok(!sp(n).system.classes.includes("Illusionist"), n);
assert.ok(sp("Sleep").system.classes.includes("Illusionist"));
assert.deepEqual(sp("Vision").system.classes, ["Wizard", "Cleric", "Witch"]);   // the Witch from HB 0.10.152

// The Illusionist: spells its features keep prepared.
const feats = pack("class-features");
const grant = n => feats.find(f => f.name === n && f.system.className === "Illusionist")?.system.grantSpells;
assert.deepEqual(grant("Eye for the False"), [{ name: "Disguise Self", level: 1 }]);
assert.deepEqual(grant("Half-Real"), [{ name: "Shadow Monsters", level: 15 }]);
assert.deepEqual(grant("Spell Use"), [{ name: "Shadow Magic", level: 9 }]);
{
  // syncGrantedSpells on a 9th-level Illusionist: Disguise Self and Shadow Magic, not Shadow Monsters; an old copy marked prepared.
  const src = { "U.eye": { system: { grantSpells: grant("Eye for the False") } }, "U.use": { system: { grantSpells: grant("Spell Use") } }, "U.half": { system: { grantSpells: grant("Half-Real") } } };
  globalThis.fromUuid = async u => src[u] ?? null;
  const docs = Object.fromEntries(["Disguise Self", "Shadow Magic", "Shadow Monsters"].map(n => [n, sp(n)]));
  game.packs = { get: () => ({ getIndex: async () => Object.values(docs).map(d => ({ _id: d._id, name: d.name })), getDocument: async id => { const d = Object.values(docs).find(x => x._id === id); return { uuid: `Compendium.arneyan.spells.Item.${id}`, toObject: () => structuredClone(d) }; } }) };
  const flagged = (id, source) => ({ id, type: "ability", name: id, system: {}, flags: { arneyan: { grantedBy: "c1", source } }, getFlag: function (_, k) { return this.flags.arneyan[k]; } });
  const items = [flagged("eye", "U.eye"), flagged("use", "U.use"), flagged("half", "U.half")];
  const created = [], updated = [];
  const actor = { items, createEmbeddedDocuments: async (_, d) => created.push(...d), updateEmbeddedDocuments: async (_, u) => updated.push(...u), deleteEmbeddedDocuments: async () => {} };
  items.find = Array.prototype.find; items.filter = Array.prototype.filter;
  const cls = { id: "c1", name: "Illusionist", system: { levels: 9 } };
  await P.syncGrantedSpells(actor, cls);
  assert.deepEqual(created.map(c => [c.name, c.system.prepared, c.flags.arneyan.grantedSpell, c.system.className]), [["Disguise Self", true, "c1", "Illusionist"], ["Shadow Magic", true, "c1", "Illusionist"]]);
  delete game.packs; delete globalThis.fromUuid;
}

// The Glamourwright casts with Charisma, for everything Intelligence does in the class.
const kit = pack("kits").find(k => k.name === "Glamourwright (Illusionist)");
assert.equal(kit.system.castingAbility, "cha");
assert.ok(pack("kits").filter(k => k.system.castingAbility).every(k => k.name === "Glamourwright (Illusionist)"));
const ill = { name: "Illusionist", system: { castingAbility: "int" } };
ill.parent = { items: [ill, { type: "kit", system: { castingAbility: "cha", className: "Illusionist" } }] };
assert.equal(AM.castingAbilityOf(ill), "cha");
const plain = { name: "Illusionist", system: { castingAbility: "int" }, parent: { items: [] } };
assert.equal(AM.castingAbilityOf(plain), "int");
assert.equal(AM.castingAbilityOf({ name: "Fighter", system: { castingAbility: "" }, parent: { items: [] } }), "");
const acts = JSON.parse(fs.readFileSync(new URL("../build/data/activities.json", import.meta.url), "utf8"));
assert.equal(acts["Glamour|Illusionist"].uses.formula, "max(1, @casting.illusionist + floor(@cl/2))", "the Illusionist's own casting modifier");
// A world Glamourwright takes Charisma from the compendium (kitFill), unless the GM keeps the kit's edits.
assert.deepEqual(M.kitFill({ type: "kit", system: { castingAbility: "" }, flags: {} }, { type: "kit", system: { castingAbility: "cha" } }), { "system.castingAbility": "cha" });
assert.deepEqual(M.kitFill({ type: "kit", system: { castingAbility: "" }, flags: { arneyan: { keepCustom: true } } }, { type: "kit", system: { castingAbility: "cha" } }), {});
assert.deepEqual(M.kitFill({ type: "kit", system: {}, flags: {} }, { type: "kit", system: {} }), {});
// The 15th-level Intelligence Bonus is a Charisma bonus for a Glamourwright.
{
  const ruleKeys = kitCast => {
    const cls = { type: "class", name: "Illusionist", system: { levels: 15, castingAbility: "int" } };
    const items = [cls, { type: "kit", name: "Glamourwright (Illusionist)", system: { className: "Illusionist", castingAbility: kitCast } },
      { type: "ability", name: "Intelligence Bonus", system: { className: "Illusionist", level: 15, rules: [{ key: "ability.int", value: "1" }] } }];
    return E.collectRules({ type: "character", items, system: {} }, { level: 15 }).filter(r => r.label === "Intelligence Bonus").map(r => r.key);
  };
  assert.deepEqual(ruleKeys("cha"), ["ability.cha"]);
  assert.deepEqual(ruleKeys(""), ["ability.int"]);
}

// Parry adds the weapon's magic bonus; Doubling Up counts Master training.
const parry = feats.find(f => f.name === "Flourish Manoeuvres").system.activities.find(a => a.name === "Parry");
assert.equal(parry.bonus, "@bth + @meleeMagic");
const w = (magic, extra = {}) => ({ type: "weapon", system: { equipped: true, magic, ranged: false, ...extra } });
assert.equal(AM.meleeMagicOf({ items: [w(1), w(2, { range: "20ft" }), w(3, { ranged: true })] }), 2, "a thrown dagger is a melee weapon; a pistol isn't");
assert.equal(AM.meleeMagicOf({ items: [w(2, { equipped: false })] }), 0);
// The spells whose level, concentration, range or area changed: world copies take them once.
const gpf = sp("Greater Phantasmal Force");
const old = { type: "spell", _stats: { compendiumSource: `Compendium.arneyan.spells.Item.${gpf._id}` }, system: { level: 2, concentration: true, range: "Range 240ft", area: "30ft cube" }, flags: {} };
assert.deepEqual(M.spellFieldsFill(old, gpf), { "flags.arneyan.spells0210": true, "system.level": 5, "system.area": gpf.system.area });
assert.deepEqual(M.spellFieldsFill({ ...old, flags: { arneyan: { spells0210: true } } }, gpf), {}, "once");
assert.deepEqual(M.spellFieldsFill({ ...old, _stats: { compendiumSource: `Compendium.arneyan.spells.Item.${sp("Fireball")._id}` } }, sp("Fireball")), {});
assert.deepEqual(E.doublingUpParts({ feat: ["Keen Eye"], dis: [] }, ["Master training"]).map(p => p.value), [2]);
assert.deepEqual(E.doublingUpParts({ feat: ["Keen Eye"], dis: [] }), []);

// Spells Per Day at 15th and 16th; worlds take them.
const cls = n => pack("classes").find(c => c.name === n);
assert.deepEqual(cls("Illusionist").system.slotTable.slice(14, 16), [[6, 6, 5, 5, 4, 4, 3, 2, 1, 0], [7, 6, 5, 5, 4, 4, 3, 2, 2, 0]], "Illusionist");
// HB 0.10.140 (R-S79): the Wizard's slots hold spells, so its table has one more slot of every level.
assert.deepEqual(cls("Wizard").system.slotTable.slice(14, 16), [[6, 7, 6, 6, 5, 5, 4, 3, 2, 0], [7, 7, 6, 6, 5, 5, 4, 3, 3, 0]], "Wizard");
assert.equal(M.CLASS_REWORK, "0.10.183");
console.log("OK books 0210");
