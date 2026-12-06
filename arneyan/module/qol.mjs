/**
 * Table conveniences (Feature Board QoL, 19 Oct 2026):
 * - Monsters roll initiative when combat starts; identical monsters (six goblins) share one roll and act together.
 * - Hovering a monster shows players how hurt it looks (Unhurt, Hurt, Bloodied, Near death, Down); the GM sees
 *   its HP and AC.
 * - Drag a weapon, spell, ability or potion from a sheet to the macro bar: clicking it uses that item for the
 *   selected token (or your character).
 */
import { turnDamageFor } from "./counters.mjs";
import { regenFor, regenStep } from "./regen.mjs";
import { unset } from "./compat.mjs";
import { expiryIndex } from "./fight.mjs";
const SYS = "arneyan";
const isGM = () => !!game.users?.activeGM?.isSelf;

/* -------------------------------------------- */
/*  Group initiative                            */
/* -------------------------------------------- */

/** One key per kind of monster: the same base actor (unlinked tokens) and name. */
const groupKey = c => `${c.actorId ?? ""}|${c.token?.name ?? c.name}`;

export async function rollMonsterInitiative(combat) {
  // A solo's second turn (solo.mjs) isn't rolled: it follows the first's, set below.
  const todo = combat.combatants.filter(c => c.initiative === null && c.actor?.type === "npc" && !c.isDefeated && !c.flags?.[SYS]?.soloOf);
  if (!todo.length) return;
  const share = game.settings.get(SYS, "groupInitiative");
  const groups = new Map();
  for (const c of todo) {
    const k = share ? groupKey(c) : c.id;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(c);
  }
  const leaders = [...groups.values()].map(g => g[0].id);
  await combat.rollInitiative(leaders, { updateTurn: false, messageOptions: { rollMode: CONST.DICE_ROLL_MODES.PRIVATE } });
  const updates = [];
  for (const g of groups.values()) {
    const init = combat.combatants.get(g[0].id)?.initiative;
    for (const c of g.slice(1)) updates.push({ _id: c.id, initiative: init });
  }
  // Each solo's second turn, from its first, before the fight's first turn is worked out.
  const { secondInitiative } = await import("./solo.mjs");
  for (const t of combat.combatants.filter(c => c.flags?.[SYS]?.soloOf && c.initiative === null)) {
    const first = combat.combatants.get(t.flags[SYS].soloOf);
    const init = updates.find(u => u._id === first?.id)?.initiative ?? first?.initiative;
    if (Number.isFinite(init)) updates.push({ _id: t.id, initiative: secondInitiative(init, combat.combatants.filter(c => c.id !== t.id && c.id !== first.id).map(c => updates.find(u => u._id === c.id)?.initiative ?? c.initiative)) });
  }
  if (updates.length) await combat.updateEmbeddedDocuments("Combatant", updates, { arneyanSolo: true });
}

/* -------------------------------------------- */
/*  How hurt it looks                           */
/* -------------------------------------------- */

export function healthWord(hp) {
  const max = Number(hp?.max) || 0, v = Number(hp?.value) || 0;
  if (!max) return "";
  if (v <= 0) return "Down";
  const f = v / max;
  if (f >= 1) return "Unhurt";
  if (f > 0.5) return "Hurt";
  if (f > 0.25) return "Bloodied";
  return "Near death";
}
const WORD_COLOUR = { Unhurt: 0xb9e3b0, Hurt: 0xf3d58a, Bloodied: 0xf0a060, "Near death": 0xff6b5b, Down: 0xbbbbbb };

/**
 * What a hovered monster's tooltip adds (T49, 20 Oct: a label drawn on the token didn't show): players see how hurt
 * it looks, the GM its HP and AC with that word under them. Shown through the token's own tooltip, which core draws and keeps on top.
 */
