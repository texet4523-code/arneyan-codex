// 0.10.188, the Sheet & Card Standard's sweep, classes group, part 1 (R-F67): a use card's source line and cost line,
// the GM's own monster cards whispered, a hide toggle on every card for the GM, and the end of an encounter said aloud.
import assert from "node:assert/strict";
import fs from "node:fs";
import "./harness.mjs";
for (const k of ["Actor", "Item", "Combatant", "ChatMessage"]) globalThis[k] ??= class {};
globalThis.Hooks ??= { on() {}, once() {}, callAll() {} };
const D = await import("../arneyan/module/documents.mjs");
const src = f => fs.readFileSync(new URL(`../arneyan/${f}`, import.meta.url), "utf8");

assert.equal(D.sourceLine("Pact of the Chain (Warlock)", 1), "Warlock 1st · Pact of the Chain");
assert.equal(D.sourceLine("Rogue", 13), "Rogue 13th");
assert.equal(D.sourceLine("Fighter", 0), "Fighter");
assert.equal(D.sourceLine("", 3), "");

const fav = { value: 3, max: 3, label: "Patron Favour" }, own = { value: 2, max: 3, label: "uses" };
assert.equal(D.costText(fav, 1), "Cost: 1 Patron Favour (2 left)");
assert.equal(D.costText(own, 1), "Cost: 1 use (1 of 3 left)");
assert.equal(D.costText(null, 0), "No cost");
assert.equal(D.costText(null, 0, { per: "encounter" }), "Cost: once per encounter");
assert.equal(D.costText(null, 1, { own: "0 of 1 Parry left this round" }), "Cost: its own count (0 of 1 Parry left this round)");
assert.equal(D.costText(fav, 1, { extra: ["2 Luck"] }), "Cost: 1 Patron Favour (2 left), 2 Luck");

// The card's parts in order: source line, cost, what it does (open), then the buttons.
const card = src("templates/chat/item-card.hbs");
assert.ok(card.indexOf("levelLabel") < card.indexOf("{{{cost}}}") && card.indexOf("{{{cost}}}") < card.indexOf("arn-card-desc") && card.indexOf("arn-card-desc") < card.indexOf("{{{extraHtml}}}"));
assert.match(src("module/documents.mjs"), /toChat\(lines\.join\(""\), \{ use: true, cost: this\._costLine\(counted/);
assert.match(src("module/documents.mjs"), /const cost = on \? costHtml\(this\._costLine\(countedOn/, "a switch's card shows its cost");

// Whispers: the GM's own monster, not a player's character or summon.
globalThis.game.user = { isGM: true };
ChatMessage.getWhisperRecipients = () => [{ id: "gm1" }];
assert.deepEqual(D.cardWhisper({ type: "npc", hasPlayerOwner: false }), { whisper: ["gm1"] });
assert.deepEqual(D.cardWhisper({ type: "npc", hasPlayerOwner: true }), {});
assert.deepEqual(D.cardWhisper({ type: "character" }), {});
assert.deepEqual(D.cardWhisper({ type: "npc", hasPlayerOwner: false }, '<button class="arn-save-btn">Reflex save DC 15</button>'), {}, "a save for the players stays public");
globalThis.game.user = { isGM: false };
assert.deepEqual(D.cardWhisper({ type: "npc", hasPlayerOwner: false }), {});

// What paid: Patron's Hand, Luck, a pool the character hasn't got.
const it = Object.create(D.ArneyanItem.prototype);
Object.defineProperty(it, "system", { value: { uses: { pool: "Patron Favour" } } });
Object.defineProperty(it, "actor", { value: { name: "Vex" } });
it._spentVia = "hand";
assert.equal(it._costLine({ value: 2, max: 3, label: "Patron Favour" }, 1), "Cost: Patron's Hand, no Patron Favour (2 left)");
it._spentVia = "luck";
assert.equal(it._costLine({ value: 0, max: 2, label: "uses" }, 1), "Cost: 1 Luck for another use (no uses left)");
assert.equal(it._costLine(null, 1), "Cost: 1 Patron Favour (not tracked: Vex has no Patron Favour)");
assert.match(src("module/documents.mjs"), /const hide = use \? cardWhisper\(this\.actor, content\) : \{\}/, "Show in chat never whispers");
// The GM's hide toggle and the encounter card.
assert.match(src("module/chat.mjs"), /function hideToggle\(message, html\)[\s\S]*message\.update\(\{ whisper: hidden \? \[\] : gms,/);
assert.match(src("module/combat.mjs"), /resetEncounterUses\(combat, report\)[\s\S]*Encounter over/);
const C = await import("../arneyan/module/combat.mjs");
const items = [{ id: "r", name: "Rage", type: "ability", system: { uses: { per: "encounter", max: 2, value: 0 }, toggle: true, active: true, rules: [{ key: "toggle.ends", value: "encounter" }] } }];
items.get = id => items.find(i => i.id === id);
const actor = { uuid: "A", name: "Aria", type: "character", items, updateEmbeddedDocuments: async () => {} };
const report = [];
assert.equal(await C.resetEncounterUses({ combatants: [{ actor }] }, report), 1);
assert.deepEqual(report, ["Aria: Rage"]);
console.log("sync188 ok");
