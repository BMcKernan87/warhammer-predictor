"use strict";
const test = require("node:test"), assert = require("node:assert/strict"), fs = require("node:fs");
const {JSDOM} = require("jsdom");

function setup(t) {
  const html = fs.readFileSync(require.resolve("../../tools/movement_scan.html"),"utf8");
  const {window:w} = new JSDOM(html,{runScripts:"outside-only"});
  t.after(() => w.close());
  const q = selector => w.document.querySelector(selector);
  for (const script of w.document.querySelectorAll("script[src]")) {
    const path = script.getAttribute("src");
    assert.match(path,/^\.\.\/web\/game_(frame_(media|review|motion|scan|queue)|import)\.js$/);
    w.eval(fs.readFileSync(require.resolve("../../tools/"+path),"utf8"));
  }
  w.eval(q("script:not([src])").textContent);
  const file = async f => {
    Object.defineProperty(q("#clip"),"files",{configurable:true,value:[f]});
    await q("#clip").onchange();
  };
  let download;
  w.URL.createObjectURL = blob => { download = blob; return "blob:private"; };
  w.HTMLAnchorElement.prototype.click = () => {};
  return {w,q,file,download:() => download?.text()};
}

function page(t) {
  const api = setup(t), {w,q,file} = api;
  w.Blob = Blob;
  const reads = [], scans = [];
  const reader = {kind:"video",duration:80,destroy() { this.closed = true; },async read(seconds) {
    reads.push(seconds);
    const canvas = w.document.createElement("canvas");
    canvas.getBoundingClientRect = () => ({left:80,top:30,width:400,height:200});
    return {canvas,seconds,hash:"sensitive digest"};
  }};
  w.WHGameFrameMedia.open = async () => reader;
  w.WHGameFrameScan.scan = async params => {
    scans.push(params);
    const item = {from:[.4,.4],to:[.6,.5],label:"sensitive"};
    return {samples:30,candidates:[{...item,start:6,end:13},{...item,start:15,end:23.5}]};
  };
  const upload = () => file({name:"private-video.mp4"});
  async function start() {
    await upload();
    q("#referenceTime").value = "00:12.5";
    await q("#showReference").onclick();
  }
  async function run() {
    assert.equal(q("[data-scan-run]").disabled,true);
    q("[data-scan-confirm]").click();
    await q("[data-scan-run]").onclick();
  }
  return {...api,reads,scans,reader,upload,start,run};
}

test("local scanner enforces the blind filename guard before reading any frames", async t => {
  const {w,q,file} = setup(t);
  const [held] = w.WHGameImport.HELD_OUT;
  await file(new w.File(["synthetic"],held+".mp4"));
  assert.match(q("#message").textContent,/blind evaluation/);
  assert.ok(q("#referenceControls").hidden && q("#board").hidden);
  assert.equal(q("[data-frame-scan]"),null);
});

test("standalone scan uses the selected board and exports only remaining timestamps", async t => {
  const {q,reads,scans,start,run,download} = page(t);
  await start();
  assert.deepEqual(reads,[12.5]);
  const pick = (clientX,clientY) => q("#photo canvas").onclick({clientX,clientY});
  pick(400,210);
  assert.equal(q("#queueHost").hidden,true);
  pick(390,200);
  assert.match(q("#selection").textContent,/10%/);
  pick(160,50);
  assert.equal(q("#outline").hidden,false);
  await run();
  assert.deepEqual([...scans[0].board],[.2,.1,.8,.9]);
  assert.equal(scans[0].reference.seconds,12.5);
  assert.ok(scans[0].end<80);
  assert.deepEqual(reads,[12.5,6,13]);
  assert.equal(q("[data-scan-use]").hidden,true);
  await q("[data-scan-dismiss]").onclick();
  assert.deepEqual(reads.slice(-2),[15,23.5]);
  q("#export").click();
  assert.deepEqual(JSON.parse(await download()),{format:"pip-movement-times-v1",intervals:[{start:15,end:23.5}]});
  pick(280,130);
  assert.ok(q("#download").hidden && q("#export").disabled);
  q("#cancelCorner").click();
  assert.ok(!q("#download").hidden && !q("#export").disabled);
  q("#whole").click();
  assert.ok(q("#outline").hidden && q("#export").disabled);
  assert.equal(q("[data-scan-select]").options.length,0);
  await run();
  assert.deepEqual([...scans[1].board],[0,0,1,1]);
  q("[data-scan-clear]").click();
  assert.ok(q("#download").hidden && q("#export").disabled);
});

test("keyboard board marking and a changed reference clear stale suggestions", async t => {
  const {w,q,start,run,scans,reads,reader} = page(t);
  await start();
  const key = key => q("#photo canvas").dispatchEvent(new w.KeyboardEvent("keydown",{key,shiftKey:true}));
  key("Enter"); key("Escape");
  assert.ok(!q("#queueHost").hidden && q("#corner").hidden);
  key("ArrowLeft"); key("ArrowUp"); key("Enter");
  key("ArrowRight"); key("ArrowRight"); key("ArrowDown"); key("ArrowDown"); key("Enter");
  await run();
  assert.deepEqual([...scans[0].board],[.4,.4,.6,.6]);
  q("#referenceTime").value="01:20";
  q("#referenceTime").dispatchEvent(new w.Event("input"));
  assert.equal(q("[data-frame-scan]"),null);
  assert.ok(q("#board").hidden && q("#export").disabled);
  await q("#showReference").onclick();
  assert.deepEqual(reads,[12.5,6,13]);
  assert.match(q("#message").textContent,/within the video/);
  q("#forget").click();
  assert.ok(reader.closed);
  assert.equal(q("canvas"),null);
});

test("forgetting a clip while reading its reference cannot revive an old preview", async t => {
  const {w,q,reader,upload} = page(t);
  await upload();
  let finish;
  reader.read = () => new Promise(resolve => { finish=resolve; });
  const reading = q("#showReference").onclick();
  q("#forget").click();
  finish({seconds:0,canvas:w.document.createElement("canvas")});
  await reading;
  assert.ok(reader.closed && q("#referenceControls").hidden);
  assert.equal(q("canvas"),null);
  assert.equal(q("[data-frame-scan]"),null);
});

test("replacing a video cancels a pending scan and discards its late completion", async t => {
  const {w,q,reader,start,run,upload,download} = page(t);
  await start();
  let finish,signal;
  w.WHGameFrameScan.scan = params => {
    signal = params.signal;
    return new Promise(resolve => { finish=resolve; });
  };
  const scan = run();
  assert.ok(q("#showReference").disabled);
  w.WHGameFrameMedia.open = async () => ({...reader,duration:4});
  await upload();
  assert.ok(signal.aborted && reader.closed);
  finish({samples:20,candidates:[{start:10,end:12,from:[.5,.5],to:[.7,.7]}]});
  await scan;
  assert.equal(q("[data-frame-scan]"),null);
  assert.match(q("#message").textContent,/longer than four seconds/);
  q("#export").click();
  assert.equal(download(),undefined);
});
