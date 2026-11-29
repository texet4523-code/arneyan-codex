// HB 0.10.98 and M&T 0.10.94 in the system (0.10.141, S-F15): K325 to K332, the Lidless Codex, R-F54's terrain card,
// and C32's kit replacements (R-F57).
import assert from "node:assert/strict";
import fs from "node:fs";
import "./harness.mjs";

const read = dir => fs.readdirSync(new URL(`../packs-src/${dir}/`, import.meta.url)).filter(f => f.endsWith(".json"))
  .map(f => JSON.parse(fs.readFileSync(new URL(`../packs-src/${dir}/${f}`, import.meta.url), "utf8"))).filter(d => d.system);
const cf = read("class-features"), kits = read("kits"), classes = read("classes"), feats = read("feats"), eq = read("equipment");
const feat = (n, c) => { const f = cf.find(i => i.name === n && (!c || i.system.className === c)); assert.ok(f, `${n} (${c})`); return f; };
const act = (f, n) => f.system.activities.find(a => a.name === n);

// Renamed in place: same ids, and the world update renames copies.
const M = await import("../arneyan/module/migrate.mjs");
for (const [name, cls, id, old] of [["Master of the Dead", "Necromancer", "wUDfID3GbQaDq2OG", "Raise the Dead"], ["Perfect Ambush", "Assassin", "Sqxt8w1xDKWpnqaM", "Surprise"],
  ["Turn the Outsider", "Cleric", "EZ6s3ZMJSTaAoxcI", "Banish"], ["Layered Illusion", "Illusionist", "4RUJYI92Q1s68PWA", "Quickened Illusion"],
  ["Patron's Curse", "Witch", "lLoBEobcT6Ny5jhw", "Patron Boon (Curse)"], ["Patron's Change", "Witch", "86ZftZ9zHtUjJ2lv", "Patron Boon (Physical Change)"],
  ["Killer's Step", "Assassin", "ILGtErOpERx5YO3t", "Shadow Step"]]) {
  assert.equal(feat(name, cls)._id, id, name);
  const rn = M.RENAMED_FEATURES[`Compendium.arneyan.class-features.Item.${id}`];
  assert.ok(rn && [rn[0]].flat().includes(old) && rn[1] === name, `${old} -> ${name}`);
}
const sc = read("spells").find(s => s.name === "Stumbling Curse");
assert.ok(sc && !read("spells").some(s => s.name === "Hex of Stumbling"));
assert.deepEqual(M.RENAMED_FEATURES[`Compendium.arneyan.spells.Item.${sc._id}`], [["Hex of Stumbling"], "Stumbling Curse"]);
assert.equal(M.CLASS_REWORK, "0.10.141");

// Levels: War Magic at 2nd (K327 F11); Hag's Vigour stays at 1st (the Hit Die gives it; its heading sits under 8th).
assert.equal(feat("War Magic", "Spellblade").system.level, 2);
assert.equal(feat("Hag's Vigour", "Witch").system.level, 1);
assert.ok(classes.find(c => c.name === "Witch").system.features.some(f => f.name === "Hag's Vigour" && f.level === 1));

// Battle Priest slots: one row below (two from 7th), never above 7th-level slots.
const cleric = classes.find(c => c.name === "Cleric").system.slotTable, bp = classes.find(c => c.name === "Cleric (Battle Priest)").system.slotTable;
assert.deepEqual(bp[0], cleric[0], "1st: the 1st-level row (never lower)");
assert.deepEqual(bp[4].slice(1), [...cleric[3].slice(1, 8), 0, 0], "5th: the 4th-level row");
assert.deepEqual(bp[6].slice(1), [...cleric[4].slice(1, 8), 0, 0], "7th: two below");
assert.ok(bp.every(r => r[8] === 0 && r[9] === 0), "never above 7th");
assert.ok(bp.every((r, i) => r[0] === cleric[i][0]), "cantrips unchanged");
assert.deepEqual(M.slotTableFrom({ system: { slotTable: [[1]] } }, { system: { slotTable: [[2]] } }), { "system.slotTable": [[2]] });
assert.deepEqual(M.slotTableFrom({ system: { slotTable: [[2]] } }, { system: { slotTable: [[2]] } }), {});

// Monk: Deflect turns missiles only (K325 F3); Parrying Stance scales; Untouchable is a plain miss.
const O = await import("../arneyan/module/outofturn.mjs");
assert.equal(O.TESTS.deflect({ items: [] }, { melee: true }), false);
assert.ok(!/melee attack too|or a melee attack/.test(act(feat("Deflect (Dexterity)", "Monk"), "Deflect").text));
assert.match(act(feat("Parrying Stance", "Monk"), "Parrying Stance").text, /\{1:1, 6:2, 11:3, 16:4, 20:5\}/);
assert.ok(!/Deflect that succeeds/.test(act(feat("Untouchable", "Monk"), "Untouchable").text));

// Rogue Exploit: an ally within 5ft, no flanking (K327 F10).
const T = await import("../arneyan/module/turns.mjs");
assert.ok(feat("Exploit", "Rogue").system.rules.some(r => /within 5ft of one of your allies/.test(r.when ?? "")));
assert.ok(!/flanked/.test(fs.readFileSync(new URL("../arneyan/module/turns.mjs", import.meta.url), "utf8").split("export function openings")[1].split("\n}\n")[0]), "no flanking in Exploit's openings");

