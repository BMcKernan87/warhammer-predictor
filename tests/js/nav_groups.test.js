// Activity navigation (phase 2 R5): five activity links, the old sections kept
// under More with their hashes, and a version line.
"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const {JSDOM} = require("jsdom");
const N = require("../../web/nav_groups.js");

test("builds activity links and keeps every old link", () => {
  const dom = new JSDOM('<nav aria-label="Sections"><a href="#predict" data-view="predict">Matchup</a><a href="#games" data-view="games">Games</a></nav>');
  const doc = dom.window.document, nav = doc.querySelector("nav");
  assert.equal(N.build(nav, doc), true);
  assert.equal(N.build(nav, doc), false, "only once");
  assert.deepEqual([...nav.querySelectorAll("[data-activity]")].map(a => a.getAttribute("href")), ["#today", "#armies", "#prepare", "#practice", "#review"]);
  assert.deepEqual([...nav.querySelectorAll(".nav-more a")].map(a => a.getAttribute("href")), ["#predict", "#games"]);
  N.mark(nav, "#prepare");
  assert.equal(nav.querySelector('[data-activity="prepare"]').getAttribute("aria-current"), "page");
  assert.equal(nav.querySelector('[data-activity="today"]').getAttribute("aria-current"), null);
  assert.equal(N.activity("#review")[2], "today");
  assert.equal(N.activity("#games"), null);
});

test("version line names the build and both rules exports", () => {
  assert.equal(N.versionText({commit: "5b56045abcdef"}, {"40k": {last_update: "2026-12-11 22:06:35"}, aos: {last_update: "2026-11-23"}}),
    "App 5b56045 · rules 40K 2026-12-11 · AoS 2026-11-23 (before Dec 2026 Battlescroll)");
  assert.equal(N.versionText({commit: "5b56045abcdef"}, {"40k": {last_update: "2026-12-11"}, aos: {last_update: "2026-12-18 10:00"}}),
    "App 5b56045 · rules 40K 2026-12-11 · AoS 2026-12-18");
  assert.equal(N.versionText(null, null), "App build unverified · rules 40K unknown · AoS unknown");
});
