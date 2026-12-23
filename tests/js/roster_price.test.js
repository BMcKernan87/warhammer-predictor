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
