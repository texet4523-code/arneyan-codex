// HB v0.10.103, MT v0.10.95, KK v0.5.11 (R-S36 to R-S48): the conditions review, the C35 spells, the Swashbuckler and Archer
// rebuilt, and the Warlock's invocations, Shared Summons roles and Arrivals.
import assert from "node:assert/strict";
import fs from "node:fs";
import "./harness.mjs";
const { ARNEYAN } = await import("../arneyan/module/config.mjs");
const pack = name => {
  const dir = new URL(`../packs-src/${name}/`, import.meta.url);
  return fs.readdirSync(dir).filter(f => f.startsWith("items_") || f.startsWith("actors_")).map(f => JSON.parse(fs.readFileSync(new URL(f, dir), "utf8")));
};

/* Conditions: Shaken covers a check too, Weakened is Strength's, and six new ones. */
const C = ARNEYAN.conditions;
const keys = id => C[id].rules.map(r => `${r.key} ${r.value}`);
assert.ok(keys("shaken").includes("adv.attack -1") && keys("shaken").includes("adv.check -1"));
assert.deepEqual(keys("weakened"), ["adv.attack -1", "adv.check.str -1", "adv.save.fort -1"]);
assert.equal(C.weakened.rules[0].when, "with a Strength-based attack");
assert.deepEqual(keys("unbalanced"), ["adv.against 1", "adv.save.ref -1", "adv.check.dex -1"]);
assert.ok(keys("dazed").includes("no.reactions 1"));
assert.ok(keys("dazzled").includes("adv.attack.ranged -1"));
assert.ok(keys("addled").includes("adv.save.will -1") && ["int", "wis", "cha"].every(a => keys("addled").includes(`adv.check.${a} -1`)));
assert.ok(C.fascinated.text.includes("Rapt"));
assert.equal(C.bleeding.counter, "stack");
for (const id of ["unbalanced", "dazed", "dazzled", "addled", "fascinated", "bleeding"]) {
  assert.ok(fs.existsSync(new URL(`../arneyan/assets/conditions/${id}.svg`, import.meta.url)), `${id} has an icon`);
}
const K = await import("../arneyan/module/counters.mjs");
const bleeder = n => ({ effects: [{ id: "b", statuses: new Set(["bleeding"]), flags: { arneyan: { value: n } }, disabled: false }], statuses: new Set(["bleeding"]) });
globalThis.CONFIG ??= {};
const d2 = K.turnDamageFor(bleeder(2), "bleeding");
assert.equal(d2?.formula, "2d4", JSON.stringify(d2));
assert.equal(d2.label, "Bleeding 2");
const S = await import("../arneyan/module/solo.mjs");
assert.ok(S.CONTROL.includes("dazed") && S.CONTROL.includes("fascinated"), "a solo shakes off Dazed and Fascinated");
console.log("OK conditions");

/* The new spells: damage, saves and touch attacks the parser can't read alone. */
const spells = new Map(pack("spells").map(d => [d.name, d.system]));
const sp = n => { assert.ok(spells.has(n), n); return spells.get(n); };
assert.equal(sp("Flense").damage, "1d6 + min(@cl, 10)");
assert.equal(sp("Living Thunderbolt").damage, "4d12");
assert.equal(sp("Tear the Veil").damage, "6d12");
assert.equal(sp("Shadow Army").damage, "3d10 + 3d10");
assert.equal(sp("Stop Heart").save, "fort");
assert.match(sp("Stop Heart").saveEffect, /^Half damage/);
assert.equal(sp("Lightning Lasso").saveEffect, "Half damage and not held");
assert.match(sp("Steal Shadow").saveEffect, /^Negates the damage/, "no damage on a success");
for (const [n, s] of spells) if (s.save) assert.ok(s.saveEffect, `${n}: a save with no "On a save" line`);
const T = await import("../arneyan/module/touch.mjs");
assert.ok(T.TOUCH_ATTACK.has("Flense") && T.TOUCH_ATTACK.has("Doom Mark"));
// HB v0.10.104 (K353, R-S49): Stop Heart is a Fortitude save, no touch attack.
assert.ok(!T.TOUCH_ATTACK.has("Stop Heart") && !T.TOUCH_THEN_SAVE.has("Stop Heart"));
assert.equal(T.touchLabel({ name: "Doom Mark" }), "Spell attack");   // HB v0.10.114
console.log("OK spells");

