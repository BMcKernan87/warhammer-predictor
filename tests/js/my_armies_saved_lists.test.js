// My armies names every shared saved list and loads one onto your side only. Synthetic datasheets.
// Run: node tests/js/my_armies_saved_lists.test.js (needs jsdom)
"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const {open} = require("./fixtures/page.js");
test("saved lists load by name from My armies", async () => {
  const P = await open(), {w, d, q, run, wait} = P;
  const go = async h => { w.location.hash = h; await wait(20); };
  const names = () => [...d.querySelectorAll(".pip-saved li b")].map(x => x.textContent);
  await go("#armies");
  assert.equal(q(".pip-saved").hidden, true, "nothing saved, nothing shown");
  // the collection can arrive after the view is open; two lists of one faction stay apart, another game's list is left out
  run(`LISTS=[{id:"n1",game:"40k",faction:"Necrons",name:"Tomb <b>one</b>",text:"Immortals"},{id:"n2",game:"40k",faction:"Necrons",name:"Tomb two",text:"Canoptek Wraiths"},
    {id:"x",game:"aos",faction:"Ironjawz",name:"Brawl",text:"Ardboyz"}];fillListPickers()`);
  assert.equal(q(".pip-saved").hidden, false);
  assert.deepEqual(names(), ["Tomb <b>one</b>", "Tomb two"], "names are text, not markup");
  const enemy = q("#lb").value;
  q('[data-list-load="n2"]').click(); await wait(80);
  assert.equal(q("#fa").value, "Necrons"); assert.equal(q("#la").value, "Canoptek Wraiths"); assert.equal(q("#lb").value, enemy, "the opponent stays");
  assert.equal(w.location.hash, "#armies"); assert.equal(run('WHRecord.armies("40k").length'), 0, "loading saves no army");
  assert.equal(q('[data-list-load="n2"]'), null); assert.match(q(".pip-saved").textContent, /Tomb two[\s\S]*On screen/); assert.ok(q('[data-list-load="n1"]'));
  // with Army B as mine, it loads there
  q("#pip-side").value = "B"; await P.change("#pip-side"); await wait(20);
  assert.match(q(".pip-saved").textContent, /Army B/);
  q('[data-list-load="n1"]').click(); await wait(80);
  assert.equal(q("#lb").value, "Immortals"); assert.equal(q("#la").value, "Canoptek Wraiths");
  // a failed load says so and the buttons come back
  run('window.__f=refreshMatches;refreshMatches=async()=>{throw Error("offline")}'); q('[data-list-load="n2"]').click(); await wait(40);
  assert.match(q("[data-list-status]").textContent, /Couldn't load Tomb two \(offline\)/); run("refreshMatches=window.__f");
  await wait(100); assert.deepEqual(P.errors, []); P.close();
});
