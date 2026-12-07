/**
 * The fallen (TAC playtest, 6 Dec 2026):
 * - Unconscious adds Prone ("Drops anything it holds and falls Prone", Codex, Conditions). Prone stays when it wakes.
 * - A dead monster's token is hidden from the players (world setting: hide, remove or leave). Healed back above 0,
 *   a token this hid shows again.
 */
import { unset } from "./compat.mjs";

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

/** The one GM who acts, so two GMs don't both do it. */
const actingGM = () => game.user.isGM && (game.users.activeGM?.id ?? game.user.id) === game.user.id;

async function onDead(actor) {
  if (actor?.type !== "npc" || !actingGM()) return;
  // Only monsters: a player's familiar, companion, mount or summons stays (summons vanish at 0 HP on their own).
  const f = actor.flags?.[SYS] ?? {};
  if (actor.hasPlayerOwner || f.companion || f.summoned) return;
  const mode = deadTokenMode();
  if (mode === "leave") return;
  // A moment so the table sees it fall.
  await new Promise(r => setTimeout(r, 1500));
  if (!statusesOf(actor).has("dead")) return;
  for (const t of tokensOf(actor)) {
    if (mode === "remove") await t.delete().catch(() => null);
    else if (!t.hidden) await t.update({ hidden: true, [`flags.${SYS}.hiddenDead`]: true }).catch(() => null);
  }
}

async function onRevived(actor) {
  if (actor?.type !== "npc" || !actingGM()) return;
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
