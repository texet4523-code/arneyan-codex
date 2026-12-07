// One rule book, step 2 (K318, K333): the build reads the books as pandoc's document tree, not Word copies; and K333's
// Class Save DC number in feature text.
import assert from "node:assert/strict";
import fs from "node:fs";
import "./harness.mjs";
const src = p => fs.readFileSync(new URL(`../build/${p}`, import.meta.url), "utf8");
for (const f of ["build_codex.py", "build_spells.py", "build_classes.py", "build_class_kits.py", "build_class_spells.py", "build_actions.py", "lib.py", "books_md.py"]) {
  assert.ok(!/import docx|from docx|docx\.Document\(/.test(src(f)), `${f}: no python-docx`);
}
assert.match(src("books_md.py"), /"-t", "json"/);
assert.match(src("lib.py"), /def walk_book\(doc\)/);
const C = await import("../arneyan/module/chat.mjs");
const pc = { system: { classDC: 14, martialDC: 13, abilities: { str: { mod: 1 }, dex: { mod: 2 }, cha: { mod: 3 }, wis: { mod: 0 } } } };
assert.equal(C.classDCNumber(pc), 14);
assert.equal(C.classDCNumber(pc, "Strength or Dexterity"), 13, "manoeuvres: the martial DC");
assert.equal(C.classDCNumber(pc, "Charisma"), 14, "13 - 2 + 3");
assert.equal(C.classDCNumber({ system: { classDC: null } }), null, "a monster: left as written");
console.log("OK step 2 and the Class Save DC number");
// R-S35 (K333): Hag's Vigour at 1st, its improvement at 8th, back in the books (no longer a dropped feature).
const M = await import("../arneyan/module/migrate.mjs");
const dir = new URL("../packs-src/class-features/", import.meta.url);
const hv = fs.readdirSync(dir).filter(f => f.startsWith("items_Hag_s_Vigour")).map(f => JSON.parse(fs.readFileSync(new URL(f, dir), "utf8")));
assert.deepEqual(hv.map(d => [d.name, d.system.level]).sort((a, b) => a[1] - b[1]), [["Hag's Vigour", 1], ["Hag's Vigour improves", 8]]);
assert.ok(!M.DROPPED_FEATURES.has(`Compendium.arneyan.class-features.Item.${hv.find(d => d.name.endsWith("improves"))._id}`));
assert.equal(M.CLASS_REWORK, "0.10.177");
console.log("OK Hag's Vigour");
// Review fixes: a manoeuvre or martial feat that only says "your Class Save DC" uses Strength or Dexterity.
{
  const C = await import("../arneyan/module/chat.mjs");
  const pc = { system: { classDC: 15, martialDC: 14, abilities: { str: { mod: 0 }, dex: { mod: 2 }, cha: { mod: 1 } } } };
  assert.equal(C.classDCNumber(pc, "", { type: "ability", system: { kind: "action" } }), 14, "Called Shot");
  assert.equal(C.classDCNumber(pc, "", { type: "feat", system: { path: "Martial Path" } }), 14, "Shove");
  assert.equal(C.classDCNumber(pc, "", { type: "ability", system: { kind: "class" } }), 15);
  assert.equal(C.classDCNumber(pc, "Dexterity or Strength"), 14);
  assert.equal(C.classDCNumber(pc, "your Charisma"), 13);
  assert.equal(typeof C.registerClassDCEnricher, "function");
  console.log("OK manoeuvre DCs");
}
