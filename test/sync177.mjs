// 0.10.177: HB 0.10.143 to 0.10.153, M&T 0.10.106 to 0.10.108 (R-S80 on): the Spellblade rework, named Extra Attacks,
// spell growth caps, scrolls at the lowest caster level, Chain tiers, Prototype Surge, Pathfinder art for dragons.
import assert from "node:assert/strict";
import fs from "node:fs";
import "./harness.mjs";
for (const k of ["Actor", "Item", "Combatant", "ChatMessage"]) globalThis[k] ??= class {};
globalThis.Hooks ??= { on() {}, once() {}, callAll() {} };

const src = f => fs.readFileSync(new URL(`../arneyan/module/${f}`, import.meta.url), "utf8");
const pack = dir => fs.readdirSync(new URL(`../packs-src/${dir}/`, import.meta.url)).filter(f => /^items_|^actors_/.test(f))
  .map(f => JSON.parse(fs.readFileSync(new URL(`../packs-src/${dir}/${f}`, import.meta.url), "utf8"))).filter(d => d.system);
const activities = JSON.parse(fs.readFileSync(new URL("../build/data/activities.json", import.meta.url), "utf8"));
const features = pack("class-features");
const feat = n => features.find(f => f.name === n);

/* Growth stops (HB 0.10.146): power to caster level 4 + 2 x spell level; cantrips and features untouched. */
const D = await import("../arneyan/module/documents.mjs");
assert.equal(D.growthCap(12, 1), 6);
assert.equal(D.growthCap(5, 1), 5);
assert.equal(D.growthCap(20, 3), 10);
assert.equal(D.growthCap(20, 8), 20);
assert.equal(D.growthCap(20, 9), 20);
assert.equal(D.growthCap(17, 0), 17, "cantrips grow by their own steps");
assert.match(src("documents.mjs"), /data\.cl = growthCap\(c\?\.classLevel/);
assert.match(src("gear.mjs"), /4 \+ 2 \* lvl0/);

/* Scrolls (HB 0.10.150): the lowest caster level that can cast it. */
const G = await import("../arneyan/module/gear.mjs");
assert.equal(G.scrollCasterLevel(3), 5, "a Fireball scroll casts at 5th: 5d6");
assert.equal(G.scrollCasterLevel(1), 1);
assert.equal(G.scrollCasterLevel(0), 1);
assert.match(src("gear.mjs"), /const cl = scrollCasterLevel\(lvl\);/);

/* Chain tiers 3/6/9/15 (HB 0.10.144); Call the Rabble unchanged (7th, 11th). */
const S = await import("../arneyan/module/summons.mjs");
assert.deepEqual(S.PACT_TIERS.map(t => t.level), [3, 6, 9, 15]);
assert.deepEqual([6, 7, 11].map(S.rabbleCount), [2, 3, 4]);

/* Artificer: Overclock costs 1 from 15th (Prototype Surge, HB 0.10.149). */
const A = await import("../arneyan/module/artificer.mjs");
assert.equal(A.overclockCost(14), 2);
assert.equal(A.overclockCost(15), 1);
assert.equal(activities["Prototype Surge|Artificer"].uses.per, "encounter");
assert.ok(feat("Prototype Surge"));

/* The Spellblade writes its slots like the Wizard (HB 0.10.145), with one Open Slot. */
const W = await import("../arneyan/module/wizard.mjs");
const sb = { type: "class", name: "Spellblade", system: { levels: 12 } };
assert.ok(W.isWizard(sb) && W.isWizard({ type: "class", name: "Wizard" }) && !W.isWizard({ type: "class", name: "Sorcerer" }));
assert.equal(W.openCount({ items: [] }, sb), 2, "Open Slots with no feature needed: two at 12th (HB 0.10.159)");
assert.equal(W.openCount({ items: [] }, { type: "class", name: "Wizard", system: { levels: 12 } }), 0, "a Wizard without Open Slots");
for (const [f, re] of [["documents.mjs", /wizard\|spellblade/], ["sheets.mjs", /wizard\|spellblade/]]) assert.match(src(f), re);
assert.match(src("documents.mjs"), /Warded Self: \$\{selfOnly/);

/* Named Extra Attacks keep their ids; Blade Style takes War Magic's. */
const ids = JSON.parse(fs.readFileSync(new URL("../build/data/feature_ids.json", import.meta.url), "utf8")).features;
assert.deepEqual(ids["Spellblade|Blade Style"], ["hqB8ZkPxk79nkJGu"]);
assert.deepEqual(ids["Bard|Cutting Verse"], ["1EXUcbGsNsp8hgFQ"]);
assert.equal(feat("Steel and Spell")._id, "IlnhFgJFRPISlsAf");
assert.equal(feat("Righteous Blow")._id, "2TigRpnh59PKb8Z0");
assert.ok(!feat("War Magic") && !features.some(f => f.name === "Extra Attack" && /Spellblade|Bard|Paladin/.test(f.system?.className ?? "")));
for (const k of ["Cutting Verse|Bard", "Righteous Blow|Paladin", "Divine Blow (Battle Priest only)|Cleric", "Steel and Spell|Spellblade"]) {
  const a = activities[k].activities;
  assert.equal(a[0].disadvantage, "extra", k);
  assert.ok(!a[1].disadvantage, `${k}: the button for when its condition applies`);
}
assert.equal(activities["Spell Surge|Spellblade"].uses, undefined);
assert.equal(activities["Blade Ascendant|Spellblade"].uses.per, "day");
const M = await import("../arneyan/module/migrate.mjs");
assert.equal(M.CLASS_REWORK, "0.10.180");
assert.deepEqual(M.RENAMED_FEATURES["Compendium.arneyan.class-features.Item.hqB8ZkPxk79nkJGu"], ["War Magic", "Blade Style"]);
assert.deepEqual(M.RENAMED_FEATURES["Compendium.arneyan.class-features.Item.RdF8p3K5XMvVVQOp"], ["Extra Attack (Battle Priest only)", "Divine Blow (Battle Priest only)"]);

/* Spellstrike: held on a miss; Arcane Cascade covers an ally (Warding Strike folded in); Driving Strike; Ironclad. */
const r = src("riders.mjs");
assert.match(r, /the spell stays held on your blade/);
assert.doesNotMatch(r, /aren't lost until the end of your next turn/);
assert.doesNotMatch(r, /Warding Strike"/);
assert.match(r, /Arcane Cascade \(ally\)/);
assert.match(r, /Driving Strike/);
assert.match(r, /Ironclad/);
assert.equal(feat("Arcane Cascade").system.applies[1].target, "target");
assert.ok(pack("kits").some(k => k.name === "Ironclad (Spellblade)"));

/* Pathfinder token art: imperial wyrmlings use their young art; Linnorms by age. */
const ART = await import("../arneyan/module/art.mjs");
assert.ok(ART.nameKeys("Sea Dragon, Wyrmling").includes(ART.artKey("Young Sea Dragon")));
assert.ok(ART.nameKeys("Linnorm, Adult").includes(ART.artKey("Crag Linnorm")));
assert.ok(ART.nameKeys("Linnorm, Ancient").includes(ART.artKey("Tor Linnorm")));

/* Review fixes: Attuned Edge's old dice gone, First Cut's 9th step, Bladesong; effect power capped; Warded Self doubles. */
assert.doesNotMatch(r, /attuned = !!feature/);
assert.match(r, /or it can't see you/);
assert.match(r, /Bladesong/);
const E = src("effects.mjs");
assert.match(E, /const pcl = lvl >= 1 \? Math\.min/);
assert.match(E, /\* \(Number\(factor\) \|\| 1\)/);
assert.match(src("documents.mjs"), /_applySelf\(cl, \{ factor: warded \? 2 : 1 \}\)/);
const appr = JSON.parse(fs.readFileSync(new URL("../build/effects/approved.json", import.meta.url), "utf8"));
assert.equal(appr["spells/fO0tkrelJMpMCTAh"].applies[0].rules[0].value, "min(11,5+@cl)", "Armour of Agathys: 11 at most");
assert.equal(appr["spells/w1q43lsWVCiOgl2M"].applies[0].rules[2].value, "1d8 + min(@cl, 8)", "Aid: +8 at most");
assert.equal(activities["Twinned Strike|Spellblade"].uses.formula, "1:1, 20:99");
/* Class-only spells: the Spellblade's edges and the Wizard's rituals. */
const spells = pack("spells");
for (const n of ["Pinning Edge", "Riven Edge", "Spellsunder", "Thunderous Verdict"]) assert.deepEqual(spells.find(s => s.name === n)?.system.classes, ["Spellblade"], n);
for (const n of ["Warding Circle", "Prepared Ground", "Siege Sigil", "Ward of the Last Word"]) assert.equal(spells.find(s => s.name === n)?.system.ritual, true, n);
assert.equal(G.scrollOutsideNote({ system: { level: 3, save: "will" } }, 5, 15), "");

/* Second check: Warded Self on Touch effects (and Haste), the duration's full caster level, Siege Sigil's cost. */
const EF = await import("../arneyan/module/effects.mjs");
const me = { id: "me" }, ally = { id: "ally" };
const sbSpell = (name, range) => ({ type: "spell", name, actor: me, caster: { name: "Spellblade" }, system: { range, template: {} } });
assert.equal(EF.wardedFactor(sbSpell("Stoneskin", "Touch"), [me]), 2);
assert.equal(EF.wardedFactor(sbSpell("Stoneskin", "Touch"), [ally]), 1);
assert.equal(EF.wardedFactor(sbSpell("Haste", "Range 30ft"), [me]), 2);
assert.equal(EF.wardedFactor({ ...sbSpell("Stoneskin", "Touch"), caster: { name: "Wizard" } }, [me]), 1);
assert.match(src("effects.mjs"), /durCl: cl/);
assert.match(src("worldtime.mjs"), /durCl \?\? data\?\.flags/);
assert.match(src("chat.mjs"), /factor: Math\.clamp\(Number\(msg\.factor\)/);
assert.equal(spells.find(s => s.name === "Siege Sigil").system.costly, true);

console.log("sync177: ok");
