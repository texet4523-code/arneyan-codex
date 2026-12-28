// 0.10.215: R-S125 (HB 0.10.194 to 0.10.197, K466 to K469): the class, ancestry and feat checks.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import "./harness.mjs";
const root = new URL("..", import.meta.url).pathname;
const pack = p => fs.readdirSync(path.join(root, "packs-src", p)).filter(f => f.endsWith(".json")).map(f => JSON.parse(fs.readFileSync(path.join(root, "packs-src", p, f))));
const clone = v => JSON.parse(JSON.stringify(v));
const kits = pack("kits").filter(k => k.type === "kit"), feats = pack("feats"), cf = pack("class-features"), ancs = pack("ancestries").filter(a => a.type === "ancestry"), spells = pack("spells");
const kit = n => kits.find(k => k.name.startsWith(n)), f = (n, x) => kit(n).system.features.find(y => y.name === x);
for (const k of ["Actor", "Item", "Combatant"]) globalThis[k] ??= class {};
const M = await import("../arneyan/module/migrate.mjs");
const W = await import("../arneyan/module/wizard.mjs");
const O = await import("../arneyan/module/outofturn.mjs");
const R = await import("../arneyan/module/rolls.mjs");
const P = await import("../arneyan/module/progression.mjs");
const { OLD_WORDS, OLD_SLOTS } = await import("../arneyan/module/old-words.mjs");

/* The gods' perks: no Advantage the new words don't give. */
for (const k of kits.filter(k => k.name.startsWith("Deity: "))) {
  const p = k.system.features[0], text = p.description.replace(/<[^>]+>/g, " ");
  for (const r of p.rules ?? []) if (r.key.startsWith("adv.")) assert.match(text, /Advantage/, `${k.name}: ${r.key}`);
}
assert.deepEqual(f("Deity: Daeric Khyrmin (The Phoenix Prince) (Paladin)", "Perk (Daeric Khyrmin)").rules.map(r => r.when), ["vs charm"]);
assert.equal(f("Deity: Shar (Cleric)", "Perk (Shar)").uses.per, "day");
const sword = f("Deity: Kord (The Brawler) (Cleric)", "Domain Power (The Sword)");
assert.match(sword.applies[0].rules.find(r => r.key === "damage").when, /^the first melee hit you land each round/);
const lantern = f("Deity: Mystra (The Woven Turn) (Paladin)", "Order Power (The Holy Order of the Lantern)");
assert.ok(lantern.save === "will" && lantern.applies[0].rules[0].key === "no.cast");
const dawn = f("Deity: Lathander (The Dawning Light) (Paladin)", "Order Power (The Holy Order of the Dawn)");
assert.equal(dawn.activities[0].formula, "@cl + @cha.mod");
for (const k of kits.filter(k => /^Deity: .*\(Paladin\)$/.test(k.name))) assert.ok(!/gain one more die/.test(k.system.features[1].description), k.name);

/* Kits. */
for (const [n, st] of [["Patron: Baba Yaga", "slowed"], ["Patron: Old Mossmaw", "addled"], ["Patron: Vashtira", "dazed"]]) assert.deepEqual(f(n, "Patron Curse").applies[0].statuses, [st]);
assert.ok(f("Tree-Speaker", "Voice of the Grove").activities.some(a => a.kind === "spell" && a.formula === "Barkskin"));
assert.ok(!f("Tree-Speaker", "Voice of the Grove").rules.some(r => r.key.startsWith("uses.extra")));
assert.equal(f("Wandering Blade", "Passing Strike").uses.formula, "1:1, 9:2");
for (const k of kits) for (const x of k.system.features) for (const a of x.activities ?? []) if (a.kind === "spell") assert.ok(spells.some(s => s.name === a.formula), a.formula);

