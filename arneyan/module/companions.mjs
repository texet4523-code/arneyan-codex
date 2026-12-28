/**
 * Familiars, animal companions and mounts (Drop 4), PF2e familiar style: each is its own NPC actor, linked to its
 * master by flags.arneyan.companion = { master, preset, kind }, kept in the Allies, Mounts & Pets folder with the
 * master's owners. The master's sheet shows it (portrait, HP, AC) with buttons to open it, put it on the map, or
 * let it go. Its stats follow the class text, and follow the master's level as it changes:
 *   Witch, Familiar            1 HP per two Witch levels (minimum 1), AC 14; from 6th (Bonded Familiar) 1 HP per level, AC 16
 *   Wizard, Summon Familiar    half the caster's maximum HP
 *   Ranger (Beast Master)      Level half the Ranger level, rounded up (HB v0.10.76)
 *   Paladin, Divine Mount      Warhorse, Light (or Warpony), 24 HP plus twice the Paladin level
 *   Knight, Birthright Mount   Warhorse, Light (15 HP + 2 × Knight level)
 *   Artificer (Construct Engineer), Construct Companion: d8 Hit Dice equal to Artificer level, AC 14 +1 per four
 *     levels, attack as Martial BtH for its Hit Dice, saves half level (minimum +1), +1 damage per four levels
 * Anyone can also keep a mount or pet straight from the Bestiary, stats unchanged.
 * Creating, placing and letting go of a companion goes through the GM (players can't create actors or tokens).
 */
import { ARNEYAN } from "./config.mjs";
import { freeSpots, summonHead } from "./summons.mjs";

const SYS = "arneyan";
const SOCKET = `system.${SYS}`;
const MONSTERS = `${SYS}.monsters`;
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

/** Construct Companion chassis (Artificer, Construct Engineer). */
export const CHASSIS = {
  guardian: { label: "Guardian", speed: "30ft", attack: { name: "Slam", damage: "1d8", type: "bludgeoning" }, note: "+1 AC while adjacent to you." },
  scout: { label: "Scout", speed: "40ft, climb 20ft", attack: { name: "Bite", damage: "1d6", type: "piercing" }, note: "Advantage on Perception." },
  striker: { label: "Striker", speed: "30ft", attack: { name: "Blade Arm", damage: "1d10", type: "slashing" }, note: "" }
};

export const COMPANION_PRESETS = {
  witchFamiliar: { label: "Familiar (Witch)", kind: "familiar", feature: "Familiar", className: "Witch",
    suggest: ["Black Cat", "Raven", "Toad", "Moth", "Bat", "Owl", "Rat", "Weasel"],
    text: "1 HP per two Witch levels (minimum 1), AC 14; from 6th (Bonded Familiar) 1 HP per Witch level and AC 16. It acts on its own each round and can deliver a Hex or touch spell for you, as your action, if it is within 60ft of you and adjacent to the target (you make any touch attack). It understands your intent within 1 mile; if it dies, you can bond it again after a long rest and a small personal cost the GM sets." },
  wizardFamiliar: { label: "Familiar (Find Familiar)", kind: "familiar", spell: "Find Familiar", oldSpell: "Summon Familiar",
    suggest: ["Bat", "Black Cat", "Owl", "Rat", "Raven", "Toad", "Weasel"],
    text: "Half your maximum HP. It acts on your turn; you can see through its eyes and speak to it within 1 mile while you concentrate. If it dies, you can summon another after 1 week." },
  rangerCompanion: { label: "Bonded Companion (Beast Master)", kind: "companion", feature: "Bonded Companion", beasts: true,
    suggest: ["Wolf", "Hawk", "Boar", "Mastiff"],
    text: "Its Level is half your Ranger level (round up; ½ at 1st and 2nd level): pick the block of an animal of that Level or lower. It acts straight after your turn, and you control it fully at no cost to your own action. If it is slain, a replacement can be found after one Downtime Phase of searching." },
  divineMount: { label: "Divine Mount (Paladin)", kind: "mount", feature: "Divine Mount",
    suggest: ["Warhorse, Light", "Warpony"],
    text: "A warhorse (or a war pony for a Small Paladin) with 24 HP plus twice your Paladin level; it uses your saves when they are better and obeys you with no check. If it dies, you can call another after a month." },
  birthrightMount: { label: "Birthright Mount (Knight)", kind: "mount", feature: "Birthright Mount",
    suggest: ["Warhorse, Light"],
    text: "A fully outfitted light warhorse with 15 HP plus twice your Knight level (HB v0.10.98)." },
  construct: { label: "Construct Companion (Artificer)", kind: "construct", feature: "Construct Companion",
    text: "A Small construct: d8 Hit Dice equal to your Artificer level, AC 14 +1 per four levels, immune to poison, disease and sleep. It acts straight after your turn and follows spoken commands; without one it takes no action. From 7th (Independent Action) it carries two weapon mounts, attacks once with either, and fights on without command if you fall." },
  // A Necromancer's raised dead (Animate Dead, Command Undead): each its own actor, so it follows its master from
  // scene to scene like any companion (Jacob's Well, 8 Nov). Undead Mastery caps how many.
  raisedUndead: { label: "Raised undead (Necromancer)", kind: "undead", feature: ["Master of the Dead", "Raise the Dead", "Animate Dead"], className: "Necromancer", undead: true,
    suggest: ["Skeleton", "Zombie"],
    text: "A skeleton or zombie you animated (or an undead you commanded). It persists until destroyed or dismissed and counts towards your Undead Mastery cap: Necromancer level + Intelligence modifier in points (+5 from 15th); a skeleton or zombie is 1 point, a ghoul 2, a wight 3, a spectre 4, a skull lord 5. Put it on any scene from your sheet." },
  // The Illusionist's Phantasm (C42, 6 Dec: "Phantasm needs a token"): an illusion made here, no Bestiary block.
  phantasm: { label: "Phantasm (Illusionist)", kind: "illusion", feature: "Phantasm", className: "Illusionist",
    text: "An illusory companion of Small size or smaller (your size from 5th), any shape. It acts on your turn at no cost, moves 30ft and can't attack or move objects. It has your AC and counts as your ally for flanking. One hit or damaging effect destroys it (a second from 15th). A creature that touches it makes a Will save against your Class Save DC to see through it. Re-form it beside you, as part of your action, for 1 Glamour." },
  other: { label: "A mount or pet", kind: "pet", any: true, suggest: ["Horse, Light", "Pony", "Mule", "Donkey", "Mastiff", "Black Cat"],
    text: "Its Bestiary stat block, unchanged." }
};

