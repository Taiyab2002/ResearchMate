"""Paper scanner: reads an uploaded PDF and works out its title, authors, year,
journal, DOI, abstract and keywords.

Everything runs locally with pypdf and heuristics, so no paper text leaves the
server. An AI model is only consulted when PAPER_SCAN_USE_AI=true and the AI
provider is configured, and then only to fill fields the heuristics could not.

Every field in the result reports where it came from (``sources``) so the UI
can show what was detected and what is a guess.
"""

import datetime
import json
import os
import re
from collections import Counter
from pathlib import Path

MAX_TEXT = 2_000_000

STOPWORDS = set("""
a about above after again against all also am an and any are as at be because been before being below between
both but by can could did do does doing down during each few for from further had has have having he her here
hers him his how i if in into is it its itself just me more most my no nor not now of off on once only or other
our out over own same she should so some such than that the their theirs them then there these they this those
through to too under until up use used using very was we were what when where which while who whom why will with
would you your paper papers study results result method methods based approach proposed show shows shown present
presents new also however therefore thus may might one two three et al fig figure table section abstract
introduction conclusion conclusions research work works within among across via per
""".split())

GENERIC = set("""significantly dominant complex simple superior solely requiring less quality time while being
experiments experiment measured found finding findings given large small high higher low lower many much
number numbers different various several general important possible similar recent previous current
""".split())

AFFILIATION_WORDS = re.compile(
    r"\b(university|universit[aàäé]t?|institute|institut|department|dept\.?|school|laboratory|laboratories|lab|"
    r"college|hospital|centre|center|faculty|academy|inc\.?|ltd\.?|corporation|corp\.?|google|microsoft|"
    r"openai|deepmind|meta ai|facebook|amazon|ibm|nvidia|research|email|e-mail|corresponding|"
    r"received|accepted|published|revised|copyright|doi|http|www\.|arxiv|preprint|keywords?|abstract)\b",
    re.I,
)
VENUE_WORDS = re.compile(
    r"\b(journal|proceedings|conference|symposium|workshop|transactions|letters|review|reviews|magazine|"
    r"annals|bulletin|nature|science|lancet|plos|ieee|acm|springer|elsevier|wiley|neurips|icml|iclr|acl|emnlp|cvpr)\b",
    re.I,
)
BAD_TITLES = re.compile(
    r"(microsoft word|\.docx?\b|\.pdf\b|\.tex\b|untitled|layout \d|^\s*$|powerpoint|^document\d*$|acrobat)", re.I
)
DOI_RE = re.compile(r"\b(10\.\d{4,9}/[^\s\"<>\]]+)", re.I)
ARXIV_RE = re.compile(r"arXiv:\s*(\d{4}\.\d{4,5})(v\d+)?\s*(\[[^\]]+\])?\s*(\d{1,2}\s+[A-Za-z]{3,9}\s+(\d{4}))?")
YEAR_RE = re.compile(r"\b(19[5-9]\d|20[0-4]\d)\b")
SUPERSCRIPTS = "∗†‡§¶‖*\u00b9\u00b2\u00b3\u2070\u2071\u2074\u2075\u2076\u2077\u2078\u2079"


def _clean(text):
    return re.sub(r"\s+", " ", (text or "").replace("\x00", " ")).strip()


def _dehyphenate(text):
    return re.sub(r"(\w)-\s*\n\s*(\w)", r"\1\2", text or "")


def _page_lines(page):
    """Return [(text, size, y)] for one page, top of the page first."""
    chunks = []

    def visitor(text, cm, tm, font_dict, font_size):
        if not text or not text.strip():
            return
        try:
            scale_y = abs(tm[3]) if tm[3] else 1.0
            cm_y = abs(cm[3]) if cm[3] else 1.0
            size = abs(font_size or 0) * scale_y * cm_y or abs(font_size or 0) or 1.0
            y = cm[3] * tm[5] + cm[5]
        except Exception:
            size, y = 1.0, 0.0
        chunks.append((text, size, y))

    try:
        page.extract_text(visitor_text=visitor)
    except Exception:
        chunks = []

    lines = []
    for text, size, y in chunks:
        for part in text.split("\n"):
            if not part.strip():
                continue
            if lines and abs(lines[-1]["y"] - y) < 2.5 and "\n" not in text:
                lines[-1]["text"] += part
                lines[-1]["size"] = max(lines[-1]["size"], size)
            else:
                lines.append({"text": part, "size": size, "y": y})
    cleaned = []
    for line in lines:
        t = _clean(re.sub(r" {3,}", " , ", line["text"]))
        if t:
            cleaned.append((t, round(line["size"], 1), line["y"]))
    # extraction order is reading order for nearly every PDF; keep it
    return cleaned


