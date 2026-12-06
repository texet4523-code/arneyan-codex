/**
 * Creatures at the table: everything that fights beside a character, and the features that run them.
 *
 * - The creature panel (token tools, "Your creatures"): each of your characters' summons and companions with HP and
 *   AC, a button to select (and pan to) its token, and its attacks. Identical summoned creatures get a group attack:
 *   one card that rolls each one's attack against your target and one damage roll for the hits.
 * - A Necromancer's squads (Master of the Dead: "all your undead of one kind form one squad ... A squad makes one
 *   attack roll and deals one creature's damage, +1 for each other creature in it"): one attack per squad, from the
 *   panel. Skeletons and zombies form one squad together.
 * - Legion's Command (Wight Lord): each squad within 30ft makes one extra attack roll with Disadvantage (Advantage
 *   never cancels it; from 9th, none against the focus target), and a focus target: the first of your undead to attack
 *   it each round has Advantage.
 * - Undying Legion (Necromancer, 10th): once per day, every undead you controlled that was destroyed this encounter rises
 *   again with half its HP.
 * - Necrotic Aura (Necromancer, 6th): your raised undead get +2 Max HP per Necromancer level and +1 damage on a hit
 *   (companions.mjs keeps them in line).
 * - Soul Snare (Soul Binder): when a foe drops in an encounter, the Soul Binder's player gets a card to bind its soul,
 *   if they or their undead did it (once per round).
 * - Pack Tactics (Beast Master): the companion's first attack each round against its master's marked prey has
 *   Advantage, and the card reminds you that one hit a round can carry a Hunter's Trick.
 *
 * Nothing is rolled or applied without a click.
 */
import { markedBy } from "./turns.mjs";
import { combatFor } from "./fight.mjs";
import { feetBetween } from "./qol.mjs";
import { doubleDice } from "./summons.mjs";

const SYS = "arneyan";
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const features = actor => [...(actor?.items ?? [])].filter(i => ["ability", "feat"].includes(i.type));
const feature = (actor, name) => features(actor).find(i => i.name === name) ?? null;
const levelIn = (actor, cls) => Number([...(actor?.items ?? [])].find(i => i.type === "class" && i.name.startsWith(cls))?.system?.levels) || 0;
const isActiveGM = () => !!globalThis.game?.users?.activeGM?.isSelf;
const NONE = () => ({ values: [], adv: [], dis: [] });

/** A key for this round of the creature's encounter ("" out of combat). */
export function roundKey(actor) {
  const c = combatFor(actor);
  return c?.started ? `${c.id}.${c.round}` : "";
}

/* -------------------------------------------- */
/*  Squads                                      */
/* -------------------------------------------- */

/** A raised undead's kind: its stat block (the plain Skeleton and Zombie are one kind together). Pure. */
export function squadKind(actor) {
  const base = String(actor?.name ?? "").replace(/\s*\(.*\)\s*$/, "").replace(/\s+\d+$/, "").trim();
  if (/^(skeleton|zombie)$/i.test(base)) return "Skeletons and zombies";
  return actor?.flags?.[SYS]?.bestiary || base;
}

/** The label a squad goes by. Pure. */
export const squadLabel = (kind, members) => (kind === "Skeletons and zombies" ? kind : String(members[0]?.name ?? kind).replace(/\s*\(.*\)\s*$/, "").replace(/\s+\d+$/, ""));

/**
 * A Necromancer's raised undead still standing, as squads: [{ kind, label, members }]. Only the ones here: with a token
 * on the scene being looked at (`list` given: those). Pure apart from the world.
 */