/** How long a companion stays, for its sheet and its window (the Sheet & Card Standard, sections 5 and 7). Pure. */
export const lastsText = kind => (kind === "illusion" ? "Until it is destroyed or you let it go" : kind === "undead" ? "Until it is destroyed or dismissed" : "Until it dies or you let it go");
const KIND_LABEL = { familiar: "Familiar", companion: "Companion", mount: "Mount", construct: "Construct", pet: "Pet", undead: "Undead", illusion: "Phantasm" };

/* -------------------------------------------- */
/*  Stats                                       */
/* -------------------------------------------- */

export function classLevel(actor, name) {
  const c = (actor?.items ?? []).find(i => i.type === "class" && i.name.toLowerCase().startsWith(name.toLowerCase()));
  return c?.system?.levels ?? 0;
}

const hasItem = (actor, type, name) => (actor?.items ?? []).some(i => (Array.isArray(type) ? type.includes(i.type) : i.type === type) && [name].flat().includes(i.name));

/**
 * Undead points (HB v0.10.86, Soul Tax): Level 1 or lower 1, 2 to 3 2, 4 to 6 3, 7 to 9 4, 10 or higher 5. Pure.
 */
export function undeadPoints(level) {
  const l = Number(level) || 0;
  return l >= 10 ? 5 : l >= 7 ? 4 : l >= 4 ? 3 : l >= 2 ? 2 : 1;
}

/**
 * The Undead Mastery cap in points (HB v0.10.86): Necromancer level + Intelligence modifier, +5 from 15th; the Wight
 * Lord's Endless Ranks adds the Intelligence modifier again; Lichdom (or refusing it, 20th) +5. Pure.
 */
export function undeadMasteryCap(necroLevel, intMod = 0, { endlessRanks = false, lichdom = false } = {}) {
  const n = Number(necroLevel) || 0, i = Number(intMod) || 0;
  return Math.max(0, n + i + (n >= 15 ? 5 : 0) + (endlessRanks ? Math.max(0, i) : 0) + (lichdom && n >= 20 ? 5 : 0));
}

/** The presets this character can use (what its class, kit and spells give, plus a mount or pet). */
export function presetsFor(actor, { all = false } = {}) {
  return Object.entries(COMPANION_PRESETS).filter(([, p]) => {
    if (all || p.any) return true;
    if (p.spell) return hasItem(actor, "spell", p.spell) || (!!p.oldSpell && hasItem(actor, "spell", p.oldSpell));   // a copy kept under its old name
    if (p.className && !classLevel(actor, p.className)) return false;
    return hasItem(actor, ["ability", "feat"], p.feature);
  }).map(([key, p]) => ({ key, ...p }));
}

/** The highest Level a Beast Master's companion can be: half the Ranger level, rounded up; ½ at 1st and 2nd. */
export function companionLevelCap(rangerLevel) {
  const rl = Number(rangerLevel) || 0;
  return rl <= 2 ? 0.5 : Math.ceil(rl / 2);
}

