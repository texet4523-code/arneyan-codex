"""Shared helpers for turning the Arneyan book sources into Foundry documents."""
import hashlib, html, json, os, re

OUT = os.path.join(os.path.dirname(__file__), "..", "packs-src")
STATS = {}

def fid(*parts):
    """Deterministic 16-character Foundry id."""
    h = hashlib.sha1("|".join(parts).encode()).hexdigest()
    alphabet = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789"
    n = int(h, 16)
    s = ""
    for _ in range(16):
        n, r = divmod(n, len(alphabet))
        s += alphabet[r]
    return s

def esc(t):
    return html.escape(t, quote=False)

def fix(t):
    t = re.sub(r"\bCK\b", "GM", t)
    return t

def md_inline(t):
    """Markdown inline (**bold**, *italic*) to HTML."""
    t = esc(fix(t))
    t = re.sub(r"\*\*\*(.+?)\*\*\*", r"<strong><em>\1</em></strong>", t)
    t = re.sub(r"\*\*(.+?)\*\*", r"<strong>\1</strong>", t)
    t = re.sub(r"(?<![\w*])\*(?!\s)(.+?)(?<!\s)\*(?![\w*])", r"<em>\1</em>", t)
    return t

def runs_html(p):
    out = []
    for r in p.runs:
        t = esc(fix(r.text))
        if not t:
            continue
        if r.bold and r.italic:
            t = f"<strong><em>{t}</em></strong>"
        elif r.bold:
            t = f"<strong>{t}</strong>"
        elif r.italic:
            t = f"<em>{t}</em>"
        out.append(t)
    s = "".join(out)
    s = s.replace("</strong><strong>", "").replace("</em><em>", "")
    return s.strip()

def table_html(rows, cls="arn-table"):
    if not rows:
        return ""
    h = f'<table class="{cls}"><thead><tr>' + "".join(f"<th>{esc(fix(c))}</th>" for c in rows[0]) + "</tr></thead><tbody>"
    for r in rows[1:]:
        h += "<tr>" + "".join(f"<td>{esc(fix(c))}</td>" for c in r) + "</tr>"
    return h + "</tbody></table>"

# One rule book, step 2 (K318, K333): the books are read straight from their Markdown, through pandoc's document tree
# (books_md.py writes one JSON tree per book or class), not through Word copies. The readers see what they saw before:
# ("p", paragraph, info) and ("table", rows), a paragraph with .text, .style.name and .runs (.text, .bold, .italic).

def book(path):
    """A book's pandoc document tree (books_md.py wrote it)."""
    with open(path, encoding="utf-8") as f:
        return json.load(f)

class Run:
    __slots__ = ("text", "bold", "italic")
    def __init__(self, text, bold, italic): self.text, self.bold, self.italic = text, bold, italic

class Style:
    def __init__(self, name): self.name = name

class Para:
    def __init__(self, runs, style): self.runs, self.style = runs, Style(style)
    @property
    def text(self): return "".join(r.text for r in self.runs)

def inl(xs, b=False, i=False, out=None):
    out = [] if out is None else out
    for x in xs:
        t, c = x["t"], x.get("c")
        if t == "Str": out.append(Run(c, b, i))
        elif t in ("Space", "SoftBreak"): out.append(Run(" ", b, i))
        elif t == "LineBreak": out.append(Run("\n", b, i))
        elif t == "Strong": inl(c, True, i, out)
        elif t == "Emph": inl(c, b, True, out)
        elif t in ("Underline", "SmallCaps", "Strikeout", "Superscript", "Subscript"): inl(c, b, i, out)
        elif t == "Span": inl(c[1], b, i, out)
        elif t == "Link": inl(c[1], b, i, out)
        elif t == "Code": out.append(Run(c[1], b, i))
        elif t == "Quoted": q = '"' if c[0]["t"] == "DoubleQuote" else "'"; out.append(Run(q, b, i)); inl(c[1], b, i, out); out.append(Run(q, b, i))
        elif t == "RawInline": pass
        elif t == "Image": inl(c[1], b, i, out)
        elif t == "Note": pass
        else: raise ValueError(t)
    return out