def _plain_lines(text):
    return [(_clean(l), 0.0, 0.0) for l in (text or "").splitlines() if _clean(l)]


def _title_case_if_shouting(title):
    letters = [c for c in title if c.isalpha()]
    if letters and sum(c.isupper() for c in letters) / len(letters) > 0.85 and len(title) > 12:
        small = {"of", "and", "the", "in", "on", "for", "to", "a", "an", "with", "by"}
        words = title.lower().split()
        return " ".join(w if (i and w in small) else w.capitalize() for i, w in enumerate(words))
    return title


def _is_noise_line(t):
    low = t.lower()
    if len(t) < 4:
        return True
    if re.fullmatch(r"[\d\W]+", t):
        return True
    if re.search(r"^(arxiv:|https?://|www\.|doi:|issn|isbn|vol\.|volume|page \d)", low):
        return True
    if re.search(r"(©|copyright|all rights reserved|permission to make|licensed under)", low):
        return True
    return False


def _find_title(lines):
    top = [l for l in lines[:30] if not _is_noise_line(l[0])]
    if not top:
        return None, None
    max_size = max(l[1] for l in top)
    if max_size <= 0:  # no font information: take first plausible line
        for t, _, _ in top:
            if 12 <= len(t) <= 250 and not AFFILIATION_WORDS.search(t):
                return t, 0
        return None, None
    picked, start = [], None
    for idx, (t, size, y) in enumerate(top):
        if size >= max_size * 0.88:
            if start is None:
                start = idx
            if picked and idx - start > len(picked) + 1:
                break
            picked.append(t)
            if len(picked) >= 4:
                break
        elif picked:
            break
    if not picked:
        return None, None
    title = _clean(" ".join(picked))
    title = re.sub(r"[%s\d]+$" % re.escape(SUPERSCRIPTS), "", title).strip() if title[-1:] in SUPERSCRIPTS else title
    end_index = lines.index(next(l for l in lines if l[0] == picked[-1])) if picked else 0
    return title, end_index


def _split_names(chunk):
    chunk = re.sub(r"[%s]" % re.escape(SUPERSCRIPTS), "", chunk)
    chunk = re.sub(r"(?<=[a-z\.])\d+(?:,\d+)*", "", chunk)
    chunk = re.sub(r"\band\b|&", ",", chunk)
    names = []
    parts = re.split(r"[,;]", chunk)
    if len(parts) == 1:
        toks = parts[0].split()
        if len(toks) > 5 and all(t[:1].isupper() for t in toks):
            size = 2 if len(toks) % 2 == 0 else 3 if len(toks) % 3 == 0 else 0
            if size:
                parts = [" ".join(toks[i:i + size]) for i in range(0, len(toks), size)]
    for part in parts:
        name = _clean(part)
        if not name or len(name) > 60 or "@" in name or re.search(r"\d", name):
            continue
        tokens = name.split()
        if not 2 <= len(tokens) <= 5:
            continue
        if not all(re.match(r"^[^\W\d_][\w\.\-'’]*$", t, re.UNICODE) for t in tokens):
            continue
        if not all(t[0].isupper() or t.lower() in {"de", "van", "von", "da", "del", "bin", "al", "le", "la", "di"} for t in tokens):
            continue
        if AFFILIATION_WORDS.search(name):
            continue
        names.append(name)
    return names


def _find_authors(lines, title_end):
    names = []
    window = lines[(title_end + 1 if title_end is not None else 0): (title_end or 0) + 14]
    for t, _, _ in window:
        if re.match(r"^\s*(abstract|keywords?|index terms|introduction)\b", t, re.I):
            break
        if AFFILIATION_WORDS.search(t) and not _split_names(t):
            continue
        found = _split_names(t)
        if found and len(found) >= len(t.split(",")) * 0.5:
            names.extend(found)
        if len(names) >= 25:
            break
    seen, unique = set(), []
    for n in names:
        if n.lower() not in seen:
            seen.add(n.lower())
            unique.append(n)
    return unique


def _fit_authors(names, limit=255):
    out = ""
    for i, n in enumerate(names):
        candidate = n if not out else f"{out}, {n}"
        if len(candidate) > limit - 9:
            return (out + ", et al.") if out else n[:limit]
        out = candidate
    return out


