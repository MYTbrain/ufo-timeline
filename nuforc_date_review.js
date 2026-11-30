(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("./occurrence_date_review_data.js"));
  else root.UfoNuforcDateReview = factory(root.UfoOccurrenceDateData);
})(globalThis, function (packet) {
  "use strict";
  function memberNotes(event) {
    const notes = [];
    const seen = new Set();
    for (const member of event?.source_provenance || []) {
      const key = packet.memberReviews?.[member.source_row_hash];
      const note = packet.reviews?.[key]?.review;
      if (note && note.review_id !== event.date_review?.review_id && !seen.has(note.review_id)) {
        seen.add(note.review_id);
        notes.push({source: member.source_name, id: member.source_native_id, note});
      }
    }
    return notes;
  }
  function sameMembers(ids, members) {
    return Array.isArray(ids) && ids.length === Object.keys(members).length &&
      new Set(ids).size === ids.length && ids.every(id => Object.hasOwn(members, id));
  }
  function apply(event, packed, isoToOrdinal) {
    const target = event && packet.targets?.[event.event_id];
    if (!target || event.date_review || event.chunk_id !== target.chunk_id || event.detail_index !== target.detail_index ||
        event.source !== target.source || event.sort_date_iso !== target.sort_date_iso || event.date_precision !== target.date_precision ||
        ((!packed || event.date_raw != null) && event.date_raw !== target.date_raw)) return event;
    if (event.date_iso != null && event.date_iso !== target.canonical_date[2]) return event;
    if (event.end_date_iso != null && event.end_date_iso !== target.canonical_date[3] &&
        !(target.date_precision === "exact_day" && event.end_date_iso === target.sort_date_iso)) return event;
    for (const key of ["source_id", "source_file", "source_row_number", "canonical_event_id"]) {
      if (Object.hasOwn(event, key) && event[key] !== target[key]) return event;
    }
    if (Object.hasOwn(event, "canonical_input_ids") && !sameMembers(event.canonical_input_ids, target.members)) return event;
    if (Object.hasOwn(event, "source_provenance")) {
      const members = event.source_provenance;
      if (!Array.isArray(members) || !sameMembers(members.map(m => m && m.canonical_input_id), target.members) ||
          members.some(m => m.source_row_hash !== target.members[m.canonical_input_id])) return event;
    }
    const {review, ...fields} = packet.reviews[target.key];
    const result = {...event, ...fields, date_review: review, date_recovery_contract: review.review_id};
    if (fields.date_precision === "approximate") result.date_interval_semantics = "catalog_point_estimate_unquantified_uncertainty";
    else if (!fields.exact_day_eligible) result.date_interval_semantics = "source_calendar_precision_bounds_not_observed_days";
    if (!fields.exact_day_eligible || target.sort_date_iso !== fields.sort_date_iso) {
      result.same_day_match_strength = "none";
      result.sort_time_ms = null;
      result.playback_sort_key = [3, null, null, 3, 0, String(event.event_id)];
      result.playback_sort_confidence = "none";
      result.playback_sort_reason = "stable_fallback";
      for (const key of ["estimated_utc_timestamp_ms", "estimated_utc_range_start_ms", "estimated_utc_range_end_ms"]) {
        if (Object.hasOwn(result, key)) result[key] = null;
      }
    }
    if (packed) {
      result.sort_ordinal = fields.sort_date_iso ? isoToOrdinal(fields.sort_date_iso) : null;
      result.sort_date_key = fields.sort_date_iso ? Number(fields.sort_date_iso.replaceAll("-", "")) : null;
    }
    return result;
  }
  function isReviewed(event) {
    if (!event?.date_review) return false;
    const target = packet.targets?.[event.event_id];
    if (!target) return false;
    const decision = packet.reviews[target.key];
    return event.date_review.review_id === decision.review.review_id && event.sort_date_iso === decision.sort_date_iso &&
      event.date_precision === decision.date_precision;
  }
  function staleChronology(id) {
    const target = packet.targets?.[id];
    if (!target) return false;
    const fields = packet.reviews[target.key];
    return !fields.exact_day_eligible || fields.sort_date_iso !== target.sort_date_iso;
  }
  return Object.freeze({apply, memberNotes, isReviewed, isTargetId: id => Object.hasOwn(packet.targets || {}, id), staleChronology});
});
