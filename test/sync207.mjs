// 0.10.207: R-S113 and R-S114 (HB 0.10.179 and 0.10.180, M&T 0.10.111): reverses fit the class, spell damage per level,
// the Grappled condition, the Sculptor's Pact spells named in full, Detect Alignment Divine.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import "./harness.mjs";
const root = new URL("..", import.meta.url).pathname;
const dir = path.join(root, "packs-src", "spells");
const by = Object.fromEntries(fs.readdirSync(dir).map(f => JSON.parse(fs.readFileSync(path.join(dir, f)))).filter(d => d.type === "spell").map(d => [d.name, d.system]));

// Spell damage, 1d6 per level to a cap.
assert.deepEqual(["Ice Storm", "Shout", "Blight", "Circle of Death"].map(n => by[n].damage),
  ["(min(@cl, 12))d6", "(min(@cl, 10))d6", "(min(@cl, 10))d6", "(min(@cl, 12))d6"]);
assert.equal(by["Detect Alignment"].school, "Divine");
// The book names the Sculptor's spells in full now; the build's short-name match isn't needed but stays harmless.
const pact = fs.readFileSync(path.join(root, "arneyan/module/pact-data.mjs"), "utf8");
assert.ok(pact.includes(`"Halvard's Wall of Force"`) && pact.includes(`"Orrin's Disintegrate"`));

// Reverses a class can't cast.
const T = await import("../arneyan/module/touch.mjs");
const spell = (name, className) => ({ type: "spell", name, system: { className } });
assert.ok(T.reverseBarred(spell("Cure Light Wounds", "Bard")));
assert.ok(T.reverseBarred(spell("Cure Serious Wounds", "Paladin")));
assert.ok(!T.reverseBarred(spell("Cure Light Wounds", "Cleric")));
assert.ok(!T.reverseBarred(spell("Cure Critical Wounds", "Bard")), "only Light and Serious are named");
for (const n of ["Bless Water", "Remove Curse", "Restoration"]) {
  assert.ok(T.reverseBarred(spell(n, "Paladin")), n);
  assert.ok(!T.reverseBarred(spell(n, "Cleric")), n);
}
assert.equal(T.touchLabel(spell("Cure Light Wounds", "Paladin")), "Touch attack: an undead");
assert.equal(T.touchLabel(spell("Cure Light Wounds", "Cleric")), "Touch attack: an undead, or cast reversed");
assert.equal(T.isTouchAttack(spell("Remove Curse", "Paladin")), false, "no touch attack for a reverse it can't cast");
assert.equal(T.isTouchAttack(spell("Remove Curse", "Witch")), true);

// Grappled counts as Restrained, and keeps its own somatic note.
const { ARNEYAN } = await import("../arneyan/module/config.mjs");
assert.deepEqual(ARNEYAN.conditions.grappled.also, ["restrained"]);
const E = await import("../arneyan/module/effects.mjs");
const actor = { effects: [{ statuses: new Set(["grappled"]) }] };
assert.ok(E.statusesOf(actor).has("restrained") && E.statusesOf(actor).has("grappled"));
assert.ok(!E.statusesOf(actor, { also: false }).has("restrained"));
const src = f => fs.readFileSync(path.join(root, "arneyan/module", f), "utf8");
assert.match(src("combat.mjs"), /statuses: \["grappled"\]/, "a won grapple puts Grappled on");
// Immune to Restrained covers Grappled; any Grappled caster gets the somatic warning; "Cast as" in any case.
const fom = { system: { mods: { traits: { immune: ["condition:restrained"] } } } };
assert.ok(E.immuneTo(fom, "grappled") && !E.immuneTo({ system: { mods: { traits: { immune: [] } } } }, "grappled"));
assert.match(src("documents.mjs"), /statusesOf\(actor, \{ also: false \}\)\.has\("grappled"\)/);
assert.ok(T.reverseBarred(spell("Remove Curse", "paladin")));
const ghost = JSON.parse(fs.readFileSync(path.join(root, "packs-src/monsters", fs.readdirSync(path.join(root, "packs-src/monsters")).find(f => f.startsWith("actors_Ghost_Dragon_Young_")))));
assert.ok(JSON.stringify(ghost.system).includes("grappled"), "the Ghost Dragon can't be Grappled");
console.log("sync207 ok");
