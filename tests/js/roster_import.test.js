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
