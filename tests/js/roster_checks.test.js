"use strict";
const test=require("node:test"), assert=require("node:assert/strict");
const {JSDOM}=require("jsdom");
const fs=require("node:fs");
const web=name=>fs.readFileSync(__dirname+"/../../web/"+name,"utf8");

test("The first action opens the shared review at the opponent's typo, skipping optional advice",t=>{
  const dom=new JSDOM(web("index.html"),{runScripts:"outside-only",url:"https://example.org/"});
  t.after(()=>dom.window.close());
  const w=dom.window,d=w.document,q=id=>d.getElementById(id);
  for(const file of ["army_rules.js","roster_review.js","learning.js"])w.eval(web(file));
  const RR=w.WHRosterReview, AR=w.WHArmyRules;
  const host=q("roster-review")||d.body.appendChild(d.createElement("div"));
  host.id="roster-review";
  const boss={key:"Boss#1",unit:{name:"Boss",points:[{models:"1 model",cost:"100"}]}};
  const lineup={fa:"Greens",fb:"Blues",da:"",db:"",la:"Boss",lb:"Boss\nStompaa (800 points)"};
  const match={a:{found:[boss],missed:[],issues:{"Boss#1":["not attached"]}},
    b:{found:[boss],missed:["Stompaa (800 points)"],missedAt:[{at:1,line:"Stompaa (800 points)"}]}};
  Object.assign(w,{GAME:"40k",IDX:{"40k":{}},EXAMPLES:{"40k":{}},D:{},RS:{a:{},b:{}},MATCH:match,ATTACH:{},
    deck:()=>null,norm:s=>s.toLowerCase(),primaryFor:()=>"Test",state:()=>lineup,
    WHRulesInPlay:{groups:m=>m.found.map(e=>({name:e.unit.name,members:[e]}))},
    listCheck:m=>({cost:AR.totalOf(m.found,{},"40k"),limit:1500,limitSource:"assumed"})});
  let target;
  function render(){
    const rows=["a","b"].map(side=>RR.build({side,faction:lineup["f"+side],match:match[side],
      entryIssues:side==="a"?[{key:"Boss#1",text:"not attached"}]:[]}));
    host.dataset.count=String(rows.reduce((n,r)=>n+RR.count(r),0));
    host.dataset.firstSide=rows.find(r=>RR.count(r))?.side||"";
    RR.render(host,rows,{go:(...args)=>{target=args;}});
    w.WHLearning.refresh();
  }
  w.WHLearning.init();render();
  assert.equal(q("pip-next-action").textContent,"Check both lists");
  assert.match(q("pip-next-detail").textContent,/1 item to review/);
  assert.match(q("pip-roster-a").textContent,/100 \/ 1,500 pts/);
  assert.match(q("pip-roster-a").textContent,/Optional · not attached/);
  host.querySelector("details").open=false;
  q("pip-next-action").click();
  assert.ok(host.querySelector("details").open);
  assert.equal(d.activeElement.dataset.rrGo,"b|line|1|");
  d.activeElement.click();
  assert.deepEqual(target,["b","line",1,""]);
  match.b.missed=[];match.b.missedAt=[];lineup.lb="Boss";render();
  assert.match(host.textContent,/Optional advice/);
  assert.equal(q("pip-next-action").textContent,"Prepare this matchup");
  const free={unit:{name:"Free",points:[{models:"1 model",cost:"0"}]}};
  const unread={unit:{name:"Unpriced"}};
  const [f,u]=w.WHLearning.groupUnits({found:[free,unread]},null,{},"40k");
  assert.equal(f.points,0);
  assert.equal(u.points,null);
});

test("Repeated weapon choices edit only their selected source line",t=>{
  const dom=new JSDOM('<div id="roster-review"></div>',{runScripts:"outside-only"});
  t.after(()=>dom.window.close());
  const w=dom.window,d=w.document;
  w.eval(web("roster_review.js"));
  const RR=w.WHRosterReview;
  let text="Boss\nSquad (80 pts)\nBoss\nSquad (80 pts)";
  const found=[1,3].map(at=>({unit:{name:"Squad"},at,key:"Squad#"+at,line:"Squad (80 pts)",choose:["Rifle Squad","Flamer Squad"]}));
  const row=RR.build({side:"a",faction:"Greens",match:{found}});
  RR.render(d.getElementById("roster-review"),[row],{edit:(side,fn)=>{assert.equal(side,"a");text=fn(text);}});
  assert.equal(RR.count(row),2);
  const buttons=d.querySelectorAll("[data-rr-pick]");
  assert.equal(buttons.length,4);
  buttons[3].click();
  assert.equal(text,"Boss\nSquad (80 pts)\nBoss\nFlamer Squad (80 pts)");
  const html=web("index.html");
  for(const side of ["a","b"]){
    assert.equal(html.split('id="variant-'+side+'"').length,2);
    assert.ok(html.includes('id="weapon-variants-'+side+'"'));
  }
});
