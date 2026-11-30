import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import {createRequire} from "node:module";
const require = createRequire(import.meta.url);
const review = require("../mufon_date_review.js");
const app = fs.readFileSync(new URL("../app.js", import.meta.url), "utf8");
const fixtures = JSON.parse(fs.readFileSync(new URL("../docs/qa/mufon-date-review-20261019/fixtures.json", import.meta.url), "utf8"));
function actual(name) {
  const start = app.indexOf("  function " + name + "(");
  const match = /\n  (?:async )?function |\n  const /g;
  match.lastIndex = start + 10;
  const next = match.exec(app);
  assert.ok(start >= 0 && next && next.index > start, name);
  return app.slice(start, next.index);
}
const byId = new Map(), panel = {innerHTML:""}, title = {textContent:""};
const context = vm.createContext({console, MUFON_DATE_REVIEW:review, ENCOUNTERS:null, UFOCAT_REFERENCES:null,
  NUFORC_DATE_REVIEW:require("../nuforc_date_review.js"),
  runtime:{catalogSummaryMemory:{fallbackPlaybackKeysReleased:0,compactPlaybackKeys:0,unusedPropertiesReleased:0,prunedEvents:0}},
  activeCatalogUsesCanonicalWebArtifacts:()=>true, canonicalPlaybackSortKeyIsDefaultFallback:()=>false,
  DEFAULT_CANONICAL_PLAYBACK_SORT_KEY:[3,null,null,3,0],internCanonicalSummaryString:v=>v,
  applyLocationLabelOverlay:e=>e,getVisualTypeGroup:()=>"UFO/UAP sighting",eventLegendKeyForMode:()=>"light",
  getCatalogEventById:id=>byId.get(id),
  els:{detailPanel:panel,detailStageTitle:title}, displayLocationForEvent:e=>e.location_raw,
  escapeHtml:v=>String(v??"").replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll('"',"&quot;"),
  locationPrecisionDisplayLabel:v=>v,formatList:()=>"",renderLinkList:()=>""});
