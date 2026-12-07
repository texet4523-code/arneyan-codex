/**
 * A simple built-in tokenizer (Kieran, 6 Dec 2026): pick a picture (from the server or your computer), drag it to
 * frame it, zoom with the slider or the mouse wheel, choose a round or square token with a coloured border, and save.
 * The token is a 400px WebP saved under the world's folder (worlds/<world>/tokens/), set as the actor's token art
 * (its linked tokens on scenes too; a placed unlinked token changes alone). "Also the portrait" sets the actor's
 * picture to the picture chosen.
 *
 * Opened by clicking the portrait on an actor sheet (Kieran, 6 Dec: "it should work by clicking on a character's
 * image"; Shift-click for Foundry's plain file browser) and from the Actors sidebar's right-click menu. "Portrait only"
 * changes the sheet's picture without making a token.
 */

const SYS = "arneyan";
const SIZE = 400;
const esc = s => foundry.utils.escapeHTML(String(s ?? ""));
const FP = () => foundry.applications.apps.FilePicker?.implementation ?? globalThis.FilePicker;

/** Where tokens are saved: worlds/<world id>/tokens. */
export const tokenFolder = (worldId = game.world?.id) => `worlds/${worldId}/tokens`;

/** A file name for an actor's token: its name in lower case, letters and digits joined by "-", and a time stamp. Pure. */
export function tokenFileName(name, stamp = Date.now(), ext = "webp") {
  const slug = String(name ?? "token").normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase()
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "token";
  return `${slug}-${stamp}.${ext}`;
}

/**
 * How the picture sits in the frame: drawn to cover the frame at zoom 1, scaled by `zoom`, its centre moved by
 * (x, y) in frame pixels. Returns the rectangle to draw it in. Pure.
 */
export function placement(imgW, imgH, size, { zoom = 1, x = 0, y = 0 } = {}) {
  const base = Math.max(size / Math.max(1, imgW), size / Math.max(1, imgH));
  const w = imgW * base * zoom, h = imgH * base * zoom;
  return { dx: (size - w) / 2 + x, dy: (size - h) / 2 + y, w, h };
}

/** Draw the token on a 2D context of `size` pixels. */
function draw(ctx, img, size, s) {
  ctx.clearRect(0, 0, size, size);
  const border = Math.max(0, Number(s.border) || 0) * (size / SIZE);
  const round = s.shape === "circle";
  ctx.save();
  ctx.beginPath();
  if (round) ctx.arc(size / 2, size / 2, size / 2 - border / 2, 0, Math.PI * 2);
  else ctx.rect(0, 0, size, size);
  ctx.clip();
  if (s.bgOn) { ctx.fillStyle = s.bg; ctx.fillRect(0, 0, size, size); }
  if (img) {
    const p = placement(img.naturalWidth || img.width, img.naturalHeight || img.height, size, { zoom: s.zoom, x: s.x * (size / SIZE), y: s.y * (size / SIZE) });
    ctx.drawImage(img, p.dx, p.dy, p.w, p.h);
  }
  ctx.restore();
  if (border > 0) {
    ctx.lineWidth = border;
    ctx.strokeStyle = s.color;
    ctx.beginPath();
    if (round) ctx.arc(size / 2, size / 2, size / 2 - border / 2, 0, Math.PI * 2);
    else ctx.rect(border / 2, border / 2, size - border, size - border);
    ctx.stroke();
  }
}

const loadImage = src => new Promise((resolve, reject) => {
  const img = new Image();
  img.crossOrigin = "anonymous";
  img.onload = () => resolve(img);
  img.onerror = () => reject(new Error(`Couldn't load ${src}`));
  img.src = src;
});

/** A picture file's extension, from its type (a file name may have none). Pure. */
export function imageExt(type, name = "") {
  const t = String(type ?? "").split("/")[1]?.toLowerCase();
  const map = { jpeg: "jpg", "svg+xml": "svg" };
  if (t) return map[t] ?? t;
  const n = String(name).includes(".") ? String(name).split(".").pop().toLowerCase() : "";
  return n || "png";
}

