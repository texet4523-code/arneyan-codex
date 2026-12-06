// HB 0.10.131 (R-S68, K379): F-R28 answered. The Divine Mount's stray "with maximum HP" is gone (24 HP plus twice the
// Paladin level, as built in 0.10.161), and a deity row's own 9th-level line comes in addition to the second daily use
// unless the row says it replaces it (Selûne), also as built.
import assert from "node:assert/strict";
import fs from "node:fs";
import "./harness.mjs";
const pack = dir => fs.readdirSync(new URL(`../packs-src/${dir}/`, import.meta.url)).filter(f => /^items_/.test(f))
  .map(f => JSON.parse(fs.readFileSync(new URL(`../packs-src/${dir}/${f}`, import.meta.url), "utf8"))).filter(d => d.system);
const strip = h => String(h ?? "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
const lock = JSON.parse(fs.readFileSync(new URL("../build/site.lock", import.meta.url), "utf8"));
assert.ok(lock.books.HB.localeCompare("0.10.131", undefined, { numeric: true }) >= 0);
const dm = strip(pack("class-features").find(d => d.name === "Divine Mount").system.description);
assert.doesNotMatch(dm, /with maximum HP/);
assert.match(dm, /24 HP plus twice your Paladin level/);
const C = await import("../arneyan/module/companions.mjs");
assert.equal(C.companionStats("divineMount", null, {})["system.attributes.hp.max"], 26);
const kits = pack("kits");
const gp = n => kits.find(k => k.name === n).system.features.find(f => /^Granted Power/.test(f.name));
assert.equal(gp("Deity: Abadar (Cleric)").uses.formula, "1:1, 9:2", "a row's own 9th-level line comes with the second use");
assert.equal(gp("Deity: Selûne (The Moonlit Veils) (Cleric)").uses.formula, undefined, "Selûne's replaces it");
console.log("books0228 ok");
