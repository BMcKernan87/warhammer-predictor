"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const {JSDOM} = require("jsdom"), fs = require("node:fs"), path = require("node:path");
const R = require("../../web/game_record.js"), S = require("../../web/game_stepper.js");
const move = {round:1,side:"A",phase:"Movement",unit:"Wraiths",event:"moves",ts:"02:34"};
const game = () => ({source_hash:"fixture", game:"40k",title:"Result spoiler",armies:{
  A:{faction:"Necrons",list:["Wraiths"]}, B:{faction:"Orks",list:["Meganobz"]}},
  events:[move,{round:2,side:"A",phase:"Shooting",unit:"FUTURE",event:"FUTURE",result:"FUTURE"}],
  reserves:[{unit:"Meganobz",side:"B",arrived_round:42}],final:{note:"FUTURE"}});
function correction(g) {
  const v = S.view(g,1), event = v.history.at(-1).eventId;
  return {board:null,observations:[{id:"fix",subjectId:v.frame.units[0].id,kind:"position",value:"left",
    occurredAtEventId:event,availableAtEventId:event,sourceHash:g.source_hash,sourceRef:"02:34",
    provenance:"user-estimate",precision:"region",evidence:"Synthetic estimate"}]};
}
test("roster choices, frozen views and pending DOM share the revealed boundary",()=>{
  const g = game();
  assert.deepEqual(S.units(g,"A"),["Wraiths"]);
  assert.doesNotMatch(JSON.stringify(S.view(g,1)),/FUTURE|spoiler|arrived_round|"round":42/);
  assert.ok(S.view(g,2).choices.A.includes("FUTURE"));
  const {window:w} = new JSDOM("<div></div>",{runScripts:"outside-only"});
  for (const name of ["game_record","game_map","game_map_view","game_stepper"])
    w.eval(fs.readFileSync(path.join(__dirname,"../../web",name+".js"),"utf8"));
  const el = w.document.querySelector("div"), ui = w.WHGameStepper.render(el,g,{guess:true});
  ui.go("next");
  assert.doesNotMatch(el.innerHTML,/FUTURE|spoiler/);
  el.querySelector("[data-step-reveal]").click(); ui.go("next");
  assert.doesNotMatch(el.innerHTML,/FUTURE|spoiler/);
  w.close();
});
test("source revision survives exact replay, reorder and new insertions without moving a correction",()=>{
  const g = R.revision(game()), edits = correction(g), copy = JSON.stringify(g);
  const next = R.revision({...g,events:[g.events[1],{...move,event:"holds"},move]},g);
  assert.notEqual(g.id,next.id);
  assert.equal(next.parentRevision,g.revisionId);
  assert.equal(R.revision({...g,extracted:"tomorrow"},g).id,g.id);
  assert.equal(S.reference(g,move).eventId,S.reference(next,move).eventId);
  const result = R.reconcile(g,next,edits);
  assert.deepEqual(result.unresolved,[]);
  const amended = R.validate(next,result.edits);
  assert.equal(S.view(amended,2).frame.units[0].region,null);
  assert.equal(S.view(amended,3).frame.units[0].region,"left");
  assert.equal(JSON.stringify(g),copy);
});
test("ambiguous events, missing actions and duplicate squads stay on the old revision",()=>{
  const g = game(), edits = correction(g);
  for (const candidate of [{...g,events:[move,move]}, {...g,events:[]},
    {...g,armies:{...g.armies,A:{list:["Wraiths","Wraiths"]}}}]) {
    const result = R.reconcile(g,candidate,edits);
    assert.equal(result.unresolved.length,1);
    assert.equal(result.edits.observations.length,0);
  }
  assert.throws(()=>R.reconcile(g,{...g,source_hash:"other"},edits));
  assert.throws(()=>R.revision({...g,game:"aos"},g));
});
test("a replacement ID or reused ID with changed content cannot inherit a correction",()=>{
  const g = {...game(), events:[{...move,eventId:"original"}]}, edits = correction(g);
  for (const replacement of [{...move,eventId:"different"}, {...move,eventId:"original",event:"holds"}]) {
    const result = R.reconcile(g,{...g,events:[replacement]},edits);
    assert.deepEqual(result.unresolved,edits.observations);
    assert.deepEqual(result.edits,R.empty());
  }
  assert.deepEqual(R.reconcile(g,structuredClone(g),edits),{edits,unresolved:[]});
});
test("reviewed backup round-trips and rejects stale identities, timing, invalid evidence and revision changes",()=>{
  const g = game(), edits = correction(g), text = R.exportText(g,edits);
  assert.deepEqual(R.restore(text),{record:g,edits});
  for (const change of [{sourceHash:"other"},{subjectId:"other"},{occurredAtEventId:"deleted"},
    {availableAtEventId:"start"},{evidence:""},{precision:"point",value:[1,1]}]) {
    const v = JSON.parse(text);
    Object.assign(v.edits.observations[0],change);
    assert.throws(()=>R.restore(JSON.stringify(v)));
  }
  assert.throws(()=>R.restore(text.replace("Wraiths","Wrong")));
  assert.throws(()=>R.validate({...g,events:[{...move,eventId:"e"},{...move,eventId:"e"}]}));
});

test("63: every saved revision including the two bookmarked endpoints survives restore", async () => {
  const g=R.revision(game()), ref=R.identity(g);
  const maps=Array.from({length:501},(_,i)=>({id:"map-"+i,edits:R.empty(),parents:[i?"map-"+(i-1):"original"],at:i}));
  const text=R.exportText(g,R.empty(),maps.at(-1).id,maps);
  const reviews=require("../../web/game_reviews.js").create();
  await reviews.restore(text);
  for(const id of ["map-0","map-500"]) assert.ok(reviews.has(ref,id));
  assert.equal(R.restore(text).maps.length,501);
});
test("70: only boolean verification and consistent outcomes or documented concessions earn a grade", () => {
  const ledger=require("../../web/forecast_ledger.js");
  const final={a:54,b:66,winner:"A",verified:true};
  for(const f of [final,{...final,verified:"false",winner:"B"},{...final,note:"No concession"},{...final,note:"A conceded"},{...final,note:"Concession discussed"}]) {
    const g={...game(),final:f};
    assert.throws(()=>R.validate(g),/verification/);
    assert.equal(ledger.resultFrom(g,false),null);
  }
  assert.equal(ledger.resultFrom({final:{...final,note:"B conceded on turn four"}},false),"A");
  assert.equal(ledger.resultFrom({final:{...final,winner:"B"}},true),"A");
  assert.equal(ledger.resultFrom({final:{...final,a:66,winner:"draw"}},false),"draw");
});
