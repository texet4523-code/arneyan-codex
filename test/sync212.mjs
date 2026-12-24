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
const sheet = (kitName, value = 1) => { const it = { id: "b", type: "ability", name: "Bloodline Ability", usesCount: { value, max: 1 }, system: { uses: { max: 1 }, damage: "1d6" }, flags: { arneyan: { grantedBy: "k" } } };
  return { items: [{ id: "k", type: "kit", name: kitName }, it] }; };
const got = (a, atHalf) => O.optionsFor(a, { on: "hurt", self: true, atHalf }, O.TESTS).map(o => o.item.name);
assert.deepEqual(got(sheet("Wild-born (Sorcerer)"), true), ["Bloodline Ability"]);
assert.deepEqual(got(sheet("Wild-born (Sorcerer)"), false), []);
assert.deepEqual(got(sheet("Wild-born (Sorcerer)", 0), true), [], "once per encounter");
assert.deepEqual(got(sheet("Draconic (Sorcerer)"), true), []);
// The class's own placeholder of the same name, still on an older sheet, doesn't hide the kit's.
const two = sheet("Wild-born (Sorcerer)");
two.items.unshift({ id: "p", type: "ability", name: "Bloodline Ability", system: { uses: { max: 0 } }, flags: { arneyan: { grantedBy: "cls" } } });
assert.deepEqual(O.optionsFor(two, { on: "hurt", self: true, atHalf: true }, O.TESTS).map(o => o.item.id), ["b"]);
// An older copy the GM left as it was has no damage on its card: not offered.
const plainOld = sheet("Wild-born (Sorcerer)"); delete plainOld.items[1].system.damage;
assert.deepEqual(got(plainOld, true), []);
const C = await import("../arneyan/module/combat.mjs");
assert.ok(C.isReactionItem({ type: "ability", name: "Bloodline Ability", system: { description: burst.description } }), "listed under Out of turn");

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
const miracle = { name: "Miracle", system: { level: 9, ritual: true, prepared: true } };
assert.ok(!R.canRitual(miracle, { name: "Battle Priest", classLevel: 17, slots: slots(5) }), "no 9th-level slot");
assert.ok(R.canRitual(miracle, { name: "Cleric", classLevel: 17, slots: slots(9) }));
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
const { OLD_WORDS, OLD_SLOTS } = await import("../arneyan/module/old-words.mjs");
const all = { spells, kits, classes, "class-features": pack("class-features"), equipment: pack("equipment"), ancestries: pack("ancestries"), feats: pack("feats") };
const fetch = async u => { const [, , p, , id] = String(u).split("."); return clone(all[p]?.find(d => d._id === id) ?? null); };
for (const k of Object.keys(OLD_WORDS)) assert.ok(await fetch(k.split("#")[0]), k);
const uuid = (p, d) => `Compendium.arneyan.${p}.Item.${d._id}`;
const bolt = spells.find(s => s.name === "Fire Bolt"), boltU = uuid("spells", bolt);
const oldText = "<p>Old words of the book.</p>";
const does = o => ({ save: o.save, saveEffect: o.saveEffect, damage: o.damage, damageType: o.damageType, uses: clone(o.uses ?? {}), rules: clone(o.rules ?? []) });
const boltDoes = does(bolt.system), burstDoes = does(burst);
const marks = { [boltU]: M.textMark(oldText), [`${uuid("kits", wild)}#1`]: M.textMark(oldText) };
const oldTable = clone(sorc.system.slotTable); oldTable[14][7] = 1;
assert.ok(OLD_SLOTS[uuid("classes", sorc)].includes(M.hash(oldTable)), "the mark is the old book's table");
const mk = (id, type, name, src, system, flags = {}) => ({ id, type, name, system, flags, _stats: src ? { compendiumSource: src } : {} });
const items = [mk("1", "spell", "Fire Bolt", boltU, { ...boltDoes, description: "<p><strong>Old words</strong> of the book.</p>" }),
  mk("2", "spell", "Fire Bolt", boltU, { ...boltDoes, description: "<p>My own words.</p>" }),
  mk("3", "spell", "Fire Bolt", boltU, { ...boltDoes, description: oldText }, { arneyan: { keepCustom: true } }),
  mk("4", "kit", wild.name, uuid("kits", wild), { description: "x", features: [] }),
  mk("5", "ability", "Bloodline Ability", null, { ...burstDoes, description: oldText }, { arneyan: { grantedBy: "4", source: "4.1" } }),
  mk("6", "class", "Sorcerer", uuid("classes", sorc), { description: "mine", slotTable: oldTable }),
  mk("7", "class", "Sorcerer", uuid("classes", sorc), { description: "mine", slotTable: [[1]] }),
  mk("8", "spell", "Fire Bolt", boltU, { ...boltDoes, saveEffect: "Negates", description: oldText })];
const { updates } = await M.bookWords(items, fetch, marks);
assert.deepEqual(updates.map(u => u._id), ["1", "5", "6"]);
assert.equal(updates[0]["system.description"], bolt.system.description);
assert.equal(updates[1]["system.description"], burst.description);
assert.deepEqual(updates[2]["system.slotTable"], sorc.system.slotTable);
for (const u of updates) { const i = items.find(x => x.id === u._id); for (const [k, v] of Object.entries(u)) if (k.startsWith("system.")) i.system[k.slice(7)] = v; }
assert.equal((await M.bookWords(items, fetch, marks)).updates.length, 0, "once");
assert.equal(items.at(-1).system.description, oldText, "still negates (the GM left it): it keeps the words that say so");
assert.ok(M.doesAsBook({ rules: [{ key: "ac", value: "1", when: "", label: "" }] }, { rules: [{ key: "ac", value: "1" }] }), "blank defaults are no difference");
assert.ok(!M.doesAsBook({ rules: [{ key: "ac", value: "2" }] }, { rules: [{ key: "ac", value: "1" }] }), "an edited rule is");
assert.ok(OLD_WORDS[boltU].length > 1, "the book's earlier texts count too");

// HB 0.10.192: Cloudkill and Wall of Ice halve; an untouched old copy is known by its words.
const { saveMultiplier } = await import("../arneyan/module/chat.mjs");
for (const [n, line] of [["Cloudkill", "Half damage, and it does not die"], ["Wall of Ice", "Half damage and no push"]]) {
  const sp = spells.find(s => s.name === n);
  assert.equal(sp.system.saveEffect, line); assert.equal(saveMultiplier(line), 0.5); assert.match(sp.system.description, /halves/);
  assert.ok(OLD_WORDS[uuid("spells", sp)]?.length, n);
}
console.log("sync212 ok");