export function squadsOf(master, list = null) {
  const scene = globalThis.canvas?.scene;
  const here = a => !scene || scene.tokens.some(t => t.actorId === a.id);
  const undead = (list ?? game.actors.filter(a => a.flags?.[SYS]?.companion?.master === master?.id && here(a)))
    .filter(a => a.flags?.[SYS]?.companion?.preset === "raisedUndead" && (Number(a.system?.attributes?.hp?.value) || 0) > 0);
  const by = new Map();
  for (const a of undead) {
    const k = squadKind(a);
    if (!by.has(k)) by.set(k, []);
    by.get(k).push(a);
  }
  return [...by.entries()].map(([kind, members]) => ({ kind, label: squadLabel(kind, members), members }));
}

/** A squad's damage bonus: +1 for each creature beyond the first. Pure. */
export const squadBonus = n => Math.max(0, (Number(n) || 0) - 1);

/** The squad's attack: one roll by its first creature, its damage +1 for each other one; Legion's Command's extra roll. */
export async function squadAttack(master, kind, event = null) {
  const squad = squadsOf(master).find(s => s.kind === kind);
  if (!squad) return ui.notifications.warn("That squad has no undead standing.");
  const lead = squad.members[0];
  const weapons = lead.items.filter(i => i.type === "weapon");
  if (!weapons.length) return ui.notifications.warn(`${lead.name} has no attack.`);
  let weapon = weapons[0];
  if (weapons.length > 1) {
    const pick = await foundry.applications.api.DialogV2.wait({ window: { title: `${squad.label}: which attack?` }, classes: ["arneyan"],
      content: `<select name="w">${weapons.map((w, i) => `<option value="${i}">${esc(w.name)}</option>`).join("")}</select>`,
      buttons: [{ action: "ok", label: "Attack", default: true, callback: (ev, btn) => Number(btn.form.elements.w.value) }, { action: "cancel", label: "Cancel" }], rejectClose: false });
    if (typeof pick !== "number") return;
    weapon = weapons[pick];
  }
  const n = squad.members.length;
  const bonus = squadBonus(n) ? { label: `Squad (${n} creatures)`, value: squadBonus(n) } : null;
  const notes = [`Squad of ${n} (${squad.members.map(m => m.name.replace(/\s*\(.*\)\s*$/, "")).join(", ")}): one attack roll, one creature's damage +1 for each other creature. Each still takes damage, saves and is destroyed on its own.`];
  await lead.rollAttack(weapon, event, { label: `Squad attack (${n})`, bonus, notes });
  // Legion's Command (Wight Lord): an extra roll for a squad within 30ft of you, with Disadvantage that Advantage
  // never cancels; from 9th, none against the creature you focused your undead on.
  if (!feature(master, "Legion's Command")) return;
  if (!withinOf(master, squad.members, 30)) return;
  const target = [...(game.user.targets ?? [])][0]?.actor ?? null;
  const focus = master.getFlag(SYS, "legionFocus");
  const free = levelIn(master, "Necromancer") >= 9 && target && focus === target.uuid;
  await lead.rollAttack(weapon, event, { label: `Legion's Command: extra attack (${n})`, bonus, notes: [...notes, free ? "Legion's Command (9th): no Disadvantage against your focus target." : "Legion's Command: Disadvantage, which Advantage never cancels."],
    ...(free ? {} : { adv: { values: [-2], adv: [], dis: ["Legion's Command (Advantage never cancels it)"] } }) });
}

/** Is any of these creatures within `feet` of the master on the scene? (True when either has no token here.) */
function withinOf(master, members, feet) {
  const scene = canvas?.scene;
  const me = scene?.tokens?.find(t => t.actorId === master.id);
  if (!me) return true;
  const theirs = members.map(m => scene.tokens.find(t => t.actorId === m.id)).filter(Boolean);
  return !theirs.length || theirs.some(t => feetBetween(me, t) <= feet);
}

