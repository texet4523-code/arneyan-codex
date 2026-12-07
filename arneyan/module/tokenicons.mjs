/**
 * Conditions you can see on the map (F-B21 (5), 6 Dec: "this guard is asleep, hard to tell"). Status icons on tokens
 * are drawn half again as large, and a creature that is Unconscious, Paralysed or Stunned shows that condition's icon
 * large over its token, which is dimmed. Drawing only: nothing about the creature changes.
 */
const SYS = "arneyan";
/** The conditions shown large over the token, first found wins. */
export const HELPLESS = ["unconscious", "paralysed", "stunned"];
export const SCALE = 1.5;

/** The large icon a token shows, or "" (pure: from its statuses, never over a Dead overlay). */
export function bigStatus(statuses) {
  const st = statuses instanceof Set ? statuses : new Set(statuses ?? []);
  if (st.has("dead")) return "";
  return HELPLESS.find(s => st.has(s)) ?? "";
}

function setting() {
  try { return game.settings.get(SYS, "bigConditions") !== false; } catch { return true; }
}

function dropBig(token) {
  const fx = token?.effects;
  const big = fx?.children?.find(c => c.name === "arn-big");
  if (big) { fx.removeChild(big); big.destroy(); }
  // The token's own alpha back (Foundry sets it in its state refresh).
  if (token?._arnDim) { token._arnDim = false; token.renderFlags?.set({ refreshState: true }); }
}

function enlarge(token) {
  const fx = token?.effects;
  if (!fx) return;
  if (!setting()) return dropBig(token);
  const size = Math.round(canvas.dimensions.size / 10) * 2 * SCALE;
  const rows = Math.max(1, Math.floor((token.document.height * canvas.dimensions.size) / size));
  let i = 0;
  for (const s of fx.children) {
    if (s === fx.bg || s === fx.overlay || s.name === "arn-big") continue;
    if (!(s instanceof PIXI.Sprite)) continue;
    s.width = s.height = size;
    s.x = Math.floor(i / rows) * size;
    s.y = (i % rows) * size;
    i++;
  }
  // Their backing boxes again, at the new size.
  if (fx.bg?.clear) {
    fx.bg.clear().beginFill(0x000000, 0.4).lineStyle(1.0, 0x000000);
    for (const s of fx.children) if (s instanceof PIXI.Sprite && s !== fx.overlay && s.name !== "arn-big") fx.bg.drawRoundedRect(s.x + 1, s.y + 1, size - 2, size - 2, 2);
    fx.bg.endFill();
  }
  // The large icon over the token, and the token dimmed.
  const want = bigStatus(token.document?.actor?.statuses);
  let big = fx.children.find(c => c.name === "arn-big");
  if (!want || fx.overlay) return dropBig(token);
  const icon = CONFIG.statusEffects.find(s => s.id === want)?.img;
  if (!icon) return;
  if (!big || big.arnIcon !== icon) {
    if (big) { fx.removeChild(big); big.destroy(); }
    big = new PIXI.Sprite(foundry.canvas?.getTexture?.(icon) ?? PIXI.Texture.from(icon));
    big.name = "arn-big";
    big.arnIcon = icon;
    fx.addChild(big);
  }
  const w = token.w, h = token.h, side = Math.min(w, h) * 0.6;
  Object.assign(big, { width: side, height: side, x: (w - side) / 2, y: (h - side) / 2, alpha: 0.9 });
  if (token.mesh) { token.mesh.alpha = Math.min(token.mesh.alpha, 0.55); token._arnDim = true; }
}

export function registerTokenIcons() {
  game.settings.register(SYS, "bigConditions", {
    name: "Conditions you can see", hint: "Status icons on tokens half again as large, and Unconscious, Paralysed or Stunned shown large over a dimmed token.",
    scope: "client", config: true, type: Boolean, default: true, onChange: () => canvas?.tokens?.placeables?.forEach(t => { dropBig(t); t.renderFlags?.set({ redrawEffects: true, refreshEffects: true, refreshState: true }); })
  });
  Hooks.on("refreshToken", (token, flags) => {
    if (!flags?.refreshEffects && !flags?.refreshState && !flags?.redrawEffects && !flags?.refreshSize) return;
    try { enlarge(token); } catch (err) { console.warn("Arneyan | token icons", err); }
  });
}
