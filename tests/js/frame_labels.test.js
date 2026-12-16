"use strict";
const test = require("node:test"), assert = require("node:assert/strict"), fs = require("node:fs");
const {JSDOM} = require("jsdom");
const {run} = require("../../tools/frame_benchmark.js");
const fixtures = require("./fixtures/frame_pairs.js")().cases;

test("Private labels round-trip through the evaluator without passing source names or seeing matcher output", async t => {
  const html = fs.readFileSync(require.resolve("../../tools/frame_labels.html"),"utf8");
  const {window:w} = new JSDOM(html,{runScripts:"outside-only"});
  t.after(() => w.close());
  const q = sel => w.document.querySelector(sel);
  for (const s of w.document.querySelectorAll("script[src]")) {
    const file = s.getAttribute("src");
    assert.match(file,/^(\.\.\/web\/game_(frame_(match|media|review)|import)|frame_benchmark)\.js$/);
    w.eval(fs.readFileSync(require.resolve("../../tools/"+file),"utf8"));
  }
  w.eval(q("script:not([src])").textContent);
  let exported;
  w.Blob = Blob;
  w.URL.createObjectURL = blob => { exported = blob; return "blob:labels"; };
  w.HTMLAnchorElement.prototype.click = () => {};
  w.WHGameFrameMedia = {open:async ({image:{width,height,rgba}}) => ({kind:"image",
    read:async () => ({canvas:w.document.createElement("canvas"),width,height,data:Buffer.from(rgba,"base64")})})};

  async function label(row) {
    for (const id of ["previous","current"]) {
      const el = q("#"+id+" [type=file]");
      Object.defineProperty(el,"files",{configurable:true,value:[{name:"private-name",image:row[id]}]});
      await el.onchange();
      const coords = id === "previous" ? row.point : row.expected?.box;
      w.document.querySelectorAll("#"+id+" .coords input").forEach((field,i) => {
        if (coords) field.value = String(100*coords[i]);
      });
    }
    for (const id of ["game","challenge","orientation"]) q("#"+id).value = row[id] || "unknown";
    q("#region").value = row.expected?.region || "none";
    q("#add").click();
  }
  q("#manualTime").value = "5";
  const row = structuredClone(fixtures[0]);
  row.expected.region = "right";
  await label(row);
  assert.match(q("#message").textContent,/both reviews/);
  assert.equal(q("#export").disabled,true);
  const edges = [...w.document.querySelectorAll("#board input")];
  function enterBounds(...values) {
    edges.forEach((e,i) => { e.value = values[i] ?? ""; e.dispatchEvent(new w.Event("input")); });
  }
  q("#manualEdits").value = "1";
  q("#assistedTime").value = "8";
  q("#assistedEdits").value = "0";
  for (const invalid of [[6],[23,8,62,86],[6,8,33,86]]) {
    enterBounds(...invalid);
    q("#add").click();
    assert.match(q("#message").textContent,/board edges/);
    assert.equal(q("#export").disabled,true);
  }
  enterBounds(6,8,62,86);
  assert.equal(w.document.querySelectorAll(".inset:not([hidden])").length,2);
  q("#add").click();
  assert.ok(edges.every(e => !e.value));
  assert.equal(w.document.querySelectorAll(".inset:not([hidden])").length,0);
  await label(fixtures.find(p => p.game === "aos" && p.challenge === "unoriented"));
  await label(fixtures[1]);
  assert.equal(w.document.querySelectorAll("li").length,3);
  q("li:last-child button").click();
  q("#export").click();
  const raw = await exported.text(), report = run(JSON.parse(raw));
  assert.doesNotMatch(raw,/private-name/);
  const [inset,plain] = JSON.parse(raw).cases;
  assert.deepEqual(inset.board,[.06,.08,.62,.86]);
  assert.deepEqual(inset.previous,row.previous);
  assert.deepEqual(inset.current,row.current);
  assert.ok(!("board" in plain));
  assert.equal(report.overall.cases,2);
  assert.equal(report.byGame["40k"].correct,1);
  assert.equal(report.byGame.aos.withheld,1);
  assert.deepEqual(report.measuredBurden,{pairedCases:1,manual:{seconds:5,edits:1},assisted:{seconds:8,edits:0}});
  assert.equal(q("#results").textContent,"");
  q("#finish").click();
  assert.match(q("#results").textContent,/1 of 2 pairs/);
  assert.equal(q("li button").disabled,true);
  q("#summary").click();
  const summary = await exported.text();
  assert.doesNotMatch(summary,/private-name|rgba|pixels|pair-1|board/);
  assert.deepEqual(JSON.parse(summary),report);
  q("li button").click(); q("li button").click();
  assert.equal(q("#export").disabled,false);
  q("#export").click();
  assert.equal(await exported.text(),raw);
});
