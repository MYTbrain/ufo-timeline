"""Build the sparse 2026-12-14 decision layers. Never modify the source data.

Inputs come from the hash-sealed audit and controlled replays documented in
docs/qa/catalog-integrity/README.md. A different release needs fresh comparisons.
"""
import argparse
import csv
import gzip
import hashlib
import json
from datetime import date
from pathlib import Path

if __package__:
    from . import verify_catalog_sources as source_gate
else:
    import verify_catalog_sources as source_gate

VERSION = "2026-12-14.1"
INPUTS = {
    "date_holds.csv": "fcf95c918dc1e2e8382e493321269b5eabdec6e8718f118308c0d747b95a8810",
    "partial_intervals.csv": "d0c1e20a7f5df22680c0a3aa855ac4dd351169d649af93f8a4eb009e2b048415",
    "country_review.csv": "173b0506ed0f279c4515d1febd61cce3cca0fe5713787fab84cb77a47725f01f",
    "dependence.json": "c03c563977578e9cb21423eccfd3b0afd3cf31c53cc1534d7a1b684cef6ffd4b",
    "source_exceptions.json": "15ca6b4028686a999eff7efd01483392b88e21b7adcd78a33c25521652be0edb",
}
REASONS = ["", "source_date_approximate", "source_date_flagged_erroneous",
           "source_publication_date", "source_date_time_flag_requires_review"]


def require(condition, message):
    if not condition:
        raise ValueError(message)


def checked(path, sha256, compressed=False):
    data = path.read_bytes()
    if compressed:
        data = gzip.decompress(data)
    require(hashlib.sha256(data).hexdigest() == sha256, f"Input changed: {path.name}")
    return data


def locator(row):
    return [int(row["event"].removeprefix("event:")), row["source"],
            int(row["chunk"].removeprefix("chunk_")), int(row["detailIndex"])]


def bounds(row):
    return [row[name].removeprefix("day:") for name in ("lower", "upper")]


def calendar_key(value):
    # The source includes a 0000–0009 decade. Validate year zero against
    # the same Gregorian leap cycle without rewriting the historical bound.
    require(len(value) == 10, "Noncanonical ISO date")
    date.fromisoformat("0400" + value[4:] if value.startswith("0000-") else value)
    return value


def packet_dates(args):
    for key, pin in INPUTS.items():
        checked(args.audit / key, pin)

    def rows(name):
        with (args.audit / (name + ".csv")).open(encoding="utf-8-sig", newline="") as f:
            yield from csv.DictReader(f)

    decisions = {}
    for row in rows("date_holds"):
        key = locator(row)
        decisions[key[0]] = key + [row["precision"], row["sortDay"].removeprefix("day:"),
                                    REASONS.index(row["chronologyReason"]), None, None,
                                    row["sourceCode"].removeprefix("code:")]
    require(len(decisions) == 3624, "Hold count")
    extras = json.loads(checked(args.inputs / "approximate.json", "b2e059fa3e17c48c81ee6b9a9d8cab1187795127fe6c0b76473e186717c32c9a"))
    require(len(extras) == 844, "Bounded approximate dates")
    partials = list(rows("partial_intervals"))
    require(len(partials) == 24317, "Calendar intervals")
    partials.extend(dict(zip(partials[0], item, strict=True)) for item in extras)
    for row in partials:
        key = locator(row)
        lo, hi = bounds(row)
        day = row["sortDay"].removeprefix("day:")
        require(calendar_key(lo) <= calendar_key(day) <= calendar_key(hi)
                and lo != hi, f"Bounds {key}")
        prefix = key + [row["precision"], day, REASONS.index(row["chronologyReason"])]
        prev = decisions.get(key[0], prefix + [None, None, ""])
        require(prev[:7] == prefix and prev[7:9] == [None, None], f"Date conflict {key}")
        decisions[key[0]] = prefix + [lo, hi, prev[9]]
    countries = [locator(row) + [row["explicitCountryCode"], float(row["servedLatitude"]),
                                float(row["servedLongitude"])] for row in rows("country_review")]
    require(len(countries) == len({p[0] for p in countries}) == 297, "Country flags")
    after = json.loads((args.audit / "dependence.json").read_bytes())["afterReport"]
    require(len(after) == 49, "NUFORC date diagnostics")
    return dict(version=VERSION, reasons=REASONS, decisions=sorted(decisions.values()),
                countries=sorted(countries), reported=[[int(r[0]), r[3], r[4]] for r in after])


def packet_links(args):
    src = json.loads(checked(args.inputs / "accounts.json.gz",
                     "1fd04280b9a4a97b983f6ff28b8d1e2fd22d77376aeb2098cb5b8ccf39d5217d", True))
    checked(args.crosswalk, "c2a6e8bf3a48d7120b6439095e620b7f4cbe2d96dabb7958e793111ee0756f89")
    strong = {(row[0], row[1]): row for row in src["pairs"]}
    conflicts = {(row[0], row[1]): row[2:] for row in src["conflicts"]}
    seen = set()
    other = []
    with gzip.open(args.crosswalk, "rt", encoding="utf8", newline="") as f:
        for row in csv.DictReader(f):
            ids = int(row["primary_event_id"]), int(row["updb_event_id"])
            require(not seen.intersection(ids) and ids[0] != ids[1], "Non-disjoint crosswalk")
            seen.update(ids)
            if ids in strong:
                p = strong[ids]
                require(p[3] == int(row["upstream_native_account_id"]) and
                        p[6] == int(row["upstream_source"] == "nuforc"), "Account mismatch")
            else:
                other.append([*ids, *conflicts.get(ids, [])])
    require(len(strong) == 38441 and len(other) == 75098 and len(conflicts) == 16 and
            sum(len(r) == 4 for r in other) == 16, "Account totals")
    return dict(version=VERSION, pairs=src["pairs"], pointers=sorted(other))



def validate_sources(root, replay):
    """Preserve the archival parser's lossless output, gate the release projection."""
    csv.field_size_limit(10_000_000)
    for name, pin in source_gate.PINS["pins"].items():
        result = source_gate.inspect(root, name, pin, replay)
        require(not result["failures"], f"Source rejected {name}: {dict(result['failures'])}")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for arg in ("audit", "inputs", "crosswalk", "sources", "output"):
        parser.add_argument("--" + arg, required=True, type=Path)
    parser.add_argument("--reviewed-replay", action="store_true",
                        help="Use only for the pinned archive with the 176120/176121 hold.")
    args = parser.parse_args()
    validate_sources(args.sources, args.reviewed_replay)
    packets = {"catalog_dates": packet_dates(args), "catalog_accounts": packet_links(args)}
    args.output.mkdir(parents=True, exist_ok=True)
    for key, packet in packets.items():
        raw = json.dumps(packet, separators=(",", ":"), allow_nan=False).encode("utf8")
        data = gzip.compress(raw, compresslevel=9, mtime=0)
        target = args.output / (key + ".json.gz")
        require(not target.is_symlink() and (not target.exists() or target.stat().st_nlink == 1),
                f"Shared output {target.name}")
        if not target.exists() or target.read_bytes() != data:
            target.write_bytes(data)
        print(key, len(data), len(raw), hashlib.sha256(raw).hexdigest(),
              {k: len(v) for k, v in packet.items() if isinstance(v, list)})


if __name__ == "__main__":
    main()
