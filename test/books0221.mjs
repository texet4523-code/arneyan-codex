// QoL review Batch D (Kieran 6 Dec): weapon poisons and the Assassin, Monk kits, the Druid's seasons, Living Bark and
// Land's Blessing, the Barbarian's rage extras, start-of-turn reminders, and the rule gates they use.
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
const eq = pack("equipment");

/* Rule gates */
const E = await import("../arneyan/module/effects.mjs");
const toggle = (name, active) => ({ type: "ability", name, system: { toggle: true, active } });
const armour = (category, equipped = true) => ({ type: "armour", name: category, system: { category, equipped, ac: 2 } });
assert.ok(E.ruleGateOpen({ items: [] }, { key: "speed", value: 10 }), "no gate: always");
assert.ok(!E.ruleGateOpen({ items: [toggle("Rage", false)] }, { key: "speed", during: "Rage" }), "Rage off");
assert.ok(E.ruleGateOpen({ items: [toggle("Rage", true)] }, { key: "speed", during: "rage" }), "Rage on (any case)");
assert.ok(E.ruleGateOpen({ items: [] }, { key: "ac", armour: "none, light" }), "no armour");
assert.ok(E.ruleGateOpen({ items: [armour("shield")] }, { key: "ac", armour: "none, light" }), "a shield isn't body armour");
assert.ok(E.ruleGateOpen({ items: [armour("light")] }, { key: "ac", armour: "none, light" }));
assert.ok(!E.ruleGateOpen({ items: [armour("medium")] }, { key: "ac", armour: "none, light" }), "medium armour stops Thick Hide");
assert.ok(E.ruleGateOpen({ items: [armour("medium", false)] }, { key: "ac", armour: "none, light" }), "carried, not worn");
assert.ok(!E.ruleGateOpen({ items: [armour("heavy"), toggle("Rage", false)] }, { key: "x", during: "Rage", armour: "medium, heavy" }));
assert.ok(E.ruleGateOpen({ items: [armour("heavy"), toggle("Rage", true)] }, { key: "x", during: "Rage", armour: "medium, heavy" }));
// The fields survive the build and the item schema.
assert.match(src("data/item-models.mjs"), /during: str\(\), armour: str\(\)/);
assert.ok(feat("Thick Hide", "Barbarian").system.rules.some(r => r.armour === "none, light" && !r.when), "Thick Hide applies by itself now");
assert.ok(feat("Savage Stride").system.rules.some(r => r.key === "speed" && r.during === "Rage"));
assert.ok(feat("Primeval Avatar").system.rules.some(r => r.key === "reach" && r.during === "Rage"));
assert.ok(feat("Primeval Avatar").system.rules.some(r => r.key === "size.step" && r.during === "Rage"));
assert.deepEqual(feat("Iron Sinews").system.rules.map(r => r.key).sort(), ["damage", "weapon.magic", "weapon.sure"]);
assert.ok(feat("Combat Sense").system.rules.some(r => r.key === "no.flanked"));
const af = kf("War Barbarian (Barbarian)", "Armoured Fury");
assert.ok(!af.toggle && af.rules.some(r => r.during === "Rage" && r.armour === "medium, heavy"), "Armoured Fury follows the rage and the armour");
// A blank gate reads as none in the world update's fingerprints (an unedited rule still matches).
assert.match(src("migrate.mjs"), /for \(const k of \["during", "armour"\]\) if \(out\[k\] === ""\) delete out\[k\]/);

/* Weapon kinds: "sure" ignores physical Resistance, never immunity */
const D = await import("../arneyan/module/documents.mjs");
assert.equal(D.weaponTrait("non-magical", "slashing", "sure"), false);
assert.match(src("documents.mjs"), /const sure = weapon === "sure" && \["slashing", "piercing", "bludgeoning"\]\.includes\(ty\)/);
assert.match(src("chat.mjs"), /const WEAPON_KINDS = \["", "plain", "silver", "adamantine", "magic", "sure"\]/);

