"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const {JSDOM} = require("jsdom");
const fs = require("node:fs");
const {region,seconds} = require("../../web/game_frame_review.js");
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
    events:[1,2,3].map(n => ({eventId:"move-"+n,round:1,phase:"Movement",ts:"00:0"+n,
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
      const i = time === null ? file.i : time-1;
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
  function mark() {
    const canvas = q("photo").querySelector("canvas");
    canvas.dispatchEvent(new w.MouseEvent("click",{clientX:38,clientY:63,bubbles:true}));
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
