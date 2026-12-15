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
  const version = "2026-12-14.3";
  const dateDigest = "22200882aa01b9267982acd1f9ddad04ac07130a2a63de26092e92b89df841f9";
  const accountDigest = "92b44c3bdc1fa412d16cf9723983481b161b7ee48d66f390621b01223565e498";
  const reasons = ["", "Approximate source date", "Date flagged as erroneous",
    "Publication date", "Unresolved source date or time flag"];
  const peoria = 4071424741316162;
  let dates = new Map(), countries = new Map(), reported = new Map(), links = new Map();
  let datesReady, accountsReady;
  const notesDigest = "12d543239b077826a5748aa7707cd4b103c28606af8b660a380f14021582e573";
  let notes = new Map(), transcripts = new Map();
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
    check(source?.groups?.length === 2956 && source.pairs?.length === 4136 &&
      source.readings?.length === 7970 && source.pointerGaps?.length === 118, "decision notes");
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
    check(value?.places?.length === 4720 && value.centers?.length === 1604 &&
      value.groups?.length === 2762 && value.chronology?.length === 457, "queue coverage");
    const places = new Map(), centers = new Map(), time = new Map();
    const cautions = new Set(value.disputed);
    const key = value.key;
    const locator = ([id,s,k,j,day,precision]) => Number.isSafeInteger(id) && id > 0 &&
      typeof s === "string" && s && Number.isSafeInteger(k) && k >= 0 && Number.isSafeInteger(j) &&
      j >= 0 && typeof day === "string" && typeof precision === "string";
    check(cautions.size === 1281 && [...cautions].every(i => Number.isSafeInteger(i) && i>0), "spatial cautions");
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
        name && authority && ["country","state","province"].includes(precision), "area marker");
      centers.set(id,{guard:r,lat,lon,precision,name,authority});
    }
    for (const [family,list] of [["groups",value.groups],["clocks",value.chronology]]) {
      for (const r of list) {
        const [id,,,,original,,rule,action,days,source] = r;
        check(locator(r) && !time.has(id) && Object.hasOwn(key[family],rule) &&
          Array.isArray(days) && days.every((v,k)=>dayString(v) && (!k || v>days[k-1])), "day candidates " + id);
        const grouped = family === "groups";
        check(grouped ? Array.isArray(source) && source.every(dayString) &&
          ["","retain","identity","alternatives","unknown"].includes(action) :
          Number.isSafeInteger(source) && ["preserve","text","hold","alternatives","range","month"].includes(action), "date decision");
        if (action === "alternatives") check(days.length > 1, "single alternative");
        if (action === "month") check(days.length === 2 && days[0].endsWith("-01") &&
          days[0].slice(0,7) === days[1].slice(0,7) && new Date(Date.parse(days[1])+86400000).getUTCDate() === 1,
          "incomplete month");
        if (action === "range") check(days.length === 2, "incomplete interval");
        if (action === "text") check(days.length === 1, "witness day");
        time.set(id,{guard:r,grouped,original,rule,action,days,source,explanation:key[family][rule]});
      }
    }
    placeReview = places;
    centerReview = centers;
    calendar = time;
    spatialCautions = cautions;
    vocabulary = key;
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
    const exact = action === "text", alternatives = action === "alternatives";
    const partial = action === "range" || action === "month" || alternatives;
    const first = exact || partial ? days[0] : null;
    const last = partial ? days[days.length-1] : null;
    if (e.date_review) e.linked_date_review = e.date_review;
    const intervals = alternatives ? days.map(day => [day,day]) : partial ? [[first,last]] : null;
    e.date_review = partial ? {status:"source_candidates", reason:decision.explanation,intervals} : null;
    Object.assign(e, {
      sort_date_iso:first, date_iso:first, end_date_iso:last,
      sort_date_key:first ? Number(first.replaceAll("-","")) : null,
      sort_ordinal:first ? Date.parse(first) / 86400000 : null,
      date_precision:exact ? "exact_day" : action === "month" ? "month" : partial ? "range" : "unknown",
      date_recovery_contract:partial ? "catalog_interval_v1" : null,
      date_interval_semantics:partial ? "inclusive" : null,
      exact_day_eligible:exact, occurrence_warning:exact ? "" : decision.explanation,
      encounterOccurrenceDateExcluded:!exact, same_day_match_strength:"none",
      sort_time_ms:null, playback_sort_key:null, playback_sort_confidence:"none",
      estimated_utc_timestamp_ms:null, estimated_utc_range_start_ms:null, estimated_utc_range_end_ms:null,
    });
    // A reassigned occurrence day never transfers a clock from the old header.
    if (!exact || first !== original) {
      e.time_display = "";
      e.time_bucket_label = null;
      e.parsed_time_local_minutes = e.parsed_time_local_range_start_minutes = e.parsed_time_local_range_end_minutes = null;
      e.time_sort_kind = null;
      e.time_sort_confidence = "none";
    }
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

  function installAccounts(data) {
    check(data.version === version && data.pairs.length === 63253 && data.pointers.length === 50286, "link release");
    const next = new Map();
    for (const list of [data.pairs, data.pointers]) for (const pair of list) {
      next.set(pair[0], pair);
      next.set(pair[1], pair);
    }
    check(next.size === 227078, "one-to-one links");
    const numbers = new Set(data.pairs.filter(p => p[6] === 1).map(p => p[3]));
    check(numbers.size === 24849 && data.transcripts?.length === 24809 &&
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
    links = next;
    transcripts = evidence;
  }

  function transcriptFor(id) {
    const pair = link(id);
    return strong(pair) && pair[6] ? transcripts.get(pair[3]) : undefined;
  }

  function installPreview(manifest) {
    if (links.size === 227078) return;
    check(manifest.accountSha256 === accountDigest && manifest.initialLinks?.length === 3, "initial account subset");
    const next = new Map();
    for (const p of manifest.initialLinks) {
      check(strong(p) && p.slice(0, 2).every(Number.isSafeInteger), "initial account ID");
      next.set(p[0], p);
      next.set(p[1], p);
    }
    links = next;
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
      if (decision.action !== "text") {
        row.nonExactOccurrence = true;
        row.occurrenceDateWithheld = true;
      } else if (decision.days[0] !== decision.original) row.occurrenceDayMoved = true;
    }
    if (reported.has(id)) row.reportDayWarning = true;
    if (disputed(id)) row.locationDisputed = true;
    if (centerReview.has(id)) row.indexedAreaCenter = true;
    if (id === peoria) row.sourceBoundaryWarning = true;
    if (strong(p)) {
      check(event.source === (id === p[1] ? "phenomenainon_updb" : p[6] ? "nuforc" : "mufon") &&
        event.sort_date_iso === p[4] && event.date_precision === "exact_day", "account " + id);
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
    const gap = p?.length === 2 && notes.get(id)?.gap;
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
    workerFields, select, describe, transcriptFor, placeFor, calendarFor, centerFor, staleChronology,
    explanation: (scope, code) => vocabulary[scope]?.[code] || "",
    get accountsLoaded() { return links.size === 227078; },
  });
});
