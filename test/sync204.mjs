// 0.10.204: R-F80 third batch (tougher or weaker monsters, no damage twice, the treasure plan).
import assert from "node:assert/strict";
import fs from "node:fs";
import "./harness.mjs";
for (const k of ["Actor", "Item", "Combatant", "ChatMessage"]) globalThis[k] ??= class {};
globalThis.Hooks ??= { on() {}, once() {}, callAll() {} };
const src = f => fs.readFileSync(new URL(`../arneyan/module/${f}`, import.meta.url), "utf8");

// 3. Tougher or weaker
const A = await import("../arneyan/module/adjust.mjs");
assert.equal(A.averageOf("1d8+3"), 7.5);
assert.equal(A.averageOf("2d6 + 1d4 - 1"), 8.5);
assert.equal(A.averageOf("4"), 4);
// The orc (Level 3, 16 HP, spear 1d8+3) a Level up: HP 15 to 15, AC 15 to 15, Attack +1, damage 14 to 16 a round.
let c = A.stepChanges(3, 4, { hpMax: 16, hit: 7.5 });
assert.deepEqual([c.hp, c.ac, c.attack, c.damage, c.save], [0, 0, 1, 1, 1]);
// Level 6 to 7: HP 21 to 31, AC 16 to 17.
c = A.stepChanges(6, 7, { hpMax: 30, hit: 10 });
assert.deepEqual([c.hp, c.ac, c.attack, c.damage, c.save], [14, 1, 1, 0, 0]);
// Down a Level: the reverse.
c = A.stepChanges(7, 6, { hpMax: 31, hit: 10 });
assert.deepEqual([c.hp, c.ac, c.attack], [-10, -1, -1]);
const rules = A.changeRules({ ...A.stepChanges(6, 7, { hpMax: 30, hit: 10 }), from: 6 });
assert.deepEqual(rules.map(r => [r.key, r.value]), [["hp.max", "14"], ["ac", "1"], ["attack", "1"]], "no zero rules");
assert.equal(rules[0].label, "Tougher (Level 7)");
assert.match(src("gmtools.mjs"), /"arnAdjust"/);

// 8. No damage twice from one card
const C = await import("../arneyan/module/chat.mjs");
const rep = (from, mult, uuids, undone = false) => ({ flags: { arneyan: { appliedFrom: from, appliedMult: mult, undo: uuids.map(uuid => ({ uuid })), ...(undone ? { undone: true } : {}) } } });
const msgs = [rep("m1", 1, ["A.g1", "A.g2"]), rep("m1", -1, ["A.p1"]), rep("m2", 1, ["A.g3"]), rep("m1", 1, ["A.g9"], true)];
assert.deepEqual([...C.alreadyApplied(msgs, "m1", 1)].sort(), ["A.g1", "A.g2"], "this card's damage, not undone");
assert.deepEqual([...C.alreadyApplied(msgs, "m1", 0.5)].sort(), ["A.g1", "A.g2"], "half is still damage");
assert.deepEqual([...C.alreadyApplied(msgs, "m1", -1)], ["A.p1"], "healing apart");
assert.equal(C.alreadyApplied(msgs, "m3", 1).size, 0);
assert.match(src("chat.mjs"), /from: message\.id/);
assert.match(src("chat.mjs"), /source: message\.speaker\?\.alias \|\| actor\?\.name/, "the report names the speaker as shown (an unknown monster)");

// 12. The treasure plan
const T = await import("../arneyan/module/treasure.mjs");
assert.deepEqual([1, 3, 4, 5, 6, 8, 9, 12, 13, 16, 17, 20, 21].map(T.hoardForLevel), ["B", "B", "C", "C", "D", "D", "E", "E", "F", "F", "G", "G", "H"]);
assert.equal(T.guideFor(4), null);
assert.equal(T.guideFor(12)[0], 10);
assert.equal(T.guideFor(20)[0], 20);
assert.equal(T.rarityOf({ system: { description: "<p>+1 AC. Rarity: Uncommon</p>" } }), "Uncommon");
assert.equal(T.rarityOf({ system: { description: { value: "Rarity: Very Rare" } } }), "Very Rare");
assert.equal(T.rarityOf({ system: { description: "", magic: 2 } }), "Rare");
assert.equal(T.rarityOf({ system: { description: "A plain sword." } }), "");
const party = T.magicByMember([{ name: "Holiday", system: { level: 6 }, items: [{ type: "weapon", name: "Longsword +1", system: { magic: 1 } }, { type: "weapon", name: "Dagger", system: {} }] }]);
assert.deepEqual(party[0].counts, { Uncommon: 1 });
assert.equal(T.hoardText("C"), "2d6 × 10 gp, 1d6 Lesser gems, 20% chance of one Uncommon item");
assert.match(src("gmtools.mjs"), /"arnTreasurePlan"/);
// Review fixes
assert.ok(!A.changeRules({ ...A.stepChanges(6, 8, { hpMax: 30, hit: 10 }), from: 6 }, { ownDC: false }).some(r => r.key === "spell.dc"), "a DC from its Level moves by itself");
assert.match(src("adjust.mjs"), /const total = to - base;/);
assert.match(src("adjust.mjs"), /\.\.\.\(hp > 0 \?/, "a creature at 0 HP stays there");
assert.match(src("adjust.mjs"), /is Mythic/);
assert.match(src("chat.mjs"), /pendingApply\.has\(key\(a\)\)/);
assert.match(src("chat.mjs"), /const done = from \? alreadyApplied\(game\.messages\.contents, from, mult\)/);
console.log("sync204 ok");
