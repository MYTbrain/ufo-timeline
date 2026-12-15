import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { gunzipSync } from "node:zlib";
import vm from "node:vm";
import { createRequire } from "node:module";
import review from "../catalog_integrity.js";
import geography from "../source_reference_index.js";
import landing from "../landing_source_review.js";
import { indexComparisons } from "../landing_site_analysis.js";

const require = createRequire(import.meta.url);
const bytes = name => readFileSync(new URL("../" + name, import.meta.url));
const decoded = (key, pin) => {
  const data = gunzipSync(bytes("catalog_" + key + ".json.gz"));
  assert.equal(createHash("sha256").update(data).digest("hex"), pin);
  return JSON.parse(data);
};
const dates = decoded("dates", review.dateDigest), accounts = decoded("accounts", review.accountDigest);
const notes = decoded("notes", review.notesDigest);
review.installDates(dates);
review.installAccounts(accounts);
review.installNotes(notes);
const packet = dates.review;
const countryRows = new Map(dates.countries.map(r => [r[0],r]));
const raw = ([event_id,source,k,detail_index,sort_date_iso,date_precision]) => Object.freeze({
  lat:countryRows.get(event_id)?.[5], lon:countryRows.get(event_id)?.[6],
  event_id,source,chunk_id:"chunk_" + String(k).padStart(6,"0"),detail_index,sort_date_iso,date_precision,
  time_display:"11:00", parsed_time_local_minutes:660, playback_sort_key:123, estimated_utc_timestamp_ms:123, same_day_match_strength:"strong"
});
const ordinal = date => Date.parse(date)/86400000;
const api = () => {
  const self = {UfoReferenceIndex:geography,postMessage() {}};
  const source = bytes("catalog_filter_worker.js").toString();
  const extra = "self.api={compactRows, readRowValuesInto, rowOverlapsDateRange, applyGeographyProjection, set:c=>{chunks=[c]}};})();";
  vm.runInNewContext(source.slice(0,source.lastIndexOf("})();")) + extra,{self,performance,URL,console});
  return self.api;
};
const indexRow = ([eventId,source,lat,lon,precision,coordinateSource,,geographyDisplayOnly]) => ({
  eventId,source,lat,lon,precision,coordinateSource,geographyDisplayOnly,mapped:true
});

test("all proposed places have a ruling, preserved precision, a guarded locator and a verified projection tuple", () => {
  const refs = new Map(geography.records.map(r=>[r[0],r]));
  assert.equal(geography.version,review.version);
  assert.equal(refs.size,4676);
  let held = 0;
  for (const r of packet.places) {
    const id = r[0], before = raw(r), decision = review.placeFor(id), ref = refs.get(id);
    assert.ok(decision.explanation);
    const date = review.dateFor(id);
    const event = review.apply(date ? {...before,sort_date_iso:date[5],date_precision:date[4]} : before);
    assert.equal(review.apply(event),event);
    if (!ref) { assert.ok(!event.has_coordinates && !decision.ref); held++; continue; }
    assert.deepEqual(ref.slice(0,6),[id,event.source,event.lat,event.lon,event.location_precision,event.coordinate_source]);
    assert.deepEqual(geography.regions[ref[6]],[decision.country,decision.region]);
    assert.equal(event.geography_display_only,ref[7]);
    assert.notEqual(event.location_precision,"exact_coords");
    assert.ok(decision.ref.authority_ids.length);
  }
  assert.equal(held,44);
  assert.equal(packet.places.filter(r=>!refs.has(r[0])).length,44);
  const rankin = review.placeFor(2513837095136115);
  assert.match(rankin.ref.label,/Rankin Inlet.*Nunavut/i);
  assert.equal(rankin.precision,"city");
  const v = raw(rankin.guard);
  assert.throws(()=>review.apply({...v,detail_index:0}),/locator/);
  assert.throws(()=>review.apply({...v,lat:1}),/unmapped/);
  assert.throws(()=>review.apply({...v,sort_date_iso:"1931-10-19"}),/reviewed day/);
  const c = packet.centers[0];
  const point = {...raw(c),has_coordinates:true,lat:c[6],lon:c[7],coordinate_source:"geocoded",location_precision:"city"};
  assert.equal(review.apply(point).location_precision,c[8]);
  assert.throws(()=>review.apply({...point,lat:0}),/centroid/);
});

