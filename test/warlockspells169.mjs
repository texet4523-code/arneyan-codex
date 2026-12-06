// A Warlock's Path and Pact spells, always known, come with each slot level (Kieran, 6 Dec).
import assert from "node:assert/strict";
import fs from "node:fs";
import "./harness.mjs";
for (const k of ["Actor", "Item", "Combatant", "ChatMessage"]) globalThis[k] ??= class {};
const P = await import("../arneyan/module/progression.mjs");
const D = await import("../arneyan/module/pact-data.mjs");
const cls = start => JSON.parse(fs.readFileSync(new URL(`../packs-src/classes/${fs.readdirSync(new URL("../packs-src/classes/", import.meta.url)).find(f => f.startsWith(start))}`, import.meta.url), "utf8"));
const warlock = cls("items_Warlock_5rO6"), blade = cls("items_Warlock_Pact_of_the_Blade");
const kit = n => ({ type: "kit", name: `${n} (Warlock)` });
// Abyss and the Chain: Darkness once; slot levels unlock at 1, 3, 7, 11, 15, 19 on the Warlock table.
const ws = P.warlockSpells(warlock, [kit("Orcus"), kit("Pact of the Chain")]);
assert.equal(ws.filter(w => w.name === "Darkness").length, 1, "Darkness once");
assert.ok(ws.find(w => w.name === "Darkness").dup, "and the player picks another 2nd-level spell (HB v0.10.136)");
assert.ok(ws.some(w => w.name === "Find Familiar" && w.kind === "always" && w.level === 1), "every Warlock knows Find Familiar");
assert.deepEqual(ws.filter(w => w.kind === "path").map(w => [w.name, w.slot, w.level]),
  [["Cause Fear", 1, 1], ["Darkness", 2, 3], ["Bestow Curse", 3, 7], ["Confusion", 4, 11], ["Cloudkill", 5, 15], ["Slay Living", 6, 19]]);
assert.deepEqual(ws.filter(w => w.kind === "pact" && w.level <= 5).map(w => w.name), ["Unseen Servant"], "at 5th: the Chain's 1st (HB v0.10.136; Darkness is the Path's)");
// The Blade: slots two rows lower, so its 2nd-level spells come later than 3rd; no 6th.
const bs = P.warlockSpells(blade, [kit("Asmodeus")]);
const blur = bs.find(w => w.name === "Blur");
assert.ok(blur && blur.level > 3, `Blur comes after 3rd for the Blade (${blur?.level})`);
assert.ok(!bs.some(w => w.slot === 6), "the Blade never has 6th-level slots");
assert.ok(bs.some(w => w.name === "Command" && w.level === 1));
// Not a Warlock: nothing; no patron or Pact: nothing.
assert.deepEqual(P.warlockSpells({ name: "Wizard", system: warlock.system }, [kit("Orcus")]), []);
assert.deepEqual(P.warlockSpells(warlock, []).map(w => w.name), ["Find Familiar"], "no patron or Pact: Find Familiar only");
// Every Path has six Path spells, every Pact its list.
for (const p of Object.values(D.PACT_DATA)) assert.equal(p.spells.length, 6, p.label);
assert.deepEqual(Object.keys(D.PACT_SPELLS).sort(), ["blade", "chain", "sculptor"]);
const M = await import("../arneyan/module/migrate.mjs");
assert.equal(M.WARLOCK_SPELLS, "0.10.169");
console.log("warlockspells169 ok");
