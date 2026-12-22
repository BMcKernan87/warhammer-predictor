// Rehearse one decision per pair on synthetic rosters.
"use strict";
const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs");
const P=require("../../web/round_plans.js"),G=require("../../web/round_game.js");
const {unit}=require("./fixtures/ab_roster.js"),aos=require("./fixtures/aos_roster.js");
const boardDeps=new Function(fs.readFileSync(require.resolve("../../web/board.js"),"utf8")+
  ";return {DEPLOY40K,DEPLOYAOS,bdGeo,bdIn}")();
const row=(name,n,...kw)=>({models:n,unit:unit(name,{n,kw:["Orks",...kw]})});
const truck=(name="Trukk")=>row(name,1,"Vehicle","Transport");
const attached=n=>[
  {...row("Meganobz",n,"Mega Armour","Infantry"),role:"bodyguard",group:1},
  {...row("Nazdreg",1,"Character","Mega Armour","Infantry"),role:"leader",group:1}
];
const orks=(...found)=>({game:"40k",faction:"Orks",rules:{},match:{found}});
const setup=()=>({game:"40k",side:"B",boardDeps,before:orks(truck(),...attached(3),truck(),truck("Battlewagon")),
  enemy:orks(truck(),...attached(5),truck()),deck:require("../../web/missions_40k.json"),
  ownMission:"Battlefield Dominance",enemyMission:"Battlefield Dominance"});
const ride={carrier:"B1",passenger:"B2",round:3,mode:"tactical"};
const cfg={seed:41,first:"enemy",layout:"Tipping Point",effects:true,terrain:[],shock:true,bravery:true,intervention:"fray",ride};
const order={id:"B3",round:1,goal:"M1"};
const choices=(o,c=cfg,b=order)=>P.choices(o,c,b).map(x=>x.key);
const cp=["bravery","strats","leap","fray"];
const games=(o,p)=>p.configs.map((c,i)=>G.create(o,c,p.builds[i]));

test("the practice menu offers only same-side eligible carriers and keeps order separate",()=>{
  const o=setup();
  assert.deepEqual(choices(o),["timing","carrier:B3","carrier:B4","foot","order",...cp]);
  const x=P.pair(o,cfg,order,"carrier:B3");
  assert.deepEqual(x.names,["B1","B3"]);
  assert.deepEqual(x.builds,["before","before"]);
  assert.deepEqual(x.configs,[cfg,{...cfg,ride:{...ride,carrier:"B3"}}]);
  assert.equal(x.focus,"B2");
  const [a,b]=games(o,x);
  assert.deepEqual(a.frames[0].units.map(u=>u.pos),b.frames[0].units.map(u=>u.pos));
  assert.deepEqual([a,b].map(g=>g.frames[0].units.find(u=>u.id==="B2").carrier),["B1","B3"]);
  for(const key of ["carrier:B1","carrier:B2","carrier:A1","carrier:B33","carrier:B03"])
    assert.throws(()=>P.pair(o,cfg,order,key),/comparison/);
});

test("an opponent's carrier can change with the passenger, timing, board and dice held fixed",()=>{
  const o=setup(),c={...cfg,ride:{...ride,carrier:"A3",passenger:"A2"}};
  const plan=P.pair(o,c,order,"carrier:A1");
  assert.equal(plan.focus,"A2");
  assert.deepEqual(plan.configs,[c,{...c,ride:{...c.ride,carrier:"A1"}}]);
  assert.deepEqual(games(o,plan).map(run=>run.frames[0].units.find(u=>u.id==="A2").carrier),["A3","A1"]);
  assert.throws(()=>P.pair(o,c,order,"carrier:B1"),/comparison/);
});

test("timing uses the selected carrier and on-foot keeps the selected exit in the second plan",()=>{
  const o=setup(),snapshot=JSON.stringify([o,cfg,order]);
  const timing=P.pair(o,cfg,order,"timing"),foot=P.pair(o,cfg,order,"foot");
  assert.deepEqual(timing.configs.map(c=>c.ride),[{...ride,mode:"rapid",round:1},{...ride,round:2}]);
  assert.deepEqual(foot.configs,[{...cfg,ride:null},cfg]);
  assert.match(foot.note,/deploy/);
  assert.deepEqual(games(o,foot).map(g=>!!g.frames[0].units.find(u=>u.id==="B2").pos),[true,false]);
  assert.equal(JSON.stringify([o,cfg,order]),snapshot);
  o.before.match.found[2].deploy={kind:"embarked"};
  assert.ok(!choices(o).includes("foot"));
  assert.ok(choices(o).includes("timing"));
  assert.throws(()=>P.pair(o,cfg,order,"foot"),/comparison/);
});