/** Average HP for Hit Dice like "3d8" or "2d8+4" (as the Bestiary works them out). */
export function averageHp(hd) {
  const m = String(hd ?? "").match(/(\d+)d(\d+)\s*([+-]\s*\d+)?/i);
  if (!m) return 0;
  return Math.max(1, Math.floor(Number(m[1]) * (Number(m[2]) + 1) / 2 + (Number((m[3] ?? "").replace(/\s/g, "")) || 0)));
}

/** Maximum HP for Hit Dice ("3d8+2" gives 26), or 0 when there are none. */
export function maxHp(hd) {
  const m = String(hd ?? "").match(/(\d+)d(\d+)\s*([+-]\s*\d+)?/i);
  return m ? Number(m[1]) * Number(m[2]) + (Number((m[3] ?? "").replace(/\s/g, "")) || 0) : 0;
}

/**
 * What the class text sets on a companion, as update paths, from its master and the creature it was made from.
 * `base` is the creature's system data (Bestiary stat block), `current` the companion's own.
 */
export function companionStats(preset, master, base = {}, current = base) {
  const out = {};
  const ms = master?.system ?? {};
  switch (preset) {
    case "witchFamiliar": {
      // Bonded Familiar (books v0.10.42, 6th): 1 HP per Witch level and AC 16.
      const wl = classLevel(master, "Witch");
      out["system.attributes.hp.max"] = wl >= 6 ? wl : Math.max(1, Math.floor(wl / 2));
      out["system.attributes.ac"] = wl >= 6 ? 16 : 14;
      break;
    }
    case "phantasm": {
      // Your AC; one hit destroys it (two from 15th); your size from 5th.
      const il = classLevel(master, "Illusionist");
      out["system.attributes.hp.max"] = il >= 15 ? 2 : 1;
      out["system.attributes.ac"] = Number(ms.attributes?.ac?.value ?? ms.attributes?.ac) || 10;
      out["system.details.size"] = il >= 5 ? (ms.details?.size ?? "medium") : "small";
      break;
    }
    case "wizardFamiliar":
      out["system.attributes.hp.max"] = Math.max(1, Math.floor((ms.attributes?.hp?.max ?? 2) / 2));
      break;
    case "rangerCompanion":
      // HB v0.10.76 on: its Level is half the Ranger level (round up; ½ at 1st and 2nd), and it uses the block of an
      // animal of that Level or lower as it stands (companionLevelCap). A companion made before 0.10.161 had Hit Dice and
      // HP from the Ranger's level: it goes back to its own block.
      if (base.hd && base.hd !== (current?.hd ?? base.hd)) out["system.hd"] = base.hd;
      if (Number(base.attributes?.hp?.max) && Number(base.attributes.hp.max) !== Number(current?.attributes?.hp?.max ?? base.attributes.hp.max)) out["system.attributes.hp.max"] = Number(base.attributes.hp.max);
      break;
    case "birthrightMount":
      // HB v0.10.98 (K326 F6): HP 15 plus twice the Knight's level.
      out["system.attributes.hp.max"] = 15 + 2 * Math.max(1, classLevel(master, "Knight"));
      break;
    case "divineMount":
      // HB 0.10.127: 24 HP plus twice the Paladin level.
      out["system.attributes.hp.max"] = 24 + 2 * Math.max(1, classLevel(master, "Paladin"));
      break;
    case "construct": {
      const lvl = Math.max(1, classLevel(master, "Artificer"));
      const save = Math.max(1, Math.floor(lvl / 2));
      Object.assign(out, {
        "system.level": lvl, "system.hd": `${lvl}d8`, "system.attributes.hp.max": averageHp(`${lvl}d8`),
        // Reinforced Plating (the Construct Engineer kit, 5th from books v0.10.22): AC +2.
        "system.attributes.ac": 14 + Math.floor(lvl / 4) + ((master.items ?? []).some(i => i.name === "Reinforced Plating" || (i.type === "kit" && /construct engineer/i.test(i.name) && lvl >= 5)) ? 2 : 0), "system.attributes.attack": ARNEYAN.bth("martial", Math.min(lvl, 24)),
        "system.saves.fort": save, "system.saves.ref": save, "system.saves.will": save
      });
      // Reinforced Plating (5th): Resistance 5 to the type picked on the Artificer's feature.
      const plating = (master.items ?? []).find(i => i.name === "Reinforced Plating");
      const pick = String((plating?.system?.optionChoice?.value ?? [])[0] ?? "").toLowerCase();
      if (pick && lvl >= 5) out["system.details.resistances"] = `${pick} 5`;
      break;
    }
    case "raisedUndead": {
      // Necrotic Aura (Necromancer, 6th): +2 Max HP per Necromancer level on top of the stat block's.
      const nl = classLevel(master, "Necromancer");
      const own = Number(base.attributes?.hp?.max) || 1;
      out["system.attributes.hp.max"] = own + (nl >= 6 ? 2 * nl : 0);
      break;
    }
    default: break;
  }
  // HP follows a new maximum: full stays full, otherwise it's capped.
  const newMax = out["system.attributes.hp.max"];
  if (newMax !== undefined) {
    const hp = current.attributes?.hp ?? {};
    const oldMax = hp.max ?? newMax;
    const val = hp.value ?? newMax;
    out["system.attributes.hp.value"] = val >= oldMax ? newMax : Math.min(val, newMax);
  }
  return out;
}