def plain_text(blocks):
    """A table cell's text, as Word's cell.text gave it: each paragraph on its own line."""
    parts = []
    for b in blocks:
        t, c = b["t"], b.get("c")
        if t in ("Plain", "Para"): parts.append("".join(r.text for r in inl(c)))
        elif t == "Header": parts.append("".join(r.text for r in inl(c[2])))
        elif t in ("BulletList", "OrderedList"):
            for it in (c if t == "BulletList" else c[1]): parts.append(plain_text(it))
        elif t in ("Div", "Figure"): parts.append(plain_text(c[-1]))
        elif t == "BlockQuote": parts.append(plain_text(c))
        elif t == "CodeBlock": parts.append(c[1])
        elif t == "LineBlock": parts.extend("".join(r.text for r in inl(l)) for l in c)
        elif t == "DefinitionList":
            for term, defs in c:
                parts.append("".join(r.text for r in inl(term)))
                parts.extend(plain_text(d) for d in defs)
        elif t == "Table": parts.extend("\t".join(row) for row in table_rows(c))
    return "\n".join(p for p in parts if p != "")

def table_rows(c):
    """Rows of cell text. pandoc 3's table: [attr, caption, colspecs, head, bodies, foot]. A cell spanning columns is
    one cell (Word repeated it, and tbl_rows kept one); a cell spanning rows repeats in the rows below at its place, as
    Word's merged cell did."""
    _, _, _, head, bodies, foot = c
    rows, carry = [], {}          # carry: column -> [text, rows still to fill, columns it spans]

    def add(rs):
        for r in rs:
            cells, col, src = [], 0, list(r[1])
            while src or carry and max(carry) >= col:
                if col in carry:
                    txt, left, span = carry[col]
                    cells.append(txt)
                    if left <= 1:
                        del carry[col]
                    else:
                        carry[col] = [txt, left - 1, span]
                    col += span
                    continue
                if not src:
                    col += 1
                    continue
                cell = src.pop(0)
                txt = plain_text(cell[4]).strip()
                cells.append(txt)
                if cell[2] > 1:
                    carry[col] = [txt, cell[2] - 1, max(1, cell[3])]
                col += max(1, cell[3])
            rows.append(cells)
    add(head[1])
    for b in bodies:
        add(b[2]); add(b[3])
    add(foot[1])
    return rows

def blocks(bs, depth=-1, inlist=False):
    for b in bs:
        t, c = b["t"], b.get("c")
        if t == "Header":
            yield ("p", Para(inl(c[2]), f"Heading {c[0]}"), depth if inlist else None)
        elif t in ("Para", "Plain"):
            yield ("p", Para(inl(c), "Body Text"), depth if inlist else None)
        elif t == "BulletList" or t == "OrderedList":
            items = c if t == "BulletList" else c[1]
            for it in items:
                yield from blocks(it, depth + 1, True)
        elif t == "Table":
            yield ("table", table_rows(c), None)
        elif t == "Div":
            yield from blocks(c[1], depth, inlist)
        elif t == "Figure":                     # an image on its own line: its caption and blocks, as text
            yield from blocks(c[1][1] + c[2], depth, inlist)
        elif t == "DefinitionList":             # "Term" then ": definition": the term, then its definitions
            for term, defs in c:
                yield ("p", Para(inl(term), "Body Text"), depth if inlist else None)
                for dd in defs:
                    yield from blocks(dd, depth, inlist)
        elif t == "BlockQuote":
            yield from blocks(c, depth, inlist)
        elif t in ("RawBlock", "HorizontalRule", "Null"):
            continue
        elif t == "LineBlock":
            for l in c: yield ("p", Para(inl(l), "Body Text"), depth if inlist else None)
        elif t == "CodeBlock":
            yield ("p", Para([Run(c[1], False, False)], "Source Code"), None)
        else:
            raise ValueError(t)

def walk_book(doc):
    for kind, obj, lvl in blocks(doc["blocks"]):
        if kind == "table":
            yield ("table", obj, None); continue
        t = obj.text.strip()
        if not t: continue
        allb = all(r.bold for r in obj.runs if r.text.strip())
        yield ("p", obj, {"text": t, "style": obj.style.name, "list": lvl is not None, "lvl": lvl or 0, "bold": allb})