test("country assignments are available for all new references while grid cells and fine coordinates stay excluded", () => {
  const w = api();
  const records = geography.records.map(indexRow);
  const chunk = w.compactRows(records);
  w.set(chunk);
  const codes = Object.fromEntries(["country","macroregion","assignmentSource","assignmentConfidence","boundaryStatus","coordinateEvidence"].map(k=>[k,["unknown"]]));
  const activate = () => w.applyGeographyProjection([], {codes:{ufoGeography:codes}}, false);
  assert.equal(activate(),0);
  for (const [i,record] of records.entries()) {
    const values = w.readRowValuesInto({},chunk,i);
    const v = review.placeFor(record.eventId);
    assert.equal(values.analysisCountry,v.country);
    assert.equal(values.geographyDisplayOnly,true);
    assert.equal(values.analysisMacroregion,v.region);
    assert.equal(values.analysisGeographyAssignmentSource,"reviewed_place_reference");
    assert.equal(values.analysisCoordinateClass,"generalized_coordinates");
    assert.equal(values.analysisGridLatIndex,null);
    assert.equal(values.analysisGridLonIndex,null);
  }
  for (const p of [{eventId:1},{lat:-70},{lon:-70},{source:"n/a"},{precision:"exact_coords"},
    {coordinateSource:"raw_latlong"},{geographyDisplayOnly:"unknown"},{mapped:false}]) {
    assert.throws(()=>w.compactRows([{...records[0],...p}]),/Unrecognized/);
  }
  const before = chunk.analysisCountryCodes;
  chunk.eventIds[1] = 23;
  assert.throws(activate,/display-only location/);
  assert.equal(chunk.analysisCountryCodes,before);
});

test("member dates stay traceable and alternatives match only listed days", () => {
  const tally = {}, w = api();
  for (const r of packet.groups) {
    const d = review.calendarFor(r[0]), note = review.noteFor(r[0]);
    assert.equal(d.grouped,true);
    assert.equal(note.group.members.length,note.merge.members);
    assert.equal(d.rule,note.group.choice);
    tally[d.action] = (tally[d.action] || 0) + 1;
    if (d.action !== "alternatives") continue;
    const v = review.apply(raw(r));
    assert.equal(v.exact_day_eligible,false);
    assert.equal(v.same_day_match_strength,"none");
    assert.ok(review.staleChronology(r[0]));
    assert.deepEqual(v.date_review.intervals,d.days.map(v=>[v,v]));
    const eligible = note.group.members.filter(m=>["GMT","standard","daylight","plain"].includes(m[3]));
    assert.deepEqual(d.days,Array.from(new Set(eligible.map(m=>m[2]))).sort());
    const windows = v.date_review.intervals.map(t=>t.map(ordinal));
    const [start,end] = [ordinal(v.date_iso),ordinal(v.end_date_iso)];
    const chunk = w.compactRows([{eventId:r[0],sortOrdinal:start,dateStartOrdinal:start,dateEndOrdinal:end,
      dateWindows:windows,datePrecision:v.date_precision,...review.workerFields(v)}]);
    const stored = w.readRowValuesInto({},chunk,0);
    assert.equal(stored.analysisYear,null);
    assert.equal(stored.occurrenceDateWithheld,true);
    assert.equal(stored.analysisTimeOfDayAvailable,false);
    for (const [a] of windows) assert.equal(w.rowOverlapsDateRange(stored,a,a),true);
    for (let i=1;i<windows.length;i++) {
      const lo=windows[i-1][0]+1, hi=windows[i][0]-1;
      if (lo<=hi) assert.equal(w.rowOverlapsDateRange(stored,lo,hi),false);
    }
  }
  assert.deepEqual(tally,{identity:302,unknown:43,retain:314,alternatives:1455,"":648});
  const mixed = review.calendarFor(1983703296560020);
  assert.equal(mixed.action,"identity");
  const held = review.apply(raw(mixed.guard));
  assert.equal(held.sort_date_iso,null);
  assert.equal(held.date_iso,null);
  assert.equal(held.date_review,null);
  assert.equal(review.disputed(held.event_id),true);
  assert.deepEqual(review.calendarFor(13512799801835).days,["1954-03-13","1959-03-13"]);
  const bad = structuredClone(dates);
  bad.review.groups.find(r=>r[7]==="alternatives")[8][0]="1900-02-29";
  assert.throws(()=>review.installDates(bad),/day candidates/);
  assert.equal(review.calendarFor(1983703296560020),mixed);
});

