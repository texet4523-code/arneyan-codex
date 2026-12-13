// 0.10.206: R-S107 to R-S112 (HB 0.10.173 to 0.10.178): the Warlock Spell List, hand-picked class lists, new spells.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
const root = new URL("..", import.meta.url).pathname;
const dir = path.join(root, "packs-src", "spells");
const spells = fs.readdirSync(dir).map(f => JSON.parse(fs.readFileSync(path.join(dir, f)))).filter(d => d.type === "spell");
const by = Object.fromEntries(spells.map(d => [d.name, d.system]));
const on = (cls, n) => (by[n]?.classes ?? []).includes(cls);

// R-S107: the Warlock's choices are the list's 111 spells; Path spells are always known and no choice.
assert.equal(spells.filter(d => d.system.classes?.includes("Warlock")).length, 111);
for (const n of ["Enslave", "Slay Living"]) assert.ok(by[n].className === "Warlock" && !on("Warlock", n), n);
assert.ok(!on("Warlock", "Cause Fear") && on("Necromancer", "Cause Fear"));
// The book's short names reach the spells (Pact of the Sculptor): Halvard's Wall of Force, Orrin's Disintegrate.
const pact = fs.readFileSync(path.join(root, "arneyan/module/pact-data.mjs"), "utf8");
assert.ok(pact.includes(`"Halvard's Wall of Force"`) && pact.includes(`"Orrin's Disintegrate"`));

// R-S108 and R-S110: list moves.
for (const n of ["Curse of Lost Time", "Seal Fate", "Blister", "Doom Mark", "Resurrection"]) assert.ok(on("Necromancer", n), n);
for (const n of ["Cure Light Wounds", "Cure Serious Wounds"]) assert.ok(on("Bard", n), n);
for (const n of ["Wall of Flesh", "Curse of Lost Time", "Detect Alignment", "Astral Projection", "Grisly Growths"]) assert.ok(!on("Druid", n), n);
for (const n of ["Erase", "Rary's Mnemonic Enhancer"]) assert.ok(!on("Sorcerer", n), n);
assert.ok(!on("Cleric", "Rewinding Step"));
assert.ok(!on("Illusionist", "Spare the Dying"));
assert.equal(by["Disrupt Undead"].damageType, "force");
assert.equal(by["Final Sacrifice"].damageType, "necrotic");

// R-S111: thin levels filled, with arcane schools.
for (const n of ["Earthquake", "Whirlwind", "Animal Shapes", "Repel Metal or Stone"]) assert.ok(on("Sorcerer", n), n);
assert.ok(on("Witch", "Creeping Doom"));
assert.deepEqual(["Earthquake", "Whirlwind", "Repel Metal or Stone", "Animal Shapes", "Creeping Doom", "Resurrection"].map(n => by[n].school),
  ["Evocation", "Evocation", "Evocation", "Transmutation", "Conjuration", "Necromancy"]);

// R-S112: four new 7th-level spells.
assert.deepEqual(["Soul Reaping", "Grave Host"].map(n => [by[n].level, by[n].className]), [[7, "Necromancer"], [7, "Necromancer"]]);
assert.deepEqual(["Wildwood Surge", "Earth Maw"].map(n => [by[n].level, by[n].school, by[n].classes]), [[7, "Nature", ["Druid"]], [7, "Nature", ["Druid"]]]);
assert.ok(by["Wildwood Surge"].applies?.[0]?.statuses.includes("restrained") && by["Earth Maw"].applies?.[0]?.statuses.includes("restrained"));
console.log("sync206 ok");
