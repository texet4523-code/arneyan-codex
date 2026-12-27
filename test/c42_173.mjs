// 0.10.173: the 6 Dec bridge fight's Foundry list (C42).
import assert from "node:assert/strict";
import fs from "node:fs";
import "./harness.mjs";
for (const k of ["Actor", "Item", "Combatant", "ChatMessage"]) globalThis[k] ??= class {};
const read = f => fs.readFileSync(new URL(`../arneyan/${f}`, import.meta.url), "utf8");
// (1) Hold Person: the effect goes to whoever failed the save since the card.
const C = await import("../arneyan/module/chat.mjs");
const save = (uuid, total, ts, source = "Hold Person") => ({ timestamp: ts, flags: { arneyan: { kind: "save", actorUuid: uuid, source, total, natural: 10, target: 14 } } });
const msgs = [save("A.old", 3, 1), save("A.walter", 9, 5), save("A.thimble", 18, 6), save("A.other", 3, 7, "Sleep")];
assert.deepEqual(C.savesSince("Hold Person", 4, msgs), { failed: ["A.walter"], saved: ["A.thimble"] });
assert.deepEqual(C.savesSince("Hold Person", 0, [...msgs, save("A.walter", 20, 8)]).failed, ["A.old"], "the latest save per creature counts");
assert.match(read("module/chat.mjs"), /ev\.altKey \? \{ actors: targetedThenSelected\(message\) \} : effectGoes\(item, message\)/);
// (5) Change a kit on the sheet.
assert.match(read("module/sheets.mjs"), /changeKit: ArneyanActorSheet\.#changeKit/);
assert.match(read("templates/actor/actor-sheet.hbs"), /data-action="changeKit"/);
// (7) Phantasm: a companion preset, made here; its button puts it on the map.
const P = await import("../arneyan/module/companions.mjs");
assert.equal(P.COMPANION_PRESETS.phantasm.kind, "illusion");
const master = { system: { attributes: { ac: { value: 15 } }, details: { size: "medium" } }, items: [{ type: "class", name: "Illusionist", system: { levels: 5 } }] };
const st = P.companionStats("phantasm", master);
assert.deepEqual([st["system.attributes.hp.max"], st["system.attributes.ac"], st["system.details.size"]], [1, 15, "medium"]);
master.items[0].system.levels = 15;
assert.equal(P.companionStats("phantasm", master)["system.attributes.hp.max"], 2);
assert.match(read("module/documents.mjs"), /this\.name === "Phantasm"/);
// (8) Misdirect's prompt names the Glamour left and the DC.
const O = await import("../arneyan/module/outofturn.mjs");
assert.ok(O.PROMPTS.filter(p => p.act === "Misdirect").every(p => /\{left\} left/.test(p.text) && /DC \{dc\}/.test(p.text)));
// (9) Opening Flourish: a button under the hit, once a round (twice with Every Move a Statement).
const R = await import("../arneyan/module/riders.mjs");
const flo = { type: "ability", name: "Opening Flourish", system: { activities: [] }, availableActivities: [] };
const sw = extra => ({ type: "character", items: [{ type: "class", name: "Swashbuckler", system: { levels: 3 } }, flo, ...extra], getFlag: () => null, system: { abilities: { cha: { mod: 3 } } } });
const rapier = { name: "Rapier", type: "weapon", system: { damage: "1d8+3", damageType: "piercing", traits: "finesse" } };
let r = R.ridersFor(sw([]), rapier, null, { melee: true }).find(x => x.key === "opening-flourish");
assert.ok(r && r.free && r.times === 1 && r.damage.formula === "3", "Opening Flourish +3");
r = R.ridersFor(sw([{ type: "ability", name: "Every Move a Statement", system: {} }]), rapier, null, { melee: true }).find(x => x.key === "opening-flourish");
assert.equal(r.times, 2);
assert.ok(!R.ridersFor(sw([]), rapier, null, { melee: false }).some(x => x.key === "opening-flourish"), "melee only");
// (10) Duel's Rhythm: one short line from the map, not the rules again.
assert.match(read("module/turns.mjs"), /Duel's Rhythm applies: \$\{foes\[0\]\.name\} is the only enemy within your reach\.`\)/);
// (11) Dash and the other common actions as buttons; (12) a sheet with no weapon says so.
const CB = await import("../arneyan/module/combat.mjs");
assert.deepEqual(CB.QUICK_ACTIONS.slice(0, 2), ["Dash", "Disengage"]);
assert.match(read("templates/actor/combat-tools.hbs"), /combat\.quick/);
assert.match(read("templates/actor/combat-tools.hbs"), /combat\.noWeapon/);
console.log("c42_173: ok");
