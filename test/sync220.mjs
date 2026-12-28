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
assert.equal((src("module/documents.mjs").match(/kept = await keptUp\(/g) ?? []).length, 2);
assert.match(src("module/documents.mjs"), /async function keptUp[\s\S]{0,400}return \(\) => spendCard\(item, \{ cost: costText\(before, 1\), text, receipt \}\)/);
/* A breath's save button and its damage card name the same thing, so Apply by saves finds the saves. */
assert.match(src("module/documents.mjs"), /data-source="\$\{esc\(this\.cardName\)\}"/);
assert.match(src("module/rolls.mjs"), /what: item\?\.cardName \?\? item\?\.name/);
/* Nothing to press for what happens by itself, on the sheet or the HUD. */
assert.ok(O.selfUsed(anc("Relentless Endurance")) && !O.selfUsed(anc("Onslaught")));
assert.match(src("module/tah.mjs"), /const usable = i => !selfUsed\(i\) && \(/);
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
const one = L.levelCardHtml({ title: "Vex: Barbarian 1", hp: ["<li>x</li>"], start: 12, slots: [] }, { ...g, skills: ["Climb", "Swim (Knack)"] });
assert.match(one, /Skills:<\/strong> Climb, Swim \(Knack\)[\s\S]*Starting Luck <strong>12<\/strong>/);
assert.ok(!/undefined|\+undefined/.test(one));
assert.ok(!/Luck/.test(L.levelCardHtml({ title: "x", hp: [], start: null, slots: [] }, g)), "Luck left for later isn't claimed");
assert.match(L.levelCardHtml({ title: "x", hp: [], luck: 1, luckNow: 9, slots: [] }, g), /\+1 Luck \(now 9\)/);
/* An unused Luck line is empty, not "+0 Luck burned" (Foundry strips "hidden" from chat). */
assert.match(src("templates/chat/roll-card.hbs"), /<div class="arn-luck-burned">\{\{#if luckBurned\}\}/);
for (const f of fs.readdirSync(new URL("../arneyan/templates/chat/", import.meta.url))) assert.ok(!/\shidden[\s>{]/.test(src(`templates/chat/${f}`).replace(/aria-hidden/g, "")), f);
/* What was left for later stays on it until it's done. */
const first = { kits: 2, kitsLeft: ["a Path", "a Kit"], skills: 2, skillsHad: 1, knack: true, luck: 10 };
const thing = (type, o = {}) => ({ type, system: {}, flags: {}, ...o });
assert.deepEqual(L.firstLeft(first, [thing("skill")], 10), ["a Path", "a Kit", "2 starting skills", "a Knack", "Starting Luck (10 until you set it)"]);
assert.deepEqual(L.firstLeft(first, [thing("kit"), thing("skill"), thing("skill")], 13), ["a Path or a Kit", "1 starting skill", "a Knack"]);
assert.deepEqual(L.firstLeft(first, [thing("kit"), thing("kit"), thing("skill"), thing("skill"), thing("skill", { flags: { arneyan: { knack: true } } })], 13), []);
assert.deepEqual(L.firstLeft(null, [], 0), []);
assert.deepEqual(L.firstLeft({ ...first, kits: 0 }, [thing("skill"), thing("skill", { system: { tier: "knack" } })], 13), ["2 starting skills"], "a Knack isn't one of the three");
assert.equal(L.baseLuck({ system: { luck: { start: 11 } }, items: [thing("feat", { flags: { arneyan: { luck: { start: 1, value: 1 } } } })] }), 10, "Fated Survivor's +1 isn't Starting Luck being set");
/* A Human's two 1st-level Feats: one taken leaves one. */
const none = { ids: new Set(), picks: new Map() }, ft = n => ({ id: n, type: "feat", name: n, system: { levelTaken: 1 } });
assert.deepEqual(L.levelGains([ft("a")], none, { feats: [1, 1] }).left, ["a Feat (level 1)"]);
assert.deepEqual(L.levelGains([ft("a"), ft("b")], none, { feats: [1, 1] }).left, []);
console.log("sync220 ok");
