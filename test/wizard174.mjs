// 0.10.174: the Wizard's slots hold spells (HB 0.10.140 to 0.10.142, R-S79).
import assert from "node:assert/strict";
import fs from "node:fs";
import "./harness.mjs";
const W = await import("../arneyan/module/wizard.mjs");
const sp = (id, level, extra = {}) => ({ id, name: id, type: "spell", system: { level, school: "Evocation", ...extra } });
// The book filter: 1st or higher, at the slot's level or lower, by school.
const book = [sp("mm", 1), sp("sleep", 1, { school: "Enchantment" }), sp("web", 2, { school: "Conjuration" }), sp("fb", 3), sp("light", 0)];
assert.deepEqual(W.bookFor(book, 2).map(s => s.id), ["web", "mm", "sleep"]);
assert.deepEqual(W.bookFor(book, 3, "evocation").map(s => s.id), ["fb", "mm"]);
// Casting picks the lowest unused slot holding the spell, then Rote Learning, then an open slot.
const w = { levels: { 1: [{ spell: "mm", used: false }, { spell: "sleep", used: false }], 2: [{ spell: "mm", used: false }, { spell: "", open: true, used: false }] }, school: [{ school: "Evocation", level: 3, spell: "fb", used: false }] };
assert.deepEqual(W.pickSlot(w, "mm", 1), { kind: "level", level: 1, index: 0, fill: false });
assert.deepEqual(W.pickSlot(w, "web", 2), { kind: "level", level: 2, index: 1, fill: true }, "Open Slots");
assert.deepEqual(W.pickSlot(w, "fb", 3), { kind: "school", level: 3, index: 0, fill: false }, "School Focus");
assert.equal(W.pickSlot(w, "fb", 3, {}).kind, "school");
// Review: a School Focus slot of a lower level is spent before a higher one holding the same spell.
assert.deepEqual(W.pickSlot({ levels: { 5: [{ spell: "fb", used: false }] }, school: [{ level: 3, spell: "fb", used: false }] }, "fb", 3), { kind: "school", level: 3, index: 0, fill: false });
assert.equal(W.pickSlot({ levels: { 1: [{ spell: "mm", used: true }] } }, "mm", 1), null, "spent");
assert.deepEqual(W.pickSlot({ levels: { 2: [{ spell: "web", used: false }] } }, "sleep", 1, { rote: "sleep" }), { kind: "level", level: 2, index: 0, fill: false, rote: true }, "Rote Learning");
assert.equal(W.pickSlot({ levels: { 1: [{ spell: "mm", used: false }] } }, "web", 2), null, "a 2nd-level spell never in a 1st-level slot");
// A long rest: every slot unused, open slots empty again, a reminder due.
const day = W.freshDay({ levels: { 1: [{ spell: "mm", used: true, at: 5 }, { spell: "web", open: true, used: true, at: 6 }] }, school: [{ spell: "fb", used: true }] });
assert.deepEqual(day.levels[1].map(e => [e.spell, e.used]), [["mm", false], ["", false]]);
assert.ok(day.due && !day.school[0].used);
// Arcane Recovery: freeing a pip frees the most recently spent slot (with its spell).
const m = W.matchUsed({ levels: { 1: [{ spell: "a", used: true, at: 1 }, { spell: "b", used: true, at: 9 }, { spell: "c", used: false }] } }, 1, 1);
assert.deepEqual(m.levels[1].map(e => e.used), [true, false, false]);
// Open Slots: one, two from 10th.
const actor = lvl => ({ items: [{ type: "ability", name: "Open Slots", system: {} }] });
assert.equal(W.openCount(actor(), { system: { levels: 9 } }), 1);
assert.equal(W.openCount(actor(), { system: { levels: 10 } }), 2);
assert.deepEqual(W.slotCounts({ slots: [{}, { total: 5 }, { total: 0 }, { total: 2 }] }), { 1: 5, 3: 2 });
// Wiring.
const read = f => fs.readFileSync(new URL(`../arneyan/${f}`, import.meta.url), "utf8");
assert.match(read("module/documents.mjs"), /W\.castWritten\(actor, wizCls, this\)/);
assert.match(read("module/documents.mjs"), /restWizard\(this\)/);
assert.match(read("templates/actor/actor-sheet.hbs"), /data-action="writeSlots"/);
assert.match(read("module/arneyan.mjs"), /registerWizard\(\)/);
const ids = JSON.parse(fs.readFileSync(new URL("../build/data/feature_ids.json", import.meta.url), "utf8"));
for (const k of ["Wizard|Decipher", "Wizard|Held Rite", "Wizard|Ritual Scholar", "Wizard|Your Master's Book", "Wizard|Open Slots"]) assert.ok(ids.features[k], k);
assert.match(read("module/wizard.mjs"), /the slots already spent stay spent/);
console.log("wizard174: ok");
