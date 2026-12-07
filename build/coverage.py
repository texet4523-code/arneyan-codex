#!/usr/bin/env python3
"""Coverage checker (R-F67, K381): the books' sources against the system's compendiums.

Reads the books (rules_src in the wiki repo) on their own, without the build's parsers, so a book entry the build
skips shows up here. Reports:
  1. Missing: in the books, not in Foundry (class features, kits and their features, spells, monsters).
  2. Differs: a class feature whose compendium text no longer matches the book's words (with the differences).
  3. By hand: a class or kit feature whose words say it does something you use (an action, a cost, uses, a save, a
     summon) but has no button, rule, uses, save, damage or code behind it.
Writes build/coverage_report.md and prints a one-line summary per section (posted on each sync row).

Run: python3 build/coverage.py [path to rules_src]   (default: $ARNEYAN_WIKI/rules_src, else ../arneyan-wiki/rules_src)
"""
import difflib
import glob
import html
import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
# The books as the build reads them (booksite.wiki_root): ARNEYAN_WIKI, or the wiki checked out next to this repo.
SRC = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.environ.get("ARNEYAN_WIKI") or os.path.join(os.path.dirname(ROOT), "arneyan-wiki"), "rules_src")
PACKS = os.path.join(ROOT, "packs-src")
OUT = os.path.join(ROOT, "build", "coverage_report.md")


def norm(s):
    """Lower case, no markup, no punctuation, single spaces: for comparing names and text."""
    s = html.unescape(re.sub(r"<[^>]+>", " ", str(s or "")))
    s = s.replace("’", "'").replace("‘", "'").replace("“", '"').replace("”", '"').replace("×", "x").replace("−", "-")
    s = re.sub(r"[*_`#>|]", " ", s)
    s = re.sub(r"[^a-z0-9' ]+", " ", s.lower())
    return re.sub(r"\s+", " ", s).strip()


def key(name):
    """A name as both sides write it: no parenthetical, no 'the', no punctuation."""
    n = re.sub(r"\([^)]*\)", "", str(name or ""))
    return re.sub(r"^the ", "", norm(n))


def pack(d):
    out = []
    for f in glob.glob(os.path.join(PACKS, d, "*.json")):
        try:
            j = json.load(open(f, encoding="utf-8"))
        except Exception:
            continue
        if isinstance(j, dict) and j.get("name") and isinstance(j.get("system"), dict):
            out.append(j)
    return out


def read(path):
    try:
        return open(path, encoding="utf-8").read()
    except FileNotFoundError:
        return ""


# ---------- the books ----------

LEVEL = re.compile(r"^\*\*\d+(st|nd|rd|th) Level\*\*$")
BOLD = re.compile(r"^\*\*([^*]+?)\*\*\s*$")
KIT = re.compile(r"^## \*\*Kit: ([^*]+?)\*\*")
KITFEAT = re.compile(r"^- \*\*(Kit Feature|Lasting Work|Great Work|[A-Z][A-Za-z ]+?) \((\d+)(?:st|nd|rd|th)\):\*\*\s*([^:]+):")
CLASS_SPELL = re.compile(r"^([A-Z][A-Za-z' -]+?) \((\d)(?:st|nd|rd|th); [A-Z][a-z]+")


def book_classes(text):
    """{class: [(feature, book text)]} from each class's Class Abilities, and {class: {kit: [features]}}."""
    feats, kits = {}, {}
    for part in re.split(r"<!-- CLASS: ", text)[1:]:
        cls, _, body = part.partition(" -->")
        cls = cls.strip()
        feats[cls], kits[cls] = [], {}
        in_abilities, cur, buf, kit = False, None, [], None
        for line in body.splitlines():
            s = line.strip()
            if s.startswith("# "):
                if cur:
                    feats[cls].append((cur, " ".join(buf)))
                cur, buf = None, []
                in_abilities = "Class Abilities" in s
                kit = None
                continue
            m = KIT.match(s)
            if m:
                kit = m.group(1).strip()
                kits[cls][kit] = []
                continue
            if s.startswith("## ") and kit:
                kit = None
            if kit:
                m = KITFEAT.match(s)
                if m:
                    kits[cls][kit].append((m.group(1).strip(), m.group(3).strip()))
                continue
            if not in_abilities:
                continue
            if LEVEL.match(s):
                continue
            m = BOLD.match(s)
            if m and not s.startswith("**Level"):
                if cur:
                    feats[cls].append((cur, " ".join(buf)))
                cur, buf = m.group(1).strip(), []
                continue
            if cur and s and not s.startswith("|") and not s.startswith("*") or (cur and s.startswith("- ")):
                buf.append(s)
        if cur:
            feats[cls].append((cur, " ".join(buf)))
    return feats, kits