// Feats and kit numbers.
const fe = n => feats.find(f => f.name === n).system;
assert.equal(fe("Battlefield Medic").uses.formula, "max(1, @wis.mod)");
assert.ok(fe("Weapon Master").rules.some(r => r.key === "damage" && String(r.value) === "1:1, 7:2"));
assert.ok(!fe("Healer").activities?.length, "Healer: no free cast");
assert.equal(feat("Spark Caster", "Artificer").system.damageType, "lightning");
assert.ok(!feat("Divine Monolith", "Cleric").system.rules.some(r => r.key === "adv.save" && r.value === "15:1"), "no Advantage on all saves at 15th");
assert.ok(feat("Survival Instincts (Wisdom)", "Ranger").system.rules.some(r => /can't be surprised/.test(r.value)));
const kitF = (k, n) => kits.find(x => x.name === k).system.features.find(f => f.name === n);
assert.ok(!kitF("Hermit (Monk)", "Unshaken Mind").rules.some(r => r.key === "adv.save"), "no early Iron Mind");
assert.match(kitF("Sharpshooter (Fighter)", "Dead Reckoning").rules[0].value, /ignore half cover \(not three-quarters cover\)/);
assert.ok(kitF("Shield-Wall (Fighter)", "Overlapping Shields").rules.some(r => r.key === "adv.against.ranged"));
assert.match(act(feat("Channel Divinity (Charisma)", "Paladin"), "Smite").text, /Smites and spends a use, unless you choose not to/);
const mm = feat("Metamagic", "Sorcerer").system.activities.find(a => a.name === "Free Metamagic");
assert.equal(mm.per, "encounter"); assert.equal(mm.cost, 0);
const C = await import("../arneyan/module/companions.mjs");
assert.equal(C.companionStats("birthrightMount", { system: {}, items: [{ type: "class", name: "Knight", system: { levels: 5 } }] })["system.attributes.hp.max"], 25, "15 + twice the Knight level");
console.log("OK HB 0.10.98 classes");

// C32 (R-F57): a kit's feature of a base feature's name replaces it (no second copy).
for (const k of ["Draconic (Sorcerer)", "Alchemist (Artificer)"]) {
  const f = kits.find(x => x.name === k).system.features.find(x => x.replaces);
  assert.ok(f && f.replaces === f.name, k);
}
const S = await import("../arneyan/module/sheets.mjs");
{
  const items = [{ id: "c", type: "class" }, { id: "k", type: "kit" }, { id: "a", type: "ability", name: "Bloodline Ability", flags: { arneyan: { grantedBy: "c" } } },
    { id: "b", type: "ability", name: "Bloodline Ability", flags: { arneyan: { grantedBy: "k" } } }, { id: "d", type: "ability", name: "Metamagic", flags: { arneyan: { grantedBy: "c" } } }];
  assert.deepEqual([...S.replacedByKit(items)], ["a"]);
}
console.log("OK kit replacements");

// M&T 0.10.94: the Lidless Codex is a Secret card.
const TR = await import("../arneyan/module/treasure.mjs");
assert.ok(TR.SECRETS.includes("The Lidless Codex") && eq.some(e => e.name === "The Lidless Codex"));
console.log("OK the Lidless Codex");

// R-F54 (K310): the terrain card's spotted distance and the twists' Codex rules.
const TE = await import("../arneyan/module/terrain.mjs");
assert.deepEqual((({ text, n, feet }) => ({ text, n, feet }))(await TE.rollSpotted("Forest", { roll: async () => 7 })), { text: "2d6 × 10ft", n: 7, feet: 70 });
assert.equal((await TE.rollSpotted("Swamp", { roll: async () => 5 })).feet, 50, "Swamp is the Codex's Swamp and marsh");
assert.equal((await TE.rollSpotted("Underground")).feet, null);
for (const [twist, title] of [["Sucking mud", "Sucking mud"], ["Channels", "Hidden drop-offs and channels"], ["Sinking sand", "Sinking sand"], ["Lake ice", "Lake ice and snow crust"], ["Snowfield", "Lake ice and snow crust"]]) {
  const r = await TE.twistRule(twist);
  assert.equal(r?.title, title, twist);
}
assert.ok((await TE.twistRule("Sinking sand")).lines.some(l => /Strength check \(Moderate, DC 12; Hard, DC 15/.test(l)));
assert.equal(await TE.twistRule("Fog"), null);
const html = TE.cardHtml({ terrain: "Swamp", band: "1-4", pl: 3, n: 2, deadly: false, label: "Bog", foes: [], book: false,
  twist: { n: 1, name: "Sucking mud", axis: "hazard", text: "..." }, twistRule: await TE.twistRule("Sucking mud"), spotted: { text: "2d6 × 10ft", n: 6, feet: 60, note: "x" } }, null);
assert.ok(html.includes("Spotted at:") && html.includes("60ft") && html.includes("Sucking mud</strong> (the Codex)"));
console.log("OK terrain card");