test("clock review protects the prior Vegas ruling, corrects date order and keeps genuine periods continuous", () => {
  for (const [id,day] of [[2599300055177483,"2019-12-03"],[2984417931600991,"2012-05-05"],[2418493782558048,"2021-08-13"]]) {
    const d = review.calendarFor(id), prior = raw(d.guard), now = review.apply(prior);
    assert.equal(prior.sort_date_iso,d.original);
    assert.equal(now.sort_date_iso,day);
    assert.equal(now.sort_ordinal,ordinal(day));
    assert.equal(now.time_display,"");
    assert.equal(now.parsed_time_local_minutes,null);
    assert.equal(now.playback_sort_key,null);
    assert.equal(now.estimated_utc_timestamp_ms,null);
    assert.equal(review.workerFields(now).occurrenceDayMoved,true);
  }
  const prior = review.calendarFor(2605153994154641);
  assert.equal(prior.action,"preserve");
  assert.equal(review.apply(raw(prior.guard)).sort_date_iso,"2018-04-30");
  const period = review.apply(raw(review.calendarFor(744080179435003).guard));
  assert.equal(period.date_precision,"range");
  assert.deepEqual(period.date_review.intervals,[["2023-01-10","2023-02-14"]]);
  assert.equal(packet.chronology.filter(r=>r[4].startsWith("0000-")).length,58);
  for (const r of packet.chronology) {
    const center = review.centerFor(r[0]);
    const event = review.apply(center ? {...raw(r),lat:center.lat,lon:center.lon,has_coordinates:true,
      coordinate_source:"geocoded",location_precision:"city"} : raw(r));
    if (center) {
      assert.equal(event.location_precision,center.precision);
      assert.equal(review.workerFields(event).indexedAreaCenter,true);
    }
    assert.ok(!event.sort_date_iso?.startsWith("0000-"));
    if (r[7]==="hold") assert.ok(!event.sort_date_iso && !event.date_iso && !event.playback_sort_key);
  }
});

test("account comparison respects singletons, location preference, and identical coordinate ties", () => {
  const favored = notes.decisions.pairs.filter(row=>row[2]==="copy_place");
  assert.equal(favored.length,190);
  assert.equal(notes.decisions.pairs.filter(p=>p[7]).length,93);
  assert.equal(accounts.pairs.filter(p=>p[2]&1).length,7696);
  for (const [i,j] of favored) {
    const a={event_id:i}, b={event_id:j};
    assert.equal(review.disputed(i) && review.disputed(j),true);
    assert.deepEqual(review.select([b,a],true).kept,[b]);
    assert.deepEqual(review.select([a,b],true,e=>e===a).kept,[a]);
    assert.deepEqual(review.select([a],true).kept,[a]);
    assert.deepEqual(review.select([a,b],false).kept,[a,b]);
  }
  const unchanged=review.link(227615023395642);
  assert.equal(review.preferred(unchanged),unchanged[0]);
});

