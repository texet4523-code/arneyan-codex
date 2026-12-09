// 0.10.192: token effects through Token Magic FX (Kieran, 9 Dec).
import assert from "node:assert/strict";
import fs from "node:fs";
import "./harness.mjs";
const src = f => fs.readFileSync(new URL(`../arneyan/${f}`, import.meta.url), "utf8");
const F = await import("../arneyan/module/tokenfx.mjs");
assert.match(src("module/arneyan.mjs"), /registerTokenFx\(\)/, "registered");
for (const k of ["burning", "invisible", "raging", "concentrating", "frightened", "petrified", "poisoned"]) assert.ok(F.TOKEN_FX[k]?.length, k);
const actor = (statuses, items = []) => ({ statuses: new Set(statuses), items, effects: statuses.map(s => ({ statuses: new Set([s]), disabled: false })) });
const rage = { type: "ability", name: "Rage", system: { toggle: true, active: true } };
assert.deepEqual([...F.wantedFx(actor(["burning", "prone", "terrified"]))].sort(), ["burning", "frightened"], "Terrified trembles as Frightened; Prone has no effect");
assert.deepEqual([...F.wantedFx(actor([], [rage]))], ["raging"]);
assert.deepEqual([...F.wantedFx(actor([], [{ ...rage, system: { toggle: true, active: false } }]))], [], "Rage switched off");
assert.deepEqual(F.fxDiff(new Set(["burning", "poisoned"]), new Set(["poisoned", "raging"])), { add: ["burning"], remove: ["raging"] });
assert.deepEqual(F.fxDiff(new Set(["burning"]), new Set(["poisoned"]), false), { add: [], remove: ["poisoned"] }, "setting off clears ours");
// The last condition removed: the effects say none, even while core's actor.statuses still has it.
assert.deepEqual([...F.wantedFx({ statuses: new Set(["burning"]), items: [], effects: [] })], [], "read from the effects, not a stale actor.statuses");
// 0.10.196: Dead greys the token, and only that.
assert.deepEqual([...F.wantedFx(actor(["dead", "burning"], [rage]))], ["dead"], "a corpse shows only Dead");
assert.ok(F.TOKEN_FX.dead?.[0]?.saturation === 0);
console.log("sync192 ok");
