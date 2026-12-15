import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { createHash, webcrypto } from "node:crypto";
import { gzipSync, gunzipSync } from "node:zlib";
import integrity from "../catalog_integrity.js";
import deadline from "../analysis_deadline.js";

const bytes = name => readFileSync(new URL("../" + name, import.meta.url));
const read = name => JSON.parse(gunzipSync(bytes(name + ".json.gz")));
const sha = b => createHash("sha256").update(b).digest("hex");

test("worker deadlines measure queue and execution separately and clean up listeners", () => {
  let now = 0;
  const timers = new Map(), sink = new Set(), failures = [];
  const clock = {
    setTimeout(cb, delay) { timers.set(cb, now + delay); return cb; },
    clearTimeout(cb) { timers.delete(cb); }
  };
  const tick = t => { now = t; for (const [cb, at] of timers) if (at <= t) cb(); };
  const worker = {
    addEventListener(type, fn) { sink.add(fn); },
    removeEventListener(type, fn) { sink.delete(fn); }
  };
  const start = requestId => sink.forEach(cb => cb({data: {requestId, type: "analysisRequestStarted"}}));
  const add = id => deadline(worker, id, p => failures.push([id,p]), 5, clock, 20);
  const a = add("a"), b = add("b"), c = add("c");
  tick(12); start("a"); start("x");
  assert.equal(a.phase, "work");
  assert.equal(b.phase, "queue");
  tick(14); start("a"); c.cancel(); c.cancel();
  tick(16); assert.deepEqual(failures, []);
  tick(17); assert.deepEqual(failures, [["a","work"]]);
  tick(22); assert.deepEqual(failures, [["a","work"],["b","queue"]]);
  assert.equal(sink.size + timers.size, 0);
});

test("both geography loaders validate every ID and code before activation", () => {
  const worker = bytes("catalog_filter_worker.js").toString(), self = {postMessage() {}};
  const api = "self.test={compactRows, set: c=>{chunks=c}, dictionaries:()=>dictionaries, applyGeographyProjection};})();";
  vm.runInNewContext(worker.slice(0,worker.lastIndexOf("})();")) + api, {self, performance, URL, console});
  const w = self.test;
  const calvine = {
    eventId:2681305045272129, mapped:true, lat:56.76, lon:-3.99, precision:"approximate",
    source:"majestic", coordinateSource:"reviewed_locality_reference",
    geographyDisplayOnly:"calvine-robinson-v5-geograph-298402"
  };
  for (const invalid of [{lat:56.75},{eventId:7},{source:"nuforc"},{geographyDisplayOnly:"unknown"}])
    assert.throws(() => w.compactRows([{...calvine,...invalid}]), /Unrecognized/);
  const tables = ["country","macroregion","assignmentSource","assignmentConfidence","boundaryStatus","coordinateEvidence"];
  const manifest = {artifacts:{ufoGeography:{rowCount:2}}, codes:{ufoGeography:Object.fromEntries(tables.map(k => [k,["ok","other"]]))}};
  for (const binary of [true,false]) {
    const one = 88888888888881, two = 88888888888882;
    const chunk = w.compactRows([{eventId:one,mapped:true},calvine,{eventId:two,mapped:true}]);
    w.set([chunk]);
    const view = new DataView(new ArrayBuffer(16));
    const put = (i,id) => { view.setUint32(i*4,id,true);view.setUint32(8+i*4,Math.floor(id/4294967296),true); };
    put(0,one); put(1,two);
    const codes = tables.map(() => [0,1]);
    const activate = () => w.applyGeographyProjection(binary
      ? {view,lowOffset:0,highOffset:8,codeColumns:codes,rowCount:2}
      : [0,1].map(i => [i,view.getUint32(i*4,true)+4294967296*view.getUint32(8+i*4,true),...codes.map(c=>c[i])]),
      manifest, binary);
    assert.equal(activate(),2);
    const before = chunk.analysisCountryCodes, dictionary = w.dictionaries().analysisCountry;
    assert.equal(before[1],0);
    assert.ok(before[0] && before[2] && before[0] !== before[2]);
    put(1,one); assert.throws(activate,/order/);
    put(1,two); codes[5][1]=8; assert.throws(activate,/Invalid geography/);
    assert.equal(chunk.analysisCountryCodes,before);
    assert.equal(w.dictionaries().analysisCountry,dictionary);
    codes[5][1]=1;
    assert.equal(activate(),2);
  }
});

