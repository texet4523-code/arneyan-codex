/**
 * Condition art (Kieran, 9 Dec): a world's own pictures for conditions. The system ships its own icons
 * (assets/conditions, game-icons.net, CC BY 3.0); a picture named after a condition in the world's "art/conditions"
 * folder ("prone.webp", "burning.png") takes its place everywhere: token HUD, token, sheet, panel, cards.
 *
 * - The active GM looks in the folder when the world loads and keeps what it found in a world setting, so players
 *   (who may not browse files) get the same pictures.
 * - Effects already on actors that show a condition's old picture are given the new one.
 * - Art that isn't ours stays in the world's own files, never in the system.
 */
const SYS = "arneyan";
export const ART_DIR = "art/conditions";
const EXT = /\.(webp|png|svg|jpe?g|avif)$/i;

/** The system's own picture for a condition. */
export const defaultImg = id => `systems/${SYS}/assets/conditions/${id}.svg`;

let found = {};

/** The picture a condition shows: the world's own when it has one, otherwise the system's. */
export function conditionImg(id) { return found[id] ?? defaultImg(id); }

/** From a folder's files, the ones named after a condition id: { id: path } (case ignored; the first of a name wins). */
export function pickArt(files = [], ids = []) {
  const byName = new Map();
  for (const f of files) {
    const name = decodeURIComponent(String(f).split("/").pop() ?? "").replace(EXT, "").toLowerCase();
    if (EXT.test(String(f)) && !byName.has(name)) byName.set(name, f);
  }
  const out = {};
  for (const id of ids) { const f = byName.get(String(id).toLowerCase()); if (f) out[id] = f; }
  return out;
}

/** Use the saved pictures on this client: the token HUD's list and the drawing of large icons. */
function applyArt() {
  try { found = { ...(game.settings.get(SYS, "conditionArt") ?? {}) }; } catch { found = {}; }
  for (const s of CONFIG.statusEffects ?? []) if (s?.id) s.img = conditionImg(s.id);
}

/** Every actor whose effects could show a condition: the world's, and unlinked tokens' on the scenes. */
function* allActors() {
  yield* game.actors ?? [];
  for (const scene of game.scenes ?? []) for (const t of scene.tokens ?? []) if (!t.actorLink && t.actor) yield t.actor;
}

/** Effects showing a condition's old picture get its current one (active GM). */
async function syncEffects(before = {}) {
  const ids = new Set([...(CONFIG.statusEffects ?? []).map(s => s.id), "exhaustion"]);
  for (const actor of allActors()) {
    const updates = [];
    for (const e of actor.effects ?? []) {
      const st = [...(e.statuses ?? [])];
      if (st.length !== 1) continue;
      const id = st[0];
      if (!ids.has(id)) continue;
      const want = conditionImg(id);
      if (!want || e.img === want) continue;
      // Only pictures we set: the system's own, or the one an earlier scan of the folder chose for it.
      if (e.img === defaultImg(id) || (before[id] && e.img === before[id])) updates.push({ _id: e.id, img: want });
    }
    if (updates.length) await actor.updateEmbeddedDocuments("ActiveEffect", updates).catch(err => console.warn("Arneyan | condition art", err));
  }
}

/** Look in the folder (active GM) and save what it holds. */
export async function scanConditionArt({ notify = false } = {}) {
  if (!game.users?.activeGM?.isSelf) return null;
  const FP = foundry.applications?.apps?.FilePicker?.implementation ?? globalThis.FilePicker;
  // The Forge keeps a world's files in its own store.
  const source = globalThis.ForgeVTT?.usingTheForge ? "forgevtt" : "data";
  let files;
  try { files = (await FP.browse(source, ART_DIR))?.files ?? []; }
  catch (err) {
    // No folder is the same as an empty one; any other failure changes nothing (a passing error mustn't wipe the art).
    if (!/does not exist|not found|ENOENT|no such/i.test(String(err?.message ?? err))) { console.warn("Arneyan | condition art: couldn't read the folder", err); applyArt(); return null; }
    files = [];
  }
  const ids = (CONFIG.statusEffects ?? []).map(s => s.id).filter(Boolean);
  const next = pickArt(files, [...ids, "exhaustion"]);
  const before = { ...(game.settings.get(SYS, "conditionArt") ?? {}) };
  if (JSON.stringify(next) === JSON.stringify(before)) { applyArt(); return next; }
  await game.settings.set(SYS, "conditionArt", next);
  applyArt();
  await syncEffects(before);
  if (notify) ui.notifications.info(`Condition art: ${Object.keys(next).length} of ${ids.length} conditions use pictures from ${ART_DIR}.`);
  return next;
}

export function registerConditionArt() {
  game.settings.register(SYS, "conditionArt", {
    scope: "world", config: false, type: Object, default: {},
    onChange: () => { applyArt(); canvas?.tokens?.placeables?.forEach(t => t.renderFlags?.set({ redrawEffects: true })); if (canvas?.hud?.token?.rendered) canvas.hud.token.render(); }
  });
  // Applied at setup, before the canvas draws its tokens; the folder is looked at once the world is ready.
  Hooks.once("setup", () => applyArt());
  Hooks.once("ready", () => { applyArt(); scanConditionArt().catch(err => console.warn("Arneyan | condition art", err)); });
}
