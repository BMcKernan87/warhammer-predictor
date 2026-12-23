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
  assert.equal(N.activity("#review")[2], "review");
  assert.equal(N.activity("#games"), null);
});

test("version line names the build and both rules exports", () => {
  assert.equal(N.versionText({commit: "5b56045abcdef"}, {"40k": {last_update: "2026-12-11 22:06:35"}, aos: {last_update: "2026-11-23"}}),
    "App 5b56045 · rules 40K 2026-12-11 · AoS 2026-11-23");
  assert.equal(N.versionText(null, null), "App build unverified · rules 40K unknown · AoS unknown");
});

test("More closes on a section, Close, a tap outside or Escape; the nav no longer clips it", () => {
  const dom = new JSDOM('<main><p id="out">x</p></main><nav aria-label="Sections"><a href="#predict" data-view="predict">Matchup</a></nav>');
  const w = dom.window, doc = w.document, nav = doc.querySelector("nav");
  N.build(nav, doc);
  const more = nav.querySelector(".nav-more"), close = more.querySelector(".nav-more-close");
  assert.ok(close && close.type === "button" && close.textContent === "Close");
  const shut = (el, ev) => { more.open = true; el.dispatchEvent(ev); return more.open; };
  assert.equal(shut(more.querySelector("a"), new w.MouseEvent("click", {bubbles: true})), false, "a section");
  assert.equal(shut(close, new w.MouseEvent("click", {bubbles: true})), false, "Close");
  assert.equal(shut(doc.getElementById("out"), new w.MouseEvent("click", {bubbles: true})), false, "outside");
  assert.equal(shut(more, new w.MouseEvent("click", {bubbles: true})), false, "the dimmed backdrop (the menu's own box, outside the list)");
  assert.equal(shut(doc, new w.KeyboardEvent("keydown", {key: "Escape", bubbles: true})), false, "Escape");
  more.open = true; more.querySelector(".nav-more-list").dispatchEvent(new w.MouseEvent("click", {bubbles: true}));
  assert.equal(more.open, true, "a tap inside the list's padding keeps it open");
  const css = require("node:fs").readFileSync(require("node:path").join(__dirname, "../../web/index.html"), "utf8");
  assert.ok(!/nav\{[^}]*overflow-x:auto/.test(css), "an overflowing nav would clip the menu");
  assert.match(css, /@media \(max-width:700px\)\{[\s\S]*?\.nav-more-list\{position:fixed;left:0;right:0;bottom:0/, "a bottom sheet on phones");
});

test("shortcut history, setup, Back and same-system reopen all agree", async () => {
  const dom = new JSDOM('<nav aria-label="Sections"><a href="#predict" data-view="predict">Matchup</a></nav><div id="pip-start"></div>',{url:"https://pip.invalid/#prepare",runScripts:"outside-only"});
  const w=dom.window,nav=w.document.querySelector("nav"),seen=[];
  w.WHLearning={open(mode){seen.push(mode);w.WHNav.select(mode);}};
  w.eval(require("node:fs").readFileSync(require("node:path").join(__dirname,"../../web/nav_groups.js"),"utf8"));
  if (w.document.readyState==="loading") await new Promise(r=>w.document.addEventListener("DOMContentLoaded",r));
  await new Promise(r=>w.setTimeout(r,10));
  const current=()=>[...nav.querySelectorAll('[aria-current="page"]')].map(a=>a.hash);
  assert.deepEqual(current(),["#prepare"]); assert.equal(seen.at(-1),"plans");
  w.WHNav.select("prepare");
  assert.equal(w.location.hash,"#matchup"); assert.deepEqual(current(),["#prepare"]);
  w.WHNav.select("");
  assert.equal(w.location.hash,"#predict"); assert.deepEqual(current(),["#predict"]);
  w.WHNav.reopen();
  assert.equal(seen.length,1);
  const back=new Promise(r=>w.addEventListener("hashchange",r,{once:true}));
  w.history.back(); await back; await new Promise(r=>w.setTimeout(r,10));
  assert.equal(w.location.hash,"#matchup"); assert.equal(seen.at(-1),"prepare");
  assert.deepEqual(current(),["#prepare"]);
  w.WHNav.select("review"); w.WHNav.reopen(); assert.equal(seen.at(-1),"review");
  w.close();
});
