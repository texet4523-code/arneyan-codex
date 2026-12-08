/**
 * The system's compendiums are the books: nobody edits, empties or unlocks them in a world. Anything a GM
 * wants to change is imported into the world first (drag it into the sidebar) and changed there. A system
 * update replaces the compendiums whole, so anything removed before this guard comes back on updating.
 *
 * Also: every compendium window of the system points at the Arneyan Browser, where it can be filtered
 * (the Bestiary by Level, creature type and solo; spells by level, class and school; and so on).
 */
const SYS = "arneyan";
const LOCKED_MSG = "The Arneyan compendiums can't be changed. Drag the entry into the sidebar and change the copy.";

/** Is this document (or the document it sits in) inside one of the system's compendiums? */
export function inSystemPack(doc) {
  let d = doc;
  for (let i = 0; d && i < 6; i++, d = d.parent) {
    const pack = d.pack ?? d.compendium?.collection;
    if (typeof pack === "string") return pack.startsWith(`${SYS}.`);
  }
  return false;
}

/** The pack id a sidebar entry or compendium window refers to. */
function packIdOf(el) {
  const node = el?.[0] ?? el;
  return node?.dataset?.pack ?? node?.closest?.("[data-pack]")?.dataset?.pack ?? node?.dataset?.entryId ?? "";
}
const isSystemPackId = id => typeof id === "string" && id.startsWith(`${SYS}.`);

/** Compendium sidebar folders that hold a system compendium (the "The Arneyan Codex" and "Monsters & Treasure" folders). */
function holdsSystemPacks(folder) {
  const ids = new Set([folder.id, ...(folder.getSubfolders?.(true) ?? []).map(f => f.id)]);
  return game.packs.some(p => p.metadata.packageType === "system" && p.metadata.packageName === SYS && ids.has(p.folder?.id));
}

const PACK_TABS = { equipment: "equipment", spells: "spells", actions: "actions", feats: "feats", "class-features": "features", skills: "skills", classes: "classes", ancestries: "ancestries", kits: "kits", monsters: "monsters" };

/**
 * A rename of a class item (pure): null when it isn't one or it passes as it is (the system's own, or not a book
 * class); false for a player; else { displayName } to keep the books' name and show the new one ("" shows the books'
 * name again).
 */
export function classRename(item, changes, options, isGM) {
  if (item?.type !== "class" || !changes || !("name" in changes) || changes.name === item.name) return null;
  if (options?.arneyanMigration || options?.arneyanCanonical) return null;
  if (!isGM) return false;
  if (!isBookClass(item)) return null;
  const want = String(changes.name ?? "").trim();
  // The books' name in other capitals ("necromancer") shows the books' name again.
  return { displayName: want.toLowerCase() === String(item.name).toLowerCase() ? "" : want };
}

/**
 * Beyond the Mortal Limit (HB Character Creation): only the GM grants a boost past the cap. A player's change to it
 * (beyond or beyondNote on any attribute) is dropped; the rest of the change goes through. Returns the keys dropped.
 */
export function beyondChanges(changes, isGM) {
  if (isGM || !changes) return [];
  const RE = /^system\.abilities\.\w+\.beyond(Note)?$/;
  const dropped = [];
  // Walks nested, dotted and mixed keys ({ "system.abilities.str": { beyond: 3 } }) and deletes the match where it is.
  const walk = (o, pre) => {
    for (const k of Object.keys(o ?? {})) {
      const path = `${pre}${k}`, v = o[k];
      if (RE.test(path)) { dropped.push(path); delete o[k]; continue; }
      if (v && typeof v === "object" && !Array.isArray(v)) walk(v, `${path}.`);
    }
  };
  walk(changes, "");
  return dropped;
}

/** A class item from the system's classes compendium (its source says so). */
export function isBookClass(item) {
  const src = String(item?._stats?.compendiumSource ?? item?.flags?.core?.sourceId ?? "");
  return src.startsWith(`Compendium.${SYS}.classes.`);
}

/**
 * Class items renamed before 0.10.181 (pure): back to the books' name, the old one kept as the name the sheet shows.
 * `names` maps a classes-compendium uuid to its name. [{ _id, name, "flags.arneyan.displayName" }].
 */
export function classNameFixes(items, names) {
  const out = [];
  const renamed = new Map();
  for (const i of items ?? []) {
    if (i?.type !== "class") continue;
    const src = String(i._stats?.compendiumSource ?? i.flags?.core?.sourceId ?? "");
    const want = names?.get?.(src);
    if (!want || want === i.name) continue;
    renamed.set(String(i.name).toLowerCase(), want);
    out.push({ _id: i.id ?? i._id, name: want, [`flags.${SYS}.displayName`]: i.flags?.[SYS]?.displayName || i.name });
  }
  // The same actor's spells and features that recorded the old name as their class (granted spells do) take the
  // books' name too, so they find their class again.
  if (renamed.size) for (const i of items ?? []) {
    if (i?.type === "class") continue;
    const cn = String((i._source?.system ?? i.system)?.className ?? "");
    const want = renamed.get(cn.toLowerCase());
    if (want) out.push({ _id: i.id ?? i._id, "system.className": want });
  }
  return out;
}

