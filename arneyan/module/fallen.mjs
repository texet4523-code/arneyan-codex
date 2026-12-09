/**
 * The fallen (TAC playtest, 6 Dec 2026):
 * - Unconscious adds Prone ("Drops anything it holds and falls Prone", Codex, Conditions). Prone stays when it wakes.
 * - A dead monster's token is hidden from the players (world setting: hide, remove or leave). Healed back above 0,
 *   a token this hid shows again.
 * - A dead monster leaves the combat (Kieran, 9 Dec; world setting: remove it, or keep it with its turns skipped).
 */
import { unset } from "./compat.mjs";
import { deathReminder } from "./gmqol.mjs";

const SYS = "arneyan";
import { toggleCondition, statusesOf } from "./effects.mjs";

const has = (effect, id) => !!(effect.statuses?.has?.(id) ?? effect.statuses?.includes?.(id));

/** What happens to a dead monster's token: "hide", "remove" or "leave". */
export function deadTokenMode() {
  try { return game.settings.get(SYS, "deadTokens") ?? "hide"; } catch { return "hide"; }
}

/** The tokens on the canvas scenes for this actor: an unlinked token's own, or every token of a linked actor. */
function tokensOf(actor) {
  if (actor.isToken) return actor.token ? [actor.token] : [];
  return game.scenes.contents.flatMap(s => s.tokens.filter(t => t.actorLink && t.actorId === actor.id));
}

/** What happens to a dead monster in combat: "remove" or "skip" (kept, marked defeated, its turns skipped). */
export function deadCombatMode() {
  try { return game.settings.get(SYS, "deadCombatants") ?? "remove"; } catch { return "remove"; }
}

/** A dead monster's entries in every combat: its own token's (an unlinked monster) or any of its tokens'. */
export function deadCombatants(combats, tokenIds) {
  const ids = new Set(tokenIds);
  return [...(combats ?? [])].map(c => ({ combat: c, ids: [...(c.combatants ?? [])].filter(x => ids.has(x.tokenId)).map(x => x.id) })).filter(e => e.ids.length);
}

/** The one GM who acts, so two GMs don't both do it. */
const actingGM = () => game.user.isGM && (game.users.activeGM?.id ?? game.user.id) === game.user.id;

async function onDead(actor) {
  if (actor?.type !== "npc" || !actingGM()) return;
  // Its traits that happen on death, for the GM (R-F80), before a removed token takes them away.
  await deathReminder(actor).catch(err => console.warn("Arneyan | death reminder", err));
  // Only monsters: a player's familiar, companion, mount or summons stays (summons vanish at 0 HP on their own).
  const f = actor.flags?.[SYS] ?? {};
  if (actor.hasPlayerOwner || f.companion || f.summoned) return;
  const mode = deadTokenMode();
  const combat = deadCombatMode();
  if (mode === "leave" && combat !== "remove") return;
  // A moment so the table sees it fall.
  await new Promise(r => setTimeout(r, 1500));
  if (!statusesOf(actor).has("dead")) return;
  // Out of the fight first (before a removed token takes its entry with it).
  if (combat === "remove") {
    for (const { combat: c, ids } of deadCombatants(game.combats, tokensOf(actor).map(t => t.id))) {
      // Kept on the token, so a monster healed back up (or a killing blow undone) returns to the fight in its place.
      // A solo's second turn is left out: re-adding its first entry makes a new one (solo.mjs).
      const kept = ids.map(id => c.combatants.get(id)?.toObject()).filter(d => d && !d.flags?.[SYS]?.soloOf).map(d => ({ ...d, defeated: false }));
      for (const t of tokensOf(actor)) {
        const mine = kept.filter(d => d.tokenId === t.id);
        if (mine.length) await t.update({ [`flags.${SYS}.deadCombat`]: [...(t.getFlag(SYS, "deadCombat") ?? []).filter(e => e.combat !== c.id), { combat: c.id, combatants: mine }] }).catch(() => null);
      }
      await c.deleteEmbeddedDocuments("Combatant", ids).catch(err => console.warn("Arneyan | dead combatant", err));
    }
  }
  if (mode === "leave") return;
  for (const t of tokensOf(actor)) {
    if (mode === "remove") await t.delete().catch(() => null);
    else if (!t.hidden) await t.update({ hidden: true, [`flags.${SYS}.hiddenDead`]: true }).catch(() => null);
  }
}

async function onRevived(actor) {
  if (actor?.type !== "npc" || !actingGM()) return;
  // Back into the fights it was taken out of, with its initiative, if they are still running.
  for (const t of tokensOf(actor)) {
    const was = t.getFlag(SYS, "deadCombat");
    if (!Array.isArray(was) || !was.length) continue;
    for (const e of was) {
      const c = game.combats.get(e.combat);
      if (!c) continue;
      const back = (e.combatants ?? []).filter(d => !c.combatants.some(x => x.tokenId === d.tokenId && x.name === d.name)).map(({ _id, ...d }) => d);
      if (back.length) await c.createEmbeddedDocuments("Combatant", back).catch(err => console.warn("Arneyan | combatant back", err));
    }
    await t.update({ ...unset(`flags.${SYS}.deadCombat`) }).catch(() => null);
  }
  for (const t of tokensOf(actor)) {
    if (t.hidden && t.getFlag(SYS, "hiddenDead")) await t.update({ hidden: false, ...unset(`flags.${SYS}.hiddenDead`) }).catch(() => null);
  }
}

export function registerFallen() {
  game.settings.register(SYS, "deadTokens", {
    name: "Dead monsters' tokens", hint: "When a monster dies, hide its token from the players (it shows again if healed), remove it from the scene, or leave it with the Dead marker.",
    scope: "world", config: true, type: String, default: "hide",
    choices: { hide: "Hide it", remove: "Remove it", leave: "Leave it" }
  });
  game.settings.register(SYS, "deadCombatants", {
    name: "Dead monsters in combat", hint: "When a monster dies during a fight, take it out of the combat tracker, or keep it there marked defeated with its turns skipped. Healed back up, a removed monster returns with its initiative.",
    scope: "world", config: true, type: String, default: "remove",
    choices: { remove: "Remove it from the combat", skip: "Keep it, skip its turns" }
  });
  Hooks.on("createActiveEffect", (effect, options, userId) => {
    const actor = effect.parent;
    if (!(actor instanceof Actor)) return;
    if (userId === game.user.id && has(effect, "unconscious") && !statusesOf(actor).has("prone")) {
      toggleCondition(actor, "prone", true).catch(err => console.warn("Arneyan | prone", err));
    }
    if (has(effect, "dead")) onDead(actor).catch(err => console.warn("Arneyan | dead token", err));
  });
  Hooks.on("deleteActiveEffect", effect => {
    const actor = effect.parent;
    if (actor instanceof Actor && has(effect, "dead") && !statusesOf(actor).has("dead")) onRevived(actor).catch(err => console.warn("Arneyan | dead token", err));
  });
}
