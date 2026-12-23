"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const vm = require("node:vm"), fs = require("node:fs");
const AR = require("../../web/army_rules.js"), creator = require("../../web/list_creator.js");
const lp = require("../../web/listparse.js");

test("Creator and Matchup share size, upgrade choices and conditional leader rules", () => {
  const rules = {enhancements:["A","B","C","Tools"].map(name=>({name,text:name==="Tools"?"Squad unit only.":"Character model only.",cost:5}))};
  const rows = ["A","B","C","Tools","Tools"].map((enh,i)=>({unit:{name:"Unit "+i,keywords:i<3?["Character"]:[]},enh,warlord:i===0}));
  const check = (entries,points,pack=rules) => {
    const reviewed=AR.check40k(entries,{limit:points,rules:pack});
    const built={points,rules:pack,picks:entries,total:100*entries.length};
    assert.deepEqual(creator.check40k(built),reviewed.issues.map(x=>x+"."));
    return {reviewed,built};
  };
  for(const points of [1000,2000]) {
    const {reviewed}=check(rows,points);
    assert.equal(reviewed.choices,4);
    assert.equal(reviewed.issues.length,points===2000?0:1);
  }
  const {reviewed,built}=check(rows,2000,{...rules,edition:"10th"});
  assert.equal(reviewed.cap,null); assert.ok(built.open.length);
  for(const models of [10,20]) {
    const guard={unit:{name:"Squad",loadout:"Up to two Leader units at a starting strength of 20."},models};
    const leaders=["Y","Z"].map(name=>({unit:{name,leads:["Squad"]},leading:guard,on:guard,warlord:name==="Y"}));
    const result=check([guard,...leaders],2000);
    assert.equal(result.reviewed.issues.length,models===20?0:1);
    if(models===10)assert.match(result.reviewed.issues[0],/below 20/);
  }
});

test("Export, saved handoff, parser and Matchup preserve 975 spent at each target", () => {
  for (const game of ["40k","aos"]) for(const points of [1000,1500,2000,2500]) {
    const u={name:"Sentinel",models:[],keywords:["Character","Hero"],stats:{UnitSize:1,Cost:975},points:[{models:"1 model",cost:975}]};
    const p={unit:u,models:1,warlord:true,pts:975};
    const r={picks:[p],regs:[{hero:p}],points,game,total:975,faction:"Testers"};
    const text=creator.listText(r);
    assert.equal(AR.withTarget(text,points),text);
    assert.equal(AR.limitOf(text,game).limit,points);
    assert.match(text,/Points used: 975/);
    const rules={units:[u],faction:"Testers",detachments:[]};
    const m=lp.parse(rules,text,game);
    assert.deepEqual(m.missed,[],text);
    assert.equal(AR.totalOf(m.found,rules,game).total,975);
    if(game==="40k"&&(points===1500||points===2500)){
      creator.check40k(r); assert.ok(r.open.some(x=>x.includes("Detachment Points")));
    }
  }
  assert.equal(AR.limitOf("Strike Force (1000 Points)","40k").limit,2000);
  assert.equal(AR.limitOf(AR.withTarget("Strike Force (975 Points)",1000),"40k").limit,1000);
});
test("selected prices retain explicit zero, unresolved tiers and normalized upgrades",()=>{
  const rules={enhancements:[{name:"Boss’s shield",cost:"15 pts"}]};
  const e={unit:{points:[{models:"1 model",cost:100},{models:"2 models",cost:""}]},models:1,enh:"Boss's shield"};
  assert.equal(AR.priceOf(e,rules,"40k").amount,115);
  assert.equal(AR.priceOf({...e,pts:0},rules,"40k").amount,0);
  assert.equal(AR.priceOf({...e,models:2},rules,"40k").amount,null);
  assert.equal(AR.priceOf({...e,models:3},rules,"40k").amount,null);
  assert.equal(AR.priceOf({...e,enh:"Other"},rules,"40k").amount,null);
  assert.equal(AR.priceOf({unit:{stats:{Cost:0}}},{},"aos").amount,0);
  assert.equal(AR.priceOf({unit:{stats:{Cost:"see page 0"}}},{},"aos").amount,null);
});

test("the detachment comparison carries custom limits without applying defaults", () => {
  const {audit}=require("../../web/detachment_audit.js");
  const rules={game:"40k",faction:"Testers",detachments:[{name:"Test",dp:5}],
    enhancements:[{name:"Tools",text:"Squad unit only.",cost:5},{name:"Shield",text:"Character model only.",cost:10}]};
  const found=["Shield","Tools","Tools"].map((enh,i)=>({unit:{name:i?"Squad":"Captain",keywords:i?[]:["Character"]},enh}));
  const env={WHArmyRules:AR,GAME:"40k",RS:{a:rules,b:rules},MATCH:{a:{found},b:{found:[]}},
    state:()=>({fa:"Testers",da:"Test",la:"Points limit: 1500",lb:"Points limit: 1000"}),deck:()=>null,primaryFor:()=>null};
  vm.runInNewContext(fs.readFileSync(__dirname+"/../../web/field_context.js","utf8"),env);
  const {before,after,enemy}=env.WHFieldContext.options("a",env.MATCH.a,"Points limit: 2000");
  const custom=audit(before), standard=audit(after);
  assert.equal(custom.dpLimit,null); assert.equal(custom.enhLimit,null);
  assert.equal(custom.dp,5); assert.equal(custom.enhCost,20);
  assert.ok(custom.unknown.some(x=>x.includes("Format unavailable")));
  assert.ok(!custom.issues.some(x=>x.includes("DP exceeds")));
  assert.equal(standard.dpLimit,3); assert.equal(standard.enhLimit,4);
  assert.ok(standard.issues.some(x=>x.includes("DP exceeds")));
  const previous = env.state;
  env.state=()=>({...previous(),pla:"1000"});
  const override=env.WHFieldContext.options("a",env.MATCH.a,"Points limit: 2000");
  assert.equal(override.before.dpLimit,2); assert.equal(override.after.dpLimit,2);
  assert.ok(audit({...before,enhLimit:1}).issues.some(x=>x.includes("More than")));
  assert.equal(enemy.dpLimit,2); assert.equal(enemy.enhLimit,2);
  assert.ok(!audit({...before,enhLimit:2}).issues.some(x=>x.includes("More than")));
});
