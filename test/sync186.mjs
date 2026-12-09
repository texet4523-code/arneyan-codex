// 0.10.186 (Kieran, 9 Dec): a feature shows your level's number and follows you as you level; rules terms get a hover
// card with the book's entry and a Read more link to the rule on the wiki.
import assert from "node:assert/strict";
import fs from "node:fs";
import "./harness.mjs";
for (const k of ["Actor", "Item", "Combatant", "ChatMessage"]) globalThis[k] ??= class {};
globalThis.Hooks ??= { on() {}, once() {}, callAll() {} };
const L = await import("../arneyan/module/levelnow.mjs");
const T = await import("../arneyan/module/text.mjs");
const H = await import("../arneyan/module/hovercard.mjs");
const G = await import("../arneyan/module/glossary-data.mjs");
const dir = new URL("../packs-src/class-features/", import.meta.url);
const feats = fs.readdirSync(dir).map(f => JSON.parse(fs.readFileSync(new URL(f, dir), "utf8"))).filter(d => d.system);
const F = n => feats.find(f => f.name === n);
const chips = (n, lvl) => { const f = F(n); return [...L.chipRuns(f.system.description, lvl, f.system.level || 1, L.itemTables(f.system, lvl, n)).matchAll(/arn-now-chip[^>]*>\(yours: ([^)]*)\)/g)].map(m => m[1]); };

// Exploit: the book gives 1st and 17th; the table between them comes from the feature itself.
assert.deepEqual(chips("Exploit", 1), ["1d6"]);
assert.deepEqual(chips("Exploit", 5), ["2d6"]);
assert.deepEqual(chips("Exploit", 13), ["3d6"]);
assert.match(L.nowLine(L.itemTables(F("Exploit").system, 5, "Exploit"), 5), /At your level \(5th\):<\/strong> Exploit <strong>2d6<\/strong>/);
// Runs written out in full, a value before the run, a "rising to", a count.
assert.deepEqual(chips("Eldritch Blast", 4), ["1d8"]);
assert.deepEqual(chips("Eldritch Blast", 11), ["3d8"]);
assert.deepEqual(chips("Hex (Wisdom)", 9), ["3d6"]);
assert.deepEqual(chips("Patron Favour", 5), ["2"]);
assert.deepEqual(chips("Hunter's Edge", 5), ["+1"]);
assert.deepEqual(chips("Hunter's Edge", 15), ["+3"]);
// Steps that add on aren't a table: no chip.
assert.deepEqual(chips("Command (Charisma)", 9), []);
assert.equal(F("Cauldron Brews") && chips("Cauldron Brews", 9).length, 1, "brews 4 at 9th; the recipes' '2 more at 5th' gets none");
// The book's words stay as written.
assert.equal(L.chipRuns(F("Exploit").system.description, 5, 1, []).replace(/ <span class="arn-now-chip"[^>]*>[^<]*<\/span>/g, ""), F("Exploit").system.description);
assert.equal(L.textRuns("Deals 2d6 fire; at 5th level you learn a new trick.").length, 0);

// Off a character, and a levelled spell (its "at 5th" is a slot level): as written.
assert.equal(L.withLevelNow("<p>1d6 at 1st level, rising to 4d6 at 17th</p>", { type: "ability", system: {} }), "<p>1d6 at 1st level, rising to 4d6 at 17th</p>");
const pc = { type: "character", system: { level: 7 }, items: [{ type: "class", name: "Rogue", system: { levels: 7 } }] };
const exploit = { type: "ability", name: "Exploit", actor: pc, system: F("Exploit").system };
assert.equal(L.nowLevel(exploit), 7);
assert.match(L.withLevelNow(exploit.system.description, exploit), /\(yours: 2d6\)/);
assert.equal(L.withLevelNow("<p>8d6 at 3rd level and 10d6 at 5th</p>", { type: "spell", actor: pc, system: { level: 3 } }), "<p>8d6 at 3rd level and 10d6 at 5th</p>");

