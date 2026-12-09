// 0.10.185: M&T 0.10.109 (R-S95): the Damage targets step up (32 at Levels 11 to 16, 38 at 17 to 20); M&T 0.10.110
// (R-S96): 22 monsters at Levels 11 to 16 hit harder.
import assert from "node:assert/strict";
import fs from "node:fs";
const dir = new URL("../packs-src/monsters/", import.meta.url);
const mons = fs.readdirSync(dir).filter(f => /^actors_/.test(f)).map(f => JSON.parse(fs.readFileSync(new URL(f, dir), "utf8")));
const mon = n => mons.find(m => m.name === n);
const dmg = (n, w) => mon(n).items.find(i => i.type === "weapon" && i.name.toLowerCase().startsWith(w)).system.damage;

// A solo run as a normal creature: its attacks stop at the Damage target for its Level.
const caps = new Map();
for (const m of mons) {
  const c = /Damage target for its Level in a round \((\d+)\)/.exec(JSON.stringify(m));
  if (c) caps.set(m.system.level, Number(c[1]));
}
for (const [L, v] of caps) {
  if (L >= 11 && L <= 16) assert.equal(v, 32, `Level ${L}`);
  if (L >= 17 && L <= 20) assert.equal(v, 38, `Level ${L}`);
  if (L <= 10) assert.ok(v <= 27, `Level ${L} unchanged`);
}
assert.ok([...caps.keys()].some(L => L >= 11 && L <= 16) && [...caps.keys()].some(L => L >= 17 && L <= 20), "both new steps seen");

// The retuned blocks (a sample).
assert.equal(dmg("Blue Dragon, Young", "bite"), "2d8+6");
assert.equal(dmg("Blue Dragon, Young", "claw"), "1d6+6");
assert.equal(dmg("Tyrannosaurus", "bite"), "2d12+7");
assert.equal(dmg("Death Knight", "greatsword"), "2d8+5");
assert.equal(dmg("Marid", "trident"), "2d8+6");
console.log("sync185 ok");

// World copies: an attack still at its old damage takes the new; a GM's own stays; the solo cap text follows.
import "./harness.mjs";
for (const k of ["Actor", "Item", "Combatant", "ChatMessage"]) globalThis[k] ??= class {};
globalThis.Hooks ??= { on() {}, once() {}, callAll() {} };
const M = await import("../arneyan/module/migrate.mjs");
assert.equal(M.DAMAGE_0185, "0.10.185");
const src = mon("Blue Dragon, Young");
const world = { system: { level: src.system.level, details: { description: "" } }, items: [
  { _id: "b", name: "Bite", type: "weapon", system: { damage: "2d8+1" } },
  { _id: "c", name: "Claw ×2", type: "weapon", system: { damage: "1d6+3" } }] };
assert.deepEqual(M.damageRetune(world, src), { items: [{ _id: "b", "system.damage": "2d8+6" }], update: {} });
const devil = mon("Horned Devil"), flame = devil.items.find(i => i.name === "Hurl Flame");
const oldText = flame.system.description.split("6d6").join("4d6");
const r = M.damageRetune({ system: { level: devil.system.level, details: { description: "" } }, items: [{ _id: "h", name: "Hurl Flame", type: "ability", system: { damage: "4d6", description: oldText } }] }, devil);
assert.deepEqual(r.items, [{ _id: "h", "system.damage": "6d6", "system.description": flame.system.description }]);
const mine = M.damageRetune({ system: { level: devil.system.level, details: { description: "" } }, items: [{ _id: "h", name: "Hurl Flame", type: "ability", system: { damage: "4d6", description: "My own words, 4d6 of hellfire." } }] }, devil);
assert.equal(mine.items[0]["system.description"], "My own words, 6d6 of hellfire.", "a GM's wording stays; only the dice change");
assert.equal(M.damageRetune({ system: { level: devil.system.level, details: { description: "" } }, items: [{ _id: "h", name: "Hurl Flame", type: "ability", flags: { arneyan: { keepCustom: true } }, system: { damage: "4d6" } }] }, devil), null, "Keep my edits");
const solo = mons.find(m => /Damage target for its Level in a round \(32\)/.test(m.system.details.description));
const was = solo.system.details.description.replace("in a round (32)", "in a round (27)");
assert.deepEqual(M.damageRetune({ system: { level: solo.system.level, details: { description: was } }, items: [] }, solo).update,
  { "system.details.description": solo.system.details.description });
assert.equal(M.damageRetune({ system: { level: 3, details: { description: "" } }, items: [] }, mon("Balor")), null);
assert.equal(M.damageRetune({ system: { level: solo.system.level, details: { description: solo.system.details.description.replace("in a round (32)", "in a round (30)") } }, items: [] }, solo), null, "a GM's own cap stays");
// Levels 21 to 24 and Keeps & Kingdoms' creatures follow the table too.
const all = [...mons, ...fs.readdirSync(new URL("../packs-src/kk-monsters/", import.meta.url)).filter(f => /^actors_/.test(f)).map(f => JSON.parse(fs.readFileSync(new URL(`../packs-src/kk-monsters/${f}`, import.meta.url), "utf8")))];
const want = { 21: 39, 22: 40, 23: 40, 24: 41 };
for (const m of all) { const c = /Damage target for its Level in a round \((\d+)\)/.exec(JSON.stringify(m)); const L = m.system.level; if (c && want[L]) assert.equal(Number(c[1]), want[L], `${m.name} at ${L}`); if (c && L >= 11 && L <= 16) assert.equal(Number(c[1]), 32, m.name); }
console.log("sync185 migration ok");