/* Swashbuckler and Archer. */
const cf = pack("class-features");
const feat = (n, c) => { const d = cf.find(x => x.name === n && x.system.className === c); assert.ok(d, `${n} (${c})`); return d.system; };
assert.equal(feat("Bravado", "Swashbuckler").level, 3);
const brav = feat("Bravado", "Swashbuckler").activities[0];
assert.equal(brav.save, "will");
assert.match(brav.formula, /@abilities\.cha\.mod/, "the Class Save DC with Charisma");
assert.deepEqual(feat("Bravado", "Swashbuckler").applies.map(a => [a.name, a.statuses]), [["Bravado: Taunt", []], ["Bravado: Rattle", ["shaken"]]]);
assert.equal(feat("Panache", "Swashbuckler").uses.formula, "max(1, @cha.mod)");
assert.equal(feat("Panache", "Swashbuckler").uses.per, "encounter");
const fm = feat("Flourish Manoeuvres", "Swashbuckler").activities;
assert.deepEqual(fm.map(a => [a.name, a.minLevel]), [["Parry", 0], ["Riposte", 0], ["Acrobatic Escape", 6], ["Cut Off", 11]]);
assert.equal(fm[0].bonus, "@bth + @meleeMagic", "a Parry roll is d20 + BtH + Dexterity + the weapon's magic bonus (HB 0.10.110)");
assert.deepEqual([["Acrobatic Escape", 6], ["Disarming Strike", 4], ["Balestra", 7], ["Relentless Assault", 9], ["Master Duelist", 10]].map(([n]) => [n, feat(n, "Swashbuckler").level]),
  [["Acrobatic Escape", 6], ["Disarming Strike", 4], ["Balestra", 7], ["Relentless Assault", 9], ["Master Duelist", 10]]);
assert.deepEqual(feat("Relentless Assault", "Swashbuckler").activities.map(a => a.formula), ["1d6", "2d6"]);
assert.deepEqual(feat("Master Duelist", "Swashbuckler").applies.map(a => a.statuses[0]), ["frightened", "unbalanced", "shaken"]);
// 0.10.173 (C42): Opening Flourish is a button under the hit (riders.mjs), not a damage rule.
assert.equal(feat("Opening Flourish", "Swashbuckler").rules.length, 0);
assert.deepEqual(feat("Seeker", "Archer").optionChoice.options.map(o => o.rules[0].value), ["+max(0,@abilities.str.mod)", "+max(0,@abilities.int.mod)", "+max(0,@abilities.wis.mod)"]);
assert.equal(feat("Grouping", "Archer").level, 9);
assert.match(feat("Grouping", "Archer").rules[0].value, /one weapon damage die/);
assert.equal(feat("Pinning Shot", "Archer").level, 6);
assert.ok(feat("Arrow Repertoire", "Archer").activities.filter(a => a.kind === "save").every(a => a.save === "ref" || a.save === "will"), "save keys");
const kits = pack("kits");
const kitF = (k, n) => kits.find(x => x.name === k).system.features.find(f => f.name === n);
assert.ok(!(kitF("The Crimson Tide (Swashbuckler)", "Committed Blade").activities ?? []).length, "the old Relentless Assault button is gone");
const O = await import("../arneyan/module/outofturn.mjs");
const swash = { type: "character", uuid: "Actor.s", id: "s", items: [{ type: "class", name: "Swashbuckler", system: { levels: 11 } },
  { type: "ability", name: "Flourish Manoeuvres", system: { activities: [], uses: { max: 0 } }, availableActivities: [{ name: "Cut Off", cost: 0 }], usesCount: null }] };
const foe = mark => ({ effects: { contents: mark ? [{ name: mark, origin: "Actor.s.Item.b", disabled: false }] : [] } });
const cut = ev => O.optionsFor(swash, { on: "attack", self: false, feet: 30, ...ev }, O.TESTS).map(o => o.act?.name);
assert.deepEqual(cut({ attacker: foe("Bravado: Rattle") }), ["Cut Off"], "its Bravado failed: Cut Off");
assert.deepEqual(cut({ attacker: foe("") }), [], "no Bravado on it");
console.log("OK Swashbuckler and Archer");