test("reviewed occurrence rules keep original source values and fail on the wrong record", () => {
  const data = read("catalog_dates");
  integrity.installDates(data);
  assert.equal(data.decisions.filter(r=>r[6]).length,3624);
  const raw = id => {
    const [,source,chunk,i,precision,day] = integrity.dateFor(id);
    return Object.freeze({event_id:id,source,chunk_id:"chunk_"+String(chunk).padStart(6,"0"),detail_index:i,
      date_precision:precision,sort_date_iso:day,sort_time_ms:1000,playback_sort_key:123,exact_day_eligible:true});
  };
  const month = integrity.apply(raw(2408788119233009));
  assert.equal(month.date_iso,"1962-07-01");
  assert.equal(month.end_date_iso,"1962-07-31");
  assert.equal(month.exact_day_eligible,false);
  assert.equal(integrity.apply(month),month);
  const approx = integrity.apply(raw(2310955059235606));
  assert.equal(approx.date_precision,"approximate");
  assert.equal(approx.sort_time_ms,null);
  assert.equal(approx.playback_sort_key,null);
  for (const id of [3671913596564318,3836500948771184]) {
    const original=raw(id), v = integrity.apply({...original,date_review:{id}});
    assert.equal(v.sort_date_iso,null);
    assert.equal(v.linked_date_review.id,id);
    assert.equal(v.date_review,null);
    assert.equal(integrity.describe(v).sourceDay, original.sort_date_iso);
    assert.throws(()=>integrity.apply({...original,detail_index:1}), /locator/);
    assert.throws(()=>integrity.apply({...original,sort_date_iso:"1996-10-03"}), /source date/);
  }
  assert.throws(()=>integrity.apply({event_id:4071424741316162,source:"nuforc",
    raw_source_row:{No:"176120",Color:"blue"}}),/row 144555/);
});

test("only strong pairs count once and a lone in-area or in-source member survives", () => {
  const data = read("catalog_accounts");
  integrity.installAccounts(data);
  const direct={event_id:3000270046644380}, copy={event_id:524943159280604};
  assert.equal(integrity.describe(copy).account,"MUFON-89390");
  assert.equal(integrity.describe(direct).locationGapKm,5011);
  for(const order of [[direct,copy],[copy,direct]]) {
    assert.deepEqual(integrity.select(order,true).kept,[direct]);
    assert.deepEqual(integrity.select(order,true,e=>e===copy).kept,[copy]);
    assert.deepEqual(integrity.select(order,false).kept,order);
    for(const e of order)assert.ok(integrity.disputed(e.event_id));
  }
  assert.deepEqual(integrity.select([copy],true).kept,[copy]);
  const conflicts=data.pointers.filter(r=>r.length===4);
  const wisconsin=integrity.link(1223812732477553);
  assert.deepEqual(wisconsin,[1223812732477553,2632446399501747,0,163635,"1987-08-01",0,1]);
  assert.equal(integrity.comparisonFor(wisconsin[1]).precision,"month");
  assert.deepEqual(conflicts,[[295508621922601,4443762468889743,"1970-01-01","1900-01-01"]]);
  assert.equal(integrity.comparisonFor(conflicts[0][0]).hold,"overlap");
  assert.deepEqual(data.pairs.filter(p => !p[6] && [114565,117307,2914].includes(p[3]))
    .map(p=>[p[3],p[4]]).sort((a,b)=>a[0]-b[0]),
    [[2914,"2004-03-08"],[114565,"2021-03-08"],[117307,"2021-08-13"]]);
  for(const [a,b] of conflicts) {
    assert.equal(integrity.sameAccount(a,b),false);
    assert.equal(integrity.select([{event_id:a},{event_id:b}],true).kept.length,2);
  }
  assert.throws(()=>integrity.installAccounts({...data,pairs:[data.pairs[1],...data.pairs.slice(1)]}),/one-to-one/);
  assert.equal(integrity.accountsLoaded,true);
  integrity.installNotes(read("catalog_notes"));
  assert.equal(integrity.noteFor(1983703296560020).merge.last,"2002-02-25");
});

