// 0.10.175: the display items from the 6 Dec playtest (F-B21 2, 5, 10, 11, 12).
import assert from "node:assert/strict";
import fs from "node:fs";
const read = f => fs.readFileSync(new URL(`../arneyan/${f}`, import.meta.url), "utf8");
// (2) Lists inside an opened row read as lists, not the row's grid.
assert.match(read("styles/arneyan.css"), /\.arneyan \.arn-list\.table \.arn-expand li/);
// (5) Conditions you can see: the large icon over the token for the helpless conditions, never over Dead.
const I = await import("../arneyan/module/tokenicons.mjs");
assert.equal(I.bigStatus(new Set(["unconscious", "prone"])), "unconscious");
assert.equal(I.bigStatus(["stunned"]), "stunned");
assert.equal(I.bigStatus(["unconscious", "dead"]), "", "the Dead overlay wins");
assert.equal(I.bigStatus(["poisoned"]), "");
assert.match(read("module/arneyan.mjs"), /registerTokenIcons\(\)/);
// (10) A spell opens on its description, with its details as chips.
const sheets = read("module/sheets.mjs");
assert.match(sheets, /this\._activeTab \?\?= spell \? "description" : "details"/);
assert.match(read("templates/item/item-sheet.hbs"), /descFacts/);
// (11) A spell level's + browses that level of the caster's class list.
assert.match(sheets, /filters: \{ level, \.\.\.\(cls \? \{ class: cls \} : \{\}\) \}/);
// (12) The spell summon window says where they appear.
assert.match(read("module/summons.mjs"), /in unoccupied spaces you can see; they are placed beside you/);
console.log("display175: ok");
