// The source rows and projections are immutable. Decisions are keyed to their
// original IDs and locators. A new catalog must pass the same replay before use.
(function (root, factory) {
  "use strict";
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else {
    root.UfoCatalogIntegrity = api;
    root.UfoCatalogDatesReady = api.loadDates();
  }
})(globalThis, function () {
  "use strict";
  const version = "2026-12-14.4";
  const dateDigest = "24d187de062799a19f9d6b79a51c7a4c5262fecf6932f8e28b4ec09f8bdafd63";
  const accountDigest = "1b85a1f44bce88d431c5632c0215516cee82c58cc51efe1dbebbd1d4a83a1447";
  const reasons = ["", "Approximate source date", "Date flagged as erroneous",
    "Publication date", "Unresolved source date or time flag"];
  const peoria = 4071424741316162;
  let dates = new Map(), countries = new Map(), reported = new Map(), links = new Map();
  let datesReady, accountsReady;
  const notesDigest = "1b3410c59dcf384074512d40364d787392f294a72bcba3e0d9c9263c37cf551d";
  let notes = new Map(), transcripts = new Map(), checkedReports = new Map();
  function installNotes(data) {
    check(data.version === version && data.merged.length === 2762 && data.encoding.length === 7970, "source annotations");
    const next = new Map();
    function entry(id) {
      check(Number.isSafeInteger(id) && id > 0, "source note ID");
      if (!next.has(id)) next.set(id, {});
      return next.get(id);
    }
    for (const [id, members, first, last, distinct] of data.merged) {
      check(!entry(id).merge && members >= distinct && distinct > 1 && first < last, "source dates");
      entry(id).merge = {members, first, last, distinct};
    }
    for (const [id, row, fields, lead] of data.encoding) {
      const item = entry(id);
      (item.damaged ||= []).push({row, fields, lead});
    }
    const source = data.decisions;
    check(source?.groups?.length === 2956 && source.pairs?.length === 7787 &&
      source.readings?.length === 7970 && source.pointerGaps?.length === 187, "decision notes");
    for (const [i,j,reason,state,country,geo,census,sample] of source.pairs) {
      const pair = {i,j,reason,state,country,geo,census,sample};
      check(!entry(i).pair && !entry(j).pair, "comparison IDs");
      entry(i).pair = entry(j).pair = pair;
    }
    for (const [i,j,km] of source.pointerGaps) {
      check(i !== j && !entry(i).gap && !entry(j).gap && Number.isInteger(km) && km >= 100 &&
        km <= 20016, "reference separation");
      entry(i).gap = entry(j).gap = {i,j,km};
    }
    for (const [id,choice,flags,span,offset,assessment,repeated,textOverlap,members] of source.groups) {
      check(!entry(id).group && Array.isArray(members) && members.length >= 2, "group identity");
      entry(id).group = {choice,flags,span,offset,assessment,repeated,textOverlap,members};
    }
    for (const [id,row,mode,total,placeholders,readable,copy,primary,patch] of source.readings) {
      const detail = entry(id).damaged?.find(x => x.row === row);
      check(detail && !detail.mode && total > 0 && readable <= total &&
        (!patch || (primary && patch.length === readable)), "text comparison");
      Object.assign(detail,{mode,total,placeholders,readable,copy,primary,patch});
    }
    notes = next;
  }
  const noteFor = id => notes.get(Number(id));

  function check(ok, label) {
    if (!ok) throw new Error("Catalog review mismatch for " + label + ". Reload to retry.");
  }

  // Some HTTP servers inflate gzip before returning the bytes. Pin the decoded
  // payload in either case. Retry an interrupted request once without the cache.
  async function load(name, digest, install) {
    const url = "./" + name + ".json.gz?v=" + digest;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 45000);
        let bytes;
        try {
          const response = await fetch(url, { signal: ctrl.signal, cache: attempt ? "reload" : "default" });
          if (!response.ok) throw new Error(name + " HTTP " + response.status);
          bytes = new Uint8Array(await response.arrayBuffer());
        } finally { clearTimeout(timer); }
        if (bytes[0] === 31 && bytes[1] === 139) {
          bytes = new Uint8Array(await new Response(new Blob([bytes]).stream()
            .pipeThrough(new DecompressionStream("gzip"))).arrayBuffer());
        }
        const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
        check(Array.from(hash, b => b.toString(16).padStart(2, "0")).join("") === digest, name + " checksum");
        install(JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)));
        return;
      } catch (error) { if (attempt) throw error; }
    }
  }

  // Keep every overlay joined by the same immutable source locator. A date ruling
  // is applied after the earlier corrections. Place decisions cannot undo them.
  let placeReview = new Map(), centerReview = new Map(), calendar = new Map();
  let spatialCautions = new Set(), vocabulary = {};
  const calendarFor = id => calendar.get(Number(id));
  const placeFor = id => placeReview.get(Number(id));
  const centerFor = id => centerReview.get(Number(id));
  const staleChronology = id => {
    const c = calendarFor(id);
    return !!c && c.action !== "" && c.action !== "preserve" && c.action !== "retain" &&
      (c.action !== "text" || c.days[0] !== c.original);
  };
  const dayString = day => typeof day === "string" && /^\d{4}-\d{2}-\d{2}$/.test(day) &&
    !day.startsWith("0000-") && Number.isFinite(Date.parse(day)) &&
    new Date(day).toISOString().slice(0,10) === day;

  function installReview(value) {
    check(value?.places?.length === 4720 && value.centers?.length === 4727 && value.copies?.length === 4505 &&
      value.groups?.length === 2762 && value.chronology?.length === 457, "queue coverage");
    const places = new Map(), centers = new Map(), time = new Map();
    const cautions = new Set(value.disputed);
    const key = value.key;
    const locator = ([id,s,k,j,day,precision]) => Number.isSafeInteger(id) && id > 0 &&
      typeof s === "string" && s && Number.isSafeInteger(k) && k >= 0 && Number.isSafeInteger(j) &&
      j >= 0 && typeof day === "string" && typeof precision === "string";
    check(cautions.size === 1565 && [...cautions].every(i => Number.isSafeInteger(i) && i>0), "spatial cautions");
    let mapped = 0;
    for (const r of value.places) {
      const [id,,,,,,rule,lat,lon,precision,method,ref,country,region] = r;
      check(locator(r) && !places.has(id) && Object.hasOwn(key.location,rule), "place " + id);
      if (r.length === 14) {
        check(Number.isFinite(lat) && Math.abs(lat)<=90 && Number.isFinite(lon) && Math.abs(lon)<=180 &&
          ["city","approximate","province","state"].includes(precision) && ref?.label && ref.evidence_id &&
          ref.authority_ids?.length && method && country && region, "place reference " + id);
        mapped++;
      } else check(r.length === 7, "place hold");
      places.set(id, {guard:r,rule,explanation:key.location[rule],lat,lon,precision,method,ref,country,region});
    }
    check(mapped === 4676, "mapped references");
    for (const r of value.centers) {
      const [id,,,,,,lat,lon,precision,name,authority] = r;
      check(locator(r) && !centers.has(id) && !places.has(id) && Number.isFinite(lat) && Number.isFinite(lon) &&
        name && authority && ["country","state","province","region"].includes(precision), "area marker");
      centers.set(id,{guard:r,lat,lon,precision,name,authority});
    }
    for (const [family,list] of [["groups",value.groups],["clocks",value.chronology],["copies",value.copies]]) {
      for (const r of list) {
        const [id,,,,original,,rule,action,days,source,pivot] = r;
        check(locator(r) && !time.has(id) && Object.hasOwn(key[family],rule) &&
          Array.isArray(days) && days.every((v,k)=>dayString(v) && (!k || v>days[k-1])), "day candidates " + id);
        const grouped = family === "groups", copied = family === "copies";
        if (copied) {
          check(r.length === 11 && Number.isSafeInteger(source) && source > 0 &&
            typeof key.copies[rule] === "string" && key.copies[rule] &&
            ["preserve","clock","hold","year","month","estimate","text","alternatives"].includes(action) &&
            (days.length ? dayString(pivot) && pivot >= days[0] && pivot <= days.at(-1) : pivot === ""),
            "publication calendar " + id);
          if (action === "year") check(days.length === 2 && days[0].endsWith("-01-01") &&
            days[1] === days[0].slice(0,4) + "-12-31", "year bounds");
          if (action === "estimate") check(days.length === 1 && days[0] === original, "point estimate");
          if (["preserve","clock","hold"].includes(action)) check(days.length === 0, "no replacement day");
        }
        check(copied || (grouped ? Array.isArray(source) && source.every(dayString) &&
          ["","retain","identity","alternatives","unknown"].includes(action) :
          Number.isSafeInteger(source) && ["preserve","text","hold","alternatives","range","month"].includes(action)), "date decision");
        if (action === "alternatives") check(days.length > 1, "single alternative");
        if (action === "month") check(days.length === 2 && days[0].endsWith("-01") &&
          days[0].slice(0,7) === days[1].slice(0,7) && new Date(Date.parse(days[1])+86400000).getUTCDate() === 1,
          "incomplete month");
        if (action === "range") check(days.length === 2, "incomplete interval");
        if (action === "text") check(days.length === 1, "witness day");
        time.set(id,{guard:r,grouped,original,rule,action,days,source,pivot,copied,explanation:key[family][rule]});
      }
    }
    placeReview = places;
    centerReview = centers;
    calendar = time;
    spatialCautions = cautions;
    vocabulary = key;
  }

  function clearClock(e) {
    // Keep the imported time_raw and source columns available for comparison.
    Object.assign(e, {
      time_display:"", time_bucket_label:null, parsed_time_local_minutes:null,
      parsed_time_local_range_start_minutes:null, parsed_time_local_range_end_minutes:null,
      time_sort_kind:null, time_sort_confidence:"none", sort_time_ms:null,
      playback_sort_key:null, playback_sort_confidence:"none", estimated_utc_timestamp_ms:null,
      estimated_utc_range_start_ms:null, estimated_utc_range_end_ms:null,
    });
    return e;
  }

  function applyReview(e, id, place, center, decision) {
    for (const item of [place, center, decision]) {
      if (!item) continue;
      guard(item.guard, e);
      check((e.sort_date_iso || "") === item.guard[4] && e.date_precision === item.guard[5],
        "reviewed day " + id);
    }
    if (place?.ref) {
      check(e.lat == null && e.lon == null && !e.has_coordinates && !e.location_reference, "unmapped place " + id);
      Object.assign(e, {lat:place.lat, lon:place.lon, has_coordinates:true, location_precision:place.precision,
        coordinate_source:place.method, location_reference:place.ref, geography_display_only:place.ref.evidence_id});
    }
    if (center) {
      check(e.has_coordinates && e.coordinate_source === "geocoded" && e.location_precision === "city" &&
        Math.abs(e.lat-center.lat)<1e-6 && Math.abs(e.lon-center.lon)<1e-6, "area centroid " + id);
      e.location_precision = center.precision;
    }
    if (!decision || !decision.action || ["preserve","retain"].includes(decision.action)) return e;
    const {action,days,original} = decision;
    if (action === "clock") return clearClock(e);
    const exact = action === "text", alternatives = action === "alternatives";
    const estimated = action === "estimate", bounded = action === "month" || action === "year";
    const partial = action === "range" || bounded || estimated || alternatives;
    const first = exact || partial ? days[0] : null;
    const last = partial ? days[days.length-1] : null;
    const pivot = decision.pivot || first;
    if (e.date_review) e.linked_date_review = e.date_review;
    const intervals = alternatives ? days.map(day => [day,day]) : partial ? [[first,last]] : null;
    e.date_review = partial && (alternatives || !decision.copied)
      ? {status:"source_candidates", reason:decision.explanation,intervals} : null;
    Object.assign(e, {
      sort_date_iso:pivot, date_iso:first, end_date_iso:last,
      sort_date_key:pivot ? Number(pivot.replaceAll("-","")) : null,
      sort_ordinal:pivot ? Date.parse(pivot) / 86400000 : null,
      date_precision:exact ? "exact_day" : bounded ? action : estimated ? "approximate" : partial ? "range" : "unknown",
      date_recovery_contract:partial ? "catalog_interval_v1" : null,
      date_interval_semantics:estimated ? "catalog_point_estimate_unquantified_uncertainty" :
        bounded && decision.copied ? "source_calendar_precision_bounds_not_observed_days" : partial ? "inclusive" : null,
      exact_day_eligible:exact, occurrence_warning:exact ? "" : decision.explanation,
      encounterOccurrenceDateExcluded:!exact, same_day_match_strength:"none",
      sort_time_ms:null, playback_sort_key:null, playback_sort_confidence:"none",
      estimated_utc_timestamp_ms:null, estimated_utc_range_start_ms:null, estimated_utc_range_end_ms:null,
    });
    // A reassigned occurrence day never transfers a clock from the old header.
    if (!exact || first !== original) clearClock(e);
    return e;
  }


  function installDates(data) {
    check(data.version === version, "date release");
    const keyed = list => new Map(list.map(row => [row[0], row]));
    const d = keyed(data.decisions), c = keyed(data.countries), r = keyed(data.reported);
    check(d.size === 27689 && c.size === 297 && r.size === 49, "date and location counts");
    installReview(data.review);
    dates = d;
    countries = c;
    reported = r;
  }

  const reasonsForLink = new Set(["verbatim","separator","encoding","damage","survivors","brief",
    "attributes","editor","sensor","passage","language","edits","code","excerpt","locality","details","instrument"]);
  const reasonsToHold = new Set(["overlap","member","unequal","editor_only","sensor_only","sparse",
    "missing","partial","reused","loss"]);
  const precisions = new Set(["exact_day","month","year","approximate","range","unknown"]);

  function publicationMap(rows, pairs) {
    const next = new Map();
    for (const r of rows) {
      const [i,method,hold,native,archive,shared,verified,left,right,length,terms,flags,precision,sourceRow,copyRow] = r;
      const p = pairs.get(i);
      check(r.length === 15 && p?.[0] === i && !next.has(i) &&
        [i,native,shared,left,right,sourceRow,copyRow].every(n => Number.isSafeInteger(n) && n > 0) &&
        [0,1].includes(archive) && [verified,length,terms,flags].every(n => Number.isSafeInteger(n) && n >= 0) &&
        flags <= 127 && verified <= shared && shared <= Math.min(left,right) &&
        (method === "" || (reasonsForLink.has(method) && verified > 0)) &&
        (hold ? reasonsToHold.has(hold) && !strong(p) && precision === "" &&
          (hold === "member" || hold === "overlap" ? verified > 0 : verified === 0) :
          strong(p) && p[3] === native && p[6] === archive && method &&
          verified === shared && left === shared && right === shared && precisions.has(precision) &&
          (precision === "unknown" ? !p[4] : dayString(p[4]))), "source comparison " + i);
      next.set(i, {method,hold,native,archive,shared,verified,left,right,length,terms,flags,precision,sourceRow,copyRow});
    }
    return next;
  }

  function comparisonFor(id) {
    const pair = link(id);
    return pair && checkedReports.get(pair[0]);
  }

  function installAccounts(data) {
    check(data.version === version && data.pairs.length === 111550 && data.pointers.length === 1989, "link release");
    const next = new Map();
    for (const list of [data.pairs, data.pointers]) for (const pair of list) {
      check((list === data.pairs ? strong(pair) && Number.isSafeInteger(pair[2]) && pair[2] >= 0 &&
        pair[2] < 8 && [0,1].includes(pair[6]) && Number.isSafeInteger(pair[3]) && pair[3] > 0 :
        pair.length === 2 || pair.length === 4) && pair.slice(0,2).every(k => Number.isSafeInteger(k) && k>0), "account key");
      next.set(pair[0], pair);
      next.set(pair[1], pair);
    }
    check(next.size === 227078, "one-to-one links");
    const numbers = new Set(data.pairs.filter(p => p[6] === 1).map(p => p[3]));
    check(numbers.size === 38391 && data.transcripts?.length === 24809 &&
      data.relatedNumbers?.length === 3, "NUFORC account counts");
    const evidence = new Map();
    for (const [native,sourceRow,copyRow,characters,distinct,separator,suffix] of data.transcripts) {
      check(numbers.has(native) && !evidence.has(native) && [sourceRow,copyRow,characters,distinct,separator].every(Number.isSafeInteger)
        && sourceRow > 1 && copyRow > 1 && characters >= 180 && distinct >= 25 &&
        (separator === -1 || (separator >= 1 && separator <= 150)) &&
        ["none","shape","duration","characteristics","nuforc note","nuforc notes"].includes(suffix), "NUFORC evidence");
      evidence.set(native, {sourceRow,copyRow,characters,distinct,separator,suffix});
    }
    for (const [first,second,kind] of data.relatedNumbers) {
      check(first !== second && evidence.has(first) && evidence.has(second) && !evidence.get(first).otherNumber &&
        !evidence.get(second).otherNumber && ["resubmission","days","shared"].includes(kind), "NUFORC text overlap");
      Object.assign(evidence.get(first), {otherNumber:second,kind});
      Object.assign(evidence.get(second), {otherNumber:first,kind});
    }
    check(data.checks?.length === 50286, "reviewed pointers");
    const reviewed = publicationMap(data.checks, next);
    check(data.pointers.every(p => reviewed.get(p[0])?.hold) &&
      data.pairs.every(p => reviewed.has(p[0]) || dayString(p[4])), "unreviewed account");
    links = next;
    transcripts = evidence;
    checkedReports = reviewed;
  }

  function transcriptFor(id) {
    const pair = link(id);
    return strong(pair) && pair[6] ? transcripts.get(pair[3]) : undefined;
  }

  function installPreview(manifest) {
    if (links.size === 227078) return;
    check(manifest.accountSha256 === accountDigest && manifest.initialLinks?.length === 9 && manifest.initialChecks?.length === 6, "initial account subset");
    const next = new Map();
    for (const p of manifest.initialLinks) {
      check(strong(p) && p.slice(0, 2).every(Number.isSafeInteger), "initial account ID");
      next.set(p[0], p);
      next.set(p[1], p);
    }
    check(next.size === 18, "initial one-to-one links");
    const comparisons = publicationMap(manifest.initialChecks, next);
    links = next;
    checkedReports = comparisons;
  }

  function loadDates() {
    return datesReady ||= load("catalog_dates", dateDigest, installDates)
      .catch(error => { datesReady = null; throw error; });
  }

  function loadAccounts() {
    return accountsReady ||= Promise.all([
      load("catalog_accounts", accountDigest, installAccounts),
      load("catalog_notes", notesDigest, installNotes),
    ])
      .catch(error => { accountsReady = null; throw error; });
  }

  function guard(row, event) {
    check(event.source === row[1] &&
      (event.chunk_id == null || event.chunk_id === "chunk_" + String(row[2]).padStart(6, "0")) &&
      (event.detail_index == null || Number(event.detail_index) === row[3]), "source locator " + row[0]);
  }

  function apply(event) {
    if (!event) return event;
    const id = Number(event.event_id);
    const d = dates.get(id), country = countries.get(id), report = reported.get(id);
    const place = placeReview.get(id), center = centerReview.get(id), decision = calendar.get(id);
    if (!d && !country && !report && id !== peoria && !place && !center && !decision) return event;
    if (event.integrity_version === version) return event;
    const e = Object.assign({}, event, { integrity_version: version });
    if (d) {
      guard(d, event);
      const [, , , , precision, day, hold, lower, upper] = d;
      check((event.sort_date_iso || "") === day && event.date_precision === precision, "source date " + id);
      if (lower && hold <= 1) {
        e.date_iso = lower;
        e.end_date_iso = upper;
        e.date_recovery_contract = "catalog_interval_v1";
        e.date_interval_semantics = "inclusive";
      }
      // A sort midpoint is never evidence of a particular day or a clock.
      e.exact_day_eligible = false;
      e.same_day_match_strength = "none";
      e.sort_time_ms = null;
      e.playback_sort_key = null;
      e.playback_sort_confidence = "none";
      e.estimated_utc_timestamp_ms = null;
      e.estimated_utc_range_start_ms = null;
      e.estimated_utc_range_end_ms = null;
      if (hold) {
        e.occurrence_warning = reasons[hold];
        e.encounterOccurrenceDateExcluded = true;
        if (hold === 1 && precision === "exact_day") e.date_precision = "approximate";
        if (hold !== 1) {
          // A linked member can carry a different date. Retain its review as
          // evidence but never let that member re-enable a held primary date.
          if (e.date_review) {
            e.linked_date_review = e.date_review;
            e.date_review = null;
          }
          e.date_precision = "unknown";
          e.sort_date_iso = e.sort_date_key = e.sort_ordinal = null;
          e.date_iso = e.end_date_iso = e.date_recovery_contract = null;
        }
      }
    }
    if (country) {
      guard(country, event);
      check(Math.abs(event.lat - country[5]) < 0.00001 && Math.abs(event.lon - country[6]) < 0.00001,
        "source coordinates " + id);
      e.country_warning = country[4];
    }
    if (report) {
      check(e.source === "nuforc" && e.sort_date_iso === report[1], "report day " + id);
      e.report_day_warning = report[2];
    }
    if (id === peoria) {
      guard([peoria, "nuforc", 95, 658], e);
      e.source_boundary_warning = true;
      const raw = e.raw_source_row;
      if (raw) {
        check(String(raw.No) === "176120" && /^NUFORC UFO Sighting 176120/.test(raw.Color) &&
          raw.Description === '"176121' && e.raw_source_extra_columns?.length === 16, "NUFORC row 144555");
        e.description = raw.Color.slice("NUFORC UFO Sighting 176120".length).trim();
      }
      e.description_short = e.description && e.description !== '"176121'
        ? e.description.slice(0, 240) : "Peoria report 176120. Two report headers share one imported row. Open details for the source evidence.";
    }
    return applyReview(e, id, place, center, decision);
  }

  const dateFor = id => dates.get(Number(id));
  const link = id => links.get(Number(id));
  const strong = pair => !!pair && pair.length === 7;
  const preferred = pair => pair[pair[2] & 4 ? 1 : 0];
  const other = (pair, id) => pair[0] === Number(id) ? pair[1] : pair[0];
  const accountId = pair => strong(pair) ? (pair[6] ? "NUFORC-" : "MUFON-") + pair[3] : "";
  const disputed = id => {
    const p = link(id);
    return centerReview.has(Number(id)) || spatialCautions.has(Number(id)) || countries.has(Number(id)) || (strong(p) && !!(p[2] & 1));
  };
  const sameAccount = (a, b) => {
    const p = link(a);
    return strong(p) && other(p, a) === Number(b);
  };

  function label(e) {
    const decision = calendarFor(e?.event_id);
    if (decision) {
      const {action,days} = decision;
      if (action === "text") return days[0];
      if (action === "alternatives") return days.join(" or ") + " (disputed)";
      if (action === "month") return days[0].slice(0,7) + " (month only)";
      if (action === "year") return days[0].slice(0,4) + " (year only)";
      if (action === "estimate") return days[0] + " (approximate)";
      if (action === "range") return days.join(" through ") + " (reported period)";
      if (["identity","hold","unknown"].includes(action)) return "Occurrence day withheld";
    }
    const d = dateFor(e?.event_id);
    if (!d) return "";
    const [, , , , , day, hold, lower, upper] = d;
    if (hold > 1) return "Occurrence unknown · " + reasons[hold];
    const range = lower ? lower + " – " + upper : day || "Unknown date";
    return hold === 1 || d[4] === "approximate" ? range + " (approximate)" : range;
  }

  function workerFields(event) {
    const id = Number(event.event_id), p = link(id), d = dates.get(id);
    const decision = calendar.get(id);
    if (!p && !d && !countries.has(id) && id !== peoria && !reported.has(id) &&
        !decision && !centerReview.has(id) && !spatialCautions.has(id) && !placeReview.has(id)) return null;
    const row = {};
    if (d) {
      row.nonExactOccurrence = true;
      if (d[6]) row.occurrenceDateWithheld = true;
    }
    if (decision && decision.action && !["preserve","retain"].includes(decision.action)) {
      if (decision.action === "clock") row.occurrenceClockWithheld = true;
      else if (decision.action !== "text") {
        row.nonExactOccurrence = true;
        row.occurrenceDateWithheld = true;
      } else if (decision.days[0] !== decision.original) row.occurrenceDayMoved = true;
    }
    if (reported.has(id)) row.reportDayWarning = true;
    if (disputed(id)) row.locationDisputed = true;
    if (centerReview.has(id)) row.indexedAreaCenter = true;
    if (id === peoria) row.sourceBoundaryWarning = true;
    if (strong(p)) {
      const precision = checkedReports.get(p[0])?.precision || "exact_day";
      check(event.source === (id === p[1] ? "phenomenainon_updb" : p[6] ? "nuforc" : "mufon") &&
        (event.sort_date_iso || "") === p[4] && event.date_precision === precision, "account " + id);
      if (precision !== "exact_day") {
        row.nonExactOccurrence = true;
        row.occurrenceDateWithheld = true;
      }
      row.accountRepresentative = preferred(p);
      row.linkedEventId = other(p, id);
    } else if (p) {
      row.unresolvedPointer = true;
    }
    return row;
  }

  // Always select from the already filtered population. A lone copy, the
  // mapped side of a pair, or the only side inside a region must stay visible.
  function select(records, enabled, inside) {
    if (!enabled) return { kept: records, omitted: [] };
    const present = new Map();
    for (const e of records) {
      const id = Number(e.event_id), p = links.get(id);
      if (!strong(p)) continue;
      const best = present.get(p[0]);
      if (!best) { present.set(p[0], e); continue; }
      const here = inside && inside(e), there = inside && inside(best);
      if (here === there ? preferred(p) === id : here) present.set(p[0], e);
    }
    const kept = [], omitted = [];
    for (const e of records) {
      const id = Number(e.event_id), p = links.get(id);
      if (strong(p) && present.get(p[0]) !== e) omitted.push(e);
      else kept.push(e);
    }
    return { kept, omitted };
  }

  function describe(e) {
    const id = Number(e.event_id);
    const p = link(id), d = dateFor(id), chosen = calendar.get(id);
    const gap = p && !strong(p) && notes.get(id)?.gap;
    return {
      account: accountId(p), counterpart: p ? String(other(p, id)) : "",
      pointer: strong(p) ? "linked" : p?.length === 4 ? "different_days" : p ? "unresolved" : "",
      locationDisputed: disputed(id), countryFlag: countries.get(id)?.[4] || "",
      dayFlag: reported.get(id)?.[2] || "", boundary: id === peoria,
      locationGapKm: strong(p) && p[5] ? p[5] : gap && gap.i === p[0] && gap.j === p[1] ? gap.km : null,
      typeDisagreement: strong(p) && !!(p[2] & 2),
      reason: chosen?.explanation || (d && reasons[d[6]]) || "",
      sourceDay: d?.[5] || chosen?.original || "", sourceCode: d?.[9] || "",
      sourceStart: d?.[7] || "", sourceEnd: d?.[8] || "",
    };
  }

  return Object.freeze({
    version, dateDigest, accountDigest, notesDigest, installNotes, noteFor, loadDates, loadAccounts, installDates, installAccounts, installPreview,
    apply, label, dateFor, link, strong, preferred, other, accountId, disputed, sameAccount,
    workerFields, select, describe, transcriptFor, comparisonFor, placeFor, calendarFor, centerFor, staleChronology,
    explanation: (scope, code) => vocabulary[scope]?.[code] || "",
    get accountsLoaded() { return links.size === 227078; },
  });
});