def book_spells(hb4, hb3):
    names = set(re.findall(r"<th><strong>([^<]+)</strong><br", hb4))
    for line in hb3.splitlines():
        m = CLASS_SPELL.match(line.strip())
        if m:
            names.add(m.group(1).strip())
    return names


def book_monsters():
    out = set()
    for f in glob.glob(os.path.join(SRC, "MT", "*.txt")):
        for line in read(f).splitlines():
            if line.startswith("= "):
                out.add(line[2:].split("|")[0].strip())
    return out


# ---------- the checks ----------

USE = re.compile(r"\bas (your|part of your) action\b|\bonce per (round|encounter|day|week)\b|\b(once|twice|\w+ times) (per|a) day\b|"
                 r"\bspend(s|ing)? \d|\bspend (a|an|one|your)\b|\bsave against\b|\bmakes? an? (fortitude|reflex|will) save\b|"
                 r"\b(call|summon)s? (a|an|one|two|your)\b|\bout of turn\b", re.I)


def has_build(sysd, name, code):
    """A button, rule, uses, save, damage, a switch, or code that names it."""
    if sysd.get("activities") or sysd.get("rules") or sysd.get("applies") or sysd.get("auras"):
        return True
    u = sysd.get("uses") or {}
    if (u.get("max") not in (0, "0", "", None)) or u.get("formula") or u.get("pool"):
        return True
    if sysd.get("save") or sysd.get("damage") or sysd.get("toggle") or sysd.get("optionChoice") or sysd.get("abilityChoice"):
        return True
    return bool(name) and name.lower() in code


