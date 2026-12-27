// 0.10.218, the Sheet & Card Standard's sweep, classes group, part 3 (R-F67): a use's receipt and Undo, who the buttons
// go to, one level-up card, and no spend in silence.
import assert from "node:assert/strict";
import fs from "node:fs";
import "./harness.mjs";
for (const k of ["Actor", "Item", "Combatant", "ChatMessage"]) globalThis[k] ??= class {};
globalThis.Hooks ??= { on() {}, once() {}, callAll() {} };
globalThis.ui = { notifications: { warn: m => warns.push(m), info() {}, error: m => { throw new Error(m); } } };
const warns = [];
const U = await import("../arneyan/module/usecard.mjs");
const D = await import("../arneyan/module/documents.mjs");
const C = await import("../arneyan/module/chat.mjs");
const L = await import("../arneyan/module/levelcard.mjs");
const src = f => fs.readFileSync(new URL(`../arneyan/module/${f}`, import.meta.url), "utf8");

/* The title never says the name twice. */
assert.equal(U.useTitle("Exploit", "Exploit"), "Exploit");
assert.equal(U.useTitle("Exploit", "exploit "), "Exploit");
assert.equal(U.useTitle("Rally", "Inspire"), "Rally: Inspire");
assert.equal(U.useTitle("Rally", ""), "Rally");

/* A world of documents by uuid. */
const docs = {}, posted = [];
globalThis.fromUuid = async u => docs[u] ?? null;
globalThis.fromUuidSync = u => docs[u] ?? null;
const set = (o, path, v) => { const k = path.split("."), last = k.pop(); let t = o; for (const p of k) t = (t[p] ??= {}); if (last.startsWith("-=")) delete t[last.slice(2)]; else t[last] = v; };
const doc = (uuid, d, owner = true) => (docs[uuid] = Object.assign(d, { uuid, flags: d.flags ?? {}, isOwner: owner,
  testUserPermission: u => owner || u?.isGM, getFlag(s, k) { return k.split(".").reduce((v, x) => v?.[x], this.flags[s]); },
  async setFlag(s, k, v) { set(this.flags, `${s}.${k}`, v); return this; },
  async update(c) { for (const [k, v] of Object.entries(c)) set(this, k, v); return this; } }));
const message = (id, flags, author = { id: "me" }) => {
  const m = doc(`ChatMessage.${id}`, { id, documentName: "ChatMessage", flags: { arneyan: flags }, author, speaker: {}, content: '<header class="arn-card-title"><img> <span>Rage</span></header>', canUserModify: u => u.isGM || u.id === author.id });
  return m;
};
const me = { id: "me", isGM: false }, gm = { id: "gm", isGM: true };
const all = [];
Object.assign(globalThis.game, { user: me, users: Object.assign([me, gm], { activeGM: gm }), socket: { emit: (_, m) => emitted.push(m) }, messages: { contents: all, get: id => docs[`ChatMessage.${id}`] } });
const emitted = [];
ChatMessage.create = async d => { posted.push(d); return { id: `p${posted.length}`, speaker: {}, ...d }; };
ChatMessage.getSpeaker = () => ({});
ChatMessage.getSpeakerActor = () => docs.A;

