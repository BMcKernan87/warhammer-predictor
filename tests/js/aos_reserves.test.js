// AoS reserve arrivals (web/aos_reserves.js) and their use in the five-round replay (round_game.js, cfg.ingress
// with game "aos"). Synthetic warscrolls and faction rules, made up for tests. Core rules 24.0-24.1 summary:
// no normal move on the turn of arrival but a charge is allowed; DEPLOY-ability reserves still off the board at
// the start of round four are destroyed.
"use strict";
const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs");
const R=require("../../web/aos_reserves.js"),H=require("../../web/round_game.js"),aos=require("./fixtures/aos_roster.js");
const boardDeps=new Function(fs.readFileSync(require.resolve("../../web/board.js"),"utf8")+
  ";return {DEPLOY40K,DEPLOYAOS,bdGeo,bdIn}")();
const ab=(name,phase,text)=>({name,phase,type:"Special",text});
const W=(name,A="2")=>({name,type:"MELEE",range:"",A,hit:"3+",wound:"3+",rend:"1",D:"1",abilities:""});
const unit=(name,keywords,abilities,move='6"')=>({name,role:"Infantry",keywords,stats:{Move:move,Save:"4+",Control:"1",Health:"2",Ward:"",UnitSize:"5",Cost:"120"},
  weapons:[W("Blade")],abilities});
const stalkers=unit("Tunnel Stalkers",["INFANTRY","TESTERS"],[
  ab("Dig In","Start of Turn","Declare: Pick this unit if it has not been deployed.\nEffect: Set up this unit in reserve in the deep tunnels. It has now been deployed."),
  ab("Burst Forth","Movement Phase","Declare: Pick this unit if it is in reserve in the deep tunnels.\nEffect: Set up this unit on the battlefield wholly within 6\" of a battlefield edge and more than 9\" from all enemy units.")]);
const raiders=unit("Sky Raiders",["CAVALRY","STORM HOST"],[]);
const giant=unit("Huge Brute",["MONSTER","STORM HOST"],[]);
const lurker=unit("Shade Lurker",["INFANTRY","TESTERS"],[
  ab("Hide","Start of Turn","Declare: Pick this unit if it has not been deployed.\nEffect: Set up this unit in reserve in the dark. It has now been deployed."),
  ab("Emerge","Movement Phase","Declare: Pick this unit if it is in reserve in the dark.\nEffect: Set up this unit wholly within 6\" of a friendly Dark Portal and more than 9\" from all enemy units.")]);
const traits=[
  {name:"The High Vault",kind:"Battle Traits",group:"Battle Traits",phase:"Start of Turn",
    text:"Declare: Pick a friendly non-MONSTER STORM HOST unit that has not been deployed.\nEffect: Set up that unit in reserve in the High Vault. It has now been deployed."},
  {name:"Lightning Drop",kind:"Battle Traits",group:"Battle Traits",phase:"Movement Phase",
    text:"Declare: Pick a friendly unit that is in reserve in the High Vault.\nEffect: Set up that unit anywhere on the battlefield more than 9\" from all enemy units. Add 1 to charge rolls for that unit for the rest of the turn."}];

