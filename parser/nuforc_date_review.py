"""Review the assigned occurrence day of NUFORC 49840 after deduplication."""

from typing import Any, Mapping

from .occurrence_date_packet import apply_packet


REVIEW_ID = "nuforc-49840-occurrence-range"
ASSIGNED_DAY = "1990-06-30"
REVIEW = {
    "review_id": REVIEW_ID,
    "status": "assigned_source_day",
    "label": "1990–1991 (approximate)",
    "reason": "NUFORC assigned June 30, 1990 for filing. The report heading says 1991. "
              "The witness placed the sighting during their 1990–1991 stay in Scottsdale.",
    "source_url": "https://nuforc.org/sighting/?id=49840",
}

# An exact source copy can be a singleton or share a representative with
# another reviewed copy. A new member requires a fresh provenance review.
MEMBERS = {
    "cin_69c3525a9b92075dee3fe5a8": ("ufocat", "ufocat2023.csv", "320610", 304916,
                                    "f7e25512c6a804875bb04fe2c9f713116945772d", "6/30/1990"),
    "cin_d2bd7fc53a3bac8c99264e64": ("nuforc", "nuforcpy.csv", "49840", 36703,
                                    "ab4612ef5a070d54d44d46ddd240b1e42aadcb28", ASSIGNED_DAY),
    "cin_4423a7a7714996e13315c483": ("phenomenainon_updb", "phenomenAInon_UPDB.csv", "5253230", 71212,
                                    "cf8f1ab66648e2625bd98343288e184a1864797b", ASSIGNED_DAY),
}
PRIMARY = {(fields[0], fields[2]): key for key, fields in MEMBERS.items()}
BOUNDS = {
    "date_iso": "1990-01-01",
    "end_date_iso": "1991-12-31",
    # Midpoint follows the existing reviewed-year sort convention.
    "sort_date_iso": "1990-12-31",
    "date_precision": "range",
    "date_interval_semantics": "source_calendar_precision_bounds_not_observed_days",
    "date_recovery_contract": REVIEW_ID,
    "exact_day_eligible": False,
    "same_day_match_strength": "none",
}


def apply_assigned_day_review(event: Mapping[str, Any]) -> Mapping[str, Any]:
    primary = PRIMARY.get((event.get("source_name") or event.get("source"),
                           str(event.get("source_native_id") or event.get("source_id"))))
    if primary is None:
        return apply_packet(event)
    members = event.get("source_provenance") or []
    ids = event.get("canonical_input_ids") or []
    keys = ("source_name", "source_file", "source_native_id", "source_row_number", "source_row_hash")
    source, filename, native_id, number, row_hash, date_raw = MEMBERS[primary]
    if (primary not in ids or len(ids) != len(set(ids)) or
            sorted(ids) != sorted(m.get("canonical_input_id", "") for m in members) or
            any(tuple(m.get(k) for k in keys) != MEMBERS.get(m.get("canonical_input_id"), ())[:5] for m in members) or
            event.get("canonical_input_id") not in (None, primary) or event.get("source_file") != filename or
            event.get("source_row_number", number) != number or event.get("source_row_hash", row_hash) != row_hash or
            event.get("date_raw") != date_raw):
        raise ValueError(f"{REVIEW_ID}: source identity changed for {source} {native_id}")
    if event.get("date_review") == REVIEW and all(event.get(k) == v for k, v in BOUNDS.items()):
        return event
    if (event.get("date_iso") != ASSIGNED_DAY or event.get("sort_date_iso") != ASSIGNED_DAY or
            event.get("end_date_iso") not in (None, ASSIGNED_DAY) or
            event.get("date_precision") not in ("day", "exact_day") or event.get("date_review")):
        raise ValueError(f"{REVIEW_ID}: occurrence date changed for {source} {native_id}")
    return {**event, **BOUNDS, "date_review": dict(REVIEW)}