// Rules terms: Restrained gets a card; not inside a link, a roll or a heading; Read more goes to the wiki.
const h = T.glossaryTerms('<p>Advantage if it is <strong>Restrained</strong> or Prone. <a href="x">Restrained</a> [[/r 1d6]]{Prone}</p><h3>Prone</h3>');
assert.match(h, /<strong><span class="arn-term" data-term="Restrained">Restrained<\/span><\/strong>/);
assert.match(h, /<span class="arn-term" data-term="Advantage">Advantage<\/span>/);
assert.equal((h.match(/data-term="Prone"/g) ?? []).length, 1, "only the words' Prone");
assert.match(h, /<a href="x">Restrained<\/a>/);
assert.equal(T.glossaryTerms(h), h, "marking twice changes nothing");
assert.equal(G.GLOSSARY.Restrained.url, "https://arneyan-wiki.pages.dev/#/rules/book/HB/the-core-rules/conditions");
assert.match(G.GLOSSARY.Prone.d, /melee attacks have Advantage/, "Prone's card carries the Prone rules, not 'See Prone, above'");
const card = H.termCard("Restrained");
assert.match(card, /Speed 0/);
assert.match(card, /<a class="arn-hc-more" href="https:\/\/arneyan-wiki\.pages\.dev\/#\/rules\/book\/HB\/the-core-rules\/conditions" target="_blank"/);
assert.equal(H.termCard("Nonsense"), "");
// The review's points: the Save DCs stay one piece for their own enricher; "Burning Hands" is a spell; another
// track's sample points get no chip; "+1 die at 5th, 11th and 17th"; "+1 damage. ... Improves to +2 at 7th"; signs.
assert.equal(T.glossaryTerms("<p>Ancestry Save DC, Strength; Class Save DC, using Charisma.</p>"), "<p>Ancestry Save DC, Strength; Class Save DC, using Charisma.</p>");
assert.doesNotMatch(T.glossaryTerms("<p>Burning Hands</p>"), /arn-term/);
assert.deepEqual(chips("Battle Priest", 13), []);
assert.deepEqual(chips("Killer's Precision", 5), ["+1"]);
const sp = fs.readdirSync(new URL("../packs-src/spells/", import.meta.url)).map(f => JSON.parse(fs.readFileSync(new URL(`../packs-src/spells/${f}`, import.meta.url), "utf8"))).filter(d => d.system);
const bolt = sp.find(x => x.name === "Fire Bolt");
assert.deepEqual([...L.chipRuns(bolt.system.description, 11, 1, []).matchAll(/\(yours: ([^)]*)\)/g)].map(m => m[1]), ["3d6"]);
const bs = F("Backstab");
assert.match(L.nowLine(L.itemTables(bs.system, 5, "Backstab"), 5), /Backstab <strong>×3<\/strong>/);
assert.equal(L.itemTables(F("Dead Aim").system, 5, "Dead Aim").length, 1, "one table, however it's written");
assert.match(L.chipRuns("<p>2 at 4th</p><p>3 at 8th</p>", 9), /^<p>2 at 4th<\/p><p>3 at 8th<\/p>$/, "paragraphs don't run together");
// Two powers with the same dice stay two (Fallen Light: fire and Far Realm Rift); a Warlock sees his own Path's.
const ppp = F("Path, Patron and Pact");
const labels = L.itemTables(ppp.system, 9, ppp.name).map(t => t.label);
assert.ok(labels.includes("Fallen Light: fire") && labels.includes("Far Realm Rift: damage"), labels.join(" · "));
const mine = ppp.system.activities.filter(a => /^Far Realm/.test(a.name));
assert.deepEqual(L.itemTables(ppp.system, 9, ppp.name, mine).map(t => t.label), ["Far Realm Rift: damage"]);
assert.doesNotMatch(T.glossaryTerms("<p>Mira's Burning Fireball</p>"), /arn-term/);
// tidyDescription carries both.
assert.match(T.tidyDescription(exploit.system.description, exploit), /arn-now[\s\S]*arn-term/);
console.log("sync186 ok");