class HtmlBuf:
    """Collects paragraphs and lists into HTML."""
    def __init__(self):
        self.parts = []
        self.list_depth = -1
        self.tags = []      # the open lists' tags, outermost first ("ul", or "ol" for a numbered list)
    def _close_lists(self, to=-1):
        while self.list_depth > to:
            self.parts.append(f"</li></{self.tags.pop()}>")
            self.list_depth -= 1
    def li(self, inner, lvl=0, ordered=False):
        """`ordered`: a numbered item ("1. ..."), so the list keeps its numbers (a d8 table's rolls, a procedure's steps)."""
        tag = "ol" if ordered else "ul"
        if self.list_depth >= lvl and self.tags[lvl] != tag:
            self._close_lists(lvl - 1)      # a numbered list straight after a bulleted one at the same depth, or the reverse
        if self.list_depth < lvl:
            while self.list_depth < lvl:
                t = tag if self.list_depth + 1 == lvl else "ul"     # a level opened only to hold this one is a plain list
                self.tags.append(t)
                self.parts.append(f"<{t}><li>")
                self.list_depth += 1
            self.parts.append(inner)
        else:
            self._close_lists(lvl)
            self.parts.append(f"</li><li>{inner}")
    def add(self, h):
        self._close_lists()
        self.parts.append(h)
    def html(self):
        self._close_lists()
        return "".join(self.parts).replace("<li></li>", "")
    def empty(self):
        return not any(p.strip() for p in self.parts)

def md_to_html(md):
    """Small markdown converter for the cc2.md / shop2.md style sources."""
    buf = HtmlBuf()
    lines = md.split("\n")
    i = 0
    while i < len(lines):
        ln = lines[i].rstrip()
        s = ln.strip()
        if not s:
            i += 1
            continue
        if s.startswith("|"):
            rows = []
            while i < len(lines) and lines[i].strip().startswith("|"):
                cells = [c.strip() for c in lines[i].strip().strip("|").split("|")]
                if not all(re.fullmatch(r":?-{2,}:?", c) for c in cells):
                    rows.append(cells)
                i += 1
            buf.add(md_table_html(rows))
            continue
        m = re.match(r"^(#{1,6})\s+(.*)", s)
        if m:
            lvl = min(len(m.group(1)) + 1, 5)
            buf.add(f"<h{lvl}>{md_inline(m.group(2))}</h{lvl}>")
        elif re.match(r"^(\s*)([-*•]|\d+\.)\s+", ln):
            ind = len(re.match(r"^(\s*)", ln).group(1))
            body = re.sub(r"^\s*([-*•]|\d+\.)\s+", "", ln)
            buf.li(md_inline(body), 1 if ind >= 4 else 0, ordered=bool(re.match(r"^\s*\d+\.\s", ln)))
        else:
            buf.add(f"<p>{md_inline(s)}</p>")
        i += 1
    return buf.html()

def md_table_html(rows):
    if not rows:
        return ""
    h = '<table class="arn-table"><thead><tr>' + "".join(f"<th>{md_inline(c)}</th>" for c in rows[0]) + "</tr></thead><tbody>"
    for r in rows[1:]:
        h += "<tr>" + "".join(f"<td>{md_inline(c)}</td>" for c in r) + "</tr>"
    return h + "</tbody></table>"

def md_sections(md, level):
    """Split markdown on headings of exactly `level` #s. Returns [(title, body)]."""
    out = []
    cur = None
    buf = []
    pat = re.compile(r"^" + "#" * level + r"\s+(.*)")
    for ln in md.split("\n"):
        m = pat.match(ln)
        if m and not ln.startswith("#" * (level + 1)):
            if cur is not None:
                out.append((cur, "\n".join(buf)))
            cur = m.group(1).strip()
            buf = []
        elif cur is not None:
            buf.append(ln)
    if cur is not None:
        out.append((cur, "\n".join(buf)))
    return out

def plain(s):
    return re.sub(r"\*+", "", s).strip()

# ---------------------------------------------------------------- output

# Kits renamed by the books v0.10.0 ("Gladiator — The Pit-Forged" became "Gladiator, The Pit-Forged") keep the id
# their old name gave, so worlds that have them still find them in the compendium.
_KIT_IDS = os.path.join(os.path.dirname(os.path.abspath(__file__)), "data", "kit_ids.json")
KIT_IDS = json.load(open(_KIT_IDS, encoding="utf-8")) if os.path.exists(_KIT_IDS) else {}
# Other items renamed by the books keep the id their old name gave (new name -> old name), e.g. Quiver of Ehlonna
# became Efficient Quiver in M&T v0.10.60 (R-B73, Lore board R59).
_ITEM_IDS = os.path.join(os.path.dirname(os.path.abspath(__file__)), "data", "item_ids.json")
ITEM_IDS = json.load(open(_ITEM_IDS, encoding="utf-8")) if os.path.exists(_ITEM_IDS) else {}