/** Necrotic Aura's +1 damage on a raised undead's hits, as a feature on its sheet (from the Necromancer's 6th level). */
export const AURA_NAME = "Necrotic Aura";
export function auraItem(master) {
  return { name: AURA_NAME, type: "ability", img: "icons/svg/skull.svg",
    system: { description: `<p>From ${esc(master.name)}'s Necrotic Aura: +1 damage on a hit, and +2 Max HP per Necromancer level.</p>`, kind: "monster", rules: [{ key: "damage", value: "1", when: "", label: "Necrotic Aura" }] } };
}

/** The construct's own attack: its chassis weapon, +1 damage per four Artificer levels. */
export function constructWeapon(chassis, lvl) {
  const c = CHASSIS[chassis] ?? CHASSIS.guardian;
  const plus = Math.floor(Math.max(1, lvl) / 4);
  return { name: c.attack.name, type: "weapon", img: "systems/arneyan/assets/icons/monster-golem-head.svg",
    system: { damage: `${c.attack.damage}${plus ? `+${plus}` : ""}`, damageType: c.attack.type, ability: "str", quantity: 1, slots: 0, equipped: true } };
}

/** The companions of a character (actors in the world linked to it). */
export function companionsOf(actor) {
  if (!actor?.id || !globalThis.game?.actors?.filter) return [];
  return game.actors.filter(a => a.flags?.[SYS]?.companion?.master === actor.id);
}

/* -------------------------------------------- */
/*  Asking for one                              */
/* -------------------------------------------- */

async function bestiaryIndex() {
  const pack = game.packs.get(MONSTERS);
  if (!pack) return [];
  const idx = await pack.getIndex({ fields: ["system.details.type"] });
  return idx.map(e => ({ uuid: e.uuid ?? `Compendium.${MONSTERS}.Actor.${e._id}`, name: e.name, img: e.img, type: e.system?.details?.type ?? "" }));
}

