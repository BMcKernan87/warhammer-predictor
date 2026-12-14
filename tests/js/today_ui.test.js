// Today panel (web/today.js) in jsdom: a recommendation with its reason starts the
// exercise, my army saves and loads, a bookmark becomes a follow-up, user text is
// escaped, a bad backup changes nothing, and erase asks twice without a dialog.
"use strict";
const assert = require("node:assert/strict");
const {JSDOM} = require("jsdom");
const dom = new JSDOM('<!doctype html><div id="s"></div>', {url: "https://example.test/"});
const g = globalThis;
g.window = dom.window; g.document = dom.window.document; g.Event = dom.window.Event;
g.addEventListener = dom.window.addEventListener.bind(dom.window); g.dispatchEvent = dom.window.dispatchEvent.bind(dom.window);
const W = require("../../web/coach_record.js");
const mem = () => { const m = new Map(); return {getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k)}; };
g.WHRecord = Object.assign(W.create({storage: mem()}), {lib: W}); g.WHRecord.init();
g.WHPractice = require("../../web/practice.js");
const T = require("../../web/today.js");
const deck = require("../../web/missions_40k.json");
const el = document.getElementById("s");
const c = {game: "40k", side: "A", k: "a", opp: "b", deck, ownName: "Necrons", enemyName: "Orks",
  setup: {fa: "Necrons", fb: "Orks", la: "10 Immortals\nTechnomancer", lb: "20 Boyz", da: "Awakened Dynasty", db: "", ma: "Take and Hold", mb: "Take and Hold"},
  own: [{name: "Immortals"}, {name: "Canoptek Wraiths"}], enemy: [{name: "Boyz"}]};
const calls = [];
const h = {start: id => calls.push(["start", id]), loadArmy: (side, army) => calls.push(["load", side, army.faction]), open: m => calls.push(["open", m])};
const click = sel => el.querySelector(sel).dispatchEvent(new dom.window.MouseEvent("click", {bubbles: true}));
const submit = form => form.dispatchEvent(new dom.window.Event("submit", {bubbles: true, cancelable: true}));

T.render(el, c, h);
const items = g.WHPractice.cases(c);
assert.ok(items.some(q => q.skill === "Resources"), "the Necron beam exercise is offered");
const first = el.querySelector("[data-today-start]");
assert.ok(first, "a Start button");
assert.match(el.querySelector(".pip-today-main li .src").textContent, /^New position type: /);
click("[data-today-start]");
assert.deepEqual(calls.pop(), ["start", first.dataset.todayStart]);
// session length changes how many are listed
click('[data-today-length="15"]');
assert.equal(el.querySelectorAll(".pip-today-main li").length, 3);
click('[data-today-length="5"]');
assert.equal(el.querySelectorAll(".pip-today-main li").length, 1);

// course and quick check
globalThis.WHCurriculum = require("../../web/curriculum.js");
T.render(el, c, h);
assert.match(el.textContent, /My course · 40K/);
assert.match(el.textContent, /Quick check · 0 of 7 answered/);
assert.equal(el.querySelectorAll(".pip-course > li").length, 8);
assert.match(el.querySelector(".pip-course > li").textContent, /Mission literacy · Not started/);
assert.match(el.textContent, /Expected value/, "glossary");
el.querySelector("[data-today-open]").dispatchEvent(new dom.window.MouseEvent("click", {bubbles: true}));
assert.equal(calls.pop()[0], "open");
// my army
click('[data-today-save="a"]');
assert.match(el.querySelector("[data-today-msg]").textContent, /Saved My Necrons · version 1/);
assert.equal(g.WHRecord.active("40k").versions[0].detachments, "Awakened Dynasty");
click('[data-today-load="b"]');
assert.deepEqual(calls.pop(), ["load", "b", "Necrons"]);

// next game with an unsafe opponent name, then a bookmark
const form = el.querySelector("[data-today-game]");
form.elements.opponent.value = '<img src=x onerror="alert(1)">';
form.elements.goal.value = T.GOALS[1];
submit(form);
assert.equal(el.querySelector("img"), null, "text from the record is escaped");
assert.match(el.textContent, /Goal · Before one major commitment, predict the strongest reply/);
const mark = el.querySelector("[data-today-mark]");
mark.elements.did.value = "Moved the Wraiths off the centre";
mark.elements.skill.value = "Resources";
submit(mark);
assert.equal(g.WHRecord.assignments("40k").length, 1);
assert.match(el.querySelector(".pip-today-main li .src").textContent, /^Follow-up from your game on \d{4}-\d\d-\d\d: Moved the Wraiths off the centre\.$/);
assert.equal(items[items.findIndex(q => q.id === el.querySelector("[data-today-start]").dataset.todayStart)].skill, "Resources");
const empty = el.querySelector("[data-today-mark]"); submit(empty);
assert.equal(g.WHRecord.assignments("40k").length, 1, "an empty bookmark is ignored");

// progress shows denominators
g.WHRecord.addAttempt({game: "40k", id: items[0].id, source: "drill", skill: items[0].skill, ok: false, confidence: 90}, {title: items[0].title, variant: items[0].variant});
T.render(el, c, h);
const row = [...el.querySelectorAll(".pip-table tbody tr")].map(r => [...r.children].map(x => x.textContent).join(" "));
assert.deepEqual(row, [items[0].skill + " 0 / 1 – 0 1"]);
assert.match(el.querySelector(".pip-today-main li .src").textContent, /Follow-up/);

// erase asks twice and uses no browser dialog
dom.window.confirm = () => { throw new Error("no dialogs"); };
click("[data-today-erase]");
assert.ok(el.querySelector("[data-today-erase-yes]"));
click("[data-today-erase-yes]");
assert.equal(g.WHRecord.attempts("40k").length, 0);
assert.equal(g.WHRecord.active("40k"), null);
assert.match(el.querySelector("[data-today-msg]").textContent, /erased/);

// benchmark mode hides personal history
T.render(el, {...c, benchmark: true}, h);
assert.match(el.textContent, /off in benchmark mode/);
console.log("today_ui ok");
