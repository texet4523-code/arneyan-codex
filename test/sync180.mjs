// 0.10.180: HB 0.10.159 (R-S91): the Spellblade casts up to 7th-level spells, +2d6 bonus dice from 3rd, two Open
// Slots from 10th, twelve Class-Only spells of 5th to 7th level.
import assert from "node:assert/strict";
import fs from "node:fs";
import "./harness.mjs";
for (const k of ["Actor", "Item", "Combatant", "ChatMessage"]) globalThis[k] ??= class {};
globalThis.Hooks ??= { on() {}, once() {}, callAll() {} };
const activities = JSON.parse(fs.readFileSync(new URL("../build/data/activities.json", import.meta.url), "utf8"));
const pack = dir => fs.readdirSync(new URL(`../packs-src/${dir}/`, import.meta.url)).filter(f => /^items_/.test(f))
  .map(f => JSON.parse(fs.readFileSync(new URL(`../packs-src/${dir}/${f}`, import.meta.url), "utf8"))).filter(d => d.system);

const sb = pack("classes").find(c => c.name === "Spellblade");
const table = JSON.stringify(sb.system);
assert.match(table, /maximum spell level of 7th/);
const spells = pack("spells");
const NEW = { 5: ["Severing Edge", "Mirror Blade", "Sealing Strike", "Cleave Passage"], 6: ["Edge of Unmaking", "Arcane Aegis", "Phantom Arsenal", "Bind the Blade"], 7: ["Final Verdict", "Avatar of the Blade", "Duelling Circle", "Blade Gate"] };
for (const [lvl, names] of Object.entries(NEW)) for (const n of names) {
  const s = spells.find(x => x.name === n);
  assert.ok(s, n);
  assert.equal(s.system.level, Number(lvl), n);
}
assert.match(spells.find(x => x.name === "Severing Edge").system.damage, /6d8/);
assert.match(spells.find(x => x.name === "Final Verdict").system.damage, /8d8/);
const sp = n => spells.find(x => x.name === n).system;
assert.equal(sp("Avatar of the Blade").save, "", "Advantage on Fortitude saves is its buff, not a save");
assert.equal(sp("Sealing Strike").concentration, false, "it ends the target's concentration");
assert.equal(sp("Duelling Circle").saveEffect, "Negates");
assert.equal(sp("Duelling Circle").template.fromSelf, true, "centred on you");
assert.equal(sp("Mirror Blade").range, "Self", "Warded Self doubles it");

const ls = activities["Spellstrike|Spellblade"].activities.filter(a => /^Levelled/.test(a.name));
assert.deepEqual(ls.map(a => [a.name, a.formula]), [["Levelled Spellstrike (1st-2nd)", "1d6"], ["Levelled Spellstrike (3rd or higher)", "2d6"]]);
assert.match(ls[1].text, /Mirror Blade and Avatar of the Blade can be the spell/);

const W = await import("../arneyan/module/wizard.mjs");
const cls = lv => ({ type: "class", name: "Spellblade", system: { levels: lv } });
assert.deepEqual([3, 9, 10, 20].map(l => W.openCount({ items: [] }, cls(l))), [1, 1, 2, 2]);
assert.deepEqual(W.slotCounts({ slots: [null, { total: 5 }, { total: 5 }, { total: 4 }, { total: 4 }, { total: 3 }, { total: 2 }, { total: 1 }] }), { 1: 5, 2: 5, 3: 4, 4: 4, 5: 3, 6: 2, 7: 1 });
const M = await import("../arneyan/module/migrate.mjs");
assert.equal(M.CLASS_REWORK, "0.10.180");
console.log("OK sync 0.10.180");
