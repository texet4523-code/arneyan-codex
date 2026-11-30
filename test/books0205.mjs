// HB v0.10.105 (R-S50): a Pact servant's attacks follow its Shared Summons row (the Spined Devil throws one tail spine).
import assert from "node:assert/strict";
import fs from "node:fs";
import "./harness.mjs";
const W = await import("../arneyan/module/summons.mjs");
const { attacksOf } = await import("../arneyan/module/multiattack.mjs");
const row = name => Object.values(W.PACT_PATHS).flatMap(p => p.pool.flat()).find(s => s.name === name);
const monster = name => {
  const dir = new URL("../packs-src/monsters/", import.meta.url);
  for (const f of fs.readdirSync(dir)) { const j = JSON.parse(fs.readFileSync(new URL(f, dir), "utf8")); if (j.name === name && j.type) return j; }
};
const armed = (creature, servant) => W.applyServantAttacks(structuredClone(monster(creature).items), (typeof servant === "string" ? row(servant) : servant).stats).filter(i => i.type === "weapon");
const weapons = (creature, servant) => armed(creature, servant).map(i => i.name);
const count = (creature, servant, name) => armed(creature, servant).filter(i => i.name.startsWith(name)).reduce((t, i) => t + attacksOf(i), 0);
assert.match(row("Spined Devil").stats, /one tail spine \+4/);
assert.deepEqual(weapons("Spined Devil", "Spined Devil"), ["Bite", "Tail spine"], "one spine, as the table reads");
assert.deepEqual(weapons("Quasit", "Quasit"), ["Claw", "Claw", "Bite"], "two Claw items already make the table's x2");
assert.deepEqual(weapons("Dretch", "Dretch pair"), ["Bite", "Claw"], "the table's claw is one attack");
assert.equal(count("Spined Devil", "Spined Devil", "Tail spine"), 1, "the trait says one attack too");
assert.equal(count("Dretch", "Dretch pair", "Claw"), 1);
assert.equal(count("Quasit", "Quasit", "Claw"), 2);
assert.equal(count("Barbed Devil", "Barbed Devil", "Claw"), 2);
assert.equal(attacksOf(monster("Spined Devil").items.find(i => i.name.startsWith("Tail"))), 2, "the Bestiary's own devil still throws two");
// Every servant: the attacks rolled match its row wherever the row names the attack.
for (const sv of Object.values(W.PACT_PATHS).flatMap(p => p.pool.flat())) {
  const ws = armed(sv.creature, sv);
  const seen = new Set();
  for (const w of ws) {
    const n = W.servantAttackCount(w.name, sv.stats), key = w.name.replace(/\s+[×x]\s*\d+$/, "").toLowerCase();
    if (n == null || seen.has(key)) continue;
    seen.add(key);
    assert.equal(ws.filter(x => x.name.replace(/\s+[×x]\s*\d+$/, "").toLowerCase() === key).reduce((t, x) => t + attacksOf(x), 0), n, `${sv.name} ${key}`);
  }
}
assert.equal(W.servantAttackName("Claw", "Claw +9 (2d6+3) x2 and tail +9 (4d6+3)"), "Claw ×2");
assert.equal(W.servantAttackName("Dagger", "Shortbow +3 (2d4, 40ft)"), "Dagger", "an attack the row doesn't name is left alone");
console.log("OK HB 0.10.105");
