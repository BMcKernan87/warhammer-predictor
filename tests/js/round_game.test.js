// End-to-end games use the public board cards and entirely synthetic profiles.
"use strict";
const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs");
const H=require("../../web/round_game.js");
const paths=require("../../web/field_paths.js");
const {unit,wpn}=require("./fixtures/ab_roster.js"),aos=require("./fixtures/aos_roster.js");
const boardDeps=new Function(fs.readFileSync(require.resolve("../../web/board.js"),"utf8")+
  ";return {DEPLOY40K,DEPLOYAOS,bdGeo,bdIn}")();
const config={layout:"Tipping Point",first:"own",seed:16,terrain:[]};
function line(name,n=3,extras={}){
  const weapons=[wpn("Baton",{melee:true,A:2,BS:3,S:4,D:1}),wpn("Bolt",{range:90,A:2,BS:3,S:4,D:1})];
  return {models:n,unit:unit(name,{n,W:2,Sv:4,M:7,OC:2,weapons,...extras})};
}
function options(){
  const roster=(...found)=>({game:"40k",rules:{},match:{found},names:""});
  return {game:"40k",side:"A",boardDeps,deck:require("../../web/missions_40k.json"),
    ownMission:"Battlefield Dominance",enemyMission:"Battlefield Dominance",
    before:roster(line("Blue"),line("Anchor",1,{M:3,pts:40,weapons:[]})),
    after:roster(line("Blue",5),line("Anchor",1,{M:3,pts:40,weapons:[]})),
    enemy:roster(line("Red"),line("Guard",1,{M:3,pts:40,weapons:[]}))};
}
function run(o=options(),cfg=config,which="before"){
  const sim=H.create(o,cfg,which);
  for(let i=1;i<=10;i++)assert.equal(sim.next().turn,i);
  assert.equal(sim.next(),null);
  assert.equal(sim.frames.length,11);
  return sim;
}
function kingdoms(){
  const roster=(r,found)=>({game:"aos",rules:r,match:{found},names:""});
  return {game:"aos",side:"B",boardDeps,deck:require("../../web/missions_aos.json"),
    ownMission:"Into the Fire",enemyMission:"Into the Fire",
    before:roster(aos.rulesA,[{unit:aos.knights,models:5},{unit:aos.lord,models:1}]),
    enemy:roster(aos.rulesB,[{unit:aos.spearmen,models:5},{unit:aos.beast,models:1}])};
}

const unitAt=(frame,id)=>frame.units.find(u=>u.id===id);
const events=(sim,kind)=>sim.frames.flatMap(f=>f.events.filter(e=>e.kind===kind));
const dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-7,a+" != "+b);

