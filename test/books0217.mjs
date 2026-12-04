// HB v0.10.116 to 0.10.118 (R-S61 to R-S63): darkvision as dim light, Deep darkvision, Low-light vision without the
// green tint, the ancestries' vision lines and their world update, Sunlight Sensitivity and Sun Goggles.
import assert from "node:assert/strict";
import fs from "node:fs";
import "./harness.mjs";
globalThis.foundry ??= {};
foundry.utils ??= {};
foundry.utils.mergeObject ??= (a, b) => {
  const out = structuredClone(a);
  const walk = (t, s) => { for (const [k, v] of Object.entries(s)) { if (v && typeof v === "object" && !Array.isArray(v) && t[k] && typeof t[k] === "object") walk(t[k], v); else t[k] = v; } };
  walk(out, b); return out;
};
const pack = dir => fs.readdirSync(new URL(`../packs-src/${dir}/`, import.meta.url)).filter(f => /^items_/.test(f))
  .map(f => JSON.parse(fs.readFileSync(new URL(`../packs-src/${dir}/${f}`, import.meta.url), "utf8")));
const anc = Object.fromEntries(pack("ancestries").map(a => [a.name, a]));
const T = await import("../arneyan/module/tokens.mjs");
const M = await import("../arneyan/module/migrate.mjs");
const approved = JSON.parse(fs.readFileSync(new URL("../build/effects/approved.json", import.meta.url), "utf8"));

// The ancestries' vision lines (R-S62).
for (const n of ["Nu'Dravi (Drow)", "Duergar", "Deep Gnomes (Svirfneblin)"]) assert.equal(anc[n].system.vision, "Deep darkvision 120ft", n);
for (const n of ["Dwarf", "Kobold", "Goblin", "Ysoki"]) assert.equal(anc[n].system.vision, "Darkvision 60ft", n);
for (const n of ["Elf", "Half-Elf", "Gnome", "Mindryath", "Shifter", "Orc", "Half-Orc", "Bugbear", "Hobgoblin"]) assert.equal(anc[n].system.vision, "Low-Light", n);
for (const n of ["Human", "Halfling", "Aasimar", "Automaton", "Changeling", "Dragonborn", "Firbolg", "Goliath", "Lizardfolk", "Minotaur", "Genasi", "Tiefling"]) assert.equal(anc[n].system.vision, "", n);
const water = anc.Genasi.system.choice.options.find(o => o.name === "Water");
assert.deepEqual(water.rules.filter(r => r.key === "sense").map(r => r.value), ["Low-Light"]);
assert.ok(anc.Genasi.system.choice.options.filter(o => o.name !== "Water").every(o => !o.rules.some(r => r.key === "sense")));
assert.equal(anc.Tiefling.system.family, true);

// Vision modes (R-S61).
assert.equal(T.visionFrom(["Darkvision 60ft"]).mode, "darkvision");
const deep = T.visionFrom(["Deep darkvision 120ft"]);
assert.equal(deep.mode, "deepDarkvision"); assert.equal(deep.range, 120);
assert.equal(T.visionFrom(["Low-Light"]).mode, "lowLight");
assert.equal(T.visionFrom([""]).mode, "basic");
assert.equal(T.usableMode("deepDarkvision", { darkvision: {} }), "darkvision", "falls back when the mode didn't register");
assert.equal(T.usableMode("lowLight", { lightAmplification: {} }), "lightAmplification");
assert.equal(T.usableMode("lowLight", { lowLight: {} }), "lowLight");
class VM { constructor(d) { Object.assign(this, structuredClone(d)); } toObject() { return structuredClone({ ...this }); } static LIGHTING_LEVELS = { DIM: 0, BRIGHT: 1 }; }
const modes = { darkvision: new VM({ id: "darkvision", canvas: { uniforms: { saturation: -1, brightness: 0 } }, vision: { defaults: { saturation: -1, brightness: 0 } } }),
  basic: new VM({ id: "basic", tokenConfig: false, lighting: { levels: {} }, vision: { defaults: {} } }) };
T.registerVisionModes(modes);
assert.equal(modes.deepDarkvision.id, "deepDarkvision");
assert.equal(modes.deepDarkvision.canvas.uniforms.saturation, -1, "still no colour");
assert.ok(modes.deepDarkvision.vision.defaults.brightness > 0, "as bright as normal light");
assert.equal(modes.lowLight.lighting.levels[0], 1, "dim counts as bright");
assert.equal(modes.lowLight.tokenConfig, true);
assert.equal(modes.darkvision.vision.defaults.brightness, 0, "core darkvision left alone");

// The world update (R-S62).
assert.equal(M.VISION_0217, "0.10.151");
const src = id => ({ _stats: { compendiumSource: `Compendium.arneyan.ancestries.Item.${id}` } });
const orc = { _id: "o1", id: "o1", type: "ancestry", ...src(anc.Orc._id), system: { vision: "Darkvision 60ft" } };
assert.deepEqual(M.visionFix({ system: { details: { senses: "Darkvision 60ft" } }, items: [orc] }),
  { update: { "system.details.senses": "Low-Light" }, items: [{ _id: "o1", "system.vision": "Low-Light" }] });