/* Poisons */
const P = await import("../arneyan/module/poisons.mjs");
const venom = eq.find(i => i.name === "Blade Venom"), deadly = eq.find(i => i.name === "Deadly Venom");
assert.deepEqual(P.bladePoison(venom.name, venom.system.description), { name: "Blade Venom", dc: 12, damage: "1d6", half: false, poisoned: true });
assert.deepEqual(P.bladePoison(deadly.name, deadly.system.description), { name: "Deadly Venom", dc: 15, damage: "3d6", half: true, poisoned: false });
assert.equal(P.bladePoison("Potion of Poison", eq.find(i => i.name === "Potion of Poison").system.description), null, "drunk, not on a blade");
assert.ok(P.coatsWeapon({ type: "equipment", ...venom }));
const oil = eq.find(i => i.name === "Oil of Elemental Edge");
assert.equal(P.bladePoison(oil.name, oil.system.description), null, "an oil that coats a weapon isn't a poison");
const edge = { items: [{ type: "ability", name: "Poisoner's Edge" }] };
assert.deepEqual(P.coatFor(edge, { name: "x" }, 100), { name: "x", hits: 3, edge: true, until: 160 }, "Poisoner's Edge: 3 hits, Disadvantage");
assert.deepEqual(P.coatFor({ items: [] }, { name: "x" }, 0), { name: "x", hits: 1, edge: false, until: 60 }, "one hit or 1 minute");
const coated = p => ({ flags: { arneyan: { poison: p } } });
assert.equal(P.poisonOn(coated({ hits: 1, until: 60 }), 30).hits, 1);
assert.equal(P.poisonOn(coated({ hits: 1, until: 60 }), 61), null, "the minute is up");
assert.equal(P.poisonOn(coated({ hits: 0, until: 60 }), 0), null, "used up");
const card = P.poisonCardHtml({ name: "Blade Venom", dc: 12, damage: "1d6", poisoned: true, edge: true });
assert.match(card, /data-dis="Poisoner's Edge"/);
assert.match(card, /@Condition\[poisoned\|1\]/);
assert.match(src("gear.mjs"), /if \(coatsWeapon\(item\)\) return coatWeapon\(item, event\)/);

/* Save Disadvantage from the creature that forced it */
assert.match(src("chat.mjs"), /dis: btn\.dataset\.dis \?\? ""/);
assert.match(src("documents.mjs"), /const forced = String\(dis \?\? ""\)\.trim\(\) \? \{ values: \[-1\], adv: \[\], dis: \[String\(dis\)\.trim\(\)\], keep: true \}/);

/* Riders: not-riders, and the Sneak Attack family */
const R = await import("../arneyan/module/riders.mjs");
const list = [{ key: "sneak-attack", joins: ["first-blood"] }, { key: "first-blood", joins: ["sneak-attack"] }, { key: "poison", free: true, times: 99 }, { key: "brutal" }];
assert.deepEqual(R.freeRiders(list, {}, "brutal", []), { "sneak-attack": false, "first-blood": false, poison: true, brutal: false }, "a poisoned hit isn't a rider");
assert.equal(R.freeRiders(list, {}, null, ["poison"]).poison, false, "once on each hit");
assert.match(R.ridersHtml(list, { poison: true }), /Also on this hit:/);
for (const k of ["finishing-blow", "sanctioned-strike", "clean-hands", "perfect-study", "unsteady-ground", "hard-to-kill", "lethal-dose", "drakes-fury", "cheap-shot"])
  assert.match(src("riders.mjs"), new RegExp(`key: "${k}"`), k);
assert.ok(!feat("Finishing Blow").system.rules.length && !feat("Lethal Dose").system.rules.length, "rider buttons now, not reminders");