for (const name of ["parseIsoParts","daysFromCivil","isoToOrdinal","finiteChronologyNumber",
  "applyOccurrenceDateReview","eventDateLabel","compactCanonicalSummaryEventForRuntime","hydrateCatalogEvent",
  "sortDateIsoFromPackedKey","sortTimeMsFromPackedValue","projectPackedPointRowToEvent","augmentPackedMapEventDisplayFields",
  "nullableCatalogNumber","serializeCatalogFacetWorkerRow","decodePackedTraceEventIndexRowForRender",
  "locationReferenceForEvent","eventHasAreaReference","eventMatchesTimeRange","renderDetail"]) {
  vm.runInContext(actual(name),context,{filename:"actual-app:"+name});
}
const serialized=[];
for (const fixture of fixtures) {
  const original=JSON.stringify(fixture), hydrated=context.hydrateCatalogEvent(fixture.summary);
  byId.set(fixture.event_id,hydrated);
  assert.equal(hydrated.sort_ordinal,null);
  assert.equal(hydrated.date_precision,"unknown");
  assert.equal(hydrated.date_review.status,"unverified_source_date","Compaction retains the review flag");
  assert.equal(context.eventDateLabel(hydrated),"Date unverified");
  const workerRow=context.serializeCatalogFacetWorkerRow(hydrated);
  assert.equal(workerRow.sortOrdinal,null); assert.equal(workerRow.datePrecision,"unknown");
  assert.equal(workerRow.occurrenceDateWithheld,true);
  serialized.push(workerRow);
  const packed=context.projectPackedPointRowToEvent({event_id:fixture.event_id,lat:fixture.summary.lat,lon:fixture.summary.lon,
    source_id:"mufon",sort_date_key:18900401,sort_time_ms:0,date_precision_id:"exact_day",chunk_id:fixture.chunk_id,detail_index:fixture.detail_index});
  assert.equal(packed.sort_date_iso,null); assert.equal(packed.sort_date_key,null); assert.equal(packed.sort_time_ms,null);
  assert.equal(context.eventDateLabel(packed),"Date unverified");
  const rebuiltPacked={event_id:fixture.event_id,source:"mufon",sort_date_iso:null,date_precision:"unknown",chunk_id:"chunk_000999",detail_index:9};
  context.augmentPackedMapEventDisplayFields(rebuiltPacked,hydrated);
  assert.equal(context.eventDateLabel(rebuiltPacked),"Date unverified","Future packed points inherit reviewed labels from the canonical summary");
  context.decodePackedTraceField=(_metadata,_view,field)=>field==="event_id"?fixture.event_id:0;
  assert.equal(context.decodePackedTraceEventIndexRowForRender({metadata:{},view:{}},0),null,
    "The old packed trace index cannot resurrect a withheld date, including All Time with undated reports visible");
  const detail=context.applyOccurrenceDateReview(fixture.detail);
  context.renderDetail(detail);
  assert.match(title.textContent,/^Date unverified \|/);
  assert.match(panel.innerHTML,/<h4>Occurrence date unverified<\/h4>/);
  assert.match(panel.innerHTML,/Imported Date \(unverified\)/);
  assert.match(panel.innerHTML,/Date Submitted/);
  assert.ok(panel.innerHTML.includes(fixture.detail.reported_date_raw));
  assert.match(panel.innerHTML,/1890-04-01/,"Original source date remains inspectable");
  assert.doesNotMatch(panel.innerHTML,/<h3 class="detail-title">1890-04-01/);
  assert.equal(JSON.stringify(fixture),original,"No layer rewrites original records");
}
// Exercise the real core Analysis/facet worker using the actual corrected app serializer.
const messages=[], self={postMessage:message=>messages.push(message)};
const workerContext=vm.createContext({self,console});
vm.runInContext(fs.readFileSync("analysis_stats.js","utf8"),workerContext);
vm.runInContext(fs.readFileSync("catalog_filter_worker.js","utf8"),workerContext);
const ordinal=context.isoToOrdinal("1890-04-01");
function send(message){messages.length=0;self.onmessage({data:message});assert.equal(messages.length,1);assert.notEqual(messages[0].type,"catalogFacetWorkerError",messages[0].error);return messages[0];}
send({type:"addCatalogFacetRows",rows:[...serialized,{eventId:1,source:"mufon",type:"Light",craftType:"light",datePrecision:"exact_day",sortOrdinal:ordinal,mapped:false}]});
const filters={sourceMode:"all",typeMode:"all",precisionMode:"all",hideLowPrecision:false,hideNonExactDates:false};
const query={filters,baselineMode:"full_catalog",selectedDomains:["overview","time","craft"],quickMode:true};
const windowed=send({...query,type:"computeAnalysis",requestId:"1890-window",timeRangeMode:"window",timeRangeStartOrdinal:ordinal,timeRangeEndOrdinal:ordinal}).result;
assert.equal(windowed.summary.activeCount,1,"Only the unrelated, valid historical control belongs in the 1890 window");
const all=send({...query,type:"computeAnalysis",requestId:"all",timeRangeMode:"all"}).result;
assert.equal(all.summary.activeCount,6,"Undated reports remain available in All Time");
const scottsdale = JSON.parse(fs.readFileSync(new URL("../docs/qa/assigned-occurrence-dates/production.json", import.meta.url))).records;
const rangeRows = [];
for (const {summary, detail_excerpt: detail} of scottsdale) {
  const hydrated = context.hydrateCatalogEvent(summary);
  byId.set(hydrated.event_id, hydrated);
  assert.equal(context.eventDateLabel(hydrated), "1990–1991 (approximate)");
  assert.equal(hydrated.date_precision, "range");
  assert.equal(hydrated.exact_day_eligible, false);
  const workerRow = context.serializeCatalogFacetWorkerRow(hydrated);
  assert.equal(workerRow.dateStartOrdinal, context.isoToOrdinal("1990-01-01"));
  assert.equal(workerRow.dateEndOrdinal, context.isoToOrdinal("1991-12-31"));
  assert.equal(workerRow.occurrenceDateWithheld, true);
  rangeRows.push(workerRow);
  const packed = context.projectPackedPointRowToEvent({event_id:summary.event_id, source_id:summary.source,
    sort_date_key:19900630, date_precision_id:"exact_day", chunk_id:summary.chunk_id, detail_index:summary.detail_index});
  assert.equal(packed.sort_ordinal, hydrated.sort_ordinal);
  assert.equal(context.eventDateLabel(packed), context.eventDateLabel(hydrated));
  for (const [date, matches] of [["1989-12-31",false], ["1991-06-30",true], ["1992-01-01",false]]) {
    context.state = {timeRangeMode:"window", timeRangeStartOrdinal:context.isoToOrdinal(date), timeRangeEndOrdinal:context.isoToOrdinal(date)};
    assert.equal(context.eventMatchesTimeRange(hydrated), matches);
  }
  context.decodePackedTraceField = () => summary.event_id;
  assert.equal(context.decodePackedTraceEventIndexRowForRender({metadata:{}, view:{}}, 0), null);
  const corrected = context.applyOccurrenceDateReview(detail);
  context.renderDetail(corrected);
  assert.match(title.textContent, /^1990–1991 \(approximate\)/);
  assert.match(panel.innerHTML, /Original catalog date/);
  assert.ok(panel.innerHTML.includes("https://nuforc.org/sighting/?id=49840"));
  assert.equal(corrected.raw_event_block, detail.raw_event_block);
  assert.equal(context.applyOccurrenceDateReview(corrected), corrected);
  for (const changes of [{source:"other"}, {sort_date_iso:"1991-06-30"}, {date_precision:"year"},
                          {source_provenance:[]}, {detail_index:detail.detail_index+1}]) {
    const changed = {...detail, ...changes};
    assert.equal(context.applyOccurrenceDateReview(changed), changed);
  }
}
send({type:"addCatalogFacetRows", rows:rangeRows});
const in1991 = {...query, type:"computeAnalysis", requestId:"1991", timeRangeMode:"window",
  timeRangeStartOrdinal:context.isoToOrdinal("1991-01-01"), timeRangeEndOrdinal:context.isoToOrdinal("1991-12-31")};
