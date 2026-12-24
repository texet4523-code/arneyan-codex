// QoL review Batch A (F-R20, Kieran 6 Dec): ancestry powers (uses, Luck, buttons, the Ancestry Save DC, natural
// weapons), rerolls on a d20 card, marks (Hex Brand, Challenge, Dossier, Contract, Twin Marks, Read the Quarry), and
// the world update that gives older characters their traits' buttons.
import assert from "node:assert/strict";
import fs from "node:fs";
import "./harness.mjs";
for (const k of ["Actor", "Item", "Combatant", "ChatMessage"]) globalThis[k] ??= class {};
globalThis.Hooks ??= { on() {}, once() {}, callAll() {} };

const pack = dir => fs.readdirSync(new URL(`../packs-src/${dir}/`, import.meta.url)).filter(f => /^items_/.test(f))
  .map(f => JSON.parse(fs.readFileSync(new URL(`../packs-src/${dir}/${f}`, import.meta.url), "utf8")));
const anc = Object.fromEntries(pack("ancestries").map(a => [a.name, a]));
const trait = (a, re) => anc[a].system.traitList.find(t => re.test(t.name));
const src = f => fs.readFileSync(new URL(`../arneyan/module/${f}`, import.meta.url), "utf8");
const approved = JSON.parse(fs.readFileSync(new URL("../build/effects/approved.json", import.meta.url), "utf8"));

// The Ancestry Save DC: 10 + half the character level (minimum 1) + the attribute's modifier.
const AM = await import("../arneyan/module/data/actor-models.mjs");
assert.deepEqual(AM.ancestryDCs(1, { con: { mod: 2 }, str: { mod: 0 } }), { con: 13, str: 11 });
assert.deepEqual(AM.ancestryDCs(9, { cha: { mod: 3 } }), { cha: 17 });
const D = await import("../arneyan/module/documents.mjs");
assert.equal(D.ancestryAbility({ system: { description: "<p>Fortitude save (Ancestry Save DC, Strength) or restrained</p>" } }), "str");
assert.equal(D.ancestryAbility({ system: { description: "breath weapon, Reflex save for half" } }), "con", "breath: Constitution by default");
assert.equal(D.ancestryAbility({ system: { description: "it falls Prone (Fortitude save)" } }), "str", "knockdown: Strength by default");
assert.match(src("chat.mjs"), /Ancestry Save DC/);

