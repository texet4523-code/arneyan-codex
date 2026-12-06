// Character creation: a Warlock takes a patron (under its Path) and a Pact as two steps; the Knack can be any skill,
// one already on the sheet included (Kieran, 6 Dec).
import assert from "node:assert/strict";
import fs from "node:fs";
import "./harness.mjs";
for (const k of ["Actor", "Item", "Combatant", "ChatMessage"]) globalThis[k] ??= class {};
const P = await import("../arneyan/module/progression.mjs");
const kits = fs.readdirSync(new URL("../packs-src/kits/", import.meta.url)).filter(f => /^items_/.test(f))
  .map(f => JSON.parse(fs.readFileSync(new URL(`../packs-src/kits/${f}`, import.meta.url), "utf8")))
  .filter(d => d.system?.className === "Warlock").map(d => ({ value: d._id, name: d.name.replace(/\s*\(Warlock\)$/, ""), group: "Warlock Kits" }));
assert.equal(kits.length, 22);

const plain = P.warlockKits("Warlock", "Warlock", kits);
assert.equal(plain.patrons.length, 19, "every patron");
assert.ok(plain.patrons.every(e => e.group !== "Other patrons"), "each patron under its Path");
assert.deepEqual([...new Set(plain.patrons.map(e => e.group))], ["Path of the Infernal", "Path of the Abyss", "Path of the Fey", "Path of the Great Old One"]);
assert.deepEqual(plain.pacts.map(e => e.name).sort(), ["Pact of the Chain", "Pact of the Sculptor"], "the Blade goes with its own class");
const blade = P.warlockKits("Warlock", "Warlock (Pact of the Blade)", kits);
assert.deepEqual(blade.pacts.map(e => e.name), ["Pact of the Blade"]);
assert.equal(blade.patrons.length, 19);
assert.deepEqual(P.warlockKits("Witch", "Witch", kits), {}, "other classes keep one Kit step");

// The steps and what's added: a pact step, and the pact added with the patron.
const src = fs.readFileSync(new URL("../arneyan/module/progression.mjs", import.meta.url), "utf8");
assert.match(src, /kits\.length && "kit", pacts\.length && "pact"/);
assert.match(src, /if \(chosen\.pact\) await addFromUuid\(actor, chosen\.pact\);/);
// The Knack lists every skill (allSkills), not only the ones not yet on the sheet.
assert.match(src, /entries: narrowed && fits\.length \? fits : allSkills/);
assert.match(src, /const fits = allSkills\.filter/);
// The patron is never the Pact, whichever kit came first.
const F = await import("../arneyan/module/favour.mjs");
const items = [{ type: "class", name: "Warlock" }, { type: "kit", name: "Pact of the Chain (Warlock)", system: { className: "Warlock" } }, { type: "kit", name: "Orcus (Warlock)", system: { className: "Warlock" } }];
assert.equal(F.patronOf(items).name, "Orcus (Warlock)");
assert.equal(F.patronOf(items.slice(0, 2)), null, "a Pact alone: no patron yet");
console.log("chargen164 ok");
