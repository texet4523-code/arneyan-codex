/**
 * Tougher or weaker monsters in one click (R-F80, Kieran 9 Dec): a monster moved up or down a Level by Monsters &
 * Treasure's Building Your Own targets. Each step changes it by what the table changes between the two Levels: HP
 * and a round's damage in proportion to their targets, AC and Attack by their columns, saves and DCs by the change in
 * half its Level. The changes are one effect ("Tougher (+1 Level)"), so Back to normal takes them off; its Level is set
 * too (for the encounter budget) and put back with it. Only for monsters (not characters), on the token's own copy.
 */
const SYS = "arneyan";
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const EFFECT = "arnAdjust";

/** Monsters & Treasure, Building Your Own: Level to [HP, AC, Attack, Damage a round]. */
export const TARGETS = {
  1: [13, 14, 3, 8], 2: [14, 14, 4, 12], 3: [15, 15, 5, 14], 4: [15, 15, 6, 16], 5: [20, 16, 7, 20], 6: [21, 16, 8, 21],
  7: [31, 17, 9, 21], 8: [41, 17, 10, 22], 9: [41, 18, 11, 23], 10: [50, 18, 12, 27], 11: [50, 19, 13, 32], 12: [54, 19, 14, 32],
  13: [54, 20, 15, 32], 14: [54, 20, 16, 32], 15: [75, 21, 17, 32], 16: [75, 21, 18, 32], 17: [75, 22, 19, 38], 18: [75, 22, 20, 38],
  19: [81, 23, 21, 38], 20: [81, 23, 22, 38], 21: [81, 24, 23, 39], 22: [81, 24, 24, 40], 23: [81, 25, 25, 40], 24: [81, 25, 26, 41]
};
const row = l => TARGETS[Math.min(24, Math.max(1, Math.round(l) || 1))];
const half = l => Math.max(1, Math.floor((Number(l) || 0) / 2));

/** A damage formula's average ("1d8+3": 7.5). Pure. */
export function averageOf(formula) {
  let total = 0;
  for (const m of String(formula ?? "").replace(/\s+/g, "").matchAll(/([+-]?)(\d*)d(\d+)|([+-]?)(\d+)(?!\d*d)/gi)) {
    if (m[3]) total += (m[1] === "-" ? -1 : 1) * (Number(m[2]) || 1) * (Number(m[3]) + 1) / 2;
    else if (m[5]) total += (m[4] === "-" ? -1 : 1) * Number(m[5]);
  }
  return total;
}

/**
 * The changes for moving a monster from its own Level `from` to `to`: { level, hp, ac, attack, damage, save, dc }.
 * `hpMax`: its own Max HP; `hit`: the average of one of its hits. Pure.
 */
export function stepChanges(from, to, { hpMax = 0, hit = 0 } = {}) {
  const a = row(from), b = row(to);
  const hp = Math.round(hpMax * (b[0] / a[0]) - hpMax);
  // A round's damage in proportion; one hit's share of it, as a flat bonus on each hit.
  const damage = Math.round(hit * (b[3] / a[3]) - hit);
  return { level: to, hp, ac: b[1] - a[1], attack: b[2] - a[2], damage, save: half(to) - half(from), dc: half(to) - half(from) };
}

/** The effect's rules for those changes (no zero ones). Pure. */
export function changeRules(c, { ownDC = true } = {}) {
  const R = (key, value, label) => ({ key, value: String(value), when: "", label });
  const out = [];
  const label = `${c.level > c.from ? "Tougher" : "Weaker"} (Level ${c.level})`;
  if (c.hp) out.push(R("hp.max", c.hp, label));
  if (c.ac) out.push(R("ac", c.ac, label));
  if (c.attack) out.push(R("attack", c.attack, label));
  if (c.damage) out.push(R("damage", c.damage > 0 ? `+${c.damage}` : `${c.damage}`, label));
  if (c.save) out.push(R("save", c.save, label));
  // A block with no spell DC of its own works it out from its Level, which moves already.
  if (c.dc && ownDC) out.push(R("spell.dc", c.dc, label));
  return out;
}

const own = actor => actor?.flags?.[SYS]?.adjust ?? null;

