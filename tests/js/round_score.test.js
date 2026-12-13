"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs"),vm=require("node:vm");
const {score}=require("../../web/round_score.js");
const deck=require("../../web/missions_40k.json"),book=require("../../web/missions_aos.json");
const markers=[
  {kind:"ownHome",owner:"own",previous:"own"},
  {kind:"enemyHome",owner:"enemy",previous:"enemy"},
  {kind:"centre",owner:"own",previous:"enemy",territory:"neutral"},
  {kind:"expansion",owner:"neutral",previous:"neutral"},
  {kind:"expansion",owner:"neutral",previous:"neutral"}
];
const base={game:"40k",deck,side:"own",mission:"Battlefield Dominance",window:"command",
  round:2,priorTotal:0,priorRound:0,markers};
const aos={...base,game:"aos",deck:book,mission:"Into the Fire",window:"own-end",tactics:0};
function check(patch,points,open=false,active=true){
  const r=score({...base,...patch});
  assert.deepEqual([r.points,r.open,r.active],[points,open,active],JSON.stringify({patch:patch.mission,r}));
  if(r.open)assert.ok(r.notes.length);
  return r;
}
const change=(i,x)=>markers.map((m,j)=>i===j?{...m,...x}:m);

test("five rounds retain both windows, move the last command to turn end and cap each army separately",()=>{
  for(const side of ["own","enemy"]){
    let total=0;
    const perRound=[];
    for(let round=1;round<=5;round++){
      let priorRound=0;
      for(const window of ["command","own-end"]){
        const r=score({...base,round,window,side,priorRound,priorTotal:total});
        assert.equal(r.open,false);
        total+=r.points;
        priorRound+=r.points;
      }
      perRound.push(priorRound);
    }
    assert.deepEqual(perRound,side==="own"?[2,10,8,8,8]:[0,3,3,3,3]);
  }
  check({round:5},0,false,false);
  check({round:5,window:"own-end"},8);
  check({priorTotal:44},1);
  check({priorTotal:45},0);
  check({priorTotal:20,priorRound:13},2);
  check({priorTotal:null},0,true);
  check({priorTotal:3,priorRound:4},0,true);
});
test("battle end and opponent turn awards use their own rules",()=>{
  const mission="Inescapable Dominion",captured=change(1,{owner:"own"});
  const end={mission,markers:captured,window:"battle-end",round:5,priorRound:15,priorTotal:20};
  check(end,5);
  check({...end,priorTotal:43},2);
  check({...end,round:4},0,false,false);
  check({...end,side:"enemy"},0);
  const other={mission:"Punishment",window:"opponent-end"};
  check(other,0,true);
  check({...other,events:{condemnedLeft:1}},5);
  check({...other,events:{condemnedLeft:1},priorRound:14,priorTotal:14},1);
  check({...other,mission:"Immovable Object"},0,false,false);
});
test("fresh captures, territory and homes are relative to the scoring side",()=>{
  const grab={mission:"Determined Acquisition",window:"own-end"};
  check(grab,2);
  check({...grab,markers:change(2,{previous:"own"})},0);
  check({...grab,markers:change(2,{previous:null})},0,true);
  check({...grab,markers:change(2,{previous:"neutral"})},2);
  check({...grab,side:"enemy",markers:change(0,{owner:"enemy"})},2);
  check({mission:grab.mission},6);
  check({mission:grab.mission,markers:change(2,{territory:"enemy"})},9);
  check({mission:grab.mission,markers:change(2,{territory:null})},6,true);
  check({mission:grab.mission,markers:change(1,{owner:"own"})},12);
});
test("missing events preserve objective points and observations cannot alter control",()=>{
  const end={window:"own-end",mission:"Unstoppable Force",round:5};
  const pending=check(end,7,true);
  assert.match(pending.notes.join(" "),/destroyed/i);
  check({...end,events:{kills:1,nonHome:5}},10);
  check({...end,events:{kills:0}},7);
  check({...end,events:{kills:-1}},0,true);
  check({window:"own-end",mission:"Sabotage"},0,true);
  check({window:"own-end",mission:"Sabotage",events:{sabotage:1,sabotageEnemyTerritory:1}},5);
  check({mission:"Meatgrinder"},4,true);
  check({markers:change(3,{owner:"unknown"})},8,true);
  check({window:"own-end",markers:change(3,{owner:"unknown"})},0,true);
});
test("AoS resolves turn-end only and distinguishes a missing tactic count from zero",()=>{
  check({...aos,window:"command"},0,false,false);
  check({...aos,window:"battle-end",round:5},0,false,false);
  check({...aos,tactics:null},10,true);
  check({...aos,tactics:3},10,true);
  check({...aos,tactics:2},20);
  check(aos,10);
  check({...aos,side:"enemy"},3);
  check({...aos,markers:change(3,{owner:"unknown"})},6,true);
  const coasts={...aos,mission:"Bloodstained Coasts",markers:change(2,{previous:"neutral"})};
  check({...coasts,round:1},10);
  check(coasts,6);
  check({...coasts,markers},10);
  check({...coasts,markers:change(2,{previous:"unknown"})},6,true);
  check({...aos,mission:"Caverns of Slaughter"},6,true);
  const named={...aos,mission:"Curse of the Gnaw",markers:[
    {token:"GL",owner:"own"},{token:"HH",owner:"neutral"},{token:"SC",owner:"neutral"},{token:"SS",owner:"enemy"}
  ]};
  check(named,3);
  check({...named,side:"enemy"},3);
  check({...named,markers:named.markers.map(m=>({owner:m.owner}))},0,true);
});
test("invalid inputs and missing missions stay unresolved",()=>{
  for(const patch of [{game:"X"},{round:6},{side:"A"},{window:"invalid"},{deck:null},{mission:"Not loaded"},
    {markers:[]},{markers:markers.slice(1)},{markers:change(0,{owner:"invalid"})},
    {markers:markers.map(x=>({...x,id:"dup"}))},{...aos,markers:[null]},{...aos,deck:null}])
    check(patch,0,true);
  assert.equal(score(null).open,true);
});
test("all 25 primaries and 12 battleplans run without mutating input in Node and browser builds",()=>{
  const page={WHMission:require("../../web/mission_planner.js"),WHAoS:require("../../web/aos_play.js")};
  vm.runInNewContext(fs.readFileSync(require.resolve("../../web/round_score.js"),"utf8"),page);
  for(const [input,names] of [[base,Object.keys(deck.primaries)],[aos,Object.keys(book.battleplans)]]){
    const original=JSON.stringify(input);
    for(const mission of names)for(let round=1;round<=5;round++){
      for(const window of ["command","own-end","opponent-end","battle-end"]){
        const c={...input,mission,round,window},r=score(c);
        assert.deepEqual(JSON.parse(JSON.stringify(page.WHRoundScore.score(c))),r);
        assert.ok(Number.isInteger(r.points)&&r.points>=0&&r.points<=15);
        if(!r.active)assert.equal(r.points,0);
      }
    }
    assert.equal(JSON.stringify(input),original);
  }
});
