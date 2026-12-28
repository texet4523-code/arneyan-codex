// 0.10.222: the Sheet & Card Standard's sweep, the last groups (R-F67: items, spells, monsters and summons), and the
// Wizard kits of HB 0.10.201 and 0.10.202 (R-S128).
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import "./harness.mjs";
for (const k of ["Actor", "Item", "Combatant", "ChatMessage"]) globalThis[k] ??= class {};
globalThis.Hooks ??= { on() {}, once() {}, callAll() {} };
const root = new URL("..", import.meta.url).pathname;
const src = f => fs.readFileSync(path.join(root, "arneyan", f), "utf8");
const kits = fs.readdirSync(path.join(root, "packs-src/kits")).map(f => JSON.parse(fs.readFileSync(path.join(root, "packs-src/kits", f), "utf8")));
const U = await import("../arneyan/module/usecard.mjs");
const W = await import("../arneyan/module/wizard.mjs");
const K = await import("../arneyan/module/wizardkits.mjs");
const S = await import("../arneyan/module/summons.mjs");
const { resourceStrip } = await import("../arneyan/module/sheets.mjs");

/* The cost line. */
assert.equal(U.slotCost(2, 1), "Cost: 1 2nd-level slot (1 left)");
assert.equal(U.stackCost("Potion of Flying", 2), "Cost: 1 Potion of Flying (2 left)");
assert.equal(U.stackCost("Potion of Flying", 0), "Cost: 1 Potion of Flying (the last one)");
assert.equal(U.stackCost("Arrows", 19), "Cost: 1 Arrow (19 left)");
assert.equal(U.stackCost("Sling Stones", 3), "Cost: 1 Sling Stone (3 left)");
assert.equal(U.stackCost("Potion of Stoneskin", 1), "Cost: 1 Potion of Stoneskin (1 left)");
assert.equal(U.chargeCost(2, { value: 7, max: 7 }), "Cost: 2 charges (5 of 7 left)");
assert.equal(U.chargeCost(1, { value: 0, max: 0 }), "No cost");

/* Undo: a slot, coins, Luck given. */
const cls = { type: "class", system: { slotsUsed: [0, 2, 0, 0, 0, 0, 0, 0, 0, 0] }, flags: {} };
assert.deepEqual(U.undoChange({ t: "slot", level: 1 }, cls), { update: { "system.slotsUsed": [0, 1, 0, 0, 0, 0, 0, 0, 0, 0] }, line: "1 1st-level slot back" });
assert.equal(U.undoChange({ t: "slot", level: 2 }, cls), null, "a rest gave it back already");
assert.equal(U.undoChange({ t: "slot", level: 12 }, cls), null);
assert.deepEqual(U.undoChange({ t: "slot", level: 3 }, { type: "npc", system: { spellcasting: { used: [0, 0, 0, 1] } }, flags: {} }).update["system.spellcasting.used"].slice(0, 4), [0, 0, 0, 0]);
assert.deepEqual(U.undoChange({ t: "coins", key: "sp", n: 300 }, { system: { currency: { sp: 5 } } }).update, { "system.currency.sp": 305 });
assert.equal(U.undoChange({ t: "coins", key: "xp", n: 300 }, { system: { currency: {} } }), null);
assert.deepEqual(U.undoChange({ t: "luck", n: -1 }, { system: { luck: { value: 9 } } }), { update: { "system.luck.value": 8 }, line: "1 Luck taken off again" });

/* A Wizard's written slot: cast, then Undo puts the spell back in it; an open slot is open again. */
{
  const items = [];
  const wiz = { id: "c", uuid: "C", type: "class", name: "Wizard", system: { levels: 5, slotsUsed: [] }, flags: { arneyan: { written: { levels: { 1: [{ spell: "s", used: false, open: false, at: 0 }, { spell: "", used: false, open: true, at: 0 }] }, school: [] } } },
    async update(d) { for (const [k, v] of Object.entries(d)) { const p = k.split("."); let o = this; for (const x of p.slice(0, -1)) o = o[x] ??= {}; o[p.at(-1)] = structuredClone(v); } return this; } };
  const book = { id: "s", name: "Sleep", type: "spell", system: { level: 1 }, flags: {} }, other = { id: "o", name: "Shield", type: "spell", system: { level: 1 }, flags: {} };
  items.push(wiz, book, other); items.get = id => items.find(i => i.id === id);
  const actor = { name: "Test", items, system: { casters: [{ id: "c", name: "Wizard", slots: Array.from({ length: 10 }, (_, i) => ({ total: i === 1 ? 2 : 0 })) }] } };
  const before = structuredClone(wiz.flags.arneyan.written);
  const cast = await W.castWritten(actor, wiz, book);
  assert.equal(cast.cost, "Cost: 1 1st-level slot (1 left)"); assert.equal(cast.note, "", "a plain cast needs no second line");
  assert.equal(wiz.system.slotsUsed[1], 1);
  const back = U.undoChange(cast.entry, wiz);
  assert.deepEqual(back.update[`flags.arneyan.written`], before); assert.equal(back.update["system.slotsUsed"][1], 0);
  await wiz.update(back.update);
  assert.equal(U.undoChange(cast.entry, wiz), null, "once");
  // An open slot filled as it is cast, then taken back: open and empty.
  const open = await W.castWritten(actor, wiz, other);
  assert.match(open.note, /^Open Slots: written into/); assert.equal(wiz.flags.arneyan.written.levels[1][1].spell, "o");
  await wiz.update(U.undoChange(open.entry, wiz).update);
  assert.deepEqual(wiz.flags.arneyan.written, before);
  // The Lorehunter's: an empty slot spent on a spell that isn't in the book.
  assert.deepEqual(W.openSlots(actor, wiz), [1]);
  const page = await W.spendOpen(actor, wiz, 1);
  assert.equal(page.left, 1); assert.equal(wiz.system.slotsUsed[1], 1); assert.deepEqual(W.openSlots(actor, wiz), []);
  assert.equal(await W.spendOpen(actor, wiz, 1), null, "none left");
  await wiz.update(U.undoChange(page.entry, wiz).update);
  assert.deepEqual(wiz.flags.arneyan.written, before);
  // One more empty slot for a Lorehunter: two, three from 10th.
  items.push({ type: "ability", name: "Open Slots", system: {} });
  assert.equal(W.openCount(actor, wiz), 1);
  items.push({ type: "ability", name: "Straight from the Page", system: {} });
  assert.equal(W.openCount(actor, wiz), 2); wiz.system.levels = 10; assert.equal(W.openCount(actor, wiz), 3);
}

