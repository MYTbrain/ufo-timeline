"""Replay the five private, hash-pinned CSV files and UPDB database export.

Requires Python 3.11+ and pyahocorasick. Only aggregate counts and hashes
are written to stdout. The private locators constrain which rows are kept
in memory. No report body, URL, name or verbatim fragment is exported.
"""
import argparse
from collections import Counter, defaultdict
import csv
import hashlib
import json
from pathlib import Path

if __package__:
    from .build_republication_release import PINS, adjudicate, load, require
    from .republication_archive import DATABASE, assess
    from .republication_decisions import corroborated
    from .republication_qualifiers import qualify
    from .republication_controls import challenge
    from .republication_evidence import evidence, inspect_fields, minute
else:
    from build_republication_release import PINS, adjudicate, load, require
    from republication_archive import DATABASE, assess
    from republication_decisions import corroborated
    from republication_qualifiers import qualify
    from republication_controls import challenge
    from republication_evidence import evidence, inspect_fields, minute


FILES = {
    "mufon": "mufonpy.csv",
    "nuforc": "nuforcpy.csv",
    "phenomenainon_updb": "phenomenAInon_UPDB.csv",
    "ufocat": "ufocat2023.csv",
    "majestic": "majestic.csv",
}
AGGREGATE = "phenomenainon_updb"
DIRECT = {"mufon", "nuforc"}


def archive_reader(archive):
    pinned = json.loads(Path(__file__).with_name("catalog_sources.json").read_bytes())["pins"]

    def rows(source):
        filename = FILES[source]
        path = archive / filename
        with path.open("rb") as fp:
            require(hashlib.file_digest(fp, "sha256").hexdigest() == pinned[filename]["sha256"], filename)
        with path.open(encoding="utf-8-sig", newline="") as fp:
            total = 0
            for total, entry in enumerate(csv.DictReader(fp), 1):
                yield total+1, entry
            require(total == pinned[filename]["records"], (filename, "row count"))
    return rows


def row_digest(record):
    # SHA-1 is the imported locator, with SHA-256 enforced on the whole file.
    values = [str(v or "") for k, v in record.items() if k is not None]
    if record.get(None):
        values.extend(["__extra_columns__", *record[None]])
    buf = json.dumps(values, ensure_ascii=False, separators=(",", ":")).encode("utf8", "replace")
    return hashlib.sha1(buf).hexdigest()


def archive_key(source, r):
    if source == AGGREGATE:
        return r["name"].strip().casefold(), r["source_id"].strip().lstrip("Ss")
    return source, r["No"].strip()


def select_rows(archive, members):
    wanted = defaultdict(dict)
    for item in members.values():
        for source, row, native, pin in item["provs"]:
            require(row not in wanted[source], ("duplicate source row", source, row))
            wanted[source][row] = (native, pin)
    require(set(wanted) == set(FILES), "provenance sources")
    content = {}
    for source, ids in wanted.items():
        seen = 0
        for row, raw in archive(source):
            if row not in ids:
                continue
            native, digest = ids[row]
            require(digest == row_digest(raw), ("locator changed", source, row))
            seen += 1
            if source in DIRECT or source == AGGREGATE:
                require(str(native) == raw["id" if source == AGGREGATE else "No"], ("number", source, row))
                content[source, row] = raw
        require(seen == len(ids), ("missing row", source))
    return content, {key: len(items) for key, items in wanted.items()}


def timing(src, obs, copy, submitted):
    day = minute(src, obs)[0]
    other = copy[:10]
    if day == other:
        return "same"
    if src == "nuforc":
        return "epoch" if other == "1900-01-01" else "delta"
    if not day:
        return "filing" if submitted.strip()[:10] == other else "missing"
    if day.endswith("-00-00") and other == day[:4]+"-01-01":
        return "year"
    if day.endswith("-00") and other == day[:7]+"-01":
        return "month"
    return "noYear" if day.startswith("0000") else "else"


