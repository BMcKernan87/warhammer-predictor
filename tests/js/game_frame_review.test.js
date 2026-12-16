"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const {JSDOM} = require("jsdom");
const fs = require("node:fs");
const {region,seconds,validBoard} = require("../../web/game_frame_review.js");
const pairs = require("./fixtures/frame_pairs.js")().cases;

test("Explicit orientation and valid time are required to interpret inputs", () => {
  assert.equal(region([.1,.2],"normal"),"left");
  assert.equal(region([.1,.2],"reversed"),"right");
  for (const x of [0,.5,1]) assert.equal(region([x,.5],""),null);
  for (const bad of [null,{},[1],[0,null],[-1,.5],[.5,NaN],[.2,1.1]]) assert.equal(region(bad,"normal"),null);
  assert.equal(seconds("[01:02:03.4]"),3723.4);
  assert.equal(seconds("0"),0);
  for (const s of ["","11:60","5.9s","-4","[3","02:02:02:02","6:04 later"]) assert.equal(seconds(s),null);
});

test("An inset uses the board's thirds and excludes all four margins", () => {
  const board = [.25,.1,.85,.9];
  assert.ok(validBoard([0,0,.1,.1]));
  assert.equal(region([.4,.5],"normal"),"centre");
  assert.equal(region([.4,.5],"normal",board),"left");
  assert.equal(region([.4,.5],"reversed",board),"right");
  assert.equal(region([.55,.5],"reversed",board),"centre");
  assert.equal(region([.85,.9],"normal",board),"right");
  assert.equal(region([.25,.1],"normal",board),"left");
  assert.equal(region([.4,.5],"",board),null);
  for (const point of [[.24,.5],[.86,.5],[.4,.09],[.4,.91]]) assert.equal(region(point,"normal",board),null);
  for (const bad of [null,{},[0,0,1],[0,0,1,1,1],[-.1,0,1,1],[0,0,1,1.1],[0,NaN,1,1],
    [.9,0,.1,1],[0,.9,1,.1],[.48,0,.52,1],[0,.48,1,.52]]) {
    assert.ok(!validBoard(bad));
    assert.equal(region([.5,.5],"normal",bad),null);
  }
});

function setup(t,game,options={}) {
  const {window:w} = new JSDOM("<main></main>",{url:"https://example.invalid",runScripts:"outside-only"});
  for (const name of ["game_map","game_map_view","game_record","game_reviews","game_frame_match","game_frame_review",
    "game_map_editor","game_stepper"])
    w.eval(fs.readFileSync(require.resolve("../../web/"+name+".js"),"utf8"));
  const $ = s => w.document.querySelector(s);
  const q = key => $("[data-frame-"+key+"]");
  const name = game === "aos" ? "Brutes" : "Immortals";
  const subject = {id:"one",name,side:"A",evidence:"Synthetic starting state",status:options.status || "active"};
  const source = {game,id:"review",source_hash:"synthetic",armies:{
    A:{faction:game === "aos" ? "Orruk Warclans" : "Necrons"},
    B:{faction:game === "aos" ? "Soulblight Gravelords" : "Orks"}},
    spatial:{version:2,observations:[],units:options.duplicate ? [subject,{...subject,id:"two"}] : [subject]},
    events:[1,2,3].map(n => ({eventId:"move-"+n,round:1,phase:"Movement",ts:options.times?.[n-1] ?? "00:0"+n,
      event:"moves",unit:name,side:"A",spatial:{unitId:"one"}}))};
  const original = JSON.stringify(source);
  const review = w.WHGameReviews.create(w.localStorage).session(source);
  const viewer = w.WHGameStepper.render($("main"),source,{review});
  t.after(() => { viewer.destroy(); w.close(); assert.equal(JSON.stringify(source),original); });
  const pair = pairs.find(p => p.game===game && p.challenge==="move");
  const files = [pair.previous,pair.current];
  const reads = [];
  let closed = 0;
  w.WHGameFrameMedia = {open:async file => ({
    kind:file.video ? "video" : "image",duration:30,destroy:()=>closed++,
    async read(time) {
      reads.push(time);
      if (options.wait) await options.wait(time);
      const i = time === null ? file.i : time > 1 && !options.stale?.(reads.length) ? 1 : 0;
      const {width,height,rgba} = files[i];
      const canvas = w.document.createElement("canvas");
      canvas.getBoundingClientRect = () => ({width,height,left:0,top:0});
      return {canvas,width,height,data:new Uint8ClampedArray(Buffer.from(rgba,"base64")),
        hash:(i ? "b" : "a").repeat(64),seconds:time};
    }
  })};
  const open = async (i,video=false) => {
    $("[data-map-editor]").open = true; q("review").open = true;
    Object.defineProperty(q("file"),"files",{configurable:true,value:[{i,video,name:"PrivateFilename.png"}]});
    await q("file").onchange();
  };
  function mark(clientX=38, clientY=63) {
    const canvas = q("photo").querySelector("canvas");
    canvas.dispatchEvent(new w.MouseEvent("click",{clientX,clientY,bubbles:true}));
  }
  function choose(k,v) { q(k).value=v; q(k).dispatchEvent(new w.Event("change",{bubbles:true})); }
  function accept() {
    q("confirm").click();
    assert.equal(q("save").disabled,false);
    q("save").click();
  }
  viewer.go(1);
  return {w,$,q,open,mark,accept,choose,review,viewer,pair,source,reads,closed:()=>closed};
}