def main():
    hb3 = read(os.path.join(SRC, "HB", "III_Classes.md"))
    hb4 = read(os.path.join(SRC, "HB", "IV_Spellcasting.md"))
    meta = {}
    try:
        meta = json.load(open(os.path.join(SRC, "meta.json")))
    except Exception:
        pass
    feats, kits = book_classes(hb3)
    code = " ".join(read(f) for f in glob.glob(os.path.join(ROOT, "arneyan", "module", "*.mjs"))).lower()
    acts = json.load(open(os.path.join(ROOT, "build", "data", "activities.json"), encoding="utf-8"))
    act_keys = {k.split("|")[0].lower() for k in acts}

    cf = pack("class-features")
    by_class = {}
    for i in cf:
        d = by_class.setdefault(i["system"].get("className", ""), {})
        d.setdefault(key(i["name"]), i)
        d[norm(i["name"])] = i   # "Pact Summons (Pact of the Chain)" and "Pact Summons (Tier 4)" are two features
    kp = pack("kits")
    kit_by = {}
    for k in kp:
        n = k["name"]
        cls = re.search(r"\(([^()]+)\)\s*$", n)
        kit_by[(key(re.sub(r"\s*\([^()]+\)\s*$", "", n)), (cls.group(1) if cls else k["system"].get("className", "")).lower())] = k

    missing, stale, byhand = [], [], []

    # 1 and 2: class features
    for cls, rows in feats.items():
        have = by_class.get(cls, {})
        for name, text in rows:
            it = have.get(norm(name)) or have.get(key(name))
            if not it:
                missing.append(("Class feature", cls, name))
                continue
            # The book's text runs on into one-line features written as bullets ("- **Sixth Sense:** ..."): it stops
            # at the first bullet named after another of the class's features.
            parts = re.split(r"(?=- \*\*[^*]+?:\*\*)", text)
            keep = []
            for ptxt in parts:
                lab = re.match(r"- \*\*([^*]+?):\*\*", ptxt)
                if keep and lab and key(lab.group(1)) in have and key(lab.group(1)) != key(name):
                    break
                keep.append(ptxt)
            a, b = norm(" ".join(keep)), norm(it["system"].get("description", ""))
            if a and b and a.replace(" ", "") != b.replace(" ", ""):
                sm = difflib.SequenceMatcher(None, a, b, autojunk=False)
                where = [(t, a[i1:i2].strip()[:70], b[j1:j2].strip()[:70]) for t, i1, i2, j1, j2 in sm.get_opcodes() if t != "equal"][:3]
                stale.append((cls, name, round(sm.ratio(), 2), where))
            d = it["system"].get("description", "")
            if USE.search(re.sub(r"<[^>]+>", " ", d)) and not has_build(it["system"], it["name"], code) and key(it["name"]) not in {key(x) for x in act_keys}:
                byhand.append(("Class feature", cls, it["name"]))

    # 1: kits and their features
    for cls, ks in kits.items():
        for kit, fnames in ks.items():
            k = kit_by.get((key(kit), cls.lower()))
            if not k:
                missing.append(("Kit", cls, kit))
                continue
            have = {key(f.get("name")): f for f in k["system"].get("features", [])}
            for label, fn in fnames:
                # "Lasting Work (10th): Permanent Infusion" is the feature "Lasting Work: Permanent Infusion"; a Great
                # Work is the feature "Great Work".
                if key(fn) not in have and not any(h.endswith(" " + key(fn)) for h in have) and not (label != "Kit Feature" and key(label) in have):
                    missing.append(("Kit feature", f"{kit} ({cls})", fn))
            for f in k["system"].get("features", []):
                d = re.sub(r"<[^>]+>", " ", f.get("description", ""))
                if USE.search(d) and not has_build(f, f.get("name"), code) and f"{f.get('name', '')}|{k['name']}".lower() not in {x.lower() for x in acts}:
                    byhand.append(("Kit feature", k["name"], f.get("name")))

    # 1: spells and monsters
    sp = {key(s["name"]) for s in pack("spells")}
    for n in sorted(book_spells(hb4, hb3)):
        if key(n) not in sp and key(re.sub(r"^[A-Z][a-z]+'s ", "", n)) not in sp:
            missing.append(("Spell", "", n))
    mo = {key(m["name"]) for m in pack("monsters")}
    for n in sorted(book_monsters()):
        if key(n) not in mo:
            missing.append(("Monster", "", n))

    # the report
    vers = {b.get("id"): b.get("ver") for b in meta.get("books", []) if isinstance(b, dict)}
    ver = ", ".join(f"{k} {v}" for k, v in vers.items() if k in ("HB", "MT") and v) or "the books"
    lines = [f"# Coverage report ({ver})", "",
             "R-F67 (K381): the books' sources against the compendiums. Generated by build/coverage.py; don't edit by hand.", "",
             f"- **Missing from Foundry:** {len(missing)}",
             f"- **Text that differs:** {len(stale)} class features read differently from the book",
             f"- **By hand:** {len(byhand)} features whose words say you use them, with no button, rule, uses or code", ""]
    lines += ["## 1. Missing from Foundry", ""] + ([f"- {k}: {f'{c}: ' if c else ''}{n}" for k, c, n in missing] or ["- None."]) + [""]
    def show(where):
        return "; ".join(f'book "{x}" / Foundry "{y}"' if t == "replace" else (f'only in the book: "{x}"' if t == "delete" else f'only in Foundry: "{y}"') for t, x, y in where)
    lines += ["## 2. Text that differs from the book (similarity, 1 = the same; the first differences)", "",
              "Some are the checker reading a neighbouring line into the feature: judge each by its differences.", ""]
    lines += [f"- {c}: {n} ({r}): {show(w)}" for c, n, r, w in sorted(stale, key=lambda x: x[2])] or ["- None."]
    lines += [""]
    lines += ["## 3. By hand (no button, rule, uses or code)", ""] + ([f"- {k}: {c}: {n}" for k, c, n in byhand] or ["- None."]) + [""]
    open(OUT, "w", encoding="utf-8").write("\n".join(lines))
    print(f"Coverage: {len(missing)} missing, {len(stale)} differ, {len(byhand)} by hand ({os.path.relpath(OUT, ROOT)})")
    return 0


if __name__ == "__main__":
    sys.exit(main())
