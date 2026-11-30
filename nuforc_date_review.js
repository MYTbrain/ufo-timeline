(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.UfoNuforcDateReview = api;
})(globalThis, function () {
  "use strict";
  const review = Object.freeze({
    review_id: "nuforc-49840-occurrence-range", status: "assigned_source_day", label: "1990–1991 (approximate)",
    reason: "NUFORC assigned June 30, 1990 for filing. The report heading says 1991. " +
      "The witness placed the sighting during their 1990–1991 stay in Scottsdale.",
    source_url: "https://nuforc.org/sighting/?id=49840"
  });
  const assigned = "1990-06-30", start = "1990-01-01", end = "1991-12-31", midpoint = "1990-12-31";
  const targets = new Map([
    [393354068105657, {source: "ufocat", source_id: "320610", source_file: "ufocat2023.csv", source_row_number: 304916,
      canonical_event_id: "evt_4fb8a6484a6d21bcb03fc313", date_raw: "6/30/1990", chunk_id: "chunk_000091", detail_index: 1608,
      members: ["cin_4423a7a7714996e13315c483", "cin_69c3525a9b92075dee3fe5a8"]}],
    [3420208479556412, {source: "nuforc", source_id: "49840", source_file: "nuforcpy.csv", source_row_number: 36703,
      canonical_event_id: "evt_feaa7ed2cb1c51f7c1ab35bb", date_raw: assigned, chunk_id: "chunk_000241", detail_index: 2225,
      members: ["cin_d2bd7fc53a3bac8c99264e64"]}]
  ]);
  const memberHashes = {
    cin_4423a7a7714996e13315c483: "cf8f1ab66648e2625bd98343288e184a1864797b",
    cin_69c3525a9b92075dee3fe5a8: "f7e25512c6a804875bb04fe2c9f713116945772d",
    cin_d2bd7fc53a3bac8c99264e64: "ab4612ef5a070d54d44d46ddd240b1e42aadcb28"
  };
  function sameMembers(ids, target) {
    return Array.isArray(ids) && ids.length === target.members.length && target.members.every(id => ids.includes(id));
  }
  function apply(event, packed, isoToOrdinal) {
    const target = event && targets.get(event.event_id);
    if (!target || event.chunk_id !== target.chunk_id || event.detail_index !== target.detail_index ||
        event.source !== target.source || event.sort_date_iso !== assigned || event.date_precision !== "exact_day" ||
        (event.date_iso != null && event.date_iso !== assigned) || (event.end_date_iso != null && event.end_date_iso !== assigned) ||
        event.date_review || ((!packed || event.date_raw != null) && event.date_raw !== target.date_raw)) return event;
    for (const key of ["source_id", "source_file", "source_row_number", "canonical_event_id"]) {
      if (Object.hasOwn(event, key) && event[key] !== target[key]) return event;
    }
    if (Object.hasOwn(event, "canonical_input_ids") && !sameMembers(event.canonical_input_ids, target)) return event;
    if (Object.hasOwn(event, "source_provenance")) {
      const members = event.source_provenance;
      if (!Array.isArray(members) || !sameMembers(members.map(m => m && m.canonical_input_id), target) ||
          members.some(m => m.source_row_hash !== memberHashes[m.canonical_input_id])) return event;
    }
    const result = {...event, date_review: review, date_precision: "range", date_iso: start, end_date_iso: end,
      sort_date_iso: midpoint, date_recovery_contract: review.review_id, exact_day_eligible: false,
      date_interval_semantics: "source_calendar_precision_bounds_not_observed_days", same_day_match_strength: "none"};
    if (packed) Object.assign(result, {sort_ordinal: isoToOrdinal(midpoint), sort_date_key: 19901231, sort_time_ms: null});
    return result;
  }
  function isReviewed(event) {
    return event?.date_review?.review_id === review.review_id && event.date_precision === "range" &&
      event.sort_date_iso === midpoint && event.date_review.status === review.status;
  }
  return Object.freeze({apply, isReviewed, isTargetId: id => targets.has(Number(id)), review});
});
