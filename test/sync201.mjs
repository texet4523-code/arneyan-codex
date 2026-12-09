// 0.10.201: R-F80 second batch (unknown monsters, hidden as the fight starts, the GM's odds).
import assert from "node:assert/strict";
import fs from "node:fs";
import "./harness.mjs";
for (const k of ["Actor", "Item", "Combatant", "ChatMessage"]) globalThis[k] ??= class {};
globalThis.Hooks ??= { on() {}, once() {}, callAll() {} };
globalThis.CONST ??= {};
CONST.TOKEN_DISPOSITIONS ??= { FRIENDLY: 1, NEUTRAL: 0, HOSTILE: -1 };
const Q = await import("../arneyan/module/gmqol.mjs");
const src = f => fs.readFileSync(new URL(`../arneyan/module/${f}`, import.meta.url), "utf8");

// 2. Unknown monsters
assert.equal(Q.mystifiedName("Undead"), "Unknown undead");
assert.equal(Q.mystifiedName("Humanoid (goblinoid)"), "Unknown humanoid");
assert.equal(Q.mystifiedName(""), "Unknown creature");
const tok = (actor, disposition = -1, flags = {}) => ({ actor, disposition, flags });
assert.ok(Q.shouldMystify(tok({ type: "npc", hasPlayerOwner: false, flags: {} })));
assert.ok(!Q.shouldMystify(tok({ type: "npc", hasPlayerOwner: false, flags: {} }, 1)), "a friendly one (a summon) stays named");
assert.ok(!Q.shouldMystify(tok({ type: "npc", hasPlayerOwner: false, flags: {} }, 0)), "a neutral one (townsfolk) stays named");
const goblin = { type: "npc", hasPlayerOwner: false, flags: {} };
const known = { id: "a", actorId: "g", flags: {}, actor: goblin };
assert.ok(!Q.shouldMystify({ id: "b", actorId: "g", actor: goblin, disposition: -1, flags: {} }, { tokens: [known] }), "a goblin is known here already");
assert.ok(!Q.shouldMystify(tok({ type: "character", hasPlayerOwner: true, flags: {} })));
assert.ok(!Q.shouldMystify(tok({ type: "npc", hasPlayerOwner: false, flags: { arneyan: { companion: {} } } })));
assert.ok(!Q.shouldMystify(tok({ type: "npc", hasPlayerOwner: false, flags: {} }, -1, { arneyan: { trueName: "Goblin" } })), "once only");
assert.match(src("gmtools.mjs"), /"arnReveal"/);
assert.match(src("arneyan.mjs"), /trueNameOf\(this\.document\)/);

const unk = (actorId, name) => ({ actorId, name, flags: { arneyan: { trueName: "x" } } });
assert.equal(Q.kindLabel("Unknown humanoid", "g", []), "Unknown humanoid");
assert.equal(Q.kindLabel("Unknown humanoid", "g", [unk("g", "Unknown humanoid (1)")]), "Unknown humanoid", "same creature: same name");
assert.equal(Q.kindLabel("Unknown humanoid", "o", [unk("g", "Unknown humanoid (1)")]), "Unknown humanoid B", "another humanoid: B");
assert.equal(Q.kindLabel("Unknown humanoid", "k", [unk("g", "Unknown humanoid"), unk("o", "Unknown humanoid B (2)")]), "Unknown humanoid C");
assert.equal(Q.kindLabel("Unknown humanoid", "o", [unk("g", "Unknown humanoid"), unk("o", "Unknown humanoid B")]), "Unknown humanoid B");

// 7. The odds
assert.equal(Q.chanceOf(5, 15), 0.55);
assert.equal(Q.chanceOf(0, 30), 0.05, "a natural 20 always");
assert.equal(Q.chanceOf(30, 10), 0.95, "a natural 1 never");
assert.equal(Math.round(Q.chanceOf(5, 15, 1) * 1000), 798);
assert.equal(Math.round(Q.chanceOf(5, 15, -1) * 1000), 303);
assert.equal(Q.neededOn(5, 15), 10);
assert.equal(Q.neededOn(20, 15), 2);
const npc = { type: "npc", system: { saveList: [{ key: "ref", parts: [{ value: 3 }, { value: 1 }] }], mods: { adv: () => ({ values: [-1] }) } } };
globalThis.game.settings ??= {}; const gs = globalThis.game.settings.get; globalThis.game.settings.get = (s, k) => (k === "advMode" ? "auto" : gs?.call(globalThis.game.settings, s, k));
assert.deepEqual(Q.saveOdds(npc, "ref"), { bonus: 4, mode: -1 });
const npc2 = { type: "npc", system: { saveList: [{ key: "ref", parts: [{ value: 2 }] }], mods: { adv: () => ({ values: [1, 1, -1] }), has: () => false } } };
assert.equal(Q.saveOdds(npc2, "ref").mode, 0, "Advantage and Disadvantage cancel, however many");
assert.ok(Q.saveOdds({ type: "npc", system: { saveList: [{ key: "ref", parts: [] }], mods: { has: k => k === "fail.save.ref" } } }, "ref").fail, "Paralysed: no Reflex save");
assert.equal(Q.saveOdds(npc, "will"), null);
assert.match(src("rolls.mjs"), /advMode: mode/);
assert.match(src("gmqol.mjs"), /was && sd === -was \? 0 : sd/, "a second die added afterwards counts");
const N = await import("../arneyan/module/names.mjs");
assert.equal(N.shownName({ name: "Goblin", token: { name: "Unknown humanoid" } }), "Unknown humanoid");
assert.equal(N.shownName({ name: "Goblin", getActiveTokens: () => [{ document: { name: "Goblin (2)" } }] }), "Goblin (2)");
assert.equal(N.shownName({ name: "Goblin" }), "Goblin");
assert.match(src("documents.mjs"), /\$\{shownName\(this\)\} takes \$\{rolledDmg\}/);
assert.match(src("tokens.mjs"), /flags\.\$\{SYS\}\.trueName`\]: name/);

// 5. Hidden as the fight starts
const S = await import("../arneyan/module/stealth.mjs");
assert.equal(typeof S.hiddenAtStart, "function");
assert.match(src("stealth.mjs"), /Hooks\.on\("combatStart"/);
assert.deepEqual(S.hiddenAtStart([{ actor: { flags: {}, effects: [], statuses: new Set() } }], []), [], "nobody hiding: no card");
// 0.10.202 (found on TAC): tokens placed together count each other; a reveal renames the combatants too.
assert.match(src("gmqol.mjs"), /pendingUnknown\.filter\(p => p\.scene === sid\)/);
assert.match(src("gmqol.mjs"), /updateEmbeddedDocuments\("Combatant", upd\)/);
// 0.10.203 (found on TAC): the real names are read before the reveal's update takes the flag away.
{ const g = src("gmqol.mjs"); assert.ok(g.indexOf("const real = new Map(all.map") < g.indexOf('updateEmbeddedDocuments("Token", all.map')); }
console.log("sync201 ok");