/** Move a monster `steps` Levels from where it is now (+1 tougher, -1 weaker; 0: back to normal). */
export async function adjustMonster(actor, steps) {
  if (!actor || actor.type !== "npc" || !actor.isOwner) return null;
  // A Mythic creature is beyond the table (and its Mythic line carries its rules): left as it is.
  if (/mythic/i.test(String(actor.system?.details?.levelText ?? "")) && !own(actor)) {
    ui.notifications.info(`${actor.token?.name ?? actor.name} is Mythic: beyond the Building Your Own table, so it isn't changed.`);
    return null;
  }
  const prev = own(actor);
  const lv = Number(actor.system.level);
  const base = prev?.level ?? (Number.isFinite(lv) ? lv : 1);
  const asked = steps === 0 ? 0 : Math.max(-5, Math.min(5, (prev?.steps ?? 0) + steps));
  const to = Math.max(0, Math.min(24, base + asked));
  // Clamped at Level 0 or 24: only the Levels it really moved count, so the next press undoes one.
  const total = to - base;
  // Its own numbers, without the last adjustment.
  const old = actor.effects.find(e => e.flags?.[SYS]?.[EFFECT]);
  const hpMax = Number(actor._source?.system?.attributes?.hp?.max ?? actor.system.attributes.hp.max) || 0;
  const weapon = actor.items.find(i => i.type === "weapon" && i.system?.damage);
  const c = { ...stepChanges(base, to, { hpMax, hit: averageOf(weapon?.system?.damage) }), from: base };
  const oldHp = Number(old?.flags?.[SYS]?.rules?.find(r => r.key === "hp.max")?.value) || 0;
  if (old) await old.delete();
  const rules = total ? changeRules(c, { ownDC: !!Number(actor.system.attributes?.spellDC) }) : [];
  if (rules.length) {
    await actor.createEmbeddedDocuments("ActiveEffect", [{
      name: `${total > 0 ? "Tougher" : "Weaker"} (${total > 0 ? "+" : ""}${total} Level${Math.abs(total) > 1 ? "s" : ""})`,
      img: total > 0 ? "icons/svg/upgrade.svg" : "icons/svg/downgrade.svg",
      flags: { [SYS]: { [EFFECT]: true, rules, sourceName: "Tougher or weaker" } }
    }]);
  }
  // Its Level for the encounter budget, and its HP moved with its Max HP (never to 0 by this).
  const newHp = total ? c.hp : 0;
  const hp = Number(actor.system.attributes.hp.value) || 0;
  // Its "½" or "¼" (the Level line's text) is kept and comes back with Back to normal.
  const text = prev ? (prev.levelText ?? "") : String(actor.system?.details?.levelText ?? "");
  await actor.update({
    "system.level": total ? to : base,
    "system.details.levelText": total ? "" : text,
    // A creature at 0 HP or below stays there (this never brings one back).
    ...(hp > 0 ? { "system.attributes.hp.value": Math.max(1, hp + newHp - oldHp) } : {}),
    [`flags.${SYS}.adjust`]: total ? { steps: total, level: base, levelText: text } : null
  });
  return { name: actor.token?.name ?? actor.name, base, to: total ? to : base, total, c, rules };
}

function changeLine(r) {
  if (!r.total) return `${esc(r.name)}: back to its own numbers (Level ${r.base}).`;
  const c = r.c, sg = n => (n > 0 ? `+${n}` : `${n}`);
  const bits = [c.hp && `Max HP ${sg(c.hp)}`, c.ac && `AC ${sg(c.ac)}`, c.attack && `Attack ${sg(c.attack)}`, c.damage && `damage ${sg(c.damage)} a hit`, c.save && `saves and spell DC ${sg(c.save)}`].filter(Boolean);
  return `${esc(r.name)}: Level ${r.base} to ${r.to}${bits.length ? ` (${bits.join(", ")})` : " (the table changes nothing between those Levels)"}.`;
}

/** The GM's tool: the selected monsters one Level tougher or weaker, or back to normal. */
export async function adjustDialog() {
  if (!game.user.isGM) return;
  const actors = [...new Set((canvas?.tokens?.controlled ?? []).map(t => t.actor).filter(a => a?.type === "npc"))];
  if (!actors.length) return ui.notifications.info("Select the monsters' tokens first.");
  const now = actors.map(a => `<li>${esc(a.token?.name ?? a.name)}: Level ${a.system.level}${own(a) ? ` (${own(a).steps > 0 ? "+" : ""}${own(a).steps} from ${own(a).level})` : ""}</li>`).join("");
  const steps = await foundry.applications.api.DialogV2.wait({
    window: { title: "Tougher or weaker", icon: "fa-solid fa-scale-unbalanced" }, classes: ["arneyan"], position: { width: 380 },
    content: `<p class="arn-hint">A Level up or down by the Building Your Own table (Monsters &amp; Treasure): HP and a hit's damage in proportion, AC and Attack by its columns, saves and spell DC with half its Level (an ability's own DC stays). Press again for another Level. A linked monster's sheet changes for every token of it.</p><ul>${now}</ul>`,
    buttons: [
      { action: "weaker", label: "Weaker (-1 Level)", icon: "fa-solid fa-arrow-down", callback: () => -1 },
      { action: "normal", label: "Back to normal", icon: "fa-solid fa-rotate-left", callback: () => 0 },
      { action: "tougher", label: "Tougher (+1 Level)", icon: "fa-solid fa-arrow-up", default: true, callback: () => 1 }
    ],
    rejectClose: false
  }).catch(() => null);
  if (steps === null || steps === undefined) return;
  const out = [];
  for (const a of actors) {
    const r = await adjustMonster(a, steps).catch(err => { console.warn("Arneyan | adjust", err); return null; });
    if (r) out.push(r);
  }
  if (!out.length) return;
  return ChatMessage.create({ speaker: { alias: "Tougher or weaker" }, whisper: game.users.filter(u => u.isGM).map(u => u.id),
    content: `<div class="arn-card"><header class="arn-card-title"><i class="fa-solid fa-scale-unbalanced"></i> <span>Tougher or weaker</span></header><ul>${out.map(r => `<li>${changeLine(r)}</li>`).join("")}</ul></div>` });
}