test("Setting board corners retains a hand mark but invalidates approval and blocks margin overrides", async t => {
  const {q,open,mark,choose,review} = setup(t,"40k");
  await open(0);
  mark(95,40); choose("orientation","normal");
  assert.equal(q("region").value,"centre");
  q("confirm").click();
  assert.equal(q("save").disabled,false);
  q("bounds").click();
  assert.equal(q("confirm").checked,false);
  mark(80,12);
  q("confirm").click();
  assert.equal(q("save").disabled,true);
  mark(220,120);
  assert.equal(q("confirm").checked,false);
  choose("orientation","normal");
  assert.equal(q("region").value,"left");
  mark(50,40);
  assert.equal(q("region").value,"");
  choose("region","left"); q("confirm").click();
  assert.equal(q("save").disabled,true);
  assert.equal(review.current.edits.observations.length,0);
  q("full").click();
  assert.equal(q("confirm").checked,false);
  mark(95,40); choose("orientation","normal");
  assert.equal(q("region").value,"centre");
});

test("Keyboard corners exclude side panels and cancelling a replacement preserves the board", async t => {
  const {w,q,open,mark,choose,viewer} = setup(t,"40k");
  await open(0);
  const canvas = q("photo").querySelector("canvas");
  function press(key,n=1) {
    for (let i=0;i<n;i++) canvas.dispatchEvent(new w.KeyboardEvent("keydown",
      {key,shiftKey:key!=="Enter",bubbles:true,cancelable:true}));
  }
  q("bounds").click();
  // Move to known edges, independent of where the cursor starts.
  press("ArrowLeft",11); press("ArrowUp",11); press("ArrowRight",3); press("Enter");
  press("ArrowRight",11); press("ArrowDown",11); press("Enter");
  mark(95,40); choose("orientation","normal");
  assert.equal(q("region").value,"left");
  q("bounds").click();
  mark(2,2); mark(4,4);
  assert.equal(q("save").disabled,true);
  q("bounds").click();
  mark(95,40); choose("orientation","normal");
  assert.equal(q("region").value,"left");
  assert.equal(viewer.at(),1);
});

for (const game of ["40k","aos"]) test(game+" · a matched point uses the prior board only until reframed", async t => {
  const {w,q,open,mark,choose,accept,review,viewer,pair} = setup(t,game);
  await open(0);
  q("bounds").click();
  mark(150,122); mark(20,8);
  mark(); choose("orientation",pair.orientation);
  accept();
  viewer.go("next"); await open(1);
  assert.match(q("match").textContent,/Possible match/);
  assert.equal(q("region").value,"");
  choose("orientation",pair.orientation);
  // The synthetic token at x=115 is in the screen centre, but the board spans x=20–150.
  assert.equal(q("region").value,game==="40k" ? "right" : "left");
  q("confirm").click();
  assert.equal(q("save").disabled,false);
  if (game === "aos") {
    q("save").click();
    const [,b] = w.WHGameRecord.restore(review.backup()).edits.observations;
    assert.match(b.evidence,/Reviewed visual match.*Board.*%/);
    assert.equal(b.value,"left");
    return;
  }
  q("full").click();
  assert.equal(q("confirm").checked,false);
  choose("orientation",pair.orientation); choose("region","centre"); q("confirm").click();
  assert.equal(q("save").disabled,true);
  mark(115,28);
  assert.equal(q("region").value,"centre");
  accept();
  const [a,b] = w.WHGameRecord.restore(review.backup()).edits.observations;
  assert.match(a.evidence,/Board.*%/);
  assert.match(b.evidence,/Hand-marked frame/);
  assert.equal(b.value,"centre");
});

