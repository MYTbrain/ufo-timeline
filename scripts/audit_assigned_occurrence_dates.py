"""Screen retained source rows and check the date precision in a released summary."""

import argparse
import csv
import gzip
import hashlib
import json
import re
from collections import Counter
from pathlib import Path

from build_canonical_web_artifacts import StableEventIdAllocator
from parser.canonical_schema import source_row_hash


MENTION = re.compile(r"\b(?:in|of|during|around)\s+(1[789]\d\d|20[012]\d)\b(?!\s*(?:ft\b|feet\b|mph\b|m\b))", re.I)
ASSIGNED = re.compile(r"\bartificial date\b", re.I)


def read_rows(path):
    with path.open(encoding="utf-8-sig", errors="replace", newline="") as handle:
        reader = csv.DictReader(handle)
        for number, row in enumerate(reader, start=2):
            yield number, reader.fieldnames, row


def audit(source_dir, canonical, summaries, publication):
    by_hash = {}
    year_mentions = []
    counts = Counter()
    for number, fields, row in read_rows(source_dir / "nuforcpy.csv"):
        counts["nuforc_rows"] += 1
        if ASSIGNED.search(row["note"] or ""):
            by_hash[source_row_hash(fields, row)] = {
                "report": row["No"], "row": number, "occurred": row["Occurred"].strip(),
            }
    for number, _, row in read_rows(source_dir / "ufocat2023.csv"):
        counts["ufocat_rows"] += 1
        year = (row["YEAR"] or "").strip()
        other = sorted({v for v in MENTION.findall(row["NOTES"] or "") if v != year})
        if other and re.fullmatch(r"\d{4}", year):
            year_mentions.append({"prn": row["PRN"], "row": number, "year": year, "mentions": other})

    # Select only rows containing a candidate native ID. Require the original
    # NUFORC row hash before associating a candidate with a canonical event.
    ids = b"|".join(re.escape(item["report"].encode()) for item in by_hash.values())
    native_id = re.compile(rb'"source_native_id"\s*:\s*"(?:' + ids + rb')"')
    event_reports = {}
    allocator = StableEventIdAllocator()
    with canonical.open("rb") as handle:
        for line in handle:
            if not native_id.search(line):
                continue
            event = json.loads(line)
            matches = []
            for member in event["source_provenance"]:
                item = by_hash.get(member["source_row_hash"])
                if item and member["source_name"] == "nuforc":
                    matches.append(item)
            if matches:
                event_id = allocator.event_id_for(event)
                for item in matches:
                    item["event_id"] = event_id
                event_reports[event_id] = matches
    for shard in sorted(summaries.glob("summary_*.json.gz")):
        with gzip.open(shard, "rt", encoding="utf-8") as handle:
            for row in json.load(handle):
                for item in event_reports.get(row["event_id"], ()):
                    item.update(summary_source=row["source"], summary_day=row.get("sort_date_iso"),
                                summary_precision=row.get("date_precision"), shard=shard.name)
    precision = Counter(item.get("summary_precision", "unmatched") for item in by_hash.values())
    declared = {Path(obj["key"]).name: obj["sha256"] for obj in json.loads(publication.read_bytes())["objects"]
                if "/summary_shards/" in obj["key"]}
    matched = {item["shard"] for item in by_hash.values() if "shard" in item}
    for name in matched:
        if digest(summaries / name) != declared.get(name):
            raise ValueError(f"Summary shard differs from the published release receipt: {name}")
    return {
        "source_sha256": {name: digest(source_dir / name) for name in ("ufocat2023.csv", "nuforcpy.csv")},
        "summary_manifest_sha256": digest(summaries.parent / "summary_manifest.json"),
        "publication_receipt_sha256": digest(publication),
        "matched_shards_verified": len(matched),
        "counts": dict(counts, assigned_day_notes=len(by_hash), ufocat_year_mention_rows=len(year_mentions),
                       ufocat_distinct_prns=len({r["prn"] for r in year_mentions})),
        "assigned_day_summary_precision": dict(precision),
        "nuforc_editorial_notes": list(by_hash.values()), "ufocat_review_candidates": year_mentions,
    }


def digest(path):
    with path.open("rb") as handle:
        return hashlib.file_digest(handle, "sha256").hexdigest()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ("source_dir", "canonical", "summaries", "publication", "output"):
        parser.add_argument(name, type=Path)
    args = parser.parse_args()
    result = audit(args.source_dir, args.canonical, args.summaries, args.publication)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(result, indent=2) + "\n", encoding="utf-8")
    print(result["counts"], result["assigned_day_summary_precision"])