test("a seeded five-round replay is deterministic and leaves the rosters untouched",()=>{
  const o=options(),before=JSON.stringify(o),sim=run(o);
  assert.equal(sim.frames[0].active,null);
  assert.equal(sim.frames[0].events.filter(e=>e.kind==="deploy").length,4);
  assert.deepEqual(sim.frames,run(o).frames);
  assert.notDeepEqual(sim.frames,run(o,{...config,seed:17}).frames);
  assert.equal(JSON.stringify(o),before);
  for(const f of sim.frames.slice(1)){
    assert.equal(f.round,Math.ceil(f.turn/2));
    assert.equal(f.active,f.turn%2?"own":"enemy");
    const chargers=new Set(f.events.filter(e=>e.kind==="charge"&&e.success).map(e=>e.id));
    let regular=false;
    for(const e of f.events){
      if(e.kind==="charge"){
        assert.ok(e.gap<=12);
        assert.ok(e.required>=Math.ceil(e.gap-1e-8));
        if(e.success)assert.ok(e.dice[0]+e.dice[1]>=e.gap-1e-8);
      }
      if(e.kind==="melee"){
        if(chargers.has(e.id))assert.equal(regular,false);
        else regular=true;
      }
    }
    for(const m of f.markers){
      const previous=sim.frames[f.turn-1].markers.find(old=>old.id===m.id);
      assert.equal(m.previous,previous.owner);
    }
  }
});
test("advancing and even editing an earlier snapshot cannot rewrite other turns",()=>{
  const sim=H.create(options(),config),start=sim.frames[0],stored=structuredClone(start);
  const t1=sim.next();
  assert.deepEqual(start,stored);
  start.units[0].pos[0]=99;
  start.units[0].wounds=0;
  if(start.units[0].key)start.units[0].key[0]="altered";
  start.markers[0].pos[0]=99;
  start.vp.own=42;
  t1.events.length=0;
  t1.moves[0].points.at(-1)[1]=0;
  for(let i=2;i<=10;i++)sim.next();
  assert.deepEqual(sim.frames.slice(2),run().frames.slice(2));
});
test("damage persists down to the last wound, and only living models fight and control",()=>{
  const sim=run();
  let partial=false,destroyed=false;
  for(const f of sim.frames.slice(1)){
    const prior=sim.frames[f.turn-1],wounds=new Map(prior.units.map(u=>[u.id,u.wounds]));
    const activated=new Set();
    for(const e of f.events.filter(e=>["ranged","melee"].includes(e.kind))){
      assert.ok(wounds.get(e.id)>0&&wounds.get(e.target)>0);
      assert.notEqual(unitAt(f,e.id).side,unitAt(f,e.target).side);
      assert.ok(!activated.has(e.kind+e.id));
      activated.add(e.kind+e.id);
      const before=wounds.get(e.target),after=before-e.damage;
      assert.ok(after>=0&&after<=before);
      assert.equal(e.lost,Math.ceil(before/2)-Math.ceil(after/2));
      wounds.set(e.target,after);
    }
    for(const u of f.units){
      assert.equal(u.wounds,wounds.get(u.id));
      assert.equal(u.models,Math.ceil(u.wounds/2));
      assert.equal(u.oc,2*u.models);
      partial||=u.wounds%2===1;
      destroyed||=!u.models;
    }
    for(const m of f.markers){
      const on=f.units.filter(u=>u.models>0&&dist(u.pos,m.pos)<=3+1e-8);
      for(const side of ["own","enemy"])
        assert.equal(m[side+"OC"],on.filter(u=>u.side===side).reduce((sum,u)=>sum+u.oc,0));
    }
  }
  assert.ok(partial&&destroyed);
  assert.ok(events(sim,"ranged").length&&events(sim,"melee").length);
});
test("40K scores each side at the correct time and carries totals forward",()=>{
  const sim=run(),vp={own:0,enemy:0};
  for(const f of sim.frames.slice(1)){
    const prior=sim.frames[f.turn-1];
    const byRound=f.awards.map(a=>a.window);
    assert.deepEqual(byRound,[["own-end"],["command","own-end"],["command"],["command"],["own-end"]][f.round-1]);
    for(const a of f.awards){
      assert.equal(a.side,f.active);
      assert.equal(a.open,false);
      // Test fixture holds both homes throughout. Early tempo pays 2 VP
      // for one non-home marker. Primary pays 3 for home plus 5 per other.
      const snapshot=a.window==="command"?prior:f;
      const count=snapshot.markers.filter(m=>m.owner===a.side).length;
      const early=f.round<=2&&a.window==="own-end";
      assert.equal(a.points,early?(count>1?2:0):3+5*(count-1));
      vp[a.side]+=a.points;
    }
    assert.deepEqual(f.vp,vp);
  }
  assert.ok(vp.own>0&&vp.enemy>0);
});
test("paired rosters preserve opposing deployment and charge dice, while alternate orders affect movement",()=>{
  const o=options(),current=run(o),edited=run(o,config,"after");
  const opponents=sim=>sim.frames[0].units.filter(u=>u.side==="enemy");
  assert.deepEqual(opponents(current),opponents(edited));
  assert.equal(unitAt(current.frames[0],"A1").models,3);
  assert.equal(unitAt(edited.frames[0],"A1").models,5);
  assert.deepEqual(events(current,"charge")[0].dice,events(edited,"charge")[0].dice);
  const order=goal=>run(o,{...config,order:{id:"A1",goal,round:1}});
  const hold=order("hold"),flank=order("M4");
  for(const alternate of [hold,flank])assert.deepEqual(alternate.frames[0],current.frames[0]);
  assert.deepEqual(unitAt(hold.frames[1],"A1").pos,unitAt(hold.frames[0],"A1").pos);
  assert.ok(!hold.frames[1].moves.some(m=>m.id==="A1"));
  assert.equal(unitAt(flank.frames[1],"A1").goal,"M4");
  assert.notDeepEqual(unitAt(flank.frames[1],"A1").pos,unitAt(current.frames[1],"A1").pos);
  assert.notDeepEqual(flank.frames.at(-1).vp,current.frames.at(-1).vp);
});
test("detours consume movement, a sealed table blocks movement and sight, and screens clip the first leg",()=>{
  const detour=run(options(),{...config,terrain:[{x:20,y:24,w:4,h:2}]});
  const m=detour.frames[1].moves[0];
  assert.ok(m.points.length>=3);
  near(m.distance,7);
  assert.ok(dist(m.points[0],m.points.at(-1))<m.distance);
  const sealed=run(options(),{...config,terrain:[{x:0,y:27,w:44,h:1}],order:{id:"A1",goal:"M1",round:1}});
  assert.equal(events(sealed,"ranged").length,0);
  assert.equal(events(sealed,"melee").length,0);
  assert.equal(events(sealed,"charge").length,0);
  assert.ok(events(sealed,"blocked").some(e=>/no route/i.test(e.text)));
  assert.ok(events(sealed,"blocked").some(e=>/no clear shot/i.test(e.text)));
  for(const f of sealed.frames)for(const u of f.units)assert.ok(u.side==="own"?u.pos[1]<27:u.pos[1]>28);
  const clip=H.travel({points:[[1,1],[9,1],[9,11]]},18,[{id:"far",pos:[8,1]},{id:"near",pos:[6,1]}],2);
  assert.equal(clip.blocker,"near");
  assert.ok(clip.distance>2.9&&clip.distance<3);
  assert.equal(clip.points.at(-1)[1],1);
});
test("AoS side B going second checks the battleplan after each player turn and keeps unreported tactics open",()=>{
  const o=kingdoms(),cfg={...config,first:"enemy",layout:"Into the Fire"},sim=run(o,cfg);
  assert.deepEqual(sim.frames,run(o,cfg).frames);
  assert.ok(events(sim,"melee").length);
  assert.ok(sim.frames[0].units.every(u=>u.id[0]===(u.side==="own"?"B":"A")));
  for(const f of sim.frames.slice(1)){
    const side=f.turn%2?"enemy":"own",other=side==="own"?"enemy":"own";
    const count=k=>f.markers.filter(m=>m.owner===k).length;
    const n=count(side),points=(n>=1?3:0)+(n>=2?3:0)+(n>count(other)?4:0);
    assert.equal(f.active,side);
    assert.equal(f.awards.length,1);
    const [a]=f.awards;
    assert.deepEqual([a.side,a.mission,a.window,a.points,a.open],[side,cfg.layout,"own-end",points,true]);
    assert.equal(f.vp[side],sim.frames[f.turn-1].vp[side]+points);
    assert.equal(f.vp[other],sim.frames[f.turn-1].vp[other]);
    assert.ok(a.notes.some(t=>/tactic/i.test(t)));
  }
});
test("all printed layouts run with their own deployment zones, board size and default terrain",()=>{
  for(const [o,cards] of [[options(),boardDeps.DEPLOY40K],[kingdoms(),boardDeps.DEPLOYAOS]]){
    for(const layout of Object.keys(cards)){
      const sim=run(o,{layout,first:"enemy",seed:13});
      assert.ok(sim.terrain.length);
      const map=paths.prepare({...sim.board,terrain:sim.terrain,clearance:.25});
      for(const u of sim.frames[0].units)assert.ok(boardDeps.bdIn(sim.board.zones[u.side],...u.pos));
      for(const f of sim.frames){
        for(const u of f.units)assert.ok(map.valid(u.pos),layout+" "+u.id);
        for(const m of f.moves){
          let length=0;
          for(let i=1;i<m.points.length;i++){
            const a=m.points[i-1],b=m.points[i];
            near(map.route(a,b).distance,dist(a,b));
            length+=dist(a,b);
          }
          near(length,m.distance);
          if(m.kind==="move")assert.ok(length<=unitAt(f,m.id).move+(m.run||0)+1e-7);
        }
      }
    }
  }
});
test("reserves, passengers and unmatched list lines are reported and stay out of play",()=>{
  const o=options(),m=o.before.match;
  m.found.push({...line("Rest"),deploy:{kind:"reserves"}},{...line("Ride"),deploy:{kind:"embarked"}});
  m.missed=["Unmatched"];
  const sim=run(o);
  assert.match(sim.frames[0].checks.join(" "),/unmatched/);
  for(const id of ["A3","A4"])for(const f of sim.frames){
    assert.ok(unitAt(f,id).excluded);
    assert.equal(unitAt(f,id).pos,null);
    assert.ok(!f.events.some(e=>e.id===id||e.target===id));
  }
  assert.throws(()=>H.create(o,{...config,order:{id:"A3",goal:"hold",round:1}}),/active group/);
});
test("benchmark, ambiguous deployment, malformed orders and obstructed objectives block play",()=>{
  const o=options();
  for(const change of [{benchmark:true},{setup:{benchmark:true}}])
    assert.throws(()=>H.create({...o,...change},config),/benchmark/);
  for(const patch of [{first:"unknown"},{layout:"Into the Fire"},{seed:-1},{seed:1.5},
    {terrain:[{x:21,y:29,w:2,h:2}]}])
    assert.throws(()=>H.create(o,{...config,...patch}));
  for(const bad of [{id:"B1"},{goal:"M0"},{round:6},{round:0}]){
    const order={id:"A1",goal:"M1",round:1,...bad};
    assert.throws(()=>H.create(o,{...config,order}));
  }
  assert.throws(()=>H.create(o,config,"other"));
});