/* What an item spends goes on its receipt: uses, Luck, its own count, and Undo gives exactly that back. */
const actor = doc("A", { name: "Vex", type: "character", system: { luck: { value: 5 }, attributes: { hp: { value: 20, max: 30, temp: 0 } } }, effects: [], items: [] });
Object.setPrototypeOf(actor, Actor.prototype);
const item = Object.create(D.ArneyanItem.prototype);
for (const [k, v] of Object.entries({ name: "Rage", type: "ability", actor, system: { uses: { value: 2, max: 3 } } })) Object.defineProperty(item, k, { value: v, writable: true });
doc("I", item);
{
  const r = U.startReceipt(item);
  const before = item.usesCount;
  assert.ok(await item._spendUses(1));
  assert.equal(item._costLine(before, 1), "Cost: 1 use (1 of 3 left)");
  assert.ok(await item._spendActLuck({ name: "X", luck: 2 }));
  assert.equal(actor.system.luck.value, 3);
  assert.deepEqual(r.entries.map(e => [e.t, e.n]), [["uses", 1], ["luck", 2]]);
  // Another use and a burned point in between aren't lost.
  item.system.uses.value = 0; actor.system.luck.value = 2;
  const m = message("m1", { ...U.spentFlags(r) });
  assert.equal(await U.undoUse(m), true);
  assert.equal(item.system.uses.value, 1); assert.equal(actor.system.luck.value, 4);
  assert.equal(m.flags.arneyan.spentUndone, true);
  assert.match(posted.at(-1).content, /Undo: Rage[\s\S]*1 use of Rage back[\s\S]*2 Luck back/);
  assert.equal(await U.undoUse(m), false, "once");
  assert.equal(item.system.uses.value, 1);
}
/* A count, a flag, a switch, temporary HP, HP, a use gained. */
item.flags = { arneyan: { actUsed: { corpse: 2 } } }; item.system.active = true;
assert.deepEqual(U.undoChange({ t: "count", key: "actUsed.corpse", n: 1 }, item).update, { "flags.arneyan.actUsed.corpse": 1 });
assert.equal(U.undoChange({ t: "count", key: "a[0]; x", n: 1 }, item), null, "an odd key is left alone");
assert.deepEqual(U.undoChange({ t: "active", was: false }, item).update, { "system.active": false });
assert.equal(U.undoChange({ t: "active", was: true }, item), null);
actor.flags = { arneyan: { smote: "c2" } };
assert.equal(U.undoChange({ t: "flag", key: "smote", was: null, now: "c1" }, actor), null, "changed since: left");
assert.deepEqual(U.undoChange({ t: "flag", key: "smote", was: null, now: "c2" }, actor).update, { "flags.arneyan.-=smote": null });
actor.system.attributes.hp.temp = 8;
assert.deepEqual(U.undoChange({ t: "stat", key: "temp", was: 3, now: 8 }, actor).update, { "system.attributes.hp.temp": 3 });
assert.equal(U.undoChange({ t: "stat", key: "temp", was: 3, now: 9 }, actor), null, "some of it is used up: left");
assert.deepEqual(U.undoChange({ t: "hp", n: 6 }, actor).update, { "system.attributes.hp.value": 14 });
assert.deepEqual(U.undoChange({ t: "hp", n: -6 }, actor).update, { "system.attributes.hp.value": 26 });
assert.deepEqual(U.undoChange({ t: "uses", n: -1, label: "Patron Favour" }, { name: "Patron Favour", system: { uses: { value: 2, max: 3 } } }), { update: { "system.uses.value": 1 }, line: "1 Patron Favour taken off again" });
assert.equal(U.undoChange({ t: "uses", n: 1 }, { system: { uses: { value: 3, max: 3 } } }), null, "a rest has refilled it");

