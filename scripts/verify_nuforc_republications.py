"""Verify NUFORC republication candidates against both pinned original CSVs.

The catalog exporter concatenated an ID heading, a lead and the report.
We allow exactly that heading and at most one missing separator near the
beginning. All normalized characters in the direct account must be present,
in order, at the start of the UPDB copy. No partial similarity threshold.
"""
from collections import Counter, defaultdict
from datetime import datetime
from pathlib import Path
import argparse
import csv
import gzip
import hashlib
import html
import json
import re
import unicodedata

PINS = {
    "nuforcpy.csv": "acf404705d89d5ed555fa74252c3acff3ce5af89aa6e5dbf4a6f478a53cb8953",
    "phenomenAInon_UPDB.csv": "fc52d14fb6f8af54ddd05e2d82a743cc25d3db6866bc03e1c056deca9b76c5c4",
    "pointer-rows.json.gz": "203f86b06ad27b6dab6504c6975c7cda83ff81c934ade15e1b7900b6b2b3f23a",
    "catalog_accounts.json.gz": "dfe1585559f730d6da41b7a090b2710e4630e327f97cd862b3f2edb89892d03a",
}


def require(ok, reason):
    if not ok:
        raise ValueError(reason)


def checked(path):
    with path.open("rb") as f:
        require(hashlib.file_digest(f, "sha256").hexdigest() == PINS[path.name], path.name)
    return path


def normalize(value):
    text = unicodedata.normalize("NFKC", html.unescape(value or "")).casefold()
    return " ".join(re.findall(r"[^\W_]+", text))


def canonical(row):
    # Same representation as the original catalog provenance.
    fields = [str(v or "") for k, v in row.items() if k is not None]
    if row.get(None):
        fields += ["__extra_columns__", *row[None]]
    return json.dumps(fields, ensure_ascii=False, sort_keys=True, separators=(",", ":")).encode("utf8", "replace")


def timestamp(value):
    raw = value.strip()[:16]
    try:
        return datetime.strptime(raw, "%Y-%m-%d %H:%M").isoformat(timespec="minutes")
    except ValueError:
        return ""


def body(text, native):
    prefix = "NUFORC UFO Sighting " + native
    if not text.startswith(prefix) or "NUFORC UFO Sighting" in text[len(prefix):]:
        return ""
    return normalize(text[len(prefix):])


def compare(direct, copy):
    """Input strings use the original normalized word protocol, without the verified heading."""
    length, distinct = len(direct), len(set(direct.split()))
    if length < 180 or distinct < 25:
        return "insufficient_text", -1, ""
    if not copy:
        return "no_copy_text", -1, ""
    cut = -1
    if not (copy == direct or copy.startswith(direct + " ")):
        # Never remove arbitrary spaces. Only a single split of a glued lead
        # is eligible, and no character can be inserted or discarded.
        pos = next((i for i, (a, b) in enumerate(zip(direct, copy)) if a != b), -1)
        if not 1 <= pos <= 150 or copy[pos] != " ":
            return "different_text", -1, ""
        joined = copy[:pos] + copy[pos+1:]
        if not (joined == direct or joined.startswith(direct + " ")):
            return "different_text", -1, ""
        cut = pos
    tail = copy[length + int(cut != -1):].strip()
    kind = "none" if not tail else next((p for p in (
        "nuforc note", "nuforc notes", "shape", "duration", "characteristics"
    ) if tail.startswith(p + " ") or tail == p), "")
    if not kind:
        return "unverified_suffix", cut, ""
    return ("heading" if cut == -1 else "title_break"), cut, kind


def fingerprint(text):
    return hashlib.sha256(text.encode()).hexdigest()


