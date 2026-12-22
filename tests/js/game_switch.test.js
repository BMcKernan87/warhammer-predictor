// A tap on the activity link you are already on, or a game switch while on it, fires no
// hashchange: the activity must still open again.
"use strict";
const test = require("node:test"), assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path");
const {JSDOM} = require("jsdom");
const src = fs.readFileSync(path.join(__dirname, "../../web/nav_groups.js"), "utf8");

test("the current activity link and reopen() both open the activity again", async () => {
  const dom = new JSDOM('<nav aria-label="Sections"><a href="#predict" data-view="predict">Matchup</a></nav><div id="pip-start"></div>', {url: "http://localhost/#today", runScripts: "outside-only"});
  const w = dom.window, opened = [];
  w.WHLearning = {open: async m => { opened.push(m); }};
  w.eval(src);
  // the page's own opening runs on DOMContentLoaded: wait for it, so a slow machine can't count it later
  if (w.document.readyState === "loading") await new Promise(r => w.document.addEventListener("DOMContentLoaded", r));
  for (let i = 0; i < 200 && !opened.length; i++) await new Promise(r => setTimeout(r, 10));
  const before = opened.length;
  w.document.querySelector('[data-activity="today"]').click();
  await new Promise(r => setTimeout(r, 10));
  assert.equal(opened.length, before + 1);
  w.WHNav.reopen();
  await new Promise(r => setTimeout(r, 10));
  assert.deepEqual(opened.slice(-2), ["today", "today"]);
  w.close();
});