test("new reference separations distinguish confirmed copies from unconfirmed pointers", () => {
  const ctx={UfoCatalogIntegrity:review,Intl};
  vm.runInNewContext(bytes("integrity_view.js").toString(),ctx);
  const view=ctx.UfoIntegrityView;
  const marked = (i,j) => review.placeFor(i)?.ref || review.placeFor(j)?.ref;
  const known=accounts.pairs.filter(([i,j,,x,y,gap])=>gap>=100 && marked(i,j));
  assert.equal(known.length,376);
  assert.equal(notes.decisions.pointerGaps.length,187);
  assert.equal(notes.decisions.pointerGaps.filter(([i,j])=>review.disputed(i)&&review.disputed(j)).length,142);
  assert.equal(notes.decisions.pointerGaps.filter(([i,j])=>review.centerFor(i)||review.centerFor(j)).length,34);
  for (const [i,j,km] of notes.decisions.pointerGaps) {
    assert.ok(!marked(i,j) && !review.strong(review.link(i)));
    assert.equal(review.select([{event_id:i},{event_id:j}],true).kept.length,2);
    for (const id of [i,j]) {
      if (review.comparisonFor(id).verified) assert.equal(review.disputed(id),true);
      const e={event_id:id};
      assert.equal(review.describe(e).locationGapKm,km);
      if (review.centerFor(i) || review.centerFor(j)) {
        assert.match(view.csvRow(e,false),/unconfirmed_reference_gap/);
        assert.match(view.evidence(e,()=>null,()=>""),/distance between the actual observation sites is unknown/);
      } else {
        assert.ok(!view.csvRow(e,false).includes("unconfirmed_reference_gap"));
        assert.match(view.evidence(e,()=>null,()=>""),/catalog markers are about/);
      }
    }
  }
  for (const [i,j] of known) {
    assert.equal(review.select([{event_id:i},{event_id:j}],true).kept.length,1);
    assert.match(view.csvRow({event_id:i},false),/linked_reference_gap/);
  }
  const evidence = id => view.evidence({event_id:id},()=>null,()=>"");
  assert.match(evidence(2418493782558048),/despite different source dates/);
  assert.match(evidence(2877488105523664),/imported date fields differ/);
  assert.equal(review.comparisonFor(2877488105523664).precision,"unknown");
});

test("comparison readings preserve source fields, reject misaligned text and escape all fragments", () => {
  const ctx={UfoCatalogIntegrity:review,Intl};
  vm.runInNewContext(bytes("integrity_view.js").toString(),ctx);
  const view=ctx.UfoIntegrityView;
  const fake = "<b>source</b>" + "a".repeat(10);
  const [id,row,,,,,,primary,patch]=notes.decisions.readings.find(r=>r[8]?.length===1 && r[8][0][1]>=fake.length);
  const [[field,start,length,glyph]]=patch;
  assert.ok(primary);
  const key=field ? "Long Description" : "Short Description";
  const literal="a".repeat(start-fake.length)+fake+"\uFFFD".repeat(length)+"tail";
  const event={event_id:id,source:"mufon",source_row_number:row,raw_source_row:{[key]:literal},location_raw:"<unknown>"};
  const detail=e=>view.evidence(e,()=>null,()=>"");
  const html=detail(event);
  assert.ok(html.includes("<mark>"+glyph+"</mark>"));
  assert.equal(event.raw_source_row[key],literal);
  assert.ok(!html.includes("<b>source</b>") && html.includes("&lt;b&gt;source"));
  assert.ok(!detail({...event,source_row_number:row+1}).includes("<mark>"));
  assert.ok(!detail({...event,raw_source_row:{[key]:"xx"+literal}}).includes("<mark>"));
  const data=notes.decisions.readings;
  assert.equal(data.reduce((n,r)=>n+r[3],0),81244);
  assert.equal(data.reduce((n,r)=>n+r[5],0),10547);
  assert.equal(data.filter(r=>r[5]).length,799);
  assert.equal(data.reduce((n,r)=>n+(r[8]?.length||0),0),2442);
  const v=review.apply(raw(review.calendarFor(13512799801835).guard));
  assert.match(view.csvRow({...v,location_raw:"=test"},false),/"'=test"/);
  assert.match(view.csvRow(v,false),/1954-03-13\/1954-03-13\|1959-03-13\/1959-03-13/);
});