test("own warscroll reserve and arrival: edge shape, DEPLOY ability",()=>{
  const a=R.arrival(stalkers,[]);
  assert.equal(a.status,"read");
  assert.deepEqual(a.shape,{kind:"edge",within:6,away:9});
  assert.equal(a.name,"Burst Forth");assert.equal(a.reserve.name,"Dig In");assert.equal(a.reserve.deploy,true);
  assert.equal(a.reserve.location,"in the deep tunnels");
});
test("battle trait reserve picks by keyword, arrival linked by location; non-MONSTER respected",()=>{
  const a=R.arrival(raiders,traits);
  assert.equal(a.status,"read");assert.equal(a.name,"Lightning Drop");assert.deepEqual(a.shape,{kind:"anywhere",away:9});
  assert.equal(a.chargeBonus,true);assert.equal(a.reserve.source,"Battle Traits · Battle Traits");
  assert.equal(R.arrival(giant,traits).reserve,null,"MONSTER excluded");
  assert.equal(R.picks("Declare: Pick a friendly DEATH or GRAVE unit that has not been deployed.",{keywords:["GRAVE"]}),true);
  assert.equal(R.picks("Declare: Pick a friendly DEATH or GRAVE unit that has not been deployed.",{keywords:["OTHER"]}),false);
  assert.equal(R.picks("Declare: Pick a friendly unit that has not been deployed.",{keywords:[]}),true);
});
test("unsupported set-ups are flagged with a reason, never guessed",()=>{
  const a=R.arrival(lurker,[]);
  assert.equal(a.status,"flagged");assert.match(a.reason,/Dark Portal/);
  assert.equal(R.arrival(aos.beast,[]).status,"flagged");
  assert.equal(R.arrival(aos.knights,[]).reserve,null);
  // Remove-and-set-up-again is a redeployment, not an arrival.
  assert.equal(R.shapeOf(aos.lord.abilities[1].text),null);
  assert.deepEqual(R.shapeOf("Effect: Set up this unit wholly within enemy territory and more than 9\" from all enemy units."),{kind:"territory",away:9});
});
test("place: every sampled point meets the shape and keeps clear of friends",()=>{
  const b={width:44,height:60,zones:{own:"z1",enemy:"z2"},markers:[{id:"M1",pos:[22,30],owner:"neutral"},{id:"M2",pos:[22,10],owner:"enemy"}]};
  const paths={valid:()=>true,route:(a,c)=>({distance:Math.hypot(a[0]-c[0],a[1]-c[1])})};
  const live=[{side:"enemy",pos:[22,12],models:5},{side:"enemy",pos:[10,40],models:5},{side:"own",pos:[30,50],models:5}];
  for(const shape of [{kind:"edge",within:6,away:9},{kind:"anywhere",away:9},{kind:"territory",away:9}]){
    const p=R.place(b,"own",shape,live,paths,{bdIn:(z,x,y)=>z==="z2"?y<=15:y>=45});
    assert.ok(p,shape.kind);
    for(const u of live.filter(u=>u.side==="enemy"))assert.ok(Math.hypot(u.pos[0]-p.pos[0],u.pos[1]-p.pos[1])>9);
    assert.ok(Math.hypot(30-p.pos[0],50-p.pos[1])>=2);
    if(shape.kind==="edge")assert.ok(Math.min(p.pos[0],p.pos[1],44-p.pos[0],60-p.pos[1])<=6);
    if(shape.kind==="territory")assert.ok(p.pos[1]<=15);
    assert.equal(p.goal,"M2","aims at the enemy-held marker first");
  }
  const crowd=[];for(let x=0;x<=44;x+=6)for(let y=0;y<=60;y+=6)crowd.push({side:"enemy",pos:[x,y],models:1});
  assert.equal(R.place(b,"own",{kind:"anywhere",away:9},crowd,paths),null);
});

const army=(rules,...found)=>({game:"aos",rules,match:{found},names:""});
const res={kind:"reserves",text:"reserve"};
const rulesA={...aos.rulesA,units:[...aos.rulesA.units,stalkers,raiders,lurker],faction_rules:[...aos.rulesA.faction_rules,...traits]};
const setup=()=>({game:"aos",side:"B",boardDeps,deck:require("../../web/missions_aos.json"),
  before:army(rulesA,{unit:aos.knights,models:5},{unit:stalkers,models:5,deploy:res},{unit:raiders,models:5,deploy:res},{unit:lurker,models:5,deploy:res}),
  enemy:army(aos.rulesB,{unit:aos.spearmen,models:20},{unit:aos.beast,models:1})});
function play(cfg){const sim=H.create(setup(),{first:"own",layout:"Into the Fire",seed:3,...cfg});for(let i=0;i<10;i++)sim.next();return sim.frames;}