assert.equal(send(in1991).result.summary.activeCount, 2);
assert.equal(send({...in1991, filters:{...filters, hideNonExactDates:true}}).result.summary.activeCount, 0);
// Disjoint spring alternatives must exclude the intervening winter in both engines.
const packet = require("../occurrence_date_review_data.js");
const [springId, springTarget] = Object.entries(packet.targets).find(([, target]) => target.key === "n18040");
const projected = context.hydrateCatalogEvent({...springTarget, event_id: Number(springId), type: "Light"});
const springRow = context.serializeCatalogFacetWorkerRow(projected);
send({type:"resetCatalogFacetRows"});
send({type:"addCatalogFacetRows", rows:[springRow]});
for (const [day, expected] of [["1992-04-01",true], ["1992-12-01",false], ["1993-04-01",true]]) {
  const t = context.isoToOrdinal(day);
  context.state.timeRangeStartOrdinal = context.state.timeRangeEndOrdinal = t;
  assert.equal(context.eventMatchesTimeRange(projected), expected, day);
  const result = send({...in1991, requestId:day, timeRangeStartOrdinal:t, timeRangeEndOrdinal:t});
  assert.equal(result.result.summary.activeCount, Number(expected), day);
}
const html=fs.readFileSync("index.html","utf8");
assert.ok(html.indexOf('src="./mufon_date_review.js?')<html.indexOf('src="./app.js?'));
assert.match(app,/applyOccurrenceDateReview\(applyLocationLabelOverlay\(applyMappingRecoveryDetailOverlay\(applyAnalysisRepairDetailOverlay/);
assert.match(app,/applyOccurrenceDateReview\(applyLocationLabelOverlay\(event, \{ detail: true \}\)\)/);
console.log("Actual map/summary/detail/trace and core Analysis paths withhold all five unsupported dates, preserve raw/submission fields and retain valid historical records.");
