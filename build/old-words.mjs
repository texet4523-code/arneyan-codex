/**
 * Add to arneyan/module/old-words.mjs the marks of every older text of the entries whose words this build changed, so a
 * character's untouched copy takes the new ones when the world updates (migrate.mjs bookWords; bump BOOK_WORDS there).
 * Also the older texts of ancestry traits that changed ("#<trait>", ancestryTraitFixes) and the last slot table of a class
 * whose slots changed (OLD_SLOTS). A kit feature the books renamed in place is matched by its place.
 * Run after build.py, before committing: node build/old-words.mjs [base revision, main by default]. Needs the tags.
 */
import fs from "node:fs";
import { execFileSync } from "node:child_process";
const R = new URL("..", import.meta.url).pathname, base = process.argv[2] ?? "main";
await import(`${R}test/harness.mjs`);
const M = await import(`${R}arneyan/module/migrate.mjs`);
const { OLD_WORDS, OLD_SLOTS } = await import(`${R}arneyan/module/old-words.mjs`);
const git = (...a) => execFileSync("git", ["-c", "core.quotepath=off", ...a], { cwd: R, maxBuffer: 1e9 }).toString();
const PACKS = ["spells", "classes", "kits", "class-features", "feats", "equipment", "actions", "ancestries"].filter(p => fs.existsSync(`${R}packs-src/${p}`));
const fileRe = /^packs-src\/([^/]+)\/.*_([A-Za-z0-9]{16})\.json$/;
const cur = {}, label = {}, marks = {}, slots = {};
// A kit's feature g (nth of `now`) as an older list had it: by name, or, renamed, the one in its place whose name is gone.
const was = (old, now, g, i) => old?.find(x => x.name === g.name) ?? (old?.[i] && !now.some(x => x.name === old[i].name) ? old[i] : null);
// An ancestry's traits and choices as the sheet names them, with the traits that gave up their place to another.
const traitsOf = s => [...(s?.traitList ?? []), ...(s?.choice?.options ?? []).map(o => ({ name: `${s.choice.label}: ${o.name}`, text: o.text }))];
const read = f => JSON.parse(fs.readFileSync(R + f));
// What changed since the base: whole entries, and single kit features.
for (const f of git("diff", "--name-only", base, "--", ...PACKS.map(p => `packs-src/${p}`)).trim().split("\n").filter(Boolean)) {
  const m = f.match(fileRe); if (!m || !fs.existsSync(R + f)) continue;
  let old; try { old = JSON.parse(git("show", `${base}:${f}`)); } catch { continue; }
  const now = read(f), u = `Compendium.arneyan.${m[1]}.Item.${m[2]}`;
  if (!now.system || !old.system) continue;
  const differ = (a, b) => typeof a === "string" && a && M.wordsOf(a) !== M.wordsOf(b);
  if (differ(old.system.description, now.system.description)) { cur[u] = now; label[u] = now.name; marks[u] = new Set(OLD_WORDS[u] ?? []); }
  // What it passes for while unidentified, where that isn't just its own description's fallback.
  if (differ(old.system.unidentifiedDescription, now.system.unidentifiedDescription)) { const k = `${u}#unidentified`; cur[u] = now; label[k] = `${now.name} (unidentified)`; marks[k] = new Set(OLD_WORDS[k] ?? []); }
  (now.system.features ?? []).forEach((g, i) => { const o = was(old.system.features, now.system.features, g, i);
    if (o && differ(o.description, g.description)) { cur[u] = now; label[`${u}#${i}`] = `${now.name}: ${g.name}`; marks[`${u}#${i}`] = new Set(OLD_WORDS[`${u}#${i}`] ?? []); } });
  if (m[1] === "ancestries") for (const o of traitsOf(old.system)) {
    const g = traitsOf(now.system).find(x => x.name === o.name);
    if (!g || M.traitMark(g.text) !== M.traitMark(o.text)) { const k = `${u}#${o.name}`; cur[u] = now; label[k] = `${now.name}: ${o.name}`; marks[k] = new Set(OLD_WORDS[k] ?? []); }
  }
  if (Array.isArray(old.system.slotTable) && JSON.stringify(old.system.slotTable) !== JSON.stringify(now.system.slotTable)) slots[u] = [now.name, M.hash(old.system.slotTable)];
}
const ids = new Map(Object.keys(cur).map(u => [u.split(".").pop(), u])), seen = new Set();
const revs = [...new Set([base, ...git("tag").trim().split("\n"), ...git("log", "--all", "--format=%h", "--", "packs-src").trim().split("\n")])].filter(Boolean);
for (const r of revs) {
  let ls = ""; try { ls = git("ls-tree", "-r", r, ...PACKS.map(p => `packs-src/${p}`)); } catch { continue; }
  for (const l of ls.split("\n")) {
    const m = l.match(/blob (\w+)\t.*_([A-Za-z0-9]{16})\.json$/), u = m && ids.get(m[2]);
    if (!u || seen.has(m[1])) continue;
    seen.add(m[1]);
    const d = JSON.parse(git("cat-file", "blob", m[1])), now = cur[u];
    const add = (k, a, b) => { if (marks[k] && typeof a === "string" && a && M.wordsOf(a) !== M.wordsOf(b)) marks[k].add(M.textMark(a)); };
    add(u, d.system?.description, now.system.description);
    add(`${u}#unidentified`, d.system?.unidentifiedDescription, now.system.unidentifiedDescription);
    (now.system.features ?? []).forEach((g, i) => add(`${u}#${i}`, was(d.system?.features, now.system.features, g, i)?.description, g.description));
    if (u.includes(".ancestries.")) for (const o of traitsOf(d.system)) {
      const k = `${u}#${o.name}`, g = traitsOf(now.system).find(x => x.name === o.name);
      if (marks[k] && o.text && (!g || M.traitMark(o.text) !== M.traitMark(g.text))) marks[k].add(M.traitMark(o.text));
    }
  }
}
const file = `${R}arneyan/module/old-words.mjs`;
let s = fs.readFileSync(file, "utf8");
for (const [k, set] of Object.entries(marks)) {
  // Never the text it has now (a book can go back to older words).
  const [u, part] = k.split("#"), sys = cur[u].system;
  if (u.includes(".ancestries.") && part !== undefined) set.delete(M.traitMark(traitsOf(sys).find(x => x.name === part)?.text ?? "\0"));
  else set.delete(M.textMark(part === undefined ? sys.description : part === "unidentified" ? sys.unidentifiedDescription : sys.features[part].description));
  const line = `  ${JSON.stringify(k)}: ${JSON.stringify([...set])},   // ${label[k]}`;
  const at = s.split("\n").findIndex(l => l.startsWith(`  ${JSON.stringify(k)}:`));
  if (at >= 0) { const L = s.split("\n"); L[at] = line; s = L.join("\n"); }
  else s = s.replace("\n};\nexport const OLD_SLOTS", `\n${line}\n};\nexport const OLD_SLOTS`);
  console.log(line.trim());
}
// The slot tables, whole: every older table's hash by class.
const all = Object.fromEntries(Object.entries(OLD_SLOTS).map(([u, v]) => [u, [v].flat()]));
for (const [u, [, h]] of Object.entries(slots)) all[u] = [...new Set([...(all[u] ?? []), h])];
const nameOf = u => fs.readdirSync(`${R}packs-src/classes`).find(f => f.endsWith(`_${u.split(".").pop()}.json`))?.replace(/^items_/, "").replace(/_[A-Za-z0-9]{16}\.json$/, "") ?? "";
s = s.slice(0, s.indexOf("export const OLD_SLOTS")) + `export const OLD_SLOTS = {\n${Object.entries(all).map(([u, v]) => `  ${JSON.stringify(u)}: ${JSON.stringify(v)},   // ${nameOf(u)}`).join("\n")}\n};\n`;
fs.writeFileSync(file, s);