test("all 304 landing pointers resolve to 210 unique comparisons without transferring evidence", () => {
  const load=name=>require("../landing_site_"+name+".js");
  const {records,phillipsRecords}=load("review_audit");
  const input=load("phillips_catalog").rows.map(r=>({...r,audit:phillipsRecords[r.id]}));
  const more=["other_catalog","australian_catalog"].flatMap(name=>load(name).rows.map(r=>({...r,audit:records[r.id]})));
  const all=["cases","expanded_cases","phillips_early_cases","phillips_late_cases","direct_reviewed_cases",
    "australian_reviewed_cases","historical_reviewed_cases","ufocat_reviewed_cases"].flatMap(load);
  const initial=JSON.stringify([input,more]);
  const index=indexComparisons(landing,input,more,all);
  assert.equal(JSON.stringify([input,more]),initial);
  assert.equal(more.reduce((n,r)=>n+(r.audit?.possibleMatches?.length||0),0),304);
  assert.equal(index.pairs.length,210);
  assert.equal(index.records.size,372);
  assert.equal(index.book.filter(row=>row.page).length,698);
  assert.equal(index.book.filter(row=>row.scanReview==="scan_checked").length,40);
  assert.equal(index.book.filter(row=>row.scanReview==="ocr_heading").length,65);
  assert.equal(index.pairs.filter(p=>p.kind==="case_lead" && p.caseId).length,12);
  assert.equal(index.pairs.filter(p=>p.kind==="dossier").length,21);
  for (const row of index.other) assert.equal(row.audit,records[row.id]);
  assert.throws(()=>indexComparisons({...landing,pairs:landing.pairs.slice(1)},input,more,all),/Incomplete/);
});

test("country counts survive display-only markers without either grid fallback", () => {
  const stats = require("../analysis_stats.js");
  const reference = {source:"ufocat",eventId:1,mapped:true,lat:48.86,lon:2.35,analysisCountry:"France",
    analysisGeographyAssignmentSource:"reviewed_place_reference",precision:"city",datePrecision:"exact_day",
    sortOrdinal:5440,geographyDisplayOnly:true};
  const run = rows => stats.computeAnalysis({rows,selectedDomains:["geography"]}).geography;
  const first = run([reference]);
  assert.equal(first.cells[0].country,"France");
  assert.equal(first.cells[0].count,1);
  assert.equal(first.equalAreaSensitivity.length,0);
  assert.equal(first.equalAreaMap.definition.displayReferencesExcluded,1);
  assert.equal(first.equalAreaMap.cells.reduce((n,r)=>n+r.count,0),0);
  const second = run([reference,{...reference,eventId:2,geographyDisplayOnly:false}]);
  assert.equal(second.cells[0].count,2);
  assert.equal(second.equalAreaSensitivity.length,1);
  assert.equal(second.equalAreaMap.cells.reduce((n,r)=>n+r.count,0),1);
});

