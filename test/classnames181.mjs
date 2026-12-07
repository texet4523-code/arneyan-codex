// 0.10.181 (Kieran, 7 Dec; T188, F-R35): a class keeps the books' name. A player can't rename one; the GM's rename of a
// book class only changes the name the sheet shows; classes renamed before go back to the books' name on update.
import assert from "node:assert/strict";
import fs from "node:fs";
import "./harness.mjs";
const P = await import("../arneyan/module/protect.mjs");
const src = "Compendium.arneyan.classes.Item.tC62gCJQupQ4nV9D";
const necro = { type: "class", name: "Necromancer", _stats: { compendiumSource: src }, flags: {} };
assert.equal(P.classRename(necro, { name: "Neck-Romancer" }, {}, false), false, "a player can't rename a class");
assert.deepEqual(P.classRename(necro, { name: "Neck-Romancer" }, {}, true), { displayName: "Neck-Romancer" }, "the GM's rename is a label");
assert.deepEqual(P.classRename(necro, { name: "necromancer" }, {}, true), { displayName: "" }, "the books' name in other capitals clears it");
assert.equal(P.classRename(necro, { name: "Necromancer" }, {}, true), null, "a form that keeps the name changes nothing");
assert.equal(P.classRename(necro, { "system.levels": 4 }, {}, false), null, "a level change isn't a rename");
assert.equal(P.classRename({ type: "class", name: "Magus", _stats: { compendiumSource: src } }, { name: "Spellblade" }, { arneyanMigration: true }, true), null, "the system's own renames pass");
assert.equal(P.classRename({ type: "class", name: "Homebrew", flags: {} }, { name: "Other" }, {}, true), null, "a GM's own class renames freely");
assert.equal(P.classRename({ type: "kit", name: "Kit" }, { name: "Other" }, {}, false), null, "only classes");
const names = new Map([[src, "Necromancer"]]);
assert.deepEqual(P.classNameFixes([{ _id: "a", type: "class", name: "Neck-Romancer", _stats: { compendiumSource: src }, flags: {} }, { _id: "b", type: "class", name: "Necromancer", _stats: { compendiumSource: src } }, { _id: "c", type: "kit", name: "X" }], names),
  [{ _id: "a", name: "Necromancer", "flags.arneyan.displayName": "Neck-Romancer" }]);
assert.deepEqual(P.classNameFixes([{ _id: "a", type: "class", name: "Neck-Romancer", _stats: { compendiumSource: src }, flags: {} }, { _id: "s", type: "spell", name: "Animate Dead", system: { className: "Neck-Romancer" } }, { _id: "t", type: "spell", name: "Light", system: { className: "" } }], names),
  [{ _id: "a", name: "Necromancer", "flags.arneyan.displayName": "Neck-Romancer" }, { _id: "s", "system.className": "Necromancer" }], "its spells follow");
assert.match(fs.readFileSync(new URL("../arneyan/module/sheets.mjs", import.meta.url), "utf8"), /lockName: \(sys\.identified === false \|\| item\.type === "class"\) && !game\.user\.isGM/);
assert.match(fs.readFileSync(new URL("../arneyan/templates/item/item-sheet.hbs", import.meta.url), "utf8"), /placeholder="Name" \{\{#if lockName\}\}disabled/);
const hbs = fs.readFileSync(new URL("../arneyan/templates/actor/actor-sheet.hbs", import.meta.url), "utf8");
assert.equal((hbs.match(/flags\.arneyan\.displayName/g) ?? []).length, 4, "both class lists show the label");
assert.match(fs.readFileSync(new URL("../arneyan/module/migrate.mjs", import.meta.url), "utf8"), /classNameFixes\(actor\.items/);
console.log("OK class names 0.10.181");
