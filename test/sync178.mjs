// 0.10.178: HB 0.10.154 to 0.10.156 (R-S88, R-S89): Chain servants follow their row's damage, Cantrip Spellstrike
// lands an attack cantrip's own damage, Blade Ascendant adds both spells' bonus dice, Hexed Blow, the Necromancer
// writes its slots (Open Slot, Grave Slot, Soul Tax first).
import assert from "node:assert/strict";
import fs from "node:fs";
import "./harness.mjs";
for (const k of ["Actor", "Item", "Combatant", "ChatMessage"]) globalThis[k] ??= class {};
globalThis.Hooks ??= { on() {}, once() {}, callAll() {} };

const src = f => fs.readFileSync(new URL(`../arneyan/module/${f}`, import.meta.url), "utf8");
const pack = dir => fs.readdirSync(new URL(`../packs-src/${dir}/`, import.meta.url)).filter(f => /^items_|^actors_/.test(f))
  .map(f => JSON.parse(fs.readFileSync(new URL(`../packs-src/${dir}/${f}`, import.meta.url), "utf8"))).filter(d => d.system);
const activities = JSON.parse(fs.readFileSync(new URL("../build/data/activities.json", import.meta.url), "utf8"));
const monsters = pack("monsters");
const monster = n => monsters.find(m => m.name === n && m.type);

/* Servants follow their Shared Summons row (HB 0.10.155): count, damage, and undoubled ability dice. */
const S = await import("../arneyan/module/summons.mjs");
const row = name => Object.values(S.PACT_PATHS).flatMap(p => p.pool.flat()).find(s => s.name === name);
const servant = name => {
  const sv = row(name);
  const tier = Object.values(S.PACT_PATHS).map(p => p.pool.findIndex(t => t.includes(sv))).find(i => i >= 0) + 1;
  const items = structuredClone(monster(sv.creature).items);
  const orig = new Map(items.map(it => [it, it.system?.damage]));
  if (S.pactDoubled(tier)) for (const it of items) if (it.system?.damage) it.system.damage = S.doubleDice(it.system.damage);
  return S.applyServantAttacks(items, sv.stats, { damage: true, orig });
};
assert.match(row("Sprite").stats, /two shots \(2d4 each/);
assert.equal(S.servantAttackCount("Shortbow", row("Sprite").stats), 2);
assert.equal(S.servantAttackDamage("Shortbow", row("Sprite").stats), "2d4");
assert.equal(S.servantAttackDamage("Fist", "Fist +3 (2d4+1); immune"), "2d4+1");
assert.equal(S.servantAttackDamage("Dagger", "Shortbow +3 (2d4, 40ft)"), null, "an attack the row doesn't name");
const sprite = servant("Sprite");
const bow = sprite.find(i => i.type === "weapon");
assert.deepEqual([bow.name, bow.system.damage], ["Shortbow ×2", "2d4"], "two shots of 2d4, not one of 1");
assert.match(sprite.find(i => i.name === "Sleep Poison").system.description, /first creature it hits each turn.*until the end of its next turn/);
assert.equal(servant("Imp").find(i => i.name === "Sting").system.damage, "2d4", "the Imp's sting as its row reads");
const gazer = servant("Gazer");
assert.equal(gazer.find(i => i.name === "Eye Rays").system.damage, "2d6", "Frost 2d6 as printed, not doubled");
assert.match(gazer.find(i => i.name === "Eye Rays").system.description, /one it chooses and one rolled at random/);
assert.equal(servant("Hell Hound").find(i => i.name === "Breathe Fire").system.damage, "4d6", "a row that prints the doubled dice keeps them");
assert.equal(servant("Spectator").find(i => i.name === "Eye Rays").system.damage, "6d10");
assert.match(src("summons.mjs"), /applyServantAttacks\(data\.items, plan\.servant\.stats, \{ damage: true, orig \}\)/);

/* Cantrip Spellstrike: an attack cantrip's own damage and effect land too (HB 0.10.154). */
const R = await import("../arneyan/module/riders.mjs");
const spell = (name, level, extra = {}) => ({ type: "spell", name, system: { level, damage: "1d6", damageType: "fire", ...extra } });
const cantrips = R.attackCantrips({ items: [spell("Fire Bolt", 0), spell("Magic Missile", 1), spell("Light", 0, { damage: "", damageType: "" }), spell("Acid Burst", 0, { template: { type: "circle" } }), spell("Spare the Dying", 0, { damageType: "healing" })] });
assert.deepEqual(cantrips.map(s => s.name), ["Fire Bolt"]);
assert.match(src("riders.mjs"), /cantrip: sp\.uuid/);
assert.match(src("riders.mjs"), /if \(r\.cantrip\) await deliverCantrip/);
for (const a of activities["Spellstrike|Spellblade"].activities.filter(a => /^Cantrip/.test(a.name))) {
  assert.match(a.text, /its own damage and effect land as well/, a.name);
  assert.doesNotMatch(a.text, /not a cantrip's own damage/);
}

/* Blade Ascendant (HB 0.10.155): the bonus dice for both twinned spells. */
assert.match(activities["Blade Ascendant|Spellblade"].activities[0].text, /bonus dice are added for both spells/);
assert.match(activities["Twinned Strike|Spellblade"].activities[0].text, /for both spells from 20th/);
assert.match(src("riders.mjs"), /key: "twin-dice"/);
assert.match(src("riders.mjs"), /item: ss, joins: \["spellstrike"\] \}\);/, "the second spell's dice go on the same hit");
assert.match(src("riders.mjs"), /Cantrip Spellstrike, First Cut: \$\{sp\.name\}/);