/** Add a companion: pick what it is (from the character's features) and which creature. */
export async function addCompanion(master, dropped = null, { only = "" } = {}) {
  if (!master?.isOwner || master.type !== "character" || master.isToken) return;
  if (!game.users.activeGM) return ui.notifications.warn("Adding a companion needs the GM online.");
  const presets = presetsFor(master, { all: game.user.isGM }).filter(p => !only || p.key === only);
  const index = await bestiaryIndex();
  const byName = new Map(index.map(e => [e.name, e]));
  const presetRows = presets.map((p, i) => `<label class="arn-comp-preset"><input type="radio" name="preset" value="${p.key}" ${i === 0 ? "checked" : ""}> <strong>${esc(p.label)}</strong><br><small class="arn-muted">${esc(p.text)}</small></label>`).join("");
  const options = p => {
    if (p.kind === "illusion") return `<option value="illusion:phantasm">A phantasm of your design (rename it and give it a picture after)</option>`;
    if (p.kind === "construct") return Object.entries(CHASSIS).map(([k, c]) => `<option value="chassis:${k}">${esc(c.label)} (${esc(c.attack.name)} ${c.attack.damage}, ${esc(c.speed)})</option>`).join("");
    const names = [...new Set([...(dropped ? [dropped.name] : []), ...(p.suggest ?? [])])];
    return names.map(n => byName.get(n) ?? (dropped?.name === n ? { uuid: dropped.uuid, name: n } : null)).filter(Boolean).map(e => `<option value="${esc(e.uuid)}">${esc(e.name)}</option>`).join("");
  };
  const first = presets[0];
  const content = `<div class="arn-comp-dialog">${summonHead({ cost: "Nothing here: pay what the spell or feature asks", many: "1", where: "On the sheet's Companions box; its map button puts it beside you", lasts: lastsText(first?.kind) })}<fieldset>${presetRows}</fieldset>
    <label>Creature <select name="creature"></select></label>
    <label class="arn-comp-count">How many (raised undead: one corpse each) <input type="number" name="count" value="1" min="1" max="20"></label>
    <p class="arn-muted">Or drag any creature from the Bestiary onto the Companions box on the sheet.</p></div>`;
  const pick = await foundry.applications.api.DialogV2.wait({
    window: { title: `${master.name}: new companion`, icon: "fa-solid fa-paw" }, classes: ["arneyan", "arn-comp-app"], position: { width: 480 }, content,
    buttons: [{ action: "go", label: "Add", icon: "fa-solid fa-paw", default: true, callback: (ev, btn) => ({ preset: btn.form.querySelector("input[name=preset]:checked")?.value, creature: btn.form.elements.creature?.value, count: Number(btn.form.elements.count?.value) || 1 }) }, { action: "cancel", label: "Cancel" }],
    rejectClose: false,
    render: (event, dialog) => {
      const root = dialog?.element ?? event?.target?.element;
      const sel = root?.querySelector("select[name=creature]");
      const count = root?.querySelector(".arn-comp-count");
      const fill = () => { const key = root.querySelector("input[name=preset]:checked")?.value; const p = COMPANION_PRESETS[key]; if (sel && p) sel.innerHTML = options(p); if (count) count.hidden = !p?.undead;
        const set = (k, t) => { const el = root.querySelector(`.arn-summon-head [data-row="${k}"]`); if (el) el.textContent = t; };
        set("lasts", lastsText(p?.kind)); set("many", p?.undead ? "One for each corpse" : "1"); };
      root?.querySelectorAll("input[name=preset]").forEach(r => r.addEventListener("change", fill));
      if (root) fill();
    }
  });
  if (!pick || typeof pick !== "object" || !pick.preset || !pick.creature) return;
  const msg = { action: "world.companion", masterUuid: master.uuid, preset: pick.preset, count: COMPANION_PRESETS[pick.preset]?.undead ? Math.min(20, Math.max(1, Math.floor(pick.count) || 1)) : 1 };
  if (pick.creature.startsWith("chassis:")) msg.chassis = pick.creature.slice(8);
  else if (pick.creature.startsWith("illusion:")) msg.illusion = true;
  else msg.creatureUuid = pick.creature;
  return sendCompanion(msg);
}

function sendCompanion(msg) {
  if (game.users.activeGM?.isSelf) return onSocket(msg, game.user.id);
  game.socket.emit(SOCKET, msg);
}

/** Put a companion on the map beside its master (the scene you're looking at). */
export async function placeCompanion(companion) {
  if (!companion?.isOwner) return;
  const scene = canvas?.scene;
  if (!scene) return ui.notifications.warn("Open a scene first.");
  const there = scene.tokens.find(t => t.actorId === companion.id);
  if (there?.object) { there.object.control?.({ releaseOthers: true }); canvas.animatePan?.({ x: there.object.center.x, y: there.object.center.y }); return; }
  if (!game.users.activeGM) return ui.notifications.warn("Placing a companion needs the GM online.");
  return sendCompanion({ action: "world.placeCompanion", companionId: companion.id, sceneId: scene.id });
}

/** Let a companion go (the actor and its tokens are removed). */
export async function releaseCompanion(companion) {
  if (!companion?.isOwner) return;
  const ok = await foundry.applications.api.DialogV2.confirm({ window: { title: `Let ${companion.name} go?` }, content: `<p>${esc(companion.name)} and its tokens are removed for good.</p>`, rejectClose: false });
  if (!ok) return;
  if (!game.users.activeGM) return ui.notifications.warn("Letting a companion go needs the GM online.");
  return sendCompanion({ action: "world.releaseCompanion", companionId: companion.id });
}

/* -------------------------------------------- */
/*  The GM's side                               */
/* -------------------------------------------- */