/** Legion's Command: direct your undead on the creature you've targeted (the first of them to attack it each round has Advantage). */
export async function focusLegion(master) {
  const t = [...(game.user.targets ?? [])][0];
  if (!t?.actor) return ui.notifications.warn("Target the creature to focus on first.");
  await master.setFlag(SYS, "legionFocus", t.actor.uuid);
  return ChatMessage.create({ speaker: ChatMessage.getSpeaker({ actor: master }), content: `<div class="arn-card"><p><i class="fa-solid fa-crosshairs"></i> Legion's Command: ${esc(master.name)}'s undead focus on ${esc(t.name)}. The first of them to attack it each round has Advantage.</p></div>` });
}

/* -------------------------------------------- */
/*  Advantage from the master                   */
/* -------------------------------------------- */

/**
 * Advantage an attacker gets from its master's features against one target, for rollAttack: Pack Tactics (a Beast
 * Master's companion, its first attack each round against the marked prey) and Legion's Command's focus (the first of
 * the undead to attack it each round). Marks the attack as used. Returns { values, adv, dis, notes }.
 */
export function masterAdvantage(attacker, target, { name = "" } = {}) {
  const out = { ...NONE(), notes: [] };
  const info = attacker?.flags?.[SYS]?.companion;
  if (!info || !target) return out;
  const master = game.actors?.get(info.master);
  if (!master) return out;
  // Companions aren't always in the encounter themselves: the round is their master's.
  const stamp = roundKey(attacker) || roundKey(master);
  if (info.preset === "rangerCompanion" && feature(master, "Pack Tactics") && markedBy(target, master, "Marked Prey")) {
    out.notes.push(`Pack Tactics: once per round, one hit on ${name || target.name} can carry ${master.name}'s Hunter's Trick in place of one of theirs.`);
    if (!stamp || attacker.getFlag(SYS, "packFirst") !== stamp) {
      if (stamp && attacker.isOwner) attacker.setFlag(SYS, "packFirst", stamp);
      out.values.push(1);
      out.adv.push(`Pack Tactics (first attack this round on ${master.name}'s marked prey)`);
    }
  }
  if (info.preset === "raisedUndead" && feature(master, "Legion's Command") && master.getFlag(SYS, "legionFocus") === target.uuid) {
    if (!stamp || master.getFlag(SYS, "focusUsed") !== stamp) {
      if (stamp && master.isOwner) master.setFlag(SYS, "focusUsed", stamp);
      out.values.push(1);
      out.adv.push(`Legion's Command (the first of ${master.name}'s undead to attack the focus this round)`);
    }
  }
  return out;
}

/* -------------------------------------------- */
/*  Undying Legion and Soul Snare               */
/* -------------------------------------------- */

/** Undying Legion: once per day, the undead destroyed this encounter rise again with half their HP. */
export async function undyingLegion(item) {
  const master = item.actor;
  const c = combatFor(master);
  if (!c) return ui.notifications.info("Undying Legion works in an encounter: on the undead destroyed in it.");
  const fallen = game.actors.filter(a => a.flags?.[SYS]?.companion?.master === master.id && a.flags[SYS].companion.preset === "raisedUndead"
    && (Number(a.system?.attributes?.hp?.value) || 0) <= 0 && a.getFlag(SYS, "downIn") === c.id);
  if (!fallen.length) return ui.notifications.info(`None of ${master.name}'s undead has been destroyed this encounter.`);
  if (!(await item._spendUses(1))) return;
  for (const a of fallen) {
    const half = Math.max(1, Math.floor((Number(a.system.attributes.hp.max) || 1) / 2));
    await a.update({ "system.attributes.hp.value": half, [`flags.${SYS}.-=downIn`]: null });
    // Only where something marked it dead (the system doesn't on its own); toggling off an absent status logs an error.
    if (a.statuses?.has?.("dead")) await a.toggleStatusEffect?.("dead", { active: false }).catch?.(() => null);
  }
  return ChatMessage.create({ speaker: ChatMessage.getSpeaker({ actor: master }), content: `<div class="arn-card"><p><i class="fa-solid fa-skull"></i> Undying Legion: ${esc(fallen.map(a => a.name.replace(/\s*\(.*\)\s*$/, "")).join(", "))} rise again at half HP.</p><p class="arn-card-meta">Put any whose token is gone back on the scene from ${esc(master.name)}'s sheet.</p></div>` });
}

