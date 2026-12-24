// 0.10.200: HB 0.10.164 to 0.10.172 (R-S98 to R-S106): Brace, the Advantage sweep, the skill and social pass.
import assert from "node:assert/strict";
import fs from "node:fs";
import "./harness.mjs";
for (const k of ["Actor", "Item", "Combatant", "ChatMessage"]) globalThis[k] ??= class {};
globalThis.Hooks ??= { on() {}, once() {}, callAll() {} };

const src = f => fs.readFileSync(new URL(`../arneyan/module/${f}`, import.meta.url), "utf8");
const pack = dir => fs.readdirSync(new URL(`../packs-src/${dir}/`, import.meta.url)).filter(f => /^items_/.test(f))
  .map(f => JSON.parse(fs.readFileSync(new URL(`../packs-src/${dir}/${f}`, import.meta.url), "utf8"))).filter(d => d.system);
const cf = pack("class-features"), kits = pack("kits"), anc = pack("ancestries");
const feat = (n, c) => cf.find(i => i.name === n && (!c || i.system.className === c));
const kf = (k, n) => kits.find(x => x.name === k).system.features.find(f => f.name === n);
const ancestry = n => anc.find(a => a.name === n).system;

/* R-S98: Brace */
const brace = kf("Shield-Wall (Fighter)", "Brace");
assert.deepEqual([brace.uses.formula, brace.uses.per], ["@shield.brace", "encounter"]);
assert.equal(brace.activities[0].formula, "1d6 + floor(@cl / 2)");
const AM = await import("../arneyan/module/data/actor-models.mjs");
const shield = (ac, equipped = true) => ({ type: "armour", system: { equipped, category: "shield", ac } });
assert.deepEqual(AM.shieldData({ items: [shield(2)] }), { ac: 2, brace: 3 }, "a Large shield: 3 points");
assert.deepEqual(AM.shieldData({ items: [shield(3, false)] }), { ac: 0, brace: 0 }, "no shield carried: none");
const E = await import("../arneyan/module/effects.mjs");
assert.equal(E.usesMax("@shield.brace", { shield: { ac: 3, brace: 4 } }, 0), 4, "a Tower Shield: 4");
const O = await import("../arneyan/module/outofturn.mjs");
const fighter = lvl => ({ items: [{ type: "class", name: "Fighter", system: { levels: lvl } }] });
assert.equal(O.braceDice(fighter(9)), "1d6 + 4");
assert.equal(O.braceDice(fighter(1)), "1d6");
assert.ok(O.PROMPTS.some(p => p.item === "Brace" && p.on === "hurt" && p.who === "self") && O.PROMPTS.some(p => p.item === "Brace" && p.on === "allyHurt" && p.range === 5));
assert.match(src("outofturn.mjs"), /self \? "hurt" : "allyHurt"/);
assert.match(src("outofturn.mjs"), /data-target-uuid/);

