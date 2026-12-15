import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { gunzipSync } from "node:zlib";
import { createHash } from "node:crypto";
import review from "../catalog_integrity.js";
import stats from "../analysis_stats.js";
import overview from "../analysis_overview_model.js";
import spatial from "../analysis_spatial.js";
import reference from "../source_reference_index.js";

const bytes = f => fs.readFileSync(new URL("../"+f,import.meta.url));
const packet = (name, digest) => {
  const value = gunzipSync(bytes("catalog_"+name+".json.gz"));
  assert.equal(createHash("sha256").update(value).digest("hex"),digest);
  return JSON.parse(value);
};
const dates = packet("dates",review.dateDigest);
const accounts = packet("accounts",review.accountDigest);
const notes = packet("notes",review.notesDigest);
review.installDates(dates);
review.installAccounts(accounts);
review.installNotes(notes);
const context = { UfoCatalogIntegrity: review, Intl };
vm.runInNewContext(bytes("integrity_view.js").toString(),context);
const view = context.UfoIntegrityView;
const asImported = ([event_id,source,chunk,detail_index,sort_date_iso,date_precision]) => {
  const c = review.centerFor(event_id);
  return Object.freeze({
    event_id,source,chunk_id:"chunk_"+String(chunk).padStart(6,"0"),detail_index,
    date_precision,sort_date_iso:sort_date_iso || null, time_raw:"21:31",time_display:"21:31",
    ...(c ? {lat:c.lat,lon:c.lon,has_coordinates:true,coordinate_source:"geocoded",location_precision:"city"} : {}),
    sort_time_ms:1234,playback_sort_key:45678,estimated_utc_timestamp_ms:999,parsed_time_local_minutes:1291,
  });
};
const event = id => review.apply(asImported(review.calendarFor(id).guard));

test("each of the 50,286 references is checked once, and unequal groups remain visible", () => {
  const seen = new Set(), totals = {linked:0,shared:0,open:0,matched:0,numbers:0,multi:0,mufon:0,nuforc:0};
  for (const [i] of accounts.checks) {
    const p = review.link(i), j = p[1], v = review.comparisonFor(i);
    assert.equal(v,review.comparisonFor(j));
    assert.ok(!seen.has(i) && !seen.has(j));
    seen.add(i); seen.add(j);
    totals.matched += v.verified;
    totals.numbers += v.shared;
    const direct = {event_id:i}, copy = {event_id:j};
    if (review.strong(p)) {
      assert.equal(v.left,v.right);
      assert.equal(v.left,v.verified);
      assert.equal(v.hold,"");
      assert.equal(v.native,p[3]);
      assert.equal(v.archive,p[6]);
      totals.linked++;
      if (v.shared > 1) totals.multi++;
      totals[p[6] ? "nuforc" : "mufon"]++;
      for (const a of [direct,copy]) {
        assert.deepEqual(review.select([a],true).kept,[a]);
        assert.deepEqual(review.select([direct,copy],true,e=>e===a).kept,[a]);
      }
    } else {
      totals[v.verified ? "shared" : "open"]++;
      assert.ok(v.hold);
      assert.equal(review.sameAccount(i,j),false);
      assert.equal(review.select([direct,copy],true).kept.length,2);
    }
  }
  assert.equal(seen.size,100572);
  assert.deepEqual(totals,{linked:48297,shared:1546,open:443,matched:51586,numbers:52038,multi:1417,mufon:34755,nuforc:13542});
  assert.equal(accounts.pairs.length,111550);
  assert.equal(accounts.pointers.length,1989);
  assert.deepEqual(review.select([{event_id:571038534722175},{event_id:954216315449009}],true).omitted,[]);
});

test("a damaged comparison or a changed calendar cannot silently join two entries", () => {
  const k = accounts.checks.findIndex(r=>!r[2] && r[5]>1);
  const corrupt = {...accounts,checks:accounts.checks.slice()};
  corrupt.checks[k] = [...corrupt.checks[k]];
  corrupt.checks[k][6]--;
  assert.throws(()=>review.installAccounts(corrupt),/source comparison/);
  assert.equal(review.accountsLoaded,true);
  const id = 1042997429711029;
  assert.throws(()=>review.workerFields({...event(id),date_precision:"exact_day"}),/account/);
  assert.throws(()=>review.apply({...asImported(review.calendarFor(id).guard),sort_date_iso:"1977-12-02"}),/reviewed day/);
  const broken = structuredClone(dates);
  const year = broken.review.copies.find(c=>c[7]==="year");
  year[8][1]=year[8][1].slice(0,4)+"-12-30";
  assert.throws(()=>review.installDates(broken),/year bounds/);
  assert.equal(event(id).date_precision,"month");
});