/** The Soul Binders who could snare this creature's soul (in its encounter, on the other side). */
function soulBinders(fallen) {
  const c = combatFor(fallen);
  if (!c) return [];
  const fd = c.combatants.find(cb => cb.actor === fallen || cb.actorId === fallen.id)?.token?.disposition ?? 0;
  return c.combatants.map(cb => cb.actor).filter(a => a?.type === "character" && feature(a, "Soul Snare"))
    .filter((a, i, arr) => arr.indexOf(a) === i && (c.combatants.find(cb => cb.actor === a)?.token?.disposition ?? 1) * fd === -1);
}

async function soulSnareCard(binder, fallen) {
  const stamp = roundKey(binder);
  if (stamp && binder.getFlag(SYS, "snareRound") === stamp) return;
  const lvl = levelIn(binder, "Necromancer");
  const temp = Math.max(1, Number(fallen.system?.level) || 0);
  const readers = game.users.filter(u => u.active && !u.isGM && binder.testUserPermission?.(u, "OWNER")).map(u => u.id);
  return ChatMessage.create({ speaker: ChatMessage.getSpeaker({ actor: binder }), whisper: readers.length ? readers : game.users.filter(u => u.isGM).map(u => u.id),
    content: `<div class="arn-card arn-oot"><header class="arn-card-title"><i class="fa-solid fa-ghost"></i> <span>${esc(binder.name)}: Soul Snare?</span></header>
      <p>${esc(fallen.name)} dropped. If you or one of your undead did it (once per round), bind its soul: before passing on it gives one enemy Disadvantage on its next attack roll or save.${lvl >= 9 ? ` You gain ${temp} temporary HP (its Level).` : ""}</p>
      <button type="button" class="arn-soul-snare" data-actor-uuid="${esc(binder.uuid)}" data-temp="${lvl >= 9 ? temp : 0}" data-name="${esc(fallen.name)}"><i class="fa-solid fa-ghost"></i> Bind its soul</button></div>` });
}

/* -------------------------------------------- */
/*  The creature panel                          */
/* -------------------------------------------- */

/** The characters this user plays (all of them for the GM) that have creatures. */
function masters() {
  const mine = game.actors.filter(a => a.type === "character" && (game.user.isGM || a.isOwner));
  return mine.filter(a => a.getFlag(SYS, "summon")?.tokenIds?.length || a.getFlag(SYS, "spirit")?.tokenIds?.length || game.actors.some(c => c.flags?.[SYS]?.companion?.master === a.id));
}

/** A master's creatures here: [{ actor, token, kind }] (summons by token, companions by actor). */
export function creaturesOf(master, scene = canvas?.scene) {
  const out = [];
  for (const key of ["summon", "spirit"]) {
    const rec = master.getFlag(SYS, key);
    if (rec?.sceneId === scene?.id) for (const id of rec.tokenIds ?? []) { const t = scene.tokens.get(id); if (t?.actor) out.push({ actor: t.actor, token: t, kind: key, source: rec.source }); }
  }
  for (const c of game.actors.filter(a => a.flags?.[SYS]?.companion?.master === master.id)) out.push({ actor: c, token: scene?.tokens?.find(t => t.actorId === c.id) ?? null, kind: c.flags[SYS].companion.preset });
  return out;
}

/** Identical summoned creatures: groups of two or more with the same Bestiary block. Pure. */
export function summonGroups(list) {
  const by = new Map();
  for (const c of list.filter(x => x.kind === "summon")) {
    const k = c.actor.flags?.[SYS]?.bestiary || c.actor.name;
    if (!by.has(k)) by.set(k, []);
    by.get(k).push(c);
  }
  return [...by.values()].filter(g => g.length > 1);
}

