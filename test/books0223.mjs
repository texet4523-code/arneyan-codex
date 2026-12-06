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
assert.equal(lock.books.HB, "0.10.121");

/* Rounds: a condition for N rounds on another creature ends at the end of its Nth turn from now. */
const E = await import("../arneyan/module/effects.mjs");
assert.deepEqual(E.endOfTurnExpiry(3, 2, 1, 1), { round: 2, turn: 3, after: true }, "its turn still to come this round");
assert.deepEqual(E.endOfTurnExpiry(0, 2, 1, 1), { round: 3, turn: 0, after: true }, "its turn already past: next round");
assert.deepEqual(E.endOfTurnExpiry(1, 2, 1, 1), { round: 3, turn: 1, after: true }, "on its own turn: its next one");
assert.deepEqual(E.endOfTurnExpiry(3, 2, 1, 2), { round: 3, turn: 3, after: true }, "2 rounds: its second turn");
assert.match(src("effects.mjs"), /if \(x\.after\) return combat\.round > x\.round \|\| \(combat\.round === x\.round && \(combat\.turn \?\? 0\) > x\.turn\)/);
assert.match(src("effects.mjs"), /if \(x && statuses\.length && caster && caster !== actor\.uuid\)/, "only conditions another creature puts on");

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
