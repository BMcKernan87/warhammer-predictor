// Phone Matchup: a read list closes to one line that still counts what needs checking;
// opening it is the person's choice and stays; the answer comes before the setup.
"use strict";
const test = require("node:test"), assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path");
const {JSDOM} = require("jsdom");
const web = f => fs.readFileSync(path.join(__dirname, "../../web", f), "utf8");
const W = require("../../web/compact.js");

test("heading states points, groups and open checks", () => {
  assert.equal(W.heading({n: 14, ptLabel: "1,980 pts", type: "Example", warnings: ["x"]}), "Example · 1,980 pts · 14 groups · 1 to check");
  assert.equal(W.heading({n: 0}), "No units read yet");
});
test("closed only when a list was read, nobody is typing, and nobody chose otherwise", () => {
  assert.equal(W.closed({n: 3}, null, false), true);
  assert.equal(W.closed({n: 0}, null, false), false);
  assert.equal(W.closed({n: 3}, null, true), false);
  assert.equal(W.closed({n: 3}, false, false), false);
});
test("Edit opens a side and it stays open while the same army is edited; a new army closes again", () => {
  const dom = new JSDOM('<div class="side a"><select></select></div>', {runScripts: "outside-only"}), w = dom.window;
  w.eval(web("compact.js"));
  const el = w.document.querySelector(".side"), info = {n: 2, ptLabel: "200 pts", faction: "Orks", warnings: [], key: "40k:Orks|10"};
  w.WHCompact.set("a", info);
  assert.ok(el.classList.contains("is-min"));
  const head = el.querySelector(".side-head");
  assert.equal(head.getAttribute("aria-expanded"), "false");
  head.click();
  assert.equal(head.getAttribute("aria-expanded"), "true");
  w.document.activeElement.blur();
  w.WHCompact.set("a", {...info, key: "40k:Orks|12"});
  assert.ok(!el.classList.contains("is-min"));
  w.WHCompact.set("a", {...info, faction: "Necrons", key: "40k:Necrons|12"});
  assert.ok(el.classList.contains("is-min"));
  dom.window.close();
});
test("Pip's answer is above the two lists in the page", () => {
  const h = web("index.html");
  assert.ok(h.indexOf('id="coach"') < h.indexOf('class="duel"') && h.indexOf('id="stepper"') < h.indexOf('class="duel"'));
});