async function createCompanion(master, presetKey, { creatureUuid = "", chassis = "" } = {}) {
  const preset = COMPANION_PRESETS[presetKey];
  let data;
  if (preset.kind === "construct") {
    const c = CHASSIS[chassis] ?? CHASSIS.guardian;
    const lvl = Math.max(1, classLevel(master, "Artificer"));
    data = {
      name: `${master.name}'s Construct (${c.label})`, type: "npc", img: "systems/arneyan/assets/icons/monster-golem-head.svg",
      system: { abilities: {}, level: lvl, hd: `${lvl}d8`, attributes: { hp: { value: 1, max: 1 }, ac: 14, speed: c.speed, attack: 0, morale: 12 },
        details: { type: "construct", size: "small", immunities: "poison, disease, sleep", description: `<p>${esc(preset.text)}</p>${c.note ? `<p>${esc(c.label)}: ${esc(c.note)}</p>` : ""}` } },
      items: [constructWeapon(chassis, lvl)]
    };
  } else if (preset.kind === "illusion") {
    const il = Math.max(1, classLevel(master, "Illusionist"));
    data = {
      name: `Phantasm (${master.name}'s phantasm)`, type: "npc", img: "systems/arneyan/assets/icons/monster-ghost.svg",
      system: { abilities: {}, level: 0, hd: "1d4", attributes: { hp: { value: 1, max: 1 }, ac: 10, speed: "30ft", attack: 0, morale: 12 },
        details: { type: "illusion", size: "small", description: `<p>${esc(preset.text)}</p>${il >= 5 ? "<p>5th level: it flies if winged, and as part of your action you can see and hear through it within 120ft.</p>" : ""}` } },
      items: []
    };
  } else {
    const src = await fromUuid(String(creatureUuid)).catch(() => null);
    if (!(src instanceof Actor) || src.type !== "npc") throw new Error("Pick a creature from the Bestiary.");
    if (preset.beasts && !String(src.system.details?.type ?? "").toLowerCase().startsWith("beast")) throw new Error("A Bonded Companion is a beast.");
    if (preset.beasts) {
      const cap = companionLevelCap(classLevel(master, "Ranger"));
      const lvl = Number(src.system?.level) || 0;
      if (lvl > cap) throw new Error(`${master.name}'s Bonded Companion can be Level ${cap === 0.5 ? "½" : cap} or lower: ${src.name} is Level ${lvl}.`);
    }
    if (preset.undead && !/undead/i.test(String(src.system.details?.type ?? ""))) throw new Error("Raised dead are undead: pick a skeleton, zombie or other undead.");
    if (preset.undead) {
      const nl = classLevel(master, "Necromancer");
      const has = n => (master.items ?? []).some(i => i.name === n);
      const cap = undeadMasteryCap(nl, master.system?.abilities?.int?.mod ?? 0, { endlessRanks: has("Endless Ranks"), lichdom: has("Lichdom") });
      const have = companionsOf(master).filter(c => c.flags[SYS].companion.preset === presetKey).reduce((t, c) => t + undeadPoints(c.system?.level), 0);
      const adds = undeadPoints(src.system?.level);
      if (have + adds > cap) throw new Error(`${master.name} controls ${have} undead points and this one is ${adds} (Undead Mastery: at most ${cap}).`);
    }
    data = src.toObject();
    delete data._id;
    // Raised undead are numbered (Skeleton 1, Skeleton 2...), so ten of them can be told apart.
    const nums = companionsOf(master).filter(c => c.flags[SYS].companion.preset === presetKey)
      .map(c => Number(c.name.match(new RegExp(`^${src.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")} (\\d+) \\(`))?.[1]) || 0);
    const n = preset.undead ? Math.max(0, ...nums) + 1 : 0;
    data.name = `${src.name}${n ? ` ${n}` : ""} (${master.name}'s ${KIND_LABEL[preset.kind].toLowerCase()})`;
    foundry.utils.setProperty(data, `flags.${SYS}.bestiary`, src.pack ? src.uuid : (src.getFlag(SYS, "bestiary") ?? ""));
  }
  const { alliesFolder } = await import("./party.mjs");
  data.folder = alliesFolder()?.id ?? null;
  data.ownership = foundry.utils.deepClone(master._source?.ownership ?? master.ownership ?? {});
  data.prototypeToken = { ...(data.prototypeToken ?? {}), name: data.name.replace(/\s*\(.*\)$/, ""), actorLink: true, disposition: 1, sight: { ...(data.prototypeToken?.sight ?? {}), enabled: true } };
  // A raised undead keeps its stat block's Max HP, so Necrotic Aura's HP is always added to that (never to itself).
  const baseHp = presetKey === "raisedUndead" ? Number(data.system?.attributes?.hp?.max) || 1 : 0;
  foundry.utils.setProperty(data, `flags.${SYS}.companion`, { master: master.id, preset: presetKey, kind: preset.kind, chassis: chassis || "", ...(baseHp ? { baseHp } : {}) });
  for (const [k, v] of Object.entries(companionStats(presetKey, master, data.system, { attributes: { hp: { value: 0, max: 0 } } }))) foundry.utils.setProperty(data, k, v);
  if (presetKey === "raisedUndead" && classLevel(master, "Necromancer") >= 6) data.items = [...(data.items ?? []).filter(i => i.name !== AURA_NAME), auraItem(master)];
  const made = await Actor.create(data, { arneyanGrant: true });
  ChatMessage.create({ speaker: ChatMessage.getSpeaker({ actor: master }), content: `<div class="arn-card"><header class="arn-card-title"><img src="${esc(made.img)}" alt=""> <span>${esc(made.name)}</span></header><div class="arn-card-meta">${esc(preset.label)}</div><p>${esc(master.name)} gains ${esc(made.name)}. ${esc(lastsText(preset.kind))}.</p></div>` });
  return made;
}

