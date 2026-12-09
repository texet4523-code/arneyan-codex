"""Rules terms with a hover card (Kieran, 9 Dec: "hovercard tool tips and read more for key words like restrained that
comes under another rule and a read more that takes you to it on the wiki"). The same terms and words as the wiki's own
hover cards (its rules/glossary.json, built from the Core Rules by the wiki's rules_build.py, C40): conditions, the rules
terms (Advantage, rider, Class Save DC...), and the glossary's multi-word entries (combat manoeuvres, traits). Each card
is the book's entry word for word, and "Read more" opens the rule on the wiki. Writes arneyan/module/glossary-data.mjs."""
import json, os, re
import booksite

HERE = os.path.dirname(__file__)
DEST = os.path.join(HERE, "..", "arneyan", "module", "glossary-data.mjs")
WIKI = "https://arneyan-wiki.pages.dev/#/rules/book/HB/"


def slug(s):
    """The wiki's own anchor slug (rules_build.py slug)."""
    return re.sub(r"^-|-$", "", re.sub(r"[^a-z0-9]+", "-", s.lower().replace("'", "").replace("’", "")))


def section_text(md, name):
    """A Core Rules section's bullets, as plain lines ("See Prone, above" points at it)."""
    out, on = [], False
    for line in md.split("\n"):
        h = re.match(r"^#{1,3}\s*\**(.+?)\**\s*$", line)
        if h:
            if on:
                break
            on = h.group(1).strip() == name
            continue
        m = re.match(r"^- (.+)$", line.strip()) if on else None
        if m:
            out.append(re.sub(r"\*\*(.*?)\*\*", r"\1", m.group(1)).strip())
    return out


def build():
    src = os.path.join(booksite.wiki_root(), "public", "rules", "glossary.json")
    gl = json.load(open(src, encoding="utf-8"))
    codex = open(booksite.path("HB", "I_Codex.md"), encoding="utf-8").read()
    entries, forms = {}, []
    for key, v in gl.items():
        text, sec, link = v.get("d", ""), v.get("s", ""), v.get("a") or "the-core-rules/" + slug(v.get("s", ""))
        # "See Prone, above": the card carries that section instead, and Read more opens it.
        see = re.match(r"^See ([A-Z][\w &'-]+), above\.?", text)
        if see:
            lines = section_text(codex, see.group(1))
            if lines:
                text = "\n".join(lines) + text[see.end():].replace(" · ", "\n", 1)
                link = "the-core-rules/" + slug(see.group(1))
        entries[key] = {"d": text, "s": re.sub(r" — .*", "", sec), "url": WIKI + link}
        # Which words get a card: the wiki's rule (rules.js prep). Not the Save DCs: Foundry's own enricher turns "Class Save
        # DC, using Strength" into the number, and needs the words in one piece.
        if key in ("Class Save DC", "Ancestry Save DC"):
            continue
        if v.get("f"):
            forms += [(f, key) for f in v["f"]]
        elif sec == "Conditions":
            forms += [(p.strip(), key) for p in key.split("/")]
        elif re.search(r"\s|-", key) and not re.match(r"^\d", key):
            forms.append((key, key))
    forms = sorted(set(forms), key=lambda f: (-len(f[0]), f[0]))
    with open(DEST, "w", encoding="utf-8") as fh:
        fh.write("// Built by build/build_glossary.py from the wiki's rules glossary (the Core Rules). Don't edit by hand.\n")
        fh.write("export const GLOSSARY = " + json.dumps(entries, ensure_ascii=False, indent=1, sort_keys=True) + ";\n")
        fh.write("export const GLOSSARY_FORMS = " + json.dumps(forms, ensure_ascii=False) + ";\n")
    return len(entries), len(forms)


if __name__ == "__main__":
    print(build())