export function healthLabel(token) {
  if (!token?.hover || !game.settings.get(SYS, "healthWords")) return "";
  const actor = token.actor;
  if (!actor || actor.type !== "npc") return "";
  const hp = actor.system.attributes?.hp;
  // The GM sees the numbers with the players' word under them (Kieran, 20 Oct), so they know what the table sees.
  if (game.user.isGM) {
    const nums = `HP ${hp?.value ?? "?"}/${hp?.max ?? "?"} · AC ${actor.system.acTotal ?? actor.system.attributes?.ac ?? "?"}`;
    const word = healthWord(hp);
    return word ? `${nums}\n${word}` : nums;
  }
  if (actor.isOwner || token.document.hidden) return "";
  return healthWord(hp);
}

function showHealth(token) {
  token.renderFlags?.set?.({ refreshTooltip: true });
}

/* -------------------------------------------- */
/*  Macro bar                                   */
/* -------------------------------------------- */

/** Use an item by name on the selected token's actor (or your character): attack, cast, use. */
export async function useItem(name, type = "") {
  const actor = canvas?.tokens?.controlled?.[0]?.actor ?? game.user.character;
  if (!actor) return ui.notifications.warn("Select a token (or assign your character) to use that.");
  const item = actor.items.find(i => i.name === name && (!type || i.type === type));
  if (!item) return ui.notifications.warn(`${actor.name} has no ${name}.`);
  return item.use();
}

async function itemMacro(data, slot) {
  const item = data.uuid ? await fromUuid(data.uuid).catch(() => null) : null;
  if (!item?.actor) return ui.notifications.warn("Drag the item from a character's or monster's sheet.");
  const command = `game.arneyan.useItem(${JSON.stringify(item.name)}, ${JSON.stringify(item.type)});`;
  let macro = game.macros.find(m => m.name === item.name && m.command === command && m.isOwner);
  if (!macro) macro = await Macro.create({ name: item.name, type: "script", img: item.img, command, flags: { [SYS]: { itemMacro: true } } });
  if (macro) await game.user.assignHotbarMacro(macro, slot);
}

/* -------------------------------------------- */

/* -------------------------------------------- */
/*  Reach and range                             */
/* -------------------------------------------- */

/** Feet between two tokens, counted in squares between their nearest squares (as the grid counts movement). */
export function feetBetween(a, b) {
  const scene = a.parent ?? canvas.scene;
  const size = scene.grid.size, dist = scene.grid.distance || 5;
  const sq = t => {
    const out = [], x0 = Math.round(t.x / size), y0 = Math.round(t.y / size);
    const w = Math.max(1, Math.round(t.width ?? 1)), h = Math.max(1, Math.round(t.height ?? 1));
    for (let i = 0; i < w; i++) for (let j = 0; j < h; j++) out.push([x0 + i, y0 + j]);
    return out;
  };
  let best = Infinity;
  for (const [ax, ay] of sq(a)) for (const [bx, by] of sq(b)) best = Math.min(best, Math.max(Math.abs(ax - bx), Math.abs(ay - by)));
  return best * dist;
}

/**
 * A weapon's reach and range: { reach, normal, long }. Melee reach is 5ft (10ft with the Reach trait). A range of
 * "60–200 ft" is 60 normal, 200 long; a single "20 ft" (thrown, a sling) is 20 normal, 40 long (Disadvantage
 * beyond the listed range, up to twice it, as the pregen sheets print it).
 */
export function rangeOf(item) {
  const s = item?.system ?? {};
  // A longer reach from the wielder (a Bugbear's +5ft on melee attacks: the `reach` rule).
  const m = item?.actor?.system?.mods;
  // ...and from rules on this weapon alone (an Infuser's Reach Extended: scope "item:<id>").
  let own = 0;
  try { own = Number(m?.forWeapon?.(item)?.mods?.sum?.("reach")) || 0; } catch { own = 0; }
  const more = (Number(m?.sum?.("reach")) || 0) + own;
  const reach = (/\breach\b/i.test(s.traits ?? "") ? 10 : 5) + more;
  const txt = String(s.range ?? "");
  const two = txt.match(/(\d+)\s*[–-]\s*(\d+)/);
  if (two) return { reach: s.ranged ? 0 : reach, normal: Number(two[1]), long: Number(two[2]) };
  const one = txt.match(/(\d+)\s*ft/i) ?? txt.match(/^(\d+)$/);
  if (one) return { reach: s.ranged ? 0 : reach, normal: Number(one[1]), long: Number(one[1]) * 2 };
  return { reach, normal: 0, long: 0 };
}

