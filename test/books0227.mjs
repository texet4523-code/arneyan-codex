// HB 0.10.128 to 0.10.130, M&T 0.10.101, K&K 0.5.12 (R-S67, K376, K377): the Rules Voice sweep finished, and older
// button texts put right against the books (Cauldron Brews, Control Undead, Metamagic, Chaos Incarnate, Storm-born,
// the Illusionist's tricks, Wild Shape, scrolls).
import assert from "node:assert/strict";
import fs from "node:fs";
import "./harness.mjs";
const pack = dir => fs.readdirSync(new URL(`../packs-src/${dir}/`, import.meta.url)).filter(f => /^items_/.test(f))
  .map(f => JSON.parse(fs.readFileSync(new URL(`../packs-src/${dir}/${f}`, import.meta.url), "utf8"))).filter(d => d.system);
const lock = JSON.parse(fs.readFileSync(new URL("../build/site.lock", import.meta.url), "utf8"));
const atLeast = (v, w) => v.localeCompare(w, undefined, { numeric: true }) >= 0;
assert.ok(atLeast(lock.books.HB, "0.10.130") && atLeast(lock.books.MT, "0.10.101") && atLeast(lock.books.KK, "0.5.12"));
const cf = Object.fromEntries(pack("class-features").map(d => [`${d.name}|${d.system.className}`, d]));
const act = (k, n) => (cf[k]?.system.activities ?? []).find(a => a.name === n);

/* Saves written the new way ("Will negates", "Reflex halves") are read; a quoted phrase is not a save. */
const kits = Object.fromEntries(pack("kits").map(k => [k.name, k]));
assert.equal(kits["Baalzebul (Warlock)"].system.features[0].save, "will");
assert.equal(kits["Storm-born (Sorcerer)"].system.features.find(f => f.name === "Bloodline Awakening").save, "ref");
assert.equal(cf["Convincing Illusions|Illusionist"].system.save, "");

/* The four gear items the Catalogue renamed keep their ids. */
const eq = Object.fromEntries(pack("equipment").map(d => [d.name, d._id]));
assert.deepEqual([eq["Chain (20ft)"], eq["Rope, Hemp (50ft)"], eq["Rope, Silk (50ft)"]], ["aqEZ0wI6LHPwaTir", "7szdJEVM0KQpNBZI", "DhZ43z2utGJHmuG3"]);
assert.equal(eq["Acorns / Flower Buds / Leaves (such as Ash, Oak or Yew)"], "An4s60FHORwvngni");

/* Button texts as the books say. */
assert.match(act("Turn Undead|Cleric", "Control Undead").text, /no more than half your Cleric level .*twice your Cleric level/);
const cb = n => act("Cauldron Brews|Witch", n).text;
assert.match(cb("Witch Bottle"), /9:Advantage on saves of two kinds/);
assert.match(cb("Hex Oil"), /one hit of the wielder's choice each round/);
assert.match(cb("Familiar's Broth"), /1:Fed to the familiar: it ranges up to 5 miles/);
assert.match(cb("Threshold Salt"), /until your next long rest/);
assert.match(act("Metamagic Options|Sorcerer", "Empowered Spell").text, /enhanced: reroll any number of the damage dice/);
assert.match(act("Chaos Incarnate|Sorcerer", "Chaos Incarnate").text, /Minor Corruption/);
assert.match(act("Wild Shape|Druid", "Wild Shape").text, /natural beast .*maximum 10/);
assert.doesNotMatch(act("Mirage Step|Illusionist", "Mirage Step").text, /provoking/);
const storm = kits["Storm-born (Sorcerer)"].system.features.find(f => f.name === "Bloodline Awakening");
assert.match(storm.activities.find(a => a.name === "Storm").text, /each other creature that starts its turn within 30ft/);
assert.equal(storm.applies?.[0]?.rounds, "encounter", "the fly speed lasts the encounter");

/* A scroll read outside its tradition: the card names the plain caster level and DC. */
const gear = fs.readFileSync(new URL("../arneyan/module/gear.mjs", import.meta.url), "utf8");
const G = await import("../arneyan/module/gear.mjs");
assert.equal(G.scrollOutsideNote({ system: { level: 3, save: "will" } }, 9, 17), "Read by someone outside its tradition: caster level 5, DC 15.");
assert.equal(G.scrollOutsideNote({ system: { level: 3, save: "" } }, 9, 17), "Read by someone outside its tradition: caster level 5.");
assert.equal(G.scrollOutsideNote({ system: { level: 3, save: "will" } }, 5, 15), "", "a scroll of unknown origin reads the same for everyone");
console.log("books0227 ok");
