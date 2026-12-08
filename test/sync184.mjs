// 0.10.184: HB 0.10.162 (R-S94): the Great Old One's Star Spawn Hulk servant (Slam +12 (2d10+4), no Psychic Discharge
// of its own: it is its Arrival); Spell Sight improves' opening line. R-F79: The Mortal Limit (HB Character Creation).
import assert from "node:assert/strict";
import fs from "node:fs";
import "./harness.mjs";
for (const k of ["Actor", "Item", "Combatant", "ChatMessage"]) globalThis[k] ??= class {};
globalThis.Hooks ??= { on() {}, once() {}, callAll() {} };
const pack = dir => fs.readdirSync(new URL(`../packs-src/${dir}/`, import.meta.url)).filter(f => /^items_/.test(f))
  .map(f => JSON.parse(fs.readFileSync(new URL(`../packs-src/${dir}/${f}`, import.meta.url), "utf8"))).filter(d => d.system);
const src = f => fs.readFileSync(new URL(`../arneyan/module/${f}`, import.meta.url), "utf8");

// The Mortal Limit: ordinary sources stop at 20 (excess lost), a class reward carries a score to 22, the GM's
// extraordinary boost goes on top.
const A = await import("../arneyan/module/data/actor-models.mjs");
const L = (...a) => A.mortalLimit(...a).score;
assert.equal(L(18, 2), 20, "18 + an ancestry or feat +2: 20");
assert.equal(L(19, 2), 20, "19 + 2 stops at 20, the excess lost");
assert.deepEqual(A.mortalLimit(19, 2).parts, [{ label: "The Mortal Limit: ordinary sources stop at 20", value: -1 }]);
assert.equal(L(20, 1, 1), 21, "a feat's excess is lost; the class reward still carries it past 20");
assert.equal(L(20, 0, 3), 22, "a class reward stops at 22");
assert.equal(L(18, 0, 1), 19);
assert.equal(L(20, 0, 2, 3, "Blessing of Tymora"), 25, "an extraordinary source after the cap");
assert.match(A.mortalLimit(20, 0, 2, 3, "Blessing of Tymora").parts.at(-1).label, /Beyond the Mortal Limit \(Blessing of Tymora\)/);
assert.equal(L(17, -2), 15, "penalties count");
assert.equal(L(20, 4, 0, 0, "", -4), 16, "a curse isn't swallowed by a bonus the cap took (Enhance Attribute and Bestow Curse at 20)");
assert.equal(L(16, 2, 0, 0, "", -4), 14);
assert.deepEqual(A.mortalLimit(16, 0, 0, 0, "", -2).parts, [], "a penalty alone is no Mortal Limit loss");
assert.deepEqual(A.mortalLimit(20, 2, 0, 0, "", -2).parts, [{ label: "The Mortal Limit: ordinary sources stop at 20", value: -2 }], "the cap's part is the cap's alone");
assert.equal(L(22, 0), 20, "a typed score past 20 is ordinary too: the GM uses beyond");

// A class feature's attribute bonus is a class reward; a feat's isn't.
const E = await import("../arneyan/module/effects.mjs");
const actor = { type: "character", items: Object.assign([
  { type: "class", name: "Fighter", system: { levels: 15 } },
  { type: "ability", name: "Strength Bonus", system: { className: "Fighter", rules: [{ key: "ability.str", value: "1" }] } },
  { type: "feat", name: "Brute Force", system: { rules: [{ key: "ability.str", value: "1" }] } }], { find: Array.prototype.find }), effects: [], system: { level: 15 } };
const set = new E.ModSet(E.collectRules(actor, { level: 15 }));
assert.deepEqual(set.parts("ability.str").map(p => [p.label, !!p.classReward]), [["Strength Bonus", true], ["Brute Force", false]]);
// An ancestry trait (type ability, kind ancestry, className the ancestry) and an ability with no class on the actor aren't.
const anc = { ...actor, items: Object.assign([...actor.items,
  { type: "ability", name: "Giant Blood", system: { kind: "ancestry", className: "Goliath", rules: [{ key: "ability.str", value: "1" }] } },
  { type: "ability", name: "Homebrew Gift", system: { className: "Mystic", rules: [{ key: "ability.str", value: "1" }] } }], { find: Array.prototype.find }) };
