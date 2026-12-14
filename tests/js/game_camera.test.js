"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const {JSDOM} = require("jsdom");
const camera = require("../../web/game_camera.js");
const view = require("../../web/game_map_view.js");

function fixture() {
  const {window} = new JSDOM('<main><div id="controls"></div><div id="map"></div></main>');
  const doc = window.document, q = selector => doc.querySelector(selector);
  const controls = q("#controls"), host = q("#map"), lens = camera.create(controls);
  const draw = (units, focus = "a", mode = "measured") => {
    const frame = {system:mode === "measured" ? "40k" : "aos", mode, width:60, height:44, units};
    host.innerHTML = view.render(frame, {focus});
    lens.update(host,frame,focus);
    return frame;
  };
  const box = () => q("svg").getAttribute("viewBox").split(" ").map(Number);
  const click = action => q(`[data-camera="${action}"]`).click();
  const key = value => q("summary").dispatchEvent(new window.KeyboardEvent("keydown", {key:value,bubbles:true}));
  const follow = () => q("[data-camera-follow]").click();
  return {doc, q, controls, host, lens, draw, box, click, key, follow};
}
const squad = (pos, name = "Immortals") => ({id:"a",side:"A",name,pos,status:"active"});

test("bounded keyboard and touch controls leave the map, selection and replay cursor intact", () => {
  const {q,draw,box,click,key,host} = fixture();
  const frame = draw([squad([5,7]),{...squad([56,38],"Boyz"),id:"b",side:"B"}]);
  const before = JSON.stringify(frame), full = box();
  const rect = q(".pip-gmap-board").outerHTML;
  assert.equal(q(".pip-camera").open,false);
  q("summary").click();
  let forwarded = 0;
  q("main").onkeydown = () => forwarded++;
  key("+"); key("+");
  assert.equal(box()[2],full[2]/2);
  assert.equal(box()[3],full[3]/2);
  assert.equal(q(".pip-gmap-token").getAttribute("tabindex"),"-1");
  assert.equal(q(".pip-gmap-roster button").disabled,false);
  for (let i=0;i<8;i++) { key("ArrowLeft"); click("up"); }
  assert.deepEqual(box().slice(0,2),[0,0]);
  assert.equal(q(".pip-gmap-token").getAttribute("tabindex"),"0");
  for (let i=0;i<8;i++) { click("right"); key("ArrowDown"); }
  assert.deepEqual(box().slice(0,2),[full[2]/2,full[3]/2]);
  q('[data-camera="in"]').focus();
  for (let i=0;i<8;i++) click("in");
  assert.equal(box()[2],full[2]/4);
  assert.equal(q('[data-camera="in"]').disabled,true);
  assert.equal(q("summary").ownerDocument.activeElement,q("summary"),"focus stays with the map controls at maximum zoom");
  key("-"); key("Home");
  assert.equal(forwarded,0,"map navigation does not trigger a step change");
  assert.deepEqual(box(),full);
  assert.equal(JSON.stringify(frame),before);
  assert.equal(host.querySelector(".pip-gmap-board").outerHTML,rect);
});

test("follow tracks an explicit selection, drops stale location on rewind and resumes only on a visible token", () => {
  const {q,controls,draw,box,follow,click} = fixture();
  draw([squad([10,8])]);
  const full = box();
  follow();
  const first = box();
  assert.deepEqual(first.slice(0,2),[0,0]);
  assert.equal(first[2],full[2]/2);
  draw([squad([54,36],"<img src=x>")]);
  assert.ok(box()[0] > 400 && box()[1] > 300);
  assert.equal(controls.querySelector("img"),null);
  draw([],null);
  assert.deepEqual(box(),full);
  assert.doesNotMatch(controls.innerHTML,/img src|Immortals/);
  draw([{...squad([54,36]),status:"reserve"}]);
  assert.deepEqual(box(),full);
  draw([squad([10,8])]);
  assert.deepEqual(box(),first);
  click("right");
  assert.equal(q("[data-camera-follow]").checked,false,"manual pan releases follow");
  const manual = box();
  draw([squad([54,36])]);
  assert.deepEqual(box(),manual);
  click("reset");
  assert.deepEqual(box(),full);
});

test("AoS schematic redraws, empty maps and teardown retain no previous target", () => {
  const {controls,draw,box,follow,q,host,lens} = fixture();
  const frame = draw([{...squad(null,"Blood Knights"),region:"right"}],"a","schematic");
  const full = box();
  follow();
  assert.ok(box()[0] > 250);
  assert.match(controls.textContent,/Blood Knights/);
  lens.update(host,frame,"a");
  assert.equal(box()[2],full[2]/2,"reusing the same SVG never compounds zoom");
  lens.update(null,frame,null);
  assert.equal(q(".pip-camera").hidden,true);
  assert.doesNotMatch(controls.textContent,/Blood Knights/);
  assert.deepEqual(box(),full);
  lens.update(host,frame,"a");
  lens.destroy();
  lens.update(host,frame,"a");
  assert.equal(controls.childElementCount,0);
  assert.deepEqual(box(),full);
  assert.equal(q(".pip-gmap-token").getAttribute("tabindex"),"0");
});
