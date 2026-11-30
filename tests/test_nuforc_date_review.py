import json
from copy import deepcopy
from pathlib import Path

import pytest

from parser.canonical_export import canonical_event_to_normalized_event
from parser.nuforc_date_review import MEMBERS, REVIEW, apply_assigned_day_review
from parser.reviewed_event_corrections import apply_reviewed_event_corrections
from parser.trace_segments import _is_traceable_event
from scripts.build_canonical_web_artifacts import StableEventIdAllocator, compact_summary_event, compact_web_event


RECORDS = json.loads((Path(__file__).resolve().parents[1] / "docs/qa/assigned-occurrence-dates/production.json").read_bytes())["records"]


@pytest.mark.parametrize("record", RECORDS)
def test_served_records_and_rebuild_preserve_witness_range(record):
    detail = record["detail_excerpt"]
    event = {**record["summary"], **detail}
    original = deepcopy(event)
    corrected = apply_reviewed_event_corrections(event)
    assert event == original
    assert apply_reviewed_event_corrections(corrected) == corrected
    assert corrected["raw_event_block"] == detail["raw_event_block"]
    normalized = canonical_event_to_normalized_event(corrected)
    compact = compact_web_event(corrected, event_id_allocator=StableEventIdAllocator())
    for product in (normalized, compact, compact_summary_event(compact)):
        assert product["date_raw"] == detail["date_raw"]
        assert product["date_review"] == REVIEW
        assert product["date_precision"] == "range"
        assert product["date_iso"] == "1990-01-01"
        assert product["end_date_iso"] == "1991-12-31"
        assert product["exact_day_eligible"] is False
        assert product["same_day_match_strength"] == "none"
        assert product["date_recovery_contract"] == REVIEW["review_id"]
    assert compact["event_id"] == detail["event_id"]
    assert not _is_traceable_event(compact)
    for changes in ({"date_raw": "1991"}, {"canonical_input_ids": []}, {"end_date_iso": "1992-01-01"}):
        with pytest.raises(ValueError):
            apply_assigned_day_review({**event, **changes})


def test_review_applies_to_source_copies_if_built_as_singletons():
    for key, (source, filename, native_id, number, row_hash, date_raw) in MEMBERS.items():
        member = dict(canonical_input_id=key, source_name=source, source_file=filename,
                      source_native_id=native_id, source_row_number=number, source_row_hash=row_hash)
        singleton = dict(member, canonical_input_ids=[key], source_provenance=[member], date_raw=date_raw,
                         date_iso="1990-06-30", sort_date_iso="1990-06-30", date_precision="day")
        assert apply_assigned_day_review(singleton)["date_review"] == REVIEW
        other = {**singleton, "source_native_id": "unrelated"}
        assert apply_assigned_day_review(other) is other