/** A spell's range in feet, or null for Touch, Self or one it can't read ("Range 150ft" -> 150). */
export function spellRange(spell) {
  const t = String(spell?.system?.range ?? "");
  if (/touch/i.test(t)) return 5;
  const m = t.match(/(\d+)\s*ft/i);
  return m ? Number(m[1]) : null;
}

/** Warn when a spell's targets are out of its range (casting still goes ahead: the GM may know better). */
export function warnSpellRange(actor, spell) {
  const r = spellRange(spell);
  const from = actor?.token?.object ?? actor?.getActiveTokens?.()?.[0];
  if (!r || !from) return;
  const far = Array.from(game.user.targets ?? []).filter(t => feetBetween(from.document, t.document) > r);
  if (far.length) ui.notifications.warn(`${spell.name} reaches ${r}ft: ${far.map(t => `${t.name} (${feetBetween(from.document, t.document)}ft)`).join(", ")} ${far.length === 1 ? "is" : "are"} out of range.`);
}

/* -------------------------------------------- */
/*  Floating numbers                            */
/* -------------------------------------------- */

function floatHp(actor, changes, options) {
  if (!game.settings.get(SYS, "floatingNumbers")) return;
  const pops = [];
  const now = foundry.utils.getProperty(changes, "system.attributes.hp.value");
  const prev = options?.arneyanPrevHp?.[actor.id];
  // A solo's new phase (solo.mjs) shows as the phase, not as healing.
  if (options?.arneyanPhase?.[actor.id]) pops.push({ d: 0, text: () => `Phase ${options.arneyanPhase[actor.id]}`, fill: () => 0xf0a060 });
  else if (now !== undefined && prev !== undefined && now !== prev) pops.push({ d: now - prev, text: d => `${d > 0 ? "+" : ""}${d}`, fill: d => (d < 0 ? 0xff5c4d : 0x6be36b) });
  // Temporary HP: blue, so a hit soaked by it still shows.
  const tNow = foundry.utils.getProperty(changes, "system.attributes.hp.temp");
  const tPrev = options?.arneyanPrevTemp?.[actor.id];
  if (tNow !== undefined && tPrev !== undefined && Number(tNow) !== Number(tPrev)) pops.push({ d: Number(tNow) - Number(tPrev), text: d => `${d > 0 ? "+" : ""}${d} temp`, fill: () => 0x6bb4ff });
  // Non-lethal damage only moves its own box: show it too (grey).
  const sNow = foundry.utils.getProperty(changes, "flags.arneyan.subdual");
  const sPrev = options?.arneyanPrevSubdual?.[actor.id];
  if (sNow !== undefined && sPrev !== undefined && Number(sNow) > Number(sPrev)) pops.push({ d: Number(sNow) - Number(sPrev), text: d => `-${d} non-lethal`, fill: () => 0xc0c0c0 });
  if (!pops.length) return;
  for (const t of actor.getActiveTokens?.(true) ?? []) {
    if (!t.visible) continue;
    pops.forEach((p, i) => canvas.interface?.createScrollingText?.({ x: t.center.x, y: t.center.y + i * 30 }, p.text(p.d), {
      anchor: CONST.TEXT_ANCHOR_POINTS.TOP, direction: CONST.TEXT_ANCHOR_POINTS.TOP, distance: t.h, fontSize: i ? 26 : 32,
      fill: p.fill(p.d), stroke: 0x000000, strokeThickness: 4, jitter: 0.25
    }));
  }
}

/* -------------------------------------------- */
/*  Reach ring                                  */
/* -------------------------------------------- */