/* Hard to Kill: once a round, 2d6 from 9th. */
{
  const htk = { id: "h", type: "ability", name: "Hard to Kill", system: { uses: { max: 0, value: 0 }, activities: [] } };
  const monk = lvl => ({ id: "m", uuid: "Actor.m", flags: {}, system: {}, items: [{ type: "class", name: "Monk", system: { levels: lvl } }, htk] });
  const ev = { on: "hurt", self: true };
  assert.equal(O.optionsFor(monk(3), ev, O.TESTS).find(o => o.item === htk).reduce, "1d6 + @wis.mod");
  assert.equal(O.optionsFor(monk(9), ev, O.TESTS).find(o => o.item === htk).reduce, "2d6 + @wis.mod");
  const old = globalThis.game.combats, spent = monk(9);
  globalThis.game.combats = { contents: [{ id: "c", round: 2, started: true, active: true, combatants: [{ actor: spent }] }] };
  spent.flags = { arneyan: { ootOnce: { hardToKillCut: "c.2" } } };
  assert.ok(!O.optionsFor(spent, ev, O.TESTS).some(o => o.item === htk), "used this round");
  spent.flags.arneyan.ootOnce.hardToKillCut = "c.1";
  assert.ok(O.optionsFor(spent, ev, O.TESTS).some(o => o.item === htk), "back the next round");
  globalThis.game.combats = old;
}

assert.equal(O.onceNo("c.3", "c.2", "c.4"), "", "a hit at the end of a round, answered in the next");
assert.ok(O.onceNo("c.3", "c.3", "c.4") && O.onceNo("c.3", "c.4", "c.4") && O.onceNo("c.3", undefined, "c.5") && O.onceNo("c.3", "", "d.1"));
{
  const A = await import("../arneyan/module/auras.mjs"), auras = cf.find(x => x.name === "Auras").system.auras;
  const pal = (lvl, perk, cls = "", defs = auras) => ({ system: {}, effects: [], items: [{ type: "class", name: "Paladin", system: { levels: lvl } }, { id: "a", type: "ability", name: "Auras", system: { className: "Paladin", auras: defs } }, ...(perk ? [{ type: "ability", name: perk, system: { className: cls } }] : [])] });
  const at = (...a) => A.aurasOf(pal(...a)).find(x => x.def.key === "devotion")?.radius;
  assert.deepEqual([at(9), at(9, "Perk (Torm)"), at(15, "Perk (Torm)"), at(9, "Perk (Torm)", "Deity: Torm (Cleric)"), at(9, "", "", auras.map(d => ({ ...d, radius: 5 })))], [10, 30, 50, 10, 5]);
}

/* Fated Survivor: burned Luck stops at 1, once a session. */
{
  const feat = left => ({ type: "feat", name: "Fated Survivor", system: { uses: { per: "session", max: 1, value: left } } });
  const a = (luck, left) => ({ system: { luck: { value: luck } }, items: [feat(left)] });
  assert.deepEqual([R.luckAfterBurn(a(3, 1), 3).value, R.luckAfterBurn(a(3, 0), 3).value, R.luckAfterBurn(a(4, 1), 3).value], [1, 0, 1]);
  assert.equal(R.luckAfterBurn(a(4, 1), 3).feat, null, "not spent when it isn't needed");
  assert.equal(feats.find(x => x.name === "Fated Survivor").system.uses.per, "session");
  assert.ok(feats.find(x => x.name === "Iron Constitution").system.rules.some(r => r.key === "resist" && r.value === "poison 5"));
}