test("a filing date cannot become an observation, and month and year bounds retain their sort points", () => {
  const month = event(1042997429711029), year = event(2359682337665976);
  assert.deepEqual([month.date_precision,month.date_iso,month.sort_date_iso,month.end_date_iso],
    ["month","1977-12-01","1977-12-16","1977-12-31"]);
  assert.deepEqual([year.date_precision,year.date_iso,year.sort_date_iso,year.end_date_iso],
    ["year","1985-01-01","1985-07-02","1985-12-31"]);
  const blank = event(2974612921407651);
  assert.equal(blank.sort_date_iso,null);
  assert.equal(blank.date_precision,"unknown");
  assert.equal(review.describe(blank).sourceDay,"2011-02-18");
  assert.equal(review.comparisonFor(blank.event_id).precision,"unknown");
  const monthGap = event(897008293054219);
  assert.deepEqual(monthGap.date_review.intervals,[["2019-10-21","2019-10-21"],["2019-11-21","2019-11-21"]]);
  for (const e of [month,year,blank,monthGap]) {
    assert.equal(e.exact_day_eligible,false);
    assert.equal(e.time_raw,"21:31");
    assert.equal(e.time_display,"");
    assert.equal(e.playback_sort_key,null);
    assert.equal(review.workerFields(e).nonExactOccurrence,true);
    assert.equal(review.workerFields(e).occurrenceDateWithheld,true);
    assert.equal(review.apply(e),e);
  }
  const clock = event(2064014802532794);
  assert.equal(clock.date_precision,"exact_day");
  assert.equal(clock.time_raw,"21:31");
  assert.equal(clock.parsed_time_local_minutes,null);
  assert.equal(review.workerFields(clock).occurrenceClockWithheld,true);
  assert.equal(event(2596452530551097).sort_date_iso,"2020-01-01");
  assert.equal(event(954216315449009).sort_date_iso,"2013-06-27");
  assert.equal(event(1808666303512170).location_precision,"state");
  assert.equal(event(1808666303512170).date_precision,"unknown");
});

test("both sides explain the proof or hold, including blank reports and repeated passages", () => {
  const text = id => view.evidence({event_id:id},()=>null,()=>"");
  for (const [i,method,hold,native] of accounts.checks.filter(r=>
    [9550,165546,113661,81169,57348,118630].includes(r[3]))) {
    const p = review.link(i);
    for (const id of p.slice(0,2)) {
      const csv = view.csvRow({event_id:id},true);
      const decision = !hold ? "linked" : review.comparisonFor(id).verified ? "shared_material" : "unconfirmed";
      assert.ok(csv.includes('"' + decision + '","' + method + '","' + hold + '"'));
      assert.match(text(id),/Source comparison/);
      assert.ok(text(id).includes(String(native)));
    }
  }
  assert.match(text(954216315449009),/Both entries still count/);
  assert.match(text(122734665732271),/outside this group/);
  assert.match(text(13630376839087),/lacks usable wording/);
  assert.match(text(1042997429711029),/first of the month/);
  assert.match(text(897008293054219),/2019-10-21 or 2019-11-21/);
});

