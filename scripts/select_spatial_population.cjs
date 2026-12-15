// Apply the production decisions to every packed point before selecting
// qualified craft and formation records. Count source-coordinate reuse first.
"use strict";
const fs = require("node:fs"), path = require("node:path"), crypto = require("node:crypto");
const z = require("node:zlib"), assert = require("node:assert/strict");
const root = path.join(__dirname, "..");
const [packed, file, baseline] = process.argv.slice(2);
const review = require("../catalog_integrity.js"), nuforc = require("../nuforc_date_review.js");
const mufon = require("../mufon_date_review.js");
const sha = data => crypto.createHash("sha256").update(data).digest("hex");
function read(name, digest) {
  const data = fs.readFileSync(name);
  const decoded = name.endsWith(".gz") ? z.gunzipSync(data) : data;
  assert.equal(sha(decoded), digest, name);
  return name.endsWith(".bin") ? decoded : JSON.parse(decoded);
}
review.installDates(read(path.join(root, "catalog_dates.json.gz"), review.dateDigest));
review.installAccounts(read(path.join(root, "catalog_accounts.json.gz"), review.accountDigest));
const meta = read(path.join(packed, "points_meta.json"), "38343583ed7496a90febd337933ca0926b956b0a3bf5d72290d1c6e461304bee");
const b = read(path.join(packed, "points.bin"), "ffbda7fe43eeee68a1db5662d0c672454372344023486da5f6c1b0a648e5a927");
const get = (i, offset, table) => meta.lookup_tables[table][b.readUInt32LE(i + offset)];
const recognized = new Set(["chevron_boomerang", "cigar_cylinder", "cone", "diamond", "disc_saucer",
  "dumbbell_barbell", "oval_egg", "rectangle_box", "sphere_orb", "teardrop", "triangle"]);
const places = new Map(read(path.join(baseline, "data/location_label_overlay.json.gz"),
  "8fe5b0f288c22eb6c6d09d27e8c144561a6e336ca12a4ee1d7ecfd359082e3c7").reviewed);
const raw = i => get(i, 76, "coordinate_sources") === "raw_latlong" &&
  (places.get(Number(b.readBigUInt64LE(i)))?.location_precision || get(i, 72, "location_precisions")) === "exact_coords";
const key = i => b.readDoubleLE(i + 8).toFixed(6) + "," + b.readDoubleLE(i + 16).toFixed(6);
const piles = new Map();
const selection = { version: review.version, rule: "all_source_coordinates_6dp_lt10_v1",
  packedSha256: sha(b), dateSha256: review.dateDigest, accountSha256: review.accountDigest };
for (let i = 0; i < b.length; i += 88) {
  if (raw(i)) piles.set(key(i), (piles.get(key(i)) || 0) + 1);
}
const run = configuration => {
  const rows = [], excluded = {}, excludedPiles = new Set();
  const gates = [], count = x => excluded[x] = (excluded[x] || 0) + 1;
  let moved = 0;
  for (let i = 0; i < b.length; i += 88) {
    const craft = get(i, 52, "craft_types");
    if (configuration && craft !== "formation") { count("not_formation_configuration"); continue; }
    if (!raw(i)) { count("not_source_provided_coordinate"); continue; }
    const id = Number(b.readBigUInt64LE(i));
    const dateKey = b.readInt32LE(i + 24), date = String(dateKey).padStart(8, "0");
    const iso = dateKey ? date.slice(0, 4) + "-" + date.slice(4, 6) + "-" + date.slice(6) : null;
    const event = review.apply(mufon.applyPacked(nuforc.apply({
      event_id: id, lat: b.readDoubleLE(i + 8), lon: b.readDoubleLE(i + 16),
      chunk_id: get(i, 80, "chunk_ids"), detail_index: b.readInt32LE(i + 84),
      source: get(i, 36, "sources"), date_precision: get(i, 68, "date_precisions"),
      sort_date_iso: iso, same_day_match_strength: get(i, 64, "same_day_match_strengths"),
    }, true, s => Date.parse(s) / 86400000)));
    if (event.date_precision !== "exact_day" || !event.sort_date_iso || event.occurrence_warning) {
      count("date_not_exact_day"); continue;
    }
    if (!["high", "medium"].includes(get(i, 56, "craft_type_confidences"))) { count("craft_confidence_below_medium"); continue; }
    if (!["medium", "strong"].includes(event.same_day_match_strength)) { count("same_day_suitability_below_medium"); continue; }
    if (!configuration && !recognized.has(craft)) { count("craft_class_not_recognized"); continue; }
    if (review.disputed(id)) { count("location_review"); continue; }
    const position = key(i), pile = piles.get(position);
    if (pile >= 10) { count("coordinate_pile"); excludedPiles.add(position); continue; }
    const ordinal = Date.parse(event.sort_date_iso) / 86400000 + 719163;
    assert(Number.isInteger(ordinal) && ordinal >= 1);
    if (event.sort_date_iso !== iso) moved++;
    rows.push([id, pile, ordinal]);
  }
  let passed = b.length / 88;
  for (const k of [...(configuration ? ["not_formation_configuration"] : []),
    "not_source_provided_coordinate", "date_not_exact_day", "craft_confidence_below_medium", "same_day_suitability_below_medium",
    ...(configuration ? [] : ["craft_class_not_recognized"]), "location_review", "coordinate_pile"]) {
    const n = excluded[k] || 0;
    gates.push([k, passed, passed - n]); passed -= n;
  }
  assert.equal(passed, rows.length);
  return { rows: rows.sort((a, b) => a[0] - b[0]), gates, excludedPiles: excludedPiles.size, moved };
};
selection.craft = run(false);
selection.formation = run(true);
console.log(selection.craft.gates, selection.formation.gates, selection.craft.moved, selection.formation.moved);
if (fs.existsSync(file)) {
  const stat = fs.lstatSync(file);
  assert.ok(stat.isFile() && stat.nlink === 1, "Use a private output file");
}
fs.writeFileSync(file, JSON.stringify(selection) + "\n");