test("Nazdreg keeps his own movement and loses bodyguard attack profiles after the last Meganob falls",()=>{
  const o=options();
  const body={...line("Meganobz",2,{W:1}),role:"bodyguard",group:1};
  const boss={...line("Nazdreg",1,{W:5,M:9,kw:["Infantry","Character"],weapons:[
    wpn("Baton",{melee:true,A:2,BS:3,S:4,D:1})]}),role:"leader",group:1};
  o.before.match.found.splice(0,1,body,boss);
  o.before.rules={game:"40k",faction:"Orks",detachments:[{name:"Bully Boyz",dp:1,abilities:[
    {name:"Test",text:"Friendly NOBZ/MEGANOBZ units’ melee attacks have [Sustained Hits 1]."}
  ]}]};
  o.before.names="Bully Boyz";
  o.before.faction="Orks";
  const trial={...config,seed:3};
  const sim=run(o,trial);
  const profile=u=>[u.models,u.move,u.range,u.ranged,u.melee];
  assert.deepEqual(profile(unitAt(sim.frames[0],"A1")),[3,7,90,true,true]);
  assert.deepEqual(profile(unitAt(sim.frames[2],"A1")),[1,9,0,false,true]);
  // Here the last Meganob dies before the group's first melee activation.
  // Every subsequent attack should be independent of the bodyguard grant.
  const replies=s=>events(s,"melee").filter(e=>e.id==="A1");
  assert.ok(replies(sim).length>1);
  assert.doesNotMatch(replies(sim)[0].notes.join(" "),/supported effects · Bully Boyz/i);
  const plain=run(o,{...trial,effects:false});
  assert.deepEqual(replies(sim).map(e=>e.damage),replies(plain).map(e=>e.damage));
});
test("the unit review isolates turn-end control, accounting for the previous AoS owner",()=>{
  const review=require("../../web/round_ui.js").contribution;
  const u={id:"A1",side:"own",pos:[1,1],oc:2,models:2};
  const frame={active:"own",turn:1,round:1,units:[u],events:[{id:u.id,kind:"charge",success:true},
    {id:u.id,kind:"melee",damage:4},{id:"B1",kind:"melee",damage:2}],markers:[
    {id:"M1",owner:"own",previous:"own",pos:[4,1],ownOC:4,enemyOC:2},
    {id:"M2",owner:"own",previous:"enemy",pos:[1,5],ownOC:2,enemyOC:1}]};
  const run={board:{game:"40k"},frames:[{},frame]};
  const x=review(run,1,u.id);
  assert.deepEqual(x.critical.map(m=>m.marker),["M1"]);
  assert.equal(x.damage,4);assert.equal(x.charges,1);assert.equal(x.attempts,1);
  assert.equal(review(run,0,u.id).critical.length,0);
  run.board.game="aos";
  assert.equal(review(run,1,u.id).critical.length,0);
  frame.markers[0].previous="enemy";
  assert.equal(review(run,1,u.id).critical.length,1);
});
test("a Lone Operative stays hidden beyond twelve inches unless attached",()=>{
  const o=options(),lone=line("Lone",1,{M:1,ab:["Lone Operative"],kw:["Infantry","Character"]});
  o.enemy.match.found=[lone];
  function firstTurn(){return H.create(o,config).next().events.filter(x=>x.id==="A1");}
  assert.ok(firstTurn().some(x=>x.kind==="blocked"&&x.text.includes("Lone Operative")));
  assert.ok(!firstTurn().some(x=>x.kind==="ranged"));
  o.enemy.match.found=[{...lone,group:1,role:"leader"},{...line("Bodyguard",2),group:1,role:"bodyguard"}];
  assert.ok(firstTurn().some(x=>x.kind==="ranged"&&x.distance>12));
});

