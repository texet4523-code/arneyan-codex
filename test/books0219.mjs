// QoL review Batch B (Kieran 6 Dec): the Warlock's signature blast, the Pact kits' servants and strikes, the creature
// panel and group attacks, a Necromancer's squads, Legion's Command, Undying Legion, Necrotic Aura and Soul Snare, the
// Shaman's ancestor spirit and the Beast Master's Pack Tactics.
import assert from "node:assert/strict";
import fs from "node:fs";
import "./harness.mjs";
for (const k of ["Actor", "Item", "Combatant", "ChatMessage"]) globalThis[k] ??= class {};
globalThis.Hooks ??= { on() {}, once() {}, callAll() {} };

const src = f => fs.readFileSync(new URL(`../arneyan/module/${f}`, import.meta.url), "utf8");
const approved = JSON.parse(fs.readFileSync(new URL("../build/effects/approved.json", import.meta.url), "utf8"));
const activities = JSON.parse(fs.readFileSync(new URL("../build/data/activities.json", import.meta.url), "utf8"));

// The signature blast: dice, Honed Blast, Agonising, and what a blast costs.
const B = await import("../arneyan/module/blast.mjs");
assert.equal(B.blastFormula("2d8", 3), "2d8");
assert.equal(B.blastFormula("2d8", 3, { honed: true }), "2d8 + 3", "Sculptor: Honed Blast adds Charisma");
assert.equal(B.blastFormula("1d8", 2, { marks: ["Agonising"] }), "1d8 + 4", "Agonising: Charisma twice");
assert.equal(B.blastCost({ signature: true }), 1);
assert.equal(B.blastCost({ signature: true, free: "sculpt" }), 0, "a free source pays the signature blast");
assert.equal(B.blastCost({ signature: true, disadvantage: true }), 2);
assert.equal(B.blastCost({}), 0, "a plain blast is free");
assert.equal(B.deepenDice, undefined, "The Pact Deepens is already in the Path gifts' formulas (15th step): nothing adds it again");
assert.doesNotMatch(src("documents.mjs"), /deepenDice/);
assert.equal(B.PATH_MARKS.infernal, "Hellfire");
assert.ok(!B.SHAPES.Long.area && B.SHAPES.Lance.area.type === "line");
// Its Marks are effects on the feature, one per Mark that puts a condition on.
const eb = approved["class-features/PNZY7WcPNHdwXhV1"];
assert.ok(eb, "Eldritch Blast has its Marks");
const markNames = (eb.applies ?? []).map(a => a.name);
for (const m of ["Hellfire", "Grasping", "Dread", "Binding", "Withering", "Venom", "Rot", "Sapping", "Thunderclap", "Gravity", "Beacon", "Mirror", "Blinding"]) assert.ok(markNames.includes(`Mark: ${m}`), `Mark: ${m}`);
assert.match(src("documents.mjs"), /this\.name === "Eldritch Blast"[\s\S]{0,200}useBlast/);
assert.match(src("arneyan.mjs"), /registerBlast\(\)/);
// Signature Sculpt: once an encounter, twice from 15th.
assert.equal(activities["Signature Sculpt|Pact of the Sculptor (Warlock)"].uses.formula, "1:1, 15:2");

// Eldritch Strike: a button on a weapon hit against your Hex-Branded foe, once a round.
const M = await import("../arneyan/module/marks.mjs");
const fx = (name, origin) => ({ name, disabled: false, origin });
const lock = { uuid: "Actor.w", type: "character", items: [{ type: "ability", name: "Eldritch Strike" }, { type: "ability", name: "Eldritch Blast" }], getFlag: () => null };
const foe = { name: "Ogre", uuid: "Actor.o", effects: [fx("Hex Brand", "Actor.w.Item.x")] };
const keys = o => o.map(x => x.key);
assert.deepEqual(keys(M.markOptions(lock, foe, { hit: true, weapon: true })), ["eldritch-strike"]);
assert.deepEqual(keys(M.markOptions(lock, foe, { hit: true, weapon: false })), [], "a weapon hit only");
assert.deepEqual(keys(M.markOptions(lock, foe, { hit: false, weapon: true })), [], "on a hit");
assert.deepEqual(keys(M.markOptions(lock, { ...foe, effects: [] }, { hit: true, weapon: true })), [], "an already branded foe");

