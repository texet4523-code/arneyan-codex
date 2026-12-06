// HB 0.10.119 to 0.10.121 (R-S64, K374, K375): the Codex's Rounds line, Swashbuckler and Warlock wording.
import assert from "node:assert/strict";
import fs from "node:fs";
import "./harness.mjs";
for (const k of ["Actor", "Item", "Combatant", "ChatMessage"]) globalThis[k] ??= class {};
globalThis.Hooks ??= { on() {}, once() {}, callAll() {} };
const src = f => fs.readFileSync(new URL(`../arneyan/module/${f}`, import.meta.url), "utf8");
const pack = dir => fs.readdirSync(new URL(`../packs-src/${dir}/`, import.meta.url)).filter(f => /^items_/.test(f))
  .map(f => JSON.parse(fs.readFileSync(new URL(`../packs-src/${dir}/${f}`, import.meta.url), "utf8"))).filter(d => d.system);
const strip = h => String(h ?? "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
const cf = pack("class-features");
const lock = JSON.parse(fs.readFileSync(new URL("../build/site.lock", import.meta.url), "utf8"));
assert.ok(lock.books.HB.localeCompare("0.10.121", undefined, { numeric: true }) >= 0);

/* Rounds: a condition for N rounds on another creature ends at the end of its Nth turn from now. */
const E = await import("../arneyan/module/effects.mjs");
assert.deepEqual(E.endOfTurnExpiry(3, 2, 1, 1), { round: 2, turn: 3, after: true }, "its turn still to come this round");
assert.deepEqual(E.endOfTurnExpiry(0, 2, 1, 1), { round: 3, turn: 0, after: true }, "its turn already past: next round");
assert.deepEqual(E.endOfTurnExpiry(1, 2, 1, 1), { round: 3, turn: 1, after: true }, "on its own turn: its next one");
assert.deepEqual(E.endOfTurnExpiry(3, 2, 1, 2), { round: 3, turn: 3, after: true }, "2 rounds: its second turn");
assert.deepEqual([E.nextTurnIndex([1, 3], 0), E.nextTurnIndex([1, 3], 2), E.nextTurnIndex([1, 3], 4), E.nextTurnIndex([-1, -1], 0)], [1, 3, 1, -1], "a solo's next turn");
assert.equal(E.roundsRule({ statuses: ["stunned"] }), "theirs");
assert.equal(E.roundsRule({ name: "Mark: Grasping", statuses: [] }), "theirs", "a Mark lasts to the end of the target's turn");
assert.equal(E.roundsRule({ name: "Arcane Cascade", statuses: [] }), "maker", "until your next turn");
assert.equal(E.roundsRule({ statuses: ["incapacitated"], flags: { arneyan: { ends: "start" } } }), "start");
assert.equal(E.roundsRule({ name: "Mark: Withering", flags: { arneyan: { ends: "mine" } } }), "mine");
const F = await import("../arneyan/module/fight.mjs");
const combat = { id: "c", round: 2, turn: 1, turns: [{ id: "a" }, { id: "b" }, { id: "x" }, { id: "orc" }] };
const x = { combat: "c", round: 2, turn: 2, after: true, cid: "orc" };
assert.equal(F.expiryIndex(combat, x), 3, "follows its combatant when one is added before it");
assert.equal(F.stampRunOut({ ...combat, turn: 3 }, x), false, "not at the start of its turn");
assert.equal(F.stampRunOut({ ...combat, round: 3, turn: 0 }, x), true, "gone once its turn is over");
assert.equal(F.roundsLeftOf(combat, x), 1, "still to come this round");
assert.equal(F.stampRunOut({ ...combat, turn: 3 }, { ...x, after: false }), true, "a start-of-turn stamp");
const ap = JSON.parse(fs.readFileSync(new URL("../build/effects/approved.json", import.meta.url), "utf8"));
const applies = Object.values(ap).flatMap(v => v.applies ?? []);
assert.equal(applies.find(a => a.name === "Retching").ends, "start", "Stinking Cloud: the start of its next turn");
assert.ok(["Mark: Withering", "Mark: Beacon"].every(n => applies.find(a => a.name === n).ends === "mine"), "before the end of your next turn");

/* Wording carried into the built packs and the hand-written texts */
assert.match(strip(cf.find(i => i.name === "Duel's Rhythm").system.description), /without using your speed/);
assert.match(strip(cf.find(i => i.name === "Cut Off").system.description), /makes an attack roll \(weapon or spell\)/);
const inv = cf.find(i => i.name === "Eldritch Invocations").system.optionChoice.options;
assert.match(inv.find(o => o.name === "Agonising").text, /works even if the target saves/);
assert.ok(!/can't undo it/.test(inv.find(o => o.name === "Puppeteer").text), "Puppeteer's last sentence gone");
assert.match(inv.find(o => o.name === "Warded Pact").text, /reduce that hit's damage/);
const ppp = cf.find(i => i.name === "Path, Patron and Pact").system;
assert.match(ppp.optionChoice.options.find(o => o.name === "Eye of Bolothamogg").text, /as it appears, and again on each of your next two turns/);
assert.ok(!(ppp.activities ?? []).some(a => /for 3 rounds/.test(a.text ?? "")), "no 3-round eye left");
assert.match(src("blast.mjs"), /any Shape that covers an area \(Lance, Burst, Cone, Comet or Wall\)/);
const grazzt = pack("kits").find(k => /^Graz'zt/.test(k.name));
assert.match(strip(JSON.stringify(grazzt.system)), /you can reroll a failed Charisma check/);
console.log("books0223 ok");
