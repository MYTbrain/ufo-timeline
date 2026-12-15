// Shared descriptions for result cards, the evidence panel, counts and CSV.
(function (root) {
  "use strict";
  const review = root.UfoCatalogIntegrity;
  const locations = new Map(), sourceLocations = new Map();
  const number = new Intl.NumberFormat("en-US");
  const n = value => number.format(value);
  const clean = value => String(value ?? "").replaceAll("&", "&amp;").replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#39;");
  let last = null;
  const sourcePoint = e => e.coordinate_source === "raw_latlong" && e.location_precision === "exact_coords";
  const placeKey = e => e.lat + "," + e.lon;
  const sourceKey = e => Number(e.lat).toFixed(6) + "," + Number(e.lon).toFixed(6);
  function countPoint(e) {
    const key = placeKey(e);
    locations.set(key, (locations.get(key) || 0) + 1);
    if (sourcePoint(e)) {
      const key6 = sourceKey(e);
      sourceLocations.set(key6, (sourceLocations.get(key6) || 0) + 1);
    }
  }

  function locationNote(e) {
    if (!e?.has_coordinates) return "";
    const d = review.describe(e);
    const uses = last && !last.config.provisional ? locations.get(placeKey(e)) : null;
    const text = e.geography_display_only ? "Proposed viewpoint for display only."
      : d.locationDisputed ? "Location under review. Distance withheld."
      : sourcePoint(e) ? "These coordinates were supplied with the record. Their accuracy can vary."
      : "Place reference. The precise observation site is unknown.";
    return '<details class="review-location"><summary>Why here?</summary><p>' +
      clean(e.location_raw || e.location_display || "Source locality unavailable") + ' · ' +
      clean(String(e.coordinate_source || "unresolved").replaceAll("_", " ")) + '</p><p>' +
      (uses ? n(uses) + (uses === 1 ? " catalog record uses" : " catalog records use") + " this location. " : "") +
      clean(text) + '</p></details>';
  }

  function encounterOrigin(event, api, index, origins, full) {
    const id = String(event.event_id);
    if (!index?.ready || !index.get(id)?.encounterBeingMask || event.encounterIdentityMismatch) return "";
    const origin = origins?.ready && origins.get(id);
    const coded = origin?.sourceBeingMask || event.encounterSourceBeingMask;
    const narrative = origin?.narrativeBeingMask || event.encounterNarrativeBeingMask;
    const label = coded && narrative ? "Coded field and narrative" : coded ? "Coded source field" :
      narrative ? "Extracted from narrative" : "Label origin unresolved";
    if (!full) return '<span class="badge review-tag">' + label + "</span>";
    const names = mask => api.beingTypes(mask).map(k => clean(api.beingLabel(k, index))).join(" · ");
    return '<section class="detail-block review-evidence"><h4>How encounter labels were assigned</h4><p>' + label + "</p>" +
      (coded ? "<p>Coded field · " + names(coded) + "</p>" : "") +
      (narrative ? "<p>Narrative extraction · " + names(narrative) + "</p>" : "") +
      "<p>One catalog report may supply both fields. Counting a label twice or reviewing the record adds no independent source.</p></section>";
  }

  function badges(e) {
    const d = review.describe(e);
    const titles = [];
    if (d.account) titles.push(d.account + " · linked");
    else if (d.pointer === "different_days") titles.push("Conflicting days");
    else if (d.pointer) titles.push("Unconfirmed link");
    if (d.locationDisputed) titles.push("Location under review");
    if (d.dayFlag || d.reason) titles.push("Date caution");
    if (review.noteFor(e.event_id)?.merge) titles.push("Grouped source dates differ");
    if (d.boundary) titles.push("Joined source row");
    if (e.geography_display_only) titles.push("Viewpoint only");
    return titles.map(t => '<span class="badge review-tag">' + clean(t) + "</span>").join("");
  }

  function evidence(e, lookup, dateLabel) {
    const d = review.describe(e);
    const lines = [];
    const block = (title, html) => lines.push('<section class="detail-block review-evidence"><h4>' +
      clean(title) + "</h4>" + html + "</section>");
    const p = text => "<p>" + clean(text) + "</p>";
    const note = review.noteFor(e.event_id);
    if (note?.merge) {
      const group = note.merge;
      block("Check the grouped sources", p(group.members + " rows were grouped automatically. The source date fields include " +
        n(group.distinct) + " distinct days, from " + group.first + " to " + group.last + ".") +
        p("These days may describe different events or date roles. The map uses the representative record. The two dates above are comparison points, not an occurrence interval."));
    }
    if (note?.damaged) {
      const fields = ["short description", "long description", "location"];
      block("Incomplete source text", note.damaged.map(item => p("MUFON row " + item.row + " contains unreadable characters in the " +
        fields.filter((name, i) => item.fields & (1 << i)).join(", ") + "." + (item.lead ?
        " A copy matches the surrounding passage. Check the original before restoring text." : " The original wording is unresolved."))).join(""));
    }
    if (d.boundary) {
      block("Two report headers in one source row", p("NUFORC row 144555 contains 34 fields instead of 18. " +
        "Report 176120 describes Peoria, Arizona on June 7, 2023. Its narrative follows the 176120 header in the imported Color field. " +
        "The original columns remain available below. Color is withheld from analysis.") +
        p("The embedded 176121 header points to Redwood City, California on May 30, 2022. " +
        "This possible second report has no separate catalog identity or map point. The original records still need verification."));
    }
    if (d.reason) {
      const raw = [d.sourceStart, d.sourceEnd].filter(Boolean).join(" – ") || d.sourceDay;
      block("Occurrence date caution", p(d.reason + (d.sourceCode ? " · source flag " + d.sourceCode : "") +
        (raw ? " · recorded " + raw : "")) +
        p(e.sort_date_iso ? "The date is approximate. The overlap filter can find this entry. Exact-day counts, playback and timed comparisons exclude it."
          : "No occurrence day is established. This entry remains available in All Time with the known-day filter off.") +
        (e.linked_date_review ? p("A contributing source has its own date assessment. " + e.linked_date_review.label) : ""));
    } else if (d.sourceStart) {
      block("Date bounds", p("The occurrence may overlap " + d.sourceStart + " through " + d.sourceEnd +
        ". The sorting date " + d.sourceDay + " is a catalog convention. This entry contributes once to an overlapping selection."));
    }
    if (d.dayFlag) block("Check the report date", p("The submitted date " + d.dayFlag +
      " precedes the listed occurrence by more than one calendar day. The source dates are unchanged. No reporting delay is inferred."));
    if (d.counterpart) {
      const partner = lookup(Number(d.counterpart));
      const link = d.account ? d.account + " · matching native ID, day and substantial narrative." :
        d.pointer === "different_days" ? "The source pointer and text agree, but the exact dates differ. These records stay separate." :
          "A source pointer connects these records. Date and narrative checks did not establish a match. Both records still count.";
      const label = partner ? [partner.source, partner.location_raw || partner.location_display || "Location unknown",
        dateLabel(partner), partner.craft_type_inferred].filter(Boolean).join(" · ") : "";
      block(d.account ? "Linked account" : "Source pointer under review", p(link) +
        (d.account ? p("Account mode keeps one matching record. The mapped record takes priority, followed by the direct source. The match does not establish an independent incident.") : "") +
        (d.typeDisagreement ? p("The two craft classifications differ.") : "") +
        (d.locationGapKm ? p("The catalog points disagree by about " + n(d.locationGapKm) + " km. Both are withheld from fine-distance comparisons.") : "") +
        (label ? p(label) + '<button type="button" class="secondary-button" data-review-partner="' +
          clean(d.counterpart) + '">Open linked record ' + clean(d.counterpart) + "</button>" : p("Linked record " + d.counterpart + " is loading with the full catalog.")));
    }
    let place = p("Source location · " + (e.location_raw || "No source place given"));
    if (e.has_coordinates) {
      const count = locations.get(placeKey(e));
      const grade = String(e.location_precision || "unknown").replaceAll("_", " ");
      place += p("Method · " + String(e.coordinate_source || "unresolved").replaceAll("_", " ") + " · " + grade);
      if (count && last && !last.config.provisional) place += p(n(count) +
        (count === 1 ? " entry uses" : " entries use") + " this position in the full catalog.");
      if (e.geography_display_only) place += p("A proposed photographer viewpoint, shown for context only. Country and distance comparisons are unassigned.");
      else if (d.countryFlag) place += p("The point falls outside broad review bounds for " + d.countryFlag +
        ". A border, offshore location or transcription issue may explain this. The point is unchanged and withheld from fine-distance comparisons.");
      else if (!sourcePoint(e)) place += p("This is a place reference. A marker cannot establish the exact observation site.");
      if (sourcePoint(e) && last && !last.config.provisional) {
        const uses = sourceLocations.get(sourceKey(e));
        place += p(n(uses || 0) + " source-coordinate entries share the position at six decimals. " +
          "Spatial comparisons exclude positions with 10 or more uses, counted before any filters.");
      }
    } else place += p("No supported map point is available.");
    block("Why here?", place);
    if (/\uFFFD/.test([e.description, e.location_raw, e.summary].join(" "))) {
      block("Source transcription", p("This copy contains damaged characters. Check the original before quoting. Missing text has not been inferred."));
    }
    return lines.join("");
  }

  function renderCounts(records, mapped, config) {
    const summary = document.getElementById("review-counts");
    const more = document.getElementById("review-breakdown");
    const download = document.getElementById("review-download");
    if (!summary || !more || !download) return;
    if (last && last.records === records && last.mapped === mapped &&
        last.config.accountMode === config.accountMode && last.config.pending === config.pending &&
        last.config.provisional === config.provisional && last.config.exactOnly === config.exactOnly &&
        last.config.omitted === config.omitted) return;
    const linked = new Set(), unresolved = new Set(), sources = new Map();
    let uncertain = 0, partial = 0, sides = 0, omitted = 0, countries = 0, city = 0, source = 0, broad = 0, flags = 0;
    for (const e of records) {
      const p = review.link(e.event_id);
      if (review.strong(p)) { linked.add(p[0]); sides++; }
      else if (p) unresolved.add(p[0]);
      if (review.disputed(e.event_id)) uncertain++;
      if (e.country_warning) countries++;
      if (e.has_coordinates) {
        if (sourcePoint(e)) source++;
        else if (e.location_precision === "city" && !e.geography_display_only) city++;
        else broad++;
        if (review.disputed(e.event_id)) flags++;
      }
      if (e.date_precision !== "exact_day") partial++;
      sources.set(e.source, (sources.get(e.source) || 0) + 1);
    }
    if (config.accountMode) for (const e of config.omitted) {
      if (linked.has(review.link(e.event_id)[0]) && (!config.inside || config.inside(e))) omitted++;
    }
    const visual = n(mapped.length) + " mapped" + (records.length ? " (" +
      (100 * mapped.length / records.length).toFixed(1) + "%)" : "");
    summary.textContent = config.provisional ? "Preview · checking the full catalog" :
      config.pending ? "Updating visible records…" :
        (config.accountMode ? n(omitted) + (omitted === 1 ? " copy hidden" : " copies hidden") : n(linked.size) + (linked.size === 1 ? " linked account" : " linked accounts")) + " · " + visual;
    const qty = (v, word) => n(v) + " " + word + (v === 1 ? "" : "s");
    const collection = key => key === "phenomenainon_updb" ? "UPDB" : key.toUpperCase();
    more.textContent = qty(records.length + omitted, "record") + " · " + n(records.length) + " retained · " +
      qty(linked.size, "linked account") + " represented by " + qty(sides + omitted, "matching record") + " · " +
      qty(unresolved.size, "unresolved link") + ". " + qty(partial, "partial or unknown date") + ". " +
      qty(uncertain, "location flag") + ", including " + qty(countries, "country check") + ". " +
      Array.from(sources, ([key, count]) => collection(key) + " " + n(count)).join(" · ") +
      ". These counts reflect reports and source coverage. They cannot measure independent sightings.";
    const split = document.getElementById("review-location-split");
    if (split) split.textContent = "Mapped positions · " + qty(source, "source coordinate") + ", " +
      qty(city, "city reference") + ", " + qty(broad, "broader or display-only marker") + ". " +
      qty(mapped.length - source, "marker") + " without source coordinates. " +
      qty(flags, "mapped position") + " with a location warning.";
    download.disabled = config.pending || config.provisional || !records.length;
    last = { records, mapped, config, omitted };
  }

  function csvCell(value) {
    if (value == null) return "";
    let v = String(value);
    if (typeof value === "string" && /^[\s\uFEFF]*[=+@-]/.test(v)) v = "'" + v;
    return '"' + v.replaceAll('"', '""') + '"';
  }

  const fields = ["review","unit","event","source","account","link_status","counterpart","source_date",
    "occurrence_precision","sort_only","occurrence_bounds","warning","reported_before","source_place",
    "latitude","longitude","method","place_grade","reuse_all","source_reuse_6dp","location_flag",
    "country_screen","display_only","boundary_warning","type","craft","chunk","detail_index",
    "position_rule","position_pass","date_role","location_difference_km","craft_disagreement",
    "grouped_source_day_count","earliest_member_day","latest_member_day","damaged_source_rows"];

  function csvRow(e, byAccount) {
    const d = review.describe(e);
    const note = review.noteFor(e.event_id);
    const bounds = e.date_review?.intervals || (e.date_recovery_contract && e.date_iso
      ? [[e.date_iso, e.end_date_iso || e.date_iso]] : e.date_precision === "exact_day" && e.sort_date_iso
        ? [[e.sort_date_iso, e.sort_date_iso]] : []);
    return [review.version, byAccount ? "linked_once" : "record", "event:" + e.event_id, e.source, d.account,
      d.pointer, d.counterpart && "event:" + d.counterpart, e.date_raw && "raw:" + e.date_raw,
      e.date_precision, e.sort_date_iso && "sort:" + e.sort_date_iso,
      bounds.map(pair => pair.join("/")).join("|"), d.reason || e.date_review?.reason || "",
      d.dayFlag && "day:" + d.dayFlag, e.location_raw, e.lat, e.lon, e.coordinate_source, e.location_precision,
      e.has_coordinates ? locations.get(placeKey(e)) : null, sourcePoint(e) ? sourceLocations.get(sourceKey(e)) : null,
      d.locationDisputed, d.countryFlag, !!e.geography_display_only, d.boundary, e.type, e.craft_type_inferred,
      e.chunk_id, e.detail_index, "all_source_coordinates_6dp_lt10_v1",
      !!(e.has_coordinates && sourcePoint(e) && !d.locationDisputed && !d.boundary &&
        sourceLocations.has(sourceKey(e)) && sourceLocations.get(sourceKey(e)) < 10),
      d.reason || e.date_review?.status || (e.date_precision === "exact_day" ? "known_occurrence_day" : "partial_or_unknown"),
      d.locationGapKm, d.typeDisagreement, note?.merge?.distinct, note?.merge && "day:" + note.merge.first,
      note?.merge && "day:" + note.merge.last, note?.damaged?.length].map(csvCell).join(",");
  }

  async function downloadSelection() {
    const snapshot = last;
    if (!snapshot || snapshot.config.pending || snapshot.config.provisional || !snapshot.records.length) return;
    const button = document.getElementById("review-download");
    const label = button.textContent;
    button.disabled = true;
    try {
      const chunks = ["\uFEFF" + fields.join(",") + "\r\n"];
      const encoder = new TextEncoder();
      for (let i = 0; i < snapshot.records.length; i += 2500) {
        if (last !== snapshot && last.records !== snapshot.records) return;
        const rows = snapshot.records.slice(i, i + 2500).map(e => csvRow(e, snapshot.config.accountMode));
        chunks.push(encoder.encode(rows.join("\r\n") + "\r\n"));
        if (i % 10000 === 0) {
          button.textContent = "Preparing " + n(i + rows.length) + " of " + n(snapshot.records.length);
          await new Promise(resolve => setTimeout(resolve, 0));
        }
      }
      const url = URL.createObjectURL(new Blob(chunks, { type: "text/csv;charset=utf-8" }));
      const a = document.createElement("a");
      a.href = url;
      a.download = "ufo-" + (snapshot.config.accountMode ? "linked-once-" : "records-") + review.version + ".csv";
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    } finally {
      button.textContent = label;
      button.disabled = !last || !last.records.length || last.config.pending || last.config.provisional;
    }
  }
  let landingReady = null;
  const loaded = new Map();
  function loadModule(url) {
    if (!loaded.has(url)) loaded.set(url, new Promise((resolve, reject) => {
      const element = document.createElement("script");
      element.async = false;
      element.src = url;
      element.onload = resolve;
      element.onerror = () => { loaded.delete(url); element.remove(); reject(new Error("Catalog asset failed")); };
      document.head.append(element);
    }));
    return loaded.get(url);
  }

  function loadLandingCatalog() {
    if (landingReady) return landingReady;
    const target = document.getElementById("analysis-landing-sites");
    const scripts = Array.from(document.getElementById("landing-site-modules").content.querySelectorAll("script"));
    const mount = scripts.pop().src;
    target.setAttribute("aria-busy", "true");
    target.textContent = "Loading the landing inventories and reviewed cases…";
    landingReady = Promise.all(scripts.map(script => loadModule(script.src)))
      .then(() => loadModule(mount))
      .then(() => {
        if (!target.querySelector(".landing-mode-switch")) throw new Error("Catalog did not mount");
      })
      .catch(() => {
        landingReady = null;
        loaded.delete(mount);
        const button = document.createElement("button");
        button.type = "button";
        button.className = "secondary-button";
        button.textContent = "Retry landing catalog";
        button.addEventListener("click", loadLandingCatalog);
        target.replaceChildren("The landing catalog could not be loaded. ", button);
      }).finally(() => target.removeAttribute("aria-busy"));
    return landingReady;
  }

  root.UfoIntegrityView = Object.freeze({ encounterOrigin, locationNote, badges, evidence, countPoint, renderCounts, downloadSelection, csvRow, loadLandingCatalog });
})(globalThis);