def index_sources(root, refs):
    entries = {}
    keys = {"nuforc": Counter(), "phenomenainon_updb": Counter()}
    direct_signatures = Counter()
    for domain, name in (("nuforc", "nuforcpy.csv"), ("phenomenainon_updb", "phenomenAInon_UPDB.csv")):
        wanted = refs[domain]
        with checked(root / name).open(encoding="utf-8-sig", newline="") as handle:
            for row_number, row in enumerate(csv.DictReader(handle), start=2):
                if domain == "nuforc":
                    native = row["No"].strip()
                    text = body(row["Description"], native)
                    stamp = timestamp(row["Occurred"])
                    signature = fingerprint(text.replace(" ", ""))
                    if text:
                        direct_signatures[signature] += 1
                else:
                    if row["name"].strip().casefold() != "nuforc":
                        continue
                    native = row["source_id"].strip()
                    if native[:1].casefold() == "s":
                        native = native[1:]
                    if row_number in wanted:
                        text = normalize(row["description"])
                        stamp = timestamp(row["date"])
                        signature = ""
                keys[domain][native] += 1
                if row_number not in wanted:
                    continue
                event_id, member_hash = wanted[row_number]
                record = canonical(row)
                require(hashlib.sha1(record).hexdigest() == member_hash, "source member changed")
                entries[event_id] = (native, text, stamp, signature, hashlib.sha256(record).hexdigest())
    require(len(entries) == sum(map(len, refs.values())), "unmatched source rows")
    return entries, keys, direct_signatures


def audit(root, locators, prior):
    csv.field_size_limit(10_000_000)
    events = {int(k): v for k, v in json.loads(gzip.decompress(checked(locators).read_bytes())).items()}
    previous = json.loads(gzip.decompress(checked(prior).read_bytes()))
    require(len(events) == 150190 and previous["version"] == "2026-12-14.2", "review baseline")
    refs = defaultdict(dict)
    selected = []
    for i, j, *_ in previous["pointers"]:
        d, u = events[i], events[j]
        if d["src"] != "nuforc":
            continue
        require(u["src"] == "phenomenainon_updb" and d["links"][:2] == u["links"][:2] == [i,j], "different link")
        for ident, record in ((i,d), (j,u)):
            src, num = record["src"], record["row"]
            matches = [p for p in record["provs"] if p[:2] == [src, num]]
            require(len(matches) == 1 and num not in refs[src], "ambiguous primary")
            refs[src][num] = (ident, matches[0][3])
        selected.append((i,j))
    require(len(selected) == 39242, "NUFORC queue")
    entries, keys, signatures = index_sources(root, refs)
    output = []
    for i, j in selected:
        d, u = events[i], events[j]
        n, story, t, sig, h1 = entries[i]
        native, text, local, _, h2 = entries[j]
        require(n == native == str(d["native"]) and n.isdecimal(), "native ID check")
        method, cut, tail = compare(story, text)
        if d.get("bound") or u.get("bound") or not story:
            method = "source_boundary"
        elif keys["nuforc"][n] != 1 or keys["phenomenainon_updb"][n] != 1:
            method = "nonunique_number"
        elif len(d["provs"]) != 1 or len(u["provs"]) != 1:
            method = "compound_record"
        elif not (d["precision"] == u["precision"] == "exact_day" and d["day"] and u["day"]):
            method = "inexact_day"
        elif d["day"] != u["day"]:
            method = "conflicting_days"
        elif not t or local != t or t[:10] != d["day"]:
            method = "clock_check"
        elif signatures[sig] != 1:
            method = "repeated_narrative"
        if method in ("heading", "title_break"):
            require(not d.get("warning") and not u.get("warning"), "qualifying date carries an exclusion")
        output.append(dict(direct=i, copy=j, native=n, sourceRow=d["row"], copyRow=u["row"],
                           method=method, day=d["day"], stamp=t, copyStamp=local, characters=len(story),
                           distinct=len(set(story.split())), separator=cut, suffix=tail,
                           narrativeSha256=fingerprint(story), directSha256=h1, copySha256=h2))
    return output


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for option in ("root", "locators", "prior", "output"):
        parser.add_argument("--" + option, type=Path, required=True)
    args = parser.parse_args()
    result = audit(args.root, args.locators, args.prior)
    encoded = (json.dumps(result, ensure_ascii=False, sort_keys=True, separators=(",", ":")) + "\n").encode()
    blob = gzip.compress(encoded, mtime=0, compresslevel=9)
    require(args.output.suffix == ".gz" and not args.output.is_symlink(), "use a private gzip output")
    if args.output.exists():
        require(args.output.is_file() and gzip.decompress(args.output.read_bytes()) == encoded, "output drift")
    else:
        with args.output.open("xb") as f:
            f.write(blob)
    print(hashlib.sha256(encoded).hexdigest(), Counter(x["method"] for x in result))


if __name__ == "__main__":
    main()