function sandbox(fetch) {
  return {fetch,Response,Blob,DecompressionStream,crypto:webcrypto,AbortController,TextDecoder,DOMException,
    Uint8Array,console,setTimeout,clearTimeout};
}
test("context manifests distinguish date roles, verify encoded or decoded content, retry once and stop on abort",async () => {
  const plain=Buffer.from("[1,2,3]"), zipped=gzipSync(plain), reads=[];
  const ctx=sandbox(async (url,options)=>{
    reads.push(options.cache);
    if (url==="offline") throw new TypeError("offline");
    return new Response(url==="plain"?plain:url==="bad"||reads.length===1?zipped.subarray(0,14):zipped);
  });
  ctx.UfoContextEvidence={decoded:{[sha(zipped)]:sha(plain)},roles:{crops:{12:"formation_date"},animals:{}}};
  vm.runInNewContext(bytes("context_review.js").toString(),ctx);
  const a=ctx.UfoContextReview;
  assert.equal(a.matches("crops",12,"formation_date"),true);
  assert.equal(a.matches("crops",13,"formation_date"),false);
  const rows=[[1,0,12],[1,0,13],[2,0,12]];
  assert.deepEqual(a.neighbors(rows,{cropRole:"formation_date",animalMutilationsEnabled:false}),[rows[0]]);
  const metadata={sha256:sha(zipped)};
  assert.deepEqual([...await a.read("gzip",metadata)],[1,2,3]);
  assert.deepEqual(reads,["force-cache","reload"]);
  assert.deepEqual([...await a.read("plain",metadata)],[1,2,3]);
  await assert.rejects(a.read("bad",metadata),/verification/);
  await assert.rejects(a.read("offline",metadata),/offline/);
  await assert.rejects(a.read("plain",{sha256:"unknown"}),/version/);
  const ctrl=new AbortController();ctrl.abort();
  await assert.rejects(a.read("plain",metadata,ctrl.signal),{name:"AbortError"});
  assert.equal(reads.length,8);
});
test("the date review retries interrupted downloads and rejects stale replacements", async () => {
  const data=bytes("catalog_dates.json.gz"), caches=[];
  let good=true;
  const ctx=sandbox(async (url,opts)=>{
    caches.push(opts.cache);
    if(caches.length===1) throw new Error("interrupted");
    return new Response(good?data:Buffer.from("{}"));
  });
  const code=bytes("catalog_integrity.js").toString();
  vm.runInNewContext(code,ctx);
  await ctx.UfoCatalogDatesReady;
  assert.deepEqual(caches,["default","reload"]);
  assert.ok(ctx.UfoCatalogIntegrity.dateFor(2408788119233009));
  good=false;
  vm.runInNewContext(code,ctx);
  await assert.rejects(ctx.UfoCatalogDatesReady,/checksum/);
  assert.equal(ctx.UfoCatalogIntegrity.dateFor(2408788119233009),undefined);
  good=true;
  await ctx.UfoCatalogIntegrity.loadDates();
  assert.ok(ctx.UfoCatalogIntegrity.dateFor(2408788119233009));
});
