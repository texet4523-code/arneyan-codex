/**
 * Changing shape (Spellcasting in Arneyan): Polymorph, Wild Shape, Shapechange, Animal Shapes and the like give
 * a creature the form's whole stat block from Monsters & Treasure (HP, AC, attacks, saves, movement). It keeps its
 * own mind. When the form drops to 0 HP it returns to its own form with the HP it had when it changed; damage
 * beyond 0 does not carry over. Polymorph Any Object can also turn a creature into an object, helpless.
 *
 * How it works here (0.10.46, Kieran: "I want the original actor to turn into that thing literally, and can be
 * reverted back"): drop a creature onto a sheet (or use the sheet's Change Shape button). The form's stat block is an
 * actor of its own, "Ilsa (Wolf)", in the Transformed folder, and the creature's own token on every scene turns into
 * it where it stands: the same token, now the form's art, size and sheet (its place in the combat tracker stays).
 * Returning to its own form turns the token back, with the creature's own art, size and sheet. The creature's own
 * sheet is never altered, so its HP is what it had when it changed.
 */
import { shownName } from "./names.mjs";
import { costText, costHtml, spentFlags } from "./usecard.mjs";
import { ARNEYAN } from "./config.mjs";
import { unset } from "./compat.mjs";
import { WILD_FORMS } from "./wild-forms.mjs";
import { doubleDice } from "./summons.mjs";

const { DialogV2 } = foundry.applications.api;
const SYS = "arneyan";
const SOCKET = `system.${SYS}`;
const FOLDER = "Transformed";
const esc = s => foundry.utils.escapeHTML(String(s ?? ""));

const MIND = ["int", "wis", "cha"];
export const DEFAULT_OPTIONS = { keepMind: true, keepFeatures: false, keepSpells: false, keepEffects: true };

/* -------------------------------------------- */
/*  Building the changed creature               */
/* -------------------------------------------- */

/** Own effects worth carrying into a form (not concentration, which stays with the caster's own body). */
function carriedEffects(original) {
  return original.effects.contents.filter(e => !e.flags?.[SYS]?.concentration).map(e => e.toObject());
}

const strip = d => { const x = foundry.utils.deepClone(d); delete x._id; delete x.folder; delete x.sort; return x; };
/** Embedded items or effects from two sources, keeping their ids (so nothing treats them as newly dropped) unless they clash. */
function merged(...lists) {
  const seen = new Set();
  return lists.flat().map(d => {
    const x = foundry.utils.deepClone(d);
    if (!x._id || seen.has(x._id)) delete x._id;
    else seen.add(x._id);
    return x;
  });
}

/**
 * Actor data for a creature in a new form.
 * @param {Actor} original  The creature changing shape.
 * @param {Actor|null} form A creature to become, or null with `object` set.
 * @param {object} o        keepMind, keepFeatures, keepSpells, keepEffects; object (a key of ARNEYAN.objectForms).
 */
export function formData(original, form, o = {}) {
  const opts = { ...DEFAULT_OPTIONS, ...o };
  const src = original.toObject();
  const proto = src.prototypeToken ?? {};
  const info = { originalUuid: original.uuid, originalName: original.name, formName: "", object: "", options: opts, hpAtChange: original.system.attributes?.hp?.value ?? 0 };

  // An object: the creature's own stat block, helpless, with the object's look.
  if (!form) {
    const obj = ARNEYAN.objectForms[opts.object];
    if (!obj) throw new Error("Unknown object form");
    const data = strip(src);
    info.formName = obj.label;
    info.object = opts.object;
    data.name = `${original.name} (${obj.label})`;
    data.img = obj.img;
    data.prototypeToken = { ...strip(proto), texture: { ...(proto.texture ?? {}), src: obj.img }, width: 1, height: 1, actorLink: true };
    data.items = merged(src.items ?? []);
    data.effects = merged(carriedEffects(original), [{
      name: `Turned into ${obj.label}`, img: obj.img, statuses: ["paralysed"], disabled: false,
      // Foundry v14 shows an icon without a duration only when set to (an embedded effect skips the create hook in counters.mjs).
      ...(globalThis.CONST?.ACTIVE_EFFECT_SHOW_ICON ? { showIcon: CONST.ACTIVE_EFFECT_SHOW_ICON.ALWAYS } : {}),
      description: "Helpless while in this form (Polymorph Any Object).",
      flags: { [SYS]: { rules: [{ key: "speed.mult", value: "0" }, { key: "no.cast", value: "1" }] } }
    }]);
    data.flags = { ...(data.flags ?? {}), [SYS]: { ...(data.flags?.[SYS] ?? {}), transform: info } };
    data.ownership = foundry.utils.deepClone(src.ownership);
    return data;
  }

  // A creature: the form's whole stat block.
  const f = form.toObject();
  const data = strip(f);
  info.formName = form.name;
  info.formUuid = form.uuid;
  data.name = `${original.name} (${form.name})`;
  data.ownership = foundry.utils.deepClone(src.ownership);
  data.prototypeToken = {
    ...strip(f.prototypeToken ?? {}), name: proto.name || original.name, actorLink: true,
    disposition: proto.disposition ?? f.prototypeToken?.disposition ?? 0
  };
  if (opts.keepMind) {
    for (const k of MIND) {
      const v = src.system?.abilities?.[k]?.value;
      if (Number.isFinite(v)) foundry.utils.setProperty(data, `system.abilities.${k}.value`, v);
    }
  }
  const own = types => (src.items ?? []).filter(i => types.includes(i.type));
  const items = [f.items ?? []];
  if (opts.keepFeatures) items.push(own(["ability", "feat"]));
  if (opts.keepSpells) {
    items.push(own(["spell"]).map(s => { const x = foundry.utils.deepClone(s); foundry.utils.setProperty(x, "system.className", ""); return x; }));
    const dc = original.system.spellDC ?? original.system.classDC ?? 0;
    if (data.type === "npc" && dc) foundry.utils.setProperty(data, "system.attributes.spellDC", dc);
  }
  // A Shapeshifter's form (Beast Shape, HB 0.10.108): the form's own attacks have double damage dice; the druid's kept
  // spells and features stay as they are.
  if (opts.wildShape && isShapeshifter(original)) {
    for (const it of items[0]) {
      if (it.system?.damage) it.system.damage = doubleDice(it.system.damage);
      for (const b of it.system?.bonusDamage ?? []) b.formula = doubleDice(b.formula);
    }
  }
  data.items = merged(...items);
  // Wild Shape: up to an hour (its effect ending brings the druid back), and Deepened Shape's temporary HP.
  const wild = opts.wildShape ? [{
    name: "Wild Shape", img: "icons/svg/paw.svg", disabled: false, transfer: false,
    description: "Up to 1 hour, or until you choose to revert. When this ends you return to your own form.",
    flags: { [SYS]: { wildShape: true, endsAt: (game.time?.worldTime ?? 0) + 3600 } }
  }] : [];
  if (opts.tempHp > 0) foundry.utils.setProperty(data, "system.attributes.hp.temp", Math.round(opts.tempHp));
  // Wild Shape (books v0.10.41, K48 B-S4): the form's HP can't exceed the druid's own Max HP (temporary HP kept).
  // A Shapeshifter's forms (Beast Shape, HB 0.10.108) have double the HP and damage dice of their stat blocks, as a
  // Warlock's servants do, and their HP can't exceed twice the druid's Max HP.
  const ownMax = Number(original.system?.attributes?.hp?.effectiveMax ?? original.system?.attributes?.hp?.max) || 0;
  const doubled = !!opts.wildShape && isShapeshifter(original);
  if (doubled) {
    const hp = foundry.utils.getProperty(data, "system.attributes.hp") ?? {};
    for (const k of ["max", "value"]) if (Number.isFinite(Number(hp[k]))) foundry.utils.setProperty(data, `system.attributes.hp.${k}`, 2 * Number(hp[k]));
  }
  const hpCap = (doubled ? 2 : 1) * ownMax;
  if (opts.wildShape && ownMax > 0) {
    const hp = foundry.utils.getProperty(data, "system.attributes.hp") ?? {};
    if (Number(hp.max) > hpCap) foundry.utils.setProperty(data, "system.attributes.hp.max", hpCap);
    if (Number(hp.value) > hpCap) foundry.utils.setProperty(data, "system.attributes.hp.value", hpCap);
  }
  info.doubled = doubled;
  info.wildShape = !!opts.wildShape;
  data.effects = merged(f.effects ?? [], opts.keepEffects ? carriedEffects(original) : [], wild);
  data.flags = { ...(data.flags ?? {}), [SYS]: { ...(data.flags?.[SYS] ?? {}), transform: info } };
  delete data.flags[SYS].autoVision;
  return data;
}

