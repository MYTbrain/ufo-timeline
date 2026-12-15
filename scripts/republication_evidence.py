"""Compare two publications of a numbered report, without inferring an incident.

The input is restricted to a direct archive row and a UPDB row pointing to
that same source and native number. Verify the full archives and provenance
before comparing. No input text is changed or retained in the public data.
"""

import datetime as dt
import hashlib
import html
import re
import unicodedata
from difflib import SequenceMatcher

NOTE = re.compile(r"\(\(\s*NUFORC\s+notes?\s*:.*?\)\)", re.I | re.S)
FOOTER = re.compile(r"(?im)^[ \t]*(shape|duration|characteristics)[ \t]*:[ \t]*([^\n]*)$")
MISSING = re.compile(
    r"\[(?:missing data|data missing|no data|no information|redacted|deleted)\]|\{[a-z]{2,4}\}", re.I)
NONASCII = re.compile(r"[^\x00-\x7f]")
WORDS = re.compile(r"[^\W_]+")


def clean(s):
    return s.replace(r"\,", ",").replace(r"\n", "\n").replace(r"\r", "\r")


def words(s):
    return " ".join(WORDS.findall(unicodedata.normalize("NFKC", html.unescape(s)).casefold()))


def folded(s):
    return words("".join(c for c in unicodedata.normalize("NFKD", s) if not unicodedata.combining(c)))


def compact(s):
    return words(s).replace(" ", "")


def recover(s):
    """Only accept a byte-for-byte round trip through a known export codec."""
    if not s.isascii():
        for codec in ("cp437", "cp1252", "latin1"):
            try:
                value = s.encode(codec).decode("utf-8")
                if value != s and value.encode("utf-8").decode(codec) == s:
                    return value, codec
            except UnicodeError:
                pass
    return s, ""


def footer(text):
    """Only separate a terminal set of labelled fields. Leave embedded labels in place."""
    parts = {}
    pos = len(text.rstrip())
    for m in reversed(list(FOOTER.finditer(text[:pos]))):
        k = m[1].lower()
        if text[m.end():pos].strip() or k in parts:
            break
        parts[k] = m[2].strip()
        pos = m.start()
    return text[:pos].rstrip(), parts


def direct_body(source, number, title, body):
    if source == "mufon":
        return clean(title) + "\n\n" + clean(body)
    if source != "nuforc":
        raise ValueError(source)
    heading = "NUFORC UFO Sighting " + number
    if not body.startswith(heading) or "NUFORC UFO Sighting " in body[len(heading):]:
        return ""
    return body[len(heading):]


def minute(source, value):
    fields = clean(value).split()
    day = fields.pop(0) if fields and re.fullmatch(r"\d{4}-\d\d-\d\d", fields[0]) else ""
    clock = fields[0] if fields else ""
    if source == "mufon" and clock:
        try:
            clock = dt.datetime.strptime(clock, "%I:%M%p").strftime("%H:%M")
        except ValueError:
            clock = ""
    return day, clock if re.fullmatch(r"(?:[01]\d|2[0-3]):[0-5]\d", clock) else ""


def locality(place):
    return folded(clean(place).split(",")[0])


