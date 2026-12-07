// 0.10.179: HB 0.10.157 and 0.10.158 (R-S90): Blade Ascendant's bonus dice once again, for the higher slot, and two
// free Levelled Spellstrikes a day; the Necromancer's Spell Progression writes slots (no preparing).
import assert from "node:assert/strict";
import fs from "node:fs";
import "./harness.mjs";
for (const k of ["Actor", "Item", "Combatant", "ChatMessage"]) globalThis[k] ??= class {};
globalThis.Hooks ??= { on() {}, once() {}, callAll() {} };
const src = f => fs.readFileSync(new URL(`../arneyan/module/${f}`, import.meta.url), "utf8");
const activities = JSON.parse(fs.readFileSync(new URL("../build/data/activities.json", import.meta.url), "utf8"));
const pack = dir => fs.readdirSync(new URL(`../packs-src/${dir}/`, import.meta.url)).filter(f => /^items_/.test(f))
  .map(f => JSON.parse(fs.readFileSync(new URL(`../packs-src/${dir}/${f}`, import.meta.url), "utf8"))).filter(d => d.system);

const ba = activities["Blade Ascendant|Spellblade"];
assert.equal(ba.uses.max, 2, "two free Levelled Spellstrikes a day");
assert.equal(ba.uses.per, "day");
assert.match(ba.activities[0].text, /added once, for the higher slot\. Twice per day/);
assert.doesNotMatch(activities["Twinned Strike|Spellblade"].activities[0].text, /both spells/);
assert.doesNotMatch(src("riders.mjs"), /twin-dice/, "no second spell's dice button");
const feat = pack("class-features").find(f => f.name === "Blade Ascendant");
assert.equal(feat.system.uses.max, 2);
const necro = pack("classes").find(c => c.name === "Necromancer");
assert.doesNotMatch(JSON.stringify(necro.system), /prepare spells equal to your level/i, "the Necromancer no longer prepares (F-R34)");
assert.match(JSON.stringify(necro.system), /pay Soul Tax first, then write one spell/);
const M = await import("../arneyan/module/migrate.mjs");
assert.equal(M.CLASS_REWORK, "0.10.179");
console.log("OK sync 0.10.179");
