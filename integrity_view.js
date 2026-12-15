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
    const area = review.centerFor(e.event_id);
    const text = review.placeFor(e.event_id)?.explanation || (area
      ? "Area center for " + area.name + ". Distances and connections are withheld."
      : e.geography_display_only ? "Proposed viewpoint for display only."
      : d.locationDisputed ? "Location under review. Distance withheld."
      : sourcePoint(e) ? "These coordinates were supplied with the record. Their accuracy can vary."
      : "Place reference. The precise observation site is unknown.");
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
    else if (d.pointer && review.comparisonFor(e.event_id)?.verified) titles.push("Shared material · counted separately");
    else if (d.pointer === "different_days") titles.push("Conflicting source dates");
    else if (d.pointer) titles.push("Unconfirmed link");
    if (d.locationDisputed) titles.push("Location under review");
    if (d.dayFlag || d.reason) titles.push("Date caution");
    if (review.noteFor(e.event_id)?.merge) titles.push("Grouped source dates differ");
    if (d.boundary) titles.push("Joined source row");
    if (e.geography_display_only) titles.push(review.placeFor(e.event_id) ? "Place reference" : "Viewpoint only");
    if (review.centerFor(e.event_id)) titles.push("Area center");
    if (review.calendarFor(e.event_id)?.action === "alternatives") titles.push("Alternative days");
    return titles.map(t => '<span class="badge review-tag">' + clean(t) + "</span>").join("");
  }

  function groupEvidence(group, p) {
    const members = group.members.map(([source, row, day, role, kind, prn, urn, irn, primary, possible, place, region]) => {
      const sourceLabel = source === "phenomenainon_updb" ? "UPDB" : source.toUpperCase();
      const locators = [prn && "PRN " + prn, urn && "URN " + urn, irn && "IRN " + irn].filter(Boolean).join(" · ");
      const detail = [sourceLabel + " row " + row, primary ? "catalog primary" : kind === "primary" ? "primary flag with mismatched key" : kind, possible && "possible match",
        [place, region].filter(Boolean).join(", "), locators].filter(Boolean);
      return '<li><b>' + clean(day || "Incomplete day") + '</b> · ' + clean(role) +
        '<br>' + clean(detail.join(" · ")) + '</li>';
    });
    const clues = [group.repeated && n(group.repeated) + " matching source-number pairs",
      group.textOverlap && n(group.textOverlap) + " pairs with similar wording"].filter(Boolean);
    const flags = group.flags.map(s => s.replaceAll("_", " "));
    return (group.assessment ? p(review.explanation("merges", group.assessment)) : "") +
      (clues.length ? p(clues.join(" · ")) : "") +
      (flags.length ? p("Review flags · " + flags.join(" · ")) : "") +
      (group.span >= 100 ? p("The recorded positions span about " + n(Math.round(group.span)) + " km.") : "") +
      '<details class="review-members"><summary>Compare ' + n(members.length) + ' source rows</summary>' +
      p("Roles follow the source catalog. A primary row identifies a catalog entry. Multiple rows can derive from one account.") +
      (group.members.some(m => m[0] === "ufocat") ? '<a href="https://cufos.org/PDFs/UFOCAT%20Codebook%202023.pdf#page=12" target="_blank" rel="noopener noreferrer">UFOCAT fields and date flags</a>' : "") +
      '<ol tabindex="0" aria-label="Source dates and identifiers">' + members.join("") + '</ol></details>';
  }

  // Offsets are in Unicode code points before escaping. Never modify testimony
  // or insert a reading into a different edition, field or constituent row.
  function readingExcerpt(e, item) {
    if (!item.patch?.length || !item.primary || e.source !== "mufon" ||
        Number(e.source_row_number) !== item.row || !e.raw_source_row) return "";
    const pieces = [];
    for (const field of [0, 1]) {
      const data = item.patch.filter(v => v[0] === field);
      if (!data.length) continue;
      const key = field ? "Long Description" : "Short Description";
      const text = Array.from(e.raw_source_row[key] || "");
      let end = 0;
      const snippets = [];
      for (const [, start, size, glyph] of data) {
        if (!Number.isInteger(start) || !Number.isInteger(size) || start < end || size < 1 ||
            start + size > text.length || text.slice(start,start+size).join("") !== "\uFFFD".repeat(size)) return "";
        if (start - end > 76) {
          if (snippets.length) snippets.push(clean(text.slice(end,end+38).join("")));
          snippets.push(" … ");
          end = start - 38;
        }
        snippets.push(clean(text.slice(end,start).join("")), "<mark>", clean(glyph), "</mark>");
        end = start + size;
      }
      snippets.push(clean(text.slice(end,end+38).join("")), end+38 < text.length ? " …" : "");
      pieces.push("<p><b>" + key + "</b><br>" + snippets.join("") + "</p>");
    }
    return '<details class="review-members"><summary>Compare possible readings</summary>' +
      '<p>Highlighted letters come from reversible decoding of a matching copy. Verify them before quoting. The imported description is preserved below.</p>' +
      '<div class="review-excerpts" tabindex="0">' + pieces.join("") + "</div></details>";
  }

  function textEvidence(t, p) {
    if (!t) return "";
    const split = t.separator === -1 ? "" : " One missing space was restored at character " + t.separator + ".";
    const note = t.suffix.startsWith("nuforc") ? " The copy also contains a NUFORC note." : "";
    const overlap = !t.otherNumber ? "" : p("NUFORC-" + t.otherNumber + " shares a substantial passage. " +
      (t.kind === "resubmission" ? "The later submission mentions a previous report." :
        t.kind === "days" ? "The two numbers have different dates." : "The two numbers share a date and time.") +
      " Different report numbers still count separately.");
    return p("NUFORC row " + t.sourceRow + " and UPDB row " + t.copyRow +
      " have the same recorded minute. After removing the export heading, the complete normalized report matches (" +
      n(t.characters) + " characters, " + n(t.distinct) + " distinct words)." + split + note) + overlap;
  }

  const comparisonLabels = {
    instrument:"The MADAR event or node number and the unique recorded minute agree in the source and both UPDB exports. This identifies a repeated sensor record.",
    details:"The NUFORC locality and recorded minute match both UPDB exports. Matching form fields or a short account with a matching duration support the link.",
    locality:"The MUFON entry matches both UPDB exports. The database also preserves the state or province, the original date field and the link to the numbered report.",
    verbatim:"The complete normalized account matches.",
    separator:"All letters and digits match in order after removing differences in spacing.",
    encoding:"The complete normalized account matches after reversing a character encoding error.",
    damage:"The same damaged text pattern appears in both versions. Lost characters remain unknown.",
    survivors:"After excluding non-ASCII characters, all surviving letters and digits match. Check the originals before quoting.",
    brief:"The short account matches with the same numbered source and supporting catalog fields.",
    code:"The MUFON case code, title and report fields match.",
    attributes:"The date, recorded minute, shape and duration match, with a unique time or place combination. No witness narrative is required for this comparison.",
    sensor:"The MADAR node, date, minute and locality agree. This identifies a repeated sensor entry.",
    editor:"The publications share NUFORC editorial material. It is separate from witness testimony.",
    passage:"The publications share a substantial continuous passage. Other wording may differ.",
    language:"The same original-language passage appears alongside a translation in one version.",
    edits:"Multiple exact passages agree across small edits.",
    excerpt:"A distinctive excerpt matches with supporting source details. One version may include additional material.",
  };
  const holdLabels = {
    overlap:"A verified report is shared, but the two groups contain different source records.",
    member:"Some reports match. At least one other member lacks sufficient evidence.",
    unequal:"The source records in these groups differ and the common reference remains unverified.",
    missing:"The comparison lacks usable wording or enough independent fields.",
    editor_only:"An editorial note alone could not establish this link.",
    sensor_only:"The sensor information could not be verified with a matching locality and time.",
    partial:"Only part of the material agrees. The shared portion is too limited to confirm a copy.",
    reused:"Other records use the same wording. The available details cannot distinguish this copy.",
    loss:"The text is too damaged for a reliable match.",
    sparse:"The short entry lacks enough distinguishing details to confirm a copy.",
  };

  function publicationEvidence(c, p) {
    const family = c.archive ? "NUFORC" : "MUFON";
    const member = c.hold ? holdLabels[c.hold] + " Both entries still count." :
      family + "-" + c.native + " · The source and its UPDB copy share a unique catalog reference.";
    const size = c.left > 1 || c.right > 1 ?
      p("Source rows · " + c.left + " in the direct entry, " + c.right + " in the UPDB entry. Verified " +
        c.verified + " of " + c.shared + " shared report numbers.") : "";
    const rows = p(family + " " + c.native + " · " + family + " row " + n(c.sourceRow) + " · UPDB row " + n(c.copyRow));
    const support = c.method && c.length ? p("Matching span · " + n(c.length) + " normalized letters and digits." +
      (c.flags & 64 && c.method !== "encoding" ? " An encoding error was reversed for comparison." : "")) : "";
    const dates = c.flags & 32 ? p("The imported date fields differ. The occurrence date is reviewed separately.") : "";
    const time = c.flags & 16 ? p("The imported times disagree. This comparison does not establish a time.") : "";
    const reuse = c.flags & 8 ? "Another report number outside this group has the full comparison text at the same recorded minute." :
      c.flags & 4 ? "A sampled passage also occurs outside this group at the same recorded minute." :
      c.flags & 2 ? "Multiple numbers in this group share a passage at the same minute." :
      c.flags & 1 ? "Part of the wording also occurs in another record." : "";
    return p(member) + (c.method ? p(comparisonLabels[c.method]) : "") + size + dates + time +
      (reuse ? p(reuse + " Wording alone does not join different numbers.") : "") +
      '<details class="review-members"><summary>Source comparison</summary>' + rows + support + "</details>";
  }

  function pairEvidence(pair, p) {
    if (!pair) return "";
    const labels = {
      direct_place:"GeoNames and the Census place both favor the direct entry.",
      copy_place:"GeoNames and the Census place both favor the UPDB entry.",
      direct_gazetteer:"GeoNames favors the direct point. A second place check is inconclusive.",
      copy_gazetteer:"GeoNames favors the UPDB point. A second place check is inconclusive.",
      area_reference:"The UPDB point represents an administrative area.",
      different_scope:"The entries describe places at different scales.",
      different_labels:"The source place names differ.",
      direct_region:"Only the direct entry is consistent with the recorded state.",
      unresolved:"The available locality evidence does not settle the difference."
    };
    const ids = [pair.state, pair.country, pair.geo && "GeoNames " + pair.geo, pair.census && "Census " + pair.census].filter(Boolean);
    return p(labels[pair.reason.replace(/_qualified$/, "")] +
      (pair.reason.endsWith("_qualified") ? " A separate warning prevents a location preference." : "")) +
      (ids.length ? p(ids.join(" · ")) : "");
  }

  function evidence(e, lookup, dateLabel) {
    const d = review.describe(e);
    const lines = [];
    const block = (title, html) => lines.push('<section class="detail-block review-evidence"><h4>' +
      clean(title) + "</h4>" + html + "</section>");
    const p = text => "<p>" + clean(text) + "</p>";
    const note = review.noteFor(e.event_id);
    const calendar = review.calendarFor(e.event_id);
    const reference = review.placeFor(e.event_id), center = review.centerFor(e.event_id);
    if (calendar) {
      const dates = calendar.action === "alternatives"
        ? p("Possible days · " + calendar.days.join(" or ")) +
          p("Only these days match the overlap filter. Each selection counts this entry once. Exact-day views exclude it.")
        : calendar.action === "range"
          ? p("Reported period · " + calendar.days.join(" through ") + ". Exact-day views exclude it.")
          : calendar.action === "month"
          ? p("Reported month · " + calendar.days[0].slice(0,7) + ". Exact-day views exclude it.")
          : calendar.action === "year" ? p("Reported year · " + calendar.days[0].slice(0,4) + ". Exact-day views exclude it.")
          : calendar.action === "estimate" ? p("Approximate date · " + calendar.days[0] + ". Exact-day views exclude it.")
          : e.date_precision === "exact_day" ? p("Reviewed occurrence day · " + e.sort_date_iso)
          : e.sort_date_iso ? p("The previous " + e.date_precision + " precision is retained.")
          : p("Day withheld. Find this entry in All Time with the known-day filter off.");
      const original = calendar.original && calendar.original !== e.sort_date_iso && !calendar.original.startsWith("0000-")
        ? p("Previous sort date · " + calendar.original) : "";
      const copy = !calendar.grouped && calendar.source !== Number(e.event_id)
        ? p("Evaluated with the original entry " + calendar.source + ".") : "";
      block(calendar.grouped ? "Grouped source dates" : "Occurrence date review", dates +
        p(calendar.explanation) + original + copy +
        (calendar.action === "retain" && d.sourceCode ? p("Prior date flag · " + d.sourceCode) : "") +
        (calendar.grouped && calendar.source.length ? p("Primary source days · " + calendar.source.join(" · ")) : "") +
        (e.linked_date_review?.label ? p("Earlier assessment · " + e.linked_date_review.label) : ""));
    }
    if (note?.group) {
      block("Check the grouped sources", (note.merge ?
        p(n(note.merge.distinct) + " distinct source days were recorded across this group.") : "") + groupEvidence(note.group, p));
    }
    if (note?.damaged) {
      const fields = ["short description", "long description", "location"];
      block("Incomplete source text", note.damaged.map(item => {
        const label = fields.filter((name, i) => item.fields & (1 << i)).join(", ");
        return p("MUFON row " + item.row + " · " + label + " · " + n(item.total) +
          (item.total === 1 ? " damaged span." : " damaged spans.")) +
          (item.readable ? p("Possible readings for " + n(item.readable) + " of " + n(item.total) +
            " from UPDB row " + item.copy + ". The original text is unchanged.") + readingExcerpt(e, item) :
            p("No reliable reading from a matching copy.")) +
          (item.placeholders ? p("Copy placeholders rejected · " + n(item.placeholders)) : "");
      }).join(""));
    }
    if (d.boundary) {
      block("Two report headers in one source row", p("NUFORC row 144555 contains 34 fields instead of 18. " +
        "Report 176120 describes Peoria, Arizona on June 7, 2023. Its narrative follows the 176120 header in the imported Color field. " +
        "The original columns remain available below. Color is withheld from analysis.") +
        p("The embedded 176121 header points to Redwood City, California on May 30, 2022. " +
        "This possible second report has no separate catalog identity or map point. The original records still need verification."));
    }
    if (d.reason && !calendar) {
      const raw = [d.sourceStart, d.sourceEnd].filter(Boolean).join(" – ") || d.sourceDay;
      block("Occurrence date caution", p(d.reason + (d.sourceCode ? " · source flag " + d.sourceCode : "") +
        (raw ? " · recorded " + raw : "")) +
        p(e.sort_date_iso ? "The date is approximate. The overlap filter can find this entry. Exact-day counts, playback and timed comparisons exclude it."
          : "No occurrence day is established. This entry remains available in All Time with the known-day filter off.") +
        (e.linked_date_review ? p("A contributing source has its own date assessment. " + e.linked_date_review.label) : ""));
    } else if (d.sourceStart && !calendar) {
      block("Date bounds", p("The occurrence may overlap " + d.sourceStart + " through " + d.sourceEnd +
        ". The sorting date " + d.sourceDay + " is a catalog convention. This entry contributes once to an overlapping selection."));
    }
    if (d.dayFlag) block("Check the report date", p("The submitted date " + d.dayFlag +
      " precedes the original catalog occurrence by more than one calendar day. No reporting delay is inferred."));
    if (d.counterpart) {
      const partner = lookup(Number(d.counterpart));
      const referencePair = reference?.ref || center || review.placeFor(d.counterpart)?.ref || review.centerFor(d.counterpart);
      const comparison = review.comparisonFor(e.event_id);
      const link = d.account ? d.account + (calendar?.action === "text"
        ? " · matching native ID and substantial narrative. The account supports a shared occurrence day despite different source dates."
        : " · matching native ID, day and substantial narrative.") :
        d.pointer === "different_days" ? "The source pointer and text agree. The source date fields conflict, so both records still count." :
          "A source pointer connects these records. Date and narrative checks did not establish a match. Both records still count.";
      const label = partner ? [partner.source, partner.location_raw || partner.location_display || "Location unknown",
        dateLabel(partner), partner.craft_type_inferred].filter(Boolean).join(" · ") : "";
      block(d.account ? "Linked account" : comparison?.verified ? "Shared source material" : "Source pointer under review",
        (comparison ? publicationEvidence(comparison, p) : p(link)) +
        (d.account ? p("When both entries match, account mode uses " +
          (review.preferred(review.link(e.event_id)) === review.link(e.event_id)[1] ? "the UPDB copy." : "the direct entry.") +
          " This link does not establish an independent incident.") : "") +
        textEvidence(review.transcriptFor(e.event_id), p) +
        pairEvidence(note?.pair, p) +
        (d.typeDisagreement ? p("The two craft classifications differ.") : "") +
        (d.locationGapKm ? p("The catalog markers are about " + n(d.locationGapKm) + " km apart. " +
          (referencePair ? "One marks a place or area. The distance between the actual observation sites is unknown. " : "") +
          (d.locationDisputed && review.disputed(d.counterpart) ? "Both are withheld from fine-distance comparisons." :
            "These locations do not establish a shared observation site.")) : "") +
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
      if (reference?.ref) place += p(reference.explanation) + p(reference.ref.label + " · " + reference.country +
        " · " + reference.ref.authority_ids.join(" · ")) +
        p("This marker is excluded from connections, analysis grids and fine-distance comparisons.");
      else if (center) place += p("This point is the area center for " + center.name + " (GeoNames " + center.authority +
        "). The precision was broadened from city to " + center.precision +
        ". This marker is excluded from connections, analysis grids and fine-distance comparisons.");
      else if (e.geography_display_only) place += p("A proposed photographer viewpoint, shown for context only. Country and distance comparisons are unassigned.");
      else if (d.countryFlag) place += p("The point falls outside broad review bounds for " + d.countryFlag +
        ". A border, offshore location or transcription issue may explain this. The point is unchanged and withheld from fine-distance comparisons.");
      else if (!sourcePoint(e)) place += p("This is a place reference. A marker cannot establish the exact observation site.");
      if (sourcePoint(e) && last && !last.config.provisional) {
        const uses = sourceLocations.get(sourceKey(e));
        place += p(n(uses || 0) + " source-coordinate entries share the position at six decimals. " +
          "Spatial comparisons exclude positions with 10 or more uses, counted before any filters.");
      }
    } else place += p(reference?.explanation || "No supported map point is available.");
    block("Why here?", place);
    if (!note?.damaged && /\uFFFD/.test([e.description, e.location_raw, e.summary].join(" "))) {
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
    const linked = new Set(), unresolved = new Set(), overlaps = new Set(), sources = new Map();
    let uncertain = 0, partial = 0, sides = 0, omitted = 0, countries = 0, city = 0, source = 0, broad = 0, flags = 0;
    for (const e of records) {
      const p = review.link(e.event_id);
      if (review.strong(p)) { linked.add(p[0]); sides++; }
      else if (p) {
        if (review.comparisonFor(e.event_id)?.verified) overlaps.add(p[0]);
        else unresolved.add(p[0]);
      }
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
      qty(unresolved.size, "unresolved link") + ". " +
      (overlaps.size ? qty(overlaps.size, "pair") + " sharing material still counted separately. " : "") +
      qty(partial, "partial or unknown date") + ". " +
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
    "grouped_source_day_count","earliest_member_day","latest_member_day","damaged_source_rows",
    "date_decision","candidate_days","original_sort_day","group_flags","member_dates_roles","group_identity_check",
    "place_decision","place_authorities","place_evidence","reference_country","reference_region","pair_check",
    "preferred_when_both","damaged_spans","copy_readings","nuforc_row","updb_row","matching_characters",
    "distinct_words","restored_space_offset","copy_suffix","minute_matches","other_number","shared_text_note","reference_gap",
    "publication_decision","comparison_method","separate_reason","numbered_source","primary_row","comparison_updb_row",
    "direct_members","updb_members","shared_numbers","verified_numbers","matching_alphanumeric_run",
    "raw_dates_agree","raw_minutes_agree","wording_repeated","same_minute_overlap",
    "external_minute_overlap","external_complete_overlap","encoding_reversed"];

  function csvRow(e, byAccount) {
    const d = review.describe(e);
    const note = review.noteFor(e.event_id);
    const when = review.calendarFor(e.event_id), proof = review.transcriptFor(e.event_id);
    const c = review.comparisonFor(e.event_id);
    const where = review.placeFor(e.event_id), center = review.centerFor(e.event_id);
    const bounds = e.date_review?.intervals || (e.date_recovery_contract && e.date_iso
      ? [[e.date_iso, e.end_date_iso || e.date_iso]] : e.date_precision === "exact_day" && e.sort_date_iso
        ? [[e.sort_date_iso, e.sort_date_iso]] : []);
    return [review.version, byAccount ? "linked_once" : "record", "event:" + e.event_id, e.source, d.account,
      d.pointer, d.counterpart && "event:" + d.counterpart, e.date_raw && "raw:" + e.date_raw,
      e.date_precision, e.sort_date_iso && "sort:" + e.sort_date_iso,
      bounds.map(pair => pair.join("/")).join("|"), d.reason || e.date_review?.reason || "",
      d.dayFlag && "day:" + d.dayFlag, e.location_raw, e.lat, e.lon, e.coordinate_source, e.location_precision,
      e.has_coordinates ? locations.get(placeKey(e)) : null, sourcePoint(e) ? sourceLocations.get(sourceKey(e)) : null,
      d.locationDisputed, d.countryFlag, !!(e.geography_display_only || center), d.boundary, e.type, e.craft_type_inferred,
      e.chunk_id, e.detail_index, "all_source_coordinates_6dp_lt10_v1",
      !!(e.has_coordinates && sourcePoint(e) && !d.locationDisputed && !d.boundary &&
        sourceLocations.has(sourceKey(e)) && sourceLocations.get(sourceKey(e)) < 10),
      d.reason || e.date_review?.status || (e.date_precision === "exact_day" ? "known_occurrence_day" : "partial_or_unknown"),
      d.locationGapKm, d.typeDisagreement, note?.merge?.distinct, note?.merge && "day:" + note.merge.first,
      note?.merge && "day:" + note?.merge.last, note?.damaged?.length,
      when?.rule, when?.action === "alternatives" ? when.days.join("|") : "",
      when?.original && "day:" + when.original, note?.group?.flags.join("|"),
      note?.group?.members.map(([s,r,date,role,kind]) => [s,r,date,role,kind].join(":")).join("|"),
      note?.group?.assessment, where?.rule || (center ? "area_center" : ""),
      where?.ref?.authority_ids.join("|") || (center ? "geonames:" + center.authority : ""),
      e.location_reference?.evidence_id, where?.country, where?.region, note?.pair?.reason ||
        (d.locationGapKm && note?.gap ? "unconfirmed_reference_gap" :
          d.locationGapKm && (where?.ref || review.placeFor(d.counterpart)?.ref) ? "linked_reference_gap" : ""),
      d.account && "event:" + review.preferred(review.link(e.event_id)),
      note?.damaged?.reduce((sum,item) => sum + item.total, 0),
      note?.damaged?.reduce((sum,item) => sum + item.readable, 0),
      proof?.sourceRow, proof?.copyRow, proof?.characters, proof?.distinct,
      proof?.separator > 0 ? proof.separator : "", proof?.suffix, proof && true,
      proof?.otherNumber && "NUFORC-" + proof.otherNumber, proof?.kind,
      d.locationGapKm && (where?.ref || review.placeFor(d.counterpart)?.ref || center || review.centerFor(d.counterpart))
        ? (d.account ? "linked_reference_gap" : "unconfirmed_reference_gap") : "",
      c ? (c.hold ? c.verified ? "shared_material" : "unconfirmed" : "linked") : "",
      c?.method, c?.hold, c && (c.archive ? "NUFORC-" : "MUFON-") + c.native,
      c?.sourceRow, c?.copyRow, c?.left, c?.right, c?.shared, c?.verified, c?.method ? c.length : "",
      c && !(c.flags & 32), c && !(c.flags & 16), c && !!(c.flags & 1), c && !!(c.flags & 2),
      c && !!(c.flags & 4), c && !!(c.flags & 8), c && !!(c.flags & 64)].map(csvCell).join(",");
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
