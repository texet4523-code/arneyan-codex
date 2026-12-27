/**
 * The Warlock's Eldritch Blast and signature blast (Book III, Warlock and Eldritch Invocations, HB v0.10.103 on).
 *
 * Using Eldritch Blast opens one window: a plain blast, or a signature blast for 1 Patron Favour with up to one Shape and
 * one Mark you know (two Marks for a Pact of the Sculptor from 9th), and the option any Warlock has of spending 1 Patron
 * Favour so one target saves with Disadvantage. A signature blast can be free: a Sculptor's Signature Sculpt (once an
 * encounter, twice from 15th), Patron's Hand (10th, once per encounter). Its card carries the Reflex save at the Class
 * Save DC, the damage (with a Sculptor's Honed Blast and Agonising's Charisma twice over), the Shape's area to place,
 * and a button for each Mark's effect on a creature that failed. The Pact of the Blade's Eldritch Strike sends the same
 * signature blast through a hit on a Hex-Branded foe: the blast's damage with no save, its Mark saved against as usual.
 *
 * The Shapes and Marks known come from Eldritch Invocations (and a Path's own Mark, and every Shape for a Sculptor).
 * Each Mark's effect is on the Eldritch Blast feature's `applies`, named "Mark: <name>" (build/effects/approved.json).
 */
import { startReceipt, noteSpend, spentFlags, spendCard, costHtml } from "./usecard.mjs";
import { ARNEYAN } from "./config.mjs";
import { areaButton } from "./areas.mjs";
import { resolveFormula } from "./rolls.mjs";
import { pactKind, pactPath } from "./summons.mjs";
import { combatFor } from "./fight.mjs";

const SYS = "arneyan";
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const { DialogV2 } = foundry.applications.api;

/** The Shapes (the level each opens at) and the area each places. */
export const SHAPES = {
  Lance: { level: 1, area: { type: "line", size: 60, width: 5 } },
  Burst: { level: 6, area: { type: "circle", size: 10 } },
  Chain: { level: 6 },
  Long: { level: 1 },
  Cone: { level: 6, area: { type: "cone", size: 30, fromSelf: true } },
  Sigil: { level: 6 },
  Ricochet: { level: 1 },
  Halo: { level: 9 },
  Comet: { level: 9, area: { type: "circle", size: 15 } },
  Beam: { level: 9 },
  Wall: { level: 12, area: { type: "line", size: 30, width: 5 } }
};

/** The Marks (the level each opens at), and what each does beyond its effect: more damage, a type, a splash. */
export const MARKS = {
  Agonising: { level: 1, chaTwice: true, fullOnSave: true }, Repelling: { level: 1 }, Hellfire: { level: 1 }, Grasping: { level: 1 },
  Draining: { level: 1 }, Dread: { level: 1 }, Binding: { level: 1 }, Withering: { level: 1 }, Venom: { level: 1 },
  Rot: { level: 1, type: "necrotic" }, Sapping: { level: 1 }, Thunderclap: { level: 1, splash: "1d6" }, Gravity: { level: 1 },
  Puppeteer: { level: 1 }, Beacon: { level: 1 }, Mirror: { level: 1 }, Siphon: { level: 1 }, Blinding: { level: 9 }, Unweaving: { level: 9 }
};

/** Each Path's own Mark, known without an invocation. */
export const PATH_MARKS = { infernal: "Hellfire", abyss: "Dread", fey: "Grasping", goo: "Withering" };

const levelIn = (actor, cls) => Number([...(actor?.items ?? [])].find(i => i.type === "class" && i.name.startsWith(cls))?.system?.levels) || 0;
const feature = (actor, name) => [...(actor?.items ?? [])].find(i => ["ability", "feat"].includes(i.type) && i.name === name) ?? null;
const usesLeft = item => (item?.usesCount ? item.usesCount.value : 0);

/** What this Warlock knows and has for a blast: level, pact, path, Shapes, Marks, Patron Favour and the free sources. */
export function blastKit(actor) {
  const lvl = levelIn(actor, "Warlock");
  const kits = [...(actor?.items ?? [])].filter(i => i.type === "kit").map(i => i.name);
  const pact = pactKind(kits), path = pactPath(kits);
  const picked = new Set(feature(actor, "Eldritch Invocations")?.system?.optionChoice?.value ?? []);
  const shapes = Object.keys(SHAPES).filter(s => SHAPES[s].level <= lvl && (picked.has(s) || pact === "sculptor"));
  const marks = Object.keys(MARKS).filter(m => MARKS[m].level <= lvl && (picked.has(m) || PATH_MARKS[path] === m));
  return { lvl, pact, path, shapes, marks, twoMarks: pact === "sculptor" && lvl >= 9, honed: pact === "sculptor",
    favour: feature(actor, "Patron Favour"), sculpt: pact === "sculptor" ? feature(actor, "Signature Sculpt") : null,
    hand: feature(actor, "Patron's Hand"), bladeFree: pact === "blade" && lvl >= 9 ? feature(actor, "Pact improves") : null };
}