export function registerProtection() {
  const refuse = (doc, options) => {
    if (!inSystemPack(doc) || options?.arneyanPackWrite) return;
    ui.notifications?.warn(LOCKED_MSG);
    return false;
  };
  for (const type of ["Actor", "Item", "JournalEntry", "JournalEntryPage", "ActiveEffect", "Folder", "RollTable", "TableResult", "Macro", "Scene", "Adventure", "Cards", "Playlist"]) {
    Hooks.on(`preCreate${type}`, (doc, data, options) => refuse(doc, options));
    Hooks.on(`preUpdate${type}`, (doc, changes, options) => refuse(doc, options));
    Hooks.on(`preDelete${type}`, (doc, options) => refuse(doc, options));
  }

  // A class keeps its name: only the GM renames one (Jacob's Well, 8 Nov: "Neck-Romancer"; Kieran, 7 Dec). Its features,
  // level-up and spell lists all go by the class's name, so even the GM's rename of a class from the books only changes
  // the name the sheet shows (flags.arneyan.displayName); the class itself keeps the books' name. The system's own
  // renames (a migration) pass.
  Hooks.on("preUpdateItem", (item, changes, options, userId) => {
    const r = classRename(item, changes, options, game.users?.get(userId)?.isGM ?? game.user?.isGM);
    if (r === false) {
      ui.notifications?.warn("Only the GM can rename a class.");
      // The sheet sends its whole form: shown again with the class's name, so the next change isn't refused too.
      for (const app of new Set([item._sheet, ...Object.values(item.apps ?? {})])) if (app?.rendered) app.render();
      return false;
    }
    if (r) {
      delete changes.name;
      foundry.utils.setProperty(changes, `flags.${SYS}.displayName`, r.displayName);
      ui.notifications?.info(r.displayName ? `The sheet shows "${r.displayName}"; the class stays ${item.name}, so its features keep working. Rename it "${item.name.toLowerCase()}" to show ${item.name} again.` : `The sheet shows ${item.name} again.`);
    }
  });

  Hooks.on("preUpdateActor", (actor, changes, options, userId) => {
    if (beyondChanges(changes, game.users?.get(userId)?.isGM ?? game.user?.isGM).length) ui.notifications?.warn("Only the GM can raise a score beyond the Mortal Limit.");
  });

  // The sidebar folders that hold the system's compendiums stay.
  Hooks.on("preDeleteFolder", folder => {
    if (folder.type !== "Compendium" || !holdsSystemPacks(folder)) return;
    ui.notifications?.warn("That folder holds the Arneyan compendiums, so it stays.");
    return false;
  });

  // No unlocking, deleting, migrating or clearing a system compendium from its right-click menu.
  const trim = options => {
    for (const o of options ?? []) {
      const label = `${o.name ?? ""} ${o.label ?? ""} ${o.icon ?? ""}`;
      if (!/lock|delete|trash|migrat|clear/i.test(label)) continue;
      const cond = o.condition;
      o.condition = li => !isSystemPackId(packIdOf(li)) && (typeof cond === "function" ? cond(li) : cond ?? true);
      const vis = o.visible;
      if (typeof vis === "function") o.visible = li => !isSystemPackId(packIdOf(li)) && vis(li);
    }
  };
  for (const hook of ["getCompendiumDirectoryEntryContext", "getCompendiumEntryContext"]) Hooks.on(hook, (app, options) => trim(options));

  Hooks.once("ready", async () => {
    if (!game.user.isGM) return;
    // Lock any system compendium that was unlocked in this world.
    for (const pack of game.packs.filter(p => p.metadata.packageName === SYS && p.metadata.packageType === "system" && !p.locked)) {
      await pack.configure({ locked: true }).catch(err => console.warn("Arneyan | relock", pack.collection, err));
    }
  });
  // Unlocked some other way (a module, a macro): lock it again.
  Hooks.on("updateCompendium", pack => {
    if (game.user.isGM && isSystemPackId(pack?.collection) && pack.locked === false) pack.configure({ locked: true }).catch(() => {});
  });

  // Compendium windows of the system: a bar that opens the same list in the Arneyan Browser, with filters.
  Hooks.on("renderCompendium", (app, html) => {
    const pack = app.collection ?? app.options?.collection;
    const id = pack?.collection ?? pack?.metadata?.id;
    if (!isSystemPackId(id)) return;
    const tab = PACK_TABS[id.split(".")[1]];
    const root = html instanceof HTMLElement ? html : html?.[0] ?? app.element;
    if (!tab || !root || root.querySelector(".arn-pack-bar")) return;
    const bar = document.createElement("div");
    bar.className = "arn-pack-bar";
    const what = tab === "monsters" ? "Filter by Level, creature type and solo, and add to an encounter" : "Filter and search this list";
    bar.innerHTML = `<button type="button"><i class="fa-solid fa-book-atlas"></i> ${what} in the Arneyan Browser</button><span><i class="fa-solid fa-lock"></i> Read-only: drag an entry into the sidebar to change a copy.</span>`;
    bar.querySelector("button").addEventListener("click", () => game.arneyan.browser({ tab, actor: canvas?.tokens?.controlled?.[0]?.actor ?? null }));
    const content = root.querySelector(".window-content") ?? root;
    content.prepend(bar);
  });

  // The Actors sidebar gets a Bestiary button for the GM, beside the party's.
  Hooks.on("renderActorDirectory", (app, html) => {
    if (!game.user.isGM) return;
    const root = html instanceof HTMLElement ? html : html?.[0];
    if (!root || root.querySelector(".arn-open-bestiary")) return;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "arn-open-bestiary";
    btn.innerHTML = '<i class="fa-solid fa-dragon"></i> Bestiary';
    btn.dataset.tooltip = "Find monsters by Level, creature type and solo; drag them onto the map or into an encounter.";
    btn.addEventListener("click", () => game.arneyan.browser({ tab: "monsters" }));
    (root.querySelector(".header-actions, .directory-header") ?? root).append(btn);
  });
}