/* Home-Made Spell. */
{
  const ball = { damage: "8d6", damageType: "fire", range: "Range 150ft", components: "V, S, M (bat guano, sulphur)" };
  assert.deepEqual(W.homeMadeSystem(ball, ["cold", "range"]), { damageType: "cold", range: "Range 300ft" });
  assert.deepEqual(W.homeMadeSystem(ball, ["quiet"]), { components: "S, M (bat guano, sulphur)" });
  assert.deepEqual(W.homeMadeSystem(ball, ["still"]), { components: "V, M (bat guano, sulphur)" });
  assert.deepEqual(W.homeMadeSystem(ball, ["still", "quiet"]), { components: "M (bat guano, sulphur)" });
  assert.equal(W.homeMadeSystem({ components: "V" }, ["quiet"]).components, "");
  assert.ok(W.homeMadeNo({ range: "Touch" }, "range") && W.homeMadeNo({ range: "Self" }, "range") && W.homeMadeNo({ damage: "" }, "acid") && W.homeMadeNo({ damage: "1d8", damageType: "healing" }, "acid") && W.homeMadeNo({ components: "V, M (a silver S)" }, "still"));
  const cls = { id: "w", type: "class", name: "Wizard", system: { levels: 9 }, flags: { arneyan: { written: { homeMade: [{ spell: "s", change: "cold" }] } } } };
  const feature = { type: "ability", name: "Home-Made Spell", system: {}, flags: {} };
  const spell = { id: "s", type: "spell", name: "Fireball", system: { ...ball }, _source: { system: { ...ball } } };
  const actor = { type: "character", items: [cls, feature, spell] };
  spell.actor = actor;
  assert.equal(W.homeMadeCount(actor, cls), 2);
  assert.equal(W.homeMadeCount(actor, { ...cls, system: { levels: 8 } }), 1);
  W.applyHomeMade(spell); assert.equal(spell.system.damageType, "cold"); assert.equal(spell._source.system.damageType, "fire", "never saved");
  cls.flags.arneyan.written = {}; W.applyHomeMade(spell); assert.equal(spell.system.damageType, "fire", "back to itself");
  const get = () => spell, inSlots = new Set(["s"]);
  assert.deepEqual(W.homeMadePicks({ "home-0": "s", "homeChange-0": "cold", "home-1": "", "homeChange-1": "" }, 2, inSlots, get), [{ spell: "s", change: "cold" }]);
  assert.ok(W.homeMadePicks({ "home-0": "s", "homeChange-0": "cold", "home-1": "s", "homeChange-1": "acid" }, 2, inSlots, get).error, "one damage type");
  assert.ok(W.homeMadePicks({ "home-0": "s", "homeChange-0": "cold" }, 1, new Set(), get).error, "must be in a slot");
  assert.ok(W.homeMadePicks({ "home-0": "s" }, 1, inSlots, get).error, "a change too");
}

/* Ancestries. */
const anc = n => ancs.find(a => a.name === n);
{
  const blood = anc("Half-Elf").system.traitList.find(t => t.name === "Choose Your Blood");
  assert.ok(!blood.rules && blood.optionChoice.options.length === 2);
  assert.ok(P.traitExtras(blood).optionChoice.options[0].rules[0].key === "cantrips.extra");
  assert.match(anc("Dragonborn").system.traitList[0].text, /15ft cone or a 30ft line, damage 1d6/);
  for (const [n, k] of [["Fire", "fire"], ["Earth", "poison"], ["Water", "cold"], ["Air", "lightning"]]) assert.ok(anc("Genasi").system.choice.options.find(o => o.name === n).rules.some(r => r.key === "resist" && r.value === `${k} 5`), n);
  assert.ok(!JSON.stringify(ancs.map(a => [a.system.traitList, a.system.choice])).includes("-themed"));
}
/* Characters made with the last release's ancestries take the new traits; a reworded one stays; once. */
const oldOf = f => { try { return JSON.parse(execFileSync("git", ["show", `v0.10.214:${f}`], { cwd: root, maxBuffer: 1e8 })); } catch { return null; } };
const oldAnc = n => { const file = fs.readdirSync(path.join(root, "packs-src/ancestries")).find(x => x.endsWith(`_${anc(n)._id}.json`)); return oldOf(`packs-src/ancestries/${file}`); };
const made = (n, choice = null) => {
  const o = oldAnc(n), s = o.system, c = s.choice?.options.find(x => x.name === choice), extras = t => P.traitExtras(t, c);
  const grant = (name, t) => ({ id: name, type: "ability", name, system: { description: `<p>${t.text.replace(/&/g, "&amp;").replace(/'/g, "&#39;")}</p>`, kind: "ancestry", rules: clone(t.rules ?? []), ...extras(t) }, flags: { arneyan: { grantedBy: "anc", source: `anc.${name}` } } });
  return { items: [{ id: "anc", type: "ancestry", name: n, img: "x", flags: { arneyan: { ancestry: { choice } } }, system: {} }, ...s.traitList.map(t => grant(t.name, t)), ...(c ? [grant(`${s.choice.label}: ${c.name}`, c)] : [])] };
};
const applyTo = (a, r) => { for (const u of r.items) { const i = a.items.find(x => x.id === u._id); for (const [k, v] of Object.entries(u)) { if (k === "name") i.name = v; else if (k.startsWith("system.uses.")) i.system.uses[k.slice(12)] = v; else if (k.startsWith("system.")) i.system[k.slice(7)] = v; } } a.items.push(...r.create.map(c => ({ id: c.name, ...c }))); };
if (oldAnc("Half-Elf")) {
  const run = (n, choice, check) => {
    const a = made(n, choice), r = M.ancestryTraitFixes(a, anc(n), P.traitExtras);
    assert.ok(r, n); applyTo(a, r); check(x => a.items.find(i => i.name === x), r);
    assert.equal(M.ancestryTraitFixes(a, anc(n), P.traitExtras), null, `${n}: once`);
  };
  run("Half-Elf", null, (get, r) => { assert.ok(get("Choose Your Blood").system.optionChoice.options.length === 2 && !r.create.length); assert.ok(!get("Advantage on social checks with both humans…")); });
  run("Shifter", "Canidae-Wildhunt", (get, r) => { assert.equal(r.create[0].name, "Beast Kin"); assert.match(get("Lineage: Canidae-Wildhunt").system.rules[0].value, /can hide from you/); });
  run("Dragonborn", "Fire", get => { assert.equal(get("Draconic type").system.damage, "1d6 + @level"); assert.equal(get("Draconic type").system.damageType, "fire"); });
  run("Goliath", "Tribe Greater Goliath (Strongroar Lands)", get => assert.equal(get("Subtype: Tribe Greater Goliath (Strongroar Lands)").system.uses.per, "session"));
  run("Automaton", "1st Generation", get => { const s = get("Subtype: 1st Generation").system; assert.ok(s.rules.some(r => r.when === "vs being Charmed or controlled") && s.rules.some(r => r.key === "ac")); });
  run("Kobold", "Deteron-born (currently bonded)", get => assert.match(get("Subtype: Deteron-born (currently bonded)").system.description, /Tunneller/));
  const own = made("Dwarf", "Dul Khagul"); own.items.find(i => i.name === "The Clan Weapon").system.description = "<p>My own.</p>";
  assert.ok(!M.ancestryTraitFixes(own, anc("Dwarf"), P.traitExtras).names.includes("The Clan Weapon"), "reworded: stays");
}