/* -------------------------------------------- */
/*  Doing it (GM)                               */
/* -------------------------------------------- */

/** The Transformed folder, inside Player Characters (party.mjs). */
async function transformFolder() {
  return (await import("./party.mjs")).partySubfolder(FOLDER);
}

/** The tokens that stand for this creature: its own token if it's an unlinked token, else its linked tokens on every scene. */
function tokensOf(actor) {
  if (actor.isToken) return actor.token ? [actor.token] : [];
  return game.scenes.contents.flatMap(s => s.tokens.filter(t => t.actorLink && t.actorId === actor.id));
}

async function swapCombatants(scene, fromId, to) {
  for (const combat of game.combats) {
    for (const c of combat.combatants) {
      if (c.sceneId === scene.id && c.tokenId === fromId) await c.update({ tokenId: to.id, actorId: to.actorId }).catch(err => console.warn("Arneyan | combatant swap", err));
    }
  }
}

/** Has this creature already changed shape (it is a form, or a form of it is out there)? */
export function isChanged(actor) {
  if (!actor) return false;
  if (actor.getFlag(SYS, "transform")) return true;
  if (tokensOf(actor).some(t => t.getFlag(SYS, "changedTo"))) return true;
  return game.actors.some(a => a.getFlag(SYS, "transform")?.originalUuid === actor.uuid);
}

/** What a token looked like and stood for before it changed, to put back on return. */
export function tokenBefore(t) {
  const o = t.toObject();
  return {
    actorId: o.actorId, actorLink: !!o.actorLink, name: o.name, texture: o.texture ?? {}, width: o.width, height: o.height,
    // (Not the detection modes: the system works those out from the creature's senses, on both versions.)
    sight: o.sight ?? {}, ring: o.ring ?? null,
    // An unlinked token's own changes (its HP and so on): Foundry keeps them, but they're put back explicitly too.
    delta: o.actorLink ? null : (o.delta ?? null)
  };
}

/** The token update that turns a token into the form. */
export function tokenToForm(formProto, changedId) {
  const p = formProto ?? {};
  return {
    actorId: changedId, actorLink: true,
    texture: { ...(p.texture ?? {}) }, width: p.width ?? 1, height: p.height ?? 1,
    sight: { ...(p.sight ?? {}) }, ...(p.ring ? { ring: foundry.utils.deepClone(p.ring) } : {})
  };
}

/** The token update that turns it back. */
export function tokenFromForm(before) {
  const b = before ?? {};
  return {
    actorId: b.actorId, actorLink: !!b.actorLink, name: b.name, texture: b.texture ?? {}, width: b.width ?? 1, height: b.height ?? 1,
    sight: b.sight ?? {}, ...(b.ring ? { ring: b.ring } : {}),
    ...(!b.actorLink && b.delta ? { delta: b.delta } : {})
  };
}

async function setCombatantActor(scene, tokenId, actorId) {
  for (const combat of game.combats) {
    for (const c of combat.combatants) {
      if (c.sceneId === scene.id && c.tokenId === tokenId && c.actorId !== actorId) await c.update({ actorId }).catch(err => console.warn("Arneyan | combatant", err));
    }
  }
}