test("AoS priority branches set the first turn per round and mark double turns",()=>{
  const o=kingdoms(),base={layout:"Into the Fire",first:"own",seed:5,terrain:[]};
  const legacy=H.create(o,base),branch=H.create(o,{...base,priority:{2:"enemy",3:"",4:"enemy",5:"own"}});
  for(let i=0;i<10;i++){legacy.next();branch.next();}
  assert.deepEqual(legacy.frames.slice(1).map(f=>f.active),Array.from({length:10},(_,i)=>i%2?"enemy":"own"));
  assert.deepEqual(legacy.priority,{1:"own",2:"own",3:"own",4:"own",5:"own"});
  assert.ok(legacy.frames.slice(1).every(f=>!f.priority.double));
  // Round 2 enemy first: the enemy ends round 1 and opens round 2 (double).
  assert.deepEqual(branch.frames.slice(1).map(f=>f.active),
    ["own","enemy","enemy","own","own","enemy","enemy","own","own","enemy"]);
  assert.deepEqual(branch.frames.slice(1).filter(f=>f.priority.double).map(f=>f.round),[2,3,4,5]);
  assert.deepEqual(branch.priority,{1:"own",2:"enemy",3:"own",4:"enemy",5:"own"});
  assert.equal(branch.frames[5].priority.chosen,false);
  assert.throws(()=>H.create(o,{...base,priority:{3:"both"}}),/round 3/);
  // 40K ignores priority: the same player goes first every round.
  const forty=H.create(options(),{...config,priority:{2:"enemy"}});
  for(let i=0;i<4;i++)forty.next();
  assert.deepEqual(forty.frames.slice(1).map(f=>f.active),["own","enemy","own","enemy"]);
  assert.equal(forty.priority,null);
});