const drow = { _id: "d1", id: "d1", type: "ancestry", ...src(anc["Nu'Dravi (Drow)"]._id), system: { vision: "Darkvision 120ft" } };
assert.deepEqual(M.visionFix({ system: { details: { senses: "Darkvision 120ft, Truesight 30ft" } }, items: [drow] }),
  { update: { "system.details.senses": "Deep darkvision 120ft, Truesight 30ft" }, items: [{ _id: "d1", "system.vision": "Deep darkvision 120ft" }] });
assert.deepEqual(M.visionFix({ system: { details: { senses: "Darkvision 90ft" } }, items: [drow] }),
  { update: {}, items: [{ _id: "d1", "system.vision": "Deep darkvision 120ft" }] }, "a senses line the GM changed stays");
assert.equal(M.visionFix({ system: { details: { senses: "Low-Light" } }, items: [{ ...orc, system: { vision: "Low-Light" } }] }), null, "already done");
const feats = [
  { id: "w", type: "ability", name: "Caste: Water", system: { kind: "ancestry", rules: [] } },
  { id: "f", type: "ability", name: "Family: Dwarf", system: { kind: "ancestry", rules: [] } },
  { id: "h", type: "ability", name: "Family: Human", system: { kind: "ancestry", rules: [] } },
  { id: "x", type: "ability", name: "Caste: Water", system: { kind: "ancestry", rules: [{ key: "sense", value: "Low-Light" }] } }
];
assert.deepEqual(M.visionFix({ system: { details: { senses: "Darkvision 90 ft, Tremorsense 10ft" } }, items: [{ ...orc, ...src(anc.Kobold._id), system: { vision: "Darkvision 90ft" } }] }),
  { update: { "system.details.senses": "Darkvision 60ft, Tremorsense 10ft" }, items: [{ _id: "o1", "system.vision": "Darkvision 60ft" }] }, "only the old vision in a longer line");
const tief = { _id: "t1", id: "t1", type: "ancestry", ...src(anc.Tiefling._id), system: { vision: "Darkvision 60" } };
assert.deepEqual(M.visionFix({ system: { details: { senses: "Darkvision 60, Fly 30ft" } }, items: [tief] }),
  { update: { "system.details.senses": "Fly 30ft" }, items: [{ _id: "t1", "system.vision": "" }] }, "dropped, written without ft");
const fam = n => (n === "Dwarf" ? [{ key: "sense", value: "Darkvision 60ft", when: "", label: "Family" }] : []);
assert.deepEqual(M.senseFeatureFixes(feats, fam).map(f => [f._id, f["system.rules"].map(r => r.value)]), [["w", ["Low-Light"]], ["f", ["Darkvision 60ft"]]]);

const P = await import("../arneyan/module/progression.mjs");
assert.ok(P.ancestryNameMatches("Nu'Dravi (Drow)", "Drow"));
assert.ok(P.ancestryNameMatches("Deep Gnomes (Svirfneblin)", "Deep Gnome"));
assert.ok(P.ancestryNameMatches("Deep Gnomes (Svirfneblin)", "svirfneblin"));
assert.ok(!P.ancestryNameMatches("Half-Elf", "Elf"));
const { doubledSenses } = await import("../arneyan/module/effects.mjs");
assert.deepEqual(doubledSenses([{ value: "Deep darkvision 120ft", label: "Ancestry" }, { value: "Low-Light", label: "A" }, { value: "Low-Light", label: "B" }]), ["Deep darkvision 120ft", "Low-Light"], "no extra Darkvision 30ft beside Deep darkvision");
assert.deepEqual(doubledSenses([{ value: "", label: "Ancestry" }, { value: "Darkvision 60ft", label: "Ancestry" }]), ["Darkvision 60ft"], "a Tiefling's family vision never doubles with its ancestry's");

// Sunlight Sensitivity (R-S63) and the darkvision Perception reminder.
const rules = n => approved[`ancestries/${anc[n]._id}`].rules;
assert.ok(rules("Duergar").some(r => r.key === "adv.attack" && /Severe/.test(r.when)));
assert.ok(rules("Duergar").some(r => r.key === "adv.check" && /rely on sight/.test(r.when)));
assert.ok(!rules("Kobold").some(r => r.key === "adv.attack" && /sunlight/.test(r.when)), "Mild: attacks unaffected");
assert.ok(rules("Kobold").some(r => r.key === "adv.check" && /Mild/.test(r.when)));
assert.ok(rules("Nu'Dravi (Drow)").every(r => !/sunlight/.test(r.when ?? "") || /Lolth/.test(r.when)));
for (const n of ["Dwarf", "Goblin", "Kobold", "Ysoki"]) assert.ok(rules(n).some(r => r.value === -1 && /darkvision/.test(r.when ?? "")), n);
for (const n of ["Duergar", "Nu'Dravi (Drow)"]) assert.ok(!rules(n).some(r => /seeing by darkvision/.test(r.when ?? "")), `${n}: Deep darkvision has no penalty`);
const goggles = pack("equipment").find(i => i.name === "Sun Goggles");
assert.equal(goggles.system.price, "5 sp");
assert.match(goggles.system.description, /sunlight doesn't affect your attack rolls/);
console.log("OK books 0217");