/** Change a creature into a form (or an object). Runs on the GM's client. */
export async function doTransform(original, form, opts = {}) {
  if (!original || original.pack || !["character", "npc"].includes(original.type)) throw new Error("Only a creature in the world can change shape.");
  if (form && !["character", "npc"].includes(form.type)) throw new Error("Only creatures can be a form.");
  if (isChanged(original)) throw new Error(`${original.name} has already changed shape. Return to its own form first.`);
  // Wild Shape's use is spent first, on the creature's own sheet (an unlinked token's own changes are kept from here
  // and put back on return, so a use spent after the change would come back).
  const uses = opts.wildShape ? await spendWildShape(original) : null;
  const tokens = tokensOf(original);
  const data = formData(original, form, opts);
  data.flags[SYS].transform.baseActorId = original.isToken ? original.token?.actorId : original.id;
  // The form's art from the GM's art packs, where the Bestiary has some for it (the picker shows the same).
  if (form) {
    try {
      const { artFor, plainArt } = await import("./art.mjs");
      const a = artFor(form.name);
      if (a && plainArt(data.img)) data.img = a.portrait ?? a.token;
      if (a && plainArt(data.prototypeToken?.texture?.src)) foundry.utils.setProperty(data, "prototypeToken.texture.src", a.token ?? a.portrait);
    } catch (err) { console.warn("Arneyan | form art", err); }
  }
  const folder = await transformFolder();
  data.folder = folder?.id ?? null;
  const changed = await Actor.create(data, { arneyanGrant: true, arneyanTransform: true });
  const proto = changed.prototypeToken?.toObject?.() ?? data.prototypeToken;
  let placed = 0;
  // The creature's own token turns into the form, where it stands.
  for (const t of tokens) {
    const scene = t.parent;
    await t.update({ ...tokenToForm(proto, changed.id), [`flags.${SYS}.shapeBefore`]: tokenBefore(t) }, { arneyanTransform: true, animate: false });
    await setCombatantActor(scene, t.id, changed.id);
    placed++;
  }
  const what = form ? `a ${esc(form.name)}` : esc(ARNEYAN.objectForms[opts.object].label);
  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor: original }),
    content: `<div class="arn-card"><header class="arn-card-title"><img src="${esc(changed.img)}" alt=""> <span>${esc(original.name)} changes shape</span></header>${opts.wildShape ? costHtml(uses ? costText(uses.before, 1) : "No cost") : ""}<p>${esc(original.name)} becomes ${what}${opts.wildShape ? " (Wild Shape, up to 1 hour)" : ""}.${form ? " It takes the form's stat block and keeps its own mind." : " It is helpless while it stays that way."}${opts.tempHp > 0 ? ` ${Math.round(opts.tempHp)} temporary HP (Deepened Shape).` : ""}</p></div>`,
    // Undo (a character's own sheet only; an unlinked token's uuid finds the form while it lasts): its own form, and the use.
    flags: opts.wildShape ? { [SYS]: { wildShape: true, ...(uses && !original.isToken ? spentFlags({ entries: [{ t: "form", uuid: changed.uuid }, { t: "uses", uuid: uses.uuid, n: 1, label: "uses" }] }) : {}) } } : {}
  });
  return { actor: changed, placed };
}

/** Bring a changed creature back to its own form. Runs on the GM's client. */
export async function doRevert(changed, { dropped = false } = {}) {
  const info = changed.getFlag(SYS, "transform");
  if (!info) return;
  // (An unlinked token's creature: while its token is the form, its uuid finds the form, so that doesn't count.)
  let original = await fromUuid(info.originalUuid).catch(() => null);
  if (original?.id === changed.id) original = null;
  const base = game.actors.get(info.baseActorId);
  const belongs = t => original?.isToken ? t.id === original.token?.id : (t.actorLink && t.actorId === info.baseActorId);
  const stuck = [];
  for (const scene of game.scenes) {
    // The creature's own tokens, now the form: turned back where they stand.
    const turned = scene.tokens.filter(t => t.actorId === changed.id && t.getFlag(SYS, "shapeBefore"));
    for (const t of turned) {
      const before = t.getFlag(SYS, "shapeBefore");
      // The token's own creature first, then (unlinked) its own changes: v14 drops an update that relinks a token
      // and sets its changes at once, which left the token on the form and the creature lost (0.10.92).
      const { delta, ...back } = tokenFromForm(before);
      const withDelta = !!delta && !back.actorLink;
      await t.update({ ...back, ...(withDelta ? {} : unset(`flags.${SYS}.shapeBefore`)) }, { arneyanRevert: true, animate: false });
      if (withDelta && t.actorId === before.actorId) {
        try {
          await t.update({ delta, ...unset(`flags.${SYS}.shapeBefore`) }, { arneyanRevert: true, animate: false });
        } catch (err) {
          console.warn("Arneyan | change shape (token changes)", err);
          ui.notifications?.warn(`${before.name ?? info.originalName}: back in its own form, but its token's own changes (HP, uses) may need checking.`);
          await t.update(unset(`flags.${SYS}.shapeBefore`), { arneyanRevert: true }).catch(() => null);
        }
      }
      if (t.actorId !== before.actorId) {
        stuck.push(t);
        continue;
      }
      await setCombatantActor(scene, t.id, before.actorId);
    }
    // Before 0.10.46 the creature's token waited hidden while a separate form token stood in for it.
    const forms = scene.tokens.filter(t => t.actorId === changed.id && !t.getFlag(SYS, "shapeBefore"));
    const origs = scene.tokens.filter(t => {
      const to = t.getFlag(SYS, "changedTo");
      return to && (forms.some(f => f.id === to) || (!scene.tokens.has(to) && belongs(t)));
    });
    const used = new Set();
    for (const orig of origs) {
      const f = forms.find(x => x.id === orig.getFlag(SYS, "changedTo"));
      if (f) used.add(f.id);
      if (f) await orig.update({ x: f.x, y: f.y, elevation: f.elevation }, { animate: false, arneyanRevert: true });
      await orig.update({ hidden: !!orig.getFlag(SYS, "wasHidden"), locked: !!orig.getFlag(SYS, "wasLocked"), [`flags.${SYS}.wasHidden`]: null, [`flags.${SYS}.wasLocked`]: null, [`flags.${SYS}.changedTo`]: null }, { arneyanRevert: true });
      if (f) await swapCombatants(scene, f.id, orig);
    }
    // A form token placed by hand (dragged out of the Transformed folder): the creature comes back where it stood,
    // unless it's already on this scene (its own token, just turned back) or was a placed monster (its token is its own).
    const unlinked = /\.Token\./.test(String(info.originalUuid ?? ""));
    const here = turned.length > 0 || used.size > 0 || scene.tokens.some(t => t.actorLink && t.actorId === info.baseActorId);
    for (const f of forms.filter(x => !used.has(x.id))) {
      const who = original && !original.isToken ? original : base;
      if (!who || unlinked || here) continue;
      const doc = await who.getTokenDocument({ x: f.x, y: f.y, elevation: f.elevation, hidden: f.hidden }, { parent: scene });
      const [made] = await scene.createEmbeddedDocuments("Token", [doc.toObject()]);
      await swapCombatants(scene, f.id, made);
    }
    if (forms.length) await scene.deleteEmbeddedDocuments("Token", forms.map(t => t.id));
  }
  // A token that wouldn't turn back keeps the form (and the form its actor), rather than pointing at nothing.
  if (stuck.length) {
    ui.notifications?.error(`${info.originalName} couldn't return to its own form: its token didn't change back. The form stays for now.`);
    console.warn("Arneyan | change shape: tokens that didn't turn back", stuck.map(t => t.uuid));
    return null;
  }
  // An object keeps the creature's own stats, so what happened to them stays.
  const back = await fromUuid(info.originalUuid).catch(() => null) ?? original;
  if (info.object && back) {
    const hp = changed.system.attributes?.hp ?? {};
    const before = back.system.attributes?.hp?.value ?? 0;
    await back.update({ "system.attributes.hp.value": hp.value ?? before, "system.attributes.hp.temp": hp.temp ?? 0 });
  }
  await ChatMessage.create({
    speaker: back ? ChatMessage.getSpeaker({ actor: back }) : ChatMessage.getSpeaker(),
    content: `<div class="arn-card"><header class="arn-card-title"><img src="${esc(back?.img ?? changed.img)}" alt=""> <span>${esc(back ? shownName(back) : info.originalName)} returns</span></header><p>${esc(back ? shownName(back) : info.originalName)} returns to its own form${dropped && !info.object ? ` as the ${esc(info.formName)} form drops` : ""}${back ? `, with ${back.system.attributes?.hp?.value ?? "?"} HP` : ""}.</p></div>`
  });
  await changed.delete({ arneyanForce: true, arneyanGrant: true });
  return back;
}

