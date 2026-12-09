/**
 * Token effects (Kieran, 9 Dec): conditions and states show on the token through Token Magic FX, when that module is
 * on. Dead turns grey, Burning flickers orange, Invisible shimmers, Raging glows red, Concentrating glows pale blue, Frightened and
 * Terrified tremble, Petrified turns to grey stone, Poisoned has a green tint.
 *
 * - Optional: without Token Magic FX nothing happens, and nothing else depends on it.
 * - Token Magic FX keeps its filters on the token, so every player sees them; only the active GM's client writes them.
 * - Our filters are named "arnfx-<state>", so they never touch effects the GM put on a token by hand.
 * - The world setting "Token effects" turns it off (and clears ours from the scene).
 * - Token Magic FX works on the scene being viewed: changes on a scene the GM isn't viewing show when the GM next opens it.
 */
import { statusesOf } from "./effects.mjs";

const SYS = "arneyan";
const PREFIX = "arnfx-";
const isGM = () => !!game.users?.activeGM?.isSelf;
const tmfx = () => (game.modules?.get?.("tokenmagic")?.active && globalThis.TokenMagic) || null;

/** The look of each state: Token Magic FX filter parameters (filterId is added). */
export const TOKEN_FX = {
  // A flickering orange glow: the module's fire filters showed nothing or froze the canvas on TAC (9 Dec).
  burning: [{ filterType: "glow", outerStrength: 5, innerStrength: 2, color: 0xff6a00, quality: 0.5, padding: 12,
    animated: { outerStrength: { active: true, loopDuration: 700, val1: 3.5, val2: 7, animType: "syncCosOscillation" },
      color: { active: true, loopDuration: 1300, val1: 0xff3c00, val2: 0xffb000, animType: "colorOscillation" } } }],
  invisible: [{ filterType: "distortion", maskPath: "modules/tokenmagic/fx/assets/distortion-1.png", maskSpriteScaleX: 5, maskSpriteScaleY: 5, padding: 20,
    animated: { maskSpriteX: { active: true, speed: 0.05, animType: "move" }, maskSpriteY: { active: true, speed: 0.07, animType: "move" } } }],
  raging: [{ filterType: "glow", outerStrength: 6, innerStrength: 1.5, color: 0xd01e14, quality: 0.5, padding: 12,
    animated: { outerStrength: { active: true, loopDuration: 1800, val1: 4, val2: 7.5, animType: "syncCosOscillation" } } }],
  concentrating: [{ filterType: "glow", outerStrength: 2.5, innerStrength: 0, color: 0x8ecbff, quality: 0.5, padding: 10,
    animated: { outerStrength: { active: true, loopDuration: 4000, val1: 1.5, val2: 3, animType: "syncCosOscillation" } } }],
  frightened: [{ filterType: "transform", padding: 10,
    animated: { translationX: { active: true, loopDuration: 140, val1: -0.012, val2: 0.012, animType: "syncCosOscillation" } } }],
  petrified: [{ filterType: "adjustment", saturation: 0, brightness: 0.85, contrast: 1.15, gamma: 1, red: 1, green: 1, blue: 1, alpha: 1, animated: {} }],
  // Dead (Kieran, 9 Dec): the token goes grey and dark under its skull.
  dead: [{ filterType: "adjustment", saturation: 0, brightness: 0.6, contrast: 1.05, gamma: 1, red: 1, green: 1, blue: 1, alpha: 1, animated: {} }],
  poisoned: [{ filterType: "adjustment", saturation: 1, brightness: 1, contrast: 1, gamma: 1, red: 0.75, green: 1.15, blue: 0.7, alpha: 1, animated: {} }]
};

/** States that share a look: Terrified trembles as Frightened does. */
const SAME_AS = { terrified: "frightened" };

/** Is this actor raging (the Barbarian's Rage switched on)? */
function isRaging(actor) {
  return [...(actor?.items ?? [])].some(i => ["ability", "feat"].includes(i.type) && i.system?.toggle && i.system.active && /^rage$/i.test(i.name));
}