test("an edited list uses the original IDs, rechecks capacity in both and ignores an unrelated order",()=>{
  const o={...setup(),after:orks(...attached(5),truck())};
  assert.deepEqual(choices(o),["builds"]);
  const plan=P.pair(o,cfg,order,"builds");
  assert.deepEqual(plan.names,["Current","Edited"]);
  assert.deepEqual(plan.builds,["before","after"]);
  assert.deepEqual(plan.configs,[cfg,cfg]);
  assert.deepEqual(games(o,plan).map(g=>g.frames[0].events.find(e=>e.kind==="embark").used),[8,12]);
  o.after=orks(truck(),...attached(6));
  assert.throws(()=>P.pair(o,cfg,order,"builds"),/capacity/);
  o.after=orks(...attached(3));
  assert.throws(()=>P.pair(o,cfg,order,"builds"),/present in both/);
  assert.deepEqual(choices(o,{...cfg,ride:null}),["builds"]);
});

test("reserve, incomplete and unconfirmed profiles cannot enter a paired delivery",()=>{
  const o=setup(),rows=o.before.match.found;
  rows[3].deploy={kind:"reserves"};
  rows[4].unit.transport="A different transport rule";
  assert.deepEqual(choices(o),["timing","foot",...cp]);
  rows[3].deploy=null;
  delete rows[3].unit.models[0].W;
  assert.deepEqual(choices(o),["timing","foot",...cp]);
  for(const bad of [{carrier:"B3"},{passenger:"A2"},{carrier:"A1",passenger:"B2"},{mode:"combat"},{round:6}]){
    const c={...cfg,ride:{...ride,...bad}};
    assert.deepEqual(choices(o,c),[]);
    assert.throws(()=>P.pair(o,c,order,"timing"));
  }
  rows[1].deploy={kind:"reserves"};
  assert.deepEqual(choices(o),[]);
});

test("movement tests only compare the friendly group's order, with no stale order in either baseline",()=>{
  const o=setup(),c={...cfg,order:{id:"B4",round:2,goal:"hold"}};
  const plan=P.pair(o,c,order,"order");
  assert.deepEqual(plan.configs,[cfg,{...cfg,order}]);
  assert.equal(plan.focus,order.id);
  assert.deepEqual(P.pair(o,c,order,"foot").configs,[{...cfg,ride:null},cfg]);
  assert.equal(c.order.id,"B4");
  for(const bad of [{id:"A1"},{id:"B2"},{id:"B44"},{round:0},{goal:""}])
    assert.ok(!choices(o,cfg,{...order,...bad}).includes("order"));
});

test("CP tests alter only the user’s policy, preserving the opposing plan and every other setting",()=>{
  const o=setup();
  for(const c of [cfg,{...cfg,intervention:"off",bravery:false,ride:null}]){
    for(const key of cp){
      const plan=P.pair(o,c,order,key);
      const changes=key==="bravery"?[{ownBravery:false},{ownBravery:true}]:key==="strats"?[{ownStrats:false},{ownStrats:true}]:[{ownIntervention:"off"},{ownIntervention:key}];
      assert.deepEqual(plan.configs,changes.map(x=>({...c,...x})));
      assert.match(plan.note,/opponent/);
      assert.match(plan.note,/same first player/);
    }
  }
  assert.deepEqual(choices(o,{...cfg,ride:null,shock:false},null),["strats","leap","fray"]);
});

test("AoS only offers comparable movement or builds and benchmark mode always opts out",()=>{
  const o={game:"aos",side:"B",before:{game:"aos",rules:aos.rulesA,match:aos.A},
    enemy:{game:"aos",rules:aos.rulesB,match:aos.B}};
  assert.deepEqual(choices(o,{}),["order"]);
  assert.deepEqual(choices(o,{},null),[]);
  assert.deepEqual(choices({...o,after:o.before},{}),["builds"]);
  for(const x of [{...setup(),benchmark:true},{...o,setup:{benchmark:true}},{...o,game:"other"}]){
    assert.deepEqual(choices(x),[]);
    assert.throws(()=>P.pair(x,cfg,order,"order"));
  }
});
