"""Repeat the second-pass screen against the original logical CSV rows."""
import calendar
from collections import Counter
from datetime import date
import json
from pathlib import Path
import re
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from scripts.audit_assigned_occurrence_dates import read_rows
from parser.canonical_schema import source_row_hash

EDITORIAL = re.compile('\\b(?:assign\\w*|arbitrar\\w*|placeholder|fictitious|fabricat\\w*|invent\\w*|manufactur\\w*|made[- ]up|substitut\\w*|default|sort(?:ing)?|index(?:ing)?)\\b.{0,45}\\b(?:date|day|month|year|report)\\b|\\b(?:date|day|month|year)\\b.{0,50}\\b(?:assign\\w*|arbitrar\\w*|placeholder|fictitious|fabricat\\w*|invent\\w*|substitut\\w*|default|sort(?:ing)?|index(?:ing)?|artificial)\\b|\\b(?:date|year|day)\\s+(?:(?:of (?:the )?(?:event|sighting)|is|was|remains|may be)\\s+){0,2}(?:unknown|uncertain|incorrect|wrong|erroneous|flawed|not (?:given|indicated|provided|specified|known))\\b|\\b(?:wrong|incorrect|erroneous|corrected|actual)\\s+(?:date|year)\\b|\\b(?:no|missing)\\s+(?:sighting |event |occurrence )?date\\b|\\bdate of (?:receipt|submission|reporting)\\b', re.I)
ALTERNATE = re.compile('\\b(?:made up|dummy|invented|imaginary|arbitrary|arbitrarily|artificial|fabricated|placeholder|contrived|fictitious)\\b.{0,70}\\b(?:date|day|month|year)\\b|\\b(?:date|day|month|year)\\b.{0,70}\\b(?:imaginary|arbitrarily|dummy|made up|not supplied|unspecified|not stated)\\b|\\b(?:does not|did not|fails to|failed to)\\s+(?:specify|indicate|supply|provide|give|state|mention|remember|recall)\\s+(?:(?:the|a|an|any|precise|exact|specific|sighting|occurrence|incident)\\s+){0,4}(?:date|year)\\b|\\b(?:typographical error|typo|mistake|error)\\s+in\\s+(?:the\\s+)?(?:date|year)\\b|\\b(?:we|nuforc)\\s+(?:have\\s+)?(?:estimated|assumed|entered|selected|chosen|changed|amended)\\s+(?:the |a |an |this )?(?:occurrence |sighting |approximate )?date\\b', re.I)
APPROXIMATE = re.compile('\\b(?:date(?: of (?:the |this )?(?:sighting|incident|event))?|day)(?: (?:and time|above|indicated|given|is|are|was|were|may|might|be|only|very|probably|somewhat)){0,6} approximate\\b', re.I)

def invalid_calendar(row):
    fields = [row.get(k, "").strip() for k in ("YEAR", "MO", "DAY")]
    if not all(s.isdigit() and int(s) > 0 for s in fields):
        return False
    y, m, day = map(int, fields)
    return m > 12 or day > calendar.monthrange(y, m)[1]


def reported_before_occurrence(row):
    try:
        occurred = date.fromisoformat(row["Occurred"].strip()[:10])
        reported = date.fromisoformat(row["Reported"].strip()[:10])
    except (KeyError, ValueError):
        return False
    return (occurred - reported).days > 2


def verify(directory):
    def ledger(folder):
        return json.loads((ROOT / "docs/qa" / folder / "rows.json").read_bytes())
    earlier = {(r["source"], r["row"]) for r in ledger("assigned-occurrence-dates")}
    expected = {(r["source"], r["row"]): r["row_hash"] for r in ledger("occurrence-dates-second-pass")}
    found = {}
    counts = Counter()
    for source, filename in [("nuforc", "nuforcpy.csv"), ("ufocat", "ufocat2023.csv")]:
        for i, fields, row in read_rows(directory / filename):
            counts[source] += 1
            if (source, i) in earlier:
                continue
            note = row.get("note", row.get("NOTES", "")) or ""
            embedded = re.findall(r"\(\((?:NUFORC|[^()]{0,12}Note)[^)]{0,1800}", row.get("Description", ""), re.I)
            text = " ".join([note, *embedded])
            # 290566 is the valid-looking April 30 row adjacent to April 31–35.
            if (EDITORIAL.search(text) or ALTERNATE.search(text) or APPROXIMATE.search(note)
                    or invalid_calendar(row) or reported_before_occurrence(row) or row.get("PRN") == "290566"):
                found[source, i] = source_row_hash(fields, row)
    if found != expected:
        raise ValueError("Candidate set or retained row hashes differ from the published audit")
    print(f"Verified {len(found):,} candidate row hashes across {sum(counts.values()):,} source rows.")


if __name__ == "__main__":
    verify(Path(sys.argv[1]))