def _find_year(first_text, lines, arxiv):
    """Year from arXiv stamp, copyright, or header/footer lines. The PDF's own
    creation date is deliberately ignored: it is usually the export date."""
    this_year = datetime.date.today().year
    ok = lambda y: 1950 <= y <= this_year + 1
    if arxiv and arxiv.group(5) and ok(int(arxiv.group(5))):
        return int(arxiv.group(5)), "text"
    range_after = r"(?!\s*(?:and|to|-|–|—)\s*(?:19|20)\d{2})"
    m = re.search(r"(?:©|copyright|\(c\))\s*(?:by\s+)?(?:[A-Za-z\.]+\s+){0,3}?((?:19|20)\d{2})" + range_after, first_text, re.I)
    if m and ok(int(m.group(1))):
        return int(m.group(1)), "text"
    edge_lines = [l[0] for l in lines[:10]] + [l[0] for l in lines[-10:]]
    edge_text = "\n".join(edge_lines)
    for pat in (r"(?<!between )(?:published|publication date|accepted|available online|online)\D{0,25}((?:19|20)\d{2})" + range_after,
                r"(?:received|revised)\D{0,25}((?:19|20)\d{2})" + range_after):
        m = re.search(pat, edge_text, re.I)
        if m and ok(int(m.group(1))):
            return int(m.group(1)), "text"
    counts = Counter(int(y) for l in edge_lines for y in YEAR_RE.findall(l) if ok(int(y)))
    if counts:
        return counts.most_common(1)[0][0], "text"
    return None, None


def _find_journal(lines, arxiv):
    if arxiv:
        return f"arXiv preprint arXiv:{arxiv.group(1)}", "text"
    edge = [l[0] for l in lines[:14]] + [l[0] for l in lines[-10:]]
    for t in edge:
        if 6 <= len(t) <= 160 and VENUE_WORDS.search(t) and not re.search(r"(university|department|permission|copyright)", t, re.I):
            t = re.sub(r"^(published in|appears in|in)\s*:?\s*", "", t, flags=re.I)
            return re.sub(r"\s*[,;]?\s*(vol\.?|volume)\s*\d.*$", "", t, flags=re.I).strip(" ,;"), "text"
    return "", None


def _find_abstract(text):
    text = _dehyphenate(text)
    m = re.search(
        r"(?is)\babstract\b[\s:.\-—–]*\n?(.+?)(?=\n\s*(?:keywords?|key words|index terms|1\.?\s+introduction|i\.?\s+introduction|introduction)\b|\Z)",
        text[:20000],
    )
    if not m:
        return ""
    abstract = _clean(m.group(1))
    return abstract[:2500] if len(abstract) >= 80 else ""


def _find_keywords(text, abstract, title):
    m = re.search(
        r"(?is)\b(?:keywords?|key words|index terms)\b\s*[:—–\-]?\s*(.+?)(?:\n\s*\n|\n\s*(?:\d+\.?|[IVX]+\.)\s+[A-Z]|\n\s*[A-Z][a-z]+\s+[A-Z]|$)",
        _dehyphenate(text[:20000]),
    )
    if m:
        raw = _clean(m.group(1))[:300]
        parts = [p.strip(" .") for p in re.split(r"[;,·•—–]|\s{2,}", raw) if p.strip(" .")]
        parts = [p for p in parts if 2 <= len(p) <= 40][:10]
        if len(parts) >= 2:
            return ", ".join(parts)[:255], "text"
    source = abstract or _clean(_dehyphenate(text[:4000]))
    words = [w for w in re.findall(r"[a-z][a-z\-]{3,}", source.lower()) if w not in STOPWORDS and w not in GENERIC]
    if len(words) < 12:
        return "", None
    title_words = {w for w in re.findall(r"[a-z][a-z\-]{3,}", title.lower())}
    unigram = Counter(words)
    bigram = Counter(f"{a} {b}" for a, b in zip(words, words[1:]))
    scored = {w: c + (1 if w in title_words else 0) for w, c in unigram.items() if c >= 2}
    scored.update({b: c * 2.5 for b, c in bigram.items() if c >= 2})
    top = [w for w, _ in sorted(scored.items(), key=lambda kv: (-kv[1], kv[0]))]
    chosen = []
    for term in top:
        if any(term in c or c in term for c in chosen):
            continue
        chosen.append(term)
        if len(chosen) == 6:
            break
    return (", ".join(chosen)[:255], "frequency") if len(chosen) >= 2 else ("", None)


