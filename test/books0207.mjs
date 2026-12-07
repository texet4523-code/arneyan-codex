// HB v0.10.106 (R-S51) and v0.10.107 (R-S53), M&T v0.10.96 (R-S52): Deadly Shot, Background Feats, Bargain Items, Mummy Rot.
import assert from "node:assert/strict";
import fs from "node:fs";
import "./harness.mjs";
for (const k of ["Actor", "Item", "Combatant", "ChatMessage"]) globalThis[k] ??= class {};
const E = await import("../arneyan/module/effects.mjs");
const D = await import("../arneyan/module/documents.mjs");
const M = await import("../arneyan/module/migrate.mjs");
const read = (dir, pred) => fs.readdirSync(new URL(`../packs-src/${dir}/`, import.meta.url)).filter(f => f.startsWith("items_"))
  .map(f => JSON.parse(fs.readFileSync(new URL(`../packs-src/${dir}/${f}`, import.meta.url), "utf8"))).filter(pred);

// ---- Deadly Shot
const [ds] = read("class-features", j => j.name === "Deadly Shot");
assert.ok(ds, "Deadly Shot is built");
assert.equal(ds.system.level, 5);
assert.match(ds.system.description, /Dexterity modifier to its damage adds it again/, "HB 0.10.108 wording");
const crit = ds.system.rules.find(r => r.key === "crit.range"), dmg = ds.system.rules.find(r => r.key === "damage");
assert.equal(crit.weapon, "firearm");
assert.deepEqual([5, 8, 9, 14, 15, 20].map(l => E.levelText(crit.value, l)), ["19", "19", "18", "18", "17", "17"]);
assert.equal(dmg.weapon, "firearm");
assert.ok(E.tableNotYet(dmg.value, 8), "no extra Dexterity before 9th");
assert.ok(!E.tableNotYet(dmg.value, 9));
assert.equal(E.levelText(dmg.value, 9), "@abilities.dex.mod", "rule data carries abilities.<x>.mod");
const [gun] = read("classes", j => j.name === "Gunslinger");
assert.ok(gun.system.features.some(f => f.name === "Deadly Shot" && f.level === 5 && f.uuid.endsWith(ds._id)));
const ids = JSON.parse(fs.readFileSync(new URL("../build/data/feature_ids.json", import.meta.url), "utf8"));
assert.deepEqual(ids.features["Gunslinger|Deadly Shot"], [ds._id], "its id is kept");

const [pistol] = read("equipment", j => j.name === "Paired Pistols");
const [sword] = read("equipment", j => j.name === "Sword, Long");
assert.ok(E.isFirearm(pistol), "a pistol is a firearm");
assert.ok(!E.isFirearm(sword));
assert.ok(E.weaponMatches({ weapon: "firearm" }, pistol) && !E.weaponMatches({ weapon: "firearm" }, sword));

// The rule as an actor carries it at 9th: +Dexterity on a pistol, nothing on a sword.
const ruleAt = cl => ({ ...dmg, value: E.levelText(dmg.value, cl), label: "Deadly Shot", data: { abilities: { dex: { mod: 4 } } } });
const ms = new E.ModSet([ruleAt(9)]);
assert.deepEqual(ms.forWeapon(pistol).mods.damage("damage").map(t => [t.label, t.value]), [["Deadly Shot", "+4"]]);
assert.deepEqual(ms.forWeapon(sword).mods.damage("damage"), []);
const critSet = new E.ModSet([{ ...crit, value: E.levelText(crit.value, 15), label: "Deadly Shot", data: {} }]);
assert.equal(critSet.forWeapon(pistol).mods.lowest("crit.range"), 17);
assert.equal(critSet.lowest("crit.range"), null, "not every attack's critical range");
// The Mechanist kit: Gunslinger features that work with a firearm work with a repeating crossbow.
const [rx] = read("equipment", j => j.name === "Crossbow, Repeating Heavy");
assert.ok(rx, "a repeating crossbow in the Catalogue");
const withKit = (w, kit) => ({ ...w, parent: { items: kit ? [{ type: "kit", name: "Mechanist" }] : [] } });
assert.ok(E.firearmForGunslinger(withKit(rx, true)) && !E.firearmForGunslinger(withKit(rx, false)));
assert.ok(E.weaponMatches({ weapon: "firearm" }, withKit(rx, true)));

const shooter = cl => ({ type: "character", items: [{ type: "ability", name: "Deadly Shot" }, { type: "class", name: "Gunslinger", system: { levels: cl } }] });
assert.equal(D.deadlyShotDice(shooter(9), pistol, "2d6x"), "2d6x", "from 9th a crit adds the dice again, exploding");
assert.equal(D.deadlyShotDice(shooter(15), pistol, "2d6r<=2x + 1d4"), "2d6x + 1d4x");
assert.equal(D.deadlyShotDice(shooter(8), pistol, "2d6x"), "", "not before 9th");
assert.equal(D.deadlyShotDice(shooter(12), sword, "1d8"), "", "firearms only");
assert.equal(D.deadlyShotDice({ type: "character", items: [{ type: "class", name: "Gunslinger", system: { levels: 12 } }] }, pistol, "2d6x"), "", "only with the feature");
assert.equal(M.CLASS_REWORK, "0.10.178", "worlds take Deadly Shot");

// ---- Background Feats (an optional rule)
const bg = read("feats", j => j.system.path === "Background Path");
assert.equal(bg.length, 16);
assert.deepEqual(bg.map(j => j.name).sort(), ["Cursed", "Exile", "Farmhand", "Guide", "Guild-Sworn", "Hermit", "Merchant's Child", "Noble Born", "Outlaw",
  "Pit Fighter", "Scholar's Apprentice", "Ship's Hand", "Soldier of the Line", "Street Urchin", "Temple Foundling", "Witch-Raised"]);
for (const j of bg) assert.match(j.system.description, /<strong>Perk\.<\/strong>.*<strong>Hook\.<\/strong>.*off by default/s, j.name);
assert.match(fs.readFileSync(new URL("../arneyan/module/downtime.mjs", import.meta.url), "utf8"), /e\.system\.path !== "Background Path"/, "never trained in downtime");

// ---- Bargain Items
const bargain = read("equipment", j => /Bargain item/.test(j.system.description ?? ""));
assert.equal(bargain.length, 8);
const by = n => bargain.find(j => j.name === n);
assert.equal(by("Ring of Invisibility and Contrariness").system.price, "350 gp", "the Ring's power is a Ring of Invisibility");
assert.equal(by("Blade of the Hungry Moon").type, "weapon");
assert.equal(by("Blade of the Hungry Moon").system.magic, 2);
assert.deepEqual(by("Blade of the Hungry Moon").system.bonusDamage.map(b => [b.formula, b.type]), [["1d6", "necrotic"]]);
assert.equal(by("Lantern of the Drowned").system.light.bright, 30);
for (const j of bargain) assert.match(j.system.description, /<strong>Key\.<\/strong>/, j.name);

// ---- Mummy Rot
for (const name of ["Mummy", "Mummy Lord"]) {
  const f = fs.readdirSync(new URL("../packs-src/monsters/", import.meta.url)).find(x => x.startsWith(`actors_${name.replace(/ /g, "_")}_`));
  const m = JSON.parse(fs.readFileSync(new URL(`../packs-src/monsters/${f}`, import.meta.url), "utf8"));
  const rot = m.items.find(i => i.name === "Mummy Rot");
  assert.match(rot.system.description, /only half the HP from any healing/, name);
  assert.match(rot.system.description, /end of each week/, name);
}
console.log("OK books 0207");
