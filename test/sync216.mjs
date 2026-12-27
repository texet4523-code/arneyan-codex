// 0.10.216: R-S126 (HB 0.10.198, K471): Power Attack from the attack card, once a round, on a hit by 5 or more.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import "./harness.mjs";
const root = new URL("..", import.meta.url).pathname;
const pack = p => fs.readdirSync(path.join(root, "packs-src", p)).filter(f => f.endsWith(".json")).map(f => JSON.parse(fs.readFileSync(path.join(root, "packs-src", p, f))));
for (const k of ["Actor", "Item", "Combatant"]) globalThis[k] ??= class {};
const A = await import("../arneyan/module/powerattack.mjs");
const M = await import("../arneyan/module/migrate.mjs");
const { OLD_WORDS } = await import("../arneyan/module/old-words.mjs");
const gear = pack("equipment"), w = n => gear.find(x => x.name === n);
const pa = pack("feats").find(f => f.name === "Power Attack");
assert.ok(!pa.system.toggle && !pa.system.rules.length && !/Disadvantage/.test(pa.system.description) && /two from 10th level/.test(pa.system.description) && /swung or thrown with two hands/.test(pa.system.description));

const actor = (level = 5, has = true) => ({ uuid: "Actor.a", isOwner: true, system: { level }, items: has ? [{ type: "feat", name: "Power Attack" }] : [], flags: {}, async setFlag(s, k, v) { (this.flags[s] ??= {})[k] = v; } });
const die = (n, a = actor(), o = {}) => A.powerAttackDie(a, w(n), w(n).system.damage, o);
assert.deepEqual(die("Greatsword"), { formula: "1d6", held: true });
assert.deepEqual(die("Axe, Two-Handed", actor(10)), { formula: "2d12", held: true });
assert.equal(die("Greatsword", actor(5, false)), null, "needs the feat");
/* HB 0.10.199 (R-S127): what rerolls the weapon's dice rerolls the extra die: Crushing Blow, the Orc's, Great Weapon. */
assert.equal(A.powerAttackDie(actor(10), w("Greatsword"), "2d6r<=2").formula, "2d6r<=2");
assert.equal(A.powerAttackDie(actor(), w("Axe, Two-Handed"), "1d12r<=1").formula, "1d12r<=1");
for (const [d, x] of [["1d12r1", "1d12r1"], ["1d12xr<=2", "1d12r<=2"], ["2d6x", "1d6"]]) assert.equal(A.powerAttackDie(actor(), w("Greatsword"), d).formula, x, d);
{
  // A one-handed Heavy weapon, once the player says it's in two hands.
  const { isTwoHanded } = await import("../arneyan/module/effects.mjs"), fal = w("Sword, Falchion");
  assert.ok(!isTwoHanded(fal) && isTwoHanded(fal, { include: ["power-attack"] }) && isTwoHanded(fal, { include: ["power-attack:u0"] }));
  assert.ok(!isTwoHanded(w("Sword, Bastard"), { include: ["power-attack"] }) && !isTwoHanded(w("Sword, Long"), { include: ["power-attack"] }));
  // Cleaving Fury rolls the weapon's dice, rerolls and all.
  const { ridersFor } = await import("../arneyan/module/riders.mjs");
  const orc = { type: "character", system: {}, items: [{ type: "class", name: "Barbarian", system: { levels: 5 } }, { type: "ability", name: "Rage", system: { toggle: true, active: true } }, { type: "ability", name: "Cleaving Fury", system: { activities: [] } }], weaponDice: () => ({ formula: "1d12r<=1" }) };
  assert.equal(ridersFor(orc, w("Axe, Two-Handed"), null).find(r => r.key === "cleaving-fury")?.damage.formula, "1d12r<=1");
}
{
  const E = await import("../arneyan/module/effects.mjs"), style = pack("class-features").find(f => f.name === "Blade Style").system;
  const rules = v => E.chosenRules({ ...style, optionChoice: { ...style.optionChoice, value: v } }, 5);
  assert.deepEqual(style.optionChoice.options.map(o => o.name), ["Duelling", "Great Weapon", "Guard"]);
  assert.ok(!rules([]).length && !rules(["Guard"]).length);
  const [r] = rules(["Great Weapon"]); assert.ok(r.key === "damage.reroll" && E.weaponMatches(r, w("Greatsword")) && !E.weaponMatches(r, w("Sword, Long")) && E.weaponMatches(r, w("Sword, Bastard"), { include: ["versatile"] }));
}
assert.equal(die("Bow, Long"), null, "melee only");
assert.equal(die("Sword, Long"), null, "Heavy only");
assert.equal(die("Sword, Bastard"), null, "Versatile: one hand until two-handed is asked for");
assert.equal(A.powerAttackDie(actor(), w("Sword, Bastard"), "1d12", { include: ["versatile"] }).formula, "1d12", "then the stepped-up die");
assert.equal(die("Lance, Heavy").held, true);
const lance = w("Lance, Heavy"); assert.equal(A.powerAttackDie(actor(), { ...lance, system: { ...lance.system, toggle: true, active: true, modeLabel: "Mounted" } }, "1d8"), null, "one hand while mounted");

