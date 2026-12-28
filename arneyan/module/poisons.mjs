/**
 * Poison on a weapon (QoL Batch D; Catalogue, Poisons): a poison that "coats one weapon" (Blade Venom, Deadly
 * Venom) is put on a weapon from its card. It lasts for the next hit or 1 minute (the Assassin's Poisoner's Edge: 3
 * hits, and the save is made with Disadvantage). A hit with the coated weapon shows a button that posts the poison's
 * save, damage and condition for the creature hit, and counts the hit. Lethal Dose (Assassin 7th) adds its own +1d6
 * on the first hit each encounter with a poisoned weapon.
 *
 * Only what's on the weapon is stored: flags.arneyan.poison = { name, img, dc, damage, half, poisoned, hits, edge, until }.
 */

import { costHtml, noteSpend, spendCard, spentFlags, stackCost, startReceipt } from "./usecard.mjs";
import { shownName } from "./names.mjs";
import { publicName } from "./expand.mjs";

const SYS = "arneyan";
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const strip = html => String(html ?? "").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
const features = actor => [...(actor?.items ?? [])].filter(i => ["ability", "feat"].includes(i.type));
const has = (actor, name) => features(actor).some(i => i.name === name);

/**
 * What a poison does on a hit, read from its text (the Catalogue's wording): the Fortitude DC, the damage dice,
 * whether a success halves it, and whether a failure leaves the creature Poisoned. Null when the text doesn't say it
 * coats a weapon. Pure.
 */