function reachRing(token) {
  const old = token.children?.find?.(c => c.name === "arnReach");
  if (old) { token.removeChild(old); old.destroy(); }
  if (!token.controlled || !game.settings.get(SYS, "reachRing") || !token.actor?.isOwner) return;
  // Creatures only: not item piles, storage, the party token or hazards.
  if (!["character", "npc"].includes(token.actor.type) || token.actor.flags?.["item-piles"]?.data?.enabled || token.document?.flags?.["item-piles"]?.data?.enabled) return;
  const weapons = token.actor.items.filter(i => i.type === "weapon" && i.system.equipped && !i.system.ranged);
  const reach = weapons.some(w => /\breach\b/i.test(w.system.traits ?? "")) ? 10 : 5;
  const grid = canvas.scene.grid;
  const pad = (reach / (grid.distance || 5)) * grid.size;
  const g = new PIXI.Graphics();
  g.name = "arnReach";
  g.lineStyle(2, 0xd4b062, 0.5);
  g.drawRoundedRect(-pad, -pad, token.w + 2 * pad, token.h + 2 * pad, grid.size * 0.25);
  g.eventMode = "none";
  token.addChildAt(g, 0);
}

/* -------------------------------------------- */
/*  Start of turn reminders                     */
/* -------------------------------------------- */

/**
 * Features that do something at the start of their owner's turn (QoL Batch C): the item, the effect it offers (by its
 * `applies` name) and the line. A Castellan's Ward (Shield of the Wall).
 */
export const TURN_START = [
  { item: "Shield of the Wall", apply: "Ward", text: "Ward: target an ally within 30ft that hasn't moved since the start of its last turn; the first attack against it before your next turn has Disadvantage." },
  // The Rogue's movement tricks (QoL Batch E): a line only.
  { item: "Cunning Step", text: "Cunning Step: once this round, you may move away from a creature in melee reach without provoking." },
  { item: "Fleet Shadow", text: "Fleet Shadow: once this round, you may Hide as part of your movement if you end it unseen (behind full cover or in heavy obscurement); running or charging doesn't hinder Hide or Move Silently." },
  // The Monk's Body of Iron (9th): only while a condition it can end is on the Monk.
  { item: "Ki: Body of Iron", act: "Body of Iron", when: a => [...(a.statuses ?? [])].some(id => BODY_OF_IRON.has(id)), text: "Body of Iron: spend 2 ki to end one condition on you (no action, even while incapacitated)." },
  { item: "Ki: Body of Iron", act: "Body of Iron Made Whole", when: a => [...(a.statuses ?? [])].some(id => BODY_OF_IRON.has(id)), text: "Body of Iron (15th): spend 2 ki to end every condition on you and heal 4d8 HP." }
];

/** The conditions Body of Iron ends ("Stunned, Paralysed, Poisoned, Frightened, Charmed and the like"). */
const BODY_OF_IRON = new Set(["stunned", "paralysed", "poisoned", "frightened", "terrified", "charmed", "dazed", "blinded", "deafened", "confused", "fascinated", "shaken", "weakened", "slowed", "addled", "dazzled", "sickened", "restrained", "incapacitated"]);

/** The start-of-turn lines and buttons for a creature's own features: [{ text, button }]. */
export function turnStartFeatures(actor) {
  const out = [];
  for (const t of TURN_START) {
    const item = [...(actor?.items ?? [])].find(i => ["ability", "feat"].includes(i.type) && i.name === t.item);
    if (!item) continue;
    if (t.when && !t.when(actor)) continue;
    // An option used from the card (the out-of-turn card's button): only one open at this level, and paid for.
    if (t.act) {
      const act = (item.availableActivities ?? []).find(a => a.name === t.act);
      if (!act) continue;
      const cost = Number(act.cost ?? 1), count = item.usesCount;
      if (cost > 0 && count && count.value < cost) continue;
      out.push({ text: t.text, button: `<button type="button" class="arn-oot-use" data-actor-uuid="${actor.uuid}" data-item-id="${item.id}" data-act="${foundry.utils.escapeHTML(t.act)}"><i class="fa-solid fa-bolt"></i> ${foundry.utils.escapeHTML(t.act)}</button>` });
      continue;
    }
    const idx = t.apply ? (item.system?.applies ?? []).findIndex(e => (e.name || item.name) === t.apply) : -1;
    const cl = Number([...(actor.items ?? [])].find(i => i.type === "class")?.system?.levels) || 1;
    out.push({ text: t.text, button: idx >= 0 ? `<button type="button" class="arn-apply-effect" data-item-uuid="${item.uuid}" data-index="${idx}" data-cl="${cl}"><i class="fa-solid fa-shield"></i> ${foundry.utils.escapeHTML(t.apply)}: apply to targets</button>` : "" });
  }
  return out;
}