function panelHtml() {
  const list = masters();
  if (!list.length) return `<p class="arn-muted">None of your characters has a summoned creature or companion.</p>`;
  return list.map(m => {
    const all = creaturesOf(m);
    const rows = all.map((c, i) => {
      const hp = c.actor.system?.attributes?.hp ?? {};
      const atk = c.actor.items.filter(it => it.type === "weapon").map(w => `<button type="button" class="arn-cr-attack" data-master="${m.id}" data-i="${i}" data-w="${w.id}" data-tooltip="${esc(w.name)}"><i class="fa-solid fa-sword"></i> ${esc(w.name)}</button>`).join("");
      return `<div class="arn-cr-row"><button type="button" class="arn-cr-select" data-master="${m.id}" data-i="${i}" ${c.token ? "" : "disabled"} data-tooltip="${c.token ? "Select its token" : "Not on this scene"}"><i class="fa-solid fa-location-crosshairs"></i></button>
        <strong>${esc(c.token?.name ?? c.actor.name)}</strong> <span class="arn-tiny">HP ${Number(hp.value) || 0}/${Number(hp.max) || 0} · AC ${esc(c.actor.system?.acTotal ?? c.actor.system?.attributes?.ac ?? "-")}</span> ${atk}</div>`;
    }).join("");
    const groups = summonGroups(all).map(g => `<button type="button" class="arn-cr-group" data-master="${m.id}" data-key="${esc(g[0].actor.flags?.[SYS]?.bestiary || g[0].actor.name)}"><i class="fa-solid fa-users"></i> Group attack: ${g.length} × ${esc(g[0].actor.name)}</button>`).join("");
    const squads = levelIn(m, "Necromancer") ? squadsOf(m).map(s => `<button type="button" class="arn-cr-squad" data-master="${m.id}" data-kind="${esc(s.kind)}"><i class="fa-solid fa-skull"></i> Squad attack: ${esc(s.label)} (${s.members.length})</button>`).join("") : "";
    const focus = feature(m, "Legion's Command") ? `<button type="button" class="arn-cr-focus" data-master="${m.id}"><i class="fa-solid fa-crosshairs"></i> Focus your undead on your target</button>` : "";
    return `<section class="arn-cr-master"><h3>${esc(m.name)}</h3>${rows || `<p class="arn-muted">No creatures on this scene.</p>`}${groups || squads || focus ? `<div class="arn-cr-groups">${groups}${squads}${focus}</div>` : ""}</section>`;
  }).join("");
}

let panel = null;

/** Open (or bring up) the creature panel. */
export async function openCreatures() {
  if (panel?.rendered) { panel.bringToFront?.(); return refreshCreatures(); }
  panel = new foundry.applications.api.DialogV2({ window: { title: "Your creatures", icon: "fa-solid fa-paw", resizable: true }, classes: ["arneyan", "arn-creatures"], position: { width: 520 },
    content: `<div class="arn-cr-body">${panelHtml()}</div>`, buttons: [{ action: "close", label: "Close" }], rejectClose: false });
  await panel.render({ force: true });
  wire();
}

export function refreshCreatures() {
  const body = panel?.element?.querySelector(".arn-cr-body");
  if (!body) return;
  body.innerHTML = panelHtml();
  wire();
}

