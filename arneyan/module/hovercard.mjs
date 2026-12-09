/**
 * The hover card for rules terms (text.mjs glossaryTerms marks them <span class="arn-term" data-term="...">): the
 * book's entry, and "Read more" opening the rule on the wiki in a new tab (Kieran, 9 Dec). Anywhere: sheets, item
 * sheets, chat cards, journals. Hover, or tap on a touch screen; the card stays while the pointer is on it, so its link
 * can be clicked.
 */
import { GLOSSARY } from "./glossary-data.mjs";
import { conditionIdFor, putCondition, selectedThenTargeted } from "./gmqol.mjs";

const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

/** The card's HTML for a term. A condition's card has an Apply button (`condition`: its id). Pure, for tests. */
export function termCard(key, condition = null) {
  const g = Object.hasOwn(GLOSSARY, key ?? "") ? GLOSSARY[key] : null;
  if (!g) return "";
  const lines = String(g.d).split(/\n| · /).map(x => x.trim()).filter(Boolean);
  return `<small>${esc(g.s)}</small><b>${esc(key)}</b>${lines.map(x => `<p>${esc(x)}</p>`).join("")}`
    + (condition ? `<button type="button" class="arn-hc-apply" data-condition="${esc(condition)}" data-tooltip="On the selected tokens (or the targeted ones). Ctrl-clicking the word does the same."><i class="fa-solid fa-circle-plus" inert></i> Apply to selected</button>` : "")
    + `<a class="arn-hc-more" href="${esc(g.url)}" target="_blank" rel="noopener">Read more on the wiki <i class="fa-solid fa-arrow-up-right-from-square" inert></i></a>`;
}

/** A term that is a condition (its card can apply it). */
const termCondition = key => (GLOSSARY[key]?.s === "Conditions" ? conditionIdFor(key) : null);

export function registerHovercards() {
  let card = null, owner = null, hideT = 0;
  const hide = () => { card?.classList.remove("on"); owner = null; };
  const later = () => { clearTimeout(hideT); hideT = setTimeout(hide, 250); };
  const show = el => {
    const html = termCard(el.dataset.term, termCondition(el.dataset.term));
    if (!html) return;
    clearTimeout(hideT);
    if (!card) {
      card = document.createElement("div");
      card.className = "arn-hovercard";
      card.addEventListener("mouseenter", () => clearTimeout(hideT));
      card.addEventListener("mouseleave", later);
      card.addEventListener("click", ev => {
        const b = ev.target.closest?.(".arn-hc-apply");
        if (b) { ev.preventDefault(); putCondition(selectedThenTargeted(), b.dataset.condition).catch(err => console.warn("Arneyan | condition", err)); }
      });
      document.body.append(card);
    }
    if (owner !== el) card.innerHTML = html;
    owner = el;
    card.classList.add("on");
    const r = el.getBoundingClientRect(), w = card.offsetWidth, h = card.offsetHeight;
    const left = Math.max(8, Math.min(window.innerWidth - w - 8, r.left));
    const top = r.bottom + 6 + h > window.innerHeight - 8 ? Math.max(8, r.top - h - 6) : r.bottom + 6;
    card.style.left = `${left}px`;
    card.style.top = `${top}px`;
  };
  document.addEventListener("mouseover", ev => {
    const el = ev.target?.closest?.(".arn-term");
    if (el) show(el);
    // A sheet that re-rendered under the pointer took its term away without a mouseout: let the card go.
    else if (card?.classList.contains("on") && !card.contains(ev.target) && !owner?.isConnected) later();
  });
  document.addEventListener("mouseout", ev => {
    const el = ev.target?.closest?.(".arn-term");
    if (el && !el.contains(ev.relatedTarget)) later();
  });
  // Touch: a tap shows it, a tap elsewhere hides it.
  document.addEventListener("click", ev => {
    const el = ev.target?.closest?.(".arn-term");
    // Ctrl-click (Cmd on a Mac) a condition: on the selected tokens (R-F80).
    const cond = el && (ev.ctrlKey || ev.metaKey) ? termCondition(el.dataset.term) : null;
    if (cond) { ev.preventDefault(); ev.stopPropagation(); putCondition(selectedThenTargeted(), cond).catch(err => console.warn("Arneyan | condition", err)); return; }
    if (el && window.matchMedia?.("(hover: none)")?.matches) { ev.preventDefault(); ev.stopPropagation(); show(el); return; }
    if (card && !card.contains(ev.target)) hide();
  }, true);
}
