"use strict";
const test=require("node:test"), assert=require("node:assert/strict");
const {JSDOM}=require("jsdom"), fs=require("node:fs");
const read=file=>fs.readFileSync(require.resolve("../../web/"+file),"utf8");
function ledger(t) {
  const {window:w}=new JSDOM(read("index.html"),{runScripts:"outside-only"});
  t.after(()=>w.close());
  const $=s=>w.document.querySelector(s),writes=[],calls=[];
  const db={doc:()=>({set:async record=>writes.push(record)})};
  Object.assign(w,{$,esc:String,pct:n=>Math.round(100*n)+"%",TextEncoder,
    askFor:async()=>({json:async prompt=>{calls.push(prompt);return {winner:{outcome:"miss",evidence:"End"}};}}),
    claude:{use:()=>db},WHGameRecord:require("../../web/game_record.js"),WHGameStepper:require("../../web/game_stepper.js")});
  w.eval(read("app2.js")+`
    window.hooks={gradeSides,gradeWithClaude,winnerOutcomes,
      set:(f,g,grades={})=>{FORECASTS=[f];GAMES=g;GRADES=grades;renderLedger();}};
  `);
  const choose=(sel,i)=>{$(sel).selectedIndex=i;$(sel).dispatchEvent(new w.Event("change",{bubbles:true}));};
  return {w,$,...w.hooks,writes,calls,choose};
}
const forecast={id:"f",game:"40k",setup:{fa:"Necrons",fb:"Orks"},
  predictions:[{type:"winner",id:"winner",statement:"A wins",probability:.48}]};
const record={id:"g",source_hash:"hash",game:"40k",armies:{A:{faction:"Orks"},B:{faction:"Necrons"}},
  date:"2026-11-12",missions:{A:"Take and Hold"},final:{winner:"A",verified:true}};

test("only compatible records can grade a prediction, with explicit reversal and pinned evidence",async t=>{
  const {set,$,choose,gradeWithClaude,writes,calls}=ledger(t);
  set(forecast,[{...record,game:"aos"},{...record,simulation:true},{...record,armies:{}},record]);
  assert.equal($("[data-g]").options.length,2);
  assert.match($("[data-g]").textContent,/2026-11-12.*Take and Hold.*Forecast A → record B/);
  await gradeWithClaude("f");assert.equal(calls.length,0);
  choose("[data-g]",1);await gradeWithClaude("f");
  assert.match(calls[0],/Forecast A → record B/);
  const pin=writes[0].items.winner.replay;
  assert.equal(pin.armyA,"B");assert.equal(pin.sourceHash,"hash");
  set(forecast,[{...record,mission:"New mission"}],{f:writes[0]});
  assert.equal($("[data-g]").value,"");
  assert.ok($("#flist").textContent.includes(pin.revisionId));
});
test("mirror matches require choosing an orientation even for manual grading",async t=>{
  const {set,$,choose,writes}=ledger(t);
  set({...forecast,setup:{fa:"Orks",fb:"Orks"}},[{...record,armies:{A:record.armies.A,B:record.armies.A}}]);
  assert.equal($("[data-g]").options.length,3);
  choose("[data-o]",2);assert.equal(writes.length,0);
  assert.match($("[data-gs]").textContent,/matching game and side/);
  choose("[data-g]",2);choose("[data-o]",2);await new Promise(r=>setImmediate(r));
  assert.equal(writes[0].items.winner.replay.armyA,"B");
});

test("three-way scores preserve verified draws, explicit reversals and side symmetry",async t=>{
  const {set,choose,winnerOutcomes,gradeWithClaude,writes,$}=ledger(t);
  const odds={p_a:.48,p_draw:.05,p_b:.47,source:"Pip, list-adjusted"};
  const f={...forecast,forecast:odds,forecast_data:{...odds,source:"data model"}};
  set(f,[record],{f:{items:{winner:{outcome:"miss"}}}});
  assert.equal(winnerOutcomes().length,0);
  choose("[data-g]",1);await gradeWithClaude("f");
  assert.equal(writes[0].items.winner.actual,"B");
  assert.equal(winnerOutcomes()[0].pip.pick,"A");
  const original=winnerOutcomes()[0].pip.score;
  set({...f,forecast:{...odds,p_a:.47,p_b:.48}},[record],{f:{items:{winner:{actual:"A"}}}});
  assert.ok(Math.abs(winnerOutcomes()[0].pip.score-original)<1e-12);
  set(f,[{...record,final:{winner:"draw",verified:true}}]);
  choose("[data-g]",1);await gradeWithClaude("f");
  const row=winnerOutcomes()[0];
  assert.equal(row.actual,"draw");
  assert.equal(row.pip.score,.48**2+.95**2+.47**2);
  assert.equal($("[data-result]").value,"draw");
  choose("[data-result]",1);assert.equal($("[data-result]").value,"draw");
});