/** The blast's damage: its dice at this level, Honed Blast's Charisma (Sculptor), Agonising's Charisma twice. Pure. */
export function blastFormula(dice, cha, { honed = false, marks = [] } = {}) {
  const parts = [String(dice || "1d8")];
  if (honed && cha) parts.push(`${cha}`);
  if (marks.some(m => MARKS[m]?.chaTwice) && cha) parts.push(`${2 * cha}`);
  return parts.join(" + ");
}

/** What a choice costs in Patron Favour: 1 for a signature blast (unless a free source pays it), 1 for the Disadvantage. Pure. */
export function blastCost({ signature = false, free = "", disadvantage = false } = {}) {
  return (signature && !free ? 1 : 0) + (disadvantage ? 1 : 0);
}

/** The Eldritch Blast feature of a Warlock. */
export const blastItem = actor => feature(actor, "Eldritch Blast");

/**
 * Use Eldritch Blast: ask, pay, post the card. `strike`: Eldritch Strike through a hit on `target` (a signature blast,
 * no save against its damage, Long can't be used). Returns the card, or null.
 */
export async function useBlast(item, event, { strike = false, target = null } = {}) {
  const actor = item?.actor;
  if (!actor) return null;
  const k = blastKit(actor);
  const favourLeft = usesLeft(k.favour);
  const free = [k.sculpt && usesLeft(k.sculpt) > 0 && !strike ? ["sculpt", `Signature Sculpt (free, ${usesLeft(k.sculpt)} left this encounter)`] : null,
    k.hand && usesLeft(k.hand) > 0 ? ["hand", "Patron's Hand (free, once per encounter)"] : null,
    strike && k.bladeFree && usesLeft(k.bladeFree) > 0 ? ["blade", "Pact improves (free, once per encounter)"] : null].filter(Boolean);
  const shapes = strike ? k.shapes.filter(s => s !== "Long") : k.shapes;
  const opt = (list, none) => [`<option value="">${none}</option>`, ...list.map(x => `<option value="${esc(x)}">${esc(x)}</option>`)].join("");
  const content = `<div class="arn-blast">
    <p>${strike ? `Eldritch Strike on ${esc(target?.name ?? "your branded foe")}: your signature blast through the blade. It takes the blast's damage with no save, and saves against its Mark as usual.` : `Patron Favour: ${favourLeft}${k.favour?.usesCount ? ` of ${k.favour.usesCount.max}` : ""}.`}</p>
    ${strike ? "" : `<label class="arn-field"><input type="checkbox" name="signature"> Signature blast (1 Patron Favour): a Shape and a Mark</label>`}
    <label class="arn-field">Shape <select name="shape">${opt(shapes, "None")}</select></label>
    <label class="arn-field">Mark <select name="mark">${opt(k.marks, "None")}</select></label>
    ${k.twoMarks ? `<label class="arn-field">Second Mark (Sculpted Space) <select name="mark2">${opt(k.marks, "None")}</select></label>` : ""}
    ${free.length ? `<label class="arn-field">Pay for it with <select name="free"><option value="">Patron Favour</option>${free.map(([v, l]) => `<option value="${v}">${esc(l)}</option>`).join("")}</select></label>` : ""}
    ${strike ? "" : `<label class="arn-field"><input type="checkbox" name="dis"> One target saves with Disadvantage (1 Patron Favour)</label>`}
    ${k.honed ? `<p class="arn-tiny arn-muted">Honed Blast: your Charisma modifier is in the damage.${k.lvl >= 7 ? " Twin Bolt: a plain blast may target two creatures, each saving on its own." : ""}${k.twoMarks ? " Sculpted Space: spare creatures you choose in any Shape that covers an area (Lance, Burst, Cone, Comet or Wall)." : ""}</p>` : ""}
  </div>`;
  const pick = await DialogV2.wait({ window: { title: strike ? "Eldritch Strike" : "Eldritch Blast", icon: "fa-solid fa-meteor" }, classes: ["arneyan"], position: { width: 440 }, content,
    buttons: [{ action: "ok", label: strike ? "Strike" : "Blast", default: true, callback: (ev, btn) => {
      const f = btn.form.elements;
      return { signature: strike || !!f.signature?.checked, shape: f.shape?.value ?? "", mark: f.mark?.value ?? "", mark2: f.mark2?.value ?? "", free: f.free?.value ?? "", dis: !!f.dis?.checked };
    } }, { action: "cancel", label: "Cancel" }], rejectClose: false }).catch(() => null);
  if (!pick || typeof pick !== "object") return null;
  // A Shape or Mark is a signature blast's.
  if (!pick.signature && (pick.shape || pick.mark || pick.mark2)) pick.signature = true;
  const marks = [...new Set([pick.mark, pick.mark2].filter(Boolean))];
  if (!pick.signature) pick.free = "";
  const cost = blastCost({ signature: pick.signature, free: pick.free, disadvantage: pick.dis });
  if (cost > favourLeft) { ui.notifications.warn(`${actor.name} has ${favourLeft} Patron Favour; that blast costs ${cost}.`); return null; }
  // Pay: the free source's use, then the Favour.
  const freeItem = { sculpt: k.sculpt, hand: k.hand, blade: k.bladeFree }[pick.free] ?? null;
  // The Favour first (it may ask about Luck and be cancelled), then the free source (checked above to have a use).
  const receipt = startReceipt(k.favour, freeItem);
  const before = k.favour?.usesCount ?? null;
  if (cost && !(await k.favour._spendUses(cost))) return null;
  // The cost line (R-F67): the Favour and what's left, or the free source that paid for the signature.
  const paid = cost ? k.favour._costLine(before, cost, { extra: freeItem ? [`${freeItem.name} for the signature`] : [] })
    : freeItem ? `Cost: ${freeItem.name}, no Patron Favour` : "No cost";
  if (freeItem && !(await freeItem._spendUses(1))) return null;
  // Siphon gives a Favour back once per encounter (its button on the card).
  return blastCard(actor, item, { ...pick, marks, cost, paid, receipt, strike, target, k });
}

/** The card: save, damage, area, and the Marks' buttons. */
async function blastCard(actor, item, { signature, shape, marks, paid, receipt, dis, strike, target, k }) {
  const cl = k.lvl || Number(actor.system?.level) || 1;
  const data = { ...(actor.getRollData?.() ?? {}), cl };
  const dice = resolveFormula(String(item.system.damage || "1d8"), data).replace(/\s+/g, "");
  const cha = Number(actor.system?.abilities?.cha?.mod) || 0;
  const formula = blastFormula(dice, cha, { honed: k.honed, marks });
  const type = marks.map(m => MARKS[m]?.type).find(Boolean) || "force";
  const dc = actor.system?.classDC ?? "";
  const lines = [];
  if (signature) lines.push(`Signature blast${shape ? `: ${esc(shape)}` : ""}${marks.length ? `, ${marks.map(esc).join(" and ")}` : ""}.`);
  if (dis) lines.push("One target of your choice makes its save with Disadvantage.");
  if (shape) {
    const t = (feature(actor, "Eldritch Invocations")?.system?.optionChoice?.options ?? []).find(o => o.name === shape)?.text;
    if (t) lines.push(`${esc(shape)}: ${esc(t.replace(/\s*\(Shapes[^)]*\)\s*$/, ""))}`);
    if (strike) lines.push("Through the blade: a Burst is centred on the target and spares you; a Lance runs on from it, away from you; a Chain leaps from it.");
  }
  for (const m of marks) {
    const t = (feature(actor, "Eldritch Invocations")?.system?.optionChoice?.options ?? []).find(o => o.name === m)?.text;
    if (t) lines.push(`${esc(m)} (on a failed save): ${esc(t.replace(/\s*\(Marks[^)]*\)\s*$/, ""))}`);
  }
  if (marks.some(m => MARKS[m]?.fullOnSave)) lines.push("Agonising: a creature that saves still takes full damage (use Apply damage, not half).");
  const buttons = [];
  if (strike) buttons.push(`<p class="arn-card-meta">${esc(target?.name ?? "The branded foe")} takes the blast's damage with no save${marks.length ? `, and saves against ${marks.length > 1 ? "its Marks" : "its Mark"} (Reflex DC ${dc})` : ""}.</p>`);
  const area = !!(shape && SHAPES[shape]?.area);
  if (strike && area) buttons.push(`<p class="arn-card-meta">Other creatures in the ${esc(shape)} save as normal.</p>`);
  if (!strike || marks.length || area) buttons.push(`<button type="button" class="arn-save-btn" data-save="ref" data-dc="${dc}" data-source="Eldritch Blast"><i class="fa-solid fa-shield-halved"></i> Reflex save DC ${dc}</button>`);
  buttons.push(`<button type="button" class="arn-inline arn-inline-damage" data-formula="${esc(formula)}" data-type="${esc(type)}" data-spell="Eldritch Blast"><i class="fa-solid fa-burst"></i> Roll damage: ${esc(formula)} ${esc(ARNEYAN.damageTypes[type] ?? type)}</button>`);
  if (shape && SHAPES[shape]?.area) {
    const pseudo = { name: `Eldritch Blast (${shape})`, system: { template: SHAPES[shape].area, save: "ref", damageType: type, saveEffect: marks.some(m => MARKS[m]?.fullOnSave) ? "" : "Half damage" } };
    buttons.push(areaButton(pseudo, { actor, dc, cl, formula, itemUuid: item.uuid }));
  }
  (item.system.applies ?? []).forEach((e, i) => {
    const m = String(e.name ?? "").replace(/^Mark:\s*/, "");
    if (marks.includes(m)) buttons.push(`<button type="button" class="arn-apply-effect" data-item-uuid="${item.uuid}" data-index="${i}" data-cl="${cl}"><i class="fa-solid fa-wand-sparkles"></i> Failed: apply ${esc(e.name)} to targets</button>`);
  });
  if (marks.includes("Thunderclap")) buttons.push(`<button type="button" class="arn-inline arn-inline-damage" data-formula="1d6" data-type="thunder"><i class="fa-solid fa-burst"></i> Thunderclap: 1d6 thunder to each other creature within 5ft (no save)</button>`);
  if (marks.includes("Draining")) lines.push("Draining: you gain temporary HP equal to the damage dealt to a creature that failed (the Temp HP button on the damage card, on yourself).");
  if (marks.includes("Siphon")) buttons.push(`<button type="button" class="arn-blast-siphon" data-actor-uuid="${esc(actor.uuid)}"><i class="fa-solid fa-hand-holding-droplet"></i> Siphon: regain 1 Patron Favour (once per encounter, on a failed save)</button>`);
  return ChatMessage.create({ speaker: ChatMessage.getSpeaker({ actor }),
    content: `<div class="arn-card">${item._cardHead(strike ? "Eldritch Strike" : "Eldritch Blast")}${costHtml(paid)}${lines.length ? `<p>${lines.join("</p><p>")}</p>` : ""}${buttons.join("")}</div>`,
    flags: { [SYS]: { itemUuid: item.uuid, blast: { shape, marks, strike }, ...spentFlags(receipt) } } });
}

