// 0.10.170: books HB 0.10.138 / M&T 0.10.105 (R-S69 to R-S77) and the TAC playtest's table bugs (F-B21).
import assert from "node:assert/strict";
import fs from "node:fs";
import "./harness.mjs";
for (const k of ["Actor", "Item", "Combatant", "ChatMessage", "TokenDocument"]) globalThis[k] ??= class {};
const dir = p => new URL(`../packs-src/${p}/`, import.meta.url);
const docs = p => fs.readdirSync(dir(p)).filter(f => f.endsWith(".json")).map(f => JSON.parse(fs.readFileSync(new URL(f, dir(p)), "utf8")));
const monsters = docs("monsters").filter(m => Array.isArray(m.items));
const mon = n => monsters.find(m => m.name === n);

// R-S75: the Minotaur's axe or gore, one or the other.
const mino = mon("Minotaur");
const gore = mino.items.find(i => i.name === "Gore");
assert.match(gore.system.description, /instead of<\/strong> the two-handed axe/);
assert.ok(!/instead of/.test(mino.items.find(i => i.name === "Two-handed axe").system.description ?? ""));
// "and" attacks stay both each round: no note.
const both = monsters.filter(m => m.items.some(i => i.type === "weapon")).length;
const noted = monsters.filter(m => m.items.some(i => /instead of<\/strong>/.test(i.system?.description ?? ""))).length;
assert.ok(noted > 10 && noted < both / 2, `${noted} of ${both}`);

// R-S73: sunlight rules carry string values.
for (const m of monsters) for (const i of m.items) for (const r of i.system?.rules ?? []) assert.equal(typeof r.value === "number", false, `${m.name} > ${i.name}`);

// R-S77: Brew Formula at the end of a long rest (the dialog says so).
const art = fs.readFileSync(new URL("../arneyan/module/artificer.mjs", import.meta.url), "utf8");
assert.match(art, /Brew at the end of a long rest/);

// F-B21 (9): Backstab's multiplied dice; Exploit and Sneak Attack name theirs.
const R = await import("../arneyan/module/riders.mjs");
assert.equal(R.multipliedDice("1d4", 3), "3d4");
assert.equal(R.multipliedDice("2d6+1d4", 2), "4d6+2d4");
assert.equal(R.doubledDice("1d8"), "2d8");
const act = (name, extra) => ({ name, ...extra });
const feat = (name, activities) => ({ type: "ability", name, system: { activities }, availableActivities: activities });
const rogue = (lvl, feats) => ({ type: "character", items: [{ type: "class", name: "Rogue", system: { levels: lvl } }, ...feats], getFlag: () => null, system: {} });
const dagger = { name: "Dagger", type: "weapon", system: { damage: "1d4+3", damageType: "piercing", traits: "finesse, light, thrown" } };
const club = { name: "Club", type: "weapon", system: { damage: "1d6+3", damageType: "bludgeoning", traits: "" } };
const backstab = feat("Backstab", [act("Backstab", { kind: "note", text: "Once per round ... multiply the weapon's damage dice by 3. A Backstab counts as an Exploit." })]);
const exploit = feat("Exploit", [act("Exploit damage", { kind: "damage", formula: "2d6", text: "Add to the weapon's damage." })]);
const list = R.ridersFor(rogue(5, [backstab, exploit]), dagger, null, { melee: true });
const bs = list.find(r => r.key === "backstab");
assert.ok(bs && bs.mult === 3 && bs.doubled, "Backstab on a finesse dagger");
assert.match(bs.label, /×3 weapon dice \(3d4\)/);
assert.ok(!(bs.joins ?? []).includes("exploit"), "not with Exploit");
assert.equal(list.find(r => r.key === "exploit").label, "Exploit dice (+2d6)");
assert.ok(!R.ridersFor(rogue(5, [backstab]), club, null, { melee: true }).some(r => r.key === "backstab"), "no Backstab with a club");
assert.ok(!R.ridersFor(rogue(5, [backstab]), dagger, null, { melee: false }).some(r => r.key === "backstab"), "nor at range");

