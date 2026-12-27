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
assert.ok(!pa.system.toggle && !pa.system.rules.length && !/Disadvantage/.test(pa.system.description) && /two from 10th level/.test(pa.system.description));

const actor = (level = 5, has = true) => ({ uuid: "Actor.a", isOwner: true, system: { level }, items: has ? [{ type: "feat", name: "Power Attack" }] : [], flags: {}, async setFlag(s, k, v) { (this.flags[s] ??= {})[k] = v; } });
const die = (n, a = actor(), o = {}) => A.powerAttackDie(a, w(n), w(n).system.damage, o);
assert.deepEqual(die("Greatsword"), { formula: "1d6", held: true });
assert.deepEqual(die("Axe, Two-Handed", actor(10)), { formula: "2d12", held: true });
assert.equal(die("Greatsword", actor(5, false)), null, "needs the feat");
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
assert.deepEqual(A.powerAttackHit(card(20, [15, 17, 25])), { state: "some", who: "T0" });
assert.equal(A.powerAttackHit(card(20, [15, 25])).state, "all", "the one missed doesn't matter");
assert.equal(A.powerAttackHit(card(20, [null])).state, "ask"); assert.equal(A.powerAttackHit({ total: 20, natural: 12, targets: [] }).state, "ask");
assert.equal(A.powerAttackHit(card(20, [15, 17]), "u1").state, "none", "one target of several (Backstab)");

const on = (a, state, c = "m1", include = [], n = "Greatsword") => A.powerAttackOn(a, w(n), w(n).system.damage, { include, attack: { state, who: "T0", card: c } });
const a = actor();
assert.equal(on(a, "all").term.value, "+1d6");
assert.deepEqual(on(a, "none"), {});
assert.match(on(a, "some").offer.when, /only against T0/); assert.equal(on(a, "some", "m1", ["power-attack"]).term.value, "+1d6", "asked for");
assert.equal(on(a, "ask").offer.key, "power-attack");
assert.match(on(a, "all", "m1", [], "Axe, Bearded").offer?.when ?? "held in two hands", /held in two hands/);
{
  const old = globalThis.game.combats, c = { id: "c", round: 2, started: true, active: true, combatants: [{ actor: a }] };
  globalThis.game.combats = { contents: [c] };
  await A.markPowerAttack(a, "m1");
  assert.deepEqual(a.flags.arneyan.powerAttack, { round: "c.2", card: "m1" });
  assert.ok(on(a, "all", "m1").term, "the same attack's critical keeps it");
  assert.match(on(a, "all", "m2").note, /already used this round/);
  assert.deepEqual(on(a, "ask", "m2"), {}, "no button once used");
  c.round = 3; assert.ok(on(a, "all", "m2").term, "back the next round");
  globalThis.game.combats = old;
}
/* A sheet's copy: no switch, not left on, no Disadvantage; its words by their marks. */
{
  const before = { type: "feat", name: "Power Attack", flags: {}, system: { description: "", toggle: true, active: true, rules: [{ key: "adv.attack.melee", value: "-1", when: "", label: "" }], uses: { value: 0, max: 0, per: "" } } };
  const u = M.refreshFrom(before, pa);
  assert.ok(u["system.toggle"] === false && u["system.active"] === false && !u["system.rules"].length);
  assert.ok(OLD_WORDS[`Compendium.arneyan.feats.Item.${pa._id}`]?.length);
  assert.ok(!OLD_WORDS[`Compendium.arneyan.feats.Item.${pa._id}`].includes(M.textMark(pa.system.description)));
}
console.log("sync216 ok");