// Pact of the Chain: Two servants (the second lower), the servant gifts, Unbroken Chain, Living Shield.
const S = await import("../arneyan/module/summons.mjs");
const chainLock = (lvl, extra = []) => ({ name: "Vex", system: { abilities: { cha: { mod: 4 } } },
  items: Object.assign([{ type: "class", name: "Warlock", system: { levels: lvl } }, { type: "kit", name: "Pact of the Chain (Warlock)" }, { type: "kit", name: "Asmodeus (Warlock)" },
    { type: "ability", name: "Two servants" }, { name: "Eldritch Invocations", system: { optionChoice: { value: extra } } }], { find: Array.prototype.find, some: Array.prototype.some, filter: Array.prototype.filter }) });
const rec = { kind: "pact", tier: 3, name: "Bearded Devil", tokenIds: ["a"], actorIds: ["x"], endsAt: 60, expires: null };
assert.equal(S.secondServant(chainLock(17), rec, { kind: "pact", chain: true, tier: 2 }), true, "a lower second servant joins");
assert.equal(S.secondServant(chainLock(17), rec, { kind: "pact", chain: true, tier: 3 }), false, "the same tier replaces");
assert.equal(S.secondServant(chainLock(17), rec, { kind: "pact", chain: true, tier: 4 }), false, "a higher tier replaces");
assert.equal(S.secondServant(chainLock(16), rec, { kind: "pact", chain: true, tier: 2 }), false, "17th level (HB 0.10.161)");
const both = S.mergeServants(rec, { name: "Imp", tier: 2, tokenIds: ["b"], actorIds: ["y"], endsAt: 120, expires: null });
assert.deepEqual(both.tokenIds, ["a", "b"]);
assert.equal(both.parts.length, 2);
assert.equal(both.endsAt, 120, "the record lasts while either does");
assert.equal(S.secondServant(chainLock(17), both, { kind: "pact", chain: true, tier: 1 }), false, "two at most");
const gifts = S.servantGifts(chainLock(12, ["Servant's Fury", "Honed Servant", "Feeding Bond"]), { chain: true });
assert.deepEqual(gifts.map(g => g.name), ["Bound Command", "Servant's Fury", "Honed Servant", "Feeding Bond"]);
assert.equal(gifts[0].system.rules[0].value, "4", "Bound Command: the Warlock's Charisma on its attacks");
assert.match(gifts[1].system.rules[0].value, /1d6 fire/, "Servant's Fury: the Path's kind (Infernal fire)");
assert.equal(gifts[2].system.rules[0].key, "crit.range");
assert.equal(S.servantGifts(chainLock(11, ["Honed Servant"]), { chain: false }).length, 0, "Honed Servant from 12th; Bound Command is the Chain's");
assert.match(S.servantGifts(chainLock(17), { chain: true })[0].system.description, /one of them each round/, "Two servants: one of your choice each round");
assert.match(src("summons.mjs"), /Unbroken Chain[\s\S]{0,400}half its HP/);
const O = await import("../arneyan/module/outofturn.mjs");
const ls = O.PROMPTS.find(p => [p.item].flat().includes("Free invocations") && p.need === "livingShield");
assert.ok(ls && ls.label === "Living Shield" && ls.card, "Living Shield's prompt: its own name, and a card rather than the whole invocations list");