/* -------------------------------------------- */
/*  Asking for it (anyone)                      */
/* -------------------------------------------- */

const gm = () => game.users.activeGM;

/** Change shape, asking the GM's client to do it when you aren't the GM. */
export async function transformInto(original, form, opts = {}) {
  if (!original?.isOwner) return ui.notifications.warn(`You don't control ${original?.name ?? "that creature"}.`);
  if (form && !["character", "npc"].includes(form.type)) return ui.notifications.warn("Only creatures can be a form.");
  if (original.pack || !["character", "npc"].includes(original.type)) return ui.notifications.warn("Only a creature in the world can change shape.");
  if (isChanged(original)) return ui.notifications.warn(`${original.name} has already changed shape. Return to its own form first.`);
  if (game.user.isGM) {
    try {
      const { actor } = await doTransform(original, form, opts);
      original.sheet?.close();
      actor.sheet?.render(true);
    } catch (err) { ui.notifications.error(err.message); }
    return;
  }
  if (!gm()) return ui.notifications.warn("Changing shape needs the GM to be online.");
  game.socket.emit(SOCKET, { action: "transform", originalUuid: original.uuid, formUuid: form?.uuid ?? null, opts: { ...opts } });
  original.sheet?.close();
  ui.notifications.info(`${original.name} changes shape...`);
}

/** Return to own form, asking the GM's client when you aren't the GM. */
const reverting = new Set();
export async function revertTransform(changed, { dropped = false } = {}) {
  if (!changed?.getFlag(SYS, "transform") || reverting.has(changed.uuid)) return;
  if (game.user.isGM && gm()?.isSelf) {
    reverting.add(changed.uuid);
    try {
      const original = await doRevert(changed, { dropped });
      original?.sheet?.render(true);
    } finally { reverting.delete(changed.uuid); }
    return;
  }
  if (!changed.isOwner) return;
  if (!gm()) return ui.notifications.warn("Returning to your own form needs the GM to be online.");
  reverting.add(changed.uuid);
  setTimeout(() => reverting.delete(changed.uuid), 3000);
  game.socket.emit(SOCKET, { action: "revert", actorUuid: changed.uuid, dropped: !!dropped });
}

async function onSocket(msg, senderId) {
  if (!gm()?.isSelf || !msg || typeof msg !== "object") return;
  const sender = game.users.get(senderId);
  if (!sender) return;
  try {
    if (msg.action === "transform") {
      const original = await fromUuid(String(msg.originalUuid)).catch(() => null);
      if (!(original instanceof Actor) || original.pack || !original.testUserPermission(sender, "OWNER")) return;
      const o = msg.opts ?? {};
      let form = null;
      let wild = null;
      if (msg.formUuid) {
        form = await fromUuid(String(msg.formUuid)).catch(() => null);
        if (!(form instanceof Actor) || !["character", "npc"].includes(form.type)) return;
        // Wild Shape: a beast from the Bestiary within the druid's own cap (the player may not see the Bestiary itself).
        if (o.wildShape) {
          wild = wildShapeFor(original);
          if (!wild || form.pack !== `${SYS}.monsters` || !isWildForm(form, { beastLike: wild.shapeshifter }) || levelOf(form) > wild.cap) return;
          const u = wild.item.system?.uses;
          if (u?.max > 0 && u.value <= 0) return;
        } else {
          const canSee = form.pack ? game.packs.get(form.pack)?.testUserPermission(sender, "OBSERVER") : form.testUserPermission(sender, "OBSERVER");
          if (!canSee) return;
        }
      }
      const opts = { keepMind: !!o.keepMind, keepFeatures: !!o.keepFeatures, keepSpells: !!o.keepSpells && (!wild || wild.casting > 0), keepEffects: !!o.keepEffects,
        wildShape: !!wild, tempHp: wild?.tempHp ?? 0 };
      if (!form) {
        if (!Object.hasOwn(ARNEYAN.objectForms, String(o.object))) return;
        opts.object = o.object;
      }
      await doTransform(original, form, opts);
    } else if (msg.action === "revert") {
      const changed = await fromUuid(String(msg.actorUuid)).catch(() => null);
      if (!(changed instanceof Actor) || !changed.getFlag(SYS, "transform") || !changed.testUserPermission(sender, "OWNER")) return;
      await revertTransform(changed, { dropped: !!msg.dropped });
    }
  } catch (err) {
    console.warn("Arneyan | change shape", err);
  }
}

