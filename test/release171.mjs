// 0.10.171: a level table's dice in a description stay words; other dice still roll (TAC playtest, 6 Dec).
import assert from "node:assert/strict";
import fs from "node:fs";
const T = await import("../arneyan/module/text.mjs");
assert.equal(T.rollableDice("an extra Exploit die (1d6 at 1st level, rising to 4d6 at 17th: see the table)."), "an extra Exploit die (1d6 at 1st level, rising to 4d6 at 17th: see the table).");
assert.equal(T.rollableDice("2d6 from 5th level"), "2d6 from 5th level");
assert.equal(T.rollableDice("asleep for 1d4 rounds and 2d6+3 fire"), "asleep for [[/r 1d4]]{1d4} rounds and [[/r 2d6+3]]{2d6+3} fire");
const css = fs.readFileSync(new URL("../arneyan/styles/arneyan.css", import.meta.url), "utf8");
assert.match(css, /\.arneyan a\.inline-roll/);
const sum = fs.readFileSync(new URL("../arneyan/module/summons.mjs", import.meta.url), "utf8");
assert.ok(!/getActiveTokens/.test(sum.slice(sum.indexOf('msg.kind === "rabble"'), sum.indexOf('msg.kind === "rabble"') + 1500)), "no canvas on the GM's side");
console.log("release171: ok");
