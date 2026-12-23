"use strict";
const test=require("node:test"), assert=require("node:assert/strict");
const {JSDOM}=require("jsdom");
const fs=require("node:fs");
const web=name=>fs.readFileSync(__dirname+"/../../web/"+name,"utf8");
test("Preflight reaches an opponent typo from a closed card and keeps advice optional",t=>{
  const dom=new JSDOM('<div id="pip-roster-checks"></div><div class="side b is-min"><button class="side-head"></button><textarea id="lb">Warboss\nStompaa (800 points)</textarea><details><div id="matched-b-0" tabindex="-1"></div></details></div>',{runScripts:"outside-only"});
  t.after(()=>dom.window.close());
  const w=dom.window,d=w.document;
  d.querySelector("button").onclick=()=>d.querySelector(".side").classList.remove("is-min");
  const e={key:"Boss",unit:{name:"Boss"}};
  w.MATCH={a:{found:[e],missed:[]},b:{found:[e],missed:["Stompaa (800 points)"],issues:{Boss:["not attached"]}}};
  const data={rows:[{e,amount:100}],warnings:[],ptLabel:"100 pts"};
  w.eval(web("learning.js"));
  const panel=d.querySelector("#pip-roster-checks");
  w.WHLearning.rosterChecks(data,data);
  assert.equal(panel.dataset.count,"1");
  panel.querySelector("button").click();
  assert.equal(d.activeElement.id,"lb");
  assert.equal(d.activeElement.value.slice(d.activeElement.selectionStart,d.activeElement.selectionEnd),"Stompaa (800 points)");
  assert.ok(!d.querySelector(".is-min"));
  w.MATCH.b.missed=[];
  w.WHLearning.rosterChecks(data,data);
  assert.equal(panel.dataset.count,"0");
  assert.match(panel.textContent,/Optional advice/);
  panel.querySelector("button").click();
  assert.equal(d.activeElement.id,"matched-b-0");
  assert.ok(d.querySelector(".side details").open);
});

test("Identical weapon names link to the exact choice on each source line",t=>{
  const dom=new JSDOM('<div id="pip-roster-checks"></div><div id="weapon-variant-a-0"><button data-variant="0"></button></div><div id="weapon-variant-a-1"><button data-variant="1"></button></div>',{runScripts:"outside-only"});
  t.after(()=>dom.window.close());
  const w=dom.window,d=w.document;
  const line="Squad";
  w.MATCH={a:{found:[],missed:[line,line],ambiguous:[{line,lineIndex:1},{line,lineIndex:3}]},b:{found:[{}],missed:[]}};
  const data={rows:[],warnings:[],ptLabel:"100 pts"};
  w.eval(web("learning.js"));
  w.WHLearning.rosterChecks(data,data);
  const buttons=d.querySelectorAll("[data-check]");
  assert.equal(buttons.length,2);
  buttons[1].click();
  assert.equal(d.activeElement.dataset.variant,"1");
  const html=web("index.html");
  for(const side of ["a","b"]){
    assert.equal(html.split('id="variant-'+side+'"').length,2);
    assert.ok(html.includes('id="weapon-variants-'+side+'"'));
  }
});