def runs(a, b):
    """Contiguous exact characters only. No fuzzy substitutions earn credit."""
    if not a or not b:
        return ""
    if a in b:
        return a
    if b in a:
        return b
    # Bound work for very long transcripts. A reported block is a lower bound.
    if max(len(a), len(b)) > 5000:
        for size in (1500, 800, 350, 215, 160, 96):
            for i in range(0, len(a)-size+1, size//3):
                if a[i:i+size] in b:
                    return a[i:i+size]
        a, b = a[:5000], b[:5000]
    match = SequenceMatcher(None, a, b, autojunk=False).find_longest_match()
    return a[match.a:match.a+match.size]


def content(value):
    value = words(MISSING.sub(" ", value))
    if value in {"missing data", "data missing", "no data", "n a", "na", "unknown", "none", "no information", "no description"}:
        return ""
    return value


def variants(value, source):
    """Surface forms used in the blind search. Always include the unmodified form."""
    base = compact(value)
    yield base
    if source == "mufon" and "\ufffd" in value:
        yield compact(value.replace("\ufffd", "1"))
    if not value.isascii():
        stripped = compact(NONASCII.sub("", value))
        if stripped != base:
            yield stripped


def alignment(a, b, source):
    left = words(a)
    right = words(b)
    if left == right:
        return "verbatim", left.replace(" ", "")
    x, y = left.replace(" ", ""), right.replace(" ", "")
    if x == y:
        return "separator", x
    if source == "mufon" and "\ufffd" in a and compact(a.replace("\ufffd", "1")) == y:
        return "substitution", y
    # Some exports drop accented letters and vulgar fractions. Compare all
    # surviving characters. The original characters cannot be reconstructed.
    if not a.isascii() or not b.isascii():
        ax = compact(NONASCII.sub("", a))
        by = compact(NONASCII.sub("", b))
        if ax == by and ax and len(ax) >= .9 * max(len(x), len(y)):
            return "survivors", ax
    block = runs(x, y)
    return ("excerpt" if block and len(block) == min(len(x), len(y)) else "passage"), block


def damage_trace(a, b):
    """Check the exact layout of damaged fields. Never infer a missing letter."""
    if a.count("\ufffd") < 40 or len(a) > 5000 or len(b) > 5000:
        return ""
    mapped = a.replace("\ufffd", "1")
    if sum(not c.isspace() and c != "\ufffd" for c in a) < 45:
        return ""
    for tag, i, j, u, v in SequenceMatcher(None, mapped, b, autojunk=False).get_opcodes():
        if tag == "equal":
            continue
        if tag != "replace" or a[i:j] not in ("\ufffd", "\ufffd\ufffd") or v-u != 1 or b[u:v].isascii():
            return ""
    return runs(compact(mapped), compact(b))


def extended(a, b, src, note, raw):
    """Use only documented differences in source exports for secondary tests."""
    if src == "mufon":
        block = damage_trace(a, b)
        return ("damage", block) if block else ("", "")
    if not compact(a) and len(compact(note)) > 160:
        # A direct annotation may contain the complete report split by
        # several NUFORC headings in the other publication.
        left = compact(note)
        right = compact(raw).replace("nuforcnote", "")
        if left in right:
            return "annotation", runs(left, compact(raw))
    readable, _ = recover(a)
    for left, right in ((readable, b), (NONASCII.sub("", readable), NONASCII.sub("", b))):
        x, y = compact(left), compact(right)
        if len(y) >= 180 and y in x:
            return "bilingual", y
    return "", ""


def evidence(row, meta):
    src, num = row["s"], row["n"]
    a = direct_body(src, num, row["short"], row["a"])
    raw = row["b"]
    raw, tags = footer(raw) if src == "nuforc" else (raw, {})
    base = NOTE.sub(" ", raw) if src == "nuforc" else raw
    b, codec = recover(base)
    kind, block = alignment(a, b, src)
    if codec and kind in {"passage", "excerpt", "survivors"}:
        alt, other = alignment(a, base, src)
        if alt in {"verbatim", "separator", "substitution"} or len(other) > len(block):
            kind, block, b, codec = alt, other, base, ""
    # Editorial annotations are separately attributed. They do not count as
    # witness wording and cannot override a contradictory narrative.
    note = meta[3]
    note_match = bool(compact(note)) and compact(note) in compact(raw)
    if src == "nuforc" and not words(a) and note_match:
        kind, block, a = "editorial", compact(note), note
    if kind in {"passage", "excerpt"} and len(block) < 140:
        extra, segment = extended(a, b, src, note, raw)
        if extra and len(segment) > len(block):
            kind, block = extra, segment
            if kind == "annotation":
                a = note
    t = content(a)
    n = len(t.replace(" ", ""))
    unique = len(set(t.split()))
    day, clock = minute(src, row["obs"])
    copyday, copyclock = row["up"][:10], row["up"][11:16]
    city = locality(row["place"])
    loc = bool(city and any(x.isalpha() for x in city) and city == folded(row["city"]))
    shape, duration = [bool(words(meta[i])) and words(meta[i]) == words(tags.get(k, "")) for i, k in enumerate(("shape", "duration"))]
    madar = re.fullmatch(r"madar node [1-9]\d{0,3}", t) is not None
    mid = max(0, (len(block)-84)//2)
    anchor = block[mid:mid+84] if len(block) >= 10 and n else ""
    direct_terms = set(t.split())
    if src == "mufon" and direct_terms <= {
        "a", "an", "and", "data", "missing", "no", "not", "description", "unknown", "n",
        "none", "na", "classified", "redacted", "ufo", "abduction", "case", "sighting",
        "report", "see", "above", "below", "video", "picture", "photo", "available", "information",
    }:
        n = 0
    title, split, body = b.partition("\n\n")
    two_fields = bool(src == "mufon" and split and content(title) and content(body)
                      and compact(title) == compact(clean(row["short"]))
                      and compact(body) == compact(clean(row["a"]))
                      and content(title) != content(body))
    return dict(kind=kind, codec=codec, chars=n, fields=two_fields, terms=unique, block=len(block), direct=len(compact(a)),
                copy=len(compact(b)), digest=hashlib.sha256(block.encode("utf8")).hexdigest() if block else "",
                city=loc, shape=shape, duration=duration, note=note_match, madar=madar, clock=bool(clock and clock == copyclock),
                day=bool(day and day == copyday), anchor=anchor, number=num, source=src, minute=copyday+" "+copyclock)


UNUSABLE_TOWN = {
    "", "no city provided", "unknown", "no", "no city", "none", "na", "n a", "unk",
    "city", "not provided", "not sure", "unsure", "withheld", "anonymous", "various",
    "other", "not listed", "not given", "redacted", "usa", "u s a", "united states",
}
CODE = re.compile(r"^\d{6}[a-z]{0,2}\s+[a-z]{2}\d\s+[a-z]{2}\s+\S+", re.I)
OMISSION = re.compile(r"\[description omitted by submitter[^\]]*\]", re.I)


def inspect_fields(r, row, meta):
    """Additional structural tests. Sensitive source strings stay local."""
    if r["number"] != row["n"] or r["source"] != row["s"]:
        raise ValueError("additional evidence out of order")
    town = folded(row["city"])
    r["city"] = r["city"] and town not in UNUSABLE_TOWN
    r["specific"] = (r["shape"] and r["duration"] and words(meta[0]) not in {"unknown", "other", "none", "n a"}
                     and words(meta[1]) not in {"unknown", "none", "n a", "unsure", "0", "not known"})
    r["city_stem"] = (town not in UNUSABLE_TOWN and
                      folded(clean(row["place"]).split(",")[0].split("(")[0]) == town)
    r["coded"] = bool(row["s"] == "mufon" and r["fields"] and CODE.match(row["short"].strip())
                      and not any(r["other_complete"]))
    r["variant"] = ""
    if row["s"] == "mufon" and OMISSION.search(row["a"]):
        s = content(clean(row["short"]))
        r["terms"] = len(set(s.split()))
        r["chars"] = min(r["chars"], len(s.replace(" ", "")))
        r["fields"] = False
    r["loss_pattern"] = False
    r["literal_fields"] = False
    if row["s"] == "mufon":
        title, body = clean(row["short"]), clean(row["a"])
        literal = title + "\n\n" + body
        copy = recover(row["b"])[0]
        r["loss_pattern"] = (literal.count("\ufffd") >= 50 and len(re.findall("\ufffd+", literal)) >= 30
                             and literal.replace("\ufffd", "1") == copy)
        reject = {"abduction case", "none provided", "no description", "see above", "unknown", "no information"}
        r["literal_fields"] = (r["fields"] and literal == copy and all(
            len(content(v)) >= 8 and len(content(v).split()) >= 2 and content(v) not in reject for v in (title, body)))
    if r["kind"] not in {"passage", "excerpt"}:
        return
    direct = direct_body(row["s"], row["n"], row["short"], row["a"])
    a = compact(direct)
    b = row["b"] if row["s"] == "mufon" else NOTE.sub(" ", footer(row["b"])[0])
    b = compact(recover(b)[0] if r["codec"] else b)
    if (not a and len(compact(meta[3])) >= 500 and r["day"] and r["clock"] and r["city"] and
            r["shape"] and r["duration"] and r["city_minute_counts"] == [1, 1]):
        # The direct site can include a report in the notes field.
        note, annotated = compact(meta[3]), compact(footer(row["b"])[0])
        blocks = SequenceMatcher(None, note, annotated, autojunk=False).get_matching_blocks()
        longest = max(k.size for k in blocks)
        if longest >= 500 and sum(k.size for k in blocks) == len(note):
            r["variant"] = "annotation"
            r["note_run"] = longest
        return
    if not (r["found"] == [1, 1] and not any(r["others"])):
        return
    if r["kind"] == "excerpt" and r["block"] >= 48 and r["terms"] >= 8 and row["s"] == "mufon":
        if (compact(clean(row["short"])) == b and
                words(row["a"]).startswith("this case has been assigned by the cms admin")):
            r["variant"] = "title"
    if r["kind"] == "passage" and 80 <= min(len(a), len(b)) and max(len(a), len(b)) <= 2500:
        # Require long identical runs, including at least two anchors when
        # the longest run alone would not support identification.
        blocks = SequenceMatcher(None, a, b, autojunk=False).get_matching_blocks()
        matched = sum(k.size for k in blocks)
        if (max(len(a), len(b))-matched <= 10 and matched >= .94 * max(len(a), len(b))
                and sum(k.size >= 24 for k in blocks) >= 2 and r["block"] >= 42):
            r["variant"] = "edits"