/* Characters from much older releases get the rules, uses and buttons their new words name. */
{
  const at = (n, choice, tag) => {
    const file = fs.readdirSync(path.join(root, "packs-src/ancestries")).find(x => x.endsWith(`_${anc(n)._id}.json`));
    let o; try { o = JSON.parse(execFileSync("git", ["show", `${tag}:packs-src/ancestries/${file}`], { cwd: root, maxBuffer: 1e8 })); } catch { return null; }
    const c = o.system.choice.options.find(x => x.name === choice), name = `${o.system.choice.label}: ${c.name}`;
    const a = { items: [{ id: "anc", type: "ancestry", name: n, img: "x", flags: { arneyan: { ancestry: { choice } } }, system: {} },
      { id: "c", type: "ability", name, system: { description: `<p>${c.text}</p>`, kind: "ancestry", rules: clone(c.rules ?? []), activities: clone(c.activities ?? []), uses: clone(c.uses ?? {}) }, flags: { arneyan: { grantedBy: "anc", source: `anc.${name}` } } }] };
    const r = M.ancestryTraitFixes(a, anc(n), P.traitExtras); applyTo(a, r); return a.items[1].system;
  };
  for (const [c, k] of [["Earth", "poison 5"], ["Water", "cold 5"], ["Air", "lightning 5"]]) { const s = at("Genasi", c, "v0.10.195"); if (s) assert.ok(s.rules.some(r => r.key === "resist" && r.value === k), c); }
  const g = at("Goliath", "Tribe Greater Goliath (Strongroar Lands)", "v0.10.195"); if (g) assert.ok(g.uses.per === "session" && g.uses.max === 1 && g.activities[0].name === "Boast");
  const w = at("Shifter", "Canidae-Wildhunt", "v0.10.195"); if (w) { assert.ok(!w.rules.some(r => r.key === "adv.skill")); assert.match(w.rules.find(r => r.key === "note.check").value, /can hide from you/); }
}
/* Every description this build changed since 0.10.214 is known by its older words. */
try {
  const git = (...a) => execFileSync("git", ["-c", "core.quotepath=off", ...a], { cwd: root, maxBuffer: 1e9 }).toString();
  for (const file of git("diff", "--name-only", "v0.10.214", "--", "packs-src/kits", "packs-src/feats", "packs-src/class-features", "packs-src/spells").trim().split("\n").filter(Boolean)) {
    let o; try { o = JSON.parse(git("show", `v0.10.214:${file}`)); } catch { continue; }
    const n = JSON.parse(fs.readFileSync(path.join(root, file))), u = `Compendium.arneyan.${file.split("/")[1]}.Item.${n._id}`;
    if (!n.system) continue;
    if (M.wordsOf(o.system.description) !== M.wordsOf(n.system.description)) assert.ok(OLD_WORDS[u]?.includes(M.textMark(o.system.description)), n.name);
    (n.system.features ?? []).forEach((x, i) => { const w = o.system.features?.find(y => y.name === x.name); if (w && M.wordsOf(w.description) !== M.wordsOf(x.description)) assert.ok(OLD_WORDS[`${u}#${i}`]?.includes(M.textMark(w.description)), `${n.name}: ${x.name}`); });
  }
} catch (err) { if (err.code === "ERR_ASSERTION") throw err; }