export async function turnReminder(combat, c = combat.combatant) {
  if (!game.settings.get(SYS, "turnReminders")) return;
  const actor = c?.actor;
  if (!actor || c.defeated) return;
  const lines = [];
  const conc = actor.effects.find(e => e.flags?.[SYS]?.concentration);
  if (conc) lines.push(`Concentrating on ${conc.flags[SYS].sourceName ?? conc.name.replace(/^Concentrating:\s*/, "")}.`);
  for (const e of actor.effects) {
    const x = e.flags?.[SYS]?.expires;
    if (!x || x.combat !== combat.id) continue;
    const left = x.round - combat.round;
    // A condition to the end of this creature's turn (Codex, Rounds): it ends as this turn ends.
    if (x.after && x.round === combat.round && expiryIndex(combat, x) === (combat.turn ?? 0)) lines.push(`${e.name} ends at the end of this turn.`);
    else if (!x.after && left === 1) lines.push(`${e.name} ends at the start of its next turn.`);
  }
  // A solo's regeneration and ongoing damage come at the start of its first turn only (M&T v0.10.41).
  const secondTurn = !!c.flags?.[SYS]?.soloOf;
  // (Regeneration the system works out itself posts its own line: regenerate below.)
  const rf = secondTurn ? null : regenFor(actor);
  const regen = secondTurn || (rf?.regen && autoRegen()) ? null
    : actor.items.find(i => /regenerat/i.test(i.name) && !/^skilled regeneration$/i.test(i.name));
  if (regen) lines.push(`${regen.name}: ${String(regen.system.description ?? "").replace(/<[^>]+>/g, "").slice(0, 160)}`);
  const ongoing = [...(actor.statuses ?? [])].filter(id => (secondTurn ? ["poisoned", "confused", "bleeding"] : ["burning", "bleeding", "poisoned", "confused"]).includes(id));
  for (const id of ongoing) {
    // A solo's second turn: no poison damage (once a round), but its end-of-turn save still comes.
    const d = secondTurn ? null : turnDamageFor(actor, id);
    lines.push(`${({ burning: `${d?.label ?? "Burning"}: ${d?.formula ?? "1d6"} fire (card above)`, poisoned: d ? `${d.label}: ${d.formula} poison (card above), then a Fortitude save at the end of the turn` : "Poisoned: a Fortitude save at the end of the turn", confused: "Confused: roll 1d10 for what it does", bleeding: d ? `${d.label}: ${d.formula} (card above), then a Fortitude save at the end of the turn` : "Bleeding: a Fortitude save at the end of the turn" })[id]}.`);
  }
  if (actor.system.attributes?.stable === false && actor.system.attributes?.state === "dying") lines.push("Dying: loses 1 HP (card above).");
  // A character's own features that act at the start of its turn (a Castellan's Ward): a line and the button.
  const starts = secondTurn ? [] : turnStartFeatures(actor);
  lines.push(...starts.map(x => x.text));
  if (!lines.length) return;
  const owners = game.users.filter(u => u.active && (u.isGM || actor.testUserPermission(u, "OWNER"))).map(u => u.id);
  return ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor, token: c.token }), whisper: owners,
    content: `<div class="arn-card arn-report"><header class="arn-card-title"><i class="fa-solid fa-hourglass-start"></i> <span>${foundry.utils.escapeHTML(c.name)}'s turn</span></header><ul>${lines.map(l => `<li>${foundry.utils.escapeHTML(l)}</li>`).join("")}</ul>${starts.map(x => x.button).join("")}</div>`
  });
}