async function onSocket(msg, senderId) {
  if (!game.users.activeGM?.isSelf || !msg || typeof msg !== "object" || !String(msg.action ?? "").startsWith("world.")) return;
  const sender = game.users.get(senderId);
  if (!sender) return;
  try {
    if (msg.action === "world.companion") {
      const master = await fromUuid(String(msg.masterUuid ?? "")).catch(() => null);
      if (!(master instanceof Actor) || master.pack || master.isToken || master.type !== "character" || !master.testUserPermission(sender, "OWNER")) return;
      const key = String(msg.preset ?? "");
      if (!presetsFor(master, { all: sender.isGM }).some(p => p.key === key)) throw new Error("That companion isn't open to this character.");
      if (msg.creatureUuid && !String(msg.creatureUuid).startsWith(`Compendium.${MONSTERS}.`)) {
        const a = await fromUuid(String(msg.creatureUuid)).catch(() => null);
        if (!(a instanceof Actor) || !a.testUserPermission(sender, "OBSERVER")) throw new Error("You can't see that creature.");
      }
      // Raised undead, several at once (each still one corpse, and each checked against Undead Mastery).
      const n = COMPANION_PRESETS[key]?.undead ? Math.min(20, Math.max(1, Math.floor(Number(msg.count)) || 1)) : 1;
      for (let i = 0; i < n; i++) await createCompanion(master, key, { creatureUuid: msg.creatureUuid, chassis: String(msg.chassis ?? "") });
    } else if (msg.action === "world.placeCompanion") {
      const comp = game.actors.get(String(msg.companionId ?? ""));
      const scene = game.scenes.get(String(msg.sceneId ?? ""));
      if (!comp?.flags?.[SYS]?.companion || !scene || !comp.testUserPermission(sender, "OWNER")) return;
      if (scene.tokens.some(t => t.actorId === comp.id)) return;
      const master = game.actors.get(comp.flags[SYS].companion.master);
      const mt = scene.tokens.find(t => t.actorId === master?.id);
      if (!mt) throw new Error(`Put ${master?.name ?? "its master"}'s token on the scene first.`);
      const grid = scene.grid?.size ?? 100;
      const taken = scene.tokens.map(t => ({ x: Math.round(t.x / grid), y: Math.round(t.y / grid), w: Math.max(1, Math.round(t.width)), h: Math.max(1, Math.round(t.height)) }));
      const w = Math.max(1, Math.round(comp.prototypeToken.width)), h = Math.max(1, Math.round(comp.prototypeToken.height));
      const [spot] = freeSpots(Math.round(mt.x / grid), Math.round(mt.y / grid), Math.max(1, Math.round(mt.width)), Math.max(1, Math.round(mt.height)), w, h, taken, 1);
      const doc = await comp.getTokenDocument({ x: (spot?.x ?? Math.round(mt.x / grid) + 1) * grid, y: (spot?.y ?? Math.round(mt.y / grid)) * grid, disposition: mt.disposition ?? 1 }, { parent: scene });
      await scene.createEmbeddedDocuments("Token", [doc.toObject()]);
    } else if (msg.action === "world.releaseCompanion") {
      const comp = game.actors.get(String(msg.companionId ?? ""));
      if (!comp?.flags?.[SYS]?.companion || !comp.testUserPermission(sender, "OWNER")) return;
      for (const s of game.scenes) {
        const ids = s.tokens.filter(t => t.actorId === comp.id).map(t => t.id);
        if (ids.length) await s.deleteEmbeddedDocuments("Token", ids);
      }
      const master = game.actors.get(comp.flags[SYS].companion.master);
      await comp.delete({ arneyanForce: true });
      ChatMessage.create({ speaker: ChatMessage.getSpeaker({ actor: master }), content: `<div class="arn-card"><header class="arn-card-title"><i class="fa-solid fa-paw"></i> <span>${esc(comp.name)} leaves</span></header><p>${esc(comp.name)} leaves ${esc(master?.name ?? "its master")}.</p></div>` });
    }
  } catch (err) {
    console.warn("Arneyan | companion", err);
    ChatMessage.create({ whisper: [senderId, game.user.id], content: `<div class="arn-card"><header class="arn-card-title"><i class="fa-solid fa-paw"></i> <span>No companion added</span></header><p>${esc(err.message)}</p></div>` });
  }
}