/* -------------------------------------------- */
/*  The dialog                                  */
/* -------------------------------------------- */

const box = (name, label, checked, hint) =>
  `<label class="arn-check" ${hint ? `data-tooltip="${esc(hint)}"` : ""}><input type="checkbox" name="${name}" ${checked ? "checked" : ""}> ${label}</label>`;

function optionsHtml(d = DEFAULT_OPTIONS, { spellsLocked = "" } = {}) {
  return `<fieldset class="arn-shape-opts"><legend>The creature keeps</legend>
    ${box("keepMind", "Its own mind (Intelligence, Wisdom, Charisma)", d.keepMind, "Every way of changing shape keeps the creature's own mind.")}
    ${box("keepEffects", "Its conditions and effects", d.keepEffects)}
    ${box("keepFeatures", "Its class abilities and feats", d.keepFeatures, "For Wild Shape: Wisdom-based abilities and the like. Tick it and delete what doesn't apply.")}
    ${spellsLocked ? `<label class="arn-check" data-tooltip="${esc(spellsLocked)}"><input type="checkbox" name="keepSpells" disabled> Its spells <span class="arn-muted">(${esc(spellsLocked)})</span></label>`
      : box("keepSpells", "Its spells", d.keepSpells, "Only where the form can still cast, such as Wild Shape Casting. Polymorph and Shapechange can't.")}
  </fieldset>`;
}

function readOptions(form) {
  const el = name => form?.elements?.[name];
  return { keepMind: !!el("keepMind")?.checked, keepEffects: !!el("keepEffects")?.checked, keepFeatures: !!el("keepFeatures")?.checked, keepSpells: !!el("keepSpells")?.checked };
}

/** Dropped a creature on a sheet: confirm, with what to keep. */
export async function promptTransform(original, form) {
  if (form.id === original.id && !form.pack) return;
  if (original.getFlag(SYS, "transform")) return ui.notifications.warn(`${original.name} has already changed shape. Return to its own form first.`);
  const lvl = form.system?.details?.levelText || form.system?.level;
  const content = `<div class="arn-shape-dialog">
    <p class="arn-shape-head"><img src="${esc(form.img)}" alt=""> <span><strong>${esc(original.name)}</strong> becomes <strong>${esc(form.name)}</strong>${lvl !== undefined ? ` (Level ${esc(lvl)})` : ""}.</span></p>
    <p class="arn-muted">It takes the form's whole stat block: HP, AC, attacks, saves and movement. At 0 HP it returns to its own form with the HP it had when it changed.</p>
    ${optionsHtml()}</div>`;
  const opts = await DialogV2.wait({
    window: { title: "Change Shape", icon: "fa-solid fa-paw" }, classes: ["arneyan", "arn-shape-app"], position: { width: 460 }, content,
    buttons: [
      { action: "go", label: "Change shape", icon: "fa-solid fa-paw", default: true, callback: (ev, button) => readOptions(button.form) },
      { action: "cancel", label: "Cancel" }
    ],
    rejectClose: false
  });
  if (opts && typeof opts === "object") return transformInto(original, form, opts);
}

/** The sheet's Change Shape button: harmless creatures and objects, or drag a creature on. */
export async function chooseForm(original) {
  if (original.getFlag(SYS, "transform")) return revertTransform(original);
  const pack = game.packs.get(`${SYS}.monsters`);
  const index = pack?.visible ? await pack.getIndex() : null;
  const critters = ARNEYAN.harmlessForms.map(n => index?.find(e => e.name === n)).filter(Boolean);
  const tile = (attrs, img, label) => `<button type="button" class="arn-shape-tile" ${attrs}><img src="${esc(img)}" alt=""><span>${esc(label)}</span></button>`;
  const content = `<div class="arn-shape-dialog">
    <p class="arn-muted">To take a creature's form, drag it from the Actors sidebar, a compendium or the Bestiary onto ${esc(original.name)}'s sheet${pack?.visible ? ", or pick one from the whole Bestiary" : ""}.</p>
    ${pack?.visible ? `<button type="button" class="arn-shape-all"><i class="fa-solid fa-dragon"></i> Every creature in the Bestiary</button>` : ""}
    ${critters.length ? `<h4>A harmless creature</h4><div class="arn-shape-grid">${critters.map(c => tile(`data-uuid="${c.uuid}"`, c.img, c.name)).join("")}</div>` : ""}
    <h4>An object <span class="arn-muted">(helpless; keeps its own stats)</span></h4>
    <div class="arn-shape-grid">${Object.entries(ARNEYAN.objectForms).map(([k, o]) => tile(`data-object="${k}"`, o.img, o.label.replace(/^an? /, ""))).join("")}</div>
    ${optionsHtml()}</div>`;
  let picked = null;
  const opts = await DialogV2.wait({
    window: { title: `Change Shape: ${original.name}`, icon: "fa-solid fa-paw" }, classes: ["arneyan", "arn-shape-app"], position: { width: 560 }, content,
    buttons: [{ action: "cancel", label: "Cancel" }],
    rejectClose: false,
    render: (event, dialog) => {
      const root = dialog?.element ?? (dialog instanceof HTMLElement ? dialog : event?.target?.element);
      const form = root?.matches?.("form") ? root : root?.querySelector("form");
      root?.querySelector(".arn-shape-all:not([data-bound])")?.addEventListener("click", ev => {
        ev.currentTarget.dataset.bound = "1";
        picked = { all: true, opts: readOptions(form) };
        dialog.close();
      });
      root?.querySelectorAll(".arn-shape-tile:not([data-bound])").forEach(btn => {
        btn.dataset.bound = "1";
        btn.addEventListener("click", () => {
          picked = { uuid: btn.dataset.uuid ?? null, object: btn.dataset.object ?? null, opts: readOptions(form) };
          dialog.close();
        });
      });
    }
  });
  if (!picked) return opts;
  if (picked.all) {
    const entries = await bestiaryForms();
    if (!entries.length) return ui.notifications.warn("The Bestiary has no creatures you can see.");
    const choice = await pickForm({ title: `Change Shape: ${original.name}`, entries, defaults: picked.opts, typeFilter: true,
      note: "Every creature in the Bestiary, at any Level: which you can become is the spell's (and the GM's) call." });
    if (!choice) return;
    const f = await fromUuid(choice.uuid);
    return f ? transformInto(original, f, choice.opts) : undefined;
  }
  if (picked.object) return transformInto(original, null, { ...picked.opts, object: picked.object });
  const form = await fromUuid(picked.uuid);
  if (form) return transformInto(original, form, picked.opts);
}