const card = (total, acs, natural = 12, more = {}) => ({ total, natural, targets: acs.map((ac, i) => ({ name: `T${i}`, uuid: `u${i}`, ac })), ...more });
assert.equal(A.powerAttackHit(card(20, [15])).state, "all", "by 5 exactly");
assert.equal(A.powerAttackHit(card(19, [15])).state, "none", "by 4");
assert.equal(A.powerAttackHit(card(19, [15], 12, { luckBurned: 1 })).state, "all", "burned Luck counts");
assert.equal(A.powerAttackHit(card(22, [20], 20)).state, "none", "a natural 20 still has to beat it by 5");
assert.equal(A.powerAttackHit(card(30, [10], 1)).state, "none", "a natural 1 misses");
assert.deepEqual(A.powerAttackHit(card(20, [15, 17, 25])), { state: "some", who: [{ name: "T0", uuid: "u0" }] });
assert.deepEqual(A.powerAttackHit(card(20, [10, 12])).who.length, 2, "one of the two, the player's pick");
assert.equal(A.powerAttackHit(card(20, [15, 25])).state, "all", "the one missed doesn't matter");
assert.equal(A.powerAttackHit(card(20, [null])).state, "ask"); assert.equal(A.powerAttackHit({ total: 20, natural: 12, targets: [] }).state, "ask");
assert.equal(A.powerAttackHit(card(20, [15, 17]), { only: "u1" }).state, "none", "one target of several (Backstab)");
const pick = w("Axe, Piercing");
assert.equal(A.powerAttackHit(card(18, [15]), { item: pick }).state, "ask", "Armour Piercing's 2 points might make it");
assert.equal(A.powerAttackHit(card(17, [15]), { item: pick }).state, "none");

