// End-to-end local battlefield tests, using only hand-built rosters and the
// public mission summaries. No probability in the assertions comes from a
// calculator call. Each model makes one 4+ hit, 4+ wound, 4+ save attack.
"use strict";
const test=require("node:test"),assert=require("node:assert/strict");
const field=require("../../web/battlefield.js");
const {unit,wpn}=require("./fixtures/ab_roster.js");
const deck=require("../../web/missions_40k.json");
const aosDeck=require("../../web/missions_aos.json");
const near=(actual,expected)=>assert.ok(Number.isFinite(actual)&&Math.abs(actual-expected)<1e-9,actual+" != "+expected);
const p=1/8,q=10/36; // chance of one casualty, chance of 9+ on 2D6
const score={round:3,marker:"centre",prior:"enemy",ownHome:true,enemyHome:true,
  ownOther:0,enemyOther:0,ownPrior:0,enemyPrior:0,ownRound:0,enemyRound:0};
function row(name,n=1,oc=1){
  return {unit:unit(name,{n,OC:oc,M:6,W:1,Sv:4,weapons:[
    wpn("Fight",{melee:true,A:1,BS:4,S:4,D:1}),wpn("Shoot",{range:12,A:1,BS:4,S:4,D:1})
  ]}),models:n};
}
function setup(){
  const roster=(...found)=>({game:"40k",match:{found},rules:{},names:""});
  return {game:"40k",side:"A",deck,first:"own",ownMission:"Battlefield Dominance",enemyMission:"Battlefield Dominance",
    before:roster(row("First"),row("Reinforcements",1,2)),
    after:roster(row("New supporting group"),row("Reinforced",2)),
    enemy:roster(row("Defender"),row("Reserve",1,2))};
}
const plan={own:"G1",edit:"G2",enemy:"G1",mode:"charge",roll:9,first:"own",reply:true,score};
function run(diff={},which="before",o=setup()){
  const r=field.resolve(o,{...plan,...diff},field.roster(o),which);
  assert.equal(r.status,"ok",r.reason);
  for(const x of [r.commit,r.total,r.hold])if(!x.unknown)near(x.own+x.enemy+x.neutral,1);
  return r;
}
test("9+ charge weights contact and failure separately, including the opponent's score",()=>{
  const r=run();
  near(r.contact,q);
  near(r.commit.own,p);
  near(r.commit.enemy,(1-p)*p);
  near(r.commit.neutral,(1-p)**2);
  near(r.total.own,q*p);
  near(r.total.neutral,q*(1-p)**2);
  near(r.total.enemy,1-q+q*(1-p)*p);
  near(r.total.enemyWipe,q*p);
  near(r.total.ownWipe,q*(1-p)*p);
  near(r.total.ownLeft,1-q*(1-p)*p);
  near(r.total.enemyLeft,1-q*p);
  const miss=r.sample.find(b=>b.ownLeft===1&&b.enemyLeft===1&&b.ownOC===0);
  assert.ok(miss);
  near(miss.p,1-q);
  assert.equal(miss.control,"enemy");
  assert.deepEqual([miss.ownVP,miss.enemyVP],[3,8]);
  assert.deepEqual([r.hold.ownVP,r.hold.enemyVP],[3,8]);
  near(r.total.ownVP,3+5*q*p);
  near(r.total.enemyVP,3+5*(1-q+q*(1-p)*p));
  near(r.swing,5*q*p);
  near(r.denial,5*q*(1-(1-p)*p));
});
test("a reversed activation or a single activation changes the casualty tree, not charge odds",()=>{
  const reversed=run({first:"enemy"}),oneWay=run({reply:false}),retry=run({retry:true});
  near(reversed.contact,q);
  near(reversed.total.own,q*(1-p)*p);
  near(reversed.total.enemy,1-q+q*p);
  near(oneWay.total.ownWipe,0);
  near(oneWay.total.neutral,q*(1-p));
  near(retry.contact,1-(1-q)**2);
  near(retry.total.own,(1-(1-q)**2)*p);
  const fight=run({mode:"melee"});
  near(fight.contact,1);
  near(fight.hold.neutral,1);
  near(fight.hold.ownVP,3);near(fight.hold.enemyVP,3);
  near(fight.swing,5*p);near(fight.denial,-5*(1-p)*p);
});
test("a supporting group only contributes if it can reach, even when the charge fails",()=>{
  const reach=run({ownSupport:"G2",ownRoute:6});
  near(reach.total.own,1);near(reach.hold.own,1);
  near(reach.swing,0);near(reach.denial,0);
  const short=run({ownSupport:"G2",ownRoute:6.01});
  near(short.total.own,q*p);
  near(short.hold.enemy,1);
  const blocked=run({enemySupport:"G2",enemyRoute:6});
  near(blocked.total.enemy,1);
  near(blocked.total.enemyWipe,q*p); // defender lost, supporting group still present
  near(blocked.swing,0);
  const o=setup();
  for(const patch of [{ownSupport:"G1",ownRoute:4},{enemySupport:"G1",enemyRoute:4},
    {ownSupport:"missing",ownRoute:4},{ownSupport:"G2",ownRoute:null},{enemySupport:"G2",enemyRoute:-1}]){
    const r=field.resolve(o,{...plan,...patch},field.roster(o));
    assert.equal(r.status,"unknown");
    assert.match(r.reason,/support/i);
  }
  o.before.match.found[1].deploy={kind:"reserves"};
  const support={ownSupport:"G2",ownRoute:2};
  assert.equal(field.resolve(o,{...plan,...support},field.roster(o)).status,"unknown");
  near(run({...support,arrived:true},"before",o).total.own,1);
});
test("edited roster uses its own selection and keeps the opponent and round fixed",()=>{
  const o=setup(),snapshot=JSON.stringify(o);
  const b=run({},"before",o),a=run({},"after",o);
  assert.deepEqual([b.own,a.own,b.enemy,a.enemy],["First","Reinforced","Defender","Defender"]);
  near(b.total.own,q*p);
  // Two attackers have more control unless both miss and the defender kills one.
  near(a.total.own,q*(1-(1-p)**2*p));
  near(a.total.neutral,q*(1-p)**2*p);
  near(a.total.enemy,1-q);
  near(a.total.ownVP,3+5*q*(1-(1-p)**2*p));
  near(a.hold.ownVP,b.hold.ownVP);
  near(run({editSupport:"G1",ownRoute:2},"after",o).total.own,q);
  assert.equal(JSON.stringify(o),snapshot);
});
test("ranged removal can deny control without giving the shooter the marker",()=>{
  const result=run({mode:"ranged",distance:12});
  near(result.total.own,0);near(result.total.neutral,p);near(result.total.enemy,1-p);
  near(result.swing,0);near(result.denial,5*p);
  const far=run({mode:"ranged",distance:13});
  near(far.denial,0);near(far.total.enemy,1);
  const limit=run({score:{...score,ownPrior:44}});
  near(limit.total.ownVP,1);near(limit.swing,0);
  const unknown=run({score:{...score,ownPrior:null}});
  assert.equal(unknown.total.ownVP,null);
  assert.equal(unknown.swing,null);
  near(unknown.total.own,q*p);
});
test("AoS uses prior control on ties, optional 3D6 and conditional tactic scoring",()=>{
  const army=name=>({game:"aos",match:{found:[{models:1,unit:{name,keywords:["INFANTRY"],role:"Infantry",
    stats:{Move:"6",Health:"1",Control:"1",Save:"4+",UnitSize:"1",Cost:"50"},abilities:[],
    weapons:[{name:"Test",type:"MELEE",A:"1",hit:"4+",wound:"4+",rend:"-",D:"1"}]}}]}});
  const o={side:"B",game:"aos",deck:aosDeck,before:army("Blue"),enemy:army("Red"),first:"enemy",
    ownMission:"Into the Fire",enemyMission:"Into the Fire"};
  const opts={own:"B1",enemy:"A1",three:true,score:{...score,ownTactics:0,enemyTactics:0}};
  const result=run(opts,"before",o),charge=160/216;
  near(result.contact,charge);
  near(result.total.own,charge*p);near(result.total.enemy,1-charge*p);
  near(result.total.neutral,0);
  near(result.total.ownVP,3+7*charge*p);
  near(result.total.enemyVP,10-7*charge*p);
  const open=run({...opts,score:{...opts.score,ownTactics:null}},"before",o);
  assert.equal(open.total.ownVP,null);assert.equal(open.swing,null);
  near(open.total.ownLower,result.total.ownVP);
  near(open.total.ownUpper,result.total.ownVP+10);
});
test("bad inputs and benchmark mode cannot produce a spurious exchange",()=>{
  const o=setup(),list=field.roster(o);
  for(const patch of [{mode:"unknown"},{roll:1},{roll:13},{roll:null},{mode:"ranged",distance:null},{own:"G3"}])
    assert.equal(field.resolve(o,{...plan,...patch},list).status,"unknown");
  for(const blocked of [{...o,benchmark:true},{...o,setup:{benchmark:true}}]){
    assert.deepEqual(field.roster(blocked),{before:[],after:[],enemy:[]});
    assert.equal(field.resolve(blocked,plan,list).status,"unknown");
  }
});
