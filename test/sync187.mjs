// 0.10.187: HB 0.10.163 (R-S97): the Chain's Horned Devil servant hits as its M&T block does (Fork and tail 2d8+6 and
// 2d6+6, Hurl Flame 6d6); the Beast Shape table's Tyrannosaurus reads 2d12+7 and 1d8+7.
import assert from "node:assert/strict";
import fs from "node:fs";
import "./harness.mjs";
for (const k of ["Actor", "Item", "Combatant", "ChatMessage"]) globalThis[k] ??= class {};
globalThis.Hooks ??= { on() {}, once() {}, callAll() {} };
const S = await import("../arneyan/module/summons.mjs");
const { PACT_DATA } = await import("../arneyan/module/pact-data.mjs");
const devil = PACT_DATA.infernal.pool.flat().find(s => /Horned Devil/.test(s.name));
assert.match(devil.stats, /Fork \+14 \(2d8\+6\)/);
assert.match(devil.stats, /6d6 fire/);
const dir = new URL("../packs-src/monsters/", import.meta.url);
const mon = fs.readdirSync(dir).map(f => JSON.parse(fs.readFileSync(new URL(f, dir), "utf8"))).find(m => m.name === "Horned Devil");
const items = structuredClone(mon.items);
S.applyServantAttacks(items, devil.stats, { damage: true, orig: new Map(), attack: mon.system.attributes.attack });
const w = n => items.find(i => i.type === "weapon" && i.name.toLowerCase().startsWith(n));
assert.equal(w("fork").system.damage, "2d8+6");
assert.equal(w("tail").system.damage, "2d6+6");
assert.equal(items.find(i => i.name === "Hurl Flame")?.system.damage, "6d6");
const druid = JSON.parse(fs.readFileSync(new URL("../packs-src/classes/items_Druid_Shapeshifter__UTPKH2ZO8IwYqNuN.json", import.meta.url), "utf8"));
assert.match(druid.system.description, /Tyrannosaurus[\s\S]{0,200}2d12\+7[\s\S]{0,60}1d8\+7/);
console.log("sync187 ok");
