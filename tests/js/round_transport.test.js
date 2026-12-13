// Synthetic cards and practice positions. No external rules snapshot.
"use strict";
const test=require("node:test"),assert=require("node:assert/strict");
const T=require("../../web/round_transport.js"),E=require("../../web/battle_exchange.js");
const paths=require("../../web/field_paths.js");
const {unit}=require("./fixtures/ab_roster.js");
const member=(name,n,...kw)=>({models:n,unit:unit(name,{n,kw:["Orks","Infantry",...kw]})});
const truck=(name="Trukk",transport)=>({models:1,unit:{...unit(name,{n:1,kw:["Vehicle","Transport","ORKS"]}),transport}});
const groups=(vehicle,...people)=>E.units({game:"40k",match:{found:[vehicle,...people.map((e,i)=>({
  ...e,...(people.length===1?{}:{role:i===0?"bodyguard":"leader",group:1})
}))]}});
const check=(vehicle,...people)=>T.capacity(...groups(vehicle,...people),{faction:"Orks"});
const boss=member("Nazdreg",1,"CHARACTER","MEGA ARMOUR");
const mob=n=>member("Meganobz",n,"MEGA ARMOUR");
const boyz=n=>member("Boyz",n);
const wagon=()=>truck("Battlewagon");
const loaded="This model has a transport capacity of 10 ORKS INFANTRY models. "+
  "It cannot transport GHazghkull Thraka/JUMP PACK models. Each Mega Armour model takes up the space of 2 models.";

