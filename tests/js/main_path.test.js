// The way from a pasted list to the table (evaluation of 24 December 2026): the list names its army, a reload keeps it, the
// saved army opens when nothing else is kept, and the table view can be reached.
"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const {open} = require("./fixtures/page.js");
const type = async (p, side, text) => { const e = p.q("#l" + side); e.value = text; e.dispatchEvent(new p.w.Event("input", {bubbles: true})); await p.wait(450); await p.run("refreshMatches()"); await p.wait(20); };
const NEC = "My list\nNecrons\nAwakened Dynasty\n\n10 Immortals";
const stored = p => ({"wh-last-setup-v1": p.w.localStorage.getItem("wh-last-setup-v1")});

test("a pasted list sets its army, can be changed back, and survives a reload", async () => {
  const p = await open();
  assert.equal(p.w.localStorage.getItem("wh-last-setup-v1").includes("Boyz"), false, "the sample is not kept");
  await type(p, "a", NEC);
  assert.equal(p.q("#fa").value, "Necrons"); assert.equal(p.run('detVal($("#da"))'), "Awakened Dynasty");
  assert.equal(p.q("#ma").value, "Take and Hold", "the detachment's own force disposition");
  assert.match(p.q("#armyset-a").textContent, /Army set to Necrons/); assert.equal(p.run("MATCH.a.found.length"), 1);
  const keep = stored(p);
  p.q("#armyset-a button").click(); await p.wait(60);
  assert.equal(p.q("#fa").value, "Orks"); assert.equal(p.q("#armyset-a").hidden, true);
  await type(p, "a", NEC + "\n");
  assert.equal(p.q("#fa").value, "Orks", "the player's choice stands");
  p.close();
  const again = await open({storage: keep});
  assert.equal(again.q("#fa").value, "Necrons"); assert.equal(again.q("#la").value, NEC);
  assert.deepEqual(again.errors, []); again.close();
});

test("the trained army opens as Army A, and the table view shows its game", async () => {
  const p = await open({hash: "#today"});
  p.run('WHRecord.saveArmy({game:"40k",faction:"Necrons",detachments:"Hypercrypt Legion",text:"10 Immortals"})');
  const record = {"pip-record-v2": p.w.localStorage.getItem("pip-record-v2")}; p.close();
  const n = await open({hash: "#today", storage: record}); await n.wait(300);
  assert.equal(n.q("#fa").value, "Necrons"); assert.equal(n.q("#la").value, "10 Immortals");
  const links = [...n.d.querySelectorAll('#pip-session a[href="#table"]')];
  assert.equal(links.length, 1); assert.match(links[0].textContent, /At the table/);
  n.w.location.hash = "#table"; await n.wait(50);
  assert.equal(n.q("#pip-tabletop").hidden, false);
  n.q("[data-tt-start]").click(); await n.wait(50);
  assert.equal(n.run('WHRecord.games("40k").length'), 1);
  assert.match(n.run('WHTabletop.link(WHRecord,"40k")'), /Opens today's game/);
  assert.deepEqual(n.errors, []); n.close();
});
