"use strict";
const test=require("node:test"), assert=require("node:assert/strict"), vm=require("node:vm");
const read=f=>require("node:fs").readFileSync(__dirname+"/../../web/"+f,"utf8");
const html=read("index.html");
const prices=game=>{
  const ctx={GAME:game,WHArmyLimits:require("../../web/army_limits.js"),RS:{a:{}}};
  vm.runInNewContext(read("unitreview.js"),ctx);
  vm.runInNewContext(html.slice(html.indexOf("function statLine("),html.indexOf("function listCheckHtml")),ctx);
  return ctx;
};
const knights={name:"Knights",keywords:[],stats:{UnitSize:"5",Cost:"190"}};
test("Displayed cost follows the selected size, including supplied overrides",()=>{
  const w=prices("aos");
  const found=[5,5,10].map(models=>({models,unit:knights}));
  assert.match(w.urCostDetail(found[0]),/5 models · 190 pts/);
  assert.match(w.urCostDetail(found[2]),/10 models · 380 pts.*Base 190 pts · Reinforced ×2/);
  assert.match(w.urCostDetail({...found[2],pts:390}),/Pasted 390 pts.*difference \+10 pts/);
  assert.equal(w.listCheck({found},"a",{la:""}).tot,760);
  assert.doesNotMatch(w.statLine(knights,false),/190 pts/);
});

test("A zero is known, missing catalog prices are omitted and named, upgrades count once",()=>{
  const w=prices("aos");
  const terrain={name:"Shrine",keywords:["Faction terrain"],stats:{Cost:0}};
  const found=[{unit:terrain},{unit:{name:"Regiment",keywords:[],stats:{Cost:1910}}}];
  assert.equal(w.urCost(found[0]).amount,0);
  assert.equal(w.listCheck({found},"a",{la:""}).tot,1910);
  delete terrain.stats.Cost;
  const partial=w.listCheck({found},"a",{la:""});
  assert.equal(w.urCost(found[0]).amount,null);
  assert.match(partial.summary,/1,910 known · missing Shrine/);
  const lp=require("../../web/listparse.js");
  for(const line of ["Shrine (0)","Shrine (0 Points)"]){
    const e=lp.parse({faction:"Testers",units:[terrain]},line,"aos").found[0];
    assert.equal(w.urCost(e).amount,0);
  }
  const g=prices("40k");
  const e={unit:{name:"Captain",points:[{models:"1 model",cost:100}]},enh:"Shield"};
  const rules={enhancements:[{name:"Shield",cost:15}]};
  assert.equal(g.urCost(e,rules).amount,115);
  assert.equal(g.urCost({...e,pts:110},rules).amount,110);
  assert.equal(g.urCost(e,{}).amount,null);
});

test("a reviewed group and its What if comparison count a normalized enhancement once",()=>{
  const w=prices("40k");
  vm.runInNewContext(read("whatif.js"),w);
  w.urRoleOf=()=>"holder";
  const rules={enhancements:[{name:"Boss’s Shield",cost:"15 pts",text:"Character model only."}]};
  const entry={unit:{name:"Captain",points:[{models:"1 model",cost:100}]},enh:"Boss's Shield"};
  const check=e=>{
    const price=w.urCost(e,rules), row={price,e,name:e.unit.name,pts:price.amount,pcts:{},n:1};
    return w.wiBuild({rows:[row]}, {found:[e]}, {names:""}, rules);
  };
  const estimated=check(entry);
  assert.equal(estimated.teams[0].points,115);
  assert.equal(estimated.warning.length,0);
  assert.equal(check({...entry,pts:115}).warning.length,0);
  const free=check({...entry,pts:0});
  assert.equal(free.teams[0].points,0);
  assert.match(free.warning[0],/0 pasted .*115 including upgrade/);
  const missing=check({...entry,enh:"Unknown"});
  assert.equal(missing.teams[0].points,null);
  assert.match(missing.warning[0],/price unknown/);
});
