/**
 * Animations (Kieran, 9 Dec): attacks and spells play an animation on the map when the Sequencer module and the JB2A
 * animation pack are on. Optional: without them nothing happens, and nothing else depends on them.
 *
 * - Attacks: a weapon swing from the attacker to each target (a sword, an axe, claws, a bite), or a shot (an arrow, a
 *   bolt, a bullet); a miss lands beside the target.
 * - Spells at a target: a bolt or beam from the caster (Fire Bolt, Magic Missile, Eldritch Blast), or an effect on the
 *   target (Sacred Flame, Cure Wounds, Bless). A touch spell plays on the ones it hit.
 * - Spells with an area: as the area is placed (areas.mjs): Fireball's bead then its blast, Burning Hands' cone,
 *   Lightning Bolt's line. A lingering area (Fog Cloud, Web, Stinking Cloud) loops until it is removed.
 * - The spell's own animation where JB2A has one; otherwise one by damage type (fire, cold, lightning...).
 * - Played once, by the player who rolled or cast it; Sequencer shows it to everyone.
 * - The world setting "Animations" turns them off.
 */

import { areaFromText } from "./areas.mjs";
import { isTouchAttack } from "./touch.mjs";

const SYS = "arneyan";
const has = p => { try { return !!globalThis.Sequencer?.Database?.entryExists?.(p); } catch { return false; } };
/** The first animation of a list that this world's JB2A has (the free pack lacks some). */
export function firstFile(list = [], exists = has) { return (list ?? []).find(p => exists(p)) ?? null; }

/** Is everything here, and is it switched on? */
export function animOn() {
  const mods = game.modules;
  const jb2a = mods?.get?.("JB2A_DnD5e")?.active || mods?.get?.("jb2a_patreon")?.active;
  return !!(mods?.get?.("sequencer")?.active && globalThis.Sequence && jb2a && game.settings.get(SYS, "animations"));
}

/* -------------------------------------------- */
/*  What plays                                  */
/* -------------------------------------------- */