def comparisons(pointers, members, content):
    def collect(item, allowed):
        result = {}
        for s, r, *_ in item["provs"]:
            if s in allowed:
                key = archive_key(s, content[s, r])
                require(key not in result, ("repeated native key", s, r))
                result[key] = content[s, r]
        return result

    for pointer in pointers:
        i, j = pointer[:2]
        xa, xb = members[str(i)], members[str(j)]
        require(xa["links"] == xb["links"] == pointer and xa["src"] in DIRECT and xb["src"] == AGGREGATE,
                ("pointer", i))
        a, b = collect(xa, DIRECT), collect(xb, {AGGREGATE})
        first = xa["src"], str(xa["native"])
        shared = a.keys() & b.keys()
        require(first in shared and a[first] is content[xa["src"], xa["row"]] and
                b[first] is content[xb["src"], xb["row"]], ("primary", i))
        same = len(shared) == len(xa["provs"]) == len(xb["provs"])
        exact = xa["precision"] == xb["precision"] == "exact_day" and xa["day"]
        state = "different" if xa["day"] != xb["day"] else "exact" if exact else "partial"
        for src, num in [first, *sorted(shared - {first})]:
            x, y = a[src, num], b[src, num]
            if src == "nuforc":
                obs, place, short, body, submitted = x["Occurred"], x["Location"], "", x["Description"], x["Reported"]
                meta = [x[k] for k in ("Shape", "Duration", "Characteristics", "note")]
            else:
                obs, place, short, body, submitted = [x[k] for k in (
                    "Date/Time of Event", "Location of Event", "Short Description", "Long Description", "Date Submitted")]
                meta = [""]*4
            row = dict(i=i, j=j, s=src, n=num, obs=obs, place=place, a=body, short=short, up=y["date"],
                       b=y["description"], city=y["city"], country=y["country"], copy_id=y["id"],
                       duration=meta[1], features=meta[2])
            keys = dict(i=i, j=j, status=timing(src, obs, y["date"], submitted), primary=(src, num) == first,
                        shared=len(shared), equal=same, state=state)
            yield row, meta, keys


def replay(archive, src, base):
    csv.field_size_limit(10_000_000)
    records = archive_reader(archive)
    pointers = load(base, "accounts", "catalog_")["pointers"]
    members = load(src, "members")
    content, rows = select_rows(records, members)
    require(len(members) == 100572 and len(pointers) == 50286, "pointer count")
    scored = []
    for raw, meta, keys in comparisons(pointers, members, content):
        scored.append(dict(evidence(raw, meta), **keys))
    require(len(scored) == 52038, "shared numbers")
    controls, assessed = challenge(scored, records)
    for item, (raw, meta, _) in zip(assessed, comparisons(pointers, members, content), strict=True):
        inspect_fields(item, raw, meta)
    expected = load(src, "components")
    for item, prior in zip(assessed, expected, strict=True):
        require(item == prior, ("component", item["i"], sorted(k for k in item if item[k] != prior.get(k))))
    extra = assess(archive / "sources" / DATABASE, assessed, comparisons(pointers, members, content))
    require(extra == load(src, "archive-checks"), "archive comparison")
    qualifiers = qualify(records, members, assessed, load(src, "effective"))
    require(qualifiers == load(src, "qualifiers"), "header qualifier review")
    findings = adjudicate(corroborated(assessed, extra))
    require(findings == load(src, "findings"), "adjudications")
    return dict(rows=rows, controls=controls, archive={k: v for k, v in extra.items() if k != "members"},
                outcomes=dict(Counter(x["hold"] or "linked" for x in findings)),
                matchedReports=sum(x["verified"] for x in findings), componentSha256=PINS["components"],
                qualifierPairs=len(qualifiers), qualifierSha256=PINS["qualifiers"],
                decisionsSha256=PINS["findings"])


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ("archive", "input", "base"):
        parser.add_argument("--"+name, type=Path, required=True)
    opts = parser.parse_args()
    print(json.dumps(replay(opts.archive, opts.input, opts.base), indent=2))