/** Wild Shape Casting (HB v0.10.86): the Shapeshifter kit's, from 5th: cantrips and prepared spells of 1st and 2nd
 * level, 4th from 9th (Primal Strikes). Any other Druid casts nothing in Wild Shape. */
const WILD_CASTING_LEVEL = 5;
/** The highest spell level a Shapeshifter casts in Wild Shape at this Druid level (0: none). Pure. */
export const wildCastingMax = (druidLevel, shapeshifter) => (!shapeshifter || druidLevel < WILD_CASTING_LEVEL ? 0 : druidLevel >= 9 ? 4 : 2);

/* -------------------------------------------- */
/*  Wild Shape: pick a beast                    */
/* -------------------------------------------- */

/**
 * Beast-like monsters (not "beast" by type) a druid can become: animal-minded and not magical (Wild Shape: "a wolf,
 * giant spider or dire badger are all fair game, but intelligent or magical creatures are not"; GM's call). Never a
 * solo (0.10.49, M3: the Roc and the Purple Worm are off the list; 0.10.50, B1/R-F1: the Remorhaz, a solo from books v0.10.8).
 */
// HB v0.10.76: the Carrion Crawler and the Hydra left the book's list. HB v0.10.86: the list is the Shapeshifter kit's
// Beast Shape only, and adds the Wyvern, Grey Render, Gorgon, Umber Hulk, Behir and Chimera.
export const BEAST_LIKE = ["Owlbear", "Death Dog", "Hippogriff", "Griffon", "Ankheg", "Bulette", "Grick", "Grick Alpha",
  "Hook Horror", "Young Remorhaz", "Piercer", "Rust Monster", "Wyvern", "Grey Render", "Gorgon", "Umber Hulk", "Behir", "Chimera"];

const typeOf = e => String(foundry.utils.getProperty(e, "system.details.type") ?? "").toLowerCase();
const levelOf = e => Number(foundry.utils.getProperty(e, "system.level")) || 0;
const levelLabel = e => foundry.utils.getProperty(e, "system.details.levelText") || String(levelOf(e));

/** A beast, or (a Shapeshifter's Beast Shape, `beastLike`) a beast-like monster on the list; never a swarm or a
 * creature marked Solo (HB v0.10.76). */
export const isWildForm = (e, { beastLike = true } = {}) => !foundry.utils.getProperty(e ?? {}, "system.details.isSolo") && !/swarm/.test(typeOf(e)) && (typeOf(e).startsWith("beast") || (beastLike && BEAST_LIKE.includes(e?.name)));

/** The highest Level a druid can take: two-thirds of the Druid level, rounded down, at least 1, at most 10 (HB v0.10.86);
 * a Shapeshifter (Beast Shape) has no Level 10 cap. The second argument is the Shapeshifter flag. */
export const wildShapeCap = (druidLevel, shapeshifter = false) => {
  const cap = Math.max(1, Math.floor(2 * druidLevel / 3));
  return shapeshifter ? cap : Math.min(10, cap);
};

/** Is this druid a Shapeshifter (the kit, or its Beast Shape on the sheet)? */
export const isShapeshifter = actor => (actor?.items ?? []).some(i => (i.type === "kit" && /^Shapeshifter\b/.test(i.name)) || (i.type === "ability" && i.name === "Beast Shape"));

/** The Druid level a form of this Level first opens at: the lowest level whose two-thirds reaches it. */
export const druidLevelFor = lvl => lvl <= 1 ? 1 : Math.ceil(3 * lvl / 2);

/** A creature's Wild Shape: its Druid level, cap and Deepened Shape's temporary HP (null without the feature). */
export function wildShapeFor(actor) {
  const item = actor?.items?.find?.(i => i.name === "Wild Shape");
  if (!item) return null;
  const level = Number(item.featureLevel ?? actor.system?.level) || 1;
  const shapeshifter = isShapeshifter(actor);
  // Changing form within Wild Shape: the Shapeshifter's Primal Strikes (9th), HB v0.10.86.
  const deepened = shapeshifter && (level >= 9 || actor.items.some(i => i.name === "Primal Strikes"));
  return { item, level, shapeshifter, deepened, cap: wildShapeCap(level, shapeshifter), casting: wildCastingMax(level, shapeshifter), tempHp: 0 };
}

/** The Wild Shape forms built into the system (players see these even when the Bestiary is hidden from them). */
export const builtWildForms = () => WILD_FORMS.map(e => ({ ...e, uuid: `Compendium.${SYS}.monsters.Actor.${e.id}` }));

