/**
 * Mounted play (QoL Batch C; the Codex's Mounted Combat, Horsemanship, the Cavalier, Mounted Combatant and the kits
 * that fight from the saddle).
 *
 * - **Mount up / Dismount** (Token tools, horse icon): select the rider's token and target the mount's. The rider's
 *   token sits on the mount's, and they move together whichever one is moved ("it moves with your movement").
 * - While riding, the rider has a "Mounted" effect: Horsemanship (you and your mount both hit one creature: Fortitude or Prone; HB v0.10.166) and
 *   the mounted manoeuvres, Mounted Combatant's Advantage (a reminder: against an unmounted, smaller creature), and the
 *   saddle features' reminders (Saddle-Born, Lancer's Charge, Mounted Champion, Cavalry Strike, Mounted Dead Eye,
 *   Mounted Strike). A lance's Mounted mode is switched on (one-handed), and off again on dismounting.
 * - The mount has a "Ridden" effect from its rider's features: Advantage on saves against fear (Saddle-Born, Cavalry
 *   Strike), can't be Frightened (Mounted Combatant), attacks as part of its rider's action (Horsemanship), and Mounted Champion's
 *   AC and saves (the rider's, when better: worked out as it mounts, and again when the rider's change).
 * - If the mount drops to 0 HP or falls Prone, the rider falls: a card with the Reflex save (DC 12) to land on their
 *   feet, else Prone in an adjacent space.
 * - Mounted Combatant's "take the hit for your mount" is an out-of-turn prompt (outofturn.mjs).
 */
import { freeSpots } from "./summons.mjs";

