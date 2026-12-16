"use strict";
const test = require("node:test"), assert = require("node:assert/strict"), fs = require("node:fs");
const {JSDOM} = require("jsdom");
const {run} = require("../../tools/frame_benchmark.js");
const fixtures = require("./fixtures/frame_pairs.js")().cases;

function setup(t) {
  const html = fs.readFileSync(require.resolve("../../tools/frame_labels.html"),"utf8");
  const {window:w} = new JSDOM(html,{runScripts:"outside-only"});
  t.after(() => w.close());
  const q = sel => w.document.querySelector(sel);
  for (const s of w.document.querySelectorAll("script[src]")) {
    const file = s.getAttribute("src");
    assert.match(file,/^(\.\.\/web\/game_(frame_(match|media|review|motion|identity)|import)|frame_benchmark)\.js$/);
    w.eval(fs.readFileSync(require.resolve("../../tools/"+file),"utf8"));
  }
  w.eval(q("script:not([src])").textContent);
  let exported;
  w.Blob = Blob;
  w.URL.createObjectURL = blob => { exported = blob; return "blob:labels"; };
  w.HTMLAnchorElement.prototype.click = () => {};
  return {w,q,download:()=>exported.text()};
}

test("Private labels round-trip through the evaluator without passing source names or seeing matcher output", async t => {
  const {w,q,download} = setup(t);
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
  const raw = await download(), report = run(JSON.parse(raw));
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
  const summary = await download();
  assert.doesNotMatch(summary,/private-name|rgba|pixels|pair-1|board/);
  assert.deepEqual(JSON.parse(summary),report);
  q("li button").click(); q("li button").click();
  assert.equal(q("#export").disabled,false);
  q("#export").click();
  assert.equal(await download(),raw);
});

test("Video intervals require the same clip, support cancellation and stay blind until evaluation", async t => {
  const {w,q,download} = setup(t);
  const row = fixtures.find(r => r.challenge==="occlusion");
  let pending, mismatch = true, delay, tried = 0, closed = 0;
  const reads = [];
  w.WHGameFrameMotion.recover = () => { tried++; return {point:null}; };
  w.WHGameFrameMedia = {open:async file => ({
    kind:"video",duration:35,destroy:()=>closed++,
    async read(seconds) {
      if (delay) await new Promise(done => { pending = done; delay(); });
      reads.push(seconds);
      const {width,height,rgba} = seconds === 3 ? row.current : row.previous;
      const hash = seconds === 3 && file.slot==="previous" && mismatch ? "other" : "preview-"+seconds;
      return {canvas:w.document.createElement("canvas"),width,height,data:Buffer.from(rgba,"base64"),seconds,hash};
    }
  })};
  for (const slot of ["previous","current"]) {
    const file = q("#"+slot+" [type=file]");
    Object.defineProperty(file,"files",{value:[{name:"private.mp4",slot}]});
    await file.onchange();
    q("#"+slot+" [type=number]").value = slot==="previous" ? "1" : "3";
    await q("#"+slot+" button").onclick();
  }
  w.document.querySelectorAll("#previous .coords input").forEach((input,i) => input.value = row.point[i]*100);
  q("#game").value = row.game;
  q("#challenge").value = row.challenge;
  q("#orientation").value = "unknown";
  q("#region").value = "none";
  q("#between").checked = true;
  await q("#add").onclick();
  assert.match(q("#message").textContent,/confirmed orientation/);
  q("#orientation").value = row.orientation;
  await q("#add").onclick();
  assert.match(q("#message").textContent,/same video/);
  mismatch = false;
  for (const stop of [()=>q("#cancel").click(),()=>q("#region").dispatchEvent(new w.Event("change"))]) {
    const started = new Promise(resolve => { delay = resolve; });
    const done = q("#add").onclick();
    await started;
    assert.equal(q("#add").disabled,true);
    stop();
    pending();
    await done;
    assert.match(q("#message").textContent,/cancelled/);
    assert.equal(q("#export").disabled,true);
    assert.equal(q("#add").disabled,false);
  }
  reads.length = 0;
  delay = false;
  await q("#add").onclick();
  assert.deepEqual(reads,[1,3,1.5,2,2.5]);
  assert.equal(closed,4);
  assert.equal(q("#between").checked,false);
  assert.match(q("li").textContent,/3 intermediate frames/);
  q("#export").click();
  const text = await download();
  assert.doesNotMatch(text,/private.mp4|preview-/);
  assert.deepEqual(JSON.parse(text).cases[0].between,Array(3).fill(row.previous));
  assert.ok(!("identity" in JSON.parse(text).cases[0]));
  assert.equal(tried,0);
  q("#finish").click();
  assert.equal(tried,1);
  assert.match(q("#results").textContent,/0 additional hints/);
  q("#summary").click();
  const summary = await download();
  assert.equal(JSON.parse(summary).motion.attempts,1);
  assert.doesNotMatch(summary,/rgba|between|private.mp4/);
});

