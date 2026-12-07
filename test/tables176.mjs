// 0.10.176: progression tables at hand (Kieran, 7 Dec), and level-table dice in bold stay words.
import assert from "node:assert/strict";
import fs from "node:fs";
import "./harness.mjs";
const T = await import("../arneyan/module/text.mjs");
const ex = "<p>an extra Exploit die (<strong>1d6</strong> at 1st level, rising to <strong>4d6</strong> at 17th: see the Rogue Progression Table). Asleep for <strong>1d4</strong> rounds.</p>";
const out = T.tidyDescription(ex);
assert.ok(!out.includes("[[/r 1d6]]") && !out.includes("[[/r 4d6]]"), "bold level-table dice stay words");
assert.ok(out.includes("[[/r 1d4]]{1d4}"), "other dice still roll");
assert.ok(out.includes('<a class="arn-prog-link" data-class="Rogue">Rogue Progression Table</a>'));
assert.equal(T.progressionLinks('<a href="x">the Rogue Progression Table</a>'), '<a href="x">the Rogue Progression Table</a>', "not inside a link");
// The book's level tables from the class text, the row in force marked.
const C = await import("../arneyan/module/classinfo.mjs");
const rogue = JSON.parse(fs.readFileSync(new URL(`../packs-src/classes/${fs.readdirSync(new URL("../packs-src/classes/", import.meta.url)).find(f => f.startsWith("items_Rogue_"))}`, import.meta.url), "utf8"));
const tabs = C.bookTables(rogue.system.description, 6);
assert.equal(tabs.length, 1, "only the Backstab and Exploit table (not the traits or You gain tables)");
assert.match(tabs[0].title, /Rogue Progression Table/);
assert.match(tabs[0].html, /<tr class="arn-ci-now"><td>5<\/td>/, "5th-level row in force at 6th");
assert.match(fs.readFileSync(new URL("../arneyan/templates/apps/class-info.hbs", import.meta.url), "utf8"), /each progression/);
console.log("tables176: ok");
