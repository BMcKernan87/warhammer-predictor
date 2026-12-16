// Counterplay card (phase 2 R2): five questions on a committed decision, saved in
// the coaching record, merged by update time, validated, and mounted in a page.
"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const {JSDOM} = require("jsdom");
const CP = require("../../web/counterplay.js");
const W = require("../../web/coach_record.js");

function memory() {
  const m = new Map();
  return {getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k)};
}
function store(t0 = Date.UTC(2026, 11, 16, 12)) {
  let t = t0;
  const s = W.create({storage: memory(), now: () => t});
  s.init();
  return {s, tick: ms => (t += ms)};
}

test("five questions, prefill only from what the decision states", () => {
  assert.deepEqual(CP.KEYS, ["goal", "reply", "assumption", "failure", "flexible"]);
  assert.deepEqual(CP.prefill({reply: " Countercharge ", failure: "", other: "x"}), {reply: "Countercharge"});
  assert.equal(CP.missing({goal: "Score", reply: "Shoot"}).length, 3);
  assert.equal(CP.normalize({goal: "x".repeat(400)}).goal.length, 300);
  const s = CP.summary([{answers: {goal: "a"}}, {answers: {goal: "a", reply: "b"}}]);
  assert.equal(s.count, 2);
  assert.equal(s.blanks.flexible, 2);
  assert.equal(s.blanks.reply, 1);
});

test("record saves, updates, validates and merges counterplay cards", () => {
  const {s, tick} = store();
  assert.equal(s.saveCounterplay({key: "bad key", game: "40k", answers: {}}), null);
  assert.equal(s.saveCounterplay({key: "attempt:a1", game: "chess", answers: {}}), null);
  const a = s.saveCounterplay({key: "attempt:a1", game: "40k", label: "Hold or push", answers: {goal: "Hold the centre", reply: "Deep strike"}});
  assert.equal(a.kind, "attempt");
  assert.equal(a.answers.flexible, "");
  tick(1000);
  const b = s.saveCounterplay({key: "attempt:a1", game: "40k", answers: {goal: "Hold the centre", reply: "Deep strike", flexible: "Stay back"}});
  assert.equal(b.created, a.created);
  assert.ok(b.updated > a.updated);
  assert.equal(s.counterplays("40k").length, 1);
  assert.equal(s.counterplays("aos").length, 0);
  const rec = JSON.parse(s.exportText()).record;
  assert.deepEqual(W.validate(rec), {ok: true});
  const broken = structuredClone(rec); broken.counterplay["attempt:a1"].key = "other";
  assert.equal(W.validate(broken).ok, false);
  // An older copy from another device never overwrites the newer answers.
  const old = structuredClone(rec); old.counterplay["attempt:a1"] = {...a};
  const merged = W.merge(rec, old);
  assert.equal(merged.counterplay["attempt:a1"].answers.flexible, "Stay back");
  // A record from before phase 2 still imports.
  const legacy = structuredClone(rec); delete legacy.counterplay;
  assert.deepEqual(W.validate(legacy), {ok: true});
  const {s: other} = store();
  assert.equal(other.importText(JSON.stringify({format: W.FORMAT, record: legacy})).ok, true);
});

test("mounted card saves typed answers and reports what is still open", () => {
  const dom = new JSDOM('<div id="h"></div>');
  const {s} = store();
  global.WHRecord = s;
  try {
    const host = dom.window.document.getElementById("h");
    CP.mount(host, {key: "branch:b1", game: "aos", label: "Alternative", hints: {reply: "They charge"}});
    assert.equal(host.querySelector('[data-cp="reply"]').value, "They charge");
    host.querySelector("[data-cp-save]").click();
    assert.equal(s.counterplay("branch:b1").answers.reply, "They charge");
    assert.match(host.querySelector("[data-cp-msg]").textContent, /Still open/);
    for (const input of host.querySelectorAll("[data-cp]")) input.value = input.value || "Written";
    host.querySelector("[data-cp-save]").click();
    assert.match(host.querySelector("[data-cp-msg]").textContent, /All five/);
    assert.match(host.querySelector("summary").textContent, /complete/);
  } finally { delete global.WHRecord; }
});
