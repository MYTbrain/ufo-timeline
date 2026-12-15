"""Read-only source gate. Anomaly accounting in the archival parser remains lossless.

Use this check before publishing an import. The exceptional historical row may be
retained only for a replay with its guarded display correction and unchanged pins.
"""
import argparse
from collections import Counter
import csv
import hashlib
import json
from pathlib import Path
import re
import sys

PINS = json.loads(Path(__file__).with_name("catalog_sources.json").read_bytes())
REPORT = re.compile(r"NUFORC\s+UFO\s+Sighting\s*#?\s*(\d+)", re.I)
BOUNDARY = re.compile(r"\s*\d{4}-\d{2}-\d{2}")
NUFORC = "nuforcpy.csv"


def row_digest(fields):
    return hashlib.sha256(json.dumps(fields, ensure_ascii=False, separators=(",", ":")).encode()).hexdigest()


def anomalies(name, index, fields, columns, allow_reviewed=False):
    """Validate record boundaries without retaining narratives in the error log."""
    issues = []
    if len(fields) != columns:
        issues.append("unexpected_width")
    if name != NUFORC or not fields:
        return issues
    native = fields[0].strip()
    if not native.isdigit():
        issues.append("invalid_native_id")
    # In the pinned export, 11,138 headers in the Color column run directly
    # into a number at the start of the narrative. A prefix elsewhere is
    # not a match. The file digest still guards every legacy header.
    conflicts = []
    for i, value in enumerate(fields):
        if "nuforc" not in value.lower():
            continue
        for match in REPORT.finditer(value):
            number = match.group(1)
            if number == native:
                continue
            if i == 16 and match.start() == 0 and native and number.startswith(native):
                continue
            conflicts.append((i, number))
    # A citation embedded in an otherwise correct 18-column report is possible.
    # These two exact rows explicitly compare the sighting with another report.
    if conflicts:
        if (index in (152317, 152950) and len(fields) == 18
                and row_digest(fields) == PINS["review"][str(index)]):
            return issues
        issues.append("conflicting_report_number")
    if len(fields) >= 18 and fields[16].strip(' "').isdigit() and BOUNDARY.match(fields[17]):
        issues.append("missing_record_boundary")
    if (allow_reviewed and index == 144555 and columns == 18 and len(fields) == 34
            and native == "176120" and fields[16].strip(' "') == "176121"
            and row_digest(fields) == PINS["review"]["144555"]
            and set(issues) == {"unexpected_width", "conflicting_report_number", "missing_record_boundary"}):
        return ["reviewed_boundary_retained"]
    return issues


def inspect(root, name, pin, allow_reviewed=False):
    path = root / name
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for block in iter(lambda: stream.read(1024 * 256), b""):
            digest.update(block)
    failures = Counter()
    exceptions = []
    rows = 0
    damage = 0
    with path.open("r", newline="", encoding="utf-8-sig", errors="strict") as handle:
        reader = csv.reader(handle, strict=True)
        header = next(reader, [])
        if pin["header"] != row_digest(header) or len(header) != len(set(header)):
            failures["header"] += 1
        for index, fields in enumerate(reader, start=2):
            rows += 1
            damage += any("\ufffd" in s for s in fields)
            flags = anomalies(name, index, fields, pin["columns"], allow_reviewed)
            if flags:
                failures.update(k for k in flags if k != "reviewed_boundary_retained")
                if len(exceptions) < 40:
                    exceptions.append(dict(record=index, sha256=row_digest(fields), flags=flags,
                                           columns=len(fields)))
    if digest.hexdigest() != pin["sha256"]:
        failures["file_digest"] += 1
    if rows != pin["records"]:
        failures["row_count"] += 1
    return dict(file=name, rows=rows, sha256=digest.hexdigest(), failures=failures,
                exceptions=exceptions, replacementCharacterRows=damage)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("root", type=Path)
    parser.add_argument("--reviewed-replay", action="store_true",
                        help="Retain only the pinned 176120 / 176121 record for the reviewed historical replay.")
    args = parser.parse_args()
    csv.field_size_limit(10_000_000)
    results = []
    for name, pin in PINS["pins"].items():
        try:
            results.append(inspect(args.root, name, pin, args.reviewed_replay))
        except (UnicodeError, csv.Error, OSError) as exc:
            results.append(dict(file=name, failures={"unreadable": 1}, error=type(exc).__name__))
    ok = not any(item["failures"] for item in results)
    print(json.dumps(dict(passed=ok, reviewedReplay=args.reviewed_replay, sources=results), indent=2))
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
