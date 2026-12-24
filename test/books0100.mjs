// 0.10.28: the books v0.10.0 (20 Oct), mirrored: the compendiums and the rules that changed.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { makeItem, makeActor } from "./harness.mjs";

const src = p => new URL(`../packs-src/${p}/`, import.meta.url).pathname;
const docs = pack => fs.readdirSync(src(pack)).map(f => JSON.parse(fs.readFileSync(path.join(src(pack), f), "utf8"))).filter(d => d.system);
const strip = h => String(h ?? "").replace(/<\/?(?:strong|b|em)>/g, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
const one = (pack, name) => docs(pack).find(d => d.name === name);
for (const k of ["Actor", "Item", "Combatant"]) globalThis[k] ??= class {};

const { ARNEYAN } = await import("../arneyan/module/config.mjs");
const E = await import("../arneyan/module/effects.mjs");
const IM = await import("../arneyan/module/data/item-models.mjs");
const { CharacterData } = await import("../arneyan/module/data/actor-models.mjs");
const CB = await import("../arneyan/module/combat.mjs");

// Kit names lose their dashes.
assert.ok(!docs("kits").some(d => d.name.includes("—")), "no kit name has a dash");
assert.ok(one("kits", "Gladiator (Fighter)"));
// Twin Nock: each arrow gets Bow Mastery's bonus (on Bow Mastery's own scale), never twice.
const twin = one("class-features", "Twin Nock");
assert.ok(strip(twin.system.description).includes("Each arrow gets your Bow Mastery bonus."));
assert.deepEqual([twin.system.activities[0].damageBonus, twin.system.activities[0].noStack], ["2:1, 6:2, 15:3", "Bow Mastery"], "HB v0.10.86: Bow Mastery's steps");
// HB v0.10.80: Aura of Devotion and Aura of Resolve are auras on the Paladin's Auras feature.
const dev = one("class-features", "Auras");
assert.deepEqual(dev.system.auras.map(a => [a.name, a.minLevel]), [["Aura of Devotion", 9], ["Aura of Resolve", 15]]);
// Turn Undead: the Turned condition.
assert.ok(ARNEYAN.conditions.turned && ARNEYAN.conditions.turned.text.includes("moving away"));
for (const d of docs("class-features").filter(d => d.name === "Turn Undead")) assert.deepEqual(d.system.applies[0].statuses, ["turned"], d.system.className);
// Holy Campaign, Combat Dominance, Umberlee, Delay Poison: the new wording.
// Holy Campaign folded into Renown: Temple (books v0.10.57).
assert.ok(strip(one("class-features", "Renown: Temple").system.description).includes("once per year you can muster the Sworn Crusaders"), "HB v0.10.77: the Holy Campaign is the Sworn Crusaders");
assert.ok(strip(one("class-features", "Combat Dominance").system.description).includes("whose Level is no more than half yours"));
// HB 0.10.189: Umberlee's own power is gone; her kit has her perk and her Domain's power.
assert.ok(one("kits", "Deity: Umberlee (Cleric)").system.features.some(f => /^Perk \(Umberlee\)$/.test(f.name)));
assert.ok(strip(one("spells", "Delay Poison").system.description).includes("Poison taken during the spell is held back too."));
// The Warlock Spell List (HB 0.10.173, R-S107) is the table's War tags: Burning Hands, Scorching Ray and Fireball
// aren't on it any more; the other five are.
for (const n of ["Bind Elemental", "Darkness", "Faerie Fire", "Entangle", "Hypnotism"]) {
  const sp = one("spells", n);
  assert.ok(sp.system.classes.includes("Warlock"), n);
  assert.ok(strip(sp.system.description).includes("Warlock"), `${n}: classes line`);
}
for (const n of ["Burning Hands", "Scorching Ray", "Fireball"]) assert.ok(!one("spells", n).system.classes.includes("Warlock"), `${n}: not a Warlock spell`);
// Mounts with Hit Dice; price ranges say "(by quality)"; Attacks of Opportunity.
assert.equal(one("monsters", "Warpony").system.hd, "2d8+2");
assert.ok(docs("equipment").filter(d => /\(by quality\)/.test(d.system.price ?? "")).length >= 10);
assert.ok(strip(one("actions", "Attack of Opportunity").system.description).includes("Only a creature with a feature that grants one"));
// A creation feat's point moved by the starting cap: no pregen needs one since Wick became a half-elf (28 Oct 2026),
// so the rule is checked through chosenRules below. Wick's scores are stored as listed (no feat point to take out).
// The Broken Anvil was scrapped for Jacob's Well (8 Nov 2026): its characters live on as test fixtures.
const wick = docs("../test/fixtures/pregens").find(d => d.name === "Wick Tallow");
assert.ok(wick.items.some(i => i.type === "ancestry" && i.name === "Half-Elf"), "Wick is a half-elf");
assert.equal(wick.system.abilities.dex.value, 18);
assert.equal(wick.system.abilities.cha.value, 13);

// A creation feat's bonus moved by the 18 cap counts where it went.
assert.deepEqual(E.chosenRules({ rules: [{ key: "ability.con", value: "1" }, { key: "hp.level", value: "1" }], abilityChoice: { options: [], value: "", moved: "dex" } }).map(r => r.key), ["ability.dex", "hp.level"]);
assert.deepEqual(E.chosenRules({ rules: [{ key: "ability.str", value: "1" }], abilityChoice: { options: ["str", "dex"], value: "str", moved: "wis" } }).map(r => r.key), ["ability.wis"]);
assert.deepEqual(E.chosenRules({ rules: [{ key: "ability.str", value: "1", when: "vs grapples" }], abilityChoice: { options: [], value: "", moved: "wis" } }).map(r => r.key), ["ability.str"], "a conditional bonus stays");

// The pick first, then the move: a move to one of the feat's own options still counts; a penalty stays put.
assert.deepEqual(E.chosenRules({ rules: [{ key: "ability.str", value: "1" }], abilityChoice: { options: ["str", "dex"], value: "str", moved: "dex" } }).map(r => r.key), ["ability.dex"]);
assert.deepEqual(E.chosenRules({ rules: [{ key: "ability.str", value: "1" }, { key: "ability.cha", value: "-1" }], abilityChoice: { options: [], value: "", moved: "wis" } }).map(r => r.key), ["ability.wis", "ability.cha"]);

// The creation cap asks only for a feat on a 1st-level character whose bonus takes a score past 18.
const D = await import("../arneyan/module/documents.mjs");
const capItem = (extra = {}, level = 1, str = 19) => ({ type: "feat", parent: { type: "character", system: { level, abilities: { str: { total: str, value: str } } } },
  system: { rules: [{ key: "ability.str", value: "1" }], abilityChoice: { options: [], value: "", moved: "" } }, ...extra });
assert.deepEqual(D.creationOverflow(capItem()), { from: "str", amount: 1 });
assert.equal(D.creationOverflow(capItem({}, 2)), null, "not past 1st level");
assert.equal(D.creationOverflow(capItem({}, 1, 18)), null, "18 is fine");
assert.equal(D.creationOverflow(capItem({ type: "equipment" })), null, "only feats");
const movedItem = capItem(); movedItem.system.abilityChoice.moved = "wis";
assert.equal(D.creationOverflow(movedItem), null, "already moved");

// Old wording gone: Twin Nock's per-arrow table, Never Still's per-arrow bonus, the old Attack of Opportunity trigger.
const allText = pack => JSON.stringify(docs(pack));
for (const pack of ["classes", "class-features", "../test/fixtures/pregens-jw"]) assert.ok(!/per-arrow/i.test(allText(pack)), `${pack}: no per-arrow bonus left`);
assert.ok(strip(one("class-features", "Twin Nock's Third Arrow").system.description).includes("The third arrow deals only its weapon die"), "K198 (HB v0.10.86: its own feature at 15th)");
const aoo = strip(one("actions", "Attack of Opportunity").system.description);
assert.ok(!aoo.includes("A creature that leaves an enemy's melee reach without Disengaging provokes"));
assert.equal(aoo.split("Being moved by someone else").length, 2, "said once");

// Kits renamed by the books keep their old ids (worlds that have them still find them).
assert.equal(one("kits", "Gladiator (Fighter)")._id, "AVBy314CbBUdzNTB");

// Firearms training comes from the 1st-level class.
const cls = name => makeItem(IM.ClassData, "class", name, { levels: 3 });
assert.equal(CB.firearmsTrained(makeActor(CharacterData, "character", {}, [cls("Fighter"), cls("Wizard")])), true);
assert.equal(CB.firearmsTrained(makeActor(CharacterData, "character", {}, [cls("Wizard"), cls("Fighter")])), false, "Fighter levels taken later don't train you");
// Books v0.10.1: one merged Range bullet, the full heal clears non-lethal damage, the Birthright Mount's 15 HP.
const journals = fs.readdirSync(src("rules")).map(f => JSON.parse(fs.readFileSync(path.join(src("rules"), f), "utf8"))).filter(d => d.pages);
const rulesText = name => journals.find(d => d.name.startsWith(name)).pages.map(p => p.text?.content ?? "").join(" ");
const b1 = strip(rulesText("Book I:"));
assert.equal(b1.split("Range: up to a weapon's listed range").length - 1, 1, "one Range bullet (HB v0.10.89 wording)");
assert.ok(b1.includes("Magical healing removes non-lethal damage equal to the full amount it heals, even if the creature is already at full HP"), "books v0.10.89 wording (non-lethal from v0.10.71)");
for (const pack of ["class-features", "classes", "../test/fixtures/pregens-jw"]) assert.ok(!/light warhorse \(19 HP/.test(allText(pack)), `${pack}: no 19 HP warhorse`);
assert.ok(strip(one("class-features", "Birthright Mount").system.description).includes("light warhorse (HP 15 plus twice your Knight level;"));
console.log("OK books v0.10.0");