/* Who may: the owner, not a passer-by; a GM-posted card goes through the GM's client, which checks the player. */
{
  const m = message("m2", { spent: [{ t: "uses", uuid: "I", n: 1 }] }, gm);
  item.system.uses.value = 0;
  assert.equal(await U.undoUse(m), true);
  assert.deepEqual(emitted.at(-1), { action: "undoUse", messageId: "m2" }); assert.equal(item.system.uses.value, 0);
  globalThis.game.user = gm;
  assert.equal(await U.undoUse(m, { by: me }), true); assert.equal(item.system.uses.value, 1);
  const boss = doc("B", { name: "Boss", system: { luck: { value: 1 } } }, false);
  const forged = message("m3", { spent: [{ t: "luck", uuid: "B", n: 9 }] });
  assert.equal(await U.undoUse(forged, { by: me }), false, "a player's card can't change another's creature"); assert.equal(boss.system.luck.value, 1);
  globalThis.game.user = me;
}
/* Effects applied from the card come off with it. */
{
  const goblin = doc("G", { name: "Goblin", type: "npc", system: { attributes: { hp: { value: 5, max: 5, temp: 0 } } } });
  Object.setPrototypeOf(goblin, Actor.prototype);
  let gone = 0;
  doc("E", { name: "Hexed", documentName: "ActiveEffect", parent: goblin, async delete() { gone++; delete docs.E; } });
  const rep = message("r1", { useCard: "m4", appliedBy: "me", undo: [{ uuid: "G", name: "Goblin", effects: ["E"], stats: {} }] });
  all.push(rep);
  item.system.uses.value = 0;
  assert.equal(await U.undoUse(message("m4", { spent: [{ t: "uses", uuid: "I", n: 1 }] })), true);
  assert.equal(gone, 1); assert.equal(rep.flags.arneyan.undone, true); assert.equal(item.system.uses.value, 1);
  assert.ok(posted.some(p => /Goblin: Hexed off/.test(p.content)));
}
/* No Luck for an option: refused before its use is spent. */
assert.match(src("documents.mjs"), /_spendActLuck\(act, \{ check: true \}\)\)\) return null;\s*if \(!\(await this\._spendFor\(act\)\)\)/);

/* Who the buttons go to. */
const who = (names, how = "", none = "") => ({ names, how, none });
assert.equal(C.goesText([["Apply", who(["Goblin Boss"])]]), "Goes to: Goblin Boss");
assert.equal(C.goesText([["Damage", who([])]]), "Goes to: nobody yet (target a creature)");
assert.equal(C.goesText([["Save", who(["Vex"], "your selected token")], ["Apply", who(["Vex"], "your selected token")]]), "Goes to: Vex (your selected token)");
assert.equal(C.goesText([["Save", who(["Goblin", "Orc"])], ["Apply", who(["Goblin"], "failed the save")], ["Apply", who(["Goblin"], "failed the save")]]), "Save: Goblin, Orc · Apply: Goblin (failed the save)");
assert.equal(C.goesText([["Apply", who([], "", "everyone saved")]]), "Goes to: nobody (everyone saved)");
assert.equal(C.goesText([]), "");
/* The button and the line ask the same function; secret saves stay secret. */
assert.match(src("chat.mjs"), /: effectGoes\(item, message\);[\s\S]*isContentVisible !== false && !m\.blind[\s\S]*whoever failed the save/);

/* Two clicks at once give it back once; odd keys and made-up reports do nothing; a later switch-on stays on. */
{
  globalThis.game.user = me; item.system.uses.value = 0; const n = posted.length;
  const m = message("m5", { spent: [{ t: "uses", uuid: "I", n: 1 }] });
  assert.deepEqual(await Promise.all([U.undoUse(m), U.undoUse(m)]), [true, false]);
  assert.equal(item.system.uses.value, 1); assert.equal(posted.length, n + 1);
  assert.equal(U.undoChange({ t: "flag", key: "__proto__.x", was: 1, now: null }, actor), null);
  const boss = docs.B; Object.assign(boss, { system: { attributes: { hp: { value: 50, max: 50, temp: 0 } } } }); Object.setPrototypeOf(boss, Actor.prototype);
  all.push(message("f1", { useCard: "m6", appliedBy: "me", undo: [{ uuid: "B", value: 1, temp: 0 }] }));
  all.push(message("f2", { useCard: "m6", appliedBy: "me", undo: [{ uuid: "B", effects: [], stats: { temp: [99, 0] } }] }));
  globalThis.game.user = gm;
  assert.equal(await U.undoUse(message("m6", { spent: [{ t: "luck", uuid: "A", n: 1 }] })), true);
  assert.deepEqual(boss.system.attributes.hp, { value: 50, max: 50, temp: 0 });
  globalThis.game.user = me; item.system.active = true;
  const c1 = message("s1", { spent: [{ t: "active", uuid: "I", was: false }, { t: "luck", uuid: "A", n: 1 }] }), c2 = message("s2", { spent: [{ t: "active", uuid: "I", was: false }] });
  all.push(c1, c2);
  await U.undoUse(c1); assert.equal(item.system.active, true, "the later switch-on is paid for");
  await U.undoUse(c2); assert.equal(item.system.active, false);
  // Made and used: the use first.
  actor.flags.arneyan.workshop = [];
  assert.equal(await U.undoUse(message("w1", { spent: [{ t: "work", uuid: "A", id: "x" }] })), false);
}

