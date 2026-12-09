// 0.10.195: sticker-style condition icons, clearer pictures, and a world's own condition art (Kieran, 9 Dec).
import assert from "node:assert/strict";
import fs from "node:fs";
import "./harness.mjs";
for (const k of ["Actor", "Item", "Combatant", "ChatMessage"]) globalThis[k] ??= class {};
globalThis.Hooks ??= { on() {}, once() {}, callAll() {} };
const src = f => fs.readFileSync(new URL(`../arneyan/${f}`, import.meta.url), "utf8");
const C = await import("../arneyan/module/condart.mjs");
assert.deepEqual(C.pickArt(["art/conditions/Prone.webp", "art/conditions/burning.png", "art/conditions/notes.txt", "art/conditions/prone.png", "art/conditions/On%20Fire.webp"], ["prone", "burning", "stunned"]),
  { prone: "art/conditions/Prone.webp", burning: "art/conditions/burning.png" }, "named after the condition, case ignored, first wins, other files ignored");
assert.equal(C.conditionImg("stunned"), "systems/arneyan/assets/conditions/stunned.svg", "the system's own without art");
assert.match(src("module/arneyan.mjs"), /registerConditionArt\(\)/);
for (const f of ["chat", "combat", "counters", "effects", "panel", "sheets", "party", "solo"]) assert.doesNotMatch(src(`module/${f}.mjs`), /assets\/conditions\//, `${f} uses conditionImg`);
const { ARNEYAN } = await import("../arneyan/module/config.mjs");
assert.equal(ARNEYAN.conditions.prone.icon, "falling");
assert.equal(ARNEYAN.conditions.deafened.icon, "sound-off");
assert.match(src("assets/conditions/prone.svg"), /paint-order="stroke"/, "sticker style");
console.log("sync195 ok");
