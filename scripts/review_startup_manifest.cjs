// Recompute parity for the immutable initial window without copying its data.
"use strict";
const fs = require("node:fs"), path = require("node:path"), assert = require("node:assert/strict");
const z = require("node:zlib"), crypto = require("node:crypto");
const root = path.join(__dirname, "..");
const [source, output] = process.argv.slice(2);
const sha = data => crypto.createHash("sha256").update(data).digest("hex");
const manifest = JSON.parse(fs.readFileSync(path.join(source, "progressive_manifest.json")));
const initial = fs.readFileSync(path.join(source, "progressive_view.json.gz"));
assert.equal(sha(initial), manifest.artifact.gzipSha256);
const payload = JSON.parse(z.gunzipSync(initial));
const review = require("../catalog_integrity.js"), nuforc = require("../nuforc_date_review.js");
const mufon = require("../mufon_date_review.js"), chronologyApi = require("../trace_chronology.js");
const directions = require("../trace_direction_summary.js"), chronology = chronologyApi.createEvidenceIndex(payload.traceChronology);
const dates = z.gunzipSync(fs.readFileSync(path.join(root, "catalog_dates.json.gz")));
const links = z.gunzipSync(fs.readFileSync(path.join(root, "catalog_accounts.json.gz")));
assert.equal(sha(dates), review.dateDigest);
assert.equal(sha(links), review.accountDigest);
review.installDates(JSON.parse(dates));
review.installAccounts(JSON.parse(links));
const app = fs.readFileSync(path.join(root, "app.js"), "utf8");
const craft = new Set(Array.from(app.split("const CRAFT_ONLY_TYPE_LABELS = new Set([")[1].split("]);")[0].matchAll(/"([^"]+)"/g), m => m[1]));
assert.equal(craft.size, 23);
function compare(rows, reviewed) {
  const filtered = rows.filter(e => e.date_precision === "exact_day" && craft.has(e.type.trim().toLowerCase()));
  const index = new Map(filtered.map(e => [e.event_id, e]));
  const ordered = payload.traceEventOrder.map(id => index.get(id)).filter(e => e &&
    !(reviewed && (review.disputed(e.event_id) || review.staleChronology(e.event_id) || nuforc.staleChronology(e.event_id))));
  const traces = [];
  for (let i = 1; i < ordered.length; i++) {
    const a = ordered[i - 1], b = ordered[i];
    const from = Date.parse(a.sort_date_iso) / 86400000, to = Date.parse(b.sort_date_iso) / 86400000;
    const gap = Math.abs(to - from);
    if (gap > 2 || (reviewed && review.sameAccount(a.event_id, b.event_id))) continue;
    traces.push(chronologyApi.orientSegment(chronology, {
      traceId: a.event_id + "->" + b.event_id, fromEventId: a.event_id, toEventId: b.event_id,
      from: [a.lat, a.lon], to: [b.lat, b.lon], fromSortOrdinal: from, toSortOrdinal: to, gapDays: gap,
      bucket: { key: gap <= 1 ? "gap_le_1" : "gap_le_2" },
    }));
  }
  return {
    count: filtered.length,
    traceParity: { defaultTraceEvents: ordered.length, segments: traces.length,
      endpointsSha256: sha(JSON.stringify(traces.map(t => [t.fromEventId, t.toEventId, t.gapDays, t.chronology.status]))),
      directions: directions.summarizeDirections(traces) },
  };
}
const base = compare(payload.events, false);
assert.equal(base.count, 770);
assert.equal(base.traceParity.endpointsSha256, manifest.traceParity.endpointsSha256);
const prior = payload.events.map(e => mufon.apply(nuforc.apply(e)));
assert.equal(compare(prior, false).count, 762);
const current = compare(prior.map(review.apply), true);
assert.equal(current.count, 711);
Object.assign(manifest, { reviewVersion: review.version, reviewSha256: review.dateDigest,
  accountSha256: review.accountDigest, traceParity: current.traceParity });
manifest.counts.defaultFilteredEvents = current.count;
const previewIds = new Set(payload.events.map(e => e.event_id));
const sourceLinks = JSON.parse(links);
manifest.initialLinks = sourceLinks.pairs.filter(p => previewIds.has(p[0]) || previewIds.has(p[1]));
const initialIds = new Set(manifest.initialLinks.map(p => p[0]));
manifest.initialChecks = sourceLinks.checks.filter(r => initialIds.has(r[0]));
fs.mkdirSync(path.dirname(output), { recursive: true });
assert.notEqual(path.resolve(source, "progressive_manifest.json"), path.resolve(output));
if (fs.existsSync(output)) {
  const stat = fs.lstatSync(output);
  assert.ok(stat.isFile() && stat.nlink === 1, "Use a private output file");
}
fs.writeFileSync(output, (JSON.stringify(manifest, null, 2) + "\n").replaceAll("\n", "\r\n"));
console.log(current.count, current.traceParity.defaultTraceEvents, current.traceParity.segments, current.traceParity.endpointsSha256);
