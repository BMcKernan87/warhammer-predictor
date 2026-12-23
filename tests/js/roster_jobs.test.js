"use strict";
const {test}=require("node:test"), assert=require("node:assert/strict");
const L=require("../../web/learning.js");
const army=[
  {id:"S",name:"Lone screen",oc:5,tags:["screen"],points:40},
  {id:"C",name:"Anvil",oc:12,wounds:22,points:300},
  {id:"A",name:"Action",tags:["actionDoer"]},
  {id:"D",name:"Hammer",outputShare:0.6},
  {id:"H",name:"Holder",oc:3,points:110}
];

test("81 · staff all jobs even if the best home candidate is the only screen",()=>{
  const plan=L.arrange(army,false);
  assert.deepEqual(plan.slots.map(x=>x.id),["H","C","S","A","D"]);
  assert.ok(L.assess(army,plan,false).every(r=>!r.problem));
  const short=army.slice(0,4);
  assert.equal(L.assess(short,L.arrange(short,false),false).filter(r=>r.problem).length,1);
});

test("82 · shared replacements count once and the lost job is named",()=>{
  const plan=L.arrange(army,false);
  plan.out=new Set(["S","H"]);
  const units=[...army,{id:"R",name:"Flex",oc:1,tags:["screen"]}];
  const issues=L.assess(units,plan,false);
  assert.deepEqual(issues.map(x=>x.backup?.name).filter(Boolean),["Flex"]);
  assert.match(L.lossPlan(units,plan,issues),/Hold home → Flex.*Screen an approach → exposed/);
  const all=[...units,{id:"F",name:"Reserve holder",oc:1}];
  assert.match(L.lossPlan(all,plan,L.assess(all,plan,false)), /Hold home → Reserve holder.*Screen an approach → Flex/);
});

test("88 · a reserve hitter cannot deny the next score before it arrives",()=>{
  const html=L.threatTiming([
    {name:"Nightbringer",outputShare:.8,deploy:"reserves",oc:12},
    {name:"Warriors",outputShare:.02,oc:10},
    {name:"Immortals",outputShare:.18,oc:5}
  ],"40k");
  assert.match(html,/Next score.*Warriors.*10 OC/);
  assert.match(html,/Damage on board.*Immortals/);
  assert.match(html,/In reserve.*Nightbringer.*80%.*rounds 2–3.*edge access/);
  assert.doesNotMatch(html,/Next score.*Nightbringer/);
});