/** Weapons by name: [pattern, { melee, shot, thrown, on }]. "on" plays on the target (claws, a bite). First match wins. */
export const WEAPON_ANIM = [
  [/crossbow|\bbolts?\b/i, { shot: ["jb2a.bolt.physical.orange", "jb2a.bolt.physical"] }],
  [/\bbow\b|longbow|shortbow|arrow/i, { shot: ["jb2a.arrow.physical.white", "jb2a.arrow.physical"] }],
  [/sling|pistol|musket|rifle|blunderbuss|firearm|\bgun\b|bullet/i, { shot: ["jb2a.bullet.01.orange", "jb2a.bullet"] }],
  [/dagger|knife|dirk|stiletto/i, { melee: ["jb2a.dagger.melee.02.white", "jb2a.dagger.melee"], thrown: ["jb2a.dagger.throw.01.white", "jb2a.dagger.throw"] }],
  [/greatsword|great sword|claymore|zweihander|two-handed sword|flamberg/i, { melee: ["jb2a.greatsword.melee.standard.white", "jb2a.melee_attack.03.greatsword"] }],
  [/greataxe|great axe|two-handed axe/i, { melee: ["jb2a.greataxe.melee.standard.white", "jb2a.melee_attack.03.greataxe"] }],
  [/handaxe|hand axe|hatchet|throwing axe/i, { melee: ["jb2a.handaxe.melee.standard.white", "jb2a.melee_attack.02.handaxe"] }],
  [/battleaxe|battle axe|\baxe\b/i, { melee: ["jb2a.melee_attack.02.battleaxe", "jb2a.greataxe.melee.standard.white"] }],
  [/maul|warhammer|war hammer|hammer|pick/i, { melee: ["jb2a.hammer.melee.01.white", "jb2a.melee_attack.02.warhammer"] }],
  [/mace|morningstar|flail/i, { melee: ["jb2a.mace.melee.01", "jb2a.mace.melee", "jb2a.melee_attack.02.mace"] }],
  [/greatclub|great club/i, { melee: ["jb2a.melee_attack.03.greatclub", "jb2a.club.melee.01.white"] }],
  [/club|quarterstaff|\bstaff\b|cudgel|baton/i, { melee: ["jb2a.club.melee.01.white", "jb2a.melee_attack.02.club"] }],
  [/spear|javelin|trident|pike|lance|glaive|halberd|polearm/i, { melee: ["jb2a.spear.melee"], thrown: ["jb2a.javelin.01.throw", "jb2a.arrow.physical.white"] }],
  [/scythe|sickle/i, { melee: ["jb2a.melee_attack.05.scythe", "jb2a.melee_attack.01.sickle", "jb2a.melee_generic.slash.01"] }],
  [/rapier|estoc/i, { melee: ["jb2a.rapier.melee", "jb2a.sword.melee"] }],
  [/scimitar|falchion|katana|sabre|saber|cutlass/i, { melee: ["jb2a.scimitar.melee", "jb2a.melee_attack.04.scimitar", "jb2a.sword.melee"] }],
  [/shortsword|short sword|gladius/i, { melee: ["jb2a.shortsword.melee", "jb2a.melee_attack.01.shortsword", "jb2a.sword.melee"] }],
  [/sword|blade|longsword/i, { melee: ["jb2a.sword.melee", "jb2a.melee_generic.slash.01"] }],
  [/shield bash|shield blow|shield/i, { melee: ["jb2a.melee_attack.06.shield", "jb2a.unarmed_strike.physical"] }],
  [/claw|talon|rake/i, { on: ["jb2a.claws.400px.red", "jb2a.melee_generic.creature_attack.claw"] }],
  [/bite|fang|jaws|maw/i, { on: ["jb2a.bite.400px.red"] }],
  [/pincer|claws? of/i, { on: ["jb2a.melee_generic.creature_attack.pincer", "jb2a.claws.400px.red"] }],
  [/fist|slam|unarmed|punch|kick|tentacle|tail|horns?|gore|hoof|hooves|stomp|headbutt/i, { melee: ["jb2a.unarmed_strike.physical", "jb2a.melee_generic.creature_attack.fist"] }]
];
const MELEE_DEFAULT = ["jb2a.melee_generic.slash.01", "jb2a.sword.melee"];
const SHOT_DEFAULT = ["jb2a.arrow.physical.white", "jb2a.ranged.01.projectile"];

