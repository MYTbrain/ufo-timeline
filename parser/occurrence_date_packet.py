"""Apply source-reviewed chronologies to the same deduplicated records on rebuild."""
import json
from functools import lru_cache
from pathlib import Path


@lru_cache(maxsize=1)
def _packet():
    path = Path(__file__).resolve().parents[1] / "docs/qa/occurrence-dates-second-pass/corrections.json"
    packet = json.loads(path.read_bytes())
    return packet["reviews"], {t["canonical_event_id"]: t for t in packet["targets"].values()}


def apply_packet(event):
    reviews, targets = _packet()
    target = targets.get(event.get("canonical_event_id"))
    if target is None:
        return event
    fields = reviews[target["key"]]
    review = fields["review"]
    provenance = event.get("source_provenance") or []
    member_hashes = {m.get("canonical_input_id"): m.get("source_row_hash") for m in provenance}
    if (member_hashes != target["members"] or len(member_hashes) != len(provenance)
            or sorted(event.get("canonical_input_ids") or []) != sorted(member_hashes)
            or (event.get("source_name") or event.get("source")) != target["source"]
            or str(event.get("source_native_id") or event.get("source_id")) != target["source_id"]
            or event.get("source_file") != target["source_file"] or event.get("date_raw") != target["date_raw"]):
        raise ValueError(f"Occurrence date review provenance changed for {target['canonical_event_id']}")
    values = {k: v for k, v in fields.items() if k != "review"}
    if event.get("date_review") == review and all(event.get(k) == v for k, v in values.items()):
        return event
    before = target["canonical_date"]
    if (event.get("date_review") or event.get("date_iso") != before[2] or event.get("sort_date_iso") != before[1]
            or event.get("date_precision") not in (before[4], target["date_precision"])
            or event.get("end_date_iso") not in (before[3], before[1] if target["date_precision"] == "exact_day" else before[3])):
        raise ValueError(f"Occurrence date review input changed for {target['canonical_event_id']}")
    result = {**event, **values, "date_review": review, "date_recovery_contract": review["review_id"]}
    if values["date_precision"] == "approximate":
        result["date_interval_semantics"] = "catalog_point_estimate_unquantified_uncertainty"
    elif not values["exact_day_eligible"]:
        result["date_interval_semantics"] = "source_calendar_precision_bounds_not_observed_days"
    if not values["exact_day_eligible"] or values["sort_date_iso"] != before[1]:
        result["same_day_match_strength"] = "none"
    return result