/* Edges */
assert.match(src("edges.mjs"), /Marked for Death \(your Dossier\)/);
assert.doesNotMatch(src("edges.mjs"), /Mountain Communion \(you haven't moved this turn\)/, "HB v0.10.165: a free Stun Attack, not Disadvantage");
assert.match(src("documents.mjs"), /Mountain Communion: no ki \(you haven't moved this turn\)/);
assert.match(src("documents.mjs"), /const edges = saveEdges\(actor, this, act, tgts\.length === 1 \? tgts\[0\] : null\)/);

/* Monk */
const Mo = await import("../arneyan/module/monk.mjs");
assert.ok(typeof Mo.liftAndThrowTurn === "function" && typeof Mo.throwGrappled === "function");
assert.match(src("chat.mjs"), /liftAndThrowTurn\(combat, current\)/);
assert.match(src("turns.mjs"), /afterTurnEnd\(combat, combat\.combatants\.get\(log\.cur\), ended\)/);
assert.ok(kf("Hermit (Monk)", "Mountain Communion").applies.some(a => a.name === "Mountain Communion" && a.target === "self"));
assert.ok(kf("Pit Fighter (Monk)", "Opening Blow").rules.some(r => r.key === "adv.contest.dirty" && r.value === "9:1"));
assert.equal(feat("Weapon Mastery", "Monk").system.weaponChoice.max, "1");
assert.ok(feat("Weapon Mastery", "Monk").system.rules.some(r => r.key === "weapon.unarmed" && r.weapon === "chosen"));
assert.match(src("data/actor-models.mjs"), /Armoured Discipline \(half the Monk table's AC bonus\)/);
assert.ok(feat("Thousand Hands").system.activities.some(a => a.kind === "attacks" && a.count === "targets" && a.weapons === "unarmed"));
assert.ok(kf("Ascendant Dragon (Monk)", "Dragon's Reflex").activities.some(a => a.formula === "1d20"));
const Q = await import("../arneyan/module/qol.mjs");
assert.ok(Q.TURN_START.some(t => t.act === "Body of Iron" && typeof t.when === "function"));
assert.ok(Q.TURN_START.find(t => t.act === "Body of Iron").when({ statuses: new Set(["stunned"]) }));
assert.ok(!Q.TURN_START.find(t => t.act === "Body of Iron").when({ statuses: new Set(["prone"]) }), "Prone isn't one it ends");

/* Druid */
const Dr = await import("../arneyan/module/druid.mjs");
assert.equal(Dr.dawnsBetween(0, 5 * 3600, 360), 0, "midnight to 5am: no dawn");
assert.equal(Dr.dawnsBetween(5 * 3600, 7 * 3600, 360), 1, "5am to 7am: one dawn");
assert.equal(Dr.dawnsBetween(7 * 3600, 7 * 3600 + 2 * 86400, 360), 2);
const tos = feat("Turn of Seasons").system.optionChoice;
assert.deepEqual(tos.options.map(o => o.name), ["Spring", "Summer", "Autumn", "Winter"]);
assert.ok(tos.options[0].rules.some(r => r.key === "spell.heal"));
assert.match(src("documents.mjs"), /actor\?\.mods\?\.parts\?\.\("spell\.heal"\)/);
assert.ok(feat("Living Bark").system.applies.some(a => a.name === "Living Bark" && a.rules.some(r => r.value === "bludgeoning 5, piercing 5, slashing 5")));
assert.match(src("documents.mjs"), /livingBark\(actor, sys\.level\)/);
const lb = feat("Land's Blessing").system;
assert.equal(lb.optionChoice.options.length, 8);
assert.equal(lb.activities.length, 8, "one use per country");
for (const o of lb.optionChoice.options) assert.ok(lb.activities.some(a => a.name.startsWith(`${o.name}: `)), `${o.name}'s use follows its pick`);
assert.ok(lb.activities.filter(a => a.kind === "save").every(a => a.formula === "@spellDC" && Number(a.cost) === 1));
assert.deepEqual([lb.uses.max, lb.uses.per], [1, "encounter"], "one use an encounter, whichever country");
assert.match(src("data/actor-models.mjs"), /spellDC: this\.spellDC \?\? 0/);
assert.ok(feat("Hierophant").system.rules.some(r => r.key === "immune" && /condition:poisoned/.test(r.value)));

/* Barbarian kits */
const dl = kf("Ironhide (Barbarian)", "Dragon Line").optionChoice;
assert.deepEqual(dl.options.map(o => o.name), ["Fire", "Cold", "Lightning", "Poison", "Acid"]);
assert.ok(dl.options[1].rules.some(r => r.key === "resist" && r.value === "{9:cold 5}" && r.during === "Rage"));
assert.equal(kf("Ironhide (Barbarian)", "Dragon-kin Resilience").rules.length, 0, "no fire-only Resistance any more");
assert.match(src("documents.mjs"), /formula: ironhide \? "3\*@cl" : act\.formula/);
// A kit feature's option pick comes with it when granted (Reinforced Frame, Dragon Line).
assert.match(src("progression.mjs"), /optionChoice: \{ \.\.\.foundry\.utils\.deepClone\(f\.optionChoice\), value: \[\] \}/);

/* Review fixes */
assert.match(src("sheets.mjs"), /during: row\.querySelector\("\[data-r=during\]"\)/, "editing a rule keeps its gates");
assert.match(fs.readFileSync(new URL("../arneyan/templates/item/rules-editor.hbs", import.meta.url), "utf8"), /data-r="armour"/);
assert.equal(kf("War Barbarian (Barbarian)", "Armoured Fury").replaces, "Thick Hide");
assert.equal(kf("Wall Guard (Fighter)", "Hold the Line").replaces, "Combat Reflexes");
assert.equal(kf("Survivor (Monk)", "Hard to Kill").replaces, "Parrying Stance");
const Mi = await import("../arneyan/module/migrate.mjs");
const wb = { items: [
  { type: "class", id: "c1", name: "Barbarian", system: { levels: 3 } },
  { type: "kit", name: "War Barbarian (Barbarian)", system: { className: "Barbarian", features: [{ name: "Armoured Fury", level: 1, replaces: "Thick Hide" }, { name: "Great", level: 9, replaces: "Rage" }] } },
  { type: "ability", name: "Thick Hide", flags: { arneyan: { grantedBy: "c1" } } },
  { type: "ability", name: "Rage", flags: { arneyan: { grantedBy: "c1" } } }] };
assert.deepEqual(Mi.kitReplacedNames(wb), ["Thick Hide"], "only what the kit replaces at its level");
assert.match(src("riders.mjs"), /message\.updateSource\(\{ \[`flags\.\$\{SYS\}\.coat`\]: coat/, "the hit card keeps the coat");
assert.match(src("chat.mjs"), /already used\./, "Signature Style checked again when clicked");

console.log("books0221 ok");