def item(pack, name, type_, system, img, folder=None, sort=0, key=None, _id=None):
    if pack == "kits" and key is None:
        # Follow renames back to the first name (books v0.10.56 renamed most kits again: "Gladiator (Fighter)" was
        # "Gladiator, The Pit-Forged (Fighter)", which was "Gladiator — The Pit-Forged (Fighter)").
        key, seen = KIT_IDS.get(name), set()
        while key in KIT_IDS and key not in seen:
            seen.add(key)
            key = KIT_IDS[key]
    if key is None and pack != "kits":
        key = ITEM_IDS.get(name)
    _id = _id or fid(pack, type_, key or name)
    doc = {
        "_id": _id, "_key": f"!items!{_id}", "name": name, "type": type_, "img": img,
        "system": system, "effects": [], "folder": folder, "sort": sort,
        "ownership": {"default": 0}, "flags": {}
    }
    write(pack, doc)
    return doc

def folder(pack, name, type_="Item", parent=None, sort=0, color=None):
    _id = fid(pack, "folder", name, parent or "")
    doc = {"_id": _id, "_key": f"!folders!{_id}", "name": name, "type": type_, "folder": parent,
           "sorting": "a", "sort": sort, "color": color, "flags": {}, "description": ""}
    write(pack, doc)
    return _id

_PAGE_IDS = None


def _page_ids():
    global _PAGE_IDS
    if _PAGE_IDS is None:
        p = os.path.join(os.path.dirname(__file__), "data", "page_ids.json")
        _PAGE_IDS = json.load(open(p, encoding="utf-8"))["pages"] if os.path.exists(p) else {}
    return _PAGE_IDS


def journal(pack, name, pages, folder=None, sort=0):
    """A journal of text pages. A page keeps the id it was released with (data/page_ids.json, by title); a new page's
    id comes from its title and how many pages before it share that title, so moving pages never changes ids."""
    # A journal the books renamed keeps the ids its old name gave (item_ids.json, "journal|new name": old name),
    # and so does the page that carries its name (Keeps & Kingdoms' "Chapter 4: Warfare" became "Mass Combat").
    seed = ITEM_IDS.get(f"journal|{name}", name)
    _id = fid(pack, "journal", seed)
    ps = []
    seen = {}
    for i, (title, content) in enumerate(pages):
        n = seen[title] = seen.get(title, -1) + 1
        was = seed if title == name else title
        known = _page_ids().get(f"{seed}|{was}", [])
        pid = known[n] if n < len(known) else fid(pack, "page", seed, was, "t" + str(n))
        ps.append({
            "_id": pid, "_key": f"!journal.pages!{_id}.{pid}", "name": title, "type": "text",
            "title": {"show": True, "level": 1}, "text": {"format": 1, "content": content},
            "sort": (i + 1) * 100000, "ownership": {"default": -1}, "flags": {}
        })
    doc = {"_id": _id, "_key": f"!journal!{_id}", "name": name, "pages": ps, "folder": folder,
           "sort": sort, "ownership": {"default": 0}, "flags": {}}
    write(pack, doc)
    return doc

def actor(pack, name, type_, system, img, items=(), folder=None, prototype=None, flags=None, _id=None, seed=None):
    """`seed`: the name its ids come from, when it has been renamed (so world copies and links still match)."""
    seed = seed or name
    _id = _id or fid(pack, "actor", seed)
    its = []
    for it in items:
        # An item the books renamed keeps the id its old name gave (item_ids.json, "Actor|new name": old name).
        iid = fid(pack, "actoritem", seed, ITEM_IDS.get(f"{seed}|{it['name']}", it["name"]), it["type"], str(len(its)))
        d = dict(it)
        d["_id"] = iid
        d["_key"] = f"!actors.items!{_id}.{iid}"
        d.setdefault("effects", [])
        d.setdefault("flags", {})
        d.setdefault("sort", len(its) * 100)
        d.setdefault("ownership", {"default": 0})
        d.setdefault("folder", None)
        its.append(d)
    doc = {"_id": _id, "_key": f"!actors!{_id}", "name": name, "type": type_, "img": img,
           "system": system, "items": its, "effects": [], "folder": folder,
           "prototypeToken": prototype or {"name": name, "texture": {"src": img}, "actorLink": False},
           "ownership": {"default": 0}, "flags": flags or {}}
    write(pack, doc)
    return doc

def write(pack, doc):
    d = os.path.join(OUT, pack)
    os.makedirs(d, exist_ok=True)
    safe = re.sub(r"[^\w-]+", "_", doc["name"])[:60]
    kind = doc["_key"].split("!")[1]
    with open(os.path.join(d, f"{kind}_{safe}_{doc['_id']}.json"), "w") as f:
        json.dump(doc, f, ensure_ascii=False, indent=1)
    STATS[pack] = STATS.get(pack, 0) + (0 if kind == "folders" else 1)