function wire() {
  const root = panel?.element;
  if (!root) return;
  const pick = btn => { const m = game.actors.get(btn.dataset.master); return { m, c: m ? creaturesOf(m)[Number(btn.dataset.i)] : null }; };
  root.querySelectorAll(".arn-cr-select").forEach(b => b.addEventListener("click", ev => {
    ev.preventDefault();
    const { c } = pick(b);
    const t = c?.token?.object;
    if (!t) return;
    t.control({ releaseOthers: !ev.shiftKey });
    canvas.animatePan?.({ x: t.center.x, y: t.center.y });
  }));
  root.querySelectorAll(".arn-cr-attack").forEach(b => b.addEventListener("click", ev => {
    ev.preventDefault();
    const { c } = pick(b);
    const w = c?.actor?.items?.get(b.dataset.w);
    if (w) (typeof w.use === "function" ? w.use(ev) : c.actor.rollAttack(w, ev));
  }));
  root.querySelectorAll(".arn-cr-group").forEach(b => b.addEventListener("click", ev => {
    ev.preventDefault();
    const m = game.actors.get(b.dataset.master);
    const g = summonGroups(creaturesOf(m)).find(x => (x[0].actor.flags?.[SYS]?.bestiary || x[0].actor.name) === b.dataset.key);
    if (g) groupAttack(g.map(x => x.actor));
  }));
  root.querySelectorAll(".arn-cr-squad").forEach(b => b.addEventListener("click", ev => { ev.preventDefault(); squadAttack(game.actors.get(b.dataset.master), b.dataset.kind, ev); }));
  root.querySelectorAll(".arn-cr-focus").forEach(b => b.addEventListener("click", ev => { ev.preventDefault(); focusLegion(game.actors.get(b.dataset.master)); }));
}

/* -------------------------------------------- */
/*  Group attacks                               */
/* -------------------------------------------- */

/** Which d20s hit: a natural 20 always (a critical), a natural 1 never, else total against AC. Pure. */
export function groupHits(rolls, bonus, ac) {
  return rolls.map(d => ({ d, total: d + bonus, hit: d === 20 || (d !== 1 && d + bonus >= ac), crit: d === 20 }));
}

/** The damage for the hits: one weapon's dice per hit, doubled dice per critical. Pure. */
export function groupDamage(formula, hits, crits) {
  const f = String(formula || "1d6");
  return [...Array(Math.max(0, hits - crits)).fill(`(${f})`), ...Array(Math.max(0, crits)).fill(`(${doubleDice(f)})`)].join(" + ");
}

/**
 * Identical creatures attack your target: each one's attack roll on one card (no Advantage or Disadvantage: roll them
 * one by one from the panel when those matter), then one damage button for the hits.
 */
export async function groupAttack(actors) {
  const target = [...(game.user.targets ?? [])][0];
  if (!target?.actor) return ui.notifications.warn("Target the creature they attack first.");
  const lead = actors[0];
  const weapons = lead.items.filter(i => i.type === "weapon");
  if (!weapons.length) return ui.notifications.warn(`${lead.name} has no attack.`);
  let w = weapons[0];
  if (weapons.length > 1) {
    const pickW = await foundry.applications.api.DialogV2.wait({ window: { title: `${lead.name}: which attack?` }, classes: ["arneyan"],
      content: `<select name="w">${weapons.map((x, i) => `<option value="${i}">${esc(x.name)}</option>`).join("")}</select>`,
      buttons: [{ action: "ok", label: "Attack", default: true, callback: (ev, btn) => Number(btn.form.elements.w.value) }, { action: "cancel", label: "Cancel" }], rejectClose: false });
    if (typeof pickW !== "number") return;
    w = weapons[pickW];
  }
  const bonus = lead.attackBonus(w);
  const ac = Number(target.actor.system?.acTotal ?? target.actor.system?.attributes?.ac) || 10;
  const roll = await new Roll(`${actors.length}d20`).evaluate();
  const ds = roll.dice[0].results.map(r => r.result);
  const res = groupHits(ds, bonus, ac);
  const hits = res.filter(r => r.hit).length, crits = res.filter(r => r.crit).length;
  const formula = groupDamage(w.system.damage, hits, crits);
  await ChatMessage.create({ speaker: ChatMessage.getSpeaker({ actor: lead }), rolls: [roll],
    content: `<div class="arn-card"><header class="arn-card-title"><i class="fa-solid fa-users"></i> <span>${actors.length} × ${esc(lead.name)}: ${esc(w.name)} at ${esc(target.name)}</span></header>
      <p>Each rolls d20 + ${bonus} against AC ${ac}: ${res.map(r => `<span class="${r.hit ? "arn-good" : "arn-muted"}">${r.d}${r.crit ? "!" : ""} (${r.total})</span>`).join(", ")}.</p>
      <p><strong>${hits} hit${hits === 1 ? "" : "s"}</strong>${crits ? `, ${crits} critical` : ""}.</p>
      ${hits ? `<button type="button" class="arn-inline arn-inline-damage" data-formula="${esc(formula)}" data-type="${esc(w.system.damageType ?? "")}"><i class="fa-solid fa-burst"></i> Damage for the hits: ${esc(formula)}</button>` : ""}
      <p class="arn-card-meta">No Advantage, Disadvantage or riders here; roll those creatures one by one from the panel when they matter.</p></div>` });
}

