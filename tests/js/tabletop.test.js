// Tabletop mode (phase 2 R5): focus, one-tap bookmark on today's game, battle card.
"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const {JSDOM} = require("jsdom");
const T = require("../../web/tabletop.js"), W = require("../../web/coach_record.js");

test("start a game, step round and phase, bookmark with the focus skill", () => {
  let t = Date.UTC(2026, 11, 16, 15);
  const m = new Map(), s = W.create({storage: {getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: k => m.delete(k)}, now: () => (t += 1000)});
  s.init();
  s.saveArmy({game: "40k", faction: "Necrons", name: "My Necrons", text: "10 Immortals"});
  global.WHRecord = s;
  global.WHPrep = require("../../web/prep.js");
  try {
    const dom = new JSDOM('<div id="h"></div>'), host = dom.window.document.getElementById("h");
    T.mount(host, "40k");
    assert.match(host.textContent, /Focus.*Scoring/);
    assert.match(host.textContent, /No playbook yet/);
    host.querySelector("[data-tt-start]").click();
    assert.equal(s.games("40k").length, 1);
    host.querySelector('[data-tt-round="1"]').click();
    host.querySelector('[data-tt-phase="Charge"]').click();
    host.querySelector("[data-tt-mark]").click();
    const b = s.games("40k")[0].bookmarks[0];
    assert.deepEqual([b.round, b.phase, b.skill], ["2", "Charge", "Scoring"]);
    assert.match(host.querySelector("[data-tt-msg]").textContent, /round 2, Charge/);
    assert.equal(s.assignments("40k").length, 1);
    s.savePlaybook({game: "40k", opponent: "Orks", plan: "Hold two"});
    T.mount(host, "40k");
    assert.match(host.querySelector("pre").textContent, /PIP BATTLE CARD · 40K · vs Orks/);
    for (let i = 0; i < 9; i++) host.querySelector('[data-tt-round="1"]').click();
    assert.equal(T._state().round, 5, "round stops at 5");
  } finally { delete global.WHRecord; delete global.WHPrep; }
});