/** Bring a master's companions in line with its level and HP (run by whoever changed the master). */
export async function syncCompanions(master) {
  for (const c of companionsOf(master)) {
    if (!c.isOwner) continue;
    const info = c.flags[SYS].companion;
    let base = ["rangerCompanion", "divineMount"].includes(info.preset) ? await baseStats(c) : c.system;
    if (info.preset === "raisedUndead") {
      // Its stat block's Max HP: kept from when it was raised, else its Bestiary block's; with neither, leave HP alone.
      const src = info.baseHp ? null : (c.getFlag(SYS, "bestiary") ? await baseStats(c) : null);
      const own = Number(info.baseHp) || Number(src?.attributes?.hp?.max) || 0;
      base = own ? { attributes: { hp: { max: own } } } : null;
    }
    const upd = base ? companionStats(info.preset, master, base, c._source.system) : {};
    const changed = Object.fromEntries(Object.entries(upd).filter(([k, v]) => foundry.utils.getProperty(c._source, k) !== v));
    if (Object.keys(changed).length) await c.update(changed);
    if (info.preset === "raisedUndead") {
      const want = classLevel(master, "Necromancer") >= 6;
      const has = c.items.find(i => i.name === AURA_NAME && i.type === "ability");
      if (want && !has) await c.createEmbeddedDocuments("Item", [auraItem(master)]);
      else if (!want && has) await has.delete();
    }
    if (info.preset === "construct") {
      const w = c.items.find(i => i.type === "weapon");
      const want = constructWeapon(info.chassis, classLevel(master, "Artificer")).system.damage;
      if (w && w.system.damage !== want) await w.update({ "system.damage": want });
    }
  }
}

/** The Bestiary stat block a companion was made from (for its Hit Die size), or its own. */
async function baseStats(c) {
  const uuid = c.getFlag(SYS, "bestiary");
  const src = uuid ? await fromUuid(uuid).catch(() => null) : null;
  // No Bestiary block to read: its own stored data (never the prepared data, which carries effects' HP changes).
  return src?.system ?? c._source?.system ?? c.system;
}

/* -------------------------------------------- */
/*  For the sheets                              */
/* -------------------------------------------- */

/** The Companions box on a character's sheet, and the "companion of" line on a companion's. */
export function companionContext(actor) {
  const info = actor?.flags?.[SYS]?.companion;
  if (info) {
    const master = globalThis.game?.actors?.get?.(info.master);
    const p = COMPANION_PRESETS[info.preset];
    return { companionOf: { name: master?.name ?? "someone no longer here", id: master?.id ?? "", label: p?.label ?? KIND_LABEL[info.kind] ?? "Companion", lasts: lastsText(info.kind), text: p?.text ?? "", kind: KIND_LABEL[info.kind] ?? "Companion" } };
  }
  if (actor?.type !== "character") return {};
  const list = companionsOf(actor).map(c => {
    const hp = c.system.attributes?.hp ?? { value: 0, max: 1 };
    const i = c.flags[SYS].companion;
    return { id: c.id, name: c.name, img: c.img, hp: hp.value, hpMax: hp.max, hpPct: Math.clamp(Math.round(Math.max(0, hp.value) / Math.max(1, hp.max) * 100), 0, 100),
      ac: c.system.acTotal ?? c.system.attributes?.ac ?? "-", kind: KIND_LABEL[i.kind] ?? "Companion", preset: COMPANION_PRESETS[i.preset]?.label ?? "",
      onScene: !!globalThis.canvas?.scene?.tokens?.some?.(t => t.actorId === c.id), canOpen: c.testUserPermission?.(game.user, "OBSERVER") ?? true };
  });
  return { companions: list };
}

/* -------------------------------------------- */
/*  Hooks                                       */
/* -------------------------------------------- */

export function registerCompanions() {
  Hooks.once("ready", () => game.socket.on(SOCKET, onSocket));
  // A master's class level or maximum HP changes: its companions follow.
  Hooks.on("updateItem", (item, changes, options, userId) => {
    // ...or a pick that sets a companion's stats (Reinforced Plating's Resistance).
    const level = item.type === "class" && foundry.utils.hasProperty(changes, "system.levels");
    const pick = item.name === "Reinforced Plating" && foundry.utils.hasProperty(changes, "system.optionChoice");
    if (userId !== game.user.id || !(level || pick)) return;
    const master = item.parent;
    if (master?.type === "character" && !master.isToken) syncCompanions(master).catch(err => console.warn("Arneyan | companions", err));
  });
  Hooks.on("updateActor", (actor, changes, options, userId) => {
    if (userId !== game.user.id || actor.type !== "character" || actor.isToken || !foundry.utils.hasProperty(changes, "system.attributes.hp.max")) return;
    syncCompanions(actor).catch(err => console.warn("Arneyan | companions", err));
  });
  // The master's sheet shows its companions' HP as it changes.
  for (const hook of ["updateActor", "createActor", "deleteActor"]) {
    Hooks.on(hook, actor => {
      const m = actor.flags?.[SYS]?.companion?.master;
      if (m) game.actors.get(m)?.sheet?.rendered && game.actors.get(m).sheet.render();
    });
  }
}