/** The states an actor should show, as TOKEN_FX keys. */
export function wantedFx(actor) {
  const out = new Set();
  if (!actor) return out;
  // From the effects themselves: inside the effect hooks, core may not have refreshed actor.statuses yet.
  let statuses;
  try { statuses = statusesOf(actor); } catch { statuses = actor.statuses ?? []; }
  for (const s of statuses ?? []) {
    const k = SAME_AS[s] ?? s;
    if (TOKEN_FX[k]) out.add(k);
  }
  if (isRaging(actor)) out.add("raging");
  // The dead show only that: no flames or glow on a corpse.
  if (out.has("dead")) return new Set(["dead"]);
  return out;
}

/** Our filter ids already on a token. */
function haveFx(tokenDoc) {
  const list = tokenDoc?.flags?.tokenmagic?.filters ?? [];
  return new Set(list.map(f => f?.tmFilters?.tmFilterId ?? f?.tmFilterId).filter(id => typeof id === "string" && id.startsWith(PREFIX)).map(id => id.slice(PREFIX.length)));
}

/** What to add and remove on a token: { add: [keys], remove: [keys] }. */
export function fxDiff(wanted, have, on = true) {
  const want = on ? wanted : new Set();
  return { add: [...want].filter(k => !have.has(k)), remove: [...have].filter(k => !want.has(k)) };
}

const busy = new Map();
/** Bring one token's filters in line with its actor (active GM only; at most one run per token at a time). */
export async function syncToken(token) {
  const T = tmfx();
  if (!T || !isGM() || !token?.document) return;
  const id = token.document.uuid;
  if (busy.get(id)) { busy.set(id, "again"); return; }
  busy.set(id, true);
  try {
    do {
      busy.set(id, true);
      const on = !!game.settings.get(SYS, "tokenEffects");
      const { add, remove } = fxDiff(wantedFx(token.actor), haveFx(token.document), on);
      for (const k of remove) await T.deleteFilters(token, PREFIX + k);
      if (add.length) await T.addUpdateFilters(token, add.flatMap(k => TOKEN_FX[k].map(p => ({ ...foundry.utils.deepClone(p), filterId: PREFIX + k }))));
    } while (busy.get(id) === "again");
  } catch (err) { console.warn("Arneyan | token effects", err); }
  finally { busy.delete(id); }
}

/** Every token of an actor on the current scene (an unlinked token's actor is its own). */
function tokensOf(actor) {
  if (!actor || !canvas?.ready) return [];
  if (actor.isToken) return actor.token?.object ? [actor.token.object] : [];
  // Linked tokens, and unlinked ones made from this actor (they take on what is added to it).
  const out = new Set(actor.getActiveTokens?.(true) ?? []);
  for (const t of canvas.tokens.placeables) if (!t.document.actorLink && t.document.actorId === actor.id) out.add(t);
  return [...out];
}

const syncActor = actor => { for (const t of tokensOf(actor)) syncToken(t); };
const syncScene = () => { if (canvas?.ready) for (const t of canvas.tokens.placeables) syncToken(t); };

export function registerTokenFx() {
  game.settings.register(SYS, "tokenEffects", {
    name: "Token effects", hint: "With Token Magic FX on: Dead tokens turn grey, Burning tokens flicker orange, Invisible ones shimmer, Raging glows red, Concentrating glows blue, Frightened trembles, Petrified turns to stone, Poisoned looks green.",
    scope: "world", config: true, type: Boolean, default: true, onChange: () => syncScene()
  });
  const fromEffect = effect => { const a = effect?.parent; if (a?.documentName === "Actor") syncActor(a); };
  Hooks.on("createActiveEffect", fromEffect);
  Hooks.on("deleteActiveEffect", fromEffect);
  Hooks.on("updateActiveEffect", fromEffect);
  const fromRage = item => { if (item?.actor && item.system?.toggle && /^rage$/i.test(item.name)) syncActor(item.actor); };
  for (const hook of ["updateItem", "createItem", "deleteItem"]) Hooks.on(hook, fromRage);
  Hooks.on("createToken", doc => { if (doc.object) syncToken(doc.object); else setTimeout(() => doc.object && syncToken(doc.object), 250); });
  Hooks.on("canvasReady", () => syncScene());
  Hooks.once("ready", () => syncScene());
}
