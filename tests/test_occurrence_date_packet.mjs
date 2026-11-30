import assert from "node:assert/strict";
import fs from "node:fs";
import {createRequire} from "node:module";

const require = createRequire(import.meta.url);
const apply = require("../nuforc_date_review.js");
const packet = require("../occurrence_date_review_data.js");
const get = name => JSON.parse(fs.readFileSync(new URL("../docs/qa/assigned-occurrence-dates/" + name, import.meta.url)));
const ledger = get("rows.json");
const current = JSON.parse(fs.readFileSync(new URL("../docs/qa/occurrence-dates-second-pass/corrections.json", import.meta.url)));
assert.deepEqual(packet, current);
const earlier = get("corrections.json");
for (const [id, target] of Object.entries(earlier.targets)) assert.deepEqual(packet.targets[id], target);
assert.equal(ledger.filter(row => row.source === "nuforc").length, 62);
assert.equal(ledger.filter(row => row.source === "ufocat").length, 134);
assert.equal(new Set(ledger.map(row => row.source + ":" + row.row)).size, ledger.length);
assert.ok(ledger.every(row => row.events.length && row.reason));
for (const row of ledger.filter(row => row.disposition !== "retain")) {
  assert.ok(row.events.every(id => packet.targets[id]), "reviewed source row " + row.row);
}

const ordinal = iso => Date.parse(iso + "T00:00:00Z") / 86400000;
for (const [id, target] of Object.entries(packet.targets)) {
  const event = {event_id: Number(id), ...target};
  const decision = packet.reviews[target.key];
  const result = apply.apply(event, true, ordinal);
  assert.ok(apply.isReviewed(result));
  assert.equal(result.sort_ordinal, decision.sort_date_iso ? ordinal(decision.sort_date_iso) : null);
  assert.equal(result.exact_day_eligible, result.date_precision === "exact_day");
  if (!result.exact_day_eligible) assert.equal(result.same_day_match_strength, "none");
  if (result.date_review.intervals) assert.ok(result.date_review.intervals.some(([a, b]) =>
    a <= result.sort_date_iso && result.sort_date_iso <= b));
  assert.equal(apply.apply(result, true, ordinal), result);
  const neighbor = {...event, detail_index: event.detail_index + 1};
  assert.equal(apply.apply(neighbor, true, ordinal), neighbor);
}
console.log("Previous release pins and every current map target match the reviewed R2 packet.");