/** A weapon's animation: { kind: "melee" | "shot" | "on", files }. `far`: the target is beyond reach (a throw). */
export function weaponAnim(item, { ranged = false, far = false } = {}) {
  // The books list weapons as "Sword, Long" and "Axe, Two-Handed": read them as "Long Sword", "Two-Handed Axe".
  const name = String(item?.name ?? "").replace(/^([^,(]+),\s*([^(]+?)\s*(\(|$)/, "$2 $1 $3").trim();
  const thrown = /\bthrown\b/i.test(String(item?.system?.traits ?? ""));
  const row = WEAPON_ANIM.find(([re]) => re.test(name))?.[1] ?? {};
  if (row.on) return { kind: "on", files: row.on };
  if (ranged || row.shot) return { kind: "shot", files: row.shot ?? SHOT_DEFAULT };
  if (far && (thrown || row.thrown)) return { kind: "shot", files: row.thrown ?? SHOT_DEFAULT };
  return { kind: "melee", files: row.melee ?? MELEE_DEFAULT };
}

/**
 * Spells by name. bolt: from the caster to each target. on: on each target. self: on the caster. beam then burst: an
 * area's bead and blast. cone, line: stretched from the caster along the area. loop: a lingering area's loop.
 */
export const SPELL_ANIM = {
  "Fire Bolt": { bolt: ["jb2a.fire_bolt.orange"] },
  "Magic Missile": { bolt: ["jb2a.magic_missile.purple", "jb2a.magic_missile"] },
  "Eldritch Blast": { bolt: ["jb2a.eldritch_blast.purple", "jb2a.eldritch_blast"] },
  "Ray of Frost": { bolt: ["jb2a.ray_of_frost.blue"] },
  "Scorching Ray": { bolt: ["jb2a.scorching_ray.01.orange", "jb2a.scorching_ray"] },
  "Guiding Bolt": { bolt: ["jb2a.guiding_bolt.01.blueyellow", "jb2a.guiding_bolt"] },
  "Disintegrate": { bolt: ["jb2a.disintegrate.green"] },
  "Chain Lightning": { bolt: ["jb2a.chain_lightning.primary.blue"] },
  "Witch Bolt": { bolt: ["jb2a.chain_lightning.primary.blue", "jb2a.energy_beam.normal.blue"] },
  "Jorhim's Magic Missile": { bolt: ["jb2a.magic_missile.purple", "jb2a.magic_missile"] },
  "Zolaeir's Chain Lightning": { bolt: ["jb2a.chain_lightning.primary.blue"] },
  "Produce Flame": { bolt: ["jb2a.fire_bolt.orange"] },
  "Melf's Acid Arrow": { bolt: ["jb2a.arrow.poison.green.01", "jb2a.disintegrate.green"] },
  "Ray of Enfeeblement": { bolt: ["jb2a.disintegrate.green"] },
  "Ray of Exhaustion": { bolt: ["jb2a.disintegrate.green"] },
  "Shocking Grasp": { on: ["jb2a.lightning_strike.blue", "jb2a.impact.004.blue"] },
  "Acid Splash": { on: ["jb2a.impact.004.blue", "jb2a.impact.blue"] },
  "Cure Light Wounds": { on: ["jb2a.cure_wounds.400px.blue", "jb2a.healing_generic.400px.green"] },
  "Cure Serious Wounds": { on: ["jb2a.cure_wounds.400px.blue", "jb2a.healing_generic.400px.green"] },
  "Cure Critical Wounds": { on: ["jb2a.cure_wounds.400px.blue", "jb2a.healing_generic.400px.green"] },
  "Heal": { on: ["jb2a.healing_generic.burst.greenorange", "jb2a.healing_generic.400px.green"] },
  "Mass Heal": { on: ["jb2a.healing_generic.burst.greenorange", "jb2a.healing_generic.400px.green"] },
  "Sacred Flame": { on: ["jb2a.sacred_flame.target.yellow"] },
  "Toll the Dead": { on: ["jb2a.toll_the_dead.green", "jb2a.toll_the_dead"] },
  "Cure Wounds": { on: ["jb2a.cure_wounds.400px.blue", "jb2a.healing_generic.400px.green"] },
  "Healing Word": { on: ["jb2a.healing_generic.burst.greenorange", "jb2a.healing_generic.400px.green"] },
  "Mass Cure Wounds": { on: ["jb2a.cure_wounds.400px.blue", "jb2a.healing_generic.400px.green"] },
  "Bless": { on: ["jb2a.bless.400px.intro.yellow", "jb2a.bless.200px.intro.yellow"] },
  "Hunter's Mark": { on: ["jb2a.hunters_mark.pulse.01.green", "jb2a.hunters_mark"] },
  "Sleep": { on: ["jb2a.sleep.target.pink", "jb2a.sleep.symbol.pink"] },
  "Misty Step": { self: ["jb2a.misty_step.01.blue", "jb2a.misty_step"] },
  "Shield": { self: ["jb2a.shield.01.complete", "jb2a.shield.01.intro"] },
  "Fireball": { beam: ["jb2a.fireball.beam.orange"], burst: ["jb2a.fireball.explosion.orange"] },
  "Hoshiro's Delayed Blast Fireball": { beam: ["jb2a.fireball.beam.orange"], burst: ["jb2a.fireball.explosion.orange"] },
  "Flame Strike": { burst: ["jb2a.flames.04.complete", "jb2a.explosion.01.orange"] },
  "Fire Storm": { burst: ["jb2a.explosion.08.orange", "jb2a.explosion.01.orange"] },
  "Ice Storm": { burst: ["jb2a.ice_spikes.radial.burst", "jb2a.impact.frost.white.01"] },
  "Sunbeam": { line: ["jb2a.energy_beam.normal.bluepink", "jb2a.lightning_bolt.wide.blue"] },
  "Colour Spray": { cone: ["jb2a.cone_of_cold.blue"] },
  "Shatter": { burst: ["jb2a.shatter.blue"] },
  "Thunderwave": { burst: ["jb2a.thunderwave.center.blue"] },
  "Call Lightning": { burst: ["jb2a.call_lightning.high_res.blue", "jb2a.call_lightning.low_res.blue", "jb2a.lightning_strike.blue"] },
  "Burning Hands": { cone: ["jb2a.burning_hands.01.orange"] },
  "Cone of Cold": { cone: ["jb2a.cone_of_cold.blue"] },
  "Lightning Bolt": { line: ["jb2a.lightning_bolt.wide.blue", "jb2a.lightning_bolt.narrow.blue"] },
  "Sleet Storm": { loop: ["jb2a.fog_cloud.01.white"] },
  "Incendiary Cloud": { loop: ["jb2a.fumes.04.loop", "jb2a.fog_cloud.01.white"] },
  "Fog Cloud": { loop: ["jb2a.fog_cloud.01.white", "jb2a.ambient_fog.001.loop.large"] },
  "Stinking Cloud": { loop: ["jb2a.fumes.04.loop", "jb2a.fog_cloud.01.white"] },
  "Cloudkill": { loop: ["jb2a.fumes.04.loop", "jb2a.fog_cloud.01.white"] },
  "Darkness": { loop: ["jb2a.darkness.black"] },
  "Entangle": { loop: ["jb2a.entangle.02.loop", "jb2a.entangle.green"] },
  "Grease": { loop: ["jb2a.grease.dark_brown.loop"] },
  "Moonbeam": { loop: ["jb2a.moonbeam.01.loop"] },
  "Spirit Guardians": { loop: ["jb2a.spirit_guardians.blueyellow.ring"] },
  "Cloud of Daggers": { loop: ["jb2a.cloud_of_daggers.daggers.blue"] },
  "Web": { loop: ["jb2a.web.01", "jb2a.web"] },
  "Wall of Fire": { loop: ["jb2a.wall_of_fire.300x100.orange", "jb2a.wall_of_fire", "jb2a.flames.04.loop"] }
};

/** By damage type, for a spell with none of its own. */
export const TYPE_ANIM = {
  fire: { bolt: ["jb2a.fire_bolt.orange"], burst: ["jb2a.explosion.01.orange", "jb2a.fireball.explosion.orange"], cone: ["jb2a.burning_hands.01.orange"] },
  cold: { bolt: ["jb2a.ray_of_frost.blue"], burst: ["jb2a.impact.frost.white.01", "jb2a.explosion.02.blue"], cone: ["jb2a.cone_of_cold.blue"] },
  lightning: { bolt: ["jb2a.chain_lightning.primary.blue"], burst: ["jb2a.lightning_ball.blue", "jb2a.explosion.02.blue"], line: ["jb2a.lightning_bolt.wide.blue"] },
  thunder: { on: ["jb2a.shatter.blue"], burst: ["jb2a.thunderwave.center.blue"] },
  radiant: { bolt: ["jb2a.guiding_bolt.01.blueyellow"], on: ["jb2a.sacred_flame.target.yellow"], burst: ["jb2a.explosion.03.blueyellow"] },
  force: { bolt: ["jb2a.magic_missile.purple", "jb2a.eldritch_blast.purple"], burst: ["jb2a.explosion.04.blue"] },
  necrotic: { bolt: ["jb2a.disintegrate.green"], on: ["jb2a.toll_the_dead.green"], burst: ["jb2a.explosion.02.blue"] },
  acid: { bolt: ["jb2a.disintegrate.green"], burst: ["jb2a.explosion.02.blue"] },
  poison: { on: ["jb2a.fumes.04.complete"], burst: ["jb2a.fumes.04.complete", "jb2a.fog_cloud.01.white"] },
  psychic: { on: ["jb2a.toll_the_dead.green"], burst: ["jb2a.explosion.04.blue"] },
  healing: { on: ["jb2a.healing_generic.400px.green", "jb2a.cure_wounds.400px.blue"] }
};
const GENERIC = { bolt: ["jb2a.ranged.01.projectile", "jb2a.magic_missile.purple"], on: ["jb2a.impact.004.blue", "jb2a.impact.blue"], burst: ["jb2a.explosion.02.blue", "jb2a.explosion.01.orange"], cone: ["jb2a.cone_of_cold.blue"], line: ["jb2a.lightning_bolt.wide.blue"] };

/** A spell's files for one part (bolt, on, burst...): its own, then its damage type's, then generic. */
export function spellFiles(spell, part) {
  const own = SPELL_ANIM[String(spell?.name ?? "").trim()];
  // A spell with its own animations gets only those (a loop-only Fog Cloud never explodes).
  if (own) return own[part] ?? null;
  const t = String(spell?.system?.damageType ?? "").toLowerCase();
  return TYPE_ANIM[t]?.[part] ?? (part === "loop" ? null : GENERIC[part] ?? null);
}

/* -------------------------------------------- */
/*  Playing                                     */
/* -------------------------------------------- */

/** An actor's token here: an unlinked token's own, or a linked actor's first. */
function tokenOf(actor) {
  if (!actor || !canvas?.ready) return null;
  return actor.token?.object ?? actor.getActiveTokens?.()?.[0] ?? null;
}

/** Tokens for the actor uuids an attack card stores (its targets). */
function tokensForUuids(uuids) {
  const out = [];
  for (const u of uuids) {
    const a = fromUuidSync(u);
    const t = tokenOf(a);
    if (t) out.push(t);
  }
  return out;
}

function play(seq) { try { return seq.play(); } catch (err) { console.warn("Arneyan | animation", err); } }

/** One attack: per target, hit or miss. */
export function playAttack(message) {
  const f = message.flags?.[SYS] ?? {};
  const actor = fromUuidSync(f.actorUuid);
  const from = tokenOf(actor);
  if (!from || from.document?.hidden) return;
  const targets = (f.targets ?? []).filter(t => t?.uuid);
  const hitOf = t => !f.autoFail && (f.natural === 20 || (f.natural !== 1 && (t.ac === null || t.ac === undefined || t.ac === "" || Number(f.total) >= Number(t.ac))));
  // A touch spell's attack: the spell's animation on the ones hit.
  if (f.touchSpell) {
    const spell = fromUuidSync(f.touchSpell);
    const on = firstFile(spellFiles(spell, "on")) ?? firstFile(spellFiles(spell, "bolt"));
    if (!on) return;
    const seq = new Sequence();
    let n = 0;
    for (const t of targets) {
      const tok = tokenOf(fromUuidSync(t.uuid));
      if (tok && hitOf(t)) { seq.effect().file(on).atLocation(tok).scaleToObject(1.5); n++; }
    }
    // A touch that missed plays nothing.
    if (n) play(seq);
    return;
  }
  const item = actor?.items?.get?.(f.itemId);
  if (!item) return;
  const seq = new Sequence();
  let n = 0;
  for (const t of targets) {
    const tok = tokenOf(fromUuidSync(t.uuid));
    if (!tok) continue;
    const reach = /\breach\b/i.test(String(item.system?.traits ?? "")) ? 10 : 5;
    const far = gapFeet(from, tok) > reach;
    const a = weaponAnim(item, { ranged: !!(item.system?.ranged || f.ranged), far });
    const file = firstFile(a.files);
    if (!file) continue;
    const e = seq.effect().file(file);
    if (a.kind === "on") e.atLocation(tok).scaleToObject(1.4).missed(!hitOf(t));
    else e.atLocation(from).stretchTo(tok).missed(!hitOf(t));
    e.delay(n++ * 150);
  }
  if (n) play(seq);
}

/** Feet between two tokens' nearest squares (as the range checks count). */
function gapFeet(a, b) {
  const g = canvas.scene.grid, size = g.size, dist = g.distance || 5;
  const sq = t => { const x0 = Math.round(t.document.x / size), y0 = Math.round(t.document.y / size); const w = Math.max(1, Math.round(t.document.width ?? 1)), h = Math.max(1, Math.round(t.document.height ?? 1)); const out = []; for (let i = 0; i < w; i++) for (let j = 0; j < h; j++) out.push([x0 + i, y0 + j]); return out; };
  let best = Infinity;
  for (const [ax, ay] of sq(a)) for (const [bx, by] of sq(b)) best = Math.min(best, Math.max(Math.abs(ax - bx), Math.abs(ay - by)));
  return best * dist;
}

/** A spell cast at targets (no area): a bolt to each, or an effect on each, or on the caster. */
export function playCast(message, targets = [...(game.user.targets ?? [])]) {
  const f = message.flags?.[SYS] ?? {};
  const spell = fromUuidSync(f.itemUuid);
  if (spell?.type !== "spell") return;
  // An area spell plays as its area is placed.
  if (spell.system?.template?.type || areaFromText(spell.system?.area)) return;
  // A touch spell that rolls an attack plays on the ones it hits (playAttack); a healing touch plays here.
  const healingSpell = String(spell.system?.damageType ?? "") === "healing";
  if (!healingSpell && isTouchAttack(spell)) return;
  // Nothing to show for a spell with no animation of its own and no damage or healing (Light, Mage Armour, Detect Magic).
  if (!SPELL_ANIM[spell.name] && !spell.system?.damageType) return;
  const actor = spell.actor;
  const from = tokenOf(actor);
  if (!from || from.document?.hidden) return;
  const self = firstFile(SPELL_ANIM[spell.name]?.self);
  if (self) return play(new Sequence().effect().file(self).atLocation(from).scaleToObject(2));
  // A healing touch spell (a Cure) plays on allies here; on a foe it is a touch attack (playAttack).
  const ally = t => t.document?.disposition === from.document?.disposition;
  const others = targets.filter(t => t !== from && (!(healingSpell && isTouchAttack(spell)) || ally(t)));
  if (!others.length) {
    const on = firstFile(spellFiles(spell, "on"));
    if (on && String(spell.system?.damageType ?? "") === "healing") play(new Sequence().effect().file(on).atLocation(from).scaleToObject(1.5));
    return;
  }
  const bolt = firstFile(spellFiles(spell, "bolt"));
  const on = firstFile(spellFiles(spell, "on"));
  const healing = healingSpell;
  const seq = new Sequence();
  others.forEach((t, i) => {
    if ((healing || !bolt) && on) seq.effect().file(on).atLocation(t).scaleToObject(1.5).delay(i * 150);
    else if (bolt) seq.effect().file(bolt).atLocation(from).stretchTo(t).delay(i * 200);
  });
  play(seq);
}

/** An area's centre or origin, direction and size in pixels: a Region (Foundry 14) or a measured template. */
export function areaGeom(area) {
  const s = area?.shapes?.[0];
  if (s) {
    const len = Number(s.radius ?? s.length ?? Math.max(s.width ?? 0, s.height ?? 0)) || 0;
    return { x: Number(s.x) || 0, y: Number(s.y) || 0, rotation: Number(s.rotation) || 0, len, w: Number(s.width) || 0, h: Number(s.height) || 0 };
  }
  const px = (canvas.scene?.grid?.size ?? 100) / (canvas.scene?.grid?.distance || 5);
  return { x: Number(area?.x) || 0, y: Number(area?.y) || 0, rotation: Number(area?.direction) || 0, len: (Number(area?.distance) || 0) * px, w: 0, h: 0 };
}

/** The end of a cone or line: from its origin, along its rotation, its length. */
export function areaEnd(g) {
  const r = g.rotation * Math.PI / 180;
  return { x: g.x + Math.cos(r) * g.len, y: g.y + Math.sin(r) * g.len };
}

/** How much larger to draw a burst file than its area. */
export function burstScale(file) { return /explosion/i.test(String(file ?? "")) ? 1.6 : 1; }

/** An area just placed (areas.mjs onPlace): the spell's animation over it; a lingering one loops until removed. */
export function playArea(d, actor, area) {
  // Foundry 13's templates are dragged into place after they're made: no animation where it starts.
  if (!area || area.documentName !== "Region" || !animOn()) return;
  const spell = { name: d.spell, system: { damageType: d.dtype ?? "" } };
  const from = tokenOf(actor);
  if (from?.document?.hidden) return;
  const g = areaGeom(area);
  const seq = new Sequence();
  if (d.type === "cone" || d.type === "line") {
    const file = firstFile(spellFiles(spell, d.type));
    if (file) seq.effect().file(file).atLocation({ x: g.x, y: g.y }).stretchTo(areaEnd(g));
  } else {
    const size = d.type === "rect" ? Math.max(g.w, g.h) : g.len * 2;
    const beam = firstFile(SPELL_ANIM[d.spell]?.beam);
    if (beam && from) seq.effect().file(beam).atLocation(from).stretchTo({ x: g.x, y: g.y }).waitUntilFinished(-600);
    const burst = !d.lingering ? firstFile(spellFiles(spell, "burst")) : null;
    // JB2A's explosions have empty space round the blast: drawn larger so the blast fills the area (TAC, 9 Dec).
    if (burst) seq.effect().file(burst).atLocation({ x: g.x, y: g.y }).size((size || 300) * burstScale(burst));
  }
  if (d.lingering) {
    const loop = firstFile(spellFiles(spell, "loop"));
    if (loop) {
      const size = d.type === "rect" ? Math.max(g.w, g.h) : (d.type === "circle" ? g.len * 2 : g.len);
      const e = seq.effect().file(loop).name(`arn-area-${area.id}`).persist().fadeIn(500).fadeOut(500).belowTokens().opacity(0.8);
      if (d.type === "circle" || d.type === "rect") e.atLocation({ x: g.x, y: g.y }).size(size || 300);
      else e.atLocation({ x: g.x, y: g.y }).stretchTo(areaEnd(g));
    }
  }
  play(seq);
}

export function registerAnimations() {
  game.settings.register(SYS, "animations", {
    name: "Animations", hint: "With the Sequencer and JB2A modules on: attacks and spells play an animation on the map (a sword swing, an arrow, Fireball's blast). Lingering areas loop until removed.",
    scope: "world", config: true, type: Boolean, default: true
  });
  Hooks.on("createChatMessage", message => {
    try {
      if (!animOn() || !(message.author?.isSelf ?? message.isAuthor)) return;
      // A GM's whispered, blind or private roll stays hidden: no animation.
      const f = message.flags?.[SYS];
      if (message.blind || (message.whisper?.length && !f?.gmCard)) return;
      if (!f) return;
      if (f.kind === "attack" && f.actorUuid) playAttack(message);
      else if (f.cast && f.itemUuid) playCast(message);
    } catch (err) { console.warn("Arneyan | animation", err); }
  });
  // A lingering area removed: its loop ends (whoever removed it, and the active GM, end it for everyone).
  const end = (doc, options, userId) => {
    if (!(userId === game.user.id || game.users?.activeGM?.isSelf) || !globalThis.Sequencer?.EffectManager) return;
    try { Sequencer.EffectManager.endEffects({ name: `arn-area-${doc.id}` }); } catch { /* nothing playing */ }
  };
  Hooks.on("deleteRegion", end);
  Hooks.on("deleteMeasuredTemplate", end);
}