test("When a patch is lost, reusing the board still needs a fresh mark and approval", async t => {
  const {w,q,open,mark,choose,accept,review,viewer} = setup(t,"40k");
  await open(0);
  assert.equal(q("reuse").hidden,true);
  q("bounds").click(); mark(80,12); mark(220,120);
  mark(95,40); choose("orientation","normal"); accept();
  w.WHGameFrameMatch.match = () => ({point:null,reason:"No match."});
  viewer.go("next"); await open(1);
  assert.equal(q("reuse").hidden,false);
  q("reuse").click();
  choose("orientation","normal"); q("confirm").click();
  assert.equal(q("save").disabled,true);
  mark(95,40);
  assert.equal(q("region").value,"left");
  assert.equal(q("confirm").checked,false);
  accept();
  const [,b] = w.WHGameRecord.restore(review.backup()).edits.observations;
  assert.match(b.evidence,/Hand-marked frame.*Board/);
});

for (const game of ["40k","aos"]) test(game+" · two reviewed frames keep evidence independent and rewind safely", async t => {
  const {w,$,q,viewer,open,mark,choose,accept,review,pair,source} = setup(t,game);
  await open(0);
  mark();
  assert.equal(q("region").value,"");
  assert.equal(q("save").disabled,true);
  choose("orientation",pair.orientation);
  assert.equal(q("region").value,game==="40k" ? "left" : "right");
  assert.equal(review.current.edits.observations.length,0);
  accept();
  assert.ok(q("review").hasAttribute("data-anchor"));
  viewer.go("next"); await open(1);
  assert.match(q("match").textContent,/Possible match/);
  assert.equal(q("before").hidden,false);
  assert.ok(q("before").querySelector("canvas"));
  assert.equal(q("region").value,"");
  choose("orientation",pair.orientation);
  assert.equal(q("region").value,"centre");
  assert.equal(q("save").disabled,true);
  assert.equal(review.current.edits.observations.length,1);
  q("confirm").click();
  choose("region","right");
  assert.equal(q("confirm").checked,false);
  accept();
  const text = review.backup();
  const {edits} = w.WHGameRecord.restore(text);
  const [a,b] = edits.observations;
  assert.match(a.sourceRef,/Still.*a{64}/);
  assert.match(b.sourceRef,/Still.*b{64}/);
  assert.match(b.evidence,/a{64}.*Region adjusted/);
  assert.equal(b.precision,"region"); assert.equal(b.provenance,"user-estimate");
  assert.equal(b.occurredAtEventId,"move-2"); assert.equal(b.availableAtEventId,"move-2");
  assert.equal(b.value,"right");
  assert.doesNotMatch(text+JSON.stringify(w.localStorage),/PrivateFilename|rgba|canvas|data:image|blob:/);
  const rec = w.WHGameRecord;
  assert.equal(rec.reconcile(source,structuredClone(source),edits).edits.observations.length,2);
  const changed = structuredClone(source);
  changed.events[1].ts = "00:09";
  assert.equal(rec.reconcile(source,changed,edits).unresolved.length,1);
  viewer.go("prev");
  assert.doesNotMatch($("main").innerHTML,/b{64}|Reviewed visual match/);
  assert.equal(q("before").hidden,true);
  assert.equal($("[data-frame-photo] canvas"),null);
  viewer.go("first");
  assert.doesNotMatch($("main").innerHTML,/a{64}|b{64}/);
});

