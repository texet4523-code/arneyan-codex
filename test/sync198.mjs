// 0.10.198: R-F80 batch A (death reminders, Luck for several, Delay, conditions from text, Post to chat).
import assert from "node:assert/strict";
import fs from "node:fs";
import "./harness.mjs";
for (const k of ["Actor", "Item", "Combatant", "ChatMessage"]) globalThis[k] ??= class {};
globalThis.Hooks ??= { on() {}, once() {}, callAll() {} };
const Q = await import("../arneyan/module/gmqol.mjs");

// 1. On-death traits: its own death only.
const yes = [
  ["Death Burst", "When it drops to 0 HP it explodes"],
  ["Herd", "When it dies, every shambler within 60ft falls where it stands."],
  ["Rejuvenation", "If destroyed, it re-forms in 1d10 days beside its phylactery."],
  ["Relentless", "Once per day, when it drops to 0 HP, it drops to 1 HP instead."],
  ["Water Bound", "It is Invisible while fully submerged. Reduced to 0 HP, it collapses into water."],
  ["Regeneration", "Regains 10 HP each round. When it dies (as a song ends), it turns to mist."],
  ["Reborn", "If it dies anywhere but its home plane, it re-forms there."],
  ["Relentless", "Once per day, when damage would reduce it to 0 HP, it drops to 1 HP instead."],
  ["Relentless", "Once per day, when damage would drop it to 0 HP or below, it drops to 1 HP instead."],
  ["Reassemble", "Once per day, when reduced to 0 HP, it rebuilds with 20 HP after 1 round."],
  ["Phylactery", "Destroyed while the phylactery survives, it returns in 1d10 days."],
  ["Discorporation", "Slain outside the Hells, her body dissolves."],
  ["Unending", "Even reduced to 0 HP it does not truly die; it rises again."],
  ["Writhing Mass", "A gas spore that is reduced to 0 HP while a devil is watching rises again."],
  ["Explode", "When the gas spore dies, creatures within 20ft make a <a>@Check[fort|dc:8]{Fortitude save DC 8}</a>."]
];
for (const [n, t] of yes) assert.ok(Q.onDeathText(n, t, "Gas Spore"), n);
const no = [
  ["Blood Frenzy", "Once per round, out of turn, when a creature within 30ft drops to 0 HP, every ravager moves."],
  ["Engine of Pain", "A duergar is bound inside it; the engine stops when it dies."],
  ["Maddening Feast", "When a creature dies within 30ft, she may eat."],
  ["Tree Bound", "She must stay near her tree, and if her tree dies, so does she."],
  ["Slaying Arrow", "A creature hit makes a save or dies."],
  ["Bound", "Follows orders. If the amulet is destroyed, it goes berserk."],
  ["Polymorph", "It takes the form's stat block.When the form drops to 0 HP it returns to its own form."],
  ["Writhing", "A lemure that is reduced to 0 HP rises again."],
  ["Spiritual Weapon", "A spectral weapon. AC 15, 10 HP; destroyed by dispel."],
  ["Bite", "Melee 1d6 piercing."]
];
for (const [n, t] of no) assert.ok(!Q.onDeathText(n, t, "Shield Guardian"), n);
assert.deepEqual(Q.deathTraits({ items: [{ name: "Bite", system: { description: { value: "x" } } }, { name: "Death Throes", system: { description: { value: "boom" } } }] }).map(i => i.name), ["Death Throes"]);

// 4. Luck picks: the selected ticked.
assert.deepEqual(Q.luckPicks([{ id: "a", name: "A", system: { luck: { value: 3 } } }, { id: "b", name: "B", system: { luck: { value: 20 } } }], ["b"]),
  [{ id: "a", name: "A", luck: 3, checked: false }, { id: "b", name: "B", luck: 20, checked: true }]);

// 9. Act now: straight after the current one.
const turns = [{ id: "x", initiative: 18 }, { id: "d", initiative: 15 }, { id: "c", initiative: 12 }, { id: "n", initiative: 8 }];
assert.equal(Q.actNowInitiative(turns, "c", "d"), 10, "between the current and the next");
assert.equal(Q.actNowInitiative(turns, "n", "d"), 7.99, "last: after it");
assert.equal(Q.actNowInitiative([{ id: "c", initiative: 12 }, { id: "n", initiative: 12 }, { id: "d", initiative: 5 }], "c", "d"), 11.99, "a tie: after the current");
assert.equal(Q.actNowInitiative(turns, "zz", "d"), null);
assert.ok(!Q.canDelay({ started: false }), "not before the fight starts");
const cur = { id: "c", isOwner: true, flags: {} };
assert.ok(Q.canDelay({ started: true, combatant: cur }, cur, { isGM: false }), "the owner on its turn");
assert.ok(!Q.canDelay({ started: true, combatant: cur }, { id: "d", isOwner: true, flags: {} }, { isGM: true }), "only the current one");
assert.ok(!Q.canDelay({ started: true, combatant: { ...cur, flags: { arneyan: { delayed: true } } } }, undefined, { isGM: true }), "not twice");

// 10. Hover-card terms to condition ids.
const conds = { prone: { name: "Prone" }, poisoned: { name: "Poisoned / Sickened" }, dead: { name: "Dead" } };
assert.equal(Q.conditionIdFor("Prone", conds), "prone");
assert.equal(Q.conditionIdFor("Poisoned / Sickened", conds), "poisoned");
assert.equal(Q.conditionIdFor("Dead", conds), null, "not Dead");
assert.equal(Q.conditionIdFor("Advantage", conds), null);
const H = await import("../arneyan/module/hovercard.mjs");
assert.match(H.termCard("Prone", "prone"), /arn-hc-apply" data-condition="prone"/);
assert.doesNotMatch(H.termCard("Prone"), /arn-hc-apply/);

// Wiring.
const read = f => fs.readFileSync(new URL(`../arneyan/module/${f}`, import.meta.url), "utf8");
assert.ok(read("fallen.mjs").indexOf("deathReminder(actor)") < read("fallen.mjs").indexOf("setTimeout(r, 1500)"), "the reminder before a removed token goes");
assert.match(read("chat.mjs"), /event\.ctrlKey \|\| event\.metaKey \? selectedThenTargeted\(\)/);
assert.match(read("gmtools.mjs"), /"arnLuck"/);
assert.match(read("gmqol.mjs"), /getItemContextOptions[\s\S]*getJournalEntryContextOptions/);
console.log("sync198 ok");
// 0.10.199: the combat dock gets the same buttons; Post to chat speaks as the user.
{
  const g = fs.readFileSync(new URL("../arneyan/module/gmqol.mjs", import.meta.url), "utf8");
  assert.match(g, /CONFIG\.combatTrackerDock\?\.CombatantPortrait\?\.prototype/);
  assert.match(g, /Hooks\.once\("setup", patchDock\)/);
  assert.match(g, /doc\.toChat\("", \{ speaker: \{ alias: game\.user\.name \} \}\)/);
  const d = fs.readFileSync(new URL("../arneyan/module/documents.mjs", import.meta.url), "utf8");
  assert.match(d, /speaker: speaker \?\? ChatMessage\.getSpeaker\(\{ actor: this\.actor \}\)/);
  console.log("sync199 ok");
}