assert.deepEqual(new E.ModSet(E.collectRules(anc, { level: 15 })).parts("ability.str").filter(p => p.classReward).map(p => p.label), ["Strength Bonus"]);

// The sheet: the GM's beyond box; a player's change to it is dropped.
assert.match(fs.readFileSync(new URL("../arneyan/templates/actor/actor-sheet.hbs", import.meta.url), "utf8"), /@root\.isGM\}\}<label class="arn-ability-lost"[^>]*Beyond the Mortal Limit/);
const P = await import("../arneyan/module/protect.mjs");
const ch = { system: { abilities: { str: { value: 18, beyond: 4 } } } };
assert.deepEqual(P.beyondChanges(ch, false), ["system.abilities.str.beyond"]);
assert.deepEqual(ch, { system: { abilities: { str: { value: 18 } } } }, "the rest of the change goes through");
assert.deepEqual(P.beyondChanges({ "system.abilities.dex.beyondNote": "x" }, false), ["system.abilities.dex.beyondNote"]);
assert.deepEqual(P.beyondChanges({ system: { abilities: { str: { beyond: 4 } } } }, true), [], "the GM's stands");
const mixed = { "system.abilities.str": { beyond: 3, value: 12 }, system: { "abilities.con.beyondNote": "x" } };
assert.equal(P.beyondChanges(mixed, false).length, 2);
assert.deepEqual(mixed, { "system.abilities.str": { value: 12 }, system: {} }, "mixed dotted and nested keys go too");
// Scores typed above 20 before 0.10.184 move their excess to beyond, with a note.
const M = await import("../arneyan/module/migrate.mjs");
assert.deepEqual(M.beyondCarry({ type: "character", _source: { system: { abilities: { str: { value: 22, beyond: 0, beyondNote: "" }, dex: { value: 18 } } } } }),
  { "system.abilities.str.value": 20, "system.abilities.str.beyond": 2, "system.abilities.str.beyondNote": "carried over from before the Mortal Limit (0.10.184)" });
assert.equal(M.beyondCarry({ type: "npc", _source: { system: { abilities: { str: { value: 24 } } } } }), null, "monsters keep theirs");
assert.match(src("migrate.mjs"), /newerThan\("0\.10\.184", from\) && !newerThan\("0\.10\.184", version\)[\s\S]{0,200}beyondCarry\(actor\)/);

// The Hulk servant: Slam +12 (2d10+4), once; no Psychic Discharge ability; its Arrival is Psychic Discharge.
const S = await import("../arneyan/module/summons.mjs");
const { PACT_DATA } = await import("../arneyan/module/pact-data.mjs");
const hulk = PACT_DATA.goo.pool[3].find(s => s.name === "Star Spawn Hulk");
assert.match(hulk.stats, /Slam \+12 \(2d10\+4\)/);
assert.equal(hulk.arrival.name, "Psychic Discharge");
const items = [{ type: "weapon", name: "Slam ×2", system: { damage: "2d10+5", magic: 0, attackBonus: 0, traits: "2 attacks" } },
  { type: "ability", name: "Psychic Discharge", system: { description: "", damage: "2d10" } }, { type: "ability", name: "Retaliation", system: { description: "" } }];
S.applyServantAttacks(items, hulk.stats, { damage: true, orig: new Map(), attack: 14 });
assert.deepEqual(items.map(i => i.name), ["Slam", "Retaliation"]);
assert.equal(items[0].system.damage, "2d10+4");
assert.equal(14 + items[0].system.attackBonus, 12, "+12 to hit");
assert.equal(S.servantAttackBonus("Bite", "Bite +3 (2d8+3)"), 3);
assert.match(src("summons.mjs"), /attack: data\.system\?\.attributes\?\.attack \}\);/);

// Spell Sight improves opens with the blade's touch reading.
const imp = pack("class-features").find(f => f.name === "Spell Sight improves");
assert.match(imp.system.description, /your Spell Sight also reads what your blade touches/i);
console.log("sync184 ok");
