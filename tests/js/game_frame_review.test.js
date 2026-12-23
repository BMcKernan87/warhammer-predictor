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
  w.WHGameFrameIdentity = options.identity;
  if (options.scan) {
    w.WHGameFrameScan = {scan:options.scan};
    w.eval(fs.readFileSync(require.resolve("../../web/game_frame_queue.js"),"utf8"));
  }
  const viewer = w.WHGameStepper.render($("main"),source,{review});
  t.after(() => { viewer.destroy(); w.close(); assert.equal(JSON.stringify(source),original); });
  const pair = pairs.find(p => p.game===game && p.challenge==="move");
  const files = [pair.previous,pair.current];
  const reads = [];
  let closed = 0;
  w.WHGameFrameMedia = {open:async file => ({
    kind:file.video ? "video" : "image",duration:options.duration ?? 30,destroy:()=>closed++,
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
  assert.equal(q("verification").hidden,false);
  q("confirm").click();
  assert.equal(q("save").disabled,true);
  q("confirm").click();
  q("verify").click();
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

test("An uncertain motion result still allows a manual placement", async t => {
  const {q,choose,mark,accept,review} = await missed(t,"40k",{
    result:{point:null,reason:"Multiple possible destinations."}
  });
  choose("orientation","normal");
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

const separated = (a,b,h) => Math.hypot((a[0]-b[0])*240,(a[1]-b[1])*h)>=10;

test("The other mark stays inside the board and can be cancelled or cleared independently", async t => {
  const {w,q,open,choose,mark,accept,review} = setup(t,"40k",{identity:{separated}});
  await open(0,true); await q("read").onclick();
  q("bounds").click(); mark(20,12); mark(200,120);
  mark(); choose("orientation","normal");
  const canvas = q("photo").querySelector("canvas");
  const press = key => canvas.dispatchEvent(new w.KeyboardEvent("keydown",{key,shiftKey:true,bubbles:true}));
  q("confirm").click();
  q("other").click();
  assert.equal(q("confirm").checked,false);
  mark(210,60);
  assert.equal(q("other-clear").hidden,true);
  assert.equal(q("region").disabled,true);
  press("ArrowRight"); press("Enter");
  assert.equal(q("other-clear").hidden,false);
  const x = q("other-dot").style.left;
  assert.notEqual(x,q("dot").style.left);
  q("other").click(); press("ArrowRight"); press("Escape");
  assert.equal(q("other-dot").style.left,x);
  q("other-clear").click();
  assert.equal(q("other-dot").hidden,true);
  assert.equal(q("dot").hidden,false);
  assert.equal(q("region").value,"left");
  accept();
  assert.doesNotMatch(review.current.edits.observations[0].evidence,/other squad/i);
});

async function identityPair(t,game,options={}) {
  const calls = [];
  const times = (a,b) => [1,2,3].map(i=>a+(b-a)*i/4);
  const identity = {
    times:(a,b) => b-a>=1.5 && b-a<=90 ? times(a,b) : [],
    separated,
    check:(frames,point,board,other) => {
      calls.push({frames,point,board,other});
      return {point:options.reject ? null : point,reason:"Check the cut.",cut:true,away:1,returned:3};
    }
  };
  const ui = setup(t,game,{times:["00:01","00:21","00:28"],...options,identity});
  const {w,q,open,viewer,choose,mark,pair,accept} = ui;
  w.WHGameFrameMotion = {
    times:(a,b) => b-a<=15 ? times(a,b) : [],
    recover:() => assert.fail("A lookalike cannot bypass verification by using motion recovery")
  };
  // Even when both endpoint patches look alike, the gap may be unsafe.
  w.WHGameFrameMatch.match = () => ({point:[.6,.45],reason:"Same patch."});
  await open(0,true); await q("read").onclick();
  if (options.inset) { q("bounds").click(); mark(20,12); mark(200,120); }
  mark(); choose("orientation",pair.orientation);
  if (options.duplicate) choose("unit","two");
  if (options.other) {
    q("other").click(); mark(39,63);
    assert.equal(q("other-clear").hidden,true);
    q("confirm").click();
    assert.equal(q("save").disabled,true);
    mark(180,68);
    assert.equal(q("other-clear").hidden,false);
    assert.equal(q("other-dot").hidden,false);
    assert.equal(q("confirm").checked,false);
  }
  if (options.duplicate) q("verify").click();
  accept();
  viewer.go("next");
  ui.$("[data-map-editor]").open = true; q("review").open = true;
  await q("read").onclick();
  return {...ui,calls};
}

for (const game of ["40k","aos"]) test(game+" · check both marks after a camera cut and verify the original squad", async t => {
  const {w,q,choose,accept,viewer,pair,review,reads,calls} = await identityPair(t,game,{other:true,duplicate:true,inset:true});
  assert.equal(q("unit").value,"");
  assert.equal(q("dot").hidden,true);
  assert.equal(q("prior-other").hidden,false);
  choose("orientation",pair.orientation);
  choose("unit","one");
  assert.equal(q("identity").disabled,true);
  choose("unit","two");
  assert.equal(q("track").disabled,true);
  assert.equal(q("identity").hidden,false);
  assert.equal(q("identity").disabled,true);
  q("reuse").click();
  assert.equal(q("identity").disabled,false);
  assert.deepEqual(reads,[1,21]);
  await q("identity").onclick();
  assert.deepEqual(reads,[1,21,6,11,16]);
  assert.equal(calls.length,1);
  assert.equal(calls[0].frames.length,5);
  assert.deepEqual([...calls[0].board],[20/240,12/136,200/240,120/136]);
  assert.deepEqual([...calls[0].other],[180/240,68/136]);
  assert.deepEqual([...calls[0].point],[38/240,63/136]);
  assert.equal(q("region").value,game==="40k" ? "left" : "right");
  assert.equal(q("verification").hidden,false);
  assert.equal(q("verify").checked,false);
  assert.equal(q("confirm").checked,false);
  q("confirm").click();
  assert.equal(q("save").disabled,true);
  assert.equal(review.current.edits.observations.length,1);
  q("confirm").click(); q("verify").click(); accept();
  const backup = review.backup();
  const [,b] = w.WHGameRecord.restore(backup).edits.observations;
  assert.equal(b.subjectId,"two");
  assert.equal(b.kind,"position");
  assert.equal(b.occurredAtEventId,"move-2");
  for (const text of [/identity/i,/cut/i,/other/i,/1–21s/]) assert.match(b.evidence,text);
  assert.ok(b.evidence.length<=400);
  assert.doesNotMatch(backup+JSON.stringify(w.localStorage),/PrivateFilename|rgba|canvas|data:image|blob:/);
  viewer.go("next");
  assert.equal(q("video").hidden,true);
  assert.equal(q("strip").childElementCount,0);
});

test("An explicit second mark suppresses a direct hint even with unique roster names", async t => {
  const {q,choose,reads} = await identityPair(t,"40k",{other:true,times:["00:01","00:05","00:09"]});
  choose("orientation","normal");
  assert.equal(q("dot").hidden,true);
  assert.equal(q("region").value,"");
  assert.equal(q("track").disabled,true);
  assert.deepEqual(reads,[1,5]);
});

test("An unresolved cut revokes an earlier direct hint and approval", async t => {
  const {q,choose,mark,accept,review} = await identityPair(t,"40k",{reject:true});
  choose("orientation","normal");
  assert.equal(q("region").value,"centre");
  q("confirm").click();
  await q("identity").onclick();
  assert.equal(q("dot").hidden,true);
  assert.equal(q("region").value,"");
  assert.equal(q("confirm").checked,false);
  assert.equal(q("save").disabled,true);
  await q("read").onclick();
  choose("orientation","normal");
  assert.equal(q("dot").hidden,true);
  assert.equal(q("region").value,"");
  mark(180,68);
  assert.equal(q("verification").hidden,false);
  q("verify").click(); accept();
  const [,b] = review.current.edits.observations;
  assert.equal(b.value,"right");
  assert.match(b.evidence,/Hand-marked frame/);
  assert.doesNotMatch(b.evidence,/Reviewed visual match/);
});

test("A repeated name still needs verification after a failed check and a new hand mark", async t => {
  const {q,choose,mark,accept,review,calls} = await identityPair(t,"aos",{
    duplicate:true,reject:true,times:["00:01","00:05","00:09"]
  });
  assert.equal(q("unit").value,"");
  assert.equal(q("dot").hidden,true);
  choose("unit","two"); choose("orientation","reversed");
  assert.equal(q("track").disabled,true);
  await q("identity").onclick();
  assert.equal(calls.length,1);
  assert.equal(q("track").disabled,true);
  mark(180,68);
  q("verify").click();
  choose("unit","one");
  assert.equal(q("verify").checked,false);
  q("confirm").click();
  assert.equal(q("save").disabled,true);
  q("confirm").click(); q("verify").click(); accept();
  assert.equal(review.current.edits.observations[1].subjectId,"one");
});

test("Identity checks require the same view, an eligible interval and the same video", async t => {
  const {q,choose,open,reads,calls} = await identityPair(t,"40k");
  choose("orientation","reversed");
  assert.equal(q("identity").disabled,true);
  await q("identity").onclick();
  q("time").value="22"; await q("read").onclick();
  assert.equal(q("identity").hidden,true);
  assert.deepEqual(reads,[1,21]);
  q("time").value="2"; await q("read").onclick();
  choose("orientation","normal");
  assert.equal(q("identity").hidden,true);
  await open(1,true); await q("read").onclick();
  choose("orientation","normal");
  assert.equal(q("identity").hidden,true);
  assert.deepEqual(reads,[1,21,2,21]);
  assert.equal(calls.length,0);
});

test("Rewinding during an identity check drops the pending result", async t => {
  let resolve;
  const {q,choose,viewer,review,calls,reads} = await identityPair(t,"40k",{
    wait:s => s===6 ? new Promise(r=>{resolve=r;}) : null
  });
  choose("orientation","normal");
  const pending = q("identity").onclick();
  assert.equal(q("save").disabled,true);
  viewer.go("prev"); resolve(); await pending;
  assert.deepEqual(reads,[1,21,6]);
  assert.equal(calls.length,0);
  assert.equal(review.current.edits.observations.length,1);
  assert.equal(q("strip").childElementCount,0);
});

// Exercise the Study editor and its queue against a synthetic detector.
// Pixel comparisons have their own tests. These two hints must never become
// automatic edits, unit selections or references for another comparison.
async function scanPanel(t,game,options={}) {
  const calls = [];
  const scan = async request => {
    calls.push(request);
    request.onProgress({done:1,total:21});
    if (options.pending) await options.pending;
    if (options.error) throw new Error("PrivateFilename.png blob:private");
    return {samples:21,skipped:2,truncated:false,candidates:options.candidates ?? [
      {start:2,end:7,from:[.16,.4],to:[.4,.5]},
      {start:10,end:17,from:[.4,.5],to:[.6,.3]}
    ]};
  };
  const ui = setup(t,game,{times:["00:20","00:25","00:28"],...options,scan});
  const {w,q,open,mark} = ui;
  const s = key => ui.$("[data-scan-"+key+"]");
  const tick = () => new Promise(r=>w.setTimeout(r,0));
  const click = async key => { s(key).click(); await tick(); };
  const input = (key,value) => {
    s(key).value = value;
    s(key).dispatchEvent(new w.Event("input",{bubbles:true}));
  };
  await open(0,true);
  await q("read").onclick();
  if (options.inset) { q("bounds").click(); mark(20,12); mark(160,120); }
  assert.equal(q("scan").hidden,false);
  q("scan").open=true;
  await tick();
  return {...ui,calls,s,tick,click,input};
}

for (const game of ["40k","aos"]) test(game+" · review a queue, discard a suggestion and mark the chosen time by hand", async t => {
  const {w,q,s,click,calls,reads,choose,pair,mark,accept,review,viewer} = await scanPanel(t,game,{inset:true});
  const backup = review.backup();
  assert.deepEqual(reads,[20]);
  await click("run");
  assert.equal(calls.length,0);
  await click("confirm"); await click("run");
  assert.equal(calls.length,1);
  const [{reference,board,start,end,limit}] = calls;
  assert.deepEqual([reference.seconds,start,end,limit],[20,0,20,20]);
  assert.deepEqual([...board],[20/240,12/136,160/240,120/136]);
  assert.deepEqual(reads,[20,2,7]);
  assert.equal(s("pair").querySelectorAll("canvas").length,2);
  assert.equal(s("select").options.length,2);
  assert.equal(s("prev").disabled,true);
  await click("next");
  assert.equal(s("select").value,"1");
  assert.equal(s("next").disabled,true);
  await click("prev");
  await click("dismiss");
  assert.equal(s("select").options.length,1);
  await click("use-before");
  assert.equal(seconds(q("time").value),10);
  assert.equal(q("unit").value,"");
  assert.equal(s("results").hidden,false);
  await click("use-after");
  assert.equal(seconds(q("time").value),17);
  assert.equal(q("dot").hidden,true);
  assert.equal(q("orientation").value,"");
  assert.equal(q("confirm").checked,false);
  assert.equal(q("save").disabled,true);
  assert.equal(viewer.at(),1);
  assert.equal(review.backup(),backup);
  choose("unit","one"); choose("orientation",pair.orientation);
  mark(130,60);
  assert.equal(q("region").value,game==="40k" ? "right" : "left");
  accept();
  const saved = review.backup();
  const [row] = w.WHGameRecord.restore(saved).edits.observations;
  assert.equal(review.current.edits.observations.length,1);
  assert.equal(row.kind,"position");
  assert.equal(row.occurredAtEventId,"move-1");
  assert.match(row.sourceRef,/Video 17s/);
  assert.match(row.evidence,/Hand-marked frame.*Board/);
  assert.doesNotMatch(saved+JSON.stringify(w.localStorage),/PrivateFilename|candidates|rgba|canvas|data:image|blob:/);
});

test("Scan limits apply before any detection or preview reads, even with a long video", async t => {
  const {s,click,input,calls,reads} = await scanPanel(t,"40k",{times:["12:00"],duration:1200});
  assert.equal(seconds(s("start").value),120);
  assert.equal(seconds(s("end").value),720);
  for (const [a,b] of [["10:00","12:00.001"],["00:01","11:59"],["","10:01"],["-5","10"],["1","4"],["4","2"]]) {
    input("start",a); input("end",b);
    if (!s("confirm").checked) await click("confirm");
    await click("run");
    assert.equal(calls.length,0,a+" to "+b);
    assert.deepEqual(reads,[720]);
  }
});

test("Reject an entire queue with a future endpoint before previewing even its first pair", async t => {
  const {s,click,reads,review} = await scanPanel(t,"40k",{candidates:[
    {start:1,end:5,from:[.2,.3],to:[.4,.5]},
    {start:10,end:20.001,from:[.4,.5],to:[.6,.5]}
  ]});
  await click("confirm"); await click("run");
  assert.deepEqual(reads,[20]);
  assert.equal(s("results").hidden,true);
  assert.equal(s("select").options.length,0);
  assert.equal(review.current.edits.observations.length,0);
});

test("Editing a completed scan interval removes the previews and any usable times", async t => {
  const {s,q,click,input,reads} = await scanPanel(t,"aos");
  await click("confirm"); await click("run");
  assert.equal(s("pair").querySelectorAll("canvas").length,2);
  input("end","00:12");
  assert.equal(s("pair").childElementCount,0);
  assert.equal(s("select").options.length,0);
  assert.equal(s("use-after").disabled,true);
  await click("use-after");
  assert.deepEqual(reads,[20,2,7]);
  assert.equal(seconds(q("time").value),20);
});

for (const interrupt of ["cancel","next step","close","replace","forget"]) test("Discard a late scan on "+interrupt, async t => {
  let release;
  const pending = new Promise(r=>{ release=r; });
  const {q,s,click,tick,viewer,open,calls,reads,review} = await scanPanel(t,"aos",{pending});
  await click("confirm"); await click("run");
  assert.equal(calls.length,1);
  const pair = s("pair");
  if (interrupt==="cancel") await click("cancel");
  if (interrupt==="next step") viewer.go("next");
  if (interrupt==="close") q("review").open=false;
  if (interrupt==="replace") await open(1,true);
  if (interrupt==="forget") q("clear").click();
  await tick();
  release(); await tick();
  assert.equal(calls[0].signal.aborted,true);
  assert.deepEqual(reads,[20]);
  assert.equal(pair.querySelectorAll("canvas").length,0);
  assert.equal(review.current.edits.observations.length,0);
});

test("A delayed preview cannot populate another step or start its second read", async t => {
  let release;
  const {s,click,tick,viewer,reads,review} = await scanPanel(t,"40k",{
    wait:time => time===2 ? new Promise(r=>{release=r;}) : null
  });
  await click("confirm"); await click("run");
  assert.deepEqual(reads,[20,2]);
  const pair = s("pair");
  viewer.go("next"); release(); await tick();
  assert.deepEqual(reads,[20,2]);
  assert.equal(pair.querySelectorAll("canvas").length,0);
  assert.equal(review.current.edits.observations.length,0);
});

test("A cancelled preview releases the reader before another scan can begin", async t => {
  let release, first=true;
  const {q,s,click,tick,calls,reads} = await scanPanel(t,"aos",{
    wait:time => time===2 && first ? new Promise(r=>{release=r; first=false;}) : null
  });
  await click("confirm"); await click("run");
  assert.deepEqual(reads,[20,2]);
  await click("cancel"); await click("run");
  assert.equal(calls[0].signal.aborted,true);
  assert.equal(calls.length,1);
  assert.equal(q("read").disabled,true);
  release(); await tick();
  assert.equal(s("pair").childElementCount,0);
  assert.equal(q("read").disabled,false);
  if (!s("confirm").checked) await click("confirm");
  await click("run");
  assert.equal(calls.length,2);
  assert.deepEqual(reads,[20,2,2,7]);
  assert.equal(s("pair").querySelectorAll("canvas").length,2);
});

test("A failed scan exposes no decoder details and leaves manual review available", async t => {
  const {q,s,click,reads,mark,choose,accept,review} = await scanPanel(t,"40k",{error:true});
  await click("confirm"); await click("run");
  assert.deepEqual(reads,[20]);
  assert.equal(s("results").hidden,true);
  assert.ok(s("status").textContent);
  assert.doesNotMatch(q("review").textContent,/PrivateFilename|blob:private/);
  choose("unit","one"); choose("orientation","normal"); mark(); accept();
  assert.equal(review.current.edits.observations.length,1);
});

test("trimmed clips translate single frames and scan cutoffs, preserving both clocks",async t => {
  const calls=[];
  const {w,q,open,$,reads}=setup(t,"40k",{times:["02:00:10"],duration:600,
    scan:async r=>{calls.push(r);return {samples:5,skipped:0,candidates:[]};}});
  await open(0,true);
  const align=value=>{q("offset").value=value; q("offset").oninput();};
  align("01:58:10");
  assert.equal(q("time").value,"120");
  assert.match(q("clock").textContent,/02:00:10.*02:00/);
  await q("read").onclick();
  assert.deepEqual(reads,[120]);
  assert.match(q("ref").textContent,/Clip 02:00.*Source 02:00:10/);
  q("scan").open=true;
  const s=k=>$("[data-scan-"+k+"]");
  assert.equal(s("end").value,"02:00");
  s("confirm").click();s("run").click();
  await new Promise(r=>w.setTimeout(r,0));
  assert.equal(calls[0].limit,120);
  q("time").value="121";await q("read").onclick();
  align("02:01:10");
  q("time").value="0";await q("read").onclick();
  align("01:00:00");
  assert.equal(q("time").value,"");
  await q("read").onclick();
  assert.deepEqual(reads,[120]);
});