/** Save a blob to the world's token folder; returns its path. */
async function upload(blob, name) {
  const dir = tokenFolder();
  const picker = FP();
  const there = await picker.browse("data", dir).then(() => true, () => false);
  if (!there) await picker.createDirectory("data", dir).catch(() => null);
  const file = new File([blob], name, { type: blob.type || "image/webp" });
  const res = await picker.upload("data", dir, file, {}, { notify: false });
  if (!res?.path || res?.status === "error") throw new Error(res?.message || "the upload was refused");
  return res.path;
}

const STYLE_DEFAULT = { shape: "square", border: 8, color: "#c9a227", bgOn: true, bg: "#1b1b1b" };

/** The player's last token style (a user flag), or the default (Kieran, 7 Dec: square): square, gold border, dark background. Pure apart from the read. */
export function savedStyle(saved = null) {
  const v = saved ?? (() => { try { return game.user?.getFlag?.(SYS, "tokenizerStyle") ?? null; } catch { return null; } })();
  const out = { ...STYLE_DEFAULT };
  if (v && typeof v === "object") {
    if (v.shape === "circle" || v.shape === "square") out.shape = v.shape;
    if (Number.isFinite(Number(v.border))) out.border = Math.min(30, Math.max(0, Number(v.border)));
    if (/^#[0-9a-f]{6}$/i.test(v.color ?? "")) out.color = v.color;
    if (typeof v.bgOn === "boolean") out.bgOn = v.bgOn;
    if (/^#[0-9a-f]{6}$/i.test(v.bg ?? "")) out.bg = v.bg;
  }
  return out;
}

function saveStyle(s) {
  const { shape, border, color, bgOn, bg } = s;
  game.user?.setFlag?.(SYS, "tokenizerStyle", { shape, border, color, bgOn, bg })?.catch?.(() => null);
}

/** Does a picture have a see-through background (three or four corners clear)? False when it can't be read. */
export function seeThrough(img) {
  try {
    const n = 16, c = document.createElement("canvas");
    c.width = c.height = n;
    const ctx = c.getContext("2d", { willReadFrequently: true });
    ctx.drawImage(img, 0, 0, n, n);
    const a = (x, y) => ctx.getImageData(x, y, 1, 1).data[3];
    return [a(0, 0), a(n - 1, 0), a(0, n - 1), a(n - 1, n - 1)].filter(v => v < 16).length >= 3;
  } catch { return false; }
}

/** Open the tokenizer for an actor (an owner only). */
export async function openTokenizer(actor, { fromPortrait = false } = {}) {
  if (!actor?.isOwner) { ui.notifications.warn("You can only make a token for a character or creature you own."); return null; }
  if (!game.user.can("FILES_UPLOAD")) { ui.notifications.warn("Saving a token needs the \"Upload New Files\" permission: ask the GM to allow it for your role (Game Settings, Configure Permissions)."); return null; }
  const browse = game.user.can("FILES_BROWSE");
  // Your last shape, border and background (Kieran, 7 Dec): remembered per player.
  const style = savedStyle();
  const s = { zoom: 1, x: 0, y: 0, ...style, portrait: !!fromPortrait };
  let shapeTouched = false, bgTouched = false, auto = false;
  let img = null, src = "", local = null;
  const start = actor.img && !/^icons\/svg\/|mystery-man/.test(actor.img) ? actor.img : "";
  const content = `<div class="arn-tokenizer">
    <div class="arn-tk-stage"><canvas width="${SIZE}" height="${SIZE}" class="arn-tk-canvas"></canvas><p class="arn-tk-empty">Choose a picture</p></div>
    <div class="arn-tk-side">
      <div class="arn-tk-row">${browse ? `<button type="button" class="arn-tk-browse"><i class="fa-solid fa-folder-open"></i> From the server</button>` : ""}
        <label class="arn-tk-file button"><i class="fa-solid fa-upload"></i> From your computer<input type="file" accept="image/*" hidden></label></div>
      <label>Zoom <input type="range" name="zoom" min="0.3" max="4" step="0.01" value="1"></label>
      <label>Shape <select name="shape"><option value="circle"${s.shape === "circle" ? " selected" : ""}>Round</option><option value="square"${s.shape === "square" ? " selected" : ""}>Square</option></select></label>
      <label>Border <input type="range" name="border" min="0" max="30" step="1" value="${s.border}"> <input type="color" name="color" value="${esc(s.color)}"></label>
      <label><input type="checkbox" name="bgOn"${s.bgOn ? " checked" : ""}> Background <input type="color" name="bg" value="${esc(s.bg)}"></label>
      <p class="hint arn-tk-auto hidden">A see-through picture (top-down art): square with no background.</p>
      <label><input type="checkbox" name="portrait"${fromPortrait ? " checked" : ""}> Also use the picture as the portrait</label>
      <button type="button" class="arn-tk-reset"><i class="fa-solid fa-arrows-to-dot"></i> Centre</button>
      <p class="hint">Drag the picture to move it; scroll over it to zoom. Saved as a ${SIZE}px token in ${esc(tokenFolder())}.</p>
    </div></div>`;
  let el = null;
  const canvas = () => el?.querySelector("canvas.arn-tk-canvas");
  const redraw = () => {
    const c = canvas();
    if (!c) return;
    draw(c.getContext("2d"), img, SIZE, s);
    el.querySelector(".arn-tk-empty")?.classList.toggle("hidden", !!img);
  };
  const setImage = async (path, file = null) => {
    try {
      try { img = await loadImage(path); } finally { if (file) URL.revokeObjectURL(path); }
      src = file ? "" : path;
      local = file;
      Object.assign(s, { zoom: 1, x: 0, y: 0 });
      const z = el?.querySelector("input[name=zoom]");
      if (z) z.value = "1";
      // Top-down art with a see-through background: square, no background, unless the shape was picked by hand here.
      const clear = !shapeTouched && !bgTouched && seeThrough(img);
      const f = el?.querySelector("form") ?? el;
      const sh = f?.querySelector("select[name=shape]"), bg = f?.querySelector("input[name=bgOn]");
      if (clear) {
        Object.assign(s, { shape: "square", bgOn: false });
        auto = true;
      } else if (auto && !shapeTouched && !bgTouched) {
        // A plain picture after a see-through one: back to the player's own style.
        Object.assign(s, { shape: style.shape, bgOn: style.bgOn });
        auto = false;
      }
      if (sh) sh.value = s.shape;
      if (bg) bg.checked = s.bgOn;
      el?.querySelector(".arn-tk-auto")?.classList.toggle("hidden", !clear);
      redraw();
    } catch (err) {
      ui.notifications.warn(/^https?:/i.test(path) ? `${err.message}: a picture from another website often can't be used here. Download it and use From your computer.` : err.message);
    }
  };
  const render = (ev, dialog) => {
    el = dialog?.element ?? ev?.target?.element;
    if (!el) return;
    // Foundry cleans a dialog's HTML: the <canvas> and the file input's accept="image/*" don't survive it (Kieran, 6 Dec:
    // "uploading the pic did nothing"). Both are put back here.
    const stage = el.querySelector(".arn-tk-stage");
    if (stage && !stage.querySelector("canvas")) {
      const cv = document.createElement("canvas");
      cv.width = cv.height = SIZE;
      cv.className = "arn-tk-canvas";
      stage.prepend(cv);
    }
    const fileInput = el.querySelector(".arn-tk-file input");
    if (fileInput) fileInput.accept = "image/*";
    const zoomTo = z => { const z0 = s.zoom || 1; s.zoom = z; s.x *= z / z0; s.y *= z / z0; };
    const read = () => {
      const f = el.querySelector("form") ?? el;
      zoomTo(Number(f.querySelector("input[name=zoom]").value) || 1);
      s.shape = f.querySelector("select[name=shape]").value;
      s.border = Number(f.querySelector("input[name=border]").value) || 0;
      s.color = f.querySelector("input[name=color]").value;
      s.bgOn = f.querySelector("input[name=bgOn]").checked;
      s.bg = f.querySelector("input[name=bg]").value;
      s.portrait = f.querySelector("input[name=portrait]").checked;
      redraw();
    };
    el.querySelectorAll(".arn-tokenizer input, .arn-tokenizer select").forEach(i => { if (i.type !== "file") i.addEventListener("input", read); });
    el.querySelector("select[name=shape]")?.addEventListener("input", () => { shapeTouched = true; });
    el.querySelector("input[name=bgOn]")?.addEventListener("input", () => { bgTouched = true; });
    el.querySelector(".arn-tk-browse")?.addEventListener("click", () => {
      new (FP())({ type: "image", current: src || start, callback: path => setImage(path) }).render(true);
    });
    el.querySelector(".arn-tk-file input")?.addEventListener("change", e => {
      const file = e.target.files?.[0];
      if (file) setImage(URL.createObjectURL(file), file);
    });
    el.querySelector(".arn-tk-reset")?.addEventListener("click", () => { Object.assign(s, { x: 0, y: 0 }); redraw(); });
    const c = canvas();
    let drag = null;
    c.addEventListener("pointerdown", e => { if (e.button !== 0) return; drag = { x: e.clientX, y: e.clientY, sx: s.x, sy: s.y }; c.setPointerCapture(e.pointerId); });
    c.addEventListener("pointermove", e => {
      if (!drag) return;
      const k = SIZE / c.getBoundingClientRect().width;
      s.x = drag.sx + (e.clientX - drag.x) * k;
      s.y = drag.sy + (e.clientY - drag.y) * k;
      redraw();
    });
    for (const ev of ["pointerup", "pointercancel", "lostpointercapture"]) c.addEventListener(ev, () => { drag = null; });
    c.addEventListener("wheel", e => {
      e.preventDefault();
      zoomTo(Math.clamp(s.zoom * (e.deltaY < 0 ? 1.05 : 1 / 1.05), 0.3, 4));
      const z = el.querySelector("input[name=zoom]");
      if (z) z.value = String(s.zoom);
      redraw();
    }, { passive: false });
    // Dropping a picture file onto the frame.
    c.addEventListener("dragover", e => e.preventDefault());
    c.addEventListener("drop", e => {
      e.preventDefault();
      const file = e.dataTransfer?.files?.[0];
      if (file?.type?.startsWith("image/")) return setImage(URL.createObjectURL(file), file);
      const raw = e.dataTransfer?.getData("text/plain") ?? "";
      let path = "";
      try { const d = JSON.parse(raw); path = d?.texture?.src ?? d?.src ?? ""; } catch { path = raw.trim(); }
      if (path) setImage(path);
    });
    if (start) setImage(start); else redraw();
  };
  const go = await foundry.applications.api.DialogV2.wait({
    window: { title: `Token: ${actor.name}`, icon: "fa-solid fa-circle-user" }, classes: ["arneyan", "arn-tokenizer-app"],
    position: { width: 700 }, content, render,
    buttons: [{ action: "save", label: "Save token", icon: "fa-solid fa-floppy-disk", default: true },
      { action: "portrait", label: "Portrait only", icon: "fa-solid fa-image" }, { action: "cancel", label: "Cancel" }],
    rejectClose: false
  }).catch(() => null);
  if (go !== "save" && go !== "portrait") return null;
  if (!img) { ui.notifications.warn("No picture chosen: nothing saved."); return null; }
  // The player's style, not what a see-through picture set by itself.
  if (go === "save") saveStyle({ ...s, shape: auto && !shapeTouched ? style.shape : s.shape, bgOn: auto && !bgTouched ? style.bgOn : s.bgOn });
  if (go === "portrait") {
    try {
      const portrait = local ? await upload(local, tokenFileName(`${actor.name} portrait`, Date.now(), imageExt(local.type, local.name))) : src;
      if (portrait && portrait !== actor.img) {
        await actor.update({ img: portrait });
        ui.notifications.info(`${actor.name}: portrait changed.`);
      } else ui.notifications.info(`${actor.name}: portrait unchanged.`);
      return portrait;
    } catch (err) {
      console.warn("Arneyan | tokenizer portrait", err);
      ui.notifications.error(`The portrait couldn't be saved: ${err.message}.`);
      return null;
    }
  }
  try {
    const out = document.createElement("canvas");
    out.width = out.height = SIZE;
    draw(out.getContext("2d"), img, SIZE, s);
    const blob = await new Promise((resolve, reject) => out.toBlob(b => (b ? resolve(b) : reject(new Error("couldn't make the image"))), "image/webp", 0.92));
    const stamp = Date.now();
    const path = await upload(blob, tokenFileName(actor.name, stamp, imageExt(blob.type)));
    let portrait = null;
    if (s.portrait) portrait = local ? await upload(local, tokenFileName(`${actor.name} portrait`, stamp, imageExt(local.type, local.name))) : src;
    await applyToken(actor, path, portrait);
    ui.notifications.info(`${actor.name}: token saved.`);
    return path;
  } catch (err) {
    console.warn("Arneyan | tokenizer", err);
    const web = err?.name === "SecurityError" ? " A picture from another website can't be saved this way: download it and use From your computer." : "";
    ui.notifications.error(`The token couldn't be saved: ${err.message}.${web}`);
    return null;
  }
}

/** Set the new token art: a placed unlinked token alone, else the actor's prototype and its linked tokens on scenes. */
async function applyToken(actor, path, portrait) {
  if (actor.isToken) {
    await actor.token.update({ "texture.src": path });
    if (portrait) await actor.update({ img: portrait });
    return;
  }
  await actor.update({ "prototypeToken.texture.src": path, ...(portrait ? { img: portrait } : {}) });
  for (const scene of game.scenes ?? []) {
    const ups = scene.tokens.filter(t => t.actorLink && t.actorId === actor.id && t.canUserModify(game.user, "update")).map(t => ({ _id: t.id, "texture.src": path }));
    if (ups.length) await scene.updateEmbeddedDocuments("Token", ups).catch(() => null);
  }
}

/** The Actors sidebar's right-click entry. */
function actorMenu(app, options) {
  if (!Array.isArray(options)) return;
  const actorOf = li => { const d = li?.dataset ?? li?.[0]?.dataset; return game.actors.get(d?.entryId ?? d?.documentId ?? d?.actorId); };
  const v14 = (game.release?.generation ?? 13) >= 14;
  options.push(v14
    ? { label: "Make a token", icon: "fa-solid fa-circle-user", visible: li => !!actorOf(li)?.isOwner, onClick: (event, li) => openTokenizer(actorOf(li)) }
    : { name: "Make a token", icon: '<i class="fa-solid fa-circle-user"></i>', condition: li => !!actorOf(li)?.isOwner, callback: li => openTokenizer(actorOf(li)) });
}

export function registerTokenizer() {
  game.arneyan ??= {};
  game.arneyan.tokenizer = { open: openTokenizer };
  // The GM makes the tokens folder once, so a player who can upload but not make folders can save the first token.
  Hooks.once("ready", () => {
    if (!game.user.isGM) return;
    const picker = FP();
    picker?.browse("data", tokenFolder()).catch(() => picker.createDirectory("data", tokenFolder()).catch(() => null));
  });
  Hooks.on("getActorContextOptions", actorMenu);
}