// Every ancestry's once-a-day (once-an-encounter, per-session) power has its count, and Luck where the book allows.
const uses = (a, re) => trait(a, re)?.uses;
for (const [a, re, per, luck] of [["Bugbear", /^Once per encounter/, "encounter", 1], ["Changeling", /^Perfect Mask/, "day", 1], ["Deep Gnomes (Svirfneblin)", /^Innate Blindness/, "day", 0],
  ["Dragonborn", /^Draconic type/, "day", 1], ["Duergar", /^Innate Invisibility/, "day", 1], ["Dwarf", /^Stonebraced/, "day", 0], ["Firbolg", /^Speech of Beast/, "day", 1],
  ["Gnome", /^Clever Fallback/, "day", 1], ["Goblin", /^Mob Tactics/, "day", 1], ["Goliath", /^Mountain Endurance/, "day", 1], ["Half-Elf", /^Dual Heritage/, "day", 1],
  ["Half-Orc", /^Relentless Endurance/, "day", 0], ["Orc", /^Relentless Endurance/, "day", 0], ["Halfling", /^Lucky/, "session", 0], ["Hobgoblin", /^Fortune's Favour/, "day", 1],
  ["Lizardfolk", /^Swamp's Grip/, "day", 0], ["Mindryath", /^Roving Grace/, "day", 0], ["Nu'Dravi (Drow)", /^Innate Dancing Lights/, "day", 0], ["Tiefling", /^Fiendish Retort/, "day", 0],
  ["Aasimar", /^Ascension/, "day", 1]]) {
  const u = uses(a, re);
  assert.ok(u, `${a}: ${re} has uses`);
  assert.equal(u.per, per, `${a}: ${re} per ${per}`);
  assert.equal(u.luck, luck, `${a}: ${re} Luck`);
}
assert.equal(uses("Halfling", /^Lucky/).max, 3, "a Halfling's Lucky: 3 times a session");
assert.equal(uses("Tiefling", /^Fiendish Retort/).formula, "1:1, 11:2", "twice a day from 11th");
assert.equal(uses("Aasimar", /^Ascension/).formula, "1:0, 5:1", "from 5th");
// The breath weapon: Reflex for half, 1d6 + character level (HB 0.10.196), the draconic type's damage.
const breath = trait("Dragonborn", /^Draconic type/);
assert.deepEqual([breath.save, breath.damage, breath.damageType], ["ref", "1d6 + @level", "@choice"]);
assert.deepEqual(anc.Dragonborn.system.choice.options.map(o => o.damageType), ["fire", "cold", "lightning", "poison", "acid"]);
assert.deepEqual(anc.Tiefling.system.choice.options.map(o => o.damageType), ["fire", "acid", "necrotic", "cold"], "Retort's type by bloodline");
assert.equal(trait("Tiefling", /^Fiendish Retort/).activities[0].formula, "1:1d6, 5:1d8, 9:2d6, 13:2d8, 17:3d6");
// Innate spells: cast at character level, DC from the stated attribute.
const drow = trait("Nu'Dravi (Drow)", /^Innate Dancing Lights/).activities;
assert.deepEqual(drow.map(a => [a.kind, a.formula, a.cost]), [["spell", "Dancing Lights", 0], ["spell", "Darkness", 1], ["spell", "Faerie Fire", 1]]);
assert.equal(drow[2].ability, "cha");
assert.equal(trait("Deep Gnomes (Svirfneblin)", /^Innate Blindness/).activities[0].ability, "con");
const duergar = trait("Duergar", /^Innate Invisibility/);
assert.equal(duergar.activities[1].luck, 1, "Enlarge/Reduce for 1 Luck");
assert.equal(duergar.activities[1].ability, "con");
assert.equal(trait("Firbolg", /^Speech/).applies[0].rounds, "1", "until the end of your next turn, as elsewhere");
assert.equal(duergar.applies[0].endsOn, "attack, cast");
assert.equal(trait("Firbolg", /^Speech/).applies[0].endsOn, "attack, cast");
// Natural weapons; Bugbear's reach; Brutal Strikes; Onslaught; a Shifter's saves while shifted.
assert.deepEqual(trait("Lizardfolk", /^Bite/).weapon, { name: "Bite", damage: "1d4", damageType: "piercing" });
assert.deepEqual(trait("Ysoki", /^Bite/).weapon.damage, "1d4");
assert.deepEqual(trait("Minotaur", /^Horns/).weapon.damage, "1d8");
assert.ok(trait("Bugbear", /reach/).rules.some(r => r.key === "reach" && r.value === "5"));
assert.ok(trait("Half-Orc", /^Brutal/).rules.some(r => r.key === "crit.dice"));
assert.equal(trait("Half-Orc", /^Onslaught/).activities[0].luck, 1);
const sh = n => anc.Shifter.system.choice.options.find(o => o.name.endsWith(n));
assert.equal(sh("Longtooth").activities[0].ability, "str");
assert.equal(sh("Ophidian").activities[0].ability, "con");
assert.ok(sh("Beasthide").rules.some(r => r.key === "switch.temp" && r.value === "@con.mod"));
// Subtypes.
const ch = (a, re) => anc[a].system.choice.options.find(o => re.test(o.name));
assert.equal(ch("Automaton", /^2nd/).activities[0].formula, "1d8 + @con.mod");
assert.equal(ch("Elf", /^Iiria/).activities[0].name, "Sea Legs");
assert.equal(ch("Elf", /^Saevren/).uses.per, "day");
// Genasi: the caste lines are no longer traits of every Genasi.
assert.deepEqual(anc.Genasi.system.traitList.map(t => t.name).filter(n => /^(Fire|Earth|Water|Air)$/.test(n)), []);
// The ancestry rules.
const ancRules = n => Object.entries(approved).find(([k, v]) => k.startsWith("ancestries/") && v.name === n)[1].rules;
assert.ok(ancRules("Orc").some(r => r.key === "damage.reroll" && r.weapon === "two-handed"));
assert.ok(ancRules("Dwarf").some(r => r.key === "speed.steady") && ancRules("Duergar").some(r => r.key === "speed.steady"));
assert.ok(!ancRules("Half-Orc").some(r => /Brutal Strikes/.test(r.value)), "the reminder gives way to the rule");

// The grant: uses at full, Luck, buttons, "@choice" filled, natural weapons.
const P = await import("../arneyan/module/progression.mjs");
const x = P.traitExtras(breath, { damageType: "cold" });
assert.deepEqual(x.uses, { value: 1, max: 1, per: "day", formula: "", luck: 1 });
assert.deepEqual([x.save, x.damage, x.damageType], ["ref", "1d6 + @level", "cold"]);
assert.equal(P.traitExtras(trait("Tiefling", /^Fiendish/), { damageType: "acid" }).activities[0].damageType, "acid");
const w = P.naturalWeapon({ name: "Horns", damage: "1d8", damageType: "piercing" }, { id: "anc9", name: "Minotaur" });
assert.equal(w.type, "weapon"); assert.equal(w.system.damage, "1d8"); assert.equal(w.flags.arneyan.grantedBy, "anc9");
assert.match(w.system.traits, /Subdual/, "an unarmed strike, so subdual (Codex)");

// Rerolls on a card.
const R = await import("../arneyan/module/reroll.mjs");
const src2 = n => R.REROLLS.find(r => r.label === n);
assert.equal(R.rollFailed({ kind: "save", total: 9, natural: 9, target: 12 }), true);
assert.equal(R.rollFailed({ kind: "save", total: 15, natural: 12, target: 12 }), false);
assert.equal(R.rollFailed({ kind: "save", total: 15, natural: 12, target: null }), null, "no DC: can't tell");
assert.equal(R.rollFailed({ kind: "attack", total: 8, natural: 8, targets: [{ ac: 15 }] }), true);
assert.ok(R.sourceFits(src2("Lucky"), { kind: "attack", natural: 1, total: 4, targets: [] }));
assert.ok(!R.sourceFits(src2("Lucky"), { kind: "attack", natural: 2, total: 5, targets: [] }), "only a natural 1");
assert.ok(R.sourceFits(src2("Clever Fallback"), { kind: "check", ability: "int", natural: 5, total: 7, target: 12 }));
assert.ok(!R.sourceFits(src2("Clever Fallback"), { kind: "check", ability: "wis", natural: 5, total: 7, target: 12 }), "Intelligence checks only");
assert.ok(R.sourceFits(src2("Sea Legs"), { kind: "save", save: "ref", natural: 5, total: 7, target: 12 }));
assert.ok(!R.sourceFits(src2("Sea Legs"), { kind: "save", save: "fort", natural: 5, total: 7, target: 12 }));
assert.ok(!R.sourceFits(src2("Dual Heritage"), { kind: "save", natural: 5, total: 7, target: 12, rerolled: ["Dual Heritage"] }), "once a card");
assert.ok(!R.sourceFits(src2("Lucky (feat)"), { kind: "check", natural: 1, total: 3, target: 12, rerolled: ["Lucky"] }), "the new roll stands: no second Lucky");
const tok = d => ({ getActiveTokens: () => [{ document: { disposition: d } }] });
assert.ok(R.allies(tok(1), tok(1)) && !R.allies(tok(1), tok(-1)) && !R.allies(tok(0), tok(0)), "Fortune's Favour: allies only");
assert.equal(src2("Fortune's Favour").ally, 30);
assert.match(src("rolls.mjs"), /export async function rerollD20/);
assert.match(src("skills.mjs".replace("skills", "documents")), /skill: item\.name, ability: ab/);

// Marks.
const K = await import("../arneyan/module/marks.mjs");
const eff = (name, origin) => ({ name, origin, disabled: false, flags: { arneyan: { rules: [] } } });
const brand = { name: "Hex Brand", type: "ability", system: { applies: [{ name: "Hex Brand" }] }, usesCount: { value: 1, max: 1 }, luckUseLeft: 0 };
const chal = { name: "Challenge", type: "ability", system: { applies: [{ name: "Challenged" }, { name: "Challenged: failed save" }] }, usesCount: { value: 1, max: 1 }, luckUseLeft: 0 };
const warlock = { uuid: "Actor.w", type: "character", items: [brand, chal, { type: "class", name: "Warlock", system: { levels: 7 } }], getFlag: () => null };
const foe = { name: "Ogre", effects: [] };
const opts = K.markOptions(warlock, foe, { hit: true });
assert.deepEqual(opts.map(o => o.key), ["hex-brand", "challenge"]);
assert.deepEqual(K.markOptions(warlock, foe, { hit: false }).map(o => o.key), ["challenge"], "Hex Brand only on a hit; Challenge on any attack");
foe.effects = [eff("Hex Brand", "Actor.w.Item.x")];
assert.deepEqual(K.markOptions(warlock, foe, { hit: true }).map(o => o.key), ["challenge"], "already branded");
brand.usesCount = { value: 0, max: 1 };
foe.effects = [];
assert.deepEqual(K.markOptions(warlock, foe, { hit: true }).map(o => o.key), ["challenge"], "no use left");
assert.equal(K.appliesIndex(chal, "Challenged: failed save"), 1);
assert.deepEqual(K.onDropOptions(warlock, "Hex Brand").map(o => [o.key, o.heal]), [["brand-heal", 7]]);
warlock.items.push({ type: "ability", name: "Hungering Brand", system: {} });
assert.deepEqual(K.onDropOptions(warlock, "Hex Brand").map(o => o.key), ["brand-heal", "brand-jump"]);
const ranger = { type: "character", items: [{ type: "ability", name: "Marked Prey", system: {} }, { type: "class", name: "Ranger", system: { levels: 4 } }] };
assert.deepEqual(K.onDropOptions(ranger, "Marked Prey"), [], "a new mark from 5th");
ranger.items[1].system.levels = 5;
assert.deepEqual(K.onDropOptions(ranger, "Marked Prey").map(o => o.key), ["prey-again"]);
const q = K.quarryText({ system: { saveList: [{ label: "Fortitude", total: 6 }, { label: "Will", total: 1 }], traits: { resist: ["fire 5"], immune: [], vuln: ["cold"] } } });
assert.deepEqual(q, ["Weakest save: Will (+1)", "Resistances: fire 5", "Vulnerabilities: cold"], "the book: weakest save, Resistances and vulnerabilities");
const C = await import("../arneyan/module/combat.mjs");
const ogre = { effects: [{ origin: "Actor.w.Item.b", name: "Hex Brand", disabled: false, flags: { arneyan: { rules: [{ key: "damage.against.mine", value: "+1d6 necrotic" }, { key: "crit.against.mine", value: "19" }] } } }] };
assert.deepEqual(C.mineOn({ uuid: "Actor.w" }, ogre, "crit.against.mine"), [{ value: "19", label: "Hex Brand" }]);
assert.deepEqual(C.mineOn({ uuid: "Actor.other" }, ogre, "crit.against.mine"), [], "nobody else's");
// The marks' effects.
const kit = k => approved[k];
assert.deepEqual(kit("kits/akxsXy4uorxfGi6d#1").applies[0].rules.map(r => r.key), ["damage.against.mine", "crit.against.mine"]);
const chA = Object.values(approved).find(v => v.name === "Challenge" && v.from === "Knight").applies;
assert.deepEqual(chA.map(a => a.name), ["Challenged", "Challenged: failed save"]);
assert.equal(chA[0].rules[0].key, "adv.against.first.mine", "the mark, always: the Knight's first attack each round");
const blade = pack("kits").find(k => k.name === "Pact of the Blade (Warlock)");
assert.equal(blade.system.features.find(f => f.name === "Hex Brand").uses.formula, "1:1, 9:2", "twice an encounter from 9th");
assert.ok(pack("class-features").find(f => f.name === "Dossier").system.applies.some(a => a.name === "Dossier"));
const hunter = pack("kits").find(k => k.name === "Hunter (Ranger)").system.features;
assert.ok(hunter.find(f => f.name === "Contract").system?.applies ?? hunter.find(f => f.name === "Contract").applies);
// Invisibility ends on attacking or casting.
assert.equal(pack("spells").find(s => s.name === "Invisibility").system.applies[0].endsOn, "attack, cast");

// Out of turn: Stonebraced on a critical, Mountain Endurance when hurt; a use bought with Luck keeps them offered.
const O = await import("../arneyan/module/outofturn.mjs");
assert.ok(O.PROMPTS.some(p => p.item === "Stonebraced" && p.need === "crit"));
assert.ok(O.PROMPTS.some(p => p.item === "Mountain Endurance" && p.on === "hurt"));
const goli = { items: [{ type: "ability", name: "Mountain Endurance", system: { uses: { max: 1 } }, usesCount: { value: 0, max: 1 }, luckUseLeft: 1, availableActivities: [] }] };
assert.equal(O.optionsFor(goli, { on: "hurt", self: true }, O.TESTS).length, 1, "offered for 1 Luck");
goli.items[0].luckUseLeft = 0;
assert.equal(O.optionsFor(goli, { on: "hurt", self: true }, O.TESTS).length, 0);
const dwarf = { items: [{ type: "ability", name: "Stonebraced", system: { uses: { max: 1 } }, usesCount: { value: 1, max: 1 }, luckUseLeft: 0 }] };
assert.equal(O.optionsFor(dwarf, { on: "hit", self: true, crit: false }, O.TESTS).length, 0);
assert.equal(O.optionsFor(dwarf, { on: "hit", self: true, crit: true }, O.TESTS).length, 1);

// The world update.
const M = await import("../arneyan/module/migrate.mjs");
assert.equal(M.ANCESTRY_0218, "0.10.152");
const ancItem = { id: "a1", type: "ancestry", name: "Lizardfolk (Komodo Isle)", flags: { arneyan: { ancestry: { choice: "Komodo Isle" } } } };
const grip = { id: "g1", type: "ability", name: "Swamp's Grip", system: { kind: "ancestry", rules: [], activities: [], applies: [], uses: { max: 0 } }, flags: { arneyan: { grantedBy: "a1" } } };
const kept = { id: "g2", type: "ability", name: "Hold Breath up to 15 minutes", system: { kind: "ancestry", rules: [] }, flags: { arneyan: { grantedBy: "a1" } } };
const r = M.ancestryPowerFixes({ items: [ancItem, grip, kept] }, anc.Lizardfolk, P.traitExtras, P.naturalWeapon);
assert.deepEqual(r.items.map(u => u._id), ["g1"]);
assert.equal(r.items[0]["system.save"], "fort");
assert.equal(r.items[0]["system.uses"].per, "day");
assert.deepEqual(r.create.map(c => c.name), ["Bite"]);
assert.equal(M.ancestryPowerFixes({ items: [ancItem, { ...grip, system: { ...grip.system, ...r.items[0] } }, { type: "weapon", name: "Bite" }] }, anc.Lizardfolk, P.traitExtras, P.naturalWeapon)?.create?.length ?? 0, 0, "no second Bite");
// Only this update's rules come back: one taken off on purpose stays off.
const wings = { id: "w1", type: "ability", name: "Celestial Wings (1st)", system: { kind: "ancestry", rules: [] }, flags: { arneyan: { grantedBy: "a3" } } };
const res = { id: "r1", type: "ability", name: "Resistance 5 to necrotic & radiant", system: { kind: "ancestry", rules: [], activities: [{ name: "x" }], applies: [{ name: "x" }] }, flags: { arneyan: { grantedBy: "a3" } } };
const aas = M.ancestryPowerFixes({ items: [{ id: "a3", type: "ancestry", name: "Aasimar", flags: {} }, wings, res] }, anc.Aasimar, P.traitExtras, P.naturalWeapon);
assert.deepEqual(aas.items.map(u => [u._id, (u["system.rules"] ?? []).map(r => r.key)]), [["w1", ["speed.fly"]]]);
// A player's own uses stay.
const own = { ...grip, system: { ...grip.system, uses: { max: 2, value: 1, per: "day" }, save: "will" } };
const r2 = M.ancestryPowerFixes({ items: [ancItem, own, { type: "weapon", name: "Bite" }] }, anc.Lizardfolk, P.traitExtras, P.naturalWeapon);
assert.equal(r2.items[0]["system.uses"], undefined); assert.equal(r2.items[0]["system.save"], undefined);
// Genasi's stray caste lines are named, not deleted.
const gAnc = { id: "a2", type: "ancestry", name: "Genasi (Fire)", flags: { arneyan: { ancestry: { choice: "Fire" } } } };
const stray = { id: "s1", type: "ability", name: "Earth", system: { kind: "ancestry", rules: [] }, flags: { arneyan: { grantedBy: "a2" } } };
assert.deepEqual(M.ancestryPowerFixes({ items: [gAnc, stray] }, anc.Genasi, P.traitExtras, P.naturalWeapon).stray, ["Earth"]);

// The GM's New session tool; the vocabulary.
assert.match(src("gmtools.mjs"), /export async function newSession/);
const vocab = fs.readFileSync(new URL("../build/effects/VOCAB.md", import.meta.url), "utf8");
for (const k of ["reach", "crit.dice", "speed.steady", "switch.temp", "damage.against.mine", "crit.against.mine"]) assert.ok(vocab.includes(`\`${k}\``), k);

console.log("OK QoL Batch A");