def _filename_title(name):
    stem = Path(name or "").stem
    stem = re.sub(r"[_\-]+", " ", stem)
    return _clean(stem).title() if stem else "Untitled paper"


def _ai_fill(text, info):
    """Optional: ask the configured AI provider for fields the heuristics missed."""
    if os.environ.get("PAPER_SCAN_USE_AI", "false").lower() != "true":
        return
    try:
        from .ai_provider import chat, is_configured
        if not is_configured():
            return
        prompt = (
            "Read the start of this academic paper and answer with ONLY a JSON object with the keys "
            '"title", "authors" (comma-separated), "year" (integer or null), "journal", "keywords" (comma-separated, max 8). '
            "Use null for anything not stated in the text. Do not guess.\n\n" + text[:6000]
        )
        raw = chat(prompt)
        data = json.loads(re.search(r"\{.*\}", raw, re.S).group(0))
    except Exception:
        return
    sources = info["sources"]
    if sources.get("title") in (None, "filename", "metadata") and data.get("title"):
        info["title"], sources["title"] = _clean(str(data["title"]))[:255], "ai"
    if not info["authors"] and data.get("authors"):
        info["authors"], sources["authors"] = _clean(str(data["authors"]))[:255], "ai"
    if not info["year"] and isinstance(data.get("year"), int) and 1950 <= data["year"] <= datetime.date.today().year + 1:
        info["year"], sources["year"] = data["year"], "ai"
    if not info["journal"] and data.get("journal"):
        info["journal"], sources["journal"] = _clean(str(data["journal"]))[:255], "ai"
    if sources.get("keywords") in (None, "frequency") and data.get("keywords"):
        info["keywords"], sources["keywords"] = _clean(str(data["keywords"]))[:255], "ai"


def extract_pdf_info(path, original_filename=""):
    """Read ``path`` and return a dict of detected fields plus the full text."""
    from pypdf import PdfReader

    reader = PdfReader(path)
    page_count = len(reader.pages)
    meta = reader.metadata or {}

    full_text = "\n".join((p.extract_text() or "") for p in reader.pages)[:MAX_TEXT]
    first_text = (reader.pages[0].extract_text() or "") if page_count else ""
    if page_count > 1:
        first_text += "\n" + (reader.pages[1].extract_text() or "")

    lines = _page_lines(reader.pages[0]) if page_count else []
    if not lines:
        lines = _plain_lines(first_text.split("\n\n")[0] if first_text else "")
    arxiv = ARXIV_RE.search(first_text)

    sources = {}
    info = {"title": "", "authors": "", "year": None, "journal": "", "doi": "", "abstract": "",
            "keywords": "", "page_count": page_count, "text": full_text, "sources": sources}

    has_text = bool(full_text.strip())
    title, title_end = _find_title(lines) if has_text else (None, None)
    if title and 8 <= len(title) <= 300 and not BAD_TITLES.search(title):
        info["title"], sources["title"] = _title_case_if_shouting(title)[:255], "text"
    else:
        meta_title = _clean(getattr(meta, "title", "") or "")
        if meta_title and not BAD_TITLES.search(meta_title) and len(meta_title) >= 6:
            info["title"], sources["title"] = meta_title[:255], "metadata"
        else:
            info["title"], sources["title"] = _filename_title(original_filename)[:255], "filename"

    if has_text:
        names = _find_authors(lines, title_end)
        if names:
            info["authors"], sources["authors"] = _fit_authors(names), "text"
        else:
            meta_author = _clean(getattr(meta, "author", "") or "")
            if meta_author and not re.search(r"(admin|user|unknown|microsoft|author|anonymous|owner|pc\b)", meta_author, re.I):
                info["authors"], sources["authors"] = meta_author[:255], "metadata"

        info["year"], src = _find_year(first_text, lines, arxiv)
        if src:
            sources["year"] = src

        info["journal"], src = _find_journal(lines, arxiv)
        if src:
            sources["journal"] = src

        doi = DOI_RE.search(first_text)
        if doi:
            info["doi"] = doi.group(1).rstrip(".,;)")[:255]
            sources["doi"] = "text"

        info["abstract"] = _find_abstract(first_text)
        if info["abstract"]:
            sources["abstract"] = "text"

        info["keywords"], src = _find_keywords(first_text, info["abstract"], info["title"])
        if src:
            sources["keywords"] = src

        _ai_fill(first_text, info)

    info["status"] = "processed" if has_text else "no_text"
    return info