/* -------------------------------------------- */
/*  Hooks                                       */
/* -------------------------------------------- */

export function registerLegion() {
  Hooks.on("getSceneControlButtons", controls => {
    try {
      const tokens = controls.tokens ?? controls.token ?? Object.values(controls).find(c => c?.name === "tokens");
      if (!tokens?.tools) return;
      tokens.tools.arnCreatures = { name: "arnCreatures", title: "Your creatures: summons and companions, their HP and attacks", icon: "fa-solid fa-paw", order: Object.keys(tokens.tools).length + 6,
        button: true, visible: true, onChange: () => openCreatures() };
    } catch (err) { console.warn("Arneyan | creatures tool", err); }
  });
  // The panel keeps up with HP and tokens.
  for (const hook of ["updateActor", "createToken", "deleteToken", "canvasReady"]) Hooks.on(hook, () => { if (panel?.rendered) refreshCreatures(); });
  // A raised undead drops: remember the encounter (Undying Legion). A foe drops: Soul Snare's card.
  Hooks.on("updateActor", (actor, changed, options) => {
    const hp = foundry.utils.getProperty(changed, "system.attributes.hp.value");
    const was = Number(options?.arneyanPrevHp?.[actor.id]);
    if (hp === undefined || !Number.isFinite(was) || !(was > 0 && Number(hp) <= 0) || !isActiveGM()) return;
    const info = actor.flags?.[SYS]?.companion;
    if (info?.preset === "raisedUndead") {
      const c = combatFor(actor) ?? combatFor(game.actors.get(info.master));
      if (c) actor.setFlag(SYS, "downIn", c.id).catch(() => null);
    }
    for (const b of soulBinders(actor)) soulSnareCard(b, actor).catch(err => console.warn("Arneyan | soul snare", err));
  });
  Hooks.on("renderChatMessageHTML", (message, html) => {
    html.querySelectorAll?.(".arn-soul-snare").forEach(btn => btn.addEventListener("click", async ev => {
      ev.preventDefault();
      const binder = await fromUuid(btn.dataset.actorUuid).catch(() => null);
      if (!binder?.isOwner) return ui.notifications.warn("Only the Soul Binder's player can use that.");
      const stamp = roundKey(binder);
      if (stamp && binder.getFlag(SYS, "snareRound") === stamp) return ui.notifications.warn("Soul Snare: once per round.");
      btn.disabled = true;
      if (stamp) await binder.setFlag(SYS, "snareRound", stamp);
      const temp = Number(btn.dataset.temp) || 0;
      if (temp > (Number(binder.system.attributes?.hp?.temp) || 0)) await binder.update({ "system.attributes.hp.temp": temp });
      await ChatMessage.create({ speaker: ChatMessage.getSpeaker({ actor: binder }), content: `<div class="arn-card"><p><i class="fa-solid fa-ghost"></i> Soul Snare: ${esc(binder.name)} binds ${esc(btn.dataset.name)}'s soul. Before passing on it gives one enemy Disadvantage on its next attack roll or save.${temp ? ` ${esc(binder.name)} gains ${temp} temporary HP.` : ""}</p></div>` });
    }));
  });
}

