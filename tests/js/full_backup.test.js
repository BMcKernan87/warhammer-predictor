// One backup file (phase 2 R5): record plus local replays, maps and tool settings;
// import adds missing entries, reports differing ones and keeps them as they are.
"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const FB = require("../../web/full_backup.js"), W = require("../../web/coach_record.js");

function storage(seed = {}) {
  const m = new Map(Object.entries(seed));
  return {get length() { return m.size; }, key: i => [...m.keys()][i] ?? null, getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k), m};
}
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
  const a = storage({"pip-replay-v1:map-1": "A", "pip-replay-v1:map-2": "same"});
  const sa = record(a);
  sa.saveArmy({game: "40k", faction: "Necrons", text: "10 Immortals"});
  const text = FB.build(sa.exportText(), a, null);
  const b = storage({"pip-replay-v1:map-1": "B", "pip-replay-v1:map-2": "same"});
  b.setItem("pip-replay-v1:map-3", "x"); b.removeItem("pip-replay-v1:map-3");
  a.setItem("pip-replay-v1:map-4", "new");
  const text2 = FB.build(sa.exportText(), a, null);
  const sb = record(b);
  const p = FB.plan(text2, b);
  assert.deepEqual(p.conflicts, ["pip-replay-v1:map-1"]);
  assert.deepEqual(p.writes.map(w => w[0]), ["pip-replay-v1:map-4"]);
  assert.equal(p.same, 1);
  const r = FB.apply(p, b, t => sb.importText(t));
  assert.equal(r.ok, true);
  assert.equal(r.armies, 1);
  assert.equal(b.getItem("pip-replay-v1:map-1"), "B", "conflict kept as it is here");
  assert.equal(b.getItem("pip-replay-v1:map-4"), "new");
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
