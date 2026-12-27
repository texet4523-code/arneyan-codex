// 0.10.183: HB 0.10.160 (R-S92): Spell Sight joins Spellstrike at 1st with Spellbreaker; the 13th-level feature is
// Spell Sight improves. HB 0.10.161 (R-S93): the Chain's Two servants at 17th.
import assert from "node:assert/strict";
import fs from "node:fs";
import "./harness.mjs";
for (const k of ["Actor", "Item", "Combatant", "ChatMessage"]) globalThis[k] ??= class {};
globalThis.Hooks ??= { on() {}, once() {}, callAll() {} };
const pack = dir => fs.readdirSync(new URL(`../packs-src/${dir}/`, import.meta.url)).filter(f => /^items_/.test(f))
  .map(f => JSON.parse(fs.readFileSync(new URL(`../packs-src/${dir}/${f}`, import.meta.url), "utf8"))).filter(d => d.system);
const src = f => fs.readFileSync(new URL(`../arneyan/module/${f}`, import.meta.url), "utf8");

// Spell Sight in Spellstrike; the 13th-level feature keeps its id under its new name.
const feats = pack("class-features");
const strike = feats.find(f => f.name === "Spellstrike" && /Spellblade/.test(f.system.className ?? ""));
assert.ok(strike, "Spellstrike");
assert.match(strike.system.description, /Spell Sight[\s\S]*Spellbreaker/, "Spellstrike carries Spell Sight and Spellbreaker");
const imp = feats.find(f => f.name === "Spell Sight improves");
assert.equal(imp?._id, "H9npeSWa7O18xSch", "the old Spell Sight id");
assert.ok(!feats.some(f => f.name === "Spell Sight" && /Spellblade/.test(f.system.className ?? "")), "no separate Spell Sight");
const M = await import("../arneyan/module/migrate.mjs");
assert.equal(M.CLASS_REWORK, "0.10.183");
assert.deepEqual(M.RENAMED_FEATURES["Compendium.arneyan.class-features.Item.H9npeSWa7O18xSch"], ["Spell Sight", "Spell Sight improves"]);

// Spellbreaker: the Spellstrike rider's damage disrupts concentration; old cards ("1", true) still read as Nalwood.
const D = await import("../arneyan/module/documents.mjs");
assert.equal(D.disruptName("Spellbreaker"), "Spellbreaker");
assert.equal(D.disruptName("1"), "Nalwood");
assert.equal(D.disruptName(true), "Nalwood");
assert.equal(D.disruptName("<b>anything</b>"), "Nalwood", "only the books' names reach a card");
// A delivered cantrip's own damage carries Spellbreaker too (its button and a touch cantrip's straight roll).
assert.match(src("riders.mjs"), /rollItemDamage\(\{ hits: target[\s\S]{0,120}?disrupt: "Spellbreaker" \}\)/);
assert.match(src("riders.mjs"), /_actionButtons\(\{ dc, cl, disrupt: "Spellbreaker" \}\)/);
assert.match(src("documents.mjs"), /class="arn-item-damage" data-item-uuid="\$\{this.uuid\}"\$\{disrupt \? ` data-disrupt=/);
assert.match(src("chat.mjs"), /rollItemDamage\(\{ disrupt: btn.dataset.disrupt \?\? "" \}\)/);
assert.equal(D.disruptLabel("Spellbreaker"), "Spellbreaker: a Spellstrike hit");
assert.equal(D.disruptLabel("Nalwood"), "Nalwood disrupts the Weave");
assert.match(src("riders.mjs"), /r\.spellstrike \? \{ disrupt: "Spellbreaker" \}/);
assert.match(src("rolls.mjs"), /disrupt: disrupt \|\|/);

// Two servants at 17th.
const [chain] = pack("kits").filter(k => k.name === "Pact of the Chain (Warlock)");
assert.equal(chain.system.features.find(f => f.name === "Two servants")?.level, 17);
assert.match(src("summons.mjs"), /lvl < 17 \|\|/);
console.log("sync183 ok");
