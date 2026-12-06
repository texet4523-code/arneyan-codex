/**
 * Disadvantage a creature puts on the saves it forces (QoL Batch D). A feature's save card asks for the save with
 * Disadvantage when the book says it has it and the system can tell (a Dossier on the target, a Hermit who hasn't
 * moved); when it's the player's call (Signature Style, once an encounter), the card offers a second button.
 *
 * saveEdges(actor, item, act, target) → { auto: [reasons], optional: [{ label, reason, flag }] }. Never throws.
 */

import { markedBy, turnInfo } from "./turns.mjs";

const SYS = "arneyan";
const features = actor => [...(actor?.items ?? [])].filter(i => ["ability", "feat"].includes(i.type));
const has = (actor, name) => features(actor).some(i => i.name === name);
const levelIn = (actor, cls) => Number([...(actor?.items ?? [])].find(i => i.type === "class" && i.name.startsWith(cls))?.system?.levels) || 0;
export const fightKey = () => (game.combat?.started ? game.combat.id : "none");

export function saveEdges(actor, item, act, target) {
  const out = { auto: [], optional: [] };
  try {
    if (!actor || !item) return out;
    const name = item.name, aname = act?.name ?? "";
    if (name === "Death Attack") {
      const dossier = !!target && markedBy(target, actor, "Dossier");
      // Marked for Death (20th): a creature you have a Dossier on saves with Disadvantage.
      if (dossier && has(actor, "Marked for Death")) out.auto.push("Marked for Death (your Dossier)");
      // Guild Crow, Sanctioned Strike: a target named in a contract, or one you succeeded on Case Target against.
      else if (dossier && has(actor, "Sanctioned Strike")) out.auto.push("Sanctioned Strike (a contract target)");
      // Signature Style (15th): once an encounter, with your signature weapon, poison or trigger (the player's call).
      if (!out.auto.length && has(actor, "Signature Style") && actor.getFlag?.(SYS, "signatureStyle") !== fightKey())
        out.optional.push({ label: "Signature Style", reason: "Signature Style (once per encounter)", flag: "signatureStyle" });
    }
    // Hermit, Mountain Communion: a Stun Attack made before you have moved this turn.
    if (aname === "Stun Attack" && has(actor, "Mountain Communion")) {
      const t = turnInfo(actor);
      if (t?.mine && !(Number(t.moved) > 0)) out.auto.push("Mountain Communion (you haven't moved this turn)");
      else if (!t) out.optional.push({ label: "Mountain Communion", reason: "Mountain Communion (you haven't moved this turn)" });
    }
    // Hermit, Unshaken Mind (8th): after you succeed on a Will save, the creature that forced it, on your next Stun Attack.
    if (aname === "Stun Attack" && has(actor, "Unshaken Mind") && levelIn(actor, "Monk") >= 8 && !out.auto.length)
      out.optional.push({ label: "Unshaken Mind", reason: "Unshaken Mind (it forced a Will save you made)" });
  } catch (err) { console.warn("Arneyan | save edges", err); }
  return out;
}

/** Remember a once-an-encounter edge as used (Signature Style). */
export async function spendEdge(actor, flag) {
  if (flag && actor?.isOwner) await actor.setFlag(SYS, flag, fightKey()).catch(() => null);
}