/* One card a level. */
{
  const it = (id, type, name, system = {}, flags = {}) => ({ id, type, name, system, flags });
  const inv = v => it("inv", "ability", "Eldritch Invocations", { optionChoice: { max: "9", options: ["Lance", "Beacon", "Siphon"].map(name => ({ name })), value: v } });
  const was = { ids: new Set(["inv", "old"]), picks: new Map([["inv", ["Lance"]]]) };
  const now = [inv(["Lance", "Siphon"]), it("old", "ability", "Old"), it("n", "ability", "Pact improves", {}, { arneyan: { grantedBy: "k" } }), it("boon", "ability", "A boon from the GM"), it("s", "spell", "Darkness", {}, { arneyan: { grantedSpell: "c" } }), it("s2", "spell", "Found in a book")];
  const g = L.levelGains(now, was, { feats: [4], waits: i => i.name === "Pact improves" });
  assert.deepEqual(g, { features: ["Pact improves"], spells: ["Darkness"], picked: ["Eldritch Invocations: Siphon"], left: ["a Feat (level 4)", "Pact improves"] });
  const g2 = L.levelGains([...now, it("f", "feat", "Toughness", { levelTaken: 4 })], was, { feats: [4] });
  assert.deepEqual([g2.picked, g2.left], [["Feat: Toughness", "Eldritch Invocations: Siphon"], []]);
  const html = L.levelCardHtml({ title: "Vex: Warlock 4", hp: ["<li>x</li>"], luck: 1, luckNow: 9, slots: [] }, g);
  assert.match(html, /New:<\/strong> Pact improves[\s\S]*Spells:<\/strong> Darkness[\s\S]*Picked:[\s\S]*Still to pick:<\/strong> a Feat \(level 4\)/);
  assert.ok(!/Slots/.test(html));
}

/* Every spend has a card with its cost: no module spends a use and posts a bare line. */
for (const f of ["artificer.mjs", "blast.mjs", "legion.mjs", "marks.mjs", "outofturn.mjs", "reroll.mjs", "riders.mjs", "transform.mjs"]) assert.match(src(f), /costHtml|spendCard/, `${f} shows what it spends`);
assert.match(src("arneyan.mjs"), /registerMetamagic\(\);[\s\S]{0,160}registerUseFoot\(\);/, "the foot goes on last");
/* A pool used from its own feature is called by its name; the GM reads an unknown monster's own name, the players don't. */
{
  const fav = Object.create(D.ArneyanItem.prototype);
  for (const [k, v] of Object.entries({ name: "Patron Favour", type: "ability", actor, system: { uses: { value: 2, max: 2 } } })) Object.defineProperty(fav, k, { value: v });
  assert.equal(fav._costLine(fav.usesCount, 1), "Cost: 1 Patron Favour (1 left)");
  assert.equal(U.costText({ value: 4, max: 5, label: "Ingenuity Points" }, 1), "Cost: 1 Ingenuity Point (3 left)");
  assert.equal(U.costText({ value: 4, max: 5, label: "Ingenuity Points" }, 2), "Cost: 2 Ingenuity Points (2 left)");
  const N = await import("../arneyan/module/names.mjs");
  const orc = { name: "Orc", token: { name: "Unknown creature" } };
  globalThis.game.user = gm; assert.equal(N.nameForMe(orc), "Orc"); globalThis.game.user = me; assert.equal(N.nameForMe(orc), "Unknown creature");
}
console.log("sync218 ok");
