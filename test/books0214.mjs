// HB v0.10.114 and M&T v0.10.100 (R-S57 to R-S59): 23 more renamed spells, five spells merged into others, Phantom
// Steed and Mirage Arcane, Project Image without concentration, Bigby's Hand's four uses, and the durations that moved.
import assert from "node:assert/strict";
import fs from "node:fs";
import "./harness.mjs";
for (const k of ["Actor", "Item", "Combatant", "ChatMessage"]) globalThis[k] ??= class {};
const pack = dir => fs.readdirSync(new URL(`../packs-src/${dir}/`, import.meta.url)).filter(f => /^(items|actors)_/.test(f))
  .map(f => JSON.parse(fs.readFileSync(new URL(`../packs-src/${dir}/${f}`, import.meta.url), "utf8")));
const spells = pack("spells"), sp = n => spells.find(s => s.name === n);
const R = JSON.parse(fs.readFileSync(new URL("../build/data/spell_renames.json", import.meta.url), "utf8"));
const approved = JSON.parse(fs.readFileSync(new URL("../build/effects/approved.json", import.meta.url), "utf8"));
const { SPELL_ALIASES } = await import("../arneyan/module/spell-aliases.mjs");
const M = await import("../arneyan/module/migrate.mjs");
const T = await import("../arneyan/module/touch.mjs");
const S = await import("../arneyan/module/summons.mjs");
const C = await import("../arneyan/module/companions.mjs");

// The new renames: a few spot checks (books0210 walks the whole list).
for (const [now, was] of [["Find Familiar", "Summon Familiar"], ["Disguise Self", "Change Self"], ["Spare the Dying", "First Aid"],
  ["Mass Cure Wounds", "Healing Circle"], ["Bigby's Hand", "Bigby's Interposing Hand"], ["Remove Blindness/Deafness", "Remove Blindness or Deafness"]]) {
  assert.equal(R.renames[now], was, now);
  assert.equal(sp(now)?._id, R.ids[now], `${now} keeps ${was}'s id`);
  assert.equal(SPELL_ALIASES[was.toLowerCase()], now);
}

// Merged spells: gone from the compendium, their old names lead to the spell they joined, and a world copy is listed.
assert.deepEqual(Object.keys(R.merged).sort(), ["Bigby's Clenched Fist", "Bigby's Crushing Hand", "Detect Neutrality", "Obscuring Mist", "Wraithform"]);
for (const [was, into] of Object.entries(R.merged)) {
  assert.ok(!sp(was), `no ${was}`);
  assert.ok(sp(into), into);
  assert.equal(SPELL_ALIASES[was.toLowerCase()], into);
  const uuid = `Compendium.arneyan.spells.Item.${R.mergedIds[was]}`;
  assert.equal(M.GONE_0214.get(uuid), `${was} (now part of ${into})`);
  assert.ok(!approved[`spells/${R.mergedIds[was]}`], `${was}'s effect is gone with it`);
}
assert.equal(M.SPELLS_0214, "0.10.149");

// New spells.
assert.equal(sp("Phantom Steed").system.level, 3);
assert.equal(sp("Phantom Steed").system.ritual, true);
assert.equal(sp("Mirage Arcane").system.level, 7);
assert.equal(sp("Mirage Arcane").system.save, "will");
assert.equal(sp("Mirage Arcane").system.saveEffect, "Sees through the part it studied");

// "(no concentration)" is not concentration.
assert.equal(sp("Project Image").system.concentration, false);
assert.equal(sp("Doom Mark").system.concentration, true);

