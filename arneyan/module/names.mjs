/**
 * The name players see for a creature (R-F80): its token's name, which for an unknown monster is "Unknown undead"
 * until the GM reveals it, and "Goblin (2)" for a numbered one. A creature with no token here: its own name.
 */
export function shownName(actor) {
  if (!actor) return "";
  const tok = actor.token ?? actor.getActiveTokens?.(false, true)?.[0] ?? null;
  return (tok?.document ?? tok)?.name || actor.name || "";
}

/** The same for this user: the GM reads an unknown monster's own name, on lines only the GM's screen shows. */
export function nameForMe(actor) {
  const shown = shownName(actor);
  return globalThis.game?.user?.isGM && /^Unknown\b/.test(shown) ? actor.name || shown : shown;
}