/* R-S99 to R-S104: the Advantage sweep */
assert.ok(O.PROMPTS.some(p => p.item === "Evasive Manoeuvre" && p.on === "miss") && O.PROMPTS.some(p => p.item === "Showmanship" && p.on === "hit") && O.PROMPTS.some(p => p.item === "Armoured Fury" && p.need === "armouredFury"));
assert.ok(!feat("Evasive Manoeuvre", "Rogue").system.toggle);
assert.ok(!kf("Mountebank (Illusionist)", "Showmanship").rules.some(r => r.key.startsWith("adv.against")));
assert.ok(kf("War Barbarian (Barbarian)", "Armoured Fury").rules.every(r => r.key === "note.attack" && r.during === "Rage"));
assert.ok(kf("Hedge Wizard (Wizard)", "Home-Made Spell"), "Hidden Talent is Home-Made Spell (HB 0.10.195)");
assert.ok(kf("Veilweaver (Illusionist)", "Interrogator's Edge").rules[0].key === "note.spell" && !kf("Veilweaver (Illusionist)", "Perfect Impersonation").applies?.length, "no Veilweaver's Mark");
assert.ok(!kf("Path: Castellan (Knight)", "Shield of the Wall").applies?.length, "the Ward is temporary HP now");
assert.match(kf("Guild Mage (Wizard)", "Coordinated Casting").rules[0].value, /weapon attack against it at once/);
assert.match(kf("The Silver Serpent (Swashbuckler)", "Serpent's Guard").rules[0].value, /Shaken/);
assert.ok(!/Advantage/.test(kf("The Silver Serpent (Swashbuckler)", "Serpent's Guard").rules.map(r => r.value).join()));
assert.match(feat("Necrotic Aura", "Necromancer").system.rules[0].value, /can't regain HP/);
assert.match(src("riders.mjs"), /also Dazed until the end of its next turn/);
assert.match(src("riders.mjs"), /deals your Exploit die as extra damage/);
assert.match(src("riders.mjs"), /suffers both Taunt and Rattle/);
assert.doesNotMatch(src("legion.mjs"), /out\.adv\.push/, "Pack Tactics and Legion's Command give no Advantage");
assert.match(src("legion.mjs"), /its weakest save, a Resistance, or what it means to do next/);
assert.match(src("artificer.mjs"), /\+1 damage die against a Restrained, Prone or immobilised target/);

/* Death Attack and Stun Attack edges */
const Ed = await import("../arneyan/module/edges.mjs");
const assassin = names => ({ items: [{ type: "class", name: "Assassin", system: { levels: 15 } }, ...names.map(name => ({ type: "ability", name }))], getFlag: () => null });
const da = { name: "Death Attack" };
let e = Ed.saveEdges(assassin(["Signature Style", "Sanctioned Strike"]), da, {}, null);
assert.deepEqual(e.auto, [], "no Disadvantage from either");
assert.ok(e.optional.length === 0 && e.notes.some(n => /Level 19/.test(n)) && e.notes.some(n => /Bleeding/.test(n)));
e = Ed.saveEdges({ items: [{ type: "ability", name: "Mountain Communion" }, { type: "ability", name: "Unshaken Mind" }, { type: "class", name: "Monk", system: { levels: 9 } }] }, { name: "Ki" }, { name: "Stun Attack" }, null);
assert.deepEqual([e.auto, e.optional], [[], []], "a Hermit's Stun Attack: no Disadvantage now");
assert.match(src("documents.mjs"), /for \(const n of edges\.notes \?\? \[\]\)/);

/* R-S105 and R-S106: the skill and social pass */
for (const [k, n] of [["Courtier (Bard)", "Silver Tongue"], ["Cutpurse (Rogue)", "Back Alley Economics"], ["Tower Scholar (Wizard)", "Tower Theory"], ["Grave Warden (Necromancer)", "Deathwatch"]])
  assert.deepEqual(kf(k, n).rules, [], n);
assert.equal(feat("Stillness of Mind", "Monk").system.uses.per, "day");
const gen = ancestry("Genasi").choice.options;
assert.deepEqual(gen.map(o => o.rules.find(r => r.key === "resist")?.value), ["fire 5", "poison 5", "cold 5", "lightning 5"], "every caste's resistance (not only Fire's)");
assert.match(gen[2].text, /swim at your walking speed/);
const gol = ancestry("Goliath").choice.options.find(o => /Strongroar/.test(o.name));
assert.ok(gol.uses.per === "session" && gol.activities[0].name === "Boast");
const tief = ancestry("Tiefling").choice.options.find(o => /^Abyssal/.test(o.name));
assert.ok(tief.uses.per === "day" && tief.activities[0].name === "Shifting Face");
const wild = ancestry("Shifter").choice.options.find(o => /Wildhunt/.test(o.name));
assert.ok(!wild.rules.some(r => r.key.startsWith("adv.")) && wild.rules.some(r => /no check/.test(r.value)));
/* Review fixes */
const braceP = O.PROMPTS.find(p => p.item === "Brace" && p.on === "hurt");
assert.equal(braceP.need, "brace");
const withShield = { items: [shield(1)] }, noShield = { items: [] };
assert.ok(O.TESTS.brace(withShield, {}, { system: { uses: { value: 2 } } }) && !O.TESTS.brace(noShield, {}, { system: { uses: { value: 2 } } }) && !O.TESTS.brace(withShield, {}, { system: { uses: { value: 0 } } }));
assert.match(src("documents.mjs"), /nothing to spend, never free/);
const acts = JSON.parse(fs.readFileSync(new URL("../build/data/activities.json", import.meta.url), "utf8"));
assert.ok(acts["Hex (Wisdom)|Witch"].activities.every(a => !/first save against your Hex with Disadvantage/.test(a.text)));
assert.ok(!/Disadvantage|toggle/.test(acts["Evasive Manoeuvre|Rogue"].activities[0].text));
assert.ok(!/Advantage/.test(acts["Horsemanship (Dexterity)|Knight"].activities[0].text));
const autumn = feat("Turn of Seasons", "Druid").system.optionChoice.options.find(o => o.name === "Autumn");
assert.ok(/necrotic damage equal to your Wisdom modifier/.test(autumn.text) && !/Disadvantage/.test(JSON.stringify(autumn)));
console.log("sync200 ok");