// F-B21 (1): a summons, a companion and a player's own creature act right after their leader.
const S = await import("../arneyan/module/summons.mjs");
const owner = { id: "u1", isGM: false, character: { id: "pc1" } };
game.users = { contents: [owner, { id: "gm", isGM: true }] };
const pcCb = { id: "cbPC", actorId: "pc1", actor: { type: "character" }, initiative: 15 };
const fight = cbs => ({ combatants: Object.assign([...cbs], { find: Array.prototype.find }) });
const npc = (flags = {}, owned = false) => ({ type: "npc", flags: { arneyan: flags }, testUserPermission: u => owned && u.id === "u1" });
let combat = fight([pcCb]);
const cbOf = actor => { const c = { id: "x", actor, parent: combat }; combat.combatants.push(c); return c; };
assert.equal(S.leaderOf(cbOf(npc({ summoned: { casterUuid: "Actor.pc1" } })))?.id, "cbPC", "a summons");
assert.equal(S.leaderOf(cbOf(npc({ companion: { master: "pc1" } })))?.id, "cbPC", "a companion");
assert.equal(S.leaderOf(cbOf(npc({}, true)))?.id, "cbPC", "a Phantasm made by hand, owned by the player");
assert.equal(S.leaderOf(cbOf(npc({}, false))), null, "a monster follows nobody");
assert.equal(S.leaderOf(cbOf({ type: "character", flags: {} })), null, "a character follows nobody");

// F-B21 (6) and (4): Unconscious adds Prone; a dead monster's token hidden by default.
const F = await import("../arneyan/module/fallen.mjs");
game.settings = { get: () => { throw new Error("not registered"); } };
assert.equal(F.deadTokenMode(), "hide", "hide by default");
const fallen = fs.readFileSync(new URL("../arneyan/module/fallen.mjs", import.meta.url), "utf8");
assert.match(fallen, /has\(effect, "unconscious"\)[\s\S]*toggleCondition\(actor, "prone", true\)/);

// F-B21 (7): monsters have an Inventory tab and coins.
const sheets = fs.readFileSync(new URL("../arneyan/module/sheets.mjs", import.meta.url), "utf8");
assert.match(sheets, /\["spells", "Spells"\], \["gear", "Inventory"\], \["effects", "Effects"\], \["bio", "Description"\]/);
const models = fs.readFileSync(new URL("../arneyan/module/data/actor-models.mjs", import.meta.url), "utf8");
assert.ok(models.slice(models.indexOf("class NpcData")).includes("currency: new SchemaField"));
const hbs = fs.readFileSync(new URL("../arneyan/templates/actor/actor-sheet.hbs", import.meta.url), "utf8");
const gearAt = hbs.indexOf('data-tab="gear"');
assert.ok(hbs.lastIndexOf("{{/if}}", gearAt) > hbs.lastIndexOf("{{#if isCharacter}}", gearAt), "the Inventory tab is outside the characters-only block");

// F-B21 (8): the GM's selection comes before an old target.
const chat = fs.readFileSync(new URL("../arneyan/module/chat.mjs", import.meta.url), "utf8");
assert.match(chat, /function targetedThenSelected\(message = null, \{ quiet = false \} = \{\}\)[\s\S]{0,600}game\.user\.isGM/);
// R-S78 (HB v0.10.139): at most 3 Luck on one roll.
const rolls = fs.readFileSync(new URL("../arneyan/module/rolls.mjs", import.meta.url), "utf8");
assert.match(rolls, /export const LUCK_PER_ROLL = 3;/);
assert.match(rolls, /const room = LUCK_PER_ROLL - \(Number\(flags\.luckBurned\) \|\| 0\)/);
// Review: a player's companion, familiar or summons is never hidden as a dead monster.
assert.match(fallen, /actor\.hasPlayerOwner \|\| f\.companion \|\| f\.summoned/);
// Review: the "instead of" note names every attack made together before the "or".
assert.ok(monsters.some(m => m.items.some(i => /instead of<\/strong> the [a-z ]+ and the /.test(i.system?.description ?? ""))));
console.log("release170: ok");