/* -------------------------------------------- */
/*  Regeneration                                */
/* -------------------------------------------- */

export const autoRegen = () => { try { return game.settings.get(SYS, "autoRegen") !== false; } catch { return true; } };

/**
 * The start of a regenerating creature's turn (the GM's client): it regains its HP, unless damage that stops it
 * (fire on a troll) landed since its last turn. Once per turn, and on a solo's first turn each round only.
 */
export async function regenerate(combat, c = combat.combatant, round = combat.round) {
  if (!autoRegen()) return;
  const actor = c?.actor;
  if (!actor || c.isDefeated || c.defeated || c.flags?.[SYS]?.soloOf) return;
  const rf = regenFor(actor);
  if (!rf?.regen) return;
  // Keyed on the creature and the round its turn began (a combatant added or removed earlier in the order renumbers
  // the turns without it being a new turn).
  const mark = `${combat.id}.${round}.${c.id}`;
  if (actor.getFlag(SYS, "regenAt") === mark) return;
  const hp = actor.system.attributes?.hp ?? {};
  const st = actor.getFlag(SYS, "regenStopped");
  const stoppedBy = st && typeof st === "object" ? (st.combat === combat.id ? String(st.type ?? "") : "") : String(st ?? "");
  const step = regenStep(rf.regen, { value: hp.value, max: hp.effectiveMax ?? hp.max }, stoppedBy);
  await actor.update({ [`flags.${SYS}.regenAt`]: mark, ...(st ? unset(`flags.${SYS}.regenStopped`) : {}) });
  if (step.reason === "full" || step.reason === "down") return;
  let line;
  if (step.stopped) line = `${rf.item.name} doesn't work this turn (${step.reason} damage).`;
  else {
    await actor.applyDamage(step.heal, { mult: -1 });
    const now = actor.system.attributes?.hp?.value ?? "?";
    line = `${rf.item.name}: regains ${step.heal} HP (now ${now}/${hp.effectiveMax ?? hp.max}).`;
  }
  const extra = rf.regen.otherStops ? " (Running water, holy water or sunlight stop it too: the GM's call.)" : "";
  return ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor, token: c.token }),
    whisper: game.users.filter(u => u.isGM).map(u => u.id),
    content: `<div class="arn-card"><p><i class="fa-solid fa-heart-pulse"></i> ${foundry.utils.escapeHTML(line + extra)}</p></div>`
  });
}

/** Combat that rolls the monsters' initiative before the first turn starts (so turn-start cards go to the right creature). */
export function combatClass(Base) {
  return class ArneyanCombat extends Base {
    async startCombat() {
      if (game.user.isGM) await rollMonsterInitiative(this).catch(err => console.warn("Arneyan | initiative", err));
      return super.startCombat();
    }
  };
}

/**
 * The Witch's Patron's Change (7th) gives a natural weapon: claws, 1d6, lethal (unless the Patron says otherwise; the
 * player can rename it). The weapon to add, or null when the creature has no Patron's Change or already has it. Pure.
 */
export function patronClaws(actor) {
  const items = [...(actor?.items ?? [])];
  const pc = items.find(i => i.type === "ability" && i.name === "Patron's Change");
  if (!pc || items.some(i => i.type === "weapon" && i.flags?.[SYS]?.patronChange)) return null;
  return {
    name: "Claws (Patron's Change)", type: "weapon", img: "systems/arneyan/assets/icons/action-fist.svg",
    system: { damage: "1d6", damageType: "slashing", ability: "str", ranged: false, traits: "", equipped: true, slots: 0,
      description: "<p>Your Patron's Physical Change gives you a natural weapon: claws unless your Patron says otherwise (rename it to match), 1d6, lethal.</p>" },
    flags: { [SYS]: { patronChange: true, grantedBy: pc.id } }
  };
}

