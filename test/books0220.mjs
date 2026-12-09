// QoL review Batch C (Kieran 6 Dec): the Artificer's kits with Ingenuity Points, the Spellblade's Spellstrike follow-ups
// and kit riders, the Knight's Favour, doublings, Paths and Expert in Arms, and mounted play.
import assert from "node:assert/strict";
import fs from "node:fs";
import "./harness.mjs";
for (const k of ["Actor", "Item", "Combatant", "ChatMessage"]) globalThis[k] ??= class {};
globalThis.Hooks ??= { on() {}, once() {}, callAll() {} };

const src = f => fs.readFileSync(new URL(`../arneyan/module/${f}`, import.meta.url), "utf8");
const pack = dir => fs.readdirSync(new URL(`../packs-src/${dir}/`, import.meta.url)).filter(f => /^items_/.test(f))
  .map(f => JSON.parse(fs.readFileSync(new URL(`../packs-src/${dir}/${f}`, import.meta.url), "utf8"))).filter(d => d.system);
const kit = n => pack("kits").find(k => k.name === n);
const kf = (k, n) => kit(k).system.features.find(f => f.name === n);
const activities = JSON.parse(fs.readFileSync(new URL("../build/data/activities.json", import.meta.url), "utf8"));

/* Artificer */
const A = await import("../arneyan/module/artificer.mjs");
assert.equal(A.makeCost("Infuser"), 1);
assert.equal(A.makeCost("Infuser", { layered: true }), 2, "Layered Infusion: double");
assert.equal(A.makeCost("Infuser", { layered: true, reflexive: true }), 3, "Reflexive Infusion: +1");
assert.equal(A.makeCost("Gadgeteer", { rapid: true }), 2, "Rapid Deployment: +1");
assert.equal(A.makeCost("Alchemist", { damaging: true }), 2, "a damaging formula: 2");
assert.equal(A.makeCost("Alchemist", { damaging: true, efficient: true }), 1, "Efficient Brewing: 1 less");
assert.equal(A.makeCost("Alchemist", { efficient: true }), 1, "minimum 1");
assert.equal(A.makeCost("Alchemist", { damaging: true, combat: true }), 4, "Combat Alchemy: double");
assert.equal(A.makeCost("Armourer"), 1, "turning a suit mod on for the day");
assert.equal(A.makeCost("Infuser", { free: true }), 0, "Master Artisan");
assert.equal(A.useDice(A.FORMULAS["Fire Bomb"], 4), "2d6");
assert.equal(A.useDice(A.FORMULAS["Fire Bomb"], 10), "4d6", "+1d6 per five levels");
assert.equal(A.useDice(A.FORMULAS["Fire Bomb"], 10, { volatile: true }), "5d6", "Volatile Mastery: one more die");
assert.equal(A.useDice(A.FORMULAS["Caustic Flask"], 10, { volatile: true }), "2d6");
assert.equal(A.useDice(A.GADGETS["Shock Glove"], 20), "1d6", "a gadget's dice don't scale");
assert.equal(A.overclock("2d6"), "{2d6, 2d6}kh", "Overclock: twice, keep the higher");
// Every known option in the kits has its effect written (no custom left over).
const lists = { "Infuser (Artificer)": A.INFUSIONS, "Gadgeteer (Artificer)": A.GADGETS, "Alchemist (Artificer)": A.FORMULAS, "Armourer (Artificer)": A.SUIT_MODS };
for (const [k, list] of Object.entries(lists)) {
  const html = kit(k).system.description;
  const at = html.search(/<h3>[^<]*Known/i);
  const rest = html.slice(at + 4);
  const known = rest.slice(0, rest.search(/<h[34]>/) >= 0 ? rest.search(/<h[34]>/) : undefined);
  const names = [...known.matchAll(/<li><strong>([^<]+)<\/strong>/g)].map(m => m[1].replace(/\s*\(.*$/, "").replace(/:\s*$/, "").trim());
  for (const n of names) assert.ok(list[n], `${k}: ${n} has its effect`);
  assert.equal(names.length, Object.keys(list).length, `${k}: every option, no extras`);
}
// An infusion on a weapon: extra damage, counts as magic, and comes off cleanly.
const sword = { id: "w1", type: "weapon", system: { traits: "finesse", magic: 0, rules: [], bonusDamage: [] }, flags: {} };
const upd = A.infusionChanges(sword, "Flametongue", A.INFUSIONS.Flametongue, "infusion", "e1");
assert.deepEqual(upd["system.bonusDamage"], [{ formula: "1d6", type: "fire", when: "", mode: false }]);
assert.equal(upd["system.traits"], "finesse, magical", "an infused weapon counts as magic");
const after = { ...sword, system: { ...sword.system, bonusDamage: upd["system.bonusDamage"], traits: upd["system.traits"], rules: sword.system.rules }, flags: { arneyan: { infusions: upd["flags.arneyan.infusions"] } } };
const off = A.infusionRemoval(after, "e1");
assert.deepEqual(off["system.bonusDamage"], []);
assert.equal(off["system.traits"], "finesse");
assert.deepEqual(off["flags.arneyan.infusions"], []);
// Scoped to the weapon itself; AC and save bonuses don't add to the item's own +N.
const reach = A.infusionChanges(sword, "Reach Extended", A.INFUSIONS["Reach Extended"], "infusion", "e2");
assert.equal(reach["system.rules"][0].weapon, "item:w1");
const plate = { id: "a1", type: "armour", system: { category: "heavy", magic: 1, rules: [] }, flags: {} };
assert.equal(A.infusionChanges(plate, "Guardian Plating", A.INFUSIONS["Guardian Plating"], "infusion", "e3")["system.rules"][0].value, "1", "+2 against a +1 suit: the higher counts");
const E = await import("../arneyan/module/effects.mjs");
assert.ok(E.weaponMatches({ weapon: "item:w1" }, { type: "weapon", id: "w1", name: "Sword" }) && !E.weaponMatches({ weapon: "item:w1" }, { type: "weapon", id: "w2", name: "Sword" }), "a rule for one weapon");
assert.equal(activities["Master Artisan|Artificer"].uses.per, "encounter");
assert.equal(activities["Rapid Deployment|Gadgeteer (Artificer)"].uses.per, "encounter");
assert.ok(kf("Armourer (Artificer)", "Reinforced Frame").optionChoice.options.length === 5 && kf("Armourer (Artificer)", "Reinforced Frame").rules.some(r => r.key === "ac"));
assert.equal(kf("Construct Engineer (Artificer)", "Reinforced Plating").optionChoice.options.length, 5);
const C = await import("../arneyan/module/companions.mjs");
const eng = { items: [{ type: "class", name: "Artificer", system: { levels: 5 } }, { name: "Reinforced Plating", system: { optionChoice: { value: ["Fire"] } } }], system: {} };
assert.equal(C.companionStats("construct", eng, {}, {})["system.details.resistances"], "fire 5");
assert.match(src("documents.mjs"), /The Walking Fortress/);
assert.match(src("ledgers.mjs"), /workUse/);

/* Spellblade */
const R = await import("../arneyan/module/riders.mjs");
assert.equal(R.cantripFormula("2d4", { attuned: true }), "2d4r1", "Attuned Edge: reroll 1s");
assert.equal(R.cantripFormula("2d4", { attuned: true, sixes: true }), "2d6r1", "9th: d6s");
assert.equal(R.cantripFormula("2d4", { extra: 1 }), "3d4", "First Cut: one more die");
assert.equal(activities["Spell Surge|Spellblade"].uses, undefined, "every levelled cast from HB 0.10.144");
assert.equal(activities["Twinned Strike|Spellblade"].uses.per, "encounter");
assert.equal(pack("class-features").find(f => f.name === "Arcane Cascade").system.applies[1].name, "Arcane Cascade (ally)");
assert.match(src("riders.mjs"), /afterSpellstrike/);
assert.match(src("documents.mjs"), /battleCasterCascade/);

/* Knight */
assert.equal(R.doubledDice("1d8"), "2d8");
assert.equal(R.doubledDice("2d6+1d4"), "4d6+2d4");
const auras = pack("class-features").find(f => f.name === "Expert in Arms").system.auras;
assert.deepEqual([auras[0].radius, auras[0].who, auras[0].rules.map(r => r.key)], [30, "allies", ["adv.contest", "adv.resist.grapple", "adv.resist.trip", "adv.resist.disarm"]]);
assert.match(src("combat.mjs"), /\["adv\.resist", `adv\.resist\.\$\{kind\}`\]/, "resisting reads adv.resist");
const wall = kf("Path: Castellan (Knight)", "Shield of the Wall");
// HB v0.10.166 (R-S100): the Ward gives temporary HP equal to the Knight level, from a button on the turn card.
assert.ok(wall.activities.some(a => a.name === "Ward" && a.kind === "temp" && a.formula === "@cl"));
const Q = await import("../arneyan/module/qol.mjs");
assert.ok(Q.TURN_START.some(t => t.item === "Shield of the Wall" && t.act === "Ward"));
assert.ok(kf("Path: Champion (Knight)", "Tourney Blade").rules.some(r => r.key === "attack"));
assert.match(src("documents.mjs"), /in its place/, "a Path's stronger Command effect beside the Command's own");

/* Mounted play */
const M = await import("../arneyan/module/mounted.mjs");
const feats = names => names.map(name => ({ type: "ability", name, system: { description: `<p>${name} text.</p>` } }));
const knight = { items: feats(["Horsemanship (Dexterity)", "Saddle-Born", "Mounted Champion"]) };
const rr = M.riderRules(knight);
assert.ok(!rr.some(r => r.key === "adv.attack.first.melee") && rr.some(r => r.key === "note.attack" && /both hit the same creature/.test(r.value)), "HB v0.10.166: both hit, Prone; no Advantage from the saddle");
assert.ok(rr.some(r => r.value.startsWith("Saddle-Born:")));
const mr = M.mountRules(knight, { ac: 3, saves: { fort: 2, ref: 0, will: 4 } });
assert.ok(mr.some(r => r.key === "ac" && r.value === "3") && mr.some(r => r.key === "save.will" && r.value === "4") && !mr.some(r => r.key === "save.ref"), "Mounted Champion: the rider's AC and saves when better");
assert.ok(mr.some(r => r.key === "adv.save" && /fear/.test(r.when)));
assert.ok(M.mountRules({ items: feats(["Mounted Combatant"]) }).some(r => r.key === "immune" && r.value === "condition:frightened"));
const gap = M.championGap({ acTotal: 18, system: { saveList: [{ key: "fort", total: 6 }, { key: "ref", total: 3 }, { key: "will", total: 7 }] } },
  { acTotal: 15, effects: [{ flags: { arneyan: { mounted: "Ridden", rules: [{ key: "ac", value: "2", label: "Mounted Champion (the rider's AC)" }] } } }], system: { saveList: [{ key: "fort", total: 5 }, { key: "ref", total: 4 }, { key: "will", total: 2 }] } });
assert.deepEqual(gap, { ac: 5, saves: { fort: 1, ref: 0, will: 5 } }, "the mount's own AC, without what Mounted Champion already adds");
assert.deepEqual(M.seat({ x: 100, y: 100, width: 2, height: 2 }, { width: 1, height: 1 }, 100), { x: 150, y: 150 });
const O = await import("../arneyan/module/outofturn.mjs");
assert.ok(O.PROMPTS.some(p => p.item === "Mounted Combatant" && p.need === "myMount"));
assert.match(src("arneyan.mjs"), /registerMounted\(\)/);
assert.match(src("arneyan.mjs"), /registerArtificer\(\)/);
// Review fixes: Deadweight stays a reminder on its own weapon; a Layered Infusion's two properties come off together and
// "magical" only with the last; the Path variant's name keeps its own brackets.
const dw = A.infusionChanges(sword, "Deadweight", A.INFUSIONS.Deadweight, "infusion", "e9");
// HB v0.10.170: a damage-die note on that weapon's cards (no Advantage).
assert.deepEqual([dw["system.rules"][0].key, dw["system.rules"][0].weapon], ["note.damage", "item:w1"]);
const one = A.infusionChanges(sword, "Flametongue", A.INFUSIONS.Flametongue, "infusion", "L");
const mid = { ...sword, system: { ...sword.system, bonusDamage: one["system.bonusDamage"], traits: one["system.traits"] }, flags: { arneyan: { infusions: one["flags.arneyan.infusions"] } } };
const two = A.infusionChanges(mid, "Bloodhound's Edge", A.INFUSIONS["Bloodhound's Edge"], "infusion", "L");
assert.equal(two["system.traits"], undefined, "already magical: not added twice");
const both = { ...mid, system: { ...mid.system, rules: two["system.rules"] }, flags: { arneyan: { infusions: two["flags.arneyan.infusions"] } } };
const gone = A.infusionRemoval(both, "L");
assert.deepEqual([gone["system.bonusDamage"].length, gone["system.rules"].length, gone["system.traits"], gone["flags.arneyan.infusions"].length], [0, 0, "finesse", 0]);
assert.match(src("documents.mjs"), /\/ \\\(\[\^\(\)\]\+\\\)\$\//, "only the last bracket is stripped");
assert.match(src("mounted.mjs"), /world\.clearMount/);
// The item remembers that an infusion made it magical: Layered (e1) then Shockgrip (e2), each crossed off in turn.
let w = { ...sword, flags: {} };
const apply = (u) => { w = { ...w, system: { ...w.system, ...(u["system.bonusDamage"] ? { bonusDamage: u["system.bonusDamage"] } : {}), ...(u["system.traits"] !== undefined ? { traits: u["system.traits"] } : {}), ...(u["system.rules"] ? { rules: u["system.rules"] } : {}) },
  flags: { arneyan: { ...w.flags.arneyan, ...(u["flags.arneyan.infusions"] ? { infusions: u["flags.arneyan.infusions"] } : {}), ...(u["flags.arneyan.infusionMagic"] !== undefined ? { infusionMagic: u["flags.arneyan.infusionMagic"] } : {}) } } }; };
apply(A.infusionChanges(w, "Flametongue", A.INFUSIONS.Flametongue, "infusion", "e1"));
apply(A.infusionChanges(w, "Frostbrand", A.INFUSIONS.Frostbrand, "infusion", "e1"));
apply(A.infusionChanges(w, "Shockgrip", A.INFUSIONS.Shockgrip, "infusion", "e2"));
apply(A.infusionRemoval(w, "e1"));
assert.equal(w.system.traits, "finesse, magical", "still infused: still magic");
apply(A.infusionRemoval(w, "e2"));
assert.equal(w.system.traits, "finesse", "the last one off: not magic any more");
console.log("books0220 ok");
