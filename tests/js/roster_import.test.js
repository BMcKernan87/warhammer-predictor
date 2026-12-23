"use strict";
const test=require("node:test"),assert=require("node:assert/strict");
const parser=require("../../web/listparse.js");
const unit=(name,models,cost)=>({name,keywords:[],models:[{name}],points:[{models:models+" models",cost}]});
const rules={faction:"Orks",units:[unit("Stompa",1,800),unit("Boyz",10,85),unit("Warboss",1,100)]};
test("Keep expensive typos for review, skip headings and suggest only a unique correction",()=>{
  const text="Orks (2000 Points)\nStrike Force (2000 Points)\nStompaa (800 points)\nTotal (800 pts)";
  const m=parser.parse(rules,text);
  assert.deepEqual(m.missed,["Stompaa (800 points)"]);
  assert.equal(m.suggestions[0].suggestion,"Stompa");
  assert.equal(m.found.length,0);
  const fixed=parser.parse(rules,text.replace("Stompaa","Stompa"));
  assert.deepEqual(fixed.missed,[]);
  assert.deepEqual(fixed.found.map(e=>[e.unit.name,e.pts]),[["Stompa",800]]);
  const ambiguous=parser.parse({...rules,units:[...rules.units,unit("Stompab",1,700)]},text);
  assert.equal(ambiguous.suggestions,undefined);
});

test("A Warlord bullet cannot consume the next top-level squad",()=>{
  for(const label of ["10x Boyz","10 Boyz","10x Boyz (85 Points)"]) {
    const m=parser.parse(rules,"Warboss (100 Points)\n  • Warlord\n"+label);
    assert.deepEqual(m.found.map(e=>[e.unit.name,e.models]),[["Warboss",1],["Boyz",10]]);
    assert.equal(m.found.reduce((n,e)=>n+(e.pts??e.unit.points[0].cost),0),185);
    assert.deepEqual(m.found[0].wargear,[]);
    assert.ok(m.found[0].warlord);
  }
  const m=parser.parse(rules,"Warboss\n  • Warlord\n1x Big choppa\nBoyz\n  • 1x Boyz\n    9x Boyz");
  assert.deepEqual(m.found[0].wargear,["1x Big choppa"]);
  assert.equal(m.found.length,2);
  assert.equal(m.found[1].models,10);
});

test("Combined Arms sample headings cannot duplicate the general",()=>{
  const units=[{name:"Kragnos, the End of Empires",stats:{UnitSize:1,Cost:580},keywords:["Hero"]}];
  const text="Kragnos Combined Arms — 1,930 points\nRegiment 1\n• Kragnos, the End of Empires (General)";
  const m=parser.parse({units,faction:"Test Host"},text,"aos");
  assert.deepEqual(m.missed,[]);
  assert.equal(m.found.length,1);
  assert.equal(m.found[0].pts,null);
});
