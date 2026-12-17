// 0.10.208: R-S115 and R-S116 (HB 0.10.181 and 0.10.182): spotting traps, the Old Gods of Veradyna and the Aspects.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
const root = new URL("..", import.meta.url).pathname;
const dir = path.join(root, "packs-src", "kits");
const kits = fs.readdirSync(dir).map(f => JSON.parse(fs.readFileSync(path.join(dir, f)))).filter(d => d.type === "kit");
const kit = n => kits.find(k => k.name === n);
const plain = h => String(h ?? "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

// The Old Gods of Veradyna, Cleric and Paladin.
for (const g of ["Kord (The Brawler)", "Olidammara (The Laughing Rogue)", "Trithereon (The Liberator)"]) for (const c of ["Cleric", "Paladin"]) assert.ok(kit(`Deity: ${g} (${c})`), `${g} ${c}`);
assert.equal(kit("Deity: Olidammara (The Laughing Rogue) (Cleric)").system.alignment, "Chaotic Neutral");

// Aspects: the head god's Advantage line (Cleric) or other lines (Paladin), the Aspect's own weapon (HB 0.10.184) and power.
const seh = kit("Deity: Sehanine Moonbow (Aspect of Corellon) (Cleric)");
assert.match(plain(seh.system.features[0].description), /Tenet: Guide the dying on.*Advantage on saves vs charm and sleep\..*Once per day: send a dream message.*Favoured weapon: Staff/);   // HB 0.10.184: the Aspects' own weapons
const ladP = plain(kit("Deity: Laduguer (Aspect of Moradin) (Paladin)").system.features[0].description);
assert.match(ladP, /can't be pushed or knocked Prone/); assert.match(ladP, /grow one size larger/); assert.ok(!/the stone heaves/.test(ladP), "the head's daily power gives way");
const yon = plain(kit("Deity: Yondalla (Aspect of Chauntea) (Cleric)").system.features[0].description);
assert.ok(/Advantage on Nature checks/.test(yon) && /Sword, Short/.test(yon) && !/entangle/.test(yon));
// Eilistraee keeps her own weapon and passive, and her old kit's id (characters with her keep working).
const eil = kit("Deity: Eilistraee (Aspect of Corellon) (Cleric)");
assert.equal(eil._id, "xfKMGfy3vnGPSI8R"); assert.match(plain(eil.system.features[0].description), /Favoured weapon: Sword, Broad/);
assert.equal(kit("Deity: Eilistraee (Aspect of Corellon) (Paladin)")._id, "uR3ON2UXJRN5fIAv");
for (const c of ["Cleric", "Paladin"]) for (const g of ["Yondalla", "Freya", "Sehanine Moonbow", "Rillifane Rallathil", "Labelas Enoreth", "Laduguer"]) {
  const k = kits.find(x => x.name.startsWith(`Deity: ${g} (Aspect of `) && x.name.endsWith(`(${c})`));
  assert.ok(k, `${g} ${c}`);
  assert.equal(k.system.features[0].uses.formula, "1:1, 9:2", "twice a day from 9th, as every god's");
}
// Cyric is cut, and named for the GM on update; the seven cut gods appear nowhere.
assert.ok(!kits.some(k => /Cyric/.test(k.name)));
const mig = fs.readFileSync(path.join(root, "arneyan/module/migrate.mjs"), "utf8");
assert.match(mig, /GONE_0208 = new Map\(\[\["Compendium\.arneyan\.kits\.Item\.O8daK30vKLCtDu9F"/);
const all = fs.readdirSync(path.join(root, "packs-src")).flatMap(p => fs.readdirSync(path.join(root, "packs-src", p)).map(f => fs.readFileSync(path.join(root, "packs-src", p, f), "utf8"))).join("\n");
for (const g of ["St Cuthbert", "Pholtus", "Erythnul", "Wee Jas", "Pelor", "Obad-Hai", "Nerull", "Cyric"]) assert.ok(!all.includes(g), g);

// R-S115: the hazard's spot button is the GM's secret last chance for one character, never the whole party.
const hz = fs.readFileSync(path.join(root, "arneyan/module/hazards.mjs"), "utf8");
assert.match(hz, /secret: true, actors: about/);
const tpl = fs.readFileSync(path.join(root, "arneyan/templates/actor/hazard-sheet.hbs"), "utf8");
assert.match(tpl, /Clues first, rolls last/); assert.ok(!/Ask the party/.test(tpl));
console.log("sync208 ok");