const on = (a, state, c = "m1", include = [], n = "Greatsword", round = "", who = [{ name: "T0", uuid: "u0" }]) => A.powerAttackOn(a, w(n), w(n).system.damage, { include, attack: { state, who, card: c, round } });
const a = actor();
assert.equal(on(a, "all").term.value, "+1d6");
assert.deepEqual(on(a, "none"), {});
assert.match(on(a, "some").offers[0].when, /against T0 alone/);
{ const r = on(a, "some", "m1", ["power-attack:u0"]); assert.ok(r.term.value === "+1d6" && r.only.uuid === "u0" && /for T0 alone/.test(r.note)); }
assert.equal(on(a, "ask").offers[0].key, "power-attack"); assert.ok(on(a, "ask", "m1", ["power-attack"]).term);
assert.match(on(a, "all", "m1", [], "Axe, Bearded").offers[0].when, /held in two hands/);
const forged = { ...w("Sword, Flamberg"), system: { ...w("Sword, Flamberg").system, toggle: true, active: true, modeLabel: "Ignited" } };
assert.equal(A.powerAttackDie(actor(), forged, "1d8")?.held, false, "a lit blade isn't a mounted lance");
assert.equal(A.powerAttackDie({ ...actor(), items: [{ type: "feat", name: "Power Attack", system: { toggle: true } }] }, w("Greatsword"), "2d6"), null, "a copy kept from before works its own way");
{
  const msgs = {}, old = globalThis.game.messages; globalThis.game.messages = { get: id => msgs[id] };
  await A.markPowerAttack(a, { card: "m0", round: "" }); assert.ok(!a.flags.arneyan, "outside a fight nothing is counted");
  await A.markPowerAttack(a, { card: "m1", round: "c.2" });
  assert.ok(on(a, "all", "m1", [], "Greatsword", "c.2").term, "the same attack's critical keeps it");
  assert.match(on(a, "all", "m2", [], "Greatsword", "c.2").note, /already used this round/);
  assert.deepEqual(on(a, "ask", "m2", [], "Greatsword", "c.2"), {}, "no button once used");
  assert.ok(on(a, "all", "m3", [], "Greatsword", "c.3").term, "back the next round");
  await A.markPowerAttack(a, { card: "m3", round: "c.3" }); await A.markPowerAttack(a, { card: "m3", round: "c.3" });
  assert.equal(a.flags.arneyan.powerAttack.length, 2);
  assert.match(on(a, "all", "m2", [], "Greatsword", "c.2").note, /already/, "damage rolled late belongs to its attack's round");
  msgs.m1 = { flags: { arneyan: { kind: "attack", ...card(8, [15]) } } };
  assert.ok(on(a, "all", "m2", [], "Greatsword", "c.2").term, "the attack that used it no longer hits: free again");
  msgs.m1.flags.arneyan.total = 19; assert.ok(on(a, "all", "m2", [], "Greatsword", "c.2").term, "by 4 isn't enough either");
  const two = [{ name: "T0", uuid: "u0" }, { name: "T1", uuid: "u1" }], t = k => on(a, "some", "m9", k ? [`power-attack:${k}`] : [], "Greatsword", "c.9", two);
  assert.equal(t().offers.length, 2); assert.ok(t("u0").term);
  await A.markPowerAttack(a, { card: "m9", round: "c.9" }, "u0");
  assert.ok(t("u0").term, "its critical keeps it"); assert.match(t("u1").note, /already used/, "not both"); assert.deepEqual(t().offers.map(o => o.key), ["power-attack:u0"]);
  assert.match(on(a, "all", "m10", [], "Greatsword", "c.9").note, /already used/);
  assert.deepEqual(A.powerAttackFrom({ id: "x", flags: { arneyan: { ...card(20, [15]), stamp: "c.4" } } }), { state: "all", who: [], card: "x", round: "c.4" });
  globalThis.game.messages = old;
}
/* A critical's second roll keeps Crushing Blow's reroll of 1s and 2s. */
const { critDice } = await import("../arneyan/module/rolls.mjs");
assert.equal(critDice("1d12r<=2 + 3"), "1d12r<=2"); assert.equal(critDice("2d6r1 + 1d4"), "2d6r1 + 1d4");
/* A sheet's copy: no switch, not left on, no Disadvantage; its words by their marks. */
{
  const before = { type: "feat", name: "Power Attack", flags: {}, system: { description: "", toggle: true, active: true, rules: [{ key: "adv.attack.melee", value: "-1", when: "", label: "" }], uses: { value: 0, max: 0, per: "" } } };
  const u = M.refreshFrom(before, pa);
  assert.ok(u["system.toggle"] === false && u["system.active"] === false && !u["system.rules"].length);
  const mine = { ...before, system: { ...before.system, rules: [{ key: "adv.attack.melee", value: "-1", when: "big foes", label: "" }] }, flags: { arneyan: { synced: M.stampOf("feat", before.system) } } };
  const v = M.refreshFrom(mine, pa);
  assert.ok(!("system.rules" in v) && !("system.toggle" in v) && !("system.active" in v), "edited rules keep their switch");
  assert.ok(OLD_WORDS[`Compendium.arneyan.feats.Item.${pa._id}`]?.length);
  assert.ok(!OLD_WORDS[`Compendium.arneyan.feats.Item.${pa._id}`].includes(M.textMark(pa.system.description)));
}
console.log("sync216 ok");
