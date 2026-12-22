// 0.10.212: R-S123 (HB 0.10.190 and 0.10.191, K459, K461): half damage on a saved cantrip, the Sorcerer's touch-ups,
// rituals from Spells Known, the Wizard's cantrip swap, and the world update's new words.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import "./harness.mjs";
const root = new URL("..", import.meta.url).pathname;
const pack = p => fs.readdirSync(path.join(root, "packs-src", p)).filter(f => f.endsWith(".json")).map(f => JSON.parse(fs.readFileSync(path.join(root, "packs-src", p, f)))).filter(d => d.system);
const spells = pack("spells").filter(d => d.type === "spell"), kits = pack("kits"), classes = pack("classes");
const clone = v => JSON.parse(JSON.stringify(v));

// Every damaging cantrip with a save halves; the ones with another effect say it stops.
const hurt = spells.filter(s => s.system.level === 0 && s.system.damage && s.system.save);
assert.equal(hurt.length, 11);
for (const s of hurt) { assert.match(s.system.saveEffect, /^Half/, s.name); assert.match(s.system.description, /halves/, s.name); }
assert.equal(hurt.find(s => s.name === "Ray of Frost").system.saveEffect, "Half damage and not slowed");

// The Sorcerer.
const sorc = classes.find(c => c.name === "Sorcerer");
assert.deepEqual([14, 15, 16].map(l => sorc.system.slotTable[l - 1][7]), [2, 2, 2]);
const wild = kits.find(k => k.name === "Wild-born (Sorcerer)"), burst = wild.system.features[1];
assert.deepEqual([burst.save, burst.damageType, burst.uses.per, burst.uses.max], ["ref", "force", "encounter", 1]);
const dice = cl => Math.max(1, Math.floor(cl / 4));
assert.equal(burst.damage, "(max(1, floor(@cl / 4)))d6");
assert.deepEqual([1, 4, 7, 8, 20].map(dice), [1, 1, 1, 2, 5]);

// Offered out of turn at half Max HP or below, crossing it or already there, and only to the Wild-born.
const O = await import("../arneyan/module/outofturn.mjs");
const sheet = (kitName, value = 1) => { const it = { id: "b", type: "ability", name: "Bloodline Ability", usesCount: { value, max: 1 }, system: { uses: { max: 1 } }, flags: { arneyan: { grantedBy: "k" } } };
  return { items: [{ id: "k", type: "kit", name: kitName }, it] }; };
const got = (a, atHalf) => O.optionsFor(a, { on: "hurt", self: true, atHalf }, O.TESTS).map(o => o.item.name);
assert.deepEqual(got(sheet("Wild-born (Sorcerer)"), true), ["Bloodline Ability"]);
assert.deepEqual(got(sheet("Wild-born (Sorcerer)"), false), []);
assert.deepEqual(got(sheet("Wild-born (Sorcerer)", 0), true), [], "once per encounter");
assert.deepEqual(got(sheet("Draconic (Sorcerer)"), true), []);

// Rituals: known casters always, the rest when prepared; never in combat, never above what they can cast.
const R = await import("../arneyan/module/ritual.mjs");
const slots = n => Array.from({ length: 10 }, (_, i) => ({ total: i && i <= n ? 1 : 0 }));
const rit = (level, more = {}) => ({ name: "Detect Magic", system: { level, ritual: true, ...more } });
assert.ok(R.canRitual(rit(1), { name: "Sorcerer", classLevel: 1, slots: slots(1) }));
assert.ok(R.canRitual(rit(1), { name: "Bard", classLevel: 1, slots: slots(1) }));
assert.ok(R.canRitual(rit(1), { name: "Warlock (Pact of the Blade)", classLevel: 3, slots: slots(2) }));
assert.ok(!R.canRitual(rit(1), { name: "Cleric", classLevel: 1, slots: slots(1) }), "not prepared");
assert.ok(R.canRitual(rit(1, { prepared: true }), { name: "Cleric", classLevel: 1, slots: slots(1) }));
assert.ok(!R.canRitual(rit(1), { name: "Bard", classLevel: 1, slots: slots(1) }, { fighting: true }));
assert.ok(!R.canRitual(rit(3), { name: "Bard", classLevel: 1, slots: slots(1) }));
assert.ok(!R.canRitual({ name: "Fireball", system: { level: 3 } }, { name: "Sorcerer", classLevel: 9, slots: slots(5) }));
assert.ok(R.canRitual({ name: "Alter Reality", system: { level: 9, ritual: true } }, { name: "Bard", classLevel: 17, slots: slots(8) }), "17th level: as a Ritual, though not cast as a spell");
assert.ok(!R.canRitual({ name: "Alter Reality", system: { level: 9, ritual: true } }, { name: "Bard", classLevel: 16, slots: slots(8) }));
// The four with their own Ritual text are Ritual spells in the compendium.
for (const n of R.OWN_RITUAL) assert.ok(spells.find(s => s.name === n)?.system.ritual, n);

