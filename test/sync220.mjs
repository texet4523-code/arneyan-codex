// 0.10.220, the Sheet & Card Standard's sweep, the ancestries group (R-F67): what an ancestry power's card is called,
// its source line, where the sheet lists it, a card for what spends itself, and one card for the ancestry and 1st level.
import assert from "node:assert/strict";
import fs from "node:fs";
import "./harness.mjs";
for (const k of ["Actor", "Item", "Combatant", "ChatMessage"]) globalThis[k] ??= class {};
globalThis.Hooks ??= { on() {}, once() {}, callAll() {} };
const D = await import("../arneyan/module/documents.mjs");
const O = await import("../arneyan/module/outofturn.mjs");
const R = await import("../arneyan/module/reroll.mjs");
const L = await import("../arneyan/module/levelcard.mjs");
const U = await import("../arneyan/module/usecard.mjs");
const src = f => fs.readFileSync(new URL(`../arneyan/${f}`, import.meta.url), "utf8");
const dir = new URL("../packs-src/ancestries/", import.meta.url).pathname;
const ancestries = fs.readdirSync(dir).map(f => JSON.parse(fs.readFileSync(dir + f))).filter(a => a.type === "ancestry");
const item = (name, system) => { const i = Object.create(D.ArneyanItem.prototype); for (const [k, v] of Object.entries({ name, type: "ability", system })) Object.defineProperty(i, k, { value: v, writable: true }); return i; };

/* The source line. */
assert.equal(D.ancestryLine("Bugbear"), "Bugbear ancestry");
assert.equal(D.ancestryLine("Goliath (Jotunas Goliath)"), "Goliath ancestry · Jotunas Goliath");
assert.equal(D.ancestryLine("Nu'Dravi (Drow)"), "Nu'Dravi (Drow) ancestry");
assert.equal(D.ancestryLine("Deep Gnomes (Svirfneblin)"), "Deep Gnomes (Svirfneblin) ancestry");
assert.equal(D.ancestryLine(""), "Ancestry trait");

/* No card is headed by half a sentence: every trait with something to use has a name of its own. */
const named = new Set();
for (const a of ancestries) for (const t of a.system.traitList) {
  if (!(t.activities?.length || t.uses?.max || t.save || t.damage)) continue;
  const c = item(t.name, { kind: "ancestry", ...t }).cardName;
  named.add(c);
  assert.ok(!/…$|^(Once per|Advantage on|Resistance|Choose|1\/day)/i.test(c), `${a.name}: ${c}`);
}
for (const n of ["Bonus damage", "Celestial light", "Breath Weapon", "Vanish", "Stonebraced", "Innate spells"]) assert.ok(named.has(n), n);
assert.equal(item("Once per encounter", { kind: "class", activities: [{ name: "X" }] }).cardName, "Once per encounter", "only an ancestry's");
assert.equal(U.undoChange({ t: "uses", n: 1, label: "uses" }, Object.assign(item("Once per encounter", { kind: "ancestry", activities: [{ name: "Bonus damage" }], uses: { value: 0, max: 1 } }))).line, "1 use of Bonus damage back");

/* Out of turn: what a prompt or a roll's card offers. */
const anc = name => ({ type: "ability", name, system: { kind: "ancestry" } });
for (const n of ["Stonebraced", "Mountain Endurance"]) assert.ok(O.promptedTrait(anc(n)), n);
for (const n of ["Lucky", "Dual Heritage", "Clever Fallback", "Fortune's Favour", "Subtype: Iiria Elf (Jinia coastal)"]) assert.ok(R.rerollTrait(anc(n)), n);
assert.ok(!O.promptedTrait(anc("Perfect Mask")) && !R.rerollTrait(anc("Onslaught")));
assert.ok(!O.promptedTrait({ type: "ability", name: "Stonebraced", system: { kind: "class" } }));

/* Relentless Endurance and Grit spend themselves: each says so on a card with its cost. */
assert.equal((src("module/documents.mjs").match(/await keptUp\(/g) ?? []).length, 2);
assert.match(src("module/documents.mjs"), /async function keptUp[\s\S]{0,400}spendCard\(item, \{ cost: costText\(before, 1\), text, receipt \}\)/);
/* A switch says what it does as it goes on. */
assert.match(src("module/documents.mjs"), /const words = on && String\(sys\.description/);
assert.match(src("templates/chat/item-card.hbs"), /\{\{#if title\}\}\{\{title\}\}/);

/* The ancestry's card. */
const dwarf = ancestries.find(a => a.name === "Dwarf");
const traits = L.traitNames(dwarf.system.traitList);
assert.ok(traits.includes("Advantage on stonework/underground construction/unusual-stonework checks") && traits.includes("Stonebraced"));
for (const a of ancestries) for (const n of L.traitNames(a.system.traitList)) assert.ok(!/…$/.test(n), n);
const html = L.ancestryCardHtml({ title: "Vex: Dwarf (Tenor Hold)", scores: "+2 Con", moved: "", choice: ["Subtype", "Tenor Hold"], family: "", traits: ["A <b>", "B"] }, { picked: [], left: ["Weapon training"] });
assert.match(html, /Attributes:<\/strong> \+2 Con[\s\S]*Subtype:<\/strong> Tenor Hold[\s\S]*Traits:<\/strong> A &lt;b&gt;; B[\s\S]*Still to pick:<\/strong> Weapon training/);
assert.ok(!/Moved|Family|Picked:/.test(html));

/* 1st level's card: skills and Starting Luck in place of the level's +Luck. */
const g = { features: ["Rage"], spells: [], picked: ["Kit: Berserker", "Feat: Toughness"], left: [] };
const one = L.levelCardHtml({ title: "Vex: Barbarian 1", hp: ["<li>x</li>"], start: 12, skills: ["Climb", "Swim (Knack)"], slots: [] }, g);
assert.match(one, /Skills:<\/strong> Climb, Swim \(Knack\)[\s\S]*Starting Luck <strong>12<\/strong>/);
assert.ok(!/undefined|\+undefined/.test(one));
assert.ok(!/Luck/.test(L.levelCardHtml({ title: "x", hp: [], start: null, slots: [] }, g)), "Luck left for later isn't claimed");
assert.match(L.levelCardHtml({ title: "x", hp: [], luck: 1, luckNow: 9, slots: [] }, g), /\+1 Luck \(now 9\)/);
console.log("sync220 ok");
