/**
 * Descriptions as the sheet shows them. The books print a feature as a bulleted "Effect:" line, which on a sheet read
 * as a lone bullet with a label (Jacob's Well, 8 Nov: "formatted weird"). The first "Effect:" bullet becomes a plain
 * paragraph; any bullets after it (Arrow Repertoire's arrows, "From 3rd level: ...") stay a list.
 */
export function tidyDescription(html) {
  return progressionLinks(rollableDice(tidyEffect(html)));
}

/**
 * "see the Rogue Progression Table" becomes a link that opens the class's table (F-B21 (9), 7 Dec: "progression tables
 * should be handy"). Only in the words, never inside a tag or an existing link.
 */
export function progressionLinks(html) {
  const s = String(html ?? "");
  if (!/Progression Table/.test(s)) return s;
  let inLink = 0;
  return s.split(/(<[^>]*>)/).map((part, i) => {
    if (i % 2 === 1) {
      if (/^<a\b/i.test(part)) inLink++;
      else if (/^<\/a>/i.test(part)) inLink = Math.max(0, inLink - 1);
      return part;
    }
    if (inLink) return part;
    return part.replace(/\b([A-Z][a-z]+) Progression Table\b/g, (m, cls) => `<a class="arn-prog-link" data-class="${cls}">${m}</a>`);
  }).join("");
}

/**
 * Dice written in the text ("asleep for 1d4 rounds") become rollable: a click rolls them in chat (Jacob's Well, 8 Nov:
 * "no d4 roll button"). Only in the words, never inside a tag, an inline roll or an @-link.
 */
export function rollableDice(html) {
  const s = String(html ?? "");
  if (!/\d*d\d/i.test(s)) return s;
  let inLink = 0;
  const pieces = s.split(/(<[^>]*>|\[\[[^\]]*\]\](?:\{[^}]*\})?|@\w+\[[^\]]*\](?:\{[^}]*\})?)/);
  // The words around a piece, tags taken out ("<strong>1d6</strong> at 1st level": " at 1st level" follows the 1d6).
  // Only within one block: a new paragraph, list item or cell starts other words.
  const BLOCK = /^<\/?(p|li|td|th|tr|br|h\d|ul|ol|div|table|tbody|thead)\b/i;
  const words = k => (k % 2 === 1 && /^</.test(pieces[k]) ? "" : pieces[k] ?? "");
  const textAfter = k => { let t = ""; for (let j = k + 1; j < Math.min(pieces.length, k + 7); j++) { if (BLOCK.test(pieces[j])) break; t += words(j); } return t.slice(0, 24); };
  const textBefore = k => { let t = ""; for (let j = k - 1; j >= Math.max(0, k - 6); j--) { if (BLOCK.test(pieces[j])) break; t = words(j) + t; } return t.slice(-20); };
  return pieces.map((part, i) => {
    if (i % 2 === 1) {
      if (/^<a\b/i.test(part)) inLink++;
      else if (/^<\/a>/i.test(part)) inLink = Math.max(0, inLink - 1);
      return part;
    }
    if (inLink) return part;
    // A count is needed ("1d4", not a bare "d20" or "Hit Die d8"), and dice that scale ("1d6 per level", "max 10d6")
    // stay words. So do a level table's dice ("1d6 at 1st level, rising to 4d6 at 17th"): the feature's own button
    // rolls the dice for your level (TAC playtest, 6 Dec: a 5th-level Rogue rolled the 17th-level dice).
    return part.replace(/(^|[^\w@\[{])(\d+d(?:4|6|8|10|12|20|100)(?:\s*[+-]\s*\d+(?!\s*(?:ft|feet|%)))?)(?![\w\]])(?!\s*(?:per\b|\/\s*level|for each|each level|×|x\s*\d|at\s+\d+(?:st|nd|rd|th)\b|from\s+\d+(?:st|nd|rd|th)\b))/gi,
      (m, pre, f, at, str) => {
        const before = (at === 0 ? textBefore(i) : "") + part.slice(Math.max(0, at - 20), at + pre.length);
        const after = part.slice(at + m.length) + (at + m.length >= str.length ? textAfter(i) : "");
        if (/^\s*(?:at|from)\s+\d+(?:st|nd|rd|th)\b/i.test(after)) return m;
        return /(?:max(?:imum)?|rising to|rises? to|increases? to)\s*$/i.test(before) ? m : `${pre}[[/r ${f.replace(/\s+/g, "")}]]{${f}}`;
      });
  }).join("");
}

function tidyEffect(html) {
  const s = String(html ?? "");
  const m = s.match(/^(\s*)<ul>\s*<li>\s*<strong>\s*Effect:?\s*<\/strong>:?\s*([\s\S]*?)<\/li>([\s\S]*?)<\/ul>([\s\S]*)$/i);
  if (!m) return s;
  const [, lead, first, rest, tail] = m;
  // Only when the list closes where we think it does (no nested list in the first bullet).
  if (/<ul>|<li>/i.test(first)) return s;
  return `${lead}<p>${first.trim()}</p>${/<li>/i.test(rest) ? `<ul>${rest}</ul>` : ""}${tail}`;
}
