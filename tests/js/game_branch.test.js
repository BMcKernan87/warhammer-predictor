"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const Branch = require("../../web/game_branch.js");
const Stepper = require("../../web/game_stepper.js");

function source(game = "40k") {
  const aos = game === "aos";
  const name = aos ? "Ardboys" : "Immortals";
  const opponent = aos ? "Blood Knights" : "Boyz";
  const unit = (id,name,side,pos,status="active") => ({id,name,side,pos,status,evidence:"Fixture deployment"});
  return {game, source_hash:"test-replay", armies:{
    A:{faction:aos ? "Orruk Warclans" : "Necrons",list:[name,name]},
    B:{faction:aos ? "Soulblight Gravelords" : "Orks",list:[opponent]}},
    spatial:{version:1, width:60,height:44,evidence:"Fixture board",units:[
      unit("a",name,"A",[1,1]), unit("a2",name,"A",[4,3]), unit("b",opponent,"B",[9,1]),
      unit("unknown","Unplaced","B",null),unit("held","Reserve","B",null,"reserve")],
      objectives:[{id:"c",name:"Crossroads",pos:[6,1],owner:"B",evidence:"Fixture marker"}]},
    events:[{eventId:"first-action",round:1,phase:"Movement",side:"A",turn:"B",unit:name,
      event:"moves",result:"WITHHELD RESULT",spatial:{unitId:"a",to:[4,1],owner:"A",objectiveId:"c",evidence:"WITHHELD QUOTE"}},
      {eventId:"later",side:"B",round:1,phase:aos?"Combat":"Fight",unit:"WITHHELD UNIT",event:"attacks"}],
    final:{winner:"B",a:400,b:500,note:"WITHHELD FINAL"}};
}
const branch = {kind:"move",unitId:"a",destination:{pos:[7,1]},objectiveId:"c",
  resource:"Reserve one command point",reply:"Countercharge",assumption:"The screen stays in place"};
const renderRow = (rows,label) => rows.find(row => row.label === label);
function freeze(value) {
  if (value && typeof value === "object" && !Object.isFrozen(value)) {
    Object.freeze(value);
    Object.values(value).forEach(freeze);
  }
  return value;
}

for (const game of ["40k","aos"]) test(game + " measurable alternative has its own assumptions and no observed result", () => {
  const g = freeze(source(game)), before = freeze(Stepper.view(g,0)), after = freeze(Stepper.view(g,1));
  const ref = Stepper.reference(g,g.events[0],"map-choice");
  const result = Branch.project(before, freeze(structuredClone(branch)),"A");
  assert.equal(result.plan.unitId,"a");
  assert.deepEqual(result.position,{pos:[7,1]});
  assert.equal(renderRow(result.rows,"Straight-line displacement").value,"6″ between markers");
  assert.match(renderRow(result.rows,"Closest located enemy").value,/2″.*1 of 2/);
  assert.equal(renderRow(result.rows,"Objective marker gap").value,"1″ between markers");
  assert.match(renderRow(result.rows,"Order").value,/\[a\]/);
  assert.match(result.checks.join(" "),game === "aos" ? /activation priority/ : /mission/);
  const rows = Branch.compare(before,after,result.plan,ref,"A");
  assert.deepEqual(renderRow(rows,"Gap to Crossroads"),{
    label:"Gap to Crossroads",before:"5″ between markers",alternative:"1″ between markers",recorded:"2″ between markers"});
  const control = renderRow(rows,"Control of Crossroads");
  assert.match(control.before,game==="aos"?/Soulblight/:/Orks/);
  assert.match(control.alternative,/Unresolved/);
  assert.match(control.recorded,game==="aos"?/Orruk/:/Necrons/);
  assert.equal(renderRow(rows,"Resource commitment").alternative,branch.resource);
  assert.doesNotMatch(JSON.stringify([result,rows]),/WITHHELD|400|500/);
  assert.deepEqual(result,Branch.project(before,JSON.parse(JSON.stringify(result.plan)),"A"));
  assert.deepEqual(before.frame.units[0].pos,[1,1]);
  assert.deepEqual(after.frame.units[0].pos,[4,1]);
});

test("hold and activate operate with unknown positions; target uses distinct identities",()=>{
  const g = source("aos"), before = Stepper.view(g,0), after = Stepper.view(g,1), ref = Stepper.reference(g,g.events[0]);
  const activate = {kind:"activate",unitId:"a2"};
  const orders = renderRow(Branch.compare(before,after,activate,ref,"A"),"Next order");
  assert.match(orders.alternative,/Ardboys \[a2\]/);
  assert.match(orders.recorded,/Ardboys \[a\]/);
  const target = Branch.project(before,{kind:"target",unitId:"a2",targetId:"unknown"},"A");
  assert.equal(renderRow(target.rows,"Target marker gap").value,"Separation unknown");
  assert.match(target.checks.join(" "),/eligibility/);
  const hold = Branch.project(before,{kind:"hold",unitId:"unknown"},"B");
  assert.deepEqual(hold.position,{});
  for (const invalid of [{kind:"hold",unitId:"b"}, {kind:"target",unitId:"a",targetId:"a2"},
    {kind:"target",unitId:"a",targetId:"held"},{...activate,unitId:"WITHHELD-UNIT"},{...activate,objectiveId:"missing"}]) {
    assert.throws(()=>Branch.project(before,invalid,"A"));
  }
});

