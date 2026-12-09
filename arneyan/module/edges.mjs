/**
 * Disadvantage a creature puts on the saves it forces (QoL Batch D). A feature's save card asks for the save with
 * Disadvantage when the book says it has it and the system can tell (a Dossier on the target, with Marked for Death);
 * when it's the player's call, the card offers a second button. HB v0.10.165 to 0.10.168 (the Advantage sweep) took
 * Sanctioned Strike's, Signature Style's, Mountain Communion's and Unshaken Mind's Disadvantage away: what they do now
 * goes on the card as `notes`.
 *
 * saveEdges(actor, item, act, target) → { auto: [reasons], optional: [{ label, reason, flag }], notes: [text] }. Never throws.
 */

import { markedBy } from "./turns.mjs";

const SYS = "arneyan";
const features = actor => [...(actor?.items ?? [])].filter(i => ["ability", "feat"].includes(i.type));
const has = (actor, name) => features(actor).some(i => i.name === name);
const levelIn = (actor, cls) => Number([...(actor?.items ?? [])].find(i => i.type === "class" && i.name.startsWith(cls))?.system?.levels) || 0;
export const fightKey = () => (game.combat?.started ? game.combat.id : "none");

export function saveEdges(actor, item, act, target) {
  const out = { auto: [], optional: [], notes: [] };
  try {
    if (!actor || !item) return out;
    const name = item.name, aname = act?.name ?? "";
    if (name === "Death Attack") {
      const dossier = !!target && markedBy(target, actor, "Dossier");
      // Marked for Death (20th): a creature you have a Dossier on saves with Disadvantage.
      if (dossier && has(actor, "Marked for Death")) out.auto.push("Marked for Death (your Dossier)");
      // Guild Crow, Sanctioned Strike (HB v0.10.165): a contract target (a Dossier) needs only one study, and on a
      // successful save it is Bleeding.
      if (has(actor, "Sanctioned Strike") && (dossier || !target)) out.notes.push(`Sanctioned Strike${dossier ? "" : " (a contract or Case Target)"}: one study is enough for a Death Attack, from 1st level; if it succeeds on its save, it is also Bleeding.`);
      // Signature Style (15th, HB v0.10.168): in your signature style, a target up to your Assassin level + 4.
      if (has(actor, "Signature Style")) out.notes.push(`Signature Style: in your signature style, Death Attack works on a target up to Level ${levelIn(actor, "Assassin") + 4} (your Assassin level + 4).`);
    }
  } catch (err) { console.warn("Arneyan | save edges", err); }
  return out;
}

/** Remember a once-an-encounter edge as used (Signature Style). */
export async function spendEdge(actor, flag) {
  if (flag && actor?.isOwner) await actor.setFlag(SYS, flag, fightKey()).catch(() => null);
}
