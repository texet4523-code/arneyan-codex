// QoL review Batch E (Kieran 6 Dec): the smaller riders and buttons for the other classes, and kit auras.
import assert from "node:assert/strict";
import fs from "node:fs";
import "./harness.mjs";
for (const k of ["Actor", "Item", "Combatant", "ChatMessage"]) globalThis[k] ??= class {};
globalThis.Hooks ??= { on() {}, once() {}, callAll() {} };

const src = f => fs.readFileSync(new URL(`../arneyan/module/${f}`, import.meta.url), "utf8");
const pack = dir => fs.readdirSync(new URL(`../packs-src/${dir}/`, import.meta.url)).filter(f => /^items_/.test(f))
  .map(f => JSON.parse(fs.readFileSync(new URL(`../packs-src/${dir}/${f}`, import.meta.url), "utf8"))).filter(d => d.system);
const cf = pack("class-features");
const feat = (n, c) => cf.find(i => i.name === n && (!c || i.system.className === c));
const kit = n => pack("kits").find(k => k.name === n);
const kf = (k, n) => kit(k).system.features.find(f => f.name === n);

/* Riders */
const R = await import("../arneyan/module/riders.mjs");
for (const k of ["disarming-strike", "dirty-fighting", "guild-contract", "called-shot", "counterstroke"]) assert.match(src("riders.mjs"), new RegExp(`key: "${k}"`), k);
assert.match(src("riders.mjs"), /label: "Snatch \(instead of the Exploit die\)"/, "Snatch takes the Exploit die's place (same key)");
const list = [{ key: "exploit" }, { key: "dirty-fighting", joins: ["exploit", "guild-contract"] }, { key: "disarming-strike" }];
assert.equal(R.freeRiders(list, {}, "exploit")["dirty-fighting"], true, "Dirty Fighting lands with the Exploit");
assert.equal(R.freeRiders(list, {}, "exploit")["disarming-strike"], false, "one rider a hit");
assert.match(src("riders.mjs"), /r\.applyIdx !== undefined/);

/* Contests: Dexterity where a feature allows it */
assert.match(src("combat.mjs"), /contest\.dex\.\$\{kind\}/);
assert.ok(feat("Dirty Fighting").system.rules.some(r => r.key === "contest.dex.disarm"));
assert.deepEqual(feat("Dirty Fighting").system.rules.filter(r => r.key.startsWith("adv.contest.")).map(r => r.key).sort(), ["adv.contest.dirty", "adv.contest.disarm", "adv.contest.trip"]);

/* Out of turn and turn cards */
const O = await import("../arneyan/module/outofturn.mjs");
for (const n of ["Perfect Parry", "The Last Word", "Order Power (The Holy Order of the Shield)"]) assert.ok(O.PROMPTS.some(p => [p.item].flat().includes(n)), n);
const Q = await import("../arneyan/module/qol.mjs");
assert.ok(Q.TURN_START.some(t => t.item === "Cunning Step") && Q.TURN_START.some(t => t.item === "Fleet Shadow"));
assert.equal(Q.patronClaws({ items: [] }), null);
const claws = Q.patronClaws({ items: [{ type: "ability", name: "Patron's Change", id: "p1" }] });
assert.deepEqual([claws.system.damage, claws.system.damageType, claws.flags.arneyan.patronChange], ["1d6", "slashing", true]);
assert.equal(Q.patronClaws({ items: [{ type: "ability", name: "Patron's Change", id: "p1" }, { type: "weapon", flags: { arneyan: { patronChange: true } } }] }), null, "once");

/* Grit, Gunslinger kits */
assert.match(src("documents.mjs"), /i\.name === "Grit" && \(Number\(i\.system\.uses\?\.value\) \|\| 0\) > 0/);
assert.match(src("documents.mjs"), /Grit \(Stubborn\): recovers to/);
assert.match(src("turns.mjs"), /const patient = has\(actor, "Patient Aim"\) \? 5 : 0/);
assert.ok(feat("Legendary Shot").system.activities.some(a => a.kind === "attacks" && a.weapons === "ranged"));
assert.ok(feat("Fan the Hammer").system.activities.length === 1);

/* Effects: Exhort Greatness' temporary HP on its target's Level; War Poem's Exalt */
const perf = feat("Performance (Charisma)", "Bard").system.applies.find(a => a.name === "Exhorted");
assert.ok(perf.rules.some(r => r.key === "hp.temp" && r.value === "2*@target.level"));
assert.match(src("effects.mjs"), /target: \{ level: Number\(actor\.system\?\.level \?\? actor\.system\?\.details\?\.level\) \|\| 1 \}/);
const E = await import("../arneyan/module/effects.mjs");
assert.equal(Math.floor(E.evalNumber("2*@target.level", { cl: 5, level: 5, target: { level: 7 } })), 14);
assert.ok(kf("Skald (Bard)", "War Poem").applies.some(a => a.name === "Exalted (War Poem)" && a.rules.some(r => r.key === "damage.reroll" && r.value === "9:1")));

/* Kit auras */
assert.ok(!kf("Court Mage (Wizard)", "Guest-Right").auras?.length, "Watchful is gone (HB 0.10.195)");
assert.equal(kf("Fey Warden (Druid)", "Fey Warding").auras[0].minLevel, 9);
assert.match(src("progression.mjs"), /\.\.\.\(f\.auras\?\.length \? \{ auras: foundry\.utils\.deepClone\(f\.auras\) \} : \{\}\)/);

/* Reminders that were by hand */
for (const [k, n] of [["Hunter (Ranger)", "Lone Hunter"], ["Wild Warden (Ranger)", "Old Growth"], ["Smuggler (Rogue)", "Deckhand's Footing"]])
  assert.ok(kf(k, n).rules.length > 0, n);
// HB v0.10.171 (R-S105): perks the GM applies, no Advantage reminder.
for (const [k, n] of [["Trapsmith (Rogue)", "Tomb-Wise"], ["Raider (Barbarian)", "Raider's Eye"]]) assert.deepEqual(kf(k, n).rules, [], n);
assert.ok(feat("Hit and Run").system.rules.some(r => r.key === "note.attack"));
assert.ok(!feat("Stillness of Mind").system.rules.length && feat("Stillness of Mind").system.uses.per === "day", "once a day, no Advantage");

console.log("books0222 ok");
