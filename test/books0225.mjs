// HB 0.10.123 and 0.10.124 (R-S65, K376, K377): Character Creation and the front-line classes reworded; Drake's Followers
// splits Drake's Instincts (Primeval Instincts on every physical check) from Drake's Fury.
import assert from "node:assert/strict";
import fs from "node:fs";
import "./harness.mjs";
const pack = dir => fs.readdirSync(new URL(`../packs-src/${dir}/`, import.meta.url)).filter(f => /^items_/.test(f))
  .map(f => JSON.parse(fs.readFileSync(new URL(`../packs-src/${dir}/${f}`, import.meta.url), "utf8"))).filter(d => d.system);
const strip = h => String(h ?? "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
const lock = JSON.parse(fs.readFileSync(new URL("../build/site.lock", import.meta.url), "utf8"));
assert.ok(lock.books.HB.localeCompare("0.10.124", undefined, { numeric: true }) >= 0);

/* Drake's Followers: the rider stays on Drake's Fury; the check Advantage moves to Drake's Instincts. */
const drake = pack("kits").find(k => k.name === "Drake's Followers (Barbarian)");
const f = n => drake.system.features.find(x => x.name === n);
assert.deepEqual(drake.system.features.map(x => x.name), ["Reshapes", "Drake's Fury", "Drake's Instincts", "Legend's Path"]);
assert.deepEqual(f("Drake's Fury").rules ?? [], [], "Drake's Fury carries no check rules now");
assert.deepEqual((f("Drake's Instincts").rules ?? []).map(r => r.key), ["adv.check.str", "adv.check.dex", "adv.check.con"]);
assert.match(strip(f("Drake's Instincts").description), /Primeval Instincts covers every physical check/);
assert.match(fs.readFileSync(new URL("../arneyan/module/riders.mjs", import.meta.url), "utf8"), /feature\(actor, "Drake's Fury"\)/, "the rider still keys on Drake's Fury");

/* Worlds: the class rework runs again, so a Drake's Followers Barbarian is given Drake's Instincts. */
const M = await import("../arneyan/module/migrate.mjs");
assert.equal(M.CLASS_REWORK, "0.10.183");
{
  const KIT = "Compendium.arneyan.kits.Item.drake";
  const feats = drake.system.features.map(x => ({ name: x.name, level: x.level }));
  const fetch = async u => (u === KIT ? { system: { features: feats } } : null);
  const cls = { id: "c1", uuid: "A.c1", type: "class", name: "Barbarian", flags: { arneyan: { reworked: M.CLASS_REWORK } }, system: { levels: 3, features: [] }, update: async () => {} };
  const kit = { id: "k1", uuid: "A.k1", type: "kit", name: drake.name, flags: {}, _stats: { compendiumSource: KIT }, system: { features: feats }, update: async () => {} };
  const g = (id, n, src) => ({ id, type: "ability", name: n, system: { level: 1 }, flags: { arneyan: { grantedBy: "k1", source: src } } });
  const items = [cls, kit, g("a", "Reshapes", "k1.0"), g("b", "Drake's Fury", "k1.1"), g("c", "Legend's Path", "k1.2")];
  const actor = { id: "A", name: "A", type: "character", items, updateEmbeddedDocuments: async (_, ups) => {
    for (const u of ups) { const i = items.find(x => x.id === u._id); for (const [k, v] of Object.entries(u)) if (k !== "_id") { const ks = k.split("."); let o = i; while (ks.length > 1) o = o[ks.shift()] ??= {}; o[ks[0]] = v; } }
  } };
  const got = [];
  const grant = { cls: async () => [], kit: async (a, k, only) => { const n = [...only].map(s => k.system.features[Number(s.split(".").pop())].name); got.push(...n); return n; } };
  const notes = { failed: [], classAdded: {}, classGone: {}, classLater: {} };
  await M.classRework([actor], fetch, grant, notes, { kitBefore: new Map([["A.k1", [1, 1, 1]]]), kitNamesBefore: new Map([["A.k1", ["Reshapes", "Drake's Fury", "Legend's Path"]]]), classOf: x => x.items[0] });
  assert.deepEqual(got, ["Drake's Instincts"], "Drake's Instincts is granted");
  assert.equal(items.find(i => i.id === "c").flags.arneyan.source, "k1.3", "Legend's Path follows its new place");
  // The world's Drake's Fury loses the check rules it carried (refreshed from the kit's entry).
  const old = { type: "ability", name: "Drake's Fury", system: { level: 1, rules: [{ key: "adv.check.str", value: 1, when: "x" }] }, flags: { arneyan: { source: "k1.1" } } };
  const upd = M.refreshGranted(old, drake.system.features);
  assert.deepEqual(upd["system.rules"], [], "its rules follow the book");
}

/* The wording: Character Creation and the front-line classes. */
const anc = Object.fromEntries(pack("ancestries").map(d => [d.name, strip(d.system.description)]));
assert.match(anc["Ysoki"], /when you Disengage, you can also Hide/);
assert.match(anc["Changeling"], /as your action, change your appearance/);
const pa = pack("feats").find(d => d.name === "Power Attack");
assert.match(strip(pa.system.description), /when you hit a creature with a Heavy melee weapon, swung or thrown with two hands/);
/* Review of 0.10.160: texts as the book words them, and Hand-to-Hand Combat's Advantage on its contests. */
const cf = Object.fromEntries(pack("class-features").map(d => [d.name, d]));
const acts = n => (cf[n].system.activities ?? []).map(a => a.text).join(" ");
assert.match(acts("Ki: Death Strike"), /From 15th you can delay the death/);
assert.match(acts("Unbroken"), /you drop to 1 HP instead and stay on your feet/);
assert.match(acts("Primeval Will"), /you can gain temporary HP/);
assert.deepEqual(cf["Hand-to-Hand Combat"].system.rules.filter(r => /^adv\./.test(r.key)).map(r => r.key), ["adv.contest.grapple", "adv.contest.overbear"]);
const ootSrc = fs.readFileSync(new URL("../arneyan/module/outofturn.mjs", import.meta.url), "utf8");
assert.match(ootSrc, /If you end that move next to an ally, its first attack before your next turn has Disadvantage/);
console.log("books0225 ok");