test("verified republications stay traceable to both source rows and respect active filters", () => {
  const ctx={UfoCatalogIntegrity:review,Intl};
  vm.runInNewContext(bytes("integrity_view.js").toString(),ctx);
  const view=ctx.UfoIntegrityView;
  const matched=accounts.pairs.filter(p=>review.transcriptFor(p[0]));
  assert.equal(matched.length,24809);
  assert.equal(accounts.pairs.filter(p=>p[6]).length,38391);
  assert.equal(matched.filter(p=>review.transcriptFor(p[0]).separator>0).length,9982);
  assert.equal(matched.filter(p=>review.transcriptFor(p[0]).otherNumber).length,6);
  for (const [i,j] of matched) {
    const t=review.transcriptFor(i);
    assert.equal(t,review.transcriptFor(j));
    assert.ok(t.sourceRow>=2 && t.copyRow>=2 && t.distinct>=25 && t.characters>=180);
    assert.equal(review.sameAccount(i,j),true);
  }
  const i=2200549666963266, j=2513837095136115, a={event_id:i}, b={event_id:j};
  assert.deepEqual(review.select([a,b],true),{kept:[b],omitted:[a]});
  assert.deepEqual(review.select([a],true).kept,[a]);
  assert.deepEqual(review.select([b,a],true,e=>e===a).kept,[a]);
  assert.deepEqual(review.select([a,b],false).kept,[a,b]);
  assert.equal(review.transcriptFor(j).separator,134);
  assert.match(view.evidence(b,()=>null,()=>""),/row 129380 and UPDB row 185611.*654 characters, 77 distinct words/);
  assert.match(view.csvRow(b,true),/"129380","185611","654","77","134","shape"/);
  for (const [first,second] of accounts.relatedNumbers) {
    const [x,y]=[first,second].map(n=>accounts.pairs.find(p=>p[6] && p[3]===n)[0]);
    assert.equal(review.transcriptFor(y).otherNumber,first);
    assert.equal(review.transcriptFor(x).otherNumber,second);
    assert.equal(review.sameAccount(x,y),false);
    assert.equal(review.select([{event_id:x},{event_id:y}],true).kept.length,2);
    assert.match(view.evidence({event_id:y},()=>null,()=>""),/Different report numbers still count separately/);
  }
  const corrupt={...accounts,transcripts:[...accounts.transcripts]};
  corrupt.transcripts[0]=[...corrupt.transcripts[0]];
  corrupt.transcripts[0][5]=151;
  assert.throws(()=>review.installAccounts(corrupt),/NUFORC evidence/);
  assert.equal(review.transcriptFor(j).separator,134);
});

test("an unsupported first of the month never becomes an exact Wisconsin occurrence", () => {
  const entries=[1223812732477553,2632446399501747].map(id=>review.apply(raw(review.calendarFor(id).guard)));
  for (const e of entries) {
    assert.equal(e.date_precision,"month");
    assert.equal(review.label(e),"1987-08 (month only)");
    assert.deepEqual(e.date_review.intervals,[["1987-08-01","1987-08-31"]]);
    assert.equal(e.exact_day_eligible,false);
    assert.equal(e.parsed_time_local_minutes,null);
    assert.equal(review.describe(e).pointer,"linked");
    assert.ok(review.disputed(e.event_id) && review.workerFields(e).nonExactOccurrence);
  }
  assert.deepEqual(entries.map(e=>review.describe(e).sourceDay),["1987-08-01","1987-06-01"]);
  assert.equal(review.select(entries,true).kept.length,1);
});

test("indexed area centers retain their index slots but do not enter analysis grids", () => {
  const w=api();
  const records=packet.centers.map(r=>{
    const e=review.apply({...raw(r),has_coordinates:true,lat:r[6],lon:r[7],coordinate_source:"geocoded",location_precision:"city"});
    assert.ok(review.disputed(e.event_id) && review.workerFields(e).indexedAreaCenter);
    return {eventId:e.event_id,source:e.source,lat:e.lat,lon:e.lon,precision:e.location_precision,
      mapped:true,coordinateSource:e.coordinate_source,...review.workerFields(e)};
  });
  assert.equal(records.length,4727);
  const chunk=w.compactRows(records);
  assert.equal(chunk.displayOnlyGeography?.size||0,0);
  for (const i of records.keys()) {
    const v=w.readRowValuesInto({},chunk,i);
    assert.ok(v.geographyDisplayOnly && v.locationDisputed);
    assert.equal(v.analysisGridLatIndex,null);
    assert.equal(v.analysisGridLonIndex,null);
  }
});