test("the dated Trukk check counts the leader and each Meganob independently",()=>{
  for(const [n,used,status] of [[3,8,"eligible"],[5,12,"eligible"],[6,14,"blocked"]]){
    const x=check(truck(),mob(n),boss);
    assert.deepEqual([x.status,x.capacity,x.used],[status,12,used]);
    assert.match(x.source,/2026-12-12/);
    assert.match(x.reason,/Nazdreg 1×2/);
  }
  assert.equal(check(truck(),boyz(10),boss).used,12);
  assert.equal(check(truck(),member("Stormboyz",5,"Jump Pack")).status,"blocked");
  assert.equal(check(truck(),member("Ghazghkull Thraka",1)).status,"blocked");
});
test("the Battlewagon counts a whole infantry group, oversized riders and explicit exclusions",()=>{
  const rider=member("Warboss",1,"Character");
  const x=check(wagon(),boyz(20),rider);
  assert.deepEqual([x.status,x.capacity,x.used],["eligible",22,21]);
  assert.equal(check(truck(),boyz(20),rider).status,"blocked");
  assert.equal(check(wagon(),member("Stormboyz",5,"JUMP PACK")).used,10);
  assert.equal(check(wagon(),member("Ghazghkull Thraka",1)).used,4);
  assert.equal(check(wagon(),member("Ghazghkull Thraka",2)).status,"unknown");
  assert.equal(check(wagon(),member("Gretchin",10,"GROTS")).status,"unknown");
  assert.equal(check(wagon(),member("Makari",1)).status,"unknown");
});
test("loaded capacity and all clauses take precedence, including a changed cost",()=>{
  const card=truck("Trukk",loaded.replace("2 models.","3 models."));
  const x=check(card,mob(3),boss);
  assert.deepEqual([x.status,x.capacity,x.used],["blocked",10,12]);
  assert.match(x.source,/Loaded/);
  assert.equal(check(card,member("Stormboyz",2,"Jump Pack")).status,"blocked");
  const alt=truck("Test transport",loaded.replace("Thraka/JUMP","Thraka  or \n JUMP"));
  assert.equal(check(alt,mob(4),boss).used,10);
  const [carrier,group]=groups(wagon(),mob(4),boss);
  carrier.unit={...carrier.members[0].unit,transport:loaded};
  const fromTop=T.capacity(carrier,group,{faction:"Orks"});
  assert.deepEqual([fromTop.status,fromTop.capacity,fromTop.used],["eligible",10,10]);
  carrier.members[0].unit.transport=loaded.replace("10","8");
  assert.equal(T.capacity(carrier,group,{faction:"Orks"}).status,"unknown");
  const multi=truck("Battlewagon",loaded.replace("10","18")
    .replace("It cannot transport GHazghkull Thraka/JUMP PACK models. ","")
    .replace("Mega Armour","MEGA ARMOUR / JUMP PACK")+" Each Ghazghkull Thraka model takes up the space of 4 models.");
  assert.equal(check(multi,member("Stormboyz",8,"Jump Pack")).used,16);
  assert.equal(check(multi,member("Ghazghkull Thraka",1)).used,4);
});
test("never substitute a dated rule for missing eligibility or unsupported staged text",()=>{
  for(const invalid of ["?",loaded+" Additional conditions apply.",loaded.replace("Mega Armour","Mega Armour and Leader"),
      loaded.replace("10","0"),loaded.replace(" ORKS",""),loaded.replace("10","1.5"),loaded.replace("2 models.","2 models if equipped."),
      loaded+" Each Mega Armour model takes up the space of 3 models.",loaded.replace("JUMP PACK","OTHER")]){
    const result=check(truck("Trukk",invalid),boyz(5));
    assert.equal(result.status,"unknown",invalid);
    assert.equal(result.used,null);
  }
  for(const other of ["Battlewagon Custom","Big Trukk","Foo","constructor","__proto__"])
    assert.equal(check(truck(other),boyz(5)).status,"unknown");
  for(const unresolved of [member("Stormboyz",5),member("Meganobz",3),member("Nazdreg",1),{...boss,ally:"Other"}])
    assert.equal(check(truck(),boyz(3),unresolved).status,"unknown");
});
test("unknown sizes or keywords, allied entries and mixed sides cannot confirm a manifest",()=>{
  const [c,g]=groups(truck(),boyz(5),boss),opts={faction:"Orks"};
  const baseline=JSON.stringify([c,g]);
  assert.equal(T.capacity(c,g,opts).status,"eligible");
  assert.equal(JSON.stringify([c,g]),baseline);
  assert.equal(T.capacity(c,c,opts).status,"blocked");
  assert.equal(T.capacity(c,{...g,side:"B"},opts).status,"blocked");
  assert.equal(T.capacity(c,{...g,game:"aos"},opts).status,"unknown");
  assert.equal(T.capacity(c,g,{faction:"Other"}).status,"unknown");
  assert.equal(T.capacity(c,{...g,models:g.models-1},opts).status,"unknown");
  for(const kw of [[],["ORKS"],["INFANTRY"],["ORKS","MOUNTED"],["ORKS","Not Infantry"]]){
    g.members[0].unit.keywords=kw;
    assert.notEqual(T.capacity(c,g,opts).status,"eligible");
  }
});
const board=paths.prepare({width:20,height:20,clearance:.25});
const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
function scene(side="own",others=[]){
  const carrier={id:"1",side,pos:[10,10],models:1};
  return {carrier,goal:[18,10],units:[carrier,...others],paths:board,radius:3};
}
test("disembark advances up to three inches and respects both sides, screens and occupied points",()=>{
  for(const side of ["own","enemy"]){
    const config=scene(side),target=[13,10];
    assert.deepEqual(T.exitPoint(config),target);
    assert.deepEqual(T.exitPoint({...config,radius:1}),[11,10]);
    const foe={id:"2",models:2,pos:[15,10],side:side==="own"?"enemy":"own"};
    const screened=scene(side,[foe]),p=T.exitPoint(screened);
    assert.ok(distance(p,foe.pos)>2);
    assert.ok(distance(config.carrier.pos,p)<=3+1e-8);
    assert.deepEqual(p,T.exitPoint(screened));
    assert.deepEqual(T.exitPoint(scene(side,[{...foe,models:0}])),target);
    const friend={id:"3",models:1,pos:target,side};
    assert.notDeepEqual(T.exitPoint(scene(side,[friend])),target);
    assert.ok(T.exitPoint({...config,goal:config.carrier.pos}));
  }
});
test("exit routes avoid solid terrain and fail closed when screened or cut off",()=>{
  const obstacles=paths.prepare({width:20,height:20,clearance:.25,terrain:[{x:11,y:9,w:1,h:2}]});
  const cfg={...scene(),paths:obstacles},p=T.exitPoint(cfg);
  assert.ok(obstacles.valid(p)&&obstacles.route(cfg.carrier.pos,p).distance<=3+1e-8);
  const disconnected=paths.prepare({width:20,height:20,terrain:[{x:11,y:0,w:1,h:20}]});
  assert.equal(T.exitPoint({...cfg,paths:disconnected}),null);
  const ring=Array.from({length:10},(_,i)=>({id:"B"+i,side:"enemy",models:1,
    pos:[10+1.9*Math.cos(i*Math.PI/5),10+1.9*Math.sin(i*Math.PI/5)]}));
  assert.equal(T.exitPoint(scene("own",ring)),null);
  for(const radius of [0,-1,4,NaN,Infinity])assert.equal(T.exitPoint({...cfg,radius}),null);
  assert.equal(T.exitPoint({...cfg,carrier:{...cfg.carrier,models:0}}),null);
});

test("emergency samples stay within the December 3-inch preference and flag surrounded carriers",()=>{
  const cfg=scene();
  cfg.carrier.models=0;
  const point=T.emergencyPoint(cfg);
  assert.ok(distance(point,cfg.carrier.pos)>0&&distance(point,cfg.carrier.pos)<=3);
  const enemies=Array.from({length:12},(_,i)=>({side:"enemy",models:1,
    pos:[10+1.7*Math.cos(i*Math.PI/6),10+1.7*Math.sin(i*Math.PI/6)]}));
  assert.equal(T.emergencyPoint({...cfg,units:enemies}),null);
});