/* Warlock. */
const inv = feat("Eldritch Invocations", "Warlock").optionChoice;
assert.equal(inv.max, "1:2, 2:3, 4:4, 6:5, 9:6, 12:7, 15:8");
for (const n of ["Cone", "Sigil", "Ricochet", "Halo", "Comet", "Beam", "Wall", "Venom", "Rot", "Sapping", "Thunderclap", "Gravity", "Puppeteer", "Beacon", "Mirror", "Siphon", "Blinding", "Unweaving", "Eldritch Mind", "Misty Escape", "Servant's Gate", "Feeding Bond", "Honed Servant"]) {
  assert.ok(inv.options.some(o => o.name === n), n);
}
assert.ok(inv.options.find(o => o.name === "Eldritch Mind").rules.some(r => r.key === "adv.concentration"));
const gifts = feat("Path, Patron and Pact", "Warlock");
assert.ok(gifts.optionChoice.options.find(o => o.name === "Hellfire Rebuke").text.includes("(1 Favour)"));
assert.ok(!gifts.activities.find(a => a.name === "Summer's Fury").text.includes("Once per round"));
assert.ok(!gifts.activities.find(a => a.name === "Hellfire Rebuke").text.includes("Once per round"));
assert.ok(feat("Pact Summons (Pact of the Chain)", "Warlock").activities.some(a => a.name === "Persistent Summon" && a.minLevel === 3));
assert.deepEqual(kits.find(k => k.name === "Pact of the Chain (Warlock)").system.features.map(f => f.name).filter(n => /Arrival/.test(n)), ["Arrival", "Greater Arrivals"]);
console.log("OK Warlock");

/* Doubling Up (the Codex): Resistances from two features add up to 15, senses reach 30ft further, a second Advantage is +2. */
const E = await import("../arneyan/module/effects.mjs");
assert.deepEqual(E.doubledResists([{ value: "fire 5", label: "Dwarf", feature: true }, { value: "fire 5", label: "Pact", feature: true }]), ["fire 10"]);
assert.deepEqual(E.doubledResists([{ value: "fire 10", label: "A", feature: true }, { value: "fire 10", label: "B", feature: true }]), ["fire 15"], "15 at most");
assert.deepEqual(E.doubledResists([{ value: "fire 5", label: "A", feature: true }, { value: "fire 5", label: "A", feature: true }]), ["fire 5"], "one feature counts once");
assert.deepEqual(E.doubledResists([{ value: "fire 5", label: "Ring", feature: false }, { value: "fire 5", label: "A", feature: true }]), ["fire 5"], "gear isn't a feature");
assert.deepEqual(E.doubledResists([{ value: "fire", label: "A", feature: true }, { value: "fire", label: "B", feature: true }]), ["fire"], "halving stays");
assert.deepEqual(E.doubledSenses([{ value: "Darkvision 60ft", label: "Ancestry", feature: true }, { value: "darkvision 60ft", label: "Ancestry", feature: true }]), ["Darkvision 60ft"], "the sheet's copy of the ancestry's vision");
assert.deepEqual(E.doubledSenses([{ value: "Darkvision 60ft", label: "Ancestry", feature: true }, { value: "darkvision 60ft", label: "Void-blooded", feature: true }]), ["Darkvision 90ft"]);
assert.deepEqual(E.doubledSenses([{ value: "Darkvision 60ft", label: "Ancestry", feature: true }, { value: "darkvision 60ft", label: "Darkvision", feature: false }]), ["Darkvision 60ft"], "a spell's sense doesn't add");
assert.deepEqual(E.doubledSenses([{ value: "Low-light vision", label: "Ancestry", feature: true }, { value: "low-light vision", label: "Kit", feature: true }]), ["Darkvision 30ft"]);
assert.deepEqual(E.doublingUpParts({ adv: ["A", "B"], feat: ["A", "B"], dis: [] }).map(p => p.value), [2]);
assert.deepEqual(E.doublingUpParts({ adv: ["A", "A"], feat: ["A", "A"], dis: [] }), [], "one source twice");
assert.deepEqual(E.doublingUpParts({ adv: ["A", "B"], feat: ["A", "B"], dis: ["C"] }), [], "cancelled");
assert.deepEqual(E.doublingUpParts({ adv: ["A", "Bless"], feat: ["A"], dis: [] }), [], "a spell isn't a feature");
assert.deepEqual(E.doubledResists([{ value: "cold", label: "Fire Shield", feature: false }, { value: "cold 5", label: "Goliath", feature: true }, { value: "cold 5", label: "Auril", feature: true }]), ["cold 10", "cold"], "the doubled total and the halving one are both kept (the damage takes the bigger)");
assert.deepEqual(E.doubledSenses([{ value: "Low-Light", label: "Ancestry", feature: true }, { value: "low-light", label: "Kit", feature: true }]), ["Darkvision 30ft"], "the ancestries' spelling");
const W = await import("../arneyan/module/summons.mjs");
globalThis.game.combats = Object.assign([], { contents: [], get: () => null });
const slainActor = f => ({ id: "w", getFlag: () => f });
assert.ok(W.pactSlainBlocks(slainActor(true)), "slain: until a long rest");
assert.ok(!W.pactSlainBlocks(slainActor("encounter:gone")), "a Chain servant: its fight is over");
console.log("OK Doubling Up");
