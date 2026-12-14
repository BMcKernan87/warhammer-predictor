// Synthetic corrections. The parent stepper supplies the revision and cutoff.
"use strict";
const assert = require("node:assert/strict"), test = require("node:test");
const fs = require("node:fs"), path = require("node:path");
const {JSDOM} = require("jsdom");

function setup(game, {measured = false, duplicate = false, deployment = false, event = {}} = {}) {
  const {window:w} = new JSDOM('<div id="map"></div><div id="editor"></div>', {runScripts:"outside-only"});
  const host = w.document.querySelector("#editor"), mapHost = w.document.querySelector("#map");
  w.eval(["board","game_map","game_map_view","game_map_editor"].map(file =>
    fs.readFileSync(path.join(__dirname, "../../web/" + file + ".js"),"utf8")).join("\n"));
  const api = w.WHGameMapEditor, unit = game === "40k" ? "Meganobz" : "Blood Knights";
  const source = {game, armies:{
    A:{faction:game === "40k" ? "Orks" : "Soulblight Gravelords", list:[unit, ...(duplicate ? [unit] : [])]},
    B:{faction:game === "40k" ? "Necrons" : "Orruk Warclans", list:["Enemy <img>"]}},
    spatial:{version:2, observations:[], ...(measured ? {width:60,height:44,evidence:"Supplied geometry",
      objectives:[{id:"o", name:"Centre",pos:[30,22],evidence:"Centre marker"}]} : {})}};
  const list = [{kind:"deploy", eventId:"start", round:0, phase:"Deployment"},
    {kind:"event", eventId:"move", round:1, phase:"Movement", side:"A", unit, event:duplicate ? "moves onto the centre objective" : "moves north", ts:"05:20", ...event}];
  const index = deployment ? 0 : 1, step = list[index];
  const q = key => host.querySelector("[data-map-" + key + "]");
  const change = (key, val) => { q(key).value = val; q(key).dispatchEvent(new w.Event("change", {bubbles:true})); };
  const saves = [], calls = [];
  function mount(edits = {board:null,observations:[]}, focus) {
    const g = {...source, spatial:{...source.spatial, ...api.context(edits.board), observations:edits.observations}};
    const frame = w.WHGameMap.frame(g,list,index);
    mapHost.innerHTML = w.WHGameMapView.render(frame,{focus});
    api.mount(host, {mapHost, frame, step, focus, edits, save:e => saves.push(JSON.parse(JSON.stringify(e))),
      undo:() => calls.push("undo"), redo:() => calls.push("redo"), canUndo:true, canRedo:true});
    q("editor").open = true;
    return frame;
  }
  const frame = mount();
  return {api,w,host,mapHost,q,change,mount,saves,calls,frame};
}
const pin = row => ({...row, id:"correction", sourceHash:"test", sourceRef:"05:20", occurredAtEventId:"move", availableAtEventId:"move"});

test("schematic keyboard controls save a sourced region and independent status, then remove only the location", () => {
  const {q,change,mount,saves,frame,calls,mapHost} = setup("aos");
  mapHost.querySelector("[data-edit-selected]").click();
  assert.equal(q("kind").value, "region");
  assert.equal(q("point").hidden, true);
  change("value","centre"); q("apply").click();
  assert.equal(saves.length,0);
  change("basis","user-observation"); q("evidence").value = "At centre, 05:20"; q("apply").click();
  const loc = pin(saves[0].observations[0]);
  assert.equal(loc.subjectId,frame.units[0].id);
  assert.deepEqual([loc.kind,loc.precision,loc.value,loc.provenance],["position","region","centre","user-observation"]);
  const future = {...loc,id:"later",evidence:"SEALED",occurredAtEventId:"next",availableAtEventId:"next"};
  const updated = mount({observations:[loc,future]});
  assert.equal(updated.units[0].region,"centre");
  assert.equal(q("evidence").value,loc.evidence);
  change("kind","status"); assert.equal(q("evidence").value,"");
  change("value","destroyed"); q("evidence").value = "Removed at this step"; q("apply").click();
  const death = {...pin(saves[1].observations[2]),id:"loss"};
  const last = mount({observations:[loc,future,death]});
  assert.equal(last.units[0].status,"destroyed");
  change("kind","region"); q("remove").click();
  assert.deepEqual(saves[2].observations,[future,death]);
  q("undo").click(); q("redo").click();
  assert.deepEqual(calls,["undo","redo"]);
});

