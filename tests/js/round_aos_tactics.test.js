// N5: AoS battle tactics in the five-round replay (aos_tactics.js + round_game.js). Synthetic armies; the deck is
// our own summary of the General's Handbook 2026-27 battle tactic cards (web/missions_aos.json).
"use strict";
const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs");
const T=require("../../web/aos_tactics.js"),H=require("../../web/round_game.js"),aos=require("./fixtures/aos_roster.js");
const deck=require("../../web/missions_aos.json");
const boardDeps=new Function(fs.readFileSync(require.resolve("../../web/board.js"),"utf8")+";return {DEPLOY40K,DEPLOYAOS,bdGeo,bdIn}")();
const army=(rules,...found)=>({game:"aos",rules,match:{found},names:""});
const o=cards=>({game:"aos",side:"B",boardDeps,deck,cards,
  before:army(aos.rulesA,{unit:aos.knights,models:5},{unit:aos.lord,models:1},{unit:aos.spearmen,models:10},{unit:aos.archers,models:10}),
  enemy:army(aos.rulesB,{unit:aos.spearmen,models:20},{unit:aos.beast,models:1},{unit:aos.archers,models:10})});
const play=(x,cfg={})=>{const sim=H.create(x,{first:"own",layout:"Into the Fire",seed:1,...cfg});for(let i=0;i<10;i++)sim.next();return sim;};

test("tactic order, coverage and single checks",()=>{
  const card=deck.battle_tactics["Smokescreen"];
  assert.deepEqual([0,1,2,3].map(i=>T.next(card,i)?.[0]??null),["Affray","Strike","Domination",null]);
  const cov=T.coverage(deck);assert.equal(cov.total,18);assert.equal(cov.read,15);
  assert.deepEqual(cov.notRead.sort(),["Break Their Defences","Master of Arms","No Survivors"]);
  const inside=(z,x,y)=>z==="mine"?y<10:z==="theirs"?y>34:false;
  const base={side:"own",zones:{own:"mine",enemy:"theirs"},inside,width:60,height:44,markers:[],units:{own:[],enemy:[]},hero:u=>!!u.hero,inCombat:()=>false,
    setUp:()=>false,moved:()=>false,charged:()=>false,startOwner:()=>"neutral",destroyed:{own:0,enemy:0},visible:()=>true,reach:3};
  assert.equal(T.check("Keep the Enemy Close",{...base,markers:[{id:"M1",pos:[30,22],owner:"own"}],units:{own:[],enemy:[{id:"B1",pos:[31,22]}]}}).met,true);
  assert.equal(T.check("Keep the Enemy Close",{...base,markers:[{id:"M1",pos:[30,22],owner:"own"}],units:{own:[],enemy:[{id:"B1",pos:[35,22]}]}}).met,false);
  assert.equal(T.check("Execute the Plan",{...base,markers:[{id:"M1",pos:[30,40],owner:"own"},{id:"M2",pos:[10,40],owner:"enemy"}]}).met,false);
  assert.equal(T.check("Execute the Plan",{...base,markers:[{id:"M1",pos:[30,40],owner:"own"},{id:"M2",pos:[10,40],owner:"own"}]}).met,true);
  assert.equal(T.check("Feign Weakness",{...base,destroyed:{own:2,enemy:1}}).met,true);
  assert.equal(T.check("Repel the Attackers",{...base,units:{own:[{id:"A1",pos:[30,22]},{id:"A2",pos:[31,22]},{id:"A3",pos:[30,23]}],enemy:[]}}).met,true);
  assert.equal(T.check("Form a Wall",{...base,units:{own:[{id:"A1",pos:[30,14]},{id:"A2",pos:[32,14]}],enemy:[]}}).met,true);
  assert.equal(T.check("Form a Wall",{...base,units:{own:[{id:"A1",pos:[30,20]},{id:"A2",pos:[32,20]}],enemy:[]}}).met,false);
  assert.equal(T.check("Claim What's Yours",{...base,units:{own:[{id:"A1",pos:[30,40],hero:true}],enemy:[]}}).met,true);
  assert.equal(T.check("Quick Pursuit",{...base}).met,true,"no fugitive");
  assert.equal(T.check("Master of Arms",base).met,null);
});

test("the replay completes tactics in order, at most one per card per turn, 5 VP each, none after seizing",()=>{
  let done=0;
  for(let seed=1;seed<=20;seed++){
    const sim=play(o({own:["Smokescreen","Siege of Ashes"],enemy:["Legend of the Parch"]}),{seed,priority:{2:"enemy",3:"own",4:"enemy",5:"own"}});
    assert.ok(sim.frames.at(-1).checks.some(c=>/^Battle tactics \(General's Handbook 2026-27\)/.test(c)));
    const seen={own:{},enemy:{}};
    for(const f of sim.frames){
      const ev=f.events.filter(e=>e.kind==="tactic"&&e.card);
      const per={};for(const e of ev){per[e.card]=(per[e.card]||0)+1;assert.equal(e.side,f.active);done++;
        const lv=seen[e.side][e.card]||0;assert.equal(e.level,T.ORDER[lv],"Affray, then Strike, then Domination");seen[e.side][e.card]=lv+1;}
      for(const n of Object.values(per))assert.equal(n,1);
      const aw=(f.awards||[]).find(a=>a.side===f.active&&a.window==="own-end");
      if(aw){assert.equal(aw.input.tactics,ev.length);if(ev.length)assert.ok(aw.notes.some(x=>new RegExp(ev.length+" battle tactic").test(x)));}
      const seized=f.events.find(e=>e.kind==="tactic"&&e.seized);
      if(seized){assert.equal(ev.length,0);assert.equal(seized.side,f.active);}
    }
  }
  assert.ok(done>0);
});
test("no cards, or tactics:false, keeps battle tactics unresolved as before",()=>{
  for(const sim of [play(o(null)),play(o({own:["Smokescreen"],enemy:[]}),{tactics:false})])
    for(const f of sim.frames)for(const a of (f.awards||[]).filter(a=>a.window==="own-end"))assert.equal(a.input.tactics,null);
  // a side with no cards counts 0 when the other side has cards
  const sim=play(o({own:["Smokescreen"],enemy:[]}));
  assert.ok(sim.frames.flatMap(f=>f.awards||[]).filter(a=>a.side==="enemy"&&a.window==="own-end").every(a=>a.input.tactics===0));
  // unjudged tactics are named in the award
  const b=play(o({own:["Blazing Onslaught"],enemy:[]}));
  assert.ok(b.frames.flatMap(f=>f.awards||[]).some(a=>a.side==="own"&&a.notes.some(n=>/Battle tactic not judged · Blazing Onslaught: Master of Arms/.test(n))));
});