test("Repeated names require an explicit choice and a separate confirmation of return", async t => {
  const {q,open,mark,choose,accept,review,$} = setup(t,"aos",{duplicate:true,status:"destroyed"});
  await open(0); mark(); choose("orientation","normal");
  assert.equal(q("unit").value,"");
  choose("unit","two");
  q("confirm").click();
  assert.equal(q("save").disabled,true);
  assert.equal(review.current.edits.observations.length,0);
  q("active").click();
  accept();
  const [status,position] = review.current.edits.observations;
  assert.equal(status.kind,"status"); assert.equal(status.value,"active");
  assert.equal(position.subjectId,"two"); assert.equal(position.kind,"position");
  assert.notEqual(status.id,position.id);
  $("[data-map-undo]").click();
  assert.equal(review.current.edits.observations.length,0);
  assert.ok(!q("review").hasAttribute("data-anchor"));
  $("[data-map-redo]").click();
  assert.equal(review.current.edits.observations.length,2);
});

test("Video rejects future offsets, releases the clip and blocks reuse in a pending guess", async t => {
  const {q,viewer,open,mark,choose,accept,reads,closed,$,review} = setup(t,"40k");
  await open(0,true);
  q("time").value="1.1"; await q("read").onclick();
  assert.deepEqual(reads,[]);
  q("time").value="1"; await q("read").onclick();
  mark(); choose("orientation","normal"); accept();
  assert.equal(closed(),0);
  viewer.go("next");
  assert.equal(q("time").value,"2");
  await q("read").onclick();
  assert.deepEqual(reads,[1,2]);
  choose("orientation","reversed"); q("confirm").click();
  assert.equal(q("save").disabled,true);
  q("skip").click();
  assert.equal(closed(),1);
  assert.equal(review.current.edits.observations.length,1);
  assert.match(review.current.edits.observations[0].sourceRef,/Video 1s/);
  $("[data-step-guess]").click(); viewer.go("next");
  assert.equal(q("review"),null);
  assert.equal(viewer.at(),2);
});

test("A delayed decoder cannot populate a different action or save a stale edit", async t => {
  const {w,viewer,open,q,review} = setup(t,"40k");
  let finish, released = false;
  w.WHGameFrameMedia.open = () => new Promise(resolve => { finish = resolve; });
  const loading = open(0);
  viewer.go("next");
  finish({destroy:()=>{ released=true; }});
  await loading;
  assert.equal(released,true);
  assert.equal(q("body").hidden,true);
  assert.equal(review.current.edits.observations.length,0);
});

async function missed(t,game,options={}) {
  const ui = setup(t,game,{times:["00:01","00:05","00:09"],...options});
  const {w,q,open,mark,choose,accept,viewer,pair} = ui;
  const calls = [];
  w.WHGameFrameMotion = {
    times:(start,end) => start===1 && end===5 ? [2,3,4] : [],
    recover:(frames,point,board) => {
      calls.push({frames,point,board});
      return options.result || {point:[.55,.4]};
    }
  };
  w.WHGameFrameMatch.match = () => ({point:null,reason:"No match."});
  await open(0,true);
  await q("read").onclick();
  if (options.inset) { q("bounds").click(); mark(20,12); mark(160,120); }
  mark(); choose("unit","one"); choose("orientation",pair.orientation); accept();
  viewer.go("next");
  ui.$("[data-map-editor]").open = true;
  q("review").open = true;
  await q("read").onclick();
  return {...ui,calls};
}