/* A kit's renamed, moved and new features on a character who has the kit. */
{
  const fetch = async u => { const [, , p, , id] = String(u).split("."); return clone({ kits, "class-features": cf, classes: pack("classes") }[p]?.find(d => d._id === id) ?? null); };
  const have = n => {
    const now = kit(n), file = fs.readdirSync(path.join(root, "packs-src/kits")).find(x => x.endsWith(`_${now._id}.json`)), o = oldOf(`packs-src/kits/${file}`);
    if (!o) return null;
    const blank = x => ({ rules: [], activities: [], applies: [], auras: [], save: "", damage: "", damageType: "", toggle: false, ...x });
    const K = { id: "k", type: "kit", name: o.name, flags: {}, _stats: { compendiumSource: `Compendium.arneyan.kits.Item.${now._id}` }, system: clone(o.system) };
    return { K, items: [K, ...o.system.features.map((x, n) => ({ id: `i${n}`, type: "ability", name: x.name, system: blank({ description: x.description, level: x.level, uses: clone(x.uses), ...Object.fromEntries(["rules", "activities", "applies", "auras", "save"].filter(k => x[k]).map(k => [k, clone(x[k])])) }), flags: { arneyan: { grantedBy: "k", source: `k.${n}` } } }))] };
  };
  for (const [n, was, now, at] of [["Court Mage", "Watchful", "At Your Word", 2], ["Hedge Wizard", "Hidden Talent", "Home-Made Spell", 1], ["Wandering Blade", "Mounted Strike", "Passing Strike", 1], ["Shanty-Master", "Maritime Voice", "Maritime Voice", 3]]) {
    const h = have(n); if (!h) break;
    const list = kit(n).system.features.map(x => ({ auras: [], rules: [], activities: [], applies: [], ...clone(x) }));
    const it = h.items.find(i => i.name === was), up = M.refreshGranted(it, list);
    assert.equal(up.name ?? it.name, now); assert.equal(list[at].name, now);
    if (was === "Watchful") assert.deepEqual(up["system.auras"], [], "the old aura goes");
    it.name = now; it.flags.arneyan.source = up["flags.arneyan.source"] ?? it.flags.arneyan.source;
    assert.equal(it.flags.arneyan.source, `k.${at}`);
    for (const [k, v] of Object.entries(up)) if (k.startsWith("system.")) it.system[k.slice(7)] = v;
    const { updates } = await M.bookWords(h.items, fetch);
    if (was !== now) assert.equal(updates.find(u => u._id === it.id)?.["system.description"], list[at].description, `${now}: its words`);
    if (n === "Shanty-Master") { h.K.system.features = list; assert.deepEqual([...M.newKitFeatures({ items: h.items }, h.K)], ["k.2"]); h.items.push({ id: "n", type: "ability", name: "Heave Together", flags: { arneyan: { grantedBy: "k" } } }); assert.equal(M.newKitFeatures({ items: h.items }, h.K).size, 0); }
  }
}
/* Slot tables: every class whose table changed is known by its old one. */
for (const n of ["Cleric", "Cleric (Battle Priest)", "Druid", "Druid (Shapeshifter)"]) { const c = pack("classes").find(x => x.name === n); assert.ok(OLD_SLOTS[`Compendium.arneyan.classes.Item.${c._id}`]?.length, n); assert.ok(!OLD_SLOTS[`Compendium.arneyan.classes.Item.${c._id}`].includes(M.hash(c.system.slotTable)), n); }
for (const [k, v] of Object.entries(OLD_WORDS)) assert.ok(Array.isArray(v), k);
console.log("sync215 ok");
