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
  const version = "2026-12-14.1";
  const dateDigest = "c0b324767f703d92db7185efd66d9e552e72c43ca96f0fcd0cf7ceaeb0f01140";
  const accountDigest = "84b714bbf18e4b3a7f0a6b84696ebfb12e7a13e48028fb531bd122fbfcbe3e6d";
  const reasons = ["", "Approximate source date", "Date flagged as erroneous",
    "Publication date", "Unresolved source date or time flag"];
  const peoria = 4071424741316162;
  let dates = new Map(), countries = new Map(), reported = new Map(), links = new Map();
  let datesReady, accountsReady;
  const notesDigest = "d6ca6e21922ac5e6b8acba47cfcb7be1000375fc70be1e61e7fbbb1c815407a8";
  let notes = new Map();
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

  function installDates(data) {
    check(data.version === version, "date release");
    const keyed = list => new Map(list.map(row => [row[0], row]));
    const d = keyed(data.decisions), c = keyed(data.countries), r = keyed(data.reported);
    check(d.size === 27689 && c.size === 297 && r.size === 49, "date and location counts");
    dates = d;
    countries = c;
    reported = r;
  }

  function installAccounts(data) {
    check(data.version === version && data.pairs.length === 38441 && data.pointers.length === 75098, "link release");
    const next = new Map();
    for (const list of [data.pairs, data.pointers]) for (const pair of list) {
      next.set(pair[0], pair);
      next.set(pair[1], pair);
    }
    check(next.size === 227078, "one-to-one links");
    links = next;
  }

  function installPreview(manifest) {
    if (links.size === 227078) return;
    check(manifest.accountSha256 === accountDigest && manifest.initialLinks?.length === 2, "initial account subset");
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
    if (!d && !country && !report && id !== peoria) return event;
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
    return e;
  }

  const dateFor = id => dates.get(Number(id));
  const link = id => links.get(Number(id));
  const strong = pair => !!pair && pair.length === 7;
  const preferred = pair => pair[pair[2] & 4 ? 1 : 0];
  const other = (pair, id) => pair[0] === Number(id) ? pair[1] : pair[0];
  const accountId = pair => strong(pair) ? (pair[6] ? "NUFORC-" : "MUFON-") + pair[3] : "";
  const disputed = id => {
    const p = link(id);
    return countries.has(Number(id)) || (strong(p) && !!(p[2] & 1));
  };
  const sameAccount = (a, b) => {
    const p = link(a);
    return strong(p) && other(p, a) === Number(b);
  };

  function label(e) {
    const d = dateFor(e?.event_id);
    if (!d) return "";
    const [, , , , , day, hold, lower, upper] = d;
    if (hold > 1) return "Occurrence unknown · " + reasons[hold];
    const range = lower ? lower + " – " + upper : day || "Unknown date";
    return hold === 1 || d[4] === "approximate" ? range + " (approximate)" : range;
  }

  function workerFields(event) {
    const id = Number(event.event_id), p = link(id), d = dates.get(id);
    if (!p && !d && !countries.has(id) && id !== peoria && !reported.has(id)) return null;
    const row = {};
    if (d) {
      row.nonExactOccurrence = true;
      if (d[6]) row.occurrenceDateWithheld = true;
    }
    if (reported.has(id)) row.reportDayWarning = true;
    if (disputed(id)) row.locationDisputed = true;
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
    const p = link(id), d = dateFor(id);
    return {
      account: accountId(p), counterpart: p ? String(other(p, id)) : "",
      pointer: strong(p) ? "linked" : p?.length === 4 ? "different_days" : p ? "unresolved" : "",
      locationDisputed: disputed(id), countryFlag: countries.get(id)?.[4] || "",
      dayFlag: reported.get(id)?.[2] || "", boundary: id === peoria,
      locationGapKm: strong(p) && p[5] ? p[5] : null,
      typeDisagreement: strong(p) && !!(p[2] & 2),
      reason: d && reasons[d[6]] || "", sourceDay: d?.[5] || "", sourceCode: d?.[9] || "",
      sourceStart: d?.[7] || "", sourceEnd: d?.[8] || "",
    };
  }

  return Object.freeze({
    version, dateDigest, accountDigest, notesDigest, installNotes, noteFor, loadDates, loadAccounts, installDates, installAccounts, installPreview,
    apply, label, dateFor, link, strong, preferred, other, accountId, disputed, sameAccount,
    workerFields, select, describe,
    get accountsLoaded() { return links.size === 227078; },
  });
});