/** A monster's art from the art index (the packs it was scanned from), where it has some. */
async function withArt(entries) {
  try {
    const { artFor } = await import("./art.mjs");
    return entries.map(e => { const a = artFor(e.name); return a ? { ...e, img: a.token || a.portrait || e.img } : e; });
  } catch { return entries; }
}

/** The creatures in the Bestiary (the system's monsters) this user can see, with their Level and type. */
export async function bestiaryForms() {
  const pack = game.packs.get(`${SYS}.monsters`);
  if (!pack?.visible) return [];
  const index = await pack.getIndex({ fields: ["system.details.type", "system.level", "system.details.levelText", "system.details.isSolo"] });
  return withArt(index.filter(e => e.type === "npc").map(e => ({ uuid: e.uuid, name: e.name, img: e.img, level: levelOf(e), levelText: levelLabel(e), type: typeOf(e), solo: !!foundry.utils.getProperty(e, "system.details.isSolo") }))
    .sort((a, b) => a.level - b.level || a.name.localeCompare(b.name)));
}

/**
 * The form picker: a searchable grid of creatures (those above `cap` shown but locked), and what the creature keeps.
 * Returns { uuid, opts } or null.
 */
export async function pickForm({ title, entries, cap = Infinity, lockTip = () => "", defaults = DEFAULT_OPTIONS, note = "", typeFilter = false, spellsLocked = "" }) {
  const types = [...new Set(entries.map(e => e.type.split(" (")[0]).filter(Boolean))].sort();
  const tile = e => {
    const locked = e.level > cap;
    return `<button type="button" class="arn-shape-tile ${locked ? "locked" : ""}" data-uuid="${esc(e.uuid)}" data-name="${esc(e.name.toLowerCase())}" data-type="${esc(e.type.split(" (")[0])}"
      ${locked ? `disabled data-tooltip="${esc(lockTip(e))}"` : `data-tooltip="${esc(`${e.name}: Level ${e.levelText}, ${e.type || "creature"}`)}"`}>
      <img src="${esc(e.img)}" alt="" loading="lazy"><span>${esc(e.name)}</span><small>Level ${esc(e.levelText)}${locked ? ' <i class="fa-solid fa-lock"></i>' : ""}</small></button>`;
  };
  const content = `<div class="arn-shape-dialog arn-shape-picker">
    ${note ? `<p class="arn-muted">${note}</p>` : ""}
    <div class="arn-shape-find"><input type="search" class="arn-shape-search" placeholder="Search by name" autocomplete="off">
      ${typeFilter ? `<select class="arn-shape-type"><option value="">Every type</option>${types.map(t => `<option value="${esc(t)}">${esc(t[0].toUpperCase() + t.slice(1))}</option>`).join("")}</select>` : ""}
      ${Number.isFinite(cap) ? `<label class="arn-check"><input type="checkbox" class="arn-shape-onlyok"> Only the ones I can take</label>` : ""}</div>
    <div class="arn-shape-grid arn-shape-scroll">${entries.map(tile).join("")}</div>
    <p class="arn-muted arn-shape-count"></p>
    ${optionsHtml(defaults, { spellsLocked })}</div>`;
  let picked = null;
  await DialogV2.wait({
    window: { title, icon: "fa-solid fa-paw" }, classes: ["arneyan", "arn-shape-app"], position: { width: 640 }, content,
    buttons: [{ action: "cancel", label: "Cancel" }],
    rejectClose: false,
    render: (event, dialog) => {
      const root = dialog?.element ?? (dialog instanceof HTMLElement ? dialog : event?.target?.element);
      const form = root?.matches?.("form") ? root : root?.querySelector("form");
      if (!root || root.dataset.arnPicker) return;
      root.dataset.arnPicker = "1";
      const tiles = [...root.querySelectorAll(".arn-shape-tile")];
      const count = root.querySelector(".arn-shape-count");
      const filter = () => {
        const q = String(root.querySelector(".arn-shape-search")?.value ?? "").trim().toLowerCase();
        const t = root.querySelector(".arn-shape-type")?.value ?? "";
        const ok = !!root.querySelector(".arn-shape-onlyok")?.checked;
        let n = 0;
        for (const b of tiles) {
          const show = (!q || b.dataset.name.includes(q)) && (!t || b.dataset.type === t) && (!ok || !b.disabled);
          b.hidden = !show;
          if (show) n++;
        }
        if (count) count.textContent = `${n} shown`;
      };
      root.querySelector(".arn-shape-search")?.addEventListener("input", filter);
      root.querySelector(".arn-shape-type")?.addEventListener("change", filter);
      root.querySelector(".arn-shape-onlyok")?.addEventListener("change", filter);
      for (const b of tiles) b.addEventListener("click", () => {
        if (b.disabled) return;
        picked = { uuid: b.dataset.uuid, opts: readOptions(form) };
        dialog.close();
      });
      filter();
      root.querySelector(".arn-shape-search")?.focus();
    }
  });
  return picked;
}

/** Spend a use of Wild Shape: { uuid, before } for the card's cost line and Undo, null with nothing to spend. */
async function spendWildShape(actor) {
  const item = actor?.items?.find?.(i => i.name === "Wild Shape");
  const u = item?.system?.uses;
  if (!(u?.max > 0 && u.value > 0)) return null;
  const before = { value: u.value, max: u.max, label: "uses" };
  await item.update({ "system.uses.value": u.value - 1 });
  return { uuid: item.uuid, before };
}

