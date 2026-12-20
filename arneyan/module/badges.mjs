/**
 * Pantheon badges (HB 0.10.189, K455): the books' small line drawings, one per people, beside each god's kit. The build
 * puts the badge and the pantheon's name in a deity kit's flags (flags.arneyan.badge, .pantheon); the SVGs are in
 * assets/badges. Drawn as a mask over the text colour, so they suit any theme, with the pantheon's name as the tooltip.
 */
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

/** The badge a kit (or its index entry) carries, or null. */
export function badgeOf(kit) {
  const f = kit?.flags?.arneyan ?? {};
  return /^[a-z]+$/.test(f.badge ?? "") ? { badge: f.badge, pantheon: String(f.pantheon ?? ""), group: String(f.group ?? ""), groupKind: String(f.groupKind ?? "") } : null;
}

/** The badge as HTML (empty for none): a span masked with the drawing, its pantheon as tooltip and screen-reader text. */
export function badgeHtml(kit) {
  const b = badgeOf(kit);
  if (!b) return "";
  const t = esc(b.pantheon);
  const route = globalThis.foundry?.utils?.getRoute?.(`systems/arneyan/assets/badges/${b.badge}.svg`) ?? `/systems/arneyan/assets/badges/${b.badge}.svg`;
  return `<span class="arn-badge" style="--arn-badge:url('${route}')" data-tooltip="${t}" title="${t}" role="img" aria-label="${t}"></span>`;
}