const SYS = "arneyan";
const SOCKET = `system.${SYS}`;
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const SIZES = ["tiny", "small", "medium", "large", "huge", "gargantuan"];
const sizeIdx = a => Math.max(0, SIZES.indexOf(String(a?.system?.details?.size ?? "medium").toLowerCase()));
const features = actor => [...(actor?.items ?? [])].filter(i => ["ability", "feat"].includes(i.type));
const feature = (actor, name) => features(actor).find(i => i.name === name) ?? null;
const plain = html => String(html ?? "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();

/** Features read out as reminders while mounted (their own text). */
export const SADDLE_NOTES = ["Saddle-Born", "Lancer's Charge", "Mounted Champion", "Cavalry Strike", "Mounted Dead Eye", "Mounted Strike"];

/** The rider's "Mounted" rules, from its features. Pure. */
export function riderRules(rider) {
  const out = [{ key: "note.attack", value: "Mounted: attackers choose you or your mount; area effects hit both. If your mount falls Prone or drops, you land Prone beside it (Reflex save DC 12 to land on your feet).", label: "Mounted" }];
  if (feature(rider, "Horsemanship (Dexterity)") || feature(rider, "Horsemanship")) {
    // HB v0.10.166: no Advantage from the saddle; you and your mount both hitting one creature knocks it Prone.
    out.push({ key: "note.attack", value: "Horsemanship: when you and your mount both hit the same creature in a round, it makes a Fortitude save against your Class Save DC or is knocked Prone.", label: "Horsemanship" });
    out.push({ key: "note.attack", value: "Mounted manoeuvres: Mounted Charge (on a hit, a target no larger than your mount makes a Fortitude save against your Class Save DC or is knocked Prone; a lance still doubles its dice), Ride-By (your mount's remaining movement doesn't provoke from the creature you attacked), Overrun (once per round, in place of an attack, your mount moves through a smaller creature's space: Reflex save or Prone).", label: "Horsemanship" });
  }
  if (feature(rider, "Mounted Combatant")) out.push({ key: "adv.attack.first.melee", value: "1", when: "against an unmounted creature smaller than your mount", label: "Mounted Combatant" });
  for (const n of SADDLE_NOTES) {
    const f = feature(rider, n);
    if (f) out.push({ key: "note.attack", value: `${n}: ${plain(f.system?.description)}`, label: n });
  }
  return out.map(r => ({ when: "", ...r }));
}

/** The mount's "Ridden" rules, from its rider's features (Mounted Champion's AC and saves passed in). Pure. */
export function mountRules(rider, { ac = 0, saves = {} } = {}) {
  const out = [];
  if (feature(rider, "Saddle-Born")) out.push({ key: "adv.save", value: "1", when: "vs fear and effects that would unseat its rider", label: "Saddle-Born" });
  if (feature(rider, "Cavalry Strike")) out.push({ key: "adv.save", value: "1", when: "vs fear", label: "Cavalry Strike" });
  if (feature(rider, "Mounted Combatant")) out.push({ key: "immune", value: "condition:frightened", label: "Mounted Combatant" });
  // HB v0.10.166: the mount attacks as part of its rider's action, with no Advantage.
  if (feature(rider, "Horsemanship (Dexterity)") || feature(rider, "Horsemanship")) out.push({ key: "note.attack", value: "Horsemanship: it attacks as part of its rider's action. When it and its rider both hit the same creature in a round, that creature makes a Fortitude save against the rider's Class Save DC or is knocked Prone.", label: "Horsemanship" });
  if (feature(rider, "Mounted Champion")) {
    if (ac > 0) out.push({ key: "ac", value: String(ac), label: "Mounted Champion (the rider's AC)" });
    for (const [k, v] of Object.entries(saves)) if (v > 0) out.push({ key: `save.${k}`, value: String(v), label: "Mounted Champion (the rider's saves)" });
  }
  return out.map(r => ({ when: "", ...r }));
}

/** Mounted Champion: how much the rider's AC and saves beat the mount's (0 where they don't). Pure. */
export function championGap(rider, mount) {
  const acOf = a => Number(a?.acTotal ?? a?.system?.acTotal ?? a?.system?.attributes?.ac) || 0;
  const saveOf = (a, k) => {
    const row = (a?.system?.saveList ?? []).find(x => x.key === k);
    return Number(row?.total ?? a?.system?.saves?.[k]?.value ?? a?.system?.saves?.[k]) || 0;
  };
  // The mount's own numbers: without what Mounted Champion already adds (its "Ridden" effect).
  const had = [...(mount?.effects ?? [])].find(e => e.flags?.[SYS]?.mounted === "Ridden")?.flags?.[SYS]?.rules ?? [];
  const already = key => had.filter(r => r.key === key && /Mounted Champion/.test(r.label ?? "")).reduce((t, r) => t + (Number(r.value) || 0), 0);
  const saves = Object.fromEntries(["fort", "ref", "will"].map(k => [k, Math.max(0, saveOf(rider, k) - (saveOf(mount, k) - already(`save.${k}`)))]));
  return { ac: Math.max(0, acOf(rider) - (acOf(mount) - already("ac"))), saves };
}

/** Where the rider's token sits on its mount's: centred on it. Pure. */
export function seat(mountDoc, riderDoc, grid) {
  const mw = Number(mountDoc.width) || 1, mh = Number(mountDoc.height) || 1, rw = Number(riderDoc.width) || 1, rh = Number(riderDoc.height) || 1;
  return { x: mountDoc.x + ((mw - rw) * grid) / 2, y: mountDoc.y + ((mh - rh) * grid) / 2 };
}

/* -------------------------------------------- */
/*  Mount and dismount                          */
/* -------------------------------------------- */

const EFFECT = { rider: "Mounted", mount: "Ridden" };

/**
 * Put (or take off) the "Mounted"/"Ridden" effect: one at a time per creature (queued), updated in place when it's there,
 * so two changes arriving together never leave two.
 */
const queues = new Map();
function setEffect(actor, name, rules, img) {
  const key = `${actor.uuid}|${name}`;
  const run = (queues.get(key) ?? Promise.resolve()).catch(() => null).then(async () => {
    const old = actor.effects.filter(e => e.flags?.[SYS]?.mounted === name);
    if (!rules.length) { if (old.length) await actor.deleteEmbeddedDocuments("ActiveEffect", old.map(e => e.id)); return; }
    if (old.length > 1) await actor.deleteEmbeddedDocuments("ActiveEffect", old.slice(1).map(e => e.id));
    if (old.length) await old[0].update({ [`flags.${SYS}.rules`]: rules });
    else await actor.createEmbeddedDocuments("ActiveEffect", [{ name, img, flags: { [SYS]: { mounted: name, rules } } }]);
  });
  queues.set(key, run);
  return run;
}

/** Switch a lance's Mounted mode (one-handed from the saddle) on or off. */
async function lances(actor, on) {
  for (const w of actor.items.filter(i => i.type === "weapon" && i.system?.toggle && /^mounted$/i.test(String(i.system?.modeLabel ?? "").trim())))
    if (!!w.system.active !== on) await w.update({ "system.active": on });
}

/** Put the rider on the mount. Both tokens on the same scene; the user must control both. */
export async function mountUp(riderDoc, mountDoc) {
  const rider = riderDoc?.actor, mount = mountDoc?.actor;
  if (!rider || !mount || riderDoc.parent !== mountDoc.parent) return ui.notifications.warn("Select the rider's token and target the mount's, on the same scene.");
  if (!riderDoc.isOwner || !mountDoc.isOwner) return ui.notifications.warn("You need to control both the rider and the mount (or ask the GM).");
  if (riderDoc.flags?.[SYS]?.riding) return ui.notifications.warn(`${rider.name} is already riding.`);
  if (mountDoc.flags?.[SYS]?.riddenBy) return ui.notifications.warn(`${mount.name} already has a rider.`);
  // The Codex: a mount of your own size or one size larger.
  const gap = sizeIdx(mount) - sizeIdx(rider);
  if (gap < 0 || gap > 1) ui.notifications.warn(`The Codex: you ride a mount of your own size or one size larger (${mount.name} is ${mount.system?.details?.size ?? "medium"}). The GM's call.`);
  const grid = riderDoc.parent.grid?.size ?? 100;
  await riderDoc.update({ ...seat(mountDoc, riderDoc, grid), sort: (Number(mountDoc.sort) || 0) + 1, [`flags.${SYS}.riding`]: mountDoc.id }, { arneyanRide: true });
  await mountDoc.update({ [`flags.${SYS}.riddenBy`]: riderDoc.id }, { arneyanRide: true });
  await setEffect(rider, EFFECT.rider, riderRules(rider), "icons/svg/aura.svg");
  await setEffect(mount, EFFECT.mount, mountRules(rider, championGap(rider, mount)), "icons/svg/aura.svg");
  await lances(rider, true);
  return ChatMessage.create({ speaker: ChatMessage.getSpeaker({ actor: rider }), content: `<div class="arn-card"><p><i class="fa-solid fa-horse"></i> ${esc(rider.name)} mounts ${esc(mount.name)} (half your movement). They move together; a controlled mount acts on your turn and can Dash or Disengage.</p></div>` });
}

/** Get off: the rider's token to a free square beside the mount; the effects and the lance's mode come off. */
export async function dismount(riderDoc, { fell = false } = {}) {
  const rider = riderDoc?.actor;
  const scene = riderDoc?.parent;
  const mountDoc = scene?.tokens?.get(riderDoc?.flags?.[SYS]?.riding ?? "");
  const grid = scene?.grid?.size ?? 100;
  const upd = { [`flags.${SYS}.-=riding`]: null };
  if (mountDoc) {
    const taken = scene.tokens.filter(t => !t.hidden && t.id !== riderDoc.id).map(t => ({ x: Math.round(t.x / grid), y: Math.round(t.y / grid), w: Math.max(1, Math.round(t.width)), h: Math.max(1, Math.round(t.height)) }));
    const [spot] = freeSpots(Math.round(mountDoc.x / grid), Math.round(mountDoc.y / grid), Math.max(1, Math.round(mountDoc.width)), Math.max(1, Math.round(mountDoc.height)), Math.max(1, Math.round(riderDoc.width)), Math.max(1, Math.round(riderDoc.height)), taken, 1);
    if (spot) Object.assign(upd, { x: spot.x * grid, y: spot.y * grid });
    // The mount's side: done here when this user may, else by the GM (a GM's horse under a player's character).
    if (mountDoc.isOwner) await clearMount(mountDoc).catch(err => console.warn("Arneyan | dismount", err));
  }
  await riderDoc.update(upd, { arneyanRide: true });
  if (mountDoc && !mountDoc.isOwner && game.users.activeGM) game.socket.emit(SOCKET, { action: "world.clearMount", sceneId: scene.id, tokenId: mountDoc.id });
  if (rider) { await setEffect(rider, EFFECT.rider, [], ""); await lances(rider, false); }
  const dc = 12;
  return ChatMessage.create({ speaker: ChatMessage.getSpeaker({ actor: rider }), content: fell
    ? `<div class="arn-card"><header class="arn-card-title"><i class="fa-solid fa-horse"></i> <span>${esc(rider?.name)} falls</span></header><p>The mount is down: ${esc(rider?.name)} lands Prone in an adjacent space, unless a Reflex save (DC ${dc}) lands them on their feet.</p>
      <button type="button" class="arn-save-btn" data-save="ref" data-dc="${dc}" data-source="Falling off"><i class="fa-solid fa-shield-halved"></i> Reflex save DC ${dc}</button>
      <button type="button" class="arn-inline arn-inline-condition" data-condition="prone"><i class="fa-solid fa-circle-exclamation"></i> Failed: Prone (select the rider)</button></div>`
    : `<div class="arn-card"><p><i class="fa-solid fa-horse"></i> ${esc(rider?.name)} dismounts (half your movement).</p></div>` });
}

/** The mount's flag and "Ridden" effect come off. */
async function clearMount(mountDoc) {
  await mountDoc.update({ [`flags.${SYS}.-=riddenBy`]: null }, { arneyanRide: true });
  if (mountDoc.actor) await setEffect(mountDoc.actor, EFFECT.mount, [], "");
}

/** The tool's job: dismount the selected rider, or mount the selected token on the targeted one. */
export async function mountOrDismount() {
  const riderTok = canvas?.tokens?.controlled?.[0];
  if (!riderTok) return ui.notifications.warn("Select the rider's token (and target the mount to mount up).");
  if (riderTok.document.flags?.[SYS]?.riding) return dismount(riderTok.document);
  const mountTok = [...(game.user.targets ?? [])].find(t => t !== riderTok);
  if (!mountTok) return ui.notifications.warn("Target the mount's token.");
  return mountUp(riderTok.document, mountTok.document);
}

/* -------------------------------------------- */
/*  Hooks                                       */
/* -------------------------------------------- */

const isActiveGM = () => !!game.users?.activeGM?.isSelf;

export function registerMounted() {
  Hooks.on("getSceneControlButtons", controls => {
    try {
      const tokens = controls.tokens ?? controls.token ?? Object.values(controls).find(c => c?.name === "tokens");
      if (!tokens?.tools) return;
      tokens.tools.arnMount = { name: "arnMount", title: "Mount up (select the rider, target the mount) or dismount", icon: "fa-solid fa-horse", order: Object.keys(tokens.tools).length + 7,
        button: true, visible: true, onChange: () => mountOrDismount() };
    } catch (err) { console.warn("Arneyan | mount tool", err); }
  });
  // They move together: whichever moves, the other follows (the active GM's client, which may update both).
  Hooks.on("updateToken", (doc, changes, options) => {
    if (!isActiveGM() || options?.arneyanRide || !("x" in changes || "y" in changes)) return;
    const scene = doc.parent;
    const grid = scene?.grid?.size ?? 100;
    const mountId = doc.flags?.[SYS]?.riding, riderId = doc.flags?.[SYS]?.riddenBy;
    if (riderId) {
      const rider = scene.tokens.get(riderId);
      if (rider) rider.update(seat(doc, rider, grid), { arneyanRide: true, animate: true }).catch(() => null);
    } else if (mountId) {
      const mount = scene.tokens.get(mountId);
      if (!mount) return;
      // The rider moved: the mount goes where the rider now sits.
      const mw = Number(mount.width) || 1, mh = Number(mount.height) || 1, rw = Number(doc.width) || 1, rh = Number(doc.height) || 1;
      mount.update({ x: doc.x - ((mw - rw) * grid) / 2, y: doc.y - ((mh - rh) * grid) / 2 }, { arneyanRide: true, animate: true }).catch(() => null);
    }
  });
  // The mount drops or falls Prone: the rider falls off.
  const fall = actor => {
    for (const scene of game.scenes ?? []) for (const t of scene.tokens) {
      if (t.actor !== actor || !t.flags?.[SYS]?.riddenBy) continue;
      const rider = scene.tokens.get(t.flags[SYS].riddenBy);
      if (rider) dismount(rider, { fell: true }).catch(err => console.warn("Arneyan | fall", err));
    }
  };
  // A rider's AC or saves change (its own data, armour, a Shield spell): Mounted Champion's numbers on the mount follow.
  const refresh = actor => {
    if (!isActiveGM() || actor?.type !== "character" || !feature(actor, "Mounted Champion")) return;
    for (const scene of game.scenes ?? []) for (const t of scene.tokens) {
      if (t.actor !== actor || !t.flags?.[SYS]?.riding) continue;
      const m = scene.tokens.get(t.flags[SYS].riding)?.actor;
      if (!m) continue;
      const want = mountRules(actor, championGap(actor, m));
      const have = m.effects?.find(e => e.flags?.[SYS]?.mounted === EFFECT.mount)?.flags?.[SYS]?.rules ?? [];
      if (JSON.stringify(want) !== JSON.stringify(have)) setEffect(m, EFFECT.mount, want, "icons/svg/aura.svg").catch(() => null);
    }
  };
  Hooks.on("updateActor", (actor, changes) => {
    if (!isActiveGM()) return;
    const hp = foundry.utils.getProperty(changes, "system.attributes.hp.value");
    if (hp !== undefined && Number(hp) <= 0) fall(actor);
    refresh(actor);
  });
  for (const hook of ["createItem", "updateItem", "deleteItem"]) Hooks.on(hook, item => refresh(item?.parent));
  for (const hook of ["updateActiveEffect", "deleteActiveEffect"]) Hooks.on(hook, effect => { if (!effect.flags?.[SYS]?.mounted) refresh(effect?.parent); });
  // The mount falls Prone or is knocked out ("killed or knocked out": a subdual knockout too): the rider falls.
  Hooks.on("createActiveEffect", effect => {
    if (!isActiveGM()) return;
    const actor = effect.parent;
    if (!(actor instanceof Actor)) return;
    if (effect.statuses?.has?.("prone") || effect.statuses?.has?.("unconscious")) fall(actor);
    if (!effect.flags?.[SYS]?.mounted) refresh(actor);
  });
  // The GM's side of a dismount a player can't do (the mount isn't theirs).
  Hooks.once("ready", () => game.socket.on(SOCKET, async (msg, senderId) => {
    if (!isActiveGM() || msg?.action !== "world.clearMount") return;
    const scene = game.scenes.get(String(msg.sceneId ?? ""));
    const doc = scene?.tokens?.get(String(msg.tokenId ?? ""));
    const by = doc?.flags?.[SYS]?.riddenBy;
    const rider = by ? scene.tokens.get(by) : null;
    const sender = game.users.get(senderId);
    // Only for the rider's owner, and only once the rider is off (its own flag already gone).
    if (!doc || !sender || (rider && (!rider.actor?.testUserPermission?.(sender, "OWNER") || rider.flags?.[SYS]?.riding === doc.id))) return;
    await clearMount(doc).catch(err => console.warn("Arneyan | dismount", err));
  }));
}
