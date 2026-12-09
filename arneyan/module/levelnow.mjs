/**
 * Your level's number, not the whole range (Kieran, 9 Dec, on Exploit's "1d6 at 1st level, rising to 4d6 at 17th": "I
 * still think this should just tell you what your current level one is and should update as you level. Do this for
 * all features like this"). On a character's own feature, spell or item, as it is shown (sheet, item sheet, chat card):
 *   - a line at the top, "At your level (5th): Exploit damage 2d6", from the feature's level tables (its activities'
 *     "1:1d6, 5:2d6" values and "{1:1d6, 5:2d6}" text, and its uses), worked out each time it is shown, so it follows
 *     the character's level;
 *   - in the book's words, after each run of "<value> at <Nth>" steps ("1d6 at 1st level, rising to 4d6 at 17th";
 *     "1d8, 2d8 at 5th level, 3d8 at 11th and 4d8 at 17th"; "1 use per day at 1st level, 2 at 4th and 3 at 8th"), a
 *     chip with yours: "(yours: 2d6)".
 * The book's text itself stays as written (K293). All pure but nowFor's level lookup; tests use the pure parts.
 */
import { byLevelTable, isLevelTable } from "./effects.mjs";

const VAL = String.raw`(\d+d\d+(?:\s*[+-]\s*\d+)?|[+-]?\d+)`;
const ORD = n => `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] ?? "th"}`;
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const isDice = v => /d\d/i.test(v);

/** The steps of a "1:1d6, 5:2d6" table: [[1, "1d6"], [5, "2d6"]]. */
export function tableSteps(value) {
  return String(value ?? "").split(/,(?=\s*\d+\s*:)/).map(p => p.match(/^\s*(\d+)\s*:\s*(.*?)\s*$/)).filter(Boolean).map(m => [Number(m[1]), m[2]]);
}

/**
 * The level tables an item carries: [{ label, value, steps }] at `level`, one per distinct table (Exploit's note and
 * its damage share one). From each activity's formula, count, bonus and damage bonus, the tables in braces in its
 * text, and the item's uses.
 */