test("Check squad identity samples a single clip, previews an earlier rival and exports only intended fields", async t => {
  const {w,q,download} = setup(t);
  const row = fixtures.find(r => r.challenge==="hold" && r.game==="aos");
  const reads = [];
  let checks = 0, mismatch = true;
  w.WHGameFrameIdentity.check = () => { checks++; return {point:null,cut:true}; };
  w.WHGameFrameMedia = {open:async file => ({
    kind:"video",duration:100,destroy(){},
    async read(seconds) {
      reads.push(seconds);
      const {width,height,rgba} = seconds === 26 ? row.current : row.previous;
      const hash = seconds === 26 && file.slot==="previous" && mismatch ? "other" : "preview-"+seconds;
      return {canvas:w.document.createElement("canvas"),width,height,data:Buffer.from(rgba,"base64"),seconds,hash};
    }
  })};
  for (const slot of ["previous","current"]) {
    const file = q("#"+slot+" [type=file]");
    Object.defineProperty(file,"files",{value:[{name:"private.mp4",slot}]});
    await file.onchange();
    q("#"+slot+" [type=number]").value = slot==="previous" ? "1" : "26";
    await q("#"+slot+" button").onclick();
  }
  w.document.querySelectorAll("#previous .coords input").forEach((input,i) => input.value = row.point[i]*100);
  w.document.querySelectorAll("#board input").forEach((field,i) => field.value = [10,8,95,92][i]);
  q("#game").value = row.game;
  q("#challenge").value = "cut";
  q("#region").value = "none";
  q("#orientation").value = "unknown";
  q("#between").click(); q("#identity").click();
  assert.equal(q("#between").checked,false);
  assert.equal(q("#other").hidden,false);
  await q("#add").onclick();
  assert.match(q("#message").textContent,/confirmed orientation.*1.5–90/);
  q("#orientation").value = row.orientation;
  function mark(x,y) {
    for (const [key,value] of [["X",x],["Y",y]]) {
      const field = q("#other"+key);
      field.value = value ?? ""; field.dispatchEvent(new w.Event("input"));
    }
  }
  for (const [x,y] of [[25],[16,46],[4,50],[104,50]]) {
    mark(x,y);
    await q("#add").onclick();
    assert.match(q("#message").textContent,/separate similar squad/);
  }
  mark(60,55);
  assert.equal(q("#previous #otherMark").hidden,false);
  assert.equal(q("#otherMark").style.left,"60%");
  assert.equal(q("#current #otherMark"),null);
  q("#between").click();
  assert.equal(q("#identity").checked,false);
  assert.equal(q("#other").hidden,true);
  assert.equal(q("#otherMark").hidden,true);
  assert.equal(q("#otherX").value,"");
  q("#identity").click();
  await q("#add").onclick();
  assert.match(q("#message").textContent,/same video/);
  mismatch = false;
  reads.length = 0;
  mark(60,55);
  await q("#add").onclick();
  const times = [...w.WHGameFrameIdentity.times(1,26)];
  assert.deepEqual(reads,[1,26,...times]);
  assert.match(q("li").textContent,/Squad identity check/);
  assert.equal(q("#identity").checked,false);
  assert.equal(q("#otherY").value,"");
  assert.equal(q("#otherMark").hidden,true);
  assert.equal(checks,0);
  q("#export").click();
  const text = await download(), [pair] = JSON.parse(text).cases;
  assert.doesNotMatch(text,/private.mp4|preview-/);
  assert.deepEqual(pair.other,[.6,.55]);
  assert.equal(pair.identity,true);
  assert.equal(pair.between.length,times.length);
  q("#finish").click();
  assert.equal(checks,1);
  assert.match(q("#results").textContent,/Location hints · 0. Abstentions · 1/);
  q("#summary").click();
  const summary = await download();
  assert.equal(JSON.parse(summary).identity.withheld,1);
  assert.doesNotMatch(summary,/rgba|between|private.mp4|other|motion|pair-1/);
});
