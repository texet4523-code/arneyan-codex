// 0.10.189, the Sheet & Card Standard's sweep, classes group part 2 (R-F67): the Features tab in four groups (Use,
// Out of turn, Always on, Reminders) with each row's source, pool and your level's dice, and the resource strip.
import assert from "node:assert/strict";
import fs from "node:fs";
import "./harness.mjs";
for (const k of ["Actor", "Item", "Combatant", "ChatMessage"]) globalThis[k] ??= class {};
globalThis.Hooks ??= { on() {}, once() {}, callAll() {} };
const src = f => fs.readFileSync(new URL(`../arneyan/${f}`, import.meta.url), "utf8");
const S = await import("../arneyan/module/sheets.mjs");

// The strip: HP (temp), slots left by level, the pools features spend from, Luck.
const items = [
  { name: "Patron Favour", type: "ability", system: { uses: { value: 1, max: 3 } } },
  { name: "Dark Gift", system: { uses: { pool: "Patron Favour" } } },
  { name: "Rage", system: { uses: { value: 2, max: 2 } } }];
const actor = { system: { attributes: { hp: { value: 20, max: 30, temp: 5 } }, luck: { value: 4 } }, items };
const strip = S.resourceStrip(actor, [{ name: "Warlock", levels: [{ level: 0, isCantrip: true, total: 0 }, { level: 1, left: 1, total: 2 }, { level: 2, left: 0, total: 1 }] }]);
assert.deepEqual(strip.map(s => s.label), ["HP", "Slots", "Patron Favour", "Luck"]);
assert.match(strip[0].value, /<strong>20<\/strong>\/30.*\+5 temp/);
assert.equal(strip[1].value, "1st <strong>1</strong>/2 · 2nd <strong>0</strong>/1");
assert.equal(strip[2].value, "<strong>1</strong>/3");
assert.equal(strip[3].value, "<strong>4</strong>");
assert.equal(S.resourceStrip({ system: { attributes: { hp: { value: 5, max: 30 } } }, items: [] })[0].low, true, "low HP stands out");

// The four groups, in order, for a character; a creature keeps its own.
const sh = src("module/sheets.mjs");
assert.match(sh, /const FOUR = \{ use: "Use", react: "Out of turn", auto: "Always on", note: "Reminders" \}/);
assert.match(sh, /if \(isReactionFeature\(a\) \|\| promptedTrait\(a\) \|\| rerollTrait\(a\)\) return FOUR\.react;\s*if \(selfUsed\(a\)\) return FOUR\.auto;\s*if \(actionable\(a\)\) return FOUR\.use;\s*if \(\(a\.system\.rules \?\? \[\]\)\.length\) return FOUR\.auto;\s*return FOUR\.note;/);
assert.match(sh, /context\.strip = resourceStrip\(actor, spellSections\)/);
const tpl = src("templates/actor/abilities-list.hbs");
assert.match(tpl, /\{\{#if now\}\}<span class="arn-now-chip"/, "your level's dice beside the name");
assert.match(tpl, /\{\{#if source\}\}\{\{source\}\}/, "the source line on the row");
assert.match(tpl, /\{\{#if pool\}\} · \{\{pool\}\}/, "a Path gift shows its pool's count");
assert.match(tpl, /\{\{#if \.\.\/auto\}\} · <i class="fa-solid fa-bolt"[^\n]*\{\{else if @root\.isNpc\}\}\{\{#if item\.system\.rules\.length\}\}/, "the bolt in Always on, and on a creature's rules");
assert.match(src("templates/actor/actor-sheet.hbs"), /<div class="arn-strip" aria-label="Resources">/);
// The open activities come resolved for the level ("2d6"): the tables are read from the item's own (TAC, 0.10.189).
const L = await import("../arneyan/module/levelnow.mjs");
const sys = { activities: [{ name: "Exploit damage", kind: "damage", formula: "1:1d6, 5:2d6, 13:3d6, 17:4d6" }] };
assert.deepEqual(L.itemTables(sys, 5, "Exploit", [{ name: "Exploit damage", formula: "2d6" }]).map(t => t.value), ["2d6"]);
// Two entries with one name (Cauldron Brews' Hag's Remedy): the open one is read, not the first.
const twin = { activities: [{ name: "Brew", kind: "note", maxLevel: 8 }, { name: "Brew", kind: "heal", minLevel: 9, formula: "9:2d8, 13:4d8" }] };
assert.deepEqual(L.itemTables(twin, 13, "Brew", [{ name: "Brew", kind: "heal", minLevel: 9, formula: "4d8" }]).map(t => t.value), ["4d8"]);
assert.match(src("styles/arneyan.css"), /\.arn-strip-item \{[^}]*color: var\(--arn-ink\)/, "the strip's text shows on the dark header");
console.log("sync189 ok");