/* The stack and the charges back, and what it made gone (the whole Undo). */
{
  const docs = {}, posted = [], me = { id: "me", isGM: true };
  globalThis.fromUuid = async u => docs[u] ?? null;
  globalThis.game = { ...(globalThis.game ?? {}), user: me, users: { activeGM: me }, messages: { contents: [], get: () => null } };
  ChatMessage.create = async d => { posted.push(d); return d; }; ChatMessage.getSpeaker = () => ({}); ChatMessage.getSpeakerActor = () => null;
  const held = [];
  held.get = id => held.find(i => i._id === id);
  const actor = docs.A = { documentName: "Actor", name: "Ada", isOwner: true, items: held, testUserPermission: () => true, async createEmbeddedDocuments(t, d, o) { assert.ok(o.keepId); held.push(...d); return d; } };
  const card = spent => { const m = { id: `m${Math.random()}`, author: me, speaker: {}, content: "", flags: { arneyan: { spent } }, canUserModify: () => true, async setFlag(s, k, v) { this.flags[s][k] = v; }, async update() {} }; return m; };
  const potion = { _id: "p", name: "Healing Potion (Regular)", type: "equipment", system: { quantity: 1 } };
  assert.equal(await U.undoUse(card([{ t: "qty", uuid: "A", item: potion, n: 1 }])), true);
  assert.equal(held.get("p").system.quantity, 1, "the last one is made again");
  const wand = { _id: "w", name: "Wand", system: { charges: { value: 1, max: 5 } }, async update(d) { this.system.charges.value = d["system.charges.value"]; } };
  held.push(wand);
  await U.undoUse(card([{ t: "charges", uuid: "A", item: { _id: "w", name: "Wand", system: { charges: { value: 3, max: 5 } } }, n: 2 }]));
  assert.equal(wand.system.charges.value, 3);
  held.splice(held.indexOf(wand), 1);
  await U.undoUse(card([{ t: "charges", uuid: "A", item: { _id: "w", name: "Wand", system: { charges: { value: 1, max: 5 } } }, n: 1 }]));
  assert.equal(held.get("w").system.charges.value, 1, "crumbled: whole again");
  assert.match(posted.at(-1).content, /Wand back, with 1 charge\b/);
  let gone = 0;
  docs.S = { documentName: "Item", name: "Scroll of Sleep", parent: actor, testUserPermission: () => true, async delete() { gone++; delete docs.S; } };
  await U.undoUse(card([{ t: "made", uuid: "S", label: "Scroll of Sleep" }])); assert.equal(gone, 1);
  globalThis.ui = { ...(globalThis.ui ?? {}), notifications: { warn() {}, info() {}, error() {} } };
  assert.equal(await U.undoUse(card([{ t: "made", uuid: "S" }, { t: "coins", uuid: "A", key: "sp", n: 100 }])), false, "read already: no money back");
}

