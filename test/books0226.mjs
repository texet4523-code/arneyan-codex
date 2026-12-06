// HB 0.10.125 to 0.10.127 (R-S66, K377, K378): Crushing Blow and Overlapping Shields clarified; the skirmish and
// specialist classes reworded to the Rules Voice.
import assert from "node:assert/strict";
import fs from "node:fs";
import "./harness.mjs";
const pack = dir => fs.readdirSync(new URL(`../packs-src/${dir}/`, import.meta.url)).filter(f => /^items_/.test(f))
  .map(f => JSON.parse(fs.readFileSync(new URL(`../packs-src/${dir}/${f}`, import.meta.url), "utf8"))).filter(d => d.system);
const strip = h => String(h ?? "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
const lock = JSON.parse(fs.readFileSync(new URL("../build/site.lock", import.meta.url), "utf8"));
assert.ok(lock.books.HB.localeCompare("0.10.127", undefined, { numeric: true }) >= 0);
const kits = Object.fromEntries(pack("kits").map(k => [k.name, k]));
const kf = (kit, n) => kits[kit].system.features.find(x => x.name === n);

/* K378: Crushing Blow rerolls each 1 or 2 once (the reroll rule, value 2); Overlapping Shields one chosen ally. */
const heavy = Object.keys(kits).find(n => /^Heavy Hand/.test(n));
assert.match(strip(kf(heavy, "Crushing Blow").description), /[Rr]eroll each 1 or 2 on a two-handed weapon's damage dice once, and use the new roll/);
const sw = Object.keys(kits).find(n => /^Shield-Wall/.test(n));
assert.match(strip(kf(sw, "Overlapping Shields").description), /one adjacent ally you choose at the start of your turn/);
assert.deepEqual((kf(sw, "Overlapping Shields").rules ?? []).map(r => [r.key, Number(r.value)]), [["adv.against.ranged", -1]], "yours by itself; the ally by hand");

/* The Veiled Gatherer's Decipher Script names its attribute now. */
const vg = Object.keys(kits).find(n => /^Veiled Gatherer/.test(n));
assert.ok(kf(vg, "Decipher Script (Intelligence)"));

/* The Beast Master's companion preset says what the book says. */
const C = await import("../arneyan/module/companions.mjs");
assert.match(C.COMPANION_PRESETS.rangerCompanion.text, /Its Level is half your Ranger level/);
assert.doesNotMatch(C.COMPANION_PRESETS.rangerCompanion.text, /Hit Dice|own initiative|costs your action/);
/* Deity powers: daily dice gain one at 5th, 11th and 17th; a once-per-day power twice from 9th. */
const deity = n => pack("kits").find(k => k.name === n).system.features.find(f => /^Granted Power/.test(f.name));
assert.equal(deity("Deity: Akadi (Cleric)").damage, "(3+min(3, floor((@cl+1)/6)))d6");
assert.deepEqual([deity("Deity: Akadi (Cleric)").uses.per, deity("Deity: Akadi (Cleric)").uses.formula], ["day", "1:1, 9:2"]);
assert.equal(deity("Deity: Bahamut (Cleric)").damage, "(2+min(3, floor((@cl+1)/6)))d6");
assert.equal(deity("Deity: Torm (The Enduring Duty) (Paladin)").uses.formula, "1:1, 9:2");
assert.equal(deity("Deity: Akadi (Paladin)").save, "", "a Smite rider with no save");
console.log("books0226 ok");
