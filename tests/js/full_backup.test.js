// One backup file (phase 2 R5): record plus local replays, maps and tool settings;
// import adds missing entries, reports differing ones and keeps them as they are.
"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const FB = require("../../web/full_backup.js"), W = require("../../web/coach_record.js");

function storage(seed = {}) {
  const m = new Map(Object.entries(seed));
  return {get length() { return m.size; }, key: i => [...m.keys()][i] ?? null, getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k), m};
}
const mapRow = (i,at=1) => JSON.stringify({id:"map-"+i,revisionId:"revision",edits:{observations:[]},parents:["original"],at});
function record(st) { const s = W.create({storage: st, now: () => 1e12}); s.init(); return s; }

test("export holds the record and only known local keys", () => {
  const st = storage({"pip-replay-v1:map-1": '{"id":"map-1"}', "wh-saved-v1": "[]", "wh-lc-saved-v1": "[]", "wh-collection-v1": "{}", "llm-key": "secret", "pip-record-v2": "x"});
  const s = record(st);
  s.saveArmy({game: "40k", faction: "Necrons", text: "10 Immortals"});
  const data = JSON.parse(FB.build(s.exportText(), st, {commit: "abc"}));
  assert.equal(data.format, "pip-full-backup");
  assert.equal(data.app, "abc");
  assert.deepEqual(Object.keys(data.local).sort(), ["pip-replay-v1:map-1", "wh-collection-v1", "wh-lc-saved-v1", "wh-saved-v1"]);
  assert.equal(Object.keys(data.record.armies).length, 1);
});

test("import merges the record, adds new entries and reports conflicts", () => {
  const a = storage({"pip-replay-v1:map-1": mapRow(1), "pip-replay-v1:map-2": mapRow(2)});
  const sa = record(a);
  sa.saveArmy({game: "40k", faction: "Necrons", text: "10 Immortals"});
  const text = FB.build(sa.exportText(), a, null);
  const b = storage({"pip-replay-v1:map-1": mapRow(1,2), "pip-replay-v1:map-2": mapRow(2)});
  b.setItem("pip-replay-v1:map-3", "x"); b.removeItem("pip-replay-v1:map-3");
  a.setItem("pip-replay-v1:map-4", mapRow(4));
  const text2 = FB.build(sa.exportText(), a, null);
  const sb = record(b);
  const p = FB.plan(text2, b);
  assert.deepEqual(p.conflicts, ["pip-replay-v1:map-1"]);
  assert.deepEqual(p.writes.map(w => w[0]), ["pip-replay-v1:map-4"]);
  assert.equal(p.same, 1);
  const r = FB.apply(p, b, t => sb.importText(t));
  assert.equal(r.ok, true);
  assert.equal(r.armies, 1);
  assert.equal(b.getItem("pip-replay-v1:map-1"), mapRow(1,2), "conflict kept as it is here");
  assert.equal(b.getItem("pip-replay-v1:map-4"), mapRow(4));
  assert.match(FB.message(r), /1 replay, map or tool entry added; 1 differ from this device/);
  assert.ok(text.length > 0);
});

test("older record backups and damaged files", () => {
  const st = storage(), s = record(st);
  const p = FB.plan(s.exportText(), st);
  assert.equal(p.kind, "record");
  assert.equal(FB.apply(p, st, t => s.importText(t)).ok, true);
  assert.equal(FB.plan("{", st).ok, false);
  assert.equal(FB.plan(JSON.stringify({format: "pip-full-backup", version: 9}), st).ok, false);
});

test("64–65: damaged sections never write, failed reads abort export", () => {
  const st=storage(), s=record(st), base=JSON.parse(FB.build(s.exportText(),st));
  for (const local of [null,{"wh-collection-v1":"{"},{"wh-collection-v1":'{"v":1,"armies":{"40k|Foo":{"X":-1}}}'},
      {"wh-table-v1":"[]"},{"rem40k-v1":"null"},{"pip-replay-v1:map-1":"bad"},{"pip-replay-v1:map-1":JSON.stringify({...JSON.parse(mapRow(1)),edits:{observations:[null]}})}]) {
    const p=FB.plan(JSON.stringify({...base,local}),st);
    assert.equal(p.ok,false); assert.match(p.error,/local|wh-|rem40|pip-replay/);
    assert.equal(FB.apply(p,st,()=>assert.fail("wrote coaching record")).ok,false);
  }
  for (const key of ["games","assignments"]) {
    const p=FB.plan(JSON.stringify({...base,record:{...base.record,[key]:{bad:null}}}),st);
    assert.equal(p.ok,false);
    assert.match(p.error,new RegExp(key));
  }
  const broken=storage({"wh-lc-saved-v1":"[]","rem40k-used-v1":"{}"});
  broken.getItem=k=>{if(k==="rem40k-used-v1") throw Error("denied");return "[]";};
  assert.throws(()=>FB.build(s.exportText(),broken),/rem40k-used-v1/);
});
test("66: UTF-8 boundary, out of order, missing and mismatched parts", () => {
  const short=JSON.stringify("a".repeat(7999997));
  assert.deepEqual(FB.parts(short),[short]);
  const long=JSON.stringify({text:"🐉".repeat(2000000)}), files=FB.parts(long);
  assert.ok(files.length>1 && files.every(f=>Buffer.byteLength(f)<=FB.MAX_BYTES));
  assert.throws(()=>FB.combine(files.slice(1)),/Missing/);
  assert.throws(()=>FB.combine([...files.slice(1),short]),/same backup/);
  assert.equal(FB.combine(files.reverse()),long);
});
test("67: one shared, one new, one conflicting list, idempotent keep both and concurrent edit", () => {
  const k="wh-lc-saved-v1", row=(title,text)=>({game:"40k",title,text});
  const a=storage({[k]:JSON.stringify([row("Orks","a"),row("Orks","c"),row("Necrons","d")])});
  const b=storage({[k]:JSON.stringify([row("Orks","a"),row("Orks","b")])});
  const s=record(b), text=FB.build(s.exportText(),a), p=FB.plan(text,b);
  assert.deepEqual(FB.plan(text,storage()).lists.map(x=>x.status),["new","new","new"]);
  assert.deepEqual(p.lists.map(x=>x.status),["shared","conflict","new"]);
  const restore=plan=>FB.apply(plan,b,t=>s.importText(t),[1]);
  assert.equal(restore(p).listsAdded,2);
  assert.equal(restore(p).ok,false);
  assert.equal(restore(FB.plan(text,b)).listsAdded,0);
  assert.deepEqual(JSON.parse(b.getItem(k)).map(x=>x.text),["a","b","c","d"]);
});
test("every kind of entry a backup includes can also be read back", () => {
  const all={"wh-saved-v1":'{"items":[]}',"wh-lc-saved-v1":"[]","wh-collection-v1":'{"v":1,"armies":{}}',"wh-live-v1":'{"games":{}}',"wh-table-v1":'{"chosen":{}}',
    "wh-replay-progress-v1":'{"g":{"at":1}}',"wh-replay-vp-basis-v1":'{"g":"running"}',"rem40k-v1":'{"f":"","list":""}',"rem40k-used-v1":'{"a":1}'};
  const a=storage(all), s=record(a), p=FB.plan(FB.build(s.exportText(),a),storage());
  assert.equal(p.ok,true,p.error);
  assert.deepEqual(p.writes.map(w=>w[0]).sort(),Object.keys(all).filter(k=>k!=="wh-lc-saved-v1").sort());
});
