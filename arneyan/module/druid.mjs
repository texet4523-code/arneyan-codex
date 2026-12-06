/**
 * Druid features at the table (QoL Batch D).
 *   Turn of Seasons (6th): each dawn a card asks the Druid's player for the day's season; the pick is the feature's
 *     option, so its rules (Spring's healing, Summer's damage, the reminders) apply until the next pick.
 *   Living Bark (7th): casting a spell of 3rd level or higher puts Living Bark on the Druid (Resistance 5 to
 *     bludgeoning, piercing and slashing until the start of its next turn).
 */

const SYS = "arneyan";
const DAY = 86400;
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const features = actor => [...(actor?.items ?? [])].filter(i => ["ability", "feat"].includes(i.type));
const feature = (actor, name) => features(actor).find(i => i.name === name) ?? null;
export const SEASONS = ["Spring", "Summer", "Autumn", "Winter"];

/** How many dawns fall in (from, to] game seconds, with dawn at this minute of the day. Pure. */
export function dawnsBetween(from, to, dawnMinute = 360) {
  const d = (Number(dawnMinute) || 0) * 60;
  const day = t => Math.floor((Number(t) - d) / DAY);
  return Math.max(0, day(to) - day(from));
}

/** The card offering the four seasons to a Druid (whispered to its owners). */
export function seasonCardHtml(actor, item) {
  const now = (item?.system?.optionChoice?.value ?? [])[0] ?? "";
  const buttons = SEASONS.map(s => `<button type="button" class="arn-season" data-actor-uuid="${esc(actor.uuid)}" data-item-id="${esc(item.id)}" data-season="${s}"${s === now ? ' data-current="1"' : ""}><i class="fa-solid fa-${{ Spring: "seedling", Summer: "sun", Autumn: "leaf", Winter: "snowflake" }[s]}"></i> ${s}</button>`).join("");
  return `<div class="arn-card"><header class="arn-card-title"><img src="${esc(item.img)}" alt=""> <span>Turn of Seasons: ${esc(actor.name)}</span></header>
    <p>Dawn: choose today's season. It lasts until the next dawn.${now ? ` Yesterday's was ${esc(now)}.` : ""}</p><div class="arn-card-buttons">${buttons}</div></div>`;
}

/** Post the choice for one Druid (from the feature's use, or at dawn). */
export async function chooseSeason(actor) {
  const item = feature(actor, "Turn of Seasons");
  if (!item) return null;
  const whisper = game.users.filter(u => u.active && (u.isGM || actor.testUserPermission?.(u, "OWNER"))).map(u => u.id);
  return ChatMessage.create({ speaker: ChatMessage.getSpeaker({ actor }), whisper, content: seasonCardHtml(actor, item) });
}

/** Set the season (the feature's option). */
export async function setSeason(actor, itemId, season) {
  const item = actor?.items?.get(itemId);
  if (!item || !SEASONS.includes(season)) return null;
  if (!actor.isOwner) return ui.notifications.warn(`Only ${actor.name}'s owner can choose.`);
  await item.update({ "system.optionChoice.value": [season] });
  return ChatMessage.create({ speaker: ChatMessage.getSpeaker({ actor }), content: `<div class="arn-card"><header class="arn-card-title"><img src="${esc(item.img)}" alt=""> <span>Turn of Seasons: ${season}</span></header><p>${esc(actor.name)} turns the season to ${season} until the next dawn.</p></div>` });
}

/** Living Bark: after a spell of 3rd level or higher (the casting card's own step, documents.mjs). */
export async function livingBark(actor, spellLevel) {
  if (!(Number(spellLevel) >= 3)) return null;
  const lb = feature(actor, "Living Bark");
  const idx = (lb?.system?.applies ?? []).findIndex(e => e.name === "Living Bark");
  if (idx < 0) return null;
  // Already on from a spell this turn: once is enough (it doesn't stack).
  const now = Date.now();
  if ((actor.effects ?? []).some(e => e.name === "Living Bark" && now - (Number(e._stats?.createdTime) || 0) < 15000)) return null;
  const { applyItemEffect } = await import("./chat.mjs");
  const { featureLevel } = await import("./effects.mjs");
  return applyItemEffect(lb, idx, featureLevel(actor, lb), [actor]);
}

export function registerDruid() {
  // Dawn on the game clock: each Druid with Turn of Seasons is asked for the day's season (the active GM's client posts).
  Hooks.on("updateWorldTime", async (worldTime, dt) => {
    try {
      if (!(game.users?.activeGM?.isSelf ?? game.user?.isGM) || !(Number(dt) > 0)) return;
      const { daylight } = await import("./realtime.mjs");
      if (!dawnsBetween(worldTime - dt, worldTime, daylight().dawn)) return;
      // Player characters only (a GM's spare Druid isn't asked every dawn).
      for (const a of game.actors?.filter?.(x => x.type === "character" && x.hasPlayerOwner && feature(x, "Turn of Seasons")) ?? []) await chooseSeason(a);
    } catch (err) { console.warn("Arneyan | Turn of Seasons", err); }
  });
  Hooks.on("renderChatMessageHTML", (message, html) => {
    html.querySelectorAll?.(".arn-season").forEach(btn => btn.addEventListener("click", async ev => {
      ev.preventDefault();
      const actor = await fromUuid(btn.dataset.actorUuid).catch(() => null);
      btn.disabled = true;
      try { await setSeason(actor, btn.dataset.itemId, btn.dataset.season); } finally { btn.disabled = false; }
    }));
  });
}
