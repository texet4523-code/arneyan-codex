// HB 0.10.122 (R-S65, K376): the Codex swept to the Rules Voice; firearm ranges written "80–300ft".
import assert from "node:assert/strict";
import fs from "node:fs";
import "./harness.mjs";
const pack = dir => fs.readdirSync(new URL(`../packs-src/${dir}/`, import.meta.url)).filter(f => /^items_/.test(f))
  .map(f => JSON.parse(fs.readFileSync(new URL(`../packs-src/${dir}/${f}`, import.meta.url), "utf8"))).filter(d => d.system);
const strip = h => String(h ?? "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
const lock = JSON.parse(fs.readFileSync(new URL("../build/site.lock", import.meta.url), "utf8"));
assert.ok(lock.books.HB.localeCompare("0.10.122", undefined, { numeric: true }) >= 0);

/* The firearms' ranges still read as normal and long range. */
const { rangeOf } = await import("../arneyan/module/qol.mjs");
const eq = pack("equipment");
for (const [n, normal, long] of [["Musket", 40, 80], ["Rifle", 60, 200], ["Long Rifle", 80, 300]]) {
  const w = eq.find(d => d.name === n);
  assert.ok(w, n);
  assert.deepEqual(rangeOf(w), { reach: 0, normal, long }, `${n} range "${w.system.range}"`);
}

/* The actions read in the new voice, and the Dirty Trick card agrees with its text. */
const act = Object.fromEntries(pack("actions").map(d => [d.name, strip(d.system.description)]));
assert.match(act["Dirty Trick"], /once per encounter/);
assert.match(act["Taunt"], /once per encounter/);
assert.match(act["Delay"], /you can Delay/);
assert.match(act["Called Shot"], /never cancels this Disadvantage/);
assert.match(act["Shield Blow"], /Class Save DC, using Strength or Dexterity/);
assert.doesNotMatch(act["Shield Blow"], /immune to it|10 \+ half your level/);
const combat = fs.readFileSync(new URL("../arneyan/module/combat.mjs", import.meta.url), "utf8");
assert.match(combat, /Dirty Trick once per encounter\./);
assert.doesNotMatch(combat, /Dirty Trick (once per|this) fight/);
const config = fs.readFileSync(new URL("../arneyan/module/config.mjs", import.meta.url), "utf8");
assert.match(config, /You can use the Cleave manoeuvre with this weapon/);
/* No general immunity (Codex): Stun Attack's note no longer says a saving creature is immune. */
const appr = fs.readFileSync(new URL("../build/effects/approved.json", import.meta.url), "utf8");
assert.doesNotMatch(appr, /general rule for non-damaging effects/);
console.log("books0224 ok");
