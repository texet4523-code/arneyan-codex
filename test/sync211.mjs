// 0.10.211: R-S122 (HB 0.10.189, K452, K455): one kit per god, with its Domain's or Holy Order's power and standing,
// and the pantheon badges.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import "./harness.mjs";
const root = new URL("..", import.meta.url).pathname;
const dir = path.join(root, "packs-src", "kits");
const kits = fs.readdirSync(dir).filter(f => f.endsWith(".json")).map(f => JSON.parse(fs.readFileSync(path.join(dir, f)))).filter(d => d.type === "kit");
const kit = n => { const k = kits.find(x => x.name === n); assert.ok(k, n); return k; };
const plain = h => String(h ?? "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
const gods = kits.filter(k => /^Deity:/.test(k.name));

// 104 god kits, each: perk, power, standing; a badge and a pantheon; the power once a day, twice from 9th.
assert.equal(gods.length, 104);
const badges = new Set(fs.readdirSync(path.join(root, "arneyan", "assets", "badges")).map(f => f.replace(/\.svg$/, "")));
assert.equal(badges.size, 12);
for (const k of gods) {
  const cls = k.system.className, f = k.system.features;
  assert.deepEqual(f.map(x => x.name.split(" (")[0]), ["Perk", cls === "Cleric" ? "Domain Power" : "Order Power", "Standing"], k.name);
  assert.deepEqual(f[1].uses, { value: 1, max: 1, per: "day", formula: "1:1, 9:2" }, k.name);
  assert.match(plain(f[1].description), /9th level: twice per day ?, but only once per encounter/, k.name);
  const a = k.flags.arneyan;
  assert.ok(badges.has(a.badge) && a.pantheon && a.group && a.groupKind === (cls === "Cleric" ? "Domain" : "Holy Order"), k.name);
  assert.ok(!f.some(x => /^Granted Power/.test(x.name)), k.name);
}
// Domain and Holy Order counts (eight each), and the kit's words.
assert.equal(new Set(gods.filter(k => k.system.className === "Cleric").map(k => k.flags.arneyan.group)).size, 8);
assert.equal(new Set(gods.filter(k => k.system.className === "Paladin").map(k => k.flags.arneyan.group)).size, 8);
const ilm = kit("Deity: Ilmater (The Winter's Solace) (Cleric)");
assert.match(plain(ilm.system.description), /Domain: The Dawn Favoured weapon: .* Perk: .* Standing: /);
assert.equal(ilm.flags.arneyan.pantheon, "Tarielian");
// Bahamut and Tiamat (Cleric): the perk's resistance is a pick.
assert.deepEqual(kit("Deity: Bahamut (Cleric)").system.features[0].optionChoice.options.map(o => o.name), ["Acid", "Cold", "Fire", "Lightning"]);
assert.deepEqual(kit("Deity: Tiamat (Cleric)").system.features[0].optionChoice.options.map(o => o.name), ["Acid", "Cold", "Fire", "Lightning", "Poison"]);
// The Dawn heals with a die more at 5th, 11th and 17th; the Shield's ward is +2 AC for 10 rounds.
assert.match(ilm.system.features[1].activities[0].formula, /min\(3, floor\(\(@cl \+ 1\) \/ 6\)\)/);
const shield = gods.find(k => k.flags.arneyan.group === "The Shield").system.features[1];
assert.equal(shield.applies[0].rules.find(r => r.key === "ac").value, "2");
// The kits keep their ids (characters keep their kit).
assert.equal(kit("Deity: Eilistraee (Aspect of Corellon) (Cleric)")._id, "xfKMGfy3vnGPSI8R");

// Badges: a mask over the text colour, with the pantheon as tooltip; none for an ordinary kit.
const B = await import("../arneyan/module/badges.mjs");
const h = B.badgeHtml(ilm);
assert.match(h, /assets\/badges\/sun\.svg/); assert.match(h, /data-tooltip="Tarielian"/);
assert.equal(B.badgeHtml(kit("Opportunist (Fighter)")), "");
assert.equal(B.badgeHtml({ flags: { arneyan: { badge: "x\"><script>" } } }), "", "only a plain badge name");

// The update: an old deity kit (one Granted Power) is found, a new one isn't; the GM's line.
const M = await import("../arneyan/module/migrate.mjs");
const oldKit = { id: "k1", type: "kit", name: "Deity: Ilmater (The Winter's Solace) (Cleric)", system: { features: [{ name: "Granted Power (Ilmater)" }] } };
const gp = { id: "a1", type: "ability", name: "Granted Power (Ilmater)", flags: { arneyan: { grantedBy: "k1" } } };
assert.equal(M.oldDeityKits({ items: [oldKit, gp] }).length, 1);
assert.deepEqual(M.oldDeityKits({ items: [oldKit, gp] })[0].granted, [gp]);
const newKit = { id: "k2", type: "kit", name: oldKit.name, system: { features: ilm.system.features } };
const granted = ilm.system.features.map((f, n) => ({ id: `g${n}`, type: "ability", name: f.name, flags: { arneyan: { grantedBy: "k2" } } }));
assert.equal(M.oldDeityKits({ items: [newKit, ...granted] }).length, 0, "done once");
assert.equal(M.oldDeityKits({ items: [newKit] }).length, 1, "a new kit whose features never came: granted again");
assert.equal(M.deityLine("Brother Anselm", oldKit.name, ["Granted Power (Ilmater)"], ["Perk (Ilmater)", "Domain Power (The Dawn)", "Standing (The Dawn)"]),
  "Brother Anselm (Ilmater (The Winter's Solace)): Granted Power (Ilmater) replaced by Perk (Ilmater), Domain Power (The Dawn) and Standing (The Dawn)");
assert.equal(M.DEITIES_0211, "0.10.211");

// The step itself on a mock character: an old Ilmater kit with its Granted Power becomes the new kit, in place.
{
  const { syncKitFeatures } = await import("../arneyan/module/progression.mjs");
  const head = JSON.parse(fs.readFileSync(path.join(root, "test", "fixtures", "old-deity-kit-0210.json"), "utf8"));
  const mk = d => ({ ...d, getFlag: (s, k) => d.flags?.[s]?.[k] });
  const items = [];
  const actor = { name: "Brother Anselm", type: "character", items };
  items.get = id => items.find(i => i.id === id);
  const cls = mk({ id: "c1", type: "class", name: "Cleric", system: { levels: 3 }, flags: {} });
  const kitDoc = mk({ id: "k1", type: "kit", name: head.name, img: "k.svg", system: { ...head.system, className: "Cleric" }, flags: { core: {} }, _stats: { compendiumSource: `Compendium.arneyan.kits.Item.${ilm._id}` } });
  kitDoc.update = async u => { for (const [k, v] of Object.entries(u)) foundry.utils.setProperty(kitDoc, k, v); };
  const oldGp = mk({ id: "a1", type: "ability", name: "Granted Power (Ilmater)", system: { level: 1 }, flags: { arneyan: { grantedBy: "k1", source: "k1.0" } } });
  items.push(cls, kitDoc, oldGp);
  actor.deleteEmbeddedDocuments = async (t, ids) => { for (const id of ids) items.splice(items.findIndex(i => i.id === id), 1); };
  actor.createEmbeddedDocuments = async (t, list) => { for (const d of list) items.push(mk({ ...d, id: `n${items.length}` })); };
  const notes = {};
  await M.deityKitUpdate([actor], async uuid => (uuid.endsWith(ilm._id) ? { toObject: () => JSON.parse(JSON.stringify(ilm)) } : null), syncKitFeatures, notes);
  assert.deepEqual(kitDoc.system.features.map(f => f.name), ["Perk (Ilmater)", "Domain Power (The Dawn)", "Standing (The Dawn)"]);
  assert.equal(kitDoc.flags.arneyan.badge, "sun"); assert.ok(kitDoc.flags.arneyan.synced?.features, "stamped as the compendium's");
  assert.deepEqual(items.filter(i => i.flags?.arneyan?.grantedBy === "k1").map(i => i.name), ["Perk (Ilmater)", "Domain Power (The Dawn)", "Standing (The Dawn)"]);
  assert.ok(!items.includes(oldGp));
  assert.deepEqual(items.find(i => i.name === "Domain Power (The Dawn)").system.uses, { value: 1, max: 1, per: "day", formula: "1:1, 9:2" });
  assert.equal(notes.deities.length, 1); assert.match(notes.deities[0], /^Brother Anselm \(Ilmater \(The Winter's Solace\)\): Granted Power \(Ilmater\) replaced by Perk/);
  // Run again: nothing to do.
  await M.deityKitUpdate([actor], async () => ({ toObject: () => JSON.parse(JSON.stringify(ilm)) }), syncKitFeatures, notes);
  assert.equal(notes.deities.length, 1, "once");
}

// The Holy Order of the Shield's power is offered out of turn when an ally in the aura is hit.
const O = await import("../arneyan/module/outofturn.mjs");
assert.ok(O.PROMPTS.some(p => p.item === "Order Power (The Holy Order of the Shield)" && p.range === "aura"));
console.log("sync211 ok");