export function bladePoison(name, text) {
  const t = strip(text);
  // A poison, not an oil that also coats a weapon (Oil of Elemental Edge): it names poison and has a save or damage.
  if (!/coats? one weapon/i.test(t) || !/poison/i.test(t)) return null;
  const dc = Number(t.match(/\bDC\s*(\d+)/i)?.[1]) || 0;
  const damage = t.match(/(\d+d\d+)\s*poison damage/i)?.[1] ?? "";
  if (!dc && !damage) return null;
  return {
    name: String(name ?? "Poison"), dc, damage,
    half: /success,?\s*half damage/i.test(t),
    poisoned: /\bis Poisoned\b|\band Poisoned\b|\bPoisoned \(/i.test(t)
  };
}

/** Is this item a poison that can coat a weapon? */
export const coatsWeapon = item => item?.type === "equipment" && !!bladePoison(item.name, item.system?.description);

/** The poison still on this weapon (none once its hits are used or its minute is up), or null. */
export function poisonOn(weapon, now = game.time?.worldTime ?? 0) {
  const p = weapon?.flags?.[SYS]?.poison;
  if (!p || !(Number(p.hits) > 0)) return null;
  if (Number.isFinite(Number(p.until)) && now > Number(p.until)) return null;
  return p;
}

/** How long a coat lasts and how many hits, for this creature (Poisoner's Edge: 3 hits, the save with Disadvantage). */
export function coatFor(actor, poison, now = 0) {
  const edge = has(actor, "Poisoner's Edge");
  return { ...poison, hits: edge ? 3 : 1, edge, until: now + 60 };
}

/**
 * Put a poison on a weapon: pick the weapon (Deadly Venom can go in a drink instead: its card is used as before), one
 * dose is used up. Returns the weapon coated, or null.
 */
export async function coatWeapon(item, event) {
  const actor = item.actor;
  const p = bladePoison(item.name, item.system?.description);
  if (!actor || !p) return null;
  if ((item.system.quantity ?? 1) <= 0) return ui.notifications.warn(`${actor.name} has no ${item.name} left.`);
  const weapons = actor.items.filter(i => i.type === "weapon" && !/^(unarmed strike|fist)$/i.test(i._source?.name ?? i.name));
  const drink = /slipped into a drink|drinks?\b/i.test(strip(item.system?.description));
  if (!weapons.length && !drink) return ui.notifications.warn(`${actor.name} has no weapon to coat.`);
  const options = weapons.map(w => `<option value="${w.id}"${w.system.equipped ? " selected" : ""}>${esc(w.name)}${poisonOn(w) ? ` (already coated: ${esc(poisonOn(w).name)})` : ""}</option>`).join("");
  const pick = await foundry.applications.api.DialogV2.wait({
    window: { title: item.name, icon: "fa-solid fa-flask" }, classes: ["arneyan"], position: { width: 380 },
    content: `<p>${esc(strip(item.system.description).slice(0, 240))}</p>${weapons.length ? `<div class="form-group"><label>Weapon</label><select name="weapon">${options}</select></div>` : ""}`,
    buttons: [
      ...(weapons.length ? [{ action: "coat", label: "Coat the weapon", icon: "fa-solid fa-droplet", default: true, callback: (ev, b) => ({ weapon: b.form.elements.weapon?.value }) }] : []),
      ...(drink ? [{ action: "drink", label: "Use it another way", icon: "fa-solid fa-wine-glass", callback: () => ({ drink: true }) }] : []),
      { action: "cancel", label: "Cancel" }
    ],
    rejectClose: false
  }).catch(() => null);
  if (!pick || pick === "cancel") return null;
  if (pick.drink) { const { consume } = await import("./gear.mjs"); return consume(item); }
  const weapon = actor.items.get(pick.weapon);
  if (!weapon) return null;
  const receipt = startReceipt(item), was = weapon.flags?.[SYS]?.poison ?? null;
  const coat = coatFor(actor, { ...p, name: item.system.identified === false ? publicName(item) : p.name, img: item.img }, game.time?.worldTime ?? 0);
  await weapon.setFlag(SYS, "poison", coat);
  const left = (item.system.quantity ?? 1) - 1;
  noteSpend(item, { t: "flag", uuid: weapon.uuid, key: "poison", was, now: coat, must: true });
  noteSpend(item, { t: "qty", uuid: actor.uuid, item: item.toObject(), n: 1, label: publicName(item) });
  if (left > 0) await item.update({ "system.quantity": left }); else await item.delete();
  await spendCard(item, { title: `${publicName(item)} on ${publicName(weapon)}`, cost: stackCost(publicName(item), left), receipt,
    html: `<p>${esc(actor.name)} coats ${esc(publicName(weapon))}. It lasts for the next ${coat.hits === 1 ? "hit" : `${coat.hits} hits`} or 1 minute.${coat.edge ? " Poisoner's Edge: the target saves with Disadvantage." : ""}</p>`
  });
  return weapon;
}

/** The card for a poisoned hit: the save (with Disadvantage under Poisoner's Edge), the damage and the condition. */
export function poisonCardHtml(p, target = null) {
  const dis = p.edge ? ` data-dis="Poisoner's Edge"` : "";
  const save = p.dc ? `<button type="button" class="arn-save-btn" data-save="fort" data-dc="${p.dc}" data-source="${esc(p.name)}"${dis}${target ? ` data-actor-uuid="${esc(target.uuid)}"` : ""}><i class="fa-solid fa-shield-halved"></i> Fortitude save DC ${p.dc}${p.edge ? " (Disadvantage)" : ""}</button>` : "";
  const dmg = p.damage ? `<button type="button" class="arn-env-damage" data-formula="${esc(p.damage)}" data-type="poison" data-label="${esc(p.name)}"><i class="fa-solid fa-skull-crossbones"></i> ${esc(p.damage)} poison damage</button>` : "";
  const what = [p.damage ? `${p.damage} poison damage${p.half ? " (half on a success)" : " on a failure"}` : "", p.poisoned ? "Poisoned on a failure (1d6 a turn until it saves at the end of its turn)" : ""].filter(Boolean).join("; ");
  const cond = p.poisoned ? ` @Condition[poisoned|1]{Poisoned}` : "";
  return `<p>${esc(what || "The poison's effect")}.${cond}</p><div class="arn-card-buttons">${save}${dmg}</div>`;
}

/**
 * Post the poison's card for a hit (`coat`: the poison as it was when the attack was made) and count the hit on the
 * weapon, if the same coat is still there (the last one takes it off).
 */
export async function poisonHit(actor, weapon, target, coat = null) {
  const now = poisonOn(weapon);
  const p = coat ?? now;
  if (!p) { ui.notifications.warn(`${weapon?.name ?? "The weapon"} isn't coated any more.`); return false; }
  // The same coat (its name and when it was put on), with a hit left: a used-up or expired coat posts nothing.
  const same = !!now && now.name === p.name && Number(now.until) === Number(p.until);
  if (!same) { ui.notifications.warn(`The ${p.name} on ${weapon?.name ?? "the weapon"} is used up or gone.`); return false; }
  const left = Number(now.hits) - 1;
  const entry = { t: "flag", uuid: weapon.uuid, key: "poison", was: now, now: left > 0 ? { ...now, hits: left } : null };
  if (weapon.isOwner) {
    if (left > 0) await weapon.setFlag(SYS, "poison", { ...now, hits: left });
    else await weapon.unsetFlag(SYS, "poison");
  }
  const html = await foundry.applications.ux.TextEditor.implementation.enrichHTML(poisonCardHtml(p, target));
  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor }),
    content: `<div class="arn-card"><header class="arn-card-title"><img src="${esc(p.img || weapon.img)}" alt=""> <span>${esc(p.name)}${target ? ` on ${esc(shownName(target))}` : ""}</span></header>
      ${costHtml(`Cost: 1 hit of the poison (${left > 0 ? `${left} left on ${publicName(weapon)}` : "used up"})`)}${html}</div>`,
    flags: { [SYS]: spentFlags({ entries: weapon.isOwner ? [entry] : [] }) }
  });
  return true;
}