test("schematic regions, stale coordinates and an unsupported move cannot establish a range",()=>{
  const g = source(), gRegions = structuredClone(g);
  delete gRegions.spatial.width; delete gRegions.spatial.height;
  gRegions.spatial.units[0].region = "left";
  gRegions.spatial.objectives[0].region = "centre";
  const regionView = Stepper.view(gRegions,0);
  const plan = Branch.project(regionView,{...branch,destination:{region:"centre"}});
  assert.deepEqual(plan.position,{region:"centre"});
  assert.equal(renderRow(plan.rows,"Objective marker gap").value,"Same schematic region");
  assert.doesNotMatch(JSON.stringify(plan.rows),/″/);
  assert.throws(()=>Branch.project(regionView,branch),/dimensions/);
  g.events[0].spatial = {unitId:"a"};
  const moved = Stepper.view(g,1), projected = Branch.project(moved,{kind:"hold",unitId:"a"});
  assert.deepEqual(projected.position,{});
  assert.equal(renderRow(projected.rows,"Closest located enemy").value,"Enemy spacing unknown");
  for (const status of ["unknown","destroyed","reserve"]) {
    g.spatial.units[1].status = status;
    assert.throws(()=>Branch.project(Stepper.view(g,0),{kind:"hold",unitId:"a2"},"A"),/available/);
    assert.throws(()=>Branch.project(Stepper.view(g,0),{kind:"target",unitId:"b",targetId:"a2"},"B"),/available/);
  }
  delete g.spatial.units[1].status;
  const unconfirmed = Branch.project(Stepper.view(g,0),{kind:"hold",unitId:"a2"});
  assert.match(unconfirmed.checks.join(" "),/Confirm the selected unit is available/);
  const stale = Branch.project(moved,{kind:"hold",unitId:"a2"});
  assert.match(renderRow(stale.rows,"Starting marker").value,/step 1/);
});

test("validate bounds and order-specific fields on entry and restore",()=>{
  const view = Stepper.view(source(),0);
  const hold = {kind:"hold",unitId:"a"};
  assert.deepEqual(Branch.normalizePlan({...hold,resource:"   ",reply:" A reply ",assumption:"",objectiveId:""}),{...hold,reply:"A reply"});
  for (const plan of [null,{}, {...hold,kind:"constructor"},{...hold,kind:["hold"]}, {...hold,unitId:"X".repeat(65)},
    {...hold,final:{winner:"A"}}, {...hold,targetId:"b"}, {...hold,destination:{pos:[1,1]}},
    {kind:"target",unitId:"a",targetId:"a"},{...hold,resource:"x".repeat(301)},
    ...[{}, {pos:[Infinity,0]},{pos:Array(2)},{pos:[60.01,0]},{pos:[0,44.01]},{pos:[-0.1,10]},{pos:[1,2,3]},
      {region:"middle"},{region:"right",pos:[1,1]}].map(destination => ({...branch,destination}))])
    assert.throws(()=>Branch.project(view,plan));
  assert.deepEqual(Branch.project(view,{...branch,destination:{pos:[60,44]}}).position,{pos:[60,44]});
});

test("recorded comparison requires the pinned, adjacent disclosure, including full source order",()=>{
  const g = source(), before = Stepper.view(g,0), after = Stepper.view(g,1), last = Stepper.view(g,2);
  const ref = Stepper.reference(g,g.events[0]);
  for (const [b,a,r] of [[before,before,ref], [before,last,ref],[after,last,ref],
    [before,after,{...ref,cutoffId:"edited"}],[before,after,{...ref,eventId:"other"}],
    [before,{...after,game:"aos"},ref], [before,{...after,history:[{eventId:"different"},after.history[1]]},ref]])
    assert.throws(()=>Branch.compare(b,a,branch,r),/cutoff/);
});

test("only supplied simulation CP balances bracket a declared spend, including zero",()=>{
  const g = source();
  g.vtt = {version:1, initial:{phase:"deployment",round:0,resources:{a:2,b:7}}};
  g.events[0].resources = {a:0,b:9};
  g.events[1].resources = {a:777,b:888};
  const plan = {...branch,resource:"Spend 1 CP"};
  assert.ok(!Branch.project(Stepper.view(g,0),plan,"A").rows.some(row => row.label.includes("command points")));
  g.simulation = true;
  const before = Stepper.view(g,0), after = Stepper.view(g,1), ref = Stepper.reference(g,g.events[0]);
  const projection = Branch.project(before,plan,"A");
  assert.match(renderRow(projection.rows,"Acting army’s command points at cutoff").value,/^2 CP/);
  const rows = Branch.compare(before,after,plan,ref,"A");
  assert.deepEqual(renderRow(rows,"Acting army’s command points"),{
    label:"Acting army’s command points",before:"2 CP",alternative:"Balance after the proposed order unresolved",recorded:"0 CP"});
  assert.equal(renderRow(rows,"Resource commitment").alternative,"Spend 1 CP");
  assert.doesNotMatch(JSON.stringify([projection,rows]),/777|888/);
  delete g.vtt.initial.resources;
  assert.equal(renderRow(Branch.compare(Stepper.view(g,0),after,plan,ref,"A"),"Acting army’s command points").before,"Balance unknown");
});
