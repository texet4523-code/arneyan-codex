// Creation choices (Kieran, 6 Dec: "Classes that have unique paths need their own variations"): the Warlock's Pact
// invocations at 1st, the Wizard's school, the Druid's country, the Spellblade's bonded weapon, the Draconic line.
import assert from "node:assert/strict";
import fs from "node:fs";
import "./harness.mjs";
for (const k of ["Actor", "Item", "Combatant", "ChatMessage"]) globalThis[k] ??= class {};
const D = await import("../arneyan/module/documents.mjs");
const dir = sub => new URL(`../packs-src/${sub}/`, import.meta.url);
const load = (sub, start) => JSON.parse(fs.readFileSync(new URL(fs.readdirSync(dir(sub)).find(f => f.startsWith(start)), dir(sub)), "utf8"));
const ei = load("class-features", "items_Eldritch_Invocations_");
assert.equal(ei.system.level, 1, "Eldritch Invocations at 1st");
for (const c of ["items_Warlock_5rO6", "items_Warlock_Pact_of_the_Blade"]) assert.equal(load("classes", c).system.features.find(f => f.name === "Eldritch Invocations").level, 1);
const opts = ei.system.optionChoice.options;
const at1 = pact => D.pactFreeInvocations(opts.filter(o => D.optionOpen(o, 1, { blade: pact === "Blade", invocation: true })), pact).map(o => o.name);
assert.deepEqual(at1("Chain").sort(), ["Living Shield", "Shared Senses"]);
assert.ok(at1("Sculptor").length >= 2 && at1("Sculptor").includes("Agonising") && !at1("Sculptor").includes("Lance") && !at1("Sculptor").includes("Blinding"));
assert.ok(at1("Blade").length >= 2 && at1("Blade").every(n => /\(Blade/.test(opts.find(o => o.name === n).text)));
assert.ok(at1("Blade").includes("Life Drinker"));
const kit = n => ({ type: "kit", name: n });
assert.equal(D.pactOf({ items: [kit("Asmodeus (Warlock)"), kit("Pact of the Sculptor (Warlock)")] }), "Sculptor");
assert.equal(D.pactOf({ items: [{ type: "class", name: "Warlock (Pact of the Blade)" }] }), "Blade");
assert.equal(D.pactOf({ items: [kit("Asmodeus (Warlock)")] }), "");
const pick = (start, sub = "class-features") => load(sub, start).system;
assert.deepEqual(pick("items_School_Focus_").optionChoice.options.map(o => o.name), ["Abjuration", "Conjuration", "Divination", "Enchantment", "Evocation", "Illusion", "Necromancy", "Transmutation"]);
assert.equal(pick("items_Nature_Lore_Wisdom_").optionChoice.options.length, 8);
assert.equal(pick("items_Spellstrike_").weaponChoice.max, "1");
const drac = load("kits", "items_Draconic_Sorcerer_").system.features.find(f => f.name === "Bloodline Ability");
assert.deepEqual(drac.optionChoice.options.map(o => o.rules[0].value), ["fire 5", "cold 5", "lightning 5", "acid 5", "poison 5"]);
// An ancestry's weapon of choice (Tannith's Half-Elf, 6 Dec): the trait asks for it.
globalThis.foundry ??= {};
const P = await import("../arneyan/module/progression.mjs");
assert.equal(P.traitWeaponPicks("Sword, Long; Sword, Short; Bow, Long; plus one martial weapon of choice."), 1);
assert.equal(P.traitWeaponPicks("any two martial weapons of choice."), 2);
assert.equal(P.traitWeaponPicks("Dagger; Hammer, Light; Crossbow, Hand; Sling."), 0);
assert.deepEqual(P.traitExtras({ name: "Weapon training", text: "plus one martial weapon of choice." }).weaponChoice, { max: "1", value: [] });
assert.equal(P.traitExtras({ name: "Armour training", text: "light." }).weaponChoice, undefined);
const ancs = fs.readdirSync(dir("ancestries")).filter(f => f.startsWith("items_")).map(f => JSON.parse(fs.readFileSync(new URL(f, dir("ancestries")), "utf8")));
const choosers = ancs.filter(a => (a.system.traitList ?? []).some(t => t.name === "Weapon training" && P.traitWeaponPicks(t.text))).map(a => a.name).sort();
assert.ok(choosers.includes("Half-Elf") && choosers.includes("Human"), choosers.join());
const M = await import("../arneyan/module/migrate.mjs");
assert.equal(M.TRAIT_WEAPONS, "0.10.167");
// Bimble: coins as written (silver standard), and the ready-made labels.
const bimble = JSON.parse(fs.readFileSync(new URL(fs.readdirSync(dir("pregens")).find(f => f.startsWith("actors_Bimble")), dir("pregens")), "utf8"));
assert.equal(bimble.system.currency.sp, 4);
assert.ok(!bimble.system.currency.cp);
assert.ok(/<strong>Hook:<\/strong>/.test(bimble.system.details.biography) && !/Seat 1/.test(bimble.system.details.biography));
assert.equal(pick("items_Nature_Lore_Wisdom_").optionChoice.max, "1:1, 5:2, 9:3, 13:4");
assert.equal(pick("items_School_Focus_").optionChoice.max, "1:1, 10:2");
console.log("creation167 ok");
