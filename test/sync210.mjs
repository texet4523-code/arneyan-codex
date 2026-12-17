// 0.10.210: R-S121 (M&T 0.10.112, K453): magic armour and shields are made as Uniques, with their own power table.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import "./harness.mjs";
const root = new URL("..", import.meta.url).pathname;
const tdir = path.join(root, "packs-src", "tables");
const tables = fs.readdirSync(tdir).map(f => JSON.parse(fs.readFileSync(path.join(tdir, f))));
const arm = tables.find(t => t.name === "Unique Armour and Shield Power");
assert.ok(arm && arm.formula === "1d12" && arm.results.length === 12);
assert.deepEqual(arm.results.map(r => r.name), ["Warding", "Quenching", "Lightfoot", "Rousing", "Silent", "Feathered", "Deflecting", "Nightsight", "Steadfast", "Mending", "Thorned", "Tideworn"]);
assert.match(arm.description, /reroll.*Bloodthirsty, Jealous, Thirsty and Choosy/i);
for (const n of ["Uncommon", "Rare", "Very Rare"]) {
  const t = tables.find(x => x.name === `${n} Magic Items`);
  assert.ok(t.results.some(r => /(Armour|shield) \+\d.*made as a Unique/i.test(r.name)), `${n}: armour made as a Unique`);
}
// The hoard roller: armour and shields come out as Uniques, with the armour power table named.
const T = await import("../arneyan/module/treasure.mjs");
const fixed = seq => { let i = 0; return async () => seq[i++]; };
const [a1] = await T.magicItem("uncommon", fixed([4]));
assert.equal(a1.name, "Armour +1, made as a Unique"); assert.match(a1.note, /Unique Armour and Shield Power/);
const [s1] = await T.magicItem("uncommon", fixed([5]));
assert.equal(s1.name, "A shield +1, made as a Unique");
const [a2] = await T.magicItem("rare", fixed([3]));
assert.equal(a2.name, "Armour +2 or a shield +2, made as a Unique"); assert.match(a2.note, /The GM chooses armour or a shield/);
const [a3] = await T.magicItem("veryRare", fixed([3]));
assert.equal(a3.name, "Armour +3 or a shield +3, made as a Unique");
console.log("sync210 ok");