// Bigby's Hand: one spell, four uses; the fist's damage, the grasp's Restrained, concentration; world copies take it once.
const bh = sp("Bigby's Hand").system;
assert.equal(bh.concentration, true);
assert.equal(bh.save, "ref");
assert.equal(bh.damage, "(max(1, min(floor(@cl/2), 7)))d8");   // 7d8 at most from HB 0.10.146
assert.deepEqual(approved["spells/QVzdNF6DNXCpICzW"].applies[0].statuses, ["restrained"]);
assert.ok(S.ATTACKER_SPELLS.includes("Bigby's Hand"));
assert.ok(!S.ATTACKER_SPELLS.some(n => /Clenched|Crushing|Interposing/.test(n)));
const oldHand = { type: "spell", flags: {}, _stats: { compendiumSource: "Compendium.arneyan.spells.Item.QVzdNF6DNXCpICzW" }, system: { level: 5, concentration: false, range: "60ft", area: "" } };
const fill = M.spellFieldsFill(oldHand, { system: bh });
assert.equal(fill["system.concentration"], true);
assert.equal(fill["flags.arneyan.spells0214"], true);
assert.deepEqual(M.spellFieldsFill({ ...oldHand, flags: { arneyan: { spells0214: true } } }, { system: bh }), {}, "once");
assert.deepEqual(M.spellFieldsFill({ ...oldHand, flags: { arneyan: { keepCustom: true } } }, { system: bh }), {}, "Keep my edits");

// Fog Cloud (Obscuring Mist joined it) is placed at range; centred on you is the option.
assert.equal(sp("Fog Cloud").system.template.attached, false);

// Durations the books give: 1 round per level, 1 minute per level, 1 minute.
const rounds = n => approved[`spells/${sp(n)._id}`].applies.map(a => a.rounds);
assert.deepEqual([...new Set(rounds("Greater Invisibility"))], ["@cl"]);
for (const n of ["Enlarge/Reduce", "Friends", "Magic Weapon"]) assert.deepEqual([...new Set(rounds(n))], ["10*@cl"], n);
assert.deepEqual([...new Set(rounds("Prayer"))], ["10"]);

// Reversed names in the save lines; the spell attack's label.
assert.equal(sp("Mass Cure Wounds").system.saveEffect, "Half damage (Mass Cause Wounds only)");
assert.equal(T.touchLabel({ name: "Doom Mark" }), "Spell attack");

// The Wizard's familiar preset looks for the new name.
assert.equal(C.COMPANION_PRESETS.wizardFamiliar.spell, "Find Familiar");

// The world update names the copies: an actor's, a token's own (not those it inherits), the Items directory's.
const fogId = `Compendium.arneyan.spells.Item.${R.mergedIds["Obscuring Mist"]}`;
const copy = { _stats: { compendiumSource: fogId } };
const lines = M.goneCopies([{ name: "Mage", items: [copy] }],
  [{ name: "Mage", delta: { items: [] } }, { name: "Cultist", delta: { items: [copy] } }], [copy], M.GONE_0214);
assert.deepEqual(lines, ["Mage: Obscuring Mist (now part of Fog Cloud)", "Cultist (token): Obscuring Mist (now part of Fog Cloud)", "Items directory: Obscuring Mist (now part of Fog Cloud)"]);
assert.deepEqual(M.goneCopies([{ name: "Rogue", items: [{ _stats: { compendiumSource: "Compendium.arneyan.spells.Item.x" } }] }], [], [], M.GONE_0214), []);

// Copies kept under an old name still work.
assert.ok(T.isTouchAttack({ type: "spell", name: "Remove Blindness or Deafness" }));
assert.equal(T.touchLabel({ name: "Remove Blindness or Deafness" }), "Touch attack (cast reversed)");
assert.ok(S.ATTACKER_OLD_NAMES.includes("Bigby's Crushing Hand"));
assert.ok(C.presetsFor({ items: [{ type: "spell", name: "Summon Familiar" }] }).some(p => p.key === "wizardFamiliar"), "an old Summon Familiar copy still offers the familiar");
assert.ok(C.presetsFor({ items: [{ type: "spell", name: "Find Familiar" }] }).some(p => p.key === "wizardFamiliar"));

// Pregens carry the new names.
for (const f of ["broken_anvil_act1", "broken_anvil_act3", "jacobs_well", "jacobs_well_first"]) {
  const t = fs.readFileSync(new URL(`../build/pregens/${f}.json`, import.meta.url), "utf8");
  assert.ok(!/"First Aid"|First Aid \(cantrip\)|Healing Circle/.test(t), f);
}
console.log("OK books 0214");