/* Hexed Blow: a second button without Disadvantage against the Hex-Branded foe, as Righteous Blow. */
const hb = activities["Hexed Blow|Pact of the Blade (Warlock)"].activities;
assert.equal(hb[0].disadvantage, "extra");
assert.ok(!hb[1].disadvantage && /Hex-Branded/.test(hb[1].name));
const kit = pack("kits").find(k => k.name === "Pact of the Blade (Warlock)");
assert.equal(kit.system.features.find(f => f.name === "Hexed Blow").activities.length, 2);

/* The Necromancer writes its slots (HB 0.10.156): Open Slot (two from 10th), Grave Slot (two from 10th). */
const W = await import("../arneyan/module/wizard.mjs");
const necro = lv => ({ type: "class", name: "Necromancer", system: { levels: lv } });
const grave = { items: [{ type: "ability", name: "Grave Slot" }] };
assert.ok(W.isWizard(necro(1)));
assert.deepEqual([1, 9, 10].map(l => W.openCount(grave, necro(l))), [1, 1, 2]);
assert.deepEqual(W.focusSchools(grave, necro(9)), ["Necromancy"]);
assert.deepEqual(W.focusSchools(grave, necro(10)), ["Necromancy", "Necromancy"]);
assert.deepEqual(W.focusSchools({ items: [] }, necro(10)), [], "no Grave Slot feature, no slot");
assert.deepEqual(W.focusSchools({ items: [] }), [], "a Wizard's School Focus as before");
// Soul Tax: a slot spent on it holds nothing; the next dawn it is free again.
const fresh = W.freshDay({ levels: { 1: [{ spell: "", used: true, open: false, tax: true, at: 1 }, { spell: "a", used: true, open: false, at: 2 }] }, school: [] });
assert.deepEqual(fresh.levels[1], [{ spell: "", used: false, open: true, at: 0 }, { spell: "a", used: false, open: false, at: 0 }]);
assert.equal(W.pickSlot({ levels: { 3: [{ spell: "", used: true, open: false, tax: true }] } }, "x", 1), null, "a Soul Tax slot casts nothing");
// Un-ticking a Soul Tax slot's pip gives back an open slot.
const back = W.matchUsed({ levels: { 3: [{ spell: "", used: true, open: false, tax: true, at: 1 }] } }, 3, 0).levels[3][0];
assert.deepEqual([back.used, back.open, back.tax, back.spell], [false, true, undefined, ""]);
assert.equal(W.freshDay({ levels: {}, school: [{ school: "Necromancy", level: 3, spell: "", used: true, tax: true }] }).school[0].tax, undefined, "a Grave Slot spent on Soul Tax is free at the next dawn");
assert.match(src("wizard.mjs"), /value="__tax"/);
assert.match(src("summons.mjs"), /if \(plan\.double \|\| \(p\.minion && p\.servant\)\)/, "Call the Rabble's minions are doubled as Tier 1 servants");
for (const f of ["documents.mjs", "sheets.mjs"]) assert.match(src(f), /wizard\|spellblade\|necromancer/);
const features = pack("class-features");
assert.equal(features.find(f => f.name === "Grave Slot")._id, "Oq1H0mb6dRLxSae6");
assert.equal(features.find(f => f.name === "Kit" && f.system.className === "Necromancer")._id, "DkuZgEFObK3Vpt0f", "the Necromancer's Kit keeps its id");
assert.match(activities["Master of the Dead|Necromancer"].activities[0].text, /a slot of 3rd level or higher each, whatever spell it holds/);
assert.match(src("ledgers.mjs"), /pay it before you write your slots/);
const M = await import("../arneyan/module/migrate.mjs");
assert.equal(M.CLASS_REWORK, "0.10.178");

console.log("OK sync 0.10.178");
