"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const vm = require("node:vm"), fs = require("node:fs");
const limits = require("../../web/army_limits.js"), creator = require("../../web/list_creator.js");
const html = fs.readFileSync(__dirname + "/../../web/index.html","utf8");
function check(entries, rules, points=2000) {
  const env = {WHArmyLimits:limits,GAME:"40k",RS:{a:rules},norm:x=>x.toLowerCase(),urCost:()=>({amount:100}),
    leadersOf:(m,b)=>m.found.filter(e=>e.leading===b)};
  vm.runInNewContext(html.slice(html.indexOf("const BATTLE_SIZES ="), html.indexOf("function listCheckHtml")),env);
  const result = env.listCheck({found:entries},"a",{la:"Points limit: "+points+"\n"+(points===1000?"Incursion":"Strike Force")});
  const notes = [], built = creator.check40k({points,picks:entries,total:100*entries.length},rules,notes);
  return {result,built,notes};
}
test("Builder and Matchup agree on character allowance, repeatable upgrades and unsupported packs", () => {
  const entries = ["A","B","C","D","Tools","Tools"].map((enh,i)=>({unit:{name:"Unit "+i,keywords:i<4?["Character"]:[]},enh,warlord:i===0}));
  const rules = {enhancements:entries.map(e=>({name:e.enh,text:e.enh==="Tools"?"Squad unit only.":"Character model only.",cost:5}))};
  for(const points of [1000,2000]) {
    const {built,result,notes}=check(entries,rules,points);
    assert.deepEqual(built,Array.from(result.issues));
    assert.equal(built.length,points===2000?0:1);
    assert.equal(result.notes[0],notes[0]);
    assert.match(result.summary,/4 \/ [24] enhancements/);
  }
  const {notes,result}=check(entries,{...rules,edition:"10th"});
  assert.match(notes[0],/unavailable/);
  assert.equal(result.notes[0],notes[0]);
});
test("A datasheet's two-leader permission respects starting strength in both paths", () => {
  for(const models of [10,20]) {
    const guard = {unit:{name:"Squad",loadout:"Up to two Leader units at a starting strength of 20."},models,role:"bodyguard"};
    guard.attached = ["A","B"].map(name=>({unit:{name,leads:["Squad"]},leading:guard,warlord:name==="A"}));
    const {built,result}=check([guard,...guard.attached],{});
    assert.equal(built.length,models===20?0:1);
    assert.equal(result.issues.length,built.length);
    if(models===10) for(const issue of [built[0],result.issues[0]])assert.match(issue,/starting strength of 20/);
  }
});

test("Export, saved handoff, parser and Matchup preserve 975 spent at each target", () => {
  const lp=require("../../web/listparse.js");
  for (const game of ["40k","aos"]) for(const points of [1000,1500,2000,2500]) {
    const u={name:"Sentinel",models:[],keywords:["Character","Hero"],stats:{UnitSize:1,Cost:975},points:[{models:"1 model",cost:975}]};
    const p={unit:u,models:1,warlord:true,pts:975};
    const r={picks:[p],regs:[{hero:p}],points,game,total:975,faction:"Testers"};
    const text=creator.listText(r);
    assert.equal(limits.withTarget(text,points),text);
    assert.equal(limits.target(text,game),points);
    if(game==="40k") assert.ok(text.includes(({1000:"Incursion",2000:"Strike Force"}[points]||"Total")+" (975 Points)"));
    const rules={units:[u],faction:"Testers",detachments:[]};
    const m=lp.parse(rules,text,game);
    assert.deepEqual(m.missed,[],text);
    const env={WHArmyLimits:limits,GAME:game,RS:{a:rules},urCost:()=>({amount:975})};
    vm.runInNewContext(html.slice(html.indexOf("const BATTLE_SIZES ="),html.indexOf("function listCheckHtml")),env);
    const c=env.listCheck(m,"a",{la:text});
    assert.equal(c.tot,975);
    assert.equal(c.limit,points);
    if(points===1500||points===2500) assert.match(c.notes.join(" "),/format/i);
  }
  assert.equal(limits.target("Strike Force (1000 Points)","40k"),2000);
  assert.equal(limits.target(limits.withTarget("Strike Force (975 Points)",1000),"40k"),1000);
});

test("the detachment comparison carries custom limits without applying defaults", () => {
  const {audit}=require("../../web/detachment_audit.js");
  const rules={game:"40k",faction:"Testers",detachments:[{name:"Test",dp:5}],
    enhancements:[{name:"Tools",text:"Squad unit only.",cost:5},{name:"Shield",text:"Character model only.",cost:10}]};
  const found=["Shield","Tools","Tools"].map((enh,i)=>({unit:{name:i?"Squad":"Captain",keywords:i?[]:["Character"]},enh}));
  const env={WHArmyLimits:limits,GAME:"40k",RS:{a:rules,b:rules},MATCH:{a:{found},b:{found:[]}},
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
  assert.equal(enemy.dpLimit,2); assert.equal(enemy.enhLimit,2);
  assert.ok(!audit({...before,enhLimit:1}).issues.some(x=>x.includes("More than")));
});