/** The Wild Shape feature used (its Use button): pick a beast up to your Level cap and become it. */
export async function wildShape(item) {
  const actor = item?.actor;
  if (!actor?.isOwner) return;
  // Already a beast: using it again (or Change Shape) brings the druid back.
  if (actor.getFlag(SYS, "transform")) return revertTransform(actor);
  if (isChanged(actor)) return ui.notifications.warn(`${actor.name} has already changed shape. Return to its own form first.`);
  const uses = item.system.uses ?? {};
  if (uses.max > 0 && uses.value <= 0) return ui.notifications.warn(`${item.name} has no uses left today.`);
  if (!game.user.isGM && !gm()) return ui.notifications.warn("Changing shape needs the GM to be online.");
  const { level, shapeshifter, deepened, cap, casting } = wildShapeFor(actor) ?? { level: 1, cap: 1, casting: 0 };
  // The Bestiary's own index when this user can see it (the GM), else the list built into the system.
  const visible = game.packs.get(`${SYS}.monsters`)?.visible;
  const entries = (visible ? (await bestiaryForms()) : await withArt(builtWildForms())).filter(e => isWildForm({ name: e.name, system: { details: { type: e.type, isSolo: e.solo } } }, { beastLike: shapeshifter }));
  if (!entries.length) return ui.notifications.warn("The Bestiary has no beasts you can see.");
  const choice = await pickForm({
    title: `Wild Shape: ${actor.name}`, entries, cap,
    lockTip: e => `Level ${e.levelText}: needs Druid level ${druidLevelFor(e.level)}`,
    defaults: { ...DEFAULT_OPTIONS, keepSpells: casting > 0 },
    // HB v0.10.86: no spells in Wild Shape, except the Shapeshifter's Wild Shape Casting (5th: up to 2nd level, 4th from 9th).
    spellsLocked: casting > 0 || game.user.isGM ? "" : (shapeshifter ? `from ${WILD_CASTING_LEVEL}th level: Wild Shape Casting` : "a Druid can't cast in Wild Shape (the Shapeshifter kit's Wild Shape Casting can)"),
    note: `${shapeshifter ? "A beast or one of Beast Shape's monsters" : "A beast"} of Level ${cap} or lower (two-thirds of your Druid level, at least 1${shapeshifter ? "" : ", at most 10"}). Higher ones are shown locked. ${uses.max > 0 ? `${uses.value} of ${uses.max} uses left today. ` : ""}${shapeshifter ? "Beast Shape: the form has double its HP and damage dice (HP never above twice your Max HP). " : ""}Up to 1 hour; at 0 HP you return to your own form. Until 5th level a flying form must be Small or smaller.${casting ? ` Wild Shape Casting: cantrips and prepared spells up to ${casting === 4 ? "4th" : "2nd"} level.` : ""}${deepened ? " Primal Strikes: change form as your action without another use, and your natural attacks count as magical." : ""}`
  });
  if (!choice) return;
  const picked = entries.find(e => e.uuid === choice.uuid);
  if (!picked) return;
  if (picked.level > cap) return ui.notifications.warn(`${picked.name} is Level ${picked.levelText}: above your Wild Shape cap of ${cap}.`);
  // A use is spent only once the change has happened (the GM's client spends it for a player).
  const now = item.system.uses ?? {};
  if (now.max > 0 && now.value <= 0) return ui.notifications.warn(`${item.name} has no uses left today.`);
  const opts = { ...choice.opts, wildShape: true, tempHp: 0 };
  if (game.user.isGM) {
    const form = await fromUuid(choice.uuid);
    if (!form) return ui.notifications.warn(`${picked.name} isn't in the Bestiary any more.`);
    await transformInto(actor, form, opts);
    return;
  }
  // A player: the GM's client finds the form and checks it is within the cap.
  if (!gm()) return ui.notifications.warn("Changing shape needs the GM to be online.");
  game.socket.emit(SOCKET, { action: "transform", originalUuid: actor.uuid, formUuid: choice.uuid, opts });
  actor.sheet?.close();
  ui.notifications.info(`${actor.name} changes shape...`);
}

export function registerTransform() {
  // Before 0.10.46: a creature's own token waited hidden and locked while a separate form token moved.
  Hooks.on("preUpdateToken", (tok, changes, options) => {
    if (options?.arneyanRevert || !tok.getFlag?.(SYS, "changedTo") || !tok.parent?.tokens?.has(tok.getFlag(SYS, "changedTo"))) return;
    if ("x" in changes || "y" in changes || "elevation" in changes) {
      if (game.user.id === options?.userId || !options?.userId) ui.notifications?.warn(`${tok.name} has changed shape: move the form instead (its own token comes back where the form stands).`);
      return false;
    }
  });
  Hooks.once("ready", () => game.socket.on(SOCKET, onSocket));
  // The creature's own sheet, open anywhere, drops its "in another form" banner once the form is gone.
  Hooks.on("deleteActor", actor => {
    const info = actor.flags?.[SYS]?.transform;
    if (!info) return;
    for (const app of foundry.applications.instances?.values?.() ?? []) {
      if (app.document?.uuid === info.originalUuid || app.document?.id === info.baseActorId) app.render?.();
    }
  });
  // A form's actor deleted by hand would leave the creature's own token pointing at nothing: return first.
  Hooks.on("preDeleteActor", (actor, options) => {
    if (options?.arneyanForce || !actor.getFlag?.(SYS, "transform")) return;
    ui.notifications?.warn(`${actor.name} is a creature in another form: use Return to own form (its sheet's banner) instead of deleting it.`);
    return false;
  });
  // Wild Shape's hour runs out (its effect ends): the druid returns to its own form.
  Hooks.on("deleteActiveEffect", (effect, options, userId) => {
    if (userId !== game.user.id || !effect.flags?.[SYS]?.wildShape) return;
    const actor = effect.parent;
    if (actor instanceof Actor && actor.getFlag(SYS, "transform")) revertTransform(actor).catch(err => console.warn("Arneyan | wild shape", err));
  });
  // A form at 0 HP (from damage or typed on the sheet) returns to its own form.
  Hooks.on("updateActor", (actor, changes, options, userId) => {
    if (userId !== game.user.id || !actor.getFlag(SYS, "transform")) return;
    if (!foundry.utils.hasProperty(changes, "system.attributes.hp.value") || (actor.system.attributes?.hp?.value ?? 1) > 0) return;
    revertTransform(actor, { dropped: true }).catch(err => console.warn("Arneyan | change shape", err));
  });
}
