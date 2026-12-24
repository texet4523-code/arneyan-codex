// 0.10.214: R-S124 (HB 0.10.193, K463): Ritual Scholar covers Ritual spells of a level the Wizard can cast.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import "./harness.mjs";
const root = new URL("..", import.meta.url).pathname;
const pack = p => fs.readdirSync(path.join(root, "packs-src", p)).filter(f => f.endsWith(".json")).map(f => JSON.parse(fs.readFileSync(path.join(root, "packs-src", p, f))));
const W = await import("../arneyan/module/wizard.mjs");
const M = await import("../arneyan/module/migrate.mjs");
const { OLD_WORDS } = await import("../arneyan/module/old-words.mjs");

// A 6th-level Wizard has slots to 3rd level: a copied Wish waits, and it can be picked at 17th.
const at = n => Object.fromEntries(Array.from({ length: n }, (_, i) => [i + 1, 1]));
const sp = (name, level, ritual = true) => ({ id: name, name, system: { level, ritual } });
const book = [sp("Detect Magic", 0), sp("Rope Trick", 2), sp("Tiny Hut", 3), sp("Wish", 9), sp("Fireball", 3, false)];
assert.deepEqual(W.scholarRituals(book, at(3)).map(s => s.name), ["Rope Trick", "Tiny Hut"]);
assert.deepEqual(W.scholarRituals(book, at(9)).map(s => s.name), ["Rope Trick", "Tiny Hut", "Wish"]);
assert.ok(W.castable(at(3), 3)); assert.ok(!W.castable(at(3), 9)); assert.ok(!W.castable({}, 1));

// The cast itself: Wish in a 6th-level Wizard's book isn't offered as a ritual; Rope Trick, not written either, is.
{
  const asked = [], warned = [];
  const oldWait = foundry.applications.api.DialogV2.wait, oldWarn = globalThis.ui?.notifications;
  foundry.applications.api.DialogV2.wait = async o => { asked.push(o.window.title); return "ritual"; };
  globalThis.ui = { ...(globalThis.ui ?? {}), notifications: { warn: t => warned.push(t), info() {}, error() {} } };
  const cls = { id: "c", type: "class", name: "Wizard", system: { levels: 6, slotsUsed: [] }, flags: { arneyan: { written: { levels: { 1: [], 2: [], 3: [] }, school: [] } } }, getFlag(s, k) { return this.flags[s]?.[k]; } };
  const scholar = { id: "f", type: "ability", name: "Ritual Scholar", system: {}, flags: {} };
  const items = Object.assign([cls, scholar, ...book.map(b => ({ ...b, type: "spell", flags: {} }))], { get: id => items.find(i => i.id === id) });
  const slots = Array.from({ length: 10 }, (_, i) => ({ total: i >= 1 && i <= 3 ? 1 : 0 }));
  const actor = { name: "Test", items, system: { casters: [{ id: "c", name: "Wizard", slots }] } };
  const cast = n => W.castWritten(actor, cls, items.find(i => i.name === n));
  const rope = await cast("Rope Trick");
  assert.ok(rope.ok && rope.noSlot); assert.equal(asked.length, 1);
  assert.deepEqual(await cast("Wish"), { ok: false }); assert.equal(asked.length, 1, "Wish isn't offered at 6th"); assert.equal(warned.length, 1);
  slots.forEach((s, i) => { if (i) s.total = 1; });
  assert.ok((await cast("Wish")).ok); assert.equal(asked.length, 2, "offered once it can cast 9th-level spells");
  foundry.applications.api.DialogV2.wait = oldWait; if (oldWarn) globalThis.ui.notifications = oldWarn;
}

// The words, and what an untouched copy is known by.
const rs = pack("class-features").find(f => f.name === "Ritual Scholar"), blank = pack("equipment").find(e => e.name === "Spellbook, blank");
assert.match(rs.system.description, /of a level you can cast as a ritual/);
assert.match(blank.system.description, /Holds every spell you copy into it/);
for (const u of [`Compendium.arneyan.class-features.Item.${rs._id}`, `Compendium.arneyan.equipment.Item.${blank._id}`]) assert.ok(OLD_WORDS[u]?.length, u);
// Untouched copies take the new words: Ritual Scholar, the blank spellbook, and the Vacuous Grimoire that passes for one.
{
  const grim = pack("equipment").find(e => e.name === "Vacuous Grimoire"), pages = "<p>100 pages. A spell takes pages equal to its level, and a cantrip takes 1.</p>";
  const all = { [`Compendium.arneyan.equipment.Item.${blank._id}`]: blank, [`Compendium.arneyan.equipment.Item.${grim._id}`]: grim };
  const copy = (d, more) => ({ id: d._id, type: d.type, name: d.name, flags: {}, system: { ...JSON.parse(JSON.stringify(d.system)), ...more }, _stats: { compendiumSource: `Compendium.arneyan.equipment.Item.${d._id}` } });
  const bag = [copy(blank, { description: pages }), copy(grim, { unidentifiedDescription: pages })];
  const { updates } = await M.bookWords(bag, async u => all[u] ?? null);
  assert.deepEqual(updates.map(u => u._id), [blank._id, grim._id]);
  assert.equal(updates[0]["system.description"], updates[1]["system.unidentifiedDescription"], "the fake still reads as the real one");
  assert.ok(!("system.description" in updates[1]), "its true text is unchanged");
}
assert.ok(M.newerThan(M.BOOK_WORDS, "0.10.213"));
// No editor's note shows in a journal.
for (const j of fs.readdirSync(path.join(root, "packs-src", "rules"))) assert.ok(!fs.readFileSync(path.join(root, "packs-src", "rules", j), "utf8").includes("&lt;!--"), j);
console.log("sync214 ok");