// The Shaman's ancestor spirit.
const caster = { name: "Oma", system: { bth: 3, abilities: { wis: { mod: 3 } }, saves: { fort: { value: 4 }, ref: { value: 2 }, will: { value: 6 } } } };
const sp = S.spiritData(caster, 4);
assert.equal(sp.system.attributes.ac, 15, "AC 12 + Wisdom");
assert.equal(sp.system.attributes.hp.max, 12, "HP three times the Druid level");
assert.equal(S.spiritData(caster, 2).system.attributes.hp.max, 10, "minimum 10");
assert.equal(sp.system.attributes.attack, 6, "Base to Hit + Wisdom");
assert.equal(sp.items[0].system.damage, "1d8+3");
assert.equal(sp.items[0].system.damageType, "force");
assert.equal(S.spiritData(caster, 9).items[0].system.damage, "2d8+3", "9th: 2d8");
assert.equal(sp.system.saves.will, 6, "the Druid's saves");
assert.match(src("documents.mjs"), /"Ancestor's Call"[\s\S]{0,200}openSummon/);
assert.equal(S.recKey("spirit"), "spirit", "the spirit is a class companion: its own record, apart from spell summons");
assert.equal(S.recKey("spell"), "summon");
assert.equal(S.recKey("pact"), "summon");

// Squads, Legion's Command, group attacks.
const L = await import("../arneyan/module/legion.mjs");
const und = (name, hp = 5, bestiary = "") => ({ name: `${name} (Mort's undead)`, system: { attributes: { hp: { value: hp } } }, flags: { arneyan: { companion: { master: "m", preset: "raisedUndead" }, bestiary } } });
const sq = L.squadsOf({ id: "m" }, [und("Skeleton 1"), und("Zombie 2"), und("Skeleton 3", 0), und("Ghoul 1", 5, "G"), und("Ghoul 2", 5, "G")]);
assert.deepEqual(sq.map(s => [s.label, s.members.length]), [["Skeletons and zombies", 2], ["Ghoul", 2]], "skeletons and zombies form one squad; the destroyed don't count");
assert.equal(L.squadBonus(4), 3, "+1 for each other creature");
assert.notEqual(L.squadKind(und("Zombie Ogre 1")), L.squadKind(und("Zombie 1")), "a kind is one stat block: a Zombie Ogre isn't a zombie's squad");
assert.equal(L.squadBonus(1), 0);
assert.deepEqual(L.groupHits([20, 1, 12, 9], 3, 14).map(r => r.hit), [true, false, true, false]);
assert.equal(L.groupDamage("1d6+2", 3, 1), "(1d6+2) + (1d6+2) + (2d6+2)");
assert.equal(L.groupDamage("1d6", 0, 0), "");
assert.match(src("documents.mjs"), /masterAdvantage\(this, targets\[0\]\.actor/);
assert.match(src("arneyan.mjs"), /registerLegion\(\)/);
assert.match(src("documents.mjs"), /"Undying Legion"[\s\S]{0,200}undyingLegion/);

// Necrotic Aura: +2 Max HP per Necromancer level on the stat block's, and +1 damage, from 6th.
const C = await import("../arneyan/module/companions.mjs");
const necro = lvl => ({ name: "Mort", system: {}, items: [{ type: "class", name: "Necromancer", system: { levels: lvl } }] });
assert.equal(C.companionStats("raisedUndead", necro(6), { attributes: { hp: { max: 13 } } })["system.attributes.hp.max"], 25);
assert.equal(C.companionStats("raisedUndead", necro(5), { attributes: { hp: { max: 13 } } })["system.attributes.hp.max"], 13);
assert.equal(C.auraItem(necro(6)).system.rules[0].key, "damage");
assert.match(src("companions.mjs"), /name="count"/, "raise several at once");

// Pack Hunter (Chain, 7th), in the documents.
assert.match(src("documents.mjs"), /Pack Hunter \(no Advantage cancels it\)/);
console.log("books0219 ok");

// TAC test of 0.10.152 (6 Dec): a Dwarf's speed.steady is a number rule, so it's read with sum(), not has().
const E = await import("../arneyan/module/effects.mjs");
const ms = new E.ModSet();
ms.add({ key: "speed.steady", value: "1", when: "", label: "Dwarf" });
assert.equal(ms.sum("speed.steady"), 1);
assert.match(fs.readFileSync(new URL("../arneyan/module/data/actor-models.mjs", import.meta.url), "utf8"), /over && !\(mods\.sum\("speed\.steady"\) > 0\)/);
console.log("books0219 speed.steady ok");