test("replay: reserves arrive from the chosen round with their ability, may charge, never move that turn",()=>{
  for(const reserveRound of [1,2,3])for(let seed=1;seed<=12;seed++){
    const frames=play({ingress:true,reserveRound,seed});
    const start=frames[0];
    assert.ok(start.units.find(u=>u.name==="Shade Lurker").excluded.startsWith("In reserve · "),"unreadable set-up stays off");
    assert.ok(start.checks.some(c=>/core rules 24\.0–24\.1/.test(c)));
    const arrivals=frames.flatMap(f=>f.events.filter(e=>e.kind==="arrival").map(e=>({e,f})));
    for(const {e,f} of arrivals){
      assert.ok(f.round>=reserveRound);
      const u=f.units.find(x=>x.id===e.id);
      assert.equal(u.side,f.active);
      assert.ok(!f.moves.some(m=>m.id===e.id&&m.kind==="move"),"no normal move on arrival");
      for(const v of start.units.filter(v=>v.side!==u.side)){
        // Enemy positions before this turn's charges: arrival must be more than 9" from all of them.
        assert.ok(e.enemyDistance==null||e.enemyDistance>9);
      }
      assert.match(e.text,/no normal move, but it may charge/);
    }
    if(reserveRound<=3)assert.ok(arrivals.some(x=>x.e.ability==="Lightning Drop")&&arrivals.some(x=>x.e.ability==="Burst Forth"),"both shapes arrive, round "+reserveRound+" seed "+seed);
  }
});
test("replay: without the option AoS reserves stay off the board as before",()=>{
  const frames=play({});
  assert.ok(!frames.some(f=>f.events.some(e=>e.kind==="arrival")));
  assert.equal(frames[0].units.filter(u=>u.excluded==="In reserve").length,3);
  assert.throws(()=>H.create(setup(),{first:"own",layout:"Into the Fire",ingress:true,reserveRound:4}),/round 1, 2 or 3/);
});
test("replay: a DEPLOY reserve that never finds room is destroyed at the start of round four",()=>{
  const o=setup();
  // Make the edge set-up impossible: needs more than 99" from every enemy unit.
  const stuck=unit("Stuck Ones",["INFANTRY","TESTERS"],[stalkers.abilities[0],
    ab("Burst Forth","Movement Phase","Declare: Pick this unit if it is in reserve in the deep tunnels.\nEffect: Set up this unit on the battlefield wholly within 6\" of a battlefield edge and more than 99\" from all enemy units.")]);
  o.before.match.found.push({unit:stuck,models:5,deploy:res});
  const sim=H.create(o,{first:"own",layout:"Into the Fire",seed:2,ingress:true});
  for(let i=0;i<10;i++)sim.next();
  const f4=sim.frames.find(f=>f.round===4);
  const e=f4.events.find(e=>e.kind==="destroyed");
  assert.ok(e,"destroyed event in round 4");
  assert.match(e.text,/core rule 24\.1/);
  assert.ok(sim.frames.at(-1).units.find(u=>u.name==="Stuck Ones").excluded.startsWith("Destroyed"));
});

test("Pip's deployment block lists AoS reserve branches from warscrolls and battle traits",()=>{
  const vm=require("node:vm"),path=require("node:path");
  const found=[{unit:stalkers,models:5},{unit:raiders,models:5},{unit:lurker,models:5},{unit:aos.knights,models:5}];
  const ctx={C:require("../../web/calc.js"),WHAoSReserves:R,GAME:"aos",MATCH:{a:{found},b:{found:[{unit:aos.spearmen,models:10}]}},
    RS:{a:{faction_rules:traits},b:{faction_rules:[]}},state:()=>({fa:"Testers",fb:"Others",da:"",db:"",ra:"Sky Raiders in reserve",rb:""}),
    norm:x=>String(x).toLowerCase(),leadersOf:()=>[]};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,"../../web/unitreview.js"),"utf8"),ctx);
  const t=ctx.urDeployText();
  assert.match(t,/Tunnel Stalkers: not stated; could start on the table, in reserve \(Dig In; arrives with Burst Forth, wholly within 6″ of a battlefield edge/);
  assert.match(t,/Shade Lurker: not stated; could start on the table, in reserve \(Hide; arrival needs a table check\)/);
  assert.ok(!/Night Knights: not stated/.test(t));
  assert.match(t,/core rules 24\.0–24\.1/);
  assert.ok(!/Wargear not in the list/.test(t));
});
