// 0.10.197: a dead monster leaves the combat (Kieran, 9 Dec).
import assert from "node:assert/strict";
import fs from "node:fs";
import "./harness.mjs";
for (const k of ["Actor", "Item", "Combatant", "ChatMessage"]) globalThis[k] ??= class {};
globalThis.Hooks ??= { on() {}, once() {}, callAll() {} };
const F = await import("../arneyan/module/fallen.mjs");
const c1 = { id: "c1", combatants: [{ id: "a", tokenId: "t1" }, { id: "b", tokenId: "t2" }, { id: "c", tokenId: "t1" }] };
const c2 = { id: "c2", combatants: [{ id: "d", tokenId: "t9" }] };
assert.deepEqual(F.deadCombatants([c1, c2], ["t1"]).map(e => [e.combat.id, e.ids]), [["c1", ["a", "c"]]], "only its entries, only combats it is in");
assert.deepEqual(F.deadCombatants([c1, c2], []), []);
const src = fs.readFileSync(new URL("../arneyan/module/fallen.mjs", import.meta.url), "utf8");
assert.match(src, /"deadCombatants"[\s\S]*default: "remove"/, "removed by default");
assert.ok(src.indexOf('deleteEmbeddedDocuments("Combatant"') < src.indexOf('mode === "remove") await t.delete()'), "out of combat before a removed token goes");
console.log("sync197 ok");