/* Summon windows and sheets. */
const head = S.summonHead({ cost: "1 <slot>", many: "1", where: "Here", lasts: "1 minute" });
for (const t of ["Cost", "How many", "Where", "Lasts", "Acts", "Right after you", "1 &lt;slot&gt;"]) assert.ok(head.includes(t), t);
assert.equal(S.howMany({ count: "1" }), "1");
assert.match(S.howMany({ count: "1d4+1" }), /^1d4\+1, all the same creature/);
assert.match(S.howMany({ totalLevels: 12 }, 9), /adding up to 9 or less/);
assert.match(S.howMany({ units: { per: 2 } }, 9), /^Up to 4 /);
for (const w of ["pickRabble", "pickSpell", "pickPact"]) assert.match(src("module/summons.mjs").split(`async function ${w}(`)[1].split("\nasync function ")[0], /\$\{summonHead\(/, `${w} has the head`);
assert.match(src("module/companions.mjs"), /\$\{summonHead\(/);
{
  const caster = { id: "w", name: "Merridan", isToken: false, getActiveTokens: () => [], flags: { arneyan: { rabble: { name: "Manes × 2", source: "Call the Rabble", encounter: true, actorIds: ["m"], tokenIds: [], expires: { combat: "c", round: 99999 } }, summon: { name: "Imp", source: "Pact Summons", actorIds: ["i"], endsAt: 540, tokenIds: [] } } } };
  globalThis.fromUuidSync = u => (u === "W" ? caster : null);
  globalThis.game = { ...globalThis.game, time: { worldTime: 0 }, combats: { get: () => ({ started: true, round: 1 }) } };
  const rabble = S.summonedBy({ id: "m", flags: { arneyan: { summoned: { casterUuid: "W", source: "Call the Rabble", key: "rabble" } } } });
  assert.equal(rabble.name, "Merridan"); assert.equal(rabble.lasts, "gone when the encounter ends"); assert.equal(rabble.label, "Call the Rabble");
  assert.equal(S.summonedBy({ id: "i", flags: { arneyan: { summoned: { casterUuid: "W", source: "Pact Summons" } } } }).lasts, "9 min left");
  assert.equal(S.summonedBy({ id: "x", flags: {} }), null);
  assert.deepEqual(S.summonList(caster).map(s => s.name), ["Imp", "Manes × 2"], "both show on the caster's sheet");
}
{
  const npc = { type: "npc", system: { attributes: { hp: { value: 12, max: 40, temp: 3 } } }, items: [{ type: "ability", name: "Breath Weapon", system: { uses: { value: 0, max: 1, per: "encounter" } } }, { type: "ability", name: "Keen Smell", system: { uses: { max: 0 } } },
    { type: "spell", name: "Fear", system: {}, flags: { arneyan: { frequency: "3/day", used: 1 } } }, { type: "spell", name: "Light", system: {}, flags: { arneyan: { frequency: "At will" } } }] };
  const strip = resourceStrip(npc, []);
  assert.deepEqual(strip.map(s => s.label), ["HP", "Breath Weapon", "Fear"]); assert.ok(strip[1].low); assert.match(strip[2].value, /2<\/strong>\/3/);
}

/* Nothing silent: no bare line is left in the gear, summons and poison cards. */
for (const f of ["gear", "summons", "poisons", "reload", "companions"]) assert.doesNotMatch(src(`module/${f}.mjs`), /ChatMessage\.create\([^\n]*content: `(<p>|<div class="arn-card"><p>)/, f);
assert.match(src("module/documents.mjs"), /cost, use: true, source \}\)/, "a spell's card has its cost line");

/* The kits (R-S128). */
const kit = n => kits.find(k => k.name === `${n} (Wizard)`), f = (n, x) => kit(n).system.features.find(y => y.name === x);
assert.equal(f("Court Mage", "At Your Word").uses.formula, "1:1, 9:2"); assert.equal(f("Circle Mage", "Linked Voices").uses.formula, "1:1, 9:2");
assert.equal(f("Court Mage", "Household").applies[0].name, "Household"); assert.equal(f("Circle Mage", "Many Hands").applies[0].name, "Circle");
assert.ok(!kit("Court Mage").system.features.some(x => /Warded Table|Guest-Right/.test(x.name)));
assert.ok(f("Lorehunter", "Straight from the Page").activities.some(a => a.name === "Fill an empty slot"));
const ally = { effects: [{ name: "Household", flags: { arneyan: { casterUuid: "W" } } }] };
assert.equal(K.householdReach({ uuid: "W" }, ally), 60); assert.equal(K.householdReach({ uuid: "Z" }, ally), null, "another Wizard's household"); assert.equal(K.householdReach({}, { effects: [{ name: "Household", flags: {} }] }), null);
assert.ok(K.decipherable({ classes: ["Bard", "Cleric"], description: "" })); assert.ok(!K.decipherable({ classes: ["Cleric", "Druid"] })); assert.ok(!K.decipherable({ classes: ["Witch"], description: "<p>Witch (class-only spell, from the" }));
const power = n => ({ type: "ability", name: n, uuid: "U", usesCount: { value: 1 } });
assert.match(K.slotOffers({ items: [power("At Your Word")] }), /At Your Word \(1 left\)/); assert.equal(K.slotOffers({ items: [{ ...power("Linked Voices"), usesCount: { value: 0 } }] }), "");
assert.match(K.manyHandsNote({ items: [power("Many Hands")] }, 4), /each helper/); assert.equal(K.manyHandsNote({ items: [power("Many Hands")] }, 5), "");
console.log("sync222 ok");
