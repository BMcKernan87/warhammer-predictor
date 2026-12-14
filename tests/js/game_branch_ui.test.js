"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path");
const {JSDOM} = require("jsdom");

function open(game,existing) {
  const {window:w} = new JSDOM("<main></main>",{runScripts:"outside-only",url:"https://example.invalid"});
  if (existing) w.localStorage.setItem("pip-record-v2",existing);
  for (const name of ["game_record","game_map","game_stepper","game_branch","coach_record","game_branch_ui"]) {
    // Restored personal records validate saved branch plans during initialization.
    w.eval(script(name));
  }
  function script(name) { return fs.readFileSync(path.join(__dirname,"../../web",name+".js"),"utf8"); }
  const forty = game === "40k";
  const unit = (id,side,name,xy,region,status="active") =>
    ({id,side,name,status,evidence:"Synthetic opening",...(forty ? {pos:xy} : {region})});
  const units = [unit("a","A",forty?"Wraiths":"Brutes",[4,12],"left"),unit("b","A",forty?"Wraiths":"Brutes",[12,12],"centre"),
    unit("t","B",forty?"Boyz":"Knights",[34,22],"right"),unit("r","B","Reserve squad",[45,30],"b-deployment","reserve")];
  const g = {game,source_hash:"fixture",title:"SECRET-title",armies:{A:{faction:forty?"Necrons":"Orruk Warclans",list:[]},
    B:{faction:forty?"Orks":"Soulblight Gravelords",list:[]}},spatial:{version:1,...(forty?{width:60,height:44,evidence:"Synthetic frame"}:{}),units,
    objectives:[{id:"o",name:"Centre",...(forty?{pos:[30,22]}:{region:"centre"}),evidence:"Starting mark"}]},
    events:[{round:1,side:"A",phase:"Movement",unit:units[0].name,event:"REVEALED movement",
      spatial:{unitId:"a",...(forty?{to:[10,15]}:{region:"centre"}),evidence:"Reported move"}},
      {round:2,side:"B",phase:forty?"Fight":"Combat",unit:"SECRET-future-unit",event:"SECRET-future-move"}],
    final:{winner:"B",note:"SECRET-outcome"}};
  const step = w.WHGameStepper, view = step.view(g,0);
  const ref = step.reference(g,g.events[0],"map-branch");
  const host = w.document.querySelector("main");
  const q = key => host.querySelector("[data-branch-"+key+"]");
  const field = key => host.querySelector('[data-branch-field="'+key+'"]');
  function edit(key,v) {
    field(key).value=v;
    field(key).dispatchEvent(new w.Event("input",{bubbles:true}));
  }
  const mount = extra => w.WHGameBranchUI.mount(host,{view,ref,side:"A",...extra});
  return {w,g,ref,view,host,q,field,edit,mount,next:()=>step.view(g,1),
    saved:()=>w.WHRecord.branches(game,ref),finish:()=>w.close()};
}
test("measured alternative uses the cutoff roster and draws an editable point with no future action",()=>{
  const s=open("40k"), {w,view,host,field,edit,q}=s, before=JSON.stringify(view);
  let committed, id;
  const ui=s.mount({expanded:true,onCommit:(plan,key)=>{committed=plan;id=key;assert.ok(ui.lock());}});
  assert.equal(q("panel").open,true);
  assert.deepEqual([...field("unitId").options].map(o=>o.textContent),["#1 Wraiths","#2 Wraiths"]);
  edit("kind","move");
  assert.ok(q("board"),"the grid can be tapped before the destination is known");
  assert.equal(ui.lock(),false);assert.match(q("status").textContent,/both destination/);
  const grid=q("board");
  grid.getBoundingClientRect=()=>({left:10,top:20,width:600,height:440});
  grid.dispatchEvent(new w.MouseEvent("click",{bubbles:true,clientX:310,clientY:240}));
  assert.equal(+field("x").value,30);assert.equal(+field("y").value,22);
  edit("objectiveId","o");edit("resource","1 CP");edit("reply","Stage a screen");edit("assumption","<script>Example</script>");
  assert.equal(host.querySelectorAll("script").length,0);
  assert.doesNotMatch(host.innerHTML,/SECRET|REVEALED/);
  assert.match(q("preview").textContent,/30″, 22″/);assert.equal(q("comparison").textContent,"");
  q("save").click();
  edit("x","5");q("reset").click();assert.equal(+field("x").value,30);
  edit("x","61");q("save").click();assert.match(q("status").textContent,/inside/);
  q("reset").click();
  q("commit").click();
  assert.deepEqual([...committed.destination.pos],[30,22]);assert.equal(id,s.saved()[0].id);
  assert.equal(q("form").hidden,true);assert.equal(q("saved").disabled,true);assert.equal(q("panel").open,false);
  ui.reveal(s.next());assert.match(q("comparison").textContent,/REVEALED movement/);
  assert.doesNotMatch(host.innerHTML,/SECRET/);
  assert.equal(JSON.stringify(view),before);
  const reopened=open("40k",w.localStorage.getItem("pip-record-v2"));
  reopened.mount({selectedId:id});
  assert.equal(reopened.q("panel").open,true);
  assert.equal(reopened.field("x").value,"30");assert.equal(reopened.field("reply").value,"Stage a screen");
  reopened.finish();s.finish();
});
test("AoS region, target and activation alternatives retain distinct choices at a single cutoff",()=>{
  const s=open("aos"), {w,q,field,edit,host}=s;
  const ui=s.mount({expanded:true});
  assert.equal(field("mode"),null);
  ui.select("b");edit("kind","move");edit("region","right");q("save").click();
  assert.match(q("preview").textContent,/Schematic regions/);
  assert.equal(q("board"),null);
  const move=s.saved()[0].id;
  edit("kind","target");edit("targetId","t");q("save").click();
  assert.deepEqual([...field("targetId").options].map(o=>o.value),["","t"]);
  edit("kind","activate");q("save").click();assert.equal(s.saved().length,3);
  q("saved").value=move;q("saved").dispatchEvent(new w.Event("change"));
  assert.equal(field("kind").value,"move");assert.equal(field("region").value,"right");assert.equal(field("unitId").value,"b");
  assert.doesNotMatch(host.innerHTML,/SECRET|REVEALED/);
  assert.ok(ui.lock());
  ui.reveal(s.view);assert.equal(q("comparison").textContent,"");assert.match(q("status").textContent,/cutoff/);
  ui.reveal(s.next());assert.match(q("comparison").textContent,/REVEALED movement/);
  const untouched=s.mount({});
  assert.ok(untouched.lock());untouched.reveal(s.next());
  assert.ok(q("panel").hidden);assert.equal(q("comparison").textContent,"");
  assert.doesNotMatch(host.innerHTML,/REVEALED movement/);
  s.finish();
});
test("closed optional planner leaves routine practice untouched, stale controls cannot save",()=>{
  const s=open("40k"), ui=s.mount({}), old=s.q("save");
  assert.equal(s.q("panel").open,false);assert.ok(ui.lock());assert.ok(s.q("panel").hidden);assert.equal(s.saved().length,0);
  s.mount({expanded:true});
  old.click();assert.equal(s.saved().length,0);
  s.w.benchmarkMode=()=>true;s.q("save").click();assert.equal(s.saved().length,0);
  s.finish();
});