export function registerQol() {
  // Patron's Change: its natural weapon arrives with it, and goes with it.
  Hooks.on("createItem", (item, options, userId) => {
    if (userId !== game.user.id || item.type !== "ability" || item.name !== "Patron's Change" || !item.actor) return;
    const w = patronClaws(item.actor);
    if (w) item.actor.createEmbeddedDocuments("Item", [w]).catch(err => console.warn("Arneyan | Patron's Change", err));
  });
  Hooks.on("deleteItem", (item, options, userId) => {
    if (userId !== game.user.id || item.type !== "ability" || item.name !== "Patron's Change" || !item.actor) return;
    const claws = item.actor.items.filter(i => i.type === "weapon" && i.flags?.[SYS]?.patronChange && i.flags[SYS].grantedBy === item.id).map(i => i.id);
    if (claws.length) item.actor.deleteEmbeddedDocuments("Item", claws).catch(err => console.warn("Arneyan | Patron's Change", err));
  });
  game.settings.register(SYS, "floatingNumbers", {
    name: "Floating damage and healing numbers", hint: "Applying damage or healing pops the number over the token (red for damage, green for healing).",
    scope: "world", config: true, type: Boolean, default: true
  });
  game.settings.register(SYS, "reachRing", {
    name: "Reach ring on your selected token", hint: "A faint square at your melee reach (5ft, 10ft with a Reach weapon), to see who you can hit or who can make an attack of opportunity. Also a switch in the token tools and Shift+R.",
    scope: "client", config: true, type: Boolean, default: true, onChange: value => {
      canvas?.tokens?.controlled.forEach(reachRing);
      // The switch in the token tools keeps its own state: set it, so Shift+R and the settings window light it too.
      const tool = ui.controls?.controls?.tokens?.tools?.arnReach;
      if (tool) tool.active = !!value;
      ui.controls?.render?.();
    }
  });
  game.settings.register(SYS, "autoRegen", {
    name: "Automatic regeneration", hint: "A creature with Regeneration regains its HP at the start of its turn (whispered to the GM). Damage its text names (fire on a troll) stops it for its next turn.",
    scope: "world", config: true, type: Boolean, default: true
  });
  game.settings.register(SYS, "turnReminders", {
    name: "Start of turn reminders", hint: "One card, to the creature's owners and the GM, listing concentration, effects about to end, ongoing damage and Regeneration.",
    scope: "world", config: true, type: Boolean, default: true
  });
  Hooks.on("updateActor", (actor, changes, options) => { try { floatHp(actor, changes, options); } catch (err) { console.warn("Arneyan | float", err); } });
  Hooks.on("controlToken", token => { try { reachRing(token); } catch (err) { console.warn("Arneyan | reach", err); } });
  // A switch in the token tools and a key (Shift+R by default) turn the reach outline on and off.
  Hooks.on("getSceneControlButtons", controls => {
    try {
      const tokens = controls.tokens ?? controls.token ?? Object.values(controls).find(c => c?.name === "tokens");
      if (!tokens?.tools) return;
      tokens.tools.arnReach = { name: "arnReach", title: "Reach outline on your selected token", icon: "fa-regular fa-square", order: Object.keys(tokens.tools).length + 5,
        toggle: true, active: game.settings.get(SYS, "reachRing"), visible: true, onChange: (event, active) => game.settings.set(SYS, "reachRing", active ?? !game.settings.get(SYS, "reachRing")) };
    } catch (err) { console.warn("Arneyan | reach tool", err); }
  });
  // The first time Walls is opened after loading, it opens on the wall brush (or the wall tool used last) rather than
  // the arrow, which only draws a selection box (Jacob's Well, 9 Nov: "it kept just selecting a box"). After that,
  // Foundry remembers whichever tool you pick.
  const WALL_KEY = "arneyan.lastWallTool";
  let wallsOpened = false;
  Hooks.on("renderSceneControls", app => {
    try {
      const control = app?.control?.name, tool = app?.tool?.name;
      if (control !== "walls") return;
      if (tool && tool !== "select") { try { globalThis.localStorage?.setItem(WALL_KEY, tool); } catch { /* storage unavailable */ } }
      if (wallsOpened) return;
      wallsOpened = true;
      if (tool !== "select") return;
      let last = null;
      try { last = globalThis.localStorage?.getItem(WALL_KEY); } catch { /* private window */ }
      const tools = app.control?.tools ?? {};
      const has = name => Array.isArray(tools) ? tools.some(t => t?.name === name) : !!tools[name];
      const pick = [last, "wall", "walls"].find(t => t && t !== "select" && has(t));
      if (pick) setTimeout(() => Promise.resolve((app.activate ?? app.initialize)?.call(app, { control: "walls", tool: pick })).catch(err => console.warn("Arneyan | wall tool", err)), 0);
    } catch (err) { console.warn("Arneyan | wall tool", err); }
  });
  game.keybindings.register(SYS, "reachRing", {
    name: "Reach outline on or off", hint: "Show or hide the faint square at your selected token's melee reach.",
    editable: [{ key: "KeyR", modifiers: ["Shift"] }], onDown: () => { game.settings.set(SYS, "reachRing", !game.settings.get(SYS, "reachRing")); return true; }
  });
  // A token's sprite can be rebuilt (size or image changes): put the ring back if it went.
  Hooks.on("refreshToken", (token, flags) => {
    if (!token.controlled || !(flags?.refreshSize || flags?.redraw)) return;
    if (flags.refreshSize || !token.children?.some?.(c => c.name === "arnReach")) try { reachRing(token); } catch (err) { /* drawing not ready */ }
  });
  Hooks.on("updateItem", item => { if (item.type === "weapon" && item.actor) for (const t of item.actor.getActiveTokens?.() ?? []) if (t.controlled) reachRing(t); });
  // Defeated monsters' turns are skipped (core's setting), switched on once for the world.
  Hooks.once("ready", async () => {
    if (!game.user.isGM || game.settings.get(SYS, "skipDefeatedSet")) return;
    try {
      const cfg = foundry.utils.deepClone(game.settings.get("core", "combatTrackerConfig") ?? {});
      cfg.skipDefeated = true;
      await game.settings.set("core", "combatTrackerConfig", cfg);
    } catch (err) { console.warn("Arneyan | skip defeated", err); }
    await game.settings.set(SYS, "skipDefeatedSet", true);
  });
  game.settings.register(SYS, "skipDefeatedSet", { scope: "world", config: false, type: Boolean, default: false });
  game.settings.register(SYS, "groupInitiative", {
    name: "Identical monsters share initiative", hint: "When combat starts, every monster rolls initiative (privately); monsters of the same kind (six goblins) share one roll and act together.",
    scope: "world", config: true, type: Boolean, default: true
  });
  game.settings.register(SYS, "healthWords", {
    name: "Hover a monster to see how hurt it is", hint: "Players see Unhurt, Hurt, Bloodied, Near death or Down; the GM sees HP and AC, with the word under them.",
    scope: "world", config: true, type: Boolean, default: true
  });
  Hooks.on("hoverToken", token => { try { showHealth(token); } catch (err) { console.warn("Arneyan | health word", err); } });
  Hooks.on("updateActor", actor => {
    for (const t of actor.getActiveTokens?.() ?? []) if (t.hover) try { showHealth(t); } catch { /* the label is only a convenience */ }
  });
  Hooks.on("hotbarDrop", (bar, data, slot) => {
    if (data?.type !== "Item" || !data.uuid) return;
    const it = fromUuidSync(data.uuid);
    if (!it?.actor) return; // sidebar and compendium items keep Foundry's own macro
    itemMacro(data, slot).catch(err => ui.notifications.warn(`Couldn't make the macro: ${err.message}`));
    return false;
  });
}