test("hidden copies follow inclusive bounds, disjoint days and All Time with either baseline", () => {
  const self = { UfoAnalysisStats:stats, UfoAnalysisOverviewModel:overview, UfoAnalysisSpatial:spatial,
    UfoReferenceIndex:reference, postMessage(m) { if (m.error) throw Error(m.error); } };
  const src = bytes("catalog_filter_worker.js").toString();
  const close = src.lastIndexOf("})();");
  assert.ok(close > 0);
  vm.runInNewContext(src.slice(0,close)+"self.query=computeAnalysisResult;})();",{self,performance});
  const pair = (id,precision,sort,first,last,windows) => [id,id+1].map(eventId=>({
    eventId, source:eventId===id ? "mufon" : "phenomenainon_updb",
    accountRepresentative:id, linkedEventId:eventId===id ? id+1 : id,
    datePrecision:precision, sortOrdinal:sort, dateStartOrdinal:first, dateEndOrdinal:last, dateWindows:windows,
    nonExactOccurrence:precision!=="exact_day", occurrenceDateWithheld:precision!=="exact_day"
  }));
  const input = [
    ...pair(1,"month",15,0,30), ...pair(3,"range",40,40,70,[[40,40],[70,70]]),
    ...pair(5,"unknown",null), ...pair(7,"exact_day",90)
  ];
  for (const rows of [input.filter(r=>r.eventId%2===0),input.filter(r=>r.eventId%2===1)]) {
    self.onmessage({data:{type:"addCatalogFacetRows",rows}});
  }
  for (const baselineMode of ["other_dates_balanced","full_catalog"]) {
    const check = (active,hidden,start,end=start,filters={}) => {
      const m = {filters:{accountMode:true,...filters},baselineMode,selectedDomains:["overview","time"],
        fullTimeRange:start==null,timeRangeMode:start==null?"all":"custom",
        timeRangeStartOrdinal:start,timeRangeEndOrdinal:end,quickMode:true,analysisPhase:"quick"};
      const s=self.query(m).summary;
      assert.deepEqual([s.activeCount,s.withheldCopies,s.matchedRecords],[active,hidden,active+hidden],
        JSON.stringify({baselineMode,start,end,filters}));
    };
    check(4,4);
    check(1,1,0);
    check(1,1,30);
    check(1,1,40);
    check(0,0,41,69);
    check(1,1,70);
    check(1,1,40,70);
    check(3,3,0,90);
    check(1,1,0,90,{hideNonExactDates:true});
    check(1,0,30,30,{selectedSources:["phenomenainon_updb"]});
    check(8,0,null,null,{accountMode:false});
  }
});

test("the second UPDB export corroborates specific fields without promoting a partial group", () => {
  const tally = {};
  for(const row of accounts.checks) {
    if (["instrument","locality","details"].includes(row[1])) tally[row[1]]=(tally[row[1]]||0)+1;
  }
  assert.deepEqual(tally,{instrument:12,locality:22,details:11});
  for (const [i,method,proof] of [
    [51333669384986,"locality",/state or province/],
    [570599935717452,"details",/NUFORC locality/],
    [1903526318040534,"instrument",/sensor record/],
    [1662073924951418,"instrument",/Both entries still count/],
  ]) {
    const p=review.link(i);
    assert.equal(review.comparisonFor(i).method,method);
    assert.equal(review.strong(p),i!==1662073924951418);
    for (const event_id of p.slice(0,2)) {
      assert.match(view.evidence({event_id},()=>null,()=>""),proof);
    }
  }
  const all=review.comparisonFor(3242928446881613);
  assert.deepEqual([all.left,all.right,all.verified,all.hold],[2,2,2,""]);
});

test("an approximate header survives republication unless another source establishes a day", () => {
  for (const id of [61991108174054,2542613249227149,1927797191622142,483969609458630]) {
    const e = event(id);
    assert.equal(e.date_precision,"approximate");
    assert.equal(e.exact_day_eligible,false);
    assert.equal(e.sort_time_ms,null);
    assert.equal(e.end_date_iso,e.date_iso);
    assert.equal(review.workerFields(e).occurrenceDateWithheld,true);
    assert.match(view.evidence(e,()=>null,()=>""),/Approximate date/);
  }
  assert.match(view.evidence(event(1927797191622142),()=>null,()=>""),/disagree about the time/);
  assert.equal(event(242717730368856).date_precision,"approximate");
  assert.equal(event(83849703065972).date_precision,"exact_day");
  assert.equal(review.calendarFor(83849703065972).action,"preserve");
  assert.equal(review.strong(review.link(83849703065972)),false);
  // A witness addendum already supersedes the original qualified field.
  for(const id of [843679988250735,3482514771817467]) {
    assert.equal(review.calendarFor(id),undefined);
    assert.equal(review.comparisonFor(id).precision,"exact_day");
  }
  for(const [id,year] of [[105319565599266,"1978"],[3509985824856468,"1914"],[4405270478712892,"1907"]]) {
    const e=event(id);
    assert.equal(e.date_precision,"year");
    assert.equal(e.date_iso,year+"-01-01");
    assert.equal(e.end_date_iso,year+"-12-31");
    assert.equal(review.comparisonFor(id).precision,"year");
  }
  assert.equal(dates.review.copies.length,4505);
  assert.equal(dates.review.copies.filter(r=>r[5]==="exact_day" &&
    !["clock","text","preserve"].includes(r[7])).length,4376);
});
