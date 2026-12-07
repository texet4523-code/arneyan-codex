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
// 0.10.172: the tokenizer starts square (Kieran, 7 Dec) and remembers each player's last style.
const TK = await import("../arneyan/module/tokenizer.mjs");
assert.deepEqual(TK.savedStyle({}), { shape: "square", border: 8, color: "#c9a227", bgOn: true, bg: "#1b1b1b" });
assert.deepEqual(TK.savedStyle({ shape: "circle", border: 50, color: "red", bgOn: false, bg: "#000000" }), { shape: "circle", border: 30, color: "#c9a227", bgOn: false, bg: "#000000" });
assert.equal(TK.seeThrough(null), false, "unreadable: not see-through");
const tk = fs.readFileSync(new URL("../arneyan/module/tokenizer.mjs", import.meta.url), "utf8");
assert.match(tk, /if \(go === "save"\) saveStyle\(\{ \.\.\.s, shape: auto/);
console.log("release171: ok");