for (const game of ["40k","aos"]) test(game+" · the interval is opt-in and an approved match cannot seed another", async t => {
  const {q,choose,accept,reads,viewer,pair,calls,review,w,closed} = await missed(t,game,{inset:true});
  assert.deepEqual(reads,[1,5]);
  assert.equal(q("track").disabled,true);
  choose("orientation",pair.orientation);
  assert.equal(q("track").disabled,true);
  q("reuse").click();
  assert.equal(q("track").hidden,false);
  assert.equal(q("track").disabled,false);
  q("confirm").click();
  await q("track").onclick();
  assert.deepEqual(reads,[1,5,2,3,4]);
  assert.equal(calls.length,1);
  assert.equal(calls[0].frames.length,5);
  assert.equal(calls[0].point[0],38/240);
  assert.equal(calls[0].board[0],20/240);
  assert.equal(q("strip").querySelectorAll("canvas").length,3);
  assert.match(q("strip").textContent,/2s.*3s.*4s/);
  const previews = q("strip").querySelectorAll("button");
  previews[0].click(); previews[1].click();
  assert.equal(previews[0].getAttribute("aria-pressed"),"false");
  assert.equal(previews[1].getAttribute("aria-pressed"),"true");
  assert.deepEqual(reads,[1,5,2,3,4]);
  assert.equal(q("region").value,game==="40k" ? "right" : "left");
  assert.equal(q("confirm").checked,false);
  assert.equal(q("save").disabled,true);
  assert.equal(review.current.edits.observations.length,1);
  accept();
  const backup = review.backup();
  const [,b] = w.WHGameRecord.restore(backup).edits.observations;
  assert.match(b.evidence,/Reviewed visual match.*Video 1–5s.*3 intermediate samples/);
  assert.doesNotMatch(backup,/PrivateFilename|rgba|canvas|data:image|blob:/);
  assert.equal(b.kind,"position");
  assert.equal(closed(),1);
  viewer.go("next");
  assert.equal(q("video").hidden,true);
  assert.equal(q("track").hidden,true);
  assert.equal(q("strip").childElementCount,0);
});

test("A stale video seek retries just the requested time once and never tracks identical frames", async t => {
  const retry = await missed(t,"40k",{stale:n=>n===2});
  assert.deepEqual(retry.reads,[1,5,5]);
  assert.equal(retry.q("track").hidden,false);
  const same = await missed(t,"40k",{stale:()=>true});
  assert.deepEqual(same.reads,[1,5,5]);
  assert.equal(same.q("track").hidden,true);
  assert.equal(same.q("save").disabled,true);
});

test("Ambiguous squads need an explicit choice and uncertain placement remains manual", async t => {
  const {q,choose,mark,accept,review} = await missed(t,"40k",{
    duplicate:true,result:{point:null,reason:"Multiple possible destinations."}
  });
  choose("orientation","normal");
  assert.equal(q("unit").value,"");
  choose("unit","two");
  assert.equal(q("track").disabled,true);
  choose("unit","one");
  await q("track").onclick();
  assert.match(q("match").textContent,/Multiple possible destinations/);
  assert.equal(q("region").value,"");
  q("confirm").click();
  assert.equal(q("save").disabled,true);
  mark(130,60); accept();
  assert.match(review.current.edits.observations[1].evidence,/Hand-marked frame/);
});

test("A replacement clip, wrong orientation or out-of-window view cannot trigger sample reads", async t => {
  const {q,choose,open,reads} = await missed(t,"40k");
  choose("orientation","reversed");
  assert.equal(q("track").disabled,true);
  await q("track").onclick();
  q("time").value="6";
  await q("read").onclick();
  assert.equal(q("track").hidden,true);
  assert.deepEqual(reads,[1,5]);
  await open(1,true);
  await q("read").onclick();
  choose("orientation","normal");
  assert.equal(q("track").hidden,true);
  assert.deepEqual(reads,[1,5,5]);
});

for (const interrupt of ["rewind","forget","time","mark","close","replace"]) test("Pending interval cancelled on "+interrupt, async t => {
  let resolve;
  const {$,q,choose,viewer,reads,review,calls,mark,open} = await missed(t,"40k",{
    wait:time => time === 2 ? new Promise(r => { resolve=r; }) : null
  });
  choose("orientation","normal");
  const pending = q("track").onclick();
  const strip = q("strip");
  assert.match(q("progress").textContent,/sample 1/);
  assert.equal(q("confirm").disabled,true);
  if (interrupt==="rewind") viewer.go("prev");
  if (interrupt==="forget") q("clear").click();
  if (interrupt==="time") { q("time").value="4"; q("time").oninput(); }
  if (interrupt==="mark") mark(90,60);
  if (interrupt==="close") $("[data-map-editor]").open = false;
  if (interrupt==="replace") await open(1,true);
  resolve();
  await pending;
  assert.deepEqual(reads,[1,5,2]);
  assert.equal(strip.childElementCount,0);
  assert.equal(calls.length,0);
  assert.equal(review.current.edits.observations.length,1);
  if (interrupt==="mark") assert.match(q("match").textContent,/Your mark/);
});