// The Wizard's swap: its own cantrips only, no two becoming the same.
const W = await import("../arneyan/module/wizard.mjs");
const book = [{ id: "a", name: "Light", system: { level: 0 }, flags: {} }, { id: "b", name: "Fire Bolt", system: { level: 0 }, flags: {} },
  { id: "c", name: "Mage Hand", system: { level: 0 }, flags: { arneyan: { grantedBy: "x" } } }, { id: "d", name: "Shield", system: { level: 1 }, flags: {} }];
const own = W.swappableCantrips(book);
assert.deepEqual(own.map(s => s.id), ["b", "a"]);
assert.deepEqual(W.cantripSwaps({ "cantrip-a": "u1", "cantrip-b": "" }, own), [{ id: "a", uuid: "u1" }]);
assert.equal(W.cantripSwaps({ "cantrip-a": "u1", "cantrip-b": "u1" }, own), null);

// The update's words: an untouched copy takes the new ones, a reworded or kept one stays, and it runs once.
const M = await import("../arneyan/module/migrate.mjs");
const { OLD_WORDS_0212, OLD_SLOTS_0212 } = await import("../arneyan/module/words-0212.mjs");
const all = { spells, kits, classes, "class-features": pack("class-features") };
const fetch = async u => { const [, , p, , id] = String(u).split("."); return clone(all[p]?.find(d => d._id === id) ?? null); };
for (const k of Object.keys(OLD_WORDS_0212)) assert.ok(await fetch(k.split("#")[0]), k);
const uuid = (p, d) => `Compendium.arneyan.${p}.Item.${d._id}`;
const bolt = spells.find(s => s.name === "Fire Bolt"), boltU = uuid("spells", bolt);
const oldText = "<p>Old words of the book.</p>";
const marks = { [boltU]: M.textMark(oldText), [`${uuid("kits", wild)}#1`]: M.textMark(oldText) };
const oldTable = clone(sorc.system.slotTable); oldTable[14][7] = 1;
assert.equal(M.hash(oldTable), OLD_SLOTS_0212[uuid("classes", sorc)], "the mark is the old book's table");
const mk = (id, type, name, src, system, flags = {}) => ({ id, type, name, system, flags, _stats: src ? { compendiumSource: src } : {} });
const items = [mk("1", "spell", "Fire Bolt", boltU, { description: "<p><strong>Old words</strong> of the book.</p>" }),
  mk("2", "spell", "Fire Bolt", boltU, { description: "<p>My own words.</p>" }),
  mk("3", "spell", "Fire Bolt", boltU, { description: oldText }, { arneyan: { keepCustom: true } }),
  mk("4", "kit", wild.name, uuid("kits", wild), { description: "x", features: [] }),
  mk("5", "ability", "Bloodline Ability", null, { description: oldText }, { arneyan: { grantedBy: "4", source: "4.1" } }),
  mk("6", "class", "Sorcerer", uuid("classes", sorc), { description: "mine", slotTable: oldTable }),
  mk("7", "class", "Sorcerer", uuid("classes", sorc), { description: "mine", slotTable: [[1]] })];
const { updates } = await M.bookWords(items, fetch, marks);
assert.deepEqual(updates.map(u => u._id), ["1", "5", "6"]);
assert.equal(updates[0]["system.description"], bolt.system.description);
assert.equal(updates[1]["system.description"], burst.description);
assert.deepEqual(updates[2]["system.slotTable"], sorc.system.slotTable);
for (const u of updates) { const i = items.find(x => x.id === u._id); for (const [k, v] of Object.entries(u)) if (k.startsWith("system.")) i.system[k.slice(7)] = v; }
assert.equal((await M.bookWords(items, fetch, marks)).updates.length, 0, "once");
assert.equal(M.WORDS_0212, "0.10.212");
console.log("sync212 ok");