test("board tap converts relative to the SVG board only, requires save, rejects bad bounds and distinguishes control", () => {
  const {q,change,mapHost,w,saves} = setup("40k",{measured:true});
  q("basis").value = "user-observation";
  const rect = mapHost.querySelector(".pip-gmap-board");
  rect.getBoundingClientRect = () => ({left:20,top:10,width:300,height:220});
  q("tap").click();
  // Chromium may snap a synthetic click to the nearest interactive
  // badge. The actual contact point wins over the snapped location.
  const touch = new w.MouseEvent("pointerdown",{bubbles:true,clientX:170,clientY:65});
  Object.defineProperty(touch,"pointerType",{value:"touch"});
  rect.dispatchEvent(touch);
  rect.dispatchEvent(new w.MouseEvent("click",{bubbles:true,clientX:165,clientY:68}));
  assert.equal(saves.length,0);
  assert.deepEqual([q("x").value,q("y").value,q("basis").value],["30","11","user-estimate"]);
  q("evidence").value = "Estimated north";
  q("apply").click();
  assert.deepEqual(saves[0].observations[0].value,[30,11]);
  for (const bad of ["","60.01","-1"]) { q("x").value = bad; q("apply").click(); }
  assert.equal(saves.length,1);
  change("subject","2"); change("kind","control"); change("value","neutral");
  q("evidence").value = "Marker unclaimed"; q("apply").click();
  const claim = saves[1].observations[0];
  assert.deepEqual([claim.subjectId,claim.kind,claim.value],["o","control","neutral"]);
});

test("an unresolved move shows only its own excerpt, requires a matching squad and can stay unknown", () => {
  const {q,host,saves,change,frame} = setup("aos",{duplicate:true});
  assert.equal(host.querySelector("img"),null);
  assert.match(q("review").textContent,/05:20.*moves onto the centre objective/);
  q("accept").click(); assert.equal(saves.length,0);
  change("subject","2"); q("accept").click(); assert.equal(saves.length,0);
  change("subject","1"); q("edit").click();
  assert.equal(q("value").value,"centre"); assert.equal(saves.length,0);
  q("skip").click(); assert.equal(saves.length,0);
  assert.ok(q("skip").closest("[hidden]"));
  const second = setup("aos",{duplicate:true});
  second.change("subject","1"); second.q("accept").click();
  const added = second.saves[0].observations[0];
  assert.deepEqual([added.subjectId, added.value, added.provenance],[frame.units[1].id,"centre","user-estimate"]);
});

test("deployment templates require explicit system-specific dimensions and upper-left orientation", () => {
  for (const [game,layout,other,w,h] of [["40k","Dawn of War","Into the Fire",44,60],["aos","Into the Fire","Dawn of War",60,44]]) {
    const {q,saves,api,mount} = setup(game,{deployment:true});
    assert.ok(!q("layout").textContent.includes(other));
    q("layout").value = layout; q("layout").onchange();
    q("source").value = "Setup at 00:20"; q("board").click(); assert.equal(saves.length,0);
    q("orientation").checked = true; q("board").click();
    const {board} = saves[0], context = api.context(board);
    assert.deepEqual([board.width,board.height],[w,h]);
    assert.ok(context.objectives.every(o => o.template && o.owner === "unknown"));
    assert.equal(context.units,undefined);
    for (const bad of [{orientation:"reverse"},{width:h},{width:Infinity},{template:other},{template:"__proto__"}])
      assert.equal(api.context({...board,...bad}),null);
    const f = mount(saves[0]);
    assert.equal(f.mode,"measured");
    assert.ok(f.units.every(u => u.pos === null));
  }
});

test("review isolates unsupported status and control claims from recorded evidence", () => {
  const event = {event:"contest the marker", phase:"Combat", target:"Enemy <img>", objective:"Centre",
    spatial:{status:"active", statusEvidence:"Still active", targetStatus:"destroyed", owner:"B"}};
  const {q,host,frame,saves,mount} = setup("aos",{measured:true, event});
  assert.equal(host.querySelectorAll("[data-map-accept]").length,2);
  assert.doesNotMatch(q("review").textContent,/Still active/);
  assert.equal(host.querySelector("img"),null);
  q("accept").click();
  const row = pin(saves[0].observations[0]);
  assert.deepEqual([row.kind,row.value,row.subjectId],["status","destroyed",frame.units[1].id]);
  const f = mount({observations:[row]});
  assert.equal(f.units[1].status,"destroyed");
  assert.equal(host.querySelectorAll("[data-map-accept]").length,1);
  q("edit").click();
  assert.equal(q("kind").value,"control");
  assert.equal(q("value").value,"B");
  q("apply").click();
  const owner = {...pin(saves[1].observations[1]),id:"control"};
  const final = mount({observations:[row,owner]});
  assert.equal(final.objectives[0].owner,"B");
  assert.equal(host.querySelectorAll("[data-map-accept]").length,0);
});