/** Siphon: 1 Patron Favour back, once per encounter. */
async function siphon(actor) {
  const k = blastKit(actor);
  const fav = k.favour;
  if (!fav?.usesCount) return ui.notifications.warn(`${actor.name} has no Patron Favour feature.`);
  // Once per encounter: out of an encounter there's nothing to count against.
  const stamp = combatFor(actor)?.id ?? "";
  if (stamp && actor.getFlag(SYS, "siphonIn") === stamp) return ui.notifications.info("Siphon works only once per encounter.");
  const { value, max } = fav.usesCount;
  if (value >= max) return ui.notifications.info(`${actor.name}'s Patron Favour is already full.`);
  const receipt = startReceipt(fav);
  if (stamp) {
    noteSpend(fav, { t: "flag", uuid: actor.uuid, key: "siphonIn", was: actor.getFlag(SYS, "siphonIn") ?? null, now: stamp });
    await actor.setFlag(SYS, "siphonIn", stamp);
  }
  await fav.update({ "system.uses.value": value + 1 });
  noteSpend(fav, { t: "uses", uuid: fav.uuid, n: -1, label: fav.usesCount?.label ?? "Patron Favour" });
  return spendCard(fav, { title: "Siphon", cost: "No cost", text: `${actor.name} regains 1 Patron Favour (${value + 1} of ${max}). Once per encounter.`, receipt });
}

export function registerBlast() {
  Hooks.on("renderChatMessageHTML", (message, html) => {
    html.querySelectorAll?.(".arn-blast-siphon").forEach(btn => btn.addEventListener("click", async ev => {
      ev.preventDefault();
      const actor = await fromUuid(btn.dataset.actorUuid).catch(() => null);
      if (!actor?.isOwner) return ui.notifications.warn("Only the Warlock's player can use that.");
      btn.disabled = true;
      await siphon(actor);
    }));
  });
}