/**
 * Lethal Dose (7th): the first hit each encounter with a poisoned weapon also deals +1d6 poison damage; a Fortitude save
 * against the Class Save DC negates it. Used: remembered for this fight (or until the next one, outside a fight).
 */
export function lethalDoseFree(actor) {
  if (!has(actor, "Lethal Dose")) return false;
  const fight = game.combat?.started ? game.combat.id : "none";
  return actor.getFlag?.(SYS, "lethalDose") !== fight;
}

export async function lethalDose(actor, target) {
  const fight = game.combat?.started ? game.combat.id : "none";
  const was = actor.getFlag?.(SYS, "lethalDose") ?? null;
  if (actor.isOwner) await actor.setFlag(SYS, "lethalDose", fight).catch(() => null);
  const dc = actor.system?.classDC || "";
  const item = features(actor).find(i => i.name === "Lethal Dose");
  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor }),
    content: `<div class="arn-card"><header class="arn-card-title"><img src="${esc(item?.img ?? "")}" alt=""> <span>Lethal Dose${target ? ` on ${esc(shownName(target))}` : ""}</span></header>${item?.levelLabel ? `<div class="arn-card-meta">${esc(item.levelLabel)}</div>` : ""}${costHtml("Cost: once per encounter")}
      <p>The first hit this encounter with a poisoned weapon: +1d6 poison damage. A Fortitude save against the Class Save DC negates it.</p>
      <div class="arn-card-buttons"><button type="button" class="arn-save-btn" data-save="fort" data-dc="${dc}" data-source="Lethal Dose"${target ? ` data-actor-uuid="${esc(target.uuid)}"` : ""}><i class="fa-solid fa-shield-halved"></i> Fortitude save${dc ? ` DC ${dc}` : ""}</button>
      <button type="button" class="arn-env-damage" data-formula="1d6" data-type="poison" data-label="Lethal Dose"><i class="fa-solid fa-skull-crossbones"></i> 1d6 poison damage (on a failure)</button></div></div>`,
    flags: { [SYS]: spentFlags({ entries: actor.isOwner ? [{ t: "flag", uuid: actor.uuid, key: "lethalDose", was, now: fight }] : [] }) }
  });
  return true;
}