export function itemTables(sys, level, name = "", activities = null) {
  const out = [], seen = new Set();
  const add = (label, table, sign = "", after = "") => {
    const steps = tableSteps(table);
    if (steps.length < 2 || new Set(steps.map(s => s[1])).size < 2) return;
    // One table once, however it's written (an activity's "3:1d6, 15:2d6" and its text's "{1:1d6, 15:2d6}"; Exploit's
    // note and Exploit damage): the same values under the same first word. Two powers with the same dice stay two.
    const key = `${String(label).split(/[\s:]/)[0].toLowerCase()}|${steps.map(s => s[1]).join(",")}`;
    if (seen.has(key)) return;
    seen.add(key);
    const now = steps[0][0] > level ? "" : byLevelTable(table, level);
    out.push({ label, value: now === "" ? "" : `${sign}${now}${after ? ` ${after}` : ""}`, from: steps[0][0], steps, full: label });
  };
  // `activities`: the ones open to this character (an item's availableActivities). Those come resolved for the level
  // ("2d6"), so the tables are read from the item's own, matched by name (found on TAC, 0.10.189: no Exploit chip).
  const raw = sys?.activities ?? [];
  const same = (r, a, k) => (r?.[k] ?? null) === (a?.[k] ?? null);
  const match = a => {
    if (!a?.name) return a;
    const named = raw.filter(r => r?.name === a.name);
    return named.find(r => same(r, a, "kind") && same(r, a, "minLevel") && same(r, a, "maxLevel")) ?? (named.length === 1 ? named[0] : a);
  };
  const list = activities ? activities.map(match) : raw;
  for (const a of list) {
    // The activity's short name: "Smite: +1d8 radiant (2d8 from 15th)" reads "Smite" (its colon part kept if two collide).
    const nm = String(a?.name || name || "").replace(/\s*[(].*$/, "").replace(/\s*:\s*[+-]?\d.*$/, "").trim() || String(name);
    for (const [k, suffix] of [["formula", ""], ["count", " (how many)"], ["bonus", " (bonus)"], ["damageBonus", " (extra damage)"]]) {
      if (isLevelTable(a?.[k])) add(nm + suffix, String(a[k]).trim());
    }
    for (const m of String(a?.text ?? "").matchAll(/(multiply [^{}.]{0,40}? by\s*|.?)\{(\s*\d+\s*:[^{}]*)\}((?:\s+[a-z]+){0,3})/gi)) {
      if (!isLevelTable(m[2].trim())) continue;
      // "+{1:2, 10:3} melee weapon damage" reads "+2 melee weapon damage"; "multiply ... by {1:2, 5:3}" reads "×3".
      const sign = /^multiply/i.test(m[1]) ? "×" : /[+-]/.test(m[1]) ? m[1].trim() : "";
      add(nm, m[2].trim(), sign, sign && sign !== "×" ? m[3].trim() : "");
    }
  }
  const max = sys?.uses?.max;
  if (isLevelTable(max)) add("Uses", String(max).trim());
  // The same label and number twice (an activity's formula and its text's table) shows once.
  const shown = new Set();
  return out.filter(t => { const k = `${t.label}|${t.value}`; if (shown.has(k)) return false; shown.add(k); return true; });
}

/**
 * The runs of "<value> at <Nth>" steps in plain text: [{ start, end, steps: [[level, value]] }], with a value written
 * just before a run that starts above 1st taken as the value before it ("1d8, 2d8 at 5th" starts 1d8 at `base`).
 */
export function textRuns(text, base = 1) {
  const s = String(text ?? "");
  const STEP = new RegExp(`${VAL}((?:\\s+[a-z]+){0,3}?)\\s+at\\s+(\\d+)(?:st|nd|rd|th)\\b(?:\\s+level)?`, "gi");
  const steps = [...s.matchAll(STEP)].map(m => ({ start: m.index, end: m.index + m[0].length, value: m[1].replace(/\s+/g, ""), level: Number(m[3]), more: /\b(?:more|extra|additional)\b/i.test(m[2]) }));
  const runs = [];
  for (const st of steps) {
    const last = runs.at(-1), prev = last?.parts.at(-1);
    const gap = prev ? s.slice(prev.end, st.start) : "";
    if (prev && /^\s*(?:,|;|,?\s*and|,?\s*then|,?\s*rising to|,?\s*increasing to|,?\s*rises to)\s*$/i.test(gap) && isDice(prev.value) === isDice(st.value) && st.level > prev.level) last.parts.push(st);
    else runs.push({ parts: [st] });
  }
  const out = [];
  // "(+1 die at 5th, 11th and 17th level)": the dice before it, one more die at each.
  for (const m of s.matchAll(/\+\s*1 die at ((?:\d+(?:st|nd|rd|th)(?:,\s*|,?\s*and\s*)?)+)(?:\s+level)?/gi)) {
    const lv = [...m[1].matchAll(/(\d+)(?:st|nd|rd|th)/g)].map(x => Number(x[1]));
    const before = s.slice(Math.max(0, m.index - 90), m.index).split(/[.!?](?:\s|$)|\n/).at(-1);
    const d = [...before.matchAll(/(\d+)d(\d+)/g)].at(-1);
    if (!d || !lv.length) continue;
    const n = Number(d[1]), die = d[2];
    out.push({ start: m.index, end: m.index + m[0].length, steps: [[1, `${n}d${die}`], ...lv.map((l, k) => [l, `${n + k + 1}d${die}`])] });
  }
  for (const r of runs) {
    const p = r.parts, first = p[0];
    // Another track's sample points, not this feature's steps: "(the Paladin's: +7 at 12th, +12 at 20th)".
    if (/\(\s*(?:as\s+)?the\s+[\w' -]+'s:?\s*$/i.test(s.slice(Math.max(0, first.start - 40), first.start))) continue;
    let list = p.map(x => [x.level, x.value]);
    if (first.level > 1) {
      // The value before the run, in the same sentence, of the same kind: "1d8, 2d8 at 5th"; "1d6 (1d8 at 5th".
      // The sentence it's in, or the one before for "... +1 damage. Improves to +2 at 7th".
      const parts = s.slice(Math.max(0, first.start - 200), first.start).split(/[.!?](?:\s|$)|\n/);
      const sentence = /^\s*(?:it\s+)?(?:improves|rises|increases|grows)\s+to\s*$/i.test(parts.at(-1)) ? parts.slice(-3).join(". ") : parts.at(-1).slice(-90);
      const vals = [...sentence.matchAll(new RegExp(VAL, "gi"))].filter(m => isDice(m[1]) === isDice(first.value) && !/^\s*(?:ft|feet|%)/i.test(sentence.slice(m.index + m[0].length)));
      const v = vals.at(-1)?.[1]?.replace(/\s+/g, "");
      if (v && v !== first.value) list = [[Math.min(base, first.level - 1) || 1, v], ...list];
    }
    // Not a table of values but steps added on ("learn 2 more at 5th"; "uses equal to ... + 2, +1 at 5th").
    const signed = list.map(([, v]) => /^[+-]/.test(v));
    if (list.length < 2 || p.some(x => x.more) || signed.some(Boolean) !== signed.every(Boolean)) continue;
    out.push({ start: first.start, end: p.at(-1).end, steps: list });
  }
  return out;
}

/** The value of a run's steps at `level` ("" before its first step). */
export function stepAt(steps, level) {
  let v = "";
  for (const [l, val] of steps) if (Number(level) >= l) v = val;
  return v;
}

/**
 * The HTML with a chip after each run: "(yours: 2d6)". Runs are found in the words with the tags taken out, then the
 * chip goes in after the run's last word, outside any tag the run ends in. Never inside a link or an inline roll.
 */
export function chipRuns(html, level, base = 1, tables = []) {
  const s = String(html ?? "");
  if (!/\bat\s+\d+(?:st|nd|rd|th)\b/i.test(s.replace(/<[^>]*>/g, ""))) return s;
  // Plain text, and where each of its characters sits in the HTML.
  let text = "", map = [], i = 0;
  while (i < s.length) {
    if (s[i] === "<") {
      const j = s.indexOf(">", i);
      if (j < 0) break;
      // A new paragraph, item, cell or line starts other words: a space between them ("5th</p><p>More").
      if (/^<\/?(?:p|li|td|th|tr|br|div|h\d|ul|ol|table)\b/i.test(s.slice(i, j + 1))) { text += "\n"; map.push(i); }
      i = j + 1; continue;
    }
    if (s[i] === "&") { const j = s.indexOf(";", i); if (j > i && j - i < 10) { text += " "; map.push(i); i = j + 1; continue; } }
    text += s[i]; map.push(i); i++;
  }
  const runs = textRuns(text, base);
  if (!runs.length) return s;
  let out = s;
  for (const r of runs.reverse()) {
    // A run that gives only some steps ("1d6 at 1st level, rising to 4d6 at 17th: see the table") reads the item's own
    // table when one holds all its values; before its first step with nothing written for lower levels, no chip.
    const vals = r.steps.map(x => x[1]);
    const table = tables.find(t => vals.every(v => t.steps.some(st => st[1].replace(/\s+/g, "") === v)));
    const v = stepAt(table ? table.steps : r.steps, level);
    if (!v) continue;
    const chip = ` <span class="arn-now-chip" data-tooltip="Yours at ${ORD(Number(level) || 1)} level">(yours: ${esc(v)})</span>`;
    let at = map[r.end - 1] + 1;
    // After the closing tags that end right there ("<strong>4d6</strong> at 17th" ends in plain text; "at <strong>17th</strong>" doesn't).
    while (out.slice(at).match(/^<\/(?:strong|b|em|i)>/i)) at = out.indexOf(">", at) + 1;
    const before = out.slice(0, at);
    if ((before.match(/<a\b/gi) ?? []).length > (before.match(/<\/a>/gi) ?? []).length || /\[\[[^\]]*$/.test(before)) continue;
    out = before + chip + out.slice(at);
  }
  return out;
}

/** The line at the top: "At your level (5th): Exploit damage 2d6 · Uses 2". Empty when nothing scales. */
export function nowLine(tables, level) {
  const live = tables.filter(t => t.value !== "" && t.value != null);
  if (!live.length) return "";
  return `<p class="arn-now"><i class="fa-solid fa-arrow-trend-up" inert></i> <strong>At your level (${ORD(Number(level) || 1)}):</strong> ${live.map(t => `${esc(t.label)} <strong>${esc(t.value)}</strong>`).join(" · ")}</p>`;
}

/** The class level an owned item works at (its class's levels, else the character's level); null off a character. */
export function nowLevel(item) {
  const actor = item?.actor ?? item?.parent;
  if (!actor || actor.type !== "character") return null;
  // The item's own reckoning where it has one (a kit's features by the kit's class, as documents.mjs works it out).
  const own = Number(item.featureLevel);
  if (own > 0) return own;
  const name = String(item?.system?.className ?? "").replace(/\s*\(.*\)$/, "").toLowerCase();
  const cls = name ? [...(actor.items ?? [])].find(i => i.type === "class" && i.name.toLowerCase().startsWith(name)) : null;
  return Number(cls?.system?.levels ?? actor.system?.level ?? 1) || 1;
}

/** Both, for an owned item's description as shown. Anything not on a character comes back as it is. */
export function withLevelNow(html, item) {
  const level = nowLevel(item);
  // Features, feats, ancestry traits and kits; of spells only cantrips, whose steps are character levels (a levelled
  // spell's "at 5th" is a slot level).
  const cantrip = item?.type === "spell" && !(Number(item.system?.level) > 0);
  if (level == null || !(["ability", "feat", "ancestry", "kit"].includes(item?.type) || cantrip)) return html;
  const base = Number(item.system?.level) || 1;
  // Only what this character has (a Warlock's own Path's powers: the item's available activities).
  const tables = itemTables(item.system, level, item.name, item.availableActivities ?? null);
  return nowLine(tables, level) + chipRuns(html, level, base, tables);
}
