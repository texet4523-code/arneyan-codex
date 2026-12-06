// Option pickers offer only what the level opens (Kieran, 6 Dec: a 1st-level Warlock was offered 8th-level Path gifts),
// and Blade invocations only with the Pact of the Blade.
import assert from "node:assert/strict";
import fs from "node:fs";
import "./harness.mjs";
for (const k of ["Actor", "Item", "Combatant", "ChatMessage"]) globalThis[k] ??= class {};
const D = await import("../arneyan/module/documents.mjs");
const feat = n => JSON.parse(fs.readFileSync(new URL(`../packs-src/class-features/${fs.readdirSync(new URL("../packs-src/class-features/", import.meta.url)).find(f => f.startsWith(`items_${n}_`))}`, import.meta.url), "utf8"));
const gifts = feat("Path_Patron_and_Pact").system.optionChoice.options;
const at = (opts, lvl, o) => opts.filter(x => D.optionOpen(x, lvl, o)).map(x => x.name);
assert.ok(gifts.every(o => [1, 8].includes(D.optionMinLevel(o))), "every gift names 1st or 8th");
assert.ok(at(gifts, 1).length === 8 && !at(gifts, 1).includes("Far Realm Rift") && !at(gifts, 1).includes("Eye of Bolothamogg"), "1st: the 1st-level gifts only");
assert.ok(at(gifts, 8).includes("Far Realm Rift"));
const inv = feat("Eldritch_Invocations").system.optionChoice.options;
const burst = inv.find(o => o.name === "Burst");
assert.equal(D.optionMinLevel(burst), 6);
assert.ok(!D.optionOpen(burst, 5) && D.optionOpen(burst, 6));
const ld = inv.find(o => o.name === "Life Drinker"), bladeOnly = inv.find(o => /\(Blade, (skirmisher|great weapon)/.test(o.text));
assert.ok(D.optionOpen(ld, 20, { blade: false, invocation: true }), "Life Drinker with any Pact");
assert.ok(!D.optionOpen(bladeOnly, 20, { blade: false, invocation: true }) && D.optionOpen(bladeOnly, 20, { blade: true, invocation: true }));
const arrows = feat("Arrow_Repertoire").system.optionChoice.options;
assert.deepEqual(arrows.filter(o => D.optionOpen(o, 1)).map(o => o.name).sort(), ["Broadhead Arrow", "Fire Arrow", "Rope Arrow", "Whistling Arrow"]);
assert.equal(arrows.filter(o => D.optionOpen(o, 15)).length, 8);
console.log("options165 ok");
